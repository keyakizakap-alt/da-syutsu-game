/**
 * /api/hint と /api/result の本体。Request を受けて Response を返す。
 * Vercel の関数（api/*.ts）からも、テストからも同じものを呼ぶ。
 */
import { HINT_INSTRUCTIONS, buildHintInput, checkHint, fixedHint, parseHintRequest } from '../src/core/hint-policy.js';
import { parseResult } from '../src/core/telemetry.js';
import {
  ASK_INSTRUCTIONS, EPILOGUE_INSTRUCTIONS, JUDGE_INSTRUCTIONS, buildAskInput, buildEpilogueInput, buildJudgeInput,
  checkEpilogue, checkReply, fallbackReply, judgeable, matchStationText, parseAskRequest, parseEpilogueRequest,
  parseJudgeRequest, parseVerdict, settleVerdict,
} from '../src/core/conductor.js';
import { DEFAULT_MODEL, generateText } from './adaption.js';
import type { Counter } from './counter.js';

export type Env = Record<string, string | undefined>;

export interface Deps {
  env: Env;
  counter: Counter;
  /** AI に問い合わせる。テストで差し替える */
  generate?: typeof generateText;
  now?: () => number;
}

const MAX_BODY_BYTES = 2048;
const HINTS_PER_CLIENT_PER_10MIN = 20;
const RESULTS_PER_CLIENT_PER_10MIN = 10;
const DEFAULT_HINT_DAILY_LIMIT = 2000;

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });

/** 同じサイトからの POST の JSON だけを受け付ける */
async function readJson(request: Request): Promise<{ ok: true; data: unknown } | { ok: false; res: Response }> {
  if (request.method !== 'POST') return { ok: false, res: json(405, { error: 'method_not_allowed' }, { Allow: 'POST' }) };
  const origin = request.headers.get('origin');
  if (origin) {
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === new URL(request.url).host;
    } catch {
      sameHost = false;
    }
    if (!sameHost) return { ok: false, res: json(403, { error: 'forbidden_origin' }) };
  }
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return { ok: false, res: json(415, { error: 'unsupported_media_type' }) };
  }
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > MAX_BODY_BYTES) return { ok: false, res: json(413, { error: 'too_large' }) };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { ok: false, res: json(413, { error: 'too_large' }) };
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, res: json(400, { error: 'invalid_json' }) };
  }
}

/**
 * 回数制限のための、その場かぎりの鍵。IP アドレスはそのまま保存せず、
 * 日ごとに変わる塩と合わせたハッシュの先頭だけを10分間だけ使う。
 */
async function clientKey(request: Request, env: Env, now: number): Promise<string> {
  const ip =
    request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const day = new Date(now).toISOString().slice(0, 10);
  const salt = env.RATE_LIMIT_SALT ?? 'last-train';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${day}|${ip}`));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function overLimit(counter: Counter, key: string, limit: number, ttlSec: number): Promise<boolean> {
  const n = await counter.incr(key, ttlSec);
  // 数えられなかったときは、費用の出る AI 呼び出し側で止める（hint 側で扱う）
  return n !== null && n > limit;
}

export async function handleHint(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const parsed = parseHintRequest(read.data);
  if (!parsed) return json(400, { error: 'invalid_request' });
  const { req, puzzle } = parsed;
  const fallback = () => json(200, { text: fixedHint(puzzle.id, req.stage), source: 'fixed' });

  const apiKey = deps.env.ADAPTION_API_KEY;
  if (!apiKey || deps.env.AI_HINTS === 'off') return json(200, { text: fixedHint(puzzle.id, req.stage), source: 'fixed', reason: 'not_configured' });

  const now = (deps.now ?? Date.now)();
  const who = await clientKey(request, deps.env, now);
  if (await overLimit(deps.counter, `lt:rl:hint:${who}`, HINTS_PER_CLIENT_PER_10MIN, 600)) return fallback();

  // 1日の上限（費用の上限）。数えられないときは AI を呼ばない
  const day = new Date(now).toISOString().slice(0, 10);
  const daily = await deps.counter.incr(`lt:hint:day:${day}`, 2 * 86400);
  const dailyLimit = Number(deps.env.HINT_DAILY_LIMIT ?? DEFAULT_HINT_DAILY_LIMIT);
  if (daily === null || daily > dailyLimit) return fallback();

  const raw = await (deps.generate ?? generateText)({
    apiKey,
    model: deps.env.ADAPTION_MODEL ?? DEFAULT_MODEL,
    instructions: HINT_INSTRUCTIONS,
    input: buildHintInput(req, puzzle),
    maxOutputTokens: 120,
    timeoutMs: 5000,
  });
  const text = raw === null ? null : checkHint(raw, puzzle);
  if (!text) return fallback();
  return json(200, { text, source: 'ai' });
}

export async function handleResult(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const payload = parseResult(read.data);
  if (!payload) return json(400, { error: 'invalid_request' });
  if (!deps.counter.durable) return json(202, { stored: false, reason: 'not_configured' });

  const now = (deps.now ?? Date.now)();
  const who = await clientKey(request, deps.env, now);
  if (await overLimit(deps.counter, `lt:rl:result:${who}`, RESULTS_PER_CLIENT_PER_10MIN, 600)) {
    return json(429, { error: 'too_many_requests' });
  }

  // 集計だけを残す。個々の送信は保存しない
  const fields = [
    'plays',
    `hints:${payload.hints}`,
    `bucket:${payload.bucket ?? 'na'}`,
    `wrongcount:${Math.min(payload.wrongs.length, 5)}`,
    ...new Set(payload.wrongs.map((w) => `wrong:${w}`)),
  ];
  const ok = await deps.counter.hincr(`lt:agg:${payload.puzzle}`, fields);
  return ok ? json(202, { stored: true }) : json(503, { error: 'store_unavailable' });
}

/**
 * AI を呼んでよいか（キーがある・回数制限と1日の上限の内側）。呼んでよければ API キーを返す。
 * 1日の上限はヒント・質問・判定・振り返りで共有する（費用の上限）。
 */
async function aiGate(request: Request, deps: Deps, kind: string, perClient: number): Promise<string | null> {
  const apiKey = deps.env.ADAPTION_API_KEY;
  if (!apiKey || deps.env.AI_HINTS === 'off') return null;
  const now = (deps.now ?? Date.now)();
  const who = await clientKey(request, deps.env, now);
  if (await overLimit(deps.counter, `lt:rl:${kind}:${who}`, perClient, 600)) return null;
  const day = new Date(now).toISOString().slice(0, 10);
  const daily = await deps.counter.incr(`lt:hint:day:${day}`, 2 * 86400);
  const dailyLimit = Number(deps.env.HINT_DAILY_LIMIT ?? DEFAULT_HINT_DAILY_LIMIT);
  if (daily === null || daily > dailyLimit) return null;
  return apiKey;
}

const ask = (deps: Deps, apiKey: string, instructions: string, input: string, maxOutputTokens: number) =>
  (deps.generate ?? generateText)({
    apiKey,
    model: deps.env.ADAPTION_MODEL ?? DEFAULT_MODEL,
    instructions,
    input,
    maxOutputTokens,
    timeoutMs: 5000,
  });

/** POST /api/judge — 自由入力の答えを判定する。表記ゆれ表で決まらないときだけ AI に聞く */
export async function handleJudge(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const parsed = parseJudgeRequest(read.data);
  if (!parsed) return json(400, { error: 'invalid_request' });
  const { st, text } = parsed;
  const local = matchStationText(st, text);
  if (local !== null) return json(200, { verdict: local === st.answer ? 'correct' : 'wrong', value: local, source: 'table' });
  if (st.kind !== 'choice' || !judgeable(text)) return json(200, { verdict: 'wrong', source: 'rule' });
  const apiKey = await aiGate(request, deps, 'judge', 40);
  if (!apiKey) return json(200, { verdict: 'unknown', source: 'none', ...(deps.env.ADAPTION_API_KEY ? {} : { reason: 'not_configured' }) });
  const raw = await ask(deps, apiKey, JUDGE_INSTRUCTIONS, buildJudgeInput(st, text), 8);
  if (raw === null) return json(200, { verdict: 'unknown', source: 'none' });
  const verdict = settleVerdict(st, text, parseVerdict(raw));
  return json(200, { verdict, source: 'ai' });
}

/** POST /api/ask — 小鳥の車掌への自由な質問 */
export async function handleAsk(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const parsed = parseAskRequest(read.data);
  if (!parsed) return json(400, { error: 'invalid_request' });
  const { st, question, hintLevel } = parsed;
  const fallback = (reason: string) => json(200, { text: fallbackReply(st, hintLevel), source: 'fixed', reason });
  const apiKey = await aiGate(request, deps, 'ask', 20);
  if (!apiKey) return fallback(deps.env.ADAPTION_API_KEY ? 'limited' : 'not_configured');
  const raw = await ask(deps, apiKey, ASK_INSTRUCTIONS, buildAskInput(st, question), 120);
  const text = raw === null ? null : checkReply(raw, st);
  return text ? json(200, { text, source: 'ai' }) : fallback('rejected');
}

/** POST /api/epilogue — 旅の終わりの、その人だけの一言 */
export async function handleEpilogue(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const parsed = parseEpilogueRequest(read.data);
  if (!parsed) return json(400, { error: 'invalid_request' });
  const apiKey = await aiGate(request, deps, 'epilogue', 5);
  if (!apiKey) return json(200, { text: null, source: 'none' });
  const raw = await ask(deps, apiKey, EPILOGUE_INSTRUCTIONS, buildEpilogueInput(parsed), 160);
  const text = raw === null ? null : checkEpilogue(raw);
  return json(200, { text, source: text ? 'ai' : 'none' });
}

/**
 * /api/hint と /api/result の本体。Request を受けて Response を返す。
 * Vercel の関数（api/*.ts）からも、テストからも同じものを呼ぶ。
 */
import { HINT_INSTRUCTIONS, buildHintInput, checkHint, fixedHint, parseHintRequest } from '../src/core/hint-policy.js';
import { parseResult } from '../src/core/telemetry.js';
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

// 生成文をゲームに流し込まず、検証済みの出題パターンだけを許可する。
export type RouteMode = 'guide' | 'classic' | 'cipher';
/** local を返した理由。原因の切り分け用で、秘密の値や入力は含めない */
export type RouteReason =
  | 'disabled'
  | 'no_model'
  | 'no_api_key'
  | 'no_salt'
  | 'no_counter'
  | 'bad_limit'
  | 'rate_limited'
  | 'daily_limit'
  | 'ai_failed'
  | 'bad_output';

const ROUTE_MODES: readonly RouteMode[] = ['guide', 'classic', 'cipher'];

/**
 * AI の返答からモードを1つ読み取る。大文字・記号・前後の文があっても、
 * 3語のうちちょうど1つだけが単語として含まれていれば採用する。2つ以上・0なら null。
 */
export function parseRouteMode(raw: string | null | undefined): RouteMode | null {
  if (typeof raw !== 'string') return null;
  const found = new Set<RouteMode>();
  for (const w of raw.toLowerCase().match(/[a-z]+/g) ?? []) {
    const hit = ROUTE_MODES.find((m) => m === w);
    if (hit) found.add(hit);
  }
  return found.size === 1 ? [...found][0] : null;
}

export const ROUTE_INSTRUCTIONS = [
  'あなたは脱出ゲーム「年越し終電」の出題係です。次の駅の出題モードを1つ選びます。',
  '入力: monthは次の駅（月）、missesは直前の誤答数、hintsは直前のヒント数、totalは累計誤答、secondsは直前の秒数（0は不明）。',
  '選び方: 苦戦しているなら guide（二択）、通常は classic（時事）、速く正確なら cipher（推理）。累計と直前の改善も考える。',
  '出力: guide、classic、cipher のどれか1語だけを、小文字の英字で書く。説明・記号・句読点・改行は書かない。',
].join('\n');

export async function handleRoute(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const x = read.data as Record<string, unknown>;
  const limits = { month: 12, misses: 99, hints: 3, total: 99, seconds: 600 };
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    Object.keys(x).length !== 5 ||
    !Object.entries(limits).every(
      ([k, m]) => typeof x[k] === 'number' && Number.isInteger(x[k]) && (x[k] as number) >= 0 && (x[k] as number) <= m,
    ) ||
    Number(x.month) < 2
  )
    return json(400, { error: 'invalid_request' });
  const local = (reason: RouteReason) => {
    // Vercel の Logs で原因を追えるように、理由だけを記録する（入力や秘密の値は出さない）
    console.warn('[api/route] local:', reason);
    return json(200, { source: 'local', reason });
  };
  const { ADAPTION_MODEL: model, ADAPTION_API_KEY: apiKey, RATE_LIMIT_SALT: salt } = deps.env;
  if (deps.env.AI_HINTS === 'off') return local('disabled');
  if (!model?.trim()) return local('no_model');
  if (!apiKey?.trim()) return local('no_api_key');
  if (!salt?.trim()) return local('no_salt');
  if (!deps.counter.durable) return local('no_counter');
  const cap = Number(deps.env.ROUTE_DAILY_LIMIT ?? 300);
  if (!Number.isSafeInteger(cap) || cap <= 0) return local('bad_limit');
  const now = (deps.now ?? Date.now)();
  try {
    const who = await clientKey(request, deps.env, now);
    const count = await deps.counter.incr('lt:rl:route:' + who, 600);
    if (count === null) return local('no_counter');
    if (count > 24) return local('rate_limited');
    const daily = await deps.counter.incr('lt:route:day:' + new Date(now).toISOString().slice(0, 10), 172800);
    if (daily === null) return local('no_counter');
    if (daily > cap) return local('daily_limit');
    const raw = await (deps.generate ?? generateText)({
      apiKey: apiKey.trim(),
      model: model.trim(),
      timeoutMs: 3000,
      maxOutputTokens: 64,
      instructions: ROUTE_INSTRUCTIONS,
      input: JSON.stringify(x),
    });
    if (raw === null) return local('ai_failed');
    const mode = parseRouteMode(raw);
    return mode ? json(200, { source: 'ai', mode }) : local('bad_output');
  } catch {
    return local('ai_failed');
  }
}

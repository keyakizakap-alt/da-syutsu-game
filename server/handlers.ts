import {instruction,parsePlan} from './plan.js';
import type {Reason} from '../src/core/ticket.js';
/**
 * /api/hint と /api/result の本体。Request を受けて Response を返す。
 * Vercel の関数（api/*.ts）からも、テストからも同じものを呼ぶ。
 */
import { HINT_INSTRUCTIONS, buildHintInput, checkHint, fixedHint, parseHintRequest } from '../src/core/hint-policy.js';
import { ASK_FALLBACK, ASK_INSTRUCTIONS, buildAskInput, checkAnswer, parseAskRequest } from '../src/core/ask-policy.js';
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
    onFailure:(reason,status)=>console.warn('hint.fallback',{reason,status}),
    maxOutputTokens: 120,
    timeoutMs: 5000,
  });
  const text = raw === null ? null : checkHint(raw, puzzle);
  if (!text) return fallback();
  return json(200, { text, source: 'ai' });
}

/** 自由な質問。1日の上限は錠のヒントと同じ枠で数え、費用をまとめて抑える */
export async function handleAsk(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const parsed = parseAskRequest(read.data);
  if (!parsed) return json(400, { error: 'invalid_request' });
  const fallback = (reason?: string) => json(200, { text: ASK_FALLBACK, source: 'fixed', reason });

  const apiKey = deps.env.ADAPTION_API_KEY;
  if (!apiKey || deps.env.AI_HINTS === 'off') return fallback('not_configured');

  const now = (deps.now ?? Date.now)();
  const who = await clientKey(request, deps.env, now);
  if (await overLimit(deps.counter, `lt:rl:ask:${who}`, HINTS_PER_CLIENT_PER_10MIN, 600)) return fallback('limit');
  const day = new Date(now).toISOString().slice(0, 10);
  const daily = await deps.counter.incr(`lt:hint:day:${day}`, 2 * 86400);
  if (daily === null || daily > Number(deps.env.HINT_DAILY_LIMIT ?? DEFAULT_HINT_DAILY_LIMIT)) return fallback('limit');

  // ADAPTION_MODEL は出題選び用に差し替えることがあるので、会話は別の変数にする
  const raw = await (deps.generate ?? generateText)({
    apiKey,
    model: deps.env.ADAPTION_CHAT_MODEL ?? DEFAULT_MODEL,
    instructions: ASK_INSTRUCTIONS,
    input: buildAskInput(parsed),
    maxOutputTokens: 200,
    timeoutMs: 6000,
  });
  const text = raw === null ? null : checkAnswer(raw, parsed);
  return text ? json(200, { text, source: 'ai' }) : fallback();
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
export async function handleRoute(request: Request, deps: Deps): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;
  const x = read.data as Record<string,unknown>;
  const limits = {month:12, misses:99, hints:3, total:99, seconds:600};
  if (!x || typeof x !== 'object' || Object.keys(x).length !== 5 ||
      !Object.entries(limits).every(([k,m]) => typeof x[k] === 'number' && Number.isInteger(x[k]) && x[k] >= 0 && x[k] <= m)
      || Number(x.month)<2) return json(400,{error:'invalid_request'});
  const fallback = (reason:Reason,status?:number) => {
    console.warn('route.fallback',{month:x.month,reason,status});
    const code=reason==='limit'||reason==='busy'?429:reason==='timeout'?504:
      ['setup','disabled','counter'].includes(reason)?503:502;
    return json(code,{source:'local',reason});
  };
  const model=deps.env.ADAPTION_MODEL?.trim();
  const apiKey=deps.env.ADAPTION_API_KEY?.trim();
  if(deps.env.AI_HINTS==='off')return fallback('disabled');
  if(!model || !apiKey || !deps.env.RATE_LIMIT_SALT?.trim())return fallback('setup');
  if(!deps.counter.durable)return fallback('counter');
  const now = (deps.now ?? Date.now)();
  const cap = Number(deps.env.ROUTE_DAILY_LIMIT ?? 300);
  if(!Number.isSafeInteger(cap)||cap<0)return fallback('setup');
  if(!cap)return fallback('disabled');
  try {
    const who = await clientKey(request,deps.env,now);
    const count = await deps.counter.incr('lt:rl:route:'+who,600);
    if(!count)return fallback('counter');
    if(count>24)return fallback('limit');
    const daily = await deps.counter.incr('lt:route:day:'+new Date(now).toISOString().slice(0,10),172800);
    if(!daily)return fallback('counter');
    if(daily>cap)return fallback('limit');
  }catch{return fallback('counter')}
  let failure:Reason='empty';
  let status:number|undefined;
  try {
    const raw = await (deps.generate ?? generateText)({
      apiKey,model,timeoutMs:8000,maxOutputTokens:300,
      instructions:instruction,input:JSON.stringify(x),
      onFailure:(reason,http)=>{failure=reason;status=http}
    });
    if(!raw?.trim())return fallback(failure,status);
    const plan=parsePlan(raw);
    if(!plan)return fallback('format');
    console.info('route.ai',{month:x.month,kind:plan.ticket?.kind??'selection'});
    return json(200,{source:'ai',...plan});
  } catch { return fallback('upstream'); }
}

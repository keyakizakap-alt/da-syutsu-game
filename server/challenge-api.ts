import {reserveTicket} from './reserve-ticket.js';
import { challengeIdPattern, challengePath } from '../src/core/challenge.js';
import { puzzleOrigin, struggleScore } from '../src/core/puzzle-history.js';
import { generateChallenge, type ChallengeGenerationDeps } from './challenge.js';
import { challengeRedisConfig, createChallengeStore, type ChallengeStore, type PlayAction } from './challenge-store.js';
import { createUpstashCounter, type Counter } from './counter.js';
import { clientKey, json, readJson, type Env } from './handlers.js';

export type ChallengeEndpoint = 'generate' | 'list' | 'play' | 'publish';

interface Deps extends ChallengeGenerationDeps {
  store?: ChallengeStore;
  counter?: Counter;
  now?: () => number;
}

const cursorPattern = /^\d{13}:[0-9a-f-]{36}$/;
const clientLimit = 6;
const defaultDailyLimit = 60;

// 登録内容との対応表がある環境では、未対応のIDを事前に候補から外せる。
function configuredOrigins(env: Env): string[] | null {
  const value = env.CHALLENGE_ORIGIN_IDS?.trim();
  return value ? [...new Set(value.split(',').map(id => id.trim()).filter(puzzleOrigin))] : null;
}

function error(status: number, code: string) {
  return json(status, { status: 'error', error: code });
}

const ownerCookie = 'lt_challenge_owner';
const playerCookie = 'lt_challenge_browser';

function sessionCookie(request: Request, name: string) {
  const entry = request.headers.get('cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${name}=`));
  const token = entry?.slice(name.length + 1);
  return token && challengeIdPattern.test(token) ? token : undefined;
}

async function sessionDigest(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function browserSession(request: Request, name: string) {
  const existing = sessionCookie(request, name);
  const token = existing ?? crypto.randomUUID();
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const headers: Record<string, string> = token === existing ? {} : {
    'Set-Cookie': `${name}=${token}; Path=/api/challenge; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
  };
  return { browser: await sessionDigest(token), headers };
}

async function generate(request: Request, store: ChallengeStore, deps: Deps, body: Record<string, unknown>) {
  const { originPuzzleId, wrongCount, hintCount, answerMs } = body;
  const origin = typeof originPuzzleId === 'string' ? puzzleOrigin(originPuzzleId) : undefined;
  if (!origin) return error(400, 'invalid_origin_puzzle');
  const countIn = (value: unknown, max: number): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
  const reserve = body.variant === 'timetable';
  if (Object.keys(body).length !== (reserve ? 5 : 4) || !countIn(wrongCount, 1_000_000) || !countIn(hintCount, 3) ||
      !countIn(answerMs, Number.MAX_SAFE_INTEGER)) return error(400, 'invalid_play_history');
  const { env, counter } = deps;
  if (!reserve && configuredOrigins(env)?.includes(origin.id) === false) return error(400, 'unsupported_origin_puzzle');
  if (env.AI_HINTS === 'off') return error(503, 'generation_disabled');
  if (!reserve && (!env.ADAPTION_API_KEY?.trim() || !env.ADAPTION_CHALLENGE_MODEL?.trim())) return error(503, 'not_configured');
  const cap = Number(env.CHALLENGE_DAILY_LIMIT ?? defaultDailyLimit);
  if (!counter?.durable || !env.RATE_LIMIT_SALT?.trim() || !Number.isSafeInteger(cap) || cap < 0) {
    return error(503, 'rate_limit_not_configured');
  }
  if (!cap) return error(503, 'generation_disabled');
  const reserveAttempt: NonNullable<ChallengeGenerationDeps['reserveAttempt']> = async () => {
    const now = (deps.now ?? Date.now)();
    const who = await clientKey(request, env, now);
    const count = await counter.incr(`lt:rl:challenge:${who}`, 600);
    if (count === null) return 'rate_limit_unavailable';
    if (count > clientLimit) return 'rate_limited';
    const day = new Date(now).toISOString().slice(0, 10);
    const daily = await counter.incr(`lt:challenge:day:${day}`, 2 * 86400);
    if (daily === null) return 'rate_limit_unavailable';
    if (daily > cap) return 'rate_limited';
  };

  const { month, category, title: originalStation, question: originalQuestion, context: originalContext, solveMethod } = origin;
  const requestId = crypto.randomUUID();
  if (reserve) {
    const blocked = await reserveAttempt();
    if (blocked) return error(blocked === 'rate_limited' ? 429 : 503, blocked);
  }
  const response = reserve ? json(200, reserveTicket(origin,crypto.getRandomValues(new Uint16Array(1))[0])) :
    await generateChallenge({ originPuzzleId: origin.id, month, category, originalStation, originalQuestion,
    originalContext, solveMethod, wrongCount, hintCount, answerSeconds: answerMs / 1000 }, { ...deps, requestId, reserveAttempt });
  if (!response.ok) return response;
  const generated = await response.json();
  if (generated.status !== 'success') return json(200, generated);

  const { browser, headers } = await browserSession(request, ownerCookie);
  const id = crypto.randomUUID();
  const { title, question, choices, factId, hints, correctAnswerIndex, explanation } = generated;
  const saved = await store.create({
    id, month, category, originPuzzleId: origin.id, title, question, choices, factId, hints,
    correctAnswerIndex, explanation, owner: browser, createdAt: (deps.now ?? Date.now)(), published: false,
    originHistory: { wrongCount, hintCount, answerMs, struggleScore: struggleScore({ wrongCount, hintCount, answerMs }) / 60_000 },
  }).catch(() => false);
  if (!saved) {
    console.warn('challenge.save_failed', { requestId });
    return error(503, 'storage_unavailable');
  }
  return json(201, {
    status: 'success', id, sharePath: challengePath(id), month, category, title, question, choices, factId, published: false,
  }, headers);
}

function playAction(body: Record<string, unknown>): PlayAction | undefined {
  if (body.action === 'start') return { kind: 'start' };
  if (body.action === 'hint' && typeof body.step === 'number' && [1, 2, 3].includes(body.step)) {
    return { kind: 'hint', step: body.step };
  }
  if (body.action === 'answer' && typeof body.choice === 'number' && [0, 1, 2].includes(body.choice)) {
    return { kind: 'answer', choice: body.choice };
  }
}

export async function serveChallenge(endpoint: ChallengeEndpoint, request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const isGet = request.method === 'GET';
  const allow = endpoint === 'list' ? 'GET' : endpoint === 'play' || endpoint === 'generate' ? 'GET, POST' : 'POST';
  if (!allow.split(', ').includes(request.method)) return json(405, { error: 'method_not_allowed' }, { Allow: allow });
  if (isGet && endpoint === 'generate') return json(200, { supportedOriginIds: configuredOrigins(deps.env) });
  const store = deps.store;
  if (!store) return error(503, 'storage_not_configured');

  try {
    if (isGet) {
      if (endpoint === 'list') {
        const cursor = url.searchParams.get('cursor');
        if (cursor !== null && !cursorPattern.test(cursor)) return error(400, 'invalid_cursor');
        return json(200, await store.list(cursor ?? undefined));
      }
      const id = url.searchParams.get('id');
      if (!id || !challengeIdPattern.test(id)) return error(400, 'invalid_id');
      const detail = await store.detail(id);
      if (!detail) return error(404, 'not_found');
      const { headers } = await browserSession(request, playerCookie);
      return json(200, detail, headers);
    }

    const read = await readJson(request);
    if (!read.ok) return read.res;
    if (!read.data || typeof read.data !== 'object' || Array.isArray(read.data)) return error(400, 'invalid_request');
    const body = read.data as Record<string, unknown>;
    if (endpoint === 'generate') return await generate(request, store, deps, body);
    const now = (deps.now ?? Date.now)();
    const { id } = body;
    if (typeof id !== 'string' || !challengeIdPattern.test(id)) return error(400, 'invalid_id');
    if (endpoint === 'publish') {
      const ownerToken = sessionCookie(request, ownerCookie);
      if (!ownerToken) return body.published === undefined ? json(200, {}) : error(403, 'forbidden');
      const owner = await sessionDigest(ownerToken);
      if (body.published === undefined) {
        const published = await store.ownedVisibility(id, owner);
        return json(200, published === null ? {} : { published });
      }
      if (typeof body.published !== 'boolean') return error(400, 'invalid_request');
      const state = await store.publish(id, owner, body.published, now);
      if (state !== 'ok') return error(state === 'forbidden' ? 403 : 404, state);
      return json(200, { published: body.published });
    }

    const action = playAction(body);
    if (!action) return error(400, 'invalid_action');
    const { browser, headers } = await browserSession(request, playerCookie);
    const reply = await store.play(id, browser, action, now);
    if (reply.kind === 'not_found') return error(404, 'not_found');
    if (reply.kind === 'not_started' || reply.kind === 'invalid_step') return error(409, reply.kind);
    return json(200, reply, headers);
  } catch {
    console.warn('challenge.storage_unavailable', { endpoint });
    return error(503, 'storage_unavailable');
  }
}

export function challengeEndpoint(endpoint: ChallengeEndpoint, env: Env, fetchImpl: typeof fetch = fetch) {
  const config = challengeRedisConfig(env);
  const deps = config ? {
    env,
    fetchImpl,
    store: createChallengeStore(config.url, config.token, fetchImpl),
    counter: createUpstashCounter(config.url, config.token, fetchImpl),
  } : { env };
  return (request: Request) => serveChallenge(endpoint, request, deps);
}

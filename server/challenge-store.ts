import type { ChallengeProblem, ChallengeResult, ChallengeSummary } from '../src/core/challenge.js';
import type { Env } from './handlers.js';

export interface StoredChallenge extends Omit<ChallengeProblem, 'participants'> {
  originPuzzleId: string;
  originHistory?: { wrongCount: number; hintCount: number; answerMs: number; struggleScore: number };
  owner: string;
  createdAt: number;
  published: boolean;
  correctAnswerIndex: number;
  hints: string[];
  explanation: string;
}

export type PlayAction = { kind: 'start' } | { kind: 'hint'; step: number } | { kind: 'answer'; choice: number };

export type PlayReply =
  | { kind: 'started'; hints: string[] }
  | { kind: 'hint'; step: number; text: string }
  | { kind: 'result'; result: ChallengeResult }
  | { kind: 'not_found' | 'not_started' | 'invalid_step' };

export interface ChallengeStore {
  create(ticket: StoredChallenge): Promise<boolean>;
  detail(id: string): Promise<ChallengeProblem | null>;
  list(cursor?: string): Promise<{ items: ChallengeSummary[]; nextCursor: string | null }>;
  ownedVisibility(id: string, owner: string): Promise<boolean | null>;
  publish(id: string, owner: string, published: boolean, now: number): Promise<'ok' | 'not_found' | 'forbidden'>;
  play(id: string, browser: string, action: PlayAction, now: number): Promise<PlayReply>;
}

const namespace = 'lt:challenge:v1';
const index = `${namespace}:public`;
const ticketKey = (id: string) => `${namespace}:ticket:${id}`;
const countKey = (id: string) => `${namespace}:count:${id}`;
const pageSize = 20;

const detailScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return false end
local t = cjson.decode(raw)
return cjson.encode({id=t.id,title=t.title,month=t.month,category=t.category,factId=t.factId,
  question=t.question,choices=t.choices,participants=tonumber(redis.call('GET', KEYS[2])) or 0})`;

const listScript = `
local members = redis.call('ZREVRANGEBYLEX', KEYS[1], ARGV[1], '-', 'LIMIT', 0, tonumber(ARGV[4])+1)
local items = {}
local nextCursor = cjson.null
for i, member in ipairs(members) do
  if i > tonumber(ARGV[4]) then nextCursor = members[i-1]; break end
  local id = string.sub(member, 15)
  local raw = redis.call('GET', ARGV[2] .. id)
  if raw then
    local t = cjson.decode(raw)
    if t.published then
      table.insert(items, {id=id,title=t.title,month=t.month,category=t.category,
        participants=tonumber(redis.call('GET', ARGV[3] .. id)) or 0})
    end
  end
end
return cjson.encode({items=items,nextCursor=nextCursor})`;

const publishScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 'not_found' end
local t = cjson.decode(raw)
if t.owner ~= ARGV[1] then return 'forbidden' end
local published = ARGV[2] == '1'
if t.published ~= published then
  t.published = published
  if published then
    t.publicEntry = ARGV[3] .. ':' .. t.id
    redis.call('ZADD', KEYS[2], 0, t.publicEntry)
  else
    redis.call('ZREM', KEYS[2], t.publicEntry)
    t.publicEntry = nil
  end
  redis.call('SET', KEYS[1], cjson.encode(t))
end
return 'ok'`;

const visibilityScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return false end
local t = cjson.decode(raw)
if t.owner ~= ARGV[1] then return false end
return t.published and 'public' or 'unlisted'`;

// ブラウザーごとに1件。回答後の再送や同時リクエストは保存済みの結果を返す。
const playScript = `
local raw = redis.call('GET', KEYS[1])
if not raw then return '{"kind":"not_found"}' end
local ticket = cjson.decode(raw)
local attemptRaw = redis.call('GET', KEYS[2])
local action = ARGV[1]
local n = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local attempt
if attemptRaw then
  attempt = cjson.decode(attemptRaw)
else
  if action ~= 'start' then return '{"kind":"not_started"}' end
  attempt = {startedAt=now,hintCount=0}
  redis.call('SET', KEYS[2], cjson.encode(attempt))
  redis.call('INCR', KEYS[3])
end
if attempt.result then return cjson.encode({kind='result',result=attempt.result}) end
if action == 'start' then
  local hints = {}
  for i=1,attempt.hintCount do hints[i] = ticket.hints[i] end
  return cjson.encode({kind='started',hints=hints})
end
if action == 'hint' then
  if n > attempt.hintCount+1 or n < 1 or n > #ticket.hints then return '{"kind":"invalid_step"}' end
  if n > attempt.hintCount then
    attempt.hintCount = n
    redis.call('SET', KEYS[2], cjson.encode(attempt))
  end
  return cjson.encode({kind='hint',step=n,text=ticket.hints[n]})
end
attempt.result = {correct=n == ticket.correctAnswerIndex,selectedIndex=n,correctAnswerIndex=ticket.correctAnswerIndex,
  hintCount=attempt.hintCount,answerMs=math.max(0,now-attempt.startedAt),explanation=ticket.explanation}
attempt.answeredAt = now
redis.call('SET', KEYS[2], cjson.encode(attempt))
return cjson.encode({kind='result',result=attempt.result})`;

export function challengeRedisConfig(env: Env): { url: string; token: string } | null {
  const url = env.CHALLENGE_REDIS_REST_URL?.trim();
  const token = env.CHALLENGE_REDIS_REST_TOKEN?.trim();
  return url && token && /^https:\/\//.test(url) ? { url, token } : null;
}

export function createChallengeStore(url: string, token: string, fetchImpl: typeof fetch = fetch): ChallengeStore {
  async function command<T>(...args: (string | number)[]): Promise<T> {
    const response = await fetchImpl(url.replace(/\/$/, ''), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    const body = await response.json();
    if (!response.ok || body.error || !Object.hasOwn(body, 'result')) throw new Error('Redis command failed');
    return body.result as T;
  }

  const evaluate = <T>(script: string, keys: string[], ...args: (string | number)[]) =>
    command<T>('EVAL', script, keys.length, ...keys, ...args);

  return {
    async create(ticket) {
      return (await command('SET', ticketKey(ticket.id), JSON.stringify(ticket), 'NX')) === 'OK';
    },
    async detail(id) {
      const raw = await evaluate<string | null>(detailScript, [ticketKey(id), countKey(id)]);
      return raw ? JSON.parse(raw) : null;
    },
    async list(cursor) {
      const raw = await evaluate<string>(listScript, [index], cursor ? `(${cursor}` : '+',
        `${namespace}:ticket:`, `${namespace}:count:`, pageSize);
      const page = JSON.parse(raw);
      // Redis の埋め込み Lua では空のテーブルが JSON オブジェクトになる。
      return { items: Array.isArray(page.items) ? page.items : [], nextCursor: page.nextCursor };
    },
    publish(id, owner, published, now) {
      return evaluate(publishScript, [ticketKey(id), index], owner, published ? 1 : 0, String(now).padStart(13, '0'));
    },
    async ownedVisibility(id, owner) {
      const reply = await evaluate<string | null>(visibilityScript, [ticketKey(id)], owner);
      return reply ? reply === 'public' : null;
    },
    async play(id, browser, action, now) {
      const value = action.kind === 'hint' ? action.step : action.kind === 'answer' ? action.choice : 0;
      const raw = await evaluate<string>(playScript, [ticketKey(id), `${namespace}:attempt:${id}:${browser}`, countKey(id)],
        action.kind, value, now);
      const reply: PlayReply = JSON.parse(raw);
      if (reply.kind === 'started' && !Array.isArray(reply.hints)) reply.hints = [];
      return reply;
    },
  };
}

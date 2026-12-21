import assert from 'node:assert/strict';
import test from 'node:test';
import { serveChallenge } from '../server/challenge-api.ts';
import type { ChallengeStore, StoredChallenge } from '../server/challenge-store.ts';
import { createMemoryCounter } from '../server/counter.ts';
import { puzzleOrigin } from '../src/core/puzzle-history.ts';

const origin = puzzleOrigin('station-v1:2:classic')!;
const play = { originPuzzleId: origin.id, wrongCount: 2, hintCount: 1, answerMs: 90_000 };
const env = { ADAPTION_API_KEY: 'test', ADAPTION_CHALLENGE_MODEL: 'stack/generation', RATE_LIMIT_SALT: 'test' };
const rowId = 'c1f708a8-55a9-4eb3-a124-086510f9aeec';
const premise = 'Aチームは18勝、Bチームは12勝した';
const quiz = {
  status: 'success', title: '勝数の合計', question: `${premise}。両チームの勝数の合計は？`, choices: ['30勝', '6勝', '216勝'],
  correctAnswerIndex: 0, hints: ['勝数', '足し算', '18 + 12'], explanation: '18 + 12 = 30',
  sourceCitation: 'S1', sourceQuote: premise,
};

function post(endpoint: string, data: unknown, cookie?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: 'https://game.example' });
  if (cookie) headers.set('Cookie', cookie);
  return new Request(`https://game.example/api/challenge/${endpoint}`, { method: 'POST', headers, body: JSON.stringify(data) });
}

function fixture(outputs: string[] = []) {
  let calls = 0;
  let saves = 0;
  let saved: StoredChallenge | undefined;
  const store: ChallengeStore = {
    async create(ticket) { saves++; saved = ticket; return true; },
    async detail(id) {
      if (!saved || saved.id !== id) return null;
      const { month, category, title, question, choices, factId } = saved;
      return { id, month, category, title, question, choices, factId, participants: 0 };
    },
    async list() { return { items: [], nextCursor: null }; },
    async publish(id, owner, published) {
      if (saved?.id !== id) return 'not_found';
      if (saved?.owner !== owner) return 'forbidden';
      saved.published = published;
      return 'ok';
    },
    async ownedVisibility(id, owner) { return saved?.id === id && saved.owner === owner ? saved.published : null; },
    async play() { return { kind: 'not_found' }; },
  };
  const deps = {
    env, store, counter: { ...createMemoryCounter(), durable: true },
    fetchImpl: async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      assert.deepEqual(JSON.parse(JSON.parse(String(init?.body)).input), {
        originPuzzleId: origin.id, month: origin.month, category: origin.category, originalStation: origin.title, originalQuestion: origin.question,
        originalContext: origin.context, solveMethod: origin.solveMethod, wrongCount: 2, hintCount: 1, answerSeconds: 90,
      });
      return Response.json({ status: 'completed', output_text: outputs[calls - 1] ?? JSON.stringify(quiz),
        output: [{ type: 'file_search_call', status: 'completed', results: [{
          attributes: { dataset_id: 'fixture', dataset_name: 'jp_station_logic_puzzles_2026', row_id: rowId, citation_id: 'S1' },
          text: `駅・錠: ${origin.title}\n問題: ${premise}。合わせて何勝した？\n解き方: 両チームの勝数を足す。`,
        }] }] });
    },
  };
  return { deps, ticket: () => saved, calls: () => calls, saves: () => saves };
}

test('生成した正解はサーバーに保存し、発行レスポンスは問題情報だけを返す', async () => {
  const { deps, ticket, calls } = fixture();
  const response = await serveChallenge('generate', post('generate', play), deps);
  assert.equal(response.status, 201);
  const cookie = response.headers.get('Set-Cookie')!;
  assert.match(cookie, /^lt_challenge_owner=.*HttpOnly; SameSite=Lax;.*Secure/);
  assert.equal(ticket()?.originPuzzleId, origin.id);
  assert.deepEqual(ticket()?.originHistory, { wrongCount: 2, hintCount: 1, answerMs: 90_000, struggleScore: 9.5 });
  assert.equal(ticket()?.correctAnswerIndex, 0);
  assert.equal(ticket()?.factId, rowId);
  assert.equal(ticket()?.published, false);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['status', 'id', 'sharePath', 'month', 'category', 'title', 'question', 'choices', 'factId', 'published'].sort());
  assert.equal(body.id, ticket()?.id);
  assert.equal(body.factId, rowId);
  assert.equal(body.sharePath, `/challenge/${body.id}`);
  assert.doesNotMatch(JSON.stringify(body), new RegExp(ticket()!.owner));

  const other = await serveChallenge('publish', post('publish', { id: body.id, published: true }), deps);
  assert.equal(other.status, 403);
  for (const published of [true, true, false]) {
    const result = await serveChallenge('publish', post('publish', { id: body.id, published }, cookie.split(';')[0]), deps);
    assert.deepEqual(await result.json(), { published });
  }
  assert.equal(calls(), 1);
});

test('Redisなし、元問題不正、回数制限、生成失敗では挑戦切符を発行しない', async () => {
  const { deps, calls, ticket } = fixture();
  const request = () => post('generate', play);
  const absent = await serveChallenge('generate', request(), { ...deps, store: undefined });
  assert.deepEqual(await absent.json(), { status: 'error', error: 'storage_not_configured' });
  const invalid = await serveChallenge('generate', post('generate', { originPuzzleId: 'unknown' }), deps);
  assert.equal(invalid.status, 400);
  const invalidHistory = await serveChallenge('generate', post('generate', { ...play, hintCount: 4 }), deps);
  assert.equal(invalidHistory.status, 400);
  const unsupported = await serveChallenge('generate', request(), { ...deps, env: { ...env, CHALLENGE_ORIGIN_IDS: 'p1-hard' } });
  assert.deepEqual(await unsupported.json(), { status: 'error', error: 'unsupported_origin_puzzle' });
  const choices = await serveChallenge('generate', new Request('https://game.example/api/challenge/generate'),
    { env: { ...env, CHALLENGE_ORIGIN_IDS: 'p1-hard, unknown, p1-hard' } });
  assert.deepEqual(await choices.json(), { supportedOriginIds: ['p1-hard'] });
  const limited = await serveChallenge('generate', request(), { ...deps, counter: { ...deps.counter, incr: async () => 7 } });
  assert.equal(limited.status, 429);
  assert.equal(calls(), 0);
  const failed = await serveChallenge('generate', request(), { ...deps, fetchImpl: async () => new Response('{}', { status: 502 }) });
  assert.equal(failed.status, 502);
  const unavailable = await serveChallenge('generate', request(), { ...deps, store: { ...deps.store, create: async () => false } });
  assert.equal(unavailable.status, 503);
  assert.equal(ticket(), undefined);
});

test('再生成の成功で1件だけ保存し、発行されたリンクから取得できる', async () => {
  const { deps, calls, saves } = fixture(['{broken']);
  const usage: string[] = [];
  const counter = { ...deps.counter, async incr(key: string, ttl: number) {
    usage.push(key);
    return deps.counter.incr(key, ttl);
  } };
  const created = await serveChallenge('generate', post('generate', play), { ...deps, counter });
  assert.equal(created.status, 201);
  const { id, sharePath } = await created.json();
  assert.equal(sharePath, `/challenge/${id}`);
  const viewed = await serveChallenge('play', new Request(`https://game.example/api/challenge/play?id=${id}`), deps);
  assert.deepEqual(await viewed.json(), {
    id, title: quiz.title, question: quiz.question, choices: quiz.choices, factId: rowId,
    category: origin.category, month: origin.month, participants: 0,
  });
  assert.equal(calls(), 2);
  assert.equal(saves(), 1);
  assert.equal(usage.filter(key => key.startsWith('lt:rl:challenge:')).length, 2);
  assert.equal(usage.filter(key => key.startsWith('lt:challenge:day:')).length, 2);
});

test('2回目の失敗、no_data、利用枠不足では保存も共有リンクの発行もしない', async () => {
  const noData = JSON.stringify({ status: 'no_data', reason: '対応するデータなし' });
  const cases = [
    { outputs: ['{broken', '{still broken'], status: 502, calls: 2, env },
    { outputs: ['{broken', noData], status: 200, calls: 2, env },
    { outputs: [noData], status: 200, calls: 1, env },
    { outputs: ['{broken'], status: 429, calls: 1, env: { ...env, CHALLENGE_DAILY_LIMIT: '1' } },
  ];
  for (const item of cases) {
    const { deps, calls, saves } = fixture(item.outputs);
    const response = await serveChallenge('generate', post('generate', play), { ...deps, env: item.env });
    assert.equal(response.status, item.status);
    assert.equal('sharePath' in await response.json(), false);
    assert.equal(saves(), 0);
    assert.equal(calls(), item.calls);
  }
});

test('特別ダイヤは外部生成せず、正解を伏せて保存する',async()=>{
  const {deps,calls,ticket}=fixture();
  const data={...play,variant:'timetable',originPuzzleId:'station-v2:1:classic'};
  const res=await serveChallenge('generate',post('generate',data),deps);
  assert.equal(res.status,201);
  const summary=await res.json();
  assert.equal(calls(),0);
  assert.equal(summary.correctAnswerIndex,undefined);
  assert.equal(summary.hints,undefined);
  assert.equal(new Set(summary.choices).size,3);
  const stored=ticket()!;
  assert.ok(stored.hints[2].includes(stored.choices[stored.correctAnswerIndex]));
  assert.equal(stored.published,false);
  assert.notEqual(puzzleOrigin(data.originPuzzleId)?.question,puzzleOrigin('station-v1:1:classic')?.question);
});

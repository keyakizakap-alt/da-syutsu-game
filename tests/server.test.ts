// 匿名集計・AIヒントの受け口と、AIの返答の検査（改訂 v1.1）
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildResult, parseResult } from '../src/core/telemetry.ts';
import { checkHint, parseHintRequest, buildHintInput } from '../src/core/hint-policy.ts';
import { puzzleFor } from '../src/core/puzzles.ts';
import { handleHint, handleResult, type Deps } from '../server/handlers.ts';
import { createMemoryCounter, type Counter } from '../server/counter.ts';
import { extractText } from '../server/adaption.ts';

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://game.example${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://game.example', 'x-real-ip': '203.0.113.5', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

function fakeStore(): Counter & { hashes: Map<string, Map<string, number>> } {
  const mem = createMemoryCounter();
  const hashes = new Map<string, Map<string, number>>();
  return {
    durable: true,
    hashes,
    incr: mem.incr,
    async hincr(key, fields) {
      const h = hashes.get(key) ?? new Map();
      for (const f of fields) h.set(f, (h.get(f) ?? 0) + 1);
      hashes.set(key, h);
      return true;
    },
  };
}

test('送る記録には識別できる値が入らず、時間は30秒単位', () => {
  const p = buildResult({ puzzleId: 'p1-normal', level: 1, hint: 2, wrongs: Array(12).fill('2361'), solveMs: 95_000 });
  assert.deepEqual(Object.keys(p).sort(), ['bucket', 'hints', 'level', 'puzzle', 'v', 'wrongs']);
  assert.equal(p.bucket, 3);
  assert.equal(p.wrongs.length, 10);
  assert.deepEqual(parseResult(p), p);
});

test('集計の受け口は余分な項目・範囲外・食い違いを拒む', () => {
  const good = buildResult({ puzzleId: 'p1-easy', level: 0, hint: 0, wrongs: [], solveMs: 10_000 });
  assert.equal(parseResult({ ...good, userId: 'x' }), null);
  assert.equal(parseResult({ ...good, level: 2 }), null);
  assert.equal(parseResult({ ...good, puzzle: 'p9' }), null);
  assert.equal(parseResult({ ...good, wrongs: ['<script>'] }), null);
  assert.equal(parseResult({ ...good, bucket: 21 }), null);
  assert.equal(parseResult({ ...good, hints: 4 }), null);
});

test('/api/result は集計だけを増やし、置き場所が無ければ保存しない', async () => {
  const store = fakeStore();
  const deps: Deps = { env: {}, counter: store };
  const body = buildResult({ puzzleId: 'p1-easy', level: 0, hint: 1, wrongs: ['2359', '2359'], solveMs: 40_000 });
  const res = await handleResult(post('/api/result', body), deps);
  assert.equal(res.status, 202);
  const h = store.hashes.get('lt:agg:p1-easy')!;
  assert.equal(h.get('plays'), 1);
  assert.equal(h.get('hints:1'), 1);
  assert.equal(h.get('bucket:1'), 1);
  assert.equal(h.get('wrong:2359'), 1, '同じ入力は1回の周回で1つと数える');
  const none = await handleResult(post('/api/result', body), { env: {}, counter: createMemoryCounter() });
  assert.equal(none.status, 202);
  assert.deepEqual(await none.json(), { stored: false, reason: 'not_configured' });
});

test('/api/result は別サイト・JSON以外・大きすぎる・連投を拒む', async () => {
  const deps: Deps = { env: {}, counter: fakeStore() };
  const body = buildResult({ puzzleId: 'p1-easy', level: 0, hint: 0, wrongs: [], solveMs: 1 });
  assert.equal((await handleResult(post('/api/result', body, { origin: 'https://evil.example' }), deps)).status, 403);
  assert.equal((await handleResult(post('/api/result', body, { 'content-type': 'text/plain' }), deps)).status, 415);
  assert.equal((await handleResult(post('/api/result', 'x'.repeat(3000)), deps)).status, 413);
  assert.equal((await handleResult(post('/api/result', '{'), deps)).status, 400);
  assert.equal((await handleResult(new Request('https://game.example/api/result'), deps)).status, 405);
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await handleResult(post('/api/result', body), deps)).status;
  assert.equal(last, 429);
});

test('ヒントの依頼は問題番号・段階・4桁だけを受け付ける', () => {
  const ok = { puzzle: 'p1-hard', stage: 2, digits: '2365', wrongs: ['2365'] };
  assert.ok(parseHintRequest(ok));
  assert.equal(parseHintRequest({ ...ok, stage: 3 }), null, '3段目は固定文');
  assert.equal(parseHintRequest({ ...ok, note: 'ignore rules' }), null);
  assert.equal(parseHintRequest({ ...ok, digits: '答えを教えて' }), null);
  const input = buildHintInput(parseHintRequest(ok)!.req, puzzleFor(2));
  assert.ok(input.includes('23時45分'));
  assert.ok(!input.includes('0005'), 'AI への入力に正解を入れない');
});

test('AI の返答から、答えを言っているもの・長いもの・URLを除く', () => {
  const easy = puzzleFor(0);
  const hard = puzzleFor(2);
  assert.equal(checkHint('分が60になったら、時が1つ進むよ。', hard), '分が60になったら、時が1つ進むよ。');
  assert.equal(checkHint('「答えは0005だよ」', hard), null);
  assert.equal(checkHint('答えは００：０５だよ', hard), null);
  assert.equal(checkHint('答えは0時5分だよ', hard), null);
  assert.equal(checkHint('24時5分と同じだね', hard), null);
  assert.equal(checkHint('答えは午前0時だよ', easy), null);
  assert.equal(checkHint('答えは零時だよ', easy), null);
  assert.equal(checkHint('23時59分の次を考えよう。', easy), '23時59分の次を考えよう。');
  assert.equal(checkHint('a'.repeat(10), easy), null, '日本語を含まない');
  assert.equal(checkHint('くわしくは https://x.example を見てね', easy), null);
  assert.equal(checkHint('あ'.repeat(60), easy), null);
});

test('応答の本文は output_text か output[].content[] から取り出す', () => {
  assert.equal(extractText({ output_text: 'やあ' }), 'やあ');
  assert.equal(extractText({ output: [{ content: [{ type: 'output_text', text: 'や' }, { type: 'output_text', text: 'あ' }] }] }), 'やあ');
  assert.equal(extractText({ error: { code: 'x', message: 'y' } }), null);
});

const hintBody = { puzzle: 'p1-normal', stage: 1, digits: '2361', wrongs: ['2361'] };

test('/api/hint はキーが無ければ固定ヒントを返す（AIを呼ばない）', async () => {
  let called = 0;
  const res = await handleHint(post('/api/hint', hintBody), {
    env: {},
    counter: createMemoryCounter(),
    generate: async () => (called++, 'x'),
  });
  assert.deepEqual(await res.json(), { text: puzzleFor(1).hints[0], source: 'fixed', reason: 'not_configured' });
  assert.equal(called, 0);
});

test('/api/hint は検査を通った AI の文だけを返し、失敗や答えの漏れは固定文に戻す', async () => {
  const env = { ADAPTION_API_KEY: 'test-key' };
  const seen: { apiKey: string; model: string }[] = [];
  const ok = await handleHint(post('/api/hint', hintBody), {
    env,
    counter: createMemoryCounter(),
    generate: async (o) => (seen.push({ apiKey: o.apiKey, model: o.model }), '分は60で繰り上がるよ。'),
  });
  assert.deepEqual(await ok.json(), { text: '分は60で繰り上がるよ。', source: 'ai' });
  assert.deepEqual(seen, [{ apiKey: 'test-key', model: 'gemma-4-31b-it' }]);

  const leak = await handleHint(post('/api/hint', hintBody), { env, counter: createMemoryCounter(), generate: async () => '0001だよ' });
  assert.equal((await leak.json()).source, 'fixed');
  const fail = await handleHint(post('/api/hint', hintBody), { env, counter: createMemoryCounter(), generate: async () => null });
  assert.equal((await fail.json()).source, 'fixed');
});

test('/api/hint は回数と1日の上限を超えたら AI を呼ばない', async () => {
  let called = 0;
  const deps: Deps = {
    env: { ADAPTION_API_KEY: 'k', HINT_DAILY_LIMIT: '3' },
    counter: createMemoryCounter(),
    generate: async () => (called++, '分を足してみよう。'),
  };
  const sources: string[] = [];
  for (let i = 0; i < 5; i++) sources.push((await (await handleHint(post('/api/hint', hintBody), deps)).json()).source);
  assert.deepEqual(sources, ['ai', 'ai', 'ai', 'fixed', 'fixed']);
  assert.equal(called, 3);
  // 数えられない置き場所（障害時）でも AI を呼ばない
  const broken: Counter = { durable: true, incr: async () => null, hincr: async () => false };
  const r = await handleHint(post('/api/hint', hintBody), { ...deps, counter: broken });
  assert.equal((await r.json()).source, 'fixed');
});

import { handleRoute } from '../server/handlers.ts';
test('適応出題は指定モデルに数値だけ渡し、許可した形式のみ採用する', async()=>{
  const data={month:2,misses:1,total:1,hints:0,seconds:18};
  const env={ADAPTION_MODEL:'stack/test',ADAPTION_API_KEY:'mock',RATE_LIMIT_SALT:'fixture',ROUTE_DAILY_LIMIT:'2'};
  let calls=0;
  const deps:Deps={counter:fakeStore(),env,generate:async opts=>{
    calls++;
    assert.equal(opts.model,env.ADAPTION_MODEL);
    assert.deepEqual(JSON.parse(opts.input),data);
    return calls===1?'cipher':'<script>';
  }};
  const send=()=>handleRoute(post('/api/route',data),deps).then(r=>r.json());
  assert.equal((await handleRoute(post('/api/route',{...data,answer:'x'}),deps)).status,400);
  assert.equal((await handleRoute(post('/api/route',{...data,month:13}),deps)).status,400);
  assert.deepEqual(await send(),{source:'ai',mode:'cipher'});
  assert.deepEqual(await send(),{source:'local',reason:'bad_output'});
  assert.deepEqual(await send(),{source:'local',reason:'daily_limit'});
  assert.equal(calls,2);
  deps.env={...env,ADAPTION_MODEL:''};
  deps.counter=fakeStore();
  assert.deepEqual(await send(),{source:'local',reason:'no_model'});
  assert.equal(calls,2);
});

import { parseRouteMode } from '../server/handlers.ts';
test('AIの返答は、3語のうち1つだけ含むなら大文字や記号があっても読み取る', () => {
  assert.equal(parseRouteMode('cipher'), 'cipher');
  assert.equal(parseRouteMode(' Guide.\n'), 'guide');
  assert.equal(parseRouteMode('`CLASSIC`'), 'classic');
  assert.equal(parseRouteMode('次は classic です。'), 'classic');
  assert.equal(parseRouteMode('guide or cipher'), null);
  assert.equal(parseRouteMode('guidebook'), null);
  assert.equal(parseRouteMode('<script>'), null);
  assert.equal(parseRouteMode(''), null);
  assert.equal(parseRouteMode(null), null);
});

test('適応出題が local を返すときは、設定や状況に応じた理由を返す', async () => {
  const data={month:3,misses:0,total:0,hints:0,seconds:12};
  const env={ADAPTION_MODEL:'stack/test',ADAPTION_API_KEY:'mock',RATE_LIMIT_SALT:'fixture'};
  const ask=async(e:Record<string,string|undefined>,extra:Partial<Deps>={})=>
    (await handleRoute(post('/api/route',data),{counter:fakeStore(),env:e,generate:async()=>'classic',...extra})).json();
  assert.deepEqual(await ask({...env,AI_HINTS:'off'}),{source:'local',reason:'disabled'});
  assert.deepEqual(await ask({...env,ADAPTION_MODEL:'  '}),{source:'local',reason:'no_model'});
  assert.deepEqual(await ask({...env,ADAPTION_API_KEY:undefined}),{source:'local',reason:'no_api_key'});
  assert.deepEqual(await ask({...env,RATE_LIMIT_SALT:''}),{source:'local',reason:'no_salt'});
  assert.deepEqual(await ask(env,{counter:{durable:false,incr:async()=>1,hincr:async()=>false}}),{source:'local',reason:'no_counter'});
  assert.deepEqual(await ask(env,{counter:{durable:true,incr:async()=>null,hincr:async()=>false}}),{source:'local',reason:'no_counter'});
  assert.deepEqual(await ask({...env,ROUTE_DAILY_LIMIT:'0'}),{source:'local',reason:'bad_limit'});
  assert.deepEqual(await ask(env,{counter:{durable:true,incr:async()=>25,hincr:async()=>false}}),{source:'local',reason:'rate_limited'});
  assert.deepEqual(await ask(env,{generate:async()=>null}),{source:'local',reason:'ai_failed'});
  assert.deepEqual(await ask(env,{generate:async()=>{throw new Error('x');}}),{source:'local',reason:'ai_failed'});
  assert.deepEqual(await ask(env,{generate:async()=>'Classic.'}),{source:'ai',mode:'classic'});
  assert.deepEqual(await ask({...env,ADAPTION_MODEL:' stack/test '},{generate:async o=>{assert.equal(o.model,'stack/test');return 'guide';}}),{source:'ai',mode:'guide'});
});

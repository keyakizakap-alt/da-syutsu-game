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
  assert.deepEqual(await send(),{source:'local',reason:'format'});
  assert.deepEqual(await send(),{source:'local',reason:'limit'});
  assert.equal(calls,2);
  deps.env={...env,ADAPTION_API_KEY:''};
  deps.counter=fakeStore();
  assert.deepEqual(await send(),{source:'local',reason:'setup'});
  assert.equal(calls,2);
});

import {generateText} from '../server/adaption.ts';
import {parsePlan} from '../server/plan.ts';
test('出題形式の表記揺れと不正な応答',()=>{
  for(const raw of [' **GUIDE** ','回答：二択です。','{"completion":"guide"}','```json\n{"mode":"guide"}\n```'])
    assert.deepEqual(parsePlan(raw),{mode:'guide'});
  for(const raw of ['guide or cipher','<script>','null','{"mode":"constructor"}','["classic"]'])
    assert.equal(parsePlan(raw),undefined);
  assert.deepEqual(parsePlan('{"mode":"classic","kind":"date","day":31,"step":1}'),{mode:'classic'});
});
test('上流の障害を識別し本文・秘密値は返さない',async()=>{
  const data={month:2,misses:1,total:1,hints:0,seconds:18};
  const env={ADAPTION_MODEL:'stack/test',ADAPTION_API_KEY:'mock',RATE_LIMIT_SALT:'fixture'};
  for(const [status,why,expected] of [[400,'request',502],[401,'auth',502],[403,'auth',502],[404,'model',502],[429,'busy',429],[500,'upstream',502],[200,'empty',502]] as const){
    const response=await handleRoute(post('/api/route',data),{env,counter:fakeStore(),generate:opts=>generateText({...opts,fetchImpl:async()=>new Response('{"detail":"private"}',{status})})});
    assert.equal(response.status,expected);
    assert.deepEqual(await response.json(),{source:'local',reason:why});
  }
  const ticket={kind:'clock',day:19,step:1};
  const send=(generate:Deps['generate'])=>handleRoute(post('/api/route',data),{env,counter:fakeStore(),generate});
  const response=await send(async()=>JSON.stringify({...ticket,mode:'Classic',text:'unused'}));
  assert.deepEqual(await response.json(),{source:'ai',mode:'classic',ticket});
  assert.equal((await send(async o=>{o.onFailure?.('timeout');return null})).status,504);
  assert.equal((await handleRoute(post('/api/route',data),{env,counter:createMemoryCounter()})).status,503);
});

import {handleChat} from '../server/chat.ts';
const chatBody={scene:'2月 雪と氷の駅',history:[['ユキ？','うん、ここにいるよ。']],message:'どこを見る？'};
function chatDeps():Deps{
  return {env:{ADAPTION_API_KEY:'fixture',RATE_LIMIT_SALT:'test'},counter:fakeStore(),generate:async()=> '掲示を見てね。'};
}
test('ユキは今の駅と直近の会話を受け取る',async()=>{
  const deps=chatDeps();
  deps.generate=async opts=>{
    assert.deepEqual(JSON.parse(opts.input),chatBody);
    assert.equal(opts.chat,true);
    return '掲示を見てね。';
  };
  const r=await handleChat(post('/api/chat',chatBody),deps);
  assert.deepEqual(await r.json(),{text:'掲示を見てね。'});
});
test('不正な会話や別サイトからの送信、上限超過は推論前に止める',async()=>{
  const deps=chatDeps();
  let calls=0;
  deps.generate=async()=>{calls++;return 'こんにちは。'};
  for(const patch of [{message:'  '},{message:'問'.repeat(241)},{history:[['test']]},{history:[...chatBody.history,...chatBody.history,...chatBody.history]},{model:'fake'}])
    assert.equal((await handleChat(post('/api/chat',{...chatBody,...patch}),deps)).status,400);
  assert.equal((await handleChat(post('/api/chat',chatBody,{origin:'https://other.example'}),deps)).status,403);
  deps.env.CHAT_DAILY_LIMIT='1';
  const ask=()=>handleChat(post('/api/chat',chatBody),deps);
  assert.equal((await ask()).status,200);
  assert.equal((await ask()).status,429);
  deps.env.AI_HINTS='off';
  assert.equal((await ask()).status,503);
  assert.equal(calls,1);
});
test('会話の障害時に架空の返信や内部情報を返さない',async()=>{
  for(const reply of ['0000','https://example.com','<script>',null]){
    const r=await handleChat(post('/api/chat',chatBody),{...chatDeps(),generate:async()=>reply});
    assert.equal(r.status,502);
    assert.deepEqual(await r.json(),{error:'unavailable'});
  }
});
test('会話に混じった種類の簡体字を日本語表記にする',async()=>{
  const r=await handleChat(post('/api/chat',chatBody),{...chatDeps(),generate:async()=> '三种类の数を足そう。'});
  assert.deepEqual(await r.json(),{text:'三種類の数を足そう。'});
});

import {canVisit,fallbackPoem,readPoem,words} from '../src/core/memory.ts';
test('13月駅の条件と折句の読み取り',()=>{
  const j={memories:[],talks:0,secret:''},h=[1,...Array(11).fill(0)];
  assert.equal(canVisit(j,h),false);
  assert.equal(canVisit(j,Array(12).fill(0)),true);
  assert.equal(canVisit({...j,talks:2},h),true);
  assert.equal(canVisit({...j,memories:[{place:'車内',words:'海'}]},h),true);
  words.forEach((w,i)=>assert.equal(fallbackPoem(i).answer,w));
  assert.equal(readPoem('あああ\nししし\nたたた\n余計な行'),undefined);
  assert.equal(readPoem('波の音\n風の音\n鳥の声'),undefined);
});
test('手紙には選んだ記憶と回答だけを渡し、不正な入力は生成前に拒否',async()=>{
  const story={kind:'letter',misses:1,hints:Array(12).fill(0),memories:[{place:'車内',words:'海'}],release:'迷い',word:'よあけ'};
  const deps=chatDeps();
  let calls=0;
  deps.generate=async o=>{
    calls++;
    const body=JSON.parse(o.input);
    assert.equal(body.置いていくもの,'迷い');
    assert.deepEqual(body.預かった言葉,story.memories);
    assert.equal(body.隠し駅の答え,'よあけ');
    return 'きみと見た海を覚えているよ。';
  };
  const send=(patch:object)=>handleChat(post('/api/chat',{...story,...patch}),deps);
  assert.equal((await send({})).status,200);
  for(const patch of [{kind:'poem'},{release:'海'.repeat(141)},{hints:[]},{misses:-1},{memories:Array(4).fill(story.memories[0])},{model:'other'}])
    assert.equal((await send(patch)).status,400);
  assert.equal(calls,1);
});

test('AIの三行を全6種の折句に整え、年号を含む手紙や改行を処理する',async()=>{
  const deps=chatDeps();
  const send=async(kind:string,misses:number,reply:string)=>{
    deps.generate=async()=>reply;
    return handleChat(post('/api/chat',{kind,misses,memories:[],hints:Array(12).fill(0),word:'',release:''}),deps);
  };
  for(const [i,w] of words.entries()){
    const res=await send('poem',i,'夏の波が揺れる。\r\nレールが鳴る。\r\n日が昇る。');
    const poem=readPoem((await res.json()).text);
    assert.equal(poem?.answer,w);
    assert.ok(poem?.lines[0].includes('夏の波'));
  }
  assert.equal((await send('letter',1,'2026の旅を覚えてる。\r\nいってらっしゃい。')).status,200);
  assert.equal((await send('poem',2,'一行だけ')).status,502);
});

test('出題専用モデルがなくても会話用モデルで切符を決め、停止設定は守る', async () => {
  for (const model of ['stack/custom', '']) {
    const data = {month:2, misses:2, total:2, hints:1, seconds:40};
    const deps: Deps = {
      env:{ADAPTION_API_KEY:'mock', RATE_LIMIT_SALT:'fixture', ADAPTION_CHAT_MODEL:model},
      counter:fakeStore(),
      generate:async opts=>{
        assert.equal(opts.model,model || 'stack/qwen4-35b-a3b');
        assert.equal(opts.chat,true);
        assert.deepEqual(JSON.parse(opts.input),data);
        return '{"mode":"guide","kind":"date","day":10,"step":3}';
      }
    };
    const send=()=>handleRoute(post('/api/route',data),deps).then(r=>r.json());
    assert.deepEqual(await send(),{source:'ai',mode:'guide',ticket:{kind:'date',day:10,step:3}});
    deps.env.ROUTE_DAILY_LIMIT='0';
    assert.deepEqual(await send(),{source:'local',reason:'disabled'});
    deps.env.ROUTE_DAILY_LIMIT='10';
    deps.env.AI_HINTS='off';
    assert.deepEqual(await send(),{source:'local',reason:'disabled'});
  }
});

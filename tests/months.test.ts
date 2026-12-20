// 2026年 12か月の駅（改訂 v1.3）の回帰テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { step, initialState, totalHints, MESSAGES, type GameState, type Action } from '../src/core/game.ts';
import {
  STATIONS,
  STATION_COUNT,
  ROUTE_TEXT,
  completedRoute,
  normalizeAnswer,
  titleFor,
  formatDuration,
} from '../src/core/months.ts';
import { parseSaved, serialize } from '../src/core/save.ts';

const run = (state: GameState, ...actions: Action[]) => actions.reduce((s, a) => step(s, a).state, state);
const solveAll = (s: GameState) => {
  let st = run(s, { type: 'openStation', now: 0 });
  for (let i = 0; i < STATION_COUNT; i++) {
    st = run(st, { type: 'answerStation', value: STATIONS[i].answer }, { type: 'nextStation' });
  }
  return st;
};

test('駅は1月から12月まで12個、月の順で並ぶ', () => {
  assert.equal(STATION_COUNT, 12);
  STATIONS.forEach((st, i) => {
    assert.equal(st.month, i + 1);
    assert.equal(st.hints.length, 3);
    if (st.kind === 'choice') assert.ok(st.choices?.includes(st.answer), `${st.month}月の正解が選択肢にある`);
    else assert.match(st.answer, /^[0-9]+$/);
    for (const w of Object.keys(st.wrongs ?? {})) assert.notEqual(normalizeAnswer(st, w), st.answer);
  });
});

test('数字の答えは計算で確かめられる', () => {
  const by = (m: number) => STATIONS[m - 1].answer;
  assert.equal(by(2), String(5 + 7 + 12)); // 冬季五輪のメダル
  assert.equal(by(6), String(48 / 4)); // W杯のグループ
  assert.equal(by(9), String(2026 - 32)); // 32年ぶり
  assert.equal(by(10), String(78 + 5)); // 金メダル
  // 2026年5月2日は土曜日、6日（水）までの5連休
  assert.equal(new Date(Date.UTC(2026, 4, 2)).getUTCDay(), 6);
  assert.equal(new Date(Date.UTC(2026, 4, 6)).getUTCDay(), 3);
  assert.equal(by(5), '5');
});

test('数字の入力は全角・先頭の0を受け、数字以外は台詞だけ', () => {
  const feb = STATIONS[1];
  assert.equal(normalizeAnswer(feb, '２４'), '24');
  assert.equal(normalizeAnswer(feb, '024'), '24');
  assert.equal(normalizeAnswer(feb, 'abc'), '');
  const s = run(initialState(), { type: 'openStation' }, { type: 'answerStation', value: '丙午' }, { type: 'nextStation' });
  const r = step(s, { type: 'answerStation', value: '' });
  assert.equal(r.message, ROUTE_TEXT.numberEmpty);
  assert.equal(r.changed, false);
});

test('駅の謎：外すと専用の台詞、正解で次の月へ。先の駅には答えられない', () => {
  let s = step(initialState(), { type: 'openStation', now: 500 }).state;
  assert.equal(s.scene, 'M');
  assert.equal(s.route.startAt, 500);
  const wrong = step(s, { type: 'answerStation', value: '乙巳' });
  assert.equal(wrong.message, STATIONS[0].wrongs?.['乙巳']);
  assert.equal(wrong.state.route.misses, 1);
  assert.deepEqual(wrong.effects, ['miss']);
  // 選択肢に無い値は無視する
  assert.equal(step(s, { type: 'answerStation', value: '戊申' }).changed, false);
  const ok = step(wrong.state, { type: 'answerStation', value: '丙午' });
  assert.equal(ok.state.route.cleared, 1);
  assert.deepEqual(ok.effects, ['stamp']);
  assert.ok(ok.message?.includes('2月'));
  // 解いた駅にもう一度答えても変わらない
  assert.equal(step(ok.state, { type: 'answerStation', value: '丙午' }).changed, false);
  s = step(ok.state, { type: 'nextStation' }).state;
  assert.equal(s.route.view, 1);
  assert.equal(step(s, { type: 'nextStation' }).changed, false, '解くまで先に進めない');
});

test('12の駅を通るまで、切符があっても錠には進めない', () => {
  const s = { ...initialState(), ticket: true };
  const r = step(s, { type: 'inspectLock' });
  assert.equal(r.state.scene, 'S1');
  assert.equal(r.message, ROUTE_TEXT.needStations);
  const done = solveAll(s);
  assert.equal(done.scene, 'S1', '12月のあと「次へ」で車内に戻る');
  assert.equal(done.route.cleared, 12);
  assert.equal(step(done, { type: 'inspectLock' }).state.scene, 'S3');
});

test('ヒントは駅ごとに3段まで。合計に数える', () => {
  let s = run(initialState(), { type: 'openStation' });
  const h = [1, 2, 3, 4].map(() => {
    const r = step(s, { type: 'askHint' });
    s = r.state;
    return r.message;
  });
  assert.deepEqual(h, [...STATIONS[0].hints, STATIONS[0].hints[2]].map((t, i) => `【ヒント ${Math.min(i + 1, 3)}/3】${t}`));
  assert.equal(s.route.hints[0], 3);
  s = run(s, { type: 'answerStation', value: '丙午' }, { type: 'nextStation' }, { type: 'askHint' });
  assert.equal(s.route.hints[1], 1);
  assert.equal(totalHints(s), 4);
});

test('車内のヒントは 切符 → 駅 → 錠 の順', () => {
  const hint = (s: GameState) => step(s, { type: 'askHint' }).message;
  assert.equal(hint(initialState()), MESSAGES.hintS1NoTicket);
  assert.equal(hint({ ...initialState(), ticket: true }), ROUTE_TEXT.needStationsHint);
  assert.equal(hint({ ...initialState(), ticket: true, route: completedRoute() }), MESSAGES.hintS1WithTicket);
});

test('降車で所要時間を記録し、称号が決まる', () => {
  let s = solveAll({ ...initialState(), ticket: true });
  s = run(s, { type: 'inspectLock' }, ...'0000'.split('').map((v, i) => ({ type: 'setDigit', index: i, value: Number(v) }) as Action), { type: 'unlock' });
  assert.equal(s.scene, 'S4');
  s = step(s, { type: 'alight', now: 300_000 }).state;
  assert.equal(s.route.clearMs, 300_000);
  assert.equal(titleFor(0, 0, 300_000).name, '丙午の駿馬');
  assert.equal(titleFor(0, 0, 600_000).name, '2026年の生き字引');
  assert.equal(titleFor(10, 5, null).name, 'ゆく年の旅人');
  assert.equal(titleFor(20, 0, null).name, 'くる年の乗客');
  assert.equal(formatDuration(192_000), '3分12秒');
  assert.equal(formatDuration(null), '—');
});

test('記録 v4 は駅の途中も復元し、v3 の謎の画面は車内に戻して読む', () => {
  const mid = run(initialState(), { type: 'openStation', now: 1000 }, { type: 'answerStation', value: '丙午', now: 2000 }, { type: 'nextStation', now: 3000 });
  assert.deepEqual(parseSaved(serialize(mid)), { kind: 'ok', state: mid });
  const v3 = JSON.stringify({
    version: 3, scene: 'E', ticket: false, digits: '2350', hint: 0, sound: false, level: 0, wrongs: [], lockAt: null, solveMs: null,
    rally: { stamps: [], found: [], eto: [0, 0], etoHint: 0, calHint: 0, misses: 0, startAt: null, clearMs: null },
  });
  const r = parseSaved(v3);
  assert.equal(r.kind, 'ok');
  if (r.kind === 'ok') {
    assert.equal(r.state.scene, 'S1');
    assert.equal(r.state.route.cleared, 0);
  }
});

import { lampLevel, lampState, initialRoute } from '../src/core/months.ts';
test('lampLevel: 誤答とヒントで減り、通過で戻り、0〜100に収まる', () => {
  const r = { ...initialRoute(), fuel: undefined }; // 燃料の記録がない古い保存は概算で読む
  assert.equal(lampLevel(r), 100);
  assert.equal(lampLevel({ ...r, misses: 2 }), 84);
  assert.equal(lampLevel({ ...r, misses: 2, cleared: 4 }), 96);
  assert.equal(lampLevel({ ...r, hints: r.hints.map((_, i) => (i === 0 ? 3 : 0)) }), 88);
  assert.equal(lampLevel({ ...r, misses: 99 }), 0);
  assert.equal(lampState(100), 'bright');
  assert.equal(lampState(45), 'dim');
  assert.equal(lampState(0), 'low');
});

import { fuelRank } from '../src/core/months.ts';
test('fuelRank: 残量で記念乗車券が金・銀・普通の3段階に変わる', () => {
  assert.equal(fuelRank(100).tier, 'gold');
  assert.equal(fuelRank(70).tier, 'gold');
  assert.equal(fuelRank(69).tier, 'silver');
  assert.equal(fuelRank(30).tier, 'silver');
  assert.equal(fuelRank(29).tier, 'plain');
  assert.equal(fuelRank(0).tier, 'plain');
});

// 燃料：どの駅でも、ヒントと誤答で減り、正解で戻る（満タン付近で回復が貯まらない）
test('燃料：全12駅で、ヒントは4%減り、誤答は8%減り、正解で3%戻る', () => {
  const fuel = (s: GameState) => lampLevel(s.route);
  let s = run(initialState(), { type: 'openStation', now: 0 });
  for (let i = 0; i < STATION_COUNT; i++) {
    const st = STATIONS[i];
    // 満タンのときの正解は100のまま。次の駅の減りがその場で見える
    const hintBefore = fuel(s);
    s = run(s, { type: 'askHint' });
    assert.equal(fuel(s), Math.max(0, hintBefore - 4), `${i + 1}月：ヒント1段で減る`);
    const afterHint = fuel(s);
    s = run(s, { type: 'askHint' });
    assert.equal(fuel(s), Math.max(0, afterHint - 4), `${i + 1}月：ヒント2段でも減る`);
    const beforeMiss = fuel(s);
    const wrong = st.kind === 'choice' ? st.choices!.find((c) => c !== st.answer)! : String((Number(st.answer) + 1) % 10000);
    s = run(s, { type: 'answerStation', value: wrong });
    assert.equal(fuel(s), Math.max(0, beforeMiss - 8), `${i + 1}月：誤答で減る`);
    const beforeOk = fuel(s);
    s = run(s, { type: 'answerStation', value: st.answer });
    assert.equal(fuel(s), Math.min(100, beforeOk + 3), `${i + 1}月：正解で戻る`);
    s = run(s, { type: 'nextStation' });
  }
});
test('燃料：満タンでの正解は余りを貯めない（正解の直後の誤答がそのまま見える）', () => {
  let s = run(initialState(), { type: 'openStation' });
  for (let i = 0; i < 5; i++) s = run(s, { type: 'answerStation', value: STATIONS[i].answer }, { type: 'nextStation' });
  assert.equal(lampLevel(s.route), 100);
  const st = STATIONS[5];
  const wrong = st.kind === 'choice' ? st.choices!.find((c) => c !== st.answer)! : String((Number(st.answer) + 1) % 10000);
  s = run(s, { type: 'answerStation', value: wrong });
  assert.equal(lampLevel(s.route), 92);
  s = run(s, { type: 'askHint' });
  assert.equal(lampLevel(s.route), 88);
});
test('燃料：3段目の次のヒントは減らない／保存で残る／古い記録は概算で読む', () => {
  let s = run(initialState(), { type: 'openStation' }, { type: 'askHint' }, { type: 'askHint' }, { type: 'askHint' });
  assert.equal(lampLevel(s.route), 88);
  s = run(s, { type: 'askHint' });
  assert.equal(lampLevel(s.route), 88, '3段目より先は減らさない');
  const json = serialize(s);
  const back = parseSaved(json);
  assert.equal(back.kind, 'ok');
  if (back.kind === 'ok') assert.equal(lampLevel(back.state.route), 88);
  const old = JSON.parse(json);
  delete old.route.fuel;
  const loaded = parseSaved(JSON.stringify(old));
  if (loaded.kind === 'ok') assert.equal(lampLevel(loaded.state.route), 88);
});   
test('基本12問は検証した正解だけを受け付け、駅名では答えを明かさない',()=>{
  const expected=['丙午','24','ベネズエラ','酷暑日','5','12','スペイン','108','1994','83','目印チャーム','りくりゅう'];
  STATIONS.forEach((s,i)=>{
    assert.equal(s.answer,expected[i]);
    assert.ok(!s.name.includes(s.answer));
    if(s.choices){
      assert.equal(new Set(s.choices).size,s.choices.length);
      assert.deepEqual(s.choices.filter(c=>normalizeAnswer(s,c)===s.answer),[expected[i]]);
    }
    const state={...initialState(),scene:'M' as const,route:{...initialState().route,view:i,cleared:i}};
    for(const value of s.choices??[expected[i],String(Number(expected[i])+1)]){
      const result=step(state,{type:'answerStation',value});
      assert.equal(result.state.route.cleared,i+Number(value===expected[i]));
    }
  });
});

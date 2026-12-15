// 2026年スタンプラリー（改訂 v1.2）の回帰テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { step, initialState, totalHints, MESSAGES, type GameState, type Action } from '../src/core/game.ts';
import {
  etoOf,
  etoName,
  etoReading,
  ETO_ANSWER,
  CAL_ANSWER,
  RALLY_TEXT,
  FINDS,
  titleFor,
  formatDuration,
  completedRally,
} from '../src/core/rally.ts';
import { parseSaved, serialize } from '../src/core/save.ts';

const run = (state: GameState, ...actions: Action[]) => actions.reduce((s, a) => step(s, a).state, state);

test('干支の計算：2026年は丙午、2025年は乙巳、1966年も丙午', () => {
  assert.equal(etoName(etoOf(2026)), '丙午');
  assert.equal(etoReading(etoOf(2026)), 'ひのえうま');
  assert.equal(etoName(etoOf(2025)), '乙巳');
  assert.equal(etoName(etoOf(1966)), '丙午');
  assert.equal(etoName(etoOf(1984)), '甲子');
  assert.deepEqual(ETO_ANSWER, [2, 6]);
});

test('曜日：2026年1月1日と12月31日はどちらも木曜日', () => {
  assert.equal(new Date(Date.UTC(2026, 0, 1)).getUTCDay(), 4);
  assert.equal(new Date(Date.UTC(2026, 11, 31)).getUTCDay(), CAL_ANSWER);
  assert.equal(new Date(Date.UTC(2027, 0, 1)).getUTCDay(), 5);
});

test('スタンプが3つそろうまで、切符があっても錠には進めない', () => {
  const s = { ...initialState(), ticket: true };
  const r = step(s, { type: 'inspectLock' });
  assert.equal(r.state.scene, 'S1');
  assert.equal(r.message, RALLY_TEXT.needStamps);
  const ok = step({ ...s, rally: completedRally() }, { type: 'inspectLock' });
  assert.equal(ok.state.scene, 'S3');
});

test('丙午の暦：乙巳は専用の台詞、丙午でスタンプ、押した後は回せない', () => {
  let s = step(initialState(), { type: 'openEto', now: 1000 }).state;
  assert.equal(s.scene, 'E');
  assert.equal(s.rally.startAt, 1000, '最初の操作で開始時刻');
  // 甲子 → 乙巳（十干+1、十二支+5）
  s = run(s, { type: 'cycleEto', ring: 0, delta: 1 }, ...Array(5).fill({ type: 'cycleEto', ring: 1, delta: 1 }));
  const wrong = step(s, { type: 'submitEto' });
  assert.equal(wrong.message, RALLY_TEXT.etoWrongLast);
  assert.equal(wrong.state.rally.misses, 1);
  s = run(wrong.state, { type: 'cycleEto', ring: 0, delta: 1 }, { type: 'cycleEto', ring: 1, delta: 1 });
  const done = step(s, { type: 'submitEto' });
  assert.deepEqual(done.state.rally.stamps, ['eto']);
  assert.deepEqual(done.effects, ['stamp']);
  assert.equal(step(done.state, { type: 'cycleEto', ring: 0, delta: 1 }).changed, false);
  // 十二支は 亥 → 子 と循環する
  const back = step(step(initialState(), { type: 'openEto' }).state, { type: 'cycleEto', ring: 1, delta: -1 });
  assert.deepEqual(back.state.rally.eto, [0, 11]);
});

test('大晦日の手帳：金曜は「次の元日」、木曜でスタンプ', () => {
  const s = step(initialState(), { type: 'openCal' }).state;
  assert.equal(step(s, { type: 'chooseDay', day: 5 }).message, RALLY_TEXT.calWrongNext);
  assert.equal(step(s, { type: 'chooseDay', day: 3 }).message, RALLY_TEXT.calWrong);
  assert.equal(step(s, { type: 'chooseDay', day: 9 }).changed, false);
  const done = step(s, { type: 'chooseDay', day: 4 });
  assert.deepEqual(done.state.rally.stamps, ['cal']);
});

test('2026を探す：4つで1つのスタンプ、同じものは二度数えない、小ネタを話す', () => {
  let s = initialState();
  const first = step(s, { type: 'findDigit', id: 'f6' });
  assert.match(first.message!, /丙午/);
  assert.equal(first.speaker, 'bird');
  assert.equal(step(first.state, { type: 'findDigit', id: 'f6' }).changed, false);
  s = run(s, ...FINDS.slice(0, 3).map((id) => ({ type: 'findDigit', id }) as Action));
  assert.deepEqual(s.rally.stamps, []);
  const last = step(s, { type: 'findDigit', id: 'f6' });
  assert.deepEqual(last.state.rally.stamps, ['find']);
  assert.equal(last.message, RALLY_TEXT.findSolved);
  // 謎の画面では探せない
  assert.equal(step({ ...s, scene: 'E' }, { type: 'findDigit', id: 'f6' }).changed, false);
});

test('3つ目のスタンプで「そろった」と知らせ、ヒントは謎ごとに数える', () => {
  let s: GameState = { ...initialState(), rally: { ...completedRally(), stamps: ['eto', 'find'] } };
  s = step(s, { type: 'openCal' }).state;
  s = run(s, { type: 'askHint' }, { type: 'askHint' });
  assert.equal(s.rally.calHint, 2);
  const r = step(s, { type: 'chooseDay', day: 4 });
  assert.ok(r.message!.endsWith(RALLY_TEXT.allStamps));
  assert.equal(totalHints(r.state), 2);
  assert.equal(step(r.state, { type: 'backToCabin' }).state.scene, 'S1');
});

test('S1 のヒントは、切符 → 足りないスタンプ → 隠れ数字 → 錠 の順に案内する', () => {
  const hint = (s: GameState) => step(s, { type: 'askHint' }).message;
  assert.equal(hint(initialState()), MESSAGES.hintS1NoTicket);
  const t = { ...initialState(), ticket: true };
  assert.equal(hint(t), RALLY_TEXT.needStampsHint);
  assert.equal(hint({ ...t, rally: { ...completedRally(), stamps: ['eto', 'cal'], found: [] } }), RALLY_TEXT.findHint);
  assert.equal(hint({ ...t, rally: completedRally() }), MESSAGES.hintS1WithTicket);
});

test('降車で全体の時間を記録し、称号を決める', () => {
  const s4: GameState = {
    ...initialState(),
    scene: 'S4',
    ticket: true,
    digits: '0000',
    rally: { ...completedRally(), startAt: 0 },
  };
  const s5 = step(s4, { type: 'alight', now: 200_000 }).state;
  assert.equal(s5.rally.clearMs, 200_000);
  assert.equal(titleFor(0, 0, 200_000).name, '丙午の駿馬');
  assert.equal(titleFor(0, 0, 300_000).name, '大晦日の名車掌');
  assert.equal(titleFor(5, 3, 100_000).name, 'ゆく年の旅人');
  assert.equal(titleFor(9, 0, 100_000).name, 'くる年の乗客');
  assert.equal(formatDuration(192_400), '3分12秒');
  assert.equal(formatDuration(null), '—');
});

test('v3 の記録は往復でき、謎の画面（切符なし）も復元できる', () => {
  const s = step(initialState(), { type: 'openEto' }).state;
  assert.deepEqual(parseSaved(serialize(s)), { kind: 'ok', state: s });
});

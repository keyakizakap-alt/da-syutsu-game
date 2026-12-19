// 受け入れ条件（仕様書 p.7）のうち、判定ロジックで確かめられる項目の回帰テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { step, initialState, MESSAGES, displayDate, type GameState, type Action } from '../src/core/game.ts';
import { puzzleFor } from '../src/core/puzzles.ts';
import { initialRoute, completedRoute } from '../src/core/months.ts';

const EASY = puzzleFor(0);

const run = (state: GameState, ...actions: Action[]) =>
  actions.reduce((s, a) => step(s, a).state, state);

const atS3 = (digits = '2350'): GameState => ({ ...initialState(), scene: 'S3', ticket: true, digits });

test('初期状態は S1・切符なし・2350・ヒント0・消音、日付は12月32日', () => {
  const s = initialState();
  assert.deepEqual(s, {
    scene: 'S1',
    ticket: false,
    digits: '2350',
    hint: 0,
    sound: false,
    level: 0,
    wrongs: [],
    lockAt: null,
    solveMs: null,
    route: initialRoute(),
  });
  assert.equal(displayDate(s), '2026.12.32');
});

test('切符を拾う前に錠を押しても入力画面へ進まず、座席を強調する', () => {
  const r = step(initialState(), { type: 'inspectLock' });
  assert.equal(r.state.scene, 'S1');
  assert.equal(r.message, MESSAGES.lockedNoTicket);
  assert.deepEqual(r.effects, ['highlightSeat']);
});

test('S1 のヒントは「ぼくの足もとを見て」', () => {
  assert.equal(step(initialState(), { type: 'askHint' }).message, MESSAGES.hintS1NoTicket);
});

test('切符を拾うと S2、拾った後は錠から直接 S3 へ進む', () => {
  const s2 = step({ ...initialState(), route: completedRoute() }, { type: 'inspectTicket' });
  assert.equal(s2.state.scene, 'S2');
  assert.equal(s2.state.ticket, true);
  const s1 = step(s2.state, { type: 'backToCabin' }).state;
  assert.equal(s1.scene, 'S1');
  assert.equal(step(s1, { type: 'inspectLock' }).state.scene, 'S3');
  assert.equal(step(s2.state, { type: 'inspectLock' }).state.scene, 'S3');
});

test('切符を二度調べても増えない（真偽値のまま）', () => {
  const s = run(initialState(), { type: 'inspectTicket' }, { type: 'backToCabin' }, { type: 'inspectTicket' });
  assert.equal(s.ticket, true);
  assert.equal(step(run(initialState(), { type: 'inspectTicket' }, { type: 'backToCabin' }), { type: 'inspectTicket' }).message, MESSAGES.ticketAgain);
});

test('2350 と 2359 では開かず、入力は残る', () => {
  const a = step(atS3('2350'), { type: 'unlock' });
  assert.equal(a.state.scene, 'S3');
  assert.equal(a.state.digits, '2350');
  assert.equal(a.message, MESSAGES.wrongOther);
  const b = step(atS3('2359'), { type: 'unlock' });
  assert.equal(b.state.scene, 'S3');
  assert.equal(b.message, 'それは発車時刻。あと1分進めよう。');
});

test('0000 と 2400 はそれぞれ一度だけ S4 へ進み、0000 に統一される', () => {
  for (const d of ['0000', '2400']) {
    const r = step(atS3(d), { type: 'unlock' });
    assert.equal(r.state.scene, 'S4');
    assert.equal(r.state.digits, '0000');
    assert.deepEqual(r.effects, ['unlockSequence']);
    // 連打しても二度目は何も起きない
    const again = step(r.state, { type: 'unlock' });
    assert.equal(again.changed, false);
    assert.deepEqual(again.effects, []);
  }
});

test('桁は 9 の次が 0、0 の前が 9 で、隣の桁に繰り上げない', () => {
  const up = step(atS3('2359'), { type: 'cycleDigit', index: 3, delta: 1 }).state;
  assert.equal(up.digits, '2350');
  const down = step(atS3('0000'), { type: 'cycleDigit', index: 0, delta: -1 }).state;
  assert.equal(down.digits, '9000');
});

test('数字キー入力は指定した桁だけを変える', () => {
  assert.equal(step(atS3('2350'), { type: 'setDigit', index: 1, value: 7 }).state.digits, '2750');
  assert.equal(step(atS3('2350'), { type: 'setDigit', index: 1, value: 12 }).changed, false);
});

test('ヒントを4回開いても3段階目を維持する', () => {
  let s = atS3();
  const msgs: string[] = [];
  for (let i = 0; i < 4; i++) {
    const r = step(s, { type: 'askHint' });
    msgs.push(r.message!);
    s = r.state;
  }
  assert.equal(s.hint, 3);
  assert.deepEqual(msgs, [...EASY.hints, EASY.hints[2]].map((t, i) => `【ヒント ${Math.min(i + 1, 3)}/3】${t}`));
});

test('S3 から車内に戻っても、取得状態・入力値・ヒント段階を維持する', () => {
  const s = run(atS3(), { type: 'cycleDigit', index: 2, delta: 1 }, { type: 'askHint' }, { type: 'backToCabin' });
  assert.deepEqual(s, { ...initialState(), scene: 'S1', ticket: true, digits: '2360', hint: 1, route: { ...initialRoute(), fuel: 96 } });
});

test('S4 では車内に戻れず、降車して初めて S5 になる', () => {
  const s4 = step(atS3('0000'), { type: 'unlock' }).state;
  assert.equal(step(s4, { type: 'backToCabin' }).state.scene, 'S4');
  assert.equal(step(s4, { type: 'askHint' }).message, MESSAGES.hintS4);
  assert.equal(displayDate(s4), '2027.01.01');
  assert.equal(step(atS3(), { type: 'alight' }).state.scene, 'S3');
  assert.equal(step(s4, { type: 'alight' }).state.scene, 'S5');
});

test('もう一度乗ると初期状態に戻り、音設定だけを引き継ぐ', () => {
  const s5: GameState = { ...initialState(true), scene: 'S5', ticket: true, digits: '0000', hint: 2, wrongs: ['2359'], solveMs: 120_000 };
  assert.deepEqual(step(s5, { type: 'restart' }).state, { ...initialState(), sound: true });
});

test('S3 以外では桁を変えられない', () => {
  assert.equal(step(initialState(), { type: 'cycleDigit', index: 0, delta: 1 }).changed, false);
});

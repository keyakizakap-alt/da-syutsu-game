// 問題3種と難易度の自動調整（改訂 v1.1）の回帰テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { step, initialState, nextLevel, MESSAGES, sceneMessage, type GameState, type Action } from '../src/core/game.ts';
import { PUZZLES, puzzleFor, normalizeTime, isCorrectFor } from '../src/core/puzzles.ts';
import { completedRoute } from '../src/core/months.ts';

const run = (state: GameState, ...actions: Action[]) => actions.reduce((s, a) => step(s, a).state, state);
const atS3 = (level: 0 | 1 | 2, digits = '2350'): GameState => ({
  ...initialState(false, level),
  scene: 'S3',
  ticket: true,
  digits,
  lockAt: 0,
});

test('3つの問題は、発車時刻に分を足すと答えになる', () => {
  for (const p of PUZZLES) {
    const h = Number(p.departure.slice(0, 2));
    const m = Number(p.departure.slice(2)) + p.minutes;
    const total = (h * 60 + m) % (24 * 60);
    const expected = `${String(Math.floor(total / 60)).padStart(2, '0')}${String(total % 60).padStart(2, '0')}`;
    assert.equal(p.answer, expected, p.id);
    assert.equal(p.hints.length, 3);
    assert.ok(p.hints[2].includes(p.answer), '3段目だけが答えを示す');
    assert.ok(!p.hints[0].includes(p.answer));
  }
  assert.equal(puzzleFor(0).answer, '0000', '難しさ0は仕様書どおり');
});

test('24時台は翌日の0時台と同じとみなす', () => {
  assert.equal(normalizeTime('2400'), '0000');
  assert.equal(normalizeTime('2405'), '0005');
  assert.equal(normalizeTime('2460'), '2460');
  assert.ok(isCorrectFor(puzzleFor(1), '2401'));
  assert.ok(!isCorrectFor(puzzleFor(1), '2361'));
});

test('難しさごとに問題と正解が変わる', () => {
  assert.equal(step(atS3(1, '0000'), { type: 'unlock' }).state.scene, 'S3');
  const r = step(atS3(1, '0001'), { type: 'unlock' });
  assert.equal(r.state.scene, 'S4');
  assert.equal(r.state.digits, '0001');
  assert.equal(step(atS3(2, '2405'), { type: 'unlock' }).state.digits, '0005');
  assert.equal(sceneMessage(atS3(2)).message, puzzleFor(2).intro);
  assert.equal(step(atS3(1), { type: 'askHint' }).message, `【ヒント 1/3】${puzzleFor(1).hints[0]}`);
});

test('外れた入力を覚え、繰り上がり忘れと発車時刻には専用の台詞を出す', () => {
  const a = step(atS3(1, '2361'), { type: 'unlock' });
  assert.equal(a.message, MESSAGES.wrongOverflow);
  assert.deepEqual(a.state.wrongs, ['2361']);
  assert.equal(a.changed, true);
  const b = step(atS3(2, '2345'), { type: 'unlock' });
  assert.equal(b.message, 'それは発車時刻。あと20分進めよう。');
  // 上限を超えたら増やさない
  let s = atS3(0);
  for (let i = 0; i < 25; i++) s = step(s, { type: 'unlock' }).state;
  assert.equal(s.wrongs.length, 20);
});

test('錠を初めて開いた時刻から解錠までの時間を測る', () => {
  const s1: GameState = { ...initialState(), ticket: true, route: completedRoute() };
  const s3 = step(s1, { type: 'inspectLock', now: 10_000 }).state;
  assert.equal(s3.lockAt, 10_000);
  // 車内に戻って開き直しても、最初の時刻のまま
  const again = run(s3, { type: 'backToCabin' }, { type: 'inspectLock', now: 50_000 });
  assert.equal(again.lockAt, 10_000);
  const solved = step({ ...again, digits: '0000' }, { type: 'unlock', now: 70_000 }).state;
  assert.equal(solved.solveMs, 60_000);
  // 時刻が渡されなければ測らない
  assert.equal(step({ ...s1 }, { type: 'inspectLock' }).state.lockAt, null);
});

const cleared = (level: 0 | 1 | 2, extra: Partial<GameState>): GameState => ({
  ...atS3(level, puzzleFor(level).answer),
  scene: 'S5',
  solveMs: 60_000,
  ...extra,
});

test('ヒントなし・誤答なし・90秒以内なら1段上げる（最大2）', () => {
  assert.equal(nextLevel(cleared(0, {})), 1);
  assert.equal(nextLevel(cleared(2, {})), 2);
  assert.equal(nextLevel(cleared(0, { solveMs: 91_000 })), 0);
  assert.equal(nextLevel(cleared(0, { hint: 1 })), 0);
  assert.equal(nextLevel(cleared(0, { solveMs: null })), 0, '測れなければ上げない');
});

test('ヒント3段・誤答3回以上・3分超なら1段下げる（最小0）', () => {
  assert.equal(nextLevel(cleared(2, { hint: 3 })), 1);
  assert.equal(nextLevel(cleared(1, { wrongs: ['1', '2', '3'].map((d) => `000${d}`) })), 0);
  assert.equal(nextLevel(cleared(1, { solveMs: 181_000 })), 0);
  assert.equal(nextLevel(cleared(0, { hint: 3 })), 0);
  assert.equal(nextLevel(cleared(1, { hint: 2, solveMs: 120_000 })), 1, '中間はそのまま');
});

test('途中でやり直したときは、行き詰まっていたら下げる', () => {
  assert.equal(nextLevel({ ...atS3(2), hint: 2 }), 1);
  assert.equal(nextLevel({ ...atS3(2), hint: 1 }), 2);
  assert.equal(nextLevel(initialState(false, 1)), 1);
});

test('もう一度乗ると、調整した難しさで始まり、上下を知らせる', () => {
  const up = step(cleared(0, {}), { type: 'restart' });
  assert.equal(up.state.level, 1);
  assert.deepEqual(up.effects, ['levelUp']);
  assert.deepEqual(up.state.wrongs, []);
  assert.equal(up.state.lockAt, null);
  const down = step(cleared(2, { hint: 3 }), { type: 'restart' });
  assert.equal(down.state.level, 1);
  assert.deepEqual(down.effects, ['levelDown']);
});

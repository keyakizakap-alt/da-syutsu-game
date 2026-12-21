import assert from 'node:assert/strict';
import test from 'node:test';
import { initialState, MAX_WRONGS, step, type GameState } from '../src/core/game.ts';
import { completedRoute } from '../src/core/months.ts';
import { puzzleOrigin, rankedPuzzlePlays, struggleScore, type PuzzlePlay } from '../src/core/puzzle-history.ts';
import { parseSaved, serialize } from '../src/core/save.ts';

function restore(state: GameState): GameState {
  const result = parseSaved(serialize(state));
  assert.equal(result.kind, 'ok');
  return result.state;
}

test('駅の実出題から再訪と再読み込みをまたいで正解まで計測し、次の出題形式を個別に記録する', () => {
  let state = step({ ...initialState(), ticket: true }, { type: 'openStation', now: 1000 }).state;
  const wrong = step(state, { type: 'answerStation', value: '20', now: 2000 });
  state = step(wrong.state, { type: 'askHint' }).state;
  state = step(state, { type: 'backToCabin' }).state;
  state = step(restore(state), { type: 'openStation', now: 3000 }).state;
  state = step(state, { type: 'answerStation', value: '06', now: 6000 }).state;
  assert.deepEqual(state.puzzleHistory, [
    { id: 'station-v2:1:classic', startedAt: 1000, answerMs: 5000, wrongCount: 1, hintCount: 1, cleared: true },
  ]);
  const plan = { index: 1, mode: 'guide' as const, ai: true, ticket: { kind: 'clock' as const, day: 15, step: 3 } };
  state = step({ ...state, route: { ...state.route, plan } }, { type: 'nextStation', now: 6600 }).state;
  const history = restore(state).puzzleHistory!;
  assert.equal(history[1].id, 'station-v2:2:guide:clock:15:3');
  const origin = puzzleOrigin(history[1].id)!;
  assert.equal(origin.month, 2);
  assert.equal(origin.category, '時刻');
  assert.equal(origin.format, 'choice');
  assert.match(origin.solveMethod, /午前0時/);
  assert.equal(rankedPuzzlePlays(history).length, 1);
});

test('旧セーブで既に表示中の謎の過去時間を補わず、以後に開く謎は計測する', () => {
  let state = restore(step(initialState(), { type: 'openStation' }).state);
  state = step(state, { type: 'answerStation', value: '06', now: 10_000 }).state;
  assert.equal(state.route.cleared, 1);
  assert.equal(state.puzzleHistory?.[0].answerMs, null);
  assert.equal(rankedPuzzlePlays(state.puzzleHistory).length, 0);
  state = step(state, { type: 'nextStation', now: 11_000 }).state;
  assert.equal(state.puzzleHistory?.[1].startedAt, 11_000);
  const invalid = { ...state, puzzleHistory: [{ id: 'unknown', startedAt: 0 }] };
  const result = parseSaved(JSON.stringify({ ...invalid, version: 4 }));
  assert.equal(result.kind, 'ok');
  assert.deepEqual(rankedPuzzlePlays(result.state.puzzleHistory), []);
});

test('最後の錠は既存の誤答入力の保存上限を超えても回数を保存する', () => {
  let state = step({ ...initialState(), ticket: true, route: completedRoute() }, { type: 'inspectLock', now: 100 }).state;
  for (let i = 0; i <= MAX_WRONGS; i++) {
    const result = step(state, { type: 'unlock', now: 200 + i });
    assert.equal(result.changed, true);
    state = result.state;
  }
  for (let i = 0; i < 4; i++) state = step(state, { type: 'askHint' }).state;
  state = step({ ...restore(state), digits: '0000' }, { type: 'unlock', now: 1100 }).state;
  assert.equal(state.wrongs.length, MAX_WRONGS);
  assert.deepEqual(state.puzzleHistory?.[0], {
    id: 'v2-p1-easy', startedAt: 100, answerMs: 1000, wrongCount: MAX_WRONGS + 1, hintCount: 3, cleared: true,
  });
  assert.equal(rankedPuzzlePlays(state.puzzleHistory).length, 1);
});

test('苦戦度の時間を180秒までとし、同点なら早い月を優先する', () => {
  const base: PuzzlePlay = { id: 'station-v1:6:classic', startedAt: 0, answerMs: 186_000, cleared: true, wrongCount: 1, hintCount: 2 };
  assert.equal(struggleScore({ ...base, answerMs: 186_000 }) / 60_000, 10);
  const entries = rankedPuzzlePlays([base,
    { ...base, id: 'station-v1:2:classic', answerMs: 180_000 },
    { ...base, id: 'station-v1:3:classic', answerMs: 600, wrongCount: 0 },
    { ...base, id: 'station-v1:4:classic', cleared: false, wrongCount: 20 },
  ]);
  assert.deepEqual(entries.map(item => item.origin.month), [2, 6, 3]);
});

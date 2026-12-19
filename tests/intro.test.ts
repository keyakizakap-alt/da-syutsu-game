// 開始画面の案内文（途中の記録の有無で変わる）
import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../src/core/game.ts';
import { completedRoute } from '../src/core/months.ts';
import { hasProgress, introCopy } from '../src/core/intro.ts';

test('記録がないときは新規の案内', () => {
  assert.equal(introCopy(null).resume, false);
  assert.equal(introCopy(initialState()).resume, false);
  assert.equal(hasProgress(initialState()), false);
});

test('駅を通過していれば続きから', () => {
  const s = initialState();
  const c = introCopy({ ...s, route: { ...s.route, cleared: 3 } });
  assert.equal(c.resume, true);
  assert.match(c.note.join(''), /3駅通過/);
});

test('切符を拾っただけでも続きから', () => {
  assert.equal(introCopy({ ...initialState(), ticket: true }).resume, true);
});

test('到着済みは記念乗車券から再開', () => {
  const c = introCopy({ ...initialState(), scene: 'S5', route: completedRoute() });
  assert.match(c.note.join(''), /記念乗車券/);
});

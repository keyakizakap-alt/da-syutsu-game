// 保存と復旧（仕様書 p.6）の回帰テスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSaved, serialize, createSaveStore, STORAGE_KEY, type KeyValueStore } from '../src/core/save.ts';
import { initialState } from '../src/core/game.ts';

const ok = { scene: 'S3', ticket: true, digits: '2360', hint: 1, sound: false };

test('記録がなければ empty', () => {
  assert.deepEqual(parseSaved(null), { kind: 'empty' });
});

test('正しい記録は復元できる（往復）', () => {
  const r = parseSaved(serialize(ok as never));
  assert.deepEqual(r, { kind: 'ok', state: ok });
});

test('型・範囲が不正な記録は corrupt', () => {
  const bad = [
    '{',
    '[]',
    'null',
    JSON.stringify({ ...ok, scene: 'S6' }),
    JSON.stringify({ ...ok, ticket: 'yes' }),
    JSON.stringify({ ...ok, digits: '236' }),
    JSON.stringify({ ...ok, digits: '２３６０' }),
    JSON.stringify({ ...ok, hint: 4 }),
    JSON.stringify({ ...ok, hint: 1.5 }),
    JSON.stringify({ ...ok, sound: 1 }),
  ];
  for (const raw of bad) assert.deepEqual(parseSaved(raw), { kind: 'corrupt' }, raw);
});

test('S2 以降で切符なし、S4・S5 で 0000 以外は復元しない', () => {
  assert.equal(parseSaved(JSON.stringify({ ...ok, scene: 'S2', ticket: false })).kind, 'corrupt');
  assert.equal(parseSaved(JSON.stringify({ ...ok, scene: 'S4', digits: '2400' })).kind, 'corrupt');
  assert.equal(parseSaved(JSON.stringify({ ...ok, scene: 'S5', digits: '0000' })).kind, 'ok');
});

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

test('保存できる環境では lastTrain.v1 に書き、確認用のキーを残さない', () => {
  const kv = memoryStore();
  let warned = 0;
  const store = createSaveStore(() => kv, () => warned++);
  assert.equal(store.persistent, true);
  assert.equal(store.save(initialState()), true);
  assert.deepEqual([...kv.data.keys()], [STORAGE_KEY]);
  assert.equal(warned, 0);
});

test('保存が拒否されたらメモリ内で続け、通知は一度だけ', () => {
  let warned = 0;
  const denied = createSaveStore(() => {
    throw new Error('SecurityError');
  }, () => warned++);
  assert.equal(denied.persistent, false);
  assert.equal(denied.save(initialState()), false);
  assert.deepEqual(denied.load(), { kind: 'empty' });
  assert.equal(warned, 1);

  // 途中で容量超過になった場合
  const kv = memoryStore();
  let quota = false;
  const flaky: KeyValueStore = { ...kv, setItem: (k, v) => { if (quota && k === STORAGE_KEY) throw new Error('QuotaExceeded'); kv.setItem(k, v); } };
  let warned2 = 0;
  const store = createSaveStore(() => flaky, () => warned2++);
  quota = true;
  assert.equal(store.save(initialState()), false);
  assert.equal(store.save(initialState()), false);
  assert.equal(store.persistent, false);
  assert.equal(warned2, 1);
});

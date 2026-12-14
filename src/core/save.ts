/**
 * 保存と復旧（仕様書 p.6）。
 * localStorage のキーは lastTrain.v1。読み込み時に型と範囲を検査し、
 * 矛盾する記録は復元しない。保存できない環境ではメモリ内で続行する。
 */
import { ANSWER, type GameState, type Scene } from './game.ts';

export const STORAGE_KEY = 'lastTrain.v1';

const SCENES: readonly Scene[] = ['S1', 'S2', 'S3', 'S4', 'S5'];

export type LoadResult =
  | { kind: 'empty' } // 記録なし（初回）
  | { kind: 'ok'; state: GameState }
  | { kind: 'corrupt' }; // 記録を読めない

/** 保存された文字列を検査して状態に戻す */
export function parseSaved(raw: string | null): LoadResult {
  if (raw === null) return { kind: 'empty' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { kind: 'corrupt' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { kind: 'corrupt' };
  const d = data as Record<string, unknown>;

  const { scene, ticket, digits, hint, sound } = d;
  if (typeof scene !== 'string' || !SCENES.includes(scene as Scene)) return { kind: 'corrupt' };
  if (typeof ticket !== 'boolean') return { kind: 'corrupt' };
  if (typeof digits !== 'string' || !/^[0-9]{4}$/.test(digits)) return { kind: 'corrupt' };
  if (typeof hint !== 'number' || !Number.isInteger(hint) || hint < 0 || hint > 3) return { kind: 'corrupt' };
  if (typeof sound !== 'boolean') return { kind: 'corrupt' };

  // 進行と矛盾する組み合わせ
  if (scene !== 'S1' && !ticket) return { kind: 'corrupt' };
  if ((scene === 'S4' || scene === 'S5') && digits !== ANSWER) return { kind: 'corrupt' };

  return { kind: 'ok', state: { scene: scene as Scene, ticket, digits, hint, sound } };
}

export function serialize(state: GameState): string {
  const { scene, ticket, digits, hint, sound } = state;
  return JSON.stringify({ scene, ticket, digits, hint, sound });
}

/** localStorage と同じ形の最小インターフェース（テストで差し替える） */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveStore {
  /** 実際に保存できているか。false ならメモリ内で続行中 */
  readonly persistent: boolean;
  load(): LoadResult;
  save(state: GameState): boolean;
}

/**
 * 保存先を用意する。取得や書き込みが拒否されたら、以後はメモリ内で続ける。
 * onUnavailable は保存できないと分かった最初の一度だけ呼ばれる。
 */
export function createSaveStore(getStore: () => KeyValueStore | null, onUnavailable: () => void): SaveStore {
  let store: KeyValueStore | null = null;
  try {
    store = getStore();
    if (store) {
      // 書き込みできるかを、記録本体に触れずに確かめる
      const probe = `${STORAGE_KEY}.probe`;
      store.setItem(probe, '1');
      store.removeItem(probe);
    }
  } catch {
    store = null;
  }
  let notified = false;
  const fail = () => {
    store = null;
    if (!notified) {
      notified = true;
      onUnavailable();
    }
  };
  if (!store) fail();

  return {
    get persistent() {
      return store !== null;
    },
    load() {
      if (!store) return { kind: 'empty' };
      try {
        return parseSaved(store.getItem(STORAGE_KEY));
      } catch {
        fail();
        return { kind: 'empty' };
      }
    },
    save(state) {
      if (!store) return false;
      try {
        store.setItem(STORAGE_KEY, serialize(state));
        return true;
      } catch {
        fail();
        return false;
      }
    },
  };
}

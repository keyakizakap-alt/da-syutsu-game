/**
 * 保存と復旧（仕様書 p.6、改訂 v1.1 で記録の形を v2 に変更）。
 * localStorage のキーは lastTrain.v2。v2 が無ければ v1 の記録を読み、難しさ 0 として引き継ぐ。
 * 読み込み時に型と範囲を検査し、矛盾する記録は復元しない。保存できない環境ではメモリ内で続行する。
 * 匿名集計への同意は、ゲームの記録とは別のキー（lastTrain.consent）に置く。
 */
import { MAX_WRONGS, type GameState, type Scene } from './game.ts';
import { isLevel, puzzleFor, type Level } from './puzzles.ts';

export const STORAGE_KEY = 'lastTrain.v2';
export const LEGACY_KEY = 'lastTrain.v1';
export const CONSENT_KEY = 'lastTrain.consent';
export const AI_HINT_KEY = 'lastTrain.aiHint';

export type Consent = 'yes' | 'no';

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
  // v1 の記録には以下の項目が無い。無ければ初期値で補う
  const v2 = d.version === 2;
  if (d.version !== undefined && !v2) return { kind: 'corrupt' };
  const level: unknown = v2 ? d.level : 0;
  const wrongs: unknown = v2 ? d.wrongs : [];
  const lockAt: unknown = v2 ? d.lockAt : null;
  const solveMs: unknown = v2 ? d.solveMs : null;
  if (typeof scene !== 'string' || !SCENES.includes(scene as Scene)) return { kind: 'corrupt' };
  if (typeof ticket !== 'boolean') return { kind: 'corrupt' };
  if (typeof digits !== 'string' || !/^[0-9]{4}$/.test(digits)) return { kind: 'corrupt' };
  if (typeof hint !== 'number' || !Number.isInteger(hint) || hint < 0 || hint > 3) return { kind: 'corrupt' };
  if (typeof sound !== 'boolean') return { kind: 'corrupt' };
  if (!isLevel(level)) return { kind: 'corrupt' };
  if (
    !Array.isArray(wrongs) ||
    wrongs.length > MAX_WRONGS ||
    !wrongs.every((w) => typeof w === 'string' && /^[0-9]{4}$/.test(w))
  )
    return { kind: 'corrupt' };
  const okTime = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (!okTime(lockAt) || !okTime(solveMs)) return { kind: 'corrupt' };

  // 進行と矛盾する組み合わせ
  if (scene !== 'S1' && !ticket) return { kind: 'corrupt' };
  if ((scene === 'S4' || scene === 'S5') && digits !== puzzleFor(level as Level).answer) return { kind: 'corrupt' };

  return {
    kind: 'ok',
    state: {
      scene: scene as Scene,
      ticket,
      digits,
      hint,
      sound,
      level: level as Level,
      wrongs: [...(wrongs as string[])],
      lockAt: lockAt as number | null,
      solveMs: solveMs as number | null,
    },
  };
}

export function serialize(state: GameState): string {
  const { scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs } = state;
  return JSON.stringify({ version: 2, scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs });
}

export function parseConsent(raw: string | null): Consent | null {
  return raw === 'yes' || raw === 'no' ? raw : null;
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
  /** 匿名集計への同意。未回答なら null */
  loadConsent(): Consent | null;
  saveConsent(value: Consent): void;
  /** 小鳥のAIヒントを使うか（初期はオン） */
  loadAiHint(): boolean;
  saveAiHint(on: boolean): void;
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
  // 保存できないときも、そのタブの中では同意の答えを覚えておく
  let memoryConsent: Consent | null = null;
  let memoryAiHint = true;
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
        const current = store.getItem(STORAGE_KEY);
        if (current !== null) return parseSaved(current);
        return parseSaved(store.getItem(LEGACY_KEY));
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
    loadConsent() {
      if (!store) return memoryConsent;
      try {
        return parseConsent(store.getItem(CONSENT_KEY)) ?? memoryConsent;
      } catch {
        return memoryConsent;
      }
    },
    loadAiHint() {
      if (!store) return memoryAiHint;
      try {
        const raw = store.getItem(AI_HINT_KEY);
        return raw === 'off' ? false : raw === 'on' ? true : memoryAiHint;
      } catch {
        return memoryAiHint;
      }
    },
    saveAiHint(on) {
      memoryAiHint = on;
      if (!store) return;
      try {
        store.setItem(AI_HINT_KEY, on ? 'on' : 'off');
      } catch {
        fail();
      }
    },
    saveConsent(value) {
      memoryConsent = value;
      if (!store) return;
      try {
        store.setItem(CONSENT_KEY, value);
      } catch {
        fail();
      }
    },
  };
}

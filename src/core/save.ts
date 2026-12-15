/**
 * 保存と復旧（仕様書 p.6、改訂 v1.1 で記録の形を v2 に変更）。
 * localStorage のキーは lastTrain.v2。v2 が無ければ v1 の記録を読み、難しさ 0 として引き継ぐ。
 * 読み込み時に型と範囲を検査し、矛盾する記録は復元しない。保存できない環境ではメモリ内で続行する。
 * 匿名集計への同意は、ゲームの記録とは別のキー（lastTrain.consent）に置く。
 */
import { MAX_WRONGS, type GameState, type Scene } from './game.ts';
import { isLevel, puzzleFor, type Level } from './puzzles.ts';
import { STAMPS, FINDS, completedRally, initialRally, type RallyState } from './rally.ts';

export const STORAGE_KEY = 'lastTrain.v3';
/** 古い順ではなく、新しいものから探す */
export const LEGACY_KEYS = ['lastTrain.v2', 'lastTrain.v1'] as const;
export const LEGACY_KEY = 'lastTrain.v1';
export const CONSENT_KEY = 'lastTrain.consent';
export const AI_HINT_KEY = 'lastTrain.aiHint';

export type Consent = 'yes' | 'no';

const SCENES: readonly Scene[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'E', 'C'];

const okTime = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const okIntIn = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function parseRally(v: unknown): RallyState | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  const uniqueOf = <T extends string>(x: unknown, all: readonly T[]): T[] | null =>
    Array.isArray(x) && x.every((i) => all.includes(i as T)) && new Set(x).size === x.length ? (x as T[]) : null;
  const stamps = uniqueOf(r.stamps, STAMPS);
  const found = uniqueOf(r.found, FINDS);
  if (!stamps || !found) return null;
  if (!Array.isArray(r.eto) || r.eto.length !== 2 || !okIntIn(r.eto[0], 0, 9) || !okIntIn(r.eto[1], 0, 11)) return null;
  if (!okIntIn(r.etoHint, 0, 3) || !okIntIn(r.calHint, 0, 3) || !okIntIn(r.misses, 0, 1_000_000)) return null;
  if (!okTime(r.startAt) || !okTime(r.clearMs)) return null;
  // 4つ見つけていないのに「2026探し」のスタンプがある、などの矛盾
  if (stamps.includes('find') !== (found.length === FINDS.length)) return null;
  return {
    stamps: [...stamps],
    found: [...found],
    eto: [r.eto[0] as number, r.eto[1] as number],
    etoHint: r.etoHint as number,
    calHint: r.calHint as number,
    misses: r.misses as number,
    startAt: r.startAt as number | null,
    clearMs: r.clearMs as number | null,
  };
}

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
  const v3 = d.version === 3;
  const v2 = d.version === 2 || v3;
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
  if (!okTime(lockAt) || !okTime(solveMs)) return { kind: 'corrupt' };
  // v2 以前にはスタンプラリーが無い。錠より先に進んでいた記録はスタンプがそろっている扱いにする
  const old = scene === 'S3' || scene === 'S4' || scene === 'S5';
  const rally = v3 ? parseRally(d.rally) : old ? completedRally() : initialRally();
  if (!rally) return { kind: 'corrupt' };
  if (old && rally.stamps.length !== STAMPS.length) return { kind: 'corrupt' };

  // 進行と矛盾する組み合わせ
  if (scene !== 'S1' && scene !== 'E' && scene !== 'C' && !ticket) return { kind: 'corrupt' };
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
      rally,
    },
  };
}

export function serialize(state: GameState): string {
  const { scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs, rally } = state;
  return JSON.stringify({ version: 3, scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs, rally });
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
        for (const key of LEGACY_KEYS) {
          const raw = store.getItem(key);
          if (raw !== null) return parseSaved(raw);
        }
        return parseSaved(null);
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

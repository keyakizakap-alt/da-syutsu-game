import {ticketFrom,knownReason} from './ticket.ts';
/**
 * 保存と復旧（仕様書 p.6。改訂 v1.1 で v2、v1.2 で v3、v1.3 で v4 に変更）。
 * localStorage のキーは lastTrain.v4。無ければ v3・v2・v1 の順に古い記録を読んで引き継ぐ。
 * 読み込み時に型と範囲を検査し、矛盾する記録は復元しない。保存できない環境ではメモリ内で続行する。
 * 匿名集計への同意は、ゲームの記録とは別のキー（lastTrain.consent）に置く。
 */
import { MAX_WRONGS, type GameState, type Scene } from './game.ts';
import { isLevel, puzzleFor, type Level } from './puzzles.ts';
import { edition, STATION_COUNT, completedRoute, initialRoute, type RouteState } from './months.ts';
import { lockOrigin, puzzleOrigin, stationOrigin, type PuzzlePlay } from './puzzle-history.ts';

export const STORAGE_KEY = 'lastTrain.v4';
/** 古い順ではなく、新しいものから探す */
export const LEGACY_KEYS = ['lastTrain.v3', 'lastTrain.v2', 'lastTrain.v1'] as const;
export const LEGACY_KEY = 'lastTrain.v1';
export const CONSENT_KEY = 'lastTrain.consent';
export const AI_HINT_KEY = 'lastTrain.aiHint';

export type Consent = 'yes' | 'no';

const SCENES: readonly Scene[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'M'];
/** v3（スタンプラリー）の謎の画面。読むときは車内に戻す */
const V3_SCENES = ['E', 'C'];

const okTime = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
const okIntIn = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function parseRoute(v: unknown): RouteState | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (!okIntIn(r.cleared, 0, STATION_COUNT) || !okIntIn(r.view, 0, STATION_COUNT - 1)) return null;
  // 解いた駅より先の駅は見られない
  if ((r.view as number) > Math.min(r.cleared as number, STATION_COUNT - 1)) return null;
  if (!Array.isArray(r.hints) || r.hints.length !== STATION_COUNT || !r.hints.every((h) => okIntIn(h, 0, 3))) return null;
  if (!okIntIn(r.misses, 0, 1_000_000) || !okTime(r.startAt) || !okTime(r.clearMs)) return null;
  return {
    ...restorePlan(r),
    cleared: r.cleared as number,
    view: r.view as number,
    hints: [...(r.hints as number[])],
    misses: r.misses as number,
    ...(okIntIn(r.fuel, 0, 100) ? { fuel: r.fuel as number } : {}),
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

  const { ticket, digits, hint, sound } = d;
  // v1 の記録には以下の項目が無い。無ければ初期値で補う
  const v4 = d.version === 4;
  const v3 = d.version === 3;
  const v2 = d.version === 2 || v3 || v4;
  // v3 の謎の画面（E・C）は、v4 では車内に戻して読む
  const scene = v3 && typeof d.scene === 'string' && V3_SCENES.includes(d.scene) ? 'S1' : d.scene;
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
  // v3 以前には12の駅が無い。錠より先に進んでいた記録は、駅を全部通過した扱いにする
  const old = scene === 'S3' || scene === 'S4' || scene === 'S5';
  const route = v4 ? parseRoute(d.route) : old ? completedRoute() : initialRoute();
  if (!route) return { kind: 'corrupt' };
  if (old && route.cleared !== STATION_COUNT) return { kind: 'corrupt' };

  // 進行と矛盾する組み合わせ
  if (scene !== 'S1' && scene !== 'M' && !ticket) return { kind: 'corrupt' };
  if ((scene === 'S4' || scene === 'S5') && digits !== puzzleFor(level as Level).answer) return { kind: 'corrupt' };

  const state: GameState = {
      scene: scene as Scene,
      ticket,
      digits,
      hint,
      sound,
      level: level as Level,
      wrongs: [...(wrongs as string[])],
      lockAt: lockAt as number | null,
      solveMs: solveMs as number | null,
      route,
  };
  const history = restorePuzzleHistory(d.puzzleHistory, state);
  if (history.length) state.puzzleHistory = history;
  return { kind: 'ok', state };
}

function restorePuzzleHistory(value: unknown, state: GameState): PuzzlePlay[] {
  const history: PuzzlePlay[] = [];
  if (Array.isArray(value)) {
    for (const raw of value.slice(0, 13)) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const { id, startedAt, answerMs, wrongCount, hintCount, cleared } = raw;
      const origin = typeof id === 'string' && puzzleOrigin(id);
      if (!origin || history.some(play => play.id === id) || !okTime(startedAt) || !okTime(answerMs) ||
          !okIntIn(wrongCount, 0, state.route.misses) || !okIntIn(hintCount, 0, 3) || typeof cleared !== 'boolean' ||
          (answerMs !== null && (!cleared || startedAt === null))) continue;
      const played = origin.format === 'lock' ? state.lockAt !== null || state.solveMs !== null : origin.month <= state.route.cleared + 1;
      const solved = origin.format === 'lock' ? state.scene === 'S4' || state.scene === 'S5' : origin.month <= state.route.cleared;
      if (!cleared && (id.startsWith('station-v1:') || id.startsWith('p1-'))) continue;
      if (played && cleared === solved) history.push({ id, startedAt, answerMs, wrongCount, hintCount, cleared });
    }
  }

  // 既に開いていた旧セーブの問題には完全な計測がない。見直しても開始時刻を作り直さない。
  const r = state.route;
  const activeStation = r.view === r.cleared && (state.scene === 'M' || r.plan?.index === r.view || r.hints[r.view] > 0);
  const activeLock = state.scene === 'S3' || (state.lockAt !== null && state.scene !== 'S4' && state.scene !== 'S5');
  const origin = activeStation ? stationOrigin(r) : activeLock ? lockOrigin(puzzleFor(state.level)) : undefined;
  if (origin && !history.some(play => play.id === origin.id)) {
    history.push({ id: origin.id, startedAt: null, answerMs: null, wrongCount: 0, hintCount: 0, cleared: false });
  }
  return history;
}

export function serialize(state: GameState): string {
  const { scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs, route, puzzleHistory } = state;
  return JSON.stringify({ version: 4, scene, ticket, digits, hint, sound, level, wrongs, lockAt, solveMs, route, puzzleHistory });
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

function restorePlan(r: Record<string,unknown>): Partial<RouteState> {
  const p = r.plan as Record<string, unknown> | undefined;
  const extra: Partial<RouteState> = {};
  if (p && okIntIn(p.index,1,STATION_COUNT-1) && edition(p.mode) && typeof p.ai === 'boolean')
    extra.plan = {index:p.index as number, mode:p.mode, ai:p.ai,
      ...(ticketFrom(p.ticket)?{ticket:ticketFrom(p.ticket)}:{}),
      ...(!p.ai && knownReason(p.reason)?{reason:p.reason}:{})};
  if (okIntIn(r.missesAtEntry,0,r.misses as number)) extra.missesAtEntry = r.missesAtEntry as number;
  return extra;
}


/**
 * 進行判定（仕様書 p.2〜4, p.6、改訂 v1.1 で難易度の自動調整を追加）。
 * 状態と操作から次の状態を返す純粋関数に集約し、画面・保存・音から切り離す。
 */
import {
  puzzleFor, formatTime,
  isCorrectFor,
  overflowsMinutes,
  normalizeTime as normalize,
  type Level,
  type Puzzle,
} from './puzzles.ts';

import {
  STATIONS, atStation,
  STATION_COUNT,
  ROUTE_TEXT,
  initialRoute,
  allCleared,
  routeHints,
  isStationAnswer,
  normalizeAnswer,
  withFuel,
  FUEL_MISS,
  FUEL_HINT,
  FUEL_CLEAR,
  type RouteState,
} from './months.ts';
import { lockOrigin, stationOrigin, type PuzzlePlay } from './puzzle-history.ts';

export type { Level, Puzzle } from './puzzles.ts';
export type { RouteState, Station } from './months.ts';

/** S1〜S5 は仕様書の画面。M は 2026年 12か月の駅（改訂 v1.3） */
export type Scene = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'M';

export interface GameState {
  /** 現在の画面 */
  scene: Scene;
  /** 切符を取得したか */
  ticket: boolean;
  /** 錠の4桁（半角数字4文字） */
  digits: string;
  /** 小鳥のヒント段階 0〜3 */
  hint: number;
  /** 音を有効にしているか（初期は消音） */
  sound: boolean;
  /** この周回の難しさ 0〜2（0 が仕様書どおりの 23:56 → 0000） */
  level: Level;
  /** この周回で「解錠」を押して外れた4桁（新しい順ではなく押した順、最大 MAX_WRONGS 件） */
  wrongs: string[];
  /** この周回で初めて錠を開いた時刻（ミリ秒）。所要時間を測るためだけに使う */
  lockAt: number | null;
  /** 錠を開いてから解錠までの時間（ミリ秒） */
  solveMs: number | null;
  /** 2026年 12か月の駅 */
  route: RouteState;
  puzzleHistory?: PuzzlePlay[];
}

export type Action =
  | { type: 'inspectTicket'; now?: number } // 座席の切符／「切符を見る」
  | { type: 'inspectLock'; now?: number } // 扉の錠／「扉を調べる」
  | { type: 'backToCabin' } // 「車内に戻る」
  | { type: 'cycleDigit'; index: number; delta: 1 | -1 }
  | { type: 'setDigit'; index: number; value: number }
  | { type: 'askHint' } // 電球のヒントボタン
  | { type: 'unlock'; now?: number } // 「解錠」
  | { type: 'alight'; now?: number } // 「ホームに降りる」
  | { type: 'restart' } // 「最初から」「もう一度乗る」
  | { type: 'toggleSound' }
  | { type: 'openStation'; now?: number } // 路線図／「次の駅へ」
  | { type: 'answerStation'; value: string; now?: number } // 駅の謎に答える
  | { type: 'nextStation'; now?: number }; // 解いた駅から、次の月の駅へ

/** 画面側が行う副作用。判定関数は指示だけを返す。 */
export type Effect =
  | 'highlightSeat' // 座席の印を一度強調する
  | 'unlockSequence' // 解錠の演出（ベル・朝焼け）を始める
  | 'arrive' // 降車した
  | 'levelUp' // 次の周回が少し難しくなった
  | 'levelDown' // 次の周回が少しやさしくなった
  | 'stamp' // 駅の謎を解いた
  | 'miss'; // 謎で外した

export interface StepResult {
  state: GameState;
  /** 台詞。undefined なら台詞を変えない */
  message?: string;
  /** 台詞の話し手 */
  speaker?: 'narration' | 'bird';
  effects: Effect[];
  /** 保存すべき変化があったか */
  changed: boolean;
}

export const INITIAL_DIGITS = '2350';
export const MAX_HINT = 3;
export const MAX_WRONGS = 20;

/** 難易度を上げる・下げる基準（改訂 v1.1） */
export const FAST_SOLVE_MS = 90_000;
export const SLOW_SOLVE_MS = 180_000;
export const MANY_WRONGS = 3;

export const DATE_BEFORE = '2026.12.32';
export const DATE_AFTER = '2027.01.01';

export const MESSAGES = {
  s1Start: 'ぼくは車掌のユキ。12月32日から抜け出そう。座席に切符があるよ。',
  s1WithTicket: '切符は手に入れた。扉の錠を調べよう。',
  s1NeedStations: '切符は手に入れた。路線図の12の駅をたどって、扉の錠へ。',
  s1NoTicketYet: '座席に落ちた切符も、まだ拾っていない。',
  lockedNoTicket: '発車時刻がわからない。切符を探そう。',
  hintS1NoTicket: 'ぼくの足もとを見て。',
  hintS1WithTicket: '切符の時刻を手がかりに、扉の錠を調べてみよう。',
  ticketFirst: '切符を拾った。表には「2026年12月31日 23:56 発」。',
  ticketAgain: '切符を見返した。「2026年12月31日 23:56 発」。',
  hintS2: '発車時刻を覚えたら、扉を調べよう。',
  s3Start: '日付が変わるとき、時計はどうなる？',
  wrongOther: 'まだ開かない。切符と質問を見比べよう。',
  wrongOverflow: '60分は、次の1時間に繰り上がるよ。',
  solved: 'あけまして、おめでとう。',
  hintS4: 'ホームに降りて、旅を終えよう。',
  arrived: '元日駅に到着しました。',
  hintS5: '「もう一度乗る」で、また大晦日の終電へ。',
  levelUp: '今度の切符は、少しだけ手ごわい。',
  levelDown: '今度の切符は、少しやさしい。',
} as const;

/** 発車時刻と同じ数字を入れたときの台詞 */
export function wrongDepartureMessage(p: Puzzle): string {
  return `それは発車時刻。あと${p.minutes}分進めよう。`;
}

export function initialState(sound = false, level: Level = 0): GameState {
  return {
    scene: 'S1',
    ticket: false,
    digits: INITIAL_DIGITS,
    hint: 0,
    sound,
    level,
    wrongs: [],
    lockAt: null,
    solveMs: null,
    route: initialRoute(),
  };
}

/** 車内に戻ったときの台詞。進み具合で変える */
export function cabinMessage(state: GameState): string {
  if (!state.ticket) return state.route.cleared > 0 ? MESSAGES.s1NoTicketYet : MESSAGES.s1Start;
  return allCleared(state.route) ? MESSAGES.s1WithTicket : MESSAGES.s1NeedStations;
}

/** 全部の謎で使ったヒントの数 */
export function totalHints(state: GameState): number {
  return state.hint + routeHints(state.route);
}

/** この周回の問題 */
export function currentPuzzle(state: GameState): Puzzle {
  return puzzleFor(state.level);
}

/**
 * 次の周回の難しさ。クリアした周回の結果だけで決める（改訂 v1.1）。
 * - ヒントなし・誤答なし・90秒以内 → 1段上げる
 * - ヒント3段目まで使った／誤答3回以上／3分超 → 1段下げる
 * - それ以外 → そのまま
 * 途中でやり直したときは、行き詰まっていたら（ヒント2段以上か誤答3回以上）下げる。
 */
export function nextLevel(state: GameState): Level {
  const cleared = state.scene === 'S4' || state.scene === 'S5';
  const wrong = state.wrongs.length;
  let delta = 0;
  if (cleared) {
    const ms = state.solveMs;
    if (state.hint === 0 && wrong === 0 && ms !== null && ms <= FAST_SOLVE_MS) delta = 1;
    else if (state.hint >= MAX_HINT || wrong >= MANY_WRONGS || (ms !== null && ms > SLOW_SOLVE_MS)) delta = -1;
  } else if (state.hint >= 2 || wrong >= MANY_WRONGS) {
    delta = -1;
  }
  return Math.min(2, Math.max(0, state.level + delta)) as Level;
}

/** 画面を開いたとき（再訪・復元を含む）に出す台詞 */
export function sceneMessage(state: GameState): { message: string; speaker: 'narration' | 'bird' } {
  switch (state.scene) {
    case 'S1':
      return { message: cabinMessage(state), speaker: 'narration' };
    case 'S2':
      return { message: MESSAGES.ticketAgain.replace('23:56',formatTime(currentPuzzle(state).departure)), speaker: 'narration' };
    case 'S3':
      return { message: currentPuzzle(state).intro, speaker: 'narration' };
    case 'S4':
      return { message: MESSAGES.solved, speaker: 'narration' };
    case 'S5':
      return { message: MESSAGES.arrived, speaker: 'narration' };
    case 'M':
      return { message: stationIntro(state.route), speaker: 'narration' };
  }
}

/** 日付表示。正解後（S4・S5）だけ元日になる */
export function displayDate(state: GameState): string {
  return state.scene === 'S4' || state.scene === 'S5' ? DATE_AFTER : DATE_BEFORE;
}

/** 「車内に戻る」が使えるのは S2・S3 と、駅の画面 */
export function canReturnToCabin(state: GameState): boolean {
  return state.scene === 'S2' || state.scene === 'S3' || state.scene === 'M';
}

/** 駅の画面を開いたときの台詞 */
export function stationIntro(r: RouteState): string {
  const st = atStation(r);
  if (r.view < r.cleared) return st.solved;
  return `${st.month}月「${st.name}」に停車。掲示を読んで、答えよう。`;
}

/** 入力値を正解判定用に正規化する。24時台は翌日の0時台と同じ瞬間とみなす */
export const normalizeTime = normalize;

export function isCorrect(state: GameState, digits = state.digits): boolean {
  return isCorrectFor(currentPuzzle(state), digits);
}

const validNow = (now: number | undefined): number | null =>
  typeof now === 'number' && Number.isFinite(now) && now >= 0 ? now : null;

function replaceDigit(digits: string, index: number, value: number): string {
  const chars = digits.split('');
  chars[index] = String(value);
  return chars.join('');
}

const unchanged = (state: GameState): StepResult => ({ state, effects: [], changed: false });

/** 周回の最初の操作で開始時刻を記録する */
const started = (state: GameState, now: number | undefined): GameState =>
  state.route.startAt === null && validNow(now) !== null
    ? { ...state, route: { ...state.route, startAt: validNow(now) } }
    : state;

export function step(state: GameState, action: Action): StepResult {
  const result = advance(state, action);
  const next = result.state;
  const now = 'now' in action ? validNow(action.now) : null;
  const stationOpen = next.scene === 'M' && next.route.view === next.route.cleared &&
    (state.scene !== 'M' || state.route.view !== next.route.view);
  const lockOpen = next.scene === 'S3' && state.scene !== 'S3';
  if (now !== null && (stationOpen || lockOpen)) {
    const id = stationOpen ? stationOrigin(next.route).id : lockOrigin(currentPuzzle(next)).id;
    if (state.puzzleHistory?.some(play => play.id === id)) return result;
    const play: PuzzlePlay = { id, startedAt: now, answerMs: null, wrongCount: 0, hintCount: 0, cleared: false };
    return { ...result, state: { ...next, puzzleHistory: [...(state.puzzleHistory ?? []), play] }, changed: true };
  }

  const history = state.puzzleHistory;
  if (!history?.length || result.state === state || !['askHint', 'unlock', 'answerStation'].includes(action.type)) return result;
  if (state.scene !== 'M' && state.scene !== 'S3') return result;
  const isStation = state.scene === 'M';
  const id = isStation ? stationOrigin(state.route).id : lockOrigin(currentPuzzle(state)).id;
  const index = history.findIndex(play => play.id === id);
  if (index === -1 || history[index].cleared) return result;
  const old = history[index];
  const wrongs = next.route.misses - state.route.misses;
  const hints = isStation ? next.route.hints[state.route.view] - state.route.hints[state.route.view] : next.hint - state.hint;
  const cleared = isStation ? next.route.cleared > state.route.cleared : next.scene === 'S4';
  if (!wrongs && !hints && !cleared) return result;
  const play = {
    ...old, wrongCount: old.wrongCount + wrongs, hintCount: old.hintCount + hints, cleared,
    answerMs: cleared && now !== null && old.startedAt !== null ? Math.max(0, now - old.startedAt) : null,
  };
  const puzzleHistory = history.slice();
  puzzleHistory[index] = play;
  return { ...result, state: { ...next, puzzleHistory }, changed: true };
}

function advance(state: GameState, action: Action): StepResult {
  switch (action.type) {
    case 'inspectTicket': {
      // 切符は S1（座席）か、取得後の「切符を見る」（S1・S3）から開ける
      if (state.scene !== 'S1' && state.scene !== 'S3') return unchanged(state);
      if (state.scene === 'S3' && !state.ticket) return unchanged(state);
      const first = !state.ticket;
      return {
        state: { ...started(state, action.now), scene: 'S2', ticket: true },
        message: (first ? MESSAGES.ticketFirst : MESSAGES.ticketAgain).replace('23:56',formatTime(currentPuzzle(state).departure)),
        speaker: 'narration',
        effects: [],
        changed: true,
      };
    }

    case 'inspectLock': {
      if (state.scene !== 'S1' && state.scene !== 'S2') return unchanged(state);
      if (state.ticket && !allCleared(state.route)) {
        return { state, message: ROUTE_TEXT.needStations, speaker: 'narration', effects: [], changed: false };
      }
      if (!state.ticket) {
        // 入力画面には進めず、座席の印を一度強調する
        return {
          state,
          message: MESSAGES.lockedNoTicket,
          speaker: 'narration',
          effects: ['highlightSeat'],
          changed: false,
        };
      }
      return {
        state: { ...state, scene: 'S3', lockAt: state.lockAt ?? validNow(action.now) },
        message: currentPuzzle(state).intro,
        speaker: 'narration',
        effects: [],
        changed: true,
      };
    }

    case 'backToCabin': {
      if (!canReturnToCabin(state)) return unchanged(state);
      // 取得状態・入力値・ヒント段階は維持する
      return {
        state: { ...state, scene: 'S1' },
        message: cabinMessage(state),
        speaker: 'narration',
        effects: [],
        changed: true,
      };
    }

    case 'cycleDigit': {
      if (state.scene !== 'S3') return unchanged(state);
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 3) return unchanged(state);
      // 0〜9 を循環。隣の桁には繰り上げない
      const current = Number(state.digits[action.index]);
      const next = (current + action.delta + 10) % 10;
      return {
        state: { ...state, digits: replaceDigit(state.digits, action.index, next) },
        effects: [],
        changed: true,
      };
    }

    case 'setDigit': {
      if (state.scene !== 'S3') return unchanged(state);
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 3) return unchanged(state);
      if (!Number.isInteger(action.value) || action.value < 0 || action.value > 9) return unchanged(state);
      return {
        state: { ...state, digits: replaceDigit(state.digits, action.index, action.value) },
        effects: [],
        changed: true,
      };
    }

    case 'askHint': {
      switch (state.scene) {
        case 'S1': {
          // 切符 → 12の駅 → 錠 の順に案内する
          let message: string = MESSAGES.hintS1WithTicket;
          if (!state.ticket) message = MESSAGES.hintS1NoTicket;
          else if (!allCleared(state.route)) message = ROUTE_TEXT.needStationsHint;
          return {
            state,
            message,
            speaker: 'bird',
            effects: state.ticket ? [] : ['highlightSeat'],
            changed: false,
          };
        }
        case 'M': {
          const r = state.route;
          if (r.view < r.cleared) {
            return { state, message: r.cleared < STATION_COUNT ? ROUTE_TEXT.nextIs(STATIONS[r.cleared]) : ROUTE_TEXT.allCleared, speaker: 'bird', effects: [], changed: false };
          }
          const level = Math.min(r.hints[r.view] + 1, MAX_HINT);
          const hints = r.hints.map((h, i) => (i === r.view ? level : h));
          return {
            state: { ...state, route: level !== r.hints[r.view] ? withFuel({ ...r, hints }, -FUEL_HINT) : { ...r, hints } },
            message: `【ヒント ${level}/${MAX_HINT}】${atStation(r).hints[level - 1]}`,
            speaker: 'bird',
            effects: [],
            changed: level !== r.hints[r.view],
          };
        }
        case 'S2':
          return { state, message: allCleared(state.route) ? MESSAGES.hintS2 : ROUTE_TEXT.needStationsHint, speaker: 'bird', effects: [], changed: false };
        case 'S3': {
          // 押すたびに1段進み、3段目で止まる。自動で答えは出さない
          const hint = Math.min(state.hint + 1, MAX_HINT);
          return {
            state: { ...state, hint, route: hint !== state.hint ? withFuel(state.route, -FUEL_HINT) : state.route },
            message: `【ヒント ${hint}/${MAX_HINT}】${currentPuzzle(state).hints[hint - 1]}`,
            speaker: 'bird',
            effects: [],
            changed: hint !== state.hint,
          };
        }
        case 'S4':
          return { state, message: MESSAGES.hintS4, speaker: 'bird', effects: [], changed: false };
        case 'S5':
          return { state, message: MESSAGES.hintS5, speaker: 'bird', effects: [], changed: false };
      }
      return unchanged(state);
    }

    case 'unlock': {
      if (state.scene !== 'S3') return unchanged(state);
      const puzzle = currentPuzzle(state);
      if (isCorrect(state)) {
        const now = validNow(action.now);
        const solveMs = now !== null && state.lockAt !== null ? Math.max(0, now - state.lockAt) : null;
        return {
          state: { ...state, scene: 'S4', digits: puzzle.answer, solveMs },
          message: MESSAGES.solved,
          speaker: 'narration',
          effects: ['unlockSequence'],
          changed: true,
        };
      }
      const message =
        state.digits === puzzle.departure
          ? wrongDepartureMessage(puzzle)
          : overflowsMinutes(state.digits)
            ? MESSAGES.wrongOverflow
            : MESSAGES.wrongOther;
      // 外れた入力は、ヒントと難易度の調整のために周回の中だけ覚えておく
      const wrongs =
        state.wrongs.length < MAX_WRONGS ? [...state.wrongs, state.digits] : state.wrongs;
      return {
        state: { ...state, wrongs, route: withFuel({ ...state.route, misses: state.route.misses + 1 }, -FUEL_MISS) },
        message,
        speaker: 'narration',
        effects: [],
        changed: wrongs !== state.wrongs,
      };
    }

    case 'alight': {
      if (state.scene !== 'S4') return unchanged(state);
      const now = validNow(action.now);
      const clearMs =
        state.route.clearMs ?? (now !== null && state.route.startAt !== null ? Math.max(0, now - state.route.startAt) : null);
      return {
        state: { ...state, scene: 'S5', route: { ...state.route, clearMs } },
        message: MESSAGES.arrived,
        speaker: 'narration',
        effects: ['arrive'],
        changed: true,
      };
    }

    case 'restart': {
      // 新しい周回。音設定と、結果に応じて調整した難しさを引き継ぐ
      const level = nextLevel(state);
      const next = initialState(state.sound, level);
      const effects: Effect[] = level > state.level ? ['levelUp'] : level < state.level ? ['levelDown'] : [];
      return { state: next, message: MESSAGES.s1Start, speaker: 'narration', effects, changed: true };
    }

    case 'toggleSound':
      return { state: { ...state, sound: !state.sound }, effects: [], changed: true };

    // ---------- 2026年 12か月の駅 ----------
    case 'openStation': {
      if (state.scene !== 'S1' && state.scene !== 'S2') return unchanged(state);
      const s = started(state, action.now);
      // まだ解いていない駅を開く。全部解いたあとは12月の駅を見返す
      const view = Math.min(s.route.cleared, STATION_COUNT - 1);
      const next = { ...s, scene: 'M' as const, route: { ...s.route, view } };
      return { state: next, message: stationIntro(next.route), speaker: 'narration', effects: [], changed: true };
    }

    case 'answerStation': {
      const r = state.route;
      if (state.scene !== 'M' || r.view !== r.cleared || r.cleared >= STATION_COUNT) return unchanged(state);
      if (typeof action.value !== 'string') return unchanged(state);
      const st = atStation(r);
      const value = normalizeAnswer(st, action.value);
      if (st.kind === 'number' && value === '') {
        return { state, message: ROUTE_TEXT.numberEmpty, speaker: 'narration', effects: [], changed: false };
      }
      if (st.kind === 'choice' && !st.choices?.includes(value)) return unchanged(state);
      if (isStationAnswer(st, value)) {
        const route = withFuel({ ...r, cleared: r.cleared + 1 }, FUEL_CLEAR);
        const tail = allCleared(route) ? ROUTE_TEXT.allCleared : ROUTE_TEXT.nextIs(STATIONS[route.cleared]);
        return {
          state: { ...state, route },
          message: `${st.month}月「${st.name}」、通過。${tail}`,
          speaker: 'narration',
          effects: ['stamp'],
          changed: true,
        };
      }
      return {
        state: { ...state, route: withFuel({ ...r, misses: r.misses + 1 }, -FUEL_MISS) },
        message: st.wrongs?.[value] ?? ROUTE_TEXT.wrongDefault,
        speaker: 'narration',
        effects: ['miss'],
        changed: true,
      };
    }

    case 'nextStation': {
      const r = state.route;
      if (state.scene !== 'M' || r.view >= r.cleared) return unchanged(state);
      if (allCleared(r)) {
        return { state: { ...state, scene: 'S1' }, message: cabinMessage(state), speaker: 'narration', effects: [], changed: true };
      }
      const route = { ...r, view: r.cleared };
      return { state: { ...state, route }, message: stationIntro(route), speaker: 'narration', effects: [], changed: true };
    }
  }
}


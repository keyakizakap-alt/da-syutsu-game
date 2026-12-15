/**
 * 進行判定（仕様書 p.2〜4, p.6、改訂 v1.1 で難易度の自動調整を追加）。
 * 状態と操作から次の状態を返す純粋関数に集約し、画面・保存・音から切り離す。
 */
import {
  puzzleFor,
  isCorrectFor,
  overflowsMinutes,
  normalizeTime as normalize,
  type Level,
  type Puzzle,
} from './puzzles.ts';

import {
  RALLY_TEXT,
  FIND_INFO,
  FINDS,
  ETO_ANSWER,
  CAL_ANSWER,
  CAL_NEXT_NEW_YEAR,
  etoOf,
  initialRally,
  addStamp,
  hasAllStamps,
  type RallyState,
  type FindId,
} from './rally.ts';

export type { Level, Puzzle } from './puzzles.ts';
export type { RallyState, FindId, StampId } from './rally.ts';

/** S1〜S5 は仕様書の画面。E（丙午の暦）と C（大晦日の手帳）は 2026年スタンプラリーの謎 */
export type Scene = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'E' | 'C';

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
  /** この周回の難しさ 0〜2（0 が仕様書どおりの 23:59 → 0000） */
  level: Level;
  /** この周回で「解錠」を押して外れた4桁（新しい順ではなく押した順、最大 MAX_WRONGS 件） */
  wrongs: string[];
  /** この周回で初めて錠を開いた時刻（ミリ秒）。所要時間を測るためだけに使う */
  lockAt: number | null;
  /** 錠を開いてから解錠までの時間（ミリ秒） */
  solveMs: number | null;
  /** 2026年スタンプラリー */
  rally: RallyState;
}

export type Action =
  | { type: 'inspectTicket'; now?: number } // 座席の切符／「切符を見る」
  | { type: 'inspectLock'; now?: number } // 扉の錠／「扉を調べる」
  | { type: 'backToCabin' } // 「車内に戻る」
  | { type: 'cycleDigit'; index: number; delta: 1 | -1 }
  | { type: 'setDigit'; index: number; value: number }
  | { type: 'askHint' } // 電球または小鳥
  | { type: 'unlock'; now?: number } // 「解錠」
  | { type: 'alight'; now?: number } // 「ホームに降りる」
  | { type: 'restart' } // 「最初から」「もう一度乗る」
  | { type: 'toggleSound' }
  | { type: 'openEto'; now?: number } // 中吊り広告（丙午の暦）
  | { type: 'cycleEto'; ring: 0 | 1; delta: 1 | -1 }
  | { type: 'submitEto' }
  | { type: 'openCal'; now?: number } // 座席の手帳（大晦日の曜日）
  | { type: 'chooseDay'; day: number }
  | { type: 'findDigit'; id: FindId; now?: number }; // 隠れた数字

/** 画面側が行う副作用。判定関数は指示だけを返す。 */
export type Effect =
  | 'highlightSeat' // 座席の印を一度強調する
  | 'unlockSequence' // 解錠の演出（ベル・朝焼け）を始める
  | 'arrive' // 降車した
  | 'levelUp' // 次の周回が少し難しくなった
  | 'levelDown' // 次の周回が少しやさしくなった
  | 'stamp' // スタンプを押した
  | 'found' // 隠れた数字を見つけた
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
  s1Start: '次は、12月32日？　座席に切符が落ちている。',
  s1WithTicket: '切符は手に入れた。扉の錠を調べよう。',
  s1NeedStamps: '切符は手に入れた。2026年のスタンプを3つ集めて、扉の錠へ。',
  s1NoTicketYet: '座席に落ちた切符も、まだ拾っていない。',
  lockedNoTicket: '発車時刻がわからない。切符を探そう。',
  hintS1NoTicket: 'ぼくの足もとを見て。',
  hintS1WithTicket: '切符の時刻を手がかりに、扉の錠を調べてみよう。',
  ticketFirst: '切符を拾った。表には「2026年12月31日 23:59 発」。',
  ticketAgain: '切符を見返した。「2026年12月31日 23:59 発」。',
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
    rally: initialRally(),
  };
}

/** 車内に戻ったときの台詞。進み具合で変える */
export function cabinMessage(state: GameState): string {
  if (!state.ticket) return state.rally.found.length || state.rally.stamps.length ? MESSAGES.s1NoTicketYet : MESSAGES.s1Start;
  return hasAllStamps(state.rally) ? MESSAGES.s1WithTicket : MESSAGES.s1NeedStamps;
}

/** 全部の謎で使ったヒントの数 */
export function totalHints(state: GameState): number {
  return state.hint + state.rally.etoHint + state.rally.calHint;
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
      return { message: MESSAGES.ticketAgain, speaker: 'narration' };
    case 'S3':
      return { message: currentPuzzle(state).intro, speaker: 'narration' };
    case 'S4':
      return { message: MESSAGES.solved, speaker: 'narration' };
    case 'S5':
      return { message: MESSAGES.arrived, speaker: 'narration' };
    case 'E':
      return { message: RALLY_TEXT.etoIntro, speaker: 'narration' };
    case 'C':
      return { message: RALLY_TEXT.calIntro, speaker: 'narration' };
  }
}

/** 日付表示。正解後（S4・S5）だけ元日になる */
export function displayDate(state: GameState): string {
  return state.scene === 'S4' || state.scene === 'S5' ? DATE_AFTER : DATE_BEFORE;
}

/** 「車内に戻る」が使えるのは S2・S3 と、2つの謎の画面 */
export function canReturnToCabin(state: GameState): boolean {
  return state.scene === 'S2' || state.scene === 'S3' || state.scene === 'E' || state.scene === 'C';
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
  state.rally.startAt === null && validNow(now) !== null
    ? { ...state, rally: { ...state.rally, startAt: validNow(now) } }
    : state;

const stampMessage = (rally: RallyState, base: string) =>
  hasAllStamps(rally) ? `${base} ${RALLY_TEXT.allStamps}` : base;

export function step(state: GameState, action: Action): StepResult {
  switch (action.type) {
    case 'inspectTicket': {
      // 切符は S1（座席）か、取得後の「切符を見る」（S1・S3）から開ける
      if (state.scene !== 'S1' && state.scene !== 'S3') return unchanged(state);
      if (state.scene === 'S3' && !state.ticket) return unchanged(state);
      const first = !state.ticket;
      return {
        state: { ...started(state, action.now), scene: 'S2', ticket: true },
        message: first ? MESSAGES.ticketFirst : MESSAGES.ticketAgain,
        speaker: 'narration',
        effects: [],
        changed: true,
      };
    }

    case 'inspectLock': {
      if (state.scene !== 'S1' && state.scene !== 'S2') return unchanged(state);
      if (state.ticket && !hasAllStamps(state.rally)) {
        return { state, message: RALLY_TEXT.needStamps, speaker: 'narration', effects: [], changed: false };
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
          // 切符 → 足りないスタンプ → 錠 の順に案内する
          const r = state.rally;
          let message: string = MESSAGES.hintS1WithTicket;
          if (!state.ticket) message = MESSAGES.hintS1NoTicket;
          else if (!r.stamps.includes('eto') || !r.stamps.includes('cal')) message = RALLY_TEXT.needStampsHint;
          else if (!r.stamps.includes('find')) message = RALLY_TEXT.findHint;
          return {
            state,
            message,
            speaker: 'bird',
            effects: state.ticket ? [] : ['highlightSeat'],
            changed: false,
          };
        }
        case 'E': {
          const etoHint = Math.min(state.rally.etoHint + 1, MAX_HINT);
          return {
            state: { ...state, rally: { ...state.rally, etoHint } },
            message: RALLY_TEXT.etoHints[etoHint - 1],
            speaker: 'bird',
            effects: [],
            changed: etoHint !== state.rally.etoHint,
          };
        }
        case 'C': {
          const calHint = Math.min(state.rally.calHint + 1, MAX_HINT);
          return {
            state: { ...state, rally: { ...state.rally, calHint } },
            message: RALLY_TEXT.calHints[calHint - 1],
            speaker: 'bird',
            effects: [],
            changed: calHint !== state.rally.calHint,
          };
        }
        case 'S2':
          return { state, message: MESSAGES.hintS2, speaker: 'bird', effects: [], changed: false };
        case 'S3': {
          // 押すたびに1段進み、3段目で止まる。自動で答えは出さない
          const hint = Math.min(state.hint + 1, MAX_HINT);
          return {
            state: { ...state, hint },
            message: currentPuzzle(state).hints[hint - 1],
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
        state: { ...state, wrongs, rally: { ...state.rally, misses: state.rally.misses + 1 } },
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
        state.rally.clearMs ?? (now !== null && state.rally.startAt !== null ? Math.max(0, now - state.rally.startAt) : null);
      return {
        state: { ...state, scene: 'S5', rally: { ...state.rally, clearMs } },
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

    // ---------- 2026年スタンプラリー ----------
    case 'openEto':
    case 'openCal': {
      if (state.scene !== 'S1') return unchanged(state);
      const eto = action.type === 'openEto';
      const s = started(state, action.now);
      return {
        state: { ...s, scene: eto ? 'E' : 'C' },
        message: eto ? RALLY_TEXT.etoIntro : RALLY_TEXT.calIntro,
        speaker: 'narration',
        effects: [],
        changed: true,
      };
    }

    case 'cycleEto': {
      if (state.scene !== 'E' || state.rally.stamps.includes('eto')) return unchanged(state);
      if (action.ring !== 0 && action.ring !== 1) return unchanged(state);
      const size = action.ring === 0 ? 10 : 12;
      const eto: [number, number] = [...state.rally.eto];
      eto[action.ring] = (eto[action.ring] + action.delta + size) % size;
      return { state: { ...state, rally: { ...state.rally, eto } }, effects: [], changed: true };
    }

    case 'submitEto': {
      if (state.scene !== 'E') return unchanged(state);
      if (state.rally.stamps.includes('eto')) return unchanged(state);
      const [k, sh] = state.rally.eto;
      if (k === ETO_ANSWER[0] && sh === ETO_ANSWER[1]) {
        const rally = addStamp(state.rally, 'eto');
        return {
          state: { ...state, rally },
          message: stampMessage(rally, RALLY_TEXT.etoSolved),
          speaker: 'narration',
          effects: ['stamp'],
          changed: true,
        };
      }
      const last = etoOf(2025);
      const message = k === last[0] && sh === last[1] ? RALLY_TEXT.etoWrongLast : RALLY_TEXT.etoWrong;
      return {
        state: { ...state, rally: { ...state.rally, misses: state.rally.misses + 1 } },
        message,
        speaker: 'narration',
        effects: ['miss'],
        changed: true,
      };
    }

    case 'chooseDay': {
      if (state.scene !== 'C' || state.rally.stamps.includes('cal')) return unchanged(state);
      if (!Number.isInteger(action.day) || action.day < 0 || action.day > 6) return unchanged(state);
      if (action.day === CAL_ANSWER) {
        const rally = addStamp(state.rally, 'cal');
        return {
          state: { ...state, rally },
          message: stampMessage(rally, RALLY_TEXT.calSolved),
          speaker: 'narration',
          effects: ['stamp'],
          changed: true,
        };
      }
      return {
        state: { ...state, rally: { ...state.rally, misses: state.rally.misses + 1 } },
        message: action.day === CAL_NEXT_NEW_YEAR ? RALLY_TEXT.calWrongNext : RALLY_TEXT.calWrong,
        speaker: 'narration',
        effects: ['miss'],
        changed: true,
      };
    }

    case 'findDigit': {
      if (state.scene !== 'S1' || !FINDS.includes(action.id)) return unchanged(state);
      if (state.rally.found.includes(action.id)) return unchanged(state);
      const s = started(state, action.now);
      const found = [...s.rally.found, action.id];
      let rally: RallyState = { ...s.rally, found };
      const info = FIND_INFO[action.id];
      if (FINDS.every((f) => found.includes(f))) {
        rally = addStamp(rally, 'find');
        return {
          state: { ...s, rally },
          message: stampMessage(rally, RALLY_TEXT.findSolved),
          speaker: 'narration',
          effects: ['found', 'stamp'],
          changed: true,
        };
      }
      return {
        state: { ...s, rally },
        message: `「${info.digit}」を見つけた（${found.length}/4）。${info.trivia}`,
        speaker: 'bird',
        effects: ['found'],
        changed: true,
      };
    }
  }
}

/**
 * 錠の問題（難易度の自動調整・改訂 v1.1）。
 * 画面・サーバーの両方から読むため、このファイルは他のモジュールを import しない。
 */

export type Level = 0 | 1 | 2;
export const LEVELS: readonly Level[] = [0, 1, 2];

export interface Puzzle {
  /** 集計で使う問題番号 */
  id: 'p1-easy' | 'p1-normal' | 'p1-hard';
  level: Level;
  /** 切符の発車時刻（HHMM） */
  departure: string;
  /** 錠に刻まれた「発車の◯分後」 */
  minutes: number;
  /** 正解（HHMM） */
  answer: string;
  /** 錠に刻まれた問い */
  question: string;
  /** 錠を開いたときの台詞 */
  intro: string;
  /** 3段階のヒント（自動で答えは出さない。3段目だけ答えを示す） */
  hints: readonly [string, string, string];
}

export const PUZZLES: readonly Puzzle[] = [
  {
    id: 'p1-easy',
    level: 0,
    departure: '2359',
    minutes: 1,
    answer: '0000',
    question: '列車が発車してから1分後の時刻は何時何分？',
    intro: '日付が変わるとき、時計はどうなる？',
    hints: ['23時59分に1分足そう。', '次は翌日の午前0時。', '0000に合わせよう。'],
  },
  {
    id: 'p1-normal',
    level: 1,
    departure: '2358',
    minutes: 3,
    answer: '0001',
    question: '列車が発車してから3分後の時刻は何時何分？',
    intro: '日付をまたぐと、時計はどうなる？',
    hints: ['23時58分に3分足そう。', '2分で日付が変わる。残りはあと1分。', '0001に合わせよう。'],
  },
  {
    id: 'p1-hard',
    level: 2,
    departure: '2345',
    minutes: 20,
    answer: '0005',
    question: '列車が発車してから20分後の時刻は何時何分？',
    intro: '60分で1時間。日付をまたぐと、時計はどうなる？',
    hints: ['23時45分に20分足そう。', '15分で日付が変わる。残りはあと5分。', '0005に合わせよう。'],
  },
];

export function puzzleFor(level: Level): Puzzle {
  return PUZZLES[level];
}

export function puzzleById(id: string): Puzzle | undefined {
  return PUZZLES.find((p) => p.id === id);
}

export function isLevel(v: unknown): v is Level {
  return v === 0 || v === 1 || v === 2;
}

/** 「23:59」のような表示 */
export function formatTime(hhmm: string): string {
  return `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`;
}

/** 読み上げ用「23時59分」 */
export function spokenTime(hhmm: string): string {
  return `${Number(hhmm.slice(0, 2))}時${Number(hhmm.slice(2))}分`;
}

/**
 * 入力値を正解判定用に正規化する。24時台（2400〜2459）は翌日の0時台と同じ瞬間とみなす。
 */
export function normalizeTime(digits: string): string {
  if (/^24[0-5][0-9]$/.test(digits)) return `00${digits.slice(2)}`;
  return digits;
}

export function isCorrectFor(puzzle: Puzzle, digits: string): boolean {
  return normalizeTime(digits) === puzzle.answer;
}

/** 分が60以上の入力（例：2361）。繰り上がりを忘れた誤答 */
export function overflowsMinutes(digits: string): boolean {
  return /^[0-9]{4}$/.test(digits) && Number(digits.slice(2)) >= 60;
}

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
    departure: '2356',
    minutes: 4,
    answer: '0000',
    question: '発車から4分後に扉が開く。扉が開く時刻を4桁で入力しよう。',
    intro: '切符の発車時刻から時計を進めよう。',
    hints: ["発車時刻の「分」に4を足そう。", "56分に4分を足すと60分。時計の「時」も1つ進むよ。", "錠を「0000」に合わせよう。"],
  },
  {
    id: 'p1-normal',
    level: 1,
    departure: '2354',
    minutes: 7,
    answer: '0001',
    question: '発車から5分走り、駅で2分待つと扉が開く。扉が開く時刻を4桁で入力しよう。',
    intro: '切符の発車時刻から時計を進めよう。',
    hints: ["走る時間と停車時間を合わせよう。", "23時54分から6分で翌日。あと1分進めてね。", "錠を「0001」に合わせよう。"],
  },
  {
    id: 'p1-hard',
    level: 2,
    departure: '2338',
    minutes: 27,
    answer: '0005',
    question: '発車から12分走り、6分停車し、さらに9分走ると扉が開く。扉が開く時刻を4桁で入力しよう。',
    intro: '切符の発車時刻から時計を進めよう。',
    hints: ["停車中も時計は進むよ。3つの時間を合わせよう。", "合計27分。0時までに22分使うと、残りは何分かな。", "錠を「0005」に合わせよう。"],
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

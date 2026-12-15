/**
 * 2026年スタンプラリー（改訂 v1.2）。
 * 扉の錠に挑む前に、車内の3つの謎を解いてスタンプを集める。どれも「2026年」にちなむ。
 *  - 丙午の暦（中吊り広告）：2025年は乙巳。次の年の干支に暦を合わせる → 丙午
 *  - 大晦日の曜日（置き忘れの手帳）：2026年1月1日は木曜日。12月31日は？ → 木曜日
 *  - 2026を探せ（車内）：車内に隠れた 2・0・2・6 を見つける
 * 事実の確認：2026年は丙午（前回は1966年）、2025年は乙巳、2026-01-01・2026-12-31 はともに木曜日。
 */

export type StampId = 'eto' | 'cal' | 'find';
export const STAMPS: readonly StampId[] = ['eto', 'cal', 'find'];

export type FindId = 'f2a' | 'f0' | 'f2b' | 'f6';
export const FINDS: readonly FindId[] = ['f2a', 'f0', 'f2b', 'f6'];

/** 見つけた数字と、そのとき小鳥が話す2026年の小ネタ */
export const FIND_INFO: Record<FindId, { digit: string; where: string; trivia: string }> = {
  f2a: { digit: '2', where: '網棚の札', trivia: '2026は、2×1013。1013は素数なんだ。' },
  f0: { digit: '0', where: 'つり革', trivia: '2026年の1月1日は、木曜日から始まったよ。' },
  f2b: { digit: '2', where: '座席の刺しゅう', trivia: '2025は45×45。2026は、そのすぐ次の年。' },
  f6: { digit: '6', where: '床の銘板', trivia: '2026年は丙午（ひのえうま）。60年に一度の、火の馬の年。' },
};

export const JIKKAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;
export const JIKKAN_YOMI = ['きのえ', 'きのと', 'ひのえ', 'ひのと', 'つちのえ', 'つちのと', 'かのえ', 'かのと', 'みずのえ', 'みずのと'] as const;
export const JUNISHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
export const JUNISHI_YOMI = ['ね', 'うし', 'とら', 'う', 'たつ', 'み', 'うま', 'ひつじ', 'さる', 'とり', 'いぬ', 'い'] as const;

/** 西暦から干支（十干・十二支の番号）。西暦4年が甲子 */
export function etoOf(year: number): [number, number] {
  return [(((year - 4) % 10) + 10) % 10, (((year - 4) % 12) + 12) % 12];
}

export const ETO_START: [number, number] = [0, 0]; // 甲子から回す
export const ETO_ANSWER = etoOf(2026); // [2, 6] = 丙午

export function etoName([k, s]: readonly [number, number]): string {
  return `${JIKKAN[k]}${JUNISHI[s]}`;
}

export function etoReading([k, s]: readonly [number, number]): string {
  return `${JIKKAN_YOMI[k]}${JUNISHI_YOMI[s]}`;
}

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;
/** 2026年12月31日の曜日（0=日曜）。1月1日と同じ木曜日 */
export const CAL_ANSWER = 4;
/** 2027年1月1日（金曜日）。よくある取り違え */
export const CAL_NEXT_NEW_YEAR = 5;

export const RALLY_TEXT = {
  etoIntro: '中吊り広告に古い暦。「2025年は乙巳（きのとみ）。今年は、その次。」',
  etoHints: ['十干も十二支も、1年に1つずつ進むよ。', '乙の次は丙、巳の次は午。', '丙午（ひのえうま）に合わせよう。'],
  etoWrong: 'まだ違う。「その次」の年を考えよう。',
  etoWrongLast: 'それは去年、2025年の干支。1つずつ進めよう。',
  etoSolved: '暦が光った。丙午――60年に一度の火の馬の年。スタンプを押した。',
  calIntro: '座席の手帳。「2026年1月1日（木）」とある。大晦日は何曜日？',
  calHints: ['1月1日から12月31日までは、364日後。', '364日は、ちょうど52週。', '1月1日と同じ、木曜日だよ。'],
  calWrong: 'ちがうみたい。1年は365日。何週と何日？',
  calWrongNext: '金曜日は、次の元日。2027年1月1日の曜日だよ。',
  calSolved: '手帳に「木」の丸。2026年は木曜日に始まり、木曜日に終わる。スタンプを押した。',
  findStart: '車内のどこかに、数字が隠れているみたい。',
  findSolved: '2・0・2・6、ぜんぶ見つけた！ 2026のスタンプを押した。',
  findHint: '網棚、つり革、座席、床。よく見ると数字が隠れているよ。',
  needStamps: '錠のまわりに、スタンプ欄が3つ。まだ埋まっていない。',
  needStampsHint: 'スタンプは3つ。中吊り広告、座席の手帳、それから隠れた数字。',
  allStamps: '3つのスタンプがそろった。扉の錠が、かすかに光っている。',
} as const;

export interface RallyState {
  stamps: StampId[];
  found: FindId[];
  /** 暦の十干・十二支の位置 */
  eto: [number, number];
  etoHint: number;
  calHint: number;
  /** 3つの謎と錠で外した回数の合計 */
  misses: number;
  /** この周回を始めた時刻（最初の操作）。所要時間の表示だけに使う */
  startAt: number | null;
  /** 降車までの時間 */
  clearMs: number | null;
}

export function initialRally(): RallyState {
  return { stamps: [], found: [], eto: [...ETO_START], etoHint: 0, calHint: 0, misses: 0, startAt: null, clearMs: null };
}

/** v1.1 以前の、すでに錠に進んでいた記録を引き継ぐときに使う（スタンプはそろっている扱い） */
export function completedRally(): RallyState {
  return { ...initialRally(), stamps: [...STAMPS], found: [...FINDS], eto: [...ETO_ANSWER] };
}

export function hasAllStamps(r: RallyState): boolean {
  return STAMPS.every((s) => r.stamps.includes(s));
}

export function addStamp(r: RallyState, id: StampId): RallyState {
  return r.stamps.includes(id) ? r : { ...r, stamps: [...r.stamps, id] };
}

/** 称号。ヒント（全部の謎の合計）と外した回数、かかった時間で決める */
export interface Title {
  name: string;
  note: string;
}

export function titleFor(totalHints: number, misses: number, ms: number | null): Title {
  const min = ms === null ? null : ms / 60000;
  if (totalHints === 0 && misses === 0 && min !== null && min <= 4) {
    return { name: '丙午の駿馬', note: 'ヒントなし・ミスなしで駆け抜けた。60年に一度の速さ。' };
  }
  if (totalHints <= 2 && misses <= 2) return { name: '大晦日の名車掌', note: '迷わず2026年を締めくくった。' };
  if (totalHints <= 6) return { name: 'ゆく年の旅人', note: '小鳥と相談しながら、2026年を見送った。' };
  return { name: 'くる年の乗客', note: '寄り道も旅のうち。2027年へようこそ。' };
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`;
}

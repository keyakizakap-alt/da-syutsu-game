import {priorOrigin} from './prior-origin.js';
import { atStation, initialRoute, type RouteState } from './months.js';
import { formatTime, puzzleById, type Puzzle } from './puzzles.js';
import { ticketFrom } from './ticket.js';

const categories = ['暦', 'スポーツ', 'スポーツ', '気象', '暦', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', '社会', '文化'];
const regularMethods = [
  "重複した数字を除き順に読む",
  "総数から既知の内訳を引く",
  "位置の条件をつないで順序を決める",
  "境界値を含めて条件に合う日を数える",
  "初日から一定間隔で日付を進める",
  "総数をグループの人数で割る",
  "周期で割った余りから印を求める",
  "内訳を足して合計を求める",
  "年代と末尾の数字から年を特定する",
  "等しい列の積に別枠の個数を足す",
  "確定した組を除いて残りを特定する",
  "左右の端から指定位置の文字を読む"
];
const cipherMethods = [
  "繰り返しの組数と余りから個数を求める",
  "仮定との差を単位あたりの差で割る",
  "平均から合計を復元して残りを求める",
  "運行間隔の最小公倍数を日付に足す",
  "仮定との差を定員差で割る",
  "休憩を含む経過時間を加える",
  "間隔の長さに回数より1少ない数を掛ける",
  "年の差を間隔で割り初回を含める",
  "満杯の箱の積に端数を足す",
  "制約のある順に選択肢を掛ける",
  "周期内の文字数と余りを合計する"
];
const ticketMethods = {
  weekday: '曜日を7日周期でさかのぼる', date: '初日から2日間隔で運行日を求める',
  remaining: '両端を含む日数に1日あたりの便数を掛ける', clock: '午前0時をまたぐ時刻の加算',
};

export interface PuzzleOrigin {
  id: string;
  month: number;
  category: string;
  title: string;
  question: string;
  context: string;
  format: 'choice' | 'number' | 'lock';
  solveMethod: string;
}

/** 問題の本文・形式・解法は版付き ID から復元する。 */
export interface PuzzlePlay {
  id: string;
  startedAt: number | null;
  answerMs: number | null;
  wrongCount: number;
  hintCount: number;
  cleared: boolean;
}

export function stationOrigin(route: RouteState): PuzzleOrigin {
  const station = atStation(route);
  const plan = route.view > 0 && route.plan?.index === route.view ? route.plan : undefined;
  const mode = plan?.mode ?? 'classic';
  const ticket = plan?.ticket;
  const solveMethod = ticket ? ticketMethods[ticket.kind] :
    mode === 'cipher' ? cipherMethods[route.view - 1] : regularMethods[route.view];
  return {
    id: `station-v2:${station.month}:${mode}${ticket ? `:${ticket.kind}:${ticket.day}:${ticket.step}` : ''}`,
    month: station.month,
    category: ticket ? (ticket.kind === 'clock' ? '時刻' : '暦') : categories[route.view],
    title: station.name,
    question: station.question,
    context: station.clue,
    format: station.kind,
    solveMethod,
  };
}

export function lockOrigin(puzzle: Puzzle): PuzzleOrigin {
  return {
    id: 'v2-'+puzzle.id, month: 12, category: '時刻', title: '最後の扉の錠', question: puzzle.question,
    context: `切符の発車時刻は${formatTime(puzzle.departure)}。`, format: 'lock', solveMethod: ticketMethods.clock,
  };
}

export function puzzleOrigin(id: string): PuzzleOrigin | undefined {
  if(id.startsWith("p1-")) return priorOrigin(id);
  const lock = id.startsWith("v2-") ? puzzleById(id.slice(3)) : undefined;
  if (lock) return lockOrigin(lock);
  const match = /^station-v[12]:([1-9]|1[0-2]):(classic|guide|cipher)(?::(weekday|date|remaining|clock):(\d{1,2}):(\d))?$/.exec(id);
  if (!match) return;
  const view = Number(match[1]) - 1;
  const mode = match[2] as 'classic' | 'guide' | 'cipher';
  const ticket = match[3] ? ticketFrom({ kind: match[3], day: Number(match[4]), step: Number(match[5]) }) : undefined;
  if ((view === 0 && (mode !== 'classic' || match[3])) || (match[3] && !ticket)) return;
  if(id.startsWith("station-v1:"))return priorOrigin(id,ticket);
  const origin = stationOrigin({ ...initialRoute(), view, plan: { index: view, mode, ai: !!ticket, ticket } });
  return origin.id === id ? origin : undefined;
}

export function struggleScore(play: { wrongCount: number; hintCount: number; answerMs: number }): number {
  return (play.wrongCount * 3 + play.hintCount * 2) * 60_000 + Math.min(play.answerMs, 180_000);
}

export function rankedPuzzlePlays(history: readonly PuzzlePlay[] | undefined) {
  return (history ?? []).flatMap(play => {
    if (!play.cleared || play.answerMs === null || play.startedAt === null) return [];
    const origin = puzzleOrigin(play.id);
    return origin ? [{ origin, play, answerMs: play.answerMs, score: struggleScore({ ...play, answerMs: play.answerMs }) }] : [];
  }).sort((a, b) => b.score - a.score || a.origin.month - b.origin.month);
}

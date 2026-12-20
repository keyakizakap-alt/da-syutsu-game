import { atStation, initialRoute, type RouteState } from './months.js';
import { formatTime, puzzleById, type Puzzle } from './puzzles.js';
import { ticketFrom } from './ticket.js';

const categories = ['暦', 'スポーツ', 'スポーツ', '気象', '暦', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', '社会', '文化'];
const regularMethods = ['十干と十二支を1つ進める', '内訳を足して合計を求める', '手掛かりを照合して優勝国を特定する',
  '気温の条件に一致する名称を特定する', '開始日と終了日を含めて日数を数える', '総数をグループの人数で割る',
  '決勝の手掛かりを照合して優勝国を特定する', '同じ値を指す手掛かりから回数を求める', '基準年から経過年数を引く',
  '以前の記録に増加分を足す', '手掛かりを順位に対応付けて1位を特定する', '手掛かりを照合して該当する言葉を特定する'];
const cipherMethods = ['個数と点の積をそれぞれ足す', '数字の桁を逆にした数との差を求める',
  '隣り合う値の差を順に足す', '倍々に増える数列の項を足す', '各組の全組み合わせを数えて組数を掛ける',
  '午前0時をまたぐ時刻の加算', '回数より1少ない間隔の合計を求めて残り時間を引く',
  '基準年から経過年数を引き、得られた年の各桁を足す', '合計を求めて割った余りを出す',
  '重複しない並べ方を順に掛けて数える', '同じ文字の位置を順に並べる'];
const ticketMethods = {
  weekday: '曜日を7日周期で進める', date: '開始日を1日目として日付を数える',
  remaining: '開始日を含めて月末までの日数を数える', clock: '午前0時をまたぐ時刻の加算',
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
  const ticket = plan?.ai ? plan.ticket : undefined;
  const solveMethod = ticket ? ticketMethods[ticket.kind] :
    mode === 'cipher' ? cipherMethods[route.view - 1] : regularMethods[route.view];
  return {
    id: `station-v1:${station.month}:${mode}${ticket ? `:${ticket.kind}:${ticket.day}:${ticket.step}` : ''}`,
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
    id: puzzle.id, month: 12, category: '時刻', title: '最後の扉の錠', question: puzzle.question,
    context: `切符の発車時刻は${formatTime(puzzle.departure)}。`, format: 'lock', solveMethod: ticketMethods.clock,
  };
}

export function puzzleOrigin(id: string): PuzzleOrigin | undefined {
  const lock = puzzleById(id);
  if (lock) return lockOrigin(lock);
  const match = /^station-v1:([1-9]|1[0-2]):(classic|guide|cipher)(?::(weekday|date|remaining|clock):(\d{1,2}):(\d))?$/.exec(id);
  if (!match) return;
  const view = Number(match[1]) - 1;
  const mode = match[2] as 'classic' | 'guide' | 'cipher';
  const ticket = match[3] ? ticketFrom({ kind: match[3], day: Number(match[4]), step: Number(match[5]) }) : undefined;
  if ((view === 0 && (mode !== 'classic' || match[3])) || (match[3] && !ticket)) return;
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

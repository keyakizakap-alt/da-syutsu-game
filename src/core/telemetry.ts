/**
 * 匿名の遊び方の記録（改訂 v1.1）。画面とサーバーの両方で使う。
 *
 * 送るのは「どの問題を、どの難しさで、何回外して何を入れたか、ヒントを何段使ったか、
 * だいたい何秒かかったか」だけ。利用者や端末を識別する値（ID・Cookie・IP・UA・時刻）は入れない。
 * 同意した人の、クリアした周回だけを送る。
 */
import { puzzleById, type Level } from './puzzles.js';

export const RESULT_VERSION = 1;
/** 外した入力は先頭から最大この件数だけ送る */
export const MAX_SENT_WRONGS = 10;
/** 所要時間は30秒単位に丸め、10分以上はまとめる */
export const BUCKET_SECONDS = 30;
export const MAX_BUCKET = 20;

export interface ResultPayload {
  v: 1;
  puzzle: string;
  level: Level;
  hints: number;
  wrongs: string[];
  /** 所要時間の区分（0 = 30秒未満, 1 = 30〜60秒, … 20 = 10分以上）。測れなければ null */
  bucket: number | null;
}

export interface ClearedRound {
  puzzleId: string;
  level: Level;
  hint: number;
  wrongs: readonly string[];
  solveMs: number | null;
}

export function toBucket(ms: number | null): number | null {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return null;
  return Math.min(MAX_BUCKET, Math.floor(ms / 1000 / BUCKET_SECONDS));
}

export function buildResult(round: ClearedRound): ResultPayload {
  return {
    v: RESULT_VERSION,
    puzzle: round.puzzleId,
    level: round.level,
    hints: round.hint,
    wrongs: round.wrongs.slice(0, MAX_SENT_WRONGS),
    bucket: toBucket(round.solveMs),
  };
}

/** サーバーで受け取った JSON を検査する。余分な項目や範囲外の値があれば null */
export function parseResult(data: unknown): ResultPayload | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const allowed = new Set(['v', 'puzzle', 'level', 'hints', 'wrongs', 'bucket']);
  if (Object.keys(d).some((k) => !allowed.has(k))) return null;
  if (d.v !== RESULT_VERSION) return null;
  if (typeof d.puzzle !== 'string') return null;
  const puzzle = puzzleById(d.puzzle);
  if (!puzzle || d.level !== puzzle.level) return null;
  if (typeof d.hints !== 'number' || !Number.isInteger(d.hints) || d.hints < 0 || d.hints > 3) return null;
  if (
    !Array.isArray(d.wrongs) ||
    d.wrongs.length > MAX_SENT_WRONGS ||
    !d.wrongs.every((w) => typeof w === 'string' && /^[0-9]{4}$/.test(w))
  )
    return null;
  const b = d.bucket;
  if (b !== null && (typeof b !== 'number' || !Number.isInteger(b) || b < 0 || b > MAX_BUCKET)) return null;
  return {
    v: RESULT_VERSION,
    puzzle: puzzle.id,
    level: puzzle.level,
    hints: d.hints,
    wrongs: [...(d.wrongs as string[])],
    bucket: b as number | null,
  };
}

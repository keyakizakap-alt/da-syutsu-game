import type { GameState } from './game.ts';
import { allCleared } from './months.ts';

/** 開始画面の表示内容。ボタンの文言は常に「ゲームを始める」で、途中の記録があるときだけ続きの案内を添える */
export interface IntroCopy {
  resume: boolean;
  /** 文の区切りごとに分けた案内。狭い画面でも文の途中では折り返さない */
  note: string[];
}

export function hasProgress(state: GameState): boolean {
  return state.ticket || state.route.cleared > 0 || state.scene !== 'S1';
}

export function introCopy(state: GameState | null): IntroCopy {
  if (!state || !hasProgress(state)) return { resume: false, note: ['12駅・約20分。', '途中でやめても進み具合は残ります。'] };
  if (allCleared(state.route) && state.scene === 'S5') return { resume: true, note: ['元日駅に到着済み。', '記念乗車券から再開します。'] };
  return { resume: true, note: [`前回の続き（${state.route.cleared}駅通過）から`, '再開します。'] };
}

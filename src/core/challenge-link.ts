export interface ChallengeQuiz {
  status: 'success';
  factId: string;
  title: string;
  question: string;
  choices: string[];
  correctAnswerIndex: number;
  hints: string[];
  explanation: string;
}

const prefix = '#challenge=v1.';
const payloadLimit = 8000;

export function isChallengeQuiz(value: unknown): value is ChallengeQuiz {
  if (typeof value !== 'object' || !value) return false;
  const quiz = value as Partial<ChallengeQuiz>;
  const text = (item: unknown) => typeof item === 'string' && item.trim().length > 0;
  return quiz.status === 'success' && [quiz.factId, quiz.title, quiz.question, quiz.explanation].every(text) &&
    [0, 1, 2].some(index => index === quiz.correctAnswerIndex) &&
    [quiz.choices, quiz.hints].every(list => Array.isArray(list) && list.length === 3 && list.every(text));
}

export function challengeLink(pageUrl: string, quiz: ChallengeQuiz): string | null {
  const { status, factId, title, question, choices, correctAnswerIndex, hints, explanation } = quiz;
  const bytes = new TextEncoder().encode(JSON.stringify({
    status, factId, title, question, choices, correctAnswerIndex, hints, explanation,
  }));
  if (bytes.length > payloadLimit * 3 / 4) return null;

  const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = prefix + payload;
  return url.href;
}

/** undefined は通常のゲームURL、null は読み取れない挑戦切符を表す。 */
export function challengeFromHash(hash: string): ChallengeQuiz | null | undefined {
  if (!hash.startsWith('#challenge=')) return undefined;
  if (!hash.startsWith(prefix)) return null;
  const payload = hash.slice(prefix.length);
  if (payload.length > payloadLimit || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;

  try {
    const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const quiz: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return isChallengeQuiz(quiz) ? quiz : null;
  } catch {
    return null;
  }
}

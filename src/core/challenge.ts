export interface ChallengeSummary {
  id: string;
  title: string;
  month: number;
  category: string;
  participants: number;
}

export interface ChallengeProblem extends ChallengeSummary {
  factId: string;
  question: string;
  choices: string[];
}

export interface ChallengeResult {
  correct: boolean;
  selectedIndex: number;
  correctAnswerIndex: number;
  answerMs: number;
  hintCount: number;
  explanation: string;
}

export const challengeIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const challengePath = (id: string) => `/challenge/${id}`;

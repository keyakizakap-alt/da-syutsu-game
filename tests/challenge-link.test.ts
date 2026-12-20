import assert from 'node:assert/strict';
import test from 'node:test';
import { challengeFromHash, challengeLink, type ChallengeQuiz } from '../src/core/challenge-link.ts';

const quiz: ChallengeQuiz = {
  status: 'success', factId: 'T03', title: '勝数の合計 🏆',
  question: 'Aチームは18勝、Bチームは12勝。合計は？',
  choices: ['30勝', '6勝', '216勝'], correctAnswerIndex: 0,
  hints: ['2チームの勝数を使う。', '勝数を足す。', '18 + 12を計算。'],
  explanation: '18 + 12 = 30勝。',
};

test('共有リンクから日本語の問題を復元し、元のURLのクエリや入力データは引き継がない', () => {
  const source = { ...quiz, originalQuestion: '元問題', wrongCount: 2 };
  const link = challengeLink('https://game.example/train/?campaign=sample#other', source);
  assert.ok(link);
  const url = new URL(link);
  assert.equal(url.origin + url.pathname + url.search, 'https://game.example/train/');
  assert.deepEqual(challengeFromHash(url.hash), quiz);
});

test('通常のURLを識別し、壊れた、未対応、長すぎる共有リンクを拒否する', () => {
  assert.equal(challengeFromHash(''), undefined);
  assert.equal(challengeFromHash('#section'), undefined);
  for (const hash of ['#challenge=v1.', '#challenge=v2.YQ', '#challenge=v1.%', '#challenge=v1.YQ',
    `#challenge=v1.${'a'.repeat(8001)}`]) {
    assert.equal(challengeFromHash(hash), null);
  }
  const invalid = Buffer.from(JSON.stringify({ ...quiz, correctAnswerIndex: 3 })).toString('base64url');
  assert.equal(challengeFromHash(`#challenge=v1.${invalid}`), null);
  assert.equal(challengeLink('https://game.example/', { ...quiz, question: '謎'.repeat(3000) }), null);
});

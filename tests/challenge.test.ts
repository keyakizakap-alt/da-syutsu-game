import assert from 'node:assert/strict';
import test from 'node:test';
import { ADAPTION_ENDPOINT } from '../server/adaption.ts';
import { generateChallenge } from '../server/challenge.ts';

const env = {
  ADAPTION_API_KEY: 'server-key',
  ADAPTION_MODEL: 'stack/selection',
  ADAPTION_CHALLENGE_MODEL: 'stack/generation',
};
const input = {
  originPuzzleId: 'station-v1:2:classic', month: 2, category: 'スポーツ', originalStation: '雪と氷の駅', originalQuestion: '合計は何勝？',
  originalContext: 'Aチームは8勝、Bチームは6勝。', solveMethod: '内訳を足して合計を求める',
  wrongCount: 2, hintCount: 2, answerSeconds: 85,
};
const quiz = {
  status: 'success', sourceCitation: 'S1', sourceQuote: 'Aチームは7勝、Bチームは5勝した', title: '両チームの勝数',
  question: 'Aチームは7勝、Bチームは5勝した。両チームの勝数の合計は？',
  choices: ['12勝', '2勝', '13勝'], correctAnswerIndex: 0,
  hints: ['両チームの勝数に注目しよう。', '勝数を足し合わせよう。', '7に5を足そう。'],
  explanation: '7 + 5 = 12なので、12勝。',
};
const rowId = 'c1f708a8-55a9-4eb3-a124-086510f9aeec';
const { sourceCitation: _citation, sourceQuote: _quote, ...publicFields } = quiz;
const expectedQuiz = { ...publicFields, factId: rowId, month: input.month, category: input.category };
const hit = {
  attributes: { dataset_id: 'prod-fixture', dataset_name: 'jp_station_logic_puzzles_2026', row_id: rowId, citation_id: 'S1' },
  filename: 'puzzles.csv',
  text: '駅・錠: 雪と氷の駅\n問題: Aチームは7勝、Bチームは5勝した。\n勝数は合わせていくつ？\nA: 12勝\nB: 2勝\nC: 13勝\nD: 17勝\n正解: A\n解き方: 7と5を足す。\n出典 1: 資料A\n出典 2: 資料B',
};
const search = { type: 'file_search_call', status: 'completed', results: [hit] };

function upstream(text: string, output: unknown[] = [search]) {
  return async () => Response.json({ status: 'completed', output_text: text, output });
}

test('生成用 Stack でデータセット検索を要求し、検証済みの問題と出典の診断情報を取得する', async (t) => {
  const info = t.mock.method(console, 'info', () => {});
  let calls = 0;
  const response = await generateChallenge(input, {
    env: { ...env, ADAPTION_CHALLENGE_DATASET_ID: 'prod-fixture' },
    requestId: 'fixture-request',
    fetchImpl: async (url, init) => {
      calls++;
      assert.equal(url, ADAPTION_ENDPOINT);
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer server-key');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, env.ADAPTION_CHALLENGE_MODEL);
      assert.equal(body.max_output_tokens, 16384);
      assert.deepEqual(JSON.parse(body.input), input);
      assert.deepEqual(body.tools, [{ type: 'file_search', dataset_ids: ['prod-fixture'], search_mode: 'lexical' }]);
      assert.deepEqual(body.tool_choice, { type: 'function', name: 'file_search' });
      assert.equal(body.agentic_memory, false);
      assert.equal(body.self_improvement, false);
      assert.equal(body.store, false);
      const message = { content: [{ annotations: [{ type: 'file_citation', ...hit }] }] };
      return upstream(JSON.stringify({ ...quiz, factId: 'invented', month: 12, category: '別分野' }), [search, message])();
    },
  });
  assert.equal(calls, 1);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), expectedQuiz);
  assert.deepEqual(info.mock.calls[0]?.arguments, ['challenge.generated', {
    requestId: 'fixture-request', attempt: 1, status: 'success', upstreamStatus: 200, searches: 1, hits: 1, citations: 1,
  }]);
  assert.equal(info.mock.calls[1]?.arguments[0], 'challenge.generation_summary');
  assert.equal(info.mock.calls[1]?.arguments[1].firstOutcome, 'success');
  assert.equal(info.mock.calls[1]?.arguments[1].retryOutcome, undefined);
});

test('検索が完了してデータがないときは理由付きの no_data を返す', async () => {
  const noData = { status: 'no_data', reason: '対象駅に対応する行がありません。' };
  let calls = 0;
  const response = await generateChallenge(input, {
    env, fetchImpl: async () => {
      calls++;
      return upstream(JSON.stringify(noData), [{ ...search, results: [] }])();
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), noData);
  assert.equal(calls, 1);
});

test('JSON構文エラーの次は理由だけをプロンプトに足し、成功率の集計ログを機密情報なしで残す', async (t) => {
  const info = t.mock.method(console, 'info', () => {});
  const warn = t.mock.method(console, 'warn', () => {});
  const prompts: string[] = [];
  let reservations = 0;
  const response = await generateChallenge(input, {
    env: { ...env, CHALLENGE_REDIS_REST_TOKEN: 'redis-token-fixture', RATE_LIMIT_SALT: 'salt-fixture' },
    requestId: 'retry-fixture',
    reserveAttempt: async () => { reservations++; return undefined; },
    fetchImpl: async (_url, options) => {
      const payload = JSON.parse(String(options?.body));
      prompts.push(payload.instructions);
      assert.deepEqual(JSON.parse(payload.input), input);
      if (prompts.length === 1) {
        const privateHit = { ...hit, filename: 'salt-fixture', attributes: { row_id: 'redis-token-fixture' } };
        return upstream('malformed-body-fixture server-key', [{ ...search, results: [privateHit] }])();
      }
      return upstream(JSON.stringify(quiz))();
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), expectedQuiz);
  assert.equal(reservations, 2);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /前回は応答全体をJSONとして読み取れませんでした/);
  assert.doesNotMatch(prompts[1], /malformed-body-fixture|server-key/);
  const summaries = info.mock.calls.filter(call => call.arguments[0] === 'challenge.generation_summary');
  assert.equal(summaries.length, 1);
  const { elapsedMs, ...summary } = summaries[0].arguments[1];
  assert.ok(elapsedMs >= 0);
  assert.deepEqual(summary, { requestId: 'retry-fixture', firstOutcome: 'invalid_generated_json', retryOutcome: 'success', finalOutcome: 'success' });
  assert.doesNotMatch(JSON.stringify([...info.mock.calls, ...warn.mock.calls].map(call => call.arguments)),
    /server-key|redis-token-fixture|salt-fixture|malformed-body-fixture|Aチームは/);
});

test('JSON形式違反でも再生成は1回までで、no_data は失敗理由を持たない場合も再生成しない', async () => {
  const prompts: string[] = [];
  const failed = await generateChallenge(input, {
    env, fetchImpl: async (_url, options) => {
      prompts.push(JSON.parse(String(options?.body)).instructions);
      return upstream(JSON.stringify({ ...quiz, choices: ['12勝'] }))();
    },
  });
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { status: 'error', error: 'invalid_generated_quiz' });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /前回はJSONの必須項目、型、または値/);

  let calls = 0;
  const noData = await generateChallenge(input, {
    env, fetchImpl: async () => { calls++; return upstream('{"status":"no_data"}')(); },
  });
  assert.equal(noData.status, 502);
  assert.equal(calls, 1);
});

test('時間不足では再生成せず、利用枠の確認で時間が減った場合も再確認する', async (t) => {
  const info = t.mock.method(console, 'info', () => {});
  for (const beforeGate of [87_000, 80_000]) {
    let elapsed = 0;
    let calls = 0;
    let reservations = 0;
    const result = await generateChallenge(input, {
      env, elapsedNow: () => elapsed,
      reserveAttempt: async () => {
        reservations++;
        if (reservations === 2) elapsed = 95_000;
        return undefined;
      },
      fetchImpl: async () => { calls++; elapsed = beforeGate; return upstream('{broken')(); },
    });
    assert.equal(calls, 1);
    assert.equal(reservations, beforeGate === 87_000 ? 1 : 2);
    assert.equal(result.status, 502);
    assert.deepEqual(await result.json(), { status: 'error', error: 'invalid_generated_json' });
    assert.equal(info.mock.calls.at(-1)?.arguments[1].retrySkippedReason, 'insufficient_time');
  }
});

test('再生成の待機時間は初回から通算110秒を超えない', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let elapsed = 0;
  let calls = 0;
  const response = await generateChallenge(input, {
    env, elapsedNow: () => elapsed,
    fetchImpl: async (_url, options) => {
      calls++;
      if (calls === 1) {
        elapsed = 65_000;
        t.mock.timers.tick(65_000);
        return upstream('{broken')();
      }
      const signal = options!.signal!;
      const result = new Promise<Response>((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      t.mock.timers.tick(44_999);
      assert.equal(signal.aborted, false);
      t.mock.timers.tick(1);
      assert.equal(signal.aborted, true);
      return result;
    },
  });
  assert.equal(calls, 2);
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { status: 'error', error: 'adaption_timeout' });
});

test('生成用Stackの設定不足は推論前に拒否する', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('unexpected Adaption call'); };
  const response = await generateChallenge(input, { env: { ...env, ADAPTION_CHALLENGE_MODEL: '' }, fetchImpl });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'error', error: 'not_configured' });
  assert.equal(calls, 0);
});

test('不正な生成内容と検索の証拠がない結果を拒否する', async () => {
  const cases = [
    ['```json\n{}\n```', 'invalid_generated_json'],
    [JSON.stringify({ ...quiz, sourceCitation: undefined }), 'invalid_generated_quiz'],
    [JSON.stringify({ ...quiz, sourceCitation: ['S1', 'S2'] }), 'invalid_generated_quiz'],
    [JSON.stringify({ ...quiz, choices: ['12勝', '１２勝', '2勝'] }), 'invalid_generated_quiz'],
    [JSON.stringify({ ...quiz, correctAnswerIndex: 3 }), 'invalid_generated_quiz'],
    [JSON.stringify({ ...quiz, correctAnswerIndex: 1 }), 'unverified_generated_answer'],
    [JSON.stringify({ ...quiz, hints: ['1', '2'] }), 'invalid_generated_quiz'],
    [JSON.stringify({ ...quiz, question: `${input.originalContext}${input.originalQuestion}` }), 'duplicate_origin_puzzle'],
    [JSON.stringify({ status: 'no_data' }), 'invalid_generated_quiz'],
  ];
  for (const [text, error] of cases) {
    const response = await generateChallenge(input, { env, fetchImpl: upstream(text!) });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { status: 'error', error });
  }
  for (const output of [[], [{ ...search, status: 'failed' }]]) {
    const response = await generateChallenge(input, { env, fetchImpl: upstream(JSON.stringify(quiz), output) });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { status: 'error', error: 'missing_dataset_evidence' });
  }
  for (const results of [
    [],
    [{ ...hit, attributes: { ...hit.attributes, citation_id: 'S2' } }],
    [{ ...hit, attributes: { ...hit.attributes, row_id: '' }, text: `${hit.text}\nrow_id: ${rowId}` }],
    [{ ...hit, attributes: { ...hit.attributes, dataset_name: 'old-dataset' } }],
    [{ ...hit, text: hit.text.replace('雪と氷の駅', '野球の駅') }],
    [hit, { ...hit, attributes: { ...hit.attributes, row_id: 'another-row' } }],
  ]) {
    const response = await generateChallenge(input, { env, fetchImpl: upstream(JSON.stringify(quiz), [{ ...search, results }]) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'no_data');
  }
});

test('同じ根拠行から確認できない引用・数値と登録済み問題の丸写しを拒否する', async () => {
  const cases = [
    { output: { ...quiz, sourceQuote: 'Bチームは5勝した。両チームの勝数' }, results: [hit], error: 'unverified_generated_premise' },
    { output: { ...quiz, question: `${quiz.sourceQuote}。3勝を追加した後の合計は？` }, results: [hit], error: 'unverified_generated_premise' },
    { output: { ...quiz, question: `${quiz.sourceQuote}。さらに5勝を追加した後の合計は？` }, results: [hit], error: 'unverified_generated_premise' },
    { output: { ...quiz, question: `${quiz.sourceQuote}。選択肢にある17勝を加えた合計は？` }, results: [hit], error: 'unverified_generated_premise' },
    { output: { ...quiz, question: 'Aチームは7勝、Bチームは5勝した。勝数は合わせていくつ？' }, results: [hit], error: 'duplicate_dataset_puzzle' },
    { output: quiz, results: [hit, { ...hit, attributes: { ...hit.attributes, citation_id: 'S2', row_id: 'another-row' },
      text: `駅・錠: 雪と氷の駅\n問題: ${quiz.question}` }], error: 'duplicate_dataset_puzzle' },
    { output: { ...quiz, explanation: '10 + 2 = 12' }, results: [hit], error: 'unverified_generated_answer' },
    { output: { ...quiz, choices: ['14勝', '2勝', '13勝'], explanation: '7 + 7 = 14' }, results: [hit], error: 'unverified_generated_answer' },
  ];
  for (const { output, results, error } of cases) {
    const response = await generateChallenge(input, { env, fetchImpl: upstream(JSON.stringify(output), [{ ...search, results }]) });
    assert.equal(response.status, 502, error);
    assert.deepEqual(await response.json(), { status: 'error', error });
  }
});

test('錠は明示した別名で照合し、同じ月の別駅には対応付けない', async () => {
  const lock = { ...input, originPuzzleId: 'p1-hard', originalStation: '最後の扉の錠', month: 12 };
  for (const [label, expected] of [['扉の錠', 'success'], ['流行語の駅', 'no_data']]) {
    const results = [{ ...hit, text: hit.text.replace('雪と氷の駅', label) }];
    const response = await generateChallenge(lock, { env, fetchImpl: async (_url, options) => {
      const sent = JSON.parse(JSON.parse(String(options?.body)).input);
      assert.equal(sent.originalStation, lock.originalStation);
      assert.equal(sent.alternateStationTitle, '扉の錠');
      return upstream(JSON.stringify(quiz), [{ ...search, results }])();
    } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, expected);
  }
});

test('本文が空のときだけ上流応答の構造と使用量を記録し、本文や機密情報は記録しない', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const info = t.mock.method(console, 'info', () => {});
  const privateText = 'private-response-fixture';
  const privateQuery = 'private-search-query-fixture';
  const evidence = { ...search, queries: [privateQuery], results: [{ ...hit, text: 'private-search-result-fixture' }] };
  const modelResponse = {
    status: 'completed',
    output_text: ' \n ',
    output: [
      evidence,
      { type: 'reasoning', content: [{ type: 'reasoning_text', text: privateText }], stop_reason: 'tool_calls' },
      { type: 'message', content: [{ type: 'text', text: privateText }, { type: privateText, text: privateText }], finish_reason: 'stop' },
    ],
    finish_reason: privateText,
    usage: { input_tokens: 120, output_tokens: 30, total_tokens: 150,
      input_tokens_details: { cached_tokens: 20 }, output_tokens_details: { reasoning_tokens: 25, extra: privateText } },
  };
  const empty = await generateChallenge(input, { env, fetchImpl: async () => Response.json(modelResponse) });
  assert.equal(empty.status, 502);
  assert.deepEqual(await empty.json(), { status: 'error', error: 'adaption_empty' });
  const { requestId: _requestId, upstreamDetail: _upstreamDetail, ...diagnostics } = warn.mock.calls[0]?.arguments[1];
  assert.equal(warn.mock.calls[0]?.arguments[0], 'challenge.failed');
  assert.deepEqual(diagnostics, {
    attempt: 1, error: 'adaption_empty', upstreamStatus: 200, searches: 1, hits: 1, citations: 0,
    responseStatus: 'completed', outputTextPresent: true, outputTextType: 'string', outputTextLength: 3,
    outputItemCount: 3, outputTypes: ['file_search_call', 'reasoning', 'message'],
    contentTypes: [[], ['reasoning_text'], ['text', 'other']],
    finishReasons: ['other', 'tool_calls', 'stop'],
    usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150, cachedInputTokens: 20, reasoningTokens: 25 },
  });
  assert.doesNotMatch(JSON.stringify([...warn.mock.calls, ...info.mock.calls].map(call => call.arguments)),
    /private-response-fixture|private-search-query-fixture|private-search-result-fixture|server-key|合計は何勝/);

  const searchOnly = await generateChallenge(input, { env, fetchImpl: async () => Response.json({ status: 'completed', output: [search] }) });
  assert.equal((await searchOnly.json()).error, 'adaption_empty');
  const searchOnlyDiagnostics = warn.mock.calls[1]?.arguments[1];
  assert.equal(searchOnlyDiagnostics.outputTextPresent, false);
  assert.equal(searchOnlyDiagnostics.outputTextType, 'undefined');
  assert.equal(searchOnlyDiagnostics.outputTextLength, undefined);
  assert.deepEqual(searchOnlyDiagnostics.outputTypes, ['file_search_call']);

  const incomplete = await generateChallenge(input, {
    env, fetchImpl: async () => Response.json({ ...modelResponse, status: 'incomplete' }),
  });
  assert.equal((await incomplete.json()).error, 'adaption_upstream');
  assert.equal('outputTextPresent' in warn.mock.calls[2]?.arguments[1], false);
});

test('上流エラーや未完了の応答を問題に置き換えず、タイムアウトを区別する', async (t) => {
  const cases = [
    [() => new Response('private error details', { status: 401 }), 'adaption_auth'],
    [() => new Response('private error details', { status: 429 }), 'adaption_busy'],
    [() => new Response('<html>'), 'adaption_upstream'],
    [() => Response.json({ status: 'incomplete', output_text: JSON.stringify(quiz) }), 'adaption_upstream'],
    [() => Response.json({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }), 'adaption_output_limit'],
  ] as const;
  for (const [makeResponse, error] of cases) {
    const response = await generateChallenge(input, { env, fetchImpl: async () => makeResponse() });
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { status: 'error', error });
  }

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = generateChallenge(input, {
    env,
    fetchImpl: async (_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
      t.mock.timers.tick(110_000);
    }),
  });
  const response = await pending;
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { status: 'error', error: 'adaption_timeout' });
});

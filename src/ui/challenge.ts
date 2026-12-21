import { challengeFromHash, type ChallengeQuiz } from '../core/challenge-link.ts';
import { challengeIdPattern, challengePath, type ChallengeProblem, type ChallengeResult, type ChallengeSummary } from '../core/challenge.ts';
import { formatDuration } from '../core/months.ts';
import { rankedPuzzlePlays, type PuzzlePlay } from '../core/puzzle-history.ts';

class ChallengeError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function describe(error: unknown) {
  const code = error instanceof ChallengeError ? error.code : '';
  switch (code) {
    case 'storage_not_configured':
    case 'storage_unavailable':
    case 'rate_limit_not_configured': return '今は切符を保存できません。時間をおいてもう一度お試しください。';
    case 'not_configured':
    case 'adaption_output_limit':
    case 'adaption_timeout': return '問題を作れませんでした。「特別ダイヤの切符を作る」をお試しください。';
    case 'rate_limited': return '問題の生成回数が上限に達しました。時間を空けてお試しください。';
    case 'not_found': return 'この挑戦切符は見つかりませんでした。';
    case 'forbidden': return '公開状態を変更できるのは、切符を作成したブラウザーです。';
    case 'invalid_generated_json':
    case 'invalid_generated_quiz': return '生成された問題の形式を確認できませんでした。もう一度試すか、別の元問題を選んでください。';
    case 'generation_disabled': return '現在、挑戦切符の問題生成は停止しています。';
    case 'unsupported_origin_puzzle': return 'この謎は派生問題の生成に対応していません。別の元問題を選んでください。';
    case 'duplicate_origin_puzzle': return '元の謎と同じ問題が返りました。もう一度試すか、別の元問題を選んでください。';
    case 'unverified_generated_answer': return '生成された問題の正解を確認できませんでした。もう一度試すか、別の元問題を選んでください。';
    default: return '通信を完了できませんでした。時間をおいてもう一度お試しください。';
  }
}

type Generated = (Omit<ChallengeProblem, 'participants'> & { status: 'success'; published: false }) |
  { status: 'no_data'; reason: string };
type PlayReply = { kind: 'started'; hints: string[] } | { kind: 'hint'; step: number; text: string } |
  { kind: 'result'; result: ChallengeResult };

export function mountChallenge(shell: HTMLElement, aiEnabled: () => boolean, history: () => PuzzlePlay[] | undefined) {
  const dialog = document.createElement('dialog');
  dialog.className = 'epilogue';
  dialog.setAttribute('aria-labelledby', 'challenge-title');
  dialog.innerHTML = `<header><small>挑戦切符</small><button type="button" aria-label="閉じる">×</button></header>
    <article>
      <h2 id="challenge-title" tabindex="-1"></h2>
      <div class="ep-story"></div>
      <div class="ep-choices" data-challenge-choices></div>
      <div class="ep-choices" data-challenge-share hidden>
        <button type="button" class="btn">共有リンクをコピー</button>
        <input type="url" class="challenge-link" aria-label="挑戦切符の共有リンク" readonly hidden>
      </div>
      <p role="status"></p><footer></footer>
    </article>`;
  shell.append(dialog);
  const title = dialog.querySelector('h2')!;
  const story = dialog.querySelector<HTMLElement>('.ep-story')!;
  const choices = dialog.querySelector<HTMLElement>('[data-challenge-choices]')!;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const progress = dialog.querySelector('footer')!;
  const share = dialog.querySelector<HTMLElement>('[data-challenge-share]')!;
  const shareUrl = share.querySelector('input')!;
  let pending: AbortController | undefined;
  let latestId: string | undefined;

  function cancel() {
    pending?.abort();
    pending = undefined;
  }

  function page(name: string) {
    cancel();
    title.textContent = name;
    story.replaceChildren();
    choices.replaceChildren();
    share.hidden = true;
    shareUrl.hidden = true;
    shareUrl.value = '';
    status.textContent = '';
    progress.textContent = '';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    title.focus();
  }

  function note(text: string) {
    const line = document.createElement('p');
    line.textContent = text;
    story.append(line);
    return line;
  }

  function button(label: string, onClick: (control: HTMLButtonElement) => void, primary = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = primary ? 'btn primary' : 'btn';
    control.textContent = label;
    control.onclick = () => onClick(control);
    choices.append(control);
    return control;
  }

  async function run<T>(work: (signal: AbortSignal) => Promise<T>, done: (value: T) => void, long = false) {
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    const started = performance.now();
    const timeout = long ? 120_000 : 12_000;
    const ticker = long ? window.setInterval(() => {
      if (pending === controller) {
        progress.textContent = `経過 ${Math.floor((performance.now() - started) / 1000)}秒 ／ 最大120秒`;
      }
    }, 1000) : undefined;
    const timer = window.setTimeout(() => controller.abort(), timeout);
    try {
      const value = await work(controller.signal);
      if (pending === controller && dialog.open) {
        pending = undefined;
        progress.textContent = '';
        done(value);
      }
    } catch (error) {
      if (pending === controller && dialog.open) {
        status.textContent = controller.signal.aborted ? '時間内に応答がありませんでした。' : describe(error);
      }
    } finally {
      window.clearTimeout(timer);
      window.clearInterval(ticker);
      if (pending === controller) {
        pending = undefined;
        progress.textContent = '';
      }
    }
  }

  async function api<T>(endpoint: string, signal: AbortSignal, body?: object): Promise<T> {
    const response = await fetch(`/api/challenge/${endpoint}`, {
      cache: 'no-store', signal, credentials: 'same-origin',
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json) throw new ChallengeError(json?.error ?? `HTTP ${response.status}`);
    return json;
  }

  dialog.querySelector<HTMLButtonElement>('header button')!.onclick = () => {
    cancel();
    dialog.close();
  };
  dialog.oncancel = cancel;
  dialog.onclose = () => { if (!dialog.open) cancel(); };

  share.querySelector('button')!.onclick = async () => {
    const url = shareUrl.value;
    try {
      await navigator.clipboard.writeText(url);
      if (dialog.open && shareUrl.value === url) status.textContent = '共有リンクをコピーしました。';
    } catch {
      if (dialog.open && shareUrl.value === url) {
        shareUrl.hidden = false;
        shareUrl.focus();
        shareUrl.select();
        status.textContent = '選択したリンクをコピーして共有できます。';
      }
    }
  };

  function showResult(ticket: ChallengeProblem, result: ChallengeResult) {
    page('挑戦結果');
    note(ticket.title);
    note(result.correct ? '正解です。' : '不正解です。');
    note(`正解　${ticket.choices[result.correctAnswerIndex]}`);
    note(result.explanation);
    note(`解答時間 ${Math.floor(result.answerMs / 1000)}秒 ／ ヒント ${result.hintCount}回`);
    button('みんなの挑戦切符', openList);
    button('問題に戻る', () => openTicket(ticket.id));
  }

  function play(ticket: ChallengeProblem, hints: string[]) {
    page(ticket.title);
    note(ticket.question);
    for (const [i, hint] of hints.entries()) note(`ヒント ${i + 1}　${hint}`);
    const submit = (action: object, onReply: (reply: PlayReply) => void) => {
      if (pending) return;
      status.textContent = '確認しています…';
      void run(signal => api<PlayReply>('play', signal, { id: ticket.id, ...action }), reply => {
        status.textContent = '';
        if (reply.kind === 'result') showResult(ticket, reply.result);
        else onReply(reply);
      });
    };
    ticket.choices.forEach((choice, index) => button(choice, () => submit({ action: 'answer', choice: index }, () => {})));
    if (hints.length < 3) button('ヒントを見る', () => submit({ action: 'hint', step: hints.length + 1 }, reply => {
      if (reply.kind === 'hint') play(ticket, [...hints, reply.text]);
    }));
  }

  function publication(ticket: ChallengeProblem, published: boolean) {
    let listed = published;
    const audience = () => listed ? '公開中です。一覧から誰でも挑戦できます。' : '一覧には載っていません。リンクを知っている人だけが遊べます。';
    const visibility = note(audience());
    const control = button(listed ? '公開を解除する' : 'みんなの挑戦切符に公開する', () => {
      if (pending) return;
      const next = !listed;
      void run(signal => api<{ published: boolean }>('publish', signal, { id: ticket.id, published: next }), value => {
        listed = value.published;
        visibility.textContent = audience();
        control.textContent = listed ? '公開を解除する' : 'みんなの挑戦切符に公開する';
        status.textContent = listed ? 'みんなの挑戦切符に公開しました。' : '一覧から外しました。共有リンクからは引き続き挑戦できます。';
      });
    });
  }

  function showTicket(ticket: ChallengeProblem, published?: boolean) {
    page(ticket.title);
    note(`${ticket.month}月・${ticket.category} ／ 挑戦 ${ticket.participants}人`);
    note(ticket.question);
    shareUrl.value = new URL(challengePath(ticket.id), window.location.href).href;
    share.hidden = false;
    shareUrl.hidden = false;
    shareUrl.onclick = () => shareUrl.select();
    button('挑戦する', () => {
      if (pending) return;
      status.textContent = '挑戦を準備しています…';
      void run(signal => api<PlayReply>('play', signal, { id: ticket.id, action: 'start' }), reply => {
        if (reply.kind === 'started') play(ticket, reply.hints);
        else if (reply.kind === 'result') showResult(ticket, reply.result);
      });
    }, true);
    button('みんなの挑戦切符', openList);
    if (published !== undefined) publication(ticket, published);
    if (latestId === ticket.id) button('別の問題を生成する', openGenerator);
  }

  function openTicket(id: string) {
    page('挑戦切符');
    status.textContent = '問題を読み込んでいます…';
    void run(async signal => {
      const ticket = await api<ChallengeProblem>(`play?id=${id}`, signal);
      const visibility = await api<{ published?: boolean }>('publish', signal, { id }).catch(() => undefined);
      return { ticket, visibility };
    }, ({ ticket, visibility }) => showTicket(ticket, visibility?.published));
  }

  function openList() {
    page('みんなの挑戦切符');
    if (rankedPuzzlePlays(history()).length) button('解いた問題から挑戦切符を作る', openGenerator);
    loadPage();
    function loadPage(cursor?: string) {
      status.textContent = '公開された挑戦切符を読み込んでいます…';
      void run(signal => api<{ items: ChallengeSummary[]; nextCursor: string | null }>(
        cursor ? `list?cursor=${encodeURIComponent(cursor)}` : 'list', signal,
      ), ({ items, nextCursor }) => {
        status.textContent = '';
        choices.querySelector('[data-more]')?.remove();
        if (!cursor && !items.length && !nextCursor) note('公開された挑戦切符はまだありません。');
        for (const item of items) {
          const pick = button(`${item.title} ／ ${item.month}月・${item.category} ／ 挑戦 ${item.participants}人`, () => openTicket(item.id));
          pick.classList.add('challenge-list-item');
        }
        if (nextCursor) button('さらに表示', () => loadPage(nextCursor)).dataset.more = '';
      });
    }
  }

  function openGenerator() {
    page('挑戦切符を作る');
    if (latestId) button('このタブで作った切符を見る', () => openTicket(latestId!));
    if (!aiEnabled()) {
      status.textContent = '切符を作るには「記録とプライバシー」で外部送信を許可してください。';
      return;
    }
    const ranked = rankedPuzzlePlays(history());
    if (!ranked.length) {
      status.textContent = 'この周回には、出題から正解までを記録できた謎がありません。新しい周回で遊ぶと元問題を選べます。';
      return;
    }
    let lastAttempt: string | undefined;
    const alternate = () => {
      const selectedId = story.querySelector('select')?.value || lastAttempt;
      const item = ranked.find(entry=>entry.origin.id===selectedId) ?? ranked[0];
      if (pending || !aiEnabled()) return;
      status.textContent = '特別ダイヤを用意しています…';
      void run(signal => api<Generated>('generate', signal, {
        variant: 'timetable', originPuzzleId:item.origin.id, wrongCount:item.play.wrongCount,
        hintCount:item.play.hintCount, answerMs:item.answerMs,
      }), data => {
        if(data.status!=='success') {status.textContent='切符を作れませんでした。もう一度お試しください。';return;}
        latestId=data.id;
        showTicket({...data,participants:0},data.published);
      });
    };
    status.textContent = '元問題の候補を確認しています…';
    void run(signal => api<{ supportedOriginIds: string[] | null }>('generate', signal), ({ supportedOriginIds }) => {
      const available = supportedOriginIds === null ? ranked : ranked.filter(item => supportedOriginIds.includes(item.origin.id));
      if (!available.length) {
        status.textContent = '今回は特別ダイヤの問題を選べます。';
        button('特別ダイヤの切符を作る', alternate);
        return;
      }
      status.textContent = '';
      showOrigins(available, id => { lastAttempt=id; });
      note('選んだ月の運行ダイヤを使った、時刻や暦の謎も作れます。');
      button('特別ダイヤの切符を作る', alternate);
    });
  }

  function showOrigins(available: ReturnType<typeof rankedPuzzlePlays>, attempted:(id:string)=>void) {
    const label = document.createElement('label');
    label.textContent = '元問題を選ぶ';
    const select = document.createElement('select');
    select.className = 'challenge-link';
    const unavailable = new Set<string>();
    for (const { origin } of available) {
      select.append(new Option(`${origin.month}月・${origin.category} ／ ${origin.title}「${origin.question}」`, origin.id));
    }
    label.append(select);
    story.append(label);
    const summary = document.createElement('p');
    summary.className = 'ep-quote';
    story.append(summary);
    note('作った切符は、公開を選ぶまで一覧に掲載されません。');
    const selected = () => available.find(item => item.origin.id === select.value);
    const summarize = () => {
      const item = selected();
      const recommended = available.find(candidate => !unavailable.has(candidate.origin.id));
      summary.textContent = item ? `${item === recommended ? 'おすすめ　' : ''}${item.origin.month}月 ${item.origin.title}\n` +
        `不正解 ${item.play.wrongCount}回 ／ ヒント ${item.play.hintCount}回 ／ 解答時間 ${formatDuration(item.answerMs)}` : '';
      generate.disabled = !item;
    };
    const generate = button('問題を生成する', () => {
      const item = selected();
      if (!item || pending || !aiEnabled() || unavailable.has(item.origin.id)) return;
      const originPuzzleId = item.origin.id;
      attempted(originPuzzleId);
      status.textContent = '問題を生成しています…';
      void run(signal => api<Generated>('generate', signal, {
        originPuzzleId, wrongCount: item.play.wrongCount, hintCount: item.play.hintCount, answerMs: item.answerMs,
      }), data => {
        if (data.status === 'no_data') {
          unavailable.add(originPuzzleId);
          const option = Array.from(select.options).find(option => option.value === originPuzzleId)!;
          option.disabled = true;
          option.textContent += '（今回は選べません）';
          select.value = available.find(candidate => !unavailable.has(candidate.origin.id))?.origin.id ?? '';
          summarize();
          status.textContent = `この問題に合う別の謎が見つかりませんでした。${select.value ? '別の元問題を選んでください。' : '特別ダイヤの切符をお試しください。'}`;
          return;
        }
        latestId = data.id;
        showTicket({ ...data, participants: 0 }, data.published);
      }, true);
    }, true);
    select.onchange = summarize;
    summarize();
  }

  function openLegacy(quiz: ChallengeQuiz) {
    page(quiz.title);
    note(quiz.question);
    shareUrl.value = window.location.href;
    share.hidden = false;
    let used = 0;
    quiz.choices.forEach((choice, index) => button(choice, control => {
      if (index !== quiz.correctAnswerIndex) {
        control.disabled = true;
        status.textContent = '不正解です。別の選択肢を選んでください。';
        return;
      }
      for (const control of choices.querySelectorAll('button')) control.disabled = true;
      note(quiz.explanation);
      status.textContent = '正解です。解説を表示しました。';
    }));
    button('ヒントを見る', control => {
      status.textContent = `ヒント ${used + 1}　${quiz.hints[used]}`;
      control.disabled = ++used === quiz.hints.length;
    });
  }

  function openShared() {
    const path = window.location.pathname;
    if (path.startsWith('/challenge/')) {
      const id = path.slice('/challenge/'.length).replace(/\/$/, '');
      if (challengeIdPattern.test(id)) openTicket(id);
      else {
        page('挑戦切符');
        status.textContent = '共有リンクを読み取れませんでした。';
      }
      return;
    }
    const quiz = challengeFromHash(window.location.hash);
    if (quiz === undefined) return;
    if (quiz) openLegacy(quiz);
    else {
      page('挑戦切符');
      status.textContent = '共有リンクを読み取れませんでした。';
    }
  }

  return { openGenerator, openShared, openList };
}

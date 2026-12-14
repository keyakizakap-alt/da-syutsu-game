/**
 * 画面（仕様書 p.5）。判定は core/game.ts の step() に任せ、ここでは表示と入力だけを扱う。
 */
import {
  step,
  initialState,
  sceneMessage,
  displayDate,
  canReturnToCabin,
  type Action,
  type GameState,
  type Scene,
} from '../core/game.ts';
import type { SaveStore } from '../core/save.ts';
import type { SoundSystem } from './audio.ts';
import { ASSETS } from './assets.ts';
import { ICONS } from './icons.ts';

export interface AppDeps {
  root: HTMLElement;
  store: SaveStore;
  sound: SoundSystem;
  /** 起動時の記録の読み込み結果 */
  boot: { state: GameState; corrupt: boolean };
  /** 保存できない環境か */
  storageUnavailable: () => boolean;
  reducedMotion: () => boolean;
}

interface LogLine {
  text: string;
  speaker: 'narration' | 'bird';
}

const DIGIT_NAMES = ['時の十の位', '時の一の位', '分の十の位', '分の一の位'] as const;

const TEXT_DESCRIPTIONS: Record<Scene, string> = {
  S1: '夜の車内。窓の外は雪の街と川。行先表示は「次は 12月32日」。左の座席には裏向きの切符と、制帽をかぶった小鳥の車掌。右の扉には4桁の錠がかかっている。',
  S2: '拾った切符の表を見ている。',
  S3: '扉の錠の前。錠には「発車の1分後は？」と刻まれ、4桁の数字を合わせるようになっている。',
  S4: '扉が開き、外は元日の朝焼け。ホームには「元日」の駅名標。',
  S5: '元日駅のホーム。海から初日の出が昇っている。',
};

const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  html = '',
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (html) el.innerHTML = html;
  return el;
};

export function createApp(deps: AppDeps) {
  const { root, store, sound } = deps;
  let state: GameState = deps.boot.state;
  let blockedByCorrupt = deps.boot.corrupt;
  let textMode = false;
  let busy = false; // 解錠演出中は操作を無視する
  /** 演出の途中で、まだ前の画面を見せておくための上書き */
  let displayOverride: Scene | null = null;
  let cursor = 0; // 数字キー入力の位置（左から）
  const log: LogLine[] = [];

  // ---------- 骨組み ----------
  root.innerHTML = '';
  const shell = h('div', { class: 'shell is-static' });
  shell.innerHTML = `
  <div class="frame">
    <header class="topbar">
      <div class="plate" role="group" aria-label="乗車中の列車">
        <span class="plate-icon" aria-hidden="true">${ICONS.train}</span>
        <span class="plate-text">
          <span class="plate-title">年越し終電</span>
          <span class="plate-date" data-ref="date"></span>
        </span>
        <button type="button" class="plate-ticket" data-ref="ticketBtn">${ICONS.ticket}<span>切符を見る</span></button>
      </div>
      <div class="tools">
        <button type="button" class="round" data-ref="hintBtn" aria-label="ヒント（小鳥の車掌に聞く）">${ICONS.bulb}</button>
        <button type="button" class="round" data-ref="menuBtn" aria-label="メニュー" aria-haspopup="dialog">${ICONS.menu}</button>
      </div>
    </header>

    <main class="stage" data-ref="stage">
      <div class="scene" data-ref="scene" aria-hidden="false">
        <div class="layer view view-night" aria-hidden="true">
          <div class="pan"><img src="${ASSETS.night}" alt=""><img src="${ASSETS.night}" alt=""></div>
          <div class="snow"></div>
        </div>
        <div class="layer view view-morning" aria-hidden="true">
          <img src="${ASSETS.morning}" alt="">
          <span class="station-sign">元日</span>
        </div>
        <div class="doors" aria-hidden="true">
          <img class="door door-l" src="${ASSETS.door}" alt="">
          <img class="door door-r" src="${ASSETS.door}" alt="">
        </div>
        <img class="layer cabin" src="${ASSETS.cabin}" alt="" aria-hidden="true">
        <div class="layer morning-tint" aria-hidden="true"></div>
        <div class="next-board" aria-hidden="true"><span>次は</span><b data-ref="board"></b></div>
        <button type="button" class="spot spot-ticket" data-ref="seatTicket" aria-label="座席の切符を調べる">
          <img src="${ASSETS.ticket}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="spot spot-lock" data-ref="doorLock" aria-label="扉の錠を調べる">
          <img src="${ASSETS.lock}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="bird" data-ref="bird" aria-label="小鳥の車掌に話しかける（ヒント）">
          <img src="${ASSETS.bird}" alt="">
        </button>
      </div>

      <section class="ticket-view" data-ref="ticketView" aria-label="切符の表面">
        <div class="ticket-card big">
          <span class="tc-route">年越し終電</span>
          <span class="tc-date">2026年12月31日</span>
          <span class="tc-time"><b>23:59</b><small>発</small></span>
          <span class="tc-foot">大晦日 最終列車 ／ 1両目</span>
          <span class="tc-hole" aria-hidden="true"></span>
        </div>
      </section>

      <section class="puzzle" data-ref="puzzle" aria-label="扉の錠">
        <div class="puzzle-side">
          <div class="ticket-card small" aria-label="切符：2026年12月31日 23時59分 発">
            <span class="tc-route">年越し終電</span>
            <span class="tc-date">2026年12月31日</span>
            <span class="tc-time"><b>23:59</b><small>発</small></span>
            <span class="tc-hole" aria-hidden="true"></span>
          </div>
          <button type="button" class="btn ghost side-back" data-ref="sideBack">車内に戻る</button>
        </div>
        <div class="lock-panel" data-ref="lockPanel">
          <button type="button" class="bird bird-perch" data-ref="bird2" aria-label="小鳥の車掌に話しかける（ヒント）">
            <img src="${ASSETS.bird}" alt="">
          </button>
          <p class="lock-q" id="lock-q">発車の1分後は？</p>
          <div class="wheels" role="group" aria-labelledby="lock-q" data-ref="wheels"></div>
          <button type="button" class="btn primary unlock" data-ref="unlockBtn">解錠</button>
        </div>
      </section>

      <div class="banner" data-ref="banner"><span>2026年からの脱出</span></div>

      <section class="arrival" data-ref="arrival" aria-label="記念切符">
        <div class="memento">
          <span class="m-kicker">記念乗車券</span>
          <span class="m-route">大晦日 <i aria-hidden="true">→</i> 元日</span>
          <span class="m-date">2027.01.01</span>
          <span class="m-foot">年越し終電 ／ 元日駅 着</span>
          <span class="m-stamp" aria-hidden="true">着</span>
        </div>
      </section>

      <div class="text-desc" data-ref="textDesc" hidden></div>
    </main>

    <footer class="panel">
      <div class="dialogue" data-ref="dialogue">
        <ol class="log" data-ref="log" aria-label="これまでの台詞"></ol>
        <p class="line"><span class="who" data-ref="who">車掌</span><span data-ref="line"></span></p>
        <button type="button" class="dlg-toggle" data-ref="dlgToggle" aria-expanded="false" aria-label="これまでの台詞を開く">${ICONS.chevron}</button>
      </div>
      <div class="actions" data-ref="actions"></div>
    </footer>
  </div>

  <div class="sr-only" aria-live="polite" data-ref="live"></div>
  <div class="notice" data-ref="notice" role="status" hidden></div>

  <dialog class="sheet" data-ref="menu" aria-labelledby="menu-title">
    <h2 id="menu-title">メニュー</h2>
    <div class="sheet-list">
      <button type="button" class="btn primary" data-ref="mContinue">続ける</button>
      <button type="button" class="btn" data-ref="mSound" aria-pressed="false"></button>
      <button type="button" class="btn" data-ref="mCabin">車内に戻る</button>
      <button type="button" class="btn ghost" data-ref="mRestart">最初から</button>
    </div>
    <p class="sheet-note" data-ref="mNote"></p>
  </dialog>

  <dialog class="sheet" data-ref="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-desc">
    <h2 id="confirm-title">最初からやり直しますか？</h2>
    <p id="confirm-desc">拾った切符や錠の入力は消えます。音の設定は残ります。</p>
    <div class="sheet-row">
      <button type="button" class="btn" data-ref="cNo">やめる</button>
      <button type="button" class="btn primary" data-ref="cYes">最初から</button>
    </div>
  </dialog>

  <div class="overlay" data-ref="overlay" hidden>
    <div class="overlay-card" role="alertdialog" aria-modal="true" aria-labelledby="ov-title">
      <p id="ov-title" data-ref="ovTitle"></p>
      <div class="sheet-row" data-ref="ovActions"></div>
    </div>
  </div>`;
  root.append(shell);

  const ref = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const el = shell.querySelector<T>(`[data-ref="${name}"]`);
    if (!el) throw new Error(`missing ref ${name}`);
    return el;
  };
  const els = {
    date: ref('date'),
    ticketBtn: ref<HTMLButtonElement>('ticketBtn'),
    hintBtn: ref<HTMLButtonElement>('hintBtn'),
    menuBtn: ref<HTMLButtonElement>('menuBtn'),
    stage: ref('stage'),
    scene: ref('scene'),
    board: ref('board'),
    seatTicket: ref<HTMLButtonElement>('seatTicket'),
    doorLock: ref<HTMLButtonElement>('doorLock'),
    bird: ref<HTMLButtonElement>('bird'),
    bird2: ref<HTMLButtonElement>('bird2'),
    ticketView: ref('ticketView'),
    puzzle: ref('puzzle'),
    lockPanel: ref('lockPanel'),
    wheels: ref('wheels'),
    unlockBtn: ref<HTMLButtonElement>('unlockBtn'),
    banner: ref('banner'),
    arrival: ref('arrival'),
    textDesc: ref('textDesc'),
    dialogue: ref('dialogue'),
    log: ref('log'),
    who: ref('who'),
    line: ref('line'),
    dlgToggle: ref<HTMLButtonElement>('dlgToggle'),
    actions: ref('actions'),
    live: ref('live'),
    notice: ref('notice'),
    menu: ref<HTMLDialogElement>('menu'),
    mContinue: ref<HTMLButtonElement>('mContinue'),
    mSound: ref<HTMLButtonElement>('mSound'),
    mCabin: ref<HTMLButtonElement>('mCabin'),
    mRestart: ref<HTMLButtonElement>('mRestart'),
    mNote: ref('mNote'),
    confirm: ref<HTMLDialogElement>('confirm'),
    cNo: ref<HTMLButtonElement>('cNo'),
    cYes: ref<HTMLButtonElement>('cYes'),
    overlay: ref('overlay'),
    ovTitle: ref('ovTitle'),
    ovActions: ref('ovActions'),
  };

  // ---------- 錠の4桁 ----------
  const wheelEls: HTMLElement[] = [];
  DIGIT_NAMES.forEach((name, i) => {
    if (i === 2) els.wheels.append(h('span', { class: 'colon', 'aria-hidden': 'true' }, ':'));
    const wheel = h('div', { class: 'wheel' });
    const up = h('button', { type: 'button', class: 'nudge', tabindex: '-1', 'aria-label': `${name}を1つ上げる` }, ICONS.up);
    const face = h('div', {
      class: 'digit',
      role: 'spinbutton',
      tabindex: '0',
      'aria-label': name,
      'aria-valuemin': '0',
      'aria-valuemax': '9',
    });
    const down = h('button', { type: 'button', class: 'nudge', tabindex: '-1', 'aria-label': `${name}を1つ下げる` }, ICONS.down);
    up.addEventListener('click', () => dispatch({ type: 'cycleDigit', index: i, delta: 1 }));
    down.addEventListener('click', () => dispatch({ type: 'cycleDigit', index: i, delta: -1 }));
    face.addEventListener('focus', () => (cursor = i));
    face.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        dispatch({ type: 'cycleDigit', index: i, delta: 1 });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dispatch({ type: 'cycleDigit', index: i, delta: -1 });
      } else if (e.key === 'ArrowRight' && i < 3) {
        e.preventDefault();
        wheelEls[i + 1].focus();
      } else if (e.key === 'ArrowLeft' && i > 0) {
        e.preventDefault();
        wheelEls[i - 1].focus();
      }
    });
    wheel.append(up, face, down);
    els.wheels.append(wheel);
    wheelEls.push(face);
  });

  // ---------- 台詞 ----------
  const say = (text: string, speaker: 'narration' | 'bird' = 'narration', announce = true) => {
    const last = log[log.length - 1];
    if (!last || last.text !== text) {
      log.push({ text, speaker });
      if (log.length > 6) log.shift();
    }
    els.line.textContent = text;
    els.who.hidden = speaker !== 'bird';
    els.dialogue.dataset.speaker = speaker;
    els.log.innerHTML = '';
    for (const l of log.slice(0, -1)) {
      const li = h('li');
      li.textContent = (l.speaker === 'bird' ? '車掌：' : '') + l.text;
      els.log.append(li);
    }
    if (announce) {
      // 同じ文でも読み上げ直されるよう、一度空にしてから入れる
      els.live.textContent = '';
      window.setTimeout(() => (els.live.textContent = (speaker === 'bird' ? '車掌：' : '') + text), 30);
    }
  };

  els.dlgToggle.addEventListener('click', () => {
    const open = els.dialogue.classList.toggle('is-open');
    els.dlgToggle.setAttribute('aria-expanded', String(open));
    els.dlgToggle.setAttribute('aria-label', open ? 'これまでの台詞を閉じる' : 'これまでの台詞を開く');
  });

  // ---------- 保存・通知 ----------
  let noticeTimer = 0;
  const notice = (text: string, sticky = false) => {
    els.notice.textContent = text;
    els.notice.hidden = false;
    window.clearTimeout(noticeTimer);
    if (!sticky) noticeTimer = window.setTimeout(() => (els.notice.hidden = true), 6000);
  };

  const persist = () => {
    if (blockedByCorrupt) return; // 選ぶまで記録を変更しない
    store.save(state);
  };

  // ---------- 操作 ----------
  const pulse = (el: HTMLElement) => {
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
    window.setTimeout(() => el.classList.remove('pulse'), 1800);
  };

  function dispatch(action: Action) {
    if (busy || blockedByCorrupt) return;
    const before = state;
    const result = step(state, action);
    state = result.state;
    if (result.changed) persist();

    if (before.scene !== state.scene && state.scene === 'S3') cursor = 0;
    if (result.message) say(result.message, result.speaker);

    for (const effect of result.effects) {
      if (effect === 'highlightSeat') {
        pulse(els.seatTicket);
        const mobileBtn = els.actions.querySelector<HTMLElement>('[data-act="ticket"]');
        if (mobileBtn) pulse(mobileBtn);
      }
      if (effect === 'unlockSequence') playUnlock();
    }

    if (action.type === 'unlock' && !result.effects.includes('unlockSequence')) {
      if (!deps.reducedMotion()) {
        els.lockPanel.classList.remove('shake');
        void els.lockPanel.offsetWidth;
        els.lockPanel.classList.add('shake');
      }
    }
    if (action.type === 'toggleSound') {
      sound.setEnabled(state.sound);
      if (state.sound) sound.unlock();
    }

    render();

    // 画面が変わったら、その画面の主操作へフォーカスを移す
    if (before.scene !== state.scene && !busy) focusPrimary();
  }

  const focusPrimary = () => {
    const target =
      state.scene === 'S3'
        ? wheelEls[0]
        : els.actions.querySelector<HTMLElement>('.btn.primary') ?? els.actions.querySelector<HTMLElement>('.btn');
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  };

  function playUnlock() {
    sound.bell();
    if (deps.reducedMotion()) return; // 動きを減らす設定では即時に切り替える
    busy = true;
    displayOverride = 'S3';
    shell.classList.add('is-unlocking');
    window.setTimeout(() => {
      displayOverride = null;
      render();
      window.setTimeout(() => {
        busy = false;
        shell.classList.remove('is-unlocking');
        render();
        focusPrimary();
      }, 2200);
    }, 750);
  }

  // ---------- 描画 ----------
  const actionButton = (label: string, act: string, kind: 'primary' | 'plain' | 'ghost', onClick: () => void) => {
    const b = h('button', { type: 'button', class: `btn ${kind === 'plain' ? '' : kind}`.trim(), 'data-act': act });
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  };

  let lastActionsKey = '';
  function renderActions(scene: Scene) {
    const key = `${scene}|${state.ticket}|${textMode}|${busy}`;
    if (key === lastActionsKey) return;
    lastActionsKey = key;
    const focusedAct = (document.activeElement as HTMLElement | null)?.dataset?.act;
    els.actions.innerHTML = '';
    const add = (b: HTMLElement) => els.actions.append(b);
    switch (scene) {
      case 'S1':
        // 狭い画面と文字版では、車内全景の下に操作を並べる
        add(actionButton(state.ticket ? '切符を見る' : '座席の切符', 'ticket', 'plain', () => dispatch({ type: 'inspectTicket' })));
        add(actionButton('扉の錠', 'lock', 'plain', () => dispatch({ type: 'inspectLock' })));
        if (textMode) add(actionButton('小鳥の車掌', 'bird', 'ghost', () => dispatch({ type: 'askHint' })));
        els.actions.dataset.mobileOnly = textMode ? 'false' : 'true';
        break;
      case 'S2':
        add(actionButton('扉を調べる', 'door', 'primary', () => dispatch({ type: 'inspectLock' })));
        add(actionButton('車内に戻る', 'back', 'plain', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S3':
        add(actionButton('車内に戻る', 'back', 'ghost', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S4':
        add(actionButton('ホームに降りる →', 'alight', 'primary', () => dispatch({ type: 'alight' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S5':
        add(actionButton('もう一度乗る', 'again', 'primary', () => dispatch({ type: 'restart' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
    }
    if (focusedAct) els.actions.querySelector<HTMLElement>(`[data-act="${focusedAct}"]`)?.focus({ preventScroll: true });
  }

  function render() {
    const scene = displayOverride ?? state.scene;
    shell.dataset.scene = scene;
    shell.dataset.ticket = String(state.ticket);
    shell.classList.toggle('is-text', textMode);
    shell.classList.toggle('is-busy', busy);

    const date = displayOverride ? '2026.12.32' : displayDate(state);
    els.date.textContent = date;
    els.date.setAttribute('aria-label', `日付 ${date.replace(/\./g, '年').replace(/年(\d+)$/, '月$1日')}`);
    els.board.textContent = scene === 'S4' || scene === 'S5' ? '元日' : '12月32日';

    const ticketBtnVisible = state.ticket && (scene === 'S1' || scene === 'S3');
    els.ticketBtn.hidden = !ticketBtnVisible;
    els.seatTicket.hidden = state.ticket;
    els.menuBtn.disabled = busy;
    els.hintBtn.disabled = busy;

    // 錠
    for (let i = 0; i < 4; i++) {
      const v = state.digits[i];
      const face = wheelEls[i];
      face.textContent = v;
      face.setAttribute('aria-valuenow', v);
      face.setAttribute('aria-valuetext', v);
    }
    els.lockPanel.classList.toggle('is-open', shell.classList.contains('is-unlocking'));

    // 文字版
    els.textDesc.hidden = !textMode;
    if (textMode) els.textDesc.textContent = TEXT_DESCRIPTIONS[scene];
    els.scene.setAttribute('aria-hidden', textMode ? 'true' : 'false');

    // 隠れている画面の操作をフォーカス対象から外す
    const visible = (el: HTMLElement, on: boolean) => {
      el.inert = !on;
      el.setAttribute('aria-hidden', String(!on));
    };
    visible(els.ticketView, scene === 'S2');
    visible(els.puzzle, scene === 'S3');
    visible(els.arrival, scene === 'S5');
    visible(els.banner, scene === 'S4');
    const sceneInteractive = scene === 'S1' && !textMode;
    els.seatTicket.tabIndex = sceneInteractive ? 0 : -1;
    els.doorLock.tabIndex = sceneInteractive ? 0 : -1;
    els.bird.tabIndex = (scene === 'S1' || scene === 'S4') && !textMode ? 0 : -1;
    els.seatTicket.inert = !sceneInteractive;
    els.doorLock.inert = !sceneInteractive;
    els.bird.inert = !((scene === 'S1' || scene === 'S4') && !textMode);

    renderActions(scene);

    // 音
    sound.setAmbience(scene === 'S4' || scene === 'S5' ? 'sea' : 'train');
    els.mSound.textContent = state.sound ? '音：オン' : '音：オフ';
    els.mSound.setAttribute('aria-pressed', String(state.sound));
  }

  // ---------- 入力の配線 ----------
  els.seatTicket.addEventListener('click', () => dispatch({ type: 'inspectTicket' }));
  els.ticketBtn.addEventListener('click', () => dispatch({ type: 'inspectTicket' }));
  els.doorLock.addEventListener('click', () => dispatch({ type: 'inspectLock' }));
  els.bird.addEventListener('click', () => dispatch({ type: 'askHint' }));
  els.bird2.addEventListener('click', () => dispatch({ type: 'askHint' }));
  els.hintBtn.addEventListener('click', () => dispatch({ type: 'askHint' }));
  els.unlockBtn.addEventListener('click', () => dispatch({ type: 'unlock' }));
  ref('sideBack').addEventListener('click', () => dispatch({ type: 'backToCabin' }));

  // 数字キーで左から入力（S3 のみ、ダイアログが開いていないとき）
  document.addEventListener('keydown', (e) => {
    if (state.scene !== 'S3' || busy || blockedByCorrupt) return;
    if (els.menu.open || els.confirm.open) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!/^[0-9]$/.test(e.key)) return;
    e.preventDefault();
    const index = cursor;
    dispatch({ type: 'setDigit', index, value: Number(e.key) });
    cursor = (index + 1) % 4;
    if (wheelEls.includes(document.activeElement as HTMLElement)) wheelEls[cursor].focus();
  });

  // 最初の操作で音のロックを解く（保存された「音：オン」を再訪時に鳴らすため）
  const unlockAudio = () => sound.unlock();
  document.addEventListener('pointerdown', unlockAudio);
  document.addEventListener('keydown', unlockAudio);

  // ---------- メニュー ----------
  let menuOpener: HTMLElement | null = null;
  const openMenu = () => {
    if (busy) return;
    menuOpener = els.menuBtn;
    const cabinOk = canReturnToCabin(state);
    els.mCabin.disabled = !cabinOk;
    els.mNote.textContent = cabinOk
      ? ''
      : state.scene === 'S1'
        ? 'いまは車内にいます。'
        : '扉が開いた後は車内に戻れません。';
    if (!store.persistent) els.mNote.textContent += ' このタブを閉じると進み具合は残りません。';
    els.menu.showModal();
    els.mContinue.focus();
  };
  els.menuBtn.addEventListener('click', openMenu);
  els.menu.addEventListener('close', () => {
    // Esc で閉じたときも、開いたボタンへフォーカスを戻す
    if (!els.confirm.open) menuOpener?.focus({ preventScroll: true });
  });
  els.menu.addEventListener('click', (e) => {
    if (e.target === els.menu) els.menu.close(); // 背景を押したら閉じる
  });
  els.mContinue.addEventListener('click', () => els.menu.close());
  els.mSound.addEventListener('click', () => {
    sound.unlock();
    dispatch({ type: 'toggleSound' });
  });
  els.mCabin.addEventListener('click', () => {
    els.menu.close();
    dispatch({ type: 'backToCabin' });
  });
  els.mRestart.addEventListener('click', () => {
    els.confirm.showModal();
    els.cNo.focus();
  });
  els.cNo.addEventListener('click', () => els.confirm.close());
  els.confirm.addEventListener('close', () => {
    if (els.menu.open) els.mRestart.focus();
    else menuOpener?.focus({ preventScroll: true });
  });
  els.cYes.addEventListener('click', () => {
    els.confirm.close();
    els.menu.close();
    dispatch({ type: 'restart' });
  });

  // ---------- 覆い（準備中・読み込み失敗・記録破損） ----------
  const showOverlay = (title: string, buttons: { label: string; primary?: boolean; onClick: () => void }[]) => {
    els.ovTitle.textContent = title;
    els.ovActions.innerHTML = '';
    for (const b of buttons) {
      const btn = h('button', { type: 'button', class: `btn${b.primary ? ' primary' : ''}` });
      btn.textContent = b.label;
      btn.addEventListener('click', b.onClick);
      els.ovActions.append(btn);
    }
    els.overlay.hidden = false;
    shell.querySelector<HTMLElement>('.frame')!.inert = true;
    (els.ovActions.querySelector('button') as HTMLElement | null)?.focus();
  };
  const hideOverlay = () => {
    els.overlay.hidden = true;
    shell.querySelector<HTMLElement>('.frame')!.inert = false;
  };

  function start() {
    if (blockedByCorrupt) {
      showOverlay('記録を読めません。', [
        {
          label: '最初から遊ぶ',
          primary: true,
          onClick: () => {
            blockedByCorrupt = false;
            state = initialState(false);
            persist();
            hideOverlay();
            say(sceneMessage(state).message);
            render();
            focusPrimary();
          },
        },
      ]);
    } else {
      hideOverlay();
    }
    const m = sceneMessage(state);
    say(m.message, m.speaker, false);
    sound.setEnabled(state.sound);
    render();
    // 再訪は静止状態で開く。最初の描画が終わってから遷移アニメーションを有効にする
    requestAnimationFrame(() => requestAnimationFrame(() => shell.classList.remove('is-static')));
    if (deps.storageUnavailable()) notice('このタブを閉じると進み具合は残りません。');
  }

  return {
    showLoading() {
      showOverlay('車内を準備中…', []);
      els.overlay.classList.add('is-loading');
    },
    showLoadError(onReload: () => void) {
      els.overlay.classList.remove('is-loading');
      showOverlay('車内の画像を読み込めませんでした。', [
        { label: '再読み込み', primary: true, onClick: onReload },
        {
          label: '文字で続ける',
          onClick: () => {
            textMode = true;
            els.overlay.classList.remove('is-loading');
            start();
            focusPrimary();
          },
        },
      ]);
    },
    start() {
      els.overlay.classList.remove('is-loading');
      start();
    },
    notifyStorageUnavailable() {
      notice('このタブを閉じると進み具合は残りません。');
    },
  };
}

/**
 * 画面（仕様書 p.5）。判定は core/game.ts の step() に任せ、ここでは表示と入力だけを扱う。
 */
import {
  step,
  initialState,
  sceneMessage,
  displayDate,
  canReturnToCabin,
  currentPuzzle,
  MESSAGES,
  MAX_HINT,
  type Action,
  type GameState,
  type Scene,
} from '../core/game.ts';
import type { SaveStore, Consent } from '../core/save.ts';
import { formatTime, spokenTime } from '../core/puzzles.ts';
import { buildResult } from '../core/telemetry.ts';
import {
  JIKKAN,
  JUNISHI,
  JIKKAN_YOMI,
  JUNISHI_YOMI,
  WEEKDAYS,
  FINDS,
  FIND_INFO,
  hasAllStamps,
  titleFor,
  formatDuration,
  etoName,
  type StampId,
} from '../core/rally.ts';
import { totalHints } from '../core/game.ts';
import { MAX_RECENT_WRONGS } from '../core/hint-policy.ts';
import type { Api } from './net.ts';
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
  /** サーバーの受け口（AIヒント・匿名集計） */
  api: Api;
}

interface LogLine {
  text: string;
  speaker: 'narration' | 'bird';
  ai: boolean;
}

const DIGIT_NAMES = ['時の十の位', '時の一の位', '分の十の位', '分の一の位'] as const;

const TEXT_DESCRIPTIONS: Record<Exclude<Scene, 'S3'>, string> = {
  S1: '夜の車内。行先表示は「次は 12月32日」。天井には「丙午」の中吊り広告、座席には裏向きの切符と「2026」と書かれた手帳、制帽をかぶった小鳥の車掌。網棚・つり革・座席・床のどこかに数字が隠れている。右の扉には4桁の錠と、スタンプ欄が3つ。',
  E: '中吊り広告の古い暦。十干と十二支の2つの輪を回して、干支を合わせる。「2025年は乙巳（きのとみ）。今年は、その次。」',
  C: '座席の手帳。最初のページに「2026年1月1日（木）」。最後のページは「12月31日（ ）」と曜日が空いている。余白に「平年は365日」。',
  S2: '拾った切符の表を見ている。',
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
        <div class="next-board" aria-hidden="true"><span>次は</span><b data-ref="board"></b><i class="nb-alt">年越し<b>2026</b>号</i></div>
        <button type="button" class="spot spot-ticket" data-ref="seatTicket" aria-label="座席の切符を調べる">
          <img src="${ASSETS.ticket}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="spot spot-lock" data-ref="doorLock" aria-label="扉の錠を調べる">
          <img src="${ASSETS.lock}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="ad" data-ref="adSpot" aria-label="中吊り広告「丙午」を調べる">
          <span class="ad-kicker">2026</span>
          <span class="ad-main">丙午</span>
          <span class="ad-sub">六十年に一度の<br>火の馬の年</span>
          <span class="ad-done" aria-hidden="true">済</span>
        </button>
        <button type="button" class="diary" data-ref="diarySpot" aria-label="座席の手帳を調べる">
          <span class="diary-year">2026</span>
          <span class="diary-label">DIARY</span>
          <span class="ad-done" aria-hidden="true">済</span>
        </button>
        <button type="button" class="find find-f2a" data-find="f2a" aria-label="網棚の札を調べる"><span>2</span></button>
        <button type="button" class="find find-f0" data-find="f0" aria-label="つり革を調べる"><span>0</span></button>
        <button type="button" class="find find-f2b" data-find="f2b" aria-label="座席の刺しゅうを調べる"><span>2</span></button>
        <button type="button" class="find find-f6" data-find="f6" aria-label="床の銘板を調べる"><span>6</span></button>
        <button type="button" class="bird" data-ref="bird" aria-label="小鳥の車掌に話しかける（ヒント）">
          <img src="${ASSETS.bird}" alt="">
        </button>
      </div>

      <div class="stampbar" data-ref="stampbar" role="group" aria-label="2026年スタンプ帳">
        <span class="stamp" data-stamp="eto"><b>午</b><small>丙午の暦</small></span>
        <span class="stamp" data-stamp="cal"><b>木</b><small>大晦日</small></span>
        <span class="stamp" data-stamp="find"><b data-ref="findStampFace">2026</b><small>2026探し</small></span>
      </div>

      <section class="eto-view" data-ref="etoView" aria-label="丙午の暦">
        <div class="koyomi">
          <p class="k-kicker">年越し2026号 車内広告</p>
          <p class="k-clue">2025年は<b>乙巳</b><span class="k-yomi">（きのとみ）</span>。今年は、その次。</p>
          <div class="k-rings" data-ref="etoRings"></div>
          <button type="button" class="btn primary" data-ref="etoSubmit">この干支にする</button>
        </div>
      </section>

      <section class="cal-view" data-ref="calView" aria-label="2026年の手帳">
        <div class="techo">
          <div class="t-page t-first">
            <span class="t-month">1月</span>
            <span class="t-day">1</span>
            <span class="t-week">木</span>
            <span class="t-note">2026年が始まった日</span>
          </div>
          <div class="t-page t-last">
            <span class="t-month">12月</span>
            <span class="t-day">31</span>
            <span class="t-week t-blank" data-ref="calBlank">？</span>
            <span class="t-note">平年は365日</span>
          </div>
          <p class="t-q" id="cal-q">2026年の大晦日は、何曜日？</p>
          <div class="t-days" role="group" aria-labelledby="cal-q" data-ref="calDays"></div>
        </div>
      </section>

      <section class="ticket-view" data-ref="ticketView" aria-label="切符の表面">
        <div class="ticket-card big">
          <span class="tc-route">年越し終電</span>
          <span class="tc-date">2026年12月31日</span>
          <span class="tc-time"><b data-ref="tcTimeBig">23:59</b><small>発</small></span>
          <span class="tc-foot">年越し2026号 ／ 20号車 26番 ／ 運賃 2,026円</span>
          <span class="tc-hole" aria-hidden="true"></span>
        </div>
      </section>

      <section class="puzzle" data-ref="puzzle" aria-label="扉の錠">
        <div class="puzzle-side">
          <div class="ticket-card small" data-ref="ticketSmall" aria-label="切符：2026年12月31日 23時59分 発">
            <span class="tc-route">年越し終電</span>
            <span class="tc-date">2026年12月31日</span>
            <span class="tc-time"><b data-ref="tcTimeSmall">23:59</b><small>発</small></span>
            <span class="tc-hole" aria-hidden="true"></span>
          </div>
          <button type="button" class="btn ghost side-back" data-ref="sideBack">車内に戻る</button>
        </div>
        <div class="lock-panel" data-ref="lockPanel">
          <button type="button" class="bird bird-perch" data-ref="bird2" aria-label="小鳥の車掌に話しかける（ヒント）">
            <img src="${ASSETS.bird}" alt="">
          </button>
          <p class="lock-q" id="lock-q" data-ref="lockQ">発車の1分後は？</p>
          <div class="wheels" role="group" aria-labelledby="lock-q" data-ref="wheels"></div>
          <button type="button" class="btn primary unlock" data-ref="unlockBtn">解錠</button>
        </div>
      </section>

      <div class="banner" data-ref="banner"><span>2026年からの脱出</span></div>

      <section class="arrival" data-ref="arrival" aria-label="記念切符">
        <div class="memento">
          <span class="m-kicker">記念乗車券</span>
          <span class="m-route">2026 <i aria-hidden="true">→</i> 2027</span>
          <span class="m-title" data-ref="mTitle"></span>
          <span class="m-note" data-ref="mNote2"></span>
          <span class="m-stats" data-ref="mStats"></span>
          <span class="m-stamps" aria-hidden="true"><i>午</i><i>木</i><i>26</i></span>
          <span class="m-foot">年越し2026号 ／ 元日駅 着 2027.01.01</span>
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
      <div class="consent" data-ref="consent" hidden role="group" aria-labelledby="consent-q">
        <p id="consent-q">遊び方の記録を<b>匿名で</b>送って、小鳥のヒントづくりに協力しませんか？</p>
        <p class="consent-detail">送るのは問題の番号、外した4桁、ヒントの回数、おおよその時間だけです。<a href="/privacy.html" target="_blank" rel="noopener">くわしく</a></p>
        <div class="consent-row">
          <button type="button" class="btn" data-ref="consentNo">送らない</button>
          <button type="button" class="btn primary" data-ref="consentYes">送る</button>
        </div>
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
      <button type="button" class="btn" data-ref="mAi" aria-pressed="true"></button>
      <button type="button" class="btn" data-ref="mConsent" aria-pressed="false"></button>
      <button type="button" class="btn" data-ref="mCabin">車内に戻る</button>
      <button type="button" class="btn ghost" data-ref="mRestart">最初から</button>
    </div>
    <p class="sheet-note" data-ref="mNote"></p>
    <p class="sheet-link"><a href="/privacy.html" target="_blank" rel="noopener">記録とAIヒントについて</a></p>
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
    mAi: ref<HTMLButtonElement>('mAi'),
    mConsent: ref<HTMLButtonElement>('mConsent'),
    consent: ref('consent'),
    consentYes: ref<HTMLButtonElement>('consentYes'),
    consentNo: ref<HTMLButtonElement>('consentNo'),
    tcTimeBig: ref('tcTimeBig'),
    tcTimeSmall: ref('tcTimeSmall'),
    ticketSmall: ref('ticketSmall'),
    lockQ: ref('lockQ'),
    adSpot: ref<HTMLButtonElement>('adSpot'),
    diarySpot: ref<HTMLButtonElement>('diarySpot'),
    stampbar: ref('stampbar'),
    findStampFace: ref('findStampFace'),
    etoView: ref('etoView'),
    etoRings: ref('etoRings'),
    etoSubmit: ref<HTMLButtonElement>('etoSubmit'),
    calView: ref('calView'),
    calDays: ref('calDays'),
    calBlank: ref('calBlank'),
    mTitle: ref('mTitle'),
    mNote2: ref('mNote2'),
    mStats: ref('mStats'),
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

  // ---------- 丙午の暦（十干と十二支の輪） ----------
  const ringFaces: HTMLElement[] = [];
  const RINGS = [
    { label: '十干', chars: JIKKAN, yomi: JIKKAN_YOMI },
    { label: '十二支', chars: JUNISHI, yomi: JUNISHI_YOMI },
  ] as const;
  RINGS.forEach((ring, i) => {
    const box = h('div', { class: 'k-ring' });
    const up = h('button', { type: 'button', class: 'nudge', 'aria-label': `${ring.label}を前へ`, tabindex: '-1' }, ICONS.up);
    const down = h('button', { type: 'button', class: 'nudge', 'aria-label': `${ring.label}を次へ`, tabindex: '-1' }, ICONS.down);
    const face = h('div', {
      class: 'k-face',
      role: 'spinbutton',
      tabindex: '0',
      'aria-label': ring.label,
      'aria-valuemin': '0',
      'aria-valuemax': String(ring.chars.length - 1),
    });
    const cap = h('span', { class: 'k-cap' });
    cap.textContent = ring.label;
    up.addEventListener('click', () => dispatch({ type: 'cycleEto', ring: i as 0 | 1, delta: -1 }));
    down.addEventListener('click', () => dispatch({ type: 'cycleEto', ring: i as 0 | 1, delta: 1 }));
    face.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        dispatch({ type: 'cycleEto', ring: i as 0 | 1, delta: -1 });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        dispatch({ type: 'cycleEto', ring: i as 0 | 1, delta: 1 });
      } else if (e.key === 'ArrowRight' && i === 0) {
        e.preventDefault();
        ringFaces[1].focus();
      } else if (e.key === 'ArrowLeft' && i === 1) {
        e.preventDefault();
        ringFaces[0].focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        dispatch({ type: 'submitEto' });
      }
    });
    box.append(cap, up, face, down);
    els.etoRings.append(box);
    ringFaces.push(face);
  });
  els.etoSubmit.addEventListener('click', () => dispatch({ type: 'submitEto' }));

  // ---------- 大晦日の手帳（曜日） ----------
  const dayButtons = WEEKDAYS.map((w, day) => {
    const b = h('button', { type: 'button', class: 't-dayBtn', 'aria-label': `${w}曜日`, 'data-day': String(day) });
    b.textContent = w;
    b.addEventListener('click', () => dispatch({ type: 'chooseDay', day }));
    els.calDays.append(b);
    return b;
  });

  // ---------- 隠れた数字 ----------
  const findButtons = [...shell.querySelectorAll<HTMLButtonElement>('.find')];
  for (const b of findButtons) {
    b.addEventListener('click', () => dispatch({ type: 'findDigit', id: b.dataset.find as (typeof FINDS)[number] }));
  }
  els.adSpot.addEventListener('click', () => dispatch({ type: 'openEto' }));
  els.diarySpot.addEventListener('click', () => dispatch({ type: 'openCal' }));

  // ---------- 台詞 ----------
  const say = (text: string, speaker: 'narration' | 'bird' = 'narration', announce = true, ai = false) => {
    const last = log[log.length - 1];
    if (!last || last.text !== text) {
      log.push({ text, speaker, ai });
      if (log.length > 6) log.shift();
    }
    els.line.textContent = text;
    els.who.hidden = speaker !== 'bird';
    els.who.textContent = ai ? '車掌・AI' : '車掌';
    els.dialogue.classList.remove('is-thinking');
    els.dialogue.dataset.speaker = speaker;
    els.log.innerHTML = '';
    for (const l of log.slice(0, -1)) {
      const li = h('li');
      li.textContent = (l.speaker === 'bird' ? (l.ai ? '車掌（AI）：' : '車掌：') : '') + l.text;
      els.log.append(li);
    }
    if (announce) {
      // 同じ文でも読み上げ直されるよう、一度空にしてから入れる
      els.live.textContent = '';
      const who = speaker === 'bird' ? (ai ? '車掌（AI）：' : '車掌：') : '';
      window.setTimeout(() => (els.live.textContent = who + text), 30);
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

  function dispatch(input: Action) {
    if (busy || blockedByCorrupt) return;
    // 所要時間を測るため、錠を開くときと解錠のときだけ時刻を添える
    const timed = ['inspectLock', 'unlock', 'inspectTicket', 'openEto', 'openCal', 'findDigit', 'alight'];
    const action: Action = timed.includes(input.type) ? ({ ...input, now: Date.now() } as Action) : input;
    const before = state;
    const result = step(state, action);
    state = result.state;
    if (result.changed) persist();
    // 新しい台詞が出たら、前の AI ヒントの返事が後から来ても上書きしない
    if (result.message || before.scene !== state.scene) hintToken++;
    if (action.type === 'restart') sentThisRound = false;

    if (before.scene !== state.scene && state.scene === 'S3') cursor = 0;
    const aiStage =
      action.type === 'askHint' && state.scene === 'S3' && state.hint !== before.hint && state.hint < MAX_HINT
        ? state.hint
        : 0;
    if (aiStage && aiHintsOn()) askAiHint(aiStage as 1 | 2, result.message!);
    else if (result.message) say(result.message, result.speaker);

    if (before.scene === 'S3' && state.scene === 'S4') sendResultIfAgreed();
    if (result.effects.includes('stamp')) {
      sound.bell();
      const just = STAMP_ORDER.find((id) => state.rally.stamps.includes(id) && !before.rally.stamps.includes(id));
      if (just) pulseStamp(just);
    }
    if (result.effects.includes('miss') && !deps.reducedMotion()) {
      const box = state.scene === 'E' ? els.etoView.querySelector<HTMLElement>('.koyomi') : els.calView.querySelector<HTMLElement>('.techo');
      if (box) {
        box.classList.remove('shake');
        void box.offsetWidth;
        box.classList.add('shake');
      }
    }
    if (result.effects.includes('levelUp')) notice(MESSAGES.levelUp);
    if (result.effects.includes('levelDown')) notice(MESSAGES.levelDown);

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

  // ---------- 小鳥のAIヒント ----------
  let hintToken = 0;
  let aiAvailable = true; // サーバーに設定が無いと分かったら、このタブでは問い合わせない
  let aiHintPref = store.loadAiHint();
  const aiHintsOn = () => aiHintPref && aiAvailable && !textMode;

  function askAiHint(stage: 1 | 2, fallback: string) {
    const token = ++hintToken;
    const puzzle = currentPuzzle(state);
    els.dialogue.classList.add('is-thinking');
    els.line.textContent = '…';
    els.who.hidden = false;
    els.who.textContent = '車掌';
    deps.api
      .hint({ puzzle: puzzle.id, stage, digits: state.digits, wrongs: state.wrongs.slice(-MAX_RECENT_WRONGS) })
      .then((answer) => {
        if (token !== hintToken) return;
        if (answer?.notConfigured) aiAvailable = false;
        if (answer && answer.source === 'ai') say(answer.text, 'bird', true, true);
        else say(fallback, 'bird');
      });
  }

  // ---------- 記録のシェア ----------
  async function shareRecord() {
    const r = state.rally;
    const t = titleFor(totalHints(state), r.misses, r.clearMs);
    const text = `年越し終電で2026年から脱出！ 称号「${t.name}」 所要${formatDuration(r.clearMs)}・ヒント${totalHints(state)}回 #年越し終電 #ShipLabHackathon`;
    const url = window.location.origin + '/';
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      notice('記録をコピーしました。');
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return; // 共有をやめた
      notice('コピーできませんでした。');
    }
  }

  // ---------- 匿名の記録 ----------
  let consent: Consent | null = store.loadConsent();
  let sentThisRound = false;
  function sendResultIfAgreed() {
    if (consent !== 'yes') return;
    if (state.scene !== 'S4' && state.scene !== 'S5') return;
    if (sentThisRound) return;
    sentThisRound = true;
    void deps.api.result(
      buildResult({
        puzzleId: currentPuzzle(state).id,
        level: state.level,
        hint: state.hint,
        wrongs: state.wrongs,
        solveMs: state.solveMs,
      }),
    );
  }
  const setConsent = (value: Consent) => {
    consent = value;
    store.saveConsent(value);
    if (value === 'yes') sendResultIfAgreed();
    render();
  };
  els.consentYes.addEventListener('click', () => {
    setConsent('yes');
    say('ありがとう。ヒントづくりに使わせてもらうね。', 'bird');
    focusPrimary();
  });
  els.consentNo.addEventListener('click', () => {
    setConsent('no');
    focusPrimary();
  });

  const STAMP_ORDER: StampId[] = ['eto', 'cal', 'find'];
  const pulseStamp = (id: StampId) => {
    const el = els.stampbar.querySelector<HTMLElement>(`[data-stamp="${id}"]`);
    if (!el || deps.reducedMotion()) return;
    el.classList.remove('is-new');
    void el.offsetWidth;
    el.classList.add('is-new');
  };

  const focusPrimary = () => {
    const target =
      state.scene === 'S3'
        ? wheelEls[0]
        : state.scene === 'E'
          ? ringFaces[0]
          : state.scene === 'C'
            ? dayButtons[0]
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
    const key = `${scene}|${state.ticket}|${textMode}|${busy}|${state.rally.stamps.join()}|${state.rally.found.join()}`;
    if (key === lastActionsKey) return;
    lastActionsKey = key;
    const focusedAct = (document.activeElement as HTMLElement | null)?.dataset?.act;
    els.actions.innerHTML = '';
    const add = (b: HTMLElement) => els.actions.append(b);
    switch (scene) {
      case 'S1':
        // 狭い画面と文字版では、車内全景の下に操作を並べる
        add(actionButton(state.ticket ? '切符を見る' : '座席の切符', 'ticket', 'plain', () => dispatch({ type: 'inspectTicket' })));
        add(actionButton('中吊り広告', 'ad', 'plain', () => dispatch({ type: 'openEto' })));
        add(actionButton('座席の手帳', 'diary', 'plain', () => dispatch({ type: 'openCal' })));
        add(actionButton('扉の錠', 'lock', hasAllStamps(state.rally) && state.ticket ? 'primary' : 'plain', () => dispatch({ type: 'inspectLock' })));
        if (textMode) {
          // 文字版では、隠れた数字も文字のボタンで探す
          for (const id of FINDS) {
            if (state.rally.found.includes(id)) continue;
            add(actionButton(`${FIND_INFO[id].where}を見る`, `find-${id}`, 'ghost', () => dispatch({ type: 'findDigit', id })));
          }
          add(actionButton('小鳥の車掌', 'bird', 'ghost', () => dispatch({ type: 'askHint' })));
        }
        els.actions.dataset.mobileOnly = textMode ? 'false' : 'true';
        break;
      case 'S2':
        add(actionButton('扉を調べる', 'door', 'primary', () => dispatch({ type: 'inspectLock' })));
        add(actionButton('車内に戻る', 'back', 'plain', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S3':
      case 'E':
      case 'C':
        add(actionButton('車内に戻る', 'back', 'ghost', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S4':
        add(actionButton('ホームに降りる →', 'alight', 'primary', () => dispatch({ type: 'alight' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S5':
        add(actionButton('記録をシェア', 'share', 'plain', () => void shareRecord()));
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
    els.board.parentElement!.classList.toggle('is-flip', !(scene === 'S4' || scene === 'S5'));

    const ticketBtnVisible = state.ticket && (scene === 'S1' || scene === 'S3');
    els.ticketBtn.hidden = !ticketBtnVisible;
    els.seatTicket.hidden = state.ticket;
    els.menuBtn.disabled = busy;
    els.hintBtn.disabled = busy;

    // 2026年スタンプラリー
    const r = state.rally;
    for (const el of els.stampbar.querySelectorAll<HTMLElement>('.stamp')) {
      const id = el.dataset.stamp as StampId;
      const got = r.stamps.includes(id);
      el.classList.toggle('is-on', got);
      el.setAttribute('aria-label', `${el.querySelector('small')!.textContent}：${got ? '押した' : 'まだ'}`);
    }
    els.findStampFace.innerHTML = FINDS.map((id) =>
      r.found.includes(id) ? `<i>${FIND_INFO[id].digit}</i>` : '<i class="is-off">・</i>',
    ).join('');
    els.stampbar.hidden = scene === 'S4' || scene === 'S5';
    for (const b of findButtons) b.classList.toggle('is-found', r.found.includes(b.dataset.find as (typeof FINDS)[number]));
    els.adSpot.classList.toggle('is-done', r.stamps.includes('eto'));
    els.diarySpot.classList.toggle('is-done', r.stamps.includes('cal'));
    ringFaces.forEach((face, i) => {
      const v = r.eto[i];
      const ring = RINGS[i];
      face.innerHTML = `<b>${ring.chars[v]}</b><small>${ring.yomi[v]}</small>`;
      face.setAttribute('aria-valuenow', String(v));
      face.setAttribute('aria-valuetext', `${ring.chars[v]}（${ring.yomi[v]}）`);
    });
    const etoDone = r.stamps.includes('eto');
    els.etoView.classList.toggle('is-done', etoDone);
    els.etoSubmit.disabled = etoDone;
    els.etoSubmit.textContent = etoDone ? `${etoName(r.eto)}（済）` : 'この干支にする';
    const calDone = r.stamps.includes('cal');
    els.calView.classList.toggle('is-done', calDone);
    els.calBlank.textContent = calDone ? '木' : '？';
    dayButtons.forEach((b, i) => {
      b.disabled = calDone;
      b.classList.toggle('is-answer', calDone && i === 4);
    });
    // 記念乗車券（S5）
    const title = titleFor(totalHints(state), r.misses, r.clearMs);
    els.mTitle.textContent = `称号「${title.name}」`;
    els.mNote2.textContent = title.note;
    els.mStats.textContent = `所要 ${formatDuration(r.clearMs)} ／ ヒント ${totalHints(state)}回 ／ ミス ${r.misses}回`;

    // 切符と錠の問い（周回ごとに変わる）
    const puzzle = currentPuzzle(state);
    els.tcTimeBig.textContent = formatTime(puzzle.departure);
    els.tcTimeSmall.textContent = formatTime(puzzle.departure);
    els.ticketSmall.setAttribute('aria-label', `切符：2026年12月31日 ${spokenTime(puzzle.departure)} 発`);
    els.lockQ.textContent = puzzle.question;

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
    if (textMode)
      els.textDesc.textContent =
        scene === 'S3'
          ? `扉の錠の前。錠には「${puzzle.question}」と刻まれ、4桁の数字を合わせるようになっている。`
          : TEXT_DESCRIPTIONS[scene];
    els.scene.setAttribute('aria-hidden', textMode ? 'true' : 'false');

    // 隠れている画面の操作をフォーカス対象から外す
    const visible = (el: HTMLElement, on: boolean) => {
      el.inert = !on;
      el.setAttribute('aria-hidden', String(!on));
    };
    visible(els.ticketView, scene === 'S2');
    visible(els.etoView, scene === 'E');
    visible(els.calView, scene === 'C');
    visible(els.puzzle, scene === 'S3');
    visible(els.arrival, scene === 'S5');
    visible(els.banner, scene === 'S4');
    const sceneInteractive = scene === 'S1' && !textMode;
    els.seatTicket.tabIndex = sceneInteractive ? 0 : -1;
    els.doorLock.tabIndex = sceneInteractive ? 0 : -1;
    els.bird.tabIndex = (scene === 'S1' || scene === 'S4') && !textMode ? 0 : -1;
    els.seatTicket.inert = !sceneInteractive;
    for (const el of [els.adSpot, els.diarySpot, ...findButtons]) {
      el.tabIndex = sceneInteractive ? 0 : -1;
      el.inert = !sceneInteractive;
    }
    els.doorLock.inert = !sceneInteractive;
    els.bird.inert = !((scene === 'S1' || scene === 'S4') && !textMode);

    renderActions(scene);

    // 音
    sound.setAmbience(scene === 'S4' || scene === 'S5' ? 'sea' : 'train');
    els.mSound.textContent = state.sound ? '音：オン' : '音：オフ';
    els.mSound.setAttribute('aria-pressed', String(state.sound));
    els.mAi.textContent = aiHintPref ? '小鳥のAIヒント：オン' : '小鳥のAIヒント：オフ';
    els.mAi.setAttribute('aria-pressed', String(aiHintPref));
    els.mConsent.textContent = consent === 'yes' ? '匿名の記録：送る' : '匿名の記録：送らない';
    els.mConsent.setAttribute('aria-pressed', String(consent === 'yes'));

    // 同意のお願いは、降車後にまだ答えていない人にだけ出す
    els.consent.hidden = !(scene === 'S5' && consent === null && !busy);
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
  els.mAi.addEventListener('click', () => {
    aiHintPref = !aiHintPref;
    store.saveAiHint(aiHintPref);
    render();
  });
  els.mConsent.addEventListener('click', () => {
    setConsent(consent === 'yes' ? 'no' : 'yes');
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
      showOverlay('2026年の最終列車を準備中…', []);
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

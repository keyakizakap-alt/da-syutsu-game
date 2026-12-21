import {mountEpilogue} from './epilogue.ts';
import { mountChallenge } from './challenge.ts';
import {mountChat} from './chat.ts';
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
  STATIONS, atStation,
  STATION_COUNT,
  allCleared,
  lampLevel,
  lampState,
  fuelRank,
  FUEL_RANKS,
  titleFor,
  formatDuration,
} from '../core/months.ts';
import { totalHints } from '../core/game.ts';
import { MAX_RECENT_WRONGS } from '../core/hint-policy.ts';
import type { Api } from './net.ts';
import type { SoundSystem } from './audio.ts';
import { ASSETS } from './assets.ts';
import { welcome, celebration, selectPlan, rememberQuestion } from './conductor.ts';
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
}

const DIGIT_NAMES = ['時の十の位', '時の一の位', '分の十の位', '分の一の位'] as const;

const TEXT_DESCRIPTIONS: Record<Exclude<Scene, 'S3' | 'M'>, string> = {
  S1: '夜の車内。行先表示は「次は 12月32日」。天井には1月から12月までの12の駅が並ぶ路線図、座席には裏向きの切符、制帽をかぶった小鳥の車掌。右の扉には4桁の錠。',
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
  const talk = `<button type="button" data-chat aria-haspopup="dialog">
    <img src="${ASSETS.bird}" alt=""><span><small>小鳥の車掌</small>ユキと話す</span>
  </button>`;
  shell.innerHTML = `
  <div class="frame">
    <header class="topbar">
      <div class="plate" role="group" aria-label="乗車中の列車">
        <span class="plate-icon" aria-hidden="true">${ICONS.train}</span>
        <span class="plate-text">
          <span class="plate-title">年越し終電</span>
          <span class="plate-date" data-ref="date"></span>
        </span>
        <span class="eb-route" data-ref="stRoute" role="group" aria-label="2026年の路線">
          <span class="eb-pips" data-ref="stPips" aria-hidden="true"></span>
          <small class="sr-only" data-ref="stRouteCount"></small>
        </span>
        <button type="button" class="plate-ticket" data-ref="ticketBtn">${ICONS.ticket}<span>切符を見る</span></button>
      </div>
      <div class="tools">${talk}
        <button type="button" class="round" data-ref="hintBtn" aria-label="ヒントを見る">${ICONS.bulb}<span>ヒント</span></button>
        <button type="button" class="round" data-ref="menuBtn" aria-label="メニュー" aria-haspopup="dialog">${ICONS.menu}</button>
      </div>
    </header>

    <main class="stage" data-ref="stage">
      <div class="scene" data-ref="scene" aria-hidden="false">
        <div class="layer view view-morning" aria-hidden="true"></div>
        <img class="layer cabin" src="${ASSETS.cabin}" alt="" aria-hidden="true">
        <div class="layer window-fx" aria-hidden="true"></div>
        <div class="layer morning-tint" aria-hidden="true"></div>
        <div class="next-board" aria-hidden="true"><span>次は</span><b data-ref="board"></b><i class="nb-alt">年越し<b>2026</b>号</i></div>
        <button type="button" class="spot spot-ticket" data-ref="seatTicket" aria-label="座席の切符を調べる">
          <img src="${ASSETS.ticket}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="spot spot-lock" data-ref="doorLock" aria-label="扉の錠を調べる">
          <img src="${ASSETS.lock}" alt=""><span class="lens">${ICONS.lens}</span>
        </button>
        <button type="button" class="routemap" data-ref="mapSpot">
          <span class="rm-kicker">年越し<b>2026</b>号 路線図</span>
          <span class="rm-line" data-ref="mapLine" aria-hidden="true"></span>
        </button>
        <button type="button" class="bird" data-ref="bird" data-talk-bird aria-haspopup="dialog" aria-label="小鳥の車掌ユキと話す">
          <span class="bird-name">車掌 ユキ</span>
          <img src="${ASSETS.bird}" alt="">
        </button>
      </div>

      <div class="routebar" data-ref="routebar" role="group" aria-label="2026年の路線">
        <span class="rb-pips" data-ref="routePips" aria-hidden="true"></span>
        <small data-ref="routeCount"></small>
        <button type="button" class="lamp" data-ref="lamp" aria-haspopup="true" aria-expanded="false"><span class="lamp-ico">${ICONS.fuel}<small class="lamp-txt">燃料</small></span><span class="lamp-bar"><b>E</b><i></i><b>F</b></span><output class="lamp-pct"></output></button>
      </div>

      <section class="station-view" data-ref="stationView" aria-labelledby="st-name">
        <div class="ekiboard" data-ref="ekiboard">
          <header class="eb-head">
            <span class="eb-month" data-ref="stMonth"></span>
            <span class="eb-name-wrap">
              <span class="eb-name" id="st-name" data-ref="stName"></span>
              <span class="eb-date" data-ref="stDate"></span>
            </span>
            <button type="button" class="lamp" data-ref="lamp2" aria-haspopup="true" aria-expanded="false"><span class="lamp-ico">${ICONS.fuel}<small class="lamp-txt">燃料</small></span><span class="lamp-bar"><b>E</b><i></i><b>F</b></span><output class="lamp-pct"></output></button>
            <span class="eb-done" data-ref="stDone" aria-hidden="true">通過</span>
          </header>
          <p class="eb-q" id="st-q" data-ref="stQ"></p>
          <p class="eb-clue" data-ref="stClue"></p>
          <div class="eb-choices" role="group" aria-labelledby="st-q" data-ref="stChoices"></div>
          <form class="eb-number" data-ref="stNumber" novalidate>
            <label class="eb-field">
              <span class="sr-only" data-ref="stNumLabel">答え</span>
              <input type="text" inputmode="numeric" autocomplete="off" maxlength="4" data-ref="stInput" aria-describedby="st-q">
              <span class="eb-unit" data-ref="stUnit"></span>
            </label>
            <button type="submit" class="btn primary">回答する</button>
          </form>
          <div class="guide-line">${talk}
            <div><small data-ref="modeLabel"></small><p class="eb-say" data-ref="stSay"></p></div></div>
          <p class="eb-fact" data-ref="stFact"></p>
          <div class="eb-foot">
            <button type="button" class="btn ghost eb-back" data-ref="stBack" data-act="back">車内に戻る</button>
            <button type="button" class="btn primary eb-next" data-ref="stNext"></button>
          </div>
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
          <button type="button" class="bird bird-perch" data-ref="bird2" data-talk-bird aria-haspopup="dialog" aria-label="小鳥の車掌ユキと話す">
            <span class="bird-name">車掌 ユキ</span>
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
          <span class="m-fuel" data-ref="mFuel"></span>
          <span class="m-stats" data-ref="mStats"></span>
          <span class="m-stamps" aria-hidden="true">1月 → 12月　12駅 通過</span>
          <span class="m-foot">年越し2026号 ／ 元日駅 着 2027.01.01</span>
          <span class="m-stamp" aria-hidden="true">着</span>
        </div>
      </section>

      <div class="text-desc" data-ref="textDesc" hidden></div>
    </main>

    <footer class="panel">
      <div class="dialogue" data-ref="dialogue">
        <ol class="log" data-ref="log" aria-label="これまでの台詞"></ol>
        <p class="line"><span class="who" data-ref="who">車掌 ユキ</span><span data-ref="line"></span></p>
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
      <button type="button" class="btn" data-ref="mCabin">車内に戻る</button>
      <button type="button" class="btn" data-ref="mChallenges" aria-haspopup="dialog">みんなの挑戦切符</button>
      <button type="button" class="btn ghost" data-ref="mRestart">最初から</button>
    </div>
    <p class="sheet-note" data-ref="mNote"></p>
    <details data-ref="privacy">
      <summary class="sheet-link">記録とプライバシー</summary>
      <div class="sheet-list">
        <button type="button" class="btn" data-ref="mAi" aria-pressed="true"></button>
        <button type="button" class="btn" data-ref="mConsent" aria-pressed="false"></button>
      </div>
      <p class="sheet-note">案内のための外部送信を止めると、預けた言葉は消えます。</p>
      <p class="sheet-link"><a href="/privacy.html" target="_blank" rel="noopener">送る内容を確認する</a></p>
    </details>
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
    mapSpot: ref<HTMLButtonElement>('mapSpot'),
    mapLine: ref('mapLine'),
    routebar: ref('routebar'),
    routePips: ref('routePips'),
    routeCount: ref('routeCount'),
    lamp: ref('lamp'),
    lamp2: ref('lamp2'),
    stationView: ref('stationView'),
    ekiboard: ref('ekiboard'),
    stMonth: ref('stMonth'),
    stName: ref('stName'),
    stDate: ref('stDate'),
    stDone: ref('stDone'),
    stClue: ref('stClue'),
    stQ: ref('stQ'),
    stChoices: ref('stChoices'),
    stNumber: ref<HTMLFormElement>('stNumber'),
    stInput: ref<HTMLInputElement>('stInput'),
    stUnit: ref('stUnit'),
    stFact: ref('stFact'),
    stSay: ref('stSay'),
    stNext: ref<HTMLButtonElement>('stNext'),
    mTitle: ref('mTitle'),
    mFuel: ref('mFuel'),
    mNote2: ref('mNote2'),
    mStats: ref('mStats'),
    mCabin: ref<HTMLButtonElement>('mCabin'),
    mChallenges: ref<HTMLButtonElement>('mChallenges'),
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

  // ---------- 12か月の駅 ----------
  // 路線図と路線の印（1月〜12月）
  const mapDots: HTMLElement[] = [];
  const routePips: HTMLElement[] = [];
  const stPips: HTMLElement[] = []; // 各月の問題画面の進捗パネル
  for (const st of STATIONS) {
    const d = h('i');
    d.textContent = String(st.month);
    els.mapLine.append(d);
    mapDots.push(d);
    const p = h('i');
    p.textContent = String(st.month);
    els.routePips.append(p);
    routePips.push(p);
    const q = h('i'); // 駅の点（数字は出さない）
    ref('stPips').append(q);
    stPips.push(q);
  }
  // 路線の右端：2027（元日）の鳥居。いまの駅には小さな列車が乗る
  const goal = h('span', { class: 'eb-goal' });
  goal.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M5 6v2M19 6v2M6 10h12M8 10v10M16 10v10"/></svg><b>2027</b>';
  ref('stPips').append(goal);
  const stTrain = h('span', { class: 'eb-train' });
  stTrain.innerHTML = ICONS.train;
  els.mapSpot.addEventListener('click', () => dispatch({ type: 'openStation' }));

  // 燃料ゲージをタップすると説明を出す（外をタップ・Esc・もう一度タップで閉じる）
  const lampPop = h('div', { class: 'lamp-pop', role: 'status' });
  lampPop.hidden = true;
  lampPop.innerHTML = '<b>燃料</b>列車を走らせる残りの力。ミスで8%、ヒントで4%減り、駅を通過するたびに3%戻る。0%でも旅は続けられる。<br>降車したときの残りで、記念乗車券に押される章が変わる。<br>' + FUEL_RANKS.map((x) => `${x.min}%以上：${x.rank.name}`).join('<br>');
  shell.append(lampPop);
  let lampOwner: HTMLElement | null = null;
  const closeLamp = () => {
    lampPop.hidden = true;
    lampOwner?.setAttribute('aria-expanded', 'false');
    lampOwner = null;
  };
  for (const l of [els.lamp, els.lamp2]) {
    l.addEventListener('click', (e) => {
      e.stopPropagation();
      if (lampOwner === l) return closeLamp();
      closeLamp();
      lampOwner = l;
      l.setAttribute('aria-expanded', 'true');
      lampPop.hidden = false;
      const b = l.getBoundingClientRect();
      const w = Math.min(260, window.innerWidth - 16);
      lampPop.style.width = `${w}px`;
      lampPop.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - w - 8))}px`;
      lampPop.style.top = `${b.bottom + 8}px`;
      if (b.bottom + 8 + lampPop.offsetHeight > window.innerHeight) lampPop.style.top = `${Math.max(8, b.top - 8 - lampPop.offsetHeight)}px`;
    });
  }
  document.addEventListener('click', (e) => { if (!lampPop.contains(e.target as Node)) closeLamp(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLamp(); });
  els.stNumber.addEventListener('submit', (e) => {
    e.preventDefault();
    dispatch({ type: 'answerStation', value: els.stInput.value });
  });
  els.stNext.addEventListener('click', () => dispatch({ type: 'nextStation' }));
  ref('stBack').addEventListener('click', () => dispatch({ type: 'backToCabin' }));
  let shownChoices = '';
  const renderChoices = (view: number) => {
    const st = atStation(state.route);
    const key = JSON.stringify([view,st.choices]);
    if (shownChoices === key) return;
    shownChoices = key;
    els.stChoices.innerHTML = '';
    for (const c of st.choices ?? []) {
      const b = h('button', { type: 'button', class: 'eb-choice', 'data-choice': c });
      b.textContent = c;
      b.addEventListener('click', () => dispatch({ type: 'answerStation', value: c }));
      els.stChoices.append(b);
    }
  };

  // ---------- 台詞 ----------
  const say = (text: string, speaker: 'narration' | 'bird' = 'narration', announce = true) => {
    const last = log[log.length - 1];
    if (!last || last.text !== text) {
      log.push({ text, speaker });
      if (log.length > 6) log.shift();
    }
    els.line.textContent = text;
    // 駅の画面では台詞の帯を出さず、駅名標の中に同じ一言を出す
    els.stSay.textContent = text;
    els.stSay.dataset.speaker = speaker;
    els.who.hidden = speaker !== 'bird';
    els.who.textContent = '車掌 ユキ';
    els.dialogue.classList.remove('is-thinking');
    els.dialogue.dataset.speaker = speaker;
    els.log.innerHTML = '';
    for (const l of log.slice(0, -1)) {
      const li = h('li');
      li.textContent = (l.speaker === 'bird' ? '車掌ユキ：' : '') + l.text;
      els.log.append(li);
    }
    if (announce) {
      // 同じ文でも読み上げ直されるよう、一度空にしてから入れる
      els.live.textContent = '';
      const who = speaker === 'bird' ? '車掌ユキ：' : '';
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

  let entry = state.scene === 'M' ? performance.now() : 0;
  let pending: ReturnType<typeof selectPlan> | undefined;
  let waiting = false;
  function dispatch(input: Action, planned = false) {
    if (busy || blockedByCorrupt) return;
    const r = state.route;
    const moving = (input.type==='nextStation' && state.scene==='M' && r.view<r.cleared) ||
      (input.type==='openStation' && (state.scene==='S1'||state.scene==='S2'));
    if (moving && !planned && r.cleared>0 && r.cleared<STATION_COUNT &&
        r.plan?.index!==r.cleared && r.view<r.cleared) {
      if (waiting) return;
      waiting = true;
      const originScene=state.scene;
      const job = pending ??= selectPlan(r,0,aiHintPref && !textMode,textMode?'text':'disabled');
      els.stNext.textContent='ユキが次の切符を選んでいます…';
      shell.setAttribute('aria-busy','true');
      void job.then(plan=>{
        if (job!==pending) return;
        waiting=false;
        pending=undefined;
        shell.removeAttribute('aria-busy');
        if(state.route!==r || els.menu.open || state.scene!==originScene) {
          render(); return;
        }
        state={...state,route:{...r,plan,missesAtEntry:r.misses}};
        dispatch(input,true);
      });
      return;
    }
    if(input.type==='restart'){
      chat.reset();ending.reset();
      pending=undefined; waiting=false; entry=0;
      shell.removeAttribute('aria-busy');
    }
    const timed = ['inspectLock', 'unlock', 'inspectTicket', 'openStation', 'answerStation', 'nextStation', 'alight'];
    const action: Action = timed.includes(input.type) ? ({ ...input, now: Date.now() } as Action) : input;
    const before = state;
    const result = step(state, action);
    state = result.state;
    if(state.scene==='M' && (before.scene!=='M' || before.route.view!==state.route.view)) entry=performance.now();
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
    else if (result.effects.includes('stamp')) say(celebration(state.route),'bird');
    else if (state.scene==='M' && moving) {
      rememberQuestion(state.route);
      const m=ending.journey.memories[0];
      const revisit=m && [6,11].includes(state.route.view)&&!m.place.startsWith((state.route.view+1)+'月');
      say(revisit?'「'+m.words+'」って、'+m.place+'で話してくれたね。ぼく、覚えてるよ。':welcome(state.route),'bird');
    }
    else if (action.type==='alight' && state.scene==='S5') say('元日駅、到着。ぼくもようやく、きみと新年を迎えられたよ。','bird');
    else if (result.message) say(result.message, state.scene==='M'||state.scene==='S1' ? 'bird':result.speaker);

    if (before.scene === 'S3' && state.scene === 'S4') sendResultIfAgreed();
    if (result.effects.includes('stamp')) {
      const seconds=entry ? Math.min(600,Math.ceil((performance.now()-entry)/1000)) : 0;
      if(!allCleared(state.route)) pending=selectPlan(state.route,seconds,aiHintPref && !textMode,textMode?'text':'disabled');
      sound.bell();
      pulsePip(state.route.cleared - 1);
      els.stInput.value = '';
    }
    if (result.effects.includes('miss') && !deps.reducedMotion()) {
      els.ekiboard.classList.remove('shake');
      void els.ekiboard.offsetWidth;
      els.ekiboard.classList.add('shake');
    }
    // 次の駅に移ったら、入力欄を空にする
    if (state.scene === 'M' && before.route.view !== state.route.view) els.stInput.value = '';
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
    // 駅の謎を解いたら「次へ」、次の駅に移ったら答える場所へ
    else if (state.scene === 'M' && (result.effects.includes('stamp') || before.route.view !== state.route.view)) focusPrimary();
  }

  // ---------- 小鳥のAIヒント ----------
  let hintToken = 0;
  let aiAvailable = true; // サーバーに設定が無いと分かったら、このタブでは問い合わせない
  let aiHintPref = store.loadAiHint();
  const challenge = mountChallenge(shell, () => aiHintPref, () => state.puzzleHistory);
  const ending=mountEpilogue(shell,()=>state,()=>aiHintPref,()=>dispatch({type:'alight'}));
  if(!aiHintPref)ending.reset();
  const chat=mountChat(shell,()=>state,()=>aiHintPref,ending.journey,()=>{
    lastActionsKey='';render();
  });
  const aiHintsOn = () => aiHintPref && aiAvailable && !textMode;

  function askAiHint(stage: 1 | 2, fallback: string) {
    const token = ++hintToken;
    const puzzle = currentPuzzle(state);
    els.dialogue.classList.add('is-thinking');
    els.line.textContent = '…';
    els.who.hidden = false;
    els.who.textContent = '車掌 ユキ';
    deps.api
      .hint({ puzzle: puzzle.id, stage, digits: state.digits, wrongs: state.wrongs.slice(-MAX_RECENT_WRONGS) })
      .then((answer) => {
        if (token !== hintToken) return;
        if (answer?.notConfigured) aiAvailable = false;
        if (answer && answer.source === 'ai') say(answer.text, 'bird');
        else say(fallback, 'bird');
      });
  }

  // ---------- 記録のシェア ----------
  async function shareRecord() {
    const r = state.route;
    const t = titleFor(totalHints(state), r.misses, r.clearMs);
    const text = `年越し終電で2026年の12駅をめぐって脱出！ 称号「${t.name}」 ${fuelRank(lampLevel(r)).name} 所要${formatDuration(r.clearMs)}・ヒント${totalHints(state)}回 #年越し終電 #ShipLabHackathon`;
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

  const pulsePip = (index: number) => {
    const el = routePips[index];
    if (!el || deps.reducedMotion()) return;
    el.classList.remove('is-new');
    void el.offsetWidth;
    el.classList.add('is-new');
  };

  const focusPrimary = () => {
    const target =
      state.scene === 'S3'
        ? wheelEls[0]
        : state.scene === 'M'
          ? stationFocus()
          : els.actions.querySelector<HTMLElement>('.btn.primary') ?? els.actions.querySelector<HTMLElement>('.btn');
    if (target && document.activeElement !== target) {
      target.focus({ preventScroll: true });
      if(state.scene==='M') target.scrollIntoView({block:'nearest'});
    }
  };

  /** 駅の画面で最初に触る場所：解いた後は「次へ」、数字は入力欄、選択は最初の選択肢 */
  function stationFocus(): HTMLElement | null {
    const r = state.route;
    if (r.view < r.cleared) return els.stNext;
    return atStation(r).kind === 'number' ? els.stInput : els.stChoices.querySelector<HTMLElement>('button');
  }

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
    const key = `${scene}|${state.ticket}|${textMode}|${busy}|${state.route.cleared}`;
    if (key === lastActionsKey) return;
    lastActionsKey = key;
    const focusedAct = (document.activeElement as HTMLElement | null)?.dataset?.act;
    els.actions.innerHTML = '';
    const add = (b: HTMLElement) => els.actions.append(b);
    switch (scene) {
      case 'S1':
        // 狭い画面と文字版では、車内全景の下に操作を並べる
        add(actionButton(state.ticket ? '切符を見る' : '座席の切符', 'ticket', 'plain', () => dispatch({ type: 'inspectTicket' })));
        add(
          actionButton(
            allCleared(state.route) ? '路線図' : `次の駅へ（${STATIONS[state.route.cleared].month}月）`,
            'station',
            !allCleared(state.route) && state.ticket ? 'primary' : 'plain',
            () => dispatch({ type: 'openStation' }),
          ),
        );
        add(actionButton('扉の錠', 'lock', allCleared(state.route) && state.ticket ? 'primary' : 'plain', () => dispatch({ type: 'inspectLock' })));
        if (textMode) add(actionButton('小鳥の車掌ユキと話す', 'bird', 'ghost', () => els.bird.click()));
        els.actions.dataset.mobileOnly = textMode ? 'false' : 'true';
        break;
      case 'S2':
        if (!allCleared(state.route)) add(actionButton(`次の駅へ（${state.route.cleared+1}月）`, 'station','primary',()=>dispatch({type:'openStation'})));
        else add(actionButton('扉を調べる', 'door', 'primary', () => dispatch({ type: 'inspectLock' })));
        add(actionButton('車内に戻る', 'back', 'plain', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'M':
        // 駅の画面では、駅名標の中に「車内に戻る」がある
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S3':
        add(actionButton('車内に戻る', 'back', 'ghost', () => dispatch({ type: 'backToCabin' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S4':
        add(actionButton(ending.hasLetter()?'手紙を読む':ending.unlocked()&&!ending.journey.secret?'13月駅へ':'最後の問い', 'story', 'plain', ending.open));
        add(actionButton('ホームに降りる →', 'alight', 'primary', () => dispatch({ type: 'alight' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      case 'S5': {
        add(actionButton('ユキの手紙', 'letter', 'plain', ending.open));
        const tryChallenge = actionButton('挑戦切符を作る', 'challenge', 'plain', challenge.openGenerator);
        tryChallenge.setAttribute('aria-haspopup', 'dialog');
        add(tryChallenge);
        add(actionButton('みんなの挑戦切符', 'challenges', 'plain', challenge.openList));
        add(actionButton('記録をシェア', 'share', 'plain', () => void shareRecord()));
        add(actionButton('もう一度乗る', 'again', 'primary', () => dispatch({ type: 'restart' })));
        els.actions.dataset.mobileOnly = 'false';
        break;
      }
    }
    if (focusedAct) els.actions.querySelector<HTMLElement>(`[data-act="${focusedAct}"]`)?.focus({ preventScroll: true });
  }

  function render() {
    const scene = displayOverride ?? state.scene;
    shell.dataset.scene = scene;
    shell.dataset.season=String(Math.min(3,Math.floor(state.route.cleared/3)));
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
    for(const b of shell.querySelectorAll<HTMLButtonElement>('[data-chat],[data-talk-bird]'))b.disabled=busy||blockedByCorrupt;

    // 12か月の駅
    const r = state.route;
    routePips.forEach((p, i) => {
      p.classList.toggle('is-on', i < r.cleared);
      p.classList.toggle('is-next', i === r.cleared);
    });
    mapDots.forEach((d, i) => {
      d.classList.toggle('is-on', i < r.cleared);
      d.classList.toggle('is-next', i === r.cleared);
    });
    els.routeCount.textContent = `${r.cleared}/${STATION_COUNT}駅`;
    const lamp = lampLevel(r);
    shell.dataset.lamp = lampState(lamp);
    shell.style.setProperty('--storm', String(Math.max(0, Math.min(1, (60 - lamp) / 60))));
    if (!els.lamp.offsetParent && !els.lamp2.offsetParent) lampPop.hidden = true;
    for (const l of [els.lamp, els.lamp2]) {
      l.style.setProperty('--lamp', `${lamp}%`);
      l.setAttribute('aria-label', `燃料の残り ${lamp}%`);
      l.querySelector('.lamp-pct')!.textContent = `${lamp}%`;
    }
    stPips.forEach((p, i) => {
      p.classList.toggle('is-on', i < r.cleared);
      p.classList.toggle('is-here', i === r.view);
      if (i === r.view) {
        p.setAttribute('aria-current', 'step');
        p.append(stTrain);
      } else p.removeAttribute('aria-current');
    });
    ref('stPips').classList.toggle('is-goal-reached', r.cleared >= STATION_COUNT);
    ref('stRouteCount').textContent = `${r.view + 1}駅目 ／ 全${STATION_COUNT}駅`;
    ref('stRoute').setAttribute(
      'aria-label',
      `2026年の路線：${STATION_COUNT}駅のうち${r.view + 1}駅目（${STATIONS[r.view].month}月）。${r.cleared}駅を通過`,
    );
    els.routebar.setAttribute(
      'aria-label',
      `2026年の路線：${STATION_COUNT}駅のうち${r.cleared}駅を通過` + (r.cleared < STATION_COUNT ? `。次は${STATIONS[r.cleared].month}月` : ''),
    );
    els.routebar.hidden = scene === 'S4' || scene === 'S5';
    els.mapSpot.setAttribute(
      'aria-label',
      allCleared(r) ? '路線図を見る（12駅すべて通過）' : `路線図を見る（次は${STATIONS[r.cleared].month}月「${STATIONS[r.cleared].name}」）`,
    );
    els.mapSpot.classList.toggle('is-done', allCleared(r));

    const st = atStation(r);
    const solved = r.view < r.cleared;
    els.stationView.dataset.month = String(st.month);
    els.stationView.style.setProperty("--station-art", `url("/assets/months/${st.month}.webp")`);
    ref('modeLabel').textContent = '車掌 ユキ';
    els.stMonth.textContent = `${st.month}月`;
    els.stName.textContent = st.name;
    els.stDate.textContent = st.date;
    els.stClue.textContent = st.clue;
    els.stQ.textContent = st.question;
    els.stDone.hidden = !solved;
    els.ekiboard.classList.toggle('is-solved', solved);
    renderChoices(r.view);
    const showChoices = st.kind === 'choice';
    els.stChoices.hidden = !showChoices;
    els.stNumber.hidden = showChoices;
    for (const b of els.stChoices.querySelectorAll<HTMLButtonElement>('button')) {
      b.disabled = solved;
      b.classList.toggle('is-answer', solved && b.dataset.choice === st.answer);
    }
    els.stInput.disabled = solved;
    if (solved && st.kind === 'number') els.stInput.value = st.answer;
    (els.stNumber.querySelector('button') as HTMLButtonElement).disabled = solved;
    els.stUnit.textContent = st.unit ?? '';
    els.stFact.hidden = !solved;
    els.stFact.textContent = solved ? st.solved : '';
    els.stNext.hidden = !solved;
    if (state.scene==='M' && els.stationView.dataset.lastView!==String(r.view)) {
      els.stationView.dataset.lastView=String(r.view);
      els.ekiboard.scrollTop=0;
    }
    els.stNext.textContent = allCleared(r) ? '車内に戻って、扉の錠へ' : `次の駅へ（${STATIONS[r.cleared].month}月）→`;

    // 記念乗車券（S5）
    const title = titleFor(totalHints(state), r.misses, r.clearMs);
    els.mTitle.textContent = `称号「${title.name}」`;
    els.mNote2.textContent = title.note;
    const fuel = fuelRank(lampLevel(r));
    els.mFuel.textContent = `${fuel.name}　${fuel.note}`;
    els.mFuel.dataset.tier = fuel.tier;
    els.mFuel.closest<HTMLElement>('.memento')!.dataset.tier = fuel.tier;
    els.mStats.textContent = `所要 ${formatDuration(r.clearMs)} ／ ヒント ${totalHints(state)}回 ／ ミス ${r.misses}回 ／ 燃料 ${lampLevel(r)}%`;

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
          : scene === 'M'
            ? `${st.month}月「${st.name}」（${st.date}）。掲示：${st.clue}`
            : TEXT_DESCRIPTIONS[scene];
    els.scene.setAttribute('aria-hidden', textMode ? 'true' : 'false');

    // 隠れている画面の操作をフォーカス対象から外す
    const visible = (el: HTMLElement, on: boolean) => {
      el.inert = !on;
      el.setAttribute('aria-hidden', String(!on));
    };
    visible(els.ticketView, scene === 'S2');
    visible(els.stationView, scene === 'M');
    visible(els.puzzle, scene === 'S3');
    visible(els.arrival, scene === 'S5');
    visible(els.banner, scene === 'S4');
    const sceneInteractive = scene === 'S1' && !textMode;
    els.seatTicket.tabIndex = sceneInteractive ? 0 : -1;
    els.doorLock.tabIndex = sceneInteractive ? 0 : -1;
    els.bird.tabIndex = (scene === 'S1' || scene === 'S4') && !textMode ? 0 : -1;
    els.seatTicket.inert = !sceneInteractive;
    els.mapSpot.tabIndex = sceneInteractive ? 0 : -1;
    els.mapSpot.inert = !sceneInteractive;
    els.doorLock.inert = !sceneInteractive;
    els.bird.inert = !((scene === 'S1' || scene === 'S4') && !textMode);

    renderActions(scene);

    // 音
    sound.setAmbience(scene === 'S4' || scene === 'S5' ? 'sea' : 'train');
    els.mSound.textContent = state.sound ? '音：オン' : '音：オフ';
    els.mSound.setAttribute('aria-pressed', String(state.sound));
    els.mAi.textContent = aiHintPref ? '外部送信：許可' : '外部送信：許可しない';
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
  els.hintBtn.addEventListener('click', () => dispatch({ type: 'askHint' }));
  els.unlockBtn.addEventListener('click', () => dispatch({ type: 'unlock' }));
  ref('sideBack').addEventListener('click', () => dispatch({ type: 'backToCabin' }));

  // 数字キーで左から入力（S3 のみ、ダイアログが開いていないとき）
  document.addEventListener('keydown', (e) => {
    if (state.scene !== 'S3' || busy || blockedByCorrupt) return;
    if (chat.dialog.open || els.menu.open || els.confirm.open) return;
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
    ref<HTMLDetailsElement>('privacy').open = false;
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
  els.mChallenges.addEventListener('click', () => {
    els.menu.close();
    challenge.openList();
  });
  els.mSound.addEventListener('click', () => {
    sound.unlock();
    dispatch({ type: 'toggleSound' });
  });
  els.mAi.addEventListener('click', () => {
    aiHintPref = !aiHintPref;
    if(!aiHintPref){chat.reset();ending.reset();lastActionsKey='';}
    pending=undefined; waiting=false; hintToken++;
    shell.removeAttribute('aria-busy');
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
            state = initialState(false);ending.reset();chat.reset();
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
    if(state.scene==='M') say(welcome(state.route),'bird',false);
    else say(m.message,state.scene==='S1'?'bird':m.speaker,false);
    sound.setEnabled(state.sound);
    render();
    window.addEventListener('hashchange', challenge.openShared);
    challenge.openShared();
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


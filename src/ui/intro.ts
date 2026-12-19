/** 起動ロゴ（スプラッシュ）と「ゲームを始める」画面。ゲーム本体より前面に重ねて表示する */
import type { IntroCopy } from '../core/intro.ts';
import { ICONS } from './icons.ts';

export const SPLASH_IMAGE = '/assets/splash.webp';
/** ロゴを見せる最短時間。画像の読み込みが長引いた場合はその完了まで待つ */
export const SPLASH_MS = 1800;

interface IntroDeps {
  copy: IntroCopy;
  reducedMotion: () => boolean;
  /** 画像の先読み。完了（または失敗）するまで開始画面へは進まない */
  ready: Promise<unknown>;
  onStart: () => void;
}

export function createIntro({ copy, reducedMotion, ready, onStart }: IntroDeps) {
  const el = document.createElement('div');
  el.className = 'intro';
  if (reducedMotion()) el.classList.add('is-still');
  el.innerHTML = `
    <section class="splash" data-ref="splash" aria-label="年越し終電">
      <div class="splash-art" role="img" aria-label="行先表示に「12/32」と出た、雪の中の列車"></div>
      <div class="splash-logo">
        <h1 class="splash-title">年越し終電</h1>
        <span class="splash-rule" aria-hidden="true"></span>
        <p class="splash-sub">12月32日発　最終列車</p>
      </div>
    </section>
    <section class="title-screen" data-ref="title" aria-labelledby="title-name" hidden>
      <div class="ts-art" aria-hidden="true"></div>
      <div class="ts-body">
        <div class="ts-ticket">
          <span class="ts-notch l" aria-hidden="true"></span><span class="ts-notch r" aria-hidden="true"></span>
          <div class="ts-ticket-in">
            <span class="ts-icon" aria-hidden="true">${ICONS.train}</span>
            <h2 class="ts-name" id="title-name">年越し終電</h2>
            <span class="ts-date">2026.12.32</span>
          </div>
        </div>
        <p class="ts-lead"><span>年を越したはずなのに、</span><span>次の停車駅は「12月32日」。</span></p>
        <div class="ts-actions">
          <button type="button" class="ts-start" data-ref="start">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>
            <span>ゲームを始める</span>
          </button>
          <p class="ts-note" data-ref="note"></p>
        </div>
      </div>
    </section>`;
  const splash = el.querySelector<HTMLElement>('[data-ref="splash"]')!;
  const title = el.querySelector<HTMLElement>('[data-ref="title"]')!;
  const startBtn = el.querySelector<HTMLButtonElement>('[data-ref="start"]')!;
  const note = el.querySelector<HTMLElement>('[data-ref="note"]')!;
  for (const part of copy.note) note.append(Object.assign(document.createElement('span'), { textContent: part }));
  note.id = 'ts-note';
  startBtn.setAttribute('aria-describedby', 'ts-note');

  let shown = false;
  let timer = 0;
  let skip: () => void = () => {};

  const showTitle = () => {
    if (shown) return;
    shown = true;
    window.clearTimeout(timer);
    window.removeEventListener('keydown', onKey);
    splash.hidden = true;
    title.hidden = false;
    startBtn.focus({ preventScroll: true });
  };

  // ロゴは最短 SPLASH_MS 表示し、先読みの完了を待ってから開始画面へ。タップ・キー操作でも先読み完了後に進む
  const loaded = ready.then(
    () => undefined,
    () => undefined,
  );
  const minShow = new Promise<void>((resolve) => {
    timer = window.setTimeout(resolve, reducedMotion() ? 600 : SPLASH_MS);
    skip = resolve;
  });
  Promise.all([loaded, minShow]).then(showTitle);
  splash.addEventListener('click', () => skip());
  const onKey = (e: KeyboardEvent) => {
    if (!shown && (e.key === 'Enter' || e.key === ' ')) skip();
  };
  window.addEventListener('keydown', onKey);

  startBtn.addEventListener('click', () => {
    el.classList.add('is-leaving');
    const done = () => {
      el.remove();
      onStart();
    };
    if (reducedMotion()) done();
    else window.setTimeout(done, 320);
  });

  return {
    mount(parent: HTMLElement) {
      parent.append(el);
    },
  };
}

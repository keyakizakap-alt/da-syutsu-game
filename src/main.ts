import './styles.css';
import { initialState } from './core/game.ts';
import { createSaveStore } from './core/save.ts';
import { createSound } from './ui/audio.ts';
import { createApp } from './ui/app.ts';
import { preloadAssets } from './ui/assets.ts';
import { createApi } from './ui/net.ts';
import { introCopy } from './core/intro.ts';
import { createIntro } from './ui/intro.ts';

const root = document.getElementById('app');
if (!root) throw new Error('#app がありません');

let storageUnavailable = false;
let app: ReturnType<typeof createApp> | null = null;
const store = createSaveStore(
  () => window.localStorage,
  () => {
    storageUnavailable = true;
    app?.notifyStorageUnavailable();
  },
);

const loaded = store.load();
const boot =
  loaded.kind === 'ok'
    ? { state: loaded.state, corrupt: false }
    : { state: initialState(), corrupt: loaded.kind === 'corrupt' };

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

app = createApp({
  root,
  store,
  sound: createSound(),
  boot,
  storageUnavailable: () => storageUnavailable,
  reducedMotion: () => motionQuery.matches,
  api: createApi(),
});

const ready = preloadAssets();
const startGame = () => {
  root.inert = false;
  ready.then(
    () => app!.start(),
    () => app!.showLoadError(() => window.location.reload()),
  );
};

if (window.location.pathname.startsWith('/challenge/') || window.location.hash.startsWith('#challenge=')) {
  app.showLoading();
  startGame();
} else {
  // 起動ロゴとタイトルを前面に出し、その間に車内の画像を先読みする。
  root.inert = true;
  createIntro({
    copy: introCopy(loaded.kind === 'ok' ? loaded.state : null),
    reducedMotion: () => motionQuery.matches,
    ready,
    onStart: startGame,
  }).mount(document.body);
}

import './styles.css';
import { initialState } from './core/game.ts';
import { createSaveStore } from './core/save.ts';
import { createSound } from './ui/audio.ts';
import { createApp } from './ui/app.ts';
import { preloadAssets } from './ui/assets.ts';
import { createApi } from './ui/net.ts';
import { startScenery } from './ui/gl/scenery.ts';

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

app.showLoading();
preloadAssets()
  .then(() => {
    app!.start();
    // WebGL の車窓。使えない環境では SVG の絵のまま
    const shell = root.querySelector<HTMLElement>('.shell');
    if (shell) {
      try {
        startScenery(shell);
      } catch {
        /* 絵のまま続ける */
      }
    }
  })
  .catch(() => app!.showLoadError(() => window.location.reload()));

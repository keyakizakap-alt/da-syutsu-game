/** 画像素材（車内・切符・錠・小鳥・扉・夜景・朝景）。それぞれ別の素材として読み込む。 */
export const ASSETS = {
  cabin: '/assets/cabin.svg',
  door: '/assets/door.svg',
  ticket: '/assets/ticket.svg',
  lock: '/assets/lock.svg',
  bird: '/assets/bird.svg',
  night: '/assets/view-night.svg',
  morning: '/assets/view-morning.svg',
} as const;

export function preloadAssets(timeoutMs = 15000): Promise<void> {
  const loads = Object.values(ASSETS).map(
    (src) =>
      new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`failed: ${src}`));
        img.src = src;
      }),
  );
  const timeout = new Promise<void>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), timeoutMs));
  return Promise.race([Promise.all(loads).then(() => undefined), timeout]);
}

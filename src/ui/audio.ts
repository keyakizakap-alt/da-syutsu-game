/**
 * 音（仕様書 p.4）。初期は消音で、有効にしたときだけ鳴らす。
 * 外部の音源ファイルは使わず、Web Audio で合成する。音がなくても進行は日付と台詞で完結する。
 */
export type Ambience = 'none' | 'train' | 'sea';

export interface SoundSystem {
  setEnabled(on: boolean): void;
  setAmbience(a: Ambience): void;
  bell(): void;
  /** ユーザー操作の中で呼び、ブラウザの自動再生制限を解く */
  unlock(): void;
}

export function createSound(): SoundSystem {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let enabled = false;
  let ambience: Ambience = 'none';
  let stopAmbience: (() => void) | null = null;

  const ensure = (): AudioContext | null => {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  };

  const noiseBuffer = (c: AudioContext, seconds: number, brown: boolean): AudioBuffer => {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      } else d[i] = w;
    }
    return buf;
  };

  const startTrain = (c: AudioContext, out: GainNode) => {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 4, true);
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.55, c.currentTime + 1.2);
    src.connect(lp).connect(g).connect(out);
    src.start();
    // 継ぎ目の「タタン、タタン」
    const clackBuf = noiseBuffer(c, 0.08, false);
    const clack = (t: number) => {
      const s = c.createBufferSource();
      s.buffer = clackBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 1.2;
      const cg = c.createGain();
      cg.gain.setValueAtTime(0.22, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      s.connect(bp).connect(cg).connect(out);
      s.start(t);
    };
    const timer = window.setInterval(() => {
      const t = c.currentTime + 0.05;
      clack(t);
      clack(t + 0.16);
    }, 1700);
    return () => {
      window.clearInterval(timer);
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0, c.currentTime, 0.2);
      src.stop(c.currentTime + 1);
    };
  };

  const startSea = (c: AudioContext, out: GainNode) => {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 5, false);
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0.05;
    // ゆっくり寄せては返す
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = c.createGain();
    lfoGain.gain.value = 0.045;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(lp).connect(g).connect(out);
    src.start();
    lfo.start();
    return () => {
      g.gain.setTargetAtTime(0, c.currentTime, 0.3);
      src.stop(c.currentTime + 1.5);
      lfo.stop(c.currentTime + 1.5);
    };
  };

  const apply = () => {
    stopAmbience?.();
    stopAmbience = null;
    if (!enabled || ambience === 'none') return;
    const c = ensure();
    if (!c || !master) return;
    if (c.state === 'suspended') void c.resume();
    stopAmbience = ambience === 'train' ? startTrain(c, master) : startSea(c, master);
  };

  return {
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      apply();
    },
    setAmbience(a) {
      if (a === ambience) return;
      ambience = a;
      apply();
    },
    bell() {
      if (!enabled) return;
      const c = ensure();
      if (!c || !master) return;
      const t = c.currentTime + 0.02;
      // 錠の外れる音
      const click = c.createOscillator();
      click.type = 'square';
      click.frequency.setValueAtTime(320, t);
      click.frequency.exponentialRampToValueAtTime(90, t + 0.06);
      const cg = c.createGain();
      cg.gain.setValueAtTime(0.18, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      click.connect(cg).connect(master);
      click.start(t);
      click.stop(t + 0.1);
      // 短いベル
      for (const [freq, delay] of [[1318.5, 0.18], [1760, 0.18], [2637, 0.18]] as const) {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t + delay);
        g.gain.exponentialRampToValueAtTime(freq > 2000 ? 0.04 : 0.16, t + delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.8);
        o.connect(g).connect(master);
        o.start(t + delay);
        o.stop(t + delay + 2);
      }
    },
    unlock() {
      if (!enabled) return;
      const c = ensure();
      if (c && c.state === 'suspended') void c.resume();
      if (!stopAmbience) apply();
    },
  };
}

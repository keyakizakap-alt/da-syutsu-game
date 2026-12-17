// WebGL の車窓と車内の光。使えない環境（WebGL2 なし・作成失敗・?gl=0）では何もせず、SVG の絵のまま遊べる。
// 動きを減らす設定では1コマだけ描いて止める。タブが隠れている間・場面が見えない間は描かない。
import { VERT, NIGHT_FRAG, FX_FRAG } from './shaders.ts';

interface Layer {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  uRes: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uSpeed: WebGLUniformLocation | null;
  uMode: WebGLUniformLocation | null;
  scale: number;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[gl] shader:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function makeLayer(canvas: HTMLCanvasElement, frag: string, scale: number, alpha: boolean): Layer | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha, premultipliedAlpha: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog);
  return {
    canvas, gl, prog, scale,
    uRes: gl.getUniformLocation(prog, 'u_res'),
    uTime: gl.getUniformLocation(prog, 'u_time'),
    uSpeed: gl.getUniformLocation(prog, 'u_speed'),
    uMode: gl.getUniformLocation(prog, 'u_mode'),
  };
}

function visible(el: HTMLElement): boolean {
  if (!el.isConnected || el.offsetParent === null) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  // 親が透明（朝の場面の夜景など）なら描かない
  for (let x: HTMLElement | null = el; x; x = x.parentElement) {
    if (getComputedStyle(x).opacity === '0') return false;
  }
  return true;
}

function draw(l: Layer, time: number, speed: number, mode: number): void {
  const { canvas, gl } = l;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * l.scale;
  const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  gl.viewport(0, 0, w, h);
  gl.uniform2f(l.uRes, w, h);
  gl.uniform1f(l.uTime, time);
  gl.uniform1f(l.uSpeed, speed);
  if (l.uMode) gl.uniform1f(l.uMode, mode);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

export interface SceneryHandle {
  stop(): void;
}

/** 車窓（夜）と車内の光を開始する。使えなければ null を返し、SVG の絵のままにする。 */
export function startScenery(shell: HTMLElement): SceneryHandle | null {
  if (new URLSearchParams(location.search).get('gl') === '0') return null;
  const nightHost = shell.querySelector<HTMLElement>('.view-night');
  const fxAnchor = shell.querySelector<HTMLElement>('.morning-tint');
  if (!nightHost || !fxAnchor) return null;

  const small = window.matchMedia('(max-width: 767px)').matches;
  const night = document.createElement('canvas');
  night.className = 'gl-night';
  night.setAttribute('aria-hidden', 'true');
  nightHost.append(night);
  const nightLayer = makeLayer(night, NIGHT_FRAG, small ? 0.75 : 1, false);
  if (!nightLayer) {
    night.remove();
    return null;
  }
  const fx = document.createElement('canvas');
  fx.className = 'layer gl-fx';
  fx.setAttribute('aria-hidden', 'true');
  fxAnchor.after(fx);
  const fxLayer = makeLayer(fx, FX_FRAG, 0.5, false);
  if (!fxLayer) fx.remove();
  shell.classList.add('has-gl');

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const frameGap = small ? 1000 / 30 : 0; // スマホは 30fps に抑える
  let raf = 0;
  let last = 0;
  let lost = false;
  night.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    shell.classList.remove('has-gl');
  });

  const frame = (now: number) => {
    raf = 0;
    if (lost) return;
    if (!document.hidden && now - last >= frameGap) {
      last = now;
      const t = reduce.matches ? 12.0 : now / 1000;
      const scene = shell.dataset.scene ?? 'S1';
      const morning = scene === 'S4' || scene === 'S5';
      // 解錠の後は列車が止まる
      const speed = morning ? 0 : 1;
      if (visible(night)) draw(nightLayer, t, speed, 0);
      if (fxLayer && visible(fx)) draw(fxLayer, t, morning ? 0 : 1, morning ? 1 : 0);
    }
    if (!reduce.matches) raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  kick();
  // 動きを減らす設定でも、場面や大きさが変わったら1コマ描き直す
  const mo = new MutationObserver(kick);
  mo.observe(shell, { attributes: true, attributeFilter: ['data-scene', 'class'] });
  const ro = new ResizeObserver(kick);
  ro.observe(nightHost);
  document.addEventListener('visibilitychange', kick);
  reduce.addEventListener('change', kick);

  return {
    stop() {
      if (raf) cancelAnimationFrame(raf);
      mo.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', kick);
      night.remove();
      fx.remove();
      shell.classList.remove('has-gl');
    },
  };
}

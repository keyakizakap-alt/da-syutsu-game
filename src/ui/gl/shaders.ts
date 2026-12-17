// 車窓と車内の光を描く GLSL（WebGL2 / GLSL ES 3.00）。外部の画像は使わず、すべて手続き的に描く。

export const VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_res;
uniform float u_time;
uniform float u_speed;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

// 夜の車窓：星空、奥行きの違う3層の街並み（窓の灯り・屋根の雪）、川面の映り込み、
// 川沿いの街灯、手前を流れる架線柱、3層の雪。列車が右へ進むので景色は左へ流れる。
export const NIGHT_FRAG = COMMON + `
vec3 skyCol(vec2 uv) {
  vec3 top = vec3(0.012, 0.03, 0.09);
  vec3 mid = vec3(0.07, 0.13, 0.30);
  vec3 low = vec3(0.17, 0.22, 0.42);
  vec3 c = mix(low, mid, smoothstep(0.2, 0.6, uv.y));
  c = mix(c, top, smoothstep(0.6, 1.1, uv.y));
  // 街の明かりが雲を下から照らす
  float glow = exp(-pow((uv.y - 0.3) * 3.0, 2.0));
  c += vec3(0.20, 0.13, 0.09) * glow * 0.55;
  return c;
}

float stars(vec2 uv, float aspect) {
  vec2 p = vec2(uv.x * aspect, uv.y) * 22.0;
  vec2 id = floor(p); vec2 f = fract(p) - 0.5;
  float h = hash21(id);
  if (h < 0.965) return 0.0;
  vec2 o = vec2(hash21(id + 7.1), hash21(id + 3.3)) - 0.5;
  float d = length(f - o * 0.6);
  float tw = 0.65 + 0.35 * sin(u_time * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(0.09, 0.0, d) * tw * smoothstep(0.55, 0.85, uv.y);
}

// 1層分の街並み。返り値：rgb=色、a=建物の覆い
vec4 city(vec2 uv, float aspect, float depth, float base, float scroll) {
  float x = uv.x * aspect * (1.5 / depth) + scroll;
  float id = floor(x);
  float fx = fract(x);
  float w = 0.55 + 0.4 * hash11(id * 1.7 + depth);         // 建物の幅（区画に対する割合）
  float h = base + (0.08 + 0.42 * pow(hash11(id * 3.1 + depth * 9.0), 1.5)) * (0.35 + depth * 0.4);
  float inX = step(0.5 - w * 0.5, fx) * step(fx, 0.5 + w * 0.5);
  float inY = step(uv.y, h);
  float m = inX * inY;
  if (m < 0.5) return vec4(0.0);
  float fog = mix(0.55, 0.0, depth);
  vec3 wall = mix(vec3(0.05, 0.07, 0.14), vec3(0.11, 0.15, 0.28), fog);
  // 窓
  vec2 wp = vec2((fx - (0.5 - w * 0.5)) / w * (4.0 + floor(hash11(id) * 4.0)), (h - uv.y) * 34.0 / (0.4 + depth * 0.6));
  vec2 wid = floor(wp); vec2 wf = fract(wp);
  float lit = step(0.66, hash21(wid + id * 13.0 + depth));
  float flick = step(0.995, hash21(wid + floor(u_time * 0.25) + id));
  lit = abs(lit - flick);
  float win = step(0.22, wf.x) * step(wf.x, 0.78) * step(0.3, wf.y) * step(wf.y, 0.8) * step(1.0, wid.y);
  vec3 warm = mix(vec3(1.0, 0.74, 0.38), vec3(0.75, 0.86, 1.0), step(0.78, hash21(wid * 1.3 + id)));
  vec3 c = wall + win * lit * warm * mix(1.1, 0.55, fog);
  // 屋根の雪
  float snowCap = smoothstep(0.012, 0.0, h - uv.y);
  c = mix(c, vec3(0.80, 0.86, 0.98) * mix(0.9, 0.55, fog), snowCap * 0.85);
  return vec4(c, 1.0);
}

void main() {
  // 車内の絵の窓は舞台の高さ 22%〜53% にある。窓の中を 0〜1 として景色を組む
  vec2 uv = vec2(v_uv.x, (v_uv.y - 0.46) / 0.34);
  float aspect = (u_res.x / u_res.y) / 0.34;
  float t = u_time * u_speed;
  vec3 col = skyCol(uv);
  col += stars(uv, aspect) * vec3(0.9, 0.95, 1.0);
  // 月の暈
  vec2 mp = vec2(0.82 * aspect, 0.8);
  float md = length(vec2(uv.x * aspect, uv.y) - mp);
  col += vec3(0.75, 0.8, 0.95) * (smoothstep(0.1, 0.09, md) * 1.1 + 0.35 * exp(-md * 3.0));

  // 3層の街（奥ほど遅く、霞む）
  float horizon = 0.22;
  vec4 c3 = city(uv, aspect, 0.45, horizon, t * 0.05);
  vec4 c2 = city(uv, aspect, 0.7, horizon - 0.01, t * 0.11 + 30.0);
  vec4 c1 = city(uv, aspect, 1.0, horizon - 0.03, t * 0.22 + 70.0);
  col = mix(col, c3.rgb, c3.a);
  col = mix(col, c2.rgb, c2.a);
  col = mix(col, c1.rgb, c1.a);

  // 川面：街の灯りが揺れて映る
  float water = horizon - 0.07;
  if (uv.y < water) {
    float d = (water - uv.y);
    vec2 ruv = vec2(uv.x + 0.006 * sin(uv.y * 90.0 + u_time * 2.0) * (0.3 + d * 3.0), water + d * 1.2);
    vec4 r1 = city(ruv, aspect, 1.0, horizon - 0.03, t * 0.22 + 70.0);
    vec4 r2 = city(ruv, aspect, 0.7, horizon - 0.01, t * 0.11 + 30.0);
    vec3 refl = skyCol(ruv) * 0.5;
    refl = mix(refl, r2.rgb, r2.a); refl = mix(refl, r1.rgb, r1.a);
    float ripple = 0.55 + 0.45 * noise(vec2(uv.x * aspect * 25.0 + t * 0.6, uv.y * 120.0));
    col = vec3(0.02, 0.035, 0.08) + refl * 0.5 * ripple;
    // 岸の縁
    col = mix(col, vec3(0.12, 0.15, 0.25), smoothstep(0.008, 0.0, abs(uv.y - water + 0.004)));
  }

  // 川沿いの街灯（にじんだ玉ボケ）
  float lx = uv.x * aspect * 0.5 + t * 0.42;
  float lid = floor(lx);
  float lf = fract(lx) - 0.5;
  vec2 lp = vec2(lf * 0.5, (uv.y - (water + 0.035)) * 0.45);
  float ld = length(lp);
  col += vec3(1.0, 0.72, 0.35) * (smoothstep(0.02, 0.0, ld) * 1.2 + exp(-ld * 22.0) * 0.3) * step(0.25, hash11(lid));

  // 手前の架線柱（速く、少しぶれる）
  float px = uv.x * aspect * 0.12 + t * 0.9;
  float pf = fract(px);
  float pole = smoothstep(0.02, 0.0, abs(pf - 0.5) - 0.006);
  col = mix(col, vec3(0.01, 0.015, 0.03), pole * 0.75);
  float wire = smoothstep(0.006, 0.0, abs(uv.y - 0.93 + 0.05 * pow(abs(pf - 0.5) * 2.0, 2.0)));
  col = mix(col, vec3(0.02, 0.03, 0.06), wire * 0.8);

  // 雪（3層。列車が進むぶん斜めに流れる）
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sz = 3.0 + fi * 2.0;
    vec2 sp = vec2(uv.x * aspect, uv.y) * sz;
    sp += vec2(t * (0.8 + fi * 0.9) * sz * 0.05, u_time * (0.35 + fi * 0.2) * sz * 0.05);
    vec2 sid = floor(sp); vec2 sf = fract(sp) - 0.5;
    float sh = hash21(sid + fi * 17.0);
    if (sh > 0.72) {
      vec2 so = vec2(hash21(sid + 2.0), hash21(sid + 5.0)) - 0.5;
      float sd = length((sf - so * 0.6) * vec2(1.0, 1.6));
      col += vec3(0.85, 0.9, 1.0) * smoothstep(0.09 - fi * 0.02, 0.0, sd) * (0.35 + 0.25 * fi);
    }
  }

  // ガラスの映り込みと周辺減光
  col += vec3(0.05, 0.06, 0.09) * smoothstep(0.08, 0.0, abs(fract(v_uv.x * 3.0 - v_uv.y * 0.6 + 0.2) - 0.5) - 0.05) * 0.5;
  // 粒子（フィルムの粒）
  col += (hash21(v_uv * u_res + fract(u_time) * 100.0) - 0.5) * 0.025;
  outColor = vec4(col, 1.0);
}`;

// 車内の光：窓の外を過ぎる街灯の光が車内を横切る帯、天井灯のにじみ。
// 加算（screen）で絵の上に重ねる。u_mode 0=夜、1=朝（海の照り返し）
export const FX_FRAG = COMMON + `
uniform float u_mode;
void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / u_res.y;
  float t = u_time * u_speed;
  vec3 col = vec3(0.0);
  if (u_mode < 0.5) {
    // 通り過ぎる街灯の光の帯（窓の形に切られて床と座席を横切る）
    float sweep = fract(t * 0.42 + uv.x * 0.9 - uv.y * 0.35);
    float band = smoothstep(0.0, 0.06, sweep) * smoothstep(0.18, 0.06, sweep);
    float rows = smoothstep(0.12, 0.62, uv.y) * smoothstep(0.95, 0.6, uv.y);
    col += vec3(1.0, 0.68, 0.32) * band * 0.10 * (0.4 + rows);
    // 天井灯のにじみ
    for (int i = 0; i < 3; i++) {
      vec2 lp = vec2((0.19 + 0.31 * float(i)) * aspect, 0.88);
      float d = length(vec2(uv.x * aspect, uv.y) - lp);
      col += vec3(1.0, 0.82, 0.55) * exp(-d * 7.0) * 0.12;
    }
  } else {
    // 朝：海の照り返しが揺らめく
    vec2 sun = vec2(0.5 * aspect, 0.5);
    float d = length(vec2(uv.x * aspect, uv.y) - sun);
    col += vec3(1.0, 0.72, 0.45) * exp(-d * 3.5) * 0.28;
    float path = exp(-pow((uv.x - 0.5) * aspect * 5.0, 2.0)) * smoothstep(0.5, 0.25, uv.y) * smoothstep(0.05, 0.3, uv.y);
    float glint = pow(noise(vec2(uv.x * aspect * 60.0, uv.y * 220.0 - u_time * 1.5)), 8.0) * 6.0;
    col += vec3(1.0, 0.85, 0.6) * path * glint * 0.5;
  }
  col += (hash21(uv * u_res + fract(u_time) * 100.0) - 0.5) * 0.02;
  outColor = vec4(max(col, 0.0), 1.0);
}`;

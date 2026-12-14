// 窓と扉の外に見える景色（夜景・朝景）の SVG を生成する。
// 乱数は固定シードなので、何度実行しても同じ素材になる。
// 使い方: node tools/generate-scenery.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const W = 1600;
const H = 1000;
const f = (n) => Math.round(n * 10) / 10;

// ---------- 夜景（横に継ぎ目なく並べられる） ----------
function night() {
  const r = rng(20261231);
  const parts = [];
  // 星
  for (let i = 0; i < 140; i++) {
    const x = r() * W;
    const y = r() * 360;
    const rad = r() < 0.12 ? 1.8 : 0.9 + r() * 0.6;
    parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="#fff" opacity="${f(0.35 + r() * 0.6)}"/>`);
  }
  // 遠景のビル群（2層）
  const layer = (baseY, minH, maxH, color, litColor, density, seedOffset) => {
    const g = [];
    let x = 0;
    while (x < W) {
      const w = 40 + r() * 90;
      const wClamped = Math.min(w, W - x);
      const h = minH + r() * (maxH - minH);
      const y = baseY - h;
      g.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(wClamped + 1)}" height="${f(h + 400)}" fill="${color}"/>`);
      // 屋根の雪
      g.push(`<rect x="${f(x)}" y="${f(y - 3)}" width="${f(wClamped + 1)}" height="5" rx="2" fill="#e8eefb" opacity="${seedOffset ? 0.55 : 0.85}"/>`);
      // 窓明かり
      for (let wy = y + 12; wy < baseY - 10; wy += 16) {
        for (let wx = x + 8; wx < x + wClamped - 10; wx += 14) {
          if (r() < density) {
            const warm = r() < 0.8;
            g.push(`<rect x="${f(wx)}" y="${f(wy)}" width="6" height="8" fill="${warm ? litColor : '#cfe3ff'}" opacity="${f(0.55 + r() * 0.45)}"/>`);
          }
        }
      }
      x += wClamped + 2 + r() * 10;
    }
    return g.join('');
  };
  const far = layer(560, 60, 200, '#1b2a4d', '#ffcf7a', 0.18, 1);
  const near = layer(620, 40, 140, '#111b33', '#ffc35c', 0.32, 0);
  // 川面の反射
  const refl = [];
  for (let i = 0; i < 90; i++) {
    const x = r() * W;
    const y = 660 + r() * 320;
    const len = 20 + r() * 70;
    refl.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(len)}" height="3" rx="1.5" fill="${r() < 0.8 ? '#ffc35c' : '#cfe3ff'}" opacity="${f(0.15 + r() * 0.35)}"/>`);
  }
  // 橋の灯り
  const bridge = [];
  for (let x = 20; x < W; x += 80) {
    bridge.push(`<rect x="${x}" y="628" width="6" height="22" fill="#2a3557"/><circle cx="${x + 3}" cy="626" r="5" fill="#ffd27a"/><circle cx="${x + 3}" cy="626" r="16" fill="#ffd27a" opacity=".18"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none">
  <!-- 窓の外の夜景（雪の街と川）。左右の端は継ぎ目なくつながる。 -->
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#050b1e"/>
      <stop offset=".45" stop-color="#13265a"/>
      <stop offset=".62" stop-color="#2a3f7a"/>
      <stop offset="1" stop-color="#0b1430"/>
    </linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#16244a"/>
      <stop offset="1" stop-color="#060c1f"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  ${parts.join('')}
  <ellipse cx="800" cy="560" rx="900" ry="90" fill="#5b74c4" opacity=".18"/>
  ${far}
  ${near}
  <rect x="0" y="640" width="${W}" height="${H - 640}" fill="url(#water)"/>
  <rect x="0" y="646" width="${W}" height="10" fill="#1c2747"/>
  ${bridge.join('')}
  ${refl.join('')}
</svg>
`;
}

// ---------- 朝景（元日駅のホームと海の日の出） ----------
function morning() {
  const r = rng(20270101);
  const sparkle = [];
  for (let i = 0; i < 70; i++) {
    const y = 590 + r() * 150;
    const spread = 18 + (y - 590) * 0.9;
    const x = 800 + (r() - 0.5) * 2 * spread;
    const len = 10 + r() * 40;
    sparkle.push(`<rect x="${f(x - len / 2)}" y="${f(y)}" width="${f(len)}" height="3" rx="1.5" fill="#ffe7b0" opacity="${f(0.4 + r() * 0.5)}"/>`);
  }
  const waves = [];
  for (let i = 0; i < 60; i++) {
    const x = r() * W;
    const y = 600 + r() * 150;
    waves.push(`<path d="M${f(x)} ${f(y)} q12 -4 24 0" stroke="#fff" stroke-opacity="${f(0.12 + r() * 0.2)}" stroke-width="2" fill="none"/>`);
  }
  const snow = [];
  for (let i = 0; i < 16; i++) {
    const x = r() * W;
    const y = 820 + r() * 170;
    snow.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(16 + r() * 40)}" ry="${f(3 + r() * 4)}" fill="#fff6ee" opacity="${f(0.3 + r() * 0.3)}"/>`);
  }
  // 柵の支柱
  const posts = [];
  for (let x = 30; x < W; x += 110) {
    posts.push(`<rect x="${x}" y="742" width="10" height="58" fill="#5b3b3a"/><rect x="${x - 2}" y="738" width="14" height="6" rx="2" fill="#fff7ef"/>`);
  }
  // 遠い山並み（右）
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice">
  <!-- 元日駅のホームから見る海の日の出 -->
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3d3f7e"/>
      <stop offset=".28" stop-color="#8c5f9e"/>
      <stop offset=".46" stop-color="#e9879a"/>
      <stop offset=".58" stop-color="#ffb27a"/>
      <stop offset=".6" stop-color="#ffd59a"/>
    </linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c77a8c"/>
      <stop offset=".35" stop-color="#6f5a8f"/>
      <stop offset="1" stop-color="#2d3566"/>
    </linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#fffbe8"/>
      <stop offset=".25" stop-color="#ffe7a8" stop-opacity=".95"/>
      <stop offset=".6" stop-color="#ffb070" stop-opacity=".35"/>
      <stop offset="1" stop-color="#ff9a6a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="plat" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c99a8e"/>
      <stop offset="1" stop-color="#7d5a63"/>
    </linearGradient>
    <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9a7fb4"/>
      <stop offset="1" stop-color="#6a5a8e"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="600" fill="url(#sky)"/>
  <!-- 雲 -->
  <g fill="#ffc7b5" opacity=".55">
    <ellipse cx="300" cy="220" rx="240" ry="22"/>
    <ellipse cx="420" cy="250" rx="180" ry="14"/>
    <ellipse cx="1180" cy="180" rx="260" ry="20"/>
    <ellipse cx="1050" cy="300" rx="200" ry="14"/>
    <ellipse cx="760" cy="120" rx="160" ry="10" opacity=".6"/>
  </g>
  <circle cx="800" cy="596" r="300" fill="url(#sun)"/>
  <path d="M740 600 A60 60 0 0 1 860 600Z" fill="#fffaf0"/>
  <!-- 右手の雪の岬 -->
  <path d="M1080 600 Q1180 520 1300 548 Q1420 500 1600 520 V600Z" fill="url(#hill)"/>
  <path d="M1180 538 Q1230 520 1270 540 Q1340 510 1400 520 Q1460 506 1520 514" stroke="#fff3f6" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/>
  <path d="M0 600 Q120 570 260 590 Q300 596 340 600Z" fill="#8d74a8"/>
  <rect y="598" width="${W}" height="200" fill="url(#sea)"/>
  <path d="M700 600 L900 600 L1040 800 L560 800Z" fill="#ffd9a0" opacity=".22"/>
  ${sparkle.join('')}
  ${waves.join('')}
  <!-- 海鳥 -->
  <g stroke="#5a4366" stroke-width="3" fill="none" stroke-linecap="round">
    <path d="M1010 230 q10 -10 20 0 q10 -10 20 0"/>
    <path d="M1080 200 q7 -7 14 0 q7 -7 14 0"/>
  </g>
  <!-- 柵 -->
  <rect x="0" y="752" width="${W}" height="6" fill="#5b3b3a"/>
  <rect x="0" y="772" width="${W}" height="5" fill="#5b3b3a" opacity=".8"/>
  ${posts.join('')}
  <!-- ホーム -->
  <path d="M0 800 H${W} V${H} H0Z" fill="url(#plat)"/>
  <rect x="0" y="800" width="${W}" height="6" fill="#fff4ec" opacity=".8"/>
  <!-- 長い影 -->
  <g fill="#4a3348" opacity=".28">
    <path d="M300 806 L120 1000 H200 L330 806Z"/>
    <path d="M1300 806 L1480 1000 H1560 L1340 806Z"/>
  </g>
  <!-- 点字ブロック -->
  <rect x="0" y="930" width="${W}" height="26" fill="#f2b632"/>
  <g stroke="#c98d17" stroke-width="2" opacity=".8">
    ${Array.from({ length: 80 }, (_, i) => `<line x1="${i * 20 + 4}" y1="934" x2="${i * 20 + 4}" y2="952"/>`).join('')}
  </g>
  ${snow.join('')}
  <!-- 駅名標（文字は画面側で重ねる） -->
  <g transform="translate(1250 560)">
    <rect x="18" y="110" width="12" height="140" fill="#5b3b3a"/>
    <rect x="150" y="110" width="12" height="140" fill="#5b3b3a"/>
    <rect x="0" y="0" width="180" height="118" rx="8" fill="#fffaf2" stroke="#5b3b3a" stroke-width="6"/>
    <rect x="0" y="-8" width="180" height="16" rx="8" fill="#fff" opacity=".95"/>
  </g>
</svg>
`;
}

writeFileSync(join(out, 'view-night.svg'), night());
writeFileSync(join(out, 'view-morning.svg'), morning());
console.log('generated view-night.svg, view-morning.svg');

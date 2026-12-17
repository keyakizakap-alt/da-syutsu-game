// 画面の部品の重なり・はみ出し・文字の切れを、全画面×画面幅で検査する。事前に npm run build && npm run preview -- --port 4173
// 使い方: node tools/overlap-check.cjs [画面幅の一覧JSON] [配色の一覧JSON] [shot]
const { chromium } = require('playwright');
const fs = require('fs');
const VPS = JSON.parse(process.argv[2] || '[[1440,900],[1280,720],[1024,768],[768,1024],[390,844],[360,740],[320,568]]');
const SCHEMES = JSON.parse(process.argv[3] || '["light"]');
const SHOT = process.argv[4] === 'shot';
const ANSWERS=[['c','丙午'],['n','24'],['c','ベネズエラ'],['c','酷暑日'],['n','5'],['n','12'],['c','スペイン'],['n','108'],['n','1994'],['n','83'],['c','目印チャーム'],['c','りくりゅう']];
const WRONG=[['c','乙巳'],['n','18'],['c','アメリカ'],['c','猛暑日'],['n','4'],['n','16'],['c','アルゼンチン'],['n','107'],['n','1964'],['n','78'],['c','TikTok Shop'],['c','酷暑日']];
const BOX = ['.plate','.plate-ticket','.tools','.routemap','.routebar','.next-board','.spot-ticket','.spot-lock','.scene > .bird','.ekiboard','.ticket-card.big','.puzzle-side','.lock-panel','.banner','.memento','.station-sign','.dialogue','.consent','.actions','.notice','.text-desc'];
const INNER = { '.ekiboard': ['.eb-head','.eb-clue','.eb-q','.eb-choices','.eb-number','.eb-say','.eb-fact','.eb-foot','.eb-done'], '.lock-panel':['.bird-perch','.lock-q','.wheels','.unlock'], '.puzzle-side':['.ticket-card.small','.side-back'], '.memento':['.m-kicker','.m-route','.m-title','.m-note','.m-stats','.m-stamps','.m-foot'], '.eb-foot':['.eb-back','.eb-next'], '.eb-head':['.eb-month','.eb-name','.eb-date','.eb-done'], '.actions':['.btn'], '.consent-row':['.btn'], '.eb-choices':['button'], '.eb-number':['.eb-field','.btn'] };
(async () => {
  const b = await chromium.launch({ proxy: { server: 'http://127.0.0.1:39841', bypass: 'localhost,127.0.0.1' } });
  const report = [];
  for (const scheme of SCHEMES) for (const [w, h] of VPS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    await p.goto('http://localhost:4173/'); await p.evaluate(() => document.fonts.ready);
    await p.waitForSelector('[data-ref=overlay][hidden]', { state: 'attached' }); await p.waitForTimeout(300);
    const check = async (state) => {
      await p.waitForTimeout(250);
      const r = await p.evaluate(({ BOX, INNER }) => {
        const vis = (e) => { if (!e) return false; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; for (let x = e; x; x = x.parentElement) { const t = getComputedStyle(x); if (t.display==='none'||t.visibility==='hidden'||+t.opacity<0.05||x.hidden) return false; } const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
        const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
        const inter = (a, b) => { const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); const y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return x > 2 && y > 2 ? [x, y] : null; };
        const out = [];
        const boxes = BOX.flatMap(sel => [...document.querySelectorAll(sel)].filter(vis).map(e => ({ sel, r: R(e) })));
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const o = inter(boxes[i].r, boxes[j].r); if (o) out.push(`重なり ${boxes[i].sel} × ${boxes[j].sel} ${o.join('x')}`); }
        for (const bx of boxes) { const r = bx.r; if (r[0] < -1 || r[1] < -1 || r[2] > innerWidth + 1 || r[3] > innerHeight + 1) out.push(`画面外 ${bx.sel} ${r.join(',')}`); }
        for (const [par, kids] of Object.entries(INNER)) for (const pe of [...document.querySelectorAll(par)].filter(vis)) {
          const pr = R(pe);
          const ks = kids.flatMap(sel => [...pe.querySelectorAll(':scope ' + sel)].filter(e => vis(e) && (e.parentElement === pe || sel.startsWith('.eb-done') || true)).map(e => ({ sel, r: R(e), e })));
          const uniq = ks.filter((k, i) => ks.findIndex(z => z.e === k.e) === i);
          for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length; j++) { if (uniq[i].e.contains(uniq[j].e) || uniq[j].e.contains(uniq[i].e)) continue; const o = inter(uniq[i].r, uniq[j].r); if (o) out.push(`内側の重なり ${par}: ${uniq[i].sel}「${uniq[i].e.textContent.trim().slice(0,8)}」 × ${uniq[j].sel}「${uniq[j].e.textContent.trim().slice(0,8)}」 ${o.join('x')}`); }
          for (const k of uniq) { const r = k.r; if (r[0] < pr[0] - 2 || r[2] > pr[2] + 2 || r[3] > pr[3] + 2 || r[1] < pr[1] - 2) { if (!k.sel.includes('done') && !k.sel.includes('perch')) out.push(`はみ出し ${par} > ${k.sel} ${r.join(',')} / ${pr.join(',')}`); } }
        }
        // テキストの切れ・溢れ
        for (const e of document.querySelectorAll('.stage *, .panel *, .topbar *')) {
          if (!vis(e) || !e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
          const s = getComputedStyle(e);
          if ((e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible') || (e.scrollHeight > e.clientHeight + 2 && s.overflowY !== 'visible' && !e.classList.contains('log'))) out.push(`文字の切れ ${e.className || e.tagName}「${e.textContent.trim().slice(0, 12)}」 ${e.scrollWidth}/${e.clientWidth} ${e.scrollHeight}/${e.clientHeight}`);
        }
        return out;
      }, { BOX, INNER });
      const name = `${scheme}-${w}x${h}-${state}`;
      if (r.length) report.push({ name, issues: r });
      if (SHOT) await p.screenshot({ path: `/tmp/ov/shots/${name}.png` });
    };
    const sc = () => p.getAttribute('.shell', 'data-scene');
    const openMap = async () => { if (await p.isVisible('[data-ref=mapSpot]')) await p.click('[data-ref=mapSpot]', { force: true }); else await p.click('[data-act=station]'); };
    await check('S1');
    await p.click('[data-ref=hintBtn]'); await check('S1-hint');
    await p.click('[data-ref=dlgToggle]').catch(()=>{}); await check('S1-log'); await p.click('[data-ref=dlgToggle]').catch(()=>{});
    await openMap();
    for (let i = 0; i < 12; i++) {
      const m = i + 1;
      await check(`M${m}`);
      const [k, v] = WRONG[i];
      if (k === 'c') { if (await p.isVisible(`[data-choice="${v}"]`)) await p.click(`[data-choice="${v}"]`); }
      else { await p.fill('[data-ref=stInput]', v); await p.press('[data-ref=stInput]', 'Enter'); }
      await check(`M${m}-wrong`);
      for (let t = 0; t < 3; t++) await p.click('[data-ref=hintBtn]');
      await check(`M${m}-hint3`);
      const [k2, v2] = ANSWERS[i];
      if (k2 === 'c') await p.click(`[data-choice="${v2}"]`); else { await p.fill('[data-ref=stInput]', v2); await p.press('[data-ref=stInput]', 'Enter'); }
      await check(`M${m}-solved`);
      await p.click('[data-ref=stNext]');
    }
    await check('S1-cleared');
    await p.click('[data-ref=seatTicket]', { force: true }); await check('S2');
    await p.click('[data-act=door]'); await check('S3');
    await p.focus('.digit'); await p.keyboard.type('2359'); await p.click('[data-ref=unlockBtn]'); await check('S3-wrong');
    for (let t = 0; t < 3; t++) await p.click('[data-ref=hintBtn]'); await check('S3-hint3');
    await p.focus('.digit'); await p.keyboard.type('0000'); await p.click('[data-ref=unlockBtn]'); await p.waitForTimeout(3500); await check('S4');
    await p.click('[data-act=alight]'); await p.waitForTimeout(600); await check('S5');
    if (await p.isVisible('[data-ref=consentNo]')) { await p.click('[data-ref=consentNo]'); } await check('S5-after');
    await p.click('[data-ref=menuBtn]'); await check('menu'); await p.keyboard.press('Escape');
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync('/tmp/ov/report.json', JSON.stringify(report, null, 1));
  const agg = {};
  for (const r of report) for (const i of r.issues) { const key = i.replace(/-?\d+(,\d+)*(x\d+)?(\/\d+)?/g, '#'); (agg[key] ||= []).push(r.name); }
  for (const [k, v] of Object.entries(agg).sort((a, b) => b[1].length - a[1].length)) console.log(v.length, k, '|', v.slice(0, 4).join(' '));
})();

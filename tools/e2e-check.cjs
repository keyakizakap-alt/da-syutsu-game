// ブラウザでの通し確認（Playwright）。事前に npm run build && npm run preview -- --port 4173 を起動しておく。
// 使い方: node tools/e2e-check.cjs  （環境に合わせて launch の proxy 設定は外してよい）
const { chromium } = require('playwright');
const URL='http://localhost:4173/';
const results=[]; const ok=(n,c,extra='')=>{results.push(`${c?'PASS':'FAIL'} ${n} ${extra}`)};
(async()=>{
 const b=await chromium.launch({proxy:{server:'http://127.0.0.1:39841',bypass:'localhost,127.0.0.1'}});
 const mk=async(opts={})=>{const ctx=await b.newContext({viewport:{width:1280,height:800},...opts});const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(String(e)));return {ctx,p};};
 const line=p=>p.textContent('[data-ref=line]');
 const save=p=>p.evaluate(()=>localStorage.getItem('lastTrain.v1'));
 // 1. keyboard-only full run with motion
 {const {ctx,p}=await mk(); await p.goto(URL); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  ok('初期日付', (await p.textContent('[data-ref=date]'))==='2026.12.32');
  await p.click('[data-ref=doorLock]'); ok('先に錠→切符を探そう', (await line(p)).includes('切符を探そう'));
  ok('先に錠→S1のまま', await p.getAttribute('.shell','data-scene')==='S1');
  ok('座席強調', await p.evaluate(()=>document.querySelector('[data-ref=seatTicket]').classList.contains('pulse')));
  await p.click('[data-ref=hintBtn]'); ok('S1ヒント', (await line(p)).includes('足もと'));
  // keyboard: tab to seat ticket
  await p.focus('[data-ref=seatTicket]'); await p.keyboard.press('Enter');
  ok('S2へ', await p.getAttribute('.shell','data-scene')==='S2');
  ok('主操作にフォーカス', await p.evaluate(()=>document.activeElement.dataset.act)==='door');
  await p.keyboard.press(' ');
  ok('S3へ', await p.getAttribute('.shell','data-scene')==='S3');
  ok('桁にフォーカス', await p.evaluate(()=>document.activeElement.getAttribute('aria-label'))==='時の十の位');
  await p.keyboard.press('ArrowDown'); ok('上下キー', JSON.parse(await save(p)).digits==='1350');
  await p.keyboard.type('2359'); ok('数字キー左から', JSON.parse(await save(p)).digits==='2359');
  await p.click('[data-ref=unlockBtn]'); ok('2359誤答', (await line(p)).includes('発車時刻'));
  for(let i=0;i<4;i++) await p.click('[data-ref=hintBtn]');
  ok('ヒント3段維持', (await line(p)).includes('0000に合わせよう') && JSON.parse(await save(p)).hint===3);
  // reload in S3 keeps values
  await p.reload(); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  ok('S3再読込で復元', await p.getAttribute('.shell','data-scene')==='S3' && (await p.textContent('.digit'))==='2');
  await p.focus('.digit'); await p.keyboard.type('2400');
  await p.click('[data-ref=unlockBtn]'); await p.click('[data-ref=unlockBtn]',{force:true}).catch(()=>{});
  const s=JSON.parse(await save(p)); ok('2400で正解・0000保存', s.scene==='S4'&&s.digits==='0000');
  await p.waitForTimeout(3300);
  ok('日付更新', (await p.textContent('[data-ref=date]'))==='2027.01.01');
  ok('降りるにフォーカス', await p.evaluate(()=>document.activeElement.dataset.act)==='alight');
  await p.reload(); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  ok('S4再読込は静止S4', await p.getAttribute('.shell','data-scene')==='S4' && !(await p.evaluate(()=>document.querySelector('.shell').classList.contains('is-busy'))));
  await p.click('[data-act=alight]'); ok('S5', JSON.parse(await save(p)).scene==='S5');
  await p.click('[data-act=again]'); ok('もう一度乗る', JSON.parse(await save(p)).scene==='S1');
  ok('エラーなし', p.errs.length===0, p.errs.join('|')); await ctx.close();}
 // 2. menu
 {const {ctx,p}=await mk(); await p.goto(URL); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  await p.click('[data-ref=seatTicket]'); await p.click('[data-ref=menuBtn]');
  ok('メニュー開く', await p.evaluate(()=>document.querySelector('[data-ref=menu]').open));
  await p.click('[data-ref=mSound]'); ok('音オン保存', JSON.parse(await save(p)).sound===true);
  await p.keyboard.press('Escape');
  ok('Escでメニューボタンへ', await p.evaluate(()=>document.activeElement.dataset.ref)==='menuBtn');
  await p.click('[data-ref=menuBtn]'); await p.click('[data-ref=mRestart]'); await p.click('[data-ref=cNo]');
  ok('最初から取消で変化なし', JSON.parse(await save(p)).scene==='S2');
  await p.click('[data-ref=mCabin]'); ok('メニューから車内へ', JSON.parse(await save(p)).scene==='S1');
  await p.click('[data-ref=menuBtn]'); ok('S1では車内に戻る無効', await p.isDisabled('[data-ref=mCabin]'));
  await p.click('[data-ref=mRestart]'); await p.click('[data-ref=cYes]');
  const s=JSON.parse(await save(p)); ok('最初から（音は維持）', s.scene==='S1'&&!s.ticket&&s.sound===true);
  await ctx.close();}
 // 3. corrupt save
 {const {ctx,p}=await mk(); await p.addInitScript(()=>{ if(!sessionStorage.getItem('x')){sessionStorage.setItem('x','1');localStorage.setItem('lastTrain.v1','{"scene":"S4","ticket":true,"digits":"2350","hint":0,"sound":false}');}});
  await p.goto(URL); await p.waitForTimeout(800);
  ok('破損表示', (await p.textContent('[data-ref=ovTitle]')).includes('記録を読めません'));
  ok('選ぶまで記録不変', JSON.parse(await save(p)).digits==='2350');
  await p.click('text=最初から遊ぶ'); ok('最初から遊ぶ', JSON.parse(await save(p)).scene==='S1'); await ctx.close();}
 // 4. storage denied
 {const {ctx,p}=await mk(); await p.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError')}})});
  await p.goto(URL); await p.waitForTimeout(800);
  ok('保存拒否の案内', (await p.textContent('[data-ref=notice]')).includes('進み具合は残りません'));
  await p.click('[data-ref=seatTicket]'); ok('保存拒否でも進行', await p.getAttribute('.shell','data-scene')==='S2'); await ctx.close();}
 // 5. image error -> text mode full clear, reduced motion
 {const {ctx,p}=await mk({reducedMotion:'reduce',viewport:{width:320,height:640}}); await p.route('**/assets/cabin.svg',r=>r.abort());
  await p.goto(URL); await p.waitForTimeout(800);
  ok('画像エラー表示', (await p.textContent('[data-ref=ovTitle]')).includes('読み込めません'));
  await p.click('text=文字で続ける');
  ok('文字版説明', (await p.textContent('[data-ref=textDesc]')).includes('4桁の錠'));
  await p.click('[data-act=ticket]'); await p.click('[data-act=door]');
  await p.focus('.digit'); await p.keyboard.type('0000'); await p.click('[data-ref=unlockBtn]');
  ok('文字版・動き軽減でS4即時', await p.getAttribute('.shell','data-scene')==='S4');
  await p.click('[data-act=alight]'); ok('文字版で降車', await p.getAttribute('.shell','data-scene')==='S5');
  ok('320pxで横はみ出しなし', await p.evaluate(()=>document.documentElement.scrollWidth<=320)); await ctx.close();}
 // 6. widths overflow
 for (const w of [320,390,768,1440]) {const {ctx,p}=await mk({viewport:{width:w,height:w<768?700:900}}); await p.goto(URL); await p.waitForTimeout(600);
  for (const act of [null,'t','d']) { if(act==='t') await p.click(w<768?'[data-act=ticket]':'[data-ref=seatTicket]'); if(act==='d') await p.click('[data-act=door]');
   ok(`幅${w} ${act||'S1'} 横はみ出しなし`, await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)); }
  const small=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&!b.closest('dialog')&&(r.width<44||r.height<44)}).map(b=>b.className+':'+Math.round(b.getBoundingClientRect().width)+'x'+Math.round(b.getBoundingClientRect().height)));
  ok(`幅${w} 44px未満のボタンなし`, small.length===0, small.join(',')); await ctx.close();}
 console.log(results.join('\n')); await b.close();
})();

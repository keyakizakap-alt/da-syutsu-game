// ブラウザでの通し確認（Playwright）。事前に npm run build && npm run preview -- --port 4173 を起動しておく。
// 使い方: node tools/e2e-check.cjs  （環境に合わせて launch の proxy 設定は外してよい）
const { chromium } = require('playwright');
const URL='http://localhost:4173/';
const results=[]; const ok=(n,c,extra='')=>{results.push(`${c?'PASS':'FAIL'} ${n} ${extra}`)};
(async()=>{
 const b=await chromium.launch({proxy:{server:'http://127.0.0.1:39841',bypass:'localhost,127.0.0.1'}});
 const mk=async(opts={})=>{const ctx=await b.newContext({viewport:{width:1280,height:800},...opts});const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(String(e)));return {ctx,p};};
 const line=p=>p.textContent('[data-ref=line]');
 const save=p=>p.evaluate(()=>localStorage.getItem('lastTrain.v3'));
 // 2026年スタンプラリー：見えている方（車内の絵か、下の操作ボタン）を押して3つ集める
 const tap=async(p,spot,act)=>{ if(await p.isVisible(spot)) await p.click(spot,{force:true}); else await p.click(act); };
 const rally=async p=>{
  await p.waitForFunction(()=>document.querySelector('.shell').dataset.scene==='S1'); await p.waitForTimeout(1500);
  await tap(p,'[data-ref=adSpot]','[data-act=ad]');
  for(let i=0;i<2;i++) await p.click('[aria-label="十干を次へ"]');
  for(let i=0;i<6;i++) await p.click('[aria-label="十二支を次へ"]');
  await p.click('[data-ref=etoSubmit]'); await p.click('[data-act=back]');
  await tap(p,'[data-ref=diarySpot]','[data-act=diary]');
  await p.click('[aria-label="木曜日"]'); await p.click('[data-act=back]');
  for(const id of ['f2a','f0','f2b','f6']) await tap(p,`[data-find=${id}]`,`[data-act=find-${id}]`);
 };
 // 1. keyboard-only full run with motion
 {const {ctx,p}=await mk(); await p.goto(URL); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  ok('初期日付', (await p.textContent('[data-ref=date]'))==='2026.12.32');
  await p.click('[data-ref=doorLock]'); ok('先に錠→切符を探そう', (await line(p)).includes('切符を探そう'));
  ok('先に錠→S1のまま', await p.getAttribute('.shell','data-scene')==='S1');
  ok('座席強調', await p.evaluate(()=>document.querySelector('[data-ref=seatTicket]').classList.contains('pulse')));
  await p.click('[data-ref=hintBtn]'); ok('S1ヒント', (await line(p)).includes('足もと'));
  await rally(p);
  const r1=JSON.parse(await save(p)).rally;
  ok('スタンプ3つ', r1.stamps.length===3 && r1.found.length===4, JSON.stringify(r1));
  ok('スタンプ欄に3つ押印', await p.evaluate(()=>document.querySelectorAll('.stamp.is-on').length)===3);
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
  ok('称号を表示', (await p.textContent('[data-ref=mTitle]')).startsWith('称号'));
  ok('所要時間を記録', typeof JSON.parse(await save(p)).rally.clearMs==='number');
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
  ok('選ぶまで記録不変', JSON.parse(await p.evaluate(()=>localStorage.getItem('lastTrain.v1'))).digits==='2350' && (await save(p))===null);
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
  await rally(p); ok('文字版でスタンプ3つ', JSON.parse(await save(p)).rally.stamps.length===3);
  await p.click('[data-act=ticket]'); await p.click('[data-act=door]');
  await p.focus('.digit'); await p.keyboard.type('0000'); await p.click('[data-ref=unlockBtn]');
  ok('文字版・動き軽減でS4即時', await p.getAttribute('.shell','data-scene')==='S4');
  await p.click('[data-act=alight]'); ok('文字版で降車', await p.getAttribute('.shell','data-scene')==='S5');
  ok('320pxで横はみ出しなし', await p.evaluate(()=>document.documentElement.scrollWidth<=320)); await ctx.close();}
 // 6. widths overflow
 for (const w of [320,390,768,1440]) {const {ctx,p}=await mk({viewport:{width:w,height:w<768?700:900}}); await p.goto(URL); await p.waitForTimeout(600);
  for (const act of [null,'t','d']) { if(act==='t') { await rally(p); await p.click(w<768?'[data-act=ticket]':'[data-ref=seatTicket]'); } if(act==='d') await p.click('[data-act=door]');
   ok(`幅${w} ${act||'S1'} 横はみ出しなし`, await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)); }
  const small=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&!b.closest('dialog')&&(r.width<44||r.height<44)}).map(b=>b.className+':'+Math.round(b.getBoundingClientRect().width)+'x'+Math.round(b.getBoundingClientRect().height)));
  ok(`幅${w} 44px未満のボタンなし`, small.length===0, small.join(',')); await ctx.close();}
 // 7. 改訂 v1.1：難しさの自動調整・同意・AIヒント（/api はモックで返す）
 {const {ctx,p}=await mk(); const posted=[]; const hintReqs=[];
  await p.route('**/api/result',r=>{posted.push(JSON.parse(r.request().postData()));r.fulfill({status:202,contentType:'application/json',body:'{"stored":true}'})});
  await p.route('**/api/hint',r=>{hintReqs.push(JSON.parse(r.request().postData()));r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({text:'分は60で、次の1時間に進むよ。',source:'ai'})})});
  await p.goto(URL); await p.waitForSelector('[data-ref=overlay][hidden]',{state:'attached'});
  ok('初回は23:59の切符', (await p.textContent('[data-ref=tcTimeBig]'))==='23:59');
  await p.click('[data-ref=seatTicket]'); await p.click('[data-act=door]');
  ok('スタンプ無しでは錠に進めない', await p.getAttribute('.shell','data-scene')==='S2' && (await line(p)).includes('スタンプ'));
  await p.click('[data-act=back]'); await rally(p);
  await p.click('[data-ref=ticketBtn]'); await p.click('[data-act=door]');
  ok('錠を開いた時刻を記録', typeof JSON.parse(await save(p)).lockAt==='number');
  await p.focus('.digit'); await p.keyboard.type('0000'); await p.click('[data-ref=unlockBtn]');
  await p.waitForTimeout(3300); await p.click('[data-act=alight]');
  ok('降車後に同意のお願い', await p.isVisible('[data-ref=consent]'));
  ok('答えるまで送らない', posted.length===0);
  await p.click('[data-ref=consentYes]'); await p.waitForTimeout(200);
  ok('送ると1件だけ送信', posted.length===1 && posted[0].puzzle==='p1-easy' && posted[0].hints===0 && posted[0].wrongs.length===0, JSON.stringify(posted));
  ok('送信内容は6項目だけ', posted[0] && Object.keys(posted[0]).sort().join()==='bucket,hints,level,puzzle,v,wrongs');
  ok('答えたら同意欄は消える', !(await p.isVisible('[data-ref=consent]')));
  await p.click('[data-act=again]');
  ok('速く解くと難しさ1', JSON.parse(await save(p)).level===1);
  ok('上がったことを知らせる', (await p.textContent('[data-ref=notice]')).includes('手ごわい'));
  ok('切符が23:58に', (await p.textContent('[data-ref=tcTimeBig]'))==='23:58');
  await rally(p); await p.click('[data-ref=seatTicket]'); await p.click('[data-act=door]');
  ok('錠の問いが3分後に', (await p.textContent('[data-ref=lockQ]'))==='発車の3分後は？');
  await p.focus('.digit'); await p.keyboard.type('2361'); await p.click('[data-ref=unlockBtn]');
  ok('繰り上がり忘れの台詞', (await line(p)).includes('繰り上がる'));
  await p.click('[data-ref=hintBtn]'); await p.waitForTimeout(300);
  ok('AIヒントを表示', (await line(p))==='分は60で、次の1時間に進むよ。');
  ok('AIの話し手表示', (await p.textContent('[data-ref=who]'))==='車掌・AI');
  ok('AIへは番号と4桁だけ', JSON.stringify(hintReqs[0])==='{"puzzle":"p1-normal","stage":1,"digits":"2361","wrongs":["2361"]}', JSON.stringify(hintReqs[0]));
  await p.click('[data-ref=menuBtn]'); await p.click('[data-ref=mAi]');
  ok('AIヒントをオフ', (await p.textContent('[data-ref=mAi]')).includes('オフ'));
  await p.keyboard.press('Escape'); await p.click('[data-ref=hintBtn]');
  ok('オフなら固定ヒント・送らない', (await line(p)).includes('2分で日付が変わる') && hintReqs.length===1);
  await p.focus('.digit'); await p.keyboard.type('2401'); await p.click('[data-ref=unlockBtn]');
  await p.waitForTimeout(300);
  ok('2401で正解・0001保存', JSON.parse(await save(p)).digits==='0001');
  ok('同意済みならクリア時に送信', posted.length===2 && posted[1].puzzle==='p1-normal' && posted[1].hints===2 && posted[1].wrongs.join()==='2361', JSON.stringify(posted[1]));
  ok('エラーなし(7)', p.errs.length===0, p.errs.join('|')); await ctx.close();}
 // 8. 送らないを選ぶ・行き詰まると下がる・サーバー無しでも遊べる
 {const {ctx,p}=await mk({viewport:{width:390,height:780}}); let posts=0;
  await p.route('**/api/result',r=>{posts++;r.fulfill({status:202,body:'{}'})});
  await p.addInitScript(()=>{ if(!sessionStorage.getItem('y')){sessionStorage.setItem('y','1');localStorage.setItem('lastTrain.v2',JSON.stringify({version:2,scene:'S5',ticket:true,digits:'0005',hint:3,sound:false,level:2,wrongs:[],lockAt:0,solveMs:60000}));}});
  await p.goto(URL); await p.waitForTimeout(800);
  ok('v2の記録でS5復元', await p.getAttribute('.shell','data-scene')==='S5');
  ok('スマホでも同意欄', await p.isVisible('[data-ref=consent]'));
  ok('390px横はみ出しなし(同意欄)', await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.click('[data-ref=consentNo]');
  ok('送らないなら送信なし', posts===0 && !(await p.isVisible('[data-ref=consent]')));
  ok('同意の答えを保存', await p.evaluate(()=>localStorage.getItem('lastTrain.consent'))==='no');
  await p.click('[data-act=again]');
  ok('ヒント3段なら難しさを下げる', JSON.parse(await save(p)).level===1);
  ok('下がったことを知らせる', (await p.textContent('[data-ref=notice]')).includes('やさしい'));
  await rally(p); await p.click('[data-act=ticket]'); await p.click('[data-act=door]');
  await p.click('[data-ref=hintBtn]'); await p.waitForTimeout(800);
  ok('サーバー無しなら固定ヒント', (await line(p))==='23時58分に3分足そう。');
  await p.goto(URL.replace(/\/$/,'')+'/privacy.html');
  ok('プライバシーページ', (await p.textContent('h1'))==='記録とAIヒントについて');
  ok('ページ横はみ出しなし', await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  ok('エラーなし(8)', p.errs.length===0, p.errs.join('|')); await ctx.close();}
 console.log(results.join('\n')); await b.close();
})();

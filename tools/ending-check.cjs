const {chromium}=require('playwright'),a=require('assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-gpu']});
try{for(const width of [390,1280,768,320]){
 const p=await b.newPage({viewport:{width,height:width===320?640:844},colorScheme:width===390?'dark':'light',reducedMotion:'reduce'});
 p.setDefaultTimeout(4500);
 const err=[],calls=[];
 p.on('pageerror',e=>err.push(String(e)));
 await p.route('https://**',r=>r.abort());
 await p.route('**/api/chat',async r=>{
   const q=r.request().postDataJSON();calls.push(q);
   const text=q.kind==='poem'?'よるの海を走り抜け\nあの日の約束を胸に\nけさの光を見つけよう':q.kind==='letter'?'海を見たいと話してくれたね。\n\n新しい年の最初の波を、一緒に見届けよう。':'海の見える駅で会おうね。';
   await r.fulfill(width===320&&q.kind?{status:503,json:{error:'disabled'}}:{json:{text}});
 });
 const snap=async name=>{a.doesNotMatch(await p.innerText('body'),/Adaption|端末版|AI作成|AIからの手紙|AI会話/i);await p.screenshot({path:'/tmp/'+name+width+'.jpg'});a.ok(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)))};
 const click=async name=>p.getByRole('button',{name,exact:true}).click();
 const fixture=async n=>{
   await p.evaluate(n=>localStorage.setItem('lastTrain.v4',JSON.stringify({scene:'S4',version:4,ticket:true,digits:'0000',level:0,hint:0,sound:false,wrongs:[],solveMs:1000,lockAt:1,route:{view:11,cleared:12,misses:1,startAt:1,clearMs:null,hints:[n,...Array(11).fill(0)]}})),n);
   await p.reload();await p.click('[data-ref=start]');await p.waitForSelector('[data-act=story]');await p.evaluate(()=>document.fonts.ready);
 };
 await p.goto('http://127.0.0.1:4188');await p.click('[data-ref=start]');await p.click('[data-chat]:visible');
 await p.fill('.yuki-chat textarea','海を見に行きたい');await click('送信');
 await p.getByText(/この言葉を預ける/).click();await snap('keep');await click('預ける');await click('会話を閉じる');
 await fixture(1);await snap('landing');await click('13月駅へ');await snap('secret');await click('ユキに詩を頼む');
 await p.waitForSelector('.ep-verse');await snap('verse');
 const answer=(await p.innerText('.ep-verse')).split('\n').map(x=>x[0]).join('');
 const wrong=(await p.locator('.ep-choices button').allTextContents()).find(x=>x!==answer);
 await click(wrong);await click(answer);
 if(width===768){await p.reload();await p.click('[data-ref=start]');await click("最後の問い")}
 await p.fill('.epilogue textarea','ためらい');await snap('last');await click('ユキに送って手紙を受け取る');
 await p.waitForSelector('.ep-letter');await snap('note');
 a.equal(calls[2].release,'ためらい');a.equal(calls[2].word,answer);a.equal(calls[2].memories[0].words,'海を見に行きたい');
 await click('元日駅のホームへ →');await snap('platform');await click('ユキの手紙');a.equal(calls.length,3);
 await click('乗車券に戻る');await p.click('[data-act=again]');
 a.equal(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('lastTrain.journey')).memories.length),0);
 await fixture(1);await click('最後の問い');await click('送らずに手紙を読む');await click('元日駅のホームへ →');a.equal(calls.length,3);
 a.deepEqual(err,[]);console.log(width,'pass');await p.close();
}}finally{await b.close()}
})()

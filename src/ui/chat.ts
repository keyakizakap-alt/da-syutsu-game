import {keep,type Journey} from '../core/memory.ts';
import {currentPuzzle,type GameState} from '../core/game.ts';
import {atStation} from '../core/months.ts';
import {ASSETS} from './assets.ts';

function describe(s:GameState){
  const r=s.route;
  if(s.scene==='M'){
    const st=atStation(r);
    return st.month+'月 '+st.name+' '+(r.view<r.cleared?'通過済み':'挑戦中')+'。掲示：'+st.clue+' 問い：'+st.question+' ヒント使用：'+r.hints[r.view]+'回';
  }
  if(s.scene==='S3'){
    const p=currentPuzzle(s);
    return '扉の錠。発車時刻 '+p.departure+'。'+p.question;
  }
  if(s.scene==='S5')return '元日駅に降車済み';
  if(s.scene==='S4')return '扉が開いた。降車できる';
  return (s.scene==='S2'?'切符を見ている':'車内')+'。'+(s.ticket?'切符あり':'まだ切符を拾っていない')+'。通過済みの駅は'+r.cleared+'個。';
}

export function mountChat(shell:HTMLElement,getState:()=>GameState,enabled:()=>boolean,journey:Journey,changed:()=>void){
  const dialog=document.createElement('dialog');
  dialog.className='yuki-chat';
  dialog.setAttribute('aria-labelledby','yuki-title');
  dialog.innerHTML=`<header><img alt="" src="${ASSETS.bird}"><div><strong id="yuki-title">小鳥の車掌 ユキ</strong><small></small></div>
    <button type="button" aria-label="会話を閉じる">×</button></header>
    <section role="log" aria-label="ユキとの会話"></section>
    <form><details class="yuki-pocket"><summary></summary><div></div></details><div class="yuki-suggest"><button type="button">次はどうする？</button><button type="button">ユキはどこから来たの？</button></div>
    <div role="status"></div>
    <label hidden><input type="checkbox">この会話だけ外部送信を許可</label>
    <div class="yuki-row"><textarea maxlength="240" rows="2" aria-label="ユキへの質問" placeholder="質問や話したいことを入力…"></textarea><button type="submit">送信</button></div>
    <footer>会話と旅の記録を外部に送ります。個人情報は書かないでね。<a href="/privacy.html" target="_blank" rel="noopener">詳細</a></footer></form>`;
  shell.append(dialog);
  const feed=dialog.querySelector('section')!;
  const input=dialog.querySelector('textarea')!;
  const permission=dialog.querySelector('input')!;
  const canSend=()=>enabled()||permission.checked;
  permission.onchange=update;
  const submit=dialog.querySelector<HTMLButtonElement>('[type=submit]')!;
  const form=dialog.querySelector('form')!;
  const status=dialog.querySelector<HTMLElement>('[role=status]')!;
  const suggest=dialog.querySelectorAll<HTMLButtonElement>('.yuki-suggest button');
  const history:string[][]=[];
  let active:AbortController|undefined;
  let context='';
  function line(text:string,mine=false){
    const p=document.createElement('p');
    p.className=mine?'passenger':'conductor';
    p.textContent=text;
    feed.append(p);
    while(feed.childElementCount>12)feed.firstElementChild?.remove();
    feed.scrollTop=feed.scrollHeight;
    return p;
  }
  const pocket=dialog.querySelector('details')!;
  const label=pocket.querySelector('summary')!;
  const list=pocket.querySelector('div')!;
  let last='';
  function paint(){
    label.textContent='ユキの記憶　'+journey.memories.length+' / 3　'+(last?'この言葉を預ける':'思い出を確認');
    list.replaceChildren();
    const help=document.createElement('p');
    help.textContent='言葉をひとつ預けると、12月の先に秘密の駅が現れるかも。';
    list.append(help);
    function item(text:string,action:string,fn:()=>void){
      const row=document.createElement('div'),b=document.createElement('button');
      row.textContent=text;b.type='button';b.textContent=action;
      b.onclick=()=>{fn();keep(journey);paint();changed()};row.append(b);list.append(row);
    }
    journey.memories.forEach((m,i)=>item(m.place+'「'+m.words+'」','忘れる',()=>{
      journey.memories.splice(i,1);history.length=0;
    }));
    if(last&&journey.memories.length<3&&!journey.memories.some(m=>m.words===last))
      item('「'+last+'」','預ける',()=>{
        const s=getState();
        const place=s.scene==='M'?(s.route.view+1)+'月の'+atStation(s.route).name:s.scene==='S5'?'元日駅':'車内';
        journey.memories.push({place,words:last});last='';pocket.open=false;
      });
    if(!last&&journey.memories.length===0)help.textContent+=' まず80文字以内で話しかけてね。';
  }
  function update(){
    submit.disabled=!canSend()||!!active||!input.value.trim();
    input.readOnly=!!active;
    permission.disabled=!!active;
    suggest.forEach(b=>b.disabled=!!active);
  }
  function reset(){
    active?.abort();active=undefined;context='';history.length=0;last='';pocket.open=false;list.replaceChildren();
    input.value='';feed.replaceChildren();status.textContent='';
  }
  dialog.querySelector('header button')!.addEventListener('click',()=>dialog.close());
  for(const b of suggest)b.onclick=()=>{input.value=b.textContent??'';update();input.focus()};
  input.oninput=update;
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
      e.preventDefault();if(!submit.disabled)form.requestSubmit();
    }
  };
  for(const b of shell.querySelectorAll<HTMLButtonElement>('[data-chat],[data-talk-bird]'))b.onclick=()=>{
    const s=getState();
    const scene=describe(s);
    if(context!==scene){
      context=scene;last='';
      input.value='';
      line(s.scene==='M'?'ぼくは小鳥の車掌、ユキ。ここは'+atStation(s.route).name+'。どこで迷った？ 答えは内緒で、一緒に考えよう。':'ぼくは小鳥の車掌、ユキだよ。ゲームの進め方も、旅の話も、自由に話しかけてね。');
    }
    suggest[0].textContent=s.scene==='M'&&s.route.view===s.route.cleared?'考え方を教えて':'次はどうする？';
    dialog.querySelector('small')!.textContent=(s.scene==='M'?atStation(s.route).name:'年越し終電');
    permission.checked=false;
    permission.parentElement!.hidden=enabled();
    if(!active)status.textContent='';
    pocket.open=false;paint();update();dialog.showModal();feed.scrollTop=feed.scrollHeight;
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const message=input.value.trim();
    if(active||!message||!dialog.open||!canSend())return;
    const controller=new AbortController();
    active=controller;
    const mine=line(message,true);
    input.value='';update();status.textContent='ユキが考えています…';
    const timer=setTimeout(()=>controller.abort(),22000);
    const errors:Record<string,string>={limit:'少し混み合っています。10分後にもう一度どうぞ。',daily:'今日の会話は上限に達しました。明日またどうぞ。'};
    try{
      const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message,scene:context+(journey.memories.length?'。これまでに預かった言葉：'+JSON.stringify(journey.memories):''),history}),signal:controller.signal,credentials:'same-origin',cache:'no-store'});
      const data=await response.json().catch(()=>null);
      if(active!==controller)return;
      if(!response.ok||typeof data?.text!=='string'||!data.text.trim()){
        const code=['auth','model','disabled','counter','timeout','upstream','empty','request','busy','invalid','limit','daily','unavailable','format'].find(x=>x===data?.error);
        console.warn('chat.response',response.status,code??'unexpected');
        status.textContent=code&&Object.hasOwn(errors,code)?errors[code]:'ユキの返事が届きませんでした（'+(code??'http_'+response.status)+'）。少し待って、もう一度送ってね。';
        mine.remove();input.value=message;return;
      }
      journey.talks++;keep(journey);last=message.length<=80?message:'';paint();changed();
      line(data.text);history.push([message,data.text]);if(history.length>2)history.shift();
      status.textContent='';
    }catch{
      if(active===controller){
        mine.remove();input.value=message;status.textContent='通信が途切れました。接続を確認して再送してください。';
      }
    }finally{
      clearTimeout(timer);
      if(active===controller){active=undefined;update();if(dialog.open)input.focus({preventScroll:true})}
    }
  };
  dialog.addEventListener('close',()=>{permission.checked=false;if(!enabled())history.length=0;if(active){active.abort();active=undefined;feed.lastElementChild?.remove();context='';status.textContent=''}});
  return {dialog,reset};
}

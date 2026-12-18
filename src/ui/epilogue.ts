import {canVisit,fallbackPoem,keep,loadJourney,readPoem,words} from '../core/memory.ts';
import type {GameState} from '../core/game.ts';
import {STATIONS} from '../core/months.ts';
import {ASSETS} from './assets.ts';

export function mountEpilogue(shell:HTMLElement,state:()=>GameState,enabled:()=>boolean,alight:()=>void){
  const journey=loadJourney();
  const d=document.createElement('dialog');
  d.className='epilogue';
  d.setAttribute('aria-labelledby','ep-title');
  d.innerHTML=`<header><img src="${ASSETS.bird}" alt=""><small></small><button type="button" aria-label="閉じる">×</button></header>
    <article><h2 id="ep-title" tabindex="-1"></h2><div class="ep-story"></div><div class="ep-choices"></div>
    <p role="status"></p><footer></footer></article>`;
  shell.append(d);
  const title=d.querySelector('h2')!,story=d.querySelector<HTMLElement>('.ep-story')!,
    buttons=d.querySelector<HTMLElement>('.ep-choices')!,status=d.querySelector<HTMLElement>('[role=status]')!,
    foot=d.querySelector('footer')!;
  let pending:AbortController|undefined,poem:ReturnType<typeof readPoem>,letter='',release='',aiLetter=false,aiPoem=false;
  let failure='';
  const unlocked=()=>journey.secret||canVisit(journey,state().route.hints);
  function stop(){pending?.abort();pending=undefined}
  function close(){stop();d.close()}
  d.querySelector<HTMLButtonElement>('header button')!.onclick=close;
  d.oncancel=stop;
  function reset(){
    close();Object.assign(journey,{memories:[],talks:0,secret:''});keep(journey);
    poem=undefined;letter='';release='';aiLetter=aiPoem=false;
    story.replaceChildren();buttons.replaceChildren();
  }
  function page(tag:string,name:string){
    stop();d.querySelector('small')!.textContent=tag;title.textContent=name;
    story.replaceChildren();buttons.replaceChildren();status.textContent='';foot.textContent='';
    if(!d.open)d.showModal();
    d.scrollTop=0;title.focus({preventScroll:true});
  }
  function note(text:string,cls=''){
    const p=document.createElement('p');p.textContent=text;p.className=cls;story.append(p);
  }
  function button(text:string,fn:()=>void,primary=false){
    const b=document.createElement('button');b.type='button';b.textContent=text;
    b.className=primary?'btn primary':'btn';b.onclick=fn;buttons.append(b);return b;
  }
  function leave(){
    close();if(state().scene==='S4')alight();
  }
  function memory(){
    for(const m of journey.memories)note(m.place+'　「'+m.words+'」','ep-quote');
  }
  async function ask(kind:'poem'|'letter',done:(s:string)=>void){
    failure='';
    if(!enabled()){done('');return}
    const {misses,hints}=state().route;
    page('車掌室から',kind==='poem'?'ユキが詩を書いています…':'ユキが手紙を書いています…');
    note('窓の向こう、少しずつ夜が明けていく。');
    const controller=new AbortController();pending=controller;
    button('待たずに端末版を読む',()=>{stop();failure='';done('')});
    button(state().scene==='S4'?'そのまま降りる':'乗車券に戻る',leave);
    const timer=setTimeout(()=>controller.abort(),22000);
    let text='';
    try{
      const result=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
        credentials:'omit',cache:'no-store',signal:controller.signal,body:JSON.stringify({
          kind,memories:journey.memories,misses,hints,release:kind==='letter'?release:'',
          word:kind==='letter'?journey.secret:''})});
      if(pending!==controller)return;
      const body=await result.json();
      if(pending!==controller)return;
      if(result.ok&&typeof body.text==='string'&&body.text.length<=400)text=body.text.trim();
      else failure=result.status===429?'AIの利用上限に達しました。':body.error==='format'?'AIの返答が形式に合いませんでした。':body.error==='timeout'?'AIの応答が間に合いませんでした。':'AIの返答を受け取れませんでした。';
    }catch{if(pending===controller)failure='通信が途切れました。'}
    finally{clearTimeout(timer)}
    if(pending===controller){pending=undefined;done(text)}
  }
  function puzzle(){
    const verse=poem!;
    page('2026年13月1日　／　記憶の終着駅','消えた駅名を探して');
    note(verse.lines.join('\n'),'ep-verse');
    note('三つの行の先頭を、上から順に読んで。どの言葉が隠れている？');
    const i=words.findIndex(w=>w===verse.answer);
    const options=[verse.answer,words[(i+2)%6],words[(i+5)%6]].sort();
    for(const word of options){
      const b=button(word,()=>{
        if(word!==verse.answer){b.disabled=true;status.textContent='一文字目は「'+verse.lines[0][0]+'」。もう一度、縦に読んでみて。';return}
        journey.secret=verse.answer;keep(journey);finalQuestion();
      });
    }
    button('謎を飛ばす',finalQuestion);
    foot.textContent=aiPoem?'ユキの折句 · AI作成':failure+'ユキの折句 · 端末版';
  }
  function lastStop(){
    if(poem){puzzle();return}
    failure='';
    page('臨時停車　／　2026.13.01','13月駅');
    note('路線図にない駅で、列車が一度だけ止まった。');
    note(journey.memories.length?'「きみが預けた言葉、ここまで運んできたよ」':
      journey.talks>=2?'「たくさんおしゃべりしたね。お礼に、もう一駅だけ」':'「12駅をヒントなしで通り抜けたきみに、もう一つだけ謎を出すよ」');
    memory();
    button(enabled()?'ユキに詩を頼む':'詩の切符を読む',()=>void ask('poem',text=>{
      const parsed=readPoem(text);aiPoem=!!parsed;
      poem=parsed??fallbackPoem(state().route.misses+journey.talks+journey.memories.length);puzzle();
    }),true);
    button('先へ進む',finalQuestion);
    if(enabled())foot.textContent='詩を頼むと、預けた言葉・誤答数・駅別ヒント数をAdaptionへ送ります。';
  }
  function localLetter(){
    const r=state().route;
    const i=r.hints.indexOf(Math.max(...r.hints));
    const fact=r.hints[i]?'「'+STATIONS[i].name+'」で、ぼくの声を聞いてくれたね。':'12駅、ヒントの出番がなかったね。ぼく、少しだけ寂しかったよ。';
    const first=journey.memories[0];
    return (release?'置いていきたいものは、ぼくがこの列車で預かるよ。\n\n':'')+
      fact+(first?' '+first.place+'で預かった「'+first.words+'」、今も覚えてるよ。':'')+
      (journey.secret?' 13月駅の印も、忘れずにね。':'')+'\n\n海の向こうが明るくなってきた。ここからは、きみの足で。いってらっしゃい。';
  }
  function showLetter(){
    page('元日駅　／　2027.01.01',journey.secret?'13月を旅したきみへ':'最後の乗客へ');
    note(letter,'ep-letter');note('年越し終電　車掌 ユキ','ep-sign');
    button(state().scene==='S4'?'元日駅のホームへ →':'乗車券に戻る',leave,true);
    foot.textContent=(aiLetter?'AIからの手紙':failure+'端末版の手紙')+' · このページを再読み込みすると手紙は消えます。';
  }
  function finalQuestion(){
    page('2026.12.32　／　最後の問い','2026年に、何を置いていく？');
    if(journey.secret)note('13月駅　通過印'+('　「'+journey.secret+'」'),'ep-stamp');
    note('「答えはきみが決めていいよ。何も置いていかなくても、扉は開いているからね」');
    memory();
    const input=document.createElement('textarea');input.maxLength=140;input.rows=3;
    input.setAttribute('aria-label','2026年に置いていくもの');input.placeholder='例　失敗するのが怖くて、迷っていた時間';input.value=release;
    input.oninput=()=>{release=input.value};story.append(input);
    failure='';
    const write=(text:string)=>{aiLetter=!!text;letter=text||localLetter();release='';showLetter()};
    button(enabled()?'ユキに送って手紙を受け取る':'端末で手紙を読む',()=>{
      release=input.value.trim();void ask('letter',write);
    },true);
    if(enabled())button('送らずに手紙を読む',()=>{release='';write('')});
    button(state().scene==='S4'?'そのまま降りる':'乗車券に戻る',()=>{release='';leave()});
    foot.textContent=enabled()?'空欄でも大丈夫。送ると回答・預けた言葉・旅の記録と隠し駅の結果をAdaptionへ送信します。個人情報は書かないでね。':'AIはオフです。外部に送信せず、この端末で手紙を作ります。';
  }
  function open(){
    if(letter)showLetter();
    else if(unlocked()&&!journey.secret)lastStop();
    else finalQuestion();
  }
  return {journey,reset,open,unlocked,hasLetter:()=>!!letter};
}

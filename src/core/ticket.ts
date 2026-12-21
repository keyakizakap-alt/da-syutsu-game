import type {Station,Edition} from './months.js';

const reasons = [
  'disabled','text','setup','counter','limit','auth','model','request','busy',
  'upstream','timeout','empty','format','network','unavailable','invalid','server'
] as const;
export type Reason = typeof reasons[number];
export function knownReason(x:unknown): x is Reason {
  return reasons.some(reason => reason === x);
}


// No model-authored prose is rendered. Only these bounded puzzle parameters survive.
export type Ticket={kind:'weekday'|'date'|'remaining'|'clock'; day:number; step:number};
export function ticketFrom(value:unknown):Ticket|undefined {
  if (!value || typeof value!=='object') return;
  const {kind,day,step}=value as Partial<Ticket>;
  if(kind!=='weekday' && kind!=='date' && kind!=='remaining' && kind!=='clock') return;
  if(typeof day!=='number'||!Number.isInteger(day)||day<1||day>19||
     typeof step!=='number'||!Number.isInteger(step)||step<1||step>9) return;
  return {kind,day,step};
}

export function makeStation(base:Station,t:Ticket,mode:Edition):Station {
  const {month,name}=base;
  const {kind,day,step}=t;
  const end=new Date(Date.UTC(2026,month,0)).getUTCDate();
  const weekdays='日月火水木金土';
  const weekday=new Date(Date.UTC(2026,month-1,day)).getUTCDay();
  let clue:string,question:string,first:string,second:string,value:number,explain:string;
  let label=(n:number)=>n+'日';
  const event=['初詣','雪まつり','野球観戦','気象台見学','連休','サッカー観戦','決勝観戦','甲子園応援','開会記念','閉会記念','物産展','年越し'][month-1];
  const start=month+'月'+day+'日';
  const last=day+step;
  const span=end-last+1;
  if(kind==='weekday'){
    const arrival=weekdays[(weekday+step)%7];
    clue=event+'列車は'+month+'月'+last+'日（'+arrival+'曜日）に到着する。出発はその'+step+'日前。';
    question=event+'列車が出発する'+start+'は何曜日？';
    value=weekday;
    label=n=>weekdays[(n+7)%7]+'曜日';
    first='到着した曜日を起点に、逆にたどってね。';
    second=step>=7?'7日前は同じ曜日。そこからあと'+(step-7)+'日戻ろう。':'到着の前日は'+label(weekday+step-1)+'。ここまでで1日戻ったよ。';
    explain=arrival+'曜日から'+step+'日戻ると'+label(value)+'。出発日は'+start+'だよ。';
  }else if(kind==='date'){
    const firstDay=Math.min(day,end-2*step);
    clue=event+'列車は'+month+'月'+firstDay+'日から、1日おきに1本走る。運行の翌日は必ずお休み。';
    question=month+'月'+firstDay+'日を初回とすると、'+(step+1)+'回目の運行日は'+month+'月何日？';
    value=firstDay+2*step;
    first='カレンダーに1日飛ばしで丸を付けてみよう。';
    second='初日から数えて、2日ずつ進むのは'+step+'回だよ。';
    explain=firstDay+'＋2×'+step+'＝'+value+'。運行日の間には必ず1日空くよ。';
  }else if(kind==='remaining'){
    clue=event+'列車は'+month+'月'+last+'日から'+end+'日まで毎日、午前と午後に1便ずつ走る。';
    question='初日と月末を含めて、'+event+'列車は全部で何便走る？';
    value=span*2;
    label=n=>n+'便';
    first='まず運行する日数を数えよう。初日も含めてね。';
    second=end+'－'+last+'＋1＝'+span+'日。午前と午後の両方を数えよう。';
    explain=span+'日間、毎日2便ずつだから、'+span+'×2＝'+value+'便だよ。';
  }else{
    clue=event+'列車は23時'+(60-day)+'分発。途中駅まで'+day+'分走り、そこで'+step+'分停車する。';
    question=event+'列車が途中駅を再出発するのは、翌日の午前0時何分？';
    value=step;
    label=n=>n+'分';
    first='到着と再出発は別の時刻。まず到着時刻を出そう。';
    second='23時'+(60-day)+'分の'+day+'分後は午前0時。停車時間を加えよう。';
    explain='午前0時ちょうどに到着し、'+step+'分停車するので、再出発は午前0時'+step+'分。';
  }
  const answer=label(value);
  const offsets=kind==='date' && value>end-2 ? [0,-1,-2,-3] : [0,1,-1,2];
  const options=offsets.slice(0,mode==='guide'?2:4).map(n=>label(value+n));
  const position=(month+day+step)%options.length;
  const choices=options.slice(position).concat(options.slice(0,position));
  return {month,name,date:'2026.'+String(month).padStart(2,'0')+'.'+String(kind==='date'?value-2*step:kind==='remaining'?last:day).padStart(2,'0'),
    kind:'choice',clue,question,choices,answer,hints:[first,second,answer+'だよ。'],solved:explain};
}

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
  if(kind==='weekday'){
    clue=month+'月'+day+'日は'+weekdays[weekday]+'曜日。列車は毎日、同じ時刻に発車する。';
    question=month+'月'+day+'日から'+step+'日後の列車は、何曜日に発車する？';
    value=weekday+step;
    label=n=>weekdays[(n+7)%7]+'曜日';
    first='曜日は7日で一周するよ。';
    second='翌日の'+label(weekday+1)+'を1日目に数えよう。';
    explain=month+'月'+(day+step)+'日は'+label(value)+'。';
  }else if(kind==='date'){
    clue='この列車は'+month+'月'+day+'日から、毎日1本ずつ運行する。';
    question=month+'月'+day+'日の列車を1本目と数えると、'+(step+1)+'本目の列車が走るのは'+month+'月何日？';
    value=day+step;
    first='最初の日も運行本数に含むよ。';
    second='日付に足すのは本数より1小さい数だよ。';
    explain=day+'＋'+step+'＝'+value+'。始発から'+step+'日後だよ。';
  }else if(kind==='remaining'){
    clue=month+'月は'+end+'日まで。運休明けの'+(day+step)+'日から、月末まで毎日1便が走る。';
    question=month+'月'+(day+step)+'日の運転再開から月末まで、再開日を含めて列車は全部で何便走る？';
    value=end-day-step+1;
    label=n=>n+'便';
    first='運休していた日数を考えよう。';
    second='月の日数から再開前の'+(day+step-1)+'日を引くよ。';
    explain=end+'－'+(day+step-1)+'＝'+value+'。再開日も数えるよ。';
  }else{
    const minute=60-day;
    const ride=day+step;
    clue='夜行列車は23時'+minute+'分発。次の駅まで'+ride+'分。';
    question='夜行列車が次の駅に着くのは、翌日の午前0時何分？';
    value=step;
    label=n=>n+'分';
    first='日付が変わるまでの時間を求めてみて。';
    second='0時までの'+day+'分を乗車時間から引こう。';
    explain=ride+'－'+day+'＝'+step+'。到着は翌日0時'+step+'分。';
  }
  const answer=label(value);
  const options=[0,1,-1,2].slice(0,mode==='guide'?2:4).map(n=>label(value+n));
  const position=(month+day+step)%options.length;
  const choices=options.slice(position).concat(options.slice(0,position));
  return {month,name,date:'2026.'+String(month).padStart(2,'0')+'.'+String(day).padStart(2,'0'),
    kind:'choice',clue,question,choices,answer,hints:[first,second,answer+'だよ。'],solved:explain};
}

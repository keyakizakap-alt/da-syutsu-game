import type {Station,Edition} from './months.js';

export const reasons = {
  disabled:'AI設定オフ', text:'文字版', setup:'AIの設定不足', counter:'回数の確認失敗',
  limit:'利用上限', auth:'AI認証・権限', model:'モデル・接続先', request:'AIの入力エラー',
  busy:'AIの利用制限', upstream:'AI接続エラー', timeout:'応答時間超過', empty:'AIの回答なし',
  format:'AIの回答形式', network:'通信エラー', unavailable:'出題APIなし', invalid:'送信内容エラー',
  server:'出題サーバーエラー'
} as const;
export type Reason = keyof typeof reasons;
export function knownReason(x:unknown): x is Reason {
  return typeof x==='string' && Object.hasOwn(reasons,x);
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
    question=step+'日後の発車は何曜日？';
    value=weekday+step;
    label=n=>weekdays[(n+7)%7]+'曜日';
    first='曜日は7日で一周するよ。';
    second='翌日の'+label(weekday+1)+'を1日目に数えよう。';
    explain=month+'月'+(day+step)+'日は'+label(value)+'。';
  }else if(kind==='date'){
    clue='始発は'+month+'月'+day+'日。同じ列車が毎日1本だけ走る。';
    question='始発を1本目とすると、'+(step+1)+'本目は何日？';
    value=day+step;
    first='最初の日も運行本数に含むよ。';
    second='日付に足すのは本数より1小さい数だよ。';
    explain=day+'＋'+step+'＝'+value+'。始発から'+step+'日後だよ。';
  }else if(kind==='remaining'){
    clue=month+'月は'+end+'日まで。運休明けの'+(day+step)+'日から、月末まで毎日1便が走る。';
    question='運転再開の日を含め、今月はあと何便？';
    value=end-day-step+1;
    label=n=>n+'便';
    first='運休していた日数を考えよう。';
    second='月の日数から再開前の'+(day+step-1)+'日を引くよ。';
    explain=end+'－'+(day+step-1)+'＝'+value+'。再開日も数えるよ。';
  }else{
    const minute=60-day;
    const ride=day+step;
    clue='夜行列車は23時'+minute+'分発。次の駅まで'+ride+'分。';
    question='翌日0時何分に着く？';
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

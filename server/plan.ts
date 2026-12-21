import {ticketFrom} from '../src/core/ticket.js';
import type {Edition} from '../src/core/months.js';

export const instruction = '年越し終電の出題係。2026年の指定月の切符問題を1問作る。直前の誤答missesやヒントhintsが2以上ならguide、正確で速い時はcipher、それ以外はclassic。秒数secondsの0は不明。guideではstepを1〜3にしてclockかdateを優先。cipherではweekdayかremainingを優先。問題の種類kindはweekday（到着曜日から出発曜日を逆算）、date（隔日運行）、remaining（月末までの午前・午後の合計便数）、clock（夜行列車の再出発時刻）から月に応じて変える。起点dayは1〜19、進める数stepは1〜9の整数を難易度に合わせて作成。採点はゲームが行う。JSONだけを返す。例 {"mode":"classic","kind":"weekday","day":12,"step":5}';

function modeOf(value:unknown):Edition|undefined{
  if(typeof value!=='string')return;
  const s=value.normalize('NFKC').trim().toLowerCase();
  const match=s.match(/^(?:(?:mode|answer|回答|答え|出題形式|モード)\s*(?:は|:|=)\s*)?["'「*\x60]*(guide|classic|cipher|二択|通常|時事|暗号|推理)["'」*\x60]*(?:です)?[。.!]?$/);
  switch(match?.[1]){
    case 'guide':case '二択':return 'guide';
    case 'classic':case '通常':case '時事':return 'classic';
    case 'cipher':case '暗号':case '推理':return 'cipher';
  }
}
export function parsePlan(raw:string){
  if(raw.length>1500)return;
  const s=raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1');
  let data:unknown;
  try{data=JSON.parse(s)}catch{data=s}
  const obj=data && typeof data==='object' && !Array.isArray(data)?data as Record<string,unknown>:null;
  const mode=modeOf(obj?obj.mode??obj.answer??obj.completion:data);
  if(!mode)return;
  const ticket=ticketFrom(obj?.ticket??obj);
  return ticket?{mode,ticket}:{mode};
}

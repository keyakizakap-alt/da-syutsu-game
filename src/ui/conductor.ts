import {ticketFrom,knownReason,type Reason} from '../core/ticket.ts';
import {edition, type RouteState} from '../core/months.ts';
import {postJson} from './net.ts';

export function welcome(r:RouteState) {
  if(r.view<r.cleared) return celebration(r);
  if(r.plan?.index===r.view && r.plan.ticket) return '切符の日付と掲示を見比べて。迷ったらぼくを押してね。';
  const lines = [
    'この列車、同じ夜をずっと回ってるんだ。まずは暦を一つ進めよう。',
    '窓の霜に、金、銀、銅の丸が浮かんできたよ。',
    'ラジオが入った！ 決勝のスコア、聞こえた？',
    '雪だったはずなのに、羽に桜がついてる。向こうの温度計を見て。',
    '連休かあ。ぼくの交代要員、まだ来ないんだ。',
    '車内が急ににぎやかだ。世界中の応援団が乗ってきたよ。',
    '波が紙に刷った絵になった！ 笛が鳴るまで、あと少し。',
    '聞こえる？ 球場のサイレンが、鐘の音に変わっていくよ。',
    'この切符、年号のところだけかすれてる。昔の大会をたどろう。',
    '水平線が光った。もう少しだけ、ぼくと一緒に走って。',
    '忘れ物の傘がずらり。ぼくの赤い輪っか、見つかるかな。',
    '最後の停車だよ。氷の上の二人、覚えてる？'
  ];
  return lines[r.view];
}
export function celebration(r:RouteState) {
  if(r.cleared===12) return '12枚の印がそろった！ 車内に戻って、切符と扉の錠を見比べよう。';
  return ({3:'見て、雪が桜に変わった！',6:'半分だよ。波の輪郭が版画みたいだ。',9:'夜が明けてきた。あのホームが終点だよ。'} as Record<number,string>)[r.cleared]
    ?? (r.hints[r.view] ? '一緒に解けたね。次は'+(r.cleared+1)+'月だよ。' : '正解！ '+r.cleared+'枚目の印、きれいに押せたよ。');
}
export async function selectPlan(r:RouteState, seconds:number, online:boolean,off:Reason='disabled'):Promise<NonNullable<RouteState['plan']>> {
  const index=r.cleared;
  const misses=Math.min(99,Math.max(0,r.misses-(r.missesAtEntry??0)));
  const hints=r.hints[index-1];
  const data={month:index+1,misses,hints,total:Math.min(99,r.misses),seconds};
  const result=online ? await postJson('/api/route',data,15000) as Record<string,unknown>|null : null;
  if(result?.source==='ai' && edition(result.mode)) {
    const ticket=ticketFrom(result.ticket);
    return {index,mode:result.mode,ai:true,...(ticket?{ticket}:{})};
  }
  const mode: 'guide'|'classic'|'cipher' = misses>=2||hints>=2 ? 'guide' :
    !misses&&!hints&&seconds>0&&seconds<=15&&index%3===0 ? 'cipher' : 'classic';
  return {index,mode,ai:false,reason:!online?off:knownReason(result?.reason)?result.reason:result?'format':'network'};
}

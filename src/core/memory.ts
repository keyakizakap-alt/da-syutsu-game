export type Keepsake={place:string;words:string};
export type Journey={memories:Keepsake[];talks:number;secret:string};
export const canVisit=(j:Journey,hints:number[])=>j.memories.length>0||j.talks>=2||(hints.length===12&&hints.every(n=>n===0));
export const words=['あした','ひかり','きおく','つばさ','みらい','よあけ'] as const;
export function readPoem(raw:string){
  const lines=raw.trim().split(/\n/).map(s=>s.trim()).filter(Boolean);
  if(lines.length!==3||lines.some(l=>l.length<3||l.length>44||/[<>]|https?:|www\./i.test(l)))return;
  const answer=lines.map(l=>l[0]).join('');
  if(!words.some(w=>w===answer))return;
  return {lines,answer};
}
export function fallbackPoem(index:number){
  const verses=[
    'あの夜の切符を握って\nしずかな海の向こうへ\nたった一歩、踏み出そう',
    'ひとりぶんの足あとに\nかさなる小さな鳥の跡\nりん、と発車のベルが鳴る',
    'きみが座った窓ぎわに\nおいていった言葉がひとつ\nくもりガラスに浮かんだよ',
    'つめたい風を切って\nばら色の空の向こうへ\nさあ、ぼくと飛ぼう',
    'みぞれが夜をほどいて\nらんぷの灯が消えるころ\nいちばん列車が走り出す',
    'よるの終点に着いたら\nあかい光が海に差し\nけさの風が頬に触れた'
  ];
  return readPoem(verses[index%verses.length])!;
}
export function loadJourney():Journey{
  try{
    const j=JSON.parse(sessionStorage.getItem('lastTrain.journey')??'null');
    if(j && Number.isSafeInteger(j.talks)&&j.talks>=0&&(j.secret===''||words.includes(j.secret))&&Array.isArray(j.memories)&&j.memories.length<=3&&
      j.memories.every((m:Keepsake)=>m&&typeof m.place==='string'&&m.place.length<=24&&typeof m.words==='string'&&m.words.length<=80))
      return {talks:j.talks,secret:j.secret,memories:j.memories.map((m:Keepsake)=>({place:m.place,words:m.words}))};
  }catch{/* 保存できない環境でも同じ画面で続けられる */}
  return {memories:[],talks:0,secret:''};
}
export function keep(j:Journey){
  try{sessionStorage.setItem('lastTrain.journey',JSON.stringify(j))}catch{/* メモリ内で継続 */}
}

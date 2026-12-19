import {makeStation,type Ticket,type Reason} from './ticket.ts';
/**
 * 2026年 12か月の駅（改訂 v1.3）。
 * 年越し2026号は、1月から12月までの「その月の出来事」の駅を順に通る。
 * 各駅の謎を解くと次の月へ進み、12月を越えたら扉の錠（0000）に挑める。
 *
 * 題材は 2026-12-15 に公式発表・報道で確かめた出来事だけを使う（出典は docs/SPEC_CHANGES.md）。
 * 災害や事件など、つらい出来事は題材にしない。人物の写真・似顔絵・ロゴは使わない。
 */

export type AnswerKind = 'choice' | 'number';

export interface Station {
  /** 1〜12 */
  month: number;
  /** 駅名 */
  name: string;
  /** 日付の札（例：2026.02.06–02.22） */
  date: string;
  /** 手がかり（駅の掲示） */
  clue: string;
  /** 問い */
  question: string;
  kind: AnswerKind;
  /** 選択肢（kind が choice のとき） */
  choices?: readonly string[];
  /** 正解（選択肢の文字か、半角数字） */
  answer: string;
  /** 数字の単位（kind が number のとき。例：個） */
  unit?: string;
  /** 3段のヒント。3段目は答え */
  hints: readonly [string, string, string];
  /** よくある外し方への一言 */
  wrongs?: Readonly<Record<string, string>>;
  /** 正解したときの一言（豆知識） */
  solved: string;
}

export const STATIONS: readonly Station[] = [
  {
    month: 1,
    name: '丙午駅',
    date: '2026.01.01（木）',
    clue: '2025年は乙巳（きのとみ）。干支は、十干と十二支が1年に1つずつ進む。今年は、その次。',
    question: '2026年の干支は？',
    kind: 'choice',
    choices: ['甲辰', '乙巳', '丙午', '丁未'],
    answer: '丙午',
    hints: ['十干も十二支も、1年に1つずつ進むよ。', '乙の次は丙、巳の次は午。', '丙午（ひのえうま）だよ。'],
    wrongs: { 乙巳: 'それは去年、2025年の干支。1つ進めよう。', 甲辰: 'それは2年前、2024年の干支。' },
    solved: '丙午――60年に一度の、火の馬の年。前回は1966年。',
  },
  {
    month: 2,
    name: '雪と氷の駅',
    date: '2026.02.06–02.22',
    clue: 'ミラノ・コルティナ冬季五輪。日本のメダルは、金5・銀7・銅12。',
    question: '日本のメダルは、全部で何個？',
    kind: 'number',
    answer: '24',
    unit: '個',
    hints: ['金・銀・銅を足そう。', '5＋7＋12。', '24個だよ。'],
    wrongs: { '18': 'それは前回、北京大会の数。今回はもっと多い。' },
    solved: '24個は、冬季五輪で日本の最多。前回の北京は18個。',
  },
  {
    month: 3,
    name: '野球の駅',
    date: '2026.03.17',
    clue: 'WBCの決勝はマイアミで3対2。勝った国は、これが初めての優勝。',
    question: 'WBC 2026を制したのは？',
    kind: 'choice',
    choices: ['日本', 'アメリカ', 'ベネズエラ', 'ドミニカ共和国'],
    answer: 'ベネズエラ',
    hints: ['決勝の相手はアメリカ。', '南米の国だよ。', 'ベネズエラだよ。'],
    wrongs: {
      アメリカ: 'アメリカは決勝で2点。あと1点届かなかった。',
      日本: '日本は前回2023年の優勝国。今回は「初めての優勝」だよ。',
    },
    solved: 'ベネズエラが、アメリカに3対2で初優勝。',
  },
  {
    month: 4,
    name: '気象台の駅',
    date: '2026.04.17',
    clue: '夏日は25℃、真夏日は30℃、猛暑日は35℃。この春、40℃以上の日にも名前がついた。',
    question: '最高気温40℃以上の日の名前は？',
    kind: 'choice',
    choices: ['超猛暑日', '酷暑日', '炎暑日', '極暑日'],
    answer: '酷暑日',
    hints: ['アンケートで、いちばん票を集めた名前。', '日本気象協会が2022年から使っていた呼び方。', '酷暑日（こくしょび）だよ。'],
    wrongs: { 超猛暑日: '超猛暑日は、アンケートの2位。' },
    solved: '気象庁が「酷暑日」に決めた。アンケートの回答は約48万件。',
  },
  {
    month: 5,
    name: '連休の駅',
    date: '2026.05.02（土）',
    clue: '5月3日（日）は憲法記念日、4日はみどりの日、5日はこどもの日。3日が日曜なので、6日は振替休日。',
    question: '5月2日（土）から、何連休？',
    kind: 'number',
    answer: '5',
    unit: '連休',
    hints: ['休みの日を、カレンダーで数えよう。', '2日・3日・4日・5日・6日。', '5連休だよ。'],
    wrongs: { '4': '6日の振替休日を、忘れていないかな。' },
    solved: '土曜から水曜までの5連休。',
  },
  {
    month: 6,
    name: 'キックオフの駅',
    date: '2026.06.11',
    clue: 'サッカーW杯がアメリカ・カナダ・メキシコで開幕。出場は初めての48か国。4か国ずつのグループに分ける。',
    question: 'グループは、いくつ？',
    kind: 'number',
    answer: '12',
    unit: 'グループ',
    hints: ['48を4で割ろう。', '4×10は40、あと8。', '12グループだよ。'],
    wrongs: { '8': 'それは前回までの数。32か国を4つずつだった。' },
    solved: '12グループ、全104試合。前回までは32か国だった。',
  },
  {
    month: 7,
    name: '決勝の駅',
    date: '2026.07.19',
    clue: 'W杯の決勝は延長戦。106分のゴールで1対0。優勝は2010年以来、2度目。',
    question: '優勝した国は？',
    kind: 'choice',
    choices: ['アルゼンチン', 'スペイン', 'イングランド', 'フランス'],
    answer: 'スペイン',
    hints: ['決勝の相手はアルゼンチン。', '前回の優勝は、2010年の南アフリカ大会。', 'スペインだよ。'],
    wrongs: { アルゼンチン: 'アルゼンチンは前回2022年の優勝国。今回は決勝で惜しくも。' },
    solved: 'スペインがアルゼンチンに1対0。2度目の優勝。',
  },
  {
    month: 8,
    name: '甲子園の駅',
    date: '2026.08',
    clue: '夏の全国高校野球。2026年の大会の回数は、大晦日に鳴らす除夜の鐘の数と同じ。',
    question: '第何回？',
    kind: 'number',
    answer: '108',
    unit: '回',
    hints: ['除夜の鐘の数と同じ。', '百と、八。', '第108回だよ。'],
    solved: '第108回大会。除夜の鐘も108回。',
  },
  {
    month: 9,
    name: 'アジア大会の駅',
    date: '2026.09.19',
    clue: '愛知・名古屋でアジア競技大会が開幕。日本での開催は32年ぶり。',
    question: '前に日本で開かれたのは、西暦何年？',
    kind: 'number',
    answer: '1994',
    unit: '年',
    hints: ['2026から32を引こう。', '2026−32。', '1994年（広島大会）だよ。'],
    solved: '前回は1994年の広島大会。',
  },
  {
    month: 10,
    name: '閉会の駅',
    date: '2026.10.04',
    clue: 'アジア大会が閉会。日本の金メダルは過去最高。それまでの最多は78個で、今回はそれを5個上回った。',
    question: '日本の金メダルは何個？',
    kind: 'number',
    answer: '83',
    unit: '個',
    hints: ['78に5を足そう。', '78＋5。', '83個だよ。'],
    wrongs: { '78': 'それは、これまでの最多。今回は5個多い。' },
    solved: '金83個。それまでの最多78個は1966年――前の丙午の年だった。',
  },
  {
    month: 11,
    name: 'ヒット商品の駅',
    date: '2026.11',
    clue: '今年のヒット商品ベスト30（日経トレンディ）。1位は、傘やペットボトルにつけるシリコーンの輪。推し活の定番に。',
    question: '2026年ヒット商品の1位は？',
    kind: 'choice',
    choices: ['TikTok Shop', '目印チャーム', 'ボンボンドロップシール'],
    answer: '目印チャーム',
    hints: ['「目印」になるもの。', '傘の取り違えを防ぐ輪。', '目印チャームだよ。'],
    wrongs: {
      'TikTok Shop': 'TikTok Shop は2位。',
      ボンボンドロップシール: 'ボンボンドロップシールは3位。品薄が続いたシール。',
    },
    solved: '1位は目印チャーム。2位 TikTok Shop、3位 ボンボンドロップシール。',
  },
  {
    month: 12,
    name: '流行語の駅',
    date: '2026.12.01',
    clue: '新語・流行語大賞。年間大賞は、2月の駅で金メダルをとったフィギュアスケート・ペアの愛称。',
    question: '2026年の年間大賞は？',
    kind: 'choice',
    choices: ['酷暑日', 'りくりゅう', '言語化', 'ボンドロ'],
    answer: 'りくりゅう',
    hints: ['2月の駅を思い出して。', 'ペアの2人の名前から、1字ずつ。', 'りくりゅうだよ。'],
    wrongs: {
      酷暑日: '4月の駅の言葉。トップテンには入ったけれど、大賞ではない。',
      ボンドロ: 'トップテンには入った。でも大賞ではない。',
      言語化: 'トップテンには入った。でも大賞ではない。',
    },
    solved: '年間大賞は「りくりゅう」。三浦璃来さんと木原龍一さんのペア。',
  },
];

export const STATION_COUNT = STATIONS.length;

export const ROUTE_TEXT = {
  openFirst: '路線図に、1月から12月までの12の駅。年越し2026号は、2026年をもう一度走るらしい。',
  needStations: '扉の錠のまわりに、12の駅の印。まだ全部はそろっていない。',
  needStationsHint: '路線図を見て。1月の駅から順に、2026年をたどろう。',
  allCleared: '2026年をひと回りした。扉の錠が、かすかに光っている。',
  nextIs: (s: Station) => `次は、${s.month}月「${s.name}」。`,
  wrongDefault: 'ちがうみたい。手がかりをもう一度読もう。',
  numberEmpty: '数字を入れてから、決めよう。',
} as const;

export interface RouteState {
  plan?: { index:number; mode:Edition; ai:boolean; ticket?:Ticket; reason?:Reason };
  missesAtEntry?: number;
  /** 解いた駅の数（0〜12）。1月から順に解く */
  cleared: number;
  /** 画面に出している駅（0〜11）。解いた直後は、その駅のまま豆知識を見せる */
  view: number;
  /** 駅ごとのヒント段数 0〜3 */
  hints: number[];
  /** 駅の謎と錠で外した回数の合計 */
  misses: number;
  /** 燃料の残り（0〜100）。出来事のたびに増減し、そのつど0〜100に収める。古い記録には無い */
  fuel?: number;
  /** この周回を始めた時刻（最初の操作）。所要時間の表示だけに使う */
  startAt: number | null;
  /** 降車までの時間 */
  clearMs: number | null;
}

export function initialRoute(): RouteState {
  return { cleared: 0, view: 0, hints: Array(STATION_COUNT).fill(0), misses: 0, fuel: 100, startAt: null, clearMs: null };
}

/** v1.2 以前の、すでに錠に進んでいた記録を引き継ぐときに使う（12駅を通過した扱い） */
export function completedRoute(): RouteState {
  return { ...initialRoute(), cleared: STATION_COUNT, view: STATION_COUNT - 1 };
}

/**
 * 車内の灯り（0〜100）。誤答とヒントで減り、駅を通過するたびに少し戻る。
 * 保存はせず、既存の記録（誤答・ヒント・通過数）から毎回計算する。0でも進行は止まらない。
 */
export const FUEL_MISS = 8;
export const FUEL_HINT = 4;
export const FUEL_CLEAR = 3;

const clampFuel = (v: number) => Math.max(0, Math.min(100, v));

/** 燃料を増減する。上限・下限で止まるので、満タンのときの回復は余りとして貯まらない */
export const withFuel = (r: RouteState, delta: number): RouteState => ({ ...r, fuel: clampFuel(lampLevel(r) + delta) });

export function lampLevel(r: RouteState): number {
  // 古い記録（fuel なし）は、これまでの誤答・ヒント・通過数から概算する
  return r.fuel ?? clampFuel(100 - r.misses * FUEL_MISS - routeHints(r) * FUEL_HINT + r.cleared * FUEL_CLEAR);
}

export const lampState = (level: number): 'bright' | 'dim' | 'low' => (level >= 60 ? 'bright' : level >= 30 ? 'dim' : 'low');

/** 降車時の燃料の残りで、記念乗車券の華やかさが3段階に変わる */
export interface FuelRank {
  tier: 'gold' | 'silver' | 'plain';
  name: string;
  note: string;
}

export const FUEL_RANKS: readonly { min: number; rank: FuelRank }[] = [
  { min: 70, rank: { tier: 'gold', name: '金の記念乗車券', note: '燃料たっぷり。金箔と光をまとった特別な券。' } },
  { min: 30, rank: { tier: 'silver', name: '銀の記念乗車券', note: '燃料をやりくりして着いた。銀の縁どりの券。' } },
  { min: 0, rank: { tier: 'plain', name: '普通の記念乗車券', note: '燃料はわずか。それでも最後まで走りきった券。' } },
];

export function fuelRank(level: number): FuelRank {
  return (FUEL_RANKS.find((x) => level >= x.min) ?? FUEL_RANKS[FUEL_RANKS.length - 1]).rank;
}

export const allCleared = (r: RouteState) => r.cleared >= STATION_COUNT;

export const routeHints = (r: RouteState) => r.hints.reduce((a, b) => a + b, 0);

/** 入力を答えと比べる形にそろえる（数字は全角も受け、先頭の0は無視する） */
export function normalizeAnswer(st: Station, value: string): string {
  const v = value.trim();
  if (st.kind === 'choice') return v;
  const half = v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!/^[0-9]{1,4}$/.test(half)) return '';
  return String(Number(half));
}

export function isStationAnswer(st: Station, value: string): boolean {
  return normalizeAnswer(st, value) === st.answer;
}

/** 称号。ヒント（全部の謎の合計）と外した回数、かかった時間で決める */
export interface Title {
  name: string;
  note: string;
}

export function titleFor(totalHints: number, misses: number, ms: number | null): Title {
  const min = ms === null ? null : ms / 60000;
  if (totalHints === 0 && misses === 0 && min !== null && min <= 8) {
    return { name: '丙午の駿馬', note: 'ヒントなし・ミスなしで12の駅を駆け抜けた。60年に一度の速さ。' };
  }
  if (totalHints <= 3 && misses <= 3) return { name: '2026年の生き字引', note: '1年の出来事を、ほとんど覚えていた。' };
  if (totalHints <= 12) return { name: 'ゆく年の旅人', note: '小鳥と相談しながら、2026年を見送った。' };
  return { name: 'くる年の乗客', note: '寄り道も旅のうち。2027年へようこそ。' };
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`;
}

// 初駅は全員共通。モデルは問題の条件を作り、採点には関与しない。
export type Edition = 'guide' | 'classic' | 'cipher';
export function edition(x: unknown): x is Edition {
  return x === 'guide' || x === 'classic' || x === 'cipher';
}

type Cipher = [string,string,string,string,string];
const codes: Cipher[] = [
  ['金5・銀7・銅12。金は3点、銀は2点、銅は1点の切符に変わった。','切符の合計点は？','41','色ごとに枚数と点数を掛けよう。','15＋14＋12。'],
  ['決勝は3対2。勝者の得点を十の位、敗者を一の位に書いた札がある。裏には「逆順との差」。','表と、桁を逆にした数の差は？','9','表の数字は32。','32から23を引いて。'],
  ['25、30、35、40。ひとつ上の暑さへ進むたびに、前の気温との差だけ切符に穴を開ける。','25から40までで穴は何個？','15','進むのは3回だよ。','5個ずつ、3回。'],
  ['5月2日から6日まで、初日は1枚。毎日、前日の倍の乗車券が届いた。','5日間で届いた乗車券の合計は？','31','1、2、4…と増えるよ。','1＋2＋4＋8＋16。'],
  ['48か国を4か国ずつに分ける。各組でどの2か国も1度ずつ対戦する。','全組を合わせて何試合？','72','4チームなら3＋2＋1試合。','12組に6試合ずつだよ。'],
  ['決勝のゴールは106分。車内時計は23時10分のキックオフから、休憩を除いて進む。','106分後は午前0時何分？','56','午前0時まで50分だよ。','106−50を計算してね。'],
  ['除夜の鐘は108回。最初の鐘は23時51分00秒。そこから5秒おきに鳴る。','最後の鐘は0時の何秒前？','5','間隔は鐘の数より1少ないよ。','540秒から107×5秒を引こう。'],
  ['2026年から32年さかのぼると、前回の日本開催。年号の各桁が車両番号になった。','4つの車両番号を足すと？','23','先に前回の年を出そう。','1＋9＋9＋4。'],
  ['以前の最多は78個。今回はそれを5個上回った。金メダルを8個ずつ箱に詰める。','最後の満杯にならない箱には何個？','3','合計を8で割った余りだよ。','83個のうち80個は10箱に入るね。'],
  ['目印チャームは赤・白・青の3色。傘、鞄、水筒に、違う色を1つずつ付ける。','色の付け方は何通り？','6','傘が決まると、鞄の候補は2色。','3×2×1。'],
  ['2月の氷の上で出会った二人。切符には「り・く・り・ゅ・う」。同じ文字の位置を左から1番として探して。','重なる文字の位置を左から並べた2桁は？','13','「り」を探してみて。','1番目と3番目だよ。']
];

export function atStation(r: RouteState): Station {
  const s = STATIONS[r.view];
  if (!r.view || r.plan?.index !== r.view) return s;
  if (r.plan.ai && r.plan.ticket) return makeStation(s,r.plan.ticket,r.plan.mode);
  if (r.plan.mode === 'guide') {
    const options = s.choices
      ? s.choices.filter(c => c === s.answer || c === s.choices?.find(x => x !== s.answer))
      : [s.answer, String(Number(s.answer) + (s.month % 2 ? 1 : -1))].sort();
    return {...s, kind:'choice', choices:options, clue:s.clue + '　' + s.hints[0],
      hints:[s.hints[1], '二つのうち、掲示に合うのはどっちかな？', s.hints[2]]};
  }
  if (r.plan.mode !== 'cipher') return s;
  const [clue,question,answer,first,second] = codes[r.view-1];
  return {month:s.month,name:s.name,date:s.date,clue,question,answer,kind:'number',
    hints:[first,second,'答えは「'+answer+'」だよ。'],solved:'暗号「'+answer+'」を確認。'+s.solved};
}

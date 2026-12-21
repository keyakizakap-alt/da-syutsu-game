import {makeStation,type Ticket,type Reason} from './ticket.js';
/**
 * 2026年 12か月の駅（改訂 v2）。
 * 年越し2026号は、1月から12月までの「その月の出来事」の駅を順に通る。
 * 各駅の謎を解くと次の月へ進み、12月を越えたら扉の錠（0000）に挑める。
 *
 * 各駅の展示や乗客数は謎解き用の架空の設定。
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
  {"month": 1, "wrongs":{"20":"2はもう1つあるよ。2つとも消してみて。","60":"数字は左から読むよ。順番を逆にしないでね。","26":"消すのは最初の2と、もう1つの2だよ。"}, "name": "新春の駅", "date": "2026.01.01（木）", "clue": "元日の切符に「2026」とある。車掌のユキは、同じ数字を2回押すと、その2つの印が消えるスタンプを使った。", "question": "「2026」から同じ数字を2つ消すと、左からどの順に数字が残る？", "answer": "06", "hints": ["同じ数字を探して。隣同士でなくても消せるよ。", "1文字目と3文字目は、どちらも「2」だね。", "答えは06だよ。"], "solved": "2を両方消すと、2文字目の0と4文字目の6がこの順で残る。", "kind": "choice", "choices": ["06", "20", "26", "60"]},
  {"month": 2, "name": "雪と氷の駅", "date": "2026.02.06–02.22", "clue": "冬季五輪の記念列車に、金色の旗が5本、銀色の旗が7本ある。ユキは銅色の旗も加えて、全部で24本飾った。", "question": "ユキが飾った銅色の旗は何本？", "answer": "12", "hints": ["まず、金色と銀色の旗をひとまとめにしよう。", "24本から、金色と銀色の合計12本を引いてみて。", "答えは12本だよ。"], "solved": "金と銀は5＋7＝12本。残りの24－12＝12本が銅色の旗だ。", "kind": "number", "unit": "本"},
  {"month": 3, "name": "野球の駅", "date": "2026.03.17（現地）", "clue": "野球の決勝を聞けるラジオは3台。赤は青より右、白は赤より右に並んでいる。", "question": "左から2番目にあるラジオは何色？", "answer": "赤", "hints": ["「右にある」を矢印に置き換えてみよう。", "青の右に赤、その右に白を置いてみて。", "答えは赤だよ。"], "solved": "左から青、赤、白。両側に別のラジオがあるのは赤だけ。", "kind": "choice", "choices": ["白", "青", "赤"]},
  {"month": 4, "name": "気象台の駅", "date": "2026.04.17", "clue": "気象台の表示板には、最高気温が30℃以上の日だけ印が付く。月曜から順に29℃、30℃、32℃、28℃だった。", "question": "月曜から木曜までに、表示板に印が付いた日は何日ある？", "answer": "2", "hints": ["「以上」には境目の気温も含まれるよ。", "30℃と32℃の日に印を付けてみて。", "答えは2日だよ。"], "solved": "月曜と木曜は30℃未満。火曜と水曜の2日だけが条件を満たす。", "kind": "number", "unit": "日"},
  {"month": 5, "name": "連休の駅", "date": "2026.05.02（土）", "clue": "連休の臨時列車は5月2日から6日まで、1日おきに走る。最初の運行日は5月2日。", "question": "ユキが3回目に臨時列車に乗れるのは5月何日？", "answer": "6日", "hints": ["走る日の次の日は、列車がお休みだよ。", "2日が1回目、4日が2回目。次も2日進めよう。", "答えは6日だよ。"], "solved": "2日、4日、6日の順に走る。3回目は5月6日。", "kind": "choice", "choices": ["3日", "4日", "6日", "5日"]},
  {"month": 6, "name": "キックオフの駅", "date": "2026.06.11（現地）", "clue": "サッカーの応援列車には48人が乗る。1つの座席区画には6人まで座れる。", "question": "48人全員が座るには、座席の区画が最低いくつ必要？", "answer": "8", "hints": ["6人ずつのまとまりを作ろう。", "6人ずつ7区画だと42人。残るのは何人かな。", "答えは8区画だよ。"], "solved": "48÷6＝8。8区画なら空席なしで全員が座れる。", "kind": "number", "unit": "区画"},
  {"month": 7, "name": "決勝の駅", "date": "2026.07.19（現地）", "clue": "決勝戦の観戦券には「左から、星・月・丸・星・月・丸…」と同じ順に印が続く。", "question": "観戦券の左から8番目の印はどの形？", "answer": "月", "hints": ["印は何個でひとまとまりかな。", "6番目で2組が終わる。7番目からもう一度、星だよ。", "答えは月だよ。"], "solved": "8＝3×2＋2。3組目の2番目は月。", "kind": "choice", "choices": ["星", "月", "丸"]},
  {"month": 8, "name": "甲子園の駅", "date": "2026.08", "clue": "甲子園の応援席で、ユキの左には4人、右には6人が座っている。全員が横一列に並び、空席はない。", "question": "ユキのいる列に座っているのは、ユキを含めて全部で何人？", "answer": "11", "hints": ["左右の人を数えただけでは、まだ誰かが抜けているよ。", "左4人、中央のユキ1人、右6人に分けよう。", "答えは11人だよ。"], "solved": "4＋1＋6＝11。ユキ自身の席も1人分だ。", "kind": "number", "unit": "人"},
  {"month": 9, "name": "アジア大会の駅", "date": "2026.09.19", "clue": "アジア大会の記念展示に、1960年代、1990年代、2020年代の切符が1枚ずつある。真ん中の年代の切符には「末尾は4」とある。", "question": "3枚を古い順に並べたとき、中央の切符の発行年は西暦何年？", "answer": "1994年", "hints": ["まず、3つの年代の真ん中を選ぼう。", "1990年から1999年の間で、最後の数字が4の年を探して。", "答えは1994年だよ。"], "solved": "中央は1990年代。その中で一の位が4なのは1994年だけ。", "kind": "choice", "choices": ["1964年", "1994年", "2004年", "2024年"]},
  {"month": 10, "name": "閉会の駅", "date": "2026.10.04", "clue": "愛知・名古屋アジア大会の閉会を祝う車内展示で、ユキは金色のバッジを1列に8個ずつ、3列に並べた。さらに中央の台に1個飾った。", "question": "ユキが展示した金色のバッジは全部で何個？", "answer": "25", "hints": ["同じ数が並ぶ列と、中央の台を分けよう。", "8個の列が3つ。その合計に、台の1個を加えてね。", "答えは25個だよ。"], "solved": "8×3＋1＝25。3列の24個と、中央の1個を合わせた数だ。", "kind": "number", "unit": "個"},
  {"month": 11, "name": "ヒット商品の駅", "date": "2026.11", "clue": "忘れ物は傘、鞄、水筒の3つ。星、月、花のチャームが1つずつ付いている。鞄は花で、傘には星が付いていない。", "question": "水筒に付いているチャームはどの形？", "answer": "星", "hints": ["先に持ち主が決まっている花を除こう。", "残った星と月のうち、傘に付けられるのは月だけだよ。", "答えは星だよ。"], "solved": "鞄が花、傘が月。残る星が水筒の目印だ。", "kind": "choice", "choices": ["月", "花", "星"]},
  {"month": 12, "name": "流行語の駅", "date": "2026.12.01", "clue": "車内放送で聞いた「りくりゅう」を、ユキは「り・く・り・ゅ・う」の5枚の札に分けた。小さい「ゅ」も1枚として扱う。", "question": "左から3枚目と右から2枚目の札を、この順につなぐと何になる？", "answer": "りゅ", "hints": ["右から数えるときは、最後の「う」が1枚目だよ。", "左から3枚目は「り」。右端から1つ左の札を続けよう。", "答えはりゅだよ。"], "solved": "左から3枚目は「り」、右から2枚目は「ゅ」。札の文字をそのまま並べると「りゅ」。", "kind": "choice", "choices": ["りう", "りゅ", "くり", "うり"]}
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

const codes: Omit<Station,'month'|'name'|'date'>[] = [
  {"clue": "ユキは金・銀・銅の順に旗を1本ずつ並べ、この並びを繰り返した。先頭は金色。", "question": "左から20本並べたとき、銀色の旗は何本ある？", "answer": "7", "hints": ["金・銀・銅を1組にしよう。", "18本で6組。残り2本の中に銀色はあるかな。", "答えは7本だよ。"], "solved": "6組に銀が6本。最後の金・銀でさらに1本増え、合計7本。", "kind": "number", "unit": "本"},
  {"clue": "野球場の入場券は大人1枚でスタンプ3個、子ども1枚で1個。入場券は合計6枚で、スタンプは合計14個。", "question": "大人の入場券は6枚のうち何枚？", "answer": "4", "hints": ["全員が子どもなら、スタンプは6個だね。", "大人に1人替えると2個増える。あと8個増やすには？", "答えは4枚だよ。"], "solved": "全員子どもとしたときの差は14－6＝8個。8÷2＝4枚が大人用。", "kind": "number", "unit": "枚"},
  {"clue": "気象台が朝、昼、夕方に測った気温の平均は26℃。朝は21℃、夕方は25℃だった。", "question": "気象台が昼に測った気温は何℃？", "answer": "32", "hints": ["平均に測った回数を掛けると合計になるよ。", "3回分の78から、朝の21と夕方の25を引こう。", "答えは32℃だよ。"], "solved": "26×3－21－25＝32。昼は32℃だった。", "kind": "number", "unit": "℃"},
  {"clue": "5月2日を初日として、赤い列車は2日ごと、白い列車は3日ごとに運行する。どちらも5月末まで走る。", "question": "5月2日の次に、赤と白の両方が走るのは5月何日？", "answer": "8", "hints": ["列車ごとに運行日を書き出してみて。", "赤は4、6、8日。白は5日からさらに3日進むよ。", "答えは8日だよ。"], "solved": "2と3の最小公倍数は6。初日の6日後は5月8日。", "kind": "number", "unit": "日"},
  {"clue": "応援団48人が、4人用と6人用の個室を合わせて9室使った。どの個室にも空席はない。", "question": "応援団が使った6人用の個室は何室？", "answer": "6", "hints": ["全部が4人用なら36人が座れるよ。", "4人用を6人用に替えると2人増える。12人増やすには？", "答えは6室だよ。"], "solved": "48－4×9＝12。1室当たり2人増えるので、12÷2＝6室。", "kind": "number", "unit": "室"},
  {"clue": "決勝の録画を21時35分から再生した。前半45分、休憩15分、後半45分の順で、途中で止めずに見た。", "question": "後半が終わるのは23時何分？", "answer": "20", "hints": ["前半と休憩を合わせると、ちょうど1時間だよ。", "22時35分から後半45分を足そう。23時までに25分使うよ。", "答えは20分だよ。"], "solved": "前半と休憩で22時35分。後半のうち25分で23時になり、残り20分で終了。", "kind": "number", "unit": "分"},
  {"clue": "甲子園で応援団が一定の間隔で太鼓を打つ。1打目から5打目までに12秒かかった。", "question": "1打目から10打目までに何秒かかる？", "answer": "27", "hints": ["5回打つと、音と音の間は4つだよ。", "12÷4で1間隔を求めよう。10回なら間隔は9つ。", "答えは27秒だよ。"], "solved": "1間隔は3秒。1打目から10打目までは9間隔なので27秒。", "kind": "number", "unit": "秒"},
  {"clue": "アジア大会の展示室で、ユキは1994年から2026年まで4年ごとに記念切符を1枚ずつ並べた。最初と最後の年も含める。", "question": "展示室の記念切符は全部で何枚？", "answer": "9", "hints": ["最初と最後の年の差を4で割ってみて。", "32年間で間隔は8つ。最初の1枚も忘れずに。", "答えは9枚だよ。"], "solved": "（2026－1994）÷4＋1＝9枚。間隔より切符の方が1枚多い。", "kind": "number", "unit": "枚"},
  {"clue": "愛知・名古屋アジア大会の閉会記念に、ユキはバッジを7箱に詰めた。最初の6箱には各8個、最後の箱には満杯の半分の4個が入った。", "question": "ユキが最後の箱までに詰めたバッジは合計何個？", "answer": "52", "hints": ["満杯の箱と半分の箱を分けよう。", "最初の6箱は8個ずつ。最後の箱の4個を足してね。", "答えは52個だよ。"], "solved": "8×6＋4＝52個。最後の箱だけ半分の数になる。", "kind": "number", "unit": "個"},
  {"clue": "星・月・花・雪のチャームが1個ずつある。ユキは傘と鞄に1個ずつ付ける。傘には雪を付けない。", "question": "傘と鞄へのチャームの付け方は何通り？", "answer": "9", "hints": ["先に制限がある傘から選んでね。", "傘は3通り。鞄は雪も使えるので、残り3通りだよ。", "答えは9通りだよ。"], "solved": "傘の3通りそれぞれに鞄が3通り。3×3＝9通り。", "kind": "number", "unit": "通り"},
  {"clue": "「り・く・り・ゅ・う」の5枚の札をこの順で繰り返し並べた。小さい「ゅ」も1枚とする。", "question": "左から26枚目までに「り」の札は何枚ある？", "answer": "11", "hints": ["5枚ごとに「り」は2枚あるよ。", "25枚で5組。26枚目は新しい組の最初だよ。", "答えは11枚だよ。"], "solved": "5組で2×5＝10枚。次の組の先頭も「り」なので合計11枚。", "kind": "number", "unit": "枚"}
];

export function atStation(r: RouteState): Station {
  const s = STATIONS[r.view];
  if (!r.view || r.plan?.index !== r.view) return s;
  if (r.plan.ticket) {
    const ticket = makeStation(s,r.plan.ticket,r.plan.mode);
    if (s.month === 10) ticket.clue = '愛知・名古屋アジア大会を記念して、ユキが考えた架空の列車の時刻表だ。' + ticket.clue;
    return ticket;
  }
  if (r.plan.mode === 'guide') {
    const options = s.choices
      ? s.choices.filter(c => c === s.answer || c === s.choices?.find(x => x !== s.answer))
      : [s.answer, String(Number(s.answer) + (s.month % 2 ? 1 : -1))].sort();
    return {...s, kind:'choice', choices:options, clue:s.clue,
      hints:[s.hints[0], s.hints[1], s.hints[2]]};
  }
  if (r.plan.mode !== 'cipher') return s;
  return {month:s.month,name:s.name,date:s.date,...codes[r.view-1]};
}

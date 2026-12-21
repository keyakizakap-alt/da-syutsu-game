// Only for tickets made from a ride saved before the station refresh.
import type {PuzzleOrigin} from './puzzle-history.js';
import type {Ticket} from './ticket.js';
const archived:PuzzleOrigin[]=[
{"id":"p1-easy","month":12,"category":"時刻","title":"最後の扉の錠","question":"列車が発車してから1分後の時刻は何時何分？","context":"切符の発車時刻は23:59。","format":"lock","solveMethod":"午前0時をまたぐ時刻の加算"},
{"id":"p1-normal","month":12,"category":"時刻","title":"最後の扉の錠","question":"列車が発車してから3分後の時刻は何時何分？","context":"切符の発車時刻は23:58。","format":"lock","solveMethod":"午前0時をまたぐ時刻の加算"},
{"id":"p1-hard","month":12,"category":"時刻","title":"最後の扉の錠","question":"列車が発車してから20分後の時刻は何時何分？","context":"切符の発車時刻は23:45。","format":"lock","solveMethod":"午前0時をまたぐ時刻の加算"},
{"id":"station-v1:1:classic","month":1,"category":"暦","title":"新春の駅","question":"2026年の干支を、十干と十二支の組み合わせで表すとどれ？","context":"2025年は乙巳（きのとみ）。十干は甲・乙・丙・丁、十二支は辰・巳・午・未の順に、毎年一つずつ進む。","format":"choice","solveMethod":"十干と十二支を1つ進める"},
{"id":"station-v1:2:guide","month":2,"category":"スポーツ","title":"雪と氷の駅","question":"2026年の冬季五輪で、日本が獲得したメダルは金・銀・銅を合わせて何個？","context":"ミラノ・コルティナ冬季五輪。日本のメダルは、金5・銀7・銅12。　金・銀・銅を足そう。","format":"choice","solveMethod":"内訳を足して合計を求める"},
{"id":"station-v1:2:classic","month":2,"category":"スポーツ","title":"雪と氷の駅","question":"2026年の冬季五輪で、日本が獲得したメダルは金・銀・銅を合わせて何個？","context":"ミラノ・コルティナ冬季五輪。日本のメダルは、金5・銀7・銅12。","format":"number","solveMethod":"内訳を足して合計を求める"},
{"id":"station-v1:2:cipher","month":2,"category":"スポーツ","title":"雪と氷の駅","question":"日本のメダルを点数に換算すると、合計何点？","context":"日本が冬季五輪で獲得したメダルは金5個、銀7個、銅12個。金1個を3点、銀1個を2点、銅1個を1点として数える。","format":"number","solveMethod":"個数と点の積をそれぞれ足す"},
{"id":"station-v1:3:guide","month":3,"category":"スポーツ","title":"野球の駅","question":"2026年のワールド・ベースボール・クラシック（WBC）で優勝した国はどこ？","context":"WBCの決勝はマイアミで3対2。勝った国は、これが初めての優勝。　決勝の相手はアメリカ。","format":"choice","solveMethod":"手掛かりを照合して優勝国を特定する"},
{"id":"station-v1:3:classic","month":3,"category":"スポーツ","title":"野球の駅","question":"2026年のワールド・ベースボール・クラシック（WBC）で優勝した国はどこ？","context":"WBCの決勝はマイアミで3対2。勝った国は、これが初めての優勝。","format":"choice","solveMethod":"手掛かりを照合して優勝国を特定する"},
{"id":"station-v1:3:cipher","month":3,"category":"スポーツ","title":"野球の駅","question":"得点を並べた2桁の数と、逆順に並べた数の差はいくつ？","context":"WBC決勝の得点は3対2。勝ったチームの得点を十の位、負けたチームの得点を一の位に書いて、2桁の数を作る。","format":"number","solveMethod":"数字の桁を逆にした数との差を求める"},
{"id":"station-v1:4:guide","month":4,"category":"気象","title":"気象台の駅","question":"気象庁は2026年4月、最高気温が40℃以上の日を何と名付けた？","context":"気象庁では日最高気温が25℃以上なら夏日、30℃以上なら真夏日、35℃以上なら猛暑日。　アンケートで、いちばん票を集めた名前。","format":"choice","solveMethod":"気温の条件に一致する名称を特定する"},
{"id":"station-v1:4:classic","month":4,"category":"気象","title":"気象台の駅","question":"気象庁は2026年4月、最高気温が40℃以上の日を何と名付けた？","context":"気象庁では日最高気温が25℃以上なら夏日、30℃以上なら真夏日、35℃以上なら猛暑日。","format":"choice","solveMethod":"気温の条件に一致する名称を特定する"},
{"id":"station-v1:4:cipher","month":4,"category":"気象","title":"気象台の駅","question":"気温が25℃から40℃に上がるまでに、ユキが切符に開ける穴は全部で何個？","context":"気温が25℃、30℃、35℃、40℃と上がる。ユキは気温が1℃上がるごとに切符に穴を1個開ける。","format":"number","solveMethod":"隣り合う値の差を順に足す"},
{"id":"station-v1:5:guide","month":5,"category":"暦","title":"連休の駅","question":"土日・祝日・振替休日が休みの人は、2026年5月2日から何連休になる？","context":"5月3日（日）は憲法記念日、4日はみどりの日、5日はこどもの日。3日が日曜なので、6日は振替休日。　休みの日を、カレンダーで数えよう。","format":"choice","solveMethod":"開始日と終了日を含めて日数を数える"},
{"id":"station-v1:5:classic","month":5,"category":"暦","title":"連休の駅","question":"土日・祝日・振替休日が休みの人は、2026年5月2日から何連休になる？","context":"5月3日（日）は憲法記念日、4日はみどりの日、5日はこどもの日。3日が日曜なので、6日は振替休日。","format":"number","solveMethod":"開始日と終了日を含めて日数を数える"},
{"id":"station-v1:5:cipher","month":5,"category":"暦","title":"連休の駅","question":"5月2日から6日までの5日間に、乗車券は全部で何枚届いた？","context":"5月2日に乗車券が1枚届いた。翌日から6日まで、毎日、前日の2倍の枚数が届いた。","format":"number","solveMethod":"倍々に増える数列の項を足す"},
{"id":"station-v1:6:guide","month":6,"category":"スポーツ","title":"キックオフの駅","question":"2026年の男子サッカーW杯で、出場48チームを4チームずつに分けると何組できる？","context":"アメリカ・カナダ・メキシコ共催の男子サッカーW杯。初の48チームを、4チームずつの組に分ける。　48を4で割ろう。","format":"choice","solveMethod":"総数をグループの人数で割る"},
{"id":"station-v1:6:classic","month":6,"category":"スポーツ","title":"キックオフの駅","question":"2026年の男子サッカーW杯で、出場48チームを4チームずつに分けると何組できる？","context":"アメリカ・カナダ・メキシコ共催の男子サッカーW杯。初の48チームを、4チームずつの組に分ける。","format":"number","solveMethod":"総数をグループの人数で割る"},
{"id":"station-v1:6:cipher","month":6,"category":"スポーツ","title":"キックオフの駅","question":"男子サッカーW杯のグループリーグでは、全組で合計何試合が行われる？","context":"出場する48チームを4チームずつに分ける。各チームは同じ組のほかの3チームと1回ずつ対戦する。","format":"number","solveMethod":"各組の全組み合わせを数えて組数を掛ける"},
{"id":"station-v1:7:guide","month":7,"category":"スポーツ","title":"決勝の駅","question":"2026年の男子サッカーW杯で優勝した国はどこ？","context":"男子サッカーW杯の決勝は延長戦。106分のゴールで1対0。優勝は2010年以来、2度目。　決勝の相手はアルゼンチン。","format":"choice","solveMethod":"決勝の手掛かりを照合して優勝国を特定する"},
{"id":"station-v1:7:classic","month":7,"category":"スポーツ","title":"決勝の駅","question":"2026年の男子サッカーW杯で優勝した国はどこ？","context":"男子サッカーW杯の決勝は延長戦。106分のゴールで1対0。優勝は2010年以来、2度目。","format":"choice","solveMethod":"決勝の手掛かりを照合して優勝国を特定する"},
{"id":"station-v1:7:cipher","month":7,"category":"スポーツ","title":"決勝の駅","question":"車内の時計を23時10分から106分進めると、翌日の午前0時何分になる？","context":"ユキが車内の時計を23時10分に合わせた。そこから、決勝のゴールが決まった時間にちなんで106分進める。","format":"number","solveMethod":"午前0時をまたぐ時刻の加算"},
{"id":"station-v1:8:guide","month":8,"category":"スポーツ","title":"甲子園の駅","question":"2026年の夏の全国高校野球選手権は、第何回大会？","context":"夏の全国高校野球選手権。2026年の大会の回数は、浅草寺で百八会の会員がつく除夜の鐘の回数と同じ。　除夜の鐘の数と同じ。","format":"choice","solveMethod":"同じ値を指す手掛かりから回数を求める"},
{"id":"station-v1:8:classic","month":8,"category":"スポーツ","title":"甲子園の駅","question":"2026年の夏の全国高校野球選手権は、第何回大会？","context":"夏の全国高校野球選手権。2026年の大会の回数は、浅草寺で百八会の会員がつく除夜の鐘の回数と同じ。","format":"number","solveMethod":"同じ値を指す手掛かりから回数を求める"},
{"id":"station-v1:8:cipher","month":8,"category":"スポーツ","title":"甲子園の駅","question":"108回目の鐘が鳴るのは、翌日の午前0時の何秒前？","context":"この駅では除夜の鐘を108回鳴らす。1回目は23時51分ちょうどで、その後は5秒ごとに1回鳴らす。","format":"number","solveMethod":"回数より1少ない間隔の合計を求めて残り時間を引く"},
{"id":"station-v1:9:guide","month":9,"category":"スポーツ","title":"アジア大会の駅","question":"2026年の愛知・名古屋大会の前に、日本がアジア競技大会を開催したのは西暦何年？","context":"愛知・名古屋でアジア競技大会が開幕。日本での開催は32年ぶり。　2026から32を引こう。","format":"choice","solveMethod":"基準年から経過年数を引く"},
{"id":"station-v1:9:classic","month":9,"category":"スポーツ","title":"アジア大会の駅","question":"2026年の愛知・名古屋大会の前に、日本がアジア競技大会を開催したのは西暦何年？","context":"愛知・名古屋でアジア競技大会が開幕。日本での開催は32年ぶり。","format":"number","solveMethod":"基準年から経過年数を引く"},
{"id":"station-v1:9:cipher","month":9,"category":"スポーツ","title":"アジア大会の駅","question":"前回の日本開催年を西暦で表し、4桁の数字をすべて足すといくつ？","context":"アジア競技大会が前回日本で開かれたのは、2026年の愛知・名古屋大会の32年前。","format":"number","solveMethod":"基準年から経過年数を引き、得られた年の各桁を足す"},
{"id":"station-v1:10:guide","month":10,"category":"スポーツ","title":"閉会の駅","question":"2026年の愛知・名古屋アジア大会で、日本が獲得した金メダルは全部で何個？","context":"日本の金メダルの最多記録は、1966年のバンコク大会での78個。愛知・名古屋大会では、この記録を5個上回った。　「5個上回った」は、前の記録より5個多いという意味だよ。","format":"choice","solveMethod":"以前の記録に増加分を足す"},
{"id":"station-v1:10:classic","month":10,"category":"スポーツ","title":"閉会の駅","question":"2026年の愛知・名古屋アジア大会で、日本が獲得した金メダルは全部で何個？","context":"日本の金メダルの最多記録は、1966年のバンコク大会での78個。愛知・名古屋大会では、この記録を5個上回った。","format":"number","solveMethod":"以前の記録に増加分を足す"},
{"id":"station-v1:10:cipher","month":10,"category":"スポーツ","title":"閉会の駅","question":"ユキがレプリカを8個ずつ箱に詰めると、最後の箱には何個入る？","context":"2026年の愛知・名古屋アジア大会で、日本は従来の最多記録78個を5個上回る金メダルを獲得。ユキは同じ数のレプリカを、1箱に8個ずつ詰めていく。","format":"number","solveMethod":"合計を求めて割った余りを出す"},
{"id":"station-v1:11:guide","month":11,"category":"社会","title":"ヒット商品の駅","question":"日経トレンディの「2026年ヒット商品ベスト30」で、1位に選ばれたのはどれ？","context":"日経トレンディ「2026年ヒット商品ベスト30」。傘やペットボトルに輪などで取り付け、自分の持ち物を見分ける小さな飾りが人気に。　「目印」になるもの。","format":"choice","solveMethod":"手掛かりを順位に対応付けて1位を特定する"},
{"id":"station-v1:11:classic","month":11,"category":"社会","title":"ヒット商品の駅","question":"日経トレンディの「2026年ヒット商品ベスト30」で、1位に選ばれたのはどれ？","context":"日経トレンディ「2026年ヒット商品ベスト30」。傘やペットボトルに輪などで取り付け、自分の持ち物を見分ける小さな飾りが人気に。","format":"choice","solveMethod":"手掛かりを順位に対応付けて1位を特定する"},
{"id":"station-v1:11:cipher","month":11,"category":"社会","title":"ヒット商品の駅","question":"傘、鞄、水筒へのチャームの付け方は全部で何通り？","context":"赤・白・青の目印チャームが1個ずつある。傘、鞄、水筒にそれぞれ1個ずつ付ける。","format":"number","solveMethod":"重複しない並べ方を順に掛けて数える"},
{"id":"station-v1:12:guide","month":12,"category":"文化","title":"流行語の駅","question":"2026年の新語・流行語大賞で、年間大賞に選ばれた言葉はどれ？","context":"新語・流行語大賞。年間大賞は、2月の駅で金メダルをとったフィギュアスケート・ペアの愛称。　2月の駅を思い出して。","format":"choice","solveMethod":"手掛かりを照合して該当する言葉を特定する"},
{"id":"station-v1:12:classic","month":12,"category":"文化","title":"流行語の駅","question":"2026年の新語・流行語大賞で、年間大賞に選ばれた言葉はどれ？","context":"新語・流行語大賞。年間大賞は、2月の駅で金メダルをとったフィギュアスケート・ペアの愛称。","format":"choice","solveMethod":"手掛かりを照合して該当する言葉を特定する"},
{"id":"station-v1:12:cipher","month":12,"category":"文化","title":"流行語の駅","question":"「り」がある位置の番号を左から順に並べると、どの2桁の数になる？","context":"切符に「りくりゅう」と書いてある。左から1、2、3、4、5と番号を付ける。小さい「ゅ」も1文字として数える。","format":"number","solveMethod":"同じ文字の位置を順に並べる"}
];
export function priorOrigin(id:string,t?:Ticket):PuzzleOrigin|undefined {
  if(!t)return archived.find(item=>item.id===id);
  const source=archived.find(item=>item.id===id.split(':').slice(0,3).join(':'));
  if(!source || source.month===1 || id!==source.id+':'+t.kind+':'+t.day+':'+t.step)return;
  const {month}=source;
  const {kind,day,step}=t;
  const last=new Date(Date.UTC(2026,month,0)).getUTCDate();
  const weekday='日月火水木金土'[new Date(Date.UTC(2026,month-1,day)).getUTCDay()];
  const [context,question,solveMethod]={
    weekday:[month+'月'+day+'日は'+weekday+'曜日。列車は毎日、同じ時刻に発車する。',month+'月'+day+'日から'+step+'日後の列車は、何曜日に発車する？','曜日を7日周期で進める'],
    date:['この列車は'+month+'月'+day+'日から、毎日1本ずつ運行する。',month+'月'+day+'日の列車を1本目と数えると、'+(step+1)+'本目の列車が走るのは'+month+'月何日？','開始日を1日目として日付を数える'],
    remaining:[month+'月は'+last+'日まで。運休明けの'+(day+step)+'日から、月末まで毎日1便が走る。',month+'月'+(day+step)+'日の運転再開から月末まで、再開日を含めて列車は全部で何便走る？','開始日を含めて月末までの日数を数える'],
    clock:['夜行列車は23時'+(60-day)+'分発。次の駅まで'+(day+step)+'分。','夜行列車が次の駅に着くのは、翌日の午前0時何分？','午前0時をまたぐ時刻の加算']
  }[kind];
  return {...source,id,context,question,solveMethod,category:kind==='clock'?'時刻':'暦',format:'choice'};
}

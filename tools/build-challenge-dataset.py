#!/usr/bin/env python3
"""挑戦切符 (server/challenge.ts) が file_search で照合できる形にデータセットを変換する。

使い方:
  python3 -I tools/build-challenge-dataset.py <元のCSV> <出力ディレクトリ>

元のCSVは Google スプレッドシート「学習データセット」をCSVで書き出したもの
(列: 駅・錠, 問題, A, B, C, D, 正解, 解き方, 出典 1, 出典 2)。

出力:
  challenge-dataset.csv  Adaption に取り込む本体 (search_text を検索対象の列にする)
  excluded.csv           取り込まない行と理由
  report.txt             件数と検算の結果

照合の仕様 (server/challenge.ts の groundsQuiz / readField):
  - 検索結果の各行から fact_id・month・category を読み、モデルが返した factId と
    ゲームが指定した month・category に一致する行が1件以上あるときだけ問題を採用する。
  - 列として返らない場合に備え、search_text に「名前: 値」の行形式で同じ値を書く。
"""
import csv
import datetime as dt
import re
import sys
from collections import Counter, defaultdict

YEAR = 2026
WEEKDAYS = '月火水木金土日'  # datetime.weekday() の順

# src/core/puzzle-history.ts と src/core/months.ts に合わせる。
STATIONS = {
    '丙午駅': (1, '新春の駅'), '新春の駅': (1, '新春の駅'), '雪と氷の駅': (2, '雪と氷の駅'),
    '野球の駅': (3, '野球の駅'), '気象台の駅': (4, '気象台の駅'), '連休の駅': (5, '連休の駅'),
    'キックオフの駅': (6, 'キックオフの駅'), '決勝の駅': (7, '決勝の駅'), '甲子園の駅': (8, '甲子園の駅'),
    'アジア大会の駅': (9, 'アジア大会の駅'), '閉会の駅': (10, '閉会の駅'), 'ヒット商品の駅': (11, 'ヒット商品の駅'),
    '流行語の駅': (12, '流行語の駅'),
}
CATEGORIES = ['暦', 'スポーツ', 'スポーツ', '気象', '暦', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', 'スポーツ', '社会', '文化']
REGULAR_METHODS = ['十干と十二支を1つ進める', '内訳を足して合計を求める', '手掛かりを照合して優勝国を特定する',
                   '気温の条件に一致する名称を特定する', '開始日と終了日を含めて日数を数える', '総数をグループの人数で割る',
                   '決勝の手掛かりを照合して優勝国を特定する', '同じ値を指す手掛かりから回数を求める', '基準年から経過年数を引く',
                   '以前の記録に増加分を足す', '手掛かりを順位に対応付けて1位を特定する', '手掛かりを照合して該当する言葉を特定する']
TICKET = {'weekday': '曜日を7日周期で進める', 'date': '開始日を1日目として日付を数える',
          'remaining': '開始日を含めて月末までの日数を数える', 'clock': '午前0時をまたぐ時刻の加算'}
SPAN = '開始日と終了日を含めて日数を数える'

# 各駅の根拠事実 (src/core/months.ts の clue / solved と元データの出典から)。
FACTS = {
    1: '2025年は乙巳、2026年は丙午（ひのえうま）。干支は60年で一周し、前の丙午は1966年。',
    2: 'ミラノ・コルティナ冬季五輪（2026年2月）で日本のメダルは金5・銀7・銅12の計24個。',
    3: '2026年WBC決勝（3月17日・現地）はベネズエラが米国に3対2で勝ち、初優勝。',
    4: '気象庁は2026年4月17日、日最高気温40℃以上の日の名称を「酷暑日」に決定した。',
    5: '2026年5月2日（土）から6日（水・振替休日）までの5連休。3日は憲法記念日、4日はみどりの日、5日はこどもの日。',
    6: '2026年サッカーW杯（米国・カナダ・メキシコ共催）は48チームを4チームずつ12組に分ける。前回は32チーム8組。',
    7: '2026年サッカーW杯決勝（7月19日・現地）はスペインが延長106分の得点でアルゼンチンに1対0で勝ち、2010年以来2度目の優勝。',
    8: '2026年夏の甲子園は第108回全国高等学校野球選手権大会（8月5日開幕、22日閉幕）。',
    9: '愛知・名古屋アジア競技大会は2026年9月19日〜10月4日。日本開催は1994年の広島大会以来32年ぶり。',
    10: '愛知・名古屋アジア大会で日本の金メダルは83個。1966年バンコク大会の78個を5個上回り、60年ぶりに最多を更新。',
    11: '日経トレンディ「2026年ヒット商品ベスト30」は1位 目印チャーム、2位 TikTok Shop、3位 ボンボンドロップシール。',
    12: '2026年の新語・流行語大賞（12月1日発表）の年間大賞は「りくりゅう」（三浦璃来・木原龍一組の愛称）。',
}
CALENDAR_SOURCE = 'https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou261.html'
TICKET_SOURCE = 'https://github.com/keyakizakap-alt/da-syutsu-game/blob/main/src/core/ticket.ts'
CLOCK_FACT = '日付は午前0時（00時00分）に変わる。23時台の時刻に分を足して60分を超えた分が、翌日0時台の分になる。'

HEADER = ['fact_id', 'month', 'category', 'station', 'solve_method', 'grounding', 'fact', 'question',
          'choice_a', 'choice_b', 'choice_c', 'choice_d', 'answer', 'explanation', 'source_1', 'source_2', 'search_text']


def month_end(month: int) -> int:
    return (dt.date(YEAR + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1)).day


def calendar_fact(month: int) -> str:
    first = dt.date(YEAR, month, 1)
    return f'2026年1月1日は木曜日。{month}月1日は{WEEKDAYS[first.weekday()]}曜日で、{month}月は{month_end(month)}日まで。'


def norm(text: str) -> str:
    return text.replace('＋', '+').replace('−', '-').replace('－', '-').replace('×', '*').replace('÷', '/') \
        .replace('（', '(').replace('）', ')').replace('＝', '=')


def check_formula(explanation: str, answer: str) -> bool | None:
    """解き方の式 (例: 5＋7＋12＝24) を計算し、結果と正解の数値が一致するか。式がなければ None。"""
    text = norm(explanation).replace(' ', '')
    found = None
    for expr, result in re.findall(r'([\d.()+\-*/]+[+\-*/][\d.()+\-*/]+)=(-?[\d.]+)', text):
        if not re.fullmatch(r'[\d.()+\-*/]+', expr):
            continue
        try:
            value = eval(expr, {'__builtins__': {}})  # 数字と演算子だけを許可済み
        except Exception:
            return False
        if abs(value - float(result)) > 1e-9:
            return False
        found = float(result)
    if found is None:
        return None
    # 「残る枚数」など式の結果がそのまま正解でない問題もあるため、式自体の正しさだけを確かめる。
    return True


def check_calendar(question: str, answer: str) -> bool | None:
    """暦の定型問題を datetime で検算する。定型でなければ None。"""
    q = question
    if m := re.search(r'(\d+)年(\d+)月(\d+)日から(\d+)年(\d+)月(\d+)日まで毎日1枚ずつ押印', q):
        a = dt.date(*map(int, m.group(1, 2, 3)))
        b = dt.date(*map(int, m.group(4, 5, 6)))
        return answer == str((b - a).days + 1)
    if m := re.search(r'(\d+)年(\d+)月(\d+)日の(\d+)日後に有効', q):
        d = dt.date(*map(int, m.group(1, 2, 3))) + dt.timedelta(days=int(m.group(4)))
        return answer == f'{d.month}月{d.day}日'
    if m := re.search(r'(\d+)年(\d+)月(\d+)日の乗車券。曜日欄', q):
        d = dt.date(*map(int, m.group(1, 2, 3)))
        return answer == WEEKDAYS[d.weekday()] + '曜日'
    if m := re.search(r'(\d+)年(\d+)月(\d+)日の券に「元日から通算」', q):
        d = dt.date(*map(int, m.group(1, 2, 3)))
        return answer == str(d.timetuple().tm_yday)
    if m := re.search(r'(\d+)年(\d+)月(\d+)日（(.)曜日）から(\d+)日前の曜日', q):
        d = dt.date(*map(int, m.group(1, 2, 3)))
        if WEEKDAYS[d.weekday()] != m.group(4):
            return False
        return answer == WEEKDAYS[(d - dt.timedelta(days=int(m.group(5)))).weekday()] + '曜日'
    return None


def hhmm(total: int) -> str:
    total %= 24 * 60
    return f'{total // 60:02d}{total % 60:02d}'


def check_clock(question: str, answer: str) -> bool | None:
    q = question
    if m := re.search(r'切符は(\d+)時(\d+)分発。(?:発車の|発車から|発車して)(\d+)分', q):
        return answer == hhmm(int(m[1]) * 60 + int(m[2]) + int(m[3]))
    if m := re.search(r'元日(\d+)時(\d+)分に扉が閉まる。(\d+)分前', q):
        return answer == hhmm(int(m[1]) * 60 + int(m[2]) - int(m[3]))
    if m := re.search(r'元日の(\d+)時(\d+)分着。所要(\d+)分', q):
        return answer == hhmm(int(m[1]) * 60 + int(m[2]) - int(m[3]))
    if m := re.search(r'大晦日(\d+)時(\d+)分発。(\d+)分走り、(\d+)分停車', q):
        return answer == hhmm(int(m[1]) * 60 + int(m[2]) + int(m[3]) + int(m[4]))
    if m := re.search(r'大晦日の(\d+)時(\d+)分から(\d+)分後', q):
        return answer == hhmm(int(m[1]) * 60 + int(m[2]) + int(m[3]))
    return None


def solve_method(month: int, category: str, question: str, explanation: str) -> str:
    if category == '時刻':
        return TICKET['clock']
    if '押印' in question or '両端を含めて' in question or '初日と最終日を含む' in question:
        return SPAN
    if '曜日' in question and ('曜日欄' in question or '日前の曜日' in question or '何曜日' in question):
        return TICKET['weekday']
    if '有効になる切符' in question or '元日から通算' in question or '日目' in question:
        return TICKET['date']
    if category == '暦' and month != 1 and month != 5:
        return TICKET['date']
    formula = norm(explanation)
    if '余り' in question:
        return '合計を求めて割った余りを出す'
    if '桁ごとに足す' in question:
        return '各桁に数字を足して下1桁ずつ並べる'
    if '順（' in question and '数字を拾う' in question:
        return '指定した位置の数字を順に拾う'
    if '一の位だけ' in question:
        return '内訳を足して合計を求める'
    has = {op: op in formula for op in '+-*/'}
    if has['/']:
        return '総数をグループの人数で割る'
    if has['*'] and not has['-'] and not has['+']:
        return '個数にまとまりの数を掛ける'
    if has['+'] and not has['-'] and not has['*']:
        return '以前の記録に増加分を足す' if month == 10 else '内訳を足して合計を求める'
    if has['-'] and not has['+'] and not has['*']:
        return '基準年から経過年数を引く' if re.search(r'(?:19|20)\d\d-', formula) else '差を求める'
    if has['-'] or has['+'] or has['*']:
        return '四則計算を組み合わせる'
    return REGULAR_METHODS[month - 1]


def search_text(row: dict) -> str:
    choices = ' / '.join(c for c in (row['choice_a'], row['choice_b'], row['choice_c'], row['choice_d']) if c)
    return '\n'.join([
        f"fact_id: {row['fact_id']}", f"month: {row['month']}", f"category: {row['category']}",
        f"station: {row['station']}", f"solve_method: {row['solve_method']}", f"fact: {row['fact']}",
        f"question: {row['question']}", f"choices: {choices}", f"answer: {row['answer']}",
        f"explanation: {row['explanation']}", f"source: {row['source_1']} {row['source_2']}".rstrip(),
    ])


def generated_rows():
    """元データにない組み合わせを補う。AI切符は各月で「暦」「時刻」を指定するため。"""
    rows = []
    for month in range(1, 13):
        end = month_end(month)
        # 時刻: ticket.ts の clock 切符と同じ形 (23時(60-day)分発、所要 day+step 分)。
        for day, step in [(1, 2), (2, 3), (3, 1), (4, 5), (5, 4), (6, 7), (8, 6), (10, 9)]:
            minute = 60 - day
            ride = day + step
            options = [f'0時{step + n}分' for n in (0, 1, -1, 2)]
            rows.append(dict(month=month, category='時刻', grounding='ゲーム内設定（時刻計算）', fact=CLOCK_FACT,
                             question=f'{month}月の夜行列車は23時{minute}分発。次の駅まで{ride}分。翌日0時何分に着く？',
                             choices=options, answer=options[0],
                             explanation=f'0時までの{day}分を乗車時間から引く。{ride}-{day}={step}。到着は翌日0時{step}分。',
                             source_1=TICKET_SOURCE, source_2='ゲーム内設定'))
        # 暦: 月末までの日数 (remaining 切符と同じ解法)。
        for restart in (2, 5, 9, 14, 20, 25):
            value = end - restart + 1
            options = [f'{value + n}便' for n in (0, 1, -1, 2)]
            rows.append(dict(month=month, category='暦', grounding='2026年の暦（計算）', fact=calendar_fact(month),
                             question=f'{month}月は{end}日まで。運休明けの{restart}日から月末まで毎日1便が走る。再開日を含め、今月は何便？',
                             choices=options, answer=options[0],
                             explanation=f'月の日数から再開前の{restart - 1}日を引く。{end}-{restart - 1}={value}。再開日も数える。',
                             source_1=CALENDAR_SOURCE, source_2=''))
        # 暦: 曜日を7日周期で進める (weekday 切符と同じ解法)。
        for day, step in [(3, 4), (8, 9), (12, 6), (17, 11), (21, 3), (26, 2)]:
            base = dt.date(YEAR, month, day)
            target = base + dt.timedelta(days=step)
            answer = WEEKDAYS[target.weekday()] + '曜日'
            others = [WEEKDAYS[(target.weekday() + n) % 7] + '曜日' for n in (1, -1, 2)]
            rows.append(dict(month=month, category='暦', grounding='2026年の暦（計算）', fact=calendar_fact(month),
                             question=f'{month}月{day}日は{WEEKDAYS[base.weekday()]}曜日。列車は毎日同じ時刻に発車する。{step}日後の発車は何曜日？',
                             choices=[answer] + others, answer=answer,
                             explanation=f'曜日は7日で一周する。{step}を7で割った余りは{step % 7}なので、{WEEKDAYS[base.weekday()]}曜日から{step % 7}つ進めて{answer}。',
                             source_1=CALENDAR_SOURCE, source_2=''))
    return rows


def main(src: str, out: str) -> None:
    with open(src, encoding='utf-8') as f:
        rows = list(csv.reader(f))
    if rows[0][:2] != ['駅・錠', '問題']:
        sys.exit('想定外の見出し: ' + ','.join(rows[0]))
    kept, excluded = [], []
    checks = Counter()
    seen = set()
    for index, raw in enumerate(rows[1:], start=2):
        raw = (raw + [''] * 10)[:10]
        place, question, a, b, c, d, answer, explanation, source_1, source_2 = (x.strip() for x in raw)
        if place == 'ユキの路線図':
            excluded.append((index, place, question, '月と結びつかない路線図の問題（駅名もゲーム内と不一致）'))
            continue
        if place.startswith('扉の錠'):
            month, station, category = 12, '最後の扉の錠', '時刻'
            grounding = 'ゲーム内設定（時刻計算）'
            fact = CLOCK_FACT
        elif place in STATIONS:
            month, station = STATIONS[place]
            calendar = 'rekiyou' in source_1 or 'rekiyou' in source_2
            category = '暦' if calendar else CATEGORIES[month - 1]
            grounding = '2026年の暦（計算）' if calendar else '実在の出来事'
            fact = calendar_fact(month) if calendar else FACTS[month]
        else:
            excluded.append((index, place, question, '駅名が不明'))
            continue
        choices = [x for x in (a, b, c, d) if x]
        if answer not in choices or len(set(choices)) != len(choices) or len(choices) < 3:
            excluded.append((index, place, question, '正解が選択肢にない、または選択肢が重複'))
            continue
        key = question
        if key in seen:
            excluded.append((index, place, question, '問題文の重複'))
            continue
        seen.add(key)
        verdicts = [check_calendar(question, answer), check_clock(question, answer), check_formula(explanation, answer)]
        if False in verdicts:
            excluded.append((index, place, question, '検算で正解・解き方が一致しない'))
            checks['不一致'] += 1
            continue
        checks['検算済み' if True in verdicts else '検算対象外'] += 1
        kept.append(dict(month=month, category=category, station=station, grounding=grounding, fact=fact,
                         question=question, choices=[a, b, c, d], answer=answer, explanation=explanation,
                         source_1=source_1, source_2=source_2))
    added = generated_rows()
    for row in added:
        verdict = check_formula(row['explanation'], row['answer'])
        assert verdict is not False, row
    output = []
    counters = defaultdict(int)
    code = {'暦': 'cal', '時刻': 'clock', 'スポーツ': 'sports', '気象': 'weather', '社会': 'society', '文化': 'culture'}
    for row in kept + added:
        station = row.get('station') or ('最後の扉の錠' if row['category'] == '時刻' and row['month'] == 12 else
                                         next(v[1] for v in STATIONS.values() if v[0] == row['month']))
        prefix = f"m{row['month']:02d}-{code[row['category']]}"
        counters[prefix] += 1
        choices = (list(row['choices']) + [''] * 4)[:4]
        item = dict(fact_id=f'{prefix}-{counters[prefix]:03d}', month=str(row['month']), category=row['category'],
                    station=station, solve_method=solve_method(row['month'], row['category'], row['question'], row['explanation']),
                    grounding=row['grounding'], fact=row['fact'], question=row['question'],
                    choice_a=choices[0], choice_b=choices[1], choice_c=choices[2], choice_d=choices[3],
                    answer=row['answer'], explanation=row['explanation'], source_1=row['source_1'], source_2=row['source_2'])
        item['search_text'] = search_text(item)
        output.append(item)
    output.sort(key=lambda r: (int(r['month']), r['category'], r['fact_id']))
    with open(f'{out}/challenge-dataset.csv', 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=HEADER)
        writer.writeheader()
        writer.writerows(output)
    with open(f'{out}/excluded.csv', 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(['元の行番号', '駅・錠', '問題', '除外理由'])
        writer.writerows(excluded)
    coverage = Counter((int(r['month']), r['category']) for r in output)
    lines = [f'元データ: {len(rows) - 1}行', f'採用: {len(kept)}行 + 補完: {len(added)}行 = {len(output)}行',
             f'除外: {len(excluded)}行 ({dict(Counter(e[3] for e in excluded))})', f'検算: {dict(checks)}', '', '月×分野の行数:']
    for month in range(1, 13):
        need = sorted({CATEGORIES[month - 1], '暦', '時刻'})
        lines.append(f'  {month:2d}月 ' + '  '.join(f'{c}={coverage[(month, c)]}' for c in need))
    lines.append('')
    lines.append('解法の内訳:')
    for method, count in Counter(r['solve_method'] for r in output).most_common():
        lines.append(f'  {count:4d} {method}')
    with open(f'{out}/report.txt', 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

# 年越し終電

> 年を越したはずなのに、次の停車駅は「12月32日」。

大晦日の終電にひとり取り残された乗客が、切符を調べて時刻の謎を解き、2027年の元日駅へ降りる一人用ブラウザ脱出ゲーム。企画資料「年越し終電 アプリケーション仕様書 v1.0（2026.12.14 設計案）」にもとづいて実装した。

## ユキの終電（ハッカソン版）

![12月32日、車掌のユキが待つ車内](docs/screenshots/yuki.jpg)

座席の切符を拾い、車掌のユキと12駅を巡る。3駅ごとに雪夜の港、桜の水彩、波の版画、元日の朝へと車窓が移る。駅のユキを押すと3段階のヒント。12駅の印がそろったら、切符の発車時刻を頼りに扉の錠を開ける。

[スマホの駅画面](docs/screenshots/yuki-station.jpg) · [降車後の記念乗車券](docs/screenshots/yuki-end.jpg) · [発表メモ](docs/SUBMISSION.md)

### Adaption Labs の適応出題

1月は共通。2〜12月は、正解時に次の切符を先読みする。前駅の誤答数、ヒント段数、秒数、累計誤答数、次の月だけを /api/route に送る。AIは問題の種類・起点・移動幅・難易度を生成し、ゲームは2026年の暦と時刻から表示文・選択肢・正解・ヒントを計算する。生成条件は lastTrain.v4 に保存する。四択の解答を学ぶJSONLは推論用IDと別で、自動学習やファイルの送信は行わない。

Vercel のサーバー環境に以下を設定する。クライアント用の VITE_ 接頭辞は付けない。

| 変数 | 設定 |
| --- | --- |
| ADAPTION_MODEL | 適応済みモデルの推論用ID。Stack 経由なら stack/スラッグ。出題には明示必須 |
| ADAPTION_API_KEY | そのモデルを利用できるキー |
| RATE_LIMIT_SALT | サーバー専用のランダムな秘密値 |
| UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN | 永続カウンタ。KV_REST_API_URL / KV_REST_API_TOKEN でも可 |
| ROUTE_DAILY_LIMIT | 出題の全体日次上限。既定300、0で停止。接続元ごとは10分24回 |
| HINT_DAILY_LIMIT / AI_HINTS | 錠のヒント用上限は別枠。AI_HINTS=off で両方停止 |

[公式 Responses API](https://docs.adaptionlabs.ai/api/resources/responses/methods/create) を使用。モデルの出力例は `{"mode":"classic","kind":"weekday","day":12,"step":5}`。kind は weekday/date/remaining/clock、day は1〜19、step は1〜9の整数。形式だけの回答でも guide/classic/cipher なら既存問題を選ぶ。実モデルは別途用意し、外部ツール不要の構成で使う。APIキーだけ設定すると従来の錠ヒントは既定モデルを使うため、モデルIDと同時に設定する。

**確認手順**　Functions の動く環境で1月を解く。2月のユキの横に「Adaption AI 作問」または「Adaption AI 選定」と出て、/api/route の応答が source=ai ならモデルの選定を採用済み。通常とヒント使用時で送信する数値を比較する。モデルの判断次第で同じ形式になることもある。メニューの「AI出題・ヒント」をオフにした状態では新規推論を行わない。

**障害時**　設定不足、上限、想定外の返答、タイムアウト時は端末で判定し、切符に理由を表示する。誤答またはヒントが2以上なら二択。誤答とヒントがなく15秒以内なら3駅ごとの節目で暗号。それ以外は通常問題。静的配信と Vite 単体は端末判定になる。モックでのテストは実モデルの品質確認を兼ねない。

### 出題が端末処理になる場合

Vercel の Logs で `route.fallback` を検索し、reason と上流の HTTP status を確認する。鍵、設問の生の応答、入力値の全文は記録しない。成功時は `route.ai` の kind に問題種別または selection が残る。保存済みの切符はそのまま復元するため、変更の確認には次の未出題駅を使う。

| /api/route | reason | 確認箇所 |
| --- | --- | --- |
| 400 | invalid_request | 入力の範囲と型 |
| 429 | limit / busy | ゲーム内上限 / Adaption の利用枠 |
| 502 | auth / model / request | キーの権限、モデルID、要求形式 |
| 502 | format / empty / upstream | 出力形式、空回答、上流の通信状態 |
| 503 | setup / counter / disabled | 本番設定、Redis、AI停止設定 |
| 504 | timeout | 推論が8秒を超過。再試行による二重課金を避けるため自動再送しない |

## 以前のバージョンと開発情報

## ShipLab Hackathon（第2回）

- 作品名：年越し終電
- キャッチコピー：年を越したはずなのに、次の停車駅は「12月32日」。2026年から脱出せよ。
- 「2026」との関係：2026年の大晦日が終わらない列車から、2027年元日の駅に降りる。解錠で「2026年からの脱出」
- 技術・アイデア・完成度への対応、提出物、発表の流れは [docs/SUBMISSION.md](docs/SUBMISSION.md)

## 遊び方の流れ

S1 車内を調べる → **路線図の12駅（2026年1月〜12月）を順にたどる** → S2 切符を裏返す → S3 錠に「発車の1分後」を入力 → S4 解錠・元日の朝 → S5 ホームに降りて記念乗車券を受け取る。
1車両・結末1つ。制限時間・登録・課金なし。初期状態は消音。

### 改訂 v1.3 案：2026年 12か月の駅

天井の路線図に、2026年の1月から12月までの12駅が並ぶ。各駅の掲示（その月の出来事）を読んで答えると次の駅へ進み、12駅を通過すると扉の錠に挑める。答えは選択か数字で、各駅に3段のヒントがある。

| 月 | 駅 | 謎（答え） |
| --- | --- | --- |
| 1月 | 丙午駅 | 2025年は乙巳。2026年の干支は？（丙午） |
| 2月 | 雪と氷の駅 | ミラノ・コルティナ五輪、日本のメダル総数（24） |
| 3月 | 野球の駅 | WBC 2026 の優勝国（ベネズエラ） |
| 4月 | 気象台の駅 | 最高気温40℃以上の日の名前（酷暑日） |
| 5月 | 連休の駅 | 5月2日（土）から何連休？（5） |
| 6月 | キックオフの駅 | 48か国のW杯、グループの数（12） |
| 7月 | 決勝の駅 | W杯の優勝国（スペイン） |
| 8月 | 甲子園の駅 | 夏の高校野球は第何回？（108、除夜の鐘と同じ） |
| 9月 | アジア大会の駅 | 32年前に日本で開かれた年（1994） |
| 10月 | 閉会の駅 | 日本の金メダル数（83） |
| 11月 | ヒット商品の駅 | 日経トレンディのヒット商品1位（目印チャーム） |
| 12月 | 流行語の駅 | 新語・流行語大賞（りくりゅう） |

- 出来事は公式発表や報道で確かめた（出典は [docs/SPEC_CHANGES.md](docs/SPEC_CHANGES.md) の9節）。事故・災害は題材にしない。実在の人物の写真やロゴは使わない
- 2月と12月、6月と7月、9月と10月のように、前の駅の答えが後の駅の手がかりになる
- 列車名「年越し2026号」、切符「20号車 26番・運賃 2,026円」など、車内の 2026 はそのまま
- 所要時間・ヒント・ミスから称号（丙午の駿馬／2026年の生き字引／ゆく年の旅人／くる年の乗客）を付けた記念乗車券「1月 → 12月　12駅 通過」を出し、「記録をシェア」で共有できる
- 丙午は「60年に一度の火の馬の年」という前向きな意味だけを使う（迷信には触れない）
- 前の版（v1.2 2026年スタンプラリー）はコミット 49e95ee に残っている

| 車内と路線図（PC） | 駅の掲示（PC） | 駅の掲示（スマホ・ダーク） | 記念乗車券（PC） |
| --- | --- | --- | --- |
| ![](docs/screenshots/pc-8-route.jpg) | ![](docs/screenshots/pc-9-station.jpg) | ![](docs/screenshots/sp-5-station-dark.jpg) | ![](docs/screenshots/pc-10-memento.jpg) |

### 改訂 v1.1 案（段階1）

- **難しさの自動調整**：初回は仕様書どおり（23:59 発→0000）。「もう一度乗る」のとき、ヒント・誤答・時間から次の切符を 23:58 発（3分後→0001）／23:45 発（20分後→0005）に上げ下げする
- **同意制の匿名集計**：降車後に「送る」を選んだ人だけ、クリアした周回の結果（問題番号・外した4桁・ヒント数・30秒単位の時間）を `/api/result` へ送り、合計の数だけを残す
- **小鳥のAIヒント**：錠の前のヒント1・2段目を Adaption Labs の推論APIで、間違え方に合わせた一言にする（`/api/hint`）。答えを言っていないかを検査し、だめなら固定ヒントに戻る
- 仕様書 v1.0 との違い・環境変数・未確認事項は [docs/SPEC_CHANGES.md](docs/SPEC_CHANGES.md)、利用者向けの説明は `public/privacy.html`

| 降車後の同意（PC） | AIヒント（PC） | 同意（スマホ） |
| --- | --- | --- |
| ![](docs/screenshots/pc-5-consent.jpg) | ![](docs/screenshots/pc-6-ai-hint.jpg) | ![](docs/screenshots/sp-3-consent.jpg) |

## 開発

```bash
npm install
npm run dev        # 開発サーバー
npm test           # 判定・保存・受け口の回帰テスト（Node 標準 node:test、TypeScript をそのまま実行）
npm run build      # 型チェック + 本番ビルド（dist/）
npm run preview    # ビルド結果の確認
```

Node 22.18 以上（型注釈の除去を標準で使うため）。

## 構成

| パス | 役割 |
| --- | --- |
| `src/core/game.ts` | 進行判定。状態と操作から次の状態を返す純粋関数 `step()`、次の難しさ `nextLevel()` |
| `src/core/months.ts` | 2026年 12か月の駅（掲示・問い・答え・3段ヒント、答えの正規化、称号、所要時間の表示） |
| `src/core/puzzles.ts` | 問題3種（発車時刻・問い・正解・3段ヒント）と時刻の正規化 |
| `src/core/save.ts` | `localStorage` の `lastTrain.v4` への保存・検査（v1〜v3 の引き継ぎ）、同意・AIヒント設定 |
| `src/core/telemetry.ts` | 匿名の記録の組み立てと、サーバーでの検査 |
| `src/core/hint-policy.ts` | AIヒントの依頼の検査・AIへの指示・返事の検査（答えの漏れを捨てる） |
| `src/ui/net.ts` | `/api/*` の呼び出し（失敗・時間切れは固定ヒントで続行） |
| `api/hint.ts`, `api/result.ts` | Vercel Functions の入口 |
| `server/` | 受け口の本体、Adaption Labs の呼び出し、Upstash Redis（REST）の数え上げ |
| `src/ui/app.ts` | 画面（S1〜S5、メニュー、台詞、文字版、読み込み失敗・記録破損の表示） |
| `src/ui/audio.ts` | Web Audio で合成する走行音・解錠音・波音（音源ファイルなし） |
| `public/assets/*.svg` | 車内・扉・切符・錠・小鳥・夜景・朝景を別素材として用意（数字や操作印は焼き込まない） |
| `tools/generate-scenery.mjs` | 夜景・朝景 SVG の生成（固定シード） |
| `tools/e2e-check.cjs` | ブラウザでの通し確認スクリプト |

v1.0 では認証・サーバー・外部AI・位置情報・端末時計を使わなかった。v1.1 案ではサーバーと外部AIを使うが、どちらも無くても固定ヒントで最後まで遊べる。書体は Google Fonts（Noto Sans JP／Shippori Mincho）で、読めない場合は端末の書体で表示する。

サーバー向けのファイル（`server/`、`api/`、それらが読む `src/core` の一部）は Vercel のビルドに合わせて `./x.js` の形で import する。テストでは `tests/resolve-ts.mjs` が同名の `.ts` に読み替える。

## 公開

Vercel に配置する（Framework Preset: Vite、Build: `npm run build`、Output: `dist`、`api/` は Functions になる）。
AIヒントと集計を使うときは、Vercel の環境変数に `ADAPTION_API_KEY`、`UPSTASH_REDIS_REST_URL`・`UPSTASH_REDIS_REST_TOKEN`、`RATE_LIMIT_SALT` を設定する（一覧は docs/SPEC_CHANGES.md の6節）。設定しなければ、AIは呼ばず集計も保存しない。

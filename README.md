# 年越し終電

> 年を越したはずなのに、次の停車駅は「12月32日」。

大晦日の終電にひとり取り残された乗客が、切符を調べて時刻の謎を解き、2027年の元日駅へ降りる一人用ブラウザ脱出ゲーム。企画資料「年越し終電 アプリケーション仕様書 v1.0（2026.12.14 設計案）」にもとづいて実装した。

## ユキの終電（ハッカソン版）

![12月32日、車掌のユキが待つ車内](docs/screenshots/yuki.jpg)

アプリを開くと「12/32」を掲げた列車の起動ロゴが出て、「ゲームを始める」画面に進む。座席の切符を拾い、車掌のユキと12駅を巡る。3駅ごとに雪夜の港、桜の水彩、波の版画、元日の朝へと車窓が移る。駅のユキを押すと3段階のヒント。12駅の印がそろったら、切符の発車時刻を頼りに扉の錠を開ける。

[起動ロゴ](docs/screenshots/sp-0-splash.jpg) · [ゲームを始める](docs/screenshots/sp-0-title.jpg) · [スマホの駅画面](docs/screenshots/yuki-station.jpg) · [降車後の記念乗車券](docs/screenshots/yuki-end.jpg) · [発表メモ](docs/SUBMISSION.md)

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

起動ロゴ → 「ゲームを始める」 → S1 車内を調べる → **路線図の12駅（2026年1月〜12月）を順にたどる** → S2 切符を裏返す → S3 錠に「発車の1分後」を入力 → S4 解錠・元日の朝 → S5 ホームに降りて記念乗車券を受け取る。
1車両・結末1つ。制限時間・登録・課金なし。初期状態は消音。

### 起動ロゴと「ゲームを始める」画面

| 起動ロゴ（スマホ） | ゲームを始める（スマホ） |
| --- | --- |
| ![](docs/screenshots/sp-0-splash.jpg) | ![](docs/screenshots/sp-0-title.jpg) |

- 起動ロゴは最短1.8秒表示し、車内画像の先読みが終わってから開始画面へ進む。タップ・Enter・Space で早送りできる
- 開始画面のボタンは常に「ゲームを始める」。途中の記録があるときは、その下に「前回の続き（N駅通過）から再開します。」のように再開位置を示す
- タイトルとボタンは折り返さず、案内文は文の区切りでだけ折り返す（幅320〜1280pxで確認）
- 視差効果を減らす設定ではアニメーションを止め、ロゴの表示も0.6秒に縮める
- 画像の読み込みに失敗したときは、ボタンを押したあとに従来どおり「再読み込み」「文字で続ける」を出す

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
npm test           # 判定・保存・受け口・開始画面の回帰テスト（Node 標準 node:test、TypeScript をそのまま実行）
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
| `src/core/intro.ts` | 開始画面の案内文（途中の記録の有無で変える） |
| `src/core/ticket.ts` | AI出題の切符の検査と、端末判定に切り替えた理由の表示 |
| `src/core/memory.ts` | ユキに預ける言葉と13月駅の条件・折句の検証 |
| `src/core/telemetry.ts` | 匿名の記録の組み立てと、サーバーでの検査 |
| `src/core/hint-policy.ts` | AIヒントの依頼の検査・AIへの指示・返事の検査（答えの漏れを捨てる） |
| `src/ui/net.ts` | `/api/*` の呼び出し（失敗・時間切れは固定ヒントで続行） |
| `api/route.ts`, `api/hint.ts`, `api/chat.ts`, `api/result.ts` | Vercel Functions の入口（出題・錠のヒント・会話・匿名集計） |
| `server/` | 受け口の本体、Adaption Labs の呼び出し、Upstash Redis（REST）の数え上げ |
| `src/ui/intro.ts` | 起動ロゴと「ゲームを始める」画面（ゲームより前面に重ね、先読みの完了を待つ） |
| `src/ui/conductor.ts`, `src/ui/chat.ts`, `src/ui/epilogue.ts` | ユキの台詞と出題の選定、会話画面、13月駅 |
| `src/ui/app.ts` | 画面（S1〜S5、メニュー、台詞、文字版、読み込み失敗・記録破損の表示） |
| `src/ui/audio.ts` | Web Audio で合成する走行音・解錠音・波音（音源ファイルなし） |
| `public/assets/` | 起動ロゴの列車（`splash.webp`）、車内・小鳥（`*.webp`）、12か月の駅の背景（`months/1〜12.webp`）、扉・切符・錠・夜景・朝景（`*.svg`）。数字や操作印は焼き込まない |
| `tools/generate-scenery.mjs` | 夜景・朝景 SVG の生成（固定シード） |
| `tools/e2e-check.cjs`, `tools/ending-check.cjs` | ブラウザでの通し確認スクリプト（全体／13月駅） |

v1.0 では認証・サーバー・外部AI・位置情報・端末時計を使わなかった。v1.1 案ではサーバーと外部AIを使うが、どちらも無くても固定ヒントで最後まで遊べる。書体は Google Fonts（Noto Sans JP／Shippori Mincho）で、読めない場合は端末の書体で表示する。

サーバー向けのファイル（`server/`、`api/`、それらが読む `src/core` の一部）は Vercel のビルドに合わせて `./x.js` の形で import する。テストでは `tests/resolve-ts.mjs` が同名の `.ts` に読み替える。

## 公開

Vercel に配置する（Framework Preset: Vite、Build: `npm run build`、Output: `dist`、`api/` は Functions になる）。
AIヒントと集計を使うときは、Vercel の環境変数に `ADAPTION_API_KEY`、`UPSTASH_REDIS_REST_URL`・`UPSTASH_REDIS_REST_TOKEN`、`RATE_LIMIT_SALT` を設定する（一覧は docs/SPEC_CHANGES.md の6節）。設定しなければ、AIは呼ばず集計も保存しない。

## 車掌のユキと話す

車内の小鳥か、画面上部・駅の台詞横の「ユキと話す」を押すと、小鳥のAI車掌ユキと会話できる。電球の「ヒント」は謎解きの手助け専用。候補は下書きに入り、送信ボタンまたはEnterで送る。改行はShift＋Enter。ヒントと会話は別で、会話によって駅の採点・ヒント数・鍵の入力は変わらない。

`/api/chat` は質問240文字まで、直近2往復、現在の場面を受け付ける。会話本文はゲームの保存データやログに書き込まない。サーバーからAdaptionへのリクエストではツール、記憶、自己改善、応答保存をオフにする。AIの助言は正解を保証しない。

会話専用の `ADAPTION_CHAT_MODEL` は既定で `stack/qwen3-8-27b-1` を使う。出題用の ADAPTION_MODEL は変更しない。既存のAPIキー、RATE_LIMIT_SALT、Redisを使用する。1接続元につき10分12回、全体でUTC日付ごとに100回まで。CHAT_DAILY_LIMIT で全体上限を変更し、0で会話を停止できる。AI_HINTS=off は会話も停止する。

### 挑戦切符の生成・共有

元日駅の「挑戦切符を作る」では、今の周回で出題から正解まで記録した謎を、誤答回数×3＋ヒント回数×2＋解答時間（分、最大3）の順に推薦する。同点の場合は早い月が先。別の元問題も選べる。「問題を生成する」を押したときだけ、元問題と同じ解法の派生問題をAdaptionに問い合わせる。該当する根拠行がなければ、新しいリンクは発行せず別の候補に切り替える。

生成して保存された問題は、一覧非掲載の状態で「共有リンクをコピー」から送れる。「みんなの挑戦切符に公開する」を押すと一覧に載り、「公開を解除する」で一覧から外れる。公開解除後も一度発行したURLから挑戦できる。公開設定の変更は、作成時のブラウザーのCookieが残っている間に行える。

「みんなの挑戦切符」はメニューや作成後の問題画面から開ける。挑戦人数は、その問題で「挑戦する」を押したブラウザーの数。同じブラウザーで問題を開き直した場合は、使用済みヒントや回答結果を再表示する。新しいURLからは保存済みの問題を取得し、正解と解説は回答後に返す。旧式の `#challenge=v1.…` リンクも端末内で遊べる。この旧形式には発行時から問題と答えが含まれており、公開一覧や挑戦人数の記録には対応していない。

#### ローカル接続の設定

1. 使用を許可された Upstash Redis データベースを選び、Upstash の **Connect** で REST URL と REST Token を確認する。運用時はプレビューと本番で別のデータベースを使う。
2. Git 管理外の `.env.local` に次のサーバー用環境変数を設定する。既存ゲームのカウンター用変数とは別に設定し、`VITE_` 接頭辞は付けない。

   | 環境変数 | 設定 |
   | --- | --- |
   | `CHALLENGE_REDIS_REST_URL` | 使用するデータベースの HTTPS REST URL |
   | `CHALLENGE_REDIS_REST_TOKEN` | 同じデータベースの書き込み可能な REST トークン |
   | `RATE_LIMIT_SALT` | 回数制限に使うサーバー専用のランダムな秘密値 |
   | `ADAPTION_API_KEY` | 生成 Stack を利用できる API キー |
   | `ADAPTION_CHALLENGE_MODEL` | Adaption が示す生成 Stack の `model_id`。例 `stack/glm-5-2-2` |
   | `ADAPTION_CHALLENGE_DATASET_ID` | 本番データセットの明示指定。省略時は生成 Stack に接続したデータセットを検索 |
   | `CHALLENGE_ORIGIN_IDS` | 対応確認済みの本編問題IDをカンマ区切りで指定（任意）。例 `station-v1:2:classic,station-v1:2:guide`。省略時は記録済みの問題を候補にし、生成時に根拠を確認 |
   | `CHALLENGE_DAILY_LIMIT` | Adaption 呼び出しの全体日次上限。省略時は60回、0で停止。接続元ごとの上限は10分6回。再生成も1回と数える |

3. `npm run dev` を再起動する。ゲーム画面からテストするか、次のコマンドで作成と共有URLの取得を確認する。Cookieを使った公開切り替えはゲーム画面から試せる。

   ```sh
   curl -i http://localhost:5173/api/challenge/generate \
     -H 'Content-Type: application/json' \
     --data '{"originPuzzleId":"station-v1:2:classic","wrongCount":2,"hintCount":1,"answerMs":85000}'
   ```

   HTTP `201` が返す `sharePath` をゲームのURLに付け、別ブラウザーから開く。共有URLを受け取る側は、公開されているゲームのURLを使う。Redisが未設定の場合は `503 storage_not_configured` を返し、問題生成は行わない。

Vercel で検証する場合はプレビューのサーバー環境に同じ変数を設定する。生成 Function は最大130秒（Fluid Compute を前提）。利用枠の確認と Adaption への問い合わせを含む生成処理には、初回と再生成を合わせて110秒の上限を設ける。画面は最大120秒、生成中の経過時間を表示する。

JSON の構文や形式を確認できない場合は、残り時間と利用枠があれば同じリクエスト内で1回だけ自動再生成する。ログ `challenge.generation_summary` の `firstOutcome` が `success` の割合で初回成功率を確認できる。`retryOutcome` が記録されたリクエストのうち `success` の割合で再生成成功率を、初回が実行されたリクエストのうち `finalOutcome` が `success` の割合で再生成込みの生成成功率を確認できる。`no_data` は別の結果として記録され、保存の失敗は `challenge.save_failed` に同じ `requestId` で記録される。

検索結果の行には `fact_id`、`month`（整数または「2月」など）、`category` と、生成に使える根拠事実が必要。`factId`、`対象月`、`分野` などの列名にも対応する。月と分野は本編の分類と合わせる。固定問題と暗号の分類・解法、およびAI出題の「暦」「時刻」は `src/core/puzzle-history.ts` で定義する。行の解法が元問題に合わない場合は、生成せず `no_data` を返すよう Adaption に指示する。

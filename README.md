# 年越し終電

> 年を越したはずなのに、次の停車駅は「12月32日」。

[ゲームを始める](https://da-syutsu-game.vercel.app/) · [遊び方](#遊び方) · [挑戦切符](#挑戦切符) · [開発](#開発) · [プライバシー](public/privacy.html)

2026年の12か月を12の駅に見立てた、一人用のブラウザ脱出ゲームです。小鳥の車掌ユキと一年の出来事を振り返り、2027年の元日駅を目指します。降車後は、自分が苦戦した謎をもとに新しい三択問題を作り、友達に挑戦切符として渡せます。

![12月32日、車掌のユキが待つ車内](docs/screenshots/yuki.jpg)

## 遊び方

1. **切符を拾う。** 座席の切符を調べ、天井の路線図から1月の「新春の駅」へ進みます。
2. **12駅を巡る。** 各駅の掲示を読んで回答します。謎に詰まったら「ヒント」、自由に相談したいときは「ユキと話す」を選びます。
3. **扉を開ける。** 12駅の印がそろったら、切符の発車時刻を手がかりに4桁の錠を解きます。条件を満たすと、解錠後に13月駅にも立ち寄れます。
4. **元日駅で降りる。** 記念乗車券を受け取り、気に入った問題から挑戦切符を作れます。

燃料は誤答で8ポイント、ヒントで4ポイント減り、駅を通過すると3ポイント戻ります。残量が少なくなると車窓は吹雪に変わります。0%でも最後まで遊べます。降車時の記念乗車券は残量70%以上で金、30%以上70%未満で銀、30%未満で普通です。

| 起動時の列車 | ゲーム開始 | 3月・野球の駅 |
| --- | --- | --- |
| ![12月32日の終電](docs/screenshots/sp-0-splash.jpg) | ![ゲームを始める画面](docs/screenshots/sp-0-title.jpg) | ![車掌に相談できる駅の問題画面](docs/screenshots/yuki-station.jpg) |

## 挑戦切符

| 元日駅で記念乗車券を受け取る | 挑戦切符の元問題を選ぶ |
| --- | --- |
| ![記念乗車券と降車後の操作](docs/screenshots/yuki-end.jpg) | ![おすすめの元問題と解答記録](docs/screenshots/challenge.jpg) |

画像はローカルで撮影した画面例です。進行状況と挑戦切符の候補にはテストデータを使用しています。

元日駅の「挑戦切符を作る」で、今回の周回で正解まで記録できた駅の問題を選びます。おすすめ順は **誤答数 × 3 ＋ ヒント数 × 2 ＋ 解答時間（分、最大3分）** の高い順です。同点なら早い月が先で、ほかの候補も選べます。

「問題を生成する」を押すと、元問題のID、誤答数、ヒント数、解答時間をサーバーに送ります。Adaption が元の謎と同じ解き方の問題を作ります。根拠となるデータが見つからないときはリンクを発行できないため、別の候補を選んでください。

| やりたいこと | 操作と結果 |
| --- | --- |
| 友達に送る | 「共有リンクをコピー」で `/challenge/<id>` のURLを取得します。作成直後は一覧に載りませんが、URLを知っている人は遊べます。 |
| 一覧に載せる | 「みんなの挑戦切符に公開する」を選びます。ほかの人はメニューの「みんなの挑戦切符」から探せます。 |
| 一覧から外す | 作成時のCookieが残っているブラウザーで「公開を解除する」を選びます。**発行済みのURLは引き続き有効です。** |
| 問題に挑む | 「挑戦する」を押し、必要に応じて最大3段階のヒントを使います。回答後に正解と解説が返ります。 |

挑戦人数は「挑戦する」を押したブラウザー単位で数えます。同じCookieが残っていれば、再訪時に使用済みヒントや回答結果を確認できます。旧形式の `#challenge=v1.…` は問題と答えを含む端末内のリンクで、公開一覧や人数集計には対応していません。

## 車掌のユキと話す

車内の小鳥か、画面上部・駅の台詞横の「ユキと話す」を押すと、小鳥のAI車掌ユキと会話できる。電球の「ヒント」は謎解きの手助け専用。候補は下書きに入り、送信ボタンまたはEnterで送る。改行はShift＋Enter。ヒントと会話は別で、会話によって駅の採点・ヒント数・鍵の入力は変わらない。

`/api/chat` は質問240文字まで、直近2往復、現在の場面と預けた言葉を受け付ける。会話本文はゲームの保存データやログに書き込まない。サーバーからAdaptionへのリクエストではツール、記憶、自己改善、応答保存をオフにする。AIの助言は正解を保証しない。

### ユキの記憶と13月駅

「ユキと話す」で返信を受け取ったあと、自分の発言（80文字以内）を3件まで預けられる。選んだ言葉と場所、会話回数、隠し駅で解いた合言葉はタブの sessionStorage に保存する。「忘れる」で選択を解除し、再乗車で全件を消す。

言葉を預ける、会話を2往復する、12駅を駅ヒントなしで通過する、のどれかを満たすと解錠後に13月駅が現れる。折句は3行の頭文字を検証してから出題する。最後の問いは140文字までで空欄可。詩と手紙はそれぞれ明示操作で /api/chat に送信し、会話と同じ利用枠を使う。障害時は端末版で進行可能。自由回答と手紙は再読み込みで消える。

## 開発

Node.js 22.18以上を使用します。リポジトリのルートで実行してください。

```bash
npm install
npm run dev        # 開発サーバー
npm test           # 判定・保存・受け口・開始画面の回帰テスト（Node 標準 node:test、TypeScript をそのまま実行）
npm run build      # 型チェック + 本番ビルド（dist/）
npm run preview    # ビルド結果の確認
```

`npm run dev` は [vite.config.mjs](vite.config.mjs) の開発用ミドルウェアで本編と挑戦切符のAPIを処理します。`npm run preview` は静的ビルドの確認用です。外部サービスを設定しなくても本編の謎解きは進められます。進行はブラウザーの `localStorage` に保存され、降車後の匿名集計は送信に同意した場合だけ行います。

### 挑戦切符の動作確認

- 外部APIを呼ばずに検証する場合は `npm test` を実行します。候補の推薦、共有リンク、生成・公開・回答のテストが含まれます。
- 実際の生成は外部送信と利用料が発生し得ます。下記の設定後に生成し、別ブラウザーでリンクを開いて回答します。作成側で一覧への公開と解除を試し、解除後もURLから開けることを確認します。

### 挑戦切符の設定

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

取り込み用のデータは `data/challenge-dataset.csv`（生成: `python3 -I tools/build-challenge-dataset.py <元CSV> data`）。Adaption では検索対象のテキスト列に `search_text` を選ぶ。各行に `fact_id: …` などを行形式で入れてあり、検索結果が本文テキストだけでも照合できる。件数と検算の結果は `data/report.txt`、除外した行は `data/excluded.csv`。

## 本編の設定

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
| HINT_DAILY_LIMIT / AI_HINTS | 錠のヒント用上限は別枠。AI_HINTS=off で出題・錠のAIヒント・会話・挑戦切符の生成を停止 |

[公式 Responses API](https://docs.adaptionlabs.ai/api/resources/responses/methods/create) を使用。モデルの出力例は `{"mode":"classic","kind":"weekday","day":12,"step":5}`。kind は weekday/date/remaining/clock、day は1〜19、step は1〜9の整数。形式だけの回答でも guide/classic/cipher なら既存問題を選ぶ。実モデルは別途用意し、外部ツール不要の構成で使う。APIキーだけ設定すると従来の錠ヒントは既定モデルを使うため、モデルIDと同時に設定する。

**確認方法**　1月を解き、ブラウザーの開発者ツールで `/api/route` の応答を確認します。`source: "ai"` はモデルからの提案、`source: "local"` は端末での選択を示します。形式のみの提案では既存問題を使います。

**障害時**　設定不足や時間切れの場合も端末側で次の問題を選びます。前駅で誤答またはヒントが2回以上なら案内の多い形式、誤答・ヒントなしで15秒以内なら3駅ごとの節目に暗号、それ以外は通常問題です。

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

### 会話と手紙

会話専用の `ADAPTION_CHAT_MODEL` は既定で `stack/qwen4-35b-a3b` を使う。出題用の ADAPTION_MODEL は変更しない。既存のAPIキー、RATE_LIMIT_SALT、Redisを使用する。1接続元につき10分12回、全体でUTC日付ごとに100回まで。CHAT_DAILY_LIMIT で全体上限を変更し、0で会話を停止できる。AI_HINTS=off は会話も停止する。

ビルド後、dist を 127.0.0.1:4188 で配信し、Playwright と Chromium がある環境で CHROME_BIN に実行ファイルを指定して node tools/ending-check.cjs を実行すると、外部推論なしで4画面幅の確認ができる。

## 構成

| パス | 役割 |
| --- | --- |
| `src/core/game.ts` | 進行判定。状態と操作から次の状態を返す純粋関数 `step()`、次の難しさ `nextLevel()` |
| `src/core/months.ts` | 2026年 12か月の駅（掲示・問い・答え・3段ヒント、答えの正規化、称号、所要時間の表示） |
| `src/core/puzzles.ts` | 問題3種（発車時刻・問い・正解・3段ヒント）と時刻の正規化 |
| `src/core/save.ts` | `localStorage` の `lastTrain.v4` への保存・検査（v1〜v3 の引き継ぎ）、同意・AIヒント設定 |
| `src/core/intro.ts` | 開始画面の案内文（途中の記録の有無で変える） |
| `src/core/ticket.ts` | 出題条件の検査と暦・時刻からの問題生成 |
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
| `src/core/puzzle-history.ts` | 周回中の問題履歴と推薦順の計算 |
| `src/ui/challenge.ts` | 挑戦切符の作成、共有、一覧、回答画面 |
| `api/challenge/` | `generate` は生成、`list` は一覧取得、`play` は開始・ヒント・回答、`publish` は掲載状態の変更 |
| `server/challenge-api.ts`、`server/challenge.ts`、`server/challenge-store.ts` | リクエスト処理、Adaptionでの生成、Redisへの保存と集計 |

サーバー向けのファイル（`server/`、`api/`、それらが読む `src/core` の一部）は Vercel のビルドに合わせて `./x.js` の形で import する。テストでは `tests/resolve-ts.mjs` が同名の `.ts` に読み替える。

## 公開

Vercel に配置する（Framework Preset: Vite、Build: `npm run build`、Output: `dist`、`api/` は Functions になる）。

[vercel.json](vercel.json) で `/challenge/:id` を `/index.html` に書き換えます。共有URLを直接開く場合にもこの設定が必要です。挑戦切符の保存と利用制限には専用の `CHALLENGE_REDIS_REST_*` を使います。本編用のRedis設定だけでは生成できません。

## ShipLab Hackathon（第2回）

- 作品名：年越し終電
- キャッチコピー：年を越したはずなのに、次の停車駅は「12月32日」。2026年から脱出せよ。
- 「2026」との関係：2026年の大晦日が終わらない列車から、2027年元日の駅に降りる。解錠で「2026年からの脱出」
- 技術・アイデア・完成度への対応、提出物、発表の流れは [docs/SUBMISSION.md](docs/SUBMISSION.md)

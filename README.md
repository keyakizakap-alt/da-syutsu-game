# 年越し終電

> 年を越したはずなのに、次の停車駅は「12月32日」。

大晦日の終電にひとり取り残された乗客が、切符を調べて時刻の謎を解き、2027年の元日駅へ降りる一人用ブラウザ脱出ゲーム。企画資料「年越し終電 アプリケーション仕様書 v1.0（2026.12.14 設計案）」にもとづいて実装した。

| PC（S1 車内） | PC（S3 謎解き） | スマホ（S3・ダーク） |
| --- | --- | --- |
| ![](docs/screenshots/pc-1-s1.jpg) | ![](docs/screenshots/pc-2-s3.jpg) | ![](docs/screenshots/sp-2-s3-dark.jpg) |

## ShipLab Hackathon（第2回）

- 作品名：年越し終電
- キャッチコピー：年を越したはずなのに、次の停車駅は「12月32日」。2026年から脱出せよ。
- 「2026」との関係：2026年の大晦日が終わらない列車から、2027年元日の駅に降りる。解錠で「2026年からの脱出」
- 技術・アイデア・完成度への対応、提出物、発表の流れは [docs/SUBMISSION.md](docs/SUBMISSION.md)

## 遊び方の流れ

S1 車内を調べる → **2026年スタンプを3つ集める** → S2 切符を裏返す → S3 錠に「発車の1分後」を入力 → S4 解錠・元日の朝 → S5 ホームに降りて記念乗車券を受け取る。
1車両・結末1つ。制限時間・登録・課金なし。初期状態は消音。

### 改訂 v1.2 案：2026年スタンプラリー

扉の錠は、車内で「2026年のスタンプ」を3つ集めると開けられる。

| スタンプ | 場所 | 謎 |
| --- | --- | --- |
| 午（丙午の暦） | 中吊り広告 | 「2025年は乙巳。今年は、その次。」十干と十二支の輪を回して 2026年の干支「丙午（ひのえうま）」に合わせる |
| 木（大晦日） | 座席の手帳 | 「2026年1月1日（木）」から、平年365日の大晦日の曜日（木曜）を選ぶ |
| 2026（2026探し） | 網棚の札・つり革・座席の刺しゅう・床の銘板 | 車内に隠れた 2・0・2・6 を4つ見つける。見つけるたびに 2026 の小話（2026=2×1013、1/1 は木曜 など） |

- 2026 を散りばめた：列車名「年越し2026号」、切符「20号車 26番・運賃 2,026円」、中吊り広告「六十年に一度の火の馬の年」、2026 DIARY
- クリア時間・ヒント・ミスから称号（丙午の駿馬／大晦日の名車掌／ゆく年の旅人／くる年の乗客）を付けた記念乗車券「2026 → 2027」を出し、「記録をシェア」で共有できる
- 丙午は「60年に一度の火の馬の年」という前向きな意味だけを使う（迷信には触れない）

| 車内とスタンプ欄（PC） | 丙午の暦（PC） | 大晦日の手帳（スマホ・ダーク） | 記念乗車券（PC） |
| --- | --- | --- | --- |
| ![](docs/screenshots/pc-8-rally.jpg) | ![](docs/screenshots/pc-9-eto.jpg) | ![](docs/screenshots/sp-5-calendar.jpg) | ![](docs/screenshots/pc-10-memento.jpg) |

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
| `src/core/rally.ts` | 2026年スタンプラリー（干支・曜日・隠れた数字の判定、称号、所要時間の表示） |
| `src/core/puzzles.ts` | 問題3種（発車時刻・問い・正解・3段ヒント）と時刻の正規化 |
| `src/core/save.ts` | `localStorage` の `lastTrain.v3` への保存・検査（v1・v2 の引き継ぎ）、同意・AIヒント設定 |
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

# 年越し終電

> 年を越したはずなのに、次の停車駅は「12月32日」。

大晦日の終電にひとり取り残された乗客が、切符を調べて時刻の謎を解き、2027年の元日駅へ降りる一人用ブラウザ脱出ゲーム。企画資料「年越し終電 アプリケーション仕様書 v1.0（2026.12.14 設計案）」にもとづいて実装した。

| PC（S1 車内） | PC（S3 謎解き） | スマホ（S3・ダーク） |
| --- | --- | --- |
| ![](docs/screenshots/pc-1-s1.jpg) | ![](docs/screenshots/pc-2-s3.jpg) | ![](docs/screenshots/sp-2-s3-dark.jpg) |

## 遊び方の流れ

S1 車内を調べる → S2 切符を裏返す → S3 錠に「発車の1分後」を入力 → S4 解錠・元日の朝 → S5 ホームに降りる。
1車両・1問・結末1つ。制限時間・登録・課金なし。初期状態は消音。

## 開発

```bash
npm install
npm run dev        # 開発サーバー
npm test           # 判定・保存の回帰テスト（Node 標準 node:test、TypeScript をそのまま実行）
npm run build      # 型チェック + 本番ビルド（dist/）
npm run preview    # ビルド結果の確認
```

Node 22.18 以上（型注釈の除去を標準で使うため）。

## 構成

| パス | 役割 |
| --- | --- |
| `src/core/game.ts` | 進行判定。状態と操作から次の状態を返す純粋関数 `step()` |
| `src/core/save.ts` | `localStorage` の `lastTrain.v1` への保存・検査・保存不可時のメモリ続行 |
| `src/ui/app.ts` | 画面（S1〜S5、メニュー、台詞、文字版、読み込み失敗・記録破損の表示） |
| `src/ui/audio.ts` | Web Audio で合成する走行音・解錠音・波音（音源ファイルなし） |
| `public/assets/*.svg` | 車内・扉・切符・錠・小鳥・夜景・朝景を別素材として用意（数字や操作印は焼き込まない） |
| `tools/generate-scenery.mjs` | 夜景・朝景 SVG の生成（固定シード） |
| `tools/e2e-check.cjs` | ブラウザでの通し確認スクリプト |

認証・サーバー・外部AI・位置情報・端末時計は使わない。外部への通信は Google Fonts（Noto Sans JP／Shippori Mincho）の読み込みのみで、読めない場合は端末の書体で表示する。

## 公開

静的サイトとして Vercel にそのまま配置できる（Framework Preset: Vite、Build: `npm run build`、Output: `dist`）。

# 画像1枚で、広告動画。

写真やチラシを1枚わたすだけで、SNS 用の縦の広告動画（10.5〜15秒）ができる道具です。
動きはコードで描くので、動画を作るAIは使いません。

- 見本の棚のページ: https://akiyoshisan1218.github.io/recipe-shelf/
- リポジトリ: https://github.com/akiyoshisan1218/recipe-shelf

## 中身
| 場所 | 何か |
|---|---|
| `index.html` | 見本の棚。12業種の「わたした画像」と「できた動画」を並べたページ |
| `try.html` | 自分の画像で試すページ。画像は端末の中だけで動き、どこにも送られません |
| `RECIPE.md` | AIに渡す手順書（レシピ）。画像を見て型とデザインを選び、入力を書き、書き出して点検するまで |
| `types/`・`lib/` | 動きを描く型のコード。書体（`lib/fonts/`）もここに同梱 |
| `tools/` | 書き出し・ページを開く・点検の道具（Node.js） |
| `samples/`・`out/m??_*.json` | 見本12本の入力（画像と、AIが書いた入力のJSON） |
| `shelf/` | 棚と試すページの見た目・動き・見本の動画 |

## 棚のページの見方
1. 一番上で3本の見本が自動で流れます（音なし）
2. 「わたした物と、できた動画」に、見本ごとに「わたした物」（画像と添えた一言）と「できた動画」が並びます。動画をタップすると音つきで見られます
3. 上のボタン（すべて・飲食・美容・健康 など）で業種をしぼりこめます
4. 各見本の「この形で試す」を押すと、同じ型とデザインを選んだ状態で試すページが開きます
5. 見本の下の「見本に無い画像で試した結果」は、見本に無い画像を用意して、AIにレシピだけをわたして作らせた記録です（作ったのは別のAI（Codex）と Claude。本数はページに出ます）。見本（きれいにできた例）と違い、うまくいかなかった所もそのまま載せ、AIが付けた点数（10点満点）と良かった所・弱かった所を並べています
6. この段の中身は `tools/build-tried.mjs` が試した記録（`results.json`・`videos/`・`inputs/`）から `shelf/media/tried/` と `shelf/media/tried.js` に作ります（`node tools/build-tried.mjs <記録の場所>`。ffmpeg と Python の Pillow・fontTools を使います）

## 自分の画像で試す
`try.html` を開いて、
1. 画像の種類（告知の画像／商品の写真／お店の写真）を選ぶ
2. 画像を入れる（見本の画像でも試せます）
3. 動画の下で画面のデザイン（ゲーム画面風も）を選び、文字を打ちこむ
4. 「動画を保存する」で、効果音つきの動画を保存できます

## レシピをAIに渡す
パソコンの中のファイルを読み書きできるAI（コーディング用のAIなど）に、このフォルダを開いてもらい、次のように頼みます。

> RECIPE.md を読んで、その手順で動画を作ってください。画像は cake.png です。添える言葉は「新作のいちごショート、580円。土日限定。オトアソブ珈琲店」です。

- 渡すのは **画像1枚と一言** だけです。写真のときは、商品の名前や値段など、動画に入れたい言葉を添えます
- AIは画像を見て入力のJSONを書き、`tools/render.mjs` で書き出し、点検用のコマを自分の目で見てから渡します
- 画像や添えた言葉に無い値段・日付・場所・店の名前は作りません

## 手元で動かすのに要る物
- Node.js（確かめた版: 22）
- ffmpeg と ffprobe（PATH が通っていること。書き出しと点検で使う）
- Chromium（Playwright が使う。環境変数 `CHROME_PATH` で指すか、Playwright の置き場（Windows なら `%LOCALAPPDATA%\ms-playwright`）に入っている物を自動で探します）

```
cd tools
npm ci
cd ..
node tools/serve.mjs          # http://127.0.0.1:8000/ で棚、/try.html で試すページ（ポートは node tools/serve.mjs 8080 のように変えられる）
node tools/render.mjs out/m03_mug.json --mp4 out/m03_mug.mp4 --sfx --sheet out/m03_mug_sheet.jpg   # 見本を1本書き出す
```

書き出した物は `out/` に出ます（`out/` は見本の入力JSON以外を Git に入れません）。
棚の動画を作り直す道具 `tools/build-shelf.mjs` は、上の物に加えて Python（Pillow・fontTools）を使います。**走らせる前に、見本12本を全部 `out/<名前>.mp4` に書き出しておく**こと（無い見本は棚から外され、その動画・画像も `shelf/media/` から消されます）。

## 見本について
見本の店は、作った人の屋号を付けた架空の店です（ワークショップのチラシの催しだけは実在し、作った人が共同主催しています）。見本の画像は、画像を作るAIで用意しました。

## ライセンス
- 道具のコード（`types/`・`lib/`・`tools/`・`shelf/`・各ページ）: MIT License（`LICENSE`）
- 見本の画像・動画（`samples/`・`shelf/media/`）: 見本として置いています。ほかの用途に使うときは作者に確認してください
- 同梱の書体: SIL Open Font License 1.1（`lib/fonts/OFL-*.txt`）
- 同梱の mp4-muxer（`lib/vendor/`）: MIT License（`lib/vendor/mp4-muxer.LICENSE`）
- 詳しくは `LICENSE` と `THIRD_PARTY_LICENSES.md`

作った人: オトアソブ

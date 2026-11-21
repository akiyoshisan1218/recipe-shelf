# 同梱の書体

端末の書体に頼らず、ページ（index.html）と書き出し（tools/render.mjs）で同じ字形を出すために同梱している。
すべて SIL Open Font License 1.1（各 `OFL-*.txt`）。取得元は Google Fonts のリポジトリ（https://github.com/google/fonts の `ofl/` 以下）、2026-11-20 取得。
どの書体にも Reserved Font Name の宣言は無い。字は削っていない（入力は任意の言葉なので）。TTF を fontTools で woff2 に詰め直しただけで、字形・名前は変えていない。

| ファイル | 書体 | 太さ | 使う所 | 容量 | 元 | ライセンス |
|---|---|---|---|---|---|---|
| ZenMaruGothic-Medium.woff2 | Zen Maru Gothic | 500 | やさしい（yasashii）の小さい字 | 1.59MB | ofl/zenmarugothic | OFL-zenmarugothic.txt |
| ZenMaruGothic-Bold.woff2 | Zen Maru Gothic | 700 | やさしいの見出し・商品名 | 1.62MB | ofl/zenmarugothic | OFL-zenmarugothic.txt |
| DelaGothicOne-Regular.woff2 | Dela Gothic One | 400（極太） | 元気（genki）の字すべて | 1.19MB | ofl/delagothicone | OFL-delagothicone.txt |
| ZenOldMincho-SemiBold.woff2 | Zen Old Mincho | 600 | 上質（joushitsu）の小さい字 | 2.20MB | ofl/zenoldmincho | OFL-zenoldmincho.txt |
| ZenOldMincho-Bold.woff2 | Zen Old Mincho | 700 | 上質の見出し・商品名 | 2.20MB | ofl/zenoldmincho | OFL-zenoldmincho.txt |
| Oswald-wght.woff2 | Oswald（可変 200〜700） | 400〜700 | 値段の数字（0-9 , . だけ） | 0.07MB | ofl/oswald | OFL-oswald.txt |

合計 約8.5MB。日本語の3書体は漢字 6,682字（JIS 第1・第2水準を含む）。Dela Gothic One は 7,654字。
Oswald に無い全角の「￥」「〜」は数字の組みから外し、雰囲気の書体で描く。

登録する名前は端末の書体と混ざらないよう独自にしている（`RS-Maru`／`RS-Gothic`／`RS-Mincho`／`RS-Num`）。読み込みは `lib/fonts.js` の `loadFonts()`。

## game 型（レトロRPGの画面）だけが使う書体（2026-11-20 追加）
| ファイル | 書体 | 太さ | 使う所 | 容量 | 元 | ライセンス |
|---|---|---|---|---|---|---|
| DotGothic16-Regular.woff2 | DotGothic16（Fontworks） | 400 | game 型の字すべて（数字も） | 0.50MB | ofl/dotgothic16（元の版 fontworks-fonts/DotGothic16 e44ca7b） | OFL-dotgothic16.txt |

SIL Open Font License 1.1。Reserved Font Name の宣言は無い。2026-11-20 取得。TTF を fontTools で woff2 に詰め直しただけで、字形・名前は変えていない（9,362字形、JIS 第1・第2水準の漢字を含む）。
登録名は `RS-Dot`。他の書体と違い `lib/fonts.js` の一覧には入れず、`lib/game/dot.js` の `loadDot()` が game 型の setup で読む（読めないと console にエラーを出す）。
書体に「▶」が無いので、▶ ▼ ！ カーソル ★ はドットの図形として描く。全角1字＝1em・半角＝0.5em の等幅。

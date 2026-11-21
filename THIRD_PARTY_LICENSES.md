# 同梱・利用している他者の物のライセンス

このリポジトリの道具のコードのライセンスは `LICENSE` を見てください（MIT License）。ここには、他者が作って同梱・利用している物を並べます。

## 1. 書体（`lib/fonts/`）— SIL Open Font License 1.1
どれも Google Fonts のリポジトリ（`ofl/` 以下）から取得し、TTF を woff2 に詰め直しただけです（字形・名前は変えていない。Reserved Font Name の宣言はどれにも無い）。各書体の著作権表示と OFL 全文は、書体と同じフォルダの `OFL-*.txt` に入っています。

| ファイル | 書体 | 著作権表示 | ライセンス本文 |
|---|---|---|---|
| `ZenMaruGothic-Medium.woff2`・`ZenMaruGothic-Bold.woff2` | Zen Maru Gothic | Copyright 2021 The Zen Maru Gothic Project Authors (https://github.com/googlefonts/zen-marugothic) | `lib/fonts/OFL-zenmarugothic.txt` |
| `ZenOldMincho-SemiBold.woff2`・`ZenOldMincho-Bold.woff2` | Zen Old Mincho | Copyright 2021 The Zen Old Mincho Project Authors (https://github.com/googlefonts/zen-oldmincho) | `lib/fonts/OFL-zenoldmincho.txt` |
| `DelaGothicOne-Regular.woff2` | Dela Gothic One | Copyright 2020 The Dela Gothic Project Authors (https://github.com/syakuzen/DelaGothic) | `lib/fonts/OFL-delagothicone.txt` |
| `DotGothic16-Regular.woff2` | DotGothic16 | Copyright 2020 The DotGothic16 Project Authors (https://github.com/fontworks-fonts/DotGothic16) | `lib/fonts/OFL-dotgothic16.txt` |
| `Oswald-wght.woff2` | Oswald | Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont) | `lib/fonts/OFL-oswald.txt` |

詳しい取得元・使う所は `lib/fonts/README.md`。

## 2. mp4-muxer（`lib/vendor/mp4-muxer.mjs`）— MIT License
試すページの「動画を保存する」で mp4 を組み立てるのに使う。npm の `mp4-muxer` 5.2.2 の `build/mp4-muxer.mjs` をそのまま同梱（中身は一致を確認済み）。ライセンス本文は `lib/vendor/mp4-muxer.LICENSE`:

```
MIT License

Copyright (c) 2023 Vanilagy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 3. `tools/` で npm から入れる物（リポジトリには入っていない）
`tools/package.json`・`package-lock.json` に書いてあり、`npm ci` で `tools/node_modules/` に入る。各パッケージのライセンス本文は、入った各フォルダの `LICENSE` にある。

| パッケージ | 版 | ライセンス | 何に使うか |
|---|---|---|---|
| playwright | 1.65.1 | Apache-2.0 | 書き出し・点検で Chromium を動かす |
| playwright-core | 1.65.1 | Apache-2.0 | playwright の本体 |
| mp4-muxer | 5.2.2 | MIT | 上の同梱版の元 |
| @types/dom-webcodecs | 0.1.19 | MIT | mp4-muxer が引く型定義 |
| @types/wicg-file-system-access | 2020.9.8 | MIT | mp4-muxer が引く型定義 |

書き出しには別に ffmpeg・ffprobe（端末に入っている物）と Chromium を使う。これらはリポジトリに含めていない。

---

## SIL Open Font License 1.1（全文。各 `OFL-*.txt` と同じ）

```
This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

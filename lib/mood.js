// 雰囲気（mood）。型は雰囲気で書体・動きの硬さ・色の使い方を切り替える。入力に無ければ yasashii。
//   yasashii やさしい: 丸ゴ、弾みは小さく柔らかい、地は明るく余白多め（菓子・パン・花）
//   genki    元気    : 極太ゴシック、強く当たって大きく弾む、accent を面で大きく使う（揚げ物・セール・子ども向け）
//   joushitsu 上質   : 明朝、ゆっくり長く・行き過ぎはほぼ無し、生成りの地に細い罫線（器・酒・革・和菓子）
const fam = (f) => `"${f}", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif`;
export const MOODS = {
  yasashii: {
    key: 'yasashii',
    head: { fam: fam('RS-Maru'), wt: 700 }, body: { fam: fam('RS-Maru'), wt: 500 },
    num: { fam: `"RS-Num", ${fam('RS-Maru')}`, wt: 500 },
    // 動き: squash=激突のつぶれ、shake=揺れの幅（u比）、over=行き過ぎ（outBack の強さ）、jolt=カットの跳ね、swing=札の揺れ、slow=長さの倍率、dust=粉の数
    m: { squash: 0.045, shake: 0.011, over: 1.1, jolt: 0.55, swing: 0.6, slow: 1.0, dust: 9, spinOver: 0.12 },
    panel: 'bg', slant: 0.04, align: 'left', radius: 0.5,
  },
  genki: {
    key: 'genki',
    // 極太（Dela）は大きい字だけ。小さい字（本文・札の小さい字・店の名前）は丸ゴの太字（つぶれない）
    head: { fam: fam('RS-Gothic'), wt: 400 }, body: { fam: fam('RS-Maru'), wt: 700 }, small: { fam: fam('RS-Maru'), wt: 700 },
    num: { fam: `"RS-Num", ${fam('RS-Gothic')}`, wt: 700 },
    m: { squash: 0.11, shake: 0.03, over: 2.4, jolt: 1.5, swing: 1.5, slow: 0.82, dust: 16, spinOver: 0.3 },
    panel: 'accent', slant: 0.08, align: 'left', radius: 0.15,
  },
  joushitsu: {
    key: 'joushitsu',
    head: { fam: fam('RS-Mincho'), wt: 700 }, body: { fam: fam('RS-Mincho'), wt: 600 },
    num: { fam: `"RS-Num", ${fam('RS-Mincho')}`, wt: 300 },
    m: { squash: 0.01, shake: 0.004, over: 0.25, jolt: 0.2, swing: 0.25, slow: 1.35, dust: 5, spinOver: 0.03 },
    panel: 'bg', slant: 0, align: 'center', radius: 0, rule: true,
  },
};
// 字の大きさで書体を選ぶ: 元気の極太は u の 7% 未満では小さい字用の書体にする（他の雰囲気は head のまま）
export const SMALL_K = 0.07;
export const faceFor = (M, size, u) => (M.small && size < SMALL_K * u ? M.small : M.head);
export const moodKey = (m) => (MOODS[m] ? m : 'yasashii');
export const moodOf = (I) => MOODS[moodKey(I && I.mood)];

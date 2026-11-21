// 同梱の書体を読み込む（ブラウザの中だけで呼ぶ。最上位で document や FontFace に触らない＝Node でも import できる）。
// 端末の書体と混ざらないよう独自の名前で登録する。使う太さを全部読み終えてから返す（未読み込みだと canvas は黙って代替書体で測る）。
export const FACES = [
  { family: 'RS-Maru', file: 'ZenMaruGothic-Medium.woff2', weight: '500' },
  { family: 'RS-Maru', file: 'ZenMaruGothic-Bold.woff2', weight: '700' },
  { family: 'RS-Gothic', file: 'DelaGothicOne-Regular.woff2', weight: '400' },
  { family: 'RS-Mincho', file: 'ZenOldMincho-SemiBold.woff2', weight: '600' },
  { family: 'RS-Mincho', file: 'ZenOldMincho-Bold.woff2', weight: '700' },
  { family: 'RS-Num', file: 'Oswald-wght.woff2', weight: '200 700' },
];
let loading = null;
export function loadFonts() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return Promise.resolve([]);
  if (loading) return loading;
  loading = Promise.all(FACES.map(async (f) => {
    const face = new FontFace(f.family, `url(${new URL('./fonts/' + f.file, import.meta.url).href}) format("woff2")`, { weight: f.weight });
    await face.load();
    document.fonts.add(face);
    return `${f.family} ${f.weight}`;
  }));
  return loading;
}
// 読み込めたかを確かめる（書き出しのログ用）
export function fontsReady() {
  if (typeof document === 'undefined') return {};
  return Object.fromEntries([['RS-Maru', 700], ['RS-Gothic', 400], ['RS-Mincho', 700], ['RS-Num', 600]]
    .map(([f, w]) => [f, document.fonts.check(`${w} 100px "${f}"`, 'あ漢1')]));
}

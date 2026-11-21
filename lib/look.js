// 画像の形と色を読む（中身は読まない）。「AIなしで作る」はこの色をそのまま使う。
import { inkOn, contrast } from './kit.js';

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export function photoLook(img) {
  const iw = img.width, ih = img.height;
  const r = iw / ih;
  const format = r < 0.8 ? '9:16' : r > 1.25 ? '16:9' : '1:1';
  const c = makeCanvas(48, 48);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data;
  const bins = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    bins.set(k, (bins.get(k) || 0) + 1);
  }
  const tops = [...bins.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => [(k >> 8) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17]);
  const lum = ([a, b, e]) => 0.3 * a + 0.59 * b + 0.11 * e;
  const sat = ([a, b, e]) => Math.max(a, b, e) - Math.min(a, b, e);
  const hex = (v) => `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const bg = tops[0];
  const accent = tops.filter((v) => sat(v) > 80 && Math.abs(lum(v) - lum(bg)) > 50)[0] || tops.find((v) => sat(v) > 40) || bg;
  const bgHex = hex(bg);
  // 文字色は地の色に対して読める方（4.5:1 を下回る組み合わせは出さない）
  const ink = inkOn(bgHex, lum(bg) > 128 ? '#111111' : '#FFFFFF');
  return { format, colors: { bg: bgHex, ink, accent: hex(accent) }, readable: contrast(ink, bgHex) };
}

// チラシ（notice）の「面の色」。accent は「一番目立つ色」（値段の赤など、面積の小さい差し色のことがある）なので、
// 色面・札・線にそのまま使うとチラシの主な色と喧嘩する。画像の中で面積の一番大きい色み（地の色を除く）を測り、
// accent の色みがそれより明らかに少なく（面積が半分未満）色相が離れているときだけ、面の色を主な色に替える。
// 返す: { field, ratio, share, dist }。field は替える色（替えないときは null）。画像ごとに1回だけ測る。写真の型は使わない。
const fieldMemo = new WeakMap();
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx / 255];
};
const rgbOf = (s) => { const m = String(s).replace('#', ''); const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0); };
export function flyerField(img, colors) {
  const key = colors.bg + '|' + colors.accent;
  let byImg = fieldMemo.get(img);
  if (byImg && byImg.has(key)) return byImg.get(key);
  if (!byImg) { byImg = new Map(); fieldMemo.set(img, byImg); }
  let out = { field: null };
  try {
    const N = 64, c = makeCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data;
    const bg = rgbOf(colors.bg);
    const bins = new Array(12).fill(0), px = [];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if ((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2 < 3600) continue; // 地の色は数えない
      const [h, s, v] = hsv(r, g, b);
      if (s < 0.3 || v < 0.2) continue; // 色みの無い画素（白・黒・灰）は数えない
      const k = Math.floor(h / 30) % 12;
      bins[k]++; px.push([k, r, g, b, s, v]);
    }
    const tot = N * N;
    const fam = (k) => bins[(k + 11) % 12] + bins[k] + bins[(k + 1) % 12]; // 隣り合う3つ（90°）を1つの色みとして数える
    let top = 0;
    for (let k = 1; k < 12; k++) if (fam(k) > fam(top)) top = k;
    const [ah, as, av] = hsv(...rgbOf(colors.accent));
    const ak = Math.floor(ah / 30) % 12;
    const dist = Math.min(Math.abs(ak - top), 12 - Math.abs(ak - top));
    const ratio = fam(ak) / Math.max(1, fam(top)), share = fam(top) / tot;
    out = { field: null, ratio, share, dist };
    if (as >= 0.3 && av >= 0.2 && dist >= 2 && ratio < 0.6 && share >= 0.1) {
      // 主な色みの中で、面・札に使える濃さと鮮やかさの画素の一番多い色（4bit に丸めて数える）
      const inFam = px.filter((p) => Math.min(Math.abs(p[0] - top), 12 - Math.abs(p[0] - top)) <= 1);
      const pick = (lo) => {
        const m = new Map();
        for (const p of inFam) {
          if (p[4] < 0.35 || p[5] < 0.3 || p[5] > lo) continue;
          const q = ((p[1] >> 4) << 8) | ((p[2] >> 4) << 4) | (p[3] >> 4);
          const e = m.get(q) || [0, 0, 0, 0];
          e[0]++; e[1] += p[1]; e[2] += p[2]; e[3] += p[3]; m.set(q, e);
        }
        const best = [...m.values()].sort((a, b) => b[0] - a[0])[0];
        return best && best[0] >= 4 ? best.slice(1).map((v) => Math.round(v / best[0])) : null;
      };
      const rgb = pick(0.8) || pick(1.01);
      if (rgb) out.field = '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* 画素が読めない（別の場所の画像など）ときは替えない */ }
  byImg.set(key, out);
  return out;
}

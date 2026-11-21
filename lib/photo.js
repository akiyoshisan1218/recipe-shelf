// 文字の無い写真の型（product・shop）が共通で使う部品。最上位で document や OffscreenCanvas に触らない（Node でも読める）。
// 画像の下ごしらえ／入力の整理／尺の表／主役を切らずに置くカメラ／空いている帯／網目での変形と遠近／揺れ
import { clamp, lerp, rng, inkOn, textOn, stripEmoji, hasEmoji } from './kit.js';
import { moodKey } from './mood.js';
import { loadFonts } from './fonts.js';

// ---------- 尺（要点の数で決まる） ----------
// 要点0〜1個＝10.5秒、2個＝12.5秒、3個＝15秒
export const durationFor = (n) => (n <= 1 ? 10.5 : n === 2 ? 12.5 : 15);

// ---------- 画像の下ごしらえ ----------
export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function shrink(src, w, h) {
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 > w) {
    cw = Math.round(cw / 2); ch = Math.round(ch / 2);
    const c = makeCanvas(cw, ch); c.getContext('2d').drawImage(cur, 0, 0, cw, ch); cur = c;
  }
  const c = makeCanvas(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)));
  c.getContext('2d').drawImage(cur, 0, 0, c.width, c.height);
  return c;
}
function placeholder(colors) {
  const W = 1024, H = 1536, c = makeCanvas(W, H), x = c.getContext('2d');
  const r = rng(11);
  x.fillStyle = colors.bg; x.fillRect(0, 0, W, H);
  x.fillStyle = colors.ink; x.globalAlpha = 0.12;
  for (let i = 0; i < 18; i++) x.fillRect(r() * W, r() * H, W * 0.12, W * 0.12);
  x.globalAlpha = 1;
  x.fillStyle = colors.accent; x.beginPath(); x.ellipse(W * 0.5, H * 0.55, W * 0.32, H * 0.2, 0, 0, Math.PI * 2); x.fill();
  return c;
}
export function build(src) {
  const iw = src.width, ih = src.height;
  return { img: src, iw, ih, soft: shrink(src, iw / 6, ih / 6), tiny: shrink(src, iw / 40, ih / 40) };
}
const imgCache = new WeakMap();
const phCache = new Map();
export function assets(input, colors, state) {
  if (state && state.assets) return state.assets;
  if (input.image && typeof input.image === 'object') {
    if (!imgCache.has(input.image)) imgCache.set(input.image, build(input.image));
    return imgCache.get(input.image);
  }
  const k = JSON.stringify(colors);
  if (!phCache.has(k)) phCache.set(k, build(placeholder(colors)));
  return phCache.get(k);
}
export const setupAssets = async (input, colors) => { await loadFonts(); return { assets: input.image && typeof input.image === 'object' ? build(input.image) : build(placeholder(colors)) }; };

// ---------- 入力の整理 ----------
export function normRect(r, d) {
  if (!r || typeof r !== 'object') return d;
  const x = clamp(+r.x || 0), y = clamp(+r.y || 0);
  return { x, y, w: clamp(+r.w || d.w, 0.02, 1 - x), h: clamp(+r.h || d.h, 0.02, 1 - y) };
}
export function emojiFields(input = {}) {
  const out = [];
  for (const k of ['hook', 'title', 'name', 'cta']) if (hasEmoji(input[k])) out.push(k);
  (input.points || []).forEach((p, i) => { if (p && (hasEmoji(p.label) || hasEmoji(p.value))) out.push(`points[${i}]`); });
  return out;
}
const squash = (s) => String(s || '').replace(/\s+/g, '');
export const DEFAULT_SUBJECT = { x: 0.15, y: 0.2, w: 0.7, h: 0.6 };
// 共通の項目。同じ言葉が2か所に入っていたら後ろを空にする（title と name が同じ店名など）
export function normCommon(input = {}) {
  const colors = { bg: '#FFFFFF', ink: '#111111', accent: '#E8452C', ...(input.colors || {}) };
  const clean = (s) => stripEmoji(s ?? '');
  const points = (input.points || []).filter((p) => p && (p.label || p.value))
    .map((p) => ({ label: clean(p.label), value: clean(p.value) })).filter((p) => p.value).slice(0, 3);
  let hook = clean(input.hook), title = clean(input.title), name = clean(input.name), cta = clean(input.cta);
  if (title && squash(hook) === squash(title)) hook = '';
  if (name && squash(name) === squash(title)) name = '';
  const subject = normRect(input.subject, DEFAULT_SUBJECT);
  return { colors, hook, title, name, cta, points, np: points.length, subject, mood: moodKey(input.mood) };
}
// onAccent: accent の色面に載せる字の色（白か ink の差が大きい方。kit.js の textOn で3つの型とも同じ決まり）
export function palette(c) {
  const ink = inkOn(c.bg, c.ink);
  return { bg: c.bg, ink, accent: c.accent, onAccent: textOn(c.accent, ink) };
}

// ---------- 揺れ・振り子 ----------
export const wobble = (t, w = 14, d = 4) => (t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(w * t));
export const swing = (t, a0, w = 5, d = 1.1) => (t <= 0 ? 0 : a0 * Math.exp(-d * t) * Math.sin(w * t));
export function shake(t, t0, amp, seed = 1) {
  const s = t - t0;
  if (s < 0 || s > 0.6) return [0, 0];
  const k = Math.exp(-9 * s) * amp;
  return [Math.sin(s * 71 + seed) * k, Math.cos(s * 57 + seed * 3) * k];
}
export function shakes(t, list, amp, seed = 1) {
  let x = 0, y = 0;
  for (const t0 of list) { const [a, b] = shake(t, t0, amp, seed + t0); x += a; y += b; }
  return [x, y];
}

// ---------- 遠近と網目 ----------
// カメラから f の距離に置いた画面へ (x,y,z) を写す。z が大きいほど奥
export const persp = (x, y, z, cx, cy, f) => {
  const s = f / Math.max(f * 0.08, f + z);
  return [cx + x * s, cy + y * s];
};
// src の [u0,v0]-[u1,v1]（0〜1）を網目に割って pos(s,q) の位置へ貼る。shade(s,q) は正なら白・負なら黒を重ねる
export function mesh(ctx, src, [u0, v0, u1, v1], nx, ny, pos, shade) {
  const W = src.width, H = src.height;
  const P = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push(pos(i / nx, j / ny));
  const at = (i, j) => P[j * (nx + 1) + i];
  const du = (u1 - u0) / nx, dv = (v1 - v0) / ny;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      if (!a || !b || !c || !d) continue;
      const ax = (b[0] - a[0] + d[0] - c[0]) / 2, ay = (b[1] - a[1] + d[1] - c[1]) / 2;
      const bx = (c[0] - a[0] + d[0] - b[0]) / 2, by = (c[1] - a[1] + d[1] - b[1]) / 2;
      const ox = (a[0] + b[0] + c[0] + d[0]) / 4, oy = (a[1] + b[1] + c[1] + d[1]) / 4;
      ctx.save();
      ctx.transform(ax, ay, bx, by, ox - (ax + bx) / 2, oy - (ay + by) / 2);
      const sx = (u0 + i * du) * W, sy = (v0 + j * dv) * H, sw = du * W, sh = dv * H;
      // 継ぎ目が見えないよう、少しだけ大きく貼る
      ctx.drawImage(src, sx, sy, sw, sh, -0.015, -0.015, 1.03, 1.03);
      if (shade) {
        const s = shade((i + 0.5) / nx, (j + 0.5) / ny);
        if (s) {
          ctx.fillStyle = s > 0 ? `rgba(255,255,255,${clamp(s)})` : `rgba(20,14,8,${clamp(-s)})`;
          ctx.fillRect(-0.015, -0.015, 1.03, 1.03);
        }
      }
      ctx.restore();
    }
  }
}

// ---------- 写真を置くカメラ ----------
// カメラ = { cx, cy（画像の中の注視点 0〜1）, s（拡大）, ax, ay（画面のどこに置くか）, r（回転） }
export const camRect = (A, c) => ({ x: c.ax - c.cx * A.iw * c.s, y: c.ay - c.cy * A.ih * c.s, w: A.iw * c.s, h: A.ih * c.s });
export const rectOnScreen = (A, c, r) => {
  const R = camRect(A, c);
  return { x: R.x + r.x * R.w, y: R.y + r.y * R.h, w: r.w * R.w, h: r.h * R.h };
};
export function camTransform(ctx, A, c) {
  ctx.translate(c.ax, c.ay); ctx.rotate(c.r || 0); ctx.scale(c.s, c.s); ctx.translate(-c.cx * A.iw, -c.cy * A.ih);
}
export function mixCam(a, b, k) {
  return {
    cx: lerp(a.cx, b.cx, k), cy: lerp(a.cy, b.cy, k),
    s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), k)),
    ax: lerp(a.ax, b.ax, k), ay: lerp(a.ay, b.ay, k), r: lerp(a.r || 0, b.r || 0, k),
  };
}
// 範囲 box の中に写真を置く。主役 r が box に収まる最大の大きさ（margin の余白つき）で、写真が box を覆えるならそれを優先。
// 主役が端に寄っていても切らない。写真が box を覆えない所はぼけた地になる（その割合を blur で返す）
export function heroCam(A, r, box, { margin = 0.06, prefer = 'auto', minFree = 0, safe = null, maxBlur = 1 } = {}) {
  const cover = Math.max(box.w / A.iw, box.h / A.ih);
  const fitW = (box.w * (1 - margin * 2)) / (r.w * A.iw);
  const fitH = (box.h * (1 - margin * 2)) / (r.h * A.ih);
  let s = Math.min(cover, fitW, fitH);
  const place = (s) => {
    const iw = A.iw * s, ih = A.ih * s;
    const pos = (len, boxStart, boxLen, rc, rl) => {
      // 主役の中心を box の中心へ。写真が box より大きければ端を外に出さない。小さければ空きが片側に寄る置き方を選ぶ
      const want = boxStart + boxLen / 2 - (rc + rl / 2) * len;
      if (len >= boxLen) return clamp(want, boxStart + boxLen - len, boxStart);
      return null;
    };
    let x = pos(iw, box.x, box.w, r.x, r.w);
    let y = pos(ih, box.y, box.h, r.y, r.h);
    const opts = [];
    const xs = x != null ? [x] : [box.x, box.x + box.w - iw, box.x + (box.w - iw) / 2];
    const ys = y != null ? [y] : [box.y, box.y + box.h - ih, box.y + (box.h - ih) / 2];
    for (const xx of xs) for (const yy of ys) {
      // 主役が box からはみ出す置き方は捨てる
      const rx = xx + r.x * iw, ry = yy + r.y * ih;
      const out = Math.max(0, box.x - rx) + Math.max(0, rx + r.w * iw - box.x - box.w) + Math.max(0, box.y - ry) + Math.max(0, ry + r.h * ih - box.y - box.h);
      const sub = { x: rx, y: ry, w: r.w * iw, h: r.h * ih };
      const free = freeBands(sub, safe || box);
      opts.push({ x: xx, y: yy, out, free, best: free[0] ? free[0].h : 0 });
    }
    const want = prefer === 'top' ? (f) => (f.free.find((b) => b.side === 'top') || { h: 0 }).h : prefer === 'bottom' ? (f) => (f.free.find((b) => b.side === 'bottom') || { h: 0 }).h : (f) => f.best;
    opts.sort((p, q) => p.out - q.out || want(q) - want(p));
    return { ...opts[0], iw, ih };
  };
  let pl = place(s);
  // 空きの帯が足りないときは少し引く（ぼけた地が box の3割を超えない範囲で）
  for (let k = 0; k < 8 && minFree && pl.best < minFree; k++) {
    const s2 = s * 0.94;
    const p2 = place(s2);
    if (blurShare(p2, box) > 0.3) break;
    s = s2; pl = p2;
  }
  // ぼけた地が maxBlur を超えるときは、主役の端が少し切れても大きくする（店全体など、切れても困らない物だけに使う）
  for (let k = 0; k < 30 && blurShare(pl, box) > maxBlur; k++) { s *= 1.04; pl = place(s); }
  const c = { cx: 0.5, cy: 0.5, s, ax: pl.x + pl.iw / 2, ay: pl.y + pl.ih / 2, r: 0 };
  return { cam: c, blur: blurShare(pl, box), free: pl.free };
}
function blurShare(pl, box) {
  const ix = Math.max(0, Math.min(pl.x + pl.iw, box.x + box.w) - Math.max(pl.x, box.x));
  const iy = Math.max(0, Math.min(pl.y + pl.ih, box.y + box.h) - Math.max(pl.y, box.y));
  return 1 - (ix * iy) / (box.w * box.h);
}
// 主役の矩形 sub を避けた、上と下の空いた帯（safe の中だけ）。大きい順
export function freeBands(sub, safe, pad = 0) {
  const out = [];
  const topH = sub.y - pad - safe.y;
  if (topH > 0) out.push({ side: 'top', x: safe.x, y: safe.y, w: safe.w, h: topH });
  const bt = sub.y + sub.h + pad;
  const botH = safe.y + safe.h - bt;
  if (botH > 0) out.push({ side: 'bottom', x: safe.x, y: bt, w: safe.w, h: botH });
  return out.sort((a, b) => b.h - a.h);
}
// 範囲 r が box を埋める大きさ（元画像の1pxが画面で cap px を超えない）。r が中央に来るよう置き、写真の端が box の内側に入らないようずらす
export function detailCam(A, r, box, cap, rot = 0) {
  let s = Math.min(Math.max(box.w / (r.w * A.iw), box.h / (r.h * A.ih)) * 0.92, cap);
  s = Math.max(s, Math.max(box.w / A.iw, box.h / A.ih));
  const iw = A.iw * s, ih = A.ih * s;
  const ax = box.x + box.w / 2, ay = box.y + box.h / 2;
  let cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  cx = clamp(cx, box.w / 2 / iw, 1 - box.w / 2 / iw);
  cy = clamp(cy, box.h / 2 / ih, 1 - box.h / 2 / ih);
  return { cx, cy, s, ax, ay, r: rot };
}
export const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
export const inflate = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

// 写真の背景（ぼかした写真を地の色で薄めたもの）
export function backdrop(ctx, A, w, h, P, drift = 0) {
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const s = Math.max(w / A.iw, h / A.ih) * 1.3;
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.translate(w / 2 + drift, h / 2); ctx.scale(s, s); ctx.translate(-A.iw / 2, -A.ih / 2);
  ctx.drawImage(A.tiny, 0, 0, A.iw, A.ih);
  ctx.restore();
  ctx.fillStyle = `rgba(${hex(P.bg)},0.4)`; ctx.fillRect(0, 0, w, h);
}
const hex = (c) => { const m = String(c || '#fff').replace('#', ''); const v = m.length === 3 ? m.split('').map((x) => x + x).join('') : m.padEnd(6, '0'); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0).join(','); };
// 枠 box の中に、ぼかした写真で地を敷いてからカメラの写真を描く（写真が box を覆えない所はぼけた地になる）
// flat=true: 写真が覆わない所をぼかした写真でなく地の色の平らな面にする（product が使う。既定は今までどおり）
export function photoIn(ctx, A, box, cam, P, blur = 0, flat = false) {
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
  if (flat) {
    ctx.fillStyle = P.bg; ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih); ctx.restore();
    ctx.restore();
    return;
  }
  const s = Math.max(box.w / A.iw, box.h / A.ih) * 1.15;
  ctx.save();
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2); ctx.scale(s, s); ctx.translate(-A.iw / 2, -A.ih / 2);
  ctx.drawImage(A.tiny, 0, 0, A.iw, A.ih);
  ctx.restore();
  ctx.fillStyle = `rgba(${hex(P.bg)},0.35)`; ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.save();
  camTransform(ctx, A, cam);
  if (blur < 0.99) ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
  if (blur > 0.01) { ctx.globalAlpha = Math.min(1, blur); ctx.drawImage(A.soft, 0, 0, A.iw, A.ih); }
  ctx.restore();
  ctx.restore();
}

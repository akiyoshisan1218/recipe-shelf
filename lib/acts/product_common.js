// product の決め技（peel・shatter・layers）が共通で使う部品。types/product.js の slam の部品を写した物（slam 側は触らない）。
// 3つの決め技とも、写真は画面いっぱい（白い縁の板にしない）。締めの頭の絵は「平らな写真＋札」にそろえ、lib/closing.js へ切り替えずに渡す。
// 最上位で document に触らない（Node でも import できる）。draw は t だけで絵が決まる。
import { clamp, lerp, prog, ease, wrapJa, textUnits, rgba } from '../kit.js';
import { drawClosing, setF, wOf, fill, niceWrap } from '../closing.js';
import { tagBlock, drawNameRule, nameRuleH, shade } from '../parts.js';
import { normRect, normCommon, heroCam, camRect, camTransform, photoIn as photoInB } from '../photo.js';

export const MAXCH = 14;
export const CAP_PX = 2.5;          // 寄りの上限: 元画像の1pxが画面（幅1080のとき）で何pxまで
const ZOOM_W = 0.8, ZOOM_H = 0.6;   // 見せ場の矩形を画面の幅8割・高さ6割に収まる所まで寄せる
export { shade };

// ---------- 入力（slam と同じ決まり） ----------
function autoDetails(s) {
  return [
    { x: s.x + s.w * 0.3, y: s.y, w: s.w * 0.4, h: s.h * 0.4 },
    { x: s.x, y: s.y + s.h * 0.35, w: s.w * 0.5, h: s.h * 0.4 },
    { x: s.x + s.w * 0.45, y: s.y + s.h * 0.5, w: s.w * 0.5, h: s.h * 0.45 },
  ].map((r) => normRect(r, r));
}
export function normInputP(input = {}) {
  const C = normCommon(input);
  const given = (input.details || []).filter((r) => r && typeof r === 'object').slice(0, 3).map((r) => normRect(r, { w: 0.2, h: 0.2 }));
  const details = given.length ? given : autoDetails(C.subject);
  return { ...C, details, nd: details.length, start: C.subject };
}

// ---------- 割り付け（画面いっぱいの写真） ----------
export function layoutFull(w, h, A, I, { minFree = 0.16 } = {}) {
  const u = Math.min(w, h);
  const B = { x: 0, y: 0, w, h };
  const safe = { x: 0.05 * w, y: 0.1 * h, w: 0.9 * w, h: 0.78 * h };
  const H = heroCam(A, I.subject, B, { margin: 0.05, minFree: minFree * h, safe });
  const pad = u * 0.03;
  const zb = H.free[0] || { x: safe.x, y: safe.y, w: safe.w, h: 0.12 * h, side: 'top' };
  const Z = { x: zb.x + pad, y: zb.y + pad * 0.6, w: zb.w - 2 * pad, h: Math.max(u * 0.08, zb.h - pad * 1.2), side: zb.side };
  const cap = (CAP_PX * w) / 1080;
  const cover = Math.max(B.w / A.iw, B.h / A.ih) * 1.01;
  const L = { w, h, u, B, safe, hero: H.cam, Z, cap, cover, free: H.free, A, I };
  L.details = I.details.map((d) => zoomCamP(A, d, B, cap, cover));
  L.sub = subOnScreen(A, L.hero, I.subject);
  return L;
}
export const subOnScreen = (A, cam, r) => { const R = camRect(A, cam); return { x: R.x + r.x * R.w, y: R.y + r.y * R.h, w: r.w * R.w, h: r.h * R.h }; };
// 見せ場のカメラ（slam の zoomCam と同じ決まり）
export function zoomCamP(A, r, B, cap, cover) {
  const want = Math.min((B.w * ZOOM_W) / (r.w * A.iw), (B.h * ZOOM_H) / (r.h * A.ih));
  const s = Math.max(Math.min(want, cap), cover);
  return { ...centerCamP(A, r.x + r.w / 2, r.y + r.h / 2, s, B), rx: r.x + r.w / 2, ry: r.y + r.h / 2, capped: want > cap, share: (Math.max(r.w * A.iw, r.h * A.ih) * s) / Math.min(B.w, B.h) };
}
export function centerCamP(A, cx, cy, s, B) {
  const iw = A.iw * s, ih = A.ih * s;
  const fx = iw > B.w ? clamp(cx, B.w / 2 / iw, 1 - B.w / 2 / iw) : 0.5;
  const fy = ih > B.h ? clamp(cy, B.h / 2 / ih, 1 - B.h / 2 / ih) : 0.5;
  return { cx: fx, cy: fy, s, ax: B.x + B.w / 2, ay: B.y + B.h / 2, r: 0 };
}
// 主役の中心を画面の同じ所に留めたまま z 倍に寄るカメラ
export function zoomAbout(A, cam, I, z) {
  const R = camRect(A, cam);
  const sx = I.subject.x + I.subject.w / 2, sy = I.subject.y + I.subject.h / 2;
  return { cx: sx, cy: sy, s: cam.s * z, ax: R.x + sx * R.w, ay: R.y + sy * R.h, r: 0 };
}
// 写真を画面いっぱいに（写真が覆わない所は地の平らな色）
export const photoFull = (ctx, A, L, cam, P) => photoInB(ctx, A, L.B, cam, P, 0, true);
export function photoSoft(ctx, A, L, cam, P, soft = 0) {
  photoFull(ctx, A, L, cam, P);
  if (soft > 0.01) {
    ctx.save();
    ctx.beginPath(); ctx.rect(L.B.x, L.B.y, L.B.w, L.B.h); ctx.clip();
    camTransform(ctx, A, cam); ctx.globalAlpha = clamp(soft); ctx.drawImage(A.soft, 0, 0, A.iw, A.ih);
    ctx.restore();
  }
}

// ---------- 札の割り付け（slam の tagLayout と同じ。Z の中だけ） ----------
export function tagLayoutP(ctx, L, I, M, { gapK = 0.04, firstW = 0.62, otherW = 0.5 } = {}) {
  const Z = L.Z, n = I.np;
  if (!n) return [];
  const rows = n === 1 ? [[0]] : Z.h >= 0.13 * L.h ? [[0], n === 2 ? [1] : [1, 2]] : [I.points.map((_, i) => i)];
  const rowH = rows.length === 1 ? [Z.h] : [Z.h * 0.6, Z.h * 0.4];
  const out = [];
  let y = Z.y;
  const tilt = [-0.03, 0.04, -0.025];
  rows.forEach((row, ri) => {
    const H = rowH[ri] * 0.9;
    const per = (Z.w - (row.length - 1) * L.u * gapK) / row.length;
    const padX = H * 0.22, padY = H * 0.14;
    const mk = (i, big) => tagBlock(ctx, M, I.points[i], Math.min(per, Z.w * (i === 0 ? firstW : otherW)) - padX * 2, H - padY * 2, big, L.u);
    let cs = row.map((i) => mk(i, (i === 0 ? 0.2 : 0.13) * L.u));
    if (row.length > 1) { const m = Math.min(...cs.map((c) => c.s)); cs = row.map((i) => mk(i, m)); }
    const tags = row.map((i, j) => {
      const c = cs[j];
      const tw = c.w + padX * 2, th = c.h + padY * 2;
      return { i, w: tw, h: th, padX, padY, c, rot: tilt[i], y: y + (rowH[ri] - th) / 2 };
    });
    const used = tags.reduce((a, t) => a + t.w, 0) + (tags.length - 1) * L.u * gapK;
    let xx = Z.x + (Z.w - used) * (ri % 2 ? 0.78 : 0.22);
    tags.forEach((t) => { t.x = xx; xx += t.w + L.u * gapK; });
    out.push(...tags);
    y += rowH[ri];
  });
  return out;
}

// ---------- 大きな面に組む冒頭の一言と商品名（ステッカー・ガラスの面） ----------
// box の中に、店の名前（小・罫線）→ hook（大）→ 細い線 → 商品名（中）。どれも無ければ何も描かない（型が言葉を足さない）
export function faceText(ctx, L, M, I, box, ink, sub, { hookMax = 0.25, titleMax = 0.11, align } = {}) {
  const u = L.u;
  const al = align || (M.align === 'center' ? 'center' : 'left');
  const x = al === 'center' ? box.x + box.w / 2 : box.x;
  const items = [];
  if (I.name) {
    const nl = [I.name.replace(/\n/g, ' ')];
    const s = Math.min(u * 0.04, (box.w * 0.9 / wOf(ctx, nl, M.body, 100, 0.22)) * 100);
    items.push({ k: 'name', lines: nl, s, h: nameRuleH(nl, s), gap: u * 0.04 });
  }
  if (I.hook) {
    const lines = (I.hook.includes('\n') ? I.hook.split('\n') : textUnits(I.hook) > 7 && niceWrap(I.hook)) || wrapJa(I.hook, MAXCH);
    const s = Math.min(hookMax * u, (box.w / wOf(ctx, lines, M.head)) * 100, (box.h * 0.55) / (lines.length * 1.12));
    items.push({ k: 'hook', lines, s, h: lines.length * s * 1.12, gap: u * 0.035 });
  }
  if (I.title) {
    const lines = (I.title.includes('\n') ? I.title.split('\n') : textUnits(I.title) > 9 && niceWrap(I.title)) || wrapJa(I.title, MAXCH);
    const s = Math.min(titleMax * u, (box.w / wOf(ctx, lines, M.head)) * 100, (box.h * 0.3) / (lines.length * 1.14));
    items.push({ k: 'title', lines, s, h: lines.length * s * 1.14 + (I.hook ? u * 0.035 : 0), gap: 0 });
  }
  if (!items.length) return null;
  const total = items.reduce((a, it, i) => a + it.h + (i < items.length - 1 ? it.gap : 0), 0);
  let y = box.y + (box.h - total) / 2;
  for (const it of items) {
    ctx.fillStyle = it.k === 'name' ? sub : ink;
    if (it.k === 'name') drawNameRule(ctx, it.lines, x, y, it.s, M, sub, al, box.w, u);
    else if (it.k === 'hook') fill(ctx, it.lines, x, y, it.s, 1.12, M.head, al);
    else {
      let yy = y;
      if (I.hook) {
        ctx.fillStyle = ink;
        const lw = Math.max(1.5, u * 0.003), len = Math.min(box.w * 0.22, u * 0.16);
        ctx.fillRect(al === 'center' ? x - len / 2 : x, yy + u * 0.004, len, lw);
        yy += u * 0.035;
      }
      fill(ctx, it.lines, x, yy, it.s, 1.14, M.head, al);
    }
    y += it.h + it.gap;
  }
  return { top: box.y + (box.h - total) / 2, h: total };
}

// ---------- 締めへ渡す ----------
// cam: 締めの直前の写真のカメラ。over(ctx, pop): 札など写真に付いて消える物（直前の画面の座標で描く）
export function handoff(ctx, { A, L, P, I, lt, cam, over }) {
  const R = camRect(A, cam);
  drawClosing(ctx, {
    A, L: { w: L.w, h: L.h, u: L.u }, P, I, lt, from: R,
    opts: { frame: 0, clip: { x: 0, y: 0, w: L.w, h: L.h }, flat: true, overPhoto: over ? (c, pop) => over(c, pop) : undefined },
  });
}

// 締めの前のゆっくりした寄り（主役の中心へ）。len に応じて量を少し増やす（止まりに見せない）
export function pushCam(A, L, I, t, t0, t1) {
  const len = t1 - t0;
  if (len < 0.25 || t <= t0) return L.hero;
  const k = ease.inOut(prog(t, t0, len));
  const z = 1 + Math.min(0.06, 0.018 + 0.016 * len) * k;
  return zoomAbout(A, L.hero, I, z);
}

// 画面の揺れ（当たった瞬間から n コマだけ）
export function frameShake(u, amp, t, at, n = 3) {
  const f = Math.floor((t - at) * 30 + 1e-6);
  if (f < 0 || f >= n) return [0, 0];
  const a = amp * u;
  return [[a, -a * 0.6], [-a * 0.7, a * 0.45], [a * 0.3, -a * 0.15], [-a * 0.15, a * 0.1]][f] || [0, 0];
}
export const sq = (v) => String(v || '').replace(/\s+/g, '');
export { clamp, lerp, prog, ease, rgba, setF, wOf, fill };

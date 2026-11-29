// shop の決め技 album（プリントを1枚ずつ置く）。
//  0秒〜  木の机（上質は生成りの台紙）に、店の写真のプリントが上からそっと置かれる（影が締まる・少し滑って止まる）。
//         hook はプリントの下の白い縁に書いてある
//  次     見せ場（details）と入口（door）を切り出した小さなプリントが、斜めに重なって1枚ずつ置かれる（前の写真は下に残る）
//         要点は小さな紙の札が、テープで1枚ずつ写真の横に貼られる。置き場は入口・見せ場・avoid・hook の縁を避けて選ぶ
//  最後   全体の写真のプリントがもう1枚、一番上に真っすぐ置かれ、カメラがその写真に寄り切る。それがそのまま締めの写真になる
import { clamp, lerp, prog, ease, rgba, bestWrap, rng } from '../kit.js';
import { moodOf } from '../mood.js';
import { paperColors, paperShape, drawPaper, tagBlock, shade, fill, pasteState } from '../parts.js';
import { assets, palette, makeCanvas, overlap, inflate } from '../photo.js';
import { closeCues, closeTimes } from '../closing.js';
import { normShop, baseTimes, layoutOf, pickSpots, pickSpotsJoint, cachedSpots, spotKey, closeShop } from './shop_common.js';
import { tagFit } from './shop_common.js';

const MAXCH = 14;
const PAPER = '#FBF9F4';

function crops(I) {
  const list = [...I.details.map((r) => ({ r, kind: 'detail' })), { r: I.door, kind: 'door' }];
  if (list.length < 2) {
    const d = I.door;
    list.unshift({ r: { x: clamp(d.x - d.w * 0.9), y: clamp(d.y - d.h * 0.35), w: Math.min(1, d.w * 2.8), h: Math.min(1, d.h * 1.45) }, kind: 'mid' });
  }
  return list.slice(0, 3);
}
function timeline(I, M) {
  const { D, tClose } = baseTimes(I);
  const sl = M.m.slow;
  const drop = 0.42 * sl;
  const land0 = 0.45 * sl;
  const nS = crops(I).length;
  const nE = nS + I.np;
  const t1 = land0 + 1.0;
  let tFin = tClose - 1.25;
  const gap = Math.min(1.45, (tFin - t1) / nE);
  tFin = Math.min(tFin, t1 + nE * gap);
  const ev = Array.from({ length: nE }, (_, k) => t1 + k * gap);
  // 札があるときは、全体のプリントを置いたあと札とプリントを見せる一拍（hold）を置いてから寄る
  const hold = I.np ? clamp((tClose - tFin) * 0.32, 0.35, 0.9) : 0;
  return { D, tClose, sl, drop, land0, smalls: ev.slice(0, nS), notes: ev.slice(nS), tFin, nS, hold };
}
export const duration = (input = {}) => baseTimes(normShop(input)).D;

export function cues(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  const c = [{ t: 0, k: 'sheet' }, { t: TL.land0, k: 'flop' }];
  TL.smalls.forEach((t) => { c.push({ t: t - TL.drop * 0.6, k: 'sheet' }); c.push({ t, k: 'flop' }); });
  TL.notes.forEach((t) => c.push({ t, k: 'paste' }));
  c.push({ t: TL.tFin - TL.drop * 0.6, k: 'sheet' }, { t: TL.tFin, k: 'flop' }, { t: TL.tFin + (TL.hold ? TL.hold + 0.05 : 0.15), k: 'whoosh' });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M), CT = closeTimes(I);
  const out = [{ t: 0.1, why: '最初のプリントが降りる' }, { t: TL.land0 + 0.4, why: '置かれた・hook' }];
  TL.smalls.forEach((t, k) => out.push({ t: t + 0.4, why: `小さなプリント${k + 1}` }));
  TL.notes.forEach((t, k) => out.push({ t: t + 0.5, why: `札${k + 1}` }));
  out.push({ t: TL.tFin + 0.3, why: '全体の写真を置き直した' }, { t: TL.tClose - 0.05, why: '寄り切った（締めの直前）' }, { t: TL.tClose + CT.last + 0.3, why: '締め' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, TL.D - 0.05).toFixed(2) }));
}

// ---------- 机の上の配置（机の座標＝カメラが動かないときの画面の座標） ----------
function fitIn(ar, bw, bh) { return ar > bw / bh ? [bw, bw / ar] : [bh * ar, bh]; }
function cropRect(r, ar, A) {
  // 範囲を少し広げ、プリントの縦横比 ar（幅/高さ、画面の px で）に合わせる
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  let wpx = r.w * A.iw * 1.25, hpx = r.h * A.ih * 1.25;
  if (wpx / hpx > ar) hpx = wpx / ar; else wpx = hpx * ar;
  if (wpx > A.iw) { wpx = A.iw; hpx = wpx / ar; }
  if (hpx > A.ih) { hpx = A.ih; wpx = hpx * ar; }
  const w = wpx / A.iw, h = hpx / A.ih;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}
function scene(ctx, A, L, I, M, TL) {
  const { w, h, u } = L;
  const ar = A.iw / A.ih;
  // 最初のプリント（写真全体）。hook は下の白い縁に
  const sq = w > 0.75 * h; // 正方形に近い画面: 最初のプリントを左に大きく、小さなプリントを右の列に
  const [iw, ih] = sq ? fitIn(ar, 0.56 * w, 0.52 * h) : fitIn(ar, 0.8 * w, 0.36 * h);
  const b = u * 0.03;
  let hk = null, mb = b;
  if (I.hook) {
    hk = bestWrap(ctx, I.hook, iw * 0.88, 0.12 * h, 0.09 * u, M.head.wt, 1.16, MAXCH, M.head.fam);
    mb = hk.lines.length * hk.size * 1.16 + b * 1.6;
  }
  const pw = iw + 2 * b, ph = ih + b + mb;
  const main = { cx: sq ? 0.37 * w : w / 2, cy: sq ? Math.max(0.1 * h + ph / 2, 0.47 * h) : 0.085 * h + ph / 2, pw, ph, iw, ih, b, mb, rot: -0.025, crop: { x: 0, y: 0, w: 1, h: 1 }, hk, land: TL.land0, dir: -1, dl: TL.land0 + 0.02 };
  const mBot = main.cy + ph / 2;
  // 小さなプリント（見せ場・入口の切り出し）
  const cs = crops(I);
  // 小さなプリントは hook の縁を隠さない（縁より下に並べ、3枚目は右の写真の上に重ねる）
  const sw = sq ? Math.min(0.26 * w, 0.26 * h) : Math.min(0.33 * w, 0.17 * h);
  const shh = sw / 0.8 + u * 0.044;
  const yLow = Math.min(0.875 * h - shh / 2, mBot - u * 0.01 + shh / 2);
  const slots = sq ? [[0.8, 0.3, 0.07, 1], [0.78, 0.7, -0.06, -1], [0.62, 0.74, 0.05, 1]]
    : [[0.28, yLow / h, -0.07, -1], [0.72, (yLow + u * 0.02) / h, 0.06, 1], [0.8, (main.cy - mb / 2) / h, 0.08, 1]];
  const smalls = cs.map((c, k) => {
    const sar = 0.8;
    const siw = sw, sih = sw / sar, sb = u * 0.022;
    const [sx, sy, rot, dir] = slots[k];
    return { cx: sx * w, cy: sy * h, pw: siw + 2 * sb, ph: sih + 2 * sb, iw: siw, ih: sih, b: sb, mb: sb, rot, crop: cropRect(c.r, sar * (A.ih / A.iw) * (A.iw / A.ih), A), land: TL.smalls[k], dir };
  });
  // 置き直す全体の写真（真っすぐ・大きめ・白い縁は細め）
  const [fw, fh] = fitIn(ar, 0.86 * w, 0.6 * h);
  const fb = u * 0.022;
  const fin = { cx: w / 2, cy: 0.46 * h, pw: fw + 2 * fb, ph: fh + 2 * fb, iw: fw, ih: fh, b: fb, mb: fb, rot: 0, crop: { x: 0, y: 0, w: 1, h: 1 }, land: TL.tFin, dir: 1 };
  return { main, smalls, fin };
}
// プリントの写真の部分の矩形（机の座標・回転は無視した外接）
const imgRect = (p) => ({ x: p.cx - p.pw / 2 + p.b, y: p.cy - p.ph / 2 + p.b, w: p.iw, h: p.ih });
const partRect = (p, r) => { const R = imgRect(p), c = p.crop; return { x: R.x + ((r.x - c.x) / c.w) * R.w, y: R.y + ((r.y - c.y) / c.h) * R.h, w: (r.w / c.w) * R.w, h: (r.h / c.h) * R.h }; };

// ---------- カメラ（机の座標 → 画面） ----------
function camKeys(S, L, TL, notes = null) {
  const { w, h } = L;
  // 始めは最初のプリントに寄っていて、小さなプリントが増えるごとに引いて机を見せる
  const m = S.main, s0 = Math.min(1.32, (0.9 * w) / m.pw, (0.78 * h) / m.ph);
  const ks = [{ t: 0, fx: m.cx, fy: m.cy, s: s0 }];
  ks.push({ t: TL.land0 + 0.6, fx: m.cx, fy: m.cy, s: s0 * 1.03 });
  let fx = w / 2, fy = 0.48 * h, s = 1.0;
  const items = [...S.smalls.map((p) => ({ t: p.land, x: p.cx, y: p.cy })), ...TL.notes.map((t) => ({ t, x: w / 2, y: 0.5 * h }))].sort((a, b) => a.t - b.t);
  items.forEach((it, k) => {
    if (k === 0) { ks.push({ t: it.t + 0.45, fx: lerp(m.cx, it.x, 0.25), fy: lerp(m.cy, it.y, 0.5), s: 1.06 }); return; }
    fy = lerp(fy, it.y, 0.04); s += 0.012; ks.push({ t: it.t + 0.5, fx: w / 2 + (k % 2 ? 1 : -1) * w * 0.012, fy, s });
  });
  const F = imgRect(S.fin);
  if (notes && notes.length) {
    // 置き直した全体のプリントと札が両方、画面の上10%〜下12%の内側に見える所で一拍止まってから寄る（札をすぐ画面の外へ流さない）
    const f = S.fin, rs = [{ x: f.cx - f.pw / 2, y: f.cy - f.ph / 2, w: f.pw, h: f.ph }, ...notes];
    const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
    const x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
    const sU = Math.max(0.8, Math.min(s + 0.01, (0.92 * w) / (x1 - x0), (0.68 * h) / (y1 - y0)));
    const ux = (x0 + x1) / 2, uy = (y0 + y1) / 2 + (0.5 - 0.48) * h / sU;
    const hold = TL.hold || 0.35;
    ks.push({ t: TL.tFin + 0.1, fx: ux, fy: uy, s: sU });
    ks.push({ t: TL.tFin + hold, fx: ux, fy: uy, s: sU * 1.012 });
  } else ks.push({ t: TL.tFin + 0.1, fx: lerp(fx, F.x + F.w / 2, 0.6), fy: lerp(fy, F.y + F.h / 2, 0.6), s: s + 0.01 });
  ks.push({ t: TL.tClose, fx: F.x + F.w / 2, fy: F.y + F.h / 2, s: Math.max(w / F.w, h / F.h) * 1.004 });
  for (let i = 1; i < ks.length; i++) if (ks[i].t <= ks[i - 1].t + 0.05) ks[i].t = ks[i - 1].t + 0.05;
  return ks;
}
function camAt(ks, t) {
  if (t <= ks[0].t) return ks[0];
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i - 1], b = ks[i], p = ease.inOut((t - a.t) / (b.t - a.t));
      return { fx: lerp(a.fx, b.fx, p), fy: lerp(a.fy, b.fy, p), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), p)) };
    }
  }
  return ks[ks.length - 1];
}
const toScreen = (L, c, r) => ({ x: (r.x - c.fx) * c.s + L.w / 2, y: (r.y - c.fy) * c.s + L.h / 2, w: r.w * c.s, h: r.h * c.s });
function applyCam(ctx, L, c) { ctx.translate(L.w / 2, L.h / 2); ctx.scale(c.s, c.s); ctx.translate(-c.fx, -c.fy); }

// ---------- 机・台紙（1回だけ焼く） ----------
const deskCache = new Map();
function desk(L, P, M) {
  const key = [L.w, L.h, P.bg, M.key].join('|');
  if (deskCache.has(key)) return deskCache.get(key);
  const W = Math.round(L.w * 1.5), H = Math.round(L.h * 1.5);
  const c = makeCanvas(W, H), x = c.getContext('2d'), r = rng(31);
  if (M.key === 'joushitsu') {
    // 生成りの台紙: 地の色を少し明るく、紙の繊維
    x.fillStyle = shade(P.bg, 0.25); x.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { x.strokeStyle = `rgba(${r() < 0.5 ? '120,100,70' : '255,255,255'},${0.05 + r() * 0.08})`; x.lineWidth = 1; const X = r() * W, Y = r() * H, a = r() * 6.28, l = L.u * (0.004 + r() * 0.014); x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * l * 0.6 + l * 0.2, Y + Math.sin(a) * l * 0.6, X + Math.cos(a) * l, Y + Math.sin(a) * l); x.stroke(); }
  } else {
    // 明るい木の机（板の継ぎ目と木目）
    const base = M.key === 'genki' ? '#D4AE84' : '#DDC3A0';
    x.fillStyle = base; x.fillRect(0, 0, W, H);
    const pw = L.u * 0.36;
    for (let p = 0; p * pw < W + pw; p++) {
      const x0 = p * pw, tone = (r() - 0.5) * 0.08;
      x.fillStyle = tone > 0 ? `rgba(255,255,255,${tone})` : `rgba(80,50,20,${-tone})`; x.fillRect(x0, 0, pw, H);
      for (let k = 0; k < 26; k++) {
        const gx = x0 + r() * pw, amp = L.u * (0.003 + r() * 0.01), ph = r() * 6;
        x.strokeStyle = `rgba(110,70,35,${0.05 + r() * 0.09})`; x.lineWidth = Math.max(1, L.u * (0.0008 + r() * 0.002));
        x.beginPath(); for (let y = 0; y <= H; y += H / 40) { const xx = gx + Math.sin(y / H * 9 + ph) * amp; if (y === 0) x.moveTo(xx, y); else x.lineTo(xx, y); } x.stroke();
      }
      x.fillStyle = 'rgba(70,45,20,0.22)'; x.fillRect(x0, 0, Math.max(1, L.u * 0.0025), H);
      x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(x0 + L.u * 0.0025, 0, 1, H);
    }
  }
  deskCache.set(key, c);
  return c;
}

// ---------- プリント ----------
// 置かれる動き: 上から少し大きく降りてきて、着くと影が締まり、そのまま少し滑って止まる
function dropState(p, t, TL, M) {
  const x = t - p.land, dl = p.dl || TL.drop;
  if (x < -dl) return null;
  const lift = x < 0 ? (-x / dl) : 0;
  const slide = x < 0 ? 1 : 1 - ease.outCubic(clamp(x / (0.32 * TL.sl)));
  const sd = 0.018 * (0.6 + 0.4 * M.m.over);
  return { lift, dx: p.dir * sd * slide - p.dir * 0.05 * lift * lift, dy: -0.28 * lift * lift + 0.006 * slide, s: 1 + 0.16 * lift, rot: p.dir * 0.1 * lift };
}
function drawPrint(ctx, A, L, P, M, p, st, hookCol) {
  const { u } = L;
  ctx.save();
  ctx.translate(p.cx + st.dx * L.w, p.cy + st.dy * L.h);
  ctx.rotate(p.rot + st.rot); ctx.scale(st.s, st.s);
  const x0 = -p.pw / 2, y0 = -p.ph / 2;
  // 影（浮いているほど広く薄い）
  ctx.save();
  ctx.shadowColor = `rgba(30,20,10,${0.32 - 0.12 * st.lift})`;
  ctx.shadowBlur = u * (0.012 + 0.06 * st.lift); ctx.shadowOffsetX = u * (0.004 + 0.03 * st.lift); ctx.shadowOffsetY = u * (0.008 + 0.06 * st.lift);
  ctx.fillStyle = PAPER; ctx.fillRect(x0, y0, p.pw, p.ph);
  ctx.restore();
  // 紙の反り（角の明暗）と縁
  const g = ctx.createLinearGradient(x0, y0, x0 + p.pw, y0 + p.ph);
  g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(120,100,70,0.1)');
  ctx.fillStyle = g; ctx.fillRect(x0, y0, p.pw, p.ph);
  ctx.strokeStyle = 'rgba(120,100,70,0.18)'; ctx.lineWidth = Math.max(1, u * 0.0012); ctx.strokeRect(x0 + 0.5, y0 + 0.5, p.pw - 1, p.ph - 1);
  // 写真
  const ix = x0 + p.b, iy = y0 + p.b, c = p.crop;
  ctx.drawImage(A.img, c.x * A.iw, c.y * A.ih, c.w * A.iw, c.h * A.ih, ix, iy, p.iw, p.ih);
  const gl = ctx.createLinearGradient(ix, iy, ix + p.iw * 0.8, iy + p.ih);
  gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.35, 'rgba(255,255,255,0)'); gl.addColorStop(0.7, 'rgba(255,255,255,0.04)'); gl.addColorStop(1, 'rgba(0,0,0,0.05)');
  ctx.fillStyle = gl; ctx.fillRect(ix, iy, p.iw, p.ih);
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = Math.max(1, u * 0.001); ctx.strokeRect(ix, iy, p.iw, p.ih);
  // hook（下の白い縁）
  if (p.hk) {
    const bh = p.hk.lines.length * p.hk.size * 1.16;
    ctx.fillStyle = hookCol;
    fill(ctx, p.hk.lines, 0, iy + p.ih + (p.mb - bh) / 2 - p.hk.size * 0.06, p.hk.size, 1.16, M.head, 'center');
  }
  ctx.restore();
}

// ---------- 札（テープで貼る紙） ----------
function noteCands(L) {
  const { w, h } = L, out = [];
  for (const cw of [0.5, 0.42, 0.36]) for (let x = 0.04; x + cw <= 0.97; x += 0.06) for (let y = 0.12; y <= 0.78; y += 0.04) out.push({ x: x * w, y: y * h, w: cw * w, h: Math.min(0.11 * h, 0.24 * w) });
  return out;
}
function placeNotes(A, L, I, S, ks, TL) {
  if (!I.np) return [];
  const prot = [];
  const m = S.main;
  prot.push([partRect(m, I.door), 6], ...I.details.map((d) => [partRect(m, d), 4]), ...I.avoid.map((r) => [partRect(m, r), 4]));
  if (m.hk) prot.push([{ x: m.cx - m.pw / 2, y: m.cy + m.ph / 2 - m.mb, w: m.pw, h: m.mb }, 6]);
  S.smalls.forEach((p) => prot.push([imgRect(p), 3]));
  prot.unshift([imgRect(m), 0.35]); // 写真の上より机の上を選ぶ
  // 最後に置き直す全体のプリントの下にも札を貼らない（置かれた後、札がプリントの下に隠れる）
  const finR = { x: S.fin.cx - S.fin.pw / 2, y: S.fin.cy - S.fin.ph / 2, w: S.fin.pw, h: S.fin.ph };
  const nBase = prot.length - S.smalls.length;
  // 札は全部まとめて選ぶ（1枚ずつ先に決めると、後の札が avoid の上しか残らないことがある）
  const specs = I.points.map((_, k) => {
    const t0 = TL.notes[k];
    const times = []; for (let t = t0; t <= TL.tFin; t += 0.3) times.push(t);
    times.push(TL.tFin + 0.05);
    return {
      times,
      protAt: (t) => [...prot.filter(([r], i) => i < nBase || S.smalls[i - nBase].land <= t), ...(t >= TL.tFin ? [[finR, 5]] : [])],
      extra: (cd) => {
        let c = 0;
        // カメラが動いても画面の上10%・下12%に入らない
        times.forEach((t) => { const q = toScreen(L, camAt(ks, t), cd); if (q.y < 0.1 * L.h || q.y + q.h > 0.88 * L.h) c += 0.5; if (q.x < 0.02 * L.w || q.x + q.w > 0.98 * L.w) c += 5; });
        return c;
      },
    };
  });
  return pickSpotsJoint(noteCands(L), specs, L);
}
// 置き直す全体のプリントが札にかかるときは、札の無い縦の帯に収まる大きさへ縮めて置く（札は隠さない）。
// 帯が狭すぎる（写真が小さくなりすぎる）ときは null（札をプリントの上に重ねて描く）
function fitFin(S, notes, L, A) {
  const { w, h, u } = L, f = S.fin;
  const F = { x: f.cx - f.pw / 2, y: f.cy - f.ph / 2, w: f.pw, h: f.ph };
  const hit = notes.filter((nb) => overlap(inflate(nb, u * 0.012), F) > 0);
  if (!hit.length) return f;
  const ar = A.iw / A.ih, fb = f.b, gap = u * 0.02;
  // 札が居る縦の範囲を除いた帯（上は画面の8%、下は90%まで）
  const blocks = notes.filter((nb) => nb.x < 0.93 * w && nb.x + nb.w > 0.07 * w).map((nb) => [nb.y - gap, nb.y + nb.h + gap]).sort((a, b) => a[0] - b[0]);
  const bands = []; let y = 0.08 * h;
  blocks.forEach(([a, b]) => { if (a > y) bands.push([y, a]); y = Math.max(y, b); });
  if (0.9 * h > y) bands.push([y, 0.9 * h]);
  let best = null;
  bands.forEach(([a, b]) => {
    const [fw, fh] = fitIn(ar, 0.86 * w - 2 * fb, Math.min(0.6 * h, b - a) - 2 * fb);
    if (fw > 0 && fh > 0 && (!best || fw * fh > best.fw * best.fh)) best = { fw, fh, cy: (a + b) / 2 };
  });
  if (!best || best.fh + 2 * fb < 0.3 * h) return null;
  return { ...f, cy: best.cy, iw: best.fw, ih: best.fh, pw: best.fw + 2 * fb, ph: best.fh + 2 * fb };
}
function noteContent(ctx, L, M, p, nb, big = 0.16 * L.u) {
  const pad = Math.min(nb.w, nb.h) * 0.14;
  const c = tagFit(ctx, M, p, nb.w - pad * 2, nb.h - pad * 2, big, L.u, { labMax: 0.042 });
  return { c, pad, w: Math.min(nb.w, Math.max(c.w + pad * 2.6, nb.w * 0.6)), h: nb.h };
}
function drawNote(ctx, L, P, M, I, nb, k, t, at, big) {
  const st = pasteState(t, at, M);
  if (!st) return;
  const col = paperColors(M, P), shape = paperShape(M);
  const sc = noteContent(ctx, L, M, I.points[k], nb, big);
  const rot = (k % 2 ? 1 : -1) * 0.035;
  const g = { x: nb.x + (nb.w - sc.w) / 2, y: nb.y, w: sc.w, h: sc.h, rot };
  drawPaper(ctx, L.u, g, col, st, () => sc.c.draw(g.x + (g.w - sc.c.w) / 2, g.y + (g.h - sc.c.h) / 2, col, 'center'), k % 2 ? -1 : 1, shape);
  // テープ（貼った手応えのあとで見える）
  const ta = clamp((t - at) / 0.12);
  if (ta > 0) {
    ctx.save();
    ctx.globalAlpha = ta;
    ctx.translate(g.x + g.w / 2, g.y + L.u * 0.004); ctx.rotate(rot - 0.06 * (k % 2 ? -1 : 1));
    const tw = Math.min(g.w * 0.42, L.u * 0.2), th = L.u * 0.04;
    ctx.fillStyle = M.key === 'genki' ? 'rgba(255,255,255,0.62)' : rgba(M.key === 'joushitsu' ? '#C8B48E' : P.accent, 0.38);
    ctx.beginPath();
    ctx.moveTo(-tw / 2, -th / 2);
    for (let i = 0; i <= 6; i++) ctx.lineTo(-tw / 2 + (tw * i) / 6, -th / 2 + (i % 2 ? th * 0.06 : 0));
    ctx.lineTo(tw / 2, th / 2);
    for (let i = 6; i >= 0; i--) ctx.lineTo(-tw / 2 + (tw * i) / 6, th / 2 - (i % 2 ? th * 0.06 : 0));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
function noteBig(ctx, L, M, I, list) {
  if (!list.length) return 0.16 * L.u;
  return Math.min(...list.map((nb, k) => noteContent(ctx, L, M, I.points[k], nb).c.s));
}

export function draw(ctx, t, { w, h, input = {}, state }) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  t = clamp(t, 0, TL.D);
  const P = palette(I.colors), A = assets(input, I.colors, state), L = layoutOf(w, h);
  // 札の置き場と、それに合わせた全体のプリントの置き方（入力と画面が同じなら同じ答え）
  const { S, ks, notes, over } = cachedSpots(spotKey('album2', input, L, A) + '|' + (typeof document !== 'undefined' && document.fonts ? document.fonts.status : ''), () => {
    const S0 = scene(ctx, A, L, I, M, TL);
    const nt = placeNotes(A, L, I, S0, camKeys(S0, L, TL), TL);
    const fin = fitFin(S0, nt, L, A);
    const S1 = fin ? { ...S0, fin } : S0;
    return { S: S1, ks: camKeys(S1, L, TL, nt), notes: nt, over: !fin };
  });
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  if (t < TL.tClose) {
    const cam = camAt(ks, t);
    ctx.save();
    applyCam(ctx, L, cam);
    const dk = desk(L, P, M);
    ctx.drawImage(dk, -w * 0.25, -h * 0.25, w * 1.5, h * 1.5);
    const hookCol = M.key === 'genki' ? P.accent : P.ink;
    const stM = dropState(S.main, t, TL, M);
    if (stM) drawPrint(ctx, A, L, P, M, S.main, stM, hookCol);
    S.smalls.forEach((p) => { const st = dropState(p, t, TL, M); if (st) drawPrint(ctx, A, L, P, M, p, st, hookCol); });
    const big = noteBig(ctx, L, M, I, notes);
    // 寄りの間、札は画面の上10%・下12%・左右の端に掛かる前に薄くなって消える（帯の中を通さない）
    const noteA = (nb) => {
      if (t <= TL.tFin) return 1;
      const q = toScreen(L, cam, nb), m = 0.025 * h, mx = 0.03 * w;
      return clamp(Math.min((0.88 * h - (q.y + q.h)) / m, (q.y - 0.1 * h) / m, (q.x + mx * 0.5) / mx, (w + mx * 0.5 - (q.x + q.w)) / mx));
    };
    const drawNotes = () => notes.forEach((nb, k) => {
      const a = noteA(nb);
      if (a <= 0) return;
      ctx.save(); ctx.globalAlpha *= a;
      drawNote(ctx, L, P, M, I, nb, k, t, TL.notes[k], big);
      ctx.restore();
    });
    if (!over) drawNotes();
    const stF = dropState(S.fin, t, TL, M);
    if (stF) drawPrint(ctx, A, L, P, M, S.fin, stF, hookCol);
    if (over) drawNotes();
    if (input._debug) {
      ctx.lineWidth = 4;
      [[partRect(S.main, I.door), '#ff0000'], ...I.details.map((d) => [partRect(S.main, d), '#0066ff']), ...I.avoid.map((d) => [partRect(S.main, d), '#ff9900'])].forEach(([r, c]) => { ctx.strokeStyle = c; ctx.strokeRect(r.x, r.y, r.w, r.h); });
    }
    ctx.restore();
  } else {
    const from = toScreen(L, camAt(ks, TL.tClose), imgRect(S.fin));
    closeShop(ctx, { A, L, P, I, lt: t - TL.tClose, from });
  }
}
// 点検用（書き出しには使わない）
export const _debug = { scene, placeNotes, fitFin, camKeys, camAt, toScreen, timeline };

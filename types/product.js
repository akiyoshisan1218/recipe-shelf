// 文字の無い商品の写真 → 縦動画。長さは要点の数で決まる（0〜1個＝10.5秒・2個＝12.5秒・3個＝15秒）。
// 1本の板（写真を貼った厚紙）が形を変えていく一続き。変化の瞬間は速く強く、その間は静かに。同時に動かすのは1つ。
//  0秒〜   激突: 板が右から滑ってくる。当たる0.1秒前に影が先に伸び、当たった瞬間に画面が3コマだけ揺れ、紙の粉が少し舞って落ちる。
//          hook の札は板に貼ってあり、遅れて揺れて収まる
//  1.45秒〜 見せ場: details をカットで切り替える。カットごとに寄りの向き・大きさを変え、最後の見せ場だけ0.3秒長くゆっくり寄り続ける（四隅に細い当たり）
//  次      回る: 最後の見せ場から全体へ引きながら板が台に載って回る。裏は accent の色面に商品名と値段の大きな数字。0.9秒前後見せて表へ。
//          台の影が板に合わせて動く。地は bg の平らな色。表に戻った瞬間に値段の札が貼られる（沈んで戻る・角が1か所だけ少し浮く）。残りの要点も札で貼る
//  最後    締めのポスター（lib/closing.js）。板の写真がそのまま画面いっぱいに広がり、色面が滑り込む
// 雰囲気（mood）で書体・弾み・行き過ぎ・長さが変わる（lib/mood.js）。文字と札は subject の上に置かない。draw は t だけで絵が決まる。w,h は決め打ちしない。
import { clamp, lerp, prog, ease, wrapJa, rgba, roundRect, textUnits, rng, contrast, inkOn, subOn } from "../lib/kit.js";
import { drawClosing, closeCues, closeTimes, closeNeed, setF, wOf, fill, isPriceRow, parsePrice, niceWrap } from '../lib/closing.js';
import { moodOf, faceFor } from '../lib/mood.js';
import { paperColors, paperShape, drawPaper as drawPaperP, pasteState, tagBlock } from '../lib/parts.js';
import {
  durationFor, makeCanvas, assets, setupAssets, normRect, normCommon, palette, emojiFields as emojiF, wobble, swing,
  persp, mesh, camRect, heroCam, detailCam, photoIn as photoInB, mixCam,
} from '../lib/photo.js';
// 決め技（input.style）: reveal・stamp・layers は lib/acts/ にある。無ければ下の slam（今までの動き）
import { actOf } from '../lib/acts/product_acts.js';
// 板の中で写真が覆わない所は地の色の平らな面（ぼかした写真を敷かない）
const photoIn = (ctx, A, box, cam, P) => photoInB(ctx, A, box, cam, P, 0, true);

const HIT = 0.32;           // 板が激突する
const T_DETAIL = 1.45;      // 見せ場のカットが始まる
const DSTEP = 0.62;         // 見せ場1つの長さ（基本）
const LAST_X = 0.3;         // 最後の見せ場だけ長く
const OUT = 0.66;           // 最後の見せ場から引いて、回って裏を向くまで
const BACK = 0.9;           // 裏を見せる
const IN = 0.5;             // 表に戻ってガツンと止まるまで
const TAGSTEP = 0.55;       // 札を1つ貼る間隔
const DWELL = 0.6;          // 札がそろってから締めまで（最低）
const SPIN_K = 0.72;        // 回る間の板の大きさ
const CAP_PX = 2.5;         // 寄りの上限: 元画像の1pxが画面（幅1080のとき）で何pxまで
const ZOOM_W = 0.8, ZOOM_H = 0.6; // 見せ場の矩形を板の幅の8割・高さの6割に収まる大きさまで寄せる（短い辺の6割以上）
const MAXCH = 14;

export const emojiFields = emojiF;

// ---------- 入力の整理 ----------
function autoDetails(s) {
  return [
    { x: s.x + s.w * 0.3, y: s.y, w: s.w * 0.4, h: s.h * 0.4 },
    { x: s.x, y: s.y + s.h * 0.35, w: s.w * 0.5, h: s.h * 0.4 },
    { x: s.x + s.w * 0.45, y: s.y + s.h * 0.5, w: s.w * 0.5, h: s.h * 0.45 },
  ].map((r) => normRect(r, r));
}
function normInput(input = {}) {
  const C = normCommon(input);
  const given = (input.details || []).filter((r) => r && typeof r === 'object').slice(0, 3).map((r) => normRect(r, { w: 0.2, h: 0.2 }));
  const details = given.length ? given : autoDetails(C.subject);
  return { ...C, details, nd: details.length, start: C.subject };
}

// ---------- 時刻表（要点の数で変わる。JSON だけで決まる） ----------
function timeline(I) {
  const D = durationFor(I.np);
  const need = Math.max(2.8, closeNeed(I));
  const backOn = !!(I.title || I.np);
  const back0 = backOn ? BACK : 0.45;
  const tags0 = I.np > 1 ? 0.5 + (I.np - 2) * TAGSTEP : 0;
  const base = T_DETAIL + I.nd * DSTEP + LAST_X + OUT + back0 + IN + tags0 + DWELL;
  const flex = I.nd * DSTEP + back0 + tags0;
  // 余った時間は見せ場・裏・札の間を少しずつ伸ばす（伸ばしすぎない）。残りは締めと最後の寄りに回す
  const f = clamp(1 + (D - need - base) / Math.max(0.1, flex), 0.8, 1.35);
  const dstep = DSTEP * f, back = back0 * Math.min(f, 1.0), tagstep = TAGSTEP * f;
  const cuts = Array.from({ length: I.nd }, (_, i) => T_DETAIL + i * dstep);
  const tS = T_DETAIL + I.nd * dstep + LAST_X;
  const tBack = tS + OUT;
  const tIn = tBack + back;
  const tL = tIn + IN;
  const tags = I.points.map((_, k) => (k === 0 ? tL + 0.06 : tL + 0.5 * f + (k - 1) * tagstep));
  const lastTag = tags.length ? tags[tags.length - 1] : tL;
  const endTags = lastTag + DWELL;
  const closeLen = clamp(D - endTags, Math.min(need, D - tL - 0.8), 5.2);
  const tClose = D - closeLen;
  const tPush = Math.min(endTags - 0.2, tClose);
  return { D, f, tClose, cuts, dstep, tS, tBack, tIn, tL, back, backOn, tags, tPush, valAt: tBack - 0.08 };
}
export const duration = (input = {}) => durationFor(normInput(input).np);

export function cues(input = {}) {
  const act = actOf(input);
  if (act) return act.cues(input, timeline(normInput(input)));
  const I = normInput(input);
  const TL = timeline(I);
  const c = [{ t: 0, k: 'swish' }, { t: HIT, k: 'thud' }];
  TL.cuts.forEach((t) => c.push({ t, k: 'cloth' }));
  c.push({ t: TL.tS + 0.12, k: 'whoosh' });
  if (TL.backOn && (I.points[0] || I.title)) c.push({ t: TL.valAt, k: 'thudS' });
  c.push({ t: TL.tIn, k: 'whoosh' }, { t: TL.tL, k: 'thud' });
  TL.tags.forEach((t) => c.push({ t: t + 0.1, k: 'paste' }));
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const act = actOf(input);
  if (act) return act.checkTimes(input, timeline(normInput(input)));
  const I = normInput(input);
  const TL = timeline(I);
  const CT = closeTimes(I);
  const out = [{ t: 0.2, why: '滑ってくる板・影が先に伸びる' }, { t: HIT + 0.07, why: '激突の瞬間・粉' }, { t: HIT + 0.6, why: '激突のあと・hook' }];
  TL.cuts.forEach((t, i) => out.push({ t: t + TL.dstep * 0.6, why: `見せ場${i + 1}` }));
  out.push({ t: TL.tS + 0.3, why: '引きながら台に載る' });
  out.push({ t: TL.tBack + 0.45, why: '裏・題名と値段' });
  out.push({ t: TL.tL + 0.2, why: '表に戻った・値段の札が貼られる' });
  if (I.np > 1) out.push({ t: TL.tags[I.np - 1] + 0.4, why: '札がそろった所' });
  out.push({ t: TL.tClose + 0.3, why: '締め・色面が滑り込む' });
  out.push({ t: TL.tClose + CT.last + 0.3, why: '締め・入り切った所' });
  out.push({ t: TL.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, TL.D - 0.04).toFixed(2) }));
}

// ---------- 割り付け ----------
function layout(w, h, A, I) {
  const u = Math.min(w, h);
  const B = { x: 0.035 * w, y: 0.02 * h, w: 0.93 * w, h: 0.96 * h };
  const safe = { x: 0.05 * w, y: 0.1 * h, w: 0.9 * w, h: 0.78 * h };
  const H = heroCam(A, I.subject, B, { margin: 0.04, minFree: 0.16 * h, safe });
  const pad = u * 0.03;
  const zb = H.free[0] || { x: safe.x, y: safe.y, w: safe.w, h: 0.12 * h, side: 'top' };
  const Z = { x: zb.x + pad, y: zb.y + pad * 0.6, w: zb.w - 2 * pad, h: Math.max(u * 0.08, zb.h - pad * 1.2), side: zb.side };
  const cap = (CAP_PX * w) / 1080;
  const cover = Math.max(B.w / A.iw, B.h / A.ih) * 1.01;
  return { w, h, u, B, safe, hero: H.cam, Z, cap, cover, frame: u * 0.012, details: I.details.map((d) => zoomCam(A, d, B, cap, cover)) };
}
// 見せ場のカメラ: 指定した矩形が板の中に大きく映るまで寄る（どの見せ場も同じ決まり。順番で強さを変えない）。
// 元画像の1pxが画面で cap px を超えるときはそこで止め、そのときも矩形の中心を板の中心へ置く。
// 写真が板を覆えなくなる所（画像の端）では、端まで寄せたうえで矩形が板の中に入る位置にする
export function zoomCam(A, r, B, cap, cover) {
  const want = Math.min((B.w * ZOOM_W) / (r.w * A.iw), (B.h * ZOOM_H) / (r.h * A.ih));
  const s = Math.max(Math.min(want, cap), cover);
  return { ...centerCam(A, r.x + r.w / 2, r.y + r.h / 2, s, B), rx: r.x + r.w / 2, ry: r.y + r.h / 2, capped: want > cap, share: (Math.max(r.w * A.iw, r.h * A.ih) * s) / Math.min(B.w / 0.93, B.h / 0.96) };
}
function centerCam(A, cx, cy, s, B) {
  const iw = A.iw * s, ih = A.ih * s;
  return { cx: clamp(cx, B.w / 2 / iw, 1 - B.w / 2 / iw), cy: clamp(cy, B.h / 2 / ih, 1 - B.h / 2 / ih), s, ax: B.x + B.w / 2, ay: B.y + B.h / 2, r: 0 };
}

// ---------- 紙の札（hook と要点） ----------
const tagColors = (M, P) => paperColors(M, P);
// 札1枚の中身（見出し＋中身。値段・日付は数字を大きく、単位は小さく）は lib/parts.js の tagBlock
function tagContent(ctx, M, p, maxW, maxH, big, u) { return tagBlock(ctx, M, p, maxW, maxH, big, u); }
// 札の割り付け: Z（主役を避けた帯）の中だけに置く
function tagLayout(ctx, L, I, M) {
  const Z = L.Z, n = I.np;
  if (!n) return [];
  const rows = n === 1 ? [[0]] : Z.h >= 0.13 * L.h ? [[0], n === 2 ? [1] : [1, 2]] : [I.points.map((_, i) => i)];
  const rowH = rows.length === 1 ? [Z.h] : [Z.h * 0.6, Z.h * 0.4];
  const out = [];
  let y = Z.y;
  const tilt = [-0.03, 0.04, -0.025];
  rows.forEach((row, ri) => {
    const H = rowH[ri] * 0.9;
    const per = (Z.w - (row.length - 1) * L.u * 0.04) / row.length;
    const padX = H * 0.22, padY = H * 0.14;
    const mk = (i, big) => tagContent(ctx, M, I.points[i], Math.min(per, Z.w * (i === 0 ? 0.62 : 0.5)) - padX * 2, H - padY * 2, big, L.u);
    let cs = row.map((i) => mk(i, (i === 0 ? 0.2 : 0.13) * L.u));
    // 同じ段に並ぶ札は、中身の字の大きさをそろえる（一番小さい札に合わせる）
    if (row.length > 1) { const m = Math.min(...cs.map((c) => c.s)); cs = row.map((i) => mk(i, m)); }
    const tags = row.map((i, j) => {
      const c = cs[j];
      const tw = c.w + padX * 2, th = c.h + padY * 2;
      return { i, w: tw, h: th, padX, padY, c, rot: tilt[i], y: y + (rowH[ri] - th) / 2 };
    });
    const used = tags.reduce((a, t) => a + t.w, 0) + (tags.length - 1) * L.u * 0.04;
    let xx = Z.x + (Z.w - used) * (ri % 2 ? 0.78 : 0.22);
    tags.forEach((t) => { t.x = xx; xx += t.w + L.u * 0.04; });
    out.push(...tags);
    y += rowH[ri];
  });
  return out;
}
function drawTag(ctx, L, P, M, I, g, st) {
  if (!st) return;
  const col = tagColors(M, P);
  drawPaperP(ctx, L.u, g, col, st, () => g.c.draw(g.x + g.padX, g.y + g.padY, col), g.i % 2 ? -1 : 1, paperShape(M));
}
// hook の札: Z の中、板に貼ってあり、激突で板より遅れて揺れて収まる
function drawHook(ctx, L, P, M, I, t) {
  if (!I.hook) return;
  const Z = L.Z;
  const lines = wrapJa(I.hook, MAXCH);
  const s = Math.min(0.15 * L.u, (Z.w * 0.8 / wOf(ctx, lines, M.head)) * 100, (Z.h * 0.66) / (lines.length * 1.14));
  const tw = (wOf(ctx, lines, M.head) * s) / 100;
  const g = { x: 0, y: 0, w: tw + s * 0.9, h: lines.length * s * 1.14 + s * 0.5, padX: s * 0.45, padY: s * 0.25, rot: -0.03 };
  g.x = Z.x + (Z.w - g.w) / 2; g.y = Z.y + (Z.h - g.h) / 2;
  // 激突の震えが遅れて札に届く: 角が一度めくれ上がり（0.5秒〜）、少しあとパタンと戻って札がもう一度小さく揺れる
  const x = t - HIT;
  const flapLen = 0.42 * M.m.slow;
  const peel = x > 0.5 ? Math.sin(Math.PI * clamp((x - 0.5) / flapLen)) : 0;
  g.rot = -0.03 + swing(x, 0.1 * M.m.swing, 15, 4.5) + swing(x - 0.5 - flapLen, 0.035 * Math.max(0.4, M.m.swing), 17, 5);
  const col = tagColors(M, P);
  drawPaperP(ctx, L.u, g, col, { a: 1, s: 1, lift: 0.2 * peel, corner: 0.1 + 0.28 * peel, rot: 0 }, () => {
    ctx.fillStyle = M.key === 'genki' ? col.ink : col.num;
    fill(ctx, lines, g.x + g.w / 2, g.y + g.padY - s * 0.04, s, 1.14, M.head, 'center');
  }, 1, paperShape(M));
}

// ---------- 板 ----------
function boardFrame(ctx, L, P, box, shadow = 1) {
  const b = L.frame, th = L.u * 0.012;
  ctx.fillStyle = `rgba(20,14,8,${0.16 * shadow})`;
  ctx.fillRect(box.x - b + th * 0.6, box.y - b + th * 1.4, box.w + 2 * b, box.h + 2 * b);
  ctx.fillStyle = shade(P.bg, -0.16);
  ctx.fillRect(box.x - b + th * 0.5, box.y - b + th * 0.7, box.w + 2 * b, box.h + 2 * b);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(box.x - b, box.y - b, box.w + 2 * b, box.h + 2 * b);
}
function shade(hex, k) {
  const m = String(hex).replace('#', '');
  const v = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) || 0);
  const o = v.map((c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
  return `rgb(${o.join(',')})`;
}
function boardContent(ctx, A, L, P, M, I, TL, tags, t, cam, { hook = false } = {}) {
  photoIn(ctx, A, L.B, cam, P);
  if (hook) drawHook(ctx, L, P, M, I, t);
  tags.forEach((g) => drawTag(ctx, L, P, M, I, g, pasteState(t, TL.tags[g.i], M)));
}

// 見せ場のカメラ: カットごとに寄りの向き・大きさを変える。最後だけ長く、ゆっくり寄り続ける
function detailCamAt(L, TL, I, M, i, x) {
  const c = L.details[i];
  const last = i === I.nd - 1;
  const len = TL.dstep + (last ? LAST_X : 0);
  const p = clamp(x / len);
  // 寄りの強さはどの見せ場も同じ。変化は入り方で付ける: 最後=ゆっくり寄り続ける／偶数番目=少し寄る／奇数番目=横へ流れる
  const sz = last ? lerp(1.0, 1.08, ease.inOut(p)) : i % 2 === 0 ? lerp(1.0, 1.04, p) : 1.02;
  const pan = !last && i % 2 === 1 ? lerp(-0.5, 0.5, ease.inOut(p)) * L.u * 0.05 : 0;
  // 切り替わった瞬間に少し大きく入って、すっと落ち着く
  const snap = 1 + 0.05 * Math.min(1.2, M.m.jolt) * Math.exp(-16 * x);
  const s = c.s * sz * snap;
  const iw = L.A.iw * s;
  return centerCam(L.A, c.rx + pan / iw, c.ry, s, L.B);
}
function cutJolt(L, TL, M, t) {
  let i = -1;
  TL.cuts.forEach((c, j) => { if (t >= c) i = j; });
  if (i < 0) return null;
  const x = t - TL.cuts[i], j = M.m.jolt;
  return { i, x, z: 1 + 0.03 * j * Math.exp(-11 * x) * Math.cos(20 * x), dy: -L.u * 0.014 * j * Math.exp(-12 * x) * Math.sin(Math.min(Math.PI, x * 22)), r: (i % 2 ? 1 : -1) * 0.01 * Math.min(1, j) * (1 - 0.5 * Math.exp(-8 * x)) };
}
function corners(ctx, L, k) {
  if (k <= 0) return;
  const B = L.B, d = L.u * 0.05, len = L.u * 0.065 * k;
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = Math.max(1.5, L.u * 0.0035); ctx.lineCap = 'square';
  for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const x = B.x + (sx ? B.w - d : d), y = B.y + (sy ? B.h - d * 1.6 : d * 1.6);
    ctx.beginPath(); ctx.moveTo(x + (sx ? -len : len), y); ctx.lineTo(x, y); ctx.lineTo(x, y + (sy ? -len : len)); ctx.stroke();
  }
  ctx.restore();
}

// ---------- 回る ----------
const sheets = new WeakMap();
function sheetFor(A, L, which) {
  let m = sheets.get(A);
  if (!m) { m = {}; sheets.set(A, m); }
  const W = Math.max(2, Math.round(L.B.w)), H = Math.max(2, Math.round(L.B.h));
  const key = which + W + 'x' + H;
  if (!m[key]) m[key] = makeCanvas(W, H);
  return m[key];
}
// 裏の面: accent の色面に商品名と値段の大きな数字（面を埋める）
function drawBack(c, A, L, P, M, I, TL, t) {
  const x = c.getContext('2d');
  const W = c.width, H = c.height;
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (!TL.backOn) {
    x.save(); x.translate(-L.B.x, -L.B.y);
    photoIn(x, A, L.B, detailCam(A, I.details[0], L.B, L.cap), P);
    x.restore();
    return;
  }
  x.fillStyle = P.accent; x.fillRect(0, 0, W, H);
  const ink = P.onAccent;
  const pad = W * 0.09, iw = W - pad * 2;
  // 細部: 内側の細い罫線と、上の小さな店の名前
  x.strokeStyle = rgba(ink, 0.55); x.lineWidth = Math.max(1, L.u * 0.0022);
  x.strokeRect(pad * 0.5, pad * 0.5, W - pad, H - pad);
  if (I.name) {
    const sN = Math.min(L.u * 0.038, (iw * 0.8 / wOf(x, [I.name.replace(/\n/g, ' ')], M.body, 100, 0.25)) * 100);
    x.fillStyle = subOn(P.accent, ink, 0.85);
    fill(x, [I.name.replace(/\n/g, ' ')], W / 2, pad * 0.5 + sN * 0.9, sN, 1.2, M.body, 'center', 0.25);
  }
  const p = I.points[0];
  const pr = p && isPriceRow(p) ? parsePrice(p.value) : null;
  const hasT = !!I.title;
  const tBox = { y: H * (p ? 0.12 : 0.3), h: H * (p ? 0.36 : 0.4) };
  const vBox = { y: H * (hasT ? 0.5 : 0.28), h: H * (hasT ? 0.4 : 0.46) };
  if (hasT) {
    const lines = (textUnits(I.title) > 5 && niceWrap(I.title)) || wrapJa(I.title, MAXCH);
    const s = Math.min(0.2 * L.u, (iw / wOf(x, lines, M.head)) * 100, tBox.h / (lines.length * 1.14));
    x.fillStyle = ink;
    fill(x, lines, W / 2, tBox.y + (tBox.h - lines.length * s * 1.14) / 2, s, 1.14, M.head, 'center');
  }
  if (!p) return;
  const k = prog(t, TL.valAt, 0.28 * M.m.slow);
  if (k <= 0) return;
  const e = M.key === 'joushitsu' ? ease.outExpo(k) : ease.outBack(k, 1 + M.m.over * 0.5);
  const sc = lerp(1.3, 1, e);
  x.save();
  x.globalAlpha = clamp(k * 3);
  x.translate(W / 2, vBox.y + vBox.h / 2); x.scale(sc, sc); x.translate(-W / 2, -(vBox.y + vBox.h / 2));
  x.fillStyle = ink;
  if (pr) {
    const wNum = wOf(x, [pr.num], M.num), wSide = (pr.pre ? wOf(x, [pr.pre], M.head) : 0) + (pr.post ? wOf(x, [pr.post], M.head) : 0);
    const s = Math.min(vBox.h * 0.95, (iw / (wNum + 0.3 * wSide + 4)) * 100);
    const small = s * 0.3;
    setF(x, small, M.head); const preW = pr.pre ? x.measureText(pr.pre).width + small * 0.15 : 0;
    setF(x, s, M.num); const nw = x.measureText(pr.num).width;
    setF(x, small, M.head); const postW = pr.post ? x.measureText(pr.post).width + small * 0.2 : 0;
    const x0 = (W - preW - nw - postW) / 2, base = vBox.y + vBox.h / 2 + s * 0.36;
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    if (pr.pre) x.fillText(pr.pre, x0, base - s * 0.03);
    if (pr.post) x.fillText(pr.post, x0 + preW + nw + small * 0.2, base - s * 0.03);
    setF(x, s, M.num); x.fillText(pr.num, x0 + preW, base);
  } else {
    const lines = wrapJa(p.value, MAXCH);
    const s = Math.min(0.17 * L.u, (iw / wOf(x, lines, M.head)) * 100, vBox.h / (lines.length * 1.16));
    fill(x, lines, W / 2, vBox.y + (vBox.h - lines.length * s * 1.16) / 2, s, 1.16, M.head, 'center');
  }
  x.restore();
}
// 回る角度（0 が表、π が裏、2π でまた表）
function spinAngle(TL, M, t) {
  const o = M.m.spinOver;
  if (t < TL.tBack) {
    const k = prog(t, TL.tS, OUT);
    return Math.PI * (k < 0.35 ? 0.1 * (k / 0.35) ** 2 : lerp(0.1, 1, ease.outCubic((k - 0.35) / 0.65)));
  }
  if (t < TL.tIn) return Math.PI + swing(t - TL.tBack, o * 0.5, 13, 5);
  if (t < TL.tL) { const k = (t - TL.tIn) / IN; return Math.PI + Math.PI * k * k; }
  return 2 * Math.PI + swing(t - TL.tL, o, 15, 4.2);
}
// 最後の見せ場から全体へ引く量（0=最後の見せ場のまま、1=全体）と、板の大きさ
function pullK(TL, t) { return ease.inOut(prog(t, TL.tS, OUT * 0.55)); }
function spinScale(TL, t) {
  const k = ease.inOut(prog(t, TL.tS, OUT * 0.7));
  return lerp(1, SPIN_K, k);
}
function turntable(ctx, L, P, cx, cy, R, a, W, appear) {
  const k = 0.15;
  ctx.save();
  ctx.globalAlpha = appear;
  ctx.fillStyle = shade(P.bg, -0.1);
  ctx.beginPath(); ctx.ellipse(cx, cy + L.u * 0.014, R, R * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shade(P.bg, -0.045);
  ctx.beginPath(); ctx.ellipse(cx, cy, R, R * k, 0, 0, Math.PI * 2); ctx.fill();
  // 板の影: 板の向きに合わせて幅が変わり、少し右奥へ落ちる
  const cs = Math.abs(Math.cos(a));
  const sw = Math.max(L.u * 0.02, W * 0.5 * cs + L.u * 0.012);
  ctx.fillStyle = 'rgba(20,14,8,0.2)';
  ctx.beginPath(); ctx.ellipse(cx + R * 0.06, cy + R * k * 0.25, sw, R * k * 0.42, Math.sin(a) * 0.08, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawSpin(ctx, A, L, P, M, I, TL, tags, t, scale, cyMid) {
  const a = spinAngle(TL, M, t);
  const B = L.B;
  const cx = L.w / 2;
  const W = B.w * scale, H = B.h * scale;
  const bottom = cyMid + H / 2;
  turntable(ctx, L, P, cx, bottom, Math.max(W * 0.66, L.u * 0.36), a, W, clamp((SPIN_K + 0.25 - scale) / 0.2));
  const cs = Math.cos(a), sn = Math.sin(a);
  const front = cs >= 0;
  const sheet = sheetFor(A, L, front ? 'front' : 'back');
  if (front) {
    const x = sheet.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, sheet.width, sheet.height);
    x.translate(-B.x, -B.y);
    let cam = L.hero;
    if (t < TL.tBack) {
      const last = I.nd - 1;
      const dc = detailCamAt(L, TL, I, M, last, TL.tS - TL.cuts[last]);
      cam = mixCam(dc, L.hero, pullK(TL, t));
    }
    boardContent(x, A, L, P, M, I, TL, tags, t, cam);
    if (t < TL.tBack) corners(x, L, 1 - prog(t, TL.tS, 0.2));
  } else drawBack(sheet, A, L, P, M, I, TL, t);
  const f = L.u * 2.4;
  const pos = (s, q) => {
    const sx = front ? s : 1 - s;
    const X = (sx - 0.5) * W * cs, Z = (sx - 0.5) * W * sn;
    return persp(X, (q - 1) * H, Z, cx, bottom, f);
  };
  const edge = (s0) => { const X = (s0 - 0.5) * W * cs, Z = (s0 - 0.5) * W * sn; return [persp(X, 0, Z, cx, bottom, f), persp(X, -H, Z, cx, bottom, f)]; };
  const [l0, l1] = edge(0), [r0, r1] = edge(1);
  const bw = L.frame * scale;
  // 板の厚み: 手前に来た側の縁に厚紙の側面を描く（真横を向いた瞬間も1本の線にならない）
  {
    const T = L.u * 0.03 * scale;
    const se = sn > 0 ? 0 : 1;
    const Xe = (se - 0.5) * W * cs, Ze = (se - 0.5) * W * sn;
    const nx = -sn * T / 2, nz = cs * T / 2;
    const q = [persp(Xe + nx, bw, Ze + nz, cx, bottom, f), persp(Xe + nx, -H - bw, Ze + nz, cx, bottom, f), persp(Xe - nx, -H - bw, Ze - nz, cx, bottom, f), persp(Xe - nx, bw, Ze - nz, cx, bottom, f)];
    const side = Math.abs(sn);
    if (side > 0.05) {
      ctx.save();
      ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      ctx.fillStyle = '#E9E2D6'; ctx.fill();
      ctx.clip();
      // 厚紙の層（細い線3本）
      ctx.strokeStyle = 'rgba(120,100,80,0.35)'; ctx.lineWidth = Math.max(1, T * 0.08);
      for (const k of [0.3, 0.5, 0.7]) { const a0 = [lerp(q[3][0], q[0][0], k), lerp(q[3][1], q[0][1], k)], a1 = [lerp(q[2][0], q[1][0], k), lerp(q[2][1], q[1][1], k)]; ctx.beginPath(); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.stroke(); }
      ctx.fillStyle = `rgba(20,14,8,${0.12 * (1 - side)})`; ctx.fillRect(Math.min(...q.map((p) => p[0])) - 2, Math.min(...q.map((p) => p[1])) - 2, 1e4, 1e4);
      ctx.restore();
    }
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.moveTo(l0[0], l0[1] + bw); ctx.lineTo(r0[0], r0[1] + bw); ctx.lineTo(r1[0], r1[1] - bw); ctx.lineTo(l1[0], l1[1] - bw); ctx.closePath();
  ctx.lineWidth = bw * 2; ctx.strokeStyle = front ? '#FFFFFF' : shade(P.accent, -0.25); ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();
  mesh(ctx, sheet, [0, 0, 1, 1], 16, 6, pos, () => -0.28 * (1 - Math.abs(cs)));
}

// ---------- 板の動き ----------
function entry(L, M, t) {
  if (t >= HIT) {
    const x = t - HIT, q = M.m.squash;
    const sq = q * Math.exp(-13 * x) * Math.cos(28 * x);
    return { dx: -wobble(x, 30, 9) * L.u * 0.02 * Math.min(1.5, M.m.jolt + 0.3), r: 0, sx: 1 - sq, sy: 1 + sq * 0.5, z: 1 + 0.01 * x };
  }
  const k = 1 - t / HIT;
  return { dx: L.w * 0.55 * k, r: 0.05 * k, sx: 1, sy: 1, z: 1 + 0.05 * k };
}
// 当たる前の0.1秒、影が先に伸びる（板の進む向き＝左へ）。当たると影は板の下へ縮む
function entryShadow(ctx, L, t, m) {
  const B = L.B;
  const pre = clamp((t - (HIT - 0.1)) / 0.1);
  const post = t >= HIT ? Math.exp(-14 * (t - HIT)) : 0;
  const reach = t < HIT ? pre : post;
  if (reach <= 0.01) return;
  const len = L.w * 0.24 * reach;
  ctx.save();
  const x0 = B.x + m.dx - len, y0 = B.y + L.u * 0.03;
  const g = ctx.createLinearGradient(x0, 0, B.x + m.dx + L.u * 0.04, 0);
  g.addColorStop(0, 'rgba(20,14,8,0)'); g.addColorStop(1, `rgba(20,14,8,${0.5 * reach})`);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, len + L.u * 0.04, B.h - L.u * 0.02);
  ctx.restore();
}
// 画面の揺れ: 当たった瞬間から3コマだけ
function hitShake(L, M, t, at) {
  const f = Math.floor((t - at) * 30 + 1e-6);
  const a = M.m.shake * L.u;
  return [[a, -a * 0.6], [-a * 0.7, a * 0.45], [a * 0.3, -a * 0.15]][f] || [0, 0];
}
// 紙の粉: 板の当たった縁（左）と下から少し舞って落ちる。数は少なく
function dust(ctx, L, P, M, t) {
  const x = t - HIT;
  if (x <= 0 || x > 1.1) return;
  const r = rng(77);
  const B = L.B, n = M.m.dust;
  ctx.save();
  for (let i = 0; i < n; i++) {
    // 当たった縁（左）の板の表から、紙の粉が跳ね返って画面の内側へ舞い、落ちる（板が画面いっぱいなので外へは飛ばさない）
    const px = B.x + L.u * (0.005 + r() * 0.05);
    const py = B.y + B.h * (0.15 + r() * 0.8);
    const sp = L.u * (0.35 + r() * 0.7) * (0.6 + M.m.jolt * 0.4);
    const ang = -0.25 - r() * 1.1;
    const vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp;
    const drag = Math.exp(-3.0 * x);
    const X = px + (vx * (1 - drag)) / 3.0;
    const Y = py + (vy * (1 - drag)) / 3.0 + 0.5 * L.u * 0.9 * x * x;
    const life = 0.6 + r() * 0.45;
    const al = clamp(1 - x / life) * clamp(x / 0.03);
    if (al <= 0) continue;
    const sz = L.u * (0.006 + r() * 0.009);
    ctx.save();
    ctx.translate(X, Y); ctx.rotate(r() * 6 + x * (r() * 14 - 7));
    ctx.globalAlpha = al;
    ctx.fillStyle = r() < 0.5 ? '#FFFFFF' : shade(P.bg, -0.12 - r() * 0.12);
    ctx.shadowColor = 'rgba(20,14,8,0.35)'; ctx.shadowBlur = sz * 0.6; ctx.shadowOffsetY = sz * 0.3;
    ctx.fillRect(-sz / 2, -sz * 0.3, sz, sz * 0.6);
    ctx.restore();
  }
  ctx.restore();
}
function applyBoard(ctx, L, m) {
  const B = L.B, cx = B.x + B.w / 2, cy = B.y + B.h / 2;
  ctx.translate(cx + (m.dx || 0), cy + (m.dy || 0)); ctx.rotate(m.r || 0); ctx.scale((m.sx || 1) * (m.z || 1), (m.sy || 1) * (m.z || 1)); ctx.translate(-cx, -cy);
}
// 最後の寄り（札が貼り終わってから締めまで）: 主役の中心へ板ごとゆっくり寄る
function pushM(A, L, TL, t) {
  const len = TL.tClose - TL.tPush;
  if (len < 0.3 || t < TL.tPush) return { z: 1, dx: 0, dy: 0 };
  const k = ease.inOut(prog(t, TL.tPush, len));
  const B = L.B, sub = rectSub(A, L);
  const z = 1 + 0.035 * k * Math.min(1, len / 1.2);
  const px = sub.x + sub.w / 2 - (B.x + B.w / 2), py = sub.y + sub.h / 2 - (B.y + B.h / 2);
  return { z, dx: -px * (z - 1), dy: -py * (z - 1), r: 0 };
}
const rectSub = (A, L) => {
  const R = camRect(A, L.hero);
  return { x: R.x + L.I.subject.x * R.w, y: R.y + L.I.subject.y * R.h, w: L.I.subject.w * R.w, h: L.I.subject.h * R.h };
};

export default {
  duration,
  async setup(input) { return setupAssets(input, normInput(input).colors); },
  draw(ctx, t, { w, h, input = {}, state }) {
    const act = actOf(input);
    if (act) return act.draw(ctx, t, { w, h, input, state }, timeline(normInput(input)));
    const I = normInput(input);
    const M = moodOf(I);
    const TL = timeline(I);
    t = clamp(t, 0, TL.D);
    const P = palette(I.colors);
    const A = assets(input, I.colors, state);
    const L = layout(w, h, A, I);
    L.I = I; L.A = A;
    const tags = tagLayout(ctx, L, I, M);
    // 地は bg の平らな色（ぼかした写真を敷かない）
    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
    const [k1x, k1y] = hitShake(L, M, t, HIT);
    const [k2x, k2y] = TL.tL ? hitShake(L, { m: { shake: M.m.shake * 0.6 } }, t, TL.tL) : [0, 0];
    if (t < TL.tClose) {
      ctx.save();
      ctx.translate(k1x + k2x, k1y + k2y);
      if (t < TL.cuts[0]) {
        // 激突
        const m = entry(L, M, t);
        entryShadow(ctx, L, t, m);
        ctx.save(); applyBoard(ctx, L, m);
        boardFrame(ctx, L, P, L.B, t < HIT ? 0.6 : 1);
        boardContent(ctx, A, L, P, M, I, TL, tags, t, L.hero, { hook: true });
        ctx.restore();
        dust(ctx, L, P, M, t);
      } else if (t < TL.tS) {
        // 見せ場のカット
        const j = cutJolt(L, TL, M, t);
        const cam = detailCamAt(L, TL, I, M, j.i, j.x);
        ctx.save(); applyBoard(ctx, L, j);
        boardFrame(ctx, L, P, L.B);
        photoIn(ctx, A, L.B, cam, P);
        if (j.i === I.nd - 1) corners(ctx, L, ease.outCubic(prog(t, TL.cuts[j.i] + 0.08, 0.25)));
        ctx.restore();
      } else if (t < TL.tL + 0.5) {
        // 引きながら台に載って回る → 表に戻ったら大きさを元へ
        const back = t > TL.tL ? ease.inOut(prog(t, TL.tL + 0.02, 0.46 * M.m.slow)) : 0;
        const near = 1 + 0.06 * ease.inOut(prog(t, TL.tBack, TL.tIn - TL.tBack)) * (1 - prog(t, TL.tIn, IN));
        const sc = spinScale(TL, t);
        // 回る間の板の中心: 寄りのときの板の中心から、台の上へ
        const cyBoard = L.B.y + L.B.h / 2, cySpin = L.h * 0.47;
        const cyMid = lerp(cyBoard, cySpin, ease.inOut(prog(t, TL.tS, OUT * 0.7)));
        if (back <= 0) drawSpin(ctx, A, L, P, M, I, TL, tags, t, sc * near, cyMid);
        else {
          const z = lerp(SPIN_K, 1, back);
          const B = L.B;
          ctx.save();
          ctx.translate(L.w / 2, lerp(cySpin, cyBoard, back)); ctx.scale(z, z); ctx.translate(-(B.x + B.w / 2), -(B.y + B.h / 2));
          boardFrame(ctx, L, P, B);
          boardContent(ctx, A, L, P, M, I, TL, tags, t, L.hero);
          ctx.restore();
        }
      } else {
        // 札を貼る → 最後の寄り
        let nudge = 0;
        TL.tags.forEach((at, k) => { if (k > 0) nudge += wobble(t - at - 0.16, 30, 10) * L.u * 0.005 * M.m.jolt; });
        const pm = pushM(A, L, TL, t);
        ctx.save(); applyBoard(ctx, L, { ...pm, dy: pm.dy + nudge });
        boardFrame(ctx, L, P, L.B);
        boardContent(ctx, A, L, P, M, I, TL, tags, t, L.hero);
        ctx.restore();
      }
      ctx.restore();
    } else {
      // 締め。直前の画面での写真の位置から、そのまま画面いっぱいへ広がる
      const pm = pushM(A, L, TL, TL.tClose - 1e-4);
      const R = camRect(A, L.hero);
      const B = L.B, bx = B.x + B.w / 2 + pm.dx, by = B.y + B.h / 2 + pm.dy;
      // 板の中の写真が見えている範囲（板の外へ出た写真は板で切れていたので、板の矩形から広げる）
      const clipB = { x: bx + (B.x - B.w / 2 - B.x) * pm.z, y: by + (B.y - B.h / 2 - B.y) * pm.z, w: B.w * pm.z, h: B.h * pm.z };
      const from = { x: bx + (R.x - B.x - B.w / 2) * pm.z, y: by + (R.y - B.y - B.h / 2) * pm.z, w: R.w * pm.z, h: R.h * pm.z };
      const lt = t - TL.tClose;
      drawClosing(ctx, {
        A, L: { w, h, u: L.u }, P, I, lt, from,
        opts: {
          frame: L.frame * pm.z, clip: clipB, flat: true,
          overPhoto: (c, pop = 1) => {
            // from の座標 → 板の中の座標（写真の矩形 R）に戻して札を描く。札はそれぞれの中心で pop 倍
            c.translate(from.x, from.y); c.scale(from.w / R.w, from.w / R.w); c.translate(-R.x, -R.y);
            tags.forEach((g) => { const st = pasteState(t, TL.tags[g.i], M); if (st) drawTag(c, L, P, M, I, g, { ...st, s: st.s * pop }); });
          },
        },
      });
    }
  },
};

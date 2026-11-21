// product の決め技「reveal（お披露目）」。新作・リニューアル・入荷・近日公開の予告の定番。やさしい・上質向け。
//  0秒〜   画面いっぱいの幕（色面の布）。冒頭の一言（hook）だけが大きく見えている。幕は少し揺れている
//  0.85秒〜 幕が真ん中から左右へ引かれる（ひだが寄って深くなる）。現れた写真に光が1回だけ斜めに走る
//  次      商品名が写真の主役を避けた側に、色の帯に乗って大きく入る（線の下からせり上がる）
//  次      見せ場: 写真が details へゆっくり寄っては流れる（カットで切り替えない。帯は出たまま、帯の無い所に寄る）
//  最後    全体に戻って、値段が帯に静かに入る。帯が引いて、締め（lib/closing.js）へ
// 時刻表は締めに入る時刻（slam と同じ）から割る。雰囲気で幕の色・帯の色・動きの硬さが変わる。
import { clamp, lerp, prog, ease, rgba, fill, wOf, setF, layoutFull, faceText, handoff, pushCam, photoFull, shade, normInputP, zoomCamP, MAXCH } from './product_common.js';
import { textOn, subOn, contrast, wrapJa, textUnits } from '../kit.js';
import { closeCues, closeTimes, niceWrap } from '../closing.js';
import { tagBlock } from '../parts.js';
import { moodOf } from '../mood.js';
import { palette, assets, makeCanvas, camRect, mixCam } from '../photo.js';

const T_OPEN = 0.85;

// ---------- 時刻表 ----------
function times(I, M, TL) {
  const Tc = TL.tClose, sl = M.m.slow;
  const open = 0.72 * sl;
  const tTitle = T_OPEN + open + 0.05;
  const t0 = tTitle + 0.45;                                // 1つ目の見せ場へ寄り始める
  const priceLen = I.np ? 0.55 + (I.np - 1) * 0.3 : 0;
  const out = 0.32;                                         // 帯が引く
  // 見せ場の数＋戻りの寄り（nd+1回）と止まり（nd回）で、締めまでの残りを割る
  const total = Tc - t0 - priceLen - 0.55 - out;
  const glide = clamp((total * 0.6) / (I.nd + 1), 0.45, 0.85 * Math.min(1.2, sl));
  const dwell = Math.max(0.3, (total - (I.nd + 1) * glide) / I.nd);
  const stops = I.details.map((_, i) => { const a = t0 + glide + i * (glide + dwell); return { a, b: a + dwell }; });
  const tBack = stops[stops.length - 1].b, tHome = tBack + glide;
  const tPrice = tHome + 0.12;
  const rows = I.points.map((_, k) => tPrice + (k ? 0.45 + (k - 1) * 0.3 : 0));
  const tOut = Tc - out;
  return { Tc, D: TL.D, open, tTitle, glide, t0, stops, tBack, tHome, tPrice, rows, tOut, out };
}

export function cues(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const c = [{ t: 0.02, k: 'swish' }, { t: T_OPEN - 0.03, k: 'reveal' }, { t: T.tTitle + 0.05, k: 'tap' }];
  T.stops.forEach((s) => c.push({ t: s.a - T.glide * 0.6, k: 'whoosh' }));
  c.push({ t: T.tBack + 0.05, k: 'whoosh' });
  T.rows.forEach((t, k) => c.push({ t: t + 0.06, k: k ? 'tap' : 'stamp' }));
  c.push(...closeCues(I, T.Tc));
  return c.filter((x) => x.t < T.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const CT = closeTimes(I);
  const out = [{ t: 0.4, why: '幕・hook' }, { t: T_OPEN + T.open * 0.45, why: '幕が引かれる途中' }, { t: T_OPEN + T.open + 0.1, why: '現れた・光が走る' }, { t: T.tTitle + 0.4, why: '商品名の帯' }];
  T.stops.forEach((s, i) => out.push({ t: (s.a + s.b) / 2, why: `見せ場${i + 1}（寄り）` }));
  if (I.np) out.push({ t: T.rows[I.np - 1] + 0.4, why: '値段が入った' });
  out.push({ t: T.Tc - 0.05, why: '締めの直前' }, { t: T.Tc + 0.3, why: '締め・色面が滑り込む' }, { t: T.Tc + CT.last + 0.3, why: '締め・入り切った所' }, { t: T.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, T.D - 0.04).toFixed(2) }));
}

// ---------- 幕 ----------
function curtainColors(M, P) {
  const face = M.key === 'joushitsu' ? shade(P.accent, -0.1) : M.key === 'genki' ? P.accent : P.accent;
  const ink = textOn(face, P.ink);
  return { face, ink, sub: subOn(face, ink, 0.8) };
}
const faces = new Map();
function curtainFace(L, M, P, I) {
  const key = [L.w, L.h, M.key, P.accent, P.ink, I.hook].join('|');
  if (faces.has(key)) return faces.get(key);
  const c = makeCanvas(Math.round(L.w), Math.round(L.h));
  const x = c.getContext('2d');
  const C = curtainColors(M, P);
  x.fillStyle = C.face; x.fillRect(0, 0, L.w, L.h);
  // 幕に見えているのは冒頭の一言だけ（商品名・店名は幕の後）
  faceText(x, L, M, { hook: I.hook }, { x: L.w * 0.1, y: L.h * 0.3, w: L.w * 0.8, h: L.h * 0.4 }, C.ink, C.sub, { hookMax: 0.26, align: 'center' });
  if (faces.size > 12) faces.clear();
  faces.set(key, c);
  return c;
}
// 片側の幕。k=開いた量（0 閉じ〜1 開き切り）。side=-1 左, 1 右
function foldShade(ctx, L, x0, x1, folds, deep, k, t, h, dir) {
  // ひだの陰をなめらかな横のグラデーションで1枚にかける（縞に見せない）
  if (Math.abs(x1 - x0) < 2) return;
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  const n = Math.min(160, Math.max(24, Math.round(folds * 10)));
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    const c = Math.cos((a * folds + t * 0.3 * dir) * Math.PI * 2);
    const v = c > 0 ? 0.08 * c ** 2 * (0.6 + k) : -deep * (-c) ** 1.6;
    g.addColorStop(a, v > 0 ? `rgba(255,255,255,${v.toFixed(3)})` : `rgba(20,14,8,${(-v).toFixed(3)})`);
  }
  ctx.fillStyle = g; ctx.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h);
}
// 片側の幕。k=開いた量（0 閉じ〜1 開き切り）。side=-1 左, 1 右
function drawHalf(ctx, L, M, face, side, k, t) {
  const { w, h, u } = L;
  const half = w / 2;
  const cw = half * (1 - k);                         // 幕の幅（開くほど細く、ひだが寄る）
  if (cw < 1) return;
  const N = 48;
  const folds = 4 + 7 * k;                           // ひだの数（寄るほど多い）
  const deep = 0.06 + 0.3 * k;                       // ひだの陰の深さ
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N;
    // 布の中の位置 a（0=画面の端側, 1=真ん中側）。寄るほど真ん中側が詰まる
    const ea = a ** (1 + 0.6 * k), eb = b ** (1 + 0.6 * k);
    const xa = side < 0 ? ea * cw : w - eb * cw;
    const xb = side < 0 ? eb * cw : w - ea * cw;
    const sx = side < 0 ? a * half : w - b * half, sw = half / N;
    const hem = a ** 2 * k * u * 0.05;               // 引いている端ほど裾が上がる
    ctx.drawImage(face, sx, 0, sw, h, xa, 0, xb - xa + 0.6, h - hem);
  }
  foldShade(ctx, L, side < 0 ? 0 : w, side < 0 ? cw : w - cw, folds, deep, k, t, h, side);
  if (k <= 0.002) return;
  // 真ん中側の縁: 布の厚みの陰。開いた所の写真に落ちる幕の影
  const ex = side < 0 ? cw : w - cw;
  const g = ctx.createLinearGradient(ex, 0, ex - side * u * 0.05, 0);
  g.addColorStop(0, `rgba(20,14,8,${0.28 * clamp(k * 12)})`); g.addColorStop(1, 'rgba(20,14,8,0)');
  ctx.fillStyle = g; ctx.fillRect(side < 0 ? ex - u * 0.05 : ex, 0, u * 0.05, h);
  const g2 = ctx.createLinearGradient(ex, 0, ex + side * u * 0.08, 0);
  g2.addColorStop(0, `rgba(20,14,8,${0.22 * clamp(k * 12)})`); g2.addColorStop(1, 'rgba(20,14,8,0)');
  ctx.fillStyle = g2; ctx.fillRect(side < 0 ? ex : ex - u * 0.08, 0, u * 0.08, h);
}
function openK(T, M, t) {
  if (t < T_OPEN) return 0; // 引く前に一度だけ小さく揺れる（溜め）
  const k = prog(t, T_OPEN, T.open);
  return M.key === 'joushitsu' ? ease.inOut(k) : ease.inOut(k) * (1 + 0.02 * Math.sin(Math.PI * k));
}
// 光が1回だけ斜めに走る（現れた写真の上）
function sweep(ctx, L, t, t0, len) {
  const k = prog(t, t0, len);
  if (k <= 0 || k >= 1) return;
  const { w, h, u } = L;
  const x = lerp(-w * 0.5, w * 1.5, ease.inOut(k));
  ctx.save();
  ctx.translate(x, h / 2); ctx.rotate(-0.35);
  const bw = u * 0.32;
  const g = ctx.createLinearGradient(-bw, 0, bw, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.32 * Math.sin(Math.PI * k)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(-bw, -h * 1.2, bw * 2, h * 2.4);
  ctx.restore();
}

// ---------- 商品名と値段の帯 ----------
function bandColors(M, P) {
  if (M.key === 'genki') { const ink = textOn(P.accent, P.ink); return { paper: P.accent, ink, num: ink, sub: subOn(P.accent, ink, 0.82) }; }
  const num = contrast(P.accent, P.bg) >= 3 ? P.accent : P.ink;
  return { paper: P.bg, ink: P.ink, num, sub: subOn(P.bg, P.ink, 0.7) };
}
// 帯の割り付け: 主役を避けた側（下に空きがあれば下を優先）。題名（大）と、その下に値段・要点の段
function bandLayout(ctx, L, I, M) {
  const u = L.u;
  // 下の帯を優先するのは、十分な高さがあるとき（一番広い帯の6割以上か、画面の15%以上）
  const big = L.free[0] ? L.free[0].h : 0;
  const bot = L.free.find((f) => f.side === 'bottom' && f.h > 0.1 * L.h && (f.h >= big * 0.6 || f.h >= 0.15 * L.h));
  const zb = bot || L.free[0] || { side: 'top', x: L.safe.x, y: L.safe.y, w: L.safe.w, h: 0.12 * L.h };
  const pad = u * 0.035;
  const box = { x: L.w * 0.08, w: L.w * 0.84 };
  const maxH = Math.max(u * 0.12, zb.h - pad * 2);
  const has = !!I.title, rowOn = I.np > 0;
  const tLines = has ? ((I.title.includes('\n') ? I.title.split('\n') : textUnits(I.title) > 9 && niceWrap(I.title)) || wrapJa(I.title, MAXCH)) : [];
  const rowH = rowOn ? Math.min(maxH * (has ? 0.5 : 0.9), u * 0.17) : 0;
  const tS = has ? Math.min(u * 0.12, (box.w / wOf(ctx, tLines, M.head)) * 100, (maxH - rowH - (rowOn ? u * 0.02 : 0)) / (tLines.length * 1.14)) : 0;
  const tH = tLines.length * tS * 1.14;
  // 値段（points[0]）と残りの要点を1段に並べる
  const row = [];
  if (rowOn) {
    const big = tagBlock(ctx, M, I.points[0], box.w * (I.np > 1 ? 0.55 : 0.9), rowH, u * 0.17, u);
    row.push({ i: 0, c: big });
    for (let k = 1; k < I.np; k++) row.push({ i: k, c: tagBlock(ctx, M, I.points[k], box.w * 0.4 / (I.np - 1), rowH * 0.6, big.s * 0.55, u) });
  }
  const rowUsed = row.length ? Math.max(...row.map((r) => r.c.h)) : 0;
  const innerH = tH + (row.length ? rowUsed + u * 0.025 : 0);
  if (!innerH) return null;
  const bh = innerH + pad * 1.6;
  const y = bot ? Math.min(zb.y + (zb.h - bh) * 0.35, L.h * 0.88 - bh) : Math.max(L.h * 0.1, zb.y + (zb.h - bh) * 0.6);
  let xx = box.x;
  const al = M.align === 'center' ? 'center' : 'left';
  if (al === 'center') { const used = row.reduce((a, r) => a + r.c.w, 0) + (row.length - 1) * u * 0.04; xx = box.x + (box.w - used) / 2; }
  row.forEach((r) => { r.x = xx; r.y = y + pad * 0.8 + tH + u * 0.025 + (rowUsed - r.c.h); xx += r.c.w + u * 0.04; });
  return { y, h: bh, side: bot ? 'bottom' : zb.side, pad, box, tLines, tS, tH, row, al };
}
function drawBand(ctx, L, M, P, I, B, T, t) {
  if (!B) return;
  const u = L.u, col = bandColors(M, P);
  const kIn = M.key === 'genki' ? ease.outBack(prog(t, T.tTitle, 0.38 * M.m.slow), 1.4) : ease.outCubic(prog(t, T.tTitle, 0.5 * M.m.slow));
  const kOut = ease.inOut(prog(t, T.tOut, T.out));
  if (kIn <= 0 || kOut >= 1) return;
  // 帯は画面の横から入る（下の帯は左から、上の帯は右から）。引くときは同じ向きへ戻る
  const dir = B.side === 'bottom' ? -1 : 1;
  const off = (1 - kIn + kOut) * L.w * dir;
  ctx.save();
  ctx.translate(off, 0);
  ctx.fillStyle = 'rgba(20,14,8,0.14)'; ctx.fillRect(0, B.y + u * 0.008, L.w, B.h);
  ctx.fillStyle = col.paper; ctx.fillRect(0, B.y, L.w, B.h);
  if (M.key === 'joushitsu') { ctx.fillStyle = rgba(col.num, 0.8); const lw = Math.max(1, u * 0.002); ctx.fillRect(0, B.y + u * 0.014, L.w, lw); ctx.fillRect(0, B.y + B.h - u * 0.014 - lw, L.w, lw); }
  // 題名: 帯が着いてから線の下からせり上がる
  const x = B.al === 'center' ? B.box.x + B.box.w / 2 : B.box.x;
  if (B.tLines.length) {
    const k = ease.outCubic(prog(t, T.tTitle + 0.18 * M.m.slow, 0.4 * M.m.slow));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, B.y, L.w, B.y + B.pad * 0.8 + B.tH - B.y + u * 0.01); ctx.clip();
    ctx.fillStyle = col.ink;
    fill(ctx, B.tLines, x, B.y + B.pad * 0.8 + (1 - k) * B.tH * 1.1, B.tS, 1.14, M.head, B.al);
    ctx.restore();
  }
  // 値段と要点: 最後に静かに入る（下から少し上がって止まる。行き過ぎなし）
  B.row.forEach((r) => {
    const at = T.rows[r.i];
    const k = ease.outCubic(prog(t, at, 0.42 * M.m.slow));
    if (k <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, B.y, L.w, B.h); ctx.clip();
    ctx.translate(0, (1 - k) * r.c.h * 0.6);
    ctx.globalAlpha = clamp(k * 2.5);
    r.c.draw(r.x, r.y, col);
    ctx.restore();
  });
  ctx.restore();
}

// ---------- 見せ場のカメラ ----------
function detailBox(L, B) {
  if (!B) return L.B;
  return B.side === 'bottom' ? { x: 0, y: 0, w: L.w, h: B.y } : { x: 0, y: B.y + B.h, w: L.w, h: L.h - B.y - B.h };
}
export function revealCams(L, I, B) {
  const box = detailBox(L, B);
  return I.details.map((d) => zoomCamP(L.A, d, box, L.cap, Math.max(L.w / L.A.iw, L.h / L.A.ih) * 1.01));
}
function camAt(L, I, M, T, t, cams) {
  const S = T.stops, H = L.hero;
  if (t < T.t0) {
    // 現れた直後は全体がごくゆっくり寄っている
    return { ...H, s: H.s * (1 + 0.02 * prog(t, T_OPEN, T.t0 - T_OPEN)) };
  }
  const drift = (i, x) => { const c = cams[i]; const k = clamp(x / Math.max(0.1, S[i].b - S[i].a)); return { ...c, s: c.s * (1 + 0.08 * ease.inOut(k)), ax: c.ax + (i % 2 ? -1 : 1) * L.u * 0.06 * (k - 0.5) }; };
  const start = { ...H, s: H.s * 1.02 };
  for (let i = 0; i < S.length; i++) {
    const from = i === 0 ? start : drift(i - 1, S[i - 1].b - S[i - 1].a);
    const ga = S[i].a - T.glide;
    if (t < S[i].a) return mixCam(from, drift(i, 0), ease.inOut(prog(t, ga, T.glide)));
    if (t <= S[i].b) return drift(i, t - S[i].a);
  }
  const last = drift(S.length - 1, S[S.length - 1].b - S[S.length - 1].a);
  if (t < T.tHome) return mixCam(last, H, ease.inOut(prog(t, T.tBack, T.glide)));
  return pushCam(L.A, L, I, t, T.tHome, T.Tc);
}

// ---------- 絵 ----------
export function draw(ctx, t, { w, h, input = {}, state }, TL) {
  const I = normInputP(input);
  const M = moodOf(I);
  const T = times(I, M, TL);
  t = clamp(t, 0, T.D);
  const P = palette(I.colors);
  const A = assets(input, I.colors, state);
  const L = layoutFull(w, h, A, I);
  const B = bandLayout(ctx, L, I, M);
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  if (t >= T.Tc) { handoff(ctx, { A, L, P, I, lt: t - T.Tc, cam: pushCam(A, L, I, T.Tc - 1e-4, T.tHome, T.Tc) }); return; }
  const cams = revealCams(L, I, B);
  photoFull(ctx, A, L, camAt(L, I, M, T, t, cams), P);
  const k = openK(T, M, t);
  if (t > T_OPEN + T.open * 0.55) sweep(ctx, L, t, T_OPEN + T.open * 0.55, 0.55 * M.m.slow);
  if (k < 1) {
    const face = curtainFace(L, M, P, I);
    if (k <= 0.002) {
      // 閉じている間は1枚の幕（真ん中の合わせ目に細い陰だけ）。ひだはゆっくり揺れる
      ctx.drawImage(face, 0, 0, w, h);
      foldShade(ctx, L, 0, w / 2, 4, 0.06, 0, t, h, -1);
      foldShade(ctx, L, w, w / 2, 4, 0.06, 0, t, h, 1);
      ctx.fillStyle = 'rgba(20,14,8,0.12)'; ctx.fillRect(w / 2 - L.u * 0.002, 0, L.u * 0.004, h);
    } else {
      drawHalf(ctx, L, M, face, -1, k, t);
      drawHalf(ctx, L, M, face, 1, k, t);
    }
  }
  drawBand(ctx, L, M, P, I, B, T, t);
}

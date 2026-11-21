// product の決め技「layers（奥行き）」。写真が立体的に動く定番（3Dズーム／パララックス）。器・花・菓子など上質・やさしい物向け。
// 写真を切り絵の重なりとして見せる: 奥の層（写真全体）・主役の層（主役の周りを手で切り抜いた紙。白い切り口と影）・手前の層（商品名を刷った紙の帯）。
//  0秒〜   層が分かれた状態から始まり、カメラが横へゆっくり回り込む（層ごとにずれて奥行きが見える）。
//          ピントは初め奥の壁（冒頭の一言の札が貼ってある）。主役へピントが送られ、手前の紙の帯（商品名）が入ってくる
//  次      見せ場: カメラが details へゆっくり寄り続ける（カットしない）。寄る途中でピントが外れ、着くと合う（ピント送り）
//  次      全体へ戻りながら層が1枚に戻る。細い罫線の札（値段）が細い糸で静かに降りてくる
//  最後    締め（lib/closing.js）へ。札はその場でふくらんで縮んで消える
// 本物の立体に見せない＝切り絵の重なり。主役の矩形の境目は、矩形より一回り大きく手で切った紙の形にして、切り口に白い厚みと影を付ける。
import { clamp, lerp, prog, ease, rgba, fill, wOf, layoutFull, tagLayoutP, handoff, pushCam, shade, normInputP, MAXCH, photoFull } from './product_common.js';
import { rng, textOn, subOn, contrast, wrapJa, textUnits } from '../kit.js';
import { closeCues, closeTimes, niceWrap } from '../closing.js';
import { paperColors, paperShape, drawPaper } from '../parts.js';
import { moodOf } from '../mood.js';
import { palette, assets, camRect, camTransform, mixCam, makeCanvas } from '../photo.js';

// ---------- 時刻表 ----------
function times(I, M, TL) {
  const Tc = TL.tClose, sl = Math.min(1.2, M.m.slow);
  const tI = 1.8 * sl;                                   // 回り込み（冒頭）が終わる
  const priceLen = I.np ? 0.75 + (I.np - 1) * 0.45 : 0;
  const total = Tc - tI - priceLen - 0.45;
  const glide = clamp((total * 0.62) / (I.nd + 1), 0.5, 1.0 * sl);
  const dwell = Math.max(0.3, (total - (I.nd + 1) * glide) / I.nd);
  const stops = I.details.map((_, i) => { const a = tI + glide + i * (glide + dwell); return { a, b: a + dwell }; });
  const tBack = stops[stops.length - 1].b, tHome = tBack + glide;
  const tags = I.points.map((_, k) => tHome + 0.05 + k * 0.45);
  const lastTag = tags.length ? tags[tags.length - 1] + 0.6 : tHome;
  return { Tc, D: TL.D, tI, glide, dwell, stops, tBack, tHome, tags, tPush: Math.min(lastTag, Tc - 0.3), tStrip: 0.55 * sl, tFocus: 0.75 * sl };
}

export function cues(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const c = [{ t: 0.04, k: 'whoosh' }];
  if (I.title) c.push({ t: T.tStrip + 0.05, k: 'sheet' });
  c.push({ t: T.tFocus + 0.5, k: 'snap' });
  T.stops.forEach((s) => c.push({ t: s.a - T.glide, k: 'whoosh' }, { t: s.a - 0.04, k: 'snap' }));
  c.push({ t: T.tBack + 0.05, k: 'whoosh' });
  T.tags.forEach((t) => c.push({ t: t + 0.5, k: 'rope' }));
  c.push(...closeCues(I, T.Tc));
  return c.filter((x) => x.t < T.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const CT = closeTimes(I);
  const out = [{ t: 0.2, why: '層が分かれて回り込み始め・ピントは奥（hook）' }, { t: T.tI * 0.55, why: '回り込みの途中・手前の帯（商品名）' }, { t: T.tI - 0.1, why: '回り込み終わり・ピントは主役' }];
  T.stops.forEach((s, i) => out.push({ t: s.a - T.glide * 0.5, why: `見せ場${i + 1}へ寄る途中（ピントが外れる）` }, { t: (s.a + s.b) / 2, why: `見せ場${i + 1}` }));
  out.push({ t: T.tBack + T.glide * 0.5, why: '全体へ戻りながら層が1枚に' });
  T.tags.forEach((t, i) => out.push({ t: t + 0.7, why: i ? `要点${i + 1}の札` : '値段の札が降りた' }));
  out.push({ t: T.Tc - 0.05, why: '締めの直前' }, { t: T.Tc + 0.3, why: '締め・色面が滑り込む' }, { t: T.Tc + CT.last + 0.3, why: '締め・入り切った所' }, { t: T.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, T.D - 0.04).toFixed(2) }));
}

// ---------- カメラと層の状態 ----------
// 返す: cam（主役の層のカメラ）, th（回り込み -1〜1）, sep（層の分かれ 0〜1）, fb/fs（奥・主役のぼけ 0〜1）
function stateAt(L, I, M, T, t) {
  const H = L.hero, S = T.stops;
  const amp = M.key === 'genki' ? 1.25 : M.key === 'joushitsu' ? 0.85 : 1;
  // 冒頭: 回り込み（左から右へ）。ゆっくり寄りながら
  if (t < T.tI) {
    const k = ease.inOut(clamp(t / T.tI));
    const th = lerp(-1.4, 0.55, k) * amp;
    const z = 1.06 + 0.04 * k;
    const R = camRect(L.A, H), sx = I.subject.x + I.subject.w / 2, sy = I.subject.y + I.subject.h / 2;
    const cam = { cx: sx, cy: sy, s: H.s * z, ax: R.x + sx * R.w, ay: R.y + sy * R.h, r: 0 };
    // ピント: 奥の壁 → 主役
    const f = ease.inOut(prog(t, T.tFocus, 0.55));
    return { cam, th, sep: 1, fb: lerp(0.0, 0.75, f), fs: lerp(0.85, 0, f) };
  }
  const homeCam = (() => { const R = camRect(L.A, H), sx = I.subject.x + I.subject.w / 2, sy = I.subject.y + I.subject.h / 2; return { cx: sx, cy: sy, s: H.s * 1.1, ax: R.x + sx * R.w, ay: R.y + sy * R.h, r: 0 }; })();
  const dcam = (i, x) => { const c = L.details[i], k = clamp(x / Math.max(0.1, S[i].b - S[i].a)); return { ...c, s: c.s * (1 + 0.09 * ease.inOut(k)), ay: c.ay + L.u * 0.03 * (k - 0.5) }; };
  const thAt = (i) => (i % 2 ? -0.45 : 0.45) * amp;
  for (let i = 0; i < S.length; i++) {
    const fromCam = i === 0 ? homeCam : dcam(i - 1, S[i - 1].b - S[i - 1].a);
    const fromTh = i === 0 ? 0.55 * amp : thAt(i - 1);
    if (t < S[i].a) {
      const k = ease.inOut(prog(t, S[i].a - T.glide, T.glide));
      // 寄る途中でピントが外れ、着く直前に合う
      const blur = Math.sin(Math.PI * clamp(k * 1.15)) * 0.55;
      return { cam: mixCam(fromCam, dcam(i, 0), k), th: lerp(fromTh, thAt(i), k), sep: 1, fb: 0.75, fs: blur };
    }
    if (t <= S[i].b) { const x = t - S[i].a; return { cam: dcam(i, x), th: thAt(i) + (i % 2 ? -1 : 1) * 0.35 * clamp(x / (S[i].b - S[i].a)), sep: 1, fb: 0.75, fs: 0 }; }
  }
  const last = dcam(S.length - 1, S[S.length - 1].b - S[S.length - 1].a);
  const lastTh = thAt(S.length - 1) + (S.length % 2 ? 0.35 : -0.35);
  if (t < T.tHome) {
    const k = ease.inOut(prog(t, T.tBack, T.glide));
    return { cam: mixCam(last, H, k), th: lerp(lastTh, 0, k), sep: 1 - k, fb: 0.75 * (1 - k), fs: 0 };
  }
  return { cam: pushCam(L.A, L, I, t, T.tPush, T.Tc), th: 0, sep: 0, fb: 0, fs: 0 };
}
// 層ごとのカメラ: 奥は主役と逆へずれて少し大きい（端が見えない）。手前の紙は大きくずれる
// 主役が写真の左右の端まである写真は、横のずれを小さくする（ずれると主役の端が二重に見える）。奥行きはピント送りと寄りで見せる
const sideAmp = (I) => (I.subject.x < 0.05 || I.subject.x + I.subject.w > 0.95 ? 0.32 : 1);
function layerCam(L, st0, depth) {
  const st = { ...st0, th: st0.th * sideAmp(L.I) };
  const u = L.u, c = st.cam, sep = st.sep;
  if (depth < 0) {
    // 奥の層はずれても端が見えない大きさにする（写真が見えている幅＋ずれの2倍を覆う）
    const dx = st.th * u * 0.055 * sep;
    const vis = Math.min(L.w, L.A.iw * c.s);
    const need = (vis + 2 * Math.abs(dx) + 2) / L.A.iw;
    return { ...c, s: Math.max(c.s * (1 + 0.07 * sep), need * (sep > 0 ? 1 : 0) || c.s), ax: c.ax - dx };
  }
  return { ...c, s: c.s * (1 + 0.015 * sep), ax: c.ax + st.th * u * 0.03 * sep };
}

// ---------- 主役の層の型（境をぼかす） ----------
// 主役の矩形を少し広げた角の丸い形を、縁を広くぼかした面にする（画像の 1/4 の大きさで1回だけ作る）。
// 画像の端に触れている辺も内側でぼかして終える。grow: 広げる割合、soft: ぼかす幅（主役の短い辺に対する割合）
const masks = new Map();
function featherMask(A, I, grow, soft) {
  const key = [A.iw, A.ih, I.subject.x, I.subject.y, I.subject.w, I.subject.h, grow, soft].join('|');
  if (masks.has(key)) return masks.get(key);
  const k = 0.25, W = Math.max(8, Math.round(A.iw * k)), H = Math.max(8, Math.round(A.ih * k));
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const s = I.subject;
  const sw = s.w * W, sh = s.h * H, m = Math.min(sw, sh);
  const g = m * grow, f = Math.max(2, m * soft);
  let x0 = s.x * W - g, y0 = s.y * H - g, x1 = (s.x + s.w) * W + g, y1 = (s.y + s.h) * H + g;
  // 主役が画像の端に触れていても、型は画像の内側でぼかして終える（層がずれたとき写真の端が線に見えないように）
  x0 = Math.max(f * 1.2, x0); y0 = Math.max(f * 1.2, y0); x1 = Math.min(W - f * 1.2, x1); y1 = Math.min(H - f * 1.2, y1);
  const N = 28;
  for (let i = 0; i < N; i++) {
    const q = i / (N - 1);                // 0 外側 → 1 内側
    const ins = (q - 0.5) * 2 * f;        // ぼかしの中心が元の縁
    const r = Math.max(0, m * 0.18 - ins);
    x.globalAlpha = 1 / N * 1.9;
    const a0 = x0 + ins, b0 = y0 + ins, a1 = x1 - ins, b1 = y1 - ins;
    if (a1 <= a0 || b1 <= b0) continue;
    x.fillStyle = '#000';
    x.beginPath(); x.moveTo(a0 + r, b0); x.arcTo(a1, b0, a1, b1, r); x.arcTo(a1, b1, a0, b1, r); x.arcTo(a0, b1, a0, b0, r); x.arcTo(a0, b0, a1, b0, r); x.closePath(); x.fill();
  }
  masks.set(key, c);
  if (masks.size > 16) masks.clear();
  return c;
}
const scratch = new Map();
function scratchCanvas(name, w, h) {
  const key = name + w + 'x' + h;
  if (!scratch.has(key)) { if (scratch.size > 8) scratch.clear(); scratch.set(key, makeCanvas(Math.round(w), Math.round(h))); }
  return scratch.get(key);
}
function drawPhotoLayer(ctx, A, cam, soft) {
  ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
  if (soft > 0.01) { ctx.globalAlpha = clamp(soft); ctx.drawImage(A.soft, 0, 0, A.iw, A.ih); }
  ctx.restore();
}
// 型の面で切り抜いた写真の層を ctx に重ねる。fill: 写真の代わりに塗る（影など）
function maskedLayer(ctx, L, A, cam, mask, drawFn, alpha = 1) {
  const c = scratchCanvas('layer', L.w, L.h), x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, L.w, L.h);
  drawFn(x);
  x.globalCompositeOperation = 'destination-in';
  x.save(); camTransform(x, A, cam); x.drawImage(mask, 0, 0, A.iw, A.ih); x.restore();
  x.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalAlpha *= alpha; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore();
}

// ---------- 奥の壁の札（hook）と手前の紙の帯（商品名） ----------
function textLayout(ctx, L, I, M) {
  const Z = L.Z, u = L.u;
  const both = I.hook && I.title;
  const outer = Z.side === 'top' ? 'top' : 'bottom';
  const stripH = I.title ? Math.min(Z.h * (both ? 0.42 : 0.9), u * 0.24) : 0;
  const hookH = I.hook ? Math.min(Z.h * (both ? 0.5 : 0.8), u * 0.22) : 0;
  // 帯は画面の端側、札は主役の側
  const stripY = outer === 'top' ? Z.y : Z.y + Z.h - stripH;
  const hookY = outer === 'top' ? Z.y + Z.h - hookH : Z.y;
  let strip = null, hook = null;
  if (I.title) {
    const lines = (I.title.includes('\n') ? I.title.split('\n') : textUnits(I.title) > 9 && niceWrap(I.title)) || wrapJa(I.title, MAXCH);
    const s = Math.min(u * 0.11, (Z.w * 0.86 / wOf(ctx, lines, M.head)) * 100, (stripH * 0.72) / (lines.length * 1.12));
    strip = { y: stripY, h: stripH, lines, s, edge: outer === 'top' ? 'bottom' : 'top' };
  }
  if (I.hook) {
    const lines = (I.hook.includes('\n') ? I.hook.split('\n') : textUnits(I.hook) > 7 && niceWrap(I.hook)) || wrapJa(I.hook, MAXCH);
    const s = Math.min(u * 0.11, (Z.w * 0.6 / wOf(ctx, lines, M.head)) * 100, (hookH * 0.7) / (lines.length * 1.12));
    const tw = (wOf(ctx, lines, M.head) * s) / 100;
    const g = { w: tw + s * 1.0, h: lines.length * s * 1.12 + s * 0.55, rot: -0.025, lines, s };
    g.x = M.align === 'center' ? Z.x + (Z.w - g.w) / 2 : Z.x + Z.w * 0.04; g.y = hookY + (hookH - g.h) / 2;
    hook = g;
  }
  return { strip, hook };
}
function stripColors(M, P) {
  if (M.key === 'genki') { const ink = textOn(P.accent, P.ink); return { paper: P.accent, ink }; }
  return { paper: P.bg, ink: contrast(P.accent, P.bg) >= 3 && M.key === 'joushitsu' ? P.ink : P.ink };
}
function drawStrip(ctx, L, M, P, S, dx, dy) {
  if (!S) return;
  const u = L.u, col = stripColors(M, P);
  const x0 = -u * 0.3 + dx, x1 = L.w + u * 0.3 + dx;
  const N = 48;
  const edgeY = (x, k) => { const base = S.edge === 'top' ? S.y : S.y + S.h; return base + (S.edge === 'top' ? -1 : 1) * (u * 0.012 * Math.sin(x / u * 9 + 1.3) + u * 0.006 * Math.sin(x / u * 23)) * k; };
  const path = (off) => {
    ctx.beginPath();
    if (S.edge === 'top') {
      ctx.moveTo(x0, S.y + S.h + u * 0.4 + dy);
      for (let i = 0; i <= N; i++) { const x = lerp(x0, x1, i / N); ctx.lineTo(x + off[0], edgeY(x - dx, 1) + dy + off[1]); }
      ctx.lineTo(x1, S.y + S.h + u * 0.4 + dy);
    } else {
      ctx.moveTo(x0, S.y - u * 0.4 + dy);
      for (let i = 0; i <= N; i++) { const x = lerp(x0, x1, i / N); ctx.lineTo(x + off[0], edgeY(x - dx, 1) + dy + off[1]); }
      ctx.lineTo(x1, S.y - u * 0.4 + dy);
    }
    ctx.closePath();
  };
  // 帯は画面の端までの紙（端の側は画面の外まで続く）
  ctx.save();
  ctx.fillStyle = 'rgba(20,14,8,0.22)'; path([u * 0.008, S.edge === 'top' ? -u * 0.004 : u * 0.016]); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; path([0, S.edge === 'top' ? -u * 0.005 : u * 0.005]); ctx.fill();
  ctx.fillStyle = col.paper; path([0, 0]); ctx.fill();
  if (M.key === 'joushitsu') {
    ctx.strokeStyle = rgba(P.accent, 0.8); ctx.lineWidth = Math.max(1, u * 0.002);
    const ly = S.edge === 'top' ? S.y + S.h - u * 0.02 + dy : S.y + u * 0.02 + dy;
    ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x1, ly); ctx.stroke();
  }
  ctx.fillStyle = col.ink;
  const al = M.align === 'center' ? 'center' : 'left';
  const tx = al === 'center' ? L.w / 2 + dx : L.Z.x + L.u * 0.02 + dx;
  fill(ctx, S.lines, tx, S.y + (S.h - S.lines.length * S.s * 1.12) / 2 + dy, S.s, 1.12, M.head, al);
  ctx.restore();
}
function drawHookCard(ctx, L, M, P, I, g, soft) {
  if (!g) return;
  const col = paperColors(M, P);
  drawPaper(ctx, L.u, g, col, { a: 1, s: 1, lift: 0, corner: 0.12, rot: 0 }, () => {
    ctx.fillStyle = M.key === 'genki' ? col.ink : col.num;
    fill(ctx, g.lines, g.x + g.w / 2, g.y + g.s * 0.22, g.s, 1.12, M.head, 'center');
  }, 1, { ...paperShape(M), rule: true });
  void soft;
}

// ---------- 糸で降りてくる札（値段・要点） ----------
function drawHung(ctx, L, M, P, g, at, t, pop = 1) {
  const x = t - at;
  if (x < 0) return;
  const u = L.u, col = paperColors(M, P);
  const k = ease.outCubic(clamp(x / (0.75 * M.m.slow)));
  const drop = (1 - k) * L.h * 0.05;
  const railY = Math.max(L.h * 0.1, L.Z.y - u * 0.02);
  const sway = Math.sin(x * 3.2) * 0.012 * Math.exp(-1.5 * x) * (M.key === 'joushitsu' ? 0.4 : 1);
  ctx.save();
  ctx.globalAlpha *= clamp(x / 0.18);
  const cx = g.x + g.w / 2, cy = g.y + g.h / 2 - drop;
  // 糸（2本）
  ctx.strokeStyle = M.key === 'joushitsu' ? rgba(P.ink, 0.55) : rgba(P.ink, 0.45); ctx.lineWidth = Math.max(1, u * 0.0016);
  for (const sx of [-0.32, 0.32]) { ctx.beginPath(); ctx.moveTo(cx + sx * g.w, railY); ctx.lineTo(cx + sx * g.w + sway * g.h, g.y - drop + g.h * 0.06); ctx.stroke(); }
  ctx.translate(cx, cy); ctx.rotate(sway); ctx.scale(pop, pop); ctx.translate(-cx, -cy);
  drawPaper(ctx, u, { ...g, y: g.y - drop, rot: 0 }, col, { a: 1, s: 1, lift: 1 - k, corner: 0.06, rot: 0 }, () => g.c.draw(g.x + g.padX, g.y - drop + g.padY, col), 1, { ...paperShape(M), rule: true });
  ctx.restore();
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
  const tags = tagLayoutP(ctx, L, I, M).map((g) => ({ ...g, rot: 0 }));
  const TX = textLayout(ctx, L, I, M);
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const over = (c, pop = 1, tt = t) => tags.forEach((g) => drawHung(c, L, M, P, g, T.tags[g.i], tt, pop));
  if (t >= T.Tc) { handoff(ctx, { A, L, P, I, lt: t - T.Tc, cam: pushCam(A, L, I, T.Tc - 1e-4, T.tPush, T.Tc), over: (c, pop) => over(c, pop, T.Tc - 1e-4) }); return; }
  const st = stateAt(L, I, M, T, t);
  const bc = layerCam(L, st, -1), sc = layerCam(L, st, 0);
  const u = L.u;
  // 層が1枚に戻り切ったら、ただの写真（締めへそのまま渡せる絵）
  if (st.sep < 0.001) photoFull(ctx, A, L, st.cam, P);
  else {
    // 奥の層: 写真全体をぼかし、主役の所はさらに崩した色にする（主役がずれても二重に見えない）
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
    drawPhotoLayer(ctx, A, bc, st.fb);
    const hole = featherMask(A, I, 0.12, 0.16);
    maskedLayer(ctx, L, A, bc, hole, (x) => { x.save(); camTransform(x, A, bc); x.drawImage(A.tiny, 0, 0, A.iw, A.ih); x.restore(); }, 0.85 * st.sep);
    ctx.restore();
  }
  if (st.sep >= 0.001) {
    // 主役の層: 下に柔らかい影を落としてから、境をぼかして重ねる
    const sub = featherMask(A, I, 0.05, 0.11);
    const sh = { ...sc, ax: sc.ax + u * 0.012 * st.sep, ay: sc.ay + u * 0.03 * st.sep };
    maskedLayer(ctx, L, A, sh, sub, (x) => { x.fillStyle = 'rgba(20,14,8,1)'; x.fillRect(0, 0, w, h); }, 0.18 * st.sep);
    maskedLayer(ctx, L, A, sc, sub, (x) => { x.fillStyle = P.bg; drawPhotoLayer(x, A, sc, st.fs); });
  }
  // 奥の壁の札（hook）: 奥の層と同じだけずれる（字が主役の層のぼかしに隠れないよう、主役の層の後に描く）。見せ場へ寄り始めると画面の端へ抜ける
  const exitK = ease.inOut(prog(t, T.tI, T.glide * 0.8));
  if (TX.hook && exitK < 1) {
    ctx.save();
    ctx.translate(-st.th * sideAmp(I) * u * 0.055 * st.sep, (L.Z.side === 'top' ? -1 : 1) * exitK * h * 0.4);
    drawHookCard(ctx, L, M, P, I, TX.hook, st.fb);
    ctx.restore();
  }
  // 手前の紙の帯（商品名）: 回り込みの途中で画面の端側から入り、主役より大きくずれる。見せ場へ寄ると画面の外へ抜ける
  if (TX.strip) {
    const kin = ease.outCubic(prog(t, T.tStrip, 0.7 * Math.min(1.2, M.m.slow)));
    const dir = TX.strip.edge === 'bottom' ? -1 : 1; // 上の帯は上から、下の帯は下から
    const off = (1 - kin + exitK) * (TX.strip.h + u * 0.08) * dir;
    if (kin > 0 && exitK < 1) drawStrip(ctx, L, M, P, TX.strip, st.th * u * 0.09 * st.sep, off);
  }
  over(ctx);
}

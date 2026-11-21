// product の決め技「stamp（値札・判子がドン）」。限定・セール・期間もの向け（元気）。
//  0秒〜   写真は最初から画面いっぱいで、ゆっくり寄っている。冒頭の一言（hook）の大きな判子が宙で溜める
//  0.7秒前後 判子がドンと押される。押した瞬間に写真が少し沈み、画面が3コマ揺れる。判子は少し傾き、インクがかすれる
//  次      見せ場: 寄りの向きを変えながら details へ速く寄っては流れる（判子は写真に押してあるので一緒に動く）
//  次      全体に戻ると、紐つきの値札が上から振れながら降りてきて止まる。残りの要点は小さな札が順に貼られる
//  最後    締め（lib/closing.js）へ。判子と札はその場でふくらんで縮んで消える
// 時刻表は締めに入る時刻（slam と同じ）から割る。雰囲気で判子の形・色・弾みが変わる。
import { clamp, lerp, prog, ease, rgba, fill, wOf, layoutFull, tagLayoutP, handoff, pushCam, photoFull, frameShake, shade, normInputP, MAXCH } from './product_common.js';
import { rng, textOn, subOn, contrast, wrapJa, textUnits } from '../kit.js';
import { closeCues, closeTimes, niceWrap } from '../closing.js';
import { paperColors, paperShape, drawPaper, pasteState } from '../parts.js';
import { moodOf } from '../mood.js';
import { palette, assets, makeCanvas, camRect, mixCam, swing } from '../photo.js';

// ---------- 時刻表 ----------
function times(I, M, TL) {
  const Tc = TL.tClose, sl = M.m.slow;
  const tPress = 0.7 * Math.min(1.2, sl);
  const t0 = tPress + 0.8;                       // 1つ目の見せ場へ寄り始める
  const move = 0.3 * Math.min(1.25, sl);
  const home = 0.42 * Math.min(1.2, sl);
  const priceLen = I.np ? 1.0 + (I.np - 1) * 0.45 : 0;
  const avail = Tc - t0 - home - priceLen - 0.5;
  const dwell = clamp((avail - I.nd * move) / I.nd, 0.5, 1.5);
  const stops = I.details.map((_, i) => { const a = t0 + move + i * (move + dwell); return { a, b: a + dwell }; });
  const tBack = stops[stops.length - 1].b, tHome = tBack + home;
  const tags = I.points.map((_, k) => (k ? tHome + 0.15 + 0.95 + (k - 1) * 0.45 : tHome + 0.12));
  const lastTag = tags.length ? tags[tags.length - 1] + (I.np === 1 ? 0.6 : 0.2) : tHome;
  return { Tc, D: TL.D, tPress, t0, move, home, dwell, stops, tBack, tHome, tags, tPush: Math.min(lastTag, Tc - 0.3) };
}

export function cues(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const c = [];
  if (stampText(I)) c.push({ t: 0.02, k: 'swish' }, { t: T.tPress, k: 'press' });
  T.stops.forEach((s) => c.push({ t: s.a - T.move, k: 'whoosh' }));
  c.push({ t: T.tBack + 0.02, k: 'whoosh' });
  T.tags.forEach((t, k) => c.push(k ? { t: t + 0.1, k: 'paste' } : { t: t + 0.42, k: 'rope' }));
  c.push(...closeCues(I, T.Tc));
  return c.filter((x) => x.t < T.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input, TL) {
  const I = normInputP(input), M = moodOf(I), T = times(I, M, TL);
  const CT = closeTimes(I);
  const out = [{ t: 0.3, why: '写真がゆっくり寄る・判子が溜める' }, { t: T.tPress + 0.03, why: '判子がドン（沈む）' }, { t: T.tPress + 0.5, why: '押した判子（かすれ）' }];
  T.stops.forEach((s, i) => out.push({ t: (s.a + s.b) / 2, why: `見せ場${i + 1}` }));
  if (I.np) out.push({ t: T.tags[0] + 0.3, why: '値札が振れながら降りる' }, { t: T.tags[0] + 0.9, why: '値札が止まった' });
  if (I.np > 1) out.push({ t: T.tags[I.np - 1] + 0.3, why: '小さな札が貼られた' });
  out.push({ t: T.Tc - 0.05, why: '締めの直前' }, { t: T.Tc + 0.3, why: '締め・色面が滑り込む' }, { t: T.Tc + CT.last + 0.3, why: '締め・入り切った所' }, { t: T.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, T.D - 0.04).toFixed(2) }));
}

// ---------- 判子 ----------
// 判子に入れる言葉は hook。無ければ判子を押さない（型が言葉を足さない）
const stampText = (I) => I.hook || '';
function inkColor(M, P) {
  const c = M.key === 'joushitsu' ? shade(P.accent, -0.1) : P.accent;
  // 薄い色の判子は写真の上で読めないので、白との差が3:1に届くまで濃くする
  let k = c;
  for (let i = 0; i < 6 && contrast(k, '#FFFFFF') < 3; i++) k = shade(k, -0.15);
  return k;
}
// 判子の割り付け: Z の中。要点があれば片側に寄せ、残りを札に使う
const SW = { genki: 1.3, yasashii: 1.45, joushitsu: 1 }; // 判子の横幅（高さに対する倍率）
function stampLayout(L, I, M) {
  const Z = L.Z, u = L.u;
  const tall = Z.h >= 0.22 * L.h;
  const has = I.np > 0;
  let box, rest;
  if (!has) box = { x: Z.x, y: Z.y, w: Z.w, h: Z.h };
  else if (tall) { box = { x: Z.x, y: Z.y, w: Z.w, h: Z.h * 0.55 }; rest = { x: Z.x, y: Z.y + Z.h * 0.55, w: Z.w, h: Z.h * 0.45, side: Z.side }; }
  else { box = { x: Z.x, y: Z.y, w: Z.w * 0.54, h: Z.h }; rest = { x: Z.x + Z.w * 0.56, y: Z.y, w: Z.w * 0.44, h: Z.h, side: Z.side }; }
  const wide = SW[M.key] || 1;
  const size = Math.min(box.h * 0.96, (box.w * 0.94) / wide, u * 0.62);
  // 主役の横の空き（正方形の画面などで上下の帯が細いとき）の方が大きく押せるなら、そちらに押す
  const sub = L.sub, sf = L.safe;
  const cols = [{ x: sf.x, y: sf.y, w: sub.x - sf.x - u * 0.02, h: sf.h }, { x: sub.x + sub.w + u * 0.02, y: sf.y, w: sf.x + sf.w - sub.x - sub.w - u * 0.02, h: sf.h }].filter((c) => c.w > 0);
  for (const c of cols) {
    const s2 = Math.min(c.h * 0.5, (c.w * 0.94) / wide, u * 0.62);
    if (s2 > size * 1.15) return { cx: c.x + c.w / 2, cy: c.y + Math.min(c.h * 0.3, s2 * 0.7), size: s2, rest: Z };
  }
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2, size, rest: rest || Z };
}
const inks = new Map();
function stampInk(L, M, P, I, size) {
  const txt = stampText(I);
  const key = [Math.round(size), M.key, P.accent, txt].join('|');
  if (inks.has(key)) return inks.get(key);
  const pad = size * 0.08, W = Math.round(size * (SW[M.key] || 1) + pad * 2), H = Math.round(size + pad * 2);
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const col = inkColor(M, P);
  x.strokeStyle = col; x.fillStyle = col;
  const cx = W / 2, cy = H / 2, s = size;
  let tw, th;
  if (M.key === 'genki') {
    // 太い角丸の枠＋内側に細い枠
    const w = s * 1.26, h = s * 0.92;
    x.lineWidth = s * 0.065; rrect(x, cx - w / 2, cy - h / 2, w, h, s * 0.07); x.stroke();
    x.lineWidth = s * 0.018; rrect(x, cx - w / 2 + s * 0.07, cy - h / 2 + s * 0.07, w - s * 0.14, h - s * 0.14, s * 0.03); x.stroke();
    tw = w * 0.8; th = h * 0.7;
  } else if (M.key === 'joushitsu') {
    // 角印: 四角い枠に細い内枠
    const w = s * 0.92;
    x.lineWidth = s * 0.05; x.strokeRect(cx - w / 2, cy - w / 2, w, w);
    x.lineWidth = s * 0.012; x.strokeRect(cx - w / 2 + s * 0.06, cy - w / 2 + s * 0.06, w - s * 0.12, w - s * 0.12);
    tw = w * 0.74; th = w * 0.74;
  } else {
    // 横長の楕円の二重の枠
    const ex = s * 0.46 * 1.45, ey = s * 0.46;
    x.lineWidth = s * 0.05; x.beginPath(); x.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2); x.stroke();
    x.lineWidth = s * 0.014; x.beginPath(); x.ellipse(cx, cy, ex - s * 0.08, ey - s * 0.08, 0, 0, Math.PI * 2); x.stroke();
    tw = ex * 1.3; th = ey * 1.15;
  }
  const lines = (txt.includes('\n') ? txt.split('\n') : textUnits(txt) > 4 && niceWrap(txt)) || wrapJa(txt, MAXCH);
  const fs = Math.min(th / (lines.length * 1.08), (tw / wOf(x, lines, M.head)) * 100);
  fill(x, lines, cx, cy - (lines.length * fs * 1.08) / 2 - fs * 0.04, fs, 1.08, M.head, 'center');
  // インクのかすれ: 細かい抜け・紙の繊維方向の擦れ・片側が薄い
  const r = rng(4410 + txt.length);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260; i++) { const d = s * (0.004 + r() ** 3 * 0.02); x.globalAlpha = 0.5 + r() * 0.5; x.beginPath(); x.arc(r() * W, r() * H, d, 0, Math.PI * 2); x.fill(); }
  x.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const y = r() * H, x0 = r() * W; x.globalAlpha = 0.35 + r() * 0.4; x.lineWidth = s * (0.004 + r() * 0.01); x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + s * (0.08 + r() * 0.2), y + s * (r() - 0.5) * 0.02); x.stroke(); }
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
  x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  if (inks.size > 16) inks.clear();
  inks.set(key, c);
  return c;
}
function rrect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
// 判子の状態: 宙で溜める（大きく・影が遠い）→ 一気に落ちて押される → 押したあとは紙に乗ったまま
function drawStamp(ctx, L, M, P, I, SL, T, t, pop = 1) {
  if (!stampText(I) || SL.size < L.u * 0.08) return;
  const ink = stampInk(L, M, P, I, SL.size);
  const tp = T.tPress, drop = 0.13;
  const rot = M.key === 'joushitsu' ? -0.035 : -0.12;
  let s, lift, a = 1;
  if (t < tp - drop) { const k = t / (tp - drop); s = lerp(1.75, 1.55, ease.outCubic(k)); lift = 1; a = clamp(t / 0.12); }
  else if (t < tp) { const k = (t - tp + drop) / drop; s = lerp(1.55, 1, k * k); lift = 1 - k * k; }
  else { const x = t - tp; s = 1 + 0.03 * M.m.over * Math.exp(-14 * x) * Math.sin(Math.min(Math.PI, x * 30)) * -1; lift = 0; }
  ctx.save();
  ctx.translate(SL.cx, SL.cy); ctx.rotate(rot + (t < tp ? 0.06 * Math.sin(t * 7) * (1 - clamp(t / tp)) : 0)); ctx.scale(s * pop, s * pop);
  if (lift > 0) {
    // 宙にあるとき: 影が離れて落ちる
    // 宙にあるとき: 柔らかい影が離れて落ちる（インクの形の影）
    ctx.shadowColor = `rgba(20,14,8,${0.35 * lift})`; ctx.shadowBlur = L.u * 0.03 * lift; ctx.shadowOffsetX = L.u * 0.04 * lift; ctx.shadowOffsetY = L.u * 0.07 * lift;
  }
  ctx.globalAlpha = a * (lift > 0 ? 0.97 : 0.9);
  ctx.drawImage(ink, -ink.width / 2, -ink.height / 2);
  ctx.restore();
}

// ---------- 紐つきの値札・小さな札 ----------
function tagCols(M, P) {
  if (M.key === 'genki') { const ink = textOn(P.accent, P.ink); return { paper: P.accent, ink, num: ink, sub: subOn(P.accent, ink, 0.82), edge: shade(P.accent, -0.3) }; }
  return paperColors(M, P);
}
// 値札（points[0]）: 上の吊り点から紐で下がる。降りてきて止まり、振れて収まる
function drawHangTag(ctx, L, M, P, g, T, t, pop = 1) {
  const at = T.tags[0];
  const x = t - at;
  if (x < 0) return;
  const u = L.u, col = tagCols(M, P);
  const top = g.side === 'top';
  const ax = g.x + g.w / 2;
  const pinY = top ? -u * 0.02 : Math.max(L.h * 0.1, g.y - u * 0.09);
  const L0 = g.y - pinY;
  const fall = M.key === 'joushitsu' ? 0.6 : 0.42;
  const dk = M.key === 'joushitsu' ? ease.outCubic(clamp(x / fall)) : clamp(x / fall) ** 2;
  const bounce = x > fall && M.key !== 'joushitsu' ? -Math.exp(-7 * (x - fall)) * Math.sin((x - fall) * 22) * u * 0.016 * M.m.jolt : 0;
  // 上の帯: 吊り具ごと画面の上から降りてくる。下の帯: 留め具から紐が伸びて降りる
  const dy = top ? (1 - dk) * -(g.y + g.h + u * 0.05) + bounce : 0;
  const len = top ? L0 : L0 * dk + bounce;
  const th = swing(x - fall * 0.7, 0.2 * M.m.swing + 0.04, 6.5, 1.6) + (x < fall ? 0.07 * (1 - x / fall) : 0);
  ctx.save();
  ctx.globalAlpha *= top ? 1 : clamp(x / 0.1);
  ctx.translate(ax, pinY + dy); ctx.rotate(th);
  ctx.strokeStyle = M.key === 'joushitsu' ? rgba(P.ink, 0.7) : '#5A4A3A'; ctx.lineWidth = Math.max(1.5, u * 0.003);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len + g.h * 0.12); ctx.stroke();
  if (!top) { ctx.fillStyle = '#6B5B4A'; ctx.beginPath(); ctx.arc(0, 0, u * 0.008, 0, Math.PI * 2); ctx.fill(); }
  const w = g.w, h = g.h, c = Math.min(w, h) * 0.22;
  ctx.translate(0, len + h / 2); ctx.scale(pop, pop); ctx.translate(0, -h / 2);
  const tx = -w / 2, ty = 0;
  ctx.fillStyle = 'rgba(20,14,8,0.18)'; tagPath(ctx, tx + u * 0.01, ty + u * 0.016, w, h, c); ctx.fill();
  ctx.fillStyle = col.paper; tagPath(ctx, tx, ty, w, h, c); ctx.fill();
  if (M.key === 'joushitsu') { ctx.strokeStyle = rgba(col.num, 0.7); ctx.lineWidth = Math.max(1, u * 0.0018); const d = Math.min(w, h) * 0.07; tagPath(ctx, tx + d, ty + d, w - 2 * d, h - 2 * d, c * 0.8); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.arc(0, ty + h * 0.12, u * 0.009, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,14,8,0.35)'; ctx.lineWidth = Math.max(1, u * 0.0016); ctx.stroke();
  g.c.draw(tx + g.padX, ty + g.padY + h * 0.06, col);
  ctx.restore();
}
function tagPath(ctx, x, y, w, h, c) { ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath(); }

// ---------- カメラ ----------
// 見せ場ごとに流れる向きを変える（右上へ・左下へ・寄り込む）
const DIRS = [[1, -0.6, 0.05], [-1, 0.5, 0.06], [0, 0, 0.12]];
function camAt(L, I, M, T, t) {
  const H = L.hero, S = T.stops;
  const flow = (i, x) => {
    const c = L.details[i], d = DIRS[i % 3], k = clamp(x / Math.max(0.1, S[i].b - S[i].a));
    const e = ease.inOut(k) - 0.5;
    return { ...c, ax: c.ax + d[0] * e * L.u * 0.16, ay: c.ay + d[1] * e * L.u * 0.16, s: c.s * (1 + d[2] * (e + 0.5)) };
  };
  // 冒頭: 最初からゆっくり寄っている（主役の中心へ）
  const intro = (tt) => { const z = 1 + 0.045 * clamp(tt / T.t0); const R = camRect(L.A, H); const sx = I.subject.x + I.subject.w / 2, sy = I.subject.y + I.subject.h / 2; return { cx: sx, cy: sy, s: H.s * z, ax: R.x + sx * R.w, ay: R.y + sy * R.h, r: 0 }; };
  if (t < T.t0) return intro(t);
  for (let i = 0; i < S.length; i++) {
    const from = i === 0 ? intro(T.t0) : flow(i - 1, S[i - 1].b - S[i - 1].a);
    if (t < S[i].a) return mixCam(from, flow(i, 0), M.key === 'joushitsu' ? ease.inOut(prog(t, S[i].a - T.move, T.move)) : ease.outExpo(prog(t, S[i].a - T.move, T.move)));
    if (t <= S[i].b) return flow(i, t - S[i].a);
  }
  const last = flow(S.length - 1, S[S.length - 1].b - S[S.length - 1].a);
  if (t < T.tHome) return mixCam(last, H, ease.inOut(prog(t, T.tBack, T.home)));
  return pushCam(L.A, L, I, t, T.tPush, T.Tc);
}
// 写真に押した物（判子・札）を、写真と一緒に動かす: 全体のときの画面の座標 → 今のカメラの画面の座標
function onPhoto(ctx, A, H, cam) {
  const R0 = camRect(A, H), R1 = camRect(A, cam);
  ctx.translate(R1.x, R1.y); ctx.scale(R1.w / R0.w, R1.w / R0.w); ctx.translate(-R0.x, -R0.y);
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
  const SL = stampLayout(L, I, M);
  const tags = tagLayoutP(ctx, { ...L, Z: SL.rest }, I, M, { firstW: 0.92, otherW: 0.7 }).map((g) => ({ ...g, side: SL.rest.side || L.Z.side }));
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const over = (c, pop = 1, tt = t) => {
    drawStamp(c, L, M, P, I, SL, T, tt, pop);
    tags.forEach((g) => {
      if (g.i === 0) drawHangTag(c, L, M, P, g, T, tt, pop);
      else { const st = pasteState(tt, T.tags[g.i], M); if (st) drawPaper(c, L.u, g, tagCols(M, P), { ...st, s: st.s * pop }, () => g.c.draw(g.x + g.padX, g.y + g.padY, tagCols(M, P)), g.i % 2 ? -1 : 1, paperShape(M)); }
    });
  };
  if (t >= T.Tc) { handoff(ctx, { A, L, P, I, lt: t - T.Tc, cam: pushCam(A, L, I, T.Tc - 1e-4, T.tPush, T.Tc), over: (c, pop) => { c.save(); onPhoto(c, A, L.hero, pushCam(A, L, I, T.Tc - 1e-4, T.tPush, T.Tc)); over(c, pop, T.Tc - 1e-4); c.restore(); } }); return; }
  // 押した瞬間に写真が少し沈む（小さくなって戻る）＋画面が3コマ揺れる
  const px = t - T.tPress;
  const sink = stampText(I) && px > 0 ? 1 - 0.022 * Math.min(1.4, M.m.jolt + 0.3) * Math.exp(-10 * px) * Math.cos(16 * px) : 1;
  const [kx, ky] = stampText(I) ? frameShake(L.u, M.m.shake, t, T.tPress, 3) : [0, 0];
  const [jx, jy] = T.tags.length ? frameShake(L.u, M.m.shake * 0.4, t, T.tags[0] + 0.42, 2) : [0, 0];
  let cam = camAt(L, I, M, T, t);
  ctx.save();
  ctx.translate(kx + jx, ky + jy);
  ctx.translate(w / 2, h / 2); ctx.scale(sink, sink); ctx.translate(-w / 2, -h / 2);
  photoFull(ctx, A, L, cam, P);
  // 判子と、写真に貼る札は写真と一緒に動く。紐の値札は画面に吊るす（全体に戻ってから降りてくる）
  ctx.save(); onPhoto(ctx, A, L.hero, cam); drawStamp(ctx, L, M, P, I, SL, T, t);
  tags.forEach((g) => { if (g.i > 0) { const st = pasteState(t, T.tags[g.i], M); if (st) drawPaper(ctx, L.u, g, tagCols(M, P), st, () => g.c.draw(g.x + g.padX, g.y + g.padY, tagCols(M, P)), g.i % 2 ? -1 : 1, paperShape(M)); } });
  ctx.restore();
  ctx.save(); onPhoto(ctx, A, L.hero, cam); tags.forEach((g) => { if (g.i === 0) drawHangTag(ctx, L, M, P, g, T, t); }); ctx.restore();
  ctx.restore();
}

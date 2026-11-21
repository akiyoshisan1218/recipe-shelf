// notice の決め技（list・book・pop）が共通で使う部品。zoom（types/notice.js の本体）は使わない。
// チラシの置き方は「カメラ」{cx, cy, s, ax, ay, r}（画像の中の点 cx,cy を画面の ax,ay に、倍率 s・傾き r で置く）。
// 締め（lib/closing.js の drawSheetClosing）は lt=0 で「地は P.bg・傾き0・白い縁 u×0.012・影 0.26／ぼけ 0.02u／下へ 0.008u」の紙から始まる。
// 決め技は締めの直前にこの絵（drawFlat の lift=0・r=0）だけを残して、camRect を from に渡す。
import { clamp, lerp, prog, ease, rng, rgba, roundRect, textUnits, wrapJa } from '../kit.js';
import { setF, wOf, richW, richDraw, splitValue, richRow } from '../parts.js';
import { faceFor } from '../mood.js';
import { makeCanvas, mesh } from '../photo.js';

export { clamp, lerp, prog, ease, rng, rgba, roundRect, textUnits, wrapJa };
export const BW = 0.012; // 紙の白い縁（u 比）。締めと同じ
export const RICH = (p) => richRow(p, { dates: true });

// ---------- チラシの置き方 ----------
// box に、傾き rot の紙（白い縁込み）が収まるカメラ
export function fitCam(A, box, rot, u, maxS = Infinity) {
  const bw = u * BW, c = Math.cos(rot), sn = Math.abs(Math.sin(rot));
  const s = Math.min((box.w - 2 * bw) / (A.iw * c + A.ih * sn), (box.h - 2 * bw) / (A.ih * c + A.iw * sn), maxS);
  return { cx: 0.5, cy: 0.5, s, ax: box.x + box.w / 2, ay: box.y + box.h / 2, r: rot };
}
// 寄り: 画像の中の矩形 r を、画面の幅 fw・高さ fh に収まるように（倍率は capS まで）
export function focusCam(A, r, ax, ay, fw, fh, capS, rot = 0) {
  const s = Math.min(fw / (r.w * A.iw), fh / (r.h * A.ih), capS);
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, s, ax, ay, r: rot };
}
export function mixCam(a, b, k, dip = 0) {
  const ks = clamp(k, -0.25, 1.25);
  return {
    cx: lerp(a.cx, b.cx, k), cy: lerp(a.cy, b.cy, k),
    s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), ks)) * (1 - dip * Math.sin(Math.PI * clamp(k))),
    ax: lerp(a.ax, b.ax, k), ay: lerp(a.ay, b.ay, k), r: lerp(a.r, b.r, k),
  };
}
export const camRect = (A, c) => ({ x: c.ax - c.cx * A.iw * c.s, y: c.ay - c.cy * A.ih * c.s, w: A.iw * c.s, h: A.ih * c.s });
export function camT(ctx, A, c) { ctx.translate(c.ax, c.ay); ctx.rotate(c.r || 0); ctx.scale(c.s, c.s); ctx.translate(-c.cx * A.iw, -c.cy * A.ih); }
// 画像の中の点 (x,y)（0〜1）が画面のどこに来るか
export function camPt(A, c, x, y) {
  const dx = (x - c.cx) * A.iw * c.s, dy = (y - c.cy) * A.ih * c.s, co = Math.cos(c.r || 0), sn = Math.sin(c.r || 0);
  return [c.ax + dx * co - dy * sn, c.ay + dx * sn + dy * co];
}
// 全体を見せる置き方（締めの直前の形）。縦の画面は上10%〜下12%の内側いっぱい
export function wholeCam(A, w, h, u) {
  const box = h > w * 1.2 ? { x: 0.06 * w, y: 0.115 * h, w: 0.88 * w, h: 0.75 * h } : { x: 0.12 * w, y: 0.11 * h, w: 0.76 * w, h: 0.76 * h };
  return fitCam(A, box, 0, u);
}

// ---------- チラシの紙を描く ----------
// lift: 浮き（0=机に置かれている＝締めと同じ影）。blur: 動きのぶれ（A.soft を重ねる）。sq: つぶれ（下の縁を軸）。bend: たわみ
export function drawFlat(ctx, A, cam, u, { lift = 0, blur = 0, sq = 0, bend = 0, alpha = 1 } = {}) {
  ctx.save();
  if (alpha < 1) ctx.globalAlpha *= alpha;
  camT(ctx, A, cam);
  if (sq) { ctx.translate(A.iw / 2, A.ih); ctx.scale(1 + sq, 1 - sq); ctx.translate(-A.iw / 2, -A.ih); }
  const px = 1 / cam.s, b = u * BW * px;
  ctx.save();
  // 締めの lt=0 と同じ影（lift=0 のとき）。浮くほど影が離れてぼける
  ctx.shadowColor = `rgba(20,14,8,${0.26 - 0.08 * clamp(lift)})`;
  ctx.shadowBlur = u * (0.02 + 0.05 * lift);
  ctx.shadowOffsetY = u * (0.008 + 0.03 * lift);
  ctx.shadowOffsetX = u * 0.004;
  ctx.fillStyle = '#FFFFFF';
  if (Math.abs(bend) > 0.002) {
    const pos = (s, q) => [s * A.iw, q * A.ih - Math.sin(Math.PI * s) * bend * A.ih * 0.5];
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) { const [x, y] = pos(i / 12, 0); i ? ctx.lineTo(x, y - b) : ctx.moveTo(x - b, y - b); }
    for (let i = 12; i >= 0; i--) { const [x, y] = pos(i / 12, 1); ctx.lineTo(x + (i === 12 ? b : 0), y + b); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    mesh(ctx, A.img, [0, 0, 1, 1], 12, 8, pos, (s) => (bend > 0 ? 0.08 * Math.sin(Math.PI * s) * (bend / 0.05) : 0));
    if (blur > 0.01 && A.soft) { ctx.globalAlpha *= Math.min(1, blur); mesh(ctx, A.soft, [0, 0, 1, 1], 12, 8, pos); }
  } else {
    ctx.fillRect(-b, -b, A.iw + 2 * b, A.ih + 2 * b);
    ctx.restore();
    ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
    if (blur > 0.01 && A.soft) { ctx.globalAlpha *= Math.min(1, blur); ctx.drawImage(A.soft, 0, 0, A.iw, A.ih); }
  }
  ctx.restore();
}

// ---------- 紙の手ざわり（切り絵） ----------
const grainCache = new Map();
// 紙の粒（明暗の点と短い繊維）。固定の種で1度だけ作る
export function grain(ctx) {
  if (grainCache.has(ctx)) return grainCache.get(ctx);
  const N = 256, c = makeCanvas(N, N), g = c.getContext('2d'), r = rng(5);
  for (let i = 0; i < 2600; i++) {
    const a = r() * 0.08;
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 1.2})`;
    g.fillRect(r() * N, r() * N, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(90,60,30,${0.04 + r() * 0.05})`; g.lineWidth = 0.6 + r() * 0.8;
    const x = r() * N, y = r() * N, l = 4 + r() * 14, a = r() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const p = ctx.createPattern(c, 'repeat');
  grainCache.set(ctx, p);
  return p;
}
const tornCache = new Map();
// 手でちぎった縁の多角形（中心が原点）。rough は縁のがたつき（px）
export function tornPts(seed, w, h, rough, seg = 22) {
  const key = [seed, Math.round(w), Math.round(h), Math.round(rough)].join(':');
  if (tornCache.has(key)) return tornCache.get(key);
  const r = rng(seed * 131 + 7), pts = [];
  const edge = (x0, y0, x1, y1, nx, ny) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.floor(len / seg));
    for (let i = 0; i < n; i++) { const f = i / n, j = (r() - 0.5) * 2 * rough; pts.push([x0 + (x1 - x0) * f + nx * j, y0 + (y1 - y0) * f + ny * j]); }
  };
  edge(-w / 2, -h / 2, w / 2, -h / 2, 0, 1); edge(w / 2, -h / 2, w / 2, h / 2, -1, 0);
  edge(w / 2, h / 2, -w / 2, h / 2, 0, -1); edge(-w / 2, h / 2, -w / 2, -h / 2, 1, 0);
  if (tornCache.size > 300) tornCache.clear();
  tornCache.set(key, pts);
  return pts;
}
export function polyPath(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
// 切り絵の紙1枚: 影（浮くほど離れる）→ 白い紙の縁（切り口）→ 色の紙 → 粒。path は ctx に道を作る関数
export function cutout(ctx, u, path, color, lift = 0.1, { rim = 0.006, rimColor = '#FFFAF0', grainA = 1 } = {}) {
  ctx.save();
  ctx.shadowColor = `rgba(70,45,20,${0.3 + 0.08 * lift})`;
  ctx.shadowBlur = u * (0.008 + 0.024 * lift); ctx.shadowOffsetX = u * (0.003 + 0.008 * lift); ctx.shadowOffsetY = u * (0.006 + 0.02 * lift);
  path(ctx); ctx.fillStyle = rim > 0 ? rimColor : color; ctx.fill();
  ctx.restore();
  ctx.save();
  if (rim > 0) {
    // 縁の内側に色の紙（縁の幅だけ内側へ。道を細い線で削る）
    path(ctx); ctx.clip();
    ctx.fillStyle = color; path(ctx); ctx.fill();
    ctx.strokeStyle = rimColor; ctx.lineWidth = u * rim * 2; ctx.lineJoin = 'round'; path(ctx); ctx.stroke();
  } else { path(ctx); ctx.clip(); ctx.fillStyle = color; path(ctx); ctx.fill(); }
  if (grainA > 0) { ctx.globalAlpha *= grainA; ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = grain(ctx); ctx.fillRect(-4000, -4000, 9000, 9000); }
  ctx.restore();
}
// 半透明の紙テープ（端がちぎれている）
export function tape(ctx, u, x, y, w, rot, seed) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const h = u * 0.034;
  const pts = tornPts(900 + seed, w, h, u * 0.003, u * 0.02);
  polyPath(ctx, pts); ctx.fillStyle = 'rgba(238,226,190,0.82)'; ctx.fill();
  ctx.clip(); ctx.globalAlpha = 0.5; ctx.fillStyle = grain(ctx); ctx.fillRect(-w, -h * 2, w * 2, h * 4);
  ctx.restore();
}
// 貼る手応え（切り絵の本の stick）: 大きい所から落ちて、傾きが戻り、影が寄る
export function stick(t, t0, M) {
  const sl = M.m.slow;
  const p = prog(t, t0, 0.36 * sl);
  const bo = M.key === 'joushitsu' ? ease.outCubic(p) : ease.outBack(p, 1.2 + M.m.over * 0.5);
  return { vis: t >= t0, s: 1.22 - 0.22 * bo, r: (1 - ease.outCubic(p)) * 0.12 * (0.4 + M.m.swing * 0.5), lift: 1 - ease.outCubic(p), dy: (1 - ease.outCubic(p)) * -0.03, a: clamp((t - t0) / 0.05) };
}
// 手で引いた線（p=0〜1で伸びる）
export function strokeLine(ctx, x0, y0, x1, y1, p, color, lw) {
  if (p <= 0) return;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(lerp(x0, x1, p), lerp(y0, y1, p)); ctx.stroke(); ctx.restore();
}
export function checkMark(ctx, x, y, sz, p, color, lw) {
  strokeLine(ctx, x - sz * 0.42, y + sz * 0.02, x - sz * 0.08, y + sz * 0.36, clamp(p / 0.4), color, lw);
  strokeLine(ctx, x - sz * 0.08, y + sz * 0.36, x + sz * 0.5, y - sz * 0.44, clamp((p - 0.4) / 0.6), color, lw);
}
// 鉛筆の丸囲み（少しずれて1周と少し）
export function scribble(ctx, cx, cy, rx, ry, p, color, lw, seed = 1) {
  if (p <= 0) return;
  const r = rng(seed), tilt = (r() - 0.5) * 0.2, a0 = -2.2 + r() * 0.4, sweep = Math.PI * 2 * 1.12;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  const n = 60, m = Math.max(2, Math.round(n * p));
  for (let i = 0; i <= m; i++) {
    const a = a0 + (sweep * i) / n, k = 1 + 0.06 * (i / n);
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
    const X = cx + (x - cx) * Math.cos(tilt) - (y - cy) * Math.sin(tilt), Y = cy + (x - cx) * Math.sin(tilt) + (y - cy) * Math.cos(tilt);
    i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
  }
  ctx.stroke(); ctx.restore();
}

// ---------- 文字 ----------
// 要点の値の行（入力の改行どおり。長い行は14字で折る）
export const valueLines = (v) => splitValue(v, 14);
// 1行を1字ずつ組む。rich（値段・日時）は数字を大きく・ほかの字を k 倍に。返す: { w, chars:[{ch, x, w, size, F}] }
export function charLayout(ctx, line, M, s, rich, u, face) {
  const k = rich ? (/[円¥￥]/.test(line) && /[0-9]/.test(line) ? 0.42 : 0.64) : 1;
  const chars = [];
  let x = 0;
  for (const ch of [...String(line)]) {
    const num = rich && /[0-9,.:]/.test(ch);
    const size = num ? s : s * k;
    const F = num ? M.num : face || faceFor(M, size, u);
    setF(ctx, size, F);
    const cw = ctx.measureText(ch).width;
    chars.push({ ch, x, w: cw, size, F });
    x += cw;
  }
  return { w: x, chars };
}
// 1字ずつ描く（base はベースライン）。fx(i) が {dx, dy, s, r, a} を返す
export function drawChars(ctx, lay, x0, base, color, fx) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  lay.chars.forEach((c, i) => {
    const f = fx(i, c);
    if (!f || f.a <= 0 || f.s <= 0.001) return;
    ctx.save();
    ctx.globalAlpha *= clamp(f.a);
    const cx = x0 + c.x + c.w / 2, cy = base - c.size * 0.36;
    ctx.translate(cx + (f.dx || 0), cy + (f.dy || 0)); ctx.rotate(f.r || 0); ctx.scale(f.s, f.s); ctx.translate(0, c.size * 0.36);
    setF(ctx, c.size, c.F); ctx.fillStyle = f.color || color;
    ctx.fillText(c.ch, 0, 0);
    ctx.restore();
  });
}
export { setF, wOf, richW, richDraw };

// ---------- 番号の札（1・2・3）。形は雰囲気で: やさしい=丸、元気=四角、上質=丸の細い輪 ----------
export function numBadge(ctx, M, x, y, r, n, fillC, inkC, k = 1) {
  if (k <= 0) return;
  ctx.save();
  ctx.translate(x, y); ctx.scale(k, k);
  if (M.key === 'joushitsu') {
    ctx.strokeStyle = fillC; ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = fillC;
  } else {
    ctx.fillStyle = fillC;
    if (M.key === 'genki') { ctx.rotate(-0.06); roundRect(ctx, -r, -r, 2 * r, 2 * r, r * 0.16); ctx.fill(); ctx.rotate(0.06); }
    else { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = inkC;
  }
  setF(ctx, r * 1.3, M.num);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(String(n), 0, r * 0.46);
  ctx.restore();
}

// 画面の揺れ: 当たった瞬間から3コマだけ
export function hitShake(u, M, t, at, mul = 1) {
  if (t < at) return [0, 0];
  const f = Math.floor((t - at) * 30 + 1e-6);
  const a = M.m.shake * u * 0.8 * mul;
  return [[a, -a * 0.6], [-a * 0.7, a * 0.45], [a * 0.3, -a * 0.15]][f] || [0, 0];
}
export const wob = (t, w = 14, d = 4) => (t <= 0 ? 0 : Math.exp(-d * t) * Math.sin(w * t));
export function hexMix(a, b, k) {
  const h = (s) => { const m = String(s).replace('#', ''); const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0); };
  const A = h(a), B = h(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

// ---------- 冒頭の一言（hook）の折り返し ----------
// 折れ目は入力の改行、または空白・、。・！？の後だけ（語の途中で切らない）。どれも入らなければ14字の折り返し。
// 候補（1行・2行・3行）のうち、maxW×maxH に一番大きく組める物。返す: { lines, size }
const BREAK_AFTER = '、。・！？!? 　';
export function hookLines(ctx, text, maxW, maxH, maxS, F, gap = 1.14) {
  const s = String(text ?? '');
  const NL = String.fromCharCode(10);
  const fitS = (ls) => Math.min(maxS, (maxW / wOf(ctx, ls, F, 100)) * 100, maxH / (ls.length * gap));
  if (s.includes(NL)) { const ls = s.split(NL).map((l) => l.trim()).filter(Boolean); return { lines: ls, size: fitS(ls) }; }
  const ch = [...s];
  const cuts = [];
  ch.forEach((c, i) => { if (i < ch.length - 1 && BREAK_AFTER.includes(c)) cuts.push(i + 1); });
  const part = (a, b) => ch.slice(a, b).join('').trim();
  const cands = [];
  if (textUnits(s) <= 14) cands.push([s]);
  for (const a of cuts) { const L = [part(0, a), part(a)]; if (L.every((l) => l && textUnits(l) <= 14)) cands.push(L); }
  for (const a of cuts) for (const b of cuts) if (b > a) { const L = [part(0, a), part(a, b), part(b)]; if (L.every((l) => l && textUnits(l) <= 14)) cands.push(L); }
  if (!cands.length) cands.push(wrapJa(s, 14));
  let best = null;
  for (const L of cands) { const z = fitS(L); if (!best || z > best.size * 1.04) best = { lines: L, size: z }; }
  return best;
}

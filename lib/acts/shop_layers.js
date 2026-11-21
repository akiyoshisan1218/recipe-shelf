// shop の決め技 layers（写真が立体的に動く・3Dズーム／パララックス）。
//  写真を3つの層に分ける: 奥（写真全体）／建物（subject の矩形）／手前（入口の下端より下の地面・植木・道路）。
//  層の境はぼかしてなじませる。カメラは横に少し動きながらゆっくり入口へ寄り、手前の層ほど速く大きく動く。
//  締めに入る時刻に3つの層がぴったり重なる（1枚の写真に戻る）ので、締めへ切り替えずに渡せる。
//  0秒〜  冒頭の一言は、写真の空いた所に紙の帯で大きく出ている（0秒目から読める）→ 1.9秒ごろ上へ抜ける
//  次     寄っていく途中で、要点が建物の前に立つ紙の札として1つずつ起き上がる（入口・見せ場・avoid を避ける）
import { clamp, lerp, prog, ease, rgba, bestWrap, textUnits } from '../kit.js';
import { moodOf } from '../mood.js';
import { paperColors, paperShape, drawPaper, tagBlock, shade, fill, splitValue } from '../parts.js';
import { assets, palette, camRect, rectOnScreen, mixCam, heroCam, camTransform, overlap, mesh } from '../photo.js';
import { closeCues, closeTimes } from '../closing.js';
import { normShop, baseTimes, layoutOf, frameCam, pickSpots, pickSpotsJoint, cachedSpots, spotKey, protRects, closeShop } from './shop_common.js';

const MAXCH = 14;
const NL = String.fromCharCode(10);

function timeline(I, M) {
  const { D, tClose } = baseTimes(I);
  const sl = M.m.slow;
  const hookOut = I.hook ? 1.9 : 0;
  const first = Math.max(1.6, hookOut + 0.5), last = tClose - 0.75;
  const signs = I.points.map((_, j) => first + (j * (last - first)) / I.np);
  return { D, tClose, sl, hookOut, signs, rise: 0.4 * sl };
}
export const duration = (input = {}) => baseTimes(normShop(input)).D;
export function cues(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  const c = [{ t: 0, k: 'whoosh' }];
  if (I.hook) c.push({ t: TL.hookOut, k: 'swish' });
  TL.signs.forEach((t) => { c.push({ t, k: 'page' }); c.push({ t: t + TL.rise * 0.8, k: 'tap' }); });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M), CT = closeTimes(I);
  const out = [{ t: 0.1, why: 'hook・層' }, { t: 1.5, why: '層がずれる' }];
  TL.signs.forEach((t, j) => out.push({ t: t + TL.rise + 0.3, why: `札${j + 1}` }));
  out.push({ t: TL.tClose - 0.05, why: '寄り切った（層が重なる）' }, { t: TL.tClose + CT.last + 0.3, why: '締め' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, TL.D - 0.05).toFixed(2) }));
}

// ---------- 奥行き（入力の矩形から作る。境はなめらかに変わる） ----------
// 0=奥（空・まわり）／1=建物（subject）／2〜3=手前（入口の下端より下の地面。下へ行くほど近い）
function frontY(I) { return clamp(I.door.y + I.door.h + 0.01, 0.55, 0.95); }
const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
function depthAt(I, u, v) {
  const s = I.subject, e = 0.05, yF = frontY(I);
  const zb = sstep(s.x - e, s.x + e, u) * (1 - sstep(s.x + s.w - e, s.x + s.w + e, u)) * sstep(s.y - e, s.y + e, v) * (1 - sstep(s.y + s.h - e, s.y + s.h + e, v));
  // 扉の足元より下から、だんだん手前になる（扉や柱の下の端を曲げない）
  const zf = sstep(yF, yF + 0.09, v) * (1.5 + 4.5 * clamp((v - yF) / Math.max(0.05, 1 - yF)));
  return Math.max(zb, zf);
}
// 網目の点（画像の u,v）→ 画面。寄るほど手前が大きく・横に流れる（q=1-進み具合。締めの時刻に q=0 で1枚の写真に戻る）
function warp(A, L, M, cam, I, TL, t, u, v) {
  const R = camRect(A, cam);
  const x = R.x + u * R.w, y = R.y + v * R.h;
  const q = 1 - clamp(t / TL.tClose);
  if (q <= 0) return [x, y];
  const amt = (0.6 + 0.4 * M.m.swing) * (M.key === 'joushitsu' ? 0.75 : 1) * q;
  const z = depthAt(I, u, v);
  const k = 1 - 0.021 * z * amt;
  return [L.w / 2 + (x - L.w / 2) * k + L.u * 0.013 * z * amt, L.h + (y - L.h) * k];
}
// ---------- カメラ ----------
function keys(A, L, I) {
  const { w, h } = L;
  const cover = Math.max(w / A.iw, h / A.ih);
  const s = I.subject;
  // 始め: 縦長の写真は店全体（画面を覆う）。横長で建物が大きく切れるときは、建物の左寄りから入って横に動く
  let k0 = heroCam(A, s, { x: 0, y: 0, w, h }, { margin: 0.02, maxBlur: 0 }).cam;
  k0 = { ...k0, s: k0.s * 1.08 }; // 手前が縮んで横に流れても写真が画面から外れない余り
  const wide = s.w * A.iw * k0.s > w * 1.3;
  if (wide) k0 = frameCam(A, { x: s.x + (w / 2) / (A.iw * k0.s) - 0.0, y: s.y + s.h * 0.5, w: 0, h: 0 }, k0.s, w / 2, h / 2, w, h);
  const ds = Math.min(L.cap, Math.max(cover * 1.15, (0.36 * h) / (I.door.h * A.ih)));
  const k2 = frameCam(A, I.door, ds, w / 2, 0.55 * h, w, h);
  // 途中の段: 見せ場（無ければ入口の周り）の方へ横に寄る。そこから入口へ
  const mid = I.details[0] || { x: clamp(I.door.x - I.door.w), y: I.door.y - I.door.h * 0.2, w: I.door.w * 3, h: I.door.h * 1.4 };
  const k1 = mixCam(k0, frameCam(A, mid, ds * 0.85, w / 2, 0.52 * h, w, h), 0.62);
  return { k0, k1, k2, wide };
}
const smooth = (u) => u * u * (3 - 2 * u);
function baseCam(K, TL, t) {
  const p = clamp(t / TL.tClose);
  // 2段で寄る（止まらない）
  if (p < 0.42) { const u = p / 0.42; return mixCam(K.k0, K.k1, 0.85 * smooth(u) + 0.15 * u); }
  const u = (p - 0.42) / 0.58; return mixCam(K.k1, K.k2, 0.85 * smooth(u) + 0.15 * u);
}
// 札と hook の置き場を選ぶときの見え方（建物の層の動き。入口・見せ場は建物の上にある）
function viewCam(A, L, M, cam, I, TL, t) {
  const [x0, y0] = warp(A, L, M, cam, I, TL, t, I.door.x, I.door.y), [x1, y1] = warp(A, L, M, cam, I, TL, t, I.door.x + I.door.w, I.door.y + I.door.h);
  const s = ((x1 - x0) / (I.door.w * A.iw) + (y1 - y0) / (I.door.h * A.ih)) / 2;
  return { cx: I.door.x, cy: I.door.y, s, ax: x0, ay: y0, r: 0 };
}
// ---------- hook の紙の帯 ----------
function hookBox(ctx, A, L, I, M, K, TL) {
  if (!I.hook) return null;
  const { w, h, u } = L;
  const bw = 0.86 * w;
  const blk = bestWrap(ctx, I.hook, bw * 0.86, 0.17 * h, 0.15 * u, M.head.wt, 1.14, MAXCH, M.head.fam);
  const bh = blk.lines.length * blk.size * 1.14 + blk.size * 0.9;
  const cands = [];
  for (let y = 0.1; y + bh / h <= 0.86; y += 0.03) cands.push({ x: (w - bw) / 2, y: y * h, w: bw, h: bh });
  const times = [0, 0.6, 1.2, 1.8];
  const best = pickSpots(cands, 1, (t) => protRects(A, viewCam(A, L, M, baseCam(K, TL, t), I, TL, t), I), times, L, (cd) => (cd.y / h) * 0.15)[0];
  return { ...best, blk };
}
function drawHook(ctx, L, P, M, hb, TL, t) {
  if (!hb) return;
  const out = ease.inExpo(prog(t, TL.hookOut, 0.32));
  if (out >= 1) return;
  const { u } = L;
  const col = paperColors(M, P);
  const dy = -out * (hb.y + hb.h + u * 0.1), rot = -0.02 + out * 0.06;
  const g = { x: hb.x, y: hb.y + dy, w: hb.w, h: hb.h, rot };
  drawPaper(ctx, u, g, col, { a: 1, s: 1 + 0.01 * Math.sin(t * 2), lift: 0.15 + out * 0.5, corner: 0.08, rot: 0 }, () => {
    ctx.fillStyle = M.key === 'genki' ? col.ink : col.num === col.ink ? col.ink : P.ink;
    const bh = hb.blk.lines.length * hb.blk.size * 1.14;
    fill(ctx, hb.blk.lines, g.x + g.w / 2, g.y + (g.h - bh) / 2 - hb.blk.size * 0.05, hb.blk.size, 1.14, M.head, 'center');
  }, 1, paperShape(M));
}

// ---------- 建物の前に立つ札 ----------
function standCands(L) {
  const { w, h } = L, out = [];
  for (const cw of [0.62, 0.54, 0.46, 0.4, 0.34, 0.29]) for (const ax of ['l', 'c', 'r']) for (const yb of [0.86, 0.82, 0.78, 0.73, 0.65, 0.56, 0.47]) {
    const W = cw * w, H = Math.min((cw < 0.5 ? 0.16 : 0.13) * h, (cw < 0.5 ? 0.36 : 0.28) * w);
    const x = ax === 'l' ? 0.04 * w : ax === 'c' ? (w - W) / 2 : w - 0.04 * w - W;
    out.push({ x, y: yb * h - H - 0.03 * h, w: W, h: H + 0.03 * h, base: yb * h });
  }
  return out;
}
function placeStands(A, L, I, M, K, TL) {
  // 根元は地面（入口の下端より下）に置く。締めの時刻の見え方で測る
  const R = camRect(A, baseCam(K, TL, TL.tClose)), yF = frontY(I);
  let cands = standCands(L).filter((cd) => (cd.base - R.y) / R.h >= yF - 0.03);
  if (!cands.length) cands = standCands(L);
  // 札は全部まとめて選ぶ（1枚ずつ先に決めると、後の札が avoid の上しか残らないことがある）
  const specs = I.points.map((_, j) => {
    const times = []; for (let t = TL.signs[j]; t <= TL.tClose; t += 0.25) times.push(t);
    return { times, protAt: (t) => protRects(A, viewCam(A, L, M, baseCam(K, TL, t), I, TL, t), I) };
  });
  return pickSpotsJoint(cands, specs, L);
}
function standContent(ctx, L, M, p, sg, big = 0.16 * L.u) {
  const bh = sg.h - 0.03 * L.h, pad = Math.min(sg.w, bh) * 0.12;
  // 長い要点は2行に割った組みも試し、字が大きい方を使う（字は変えず改行だけ）
  const n = textUnits(p.value);
  let c = tagBlock(ctx, M, p, sg.w - pad * 2, bh - pad * 2, big, L.u, { labMax: 0.042 });
  if (n > 5 && !p.value.includes(NL)) {
    const c2 = tagBlock(ctx, M, { ...p, value: splitValue(p.value, Math.ceil(n / 2)).join(NL) }, sg.w - pad * 2, bh - pad * 2, big, L.u, { labMax: 0.042 });
    if (c2.lines.length > 1 && c2.s > c.s * 1.08) c = c2;
  }
  return { c, pad, w: Math.min(sg.w, Math.max(c.w + pad * 2.6, sg.w * 0.62)), h: Math.min(bh, c.h + pad * 2.4) };
}
function drawStand(ctx, L, P, M, I, sg, j, t, t0, big, drift) {
  const x = t - t0;
  if (x < 0) return;
  const { u } = L;
  const col = paperColors(M, P), shape = paperShape(M);
  const sc = standContent(ctx, L, M, I.points[j], sg, big);
  const base = sg.base, bx = sg.x + (sg.w - sc.w) / 2 + drift;
  // 根元を軸に、寝ていた札が起き上がる（行き過ぎは雰囲気で）
  const k = ease.outBack(clamp(x / (0.4 * M.m.slow)), 0.6 + M.m.over * 0.5);
  const sy = Math.max(0.02, k);
  ctx.save();
  // 地面の影
  ctx.fillStyle = `rgba(20,14,8,${0.22 * clamp(k)})`;
  ctx.beginPath(); ctx.ellipse(bx + sc.w / 2, base, sc.w * 0.52, u * 0.014, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(0, base); ctx.scale(1, sy); ctx.translate(0, -base);
  // 後ろの支え
  ctx.fillStyle = shade(col.paper, -0.35);
  ctx.beginPath(); ctx.moveTo(bx + sc.w * 0.42, base - sc.h * 0.9); ctx.lineTo(bx + sc.w * 0.58, base - sc.h * 0.9); ctx.lineTo(bx + sc.w * 0.66, base); ctx.lineTo(bx + sc.w * 0.34, base); ctx.fill();
  const g = { x: bx, y: base - sc.h - u * 0.012, w: sc.w, h: sc.h, rot: 0 };
  drawPaper(ctx, u, g, col, { a: 1, s: 1, lift: 0.1, corner: 0.06, rot: 0 }, () => sc.c.draw(g.x + (g.w - sc.c.w) / 2, g.y + (g.h - sc.c.h) / 2, col, 'center'), 1, shape);
  // 札の下の台（厚み）
  ctx.fillStyle = shade(col.paper, -0.25); ctx.fillRect(bx - u * 0.006, base - u * 0.014, sc.w + u * 0.012, u * 0.014);
  ctx.restore();
}
function standBig(ctx, L, M, I, list) {
  if (!list.length) return 0.16 * L.u;
  return Math.min(...list.map((sg, j) => standContent(ctx, L, M, I.points[j], sg).c.s));
}

function drawWarp(ctx, A, L, M, cam, I, TL, t) {
  const q = 1 - clamp(t / TL.tClose);
  if (q <= 0.0005) { ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih); ctx.restore(); return; }
  const tall = A.ih >= A.iw;
  mesh(ctx, A.img, [0, 0, 1, 1], tall ? 26 : 40, tall ? 40 : 26, (u, v) => warp(A, L, M, cam, I, TL, t, u, v));
}

export function draw(ctx, t, { w, h, input = {}, state }) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  t = clamp(t, 0, TL.D);
  const P = palette(I.colors), A = assets(input, I.colors, state), L = layoutOf(w, h);
  const K = keys(A, L, I);
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const stands = cachedSpots(spotKey('layers', input, L, A), () => placeStands(A, L, I, M, K, TL));
  const big = standBig(ctx, L, M, I, stands);
  if (t < TL.tClose) {
    const cam = baseCam(K, TL, t);
    drawWarp(ctx, A, L, M, cam, I, TL, t);
    // 札は手前の地面に立つ（立っている所の地面と一緒に動く）
    const R = camRect(A, cam);
    stands.forEach((sg, j) => {
      const u = (sg.x + sg.w / 2 - R.x) / R.w, v = (sg.base - R.y) / R.h;
      const [px] = warp(A, L, M, cam, I, TL, t, u, v);
      drawStand(ctx, L, P, M, I, sg, j, t, TL.signs[j], big, px - (sg.x + sg.w / 2));
    });
    drawHook(ctx, L, P, M, hookBox(ctx, A, L, I, M, K, TL), TL, t);
    if (input._debug) {
      ctx.lineWidth = 4;
      const mc = viewCam(A, L, M, cam, I, TL, t);
      [[I.door, '#ff0000'], ...I.details.map((d) => [d, '#0066ff']), ...I.avoid.map((d) => [d, '#ff9900'])].forEach(([r, c]) => { const q = rectOnScreen(A, mc, r); ctx.strokeStyle = c; ctx.strokeRect(q.x, q.y, q.w, q.h); });
    }
  } else {
    const from = camRect(A, baseCam(K, TL, TL.tClose));
    closeShop(ctx, {
      A, L, P, I, lt: t - TL.tClose, from,
      overPhoto: stands.length ? (c, pop = 1) => stands.forEach((sg, j) => {
        const cx = sg.x + sg.w / 2, cy = sg.base;
        c.save(); c.translate(cx, cy); c.scale(pop, pop); c.translate(-cx, -cy);
        drawStand(c, L, P, M, I, sg, j, TL.tClose - 1e-4, TL.signs[j], big, 0);
        c.restore();
      }) : null,
    });
  }
}

// 店の外観の写真 → 縦動画。長さは要点の数で決まる（0〜1個＝10.5秒・2個＝12.5秒・3個＝15秒）。
//  0秒〜   シャッター: 金属の板（山と谷・艶・筋目）が0コマ目から巻き上がる。上の箱に近い板は巻き取られて間隔が詰まる。
//          hook はシャッターに刷ってあり（板の谷で途切れる）、一緒に上がる。上がり切ると下端の棒が箱に当たり、箱が揺れて画面が揺れる
//  次      歩く: 店全体 → details を短く見せる → door へ、歩いて近づくように寄る（一歩ごとに速さが脈打ち、上下に揺れる）。
//          歩く間に起きること（どれも写真の中に原因がある）: 一歩ごとの上下の揺れとのめり／
//          入口の日かげに入ると、目が慣れるまで少し暗く、そのあと明るさが戻る（明るさは写真の画素から測る。日なたと日かげの差が無い写真では何も起きない）
//          寄る途中で points が1つずつ、紙の吊り札（上から落ちて紐が張り、揺れる）か立て看板（落ちてきて脚が開く）として立つ。
//          置き場所は door・details・avoid（のれん・看板など）に重ならない所を、締めまでのカメラの動きを通して自動で選ぶ
//  最後    締め（lib/closing.js のポスター。店の名前が主役: 題名の最後の行を大きく、上下に罫線）
// 雰囲気（mood）で書体・札の形と色・揺れの大きさ・速さが変わる。draw は t だけで絵が決まる。w,h は決め打ちしない。
import { clamp, lerp, prog, ease, rgba, bestWrap, rng } from '../lib/kit.js';
import { drawClosing, closeCues, closeTimes, closeNeed, closeLayout } from '../lib/closing.js';
import { moodOf } from '../lib/mood.js';
import { paperColors, paperShape, drawPaper, tagBlock, shade, setF, fill } from '../lib/parts.js';
import {
  durationFor, assets, setupAssets, normRect, normCommon, palette, emojiFields as emojiF, wobble, swing, shakes,
  camRect, rectOnScreen, mixCam, heroCam, detailCam, overlap, inflate, camTransform, makeCanvas,
} from '../lib/photo.js';
import { shopAct } from '../lib/acts/shop_acts.js';
import { jointPick } from '../lib/acts/shop_common.js';

const T_UP = 1.3;           // シャッターが上がり切る
const PULL1 = 0.8;          // 1回目の引き上げ（ゆっくり・がたつく）
const MOVE = 0.5;           // 次の場所へ歩いて移る
const HOLD = 0.45;          // details を見せる
const FULL = 0.75;          // 店全体を見せる（箱の揺れが収まる間）
const STEPS = 1.9;          // 1秒あたりの歩数
const N_SLATS = 15;
const CAP_PX = 2.9;
const MAXCH = 14;

export const emojiFields = emojiF;

function normInput(input = {}) {
  const C = normCommon(input);
  const s = C.subject;
  const door = normRect(input.door, { x: s.x + s.w * 0.4, y: s.y + s.h * 0.55, w: s.w * 0.2, h: s.h * 0.45 });
  const details = (input.details || []).filter((r) => r && typeof r === 'object').slice(0, 2).map((r) => normRect(r, { w: 0.2, h: 0.15 }));
  // avoid: のれん・看板など、札で隠したくない所（最大3つ）
  const avoid = (Array.isArray(input.avoid) ? input.avoid : []).filter((r) => r && typeof r === 'object').slice(0, 3).map((r) => normRect(r, { w: 0.1, h: 0.1 }));
  return { ...C, door, details, avoid, nd: details.length, start: C.subject };
}

// ---------- 時刻表（JSON だけで決まる） ----------
function timeline(I) {
  const D = durationFor(I.np);
  const closeLen = clamp(closeNeed(I), 2.6, 4);
  const tClose = D - closeLen;
  const needPush = 1.6 + Math.max(0, I.np) * 1.0;
  const baseBody = T_UP + FULL + I.nd * (MOVE + HOLD);
  const slack = Math.max(0, tClose - baseBody - needPush);
  const full = FULL + Math.min(0.3, slack * 0.2);
  const hold = HOLD + Math.min(0.3, (slack * 0.3) / Math.max(1, I.nd));
  const segs = [];
  let t = T_UP + full;
  segs.push({ kind: 'hold', key: 'full', t0: T_UP, t1: t });
  I.details.forEach((_, i) => {
    segs.push({ kind: 'move', from: i ? `d${i - 1}` : 'full', key: `d${i}`, t0: t, t1: t + MOVE });
    segs.push({ kind: 'hold', key: `d${i}`, t0: t + MOVE, t1: t + MOVE + hold });
    t += MOVE + hold;
  });
  const tDoor0 = t;
  const tArrive = Math.max(tDoor0 + 1.4, tClose - 0.55);
  segs.push({ kind: 'push', from: I.nd ? `d${I.nd - 1}` : 'full', key: 'door', t0: tDoor0, t1: tArrive });
  segs.push({ kind: 'hold', key: 'door', t0: tArrive, t1: tClose + 1 });
  // 札と「入口に着いて立ち止まる」拍を等間隔に並べる
  const first = tDoor0 + 0.5;
  const gap = I.np ? (tArrive - first) / I.np : 0;
  const signs = I.points.map((_, k) => first + k * gap);
  return { D, tClose, segs, tDoor0, tArrive, signs };
}
export const duration = (input = {}) => durationFor(normInput(input).np);

export function cues(input = {}) {
  const act = shopAct(input); if (act) return act.cues(input);
  const I = normInput(input);
  const TL = timeline(I);
  // 足音は入れない（歩きは画だけ）。シャッターは金属の巻き上がり→箱に当たる音
  const c = [{ t: 0.0, k: 'roll' }, { t: T_UP, k: 'clang' }];
  const push = TL.segs.find((s) => s.kind === 'push');
  if (push) c.push({ t: push.t0, k: 'swish' });
  const signs = signLayoutFor(I, TL);
  TL.signs.forEach((t, k) => c.push(signs[k] && signs[k].kind === 'stand' ? { t, k: 'thudS' } : { t, k: 'rope' }));
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const act = shopAct(input); if (act) return act.checkTimes(input);
  const I = normInput(input);
  const TL = timeline(I);
  const CT = closeTimes(I);
  const out = [{ t: 0.1, why: 'シャッター・hook' }, { t: PULL1 + 0.25, why: '巻き上がる途中（板が詰まる）' }, { t: T_UP + 0.1, why: '箱に当たって揺れる' }, { t: T_UP + 0.5, why: '店全体' }];
  TL.segs.forEach((s) => { if (s.kind === 'hold' && s.key !== 'door' && s.key[0] === 'd') out.push({ t: (s.t0 + s.t1) / 2, why: `details ${s.key}` }); });
  TL.signs.forEach((t, k) => out.push({ t: t + 0.6, why: `札${k + 1}が立った所` }));
  out.push({ t: TL.tClose - 0.05, why: '入口に寄り切った所（締めの直前）' });
  out.push({ t: TL.tClose + CT.last + 0.3, why: '締め・最後の打点のあと' });
  out.push({ t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, TL.D - 0.05).toFixed(2) }));
}

// ---------- カメラ ----------
function frameCam(A, r, s, ax, ay, w, h) {
  s = Math.max(s, Math.max(w / A.iw, h / A.ih));
  const iw = A.iw * s, ih = A.ih * s;
  let cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  cx = clamp(cx, ax / iw, 1 - (w - ax) / iw);
  cy = clamp(cy, ay / ih, 1 - (h - ay) / ih);
  return { cx, cy, s, ax, ay, r: 0 };
}
function keys(A, L, I) {
  A0 = A;
  const { w, h } = L;
  // 店全体は画面を必ず覆う（端が少し切れても、ぼけた地を出さない）
  const K = { full: heroCam(A, I.subject, { x: 0, y: 0, w, h }, { margin: 0.015, maxBlur: 0 }).cam };
  I.details.forEach((d, i) => { K[`d${i}`] = detailCam(A, d, { x: 0, y: 0, w, h }, L.cap); });
  const dr = I.door;
  // 入口は画面の4割弱の高さ・幅は4割まで（両脇に立て看板の場所を残す）
  const s = Math.min((0.38 * h) / (dr.h * A.ih), (0.32 * w) / (dr.w * A.iw), L.cap);
  K.door = frameCam(A, dr, s, w / 2, 0.62 * h, w, h);
  return K;
}
function stepped(p, len) {
  const n = Math.max(1, Math.round(len * STEPS));
  return clamp(p - (Math.sin(2 * Math.PI * n * p) / (2 * Math.PI * n)) * 0.75);
}
function camAt(K, L, TL, t) {
  let c = K.full, walking = 0;
  if (t < T_UP) return { cam: { ...K.full, s: K.full.s * (1 + 0.012 * t) }, walking: 0 };
  for (const sg of TL.segs) {
    if (t < sg.t0 || t >= sg.t1) continue;
    const p = (t - sg.t0) / (sg.t1 - sg.t0);
    if (sg.kind === 'hold') {
      const base = sg.key === 'door' ? K.door : K[sg.key];
      const x = t - sg.t0;
      c = { ...base, s: base.s * (1 + 0.014 * x) * (sg.key === 'full' ? 1 + 0.012 * T_UP + 0.02 * x : 1) };
      if (sg.key === 'door') { c.s *= 1 + 0.02 * wobble(x, 11, 4.5); c.ay += L.u * 0.012 * wobble(x, 13, 6); }
      walking = 0;
    } else {
      const from = holdEnd(K, TL, sg.from);
      const sp = stepped(p, sg.t1 - sg.t0);
      if (sg.kind === 'move') c = mixCam(from, K[sg.key], ease.inOut(sp));
      else {
        // 入口へ: 向きは早めに入口へ合わせ（札の場所が早く決まる）、近づく（寄る）のは着くまで続ける
        const a = mixCam(from, K[sg.key], 1 - (1 - sp) ** 2.6), b = mixCam(from, K[sg.key], 1 - (1 - sp) ** 1.25);
        c = coverClamp(A0, L, { ...a, s: b.s });
      }
      walking = 1;
    }
    break;
  }
  // 歩きの上下の揺れ・前への小さなのめり・傾き
  const ph = (t - T_UP) * STEPS * Math.PI;
  const step = Math.abs(Math.sin(ph));
  const bob = walking ? -step * L.u * 0.013 : 0;
  return { cam: { ...c, s: c.s * (walking ? 1 + 0.006 * (1 - step) : 1), ay: c.ay + bob, r: walking ? 0.004 * Math.sin(ph) : 0 }, walking };
}
// 写真が画面を覆うように注視点を寄せる（向きと大きさを別々に混ぜたとき用）
let A0 = null;
function coverClamp(A, L, c) {
  if (!A) return c;
  const iw = A.iw * c.s, ih = A.ih * c.s;
  return { ...c, cx: clamp(c.cx, c.ax / iw, 1 - (L.w - c.ax) / iw), cy: clamp(c.cy, c.ay / ih, 1 - (L.h - c.ay) / ih) };
}
function holdEnd(K, TL, key) {
  const sg = TL.segs.find((s) => s.kind === 'hold' && s.key === key);
  const base = K[key];
  const x = sg ? sg.t1 - sg.t0 : 0;
  return { ...base, s: base.s * (1 + 0.014 * x) * (key === 'full' ? 1 + 0.012 * T_UP + 0.02 * x : 1) };
}

// ---------- 写真から測る明るさ（入口の日かげ） ----------
const lumCache = new WeakMap();
function lumGrid(A) {
  if (lumCache.has(A)) return lumCache.get(A);
  let g = null;
  try {
    const W = 48, H = Math.max(8, Math.round((48 * A.ih) / A.iw));
    const c = makeCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A.soft || A.img, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    const v = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) v[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    g = { W, H, v };
  } catch (e) { g = null; }
  lumCache.set(A, g);
  return g;
}
// 画面に写っている範囲の平均の明るさ
function frameLum(A, L, cam) {
  const G = lumGrid(A);
  if (!G) return 0.5;
  const R = camRect(A, cam);
  const x0 = clamp(-R.x / R.w), x1 = clamp((L.w - R.x) / R.w), y0 = clamp(-R.y / R.h), y1 = clamp((L.h - R.y) / R.h);
  let s = 0, n = 0;
  for (let j = Math.floor(y0 * G.H); j < Math.ceil(y1 * G.H); j++) for (let i = Math.floor(x0 * G.W); i < Math.ceil(x1 * G.W); i++) { s += G.v[j * G.W + i]; n++; }
  return n ? s / n : 0.5;
}
// 目が慣れる: 写っている所が暗くなったとき、明るさを戻すのが0.5秒ほど遅れる。返すのは明るさの倍率（写真の画素で決まる）
function exposure(A, L, K, TL, t) {
  if (t < T_UP) return 1;
  const ref = frameLum(A, L, K.full);
  const target = (tt) => clamp((ref / Math.max(0.05, frameLum(A, L, camAt(K, L, TL, Math.max(T_UP, tt)).cam))) ** 0.5, 0.92, 1.16);
  const now = target(t);
  let lag = 0, wsum = 0;
  for (let j = 0; j < 8; j++) { const wgt = Math.exp(-j * 0.35); lag += target(t - j * 0.08) * wgt; wsum += wgt; }
  lag /= wsum;
  // 日かげに入った直後は、慣れる前の分だけ暗く見える（lag < now）
  return clamp(1 + (lag - 1) * 0.9 - Math.max(0, now - lag) * 0.6, 0.85, 1.16);
}

// ---------- 札（吊り札・立て看板） ----------
// 置き場の候補: 吊り札は幅3種×左・中・右×高さ5段、立て看板は下の左右
function candidates(L) {
  const { w, h } = L;
  const out = [];
  const hh = Math.min(0.17 * h, 0.3 * w);
  for (const cw of [0.8, 0.62, 0.5, 0.42, 0.36]) for (const ax of ['l', 'c', 'r']) for (const y of [0.11, 0.18, 0.25, 0.32, 0.4]) {
    const W = cw * w;
    const x = ax === 'l' ? 0.05 * w : ax === 'c' ? (w - W) / 2 : w - 0.05 * w - W;
    out.push({ id: `H${cw}${ax}${y}`, kind: 'hang', x, y: y * h, w: W, h: hh * (cw < 0.45 ? 0.9 : 1) });
  }
  // 立て看板は歩道に立つ（脚の先は画面の下88%の線）
  for (const cw of [0.42, 0.36, 0.33, 0.3]) for (const ax of ['l', 'r']) {
    const W = cw * w, H = Math.min(0.15 * h, 0.32 * w);
    out.push({ id: `S${cw}${ax}`, kind: 'stand', x: ax === 'l' ? 0.02 * w : w - 0.02 * w - W, y: 0.88 * h - 0.07 * h - H, w: W, h: H });
  }
  return out;
}
const bodyOf = (L, cd) => (cd.kind === 'stand' ? { ...cd, h: cd.h + 0.07 * L.h } : cd);
// 吊り札の紐の通り道（上の端から札まで）
const stringsOf = (L, cd) => (cd.kind === 'hang' ? [0.18, 0.82].map((f) => ({ x: cd.x + cd.w * f - L.u * 0.01, y: 0, w: L.u * 0.02, h: cd.y })) : []);
// 札は全部まとめて選ぶ（1枚ずつ先に決めると、1枚目が広い所を取って2枚目が avoid の上しか残らないことがある）。入力と画面が同じなら答えも同じなので覚えておく
const signCache = new Map();
function placeSigns(A, K, L, I, TL) {
  const key = [L.w, L.h, A.iw, A.ih, JSON.stringify([I.points, I.door, I.details, I.avoid, I.subject, I.np, I.title, I.hook, I.name, I.cta, I.mood])].join('|');
  if (signCache.has(key)) return signCache.get(key);
  const cands = candidates(L);
  const prot = [[I.door, 6], ...I.details.map((d) => [d, 1.5]), ...I.avoid.map((r) => [r, 4])];
  const maxA = Math.max(...cands.map((c) => c.w * c.h));
  const bodies = cands.map((cd) => bodyOf(L, cd)), strs = cands.map((cd) => stringsOf(L, cd));
  const hits = [];
  const costs = I.points.map((_, k) => {
    const cams = [];
    for (let t = TL.signs[k]; t <= TL.tClose; t += 0.25) cams.push(camAt(K, L, TL, t).cam);
    const qs = cams.map((cam) => prot.map(([r, wt]) => [inflate(rectOnScreen(A, cam, r), L.u * 0.012), wt]));
    const hk = [];
    const row = cands.map((cd, ci) => {
      let hit = 0;
      qs.forEach((list) => list.forEach(([q, wt]) => { hit += overlap(q, bodies[ci]) * wt + strs[ci].reduce((a, s) => a + overlap(q, s), 0) * wt * 0.6; }));
      hit /= Math.max(1, qs.length);
      hk.push(hit);
      const area = cd.w * cd.h;
      return (3 * hit) / area + 0.9 * (1 - area / maxA) + 0.002 * ci;
    });
    hits.push(hk);
    return row;
  });
  // 同時に置けない: 札どうしが重なる・片方の紐がもう片方の札を横切る
  const clash = (i, j) => overlap(inflate(bodies[i], L.u * 0.02), bodies[j]) > 0 || strs[i].some((s) => overlap(s, bodies[j]) > 0) || strs[j].some((s) => overlap(s, bodies[i]) > 0);
  const pick = jointPick(costs, clash);
  const out = pick
    ? pick.map((i, k) => ({ ...cands[i], cost: costs[k][i], hit: hits[k][i], body: bodies[i], strings: strs[i] }))
    : I.points.map((_, k) => ({ ...cands[k % cands.length], id: 'X' + k, cost: 1e9, hit: 1e9, body: bodies[0], strings: [] }));
  if (signCache.size > 64) signCache.delete(signCache.keys().next().value);
  signCache.set(key, out);
  return out;
}
// cues() 用（画像の大きさが分からないので、縦長の写真を仮定して札の種類だけ決める）
function signLayoutFor(I, TL) {
  const L = layout(1080, 1920);
  const A = { iw: 1024, ih: 1536 };
  return placeSigns(A, keys(A, L, I), L, I, TL);
}
// 札の中身の大きさ（札の枠に合わせて、枠を中身に詰める）
function signContent(ctx, L, M, p, sg, big = 0.17 * L.u) {
  const pad = Math.min(sg.w, sg.h) * 0.1;
  const top = sg.kind === 'hang' ? sg.h * 0.1 : 0;
  const c = tagBlock(ctx, M, p, sg.w - pad * 2, sg.h - pad * 1.8 - top, big, L.u, { labMax: 0.045 });
  // 吊り札は中身に合わせて詰める（広すぎる札にしない）。立て看板は場所いっぱい
  const w = sg.kind === 'stand' ? sg.w : Math.min(sg.w, Math.max(c.w + pad * 2.6, sg.w * 0.7));
  return { c, pad, top, w, h: sg.h };
}
function ropeStyle(M, P) {
  if (M.key === 'genki') return { c: shade(P.ink, 0.15), w: 0.007 };
  if (M.key === 'joushitsu') return { c: rgba(P.ink, 0.85), w: 0.0028 };
  return { c: '#8C6A45', w: 0.0045 };
}
// 札の中身の字の大きさは、全部の札で一番小さい札に合わせる（並ぶ札の大きさをそろえる）
function signBig(ctx, L, M, I, signs) {
  if (!signs.length) return 0.17 * L.u;
  return Math.min(...signs.map((sg, k) => signContent(ctx, L, M, I.points[k], sg).c.s));
}
function drawSign(ctx, L, P, M, I, sg, k, t, land, big) {
  const p = I.points[k];
  const x = t - land;
  if (x < -0.4) return;
  const col = paperColors(M, P);
  const shape = paperShape(M);
  const sc = signContent(ctx, L, M, p, sg, big);
  const bx = sg.x + (sg.w - sc.w) / 2;
  const b = { x: bx, y: sg.y, w: sc.w, h: sc.h, rot: 0 };
  const sw = M.m.swing, sl = M.m.slow;
  if (sg.kind === 'hang') {
    // 落ちてきて紐が張る（張った瞬間に少し伸びて戻る）→ 揺れて収まる
    const fall = x < 0 ? -(sg.y + sg.h + L.u * 0.1) * (x / 0.4) ** 2 : 0;
    const stretch = x >= 0 ? wobble(x, 24, 6.5) * L.u * 0.03 * (0.6 + sw * 0.4) : 0;
    const ang = x >= 0 ? swing(x, 0.055 + 0.04 * sw, 6.2 / sl, 1.4 * (1.2 - sw * 0.2)) : 0;
    const pivX = b.x + b.w / 2, pivY = -L.u * 0.05;
    const rope = ropeStyle(M, P);
    ctx.save();
    ctx.translate(pivX, pivY); ctx.rotate(ang); ctx.translate(-pivX, -pivY);
    ctx.translate(0, fall + stretch);
    // 紐（落ちている間はたるみ、張ると直線）
    const slack = x < 0 ? L.u * 0.06 : 0;
    ctx.strokeStyle = rope.c; ctx.lineWidth = Math.max(1.5, L.u * rope.w); ctx.lineCap = 'round';
    const holes = [b.x + b.w * 0.16, b.x + b.w * 0.84];
    const hy = b.y + b.h * 0.12;
    for (const ex of holes) {
      ctx.beginPath(); ctx.moveTo(pivX + (ex - pivX) * 0.35, pivY - fall - stretch - L.u * 0.02);
      ctx.quadraticCurveTo(ex + slack, (pivY - fall + hy) / 2, ex, hy);
      ctx.stroke();
    }
    drawPaper(ctx, L.u, b, col, { a: 1, s: 1, lift: x < 0 ? 0.6 : 0.12 * Math.abs(ang) * 10, corner: 0.08, rot: 0 }, () => {
      // 紐を通す穴（はと目）
      for (const ex of holes) {
        ctx.fillStyle = shade(col.paper === P.accent ? P.accent : P.bg, -0.35);
        ctx.beginPath(); ctx.arc(ex, hy, L.u * 0.009, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = col.paper; ctx.beginPath(); ctx.arc(ex, hy, L.u * 0.0045, 0, Math.PI * 2); ctx.fill();
      }
      const cy = b.y + sc.top + (b.h - sc.top - sc.c.h) / 2;
      sc.c.draw(b.x + (b.w - sc.c.w) / 2, cy, col, 'center');
    }, 1, shape);
    // 紐の結び目（穴の上）
    ctx.fillStyle = rope.c;
    for (const ex of holes) { ctx.beginPath(); ctx.arc(ex, hy - L.u * 0.004, Math.max(1.5, L.u * rope.w * 0.9), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  } else {
    // 立て看板: 脚を閉じたまま落ちてきて、着地で脚が開き、板がつぶれて戻る
    const ground = sg.y + sg.h + 0.07 * L.h;
    const fall = x < 0 ? -(L.h * 0.5) * (x / 0.4) ** 2 : 0;
    const open = x < 0 ? 0 : ease.outBack(prog(x, 0, 0.3 * sl), 1 + sw);
    const sq = x >= 0 ? M.m.squash * 1.2 * Math.exp(-10 * x) * Math.cos(26 * x) : 0;
    const cx = b.x + b.w / 2;
    ctx.save();
    ctx.translate(cx, ground + fall); ctx.scale(1 + sq, 1 - sq); ctx.rotate(0.004 * sw * Math.sin(Math.max(0, x) * 2.4)); ctx.translate(-cx, -(ground + fall));
    const legW = Math.max(3, L.u * 0.012);
    ctx.strokeStyle = shade(P.ink, 0.1); ctx.lineWidth = legW; ctx.lineCap = 'round';
    const top = b.y + fall + b.h * 0.1, gy = ground + fall;
    const spread = b.w * 0.16 * open;
    for (const [ex, dir] of [[b.x + b.w * 0.14, -1], [b.x + b.w * 0.86, 1]]) {
      ctx.beginPath(); ctx.moveTo(ex, top); ctx.lineTo(ex + dir * spread * 0.5, gy); ctx.stroke();
      ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.moveTo(ex, top); ctx.lineTo(ex - dir * spread * 0.4 + dir * b.w * 0.04 * open, gy - L.u * 0.006); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 地面の影
    ctx.fillStyle = 'rgba(20,14,8,0.2)'; ctx.beginPath(); ctx.ellipse(cx, gy + L.u * 0.004, b.w * 0.5 * (0.6 + 0.4 * open), L.u * 0.012, 0, 0, Math.PI * 2); ctx.fill();
    const bb = { ...b, y: b.y + fall };
    drawPaper(ctx, L.u, bb, col, { a: 1, s: 1, lift: x < 0 ? 0.6 : 0, corner: 0.08, rot: 0 }, () => {
      sc.c.draw(bb.x + (bb.w - sc.c.w) / 2, bb.y + (bb.h - sc.c.h) / 2, col, 'center');
    }, 1, shape);
    ctx.restore();
  }
}

// ---------- シャッター ----------
// 下端の位置（画面の上からの距離）。0コマ目からもう少し上がっている
function shutterY(L, t) {
  const top = 0.085 * L.h;
  const y1 = 0.78 * L.h;
  if (t < PULL1) {
    const k = t / PULL1;
    return lerp(0.965 * L.h, y1, k + Math.sin(k * Math.PI * 4) * 0.045);
  }
  if (t < T_UP) { const k = (t - PULL1) / (T_UP - PULL1); return lerp(y1, top, k * k); }
  return top + Math.abs(wobble(t - T_UP, 30, 9)) * L.u * 0.03;
}
// 巻き取りの箱に近い所ほど板の間隔が詰まる（d=箱の下端からの距離 → 詰めた距離）
const wind = (d, Z) => Math.sqrt(d * d + Z * Z) - Z;
// 板の筋目（細い横の筋）を1回だけ作る
const grainCache = new Map();
function grain(w, sh) {
  const key = Math.round(w) + 'x' + Math.round(sh);
  if (grainCache.has(key)) return grainCache.get(key);
  const W = Math.max(2, Math.round(w)), H = Math.max(4, Math.round(sh));
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const r = rng(21);
  for (let i = 0; i < 70; i++) {
    const y = r() * H, a = 0.03 + r() * 0.07;
    x.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(30,30,35,${a})`;
    x.fillRect(r() * W * 0.3, y, W * (0.4 + r() * 0.7), Math.max(1, H * 0.006));
  }
  grainCache.set(key, c);
  return c;
}
function drawShutter(ctx, L, P, M, I, t) {
  const { w, h, u } = L;
  const hous = 0.085 * h;
  const out = ease.inExpo(prog(t, T_UP + 0.42, 0.3)) * (hous + u * 0.1);
  if (out >= hous + u * 0.1) return;
  // 上がり切った瞬間、棒が箱に当たって箱が揺れる
  const hitX = t - T_UP;
  const boxDy = (hitX > 0 ? wobble(hitX, 36, 8) * u * 0.018 : 0) - out;
  const boxRot = hitX > 0 ? wobble(hitX + 0.03, 27, 7) * 0.006 : 0;
  const Z = (h / N_SLATS) * 1.6;
  const ybRaw = shutterY(L, t);
  const yb = hous + wind(ybRaw - hous, Z) + boxDy;
  const sh = h / N_SLATS;
  const rattle = t < T_UP ? Math.sin(t * 61) * u * 0.002 : 0;
  ctx.save();
  ctx.translate(rattle, 0);
  ctx.beginPath(); ctx.rect(0, hous + boxDy, w, h); ctx.clip();
  // 板ごとの上下（下端から j 枚目の板の下の縁と上の縁）
  const slat = (j) => {
    const d0 = ybRaw - hous - j * sh, d1 = d0 - sh;
    return { y1: hous + boxDy + wind(Math.max(0, d0), Z), y0: hous + boxDy + wind(Math.max(0, d1), Z) };
  };
  const g = grain(w, sh);
  // 艶: 空の映り込みが斜めの帯になって、上がるにつれて板の上を滑る
  const sheenX = lerp(-0.3 * w, 1.1 * w, clamp(t / T_UP));
  const head = M.head;
  let hookL = null;
  if (I.hook) {
    hookL = bestWrap(ctx, I.hook, w * 0.84, h * 0.34, 0.2 * u, head.wt, 1.12, MAXCH, head.fam);
  }
  for (let j = 0; j < N_SLATS + 3; j++) {
    const { y0, y1 } = slat(j);
    const H = y1 - y0;
    if (y1 < hous + boxDy + 0.5) break;
    if (H < 0.6) continue;
    // 板の断面: 上の縁の光る折り返し → ふくらんだ面 → 下の谷（影）
    const gr = ctx.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, '#F2F5F7'); gr.addColorStop(0.07, '#98A0A7'); gr.addColorStop(0.2, '#D6DBDF'); gr.addColorStop(0.42, '#C3C9CE');
    gr.addColorStop(0.7, '#8C949B'); gr.addColorStop(0.87, '#5E666D'); gr.addColorStop(1, '#3A4045');
    ctx.fillStyle = gr; ctx.fillRect(0, y0, w, H);
    ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(g, 0, y0, w, H); ctx.restore();
    // 谷の影と縁の光は字より先に描く（字の読みやすさを優先。字の上には薄い影だけを重ねる）
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, y0, w, Math.max(1, H * 0.07));
    ctx.fillStyle = 'rgba(20,15,10,0.28)'; ctx.fillRect(0, y0 + H * 0.82, w, H * 0.18);
    // hook: シャッターに刷ってある。板ごとに切り抜くので谷で途切れ、板のがたつきでわずかにずれる
    if (hookL) {
      const yc = ybRaw - h * 0.5 + boxDy;
      const blockH = hookL.lines.length * hookL.size * 1.12;
      const ty = yc - blockH / 2;
      if (ty + blockH > y0 && ty < y1) {
        ctx.save();
        ctx.beginPath(); ctx.rect(0, y0 + H * 0.03, w, H * 0.92); ctx.clip();
        ctx.translate(Math.sin(j * 1.7 + t * 40) * u * 0.0012 * (t < T_UP ? 1 : 0), 0);
        ctx.fillStyle = M.key === 'joushitsu' ? P.ink : M.key === 'genki' ? P.accent : shade(P.accent, -0.15);
        ctx.globalAlpha = 0.95;
        // 板の詰まりに合わせて字も縦に詰まる（巻き取られる板の上で字がつぶれる）
        const kk = H / sh;
        ctx.translate(0, y0); ctx.scale(1, kk); ctx.translate(0, -y0);
        fill(ctx, hookL.lines, w / 2, ty + (y0 - (ybRaw - j * sh - sh + boxDy)) * 0, hookL.size, 1.12, head, 'center');
        ctx.restore();
      }
    }
    // 字の上に重ねる谷の影はごく薄く（板の継ぎ目だと分かる程度）
    ctx.fillStyle = 'rgba(20,15,10,0.07)'; ctx.fillRect(0, y0 + H * 0.86, w, H * 0.14);
  }
  // 艶の帯
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const sg = ctx.createLinearGradient(sheenX - 0.25 * w, 0, sheenX + 0.25 * w, h * 0.35);
  sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(235,242,250,0.22)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg; ctx.fillRect(0, hous + boxDy, w, yb - hous - boxDy);
  ctx.restore();
  // 下端の棒（厚い鉄の棒＋ゴム＋取っ手）
  const bh = u * 0.058;
  const bg = ctx.createLinearGradient(0, yb - bh * 0.45, 0, yb + bh * 0.55);
  bg.addColorStop(0, '#9AA2A9'); bg.addColorStop(0.25, '#D2D7DB'); bg.addColorStop(0.6, '#7A8289'); bg.addColorStop(1, '#4B5157');
  ctx.fillStyle = bg; ctx.fillRect(0, yb - bh * 0.45, w, bh);
  ctx.fillStyle = '#2A2D30'; ctx.fillRect(0, yb + bh * 0.42, w, bh * 0.16);
  ctx.fillStyle = M.key === 'joushitsu' ? shade(P.ink, 0.2) : P.accent;
  const hw = u * 0.17;
  ctx.fillRect(w / 2 - hw / 2, yb - bh * 0.1, hw, bh * 0.36);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(w / 2 - hw / 2, yb - bh * 0.1, hw, bh * 0.07);
  ctx.restore();
  // 巻き取りの箱（揺れる）
  ctx.save();
  ctx.translate(w / 2, boxDy + hous / 2); ctx.rotate(boxRot); ctx.translate(-w / 2, -(boxDy + hous / 2));
  const y0 = boxDy - u * 0.02, H = hous + u * 0.02;
  const hg = ctx.createLinearGradient(0, y0, 0, y0 + H);
  hg.addColorStop(0, '#6F777E'); hg.addColorStop(0.18, '#B5BCC2'); hg.addColorStop(0.55, '#8A9298'); hg.addColorStop(1, '#5D646A');
  ctx.fillStyle = hg; ctx.fillRect(-u * 0.05, y0, w + u * 0.1, H);
  ctx.fillStyle = 'rgba(20,15,10,0.35)'; ctx.fillRect(-u * 0.05, y0 + H - u * 0.007, w + u * 0.1, u * 0.007);
  // 継ぎ目と鋲
  ctx.fillStyle = 'rgba(20,15,10,0.25)'; ctx.fillRect(w * 0.5 - 1, y0, 2, H);
  ctx.fillStyle = '#5A6167';
  for (const bx of [w * 0.06, w * 0.44, w * 0.56, w * 0.94]) { ctx.beginPath(); ctx.arc(bx, y0 + H * 0.55, u * 0.008, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  // 箱の下の影（シャッターの面に落ちる）
  ctx.fillStyle = 'rgba(20,15,10,0.22)'; ctx.fillRect(0, hous + boxDy, w, u * 0.012);
}

function layout(w, h) {
  const u = Math.min(w, h);
  return { w, h, u, cap: (CAP_PX * w) / 1080 };
}
function drawPhoto(ctx, A, L, cam, P, ex) {
  ctx.save();
  if (Math.abs(ex - 1) > 0.004) ctx.filter = `brightness(${ex.toFixed(3)})`;
  ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
  ctx.restore();
  ctx.restore();
}

// 点検用: 選ばれた札の場所と、入口・details・avoid に重なった量（0.25秒刻みの平均 px²）
export function signReport(input, w, h, iw, ih) {
  const I = normInput(input), TL = timeline(I), L = layout(w, h), A = { iw, ih }, K = keys(A, L, I);
  return placeSigns(A, K, L, I, TL).map((s, k) => ({ point: I.points[k].value, at: s.id, kind: s.kind, hit: Math.round(s.hit), t: +TL.signs[k].toFixed(2) }));
}
export default {
  duration,
  async setup(input) { return setupAssets(input, normInput(input).colors); },
  draw(ctx, t, { w, h, input = {}, state }) {
    // 決め技（input.style）: noren・album・layers は lib/acts/ の別の動き。無い・知らない値は今のシャッター
    const act = shopAct(input); if (act) return act.draw(ctx, t, { w, h, input, state });
    const I = normInput(input);
    const M = moodOf(I);
    const TL = timeline(I);
    t = clamp(t, 0, TL.D);
    const P = palette(I.colors);
    const A = assets(input, I.colors, state);
    const L = layout(w, h);
    const K = keys(A, L, I);
    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
    const [kx, ky] = shakes(t, [T_UP], L.u * 0.026 * (0.5 + M.m.jolt * 0.5), 5);
    if (t < TL.tClose) {
      const { cam } = camAt(K, L, TL, t);
      ctx.save();
      ctx.translate(kx, ky);
      // input._noExposure は点検用（明るさの変化を切って比べる）
      drawPhoto(ctx, A, L, cam, P, input._noExposure ? 1 : exposure(A, L, K, TL, t));
      if (I.np) {
        const signs = placeSigns(A, K, L, I, TL);
        const big = signBig(ctx, L, M, I, signs);
        signs.forEach((sg, k) => drawSign(ctx, L, P, M, I, sg, k, t, TL.signs[k], big));
      }
      if (t < T_UP + 0.8) drawShutter(ctx, L, P, M, I, t);
      if (input._debug) {
        ctx.lineWidth = 4;
        [[I.door, '#ff0000'], ...I.details.map((d) => [d, '#0066ff']), ...I.avoid.map((d) => [d, '#ff9900'])].forEach(([r, c]) => { const q = rectOnScreen(A, cam, r); ctx.strokeStyle = c; ctx.strokeRect(q.x, q.y, q.w, q.h); });
      }
      ctx.restore();
    } else {
      const from = camRect(A, camAt(K, L, TL, TL.tClose - 1e-4).cam);
      // 締めの写真は入口と見せ場が入る範囲を主役として置く（建物の端は切れてよい。小さな額にしない）
      const rs = [I.door, ...I.details];
      const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
      const mx = 0.04, my = 0.05;
      const focus = { x: clamp(x0 - mx), y: clamp(y0 - my), w: Math.min(1, x1 + mx) - clamp(x0 - mx), h: Math.min(1, y1 + my) - clamp(y0 - my) };
      // 字が小さくなる（正方形の画面など）ときは、入口だけを主役にして色面を広く取る
      let sub = focus;
      if (I.title || I.np) {
        const G = closeLayout(ctx, { w, h }, { ...I, subject: focus }, A, { nameHero: true });
        if (G.b < 0.06 * L.u) { const d = I.door; sub = { x: clamp(d.x - d.w * 0.3), y: clamp(d.y - d.h * 0.15), w: Math.min(1 - clamp(d.x - d.w * 0.3), d.w * 1.6), h: Math.min(1 - clamp(d.y - d.h * 0.15), d.h * 1.25) }; }
      }
      const signs = I.np ? placeSigns(A, K, L, I, TL) : [];
      const big = signBig(ctx, L, M, I, signs);
      drawClosing(ctx, {
        A, L: { w, h, u: L.u }, P, I: { ...I, subject: sub }, lt: t - TL.tClose, from,
        opts: {
          nameHero: true,
          // 札はそれぞれの中心で pop 倍（その場で縮んで消える）
          overPhoto: (c, pop = 1) => signs.forEach((sg, k) => {
            const cx = sg.x + sg.w / 2, cy = sg.y + sg.h / 2;
            c.save(); c.translate(cx, cy); c.scale(pop, pop); c.translate(-cx, -cy);
            drawSign(c, L, P, M, I, sg, k, TL.tClose - 1e-4, TL.signs[k], big);
            c.restore();
          }),
        },
      });
    }
  },
};

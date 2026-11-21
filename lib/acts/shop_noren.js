// shop の決め技 noren（のれんをくぐる）。
//  0秒〜  画面いっぱいの布ののれん（雰囲気の色・hook を染め抜き）。風で帯が揺れている
//  次     手で押し分けるように真ん中の帯から外へ割れ、カメラがくぐると店の写真が現れる
//  次     店先を横にゆっくり見渡す（左端 → 見せ場・入口を x の順に → 右端）。見せ場と入口の所で少しゆるみ、止まらない
//         要点は布の下がり（上の竿から吊った布）が上から順にするすると降りてくる。置き場は入口・見せ場・avoid を避けて選ぶ
//  最後   締め（lib/closing.js）。見渡した最後の絵から写真が広がる
import { clamp, lerp, prog, ease, rgba, bestWrap, rng } from '../kit.js';
import { moodOf } from '../mood.js';
import { paperColors, tagBlock, shade, fill } from '../parts.js';
import { assets, palette, wobble, swing, shakes, camRect, rectOnScreen, mixCam, heroCam, makeCanvas, photoIn, mesh } from '../photo.js';
import { closeCues, closeTimes } from '../closing.js';
import { normShop, baseTimes, layoutOf, frameCam, pickSpotsJoint, cachedSpots, spotKey, protRects, closeShop } from './shop_common.js';
import { tagFit } from './shop_common.js';

const MAXCH = 14;

function timeline(I, M) {
  const { D, tClose } = baseTimes(I);
  const k = 0.85 + 0.15 * M.m.slow;
  const P0 = 0.42 * k;          // 押し分け始め
  const T_IN = 1.45 * k;         // くぐり終わり（写真だけになる）
  const tGlide = T_IN + 0.45;   // 店全体から見渡しの始まりへ
  const tPan0 = tGlide + 0.6;
  const first = tPan0 + 0.3, last = tClose - 0.85;
  const signs = I.points.map((_, j) => first + ((j + 0.5) * (last - first)) / I.np);
  return { D, tClose, P0, T_IN, tGlide, tPan0, signs, drop: 0.7 * M.m.slow };
}
export const duration = (input = {}) => baseTimes(normShop(input)).D;

export function cues(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  const c = [{ t: 0, k: 'whoosh' }, { t: TL.P0, k: 'cloth' }, { t: TL.P0 + 0.18, k: 'swish' }, { t: TL.tGlide, k: 'whoosh' }];
  TL.signs.forEach((t) => { c.push({ t, k: 'swish' }); c.push({ t: t + TL.drop * 0.92, k: 'tap' }); });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M), CT = closeTimes(I);
  const out = [{ t: 0.1, why: 'のれん・hook' }, { t: TL.P0 + 0.35, why: '押し分ける途中' }, { t: TL.T_IN + 0.2, why: '店全体' }, { t: TL.tPan0 + 0.4, why: '見渡し' }];
  TL.signs.forEach((t, j) => out.push({ t: t + TL.drop + 0.3, why: `下がり${j + 1}` }));
  out.push({ t: TL.tClose - 0.05, why: '見渡しの最後（締めの直前）' }, { t: TL.tClose + CT.last + 0.3, why: '締め' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, TL.D - 0.05).toFixed(2) }));
}

// ---------- カメラ ----------
function keys(A, L, I, TL) {
  const { w, h } = L;
    // 店全体は画面を覆う（ぼけた地を出さない）。横長の写真で建物が切れる分は、このあとの見渡しで端から端まで見せる
  const hero = heroCam(A, I.subject, { x: 0, y: 0, w, h }, { margin: 0.02, maxBlur: 0 });
  const cover = Math.max(w / A.iw, h / A.ih);
  let s = (0.42 * h) / (I.door.h * A.ih);
  s = Math.min(L.cap, Math.max(s, cover * 1.42, hero.cam.s * 1.3));
  const ay = 0.52 * h;
  const tg = [...I.details, I.door].map((r) => frameCam(A, r, s, w / 2, ay, w, h)).sort((a, b) => a.cx - b.cx);
  const half = w / 2 / (A.iw * s);
  const pts = [];
  const sub = I.subject;
  const left = frameCam(A, { x: sub.x + half - 0.0, y: tg[0].cy, w: 0, h: 0 }, s, w / 2, ay, w, h);
  left.cy = tg[0].cy;
  if (left.cx < tg[0].cx - 0.02) pts.push(left);
  pts.push(...tg);
  const lastT = tg[tg.length - 1];
  const right = frameCam(A, { x: sub.x + sub.w - half, y: lastT.cy, w: 0, h: 0 }, s, w / 2, ay, w, h);
  right.cy = lastT.cy;
  if (right.cx > lastT.cx + 0.02) pts.push(right);
  if (pts.length < 2) pts.push({ ...pts[0], s: pts[0].s * 1.15 });
  // 区間の長さ（画面の px）に比例して時間を配る
  const dist = pts.slice(1).map((p, i) => Math.max(0.18 * w, Math.abs(p.cx - pts[i].cx) * A.iw * s + Math.abs(p.cy - pts[i].cy) * A.ih * s));
  const total = dist.reduce((a, b) => a + b, 0);
  const span = TL.tClose + 0.6 - TL.tPan0;
  let t = TL.tPan0;
  const segs = dist.map((d, i) => { const t0 = t; t += (span * d) / total; return { a: pts[i], b: pts[i + 1], t0, t1: t }; });
  return { hero: hero.cam, pts, segs, s };
}
const smooth = (u) => u * u * (3 - 2 * u);
function revealCam(K, t) { return { ...K.hero, s: K.hero.s * (1 + 0.045 * t) }; }
function camAt(A, L, K, TL, t) {
  if (t < TL.tGlide) return revealCam(K, t);
  if (t < TL.tPan0) {
    const p = ease.inOut(prog(t, TL.tGlide, TL.tPan0 - TL.tGlide));
    return mixCam(revealCam(K, TL.tGlide), K.pts[0], p);
  }
  const sg = K.segs.find((g) => t < g.t1) || K.segs[K.segs.length - 1];
  const u = clamp((t - sg.t0) / (sg.t1 - sg.t0));
  const p = 0.62 * smooth(u) + 0.38 * u;
  const c = mixCam(sg.a, sg.b, p);
  // 見渡す間もごくゆっくり寄る（止めない）
  const g = (t - TL.tPan0) / Math.max(1, TL.tClose - TL.tPan0);
  return { ...c, s: c.s * (1 + 0.035 * g) };
}

// ---------- のれんの布（1回だけ焼く） ----------
function clothColors(M, P) {
  if (M.key === 'joushitsu') return { cloth: P.ink, dye: P.bg };
  const cloth = P.accent;
  return { cloth, dye: P.onAccent === '#FFFFFF' || M.key === 'genki' ? P.onAccent : P.bg };
}
function geom(L) {
  const { w, h, u } = L;
  const N = w > h * 0.8 ? 5 : 4;
  const W = w * 1.02, x0 = (w - W) / 2;
  const yTop = 0.045 * h, len = (w > h ? 0.84 : 0.885) * h;
  const jy = len * 0.12;
  return { N, W, x0, yTop, len, jy, sw: W / N, gap: u * 0.0045 };
}
const clothCache = new Map();
function clothCanvas(ctx, L, P, M, I) {
  const G = geom(L);
  const key = [L.w, L.h, I.hook, P.accent, P.ink, P.bg, M.key].join('|');
  if (clothCache.has(key)) return clothCache.get(key);
  const Wc = Math.round(G.W), Hc = Math.round(G.len);
  const c = makeCanvas(Wc, Hc), x = c.getContext('2d');
  const { cloth, dye } = clothColors(M, P);
  const r = rng(77);
  x.fillStyle = cloth; x.fillRect(0, 0, Wc, Hc);
  // 染めむら（大きくやわらかい濃淡）
  for (let i = 0; i < 40; i++) {
    const cx = r() * Wc, cy = r() * Hc, rad = (0.08 + r() * 0.2) * Wc;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const a = 0.03 + r() * 0.04;
    g.addColorStop(0, r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  // 織り目
  const step = Math.max(2, Math.round(L.u * 0.0028));
  for (let y = 0; y < Hc; y += step) { x.fillStyle = `rgba(0,0,0,${0.035 + r() * 0.04})`; x.fillRect(0, y, Wc, 1); }
  for (let xx = 0; xx < Wc; xx += step) { x.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.025})`; x.fillRect(xx, 0, 1, Hc); }
  // 太い糸のむら（ところどころ横に走る節）
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + r() * 0.05})`; x.fillRect(r() * Wc, r() * Hc, (0.02 + r() * 0.08) * Wc, 1.5); }
  // hook の染め抜き（にじみを少し）
  if (I.hook) {
    const head = M.head;
    const blk = bestWrap(x, I.hook, G.W * 0.8, G.len * 0.36, 0.2 * L.u, head.wt, 1.14, MAXCH, head.fam);
    const bh = blk.lines.length * blk.size * 1.14;
    const ty = G.len * 0.44 - bh / 2;
    x.save(); x.globalAlpha = 0.22; x.filter = `blur(${Math.max(1, L.u * 0.0025).toFixed(1)}px)`; x.fillStyle = dye;
    fill(x, blk.lines, Wc / 2, ty, blk.size, 1.14, head, 'center'); x.restore();
    x.fillStyle = dye; x.globalAlpha = 0.93;
    fill(x, blk.lines, Wc / 2, ty, blk.size, 1.14, head, 'center');
    x.globalAlpha = 1;
  }
  // 帯ごとのゆるいひだ（布に焼き込むので、帯が振れてもひだが一緒に動く）
  for (let i = 0; i < G.N; i++) {
    const xl = i * G.sw, g = x.createLinearGradient(xl, 0, xl + G.sw, 0), ph = r() * 6;
    for (let k = 0; k <= 12; k++) { const v = Math.sin((k / 12) * Math.PI * 2.4 + ph); g.addColorStop(k / 12, v > 0 ? `rgba(255,255,255,${0.07 * v})` : `rgba(0,0,0,${-0.09 * v})`); }
    x.fillStyle = g; x.fillRect(xl, G.jy, G.sw, Hc - G.jy);
  }
  const vg = x.createLinearGradient(0, 0, 0, Hc);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.7, 'rgba(0,0,0,0.04)'); vg.addColorStop(1, 'rgba(0,0,0,0.12)');
  x.fillStyle = vg; x.fillRect(0, 0, Wc, Hc);
  // 帯の両端の縫い返し・上の縫い合わせ・裾
  const dark = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < G.N; i++) {
    const xl = i * G.sw;
    x.fillStyle = dark; x.fillRect(xl, G.jy, L.u * 0.006, Hc); x.fillRect(xl + G.sw - L.u * 0.006, G.jy, L.u * 0.006, Hc);
  }
  x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, G.jy - L.u * 0.004, Wc, L.u * 0.004);
  x.fillStyle = 'rgba(0,0,0,0.2)'; x.fillRect(0, Hc - L.u * 0.022, Wc, L.u * 0.022);
  x.strokeStyle = rgba(dye, 0.35); x.lineWidth = Math.max(1, L.u * 0.0016); x.setLineDash([L.u * 0.008, L.u * 0.006]);
  x.beginPath(); x.moveTo(0, Hc - L.u * 0.03); x.lineTo(Wc, Hc - L.u * 0.03); x.moveTo(0, G.jy - L.u * 0.012); x.lineTo(Wc, G.jy - L.u * 0.012); x.stroke();
  x.setLineDash([]);
  const out = { c, G };
  clothCache.set(key, out);
  return out;
}

// 帯 i の振れ角（外向きが正の向き side）
function stripAngle(TL, M, G, i, t) {
  const o = G.N > 1 ? (i - (G.N - 1) / 2) / ((G.N - 1) / 2) : 0;
  const side = o >= 0 ? 1 : -1;
  const wind = (0.035 * Math.sin(t * 2.3 + i * 0.9) + 0.02 * Math.sin(t * 4.7 + i * 1.9)) * (1 + 0.3 * M.m.swing);
  const k = ease.outCubic(prog(t, TL.P0 + Math.abs(o) * 0.16, 0.55 * M.m.slow));
  return wind + side * k * (0.85 + 0.25 * (1 - Math.abs(o)));
}
function drawNoren(ctx, L, P, M, I, TL, t) {
  const { w, h, u } = L;
  const { c, G } = clothCanvas(ctx, L, P, M, I);
  const z = 1 + 2.6 * Math.pow(prog(t, TL.P0 + 0.08, TL.T_IN - TL.P0 - 0.08), 1.7) + 0.015 * t;
  const ay = 0.28 * h;
  ctx.save();
  ctx.translate(w / 2, ay); ctx.scale(z, z); ctx.translate(-w / 2, -ay);
  const sx = G.x0, sy = G.yTop;
  // 帯（上の縫い合わせより下）
  for (let i = 0; i < G.N; i++) {
    const a = stripAngle(TL, M, G, i, t);
    const xl = i * G.sw + G.gap, wd = G.sw - 2 * G.gap;
    const top = G.jy - G.len * 0.04; // 上の帯の裏まで伸ばす（振れても上に隙間が出ない）
    const piv = [sx + xl + wd / 2, sy + top];
    const Ls = G.len - top;
    const cs = Math.cos(a), sn = Math.sin(a);
    const amp = u * 0.012 * (1 + M.m.swing * 0.4);
    mesh(ctx, c, [xl / G.W, top / G.len, (xl + wd) / G.W, 1], 6, 14, (s, q) => {
      const ripple = Math.sin(q * 4.2 - t * 3.1 + i * 1.3) * amp * q;
      const lag = -Math.sin(a) * wd * 0.18 * Math.sin(Math.PI * q);
      const dx = (s - 0.5) * wd + ripple + lag, dy = q * Ls;
      return [piv[0] + dx * cs + dy * sn, piv[1] - dx * sn + dy * cs];
    }, () => -0.1 * Math.min(1, Math.abs(a)));
  }
  // 上の縫い合わせの帯と竿
  ctx.drawImage(c, 0, 0, c.width, Math.round(G.jy), sx, sy, G.W, G.jy);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(sx, sy + G.jy, G.W, u * 0.006);
  const ry = sy - u * 0.012, rh = u * 0.03;
  const g = ctx.createLinearGradient(0, ry - rh / 2, 0, ry + rh / 2);
  g.addColorStop(0, '#8A5E36'); g.addColorStop(0.35, '#C99A66'); g.addColorStop(1, '#5E3E22');
  ctx.fillStyle = g; ctx.fillRect(-u * 0.1, ry - rh / 2, w + u * 0.2, rh);
  // 竿にかかる乳（輪）
  const { cloth } = clothColors(M, P);
  for (let i = 0; i < G.N; i++) for (const f of [0.22, 0.78]) {
    const lx = sx + i * G.sw + G.sw * f;
    ctx.fillStyle = shade(cloth, -0.18); ctx.fillRect(lx - u * 0.016, ry - rh * 0.75, u * 0.032, rh * 0.75 + u * 0.01);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(lx - u * 0.016, ry - rh * 0.75, u * 0.032, u * 0.004);
  }
  ctx.restore();
}

// ---------- 下がり（要点の布） ----------
function sagariCands(L) {
  const { w, h } = L, out = [];
  for (const cw of [0.62, 0.5, 0.42, 0.34, 0.28]) for (const ax of ['l', 'c', 'r']) for (const y of [0.11, 0.16, 0.22, 0.29, 0.37]) {
    const W = cw * w, H = Math.min((cw < 0.45 ? 0.2 : 0.16) * h, (cw < 0.45 ? 0.42 : 0.34) * w);
    const x = ax === 'l' ? 0.05 * w : ax === 'c' ? (w - W) / 2 : w - 0.05 * w - W;
    out.push({ x, y: y * h, w: W, h: H });
  }
  // 丈の短い下がり（1行の横書き）。店先の上の方がのれん・看板で埋まっているとき、その間のすき間に入る
  for (const cw of [0.62, 0.5, 0.42]) for (const ax of ['l', 'c', 'r']) for (const y of [0.105, 0.13, 0.16]) {
    const W = cw * w, H = Math.min(0.095 * h, 0.2 * w);
    const x = ax === 'l' ? 0.05 * w : ax === 'c' ? (w - W) / 2 : w - 0.05 * w - W;
    out.push({ x, y: y * h, w: W, h: H, short: true });
  }
  return out;
}
const cordsOf = (cd, L) => [0.15, 0.85].map((f) => ({ x: cd.x + cd.w * f - L.u * 0.01, y: 0, w: L.u * 0.02, h: cd.y }));
// 下がりは全部まとめて選ぶ（1枚ずつ先に決めると、後の札が avoid の上しか残らないことがある）。紐が別の下がりを横切る組は使わない
function placeSagari(A, L, K, I, TL) {
  if (!I.np) return [];
  return cachedSpots(spotKey('noren', { p: I.points, d: I.door, de: I.details, a: I.avoid, s: I.subject, m: I.mood, hk: I.hook, tt: I.title }, L, A), () => {
    const specs = I.points.map((_, j) => {
      const times = []; for (let t = TL.signs[j]; t <= TL.tClose; t += 0.25) times.push(t);
      return { times, protAt: (t) => protRects(A, camAt(A, L, K, TL, t), I) };
    });
    const hitsCord = (c, cd) => cordsOf(c, L).some((s) => s.x < cd.x + cd.w && s.x + s.w > cd.x && s.y + s.h > cd.y);
    const clash = (c, cd) => hitsCord(c, cd) || hitsCord(cd, c) || (cd.x < c.x + c.w + L.u * 0.02 && cd.x + cd.w > c.x - L.u * 0.02 && cd.y < c.y + c.h + L.u * 0.02 && cd.y + cd.h > c.y - L.u * 0.02);
    return pickSpotsJoint(sagariCands(L), specs, L, clash);
  });
}
// 縦書きの組み（細い下がり用）。英数字の並びは1マスに横に収める（縦中横）。字は1つも変えない
function vertBlock(ctx, M, p, maxW, maxH, big) {
  const toks = [];
  for (const ch of [...p.value]) {
    const last = toks[toks.length - 1];
    if (/[0-9A-Za-z]/.test(ch) && last && /^[0-9A-Za-z]+$/.test(last) && last.length < 3) toks[toks.length - 1] += ch;
    else if (ch.trim()) toks.push(ch);
  }
  const s = Math.min(big, maxW * 0.86, maxH / (toks.length * 1.06));
  const face = M.head;
  return {
    w: s, h: toks.length * s * 1.06, s, lines: [p.value],
    draw(x, y, col) {
      ctx.fillStyle = col.ink; ctx.textBaseline = 'alphabetic';
      toks.forEach((tk, i) => {
        const ascii = /^[0-9A-Za-z]+$/.test(tk);
        const fs = ascii && tk.length > 1 ? s * (tk.length > 2 ? 0.62 : 0.8) : s;
        const F = ascii ? M.num : face;
        ctx.font = `${F.wt} ${fs}px ${F.fam}`; ctx.textAlign = 'center';
        if ('、。'.includes(tk)) ctx.fillText(tk, x + s * 0.8, y + i * s * 1.06 + s * 0.45);
        else ctx.fillText(tk, x + s / 2, y + i * s * 1.06 + s * 0.5 + fs * 0.36);
      });
    },
  };
}
function sagariContent(ctx, L, M, p, sg, big = 0.17 * L.u) {
  const pad = Math.min(sg.w, sg.h) * 0.12;
  if (sg.w < 0.36 * L.w && !p.label && !p.value.includes(String.fromCharCode(10))) {
    const v = vertBlock(ctx, M, p, sg.w - pad * 2, sg.h - pad * 2.4, big * 1.6);
    return { c: v, pad, w: sg.w * 0.82, h: sg.h, vert: true };
  }
  const c = tagFit(ctx, M, p, sg.w - pad * 2, sg.h - pad * 2.2, big, L.u, { labMax: 0.045 });
  return { c, pad, w: Math.min(sg.w, Math.max(c.w + pad * 2.8, sg.w * 0.66)), h: sg.h };
}
const weaveCache = new Map();
function weave(L) {
  const k = Math.round(L.u);
  if (weaveCache.has(k)) return weaveCache.get(k);
  const S = 128, c = makeCanvas(S, S), x = c.getContext('2d'), r = rng(5);
  const st = Math.max(2, Math.round(L.u * 0.0028));
  for (let y = 0; y < S; y += st) { x.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.03})`; x.fillRect(0, y, S, 1); }
  for (let i = 0; i < S; i += st) { x.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.03})`; x.fillRect(i, 0, 1, S); }
  weaveCache.set(k, c);
  return c;
}
function drawSagari(ctx, L, P, M, I, sg, j, t, t0, big, drop) {
  const x = t - t0;
  if (x < 0) return;
  const p = I.points[j];
  const col = paperColors(M, P);
  const cloth = M.key === 'genki' ? P.accent : col.paper;
  const sc = sagariContent(ctx, L, M, p, sg, big);
  const bw = sc.w, bh = sc.h, bx = sg.x + (sg.w - bw) / 2;
  const { u } = L;
  // するすると降りる（弾まない）→ ごく小さく揺れて落ち着く
  const k = ease.outCubic(clamp(x / drop));
  const dy = -(sg.y + bh + u * 0.12) * (1 - k);
  const ang = swing(x - drop * 0.8, 0.02 + 0.015 * M.m.swing, 3.6 / M.m.slow, 1.5);
  const pivX = bx + bw / 2, pivY = -u * 0.1;
  ctx.save();
  ctx.translate(pivX, pivY); ctx.rotate(ang); ctx.translate(-pivX, -pivY);
  ctx.translate(0, dy);
  const top = sg.y;
  // 紐（竿の両端から上の端へ、上で寄る）
  ctx.strokeStyle = M.key === 'joushitsu' ? rgba(P.ink, 0.85) : '#6B4A2B'; ctx.lineWidth = Math.max(1.5, u * 0.004);
  ctx.beginPath(); ctx.moveTo(bx + bw * 0.12, top); ctx.lineTo(pivX - bw * 0.05, -dy - u * 0.02); ctx.moveTo(bx + bw * 0.88, top); ctx.lineTo(pivX + bw * 0.05, -dy - u * 0.02); ctx.stroke();
  // 影
  ctx.fillStyle = 'rgba(20,14,8,0.16)';
  ctx.beginPath(); ctx.moveTo(bx + u * 0.008, top + u * 0.012); ctx.lineTo(bx + bw + u * 0.008, top + u * 0.012); ctx.lineTo(bx + bw + u * 0.008, top + bh + u * 0.016); ctx.lineTo(bx + u * 0.008, top + bh + u * 0.016); ctx.fill();
  // 布（裾は小さく波打つ）
  const wave = (s) => Math.sin(s * Math.PI * 3 + t * 2.6 + j) * u * 0.004 * (1 + 2 * Math.exp(-3 * x));
  ctx.beginPath(); ctx.moveTo(bx, top);
  ctx.lineTo(bx + bw, top);
  ctx.lineTo(bx + bw, top + bh + wave(1));
  for (let s = 1; s >= 0; s -= 0.1) ctx.lineTo(bx + bw * s, top + bh + wave(s));
  ctx.closePath();
  ctx.fillStyle = cloth; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = ctx.createPattern(weave(L), 'repeat'); ctx.fillRect(bx, top, bw, bh + u * 0.01);
  // ゆるい縦のひだ
  const fg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  for (let s = 0; s <= 1; s += 0.25) fg.addColorStop(s, s * 4 % 2 < 1 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)');
  ctx.fillStyle = fg; ctx.fillRect(bx, top, bw, bh + u * 0.01);
  // 裾の縫い返し
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(bx, top + bh - u * 0.012, bw, u * 0.02);
  ctx.restore();
  // 中身
  const ink = M.key === 'genki' ? { ...col, ink: P.onAccent, sub: rgba(P.onAccent, 0.85), num: P.onAccent } : col;
  sc.c.draw(bx + (bw - sc.c.w) / 2, top + u * 0.012 + (bh - u * 0.012 - sc.c.h) / 2, ink, 'center');
  if (M.key === 'joushitsu') { ctx.strokeStyle = rgba(col.num, 0.6); ctx.lineWidth = Math.max(1, u * 0.0018); const d = Math.min(bw, bh) * 0.07; ctx.strokeRect(bx + d, top + u * 0.02 + d * 0.5, bw - 2 * d, bh - u * 0.02 - 2 * d); }
  // 上の竿
  const rh = u * 0.018, g = ctx.createLinearGradient(0, top - rh / 2, 0, top + rh / 2);
  g.addColorStop(0, '#8A5E36'); g.addColorStop(0.4, '#CFA16C'); g.addColorStop(1, '#5E3E22');
  ctx.fillStyle = g; ctx.fillRect(bx - u * 0.02, top - rh / 2, bw + u * 0.04, rh);
  ctx.restore();
}
function sagariBig(ctx, L, M, I, list) {
  if (!list.length) return 0.17 * L.u;
  const hs = list.map((sg, j) => sagariContent(ctx, L, M, I.points[j], sg)).filter((c) => !c.vert).map((c) => c.c.s);
  return hs.length ? Math.min(...hs) : 0.17 * L.u;
}

export function draw(ctx, t, { w, h, input = {}, state }) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M);
  t = clamp(t, 0, TL.D);
  const P = palette(I.colors), A = assets(input, I.colors, state), L = layoutOf(w, h);
  const K = keys(A, L, I, TL);
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  const list = placeSagari(A, L, K, I, TL);
  const big = sagariBig(ctx, L, M, I, list);
  if (t < TL.tClose) {
    const cam = camAt(A, L, K, TL, t);
    photoIn(ctx, A, { x: 0, y: 0, w, h }, cam, P, 0);
    if (t < TL.T_IN + 0.05) drawNoren(ctx, L, P, M, I, TL, t);
    list.forEach((sg, j) => drawSagari(ctx, L, P, M, I, sg, j, t, TL.signs[j], big, TL.drop));
    if (input._debug) {
      ctx.lineWidth = 4;
      [[I.door, '#ff0000'], ...I.details.map((d) => [d, '#0066ff']), ...I.avoid.map((d) => [d, '#ff9900'])].forEach(([r, c]) => { const q = rectOnScreen(A, cam, r); ctx.strokeStyle = c; ctx.strokeRect(q.x, q.y, q.w, q.h); });
    }
  } else {
    const from = camRect(A, camAt(A, L, K, TL, TL.tClose - 1e-4));
    closeShop(ctx, {
      A, L, P, I, lt: t - TL.tClose, from,
      overPhoto: list.length ? (c, pop = 1) => list.forEach((sg, j) => {
        const cx = sg.x + sg.w / 2, cy = sg.y + sg.h / 2;
        c.save(); c.translate(cx, cy); c.scale(pop, pop); c.translate(-cx, -cy);
        drawSagari(c, L, P, M, I, sg, j, TL.tClose - 1e-4, TL.signs[j], big, TL.drop);
        c.restore();
      }) : null,
    });
  }
}
export function report(input, w, h, iw, ih) {
  const I = normShop(input), M = moodOf(I), TL = timeline(I, M), L = layoutOf(w, h), A = { iw, ih }, K = keys(A, L, I, TL);
  return placeSagari(A, L, K, I, TL).map((s, j) => ({ point: I.points[j].value, x: Math.round(s.x), y: Math.round(s.y), w: Math.round(s.w), hit: Math.round(s.hit), t: +TL.signs[j].toFixed(2) }));
}

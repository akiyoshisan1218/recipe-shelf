// notice の決め技「pop（大きな文字が弾む）」。セール・求人・期間ものなど、勢いで見せたい告知向け（元気）。
// 本人の型「高密度MG」（黄色い地で大きな文字が弾み、1秒に1つ何か起きる）の動きを借りる。
//  0秒〜   accent の色面いっぱいに、冒頭の一言（hook）が1字ずつ上から弾んで入る（入りの間は画面からはみ出す大きさ、止まると上10%〜下12%の内側）。
//          奥では同じ言葉がとても大きく薄く流れる
//  次の拍  チラシが上からドンと落ちてきて、字を左右へ押しのける（字は回りながら飛んで落ちる）。紙はつぶれて戻り、画面が3コマ揺れる
//  次      要点ごとに: チラシの該当の場所（focus）へ速く寄る（ピントの枠が閉じる）→ 色面が斜めに差し込み、要点が1字ずつ弾んで入る
//          → 色面が抜けると全体のチラシに戻っていて、次の場所へ寄る。色面の色と差し込む向きは要点ごとに変える
//  次      最後の色面が抜けると地は bg の色。チラシが落ちて置かれ、少し見せる
//  最後    締め（lib/closing.js の drawSheetClosing）へ
// 同時に大きく動かすのは1つ。読む時間（字が止まってから）を必ず取る。雰囲気で弾みの大きさ・速さが変わる。
import { drawSheetClosing, closeCues } from '../closing.js';
import { textOn, subOn, contrast, bestWrap } from '../kit.js';
import { isPriceRow, shade } from '../parts.js';
import { moodOf } from '../mood.js';
import {
  clamp, lerp, prog, ease, rng, rgba, roundRect, wrapJa, textUnits, fitCam, focusCam, mixCam, camRect, camT, camPt, wholeCam, drawFlat,
  setF, wOf, valueLines, RICH, hitShake, wob, BW, hexMix, charLayout, drawChars, hookLines,
} from './notice_common.js';

const MAXCH = 14;

// ---------- 時刻表 ----------
function times(I, TL, M) {
  const sl = Math.min(1.2, M.m.slow);
  const rows = I.points.map((p, i) => ({ ...p, idx: i, rich: RICH(p), price: isPriceRow(p) }));
  const n = rows.length;
  const intro = I.hookOn ? I.hook : I.title || '';
  const tC = TL.tClose;
  const tEnd0 = tC - 1.45;                       // 最後の色面が抜けて、チラシが置かれる（目安）
  const nch = [...intro.replace(/\s/g, '')].length;
  const tDrop = intro ? clamp(0.32 + nch * 0.055 + 0.45, 1.0, 1.55) * sl : 0.12; // チラシが落ち始める
  const tLand = tDrop + 0.26 * sl;
  const p0 = tLand + 0.5;
  // 要点が無いときは: 主役の絵へ寄って、題名（hook と別なら）を色面で
  const items = n ? rows : I.hookOn && I.titleOn ? [{ label: '', value: I.title, idx: -1, rich: false }] : [];
  const ni = Math.max(1, items.length);
  const cl = clamp((tEnd0 - p0) / ni, 1.25, 3.1);
  const tEnd = Math.min(tC - 0.9, p0 + ni * cl);
  const cyc = Array.from({ length: ni }, (_, i) => {
    const a = p0 + i * cl;
    const whip = 0.26 * sl, look = Math.max(0.42, cl * 0.24);
    const cardIn = a + whip + look;
    const out = a + cl - 0.16;                   // 色面が抜け始める
    return { a, whip, look, cardIn, out, item: items[i] || null };
  });
  // 要点も題名も無いとき: 主役の絵へ寄って1.2秒見せ、全体へ戻る（色面は出さない）
  if (!items.length) cyc[0].cardIn = cyc[0].out = cyc[0].a + cyc[0].whip + 1.2;
  // 最後の全体も色面の地のまま。地の色（bg）の面が斜めに差し込むのは締めの直前 tWipe〜 の0.32秒だけ
  return { rows, n, items, intro, tC, tEnd, tDrop, tLand, p0, cl, cyc, finalLand: tEnd + 0.3 * sl, tWipe: tC - 0.4 };
}
export function cues(I, TL) {
  const M = moodOf(I), T = times(I, TL, M);
  const c = [];
  if (T.intro) {
    const n = [...T.intro.replace(/\s/g, '')].length;
    // 字が入る音は間引く（3字に1つ・最大6）
    for (let i = 0; i < n; i += Math.max(1, Math.ceil(n / 6))) c.push({ t: 0.02 + i * 0.055 + 0.12, k: 'pop' });
    c.push({ t: T.tDrop - 0.02, k: 'whoosh' });
  }
  c.push({ t: T.tLand, k: 'thud' });
  if (T.intro) c.push({ t: T.tLand + 0.02, k: 'swish' });
  T.cyc.forEach((y) => {
    c.push({ t: y.a, k: 'whoosh' }, { t: y.a + y.whip + 0.08, k: 'snap' });
    if (y.item) {
      c.push({ t: y.cardIn, k: 'cloth' });
      const ch = [...String(y.item.value).replace(/\s/g, '')].length;
      for (let i = 0; i < Math.min(3, ch); i++) c.push({ t: y.cardIn + 0.12 + i * Math.max(0.1, (ch * 0.04) / 3), k: 'pop' });
      c.push({ t: y.out, k: 'swish' });
    }
  });
  c.push({ t: T.finalLand, k: 'flop' }, { t: T.tWipe, k: 'swish' });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(I, TL) {
  const M = moodOf(I), T = times(I, TL, M);
  const out = [{ t: 0.0, why: '0コマ目' }, { t: 0.2, why: '字が弾んで入る途中' }];
  if (T.intro) out.push({ t: T.tDrop - 0.05, why: 'hook が全部止まった所' });
  out.push({ t: T.tLand + 0.03, why: 'チラシが落ちて字を押しのける' }, { t: T.tLand + 0.4, why: 'チラシ全体' });
  T.cyc.forEach((y, i) => {
    out.push({ t: y.cardIn - 0.05, why: `寄り${i + 1}（枠が閉じた所）` });
    if (y.item) out.push({ t: y.cardIn + 0.1, why: `色面${i + 1}・字が入る途中` }, { t: y.out - 0.05, why: `色面${i + 1}・字が止まった所` });
  });
  out.push({ t: T.finalLand + 0.3, why: '最後のチラシ全体' }, { t: TL.tClose - 1 / 30, why: '締めの1コマ前' }, { t: TL.tClose, why: '締めの頭' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +Math.min(TL.D - 0.05, Math.max(0, o.t)).toFixed(3) }));
}

// ---------- 色 ----------
function colors(M, P) {
  const ground = P.accent;
  // 色面の並び（要点ごとに変える）: ink の面 → bg の面 → accent を少し濃くした面
  const cards = [P.ink, P.bg, shade(P.accent, -0.08)].map((bg) => {
    const hex = bg.startsWith('rgb') ? '#' + bg.match(/\d+/g).map((v) => (+v).toString(16).padStart(2, '0')).join('') : bg;
    const ink = textOn(hex, P.ink);
    const hot = P.hot || P.accent; // 数字はチラシの差し色（値段の赤など）
    const num = contrast(hot, hex) >= 3 ? hot : ink;
    return { bg: hex, ink, num, sub: subOn(hex, ink, 0.75) };
  });
  return { ground, onGround: textOn(ground, P.ink), ghost: hexMix(ground, textOn(ground, P.ink), 0.07), cards };
}

// ---------- 大きな字の組み ----------
import { splitValue } from '../parts.js';
const splitTwo = (v) => { const r = splitValue(v, Math.ceil(textUnits(v) * 0.55)); return r.length === 2 ? r : null; };
const cache = new Map();
function bigLayout(ctx, text, M, box, maxS, u, rich, item = false) {
  const key = JSON.stringify([text, box, maxS, M.key, rich, item, typeof document !== 'undefined' && document.fonts ? document.fonts.status : '']);
  if (cache.has(key)) return cache.get(key);
  const H = M.head;
  // 一番大きく組める折り返し（入力の改行どおり／14字まで）
  const fitS = (lines) => {
    let s = maxS;
    for (let it = 0; it < 4; it++) {
      const ws = lines.map((l) => charLayout(ctx, l, M, s, rich, u, H).w);
      s = Math.min(s, s * (box.w / Math.max(...ws, 1)), box.h / (lines.length * 1.12));
    }
    return s;
  };
  // hook は一番大きく組める折り返し。要点は入力の改行どおりか、1行／意味の切れ目で2行のうち大きい方（語の途中で切らない）
  let lines = item ? valueLines(text) : hookLines(ctx, text, box.w, box.h, maxS, H, 1.12).lines;
  if (item && lines.length === 1 && textUnits(lines[0]) > 5) {
    const two = splitTwo(lines[0]);
    if (two && fitS(two) > fitS(lines) * 1.15) lines = two;
  }
  const s = fitS(lines);
  const L = lines.map((l) => charLayout(ctx, l, M, s, rich, u, H));
  const out = { lines, s, L, h: lines.length * s * 1.12 };
  if (cache.size > 60) cache.clear();
  cache.set(key, out);
  return out;
}
// 1字ずつ弾んで入る（上から落ちて、つぶれて戻る）。at: 入り始め、gap: 字の間隔
function bounceFx(M, t, at, gap, idx, amp) {
  const x = t - (at + idx * gap);
  if (x < 0) return null;
  const sl = Math.min(1.2, M.m.slow);
  const d = 0.28 * sl;
  const p = clamp(x / d);
  const fall = M.key === 'joushitsu' ? ease.outCubic(p) : ease.outBack(p, 1.2 + M.m.over * 0.5);
  const xs = Math.max(0, x - d * 0.55);
  const sq = M.key === 'joushitsu' ? 0 : M.m.squash * 2.2 * Math.exp(-11 * xs) * Math.sin(24 * xs) * (x > d * 0.55 ? 1 : 0);
  return { dy: -(1 - fall) * amp, s: 1 + sq, r: (1 - ease.outCubic(p)) * 0.25 * (idx % 2 ? 1 : -1) * M.m.swing * 0.5, a: clamp(x / 0.05) };
}

// ---------- チラシの置き方 ----------
function sheetAt(A, I, T, M, t, w, h, u) {
  const W = wholeCam(A, w, h, u);
  const cap = (3.1 * w) / 1080;
  const fc = (r) => focusCam(A, r, w / 2, 0.47 * h, 0.86 * w, 0.42 * h, cap, 0);
  // 落ちてくる
  if (t < T.tLand) {
    const k = clamp((t - T.tDrop) / (T.tLand - T.tDrop));
    const e = k * k; // 重さで速くなる
    return { cam: { ...W, ay: lerp(-W.s * A.ih * 0.6, W.ay, e), r: lerp(-0.12, 0, e) }, vis: t >= T.tDrop, lift: 1 - e, blur: 0.5 * (1 - e) };
  }
  const land = (at) => { const x = t - at; return x >= 0 && x < 0.6 ? M.m.squash * 0.9 * Math.exp(-12 * x) * Math.cos(25 * x) : 0; };
  let cam = { ...W, s: W.s * (1 + 0.02 * (t - T.tLand)) }, blur = 0, sq = land(T.tLand), lift = 0;
  for (const y of T.cyc) {
    if (t < y.a) break;
    const r = y.item && y.item.idx >= 0 ? I.focus[y.item.idx] : I.start;
    const F = fc(r);
    const k = M.key === 'joushitsu' ? ease.inOut(prog(t, y.a, y.whip)) : ease.outBack(prog(t, y.a, y.whip), 1.25);
    const from = { ...W, s: W.s * 1.01 };
    cam = mixCam(from, { ...F, s: F.s * (1 + 0.05 * prog(t, y.a + y.whip, y.look + 1)) }, k, 0.12);
    blur = (1 - prog(t, y.a, y.whip)) * (t > y.a ? 0.8 : 0);
    sq = 0;
    // 色面が抜けるときは、全体のチラシに戻っている
    if (t >= y.out + 0.02) { cam = { ...W, s: W.s * (1 + 0.03 * prog(t, y.out, 1)) }; blur = 0; }
  }
  // 最後: 色面が抜けたあと、チラシが少し上から落ちて置かれる
  if (t >= T.tEnd) {
    const k = clamp((t - T.tEnd) / (T.finalLand - T.tEnd));
    const e = k * k;
    cam = { ...W, ay: lerp(W.ay - 0.05 * h, W.ay, e), r: lerp(0.02, 0, e) };
    lift = 1 - e; sq = land(T.finalLand);
    if (t > T.finalLand) cam = { ...W, s: W.s * (1 + 0.012 * (t - T.finalLand)) };
    blur = 0;
  }
  return { cam, vis: true, lift, blur, sq };
}

// ---------- 描く ----------
function drawGhost(ctx, Cc, M, text, t, w, h, u) {
  // 奥で同じ言葉がとても大きく薄く流れる（飾りの字。読ませる字ではない）
  const one = text.replace(/\n/g, ' ');
  if (!one) return;
  const s = 0.42 * h;
  setF(ctx, s, M.head);
  const tw = ctx.measureText(one + '　').width;
  ctx.save();
  ctx.fillStyle = Cc.ghost; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const x = -((t * 0.18 * w) % tw);
  ctx.translate(0, 0.62 * h); ctx.rotate(-0.08);
  for (let k = -1; k < 3; k++) ctx.fillText(one + '　', x + k * tw, 0);
  ctx.restore();
}
function drawIntro(ctx, Cc, M, T, t, w, h, u, G) {
  if (!T.intro || t > T.tLand + 0.9) return;
  const B = G.intro;
  const sl = Math.min(1.2, M.m.slow);
  // 入りの間は大きく（画面からはみ出す）、止まると箱の中
  const grow = 1 + 0.32 * (1 - ease.outCubic(clamp(t / (0.55 * sl))));
  const cx = w / 2, cy = G.introBox.y + G.introBox.h / 2;
  // 押しのけ: チラシが当たった所から外へ（回りながら飛んで落ちる）
  const px = t - T.tLand;
  let gi = 0;
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(grow, grow); ctx.translate(-cx, -cy);
  const y0 = cy - B.h / 2;
  B.L.forEach((lay, j) => {
    const base = y0 + B.s * 0.9 + j * B.s * 1.12;
    const x0 = cx - lay.w / 2;
    drawChars(ctx, lay, x0, base, Cc.onGround, (i, c) => {
      const f = bounceFx(M, t, 0.02, 0.055, gi++, h * 0.35);
      if (!f) return null;
      if (px > 0) {
        const r = rng(31 + gi * 7);
        const dir = x0 + c.x + c.w / 2 < cx ? -1 : 1;
        const vx = dir * (0.9 + r() * 0.8) * w, vy = -(0.4 + r() * 0.6) * h;
        f.dx = vx * px; f.dy += vy * px + 2.6 * h * px * px; f.r += dir * (3 + r() * 4) * px;
      }
      return f;
    });
  });
  ctx.restore();
}
function cardPath(ctx, dir, k, w, h) {
  // 斜めの色面が差し込む（dir: 0=左から 1=下から 2=右から）。k=0〜1
  const sl = 0.18;
  ctx.beginPath();
  if (dir === 0) { const x = lerp(-w * (1 + sl), 0, k); ctx.moveTo(x - 10, -10); ctx.lineTo(x + w * (1 + sl) + 10, -10); ctx.lineTo(x + w + 10, h + 10); ctx.lineTo(x - 10, h + 10); }
  else if (dir === 2) { const x = lerp(w * (1 + sl), 0, k); ctx.moveTo(x - w * sl - 10, -10); ctx.lineTo(x + w + 10, -10); ctx.lineTo(x + w + 10, h + 10); ctx.lineTo(x - 10, h + 10); }
  else { const y = lerp(h * 1.25, 0, k); ctx.moveTo(-10, y + h * 0.12 * (1 - k) - 10); ctx.lineTo(w + 10, y - 10); ctx.lineTo(w + 10, h + 10 + y); ctx.lineTo(-10, h + 10 + y); }
  ctx.closePath();
}
function drawCard(ctx, Cc, M, T, y, i, t, w, h, u, G) {
  if (!y.item || t < y.cardIn) return;
  const sl = Math.min(1.2, M.m.slow);
  const dir = i % 3, C = Cc.cards[i % 3];
  const kin = M.key === 'joushitsu' ? ease.inOut(prog(t, y.cardIn, 0.2 * sl)) : ease.outCubic(prog(t, y.cardIn, 0.16 * sl));
  const kout = ease.inExpo(prog(t, y.out, 0.16));
  if (kout >= 1) return;
  ctx.save();
  // 抜けるときは差し込んだ向きの先へ
  if (kout > 0) { if (dir === 1) ctx.translate(0, -kout * h * 1.2); else ctx.translate((dir === 0 ? 1 : -1) * kout * w * 1.25, 0); }
  cardPath(ctx, dir, kin, w, h);
  ctx.save(); ctx.shadowColor = 'rgba(20,14,8,0.25)'; ctx.shadowBlur = u * 0.04; ctx.fillStyle = C.bg; ctx.fill(); ctx.restore();
  ctx.clip();
  const it = y.item;
  // 奥で同じ言葉が大きく薄く流れる（向きは差し込みと逆）
  ctx.save();
  setF(ctx, 0.36 * h, M.head); ctx.fillStyle = hexMix(C.bg, C.ink, 0.06); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const gt = String(it.value).split(String.fromCharCode(10)).join(' ') + '　', gw = ctx.measureText(gt).width;
  const gx = (dir === 2 ? 1 : -1) * (((t - y.cardIn) * 0.22 * w) % gw);
  ctx.translate(0, 0.7 * h); ctx.rotate(0.07);
  for (let q = -2; q < 3; q++) ctx.fillText(gt, gx + q * gw, 0);
  ctx.restore();
  const B = G.items[i];
  const at = y.cardIn + 0.1;
  // 見出しは小さな札で先に
  let top = G.itemBox.y + (G.itemBox.h - B.h - (it.label ? B.ls * 1.9 : 0)) / 2;
  const cx = w / 2;
  if (it.label) {
    const ls = B.ls, lw = wOf(ctx, [it.label], M.body, ls) + ls * 1.2;
    const k = ease.outBack(prog(t, at - 0.06, 0.22), 2);
    ctx.save(); ctx.translate(cx, top + ls * 0.7); ctx.scale(k, k);
    ctx.fillStyle = C.num === C.ink ? rgba(C.ink, 0.15) : C.num; roundRect(ctx, -lw / 2, -ls * 0.75, lw, ls * 1.5, ls * (M.key === 'genki' ? 0.2 : 0.75)); ctx.fill();
    setF(ctx, ls, M.body); ctx.fillStyle = C.num === C.ink ? C.ink : textOn(C.num, C.ink); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(it.label, 0, ls * 0.36);
    ctx.restore();
    top += ls * 1.9;
  }
  // 字は1字ずつ弾んで入り、止まってからもゆっくり大きくなる（読む時間）
  const breathe = 1 + 0.045 * prog(t, at + 0.5, 1.8);
  ctx.save();
  const cy = top + B.h / 2;
  ctx.translate(cx, cy); ctx.scale(breathe, breathe); ctx.translate(-cx, -cy);
  let gi = 0;
  const nch = B.L.reduce((a, l) => a + l.chars.length, 0);
  const gap = clamp(0.5 / nch, 0.025, 0.06);
  B.L.forEach((lay, j) => {
    const base = top + B.s * 0.9 + j * B.s * 1.12;
    drawChars(ctx, lay, cx - lay.w / 2, base, C.ink, (k2, c) => {
      const f = bounceFx(M, t, at, gap, gi++, h * 0.18);
      if (f && it.rich && /[0-9]/.test(c.ch)) f.color = C.num;
      return f;
    });
  });
  ctx.restore();
  ctx.restore();
}
// 寄りの止まり: ピントの枠が外から閉じる（二重線）
function drawBrackets(ctx, A, I, T, M, cam, t, u, P) {
  for (const y of T.cyc) {
    if (t < y.a + y.whip * 0.6 || t >= y.cardIn) continue;
    const r = y.item && y.item.idx >= 0 ? I.focus[y.item.idx] : I.start;
    const k = ease.outExpo(prog(t, y.a + y.whip * 0.6, 0.22));
    ctx.save(); camT(ctx, A, cam);
    const px = 1 / cam.s, g = lerp(1.4, 1, k), pad = u * 0.02 * px;
    const cx = (r.x + r.w / 2) * A.iw, cy = (r.y + r.h / 2) * A.ih;
    const hw = (r.w * A.iw) / 2 * g + pad, hh = (r.h * A.ih) / 2 * g + pad, len = Math.min(hw, hh) * 0.55;
    ctx.globalAlpha = k;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [lw, col] of [[u * 0.017 * px, P.ink], [u * 0.007 * px, '#FFFFFF']]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = cx + sx * hw, yy = cy + sy * hh;
        ctx.beginPath(); ctx.moveTo(x - sx * len, yy); ctx.lineTo(x, yy); ctx.lineTo(x, yy - sy * len); ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function geo(ctx, w, h, A, I, M, T) {
  const u = Math.min(w, h);
  const introBox = { x: 0.06 * w, y: 0.13 * h, w: 0.88 * w, h: 0.72 * h };
  const itemBox = { x: 0.07 * w, y: 0.14 * h, w: 0.86 * w, h: 0.7 * h };
  const G = { introBox, itemBox };
  if (T.intro) G.intro = bigLayout(ctx, T.intro, M, introBox, 0.34 * u, u, false);
  G.items = T.cyc.map((y) => {
    if (!y.item) return null;
    const ls = y.item.label ? Math.min(0.06 * u, 0.05 * h) : 0;
    const box = { ...itemBox, h: itemBox.h - (ls ? ls * 1.9 : 0) };
    const B = bigLayout(ctx, y.item.value, M, box, 0.24 * u, u, !!y.item.rich, true);
    return { ...B, ls };
  });
  return G;
}

export function draw(ctx, t, { w, h, I, M, TL, P, A }) {
  const u = Math.min(w, h);
  const T = times(I, TL, M);
  if (t >= TL.tClose) return drawSheetClosing(ctx, { A, L: { w, h }, P, I, lt: t - TL.tClose, style: 'pop', from: camRect(A, sheetAt(A, I, T, M, TL.tClose - 1e-4, w, h, u).cam) });
  const G = geo(ctx, w, h, A, I, M, T);
  const Cc = colors(M, P);
  // 地: 最後の色面が抜けるまでは accent、抜けたら bg
  const lastOut = T.cyc[T.cyc.length - 1];
  const kw = ease.inOut(prog(t, T.tWipe, 0.32));
  const bgNow = kw >= 1;
  ctx.fillStyle = bgNow ? P.bg : Cc.ground; ctx.fillRect(0, 0, w, h);
  const [sx0, sy0] = hitShake(u, M, t, T.tLand, 1.3);
  const [sx1, sy1] = hitShake(u, M, t, T.finalLand, 0.6);
  ctx.save();
  ctx.translate(sx0 + sx1, sy0 + sy1);
  if (!bgNow) drawGhost(ctx, Cc, M, T.intro || I.title || '', t, w, h, u);
  if (kw > 0 && !bgNow) { cardPath(ctx, 0, kw, w, h); ctx.fillStyle = P.bg; ctx.fill(); }
  const S = sheetAt(A, I, T, M, t, w, h, u);
  if (S.vis) {
    drawFlat(ctx, A, S.cam, u, { lift: S.lift, blur: S.blur, sq: S.sq });
    drawBrackets(ctx, A, I, T, M, S.cam, t, u, P);
  }
  drawIntro(ctx, Cc, M, T, t, w, h, u, G);
  T.cyc.forEach((y, i) => drawCard(ctx, Cc, M, T, y, i, t, w, h, u, G));
  ctx.restore();
}

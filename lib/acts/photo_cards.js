// 決め技 cards（カードを並べる）。product と shop の両方で使う（product は TL を渡す・shop は渡さない、で見分ける）。
// 画面を角丸のカードの格子に分ける。写真のカード（1枚の写真から切り出した 全体／見せ場）と、色面に文字を1つずつ大きく組んだカードが混ざる。
//  0秒〜   配る: カードが下から0.1秒おきにパタパタと配られて 2×3 の格子になる（0コマ目で1枚目は飛んでいる途中）。着いた瞬間に小さく弾む
//  次      広がる: 全体のカードが上の大きな席へ広がり、hook と題名のカードは1束に重なって文字の札になる。残りの写真は下の列へ詰まる
//  次      見せ場: 下の列の写真が大きな席へ滑って入れ替わる（カットで替えない）。入れ替わるたびに文字の札が1枚めくれて次の要点になる。
//          全体の写真の小さいカードには、今大きく出ている見せ場の場所に細い枠が出る（同じ写真の拡大だと分かる）
//  締め    カードが並び直してポスターの格子になる（共通の締め lib/closing.js は使わない）: 主役の全体（product は切れない。shop は入口を残して写真でカードを覆う）／題名（上に冒頭の一言を小さく）／
//          一番大事な要点（accent の色面・とても大きく）／見せ場の小さな写真／残りの要点と店の名前。入り切ったら写真の中だけゆっくり寄り、値段のカードに光が1回走る
// 雰囲気: yasashii 生成りの地・角丸大・丸ゴ・柔らかく弾む／genki 濃い地・カードを少し傾ける・極太・速く強く弾む／joushitsu 生成りの地・角丸小・すき間広め・明朝・滑って静かに着く・細い罫線
// draw は t だけで絵が決まる（事件の列を t まで再生して席を決める）。乱数は rng(seed)。w,h は決め打ちしない。最上位で document に触らない。
import { clamp, lerp, prog, ease, rgba, rng, textUnits, wrapJa, textOn, subOn, contrast, hexRgb } from '../kit.js';
import { moodOf, faceFor } from '../mood.js';
import { setF, wOf, fill, tagBlock, shade, isPriceRow } from '../parts.js';
import { niceWrap } from '../closing.js';
import { assets, palette, camTransform, overlap, makeCanvas } from '../photo.js';
import { normInputP } from './product_common.js';
import { normShop, baseTimes, tagFit } from './shop_common.js';

const CAP_PX = 2.5; // 元画像の1pxが画面（幅1080のとき）で何pxまで
const MAXCH = 14;

// ---------- 雰囲気ごとのカードの性格 ----------
const MP = {
  yasashii: { rad: 0.05, gap: 0.026, tilt: 0, rot0: 0.16, fly: 0.36, stag: 0.105, over: 1.25, bounce: 0.035, mv: 0.5 },
  genki: { rad: 0.02, gap: 0.024, tilt: 0.022, rot0: 0.32, fly: 0.26, stag: 0.085, over: 2.3, bounce: 0.075, mv: 0.4 },
  joushitsu: { rad: 0.008, gap: 0.04, tilt: 0, rot0: 0, fly: 0.5, stag: 0.12, over: 0, bounce: 0, mv: 0.66, rule: true },
};

const mixHex = (a, b, k) => {
  const A = hexRgb(a), B = hexRgb(b);
  return '#' + A.map((v, i) => Math.round(lerp(v, B[i], k)).toString(16).padStart(2, '0')).join('');
};
const toHex = (c) => { if (c[0] === '#') return c; const m = c.match(/\d+/g) || [0, 0, 0]; return '#' + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join(''); };

// ---------- 入力を共通の形に ----------
const iou = (a, b) => { const o = overlap(a, b); return o / (a.w * a.h + b.w * b.h - o); };
const within = (a, b) => overlap(a, b) / Math.min(a.w * a.h, b.w * b.h);
function genCrops(S) {
  return [
    // 主役の四隅寄りの4分の1（全体と別の絵に見える大きさ）
    { x: S.x + S.w * 0.05, y: S.y + S.h * 0.05, w: S.w * 0.48, h: S.h * 0.48 },
    { x: S.x + S.w * 0.47, y: S.y + S.h * 0.47, w: S.w * 0.48, h: S.h * 0.48 },
    { x: S.x + S.w * 0.47, y: S.y + S.h * 0.05, w: S.w * 0.48, h: S.h * 0.48 },
    { x: S.x + S.w * 0.05, y: S.y + S.h * 0.47, w: S.w * 0.48, h: S.h * 0.48 },
  ];
}
function norm(input, TL) {
  const shop = !TL;
  const I = shop ? normShop(input) : normInputP(input);
  const D = shop ? baseTimes(I).D : TL.D;
  const Tc = shop ? baseTimes(I).tClose : TL.tClose;
  // shop の全体は入口（door）を残せば写真でカードを覆ってよい（ぼかした帯を出さない）
  const regs = [{ r: I.subject, kind: 'whole', ...(shop ? { keep: I.door } : {}) }];
  // product で details が入力に無いときは、normInputP が足す大きめの切り出しを使わず、下の締まった切り出しにする
  const given = (input.details || []).filter((r) => r && typeof r === 'object').length > 0;
  const cands = shop ? [...I.details.map((r) => ({ r, kind: 'detail' })), { r: I.door, kind: 'door' }] : given ? I.details.map((r) => ({ r, kind: 'detail' })) : [];
  const ok = (r) => r.w > 0.03 && r.h > 0.03 && regs.every((g) => iou(g.r, r) < 0.5 && !(g.kind !== 'whole' && within(g.r, r) > 0.75));
  for (const c of cands) if (regs.length < 4 && ok(c.r)) regs.push(c);
  for (const r of genCrops(I.subject)) if (regs.length < 4 && ok(r)) regs.push({ r, kind: 'gen' });
  // それでも4枚に届かない（大きい details が主役を覆っている等）ときは、重なりの条件を緩めて埋める（まったく同じ所だけは出さない）
  for (const r of [...genCrops(I.subject), ...genCrops({ x: I.subject.x + I.subject.w * 0.2, y: I.subject.y + I.subject.h * 0.2, w: I.subject.w * 0.6, h: I.subject.h * 0.6 })]) {
    if (regs.length >= 4) break;
    if (regs.every((g) => iou(g.r, r) < 0.85)) regs.push({ r, kind: 'gen' });
  }
  const photos = regs.map((g, i) => ({ id: 'ph' + i, ...g }));
  // 文字の項目
  const items = [];
  if (I.hook) items.push({ id: 'hook', kind: 'hook', text: I.hook });
  if (I.title) items.push({ id: 'title', kind: 'title', text: I.title });
  I.points.forEach((p, k) => items.push({ id: 'p' + k, kind: 'point', p, price: isPriceRow(p) }));
  if (I.name) items.push({ id: 'name', kind: 'name', text: I.name });
  if (I.cta) items.push({ id: 'cta', kind: 'title', text: I.cta });
  const by = Object.fromEntries(items.map((x) => [x.id, x]));
  const gridT = ['hook', 'title', 'p0', 'name', 'p1'].filter((k) => by[k]).slice(0, 2);
  const deck = gridT.length ? gridT[gridT.length - 1] : null;
  const faces = deck ? [deck, ...['title', 'p0', 'p1', 'p2', 'name', 'cta'].filter((k) => by[k] && k !== deck && !gridT.includes(k))] : [];
  // 締めのまとまり（composite）
  const comp = {};
  if (by.title || by.hook) comp.title = ['hook', 'title'].filter((k) => by[k]);
  if (by.p0) comp.main = ['p0'];
  const rest = ['p1', 'p2', 'name', 'cta'].filter((k) => by[k]);
  if (rest.length) comp.rest = rest;
  const compOf = (k) => (k === 'hook' || k === 'title' ? 'title' : k === 'p0' ? 'main' : 'rest');
  // めくりの順（尽きたら頭に戻る。冒頭の一言も回す）
  // 束の下に重なったカード（格子の1枚目の文字）も回す（hook が空なら題名など）
  const under = gridT.length === 2 ? gridT[0] : null;
  const cycle = faces.length && under && !faces.includes(under) ? [...faces, under] : faces;
  return { I, shop, D, Tc, photos, items, by, gridT, deck, faces: cycle, comp, compOf };
}

// ---------- 時刻表 ----------
function times(N, M) {
  const C = MP[M.key], sl = M.m.slow;
  const nG = N.photos.length + N.gridT.length;
  const land = (k) => 0.2 + k * C.stag;
  const lastLand = land(nG - 1);
  const tE = Math.max(lastLand + 0.5, 1.3);
  const eLen = C.mv;
  const t0s = tE + eLen + 0.7;
  const swapLen = C.mv * 0.95, flipLen = 0.36 * sl;
  const A = Math.max(0.6, N.Tc - 0.45 - t0s);
  const nThumb = N.photos.length - 1;
  let E = clamp(Math.round(A / 1.45), 1, 6);
  if (nThumb < 1) E = 0;
  const sp = E ? A / E : 0;
  const order = [];
  for (let k = 0; k < E; k++) order.push(N.photos[(k + 1) % N.photos.length].id);
  const events = order.map((id, k) => ({ t: t0s + k * sp, inId: id, flipTo: N.faces.length > 1 ? (k + 1) % N.faces.length : -1 }));
  // 締め
  const Tc = N.Tc;
  const mv = C.mv * 1.1;
  const nNew = Object.keys(N.comp).length - (N.deck ? 1 : 0);
  const c1 = Tc + 0.35;
  const newLand = (j) => c1 + C.fly * 0.9 + j * 0.22;
  const cLand = Math.max(Tc + mv + 0.3, nNew > 0 ? newLand(nNew - 1) + 0.25 : 0);
  return { land, lastLand, tE, eLen, t0s, swapLen, flipLen, events, Tc, D: N.D, mv, c1, newLand, cLand, sheen: cLand + 0.1 };
}

// ---------- 割り付け ----------
function frame(w, h, M) {
  const u = Math.min(w, h), C = MP[M.key];
  const g = C.gap * w;
  const G = { x: 0.055 * w, y: 0.105 * h, w: 0.89 * w, h: 0.765 * h };
  return { w, h, u, g, G, port: G.h > G.w * 1.2, cap: (CAP_PX * w) / 1080, rad: C.rad * u };
}
const R = (x, y, w, h) => ({ x, y, w, h });
function gridRects(N, L) {
  const { G, g } = L;
  const ph = N.photos.map((p) => p.id), tx = N.gridT.map((k) => 'tx:' + k);
  const n = ph.length + tx.length;
  const out = {};
  const cell = (cols, rows, c, r, cs = 1, rs = 1) => {
    const cw = (G.w - (cols - 1) * g) / cols, rh = (G.h - (rows - 1) * g) / rows;
    return R(G.x + c * (cw + g), G.y + r * (rh + g), cw * cs + g * (cs - 1), rh * rs + g * (rs - 1));
  };
  let order;
  if (n >= 6) order = [tx[0], ph[0], ph[1], tx[1], ph[2], ph[3]];
  else if (n === 5) order = [ph[0], tx[0], ph[1], ph[2], ph[3]];
  else order = [ph[0], ph[1], ph[2], ph[3]].filter(Boolean);
  if (L.port) {
    if (n >= 6) order.forEach((id, i) => { out[id] = cell(2, 3, i % 2, Math.floor(i / 2)); });
    else if (n === 5) { out[order[0]] = cell(2, 3, 0, 0, 2, 1); order.slice(1).forEach((id, i) => { out[id] = cell(2, 3, i % 2, 1 + Math.floor(i / 2)); }); }
    else order.forEach((id, i) => { out[id] = cell(2, 2, i % 2, Math.floor(i / 2)); });
  } else {
    if (n >= 6) order.forEach((id, i) => { out[id] = cell(3, 2, i % 3, Math.floor(i / 3)); });
    else if (n === 5) { out[order[0]] = cell(3, 2, 0, 0, 1, 2); order.slice(1).forEach((id, i) => { out[id] = cell(3, 2, 1 + (i % 2), Math.floor(i / 2)); }); }
    else order.forEach((id, i) => { out[id] = cell(2, 2, i % 2, Math.floor(i / 2)); });
  }
  return { rects: out, order };
}
function stageSlots(N, L) {
  const { G, g } = L;
  const nT = N.photos.length - 1, hasDeck = !!N.deck;
  const S = {};
  if (L.port) {
    const bh = G.h * (hasDeck ? 0.555 : 0.68), dh = hasDeck ? G.h * 0.19 : 0;
    S.big = R(G.x, G.y, G.w, bh);
    if (hasDeck) S.deck = R(G.x, G.y + bh + g, G.w, dh);
    const ty = G.y + bh + g + (hasDeck ? dh + g : 0), th = G.y + G.h - ty;
    const tw = (G.w - (nT - 1) * g) / Math.max(1, nT);
    for (let i = 0; i < nT; i++) S['th' + i] = R(G.x + i * (tw + g), ty, tw, th);
  } else {
    const bw = G.w * 0.6;
    S.big = R(G.x, G.y, bw, G.h);
    const rx = G.x + bw + g, rw = G.w - bw - g;
    const dh = hasDeck ? G.h * 0.4 : 0;
    if (hasDeck) S.deck = R(rx, G.y, rw, dh);
    const ty = G.y + (hasDeck ? dh + g : 0), avail = G.y + G.h - ty;
    const th = (avail - (nT - 1) * g) / Math.max(1, nT);
    for (let i = 0; i < nT; i++) S['th' + i] = R(rx, ty + i * (th + g), rw, th);
  }
  return S;
}
// 締めのポスター。rows: [{h, cells:[{id, w}]}]（cell に col があれば縦に割る）。id が無いセルは詰める
function posterRects(N, L, A) {
  const { G, g } = L;
  const sub = N.I.subject;
  const a = (sub.w * A.iw) / (sub.h * A.ih);
  const hasT = !!N.comp.title, hasM = !!N.comp.main, hasR = !!N.comp.rest;
  const spare = N.photos.slice(1).map((p) => p.id);
  const P = () => spare.shift() || null;
  const out = {};
  const putRow = (y, h, cells) => {
    cells = cells.filter((c) => c.id || c.col);
    if (!cells.length) return false;
    const tot = cells.reduce((s, c) => s + c.w, 0);
    const W = G.w - (cells.length - 1) * g;
    let x = G.x;
    cells.forEach((c) => {
      const cw = (W * c.w) / tot;
      if (c.col) {
        const col = c.col.filter((q) => q.id);
        const ht = col.reduce((s, q) => s + q.h, 0), H = h - (col.length - 1) * g;
        let yy = y;
        col.forEach((q) => { const qh = (H * q.h) / ht; out[q.id] = R(x, yy, cw, qh); yy += qh + g; });
      } else out[c.id] = R(x, y, cw, h);
      x += cw + g;
    });
    return true;
  };
  const layRows = (rows) => {
    rows = rows.filter((r) => r.cells.some((c) => c.id || (c.col && c.col.some((q) => q.id))));
    const fixed = rows.filter((r) => r.fixed).reduce((s, r) => s + r.fixed, 0);
    const flex = rows.filter((r) => !r.fixed).reduce((s, r) => s + r.h, 0);
    const room = G.h - (rows.length - 1) * g - fixed;
    let y = G.y;
    rows.forEach((r) => { const hh = r.fixed || (room * r.h) / flex; putRow(y, hh, r.cells); y += hh + g; });
  };
  if (L.port) {
    if (a >= 1.0) {
      const h1 = clamp(G.w / a * 1.02, G.h * 0.34, G.h * 0.44);
      const row2 = hasT ? [{ id: 'C:title', w: 0.6 }, { id: P(), w: 0.4 }] : [{ id: P(), w: 0.5 }, { id: P(), w: 0.5 }];
      const row3 = hasM ? [{ id: 'C:main', w: 0.56 }, { id: hasR ? 'C:rest' : P(), w: 0.44 }] : hasR ? [{ id: 'C:rest', w: 0.6 }, { id: P(), w: 0.4 }] : [{ id: P(), w: 0.5 }, { id: P(), w: 0.5 }];
      layRows([{ fixed: h1, cells: [{ id: 'ph0', w: 1 }] }, { h: 0.46, cells: row2 }, { h: 0.54, cells: row3 }]);
    } else {
      const hw = 0.6;
      const h1 = clamp(((G.w - g) * hw) / a, G.h * 0.42, G.h * 0.56);
      const row1 = [{ id: 'ph0', w: hw }, { w: 1 - hw, col: [{ id: P(), h: 1 }, { id: P(), h: 1 }] }];
      const row2 = hasT ? [{ id: 'C:title', w: 1 }] : hasR ? [{ id: 'C:rest', w: 1 }] : [{ id: P(), w: 1 }];
      const row3 = hasM ? [{ id: 'C:main', w: 0.56 }, { id: hasR && hasT ? 'C:rest' : P(), w: 0.44 }] : hasR && hasT ? [{ id: 'C:rest', w: 1 }] : [];
      layRows([{ fixed: h1, cells: row1 }, { h: 0.45, cells: row2 }, { h: 0.55, cells: row3 }]);
    }
  } else {
    const lw = (G.w - g) * 0.56, rw = G.w - g - lw;
    const hh = G.h * 0.63;
    out.ph0 = R(G.x, G.y, lw, hh);
    const by = G.y + hh + g, bh = G.y + G.h - by;
    const pa = P(), pb = P();
    const bl = [pa, pb].filter(Boolean);
    bl.forEach((id, i) => { const bw = (lw - (bl.length - 1) * g) / bl.length; out[id] = R(G.x + i * (bw + g), by, bw, bh); });
    const col = [hasT && { id: 'C:title', h: 1 }, hasM && { id: 'C:main', h: 1.1 }, hasR && { id: 'C:rest', h: 0.9 }].filter(Boolean);
    while (col.length < 2) { const p = P(); if (!p) break; col.push({ id: p, h: 1 }); }
    const ht = col.reduce((s, q) => s + q.h, 0), H = G.h - (col.length - 1) * g;
    let yy = G.y;
    col.forEach((q) => { const qh = (H * q.h) / ht; out[q.id] = R(G.x + lw + g, yy, rw, qh); yy += qh + g; });
  }
  return out;
}

// ---------- 色 ----------
function scheme(M, P) {
  const kinari = mixHex(P.bg, '#F7F1E6', 0.55);
  if (M.key === 'genki') {
    const ground = toHex(shade(P.ink, -0.62));
    const A = P.accent;
    return { ground, A, B: kinari, onA: textOn(A, P.ink), onB: P.ink, shadow: 'rgba(0,0,0,0.35)', line: 'rgba(255,255,255,0.0)' };
  }
  const A = M.key === 'joushitsu' ? toHex(shade(P.accent, -0.12)) : P.accent;
  // 色面のカードは地と明暗の差が取れる色だけ（ink は地より十分濃い前提。足りなければ濃くする）
  let B = P.ink;
  if (contrast(B, kinari) < 4) B = toHex(shade(B, -0.5));
  return { ground: kinari, A, B, onA: textOn(A, P.ink), onB: textOn(B, P.ink), shadow: 'rgba(40,28,16,0.16)' };
}

// ---------- 道具 ----------
function rrect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const mixR = (a, b, k) => R(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.w, b.w, k), lerp(a.h, b.h, k));
function moveEase(M, k) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  const e = ease.inOut(k);
  if (M.key === 'joushitsu') return e;
  // 着く直前に少し行き過ぎて戻る（元気は大きめ）
  return e + MP[M.key].over * 0.022 * Math.sin(Math.PI * clamp((k - 0.5) / 0.5));
}
// 文字の折り返しと大きさ: 改行に従う → 1行 → 字種の境目で2行 → 14字の折り返し の中で一番大きく組めるもの
function fitText(ctx, text, F, maxW, maxH, maxS, gap = 1.14) {
  const s = String(text || '');
  const cands = [];
  if (s.includes('\n')) {
    cands.push(s.split('\n').flatMap((l) => (textUnits(l) > MAXCH ? wrapJa(l, MAXCH) : [l])));
    // 横に長いカードでは改行を空白にした1行も試す（言葉は変えない）
    const one = s.split('\n').map((l) => l.trim()).join(' ');
    if (textUnits(one) <= MAXCH) cands.push([one]);
  }
  else {
    if (textUnits(s) <= MAXCH) cands.push([s]);
    const nw = niceWrap(s);
    if (nw && nw.every((l) => textUnits(l) <= MAXCH)) cands.push(nw);
    cands.push(wrapJa(s, MAXCH));
  }
  let best = null;
  for (const lines of cands) {
    const size = Math.min(maxS, (maxW * 100) / wOf(ctx, lines, F), maxH / (lines.length * gap));
    if (!best || size > best.size * 1.04) best = { lines, size };
  }
  return best;
}

// ---------- 写真のカード ----------
function photoCam(A, L, rect, crop, z, kind, keep = null) {
  const cw = rect.w, ch = rect.h;
  const m = kind === 'whole' ? 0.96 : 0.86;
  const fit = Math.min(cw / (crop.w * A.iw), ch / (crop.h * A.ih)) * m;
  const cover = Math.max(cw / A.iw, ch / A.ih);
  if (keep) {
    // shop の全体: 写真で必ずカードを覆う（写真の外を出さない）。主役が収まるなら収め、収まらない分は入口が窓に残る側へ寄せて切る
    let s = Math.max(cover, Math.min(fit, L.cap / 1.1));
    s = Math.max(cover * z, Math.min(s * z, Math.max(L.cap, cover * z)));
    const iw = A.iw * s, ih = A.ih * s, vw = cw / iw, vh = ch / ih;
    const place = (c, kp0, kp1, v) => {
      let x = c;
      if (kp1 - kp0 <= v) x = clamp(x, kp1 - v / 2, kp0 + v / 2); else x = (kp0 + kp1) / 2;
      return clamp(x, v / 2, 1 - v / 2);
    };
    const cx = place(crop.x + crop.w / 2, keep.x, keep.x + keep.w, vw);
    const cy = place(crop.y + crop.h / 2, keep.y, keep.y + keep.h, vh);
    return { cx, cy, s, ax: rect.x + cw / 2, ay: rect.y + ch / 2, r: 0 };
  }
  // 主役の全体（whole）は切らない: カードと主役の縦横比が違って、写真でカードを覆うと主役がはみ出すときは、
  // 覆うのをやめて主役が収まる大きさにする（余った所は drawCard がぼかした同じ写真で埋める）
  const floor = kind === 'whole' ? Math.min(cover, fit) : cover;
  let s = Math.max(floor, Math.min(fit, L.cap / 1.1));
  s = Math.max(floor * z, Math.min(s * z, Math.max(L.cap, floor * z)));
  const iw = A.iw * s, ih = A.ih * s;
  const cx = iw < cw ? crop.x + crop.w / 2 : clamp(crop.x + crop.w / 2, cw / 2 / iw, 1 - cw / 2 / iw);
  const cy = ih < ch ? crop.y + crop.h / 2 : clamp(crop.y + crop.h / 2, ch / 2 / ih, 1 - ch / 2 / ih);
  return { cx, cy, s, ax: rect.x + cw / 2, ay: rect.y + ch / 2, r: 0 };
}
// 写真がカードを覆わないとき: ぼかした同じ写真を地に敷き、くっきりした写真は縁をぼかして重ねる（境目の線を出さない）
const featherCache = new Map();
function drawLetterboxed(ctx, A, r, cam, SC, u) {
  const iw = A.iw * cam.s, ih = A.ih * cam.s;
  const ix = cam.ax - cam.cx * iw, iy = cam.ay - cam.cy * ih;
  // 地: カードを覆う大きさの同じ写真をぼかして、地の色を薄く重ねる
  const sc = Math.max(r.w / A.iw, r.h / A.ih) * 1.08;
  const bw = A.iw * sc, bh = A.ih * sc;
  ctx.save();
  ctx.filter = `blur(${Math.max(4, u * 0.03).toFixed(1)}px)`;
  ctx.drawImage(A.img, r.x + r.w / 2 - bw / 2, r.y + r.h / 2 - bh / 2, bw, bh);
  ctx.restore();
  ctx.fillStyle = rgba(SC.ground, 0.28); ctx.fillRect(r.x, r.y, r.w, r.h);
  // くっきりした写真（縁だけぼかす）
  const W = Math.max(2, Math.ceil(r.w)), H = Math.max(2, Math.ceil(r.h));
  const key = W + 'x' + H;
  let off = featherCache.get(key);
  if (!off) { off = makeCanvas(W, H); featherCache.set(key, off); }
  const x = off.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.filter = 'none';
  x.clearRect(0, 0, W, H);
  x.drawImage(A.img, ix - r.x, iy - r.y, iw, ih);
  const f = Math.max(3, u * 0.018);
  x.globalCompositeOperation = 'destination-in';
  x.filter = `blur(${f.toFixed(1)}px)`;
  x.fillStyle = '#fff';
  // 写真の端のうちカードの内側にある辺だけをぼかす（カードの縁で切れている辺はそのまま）
  const l = ix - r.x > 0.5 ? ix - r.x + f * 1.5 : -f * 4, t = iy - r.y > 0.5 ? iy - r.y + f * 1.5 : -f * 4;
  const rr = ix + iw < r.x + r.w - 0.5 ? ix + iw - r.x - f * 1.5 : W + f * 4, bb = iy + ih < r.y + r.h - 0.5 ? iy + ih - r.y - f * 1.5 : H + f * 4;
  x.fillRect(l, t, rr - l, bb - t);
  x.filter = 'none'; x.globalCompositeOperation = 'source-over';
  ctx.drawImage(off, r.x, r.y, W, H);
}

// ---------- 文字のカードの中身 ----------
// face: { item } 1項目 か { comp: 'title'|'main'|'rest' }
function faceColor(N, face, SC) {
  const isA = face.comp ? face.comp === 'main' : face.item && (face.item === 'hook' || face.item[0] === 'p');
  return isA ? { bg: SC.A, ink: SC.onA } : { bg: SC.B, ink: SC.onB };
}
function drawFace(ctx, N, M, L, SC, rect, face) {
  const col = faceColor(N, face, SC);
  const u = L.u;
  const padX = rect.w * 0.1, padY = Math.min(rect.h * 0.12, rect.w * 0.1);
  const box = { x: rect.x + padX, y: rect.y + padY, w: rect.w - padX * 2, h: rect.h - padY * 2 };
  // 横に長い札（舞台の文字の札）は真ん中に組む（左に寄せると右が空く）
  const al = M.key === 'joushitsu' || rect.w > rect.h * 2.2 ? 'center' : 'left';
  const ax = al === 'center' ? box.x + box.w / 2 : box.x;
  const sub = subOn(col.bg, col.ink, 0.78);
  const tcol = { ink: col.ink, num: col.ink, sub };
  if (MP[M.key].rule) {
    const d = Math.min(rect.w, rect.h) * 0.045;
    ctx.strokeStyle = rgba(toHex(col.ink), 0.5); ctx.lineWidth = Math.max(1, u * 0.0018);
    ctx.strokeRect(rect.x + d, rect.y + d, rect.w - 2 * d, rect.h - 2 * d);
  }
  const big = (text, bx, maxS) => {
    let F = M.head;
    let f = fitText(ctx, text, F, bx.w, bx.h, maxS);
    const F2 = faceFor(M, f.size, u);
    if (F2 !== F) { F = F2; f = fitText(ctx, text, F, bx.w, bx.h, maxS); }
    return { ...f, F };
  };
  const drawBig = (f, y) => { ctx.fillStyle = col.ink; fill(ctx, f.lines, ax, y, f.size, 1.14, f.F, al); };
  const point = (p, bx, maxS, vAlign = 0.5) => {
    const c = isPriceRow(p) ? tagBlock(ctx, M, p, bx.w, bx.h, maxS, u) : tagFit(ctx, M, p, bx.w, bx.h, maxS, u); // 長い要点は2行に割った組みも試す
    const x = al === 'center' ? bx.x + (bx.w - c.w) / 2 : bx.x;
    c.draw(x, bx.y + (bx.h - c.h) * vAlign, tcol, al === 'center' ? 'center' : 'left');
  };
  const nameRule = (text, bx, maxS) => {
    // 店の名前は1行を優先（語の途中で折らない）。1行で小さくなりすぎるときだけ改行を許す
    const one1 = text.replace(/\n/g, ' ');
    let f = { lines: [one1], size: Math.min(maxS, (bx.w * 0.86 * 100) / wOf(ctx, [one1], M.body), bx.h * 0.5) };
    if (f.size < u * 0.034 && textUnits(one1) > MAXCH * 0.5) f = fitText(ctx, one1, M.body, bx.w * 0.86, bx.h * 0.6, maxS, 1.2);
    const lw = Math.max(1, u * 0.002);
    const tw = Math.min(bx.w, wOf(ctx, f.lines, M.body, f.size) + f.size * 1.2);
    const th = f.lines.length * f.size * 1.2;
    const y = bx.y + (bx.h - th - f.size * 1.2) / 2;
    const rx = al === 'center' ? bx.x + (bx.w - tw) / 2 : bx.x;
    ctx.fillStyle = sub;
    ctx.fillRect(rx, y, tw, lw);
    ctx.fillRect(rx, y + th + f.size * 1.0, tw, lw);
    ctx.fillStyle = col.ink;
    fill(ctx, f.lines, al === 'center' ? ax : bx.x + f.size * 0.6, y + f.size * 0.45, f.size, 1.2, M.body, al);
  };
  const one = (k, bx, maxS) => {
    const it = N.by[k];
    if (!it) return;
    if (it.kind === 'point') point(it.p, bx, maxS);
    else if (it.kind === 'name') nameRule(it.text, bx, maxS * 0.7);
    else { const f = big(it.text, bx, maxS); drawBig(f, bx.y + (bx.h - f.lines.length * f.size * 1.14) / 2); }
  };
  if (face.item) { one(face.item, box, Math.min(box.h * 0.9, u * 0.26)); return; }
  const ids = N.comp[face.comp] || [];
  if (face.comp === 'title') {
    const hasH = ids.includes('hook'), hasT = ids.includes('title');
    if (hasH && hasT) {
      const t = big(N.by.title.text, { ...box, h: box.h * 0.72 }, u * 0.16);
      const hk = big(N.by.hook.text.replace(/\n/g, ''), { ...box, h: box.h * 0.2 }, Math.min(t.size * 0.42, u * 0.05));
      const gapY = hk.size * 0.55;
      const tot = hk.lines.length * hk.size * 1.14 + gapY + t.lines.length * t.size * 1.14;
      let y = box.y + (box.h - tot) / 2;
      ctx.fillStyle = sub; fill(ctx, hk.lines, ax, y, hk.size, 1.14, hk.F, al);
      y += hk.lines.length * hk.size * 1.14 + gapY;
      drawBig(t, y);
    } else one(ids[0], box, u * 0.16);
    return;
  }
  if (face.comp === 'main') { point(N.by.p0.p, box, Math.min(box.h * 0.85, u * 0.3)); return; }
  // 残りの要点と店の名前（上から順に。店の名前は罫線つきで一番下）
  const pts = ids.filter((k) => k[0] === 'p'), tail = ids.filter((k) => k[0] !== 'p');
  const weights = [...pts.map(() => 1), ...tail.map(() => 0.8)];
  const totW = weights.reduce((s, x) => s + x, 0);
  let y = box.y;
  const gapY = box.h * 0.06;
  const H = box.h - gapY * (weights.length - 1);
  [...pts, ...tail].forEach((k, i) => {
    const hh = (H * weights[i]) / totW;
    const bx = { x: box.x, y, w: box.w, h: hh };
    const it = N.by[k];
    const solo = ids.length === 1; // 1つだけなら大きく組む
    if (it.kind === 'point') point(it.p, bx, u * (solo ? 0.15 : 0.11));
    else if (it.kind === 'name') nameRule(it.text, bx, u * (solo ? 0.1 : 0.06));
    else { const f = big(it.text, bx, u * 0.08); drawBig(f, bx.y + (bx.h - f.lines.length * f.size * 1.14) / 2); }
    y += hh + gapY;
  });
}

// ---------- 状態（t → 各カードの席・回転・めくり） ----------
function stageAt(N, T, SS, id, t, M) {
  const as = { big: N.photos[0].id };
  N.photos.slice(1).forEach((p, i) => { as['th' + i] = p.id; });
  const slotOf = (x) => Object.keys(as).find((k) => as[k] === x);
  let moving = 0;
  for (const ev of T.events) {
    if (t < ev.t) break;
    const inSlot = slotOf(ev.inId), out = as.big;
    if (t < ev.t + T.swapLen) {
      const k = moveEase(M, prog(t, ev.t, T.swapLen));
      if (id === ev.inId) return { rect: mixR(SS[inSlot], SS.big, k), z: 30, moving: 1 };
      if (id === out) return { rect: mixR(SS.big, SS[inSlot], k), z: 20, moving: 1 };
    }
    as[inSlot] = out; as.big = ev.inId;
  }
  const s = slotOf(id);
  return { rect: SS[s], z: s === 'big' ? 5 : 10, moving, slot: s, big: as.big };
}
const bigAt = (N, T, t) => { let b = N.photos[0].id; for (const ev of T.events) if (t >= ev.t + T.swapLen * 0.5) b = ev.inId; return b; };
function faceAt(N, T, t) {
  let idx = 0, flip = null;
  for (const ev of T.events) {
    if (ev.flipTo < 0) continue;
    const t0 = ev.t + T.swapLen * 0.62;
    if (t < t0) break;
    if (t < t0 + T.flipLen) { flip = { from: idx, to: ev.flipTo, k: (t - t0) / T.flipLen }; break; }
    idx = ev.flipTo;
  }
  return { idx, flip };
}

function dealState(M, rect, L, t, at, seed) {
  const C = MP[M.key];
  const r = rng(seed);
  const side = r() < 0.5 ? -1 : 1;
  const tilt = C.tilt ? (r() * 2 - 1) * C.tilt : 0;
  const k = prog(t, at - C.fly, C.fly);
  if (k <= 0) return null;
  let e;
  if (M.key === 'joushitsu') e = ease.outExpo(k);
  else e = ease.outBack(k, C.over * 0.55);
  // 下から上がって来る。ただし画面の下12%の帯には入らない（下の列のカードはほとんど上がらず、小さい所から大きくなって着く）
  const room = Math.max(0, L.h * 0.88 - (rect.y + rect.h) - L.u * 0.004);
  const dy0 = Math.min(M.key === 'joushitsu' ? L.h * 0.07 : L.h - rect.y + rect.h * 0.1, room);
  const grow = M.key === 'joushitsu' ? 1 : lerp(0.62, 1, Math.min(1, e));
  const x = t - at;
  const b = x > 0 ? C.bounce * Math.exp(-11 * x) * Math.cos(24 * x) : 0;
  return {
    rect: R(rect.x + side * L.w * 0.04 * (1 - e), rect.y + dy0 * (1 - e), rect.w, rect.h),
    rot: side * C.rot0 * (1 - Math.min(1, e)) + tilt, sx: (1 + b * 0.6) * grow, sy: (1 - b) * grow,
    alpha: M.key === 'joushitsu' ? clamp(k * 1.6) : clamp(k * 3),
  };
}

// ---------- 絵 ----------
export function draw(ctx, t, { w, h, input = {}, state }, TL) {
  const N = norm(input, TL);
  const M = moodOf(N.I);
  const T = times(N, M);
  t = clamp(t, 0, T.D);
  const P = palette(N.I.colors);
  const SC = scheme(M, P);
  const A = assets(input, N.I.colors, state);
  const L = frame(w, h, M);
  const C = MP[M.key];
  const GR = gridRects(N, L);
  const SS = stageSlots(N, L);
  const PR = posterRects(N, L, A);
  const tiltOf = (i) => (C.tilt ? (rng(900 + i * 17)() * 2 - 1) * C.tilt : 0);
  ctx.fillStyle = SC.ground; ctx.fillRect(0, 0, w, h);
  const cards = []; // { id, rect, rot, sx, sy, alpha, z, photo|face, flipK }
  const zoom = 1 + 0.006 * t + (t > T.cLand ? 0.035 * ease.inOut(prog(t, T.cLand, T.D - T.cLand)) : 0);
  const gridIdx = (id) => GR.order.indexOf(id);
  const allIds = [...N.photos.map((p) => p.id), ...N.gridT.map((k) => 'tx:' + k)];
  const deckId = N.deck ? 'tx:' + N.deck : null;
  // 締めで deck が向かう先（締めに入る時の面のまとまり）
  const faceTc = N.deck ? N.faces[faceAt(N, T, T.Tc).idx] : null;
  const deckComp = faceTc ? 'C:' + N.compOf(faceTc) : null;
  for (const id of allIds) {
    const gi = gridIdx(id);
    const isPh = id.startsWith('ph');
    const base = { id, rot: tiltOf(gi), sx: 1, sy: 1, alpha: 1, z: gi };
    if (isPh) base.photo = N.photos.find((p) => p.id === id);
    let st;
    if (t < T.tE) {
      const d = dealState(M, GR.rects[id], L, t, T.land(gi), 50 + gi * 7);
      if (!d) continue;
      st = { ...base, ...d, z: gi };
    } else {
      const stg = (tt) => (isPh ? stageAt(N, T, SS, id, tt, M) : { rect: SS.deck, z: id === deckId ? 12 : 11 });
      if (t < T.Tc) {
        const k0 = isPh ? (id === 'ph0' ? 0 : 0.05 + gi * 0.03) : 0.12 + gi * 0.02;
        const k = moveEase(M, prog(t, T.tE + k0, T.eLen));
        const s = stg(t);
        const expanding = t < T.tE + k0 + T.eLen;
        const target = isPh ? stageAt(N, T, SS, id, T.t0s - 0.01, M).rect : SS.deck;
        const rect = expanding ? mixR(GR.rects[id], target, k) : s.rect;
        if (!isPh && id !== deckId && !expanding) continue; // hook は札の束の下へ重なって消える
        st = { ...base, rect, z: expanding ? 40 + (id === 'ph0' ? 1 : 0) : s.z, slot: s.slot };
        if (!isPh) st.z = id === deckId ? 46 : 45;
      } else {
        // 締め
        const from = stg(T.Tc - 1e-4).rect;
        const pid = isPh ? id : id === deckId ? deckComp : null;
        if (!pid) continue;
        const to = PR[pid];
        const order = isPh ? Number(id.slice(2)) : 2;
        const t0 = T.Tc + order * 0.06 + (isPh ? 0 : 0.1);
        if (!to) {
          // 締めに席が無いカードは、その場で小さくなって消える（下へ滑り落とすと下12%の帯を通る）
          const k = ease.inOut(prog(t, t0, 0.45));
          if (k >= 1) continue;
          st = { ...base, rect: from, sx: 1 - 0.35 * k, sy: 1 - 0.35 * k, alpha: 1 - k, z: 1 };
        } else {
          const k = moveEase(M, prog(t, t0, T.mv));
          st = { ...base, rect: mixR(from, to, k), z: 20 + order, flipK: isPh ? null : prog(t, t0, T.mv) };
          if (!isPh) st.compTo = pid.slice(2);
        }
      }
    }
    cards.push(st);
  }
  // 締めで新しく配られる文字のカード
  if (t >= T.Tc) {
    const fresh = ['C:main', 'C:title', 'C:rest'].filter((c) => N.comp[c.slice(2)] && c !== deckComp && PR[c]);
    fresh.forEach((cid, j) => {
      const d = dealState(M, PR[cid], L, t, T.newLand(j), 400 + j * 13);
      if (!d) return;
      cards.push({ id: cid, ...d, rot: d.rot + tiltOf(60 + j), z: 50 + j, face: { comp: cid.slice(2) } });
    });
  }
  // どのカードも画面の下12%の帯に入れない（入れ替え・並び直しの行き過ぎ、傾き、弾みも含めて外形で測り、はみ出す分だけ上へ）
  const yMax = 0.88 * h - L.u * 0.002;
  for (const c of cards) {
    const r = c.rect, rot = c.rot || 0, k = Math.max(c.sx || 1, c.sy || 1);
    const half = (Math.abs(Math.cos(rot)) * r.h / 2 + Math.abs(Math.sin(rot)) * r.w / 2) * k;
    const over = r.y + r.h / 2 + half - yMax;
    if (over > 0) c.rect = R(r.x, r.y - over, r.w, r.h);
  }
  // 全体の写真の小さいカードに出す枠（今大きく出ている見せ場の場所）
  const bigNow = t >= T.tE && t < T.Tc ? bigAt(N, T, t) : null;
  cards.sort((a, b) => a.z - b.z);
  for (const c of cards) drawCard(ctx, c, { N, M, L, SC, A, T, t, zoom, deckId, bigNow });
  // 光が1回走る（締めの一番大事な要点のカード。無ければ主役の写真）
  const sid = N.comp.main ? 'C:main' : 'ph0';
  const sc = cards.find((c) => c.id === sid || (c.compTo === 'main' && sid === 'C:main'));
  if (sc && t > T.sheen && t < T.sheen + 0.8) sheen(ctx, L, sc.rect, prog(t, T.sheen, 0.75));
}

function shadowOf(ctx, L, SC, rect, lift) {
  ctx.fillStyle = SC.shadow;
  rrect(ctx, rect.x + L.u * 0.002, rect.y + L.u * (0.006 + 0.02 * lift), rect.w, rect.h, L.rad); ctx.fill();
}
function drawCard(ctx, c, E) {
  const { N, M, L, SC, A, T, t, zoom, deckId, bigNow } = E;
  const r = c.rect;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.save();
  ctx.globalAlpha = c.alpha == null ? 1 : c.alpha;
  ctx.translate(cx, cy); ctx.rotate(c.rot || 0);
  // めくり: 横に縮んで裏返る
  let face = c.face || null, fx = 1;
  if (!c.photo && !face) {
    if (c.compTo) {
      const k = c.flipK;
      fx = Math.abs(Math.cos(Math.PI * k));
      const fc = N.faces[faceAt(N, T, T.Tc).idx];
      face = k < 0.5 ? { item: fc } : { comp: c.compTo };
    } else if (c.id === deckId && t >= T.tE + T.eLen * 0.5) {
      const F = faceAt(N, T, t);
      if (F.flip) { fx = Math.abs(Math.cos(Math.PI * F.flip.k)); face = { item: N.faces[F.flip.k < 0.5 ? F.flip.from : F.flip.to] }; }
      else face = { item: N.faces[F.idx] };
    } else face = { item: c.id.slice(3) };
  }
  ctx.scale((c.sx || 1) * Math.max(0.02, fx), c.sy || 1);
  ctx.translate(-cx, -cy);
  const lift = fx < 1 ? 1 - fx : 0;
  shadowOf(ctx, L, SC, r, lift);
  ctx.save();
  rrect(ctx, r.x, r.y, r.w, r.h, L.rad); ctx.clip();
  if (c.photo) {
    ctx.fillStyle = SC.ground; ctx.fillRect(r.x, r.y, r.w, r.h);
    const cam = photoCam(A, L, r, c.photo.r, zoom * (c.photo.kind === 'whole' ? 1 : 1.0), c.photo.kind, c.photo.keep || null);
    if (A.iw * cam.s < r.w - 1 || A.ih * cam.s < r.h - 1) drawLetterboxed(ctx, A, r, cam, SC, L.u);
    else { ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih); ctx.restore(); }
    // 同じ写真の中のどこか: 全体のカードに、今大きく出ている見せ場の枠
    if (c.photo.kind === 'whole' && bigNow && bigNow !== c.id && c.id !== bigNow) {
      const bp = N.photos.find((p) => p.id === bigNow);
      if (bp) {
        const k = clamp((t - T.tE) / 0.3);
        const s = cam.s, ix = cam.ax - cam.cx * A.iw * s, iy = cam.ay - cam.cy * A.ih * s;
        const q = R(ix + bp.r.x * A.iw * s, iy + bp.r.y * A.ih * s, bp.r.w * A.iw * s, bp.r.h * A.ih * s);
        const lw = Math.max(2, L.u * 0.004);
        ctx.strokeStyle = `rgba(255,255,255,${0.95 * k})`; ctx.lineWidth = lw;
        rrect(ctx, q.x, q.y, q.w, q.h, Math.min(L.rad * 0.4, q.w * 0.2)); ctx.stroke();
      }
    }
  } else {
    const col = faceColor(N, face, SC);
    ctx.fillStyle = col.bg; ctx.fillRect(r.x, r.y, r.w, r.h);
    drawFace(ctx, N, M, L, SC, r, face);
    if (fx < 1) { ctx.fillStyle = `rgba(20,14,8,${0.25 * (1 - fx)})`; ctx.fillRect(r.x, r.y, r.w, r.h); }
  }
  ctx.restore();
  ctx.restore();
}
function sheen(ctx, L, r, k) {
  ctx.save();
  rrect(ctx, r.x, r.y, r.w, r.h, L.rad); ctx.clip();
  const x = lerp(r.x - r.w * 0.6, r.x + r.w * 1.6, ease.inOut(k));
  ctx.translate(x, r.y + r.h / 2); ctx.rotate(-0.4);
  const bw = Math.max(r.w, r.h) * 0.18;
  const g = ctx.createLinearGradient(-bw, 0, bw, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.38 * Math.sin(Math.PI * k)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(-bw, -r.h * 2, bw * 2, r.h * 4);
  ctx.restore();
}

// ---------- 音と点検の時刻 ----------
export function cues(input, TL) {
  const N = norm(input, TL), M = moodOf(N.I), T = times(N, M);
  const nG = N.photos.length + N.gridT.length;
  const c = [];
  for (let k = 0; k < nG; k++) c.push({ t: Math.max(0, T.land(k) - 0.02), k: k === 0 ? 'flop' : 'tap' });
  c.push({ t: T.tE, k: 'sheet' });
  T.events.forEach((ev) => {
    c.push({ t: ev.t, k: 'swish' });
    if (ev.flipTo >= 0) c.push({ t: ev.t + T.swapLen * 0.62, k: 'page' });
  });
  c.push({ t: T.Tc, k: 'sheet' });
  const nNew = Object.keys(N.comp).length - (N.deck ? 1 : 0);
  for (let j = 0; j < nNew; j++) c.push({ t: T.newLand(j) - 0.02, k: j === 0 && N.comp.main ? 'stamp' : 'tap' });
  return c.filter((x) => x.t < T.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input, TL) {
  const N = norm(input, TL), M = moodOf(N.I), T = times(N, M);
  const out = [{ t: 0.0, why: '0コマ目（配り始め）' }, { t: 0.4, why: '配っている途中' }, { t: T.lastLand + 0.25, why: '格子がそろった' }, { t: T.tE + T.eLen * 0.5, why: '広がる途中' }, { t: T.tE + T.eLen + 0.3, why: '大きな席に全体' }];
  T.events.forEach((ev, i) => { out.push({ t: ev.t + T.swapLen * 0.5, why: `入れ替わり${i + 1}の途中` }); out.push({ t: ev.t + T.swapLen + T.flipLen + 0.2, why: `見せ場${i + 1}・めくれた後` }); });
  out.push({ t: T.Tc - 0.05, why: '締めの直前' }, { t: T.Tc + T.mv * 0.5, why: '並び直しの途中' }, { t: T.cLand + 0.1, why: '入り切った所' }, { t: T.sheen + 0.35, why: '光が走る' }, { t: T.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, T.D - 0.04).toFixed(2) }));
}
// 書き出しの点検用（何をどこに切り出したか）
export function plan(input, TL) { const N = norm(input, TL); return { photos: N.photos, gridT: N.gridT, faces: N.faces, comp: N.comp, Tc: N.Tc, D: N.D }; }

// notice の決め技「book（切り絵の本）」。教室・ワークショップ・子ども向け・イベントの告知向け（やさしい）。
// 本人の型「切り絵の本」（workshop-paper-mg）の紙の作りを借りる。キャラは出さない（紙のパーツだけで見せる）。
//  0秒〜   生成りの地の下に開いた切り絵の本。チラシが本のページから紙の看板として立ち上がる（行き過ぎて揺れて立つ）
//  次      冒頭の一言（hook）が付箋として看板の上に貼られる（テープ留め・大きい所から落ちて傾きが戻る）
//  次      付箋がはがれて飛び、本のページの間からチェックリストの紙がせり上がる。要点ごとに:
//          紙が本に沈む → 看板の該当の場所（focus）へ本ごと寄る → 鉛筆の丸で囲む → 引いて紙が上がり、行が書かれてチェックの印
//  次      紙が本に沈み、看板が本から外れて浮き、真っすぐ大きく置かれる。本は下へ抜け、地は bg の色に戻る
//  最後    締め（lib/closing.js の drawSheetClosing）へ
// 紙には白い切り口・影（浮くほど離れる）・粒・ちぎれた縁・テープ。雰囲気で紙の色・揺れ・書体が変わる。
import { drawSheetClosing, closeCues } from '../closing.js';
import { textOn, subOn, contrast, bestWrap } from '../kit.js';
import { isPriceRow } from '../parts.js';
import {
  clamp, lerp, prog, ease, rng, rgba, roundRect, wrapJa, textUnits, fitCam, mixCam, camRect, camT, wholeCam, drawFlat,
  setF, wOf, richW, richDraw, valueLines, RICH, hitShake, wob, BW, hexMix,
  grain, tornPts, polyPath, cutout, tape, stick, checkMark, scribble, strokeLine, hookLines,
} from './notice_common.js';

const MAXCH = 14;

// ---------- 時刻表 ----------
function times(I, TL, M) {
  const sl = M.m.slow;
  const rows = I.points.map((p, i) => ({ ...p, idx: i, rich: RICH(p), price: isPriceRow(p) }));
  const n = rows.length;
  const hook = I.hookOn ? I.hook : I.titleOn ? I.title : '';
  const tC = TL.tClose;
  const WL = clamp(tC * 0.25, 1.7, 2.1);
  const tW = tC - WL;
  const tNote = hook ? 0.7 : null;
  const tB = hook ? 1.8 : 0.75;                  // 付箋が飛んで、紙が出る
  const c0 = tB + (n ? 0.6 : 0.2);
  const nc = Math.max(1, n);                     // 要点が無いときは主役の絵へ1回寄る
  const cl = clamp((tW - c0 - 0.35) / nc, 1.45, 2.5);
  const cyc = Array.from({ length: nc }, (_, i) => {
    const a = c0 + i * cl;
    return { a, push: 0.36 * Math.min(1.2, sl), hold: Math.max(0.45, cl * 0.36), back: 0.34 * Math.min(1.2, sl) };
  });
  cyc.forEach((c) => { c.b = c.a + c.push + c.hold; c.e = c.b + c.back; c.write = c.e - 0.06; });
  // 全体の区間（tW〜）は看板が本に立ったまま。本から外れて真っすぐ置かれ、地が bg に戻るのは締めの直前 tL〜tC だけ
  const tL = tC - 0.72;
  return { rows, n, hook, tC, tW, tL, tNote, tB, c0, cl, cyc, land: tL + 0.54 };
}
export function cues(I, TL) {
  const M = moodFrom(I), T = times(I, TL, M);
  const c = [{ t: 0.02, k: 'page' }, { t: 0.36, k: 'flop' }];
  if (T.tNote != null) c.push({ t: T.tNote + 0.08, k: 'paste' });
  if (T.hook) c.push({ t: T.tB, k: 'swish' });
  if (T.n) c.push({ t: T.tB + 0.12, k: 'sheet' });
  T.cyc.forEach((y, i) => {
    c.push({ t: y.a, k: 'whoosh' }, { t: y.a + y.push + 0.05, k: 'cloth' }, { t: y.a + y.push + 0.24, k: 'cloth' });
    if (T.n) c.push({ t: y.write + 0.02, k: 'tap' }, { t: y.write + 0.45, k: 'pop' });
  });
  c.push({ t: T.tW, k: 'sheet' }, { t: T.tL, k: 'page' }, { t: T.land, k: 'flop' });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(I, TL) {
  const M = moodFrom(I), T = times(I, TL, M);
  const out = [{ t: 0.0, why: '0コマ目（看板が立ち上がり始める）' }, { t: 0.45, why: '看板が立った所' }];
  if (T.tNote != null) out.push({ t: T.tNote + 0.6, why: '付箋が貼られた所' });
  T.cyc.forEach((y, i) => { out.push({ t: y.b - 0.05, why: `寄り${i + 1}・丸で囲んだ所` }); if (T.n) out.push({ t: y.write + 0.7, why: `${i + 1}行目が書かれてチェック` }); });
  out.push({ t: T.tW - 0.05, why: '全部チェックされた所' }, { t: T.tW + 0.6, why: '全体（看板が本に立っている）' }, { t: T.tL + 0.3, why: '看板が本から外れて浮く' });
  out.push({ t: TL.tClose - 1 / 30, why: '締めの1コマ前' }, { t: TL.tClose, why: '締めの頭' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +Math.min(TL.D - 0.05, Math.max(0, o.t)).toFixed(3) }));
}
import { moodOf } from '../mood.js';
const moodFrom = (I) => moodOf(I);

// ---------- 色（雰囲気で紙の色が変わる） ----------
function colors(M, P) {
  const ground = M.key === 'genki' ? '#F4E8CA' : M.key === 'joushitsu' ? '#E9E3D6' : '#EFE5CF';
  const pages = M.key === 'joushitsu' ? '#F8F4EA' : '#FBF4E1';
  const cover = M.key === 'genki' ? P.accent : M.key === 'joushitsu' ? hexMix(P.ink, '#000000', 0.1) : hexMix(P.ink, P.accent, 0.35);
  const note = M.key === 'genki' ? P.accent : M.key === 'joushitsu' ? '#FBF8F1' : hexMix(P.accent, '#FFFFFF', 0.74);
  const list = M.key === 'joushitsu' ? '#FDFBF6' : '#FFFBF0';
  const pen = contrast(P.accent, '#FFFFFF') >= 2.2 ? P.accent : P.ink;
  const listInk = textOn(list, P.ink);
  return {
    ground, pages, cover, note, onNote: textOn(note, P.ink), list, listInk, sub: subOn(list, listInk, 0.62),
    num: contrast(P.hot || P.accent, list) >= 3 ? P.hot || P.accent : listInk, pen, hill: hexMix(ground, P.accent, 0.12), hill2: hexMix(ground, P.ink, 0.07),
  };
}

// ---------- 割り付け ----------
const cache = new Map();
function geo(ctx, w, h, A, I, M, T) {
  const key = JSON.stringify([w, h, A.iw, A.ih, I.hook, I.title, I.points, M.key, typeof document !== 'undefined' && document.fonts ? document.fonts.status : '']);
  if (cache.has(key)) return cache.get(key);
  const u = Math.min(w, h), tall = h > w * 1.2;
  // 本: 下の真ん中（元の作品の 1080 幅の形を k 倍）
  const bookW = Math.min(0.98 * w, 1.15 * h);
  const k = bookW / 1060;
  const bo = { x: w / 2, y: tall ? 0.872 * h : 0.915 * h, k };
  const base = bo.y - 52 * k; // 看板が立つ線（綴じ目の少し手前）
  // 看板（チラシ）: 上は付箋の下から。横長の画像は高い所に、長い脚で立つ
  const top = (T.hook ? (tall ? 0.235 : 0.26) : 0.12) * h;
  const maxH = base - top;
  const cam0 = fitCam(A, { x: 0.14 * w, y: top, w: 0.72 * w, h: maxH }, 0, u);
  const sh = A.ih * cam0.s;
  const wideImg = A.iw / A.ih > 1.2;
  cam0.ay = wideImg ? top + sh / 2 + u * BW : base - sh / 2 - u * BW;
  const sign = camRect(A, cam0);
  // 付箋（hook）
  const G = { u, tall, bo, base, cam0, sign, wideImg };
  if (T.hook) {
    const nw = 0.82 * w, nh = top - 0.108 * h - 0.004 * h;
    const r = hookLines(ctx, T.hook, nw * 0.88, nh * 0.74, 0.1 * u, M.head, 1.16);
    const tw = wOf(ctx, r.lines, M.head, r.size);
    G.note = { lines: r.lines, s: r.size, w: Math.max(tw + r.size * 1.4, 0.4 * w), h: r.lines.length * r.size * 1.16 + r.size * 0.9 };
    G.note.x = w / 2 - G.note.w / 2 - 0.02 * w; G.note.y = 0.108 * h + Math.max(0, (nh - G.note.h) / 2);
  }
  // チェックリストの紙: 看板の下半分の手前（縦長のチラシ）／看板の下（横長）
  const lTop = clamp(sign.y + sign.h + 0.02 * h, (tall ? 0.47 : 0.45) * h, (tall ? 0.56 : 0.52) * h);
  const lw = 0.86 * w;
  G.list = { x: (w - lw) / 2, y: lTop, w: lw, h: bo.y - lTop + 0.05 * h };
  const rows = T.rows, n = rows.length;
  if (n) {
    // 行は本の上端（紙が本に入る所）より上に置く
    const arBot = Math.min(0.865 * h, bo.y - 100 * k - 0.012 * h);
    const ar = { x: G.list.x + 0.05 * w, y: lTop + 0.03 * h, w: lw - 0.1 * w, h: arBot - (lTop + 0.03 * h) };
    const lines = rows.map((r) => valueLines(r.value));
    const kOf = (r) => (!r.rich ? 1 : r.price ? 0.38 : 0.64);
    const inl = rows.map((r) => !!r.label && textUnits(r.label) <= 4);
    const coef = rows.reduce((a, r, i) => a + (r.label && !inl[i] ? 0.6 * 1.22 : 0) + lines[i].length * 1.16, 0) + 0.55 * Math.max(0, n - 1);
    let rs = Math.min(n === 1 ? 0.12 * u : n === 2 ? 0.1 * u : 0.085 * u, ar.h / coef);
    // 幅に入る大きさ（四角の枠と間 1.25rs も字の大きさに比例）
    rows.forEach((r, i) => {
      const vw = Math.max(...lines[i].map((l) => richW(ctx, l, M, 100, kOf(r), u, M.body))) / 100;
      const lbw = r.label ? (wOf(ctx, [r.label], M.body, 100) / 100) * 0.6 : 0;
      rs = Math.min(rs, ar.w / (1.25 + (inl[i] ? vw + lbw + 0.3 : Math.max(vw, lbw, 0.01))));
    });
    let y = ar.y + Math.max(0, (ar.h - coef * rs) / 2.6);
    G.rs = rs; G.ar = ar;
    G.rows = rows.map((r, i) => { const hh = rs * ((r.label && !inl[i] ? 0.6 * 1.22 : 0) + lines[i].length * 1.16); const g = { ...r, lines: lines[i], k: kOf(r), y, h: hh, inline: inl[i], lw: r.label ? (wOf(ctx, [r.label], M.body, 100) / 100) * 0.6 * rs : 0 }; y += hh + rs * 0.55; return g; });
  }
  if (cache.size > 30) cache.clear();
  cache.set(key, G);
  return G;
}

// ---------- 本・地 ----------
function drawGround(ctx, w, h, u, Cc, P, kBg) {
  ctx.fillStyle = Cc.ground; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = grain(ctx); ctx.fillRect(0, 0, w, h); ctx.restore();
  if (kBg > 0) { ctx.save(); ctx.globalAlpha = kBg; ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h); ctx.restore(); }
}
function drawHills(ctx, G, w, h, u, Cc) {
  // 本の奥の低い紙の丘（2枚重ね・ちぎれた上の縁）
  const y = G.base - 0.05 * h;
  ctx.save();
  const p1 = []; for (let i = 0; i <= 10; i++) p1.push([(-0.05 + i * 0.11) * w, y - Math.sin(i * 1.3) * 0.012 * h - 0.03 * h]);
  cutout(ctx, u, (c) => { c.beginPath(); c.moveTo(-10, h); p1.forEach(([x, yy]) => c.lineTo(x, yy)); c.lineTo(w + 10, h); c.closePath(); }, Cc.hill2, 0.05, { rim: 0.003 });
  const p2 = []; for (let i = 0; i <= 8; i++) p2.push([(-0.06 + i * 0.14) * w, y - Math.cos(i * 1.7) * 0.01 * h + 0.012 * h]);
  cutout(ctx, u, (c) => { c.beginPath(); c.moveTo(-10, h); p2.forEach(([x, yy]) => c.lineTo(x, yy)); c.lineTo(w + 10, h); c.closePath(); }, Cc.hill, 0.06, { rim: 0.003 });
  ctx.restore();
}
function drawBook(ctx, G, u, Cc) {
  const { x, y, k } = G.bo;
  const P2 = (pts) => pts.map(([a, b]) => [x + a * k, y + b * k]);
  cutout(ctx, u, (c) => polyPath(c, P2([[-538, -34], [-272, -88], [0, -56], [272, -88], [538, -34], [548, 236], [0, 292], [-548, 236]])), Cc.cover, 0.35, { rim: 0.004 });
  cutout(ctx, u, (c) => polyPath(c, P2([[-505, -50], [-262, -100], [-6, -66], [-6, 245], [-262, 276], [-510, 212]])), Cc.pages, 0.05, { rim: 0.003 });
  cutout(ctx, u, (c) => polyPath(c, P2([[505, -50], [262, -100], [6, -66], [6, 245], [262, 276], [510, 212]])), Cc.pages, 0.05, { rim: 0.003 });
  // ページの罫（薄い）
  ctx.save(); ctx.strokeStyle = 'rgba(120,140,160,0.35)'; ctx.lineWidth = Math.max(1, 2.4 * k);
  for (let j = 0; j < 4; j++) {
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + sx * 440 * k, y + (40 + j * 40) * k); ctx.quadraticCurveTo(x + sx * 250 * k, y + (18 + j * 40) * k, x + sx * 50 * k, y + (52 + j * 40) * k); ctx.stroke(); }
  }
  ctx.restore();
  // 綴じ目の影
  const g = ctx.createLinearGradient(x - 40 * k, 0, x + 40 * k, 0);
  g.addColorStop(0, 'rgba(90,60,30,0)'); g.addColorStop(0.5, 'rgba(90,60,30,0.36)'); g.addColorStop(1, 'rgba(90,60,30,0)');
  ctx.fillStyle = g; ctx.fillRect(x - 40 * k, y - 68 * k, 80 * k, 330 * k);
}

// ---------- 看板（チラシ） ----------
// sy: 立ち上がり（0=ページに寝ている、1=立っている）。看板は厚紙: 後ろに厚みの縁、足元に脚と影
function drawSign(ctx, A, G, u, Cc, cam, sy, sway, lift, standK) {
  const R = camRect(A, cam);
  const by = R.y + R.h + u * BW; // 足元
  const cx = R.x + R.w / 2;
  if (standK > 0) {
    // 足元の影（ページの上に落ちる楕円）と2本の脚（V字に折った紙）
    ctx.save();
    ctx.globalAlpha = standK * clamp(sy);
    const footY = G.base + u * 0.004;
    ctx.fillStyle = 'rgba(70,45,20,0.22)';
    ctx.beginPath(); ctx.ellipse(cx, footY, R.w * 0.52, u * 0.014, 0, 0, Math.PI * 2); ctx.fill();
    for (const s of [-1, 1]) {
      const lx = cx + s * R.w * 0.3;
      const legTop = Math.min(by, footY) - Math.min(R.h * 0.25, u * 0.12) * clamp(sy);
      cutout(ctx, u, (c) => polyPath(c, [[lx - u * 0.03, legTop], [lx + u * 0.03, legTop], [lx + s * u * 0.05 + u * 0.035, footY], [lx + s * u * 0.05 - u * 0.035, footY]]), hexMix(Cc.pages, '#8A6B4A', 0.25), 0.05, { rim: 0.002 });
    }
    ctx.restore();
  }
  ctx.save();
  ctx.translate(cx, by); ctx.rotate(sway); ctx.scale(1, Math.max(0.02, sy)); ctx.translate(-cx, -by);
  // 厚紙の厚み（右下にずらした濃い縁）
  const th = u * 0.007, b = u * BW;
  ctx.fillStyle = 'rgba(120,95,65,0.9)';
  ctx.fillRect(R.x - b + th, R.y - b + th, R.w + 2 * b, R.h + 2 * b);
  drawFlat(ctx, A, cam, u, { lift });
  // 寝ているほど暗い（立ち上がる途中の面の向き）
  if (sy < 1) { ctx.fillStyle = `rgba(60,40,20,${0.35 * (1 - clamp(sy))})`; ctx.fillRect(R.x - b, R.y - b, R.w + 2 * b, R.h + 2 * b); }
  ctx.restore();
}

// ---------- 付箋（hook） ----------
function drawNote(ctx, G, M, P, Cc, T, t, u, w, h) {
  if (!G.note || T.tNote == null || t < T.tNote) return;
  const N = G.note, st = stick(t, T.tNote, M);
  // はがれて飛ぶ（左上へ回りながら）
  const fly = ease.inExpo(prog(t, T.tB, 0.34));
  if (fly >= 1) return;
  const cx = N.x + N.w / 2, cy = N.y + N.h / 2;
  const rot = -0.035 + st.r + (M.key === 'joushitsu' ? 0 : 0.02 * wob(t - T.tNote - 0.36, 12, 4));
  ctx.save();
  ctx.globalAlpha *= st.a;
  ctx.translate(cx - fly * w * 0.8, cy + st.dy * h - fly * h * 0.35); ctx.rotate(rot - fly * 0.9); ctx.scale(st.s, st.s);
  // 付箋: 下の角が少し反る（影の濃い三角）
  const pts = tornPts(41, N.w, N.h, u * 0.0035, u * 0.03);
  cutout(ctx, u, (c) => polyPath(c, pts), Cc.note, st.lift + fly * 0.8, { rim: M.key === 'genki' ? 0.004 : 0.003 });
  if (M.key === 'joushitsu') { ctx.strokeStyle = rgba(P.accent, 0.8); ctx.lineWidth = Math.max(1, u * 0.002); ctx.strokeRect(-N.w / 2 + u * 0.016, -N.h / 2 + u * 0.016, N.w - u * 0.032, N.h - u * 0.032); }
  ctx.fillStyle = Cc.onNote;
  setF(ctx, N.s, M.head); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  N.lines.forEach((l, j) => ctx.fillText(l, 0, -N.h / 2 + N.s * 0.45 + N.s * 0.9 + j * N.s * 1.16));
  // 反った角
  ctx.fillStyle = 'rgba(70,45,20,0.12)';
  ctx.beginPath(); ctx.moveTo(N.w / 2, N.h / 2 - u * 0.03); ctx.lineTo(N.w / 2, N.h / 2); ctx.lineTo(N.w / 2 - u * 0.05, N.h / 2); ctx.closePath(); ctx.fill();
  ctx.restore();
  // テープ（付箋と一緒に飛ぶ）
  if (fly < 0.2 && st.lift < 0.3) tape(ctx, u, cx - fly * w * 0.8, N.y - u * 0.004 - fly * h * 0.35, u * 0.17, 0.06, 3);
}

// ---------- チェックリストの紙 ----------
function listRise(T, t, M) {
  if (!T.n) return 0;
  let k = M.key === 'joushitsu' ? ease.inOut(prog(t, T.tB + 0.1, 0.45)) : ease.outBack(prog(t, T.tB + 0.1, 0.42), 1.3);
  // 寄る間は本に沈み、引くと上がる
  T.cyc.forEach((y) => {
    const dn = ease.inOut(prog(t, y.a - 0.04, y.push * 0.8));
    const up = M.key === 'joushitsu' ? ease.inOut(prog(t, y.b, y.back)) : ease.outBack(prog(t, y.b, y.back), 1.4);
    k -= dn * (1 - up);
  });
  k *= 1 - ease.inOut(prog(t, T.tW, 0.26));
  return k;
}
function drawList(ctx, G, M, P, Cc, T, t, u, w, h, rise) {
  if (!T.n || rise <= 0.001) return;
  const L = G.list;
  const dy = (1 - rise) * (L.h + 0.02 * h);
  ctx.save();
  // 本のページの間から出る: 本の上の縁で切る
  ctx.beginPath(); ctx.rect(0, 0, w, G.bo.y - 70 * G.bo.k); ctx.clip();
  ctx.translate(0, dy);
  const pts = tornPts(77, L.w, L.h, u * 0.004, u * 0.026);
  ctx.save(); ctx.translate(L.x + L.w / 2, L.y + L.h / 2); ctx.rotate(0.008);
  cutout(ctx, u, (c) => polyPath(c, pts), Cc.list, 0.25, { rim: 0.003 });
  ctx.restore();
  // 罫線（薄い）
  ctx.save(); ctx.strokeStyle = 'rgba(110,140,170,0.22)'; ctx.lineWidth = Math.max(1, u * 0.0018);
  for (let y = L.y + 0.03 * h; y < L.y + L.h; y += 0.036 * h) { ctx.beginPath(); ctx.moveTo(L.x + 0.02 * w, y); ctx.lineTo(L.x + L.w - 0.02 * w, y); ctx.stroke(); }
  ctx.restore();
  // 行: 四角の枠 → 書かれる（左から現れる）→ チェックの印
  const rs = G.rs;
  G.rows.forEach((g, i) => {
    const y = T.cyc[i].write;
    const box = rs * 0.72;
    const bx = G.ar.x, byy = g.y + g.h / 2 - box / 2;
    ctx.save(); ctx.strokeStyle = Cc.listInk; ctx.globalAlpha *= 0.85; ctx.lineWidth = Math.max(2, rs * 0.07);
    ctx.strokeRect(bx, byy, box, box); ctx.restore();
    const wr = prog(t, y, 0.36 * M.m.slow);
    if (wr > 0) {
      const tx = bx + rs * 1.2;
      ctx.save();
      ctx.beginPath(); ctx.rect(tx - rs * 0.1, g.y - rs * 0.3, (G.ar.w - rs * 1.1) * ease.outCubic(wr) + rs * 0.2, g.h + rs * 0.6); ctx.clip();
      let ty = g.y, vx = tx;
      if (g.label) {
        const ls = rs * 0.6; setF(ctx, ls, M.body); ctx.fillStyle = Cc.sub; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        if (g.inline) { ctx.fillText(g.label, tx, ty + rs * 0.92); vx = tx + g.lw + rs * 0.3; } else { ctx.fillText(g.label, tx, ty + ls * 0.9); ty += ls * 1.22; }
      }
      g.lines.forEach((l, j) => richDraw(ctx, l, vx, ty + rs * 0.92 + j * rs * 1.16, rs, M, { k: g.k, u, color: Cc.listInk, numColor: Cc.num, face: M.body }));
      ctx.restore();
    }
    const ck = prog(t, y + 0.38, 0.24);
    if (ck > 0) checkMark(ctx, bx + box * 0.55, byy + box * 0.42, box * 1.25, ck, Cc.pen, Math.max(3, rs * 0.13));
  });
  ctx.restore();
}

// ---------- カメラ（本ごと寄る） ----------
function worldAt(G, A, I, T, M, t, w, h) {
  const id = { s: 1, fx: w / 2, fy: h / 2, ax: w / 2, ay: h / 2 };
  let cur = id;
  for (let i = 0; i < T.cyc.length; i++) {
    const y = T.cyc[i];
    if (t < y.a || t > y.e + 0.02) continue;
    const r = T.n ? I.focus[T.rows[i].idx] : I.start;
    const R = G.sign;
    const fx = R.x + (r.x + r.w / 2) * R.w, fy = R.y + (r.y + r.h / 2) * R.h;
    const s = clamp(Math.min((0.82 * w) / (r.w * R.w), (0.34 * h) / (r.h * R.h)), 1.2, 3.2);
    const P = { s, fx, fy, ax: w / 2, ay: 0.44 * h };
    const kin = M.key === 'joushitsu' ? ease.inOut(prog(t, y.a, y.push)) : ease.outBack(prog(t, y.a, y.push), 1.15);
    const kout = ease.inOut(prog(t, y.b, y.back));
    const k = kin * (1 - kout);
    // 止まっている間も少し寄り続ける
    const hold = prog(t, y.a + y.push, y.hold) * 0.04;
    cur = { s: Math.exp(lerp(0, Math.log(P.s * (1 + hold)), k)), fx: lerp(id.fx, P.fx, k), fy: lerp(id.fy, P.fy, k), ax: lerp(id.ax, P.ax, k), ay: lerp(id.ay, P.ay, k), k, i, r, R };
  }
  // ゆっくり寄り続ける（止まりを作らない）
  const d = 1 + 0.008 * Math.min(t, T.tL);
  return { ...cur, s: cur.s * d };
}

export function draw(ctx, t, { w, h, I, M, TL, P, A }) {
  const u = Math.min(w, h);
  const T = times(I, TL, M);
  const G = geo(ctx, w, h, A, I, M, T);
  const Cc = colors(M, P);
  // 看板の置き方: 立っている間は cam0、外れてからは全体へ
  const W = wholeCam(A, w, h, u);
  const signCamAt = (tt) => {
    if (tt < T.tL) return { cam: G.cam0, lift: 0, stand: 1 };
    // 本ごとのゆっくりした寄り（d）を引き継いだ所から外れる
    const d = 1 + 0.008 * T.tL, c0 = G.cam0;
    const from = { ...c0, ax: w / 2 + (c0.ax - w / 2) * d, ay: h / 2 + (c0.ay - h / 2) * d, s: c0.s * d };
    const k = ease.inOut(prog(tt, T.tL, 0.54));
    const lt = tt - T.land;
    const c = k < 1 ? mixCam(from, W, k) : { ...W, s: W.s * (1 + 0.01 * Math.max(0, lt)) };
    // 置かれるとすぐ締めなので、つぶれは付けない（締めに渡す矩形と1コマ前の絵を同じにする）
    return { cam: c, lift: Math.sin(Math.PI * k) * 0.8, stand: 1 - k, sq: 0 };
  };
  if (t >= TL.tClose) return drawSheetClosing(ctx, { A, L: { w, h }, P, I, lt: t - TL.tClose, style: 'book', from: camRect(A, signCamAt(TL.tClose - 1e-4).cam) });

  const kBg = ease.inOut(prog(t, T.tL + 0.1, 0.4));
  drawGround(ctx, w, h, u, Cc, P, kBg);
  const bookOut = ease.inExpo(prog(t, T.tL, 0.45)); // 本が下へ抜ける
  const Wd = worldAt(G, A, I, T, M, t, w, h);
  const [sx0, sy0] = hitShake(u, M, t, 0.36, 0.6);
  const [sx1, sy1] = hitShake(u, M, t, T.land);
  ctx.save();
  ctx.translate(sx0 + sx1, sy0 + sy1);
  // 本ごとの世界（寄り）
  ctx.save();
  if (t < T.tL) { ctx.translate(Wd.ax, Wd.ay); ctx.scale(Wd.s, Wd.s); ctx.translate(-Wd.fx, -Wd.fy); }
  ctx.save();
  ctx.translate(0, bookOut * h * 0.5);
  ctx.globalAlpha *= 1 - kBg;
  drawHills(ctx, G, w, h, u, Cc);
  ctx.restore();
  // 看板: 0コマ目から立ち上がる（行き過ぎて揺れて立つ）
  const pk = prog(t, 0, 0.42 * M.m.slow);
  const sy = 0.3 + 0.7 * (M.key === 'joushitsu' ? ease.inOut(pk) : ease.outBack(pk, 1.3 + M.m.over * 0.3));
  const sway = (M.key === 'joushitsu' ? 0.004 : 0.012) * Math.sin(t * 1.3) * (1 - prog(t, T.tL - 0.3, 0.3)) + 0.02 * wob(t - 0.36, 9, 3.5) * M.m.swing;
  const SC = signCamAt(t);
  if (t < T.tL) {
    ctx.save(); ctx.translate(0, bookOut * h * 0.5);
    drawSign(ctx, A, G, u, Cc, SC.cam, sy, sway, SC.lift, SC.stand);
    ctx.restore();
    // 鉛筆の丸囲み（寄っている間）
    T.cyc.forEach((y, i) => {
      const p = prog(t, y.a + y.push * 0.9, 0.38);
      const fade = 1 - prog(t, y.b + y.back * 0.5, y.back * 0.5);
      if (p <= 0 || fade <= 0) return;
      const r = T.n ? I.focus[T.rows[i].idx] : I.start, R = G.sign;
      const cx = R.x + (r.x + r.w / 2) * R.w, cy = R.y + (r.y + r.h / 2) * R.h;
      ctx.save(); ctx.globalAlpha *= fade;
      scribble(ctx, cx, cy, (r.w * R.w) / 2 + u * 0.02, (r.h * R.h) / 2 + u * 0.022, ease.outCubic(p), Cc.pen, u * 0.009 / Math.max(1, Wd.s * 0.7), 7 + i);
      ctx.restore();
    });
    drawList(ctx, G, M, P, Cc, T, t, u, w, h, listRise(T, t, M));
    ctx.save(); ctx.translate(0, bookOut * h * 0.5); drawBook(ctx, G, u, Cc); ctx.restore();
  } else {
    ctx.save(); ctx.translate(0, bookOut * h * 0.6); ctx.globalAlpha *= 1 - kBg;
    drawList(ctx, G, M, P, Cc, T, t, u, w, h, listRise(T, t, M));
    drawBook(ctx, G, u, Cc);
    ctx.restore();
  }
  ctx.restore();
  // 看板が本から外れてからは世界の外で（地の色に戻る間も手前に）
  if (t >= T.tL) {
    const sx = SC.stand > 0.02 ? 1 - SC.stand : 1;
    if (SC.stand > 0.02) drawSign(ctx, A, G, u, Cc, SC.cam, 1, 0, SC.lift, 0);
    else drawFlat(ctx, A, SC.cam, u, { lift: SC.lift, sq: SC.sq });
  }
  drawNote(ctx, G, M, P, Cc, T, t, u, w, h);
  ctx.restore();
}

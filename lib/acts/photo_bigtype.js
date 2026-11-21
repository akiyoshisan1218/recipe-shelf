// 写真の型（product・shop）の決め技「bigtype（文字が主役）」。文字の無い写真（商品・店）を渡す。
// 画面の設計から別物にする: 平らな色面に、画面の幅いっぱいの大きな文字（1行に2〜4字）。写真は文字の形の窓から見える。
// 写真が主役の時間と、文字が主役の時間が、はっきり交互に来る。締めもこの型専用（lib/closing.js は使わない）。
//  0秒〜   冒頭の一言（hook。無ければ title）が、画面を埋める巨大な文字で1字（または1行）ずつ入る。文字の中に写真（主役）が映っている
//  次      文字がぐっと拡大して画面を突き抜け、文字の中の写真が画面いっぱいになる（窓をくぐる）。写真が主役の時間
//  次      色面が横から滑り込んで写真を半分隠し、名前（title）を大きく組む。残りの半分で写真は見せ場（details／店は door）へゆっくり寄る
//  次      要点1つごとに: 色面に切り替わって要点が巨大な文字で入る（値段は数字を幅いっぱい・単位は小さく）→ その文字が窓になって、くぐって写真の次の見せ場へ
//  最後    締め: 色面に、一番大事な要点（値段。無ければ店の名前など）を幅いっぱいの巨大な文字で。上に写真の丸窓（横長の主役は角丸の窓）、
//          名前・残りの要点・店の名前・冒頭の一言（小）。入り切ったら巨大な文字がごくゆっくり呼吸し、窓の写真がゆっくり寄る
// 写真だけの時間にも、直前の言葉の巨大な文字を画面の端に切れた形で残す（この型の印。読ませる文字ではない）。
// 時刻と打点の数は入力の文字列・雰囲気・締めの時刻だけで決まる（Node の cues() でも同じ）。字の測りは大きさと位置にだけ効く。
// draw は t だけで絵が決まる。w,h は決め打ちしない。最上位で document に触らない。
import { clamp, lerp, prog, ease, rgba, rng, textOn, contrast, luminance, textUnits, hexRgb } from '../kit.js';
import { setF, wOf, isPriceRow, parsePrice, drawNameRule, nameRuleH } from '../parts.js';
import { moodOf } from '../mood.js';
import { palette, assets, makeCanvas, camTransform, mixCam, camRect } from '../photo.js';
import { normInputP, layoutFull, zoomCamP } from './product_common.js';
import { normShop, baseTimes } from './shop_common.js';

// ---------- 言葉を大きな文字の行に割る（字だけで決まる） ----------
const kindOf = (ch) => (/[ぁ-ゟ]/.test(ch) ? 'H' : /[ァ-ヺーヽヾ]/.test(ch) ? 'K' : /[0-9０-９]/.test(ch) ? 'D' : /[A-Za-z]/.test(ch) ? 'A' : /[一-鿿々〆〇ヶ]/.test(ch) ? 'J' : /[ 　]/.test(ch) ? 'S' : 'P');
const NO_HEAD = '、。，．,.)）」』】！？!?ー〜～・:：;；ぁぃぅぇぉっゃゅょァィゥェォッャュョ';
const u8 = (s) => textUnits(s);
function splitRun(r) {
  const ch = [...r.s];
  const n = u8(r.s);
  const lim = r.k === 'K' ? 5 : r.k === 'J' ? 3 : r.k === 'A' || r.k === 'D' ? 8 : 6;
  if (n <= lim) return [r];
  // 漢字4字は2字ずつ（火曜／定休・土日／限定）。カタカナは「ー」の後を優先して真ん中近くで割る。ほかは真ん中近く（行頭に来てはいけない字の前では割らない）
  let best = -1, bc = 1e9;
  for (let i = 1; i < ch.length; i++) {
    if (NO_HEAD.includes(ch[i]) || (r.k === 'K' && ch[i] === 'ン')) continue;
    const left = u8(ch.slice(0, i).join(''));
    let c = Math.abs(left - n / 2) - left * 0.01;
    if (r.k === 'K' && ch[i - 1] === 'ー') c -= 0.75;
    if (c < bc) { bc = c; best = i; }
  }
  if (best < 0) return [r];
  return [...splitRun({ s: ch.slice(0, best).join(''), k: r.k }), ...splitRun({ s: ch.slice(best).join(''), k: r.k })];
}
export function chunkWord(text) {
  const out = [];
  const given = String(text || '').includes('\n');
  for (const seg of String(text || '').split('\n').map((s) => s.trim()).filter(Boolean)) {
    // 入力の改行で区切った行は、6字までならそのまま1行（リニューアル／オープン）
    if (given && u8(seg) <= 6) { out.push(seg); continue; }
    // 字種の続きで切る
    let runs = [];
    for (const ch of seg) {
      const k = kindOf(ch);
      const last = runs[runs.length - 1];
      if (last && last.k === k) last.s += ch; else runs.push({ s: ch, k });
    }
    runs = runs.filter((r) => r.k !== 'S');
    // ひらがな（送りがな・助詞）と記号は前に付ける。行頭のひらがなは前が無いのでそのまま
    const a = [];
    for (const r of runs) {
      const prev = a[a.length - 1];
      if (prev && (r.k === 'P' || (r.k === 'H' && prev.k !== 'H'))) { prev.s += r.s; prev.h = true; } else a.push({ ...r });
    }
    // 数字は後ろの字（単位・助数詞）と一緒にする（10時から・12月）
    const b = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i].k === 'D' && a[i + 1] && a[i + 1].k !== 'A') {
        // 数字＋単位のあとの2字以上のひらがな（から・まで）は次の行へ（11時／から）
        const m = (a[i + 1].s).match(/^(.*?[^ぁ-ゟ])([ぁ-ゟ]{2,})$/);
        if (m) { b.push({ s: a[i].s + m[1], k: 'M' }); b.push({ s: m[2], k: 'H', h: true }); } else b.push({ s: a[i].s + a[i + 1].s, k: 'M', h: true });
        i++;
      } else b.push(a[i]);
    }
    // 1字だけの塊: 頭にあるか、漢字1字の後にカタカナが続くときは次に付ける（ご＋予約・朝＋7時から・新＋デザイン）。ほかは前に付ける（パン＋屋・花＋屋）
    const c = [];
    for (let i = 0; i < b.length; i++) {
      const one = u8(b[i].s) <= 1;
      if (one && b[i + 1] && (!c.length || (b[i].k === 'J' && b[i + 1].k === 'K'))) { b[i + 1] = { s: b[i].s + b[i + 1].s, k: b[i + 1].k, h: b[i + 1].h || b[i].k === 'H' }; continue; }
      if (one && c.length) { const q = c[c.length - 1]; c[c.length - 1] = { s: q.s + b[i].s, k: q.k === b[i].k ? q.k : 'X', h: true }; continue; }
      c.push(b[i]);
    }
    // 送りがな付きの塊は6字まで割らない（手づくりの・はじめました）
    c.forEach((r) => (r.h ? (u8(r.s) <= 6 ? out.push(r.s) : splitRun({ s: r.s, k: 'H' }).forEach((q) => out.push(q.s))) : splitRun(r).forEach((q) => out.push(q.s))));
  }
  return out;
}
// 打点の割り方: 1行で4字以下（漢字とひらがなだけ・「ー」小さい字・数字なし）は1字ずつ。それ以外は1行ずつ
export function beatPlan(text) {
  const lines = chunkWord(text);
  const one = lines.length === 1 ? [...lines[0]] : null;
  const perChar = !!one && one.length >= 2 && one.length <= 4 && one.every((ch) => /[一-鿿々ぁ-ゖ]/.test(ch) && !'ぁぃぅぇぉっゃゅょゎ'.includes(ch));
  return { lines, perChar, n: perChar ? one.length : lines.length };
}

// ---------- 入力と時刻表（字と雰囲気と締めの時刻だけで決まる） ----------
function normOf(input, kind) { return kind === 'shop' ? normShop(input) : normInputP(input); }
const giantOf = (I, kind) => {
  const pi = I.points.findIndex((p) => isPriceRow(p) && parsePrice(p.value));
  if (pi >= 0) return { k: 'price', i: pi };
  if (kind === 'shop' && I.title) return { k: 'title' };
  if (I.np) return { k: 'point', i: 0 };
  if (I.title) return { k: 'title' };
  return null;
};
function moodT(M) {
  if (M.key === 'genki') return { step: 0.24, land: 0.12, thr: 0.36, slide: 0.2, pin: 0.12 };
  if (M.key === 'joushitsu') return { step: 0.36, land: 0.42, thr: 0.52, slide: 0.32, pin: 0.2 };
  return { step: 0.3, land: 0.26, thr: 0.44, slide: 0.24, pin: 0.15 };
}
function times(I, M, Tc, D, kind) {
  const mt = moodT(M);
  const opener = I.hook || I.title || '';
  const OP = opener ? beatPlan(opener) : null;
  const titlePanel = !!(I.title && I.hook);
  const segs = [];
  // 伸び縮みする所: [基準, 最小, 最大]
  const flex = [];
  const F = (b, lo, hi) => { const o = { b, lo, hi, v: b }; flex.push(o); return o; };
  let fixed = 0;
  const plan = [];
  if (OP) {
    const ent = (OP.n - 1) * mt.step + mt.land;
    fixed += ent;
    plan.push({ k: 'open', ent, hold: F(0.5, 0.35, 0.9) });
    fixed += mt.thr;
  }
  plan.push({ k: 'hero', hold: F(OP ? 0.6 : 0.9, 0.4, 1.3) });
  if (titlePanel) { fixed += mt.slide; plan.push({ k: 'title', hold: F(1.25, 0.95, 1.9) }); }
  I.points.forEach((p, i) => {
    fixed += mt.pin + mt.thr;
    plan.push({ k: 'point', i, read: F(0.86, 0.68, 1.06), photo: F(0.6, 0.42, 1.0) });
  });
  plan.push({ k: 'final', hold: F(0.35, 0.25, 9) });
  const base = flex.reduce((a, o) => a + o.b, 0);
  const room = Tc - fixed;
  let f = room / base;
  flex.forEach((o) => { o.v = clamp(o.b * f, o.lo, o.hi); });
  // 余り（足りなければ不足）を最後の写真で受ける。最後の写真が最小を割るときは、ほかの所を最小まで縮める
  const sum = () => flex.reduce((a, o) => a + o.v, 0);
  const fin = plan[plan.length - 1].hold;
  fin.v = Math.max(fin.lo, fin.v + (room - sum()));
  let over = sum() - room;
  for (const o of flex) { if (over <= 1e-6) break; if (o === fin) continue; const c = Math.min(over, o.v - o.lo); o.v -= c; over -= c; }
  if (over > 1e-6) fin.v = Math.max(0.1, fin.v - over);
  // 区間に並べる
  let t = 0;
  for (const p of plan) {
    if (p.k === 'open') {
      const beats = Array.from({ length: OP.n }, (_, k) => k * mt.step);
      segs.push({ k: 'open', t0: 0, t1: p.ent + p.hold.v, beats, OP });
      t = p.ent + p.hold.v;
      segs.push({ k: 'thr', t0: t, t1: t + mt.thr, from: 'open' });
      t += mt.thr;
    } else if (p.k === 'hero') { segs.push({ k: 'hero', t0: t, t1: t + p.hold.v }); t += p.hold.v; }
    else if (p.k === 'title') { segs.push({ k: 'title', t0: t, t1: t + mt.slide + p.hold.v, slide: mt.slide }); t += mt.slide + p.hold.v; }
    else if (p.k === 'point') {
      const P0 = beatPlan(I.points[p.i].value);
      segs.push({ k: 'point', i: p.i, t0: t, t1: t + mt.pin + p.read.v, pin: mt.pin, P0 });
      t += mt.pin + p.read.v;
      segs.push({ k: 'thr', t0: t, t1: t + mt.thr, from: 'point', i: p.i });
      t += mt.thr;
      segs.push({ k: 'pphoto', i: p.i, t0: t, t1: t + p.photo.v });
      t += p.photo.v;
    } else segs.push({ k: 'final', t0: t, t1: Math.max(t + 0.05, Tc) });
  }
  return { Tc, D, segs, mt, OP, titlePanel, giant: giantOf(I, kind) };
}
const segAt = (T, t) => T.segs.find((s) => t >= s.t0 && t < s.t1) || T.segs[T.segs.length - 1];
const prevOf = (T, s) => T.segs[T.segs.indexOf(s) - 1];
const nextOf = (T, s) => T.segs[T.segs.indexOf(s) + 1];
// 締めの中の打点（締めの頭からの秒）
const CL = { iris: 0.45, giant: 0.34, title: 0.6, rest: 0.78, hook: 0.9, breathe: 1.25 };

function cuesOf(input, kind, Tc, D) {
  const I = normOf(input, kind), M = moodOf(I), T = times(I, M, Tc, D, kind);
  const hit = M.key === 'genki' ? 'thud' : M.key === 'joushitsu' ? 'swish' : 'pop';
  const c = [];
  for (const s of T.segs) {
    if (s.k === 'open') s.beats.forEach((b, k) => c.push({ t: b + (M.key === 'joushitsu' ? 0.02 : T.mt.land * 0.5), k: M.key === 'joushitsu' ? (k ? 'tap' : 'swish') : k === s.beats.length - 1 && M.key === 'genki' ? 'thud' : M.key === 'genki' ? 'thudS' : 'pop' }));
    if (s.k === 'thr') c.push({ t: s.t0 + 0.02, k: 'whoosh' });
    if (s.k === 'title') { c.push({ t: s.t0, k: 'swish' }); c.push({ t: s.t0 + s.slide + 0.08, k: M.key === 'genki' ? 'thudS' : 'tap' }); }
    if (s.k === 'point') c.push({ t: s.t0 + s.pin * 0.6, k: isPriceRow(I.points[s.i]) ? (M.key === 'joushitsu' ? 'tap' : 'stamp') : M.key === 'genki' ? 'thud' : 'tap' });
  }
  c.push({ t: Tc + 0.02, k: 'whoosh' });
  if (T.giant) c.push({ t: Tc + CL.giant + 0.06, k: M.key === 'genki' ? 'thud' : M.key === 'joushitsu' ? 'tap' : 'stamp' });
  if (I.title && !(T.giant && T.giant.k === 'title')) c.push({ t: Tc + CL.title + 0.04, k: 'tap' });
  void hit;
  // 近すぎる打点は後ろを落とす（0.09秒未満）
  const out = [];
  c.filter((x) => x.t < D - 0.05).sort((a, b) => a.t - b.t).forEach((x) => { if (!out.length || x.t - out[out.length - 1].t >= 0.09) out.push(x); });
  return out;
}
function checkOf(input, kind, Tc, D) {
  const I = normOf(input, kind), M = moodOf(I), T = times(I, M, Tc, D, kind);
  const out = [];
  for (const s of T.segs) {
    const m = (s.t0 + s.t1) / 2;
    if (s.k === 'open') { out.push({ t: 0.06, why: '0コマ目・最初の字が入る' }); out.push({ t: s.t1 - 0.1, why: '冒頭の一言がそろった（文字の窓）' }); }
    if (s.k === 'thr') out.push({ t: s.t0 + (s.t1 - s.t0) * 0.55, why: '文字の窓をくぐる途中' });
    if (s.k === 'hero') out.push({ t: m, why: '写真が主役' });
    if (s.k === 'title') out.push({ t: s.t1 - 0.15, why: '色面に名前・写真は見せ場へ' });
    if (s.k === 'point') out.push({ t: s.t1 - 0.1, why: `要点${s.i + 1}の巨大な文字` });
    if (s.k === 'pphoto') out.push({ t: m, why: `要点${s.i + 1}のあとの写真` });
  }
  out.push({ t: Tc + 0.25, why: '締め・写真が窓に縮む' }, { t: Tc + 1.3, why: '締め・入り切った所' }, { t: D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, D - 0.04).toFixed(2) }));
}

// ---------- 色 ----------
const toHex = (s) => { if (String(s).startsWith('#')) return s; const m = String(s).match(/\d+/g) || [0, 0, 0]; return '#' + m.slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join(''); };
const mixHex = (a, b, k) => { const x = hexRgb(a), y = hexRgb(b); return '#' + x.map((v, i) => Math.round(lerp(v, y[i], k)).toString(16).padStart(2, '0')).join(''); };
function colorsOf(P, M) {
  const dark = luminance(P.ink) < 0.06 ? P.ink : mixHex(P.ink, '#000000', 0.45);
  const cream = mixHex(P.bg, '#FFFFFF', 0.35);
  // 締めと色面の主の色（雰囲気）: 元気=accent・やさしい=生成り・上質=濃い面
  const main = M.key === 'genki' ? P.accent : M.key === 'joushitsu' ? dark : cream;
  const alt = M.key === 'genki' ? cream : M.key === 'joushitsu' ? cream : P.accent;
  return { dark, cream, main, alt };
}
// 色面の上の大きな字の色（大きい字は 3:1 以上。やさしい・上質の明るい面は accent が読めれば accent）
function inkFor(face, P, M, big = true) {
  const t = textOn(face, P.ink);
  if (big && M.key !== 'genki' && contrast(P.accent, face) >= 3 && luminance(face) > 0.3) return P.accent;
  return t;
}
// 写真の主役の明るさ（相対輝度の平均）。文字の窓の地を、写真と明暗が離れる色にするため
const lumCache = new WeakMap();
function photoLum(A, r) {
  if (lumCache.has(A)) return lumCache.get(A);
  let v = 0.5;
  try {
    const c = A.tiny, x = c.getContext('2d');
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let s = 0, n = 0;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const fx = (i + 0.5) / c.width, fy = (j + 0.5) / c.height;
      if (fx < r.x || fx > r.x + r.w || fy < r.y || fy > r.y + r.h) continue;
      const o = (j * c.width + i) * 4;
      const lin = (q) => { q /= 255; return q <= 0.03928 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; };
      s += 0.2126 * lin(d[o]) + 0.7152 * lin(d[o + 1]) + 0.0722 * lin(d[o + 2]); n++;
    }
    if (n) v = s / n;
  } catch (e) { /* 読めない画像は真ん中の明るさ */ }
  lumCache.set(A, v);
  return v;
}
const cr = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function windowFace(C, P, M, lp) {
  const order = M.key === 'genki' ? [P.accent, C.dark, C.cream] : M.key === 'joushitsu' ? [C.dark, C.cream, P.accent] : [C.cream, P.accent, C.dark];
  let best = order[0], bv = 0;
  for (const f of order) { const v = cr(luminance(f), lp); if (v >= 2.4) return f; if (v > bv) { bv = v; best = f; } }
  return best;
}

// ---------- 大きな文字の組み ----------
const bigFace = (M) => M.head;
const LS = (M) => (M.key === 'joushitsu' ? 0.06 : 0);
const GAP = (M) => (M.key === 'joushitsu' ? 1.1 : 0.96);
// lines を box に一番大きく組む。perChar で縦長の画面なら1字1行（縦に積む）。items は打点ごと（1字ずつ／1行ずつ）
function bigLayout(ctx, plan, M, box, { allowV = true, F = bigFace(M), maxS = 1e9 } = {}) {
  const ls = LS(M), gap = GAP(M);
  const vert = allowV && plan.perChar && box.h > box.w * 1.15;
  const lines = vert ? [...plan.lines[0]] : plan.lines;
  const wmax = wOf(ctx, lines, F, 100, ls);
  const s = Math.max(8, Math.min(maxS, (box.w / wmax) * 100, box.h / (lines.length * gap)));
  // 縦組み（列）: かなと漢字だけの長い行が横組みで小さくなるとき、行を右から左への列にして画面の高さいっぱいに組む
  if (allowV && !vert && box.h > box.w * 1.15 && plan.lines.length <= 3 && plan.lines.every((l) => !/[0-9A-Za-z０-９]/.test(l))) {
    const nMax = Math.max(...plan.lines.map((l) => [...l].length));
    const sv = Math.min(maxS, box.h / nMax, box.w / (plan.lines.length * 1.18));
    if (sv > s * 1.3) {
      const colW = sv * 1.18, W = plan.lines.length * colW;
      const top = box.y + (box.h - nMax * sv) / 2;
      const xr = box.x + box.w / 2 + W / 2 - colW / 2;
      const vitems = plan.lines.map((ln, i) => {
        const n = [...ln].length;
        return { s: ln, v: true, x: xr - i * colW, base: top + (n * sv) / 2 + sv * 0.36, w: sv, h: n * sv, top };
      });
      return { s: sv, F, ls: 0, items: vitems, bbox: { x: xr - (plan.lines.length - 1) * colW - sv / 2, y: top, w: (plan.lines.length - 1) * colW + sv, h: nMax * sv }, vert: true, gap: 1, cols: true };
    }
  }
  const H = lines.length * s * gap;
  const y0 = box.y + (box.h - H) / 2;
  const cx = box.x + box.w / 2;
  const items = [];
  setF(ctx, s, F, ls * s);
  lines.forEach((ln, i) => {
    const base = y0 + s * (gap / 2 + 0.36) + i * s * gap;
    const lw = ctx.measureText(ln).width - ls * s;
    if (!vert && plan.perChar) {
      let x = cx - lw / 2;
      [...ln].forEach((ch) => { const cw = ctx.measureText(ch).width; items.push({ s: ch, x: x + (cw - ls * s) / 2, base, w: cw - ls * s }); x += cw; });
    } else items.push({ s: ln, x: cx, base, w: lw });
  });
  let bx0 = 1e9, bx1 = -1e9;
  items.forEach((it) => { bx0 = Math.min(bx0, it.x - it.w / 2); bx1 = Math.max(bx1, it.x + it.w / 2); });
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  return { s, F, ls, items, bbox: { x: bx0, y: y0, w: bx1 - bx0, h: H }, vert, gap };
}
const V_ROT = 'ー－—〜～…‥';
const V_SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ';
function glyph(c, it, lay) {
  if (it.v) {
    // 縦の列: 1字ずつ上から。「ー」などは90度回す。小さい字は右上へ寄せる
    setF(c, lay.s, lay.F);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const s = lay.s, y0 = it.base - s * 0.36 - it.h / 2;
    [...it.s].forEach((ch, k) => {
      const cy = y0 + (k + 0.5) * s;
      c.save(); c.translate(it.x, cy);
      if (V_ROT.includes(ch)) c.rotate(Math.PI / 2);
      else if (V_SMALL.includes(ch)) c.translate(s * 0.1, -s * 0.1);
      c.fillText(ch, 0, s * 0.36);
      c.restore();
    });
    return;
  }
  setF(c, lay.s, lay.F, lay.ls * lay.s);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(it.s, it.x + (lay.ls * lay.s) / 2, it.base);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
}
// 1つの打点の入り方（age=打点からの秒）。雰囲気で変わる。返り値 null は「まだ出ていない」
function entryOf(M, age, idx, lay) {
  if (age < 0) return null;
  const r = rng(31 + idx * 7)();
  if (M.key === 'genki') {
    // 強く叩き込む: 大きい所から落ちて行き過ぎて戻る・少し傾く
    const k = clamp(age / 0.12);
    const s = k < 1 ? lerp(2.3, 0.92, ease.outCubic(k)) : 1 - 0.08 * Math.exp(-14 * (age - 0.12)) * Math.cos(26 * (age - 0.12));
    return { s, rot: (r - 0.5) * 0.09 * (1 - 0.4 * clamp(age / 0.4)), dy: 0, a: clamp(age / 0.03), clip: false };
  }
  if (M.key === 'joushitsu') {
    // 行の下から滑り込む（フェードしない）
    const k = ease.outExpo(clamp(age / 0.5));
    return { s: 1, rot: 0, dy: (1 - k) * lay.s * 1.05, a: 1, clip: true };
  }
  // やさしい: 小さい所から柔らかく弾む
  const k = clamp(age / 0.3);
  return { s: k < 1 ? ease.outBack(k, 2.0) : 1, rot: (r - 0.5) * 0.03, dy: 0, a: clamp(age / 0.06), clip: false };
}
// items を打点の時刻で描く。beatT(i) は i 番目の打点の時刻
function paintItems(c, lay, M, t, beatT) {
  lay.items.forEach((it, i) => {
    const e = entryOf(M, t - beatT(i), i, lay);
    if (!e || e.a <= 0) return;
    c.save();
    c.globalAlpha *= e.a;
    if (e.clip) { c.beginPath(); if (it.v) c.rect(it.x - lay.s * 0.7, it.base - lay.s * 0.36 - it.h / 2 - lay.s * 0.1, lay.s * 1.4, it.h + lay.s * 0.2); else c.rect(it.x - it.w, it.base - lay.s * 1.0, it.w * 2, lay.s * 1.2); c.clip(); }
    const cy = it.base - lay.s * 0.36;
    c.translate(it.x, cy + e.dy); c.rotate(e.rot); c.scale(e.s, e.s); c.translate(-it.x, -cy);
    glyph(c, it, lay);
    c.restore();
  });
}

// ---------- 文字の窓（文字の形に写真を切り抜く） ----------
const layers = new Map();
function layerFor(w, h) {
  const k = w + 'x' + h;
  if (!layers.has(k)) { if (layers.size > 4) layers.clear(); layers.set(k, makeCanvas(Math.round(w), Math.round(h))); }
  return layers.get(k);
}
// paint(c) が白で描いた形の中にだけ写真（cam）を映して ctx に重ねる。tune: 写真を地から離す薄い色
function windowPaint(ctx, L, A, P, paint, cam, tune, alpha = 1) {
  const cv = layerFor(L.w, L.h), x = cv.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, cv.width, cv.height);
  x.save(); x.fillStyle = '#FFFFFF'; paint(x); x.restore();
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = P.bg; x.fillRect(0, 0, cv.width, cv.height);
  x.globalCompositeOperation = 'source-atop';
  x.save(); camTransform(x, A, cam); x.drawImage(A.img, 0, 0, A.iw, A.ih); x.restore();
  if (tune) { x.fillStyle = tune; x.fillRect(0, 0, cv.width, cv.height); }
  x.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalAlpha *= alpha; ctx.drawImage(cv, 0, 0); ctx.restore();
}
// 窓をくぐる起点: 字の線の一番太い所のうち、主役の中心に近い所（縮小した形で距離を測る。組みごとに覚えておく）
const anchors = new Map();
function anchorOf(lay, L, target, key) {
  if (anchors.has(key)) return anchors.get(key);
  const q = 8, W = Math.max(8, Math.round(L.w / q)), H = Math.max(8, Math.round(L.h / q));
  const cv = makeCanvas(W, H), x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  x.scale(1 / q, 1 / q); x.fillStyle = '#fff';
  lay.items.forEach((it) => glyph(x, it, lay));
  const d = x.getImageData(0, 0, W, H).data;
  const D = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) D[i] = d[i * 4] > 127 ? 1e6 : 0;
  // 2回なめる距離（チェス盤＋斜め）
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i; if (!D[o]) continue; let v = D[o]; if (i) v = Math.min(v, D[o - 1] + 1); if (j) v = Math.min(v, D[o - W] + 1); if (i && j) v = Math.min(v, D[o - W - 1] + 1.41); if (j && i < W - 1) v = Math.min(v, D[o - W + 1] + 1.41); if (i === 0 || j === 0) v = Math.min(v, 1); D[o] = v; }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const o = j * W + i; if (!D[o]) continue; let v = D[o]; if (i < W - 1) v = Math.min(v, D[o + 1] + 1); if (j < H - 1) v = Math.min(v, D[o + W] + 1); if (i < W - 1 && j < H - 1) v = Math.min(v, D[o + W + 1] + 1.41); if (j < H - 1 && i) v = Math.min(v, D[o + W - 1] + 1.41); if (i === W - 1 || j === H - 1) v = Math.min(v, 1); D[o] = v; }
  let mx = 0; for (let i = 0; i < W * H; i++) mx = Math.max(mx, D[i]);
  let best = null, bd = 1e9;
  const tx = target.x / q, ty = target.y / q;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = D[j * W + i];
    if (v < mx * 0.7) continue;
    const dd = Math.hypot(i - tx, j - ty) - v * 2;
    if (dd < bd) { bd = dd; best = { x: (i + 0.5) * q, y: (j + 0.5) * q, depth: v * q }; }
  }
  if (!best) best = { x: L.w / 2, y: L.h / 2, depth: lay.s * 0.08 };
  const far = Math.max(...[[0, 0], [L.w, 0], [0, L.h], [L.w, L.h]].map(([a, b]) => Math.hypot(a - best.x, b - best.y)));
  best.end = clamp((far / Math.max(2, best.depth * 0.8)) * 1.15, 4, 90);
  if (anchors.size > 40) anchors.clear();
  anchors.set(key, best);
  return best;
}
// くぐる途中の文字の拡大（k=0〜1）。起点のまわりに指数で大きくなる
function throughXf(c, an, k) {
  const S = Math.exp(Math.log(an.end) * k);
  c.translate(an.x, an.y); c.scale(S, S); c.translate(-an.x, -an.y);
}
const thrK = (s, t) => { const x = prog(t, s.t0, s.t1 - s.t0); return x * x * (1.6 - 0.6 * x); };

// ---------- 写真のカメラ ----------
function subRectPx(A, I) { return { w: I.subject.w * A.iw, h: I.subject.h * A.ih, cx: I.subject.x + I.subject.w / 2, cy: I.subject.y + I.subject.h / 2 }; }
// 主役が box を覆うように置く（文字の窓の中に主役が来る）
function coverCam(A, L, I, box) {
  const r = subRectPx(A, I);
  let s = Math.max(box.w / r.w, box.h / r.h) * 0.92;
  s = clamp(s, Math.max(L.w / A.iw, L.h / A.ih) * 0.6, L.cap * 1.1);
  return { cx: r.cx, cy: r.cy, s, ax: box.x + box.w / 2, ay: box.y + box.h / 2, r: 0 };
}
// 主役が box の中に収まる（締めの窓）
function fitCam(A, I, box, margin = 0.06, sub = I.subject) {
  const sw = sub.w * A.iw, sh = sub.h * A.ih;
  const s = Math.max(Math.min((box.w * (1 - margin * 2)) / sw, (box.h * (1 - margin * 2)) / sh), Math.max(box.w / A.iw, box.h / A.ih));
  const iw = A.iw * s, ih = A.ih * s;
  const cx = clamp(sub.x + sub.w / 2, box.w / 2 / iw, 1 - box.w / 2 / iw), cy = clamp(sub.y + sub.h / 2, box.h / 2 / ih, 1 - box.h / 2 / ih);
  return { cx, cy, s, ax: box.x + box.w / 2, ay: box.y + box.h / 2, r: 0 };
}
const push = (c, k, z = 0.06) => ({ ...c, s: c.s * (1 + z * k) });
// 見せ場の並び（product: details、shop: details と door）
function targetsOf(I, kind) {
  if (kind === 'shop') return { title: I.door, list: [...I.details, I.door] };
  return { title: I.details[0], list: I.details.length > 1 ? I.details.slice(1) : I.details };
}

// ---------- 写真だけの時間の印: 直前の言葉の巨大な文字が、画面の端に切れて流れる ----------
function edgeType(ctx, L, M, text, face, side, t, t0, band) {
  if (!text) return;
  const lines = chunkWord(text);
  const line = lines.join('');
  if (!line) return;
  const F = bigFace(M);
  const s = Math.min(band ? band.h * 2.2 : L.h > L.w * 1.15 ? L.w * 0.42 : L.w * 0.3, L.w * 0.5);
  const vis = s * 0.42;
  const tw = wOf(ctx, [line], F, s, LS(M));
  const sp = L.u * 0.1 * (M.key === 'genki' ? 1.6 : M.key === 'joushitsu' ? 0.7 : 1);
  const x = L.w * 0.5 - tw * 0.18 - (t - t0) * sp;
  ctx.save();
  ctx.fillStyle = face;
  setF(ctx, s, F, LS(M) * s);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  // 下の端: 字の上の4割だけ見える／上の端: 字の下の4割だけ見える
  const top = band ? band.y : side === 'bottom' ? L.h - vis : 0, bh = band ? band.h : vis;
  const base = side === 'bottom' ? top + bh * 0.12 + s * 0.78 : top + bh * 0.88 - s * 0.06;
  ctx.fillText(line, x, base);
  ctx.fillText(line, x + tw + s * 0.5, base);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}
// 写真が主役の時間の置き方: 主役を切らずに画面の幅を覆う。高さが余れば、その帯は色面にして巨大な文字を切れた形で置く
function heroBand(A, L, I) {
  const sw = I.subject.w * A.iw, sh = I.subject.h * A.ih;
  const cover = Math.max(L.w / A.iw, L.h / A.ih);
  const s = Math.max(Math.min(cover, (L.w * 0.995) / sw, (L.h * 0.9) / sh), L.w / A.iw);
  const iw = A.iw * s, ih = A.ih * s;
  const x = clamp(L.w / 2 - (I.subject.x + I.subject.w / 2) * iw, L.w - iw, 0);
  const side = I.subject.y < 0.12 && I.subject.y + I.subject.h < 0.85 ? 'bottom' : 'top';
  let y;
  if (ih >= L.h - 1) y = clamp(L.h / 2 - (I.subject.y + I.subject.h / 2) * ih, L.h - ih, 0);
  else y = side === 'top' ? L.h - ih : 0;
  const band = ih < L.h - 1 ? (side === 'top' ? { y: 0, h: L.h - ih } : { y: ih, h: L.h - ih }) : null;
  return { cam: { cx: 0.5, cy: 0.5, s, ax: x + iw / 2, ay: y + ih / 2, r: 0 }, band, side };
}
function edgeSide(L) {
  // 主役から遠い方の端（主役の上下の空きの大きい方）
  const top = L.sub.y, bot = L.h - (L.sub.y + L.sub.h);
  return bot >= top ? 'bottom' : 'top';
}

// ---------- 締め（この型専用） ----------
function closeLay(ctx, L, A, I, M, P, C, T, kind) {
  const { w, h, u } = L;
  const face = C.main;
  const ink = inkFor(face, P, M);
  const sub = textOn(face, P.ink);
  const tall = h > w * 1.2;
  // 窓の形: 主役の縦横比（画面上）が丸に近ければ丸、横長・縦長・上質なら角丸の四角
  const ar = (I.subject.w * A.iw) / (I.subject.h * A.ih);
  // 丸は、写真が丸を覆う大きさのまま主役が丸の幅に収まるときだけ（店の正面・横長の写真の主役は角丸の窓）
  const round = M.key !== 'joushitsu' && ar > 0.72 && ar < 1.4 && Math.max(I.subject.w * A.iw, I.subject.h * A.ih) <= Math.min(A.iw, A.ih);
  const G = T.giant;
  const gText = !G ? '' : G.k === 'price' || G.k === 'point' ? I.points[G.i].value : I.title;
  const pr = G && G.k === 'price' ? parsePrice(I.points[G.i].value) : null;
  const restPts = I.points.filter((_, i) => !(G && (G.k === 'price' || G.k === 'point') && G.i === i)).map((p) => p.value.replace(/\n/g, ' '));
  const showTitle = I.title && !(G && G.k === 'title');
  const safe = { x: w * 0.06, y: h * 0.105, w: w * 0.88, h: h * 0.765 };
  const out = { face, ink, sub, round, pr, gText, restPts, showTitle };
  // 巨大な文字の組み
  const gF = pr ? M.num : bigFace(M);
  const giantLay = (maxW, maxH) => {
    if (!G) return null;
    if (pr) {
      const wN = wOf(ctx, [pr.num], M.num, 100), wS = (pr.pre ? wOf(ctx, [pr.pre], M.head, 100) : 0) + (pr.post ? wOf(ctx, [pr.post], M.head, 100) : 0);
      const s = Math.min((maxW / (wN + 0.34 * wS + 6)) * 100, maxH / 0.98);
      return { k: 'price', s, h: s * 0.98, w: ((wN + 0.34 * wS) * s) / 100 };
    }
    const lay = bigLayout(ctx, { lines: chunkWord(gText), perChar: false }, M, { x: 0, y: 0, w: maxW, h: maxH }, { allowV: false, F: gF });
    return { k: 'text', lay, s: lay.s, h: lay.bbox.h, w: lay.bbox.w };
  };
  const titleLines = showTitle ? chunkWord(I.title) : [];
  const oneT = titleLines.join('');
  const titleStr = titleLines.length && wOf(ctx, [oneT], M.head, u * 0.085) <= w * 0.86 * (tall ? 1 : 0.5) ? [oneT] : titleLines.length > 2 ? [titleLines.slice(0, Math.ceil(titleLines.length / 2)).join(''), titleLines.slice(Math.ceil(titleLines.length / 2)).join('')] : titleLines.length ? [titleLines.join('')] : [];
  out.titleStr = titleStr;
  if (tall) {
    let winW = round ? w * 0.62 : w * 0.8;
    const build = (winW) => {
      let winH = round ? winW : winW / clamp(ar, 0.8, 1.7);
      if (!round && winH > h * 0.32) { winH = h * 0.32; winW = Math.min(winW, winH * clamp(ar, 0.8, 1.7)); }
      const win = { x: (w - winW) / 2, y: safe.y + u * 0.02, w: winW, h: winH };
      let y = win.y + win.h + u * 0.05;
      const tS = titleStr.length ? Math.min(u * 0.1, (safe.w / wOf(ctx, titleStr, M.head, 100)) * 100) : 0;
      const tBox = titleStr.length ? { y, s: tS, h: titleStr.length * tS * 1.12 } : null;
      if (tBox) y += tBox.h + u * 0.02;
      const restS = u * 0.05, nameS = u * 0.034;
      const restH = restPts.length ? restS * 1.3 : 0;
      const nameH = I.name ? nameRuleH([I.name.replace(/\n/g, ' ')], nameS) : 0;
      const gMaxH = safe.y + safe.h - y - restH - nameH - u * 0.04;
      const gl = giantLay(w * 0.92, Math.max(u * 0.1, gMaxH));
      const gBox = gl ? { y, h: gl.h } : null;
      if (gBox) y += gBox.h + u * 0.02;
      const rBox = restPts.length ? { y, s: restS } : null;
      if (rBox) y += restH;
      const nBox = I.name ? { y: y + u * 0.01, s: nameS } : null;
      return { win, tBox, gl, gBox, rBox, nBox, gMaxH };
    };
    let B = build(winW);
    for (let k = 0; k < 6 && B.gl && B.gl.s < u * (B.gl.k === 'price' ? 0.3 : 0.18) && winW > w * 0.45; k++) { winW *= 0.92; B = build(winW); }
    // 中身の高さで縦の真ん中へ寄せる
    const bottom = B.nBox ? B.nBox.y + nameRuleH([I.name.replace(/\n/g, ' ')], B.nBox.s) : B.rBox ? B.rBox.y + B.rBox.s * 1.3 : B.gBox ? B.gBox.y + B.gBox.h : B.win.y + B.win.h;
    const dy = Math.max(0, (safe.y + safe.h - bottom) * 0.5);
    for (const k of ['win', 'tBox', 'gBox', 'rBox', 'nBox']) if (B[k]) B[k].y += dy;
    return { ...out, ...B, tall, cx: w / 2, colX: safe.x, colW: safe.w, align: 'center' };
  }
  // 正方形・横長: 左に窓、右の列に文字
  const winS = Math.min(h * 0.6, w * 0.4);
  const win = { x: w * 0.05, y: (h - (round ? winS : winS / clamp(ar, 0.8, 1.7))) / 2, w: winS, h: round ? winS : winS / clamp(ar, 0.8, 1.7) };
  const colX = win.x + win.w + w * 0.04, colW = w * 0.95 - colX;
  let y = h * 0.12;
  const tS = titleStr.length ? Math.min(u * 0.075, (colW / wOf(ctx, titleStr, M.head, 100)) * 100) : 0;
  const tBox = titleStr.length ? { y, s: tS, h: titleStr.length * tS * 1.12 } : null;
  if (tBox) y += tBox.h + u * 0.02;
  const restS = u * 0.042, nameS = u * 0.03;
  const restH = restPts.length ? restS * 1.3 : 0, nameH = I.name ? nameRuleH([I.name.replace(/\n/g, ' ')], nameS) : 0;
  const gl = giantLay(colW, Math.max(u * 0.1, h * 0.86 - y - restH - nameH - u * 0.04));
  const gBox = gl ? { y, h: gl.h } : null;
  if (gBox) y += gBox.h + u * 0.02;
  const rBox = restPts.length ? { y, s: restS } : null;
  if (rBox) y += restH;
  const nBox = I.name ? { y: y + u * 0.01, s: nameS } : null;
  // 右の列を縦の真ん中へ
  const bottom = nBox ? nBox.y + nameH : y;
  const dy = Math.max(0, (h * 0.88 - bottom) - (bottom - h * 0.12 - (bottom - h * 0.12)) ) * 0.5;
  for (const b of [tBox, gBox, rBox, nBox]) if (b) b.y += dy;
  return { ...out, win, tBox, gl, gBox, rBox, nBox, tall, cx: colX + colW / 2, colX, colW, align: 'center' };
}
function shapePath(c, r, rad) {
  const R = Math.max(0, Math.min(rad, r.w / 2, r.h / 2));
  c.beginPath();
  c.moveTo(r.x + R, r.y); c.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, R); c.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, R);
  c.arcTo(r.x, r.y + r.h, r.x, r.y, R); c.arcTo(r.x, r.y, r.x + r.w, r.y, R); c.closePath();
}
function drawClose(ctx, L, A, I, M, P, C, T, kind, lt, fromCam) {
  const { w, h, u } = L;
  const K = closeLay(ctx, L, A, I, M, P, C, T, kind);
  ctx.fillStyle = K.face; ctx.fillRect(0, 0, w, h);
  // 窓: 画面いっぱいの写真から窓の形へ縮む
  const ki = ease.inOut(prog(lt, 0, CL.iris * M.m.slow));
  const full = { x: 0, y: 0, w, h };
  const r = { x: lerp(full.x, K.win.x, ki), y: lerp(full.y, K.win.y, ki), w: lerp(full.w, K.win.w, ki), h: lerp(full.h, K.win.h, ki) };
  const radEnd = K.round ? K.win.w / 2 : M.key === 'joushitsu' ? 0 : u * 0.05;
  const breathe = ease.inOut(prog(lt, CL.breathe, Math.max(0.5, T.D - T.Tc - CL.breathe)));
  const wBr = ease.inOut(prog(lt, CL.iris * M.m.slow, Math.max(0.5, T.D - T.Tc - CL.iris * M.m.slow)));
  const wc = push(fitCam(A, I, K.win, K.round ? 0.02 : 0.05), wBr, 0.08);
  const cam = mixCam(fromCam, wc, ki);
  ctx.save();
  shapePath(ctx, r, radEnd * ki);
  ctx.clip();
  ctx.fillStyle = P.bg; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih); ctx.restore();
  ctx.restore();
  if (M.key === 'joushitsu' && ki > 0.98) {
    // 上質: 窓の外に細い罫線を1本
    const d = u * 0.018;
    ctx.strokeStyle = rgba(K.sub, 0.7); ctx.lineWidth = Math.max(1, u * 0.002);
    ctx.strokeRect(K.win.x - d, K.win.y - d, K.win.w + 2 * d, K.win.h + 2 * d);
  }
  const at = (t0, len = 0.3) => prog(lt, t0 * M.m.slow, len * M.m.slow);
  // 冒頭の一言（小）: 窓の左上の角に貼った小さな札
  if (I.hook && !(T.giant && T.giant.k === 'title' && I.hook === I.title)) {
    const k = at(CL.hook, 0.25);
    if (k > 0) {
      const s = u * 0.046, lines = [I.hook.replace(/\n/g, '')];
      const tw = wOf(ctx, lines, M.head, s, 0.08);
      const bw = tw + s * 1.0, bh = s * 1.6;
      const bx = K.tall ? K.win.x + (K.round ? K.win.w * 0.08 : -u * 0.01) : K.win.x + u * 0.01, by = K.win.y + (K.round ? K.win.h * 0.05 : -bh * 0.35);
      const chipFace = K.face === P.accent ? (M.key === 'genki' ? C.dark : C.cream) : P.accent;
      ctx.save();
      const e = ease.outBack(k, 1.6);
      ctx.translate(bx + bw / 2, by + bh / 2); ctx.rotate(M.key === 'joushitsu' ? 0 : -0.05); ctx.scale(e, e); ctx.translate(-(bx + bw / 2), -(by + bh / 2));
      ctx.fillStyle = chipFace; shapePath(ctx, { x: bx, y: by, w: bw, h: bh }, M.key === 'joushitsu' ? 0 : bh / 2); ctx.fill();
      ctx.fillStyle = textOn(chipFace, P.ink);
      setF(ctx, s, M.head, s * 0.08); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(lines[0], bx + bw / 2 + s * 0.04, by + bh / 2 + s * 0.04);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.restore();
    }
  }
  // 名前
  if (K.tBox) {
    const k = at(CL.title, 0.35);
    if (k > 0) {
      const lines = K.titleStr;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, K.tBox.y - u * 0.01, w, K.tBox.h + u * 0.03); ctx.clip();
      ctx.fillStyle = textOn(K.face, P.ink);
      setF(ctx, K.tBox.s, M.head); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      lines.forEach((l, i) => ctx.fillText(l, K.cx, K.tBox.y + K.tBox.s * 0.9 + i * K.tBox.s * 1.12 + (1 - ease.outCubic(k)) * K.tBox.h));
      ctx.restore();
    }
  }
  // 巨大な文字（主役）
  if (K.gl) {
    const k = at(CL.giant, 0.3);
    if (k > 0) {
      const gy = K.gBox.y, gh = K.gBox.h;
      const cy = gy + gh / 2;
      const e = M.key === 'genki' ? (k < 1 ? lerp(1.9, 0.94, ease.outCubic(k)) : 1) : M.key === 'joushitsu' ? 1 : ease.outBack(k, 1.8);
      const settle = M.key === 'genki' && lt > (CL.giant + 0.3) * M.m.slow ? 1 - 0.06 * Math.exp(-12 * (lt - (CL.giant + 0.3) * M.m.slow)) * Math.cos(24 * (lt - (CL.giant + 0.3) * M.m.slow)) : 1;
      const br = 1 + 0.035 * breathe;
      const sc = (k < 1 ? e : settle) * br;
      ctx.save();
      if (M.key === 'joushitsu') { ctx.beginPath(); ctx.rect(0, gy - u * 0.02, w, gh + u * 0.04); ctx.clip(); ctx.translate(0, (1 - ease.outExpo(k)) * gh); }
      ctx.translate(K.cx, cy); ctx.scale(sc, sc); ctx.translate(-K.cx, -cy);
      ctx.globalAlpha = M.key === 'joushitsu' ? 1 : clamp(k * 4);
      ctx.fillStyle = K.ink;
      if (K.gl.k === 'price') {
        const pr = K.pr, s = K.gl.s, small = s * 0.3;
        setF(ctx, small, M.head); const preW = pr.pre ? ctx.measureText(pr.pre).width + small * 0.12 : 0; const postW = pr.post ? ctx.measureText(pr.post).width + small * 0.15 : 0;
        setF(ctx, s, M.num); const nw = ctx.measureText(pr.num).width;
        const x0 = K.cx - (preW + nw + postW) / 2, base = gy + s * 0.86;
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(pr.num, x0 + preW, base);
        setF(ctx, small, M.head);
        if (pr.pre) ctx.fillText(pr.pre, x0, base - s * 0.02);
        if (pr.post) ctx.fillText(pr.post, x0 + preW + nw + small * 0.15, base - s * 0.02);
      } else {
        const lay = K.gl.lay;
        lay.items.forEach((it) => glyph(ctx, { ...it, x: K.cx - (lay.bbox.x + lay.bbox.w / 2) + it.x, base: it.base - lay.bbox.y + gy }, lay));
      }
      ctx.restore();
    }
  }
  // 残りの要点と店の名前
  if (K.rBox) {
    const k = at(CL.rest, 0.3);
    if (k > 0) {
      ctx.save(); ctx.globalAlpha = clamp(k * 3);
      const line = K.restPts.join('　');
      const s = Math.min(K.rBox.s, (K.colW / wOf(ctx, [line], M.body, 100, 0.06)) * 100);
      ctx.fillStyle = textOn(K.face, P.ink);
      setF(ctx, s, M.body, s * 0.06); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(line, K.cx, K.rBox.y + s * 0.95 + (1 - ease.outCubic(k)) * s * 0.4);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.restore();
    }
  }
  if (K.nBox) {
    const k = at(CL.rest + 0.1, 0.3);
    if (k > 0) {
      ctx.save(); ctx.globalAlpha = clamp(k * 3);
      const nl = [I.name.replace(/\n/g, ' ')];
      const s = Math.min(K.nBox.s, (K.colW * 0.8 / wOf(ctx, nl, M.body, 100, 0.22)) * 100);
      const col = textOn(K.face, P.ink);
      drawNameRule(ctx, nl, K.cx, K.nBox.y, s, M, col, 'center', K.colW, u);
      ctx.restore();
    }
  }
}

// ---------- 絵 ----------
function drawAll(ctx, t, { w, h, input = {}, state }, kind, Tc, D) {
  const I = normOf(input, kind);
  const M = moodOf(I);
  const T = times(I, M, Tc, D, kind);
  t = clamp(t, 0, D);
  const P = palette(I.colors);
  const A = assets(input, I.colors, state);
  const L = layoutFull(w, h, A, I);
  const C = colorsOf(P, M);
  const lp = photoLum(A, I.subject);
  const wFace = windowFace(C, P, M, lp);
  const wTune = luminance(wFace) > lp ? 'rgba(20,14,8,0.14)' : 'rgba(255,255,255,0.08)';
  const altFace = wFace === C.main ? C.alt : C.main;
  const tg = targetsOf(I, kind);
  const safeBox = { x: w * 0.045, y: h * 0.105, w: w * 0.91, h: h * 0.765 };
  const half = h > w * 1.2 ? 'top' : 'left';
  const titleBoxPhoto = half === 'top' ? { x: 0, y: h * 0.5, w, h: h * 0.5 } : { x: w * 0.5, y: 0, w: w * 0.5, h };
  const full = { x: 0, y: 0, w, h };
  const camFor = (rect, box = full) => zoomCamP(A, rect, box, L.cap, Math.max(box.w / A.iw, box.h / A.ih) * 1.01);
  const ptCam = (i) => camFor(tg.list[i % tg.list.length]);
  const faceOfPoint = (i) => (i % 2 ? altFace : wFace);
  const HB = heroBand(A, L, I);
  const side = HB.side;
  L.hero = HB.cam;
  const shakeAt = (beats, amp) => { let dx = 0, dy = 0; beats.forEach((b) => { const f = Math.floor((t - b) * 30 + 1e-6); const a = amp * u; const tab = [[a, -a * 0.6], [-a * 0.7, a * 0.45], [a * 0.3, -a * 0.15]]; if (f >= 0 && f < 3) { dx += tab[f][0]; dy += tab[f][1]; } }); return [dx, dy]; };
  const u = L.u;
  // 写真の時間のカメラ（区間ごと）。締めの直前のカメラを締めに渡すので、関数にしておく
  const photoCam = (s, tt) => {
    const k = prog(tt, s.t0, s.t1 - s.t0);
    if (s.k === 'hero') return push(L.hero, ease.inOut(k), 0.05);
    if (s.k === 'pphoto') return push(ptCam(s.i), ease.inOut(k), 0.07);
    if (s.k === 'final' && s.t1 - s.t0 > 1.8 && tg.list.length) {
      // 長い写真の時間（言葉が少ない入力）: 全体 → 見せ場を順に → 全体、とゆっくり渡り歩く（止まりに見せない）
      const seq = [L.hero, ...tg.list.map((r) => camFor(r)), L.hero];
      const x = k * (seq.length - 1), i = Math.min(seq.length - 2, Math.floor(x));
      return push(mixCam(seq[i], seq[i + 1], ease.inOut(x - i)), Math.sin(Math.PI * (x - i)), 0.04);
    }
    if (s.k === 'final') { const pv = prevOf(T, s); const from = pv && pv.k === 'pphoto' ? push(ptCam(pv.i), 1, 0.07) : pv && pv.k === 'title' ? push(camFor(tg.title, titleBoxPhoto), 1, 0.08) : push(L.hero, 1, 0.05); return mixCam(from, push(L.hero, 1, 0.03), ease.inOut(clamp(k * 1.6))); }
    return L.hero;
  };
  if (t >= Tc) {
    const last = T.segs[T.segs.length - 1];
    drawClose(ctx, L, A, I, M, P, C, T, kind, t - Tc, photoCam(last, Tc - 1e-4));
    return;
  }
  const s = segAt(T, t);
  ctx.fillStyle = wFace; ctx.fillRect(0, 0, w, h);
  if (s.k === 'open' || (s.k === 'thr' && s.from === 'open')) {
    const so = s.k === 'open' ? s : prevOf(T, s);
    const lay = bigLayout(ctx, so.OP, M, safeBox);
    const wc = coverCam(A, L, I, lay.bbox);
    const beatT = (i) => so.beats[i] - 0.05;
    if (s.k === 'open') {
      const [dx, dy] = M.key === 'genki' ? shakeAt(so.beats.map((b) => b + 0.1), 0.012) : [0, 0];
      ctx.save(); ctx.translate(dx, dy);
      // 窓の写真はごくゆっくり寄る（止まりに見せない）
      windowPaint(ctx, L, A, P, (c) => paintItems(c, lay, M, t, beatT), push(wc, prog(t, 0, s.t1), 0.05), wTune);
      ctx.restore();
      if (M.key === 'joushitsu') rules(ctx, L, lay.bbox, textOn(wFace, P.ink), prog(t, 0.1, 0.6));
    } else {
      const k = thrK(s, t);
      const an = anchorOf(lay, L, { x: L.sub.x + L.sub.w / 2, y: L.sub.y + L.sub.h / 2 }, 'o|' + w + 'x' + h + '|' + so.OP.lines.join('/') + '|' + M.key + '|' + lay.s.toFixed(1));
      const cam = mixCam(push(wc, 1, 0.05), L.hero, ease.inOut(k));
      // 地の色面は最後の3割で消える（字の線が画面を覆い切れなくても写真に入る）
      ctx.fillStyle = wFace; ctx.fillRect(0, 0, w, h);
      if (k > 0.7) { ctx.save(); ctx.globalAlpha = (k - 0.7) / 0.3; ctx.save(); camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih); ctx.restore(); ctx.restore(); }
      windowPaint(ctx, L, A, P, (c) => { throughXf(c, an, k); paintItems(c, lay, M, 1e3, () => 0); }, cam, wTune, 1 - clamp((k - 0.85) / 0.15));
    }
    return;
  }
  if (s.k === 'hero' || s.k === 'pphoto' || s.k === 'final') {
    const cam = photoCam(s, t);
    const pv0 = prevOf(T, s);
    photo(ctx, L, A, P, cam, s.k === 'pphoto' ? faceOfPoint(s.i) : s.k === 'final' && pv0 && pv0.k === 'title' ? altFace : wFace);
    // この型の印: 直前の言葉の巨大な文字が端に切れて流れる
    const pv = prevOf(T, s);
    const word = s.k === 'hero' ? (T.OP ? (I.hook || I.title) : '') : s.k === 'pphoto' ? I.points[s.i].value : pv && pv.k === 'title' ? I.title : pv && pv.k === 'pphoto' ? I.points[pv.i].value : I.title;
    const faceE = s.k === 'pphoto' ? faceOfPoint(s.i) : s.k === 'final' && pv && pv.k === 'title' ? altFace : wFace;
    const kin = ease.outCubic(prog(t, s.t0, 0.22));
    // 色面の帯（写真が画面の高さを覆わないときはその余り。覆うときは端に高さ11%の帯を敷く）に、巨大な文字を切れた形で
    const bh0 = h > w * 1.15 ? h * 0.15 : h * 0.13;
    const bandR = HB.band && HB.band.h >= bh0 && s.k !== 'pphoto' ? HB.band : side === 'bottom' ? { y: h - bh0, h: bh0 } : { y: 0, h: bh0 };
    if (word) {
    ctx.save(); ctx.translate(0, (1 - kin) * (side === 'bottom' ? 1 : -1) * bandR.h * 1.2);
    ctx.fillStyle = faceE; ctx.fillRect(0, bandR.y, w, bandR.h);
    ctx.beginPath(); ctx.rect(0, bandR.y, w, bandR.h); ctx.clip();
    edgeType(ctx, L, M, word, inkFor(faceE, P, M), side, t, s.t0, bandR);
    ctx.restore();
    }
    if (s.k === 'final' && pv && pv.k === 'title') titlePanel(ctx, L, A, I, M, P, altFace, half, pv, t, true);
    return;
  }
  if (s.k === 'title') {
    // 写真は見せ場へ寄りながら、残りの半分に
    const k = prog(t, s.t0, s.t1 - s.t0);
    const from = L.hero, to = camFor(tg.title, titleBoxPhoto);
    const cam = mixCam(push(from, 1, 0.05), push(to, ease.inOut(k), 0.08), ease.inOut(clamp(k * 2.2)));
    photo(ctx, L, A, P, cam, wFace);
    titlePanel(ctx, L, A, I, M, P, altFace, half, s, t, false);
    return;
  }
  if (s.k === 'point' || (s.k === 'thr' && s.from === 'point')) {
    const sp = s.k === 'point' ? s : prevOf(T, s);
    const face = faceOfPoint(sp.i);
    const ink = inkFor(face, P, M);
    const p = I.points[sp.i];
    const pr = isPriceRow(p) ? parsePrice(p.value) : null;
    const nextCam = ptCam(sp.i);
    const ki = ease.outCubic(prog(t, sp.t0, sp.pin));
    // 色面が横から速く入る（入ってくる面に字が乗っている）
    const dir = sp.i % 2 ? -1 : 1;
    const offX = s.k === 'point' ? (1 - ki) * w * dir : 0;
    if (s.k === 'point') {
      // 下に前の写真が見えている
      const pv = prevOf(T, sp);
      photo(ctx, L, A, P, pv && pv.k === 'title' ? push(camFor(tg.title, titleBoxPhoto), 1, 0.08) : pv && pv.k === 'pphoto' ? push(ptCam(pv.i), 1, 0.07) : push(L.hero, 1, 0.05));
      if (pv && pv.k === 'title') { ctx.save(); ctx.translate(-offX * 0.35, 0); titlePanel(ctx, L, A, I, M, P, altFace, half, pv, t, true); ctx.restore(); }
    }
    ctx.save(); ctx.translate(offX, 0);
    ctx.fillStyle = face; ctx.fillRect(0, 0, w, h);
    const lay = pointLayout(ctx, L, M, p, pr, safeBox, sp.P0);
    const rd = prog(t, sp.t0 + sp.pin, Math.max(0.2, sp.t1 - sp.t0 - sp.pin));
    const breathe = 1 + 0.03 * ease.inOut(rd);
    if (s.k === 'point') {
      const age = t - (sp.t0 + sp.pin * 0.5);
      const e = entryOf(M, age, sp.i + 9, lay) || { s: 0, rot: 0, dy: 0, a: 0 };
      const cx = w / 2, cy = lay.bbox.y + lay.bbox.h / 2;
      const [dx, dy] = M.key === 'genki' ? shakeAt([sp.t0 + sp.pin * 0.5 + 0.1], 0.012) : [0, 0];
      ctx.save();
      ctx.translate(dx, dy);
      if (e.clip) { ctx.beginPath(); ctx.rect(0, lay.bbox.y - u * 0.02, w, lay.bbox.h + u * 0.04); ctx.clip(); }
      ctx.translate(cx, cy + e.dy); ctx.rotate(e.rot * 0.5); ctx.scale(e.s * breathe, e.s * breathe); ctx.translate(-cx, -cy);
      ctx.globalAlpha = e.a;
      ctx.fillStyle = ink;
      pointPaint(ctx, lay);
      ctx.restore();
      if (M.key === 'joushitsu') rules(ctx, L, lay.bbox, ink, prog(t, sp.t0 + sp.pin, 0.5));
    } else {
      // 字が窓になって、次の写真へくぐる
      const k = thrK(s, t);
      const an = anchorOf(lay, L, { x: w / 2, y: h / 2 }, 'p|' + w + 'x' + h + '|' + p.value + '|' + M.key + '|' + lay.s.toFixed(1));
      const cam = push(nextCam, 0, 0.07);
      if (k > 0.7) { ctx.save(); ctx.globalAlpha = (k - 0.7) / 0.3; photo(ctx, L, A, P, cam); ctx.restore(); }
      const cx = w / 2, cy = lay.bbox.y + lay.bbox.h / 2;
      windowPaint(ctx, L, A, P, (c) => { throughXf(c, an, k); c.translate(cx, cy); c.scale(1.03, 1.03); c.translate(-cx, -cy); pointPaint(c, lay); }, cam, luminance(face) > lp ? 'rgba(20,14,8,0.12)' : 'rgba(255,255,255,0.06)', 1 - clamp((k - 0.85) / 0.15));
    }
    ctx.restore();
  }
}
function photo(ctx, L, A, P, cam, face) {
  ctx.save();
  ctx.fillStyle = face || P.bg; ctx.fillRect(0, 0, L.w, L.h);
  camTransform(ctx, A, cam); ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
  ctx.restore();
}
// 上質: 文字の束の上下に細い罫線（左右から伸びる）
function rules(ctx, L, b, color, k) {
  if (k <= 0) return;
  const e = ease.outExpo(k), lw = Math.max(1, L.u * 0.0022);
  const len = L.w * 0.7 * e, x = (L.w - len) / 2;
  ctx.fillStyle = rgba(toHex(color), 0.75);
  ctx.fillRect(x, Math.max(L.h * 0.09, b.y - L.u * 0.03), len, lw);
  ctx.fillRect(x, Math.min(L.h * 0.9, b.y + b.h + L.u * 0.03), len, lw);
}
// 要点の巨大な文字（値段は数字を画面の幅いっぱい・単位を小さく）
function pointLayout(ctx, L, M, p, pr, box, plan) {
  if (pr) {
    const wN = wOf(ctx, [pr.num], M.num, 100), wPre = pr.pre ? wOf(ctx, [pr.pre], M.head, 100) : 0, wPost = pr.post ? wOf(ctx, [pr.post], M.head, 100) : 0;
    const k = 0.3;
    // 数字を幅いっぱいに。単位は数字の右下（入らなければ数字の下）
    let s = Math.min((box.w / (wN + k * (wPre + wPost) + 4)) * 100, box.h * 0.9);
    const lab = p.label ? p.label : '';
    const items = [];
    const H = s * 1.0;
    const y0 = box.y + (box.h - H) / 2;
    return { price: true, pr, s, small: s * k, F: M.num, ls: 0, items, bbox: { x: box.x, y: y0, w: box.w, h: H }, lab, M, cx: box.x + box.w / 2, wN, wPre, wPost };
  }
  return bigLayout(ctx, plan, M, box, { allowV: true });
}
function pointPaint(c, lay) {
  if (!lay.price) { lay.items.forEach((it) => glyph(c, it, lay)); return; }
  const { pr, s, small, M } = lay;
  setF(c, small, M.head); const preW = pr.pre ? c.measureText(pr.pre).width + small * 0.12 : 0; const postW = pr.post ? c.measureText(pr.post).width + small * 0.15 : 0;
  setF(c, s, M.num); const nw = c.measureText(pr.num).width;
  const x0 = lay.cx - (preW + nw + postW) / 2, base = lay.bbox.y + s * 0.86;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillText(pr.num, x0 + preW, base);
  setF(c, small, M.head);
  if (pr.pre) c.fillText(pr.pre, x0, base - s * 0.02);
  if (pr.post) c.fillText(pr.post, x0 + preW + nw + small * 0.15, base - s * 0.02);
}
// 名前の色面: 横から滑り込んで写真の半分を隠す。名前を大きく、上に店の名前（小）
function titlePanel(ctx, L, A, I, M, P, face, half, s, t, settled) {
  const { w, h, u } = L;
  const k = settled ? 1 : ease.outCubic(prog(t, s.t0, s.slide));
  const box = half === 'top' ? { x: 0, y: 0, w, h: h * 0.5 } : { x: 0, y: 0, w: w * 0.5, h };
  ctx.save();
  ctx.translate(-(1 - k) * (box.w + u * 0.1), 0);
  ctx.fillStyle = face; ctx.fillRect(box.x, box.y, box.w, box.h);
  // 写真との境目に、色面の濃い色の細い帯（面が写真に乗っていることを見せる）
  ctx.fillStyle = 'rgba(20,14,8,0.12)';
  if (half === 'top') ctx.fillRect(0, box.h, w, u * 0.01); else ctx.fillRect(box.w, 0, u * 0.01, h);
  const ink = inkFor(face, P, M);
  const inner = half === 'top' ? { x: w * 0.06, y: h * 0.105, w: w * 0.88, h: box.h - h * 0.105 - u * 0.05 } : { x: w * 0.04, y: h * 0.1, w: box.w - w * 0.08, h: h * 0.78 };
  let nameH = 0;
  if (I.name) {
    const nl = [I.name.replace(/\n/g, ' ')];
    const ns = Math.min(u * 0.034, (inner.w * 0.8 / wOf(ctx, nl, M.body, 100, 0.22)) * 100);
    nameH = nameRuleH(nl, ns) + u * 0.02;
    drawNameRule(ctx, nl, inner.x + inner.w / 2, inner.y, ns, M, textOn(face, P.ink), 'center', inner.w, u);
  }
  const plan = beatPlan(I.title);
  const lay = bigLayout(ctx, plan, M, { x: inner.x, y: inner.y + nameH, w: inner.w, h: inner.h - nameH }, { allowV: half !== 'top' });
  // 字は面が着いてから1行ずつ入る
  const t0 = s.t0 + s.slide * 0.6;
  const step = M.key === 'genki' ? 0.09 : 0.12;
  ctx.fillStyle = ink;
  paintItems(ctx, lay, M, settled ? 1e3 : t, (i) => t0 + i * step);
  if (M.key === 'joushitsu') rules(ctx, L, lay.bbox, ink, settled ? 1 : prog(t, t0 + 0.2, 0.5));
  ctx.restore();
}

// ---------- 書き出す口 ----------
// product: TL は slam の時刻表（締めに入る時刻 TL.tClose・尺 TL.D を同じにする）
export const product = {
  draw: (ctx, t, env, TL) => drawAll(ctx, t, env, 'product', TL.tClose, TL.D),
  cues: (input, TL) => cuesOf(input, 'product', TL.tClose, TL.D),
  checkTimes: (input, TL) => checkOf(input, 'product', TL.tClose, TL.D),
};
// shop: 締めに入る時刻と尺は shop の今の式（shop_common.js の baseTimes）
const sT = (input) => baseTimes(normShop(input));
export const shop = {
  duration: (input = {}) => sT(input).D,
  draw: (ctx, t, env) => { const b = sT(env.input || {}); return drawAll(ctx, t, env, 'shop', b.tClose, b.D); },
  cues: (input = {}) => { const b = sT(input); return cuesOf(input, 'shop', b.tClose, b.D); },
  checkTimes: (input = {}) => { const b = sT(input); return checkOf(input, 'shop', b.tClose, b.D); },
};
export const _test = { chunkWord, beatPlan, times, closeLay, layoutFull, colorsOf };

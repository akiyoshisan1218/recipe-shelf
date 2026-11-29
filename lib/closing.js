// 締めのポスター（型の共通部品。notice・product・shop が使う）。
// 写真を画面いっぱいに敷き（主役は切らない）、主役を避けた側に平らな色面（bg か accent）を置いて、文字はその色面にだけ組む。
// 写真の上にじかに字を置かない・四隅を暗くしない・ぼかした写真を地にしない。色面と写真の境目はまっすぐか、ゆるい斜め。
// 入る順: 色面が滑り込む → 商品名 → 値段（数字が下から転がって止まる）→ 残りの要点 → 店の名前 → 呼びかけ。間は0.25〜0.35秒。
// 入り切ったら静か: 写真がごくゆっくり寄り続け、光が1回だけ斜めに走る。最後のコマがそのままサムネに使える絵になる。
// 主役が大きくて色面を置く場所が無いときは、色面を下3分の1以上に置き、写真を上に詰める（色面の色の台紙に写真を載せる）。
// 書体と動きの硬さは雰囲気（I.mood）で変わる。draw は lt だけで絵が決まる。
import { clamp, lerp, prog, ease, wrapJa, rgba, roundRect, contrast, inkOn, textUnits, hexRgb, textOn, subOn } from './kit.js';
import { moodOf, faceFor } from './mood.js';
import { setF, wOf, fill, isPriceRow, parsePrice, richW, richDraw, drawNameRule, nameRuleH, shade, splitValue, richRow, isDateRow } from './parts.js';
export { setF, wOf, fill, isPriceRow, parsePrice };
// notice の締めの style（list・book・pop）の飾りだけが使う（drawSheetClosing の style つきの時だけ呼ばれる）
import { tornPts, polyPath, cutout, tape, checkMark, strokeLine, numBadge } from './acts/notice_common.js';

const NL = String.fromCharCode(10);
// 字種（ひらがな・カタカナ・漢字・英数）が変わる所でだけ切る折り返し。切れ目が無ければ null
const kindOf = (ch) => (/[ぁ-ゟ]/.test(ch) ? 1 : /[゠-ヿー]/.test(ch) ? 2 : /[一-鿿々〇]/.test(ch) ? 3 : /[A-Za-z0-9]/.test(ch) ? 4 : 5);
export function niceWrap(text, lines = 2) {
  const s = [...String(text || '')];
  if (lines < 2 || s.length < 4 || s.includes(NL)) return null;
  let best = -1, bestD = 1e9;
  for (let i = 2; i < s.length - 1; i++) {
    if (kindOf(s[i - 1]) === kindOf(s[i]) && s[i - 1] !== ' ' && s[i - 1] !== '　') continue;
    if ('、。ー・」』）)'.includes(s[i])) continue;
    const d = Math.abs(textUnits(s.slice(0, i).join('')) - textUnits(s.slice(i).join('')));
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0 || bestD > textUnits(s.join('')) * 0.5) return null;
  return [s.slice(0, best).join('').trim(), s.slice(best).join('').trim()];
}
// ---------- 時刻表（締めの頭から）。絵と音が同じ表を見る ----------
function priceIndex(I) {
  const i = I.points.findIndex(isPriceRow);
  return i >= 0 && parsePrice(I.points[i].value) ? i : -1;
}
// 締めに出す冒頭の一言（hook）。題名と同じ言葉なら出さない。最後のコマだけで何の知らせか分かるように
const sq = (v) => String(v || '').replace(/\s+/g, '');
export function hookText(I) { return I.hook && sq(I.hook) !== sq(I.title) ? I.hook : ''; }
export function closeTimes(I) {
  const M = moodOf(I), sl = M.m.slow;
  const gap = M.key === 'genki' ? 0.26 : M.key === 'joushitsu' ? 0.34 : 0.3;
  const panel = 0.42 * sl;
  const pi = priceIndex(I);
  // 最初の字は色面が定位置に着いてから入る（滑り込む色面に字を乗せて運ぶと、字が画面の端で切れる）
  let t = panel * (M.key === 'joushitsu' ? 0.85 : 0.62);
  const hook = hookText(I) ? t : null;
  if (hook != null) t += gap * 0.8;
  const title = I.title ? t : null;
  if (I.title) t += gap;
  const rows = I.points.map(() => null);
  let priceAt = null, priceStop = null;
  if (pi >= 0) { priceAt = t; rows[pi] = t; priceStop = t + 0.55; t += gap + 0.12; }
  I.points.forEach((_, i) => { if (i !== pi) { rows[i] = t; t += gap; } });
  const name = I.name ? t : null;
  if (I.name) t += gap;
  const cta = I.cta ? t : null;
  if (I.cta) t += gap;
  const lastItem = Math.max(panel, hook ?? 0, title ?? 0, ...rows.map((r) => r ?? 0), name ?? 0, cta ?? 0);
  const last = Math.max(lastItem + 0.3, priceStop ?? 0);
  return { rise: panel, panel, hook, title, rows, fall: 0.3, name, cta, pulse: null, priceAt, priceStop, last, sweep: last + 0.3, gap };
}
// 締めに要る長さ（最後の打点のあと、光が走り終えて少し見せる時間）
export const closeNeed = (I, tail = 1.35) => closeTimes(I).last + tail;
export function closeCues(I, t0) {
  const T = closeTimes(I);
  const c = [{ t: t0, k: 'swish' }];
  if (T.hook != null) c.push({ t: t0 + T.hook, k: 'tap' });
  if (T.title != null) c.push({ t: t0 + T.title, k: 'tap' });
  if (T.priceAt != null) {
    // 数字が1桁出るごとに小さな音、最後に1打
    const pi = priceIndex(I), pr = pi >= 0 ? parsePrice(I.points[pi].value) : null;
    const nd = pr ? (pr.num.match(/[0-9]/g) || []).length : 0;
    for (let k = 0; k < nd; k++) c.push({ t: t0 + T.priceAt + k * 0.07, k: 'tick' });
    c.push({ t: t0 + T.priceStop, k: 'stamp' });
  }
  T.rows.forEach((r) => { if (r != null && r !== T.priceAt) c.push({ t: t0 + r, k: 'tap' }); });
  if (T.name != null) c.push({ t: t0 + T.name, k: 'tap' });
  if (T.cta != null) c.push({ t: t0 + T.cta + 0.1, k: 'pop' });
  return c;
}

// ---------- 割り付け ----------
const SIDES = ['bottom', 'top', 'right', 'left'];
// 文字の束（上から: 店の名前／商品名／値段／残りの要点／呼びかけ）の大きさを b（基準の字の大きさ）で決める
// opts.nameHero: 題名の最後の行が店の名前（shop）。前の行（店の種類など）は小さく上に、店の名前は大きく上下に罫線
const ROW_K = 0.55;
function textModel(ctx, I, M, innerW, split = 1, u = 1080, opts = {}) {
  const pi = priceIndex(I);
  // opts.reflow: 締めの広い段では、入力の改行をほどいて組み直す（字は変えない）。店の名前は24字まで1行、題名は14字に収まれば1行
  const joined = (v) => String(v || '').split(NL).map((l) => l.trim()).filter(Boolean).join(' ');
  const N = I.name ? (opts.reflow && innerW > 700 ? wrapJa(joined(I.name), 24) : wrapJa(I.name)) : [];
  let T = [], E = [];
  if (I.title && opts.nameHero) {
    const ls = I.title.split(NL).map((l) => l.trim()).filter(Boolean);
    T = [ls[ls.length - 1]];
    E = ls.slice(0, -1).flatMap((l) => wrapJa(l));
    if (textUnits(T[0]) > 14) T = wrapJa(T[0]);
  } else if (I.title) {
    const tj = joined(I.title).replace(/([^ -~]) (?=[^ -~])/g, '$1');
    const src = opts.reflow && I.title.includes(NL) && textUnits(tj) <= 14 ? tj : I.title;
    T = split > 1 && niceWrap(src) ? niceWrap(src) : wrapJa(src);
  }
  const hero = !!opts.nameHero && T.length > 0;
  const hk = hookText(I), hj = joined(hk).replace(/([^ -~]) (?=[^ -~])/g, '$1');
  const HK = hk ? (textUnits(hj) <= 18 ? [hj] : wrapJa(hk)) : [];
  const PL = pi >= 0 ? I.points[pi].label || '' : '';
  const C = I.cta ? wrapJa(I.cta) : [];
  const pr = pi >= 0 ? parsePrice(I.points[pi].value) : null;
  // 狭い段（横の色面）では長い要点を2行に折る
  const narrow = innerW < 520;
  const rows = I.points.map((p, i) => ({ i, label: p.label, k: richRow(p, { dates: !!opts.dates }) ? ROW_K : 1, V: narrow && textUnits(p.value) > 8 && !p.value.includes(NL) ? splitValue(p.value, Math.ceil(textUnits(p.value) / 2) + 1) : splitValue(p.value) })).filter((r) => r.i !== pi);
  const rowW = (r) => Math.max(...r.V.map((l) => richW(ctx, l, M, 100, r.k, u, M.body)));
  const w = {
    N: N.length ? wOf(ctx, N, M.body, 100, 0.22) : 0,
    T: T.length ? wOf(ctx, T, M.head, 100, hero ? 0.06 : 0) : 0,
    E: E.length ? wOf(ctx, E, M.body, 100, 0.16) : 0,
    C: C.length ? wOf(ctx, C, M.body) : 0,
    HK: HK.length ? wOf(ctx, HK, M.head) : 0,
    PL: PL ? wOf(ctx, [PL], M.body, 100, 0.08) : 0,
    num: pr ? wOf(ctx, [pr.num], M.num) : 0,
    pre: pr && pr.pre ? wOf(ctx, [pr.pre], M.head) : 0,
    post: pr && pr.post ? wOf(ctx, [pr.post], M.head) : 0,
    L: rows.map((r) => (r.label ? wOf(ctx, [r.label], M.body) : 0)),
    V: rows.map(rowW),
  };
  const anyLabel = rows.some((r) => r.label);
  return (b) => {
    const s = {};
    const blocks = [];
    // 小さい字（見出し）は u の3.2%、店の名前（罫線つきの小さい字）は3.6%を下限にする（幅が足りないときだけ下回る）
    const SMIN = 0.032 * u, NMIN = 0.036 * u;
    if (N.length) { s.N = Math.min(Math.max(b * 0.4, NMIN), (innerW / w.N) * 100); blocks.push({ k: 'name', h: N.length * s.N * 1.3 + s.N * 1.5 }); }
    if (E.length) { s.E = Math.min(b * 0.5, (innerW / w.E) * 100); }
    if (T.length) {
      s.T = Math.min(b * (hero ? 1.75 : 1.22), ((hero ? innerW * 0.92 : innerW) / w.T) * 100);
      if (E.length) s.E = Math.min(s.E, s.T * 0.4);
    }
    if (HK.length) {
      // 冒頭の一言: 店の名前より大きく、題名より小さい
      s.HK = Math.min(Math.max(b * 0.62, (s.N || NMIN) * 1.2), (innerW / w.HK) * 100);
      if (s.T) s.HK = Math.min(s.HK, s.T * 0.72);
      blocks.push({ k: 'hook', h: HK.length * s.HK * 1.22 });
    }
    if (T.length) {
      const eh = E.length ? E.length * s.E * 1.3 + s.T * 0.18 : 0;
      blocks.push({ k: 'title', h: eh + T.length * s.T * 1.16 + (hero ? s.T * 0.5 : 0), eh });
    }
    if (pr) {
      const small = 0.34;
      s.P = Math.min(b * 2.25, (innerW / (w.num + small * (w.pre + w.post) + (pr.post ? 6 : 0) + (pr.pre ? 4 : 0))) * 100);
      // 値段の見出し（「時給」「初回限定」など）は数字の上に小さく
      s.PL = PL ? Math.min(Math.max(b * 0.36, SMIN), s.P * 0.32, (innerW / w.PL) * 100) : 0;
      s.Poff = PL ? s.PL * 1.35 : 0;
      // 数字の下端（カンマの尾を含む）まで段に入れる
      blocks.push({ k: 'price', h: s.Poff + s.P * 1.1 });
    }
    if (rows.length) {
      s.L = anyLabel ? Math.max(b * 0.36, SMIN) : 0;
      const labW = anyLabel ? (Math.max(...w.L) * s.L) / 100 + b * 0.3 : 0;
      s.labW = labW;
      s.R = rows.map((r, j) => Math.min(b * 0.7, ((innerW - labW) / w.V[j]) * 100));
      // 同じ段に並ぶ要点の行は、見た目の大きさをそろえる（一番小さい行に合わせる）
      s.R = s.R.map(() => Math.min(...s.R));
      if (anyLabel && s.L > Math.min(...s.R) * 0.75) {
        // 見出しは中身より大きくしない。縮めた見出しで段の幅を取り直す
        s.L = Math.min(...s.R) * 0.75;
        s.labW = (Math.max(...w.L) * s.L) / 100 + b * 0.25;
        s.R = rows.map((r, j) => Math.min(b * 0.7, ((innerW - s.labW) / w.V[j]) * 100));
        s.R = s.R.map(() => Math.min(...s.R));
      }
      s.rowsH = rows.reduce((a, r, j) => a + r.V.length * s.R[j] * 1.28, 0) + (rows.length - 1) * b * 0.16;
    }
    let ctaInline = false;
    if (C.length) {
      s.C = Math.min(Math.max(b * 0.46, SMIN), ((innerW - b * 0.9) / w.C) * 100);
      // 値段の右に呼びかけの札が収まるなら、同じ段に置く（縦の段を1つ減らして字を大きくする）
      if (pr) {
        const pw = ((w.num + 0.34 * (w.pre + w.post)) * s.P) / 100 + s.P * 0.3;
        const cw = (w.C * s.C) / 100 + s.C * 1.6, chh = C.length * s.C * 1.25 + s.C * 0.95;
        if (M.align !== 'center' && pw + cw + b * 0.4 <= innerW && chh <= s.P * 1.02) ctaInline = { x: pw + b * 0.4 };
      }
    }
    // 値段の右に要点が収まるなら同じ段に置く（縦の段を1つ減らして字を大きくする・色面の右半分を空けない）
    let rowsInline = false;
    if (pr && rows.length && !ctaInline && M.align !== 'center') {
      const pw = ((w.num + 0.34 * (w.pre + w.post)) * s.P) / 100 + s.P * 0.3;
      const rw = (s.labW || 0) + Math.max(...rows.map((r, j) => (w.V[j] * s.R[j]) / 100));
      if (pw + b * 0.4 + rw <= innerW && s.rowsH <= s.P * 0.98) rowsInline = { x: pw + b * 0.4 };
    }
    if (rows.length && !rowsInline) blocks.push({ k: 'rows', h: s.rowsH });
    if (C.length && !ctaInline) blocks.push({ k: 'cta', h: C.length * s.C * 1.25 + s.C * 0.95 });
    const gap = b * 0.36;
    const h = blocks.reduce((a, x) => a + x.h, 0) + Math.max(0, blocks.length - 1) * gap;
    return { s, blocks, h, gap, N, T, E, C, pr, rows, w, hero, ctaInline, rowsInline, HK, PL };
  };
}
// 実際に組まれる大きさ（幅で縮んだ項目を含む）を b の単位に戻した平均。案の比べ合いに使う
function effSize(T, b) {
  const s = T.s, v = [];
  if (s.T) v.push(s.T / (T.hero ? 1.75 : 1.22));
  if (s.P) v.push(s.P / 2.25);
  if (s.R && s.R.length) v.push(s.R.reduce((a, x) => a + x, 0) / s.R.length / 0.7);
  return v.length ? Math.min(b, v.reduce((a, x) => a + x, 0) / v.length) : b;
}
function fitText(model, availH, bMax) {
  let lo = 2, hi = bMax;
  if (model(hi).h <= availH) return hi;
  for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (model(m).h <= availH) lo = m; else hi = m; }
  return lo;
}
function regions(side, f, w, h, sl, pad) {
  const top = 0.1 * h, bot = 0.88 * h;
  if (side === 'bottom') {
    const e = h * (1 - f);
    return { photo: { x: 0, y: 0, w, h: e + sl }, text: { x: pad, y: e + sl + pad * 0.55, w: w - 2 * pad, h: bot - (e + sl + pad * 0.55) }, edge: e };
  }
  if (side === 'top') {
    const e = h * f;
    return { photo: { x: 0, y: e - sl, w, h: h - e + sl }, text: { x: pad, y: top, w: w - 2 * pad, h: e - sl - pad * 0.55 - top }, edge: e };
  }
  if (side === 'right') {
    const e = w * (1 - f);
    return { photo: { x: 0, y: 0, w: e + sl, h }, text: { x: e + sl + pad * 0.6, y: top, w: w - e - sl - pad * 1.6, h: bot - top }, edge: e };
  }
  const e = w * f;
  return { photo: { x: e - sl, y: 0, w: w - e + sl, h }, text: { x: pad, y: top, w: e - sl - pad * 1.6, h: bot - top }, edge: e };
}
// 主役と文字を置いてよい範囲: 上10%〜下12%（SNS のボタンが重なる帯）の内側。写真はこの外まで敷いてよい
export const safeRect = (w, h) => ({ x: 0.02 * w, y: 0.1 * h, w: 0.96 * w, h: 0.78 * h });
const inter = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }; };
// 主役 sub（画像の割合）が Rs（写真の範囲 ∩ 安全域）に余白つきで収まり、写真が R を覆う大きさ
function photoFit(A, sub, R, margin = 0.04, Rs = R) {
  const cover = Math.max(R.w / A.iw, R.h / A.ih);
  const fit = Rs.w > 0 && Rs.h > 0 ? Math.min((Rs.w * (1 - margin * 2)) / (sub.w * A.iw), (Rs.h * (1 - margin * 2)) / (sub.h * A.ih)) : 0;
  return { cover, fit, ok: cover <= fit };
}
// 主役の中心を Rs の中心へ。写真が R を覆うよう端を外へ出さない。inside は主役が Rs に収まったか
function placePhoto(A, sub, R, s, Rs = R) {
  const iw = A.iw * s, ih = A.ih * s;
  const want = (start, len, total, c, l) => start + len / 2 - (c + l / 2) * total;
  let x = want(Rs.x, Rs.w, iw, sub.x, sub.w), y = want(Rs.y, Rs.h, ih, sub.y, sub.h);
  if (iw >= R.w) x = clamp(x, R.x + R.w - iw, R.x); else x = R.x + (R.w - iw) / 2;
  if (ih >= R.h) y = clamp(y, R.y + R.h - ih, R.y); else y = R.y + (R.h - ih) / 2;
  const sx = x + sub.x * iw, sy = y + sub.y * ih, tol = 1;
  const inside = sx >= Rs.x - tol && sy >= Rs.y - tol && sx + sub.w * iw <= Rs.x + Rs.w + tol && sy + sub.h * ih <= Rs.y + Rs.h + tol;
  return { x, y, w: iw, h: ih, inside };
}
// 覆う大きさから収まる大きさまでの間で、主役が Rs に入る大きさを探す（prefer に近い順）
function fitInside(A, sub, R, Rs, pf, prefer) {
  const lo = pf.cover, hi = pf.fit * 0.98;
  const tries = [prefer];
  for (let k = 1; k <= 8; k++) { tries.push(prefer + ((hi - prefer) * k) / 8); tries.push(prefer - ((prefer - lo) * k) / 8); }
  for (const s of tries) { if (s < lo - 1e-9 || s > hi + 1e-9) continue; const p = placePhoto(A, sub, R, s, Rs); if (p.inside) return s; }
  return null;
}
const cache = new Map();
export function closeLayout(ctx, L, I, A, opts = {}) {
  const M = moodOf(I);
  const sub = I.subject || I.start || { x: 0.15, y: 0.2, w: 0.7, h: 0.6 };
  const key = JSON.stringify([L.w, L.h, A.iw, A.ih, sub, I.title, I.points, I.name, I.cta, M.key, !!opts.nameHero,
    typeof document !== 'undefined' && document.fonts ? document.fonts.status : '']);
  if (cache.has(key)) return cache.get(key);
  const { w, h } = L, u = Math.min(w, h);
  const pad = 0.075 * w;
  const bMax = 0.13 * u, bWant = 0.115 * u;
  const SAFE = safeRect(w, h);
  let best = null;
  const empty = !I.title && !I.name && !I.cta && !I.points.length;
  if (empty) {
    // 文字が1つも無い: 色面を置かず、写真を画面いっぱいに（主役が安全域に収まらなければ地の色の台紙に載せる）
    const R = { x: 0, y: 0, w, h }, pf = photoFit(A, sub, R, 0.04, SAFE);
    const sIn = pf.ok ? fitInside(A, sub, R, SAFE, pf, pf.cover) : null;
    const R2 = { x: 0.05 * w, y: SAFE.y, w: 0.9 * w, h: SAFE.h };
    const ok = sIn != null;
    const s = ok ? sIn : Math.min(R2.w / A.iw, R2.h / A.ih, photoFit(A, sub, R2, 0).fit);
    const model = textModel(ctx, I, M, w, 1, u, opts);
    const out = { side: 'none', f: 0, sl: 0, RG: { photo: ok ? R : R2, text: { x: 0, y: 0, w, h: 0 }, edge: 0 }, s, b: 1, model, mat: !ok, T: model(1), sub, M, pad, empty: true };
    out.photo = placePhoto(A, sub, out.RG.photo, s, ok ? SAFE : R2);
    cache.set(key, out);
    return out;
  }
  const innerA = SAFE.w * SAFE.h;
  for (const side of SIDES) {
    const vert = side === 'bottom' || side === 'top';
    const sl = M.slant * u * 0.5;
    // 写真の置き方: full=端まで敷く（一番強い）／card=幅9割・8割2分の額（色面の色の台紙）／fit=主役に合わせて切った額
    const modes = vert ? [{ k: 'full' }, { k: 'card', mx: 0.05 }, { k: 'card', mx: 0.09 }, { k: 'fit' }] : [{ k: 'full' }];
    for (let f = 0.24; f <= 0.6; f += 0.02) for (const md of modes) {
      const RG0 = regions(side, f, w, h, sl, pad);
      if (RG0.text.w < 0.3 * w || RG0.text.h < 0.12 * h) continue;
      let card = null, sFix = null;
      if (md.k !== 'full') {
        // 額は上10%〜下12%の内側に置く（上に浮かせない）
        const e = RG0.edge, gp = Math.abs(sl) + 0.022 * h, m = (md.mx || 0.05) * w;
        const Aa = side === 'bottom' ? { x: m, y: SAFE.y, w: w - 2 * m, h: e - gp - SAFE.y } : { x: m, y: e + gp, w: w - 2 * m, h: SAFE.y + SAFE.h - (e + gp) };
        if (Aa.h < 0.2 * h) continue;
        // 字が上・写真が下のときは、額を画面の下端まで敷く（下12%の帯を色面だけにしない。主役は内側のまま）
        if (md.k === 'card') card = side === 'top' ? { ...Aa, h: h - Aa.y } : Aa;
        else {
          const sF = photoFit(A, sub, Aa, 0.03, Aa).fit;
          const iw = A.iw * sF, ih = A.ih * sF;
          const ix = Aa.x + Aa.w / 2 - (sub.x + sub.w / 2) * iw, iy = Aa.y + Aa.h / 2 - (sub.y + sub.h / 2) * ih;
          card = inter(Aa, { x: ix, y: iy, w: iw, h: ih });
          if (card.w < 0.3 * w || card.h < 0.15 * h) continue;
          // 額が文字の側に寄らないよう、額の中心を元の範囲の中心へ
          card = { ...card, x: Aa.x + (Aa.w - card.w) / 2, y: side === 'bottom' ? Aa.y + Aa.h - card.h : Aa.y };
          if (side === 'top') card.h = Math.min(h - card.y, iy + ih - card.y);
          sFix = sF;
        }
      }
      const RG = card ? { ...RG0, photo: card } : RG0;
      const Rs = inter(RG.photo, SAFE);
      let sIn;
      if (sFix) { const pp = placePhoto(A, sub, card, sFix, Rs); if (!pp.inside || pp.w < card.w - 1 || pp.h < card.h - 1) continue; sIn = sFix; }
      else {
        const pf = photoFit(A, sub, RG.photo, 0.04, Rs);
        if (!pf.ok) continue;
        sIn = fitInside(A, sub, RG.photo, Rs, pf, Math.max(pf.cover, Math.min(pf.fit * 0.85, pf.cover * 1.5)));
        if (sIn == null) continue;
      }
      // 商品名は1行と2行で試し、字が大きくなる方
      let model = textModel(ctx, I, M, RG.text.w, 1, u, opts), b = fitText(model, RG.text.h, bMax);
      let e = effSize(model(b), b);
      {
        const m3 = textModel(ctx, I, M, RG.text.w, 1, u, { ...opts, reflow: true }), b3 = fitText(m3, RG.text.h, bMax), e3 = effSize(m3(b3), b3);
        if (e3 > e * 1.04) { model = m3; b = b3; e = e3; }
      }
      if (!opts.nameHero && I.title && textUnits(I.title) >= 5 && niceWrap(I.title)) {
        const m2 = textModel(ctx, I, M, RG.text.w, 2, u, opts), b2 = fitText(m2, RG.text.h, bMax), e2 = effSize(m2(b2), b2);
        // 題名が3割以上大きくなるなら、ほかが少し小さくなっても2行にする
        const t1 = model(Math.min(b, e * 1.2)).s.T || 0, t2 = m2(Math.min(b2, e2 * 1.2)).s.T || 0;
        if (e2 > e * 1.08 || (t2 > t1 * 1.3 && e2 >= e * 0.85)) { model = m2; b = b2; e = e2; }
      }
      // 字の下に色面だけが残る量（段の間を配っても埋まらない分）。内側の高さに対する割合
      const Tm = model(Math.min(b, e * 1.2));
      const spare = Math.max(0, RG.text.h - Tm.h), spread = Math.min(spare, Math.max(0, Tm.blocks.length - 1) * Tm.gap * 2);
      const empty = (spare - spread) / SAFE.h;
      // 写真が内側を占める割合
      const ph = inter(RG.photo, SAFE), photoShare = (ph.w * ph.h) / innerA;
      const look = md.k === 'full' ? 0 : md.k === 'card' ? 2 * md.mx : 0.12 + 4 * Math.max(0, 0.82 - card.w / w);
      // 題名の字の高さが画面の幅の8%（字の大きさで約9.2%）に届かない案は減点する（写真を広げるために字を小さくしない）
      const tPen = Tm.s.T ? 4 * Math.max(0, 0.092 * u - Tm.s.T) / (0.092 * u) : 0;
      // 下12%の帯まで写真が届く組み（字が上・写真が下）を少し優先する
      const fillsBand = RG.photo.y + RG.photo.h >= h * 0.97 ? 0.25 : 0;
      const score = (3 * Math.min(e, bWant)) / bWant - tPen + 1.8 * photoShare - 6 * Math.max(0, empty - 0.02) + fillsBand + (vert && h > w * 1.3 ? 0.35 : 0) - look;
      if (typeof globalThis !== 'undefined' && globalThis.__closeDbg) globalThis.__closeDbg.push({ side, f: +f.toFixed(2), mode: md.k, mx: md.mx, e: Math.round(e), T: Math.round(Tm.s.T || 0), share: +photoShare.toFixed(2), empty: +empty.toFixed(2), tPen: +tPen.toFixed(2), look: +look.toFixed(2), score: +score.toFixed(2) });
      if (!best || score > best.score) best = { side, f, sl, RG, Rs, s: sIn, b: Math.min(b, e * 1.2), model, score, mat: false, card, mode: md.k };
    }
  }
  if (!best) {
    // 主役が大きすぎる: 色面の台紙に、写真を上に詰めて載せる（主役は切らない）
    // 色面の大きさは、字が十分大きくなる中で写真を一番広く取れる所
    for (let f = 0.34; f <= 0.6; f += 0.02) {
      const RG = regions('bottom', f, w, h, 0, pad);
      const R = { x: 0.05 * w, y: SAFE.y, w: 0.9 * w, h: Math.min(RG.edge - 0.03 * h, SAFE.y + SAFE.h) - SAFE.y };
      const s = Math.min(R.w / A.iw, R.h / A.ih, photoFit(A, sub, R, 0).fit);
      const model = textModel(ctx, I, M, RG.text.w, 1, u, opts);
      const b = fitText(model, RG.text.h, bMax), e = effSize(model(b), b);
      const score = (3 * Math.min(e, bWant * 0.85)) / (bWant * 0.85) - f * 0.8;
      if (!best || score > best.score) best = { side: 'bottom', f, sl: 0, RG: { ...RG, photo: R }, s, b: Math.min(b, e * 1.2), model, score, mat: true };
    }
  }
  const T = best.model(best.b);
  // 字の束が色面の段より小さいときは、段の間を配って下まで使う（下12%には置かない）
  if (T.blocks.length > 1) {
    const room = best.RG.text.h * 0.97 - T.h;
    if (room > 0) { const add = Math.min(room / (T.blocks.length - 1), T.gap * 2); T.gap += add; T.h += add * (T.blocks.length - 1); }
  }
  const photo = placePhoto(A, sub, best.RG.photo, best.s, best.Rs || best.RG.photo);
  const out = { ...best, T, photo, sub, M, pad };
  if (cache.size > 40) cache.clear();
  cache.set(key, out);
  return out;
}

// 色面の形（境目はまっすぐか、ゆるい斜め）。off は滑り込みの量（0 で定位置）
function panelPath(ctx, G, w, h, off) {
  const { side, RG, sl } = G, e = RG.edge;
  ctx.beginPath();
  const ex = Math.max(w, h) * 0.3; // 行き過ぎても端が開かないよう外側へ長く取る
  if (side === 'bottom') { ctx.moveTo(0, e + sl + off); ctx.lineTo(w, e - sl + off); ctx.lineTo(w, h + off + ex); ctx.lineTo(0, h + off + ex); }
  else if (side === 'top') { ctx.moveTo(0, -off - ex); ctx.lineTo(w, -off - ex); ctx.lineTo(w, e - sl - off); ctx.lineTo(0, e + sl - off); }
  else if (side === 'right') { ctx.moveTo(e + sl + off, 0); ctx.lineTo(w + off + ex, 0); ctx.lineTo(w + off + ex, h); ctx.lineTo(e - sl + off, h); }
  else { ctx.moveTo(-off - ex, 0); ctx.lineTo(e - sl - off, 0); ctx.lineTo(e + sl - off, h); ctx.lineTo(-off - ex, h); }
  ctx.closePath();
}

// from: 締めに入る直前の、画面上の画像の矩形
// opts.frame: 直前の板の白い縁の太さ（px）。写真が広がる間に細って消える
// opts.overPhoto(ctx, k, lt): 写真と同じ動きで描きたい物（直前の板に貼ってあった札など）。ctx は from の座標で描けば写真に付いて動く
export function drawClosing(ctx, { A, L, P, I, lt, from, opts = {} }) {
  const w = L.w, h = L.h, u = Math.min(w, h);
  const G = closeLayout(ctx, { w, h }, I, A, { nameHero: !!opts.nameHero });
  const M = G.M, TM = closeTimes(I), sl = M.m.slow;
  const onAccent = M.panel === 'accent';
  const panelC = onAccent ? P.accent : P.bg;

  // 写真: 直前の位置から、画面いっぱいへ（1つの動き）。入り切ったらごくゆっくり寄り続ける（主役の中心を軸に）
  const PH = 0.5 * sl;
  const k = ease.inOut(prog(lt, 0, PH));
  const to = G.photo;
  let img = from ? { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), w: lerp(from.w, to.w, k), h: lerp(from.h, to.h, k) } : { ...to };
  const z = 1 + 0.011 * Math.max(0, lt - PH);
  const ax = to.x + (G.sub.x + G.sub.w / 2) * to.w, ay = to.y + (G.sub.y + G.sub.h / 2) * to.h;
  img = { x: ax + (img.x - ax) * z, y: ay + (img.y - ay) * z, w: img.w * z, h: img.h * z };

  // 地（色面の色。写真が覆わない所＝台紙のときに見える）
  ctx.fillStyle = (G.mat || G.card) && !G.empty ? panelC : P.bg; ctx.fillRect(0, 0, w, h);
  // 直前の板の範囲から画面いっぱい（額のときは額の範囲）へ、見える範囲を広げる（板の白い縁は細って消える）
  const T0 = G.card || { x: 0, y: 0, w, h };
  const cl = from && opts.clip && k < 1 ? { x: lerp(opts.clip.x, T0.x, k), y: lerp(opts.clip.y, T0.y, k), w: lerp(opts.clip.w, T0.w, k), h: lerp(opts.clip.h, T0.h, k) } : null;
  if (cl && opts.frame) {
    const fb = opts.frame * (1 - k);
    ctx.fillStyle = `rgba(20,14,8,${0.16 * (1 - k)})`; ctx.fillRect(cl.x - fb + u * 0.007, cl.y - fb + u * 0.017, cl.w + fb * 2, cl.h + fb * 2);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(cl.x - fb, cl.y - fb, cl.w + fb * 2, cl.h + fb * 2);
  }
  if (G.mat) {
    ctx.save(); ctx.fillStyle = 'rgba(20,14,8,0.14)'; ctx.fillRect(img.x + u * 0.006, img.y + u * 0.012, img.w, img.h); ctx.restore();
  }
  if (G.card && !cl) { ctx.fillStyle = 'rgba(20,14,8,0.14)'; ctx.fillRect(G.card.x + u * 0.006, G.card.y + u * 0.012, G.card.w, G.card.h); }
  ctx.save();
  if (G.card && !cl) { ctx.beginPath(); ctx.rect(G.card.x, G.card.y, G.card.w, G.card.h); ctx.clip(); }
  if (cl) {
    ctx.beginPath(); ctx.rect(cl.x, cl.y, cl.w, cl.h); ctx.clip();
    if (opts.flat) { ctx.fillStyle = P.bg; ctx.fillRect(cl.x, cl.y, cl.w, cl.h); }
    else if (A.tiny) { ctx.drawImage(A.tiny, cl.x - cl.w * 0.1, cl.y - cl.h * 0.1, cl.w * 1.2, cl.h * 1.2); ctx.fillStyle = rgba(P.bg, 0.35); ctx.fillRect(cl.x, cl.y, cl.w, cl.h); }
  }
  ctx.drawImage(A.img, img.x, img.y, img.w, img.h);
  ctx.restore();
  // 直前の板に貼ってあった物（札）は、写真と一緒に動きながら、その場で一度ふくらんで縮んで消える
  // （半透明にしない・画面の端で切れながら抜けない）。overPhoto(ctx, pop) の pop が札の大きさの倍率
  if (opts.overPhoto && from) {
    const q = prog(lt, 0.02, 0.24);
    const pop = q < 0.25 ? 1 + 0.08 * (q / 0.25) : 1.08 * (1 - (q - 0.25) / 0.75) ** 2;
    if (q < 1 && pop > 0.02) {
      ctx.save();
      const sx = img.w / from.w;
      ctx.translate(img.x, img.y); ctx.scale(sx, sx); ctx.translate(-from.x, -from.y);
      opts.overPhoto(ctx, pop, lt);
      ctx.restore();
    }
  }
  // 光が1回だけ斜めに走る（写真の上だけ）
  sweepLight(ctx, w, h, lt, TM, sl, (c) => { panelPath(c, G, w, h, 0); c.rect(0, 0, w, h); c.clip('evenodd'); });

  if (G.empty) return;
  // 色面が滑り込む
  const pk = M.key === 'joushitsu' ? ease.inOut(prog(lt, 0, TM.panel)) : M.key === 'genki' ? ease.outBack(prog(lt, 0, TM.panel), 1.5) : ease.outBack(prog(lt, 0, TM.panel), 0.9);
  const vert = G.side === 'bottom' || G.side === 'top';
  const full = (vert ? h * G.f : w * G.f) + Math.abs(G.sl) * 2 + u * 0.05;
  const off = (1 - pk) * full;
  ctx.save();
  ctx.shadowColor = G.card ? 'rgba(0,0,0,0)' : 'rgba(20,14,8,0.16)'; ctx.shadowBlur = u * 0.03;
  ctx.shadowOffsetY = G.side === 'bottom' ? -u * 0.004 : G.side === 'top' ? u * 0.004 : 0;
  ctx.shadowOffsetX = G.side === 'right' ? -u * 0.004 : G.side === 'left' ? u * 0.004 : 0;
  ctx.fillStyle = panelC; panelPath(ctx, G, w, h, off); ctx.fill();
  ctx.restore();
  // 色面の縁の細部: 上質は内側に細い罫線、元気は境目に地の色の細い帯
  ctx.save();
  panelPath(ctx, G, w, h, off); ctx.clip();
  if (M.rule) {
    ctx.strokeStyle = rgba(P.accent, 0.9); ctx.lineWidth = Math.max(1, u * 0.0022);
    const d = u * 0.022;
    const { side, RG } = G, e = RG.edge;
    ctx.beginPath();
    if (side === 'bottom') { ctx.moveTo(0, e + d + off); ctx.lineTo(w, e + d + off); }
    else if (side === 'top') { ctx.moveTo(0, e - d - off); ctx.lineTo(w, e - d - off); }
    else if (side === 'right') { ctx.moveTo(e + d + off, 0); ctx.lineTo(e + d + off, h); }
    else { ctx.moveTo(e - d - off, 0); ctx.lineTo(e - d - off, h); }
    ctx.stroke();
  } else if (onAccent) {
    ctx.fillStyle = rgba(P.bg, 0.9);
    const d = u * 0.016;
    const { side, RG, sl: s2 } = G, e = RG.edge;
    ctx.beginPath();
    if (side === 'bottom') { ctx.moveTo(0, e + s2 + off + d); ctx.lineTo(w, e - s2 + off + d); ctx.lineTo(w, e - s2 + off + d * 1.5); ctx.lineTo(0, e + s2 + off + d * 1.5); }
    else if (side === 'top') { ctx.moveTo(0, e + s2 - off - d); ctx.lineTo(w, e - s2 - off - d); ctx.lineTo(w, e - s2 - off - d * 1.5); ctx.lineTo(0, e + s2 - off - d * 1.5); }
    ctx.fill();
  }
  ctx.restore();
  // 字は色面と一緒に運ばない（運ぶと画面の端で切れる）。色面が着いてから定位置で1つずつ入る
  drawText(ctx, G, TM, P, panelC, lt, { x: 0, y: 0 }, w, u);
}

// 光が1回だけ斜めに走る。はっきり分かる強さで、白飛びはさせない（screen で重ねる）
function sweepLight(ctx, w, h, lt, TM, sl, clipFn) {
  const sw = prog(lt, TM.sweep, 0.9 * sl);
  if (sw <= 0 || sw >= 1) return;
  ctx.save();
  clipFn(ctx);
  const x = lerp(-0.5 * w, 1.5 * w, ease.inOut(sw));
  const g = ctx.createLinearGradient(x - 0.26 * w, 0, x + 0.26 * w, 0.2 * w);
  const a = 0.5 * Math.sin(Math.PI * sw);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.42, `rgba(255,255,255,${a * 0.55})`); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(0.58, `rgba(255,255,255,${a * 0.55})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

// 色面の上の文字: 1つずつ入る。G={ T, RG:{text}, side, b, M }
function drawText(ctx, G, TM, P, panelC, lt, shift, w, u) {
  const M = G.M, sl = M.m.slow;
  // 字の色は kit.js の textOn（白か ink の差が大きい方）。小さい字は薄めた後も読める濃さまでしか薄めない
  const textC = textOn(panelC, P.ink);
  const priceC = contrast(P.accent, panelC) >= 3 ? P.accent : textC;
  const subC = subOn(panelC, textC, 0.78, true);
  const T = G.T, s = T.s, tb = G.RG.text;
  const align = M.align;
  const ax0 = align === 'center' ? tb.x + tb.w / 2 : tb.x;
  let y = tb.y + Math.max(0, (tb.h - T.h) / (G.side === 'bottom' ? 2.2 : 2));
  // 入り方は線の下から字がせり上がる形（半端に透けた字を出さない）
  const reveal = (at, fn, bh, mode = 'mask') => {
    if (at == null) return;
    const len = 0.42 * sl;
    const p = prog(lt, at, len);
    if (p <= 0) return;
    const e = M.key === 'joushitsu' ? ease.outExpo(p) : ease.outBack(p, M.key === 'genki' ? 2.0 : 1.0);
    ctx.save();
    ctx.translate(shift.x, shift.y);
    if (mode === 'mask') {
      // 下の線から字がせり上がる（線の下は見せない）
      ctx.beginPath(); ctx.rect(0, y - bh * 0.3, w * 2, bh * 1.32); ctx.clip();
      ctx.translate(0, (1 - e) * bh * 1.05);
    } else {
      ctx.globalAlpha = clamp(p * 2.2);
      ctx.translate(0, (1 - e) * bh * 0.35);
    }
    fn();
    ctx.restore();
  };
  const blockY = {};
  T.blocks.forEach((bk) => { blockY[bk.k] = y; y += bk.h + T.gap; });
  if (T.N.length) {
    y = blockY.name;
    reveal(TM.name, () => drawNameRule(ctx, T.N, align === 'center' ? ax0 : tb.x, blockY.name, s.N, M, subC, align, tb.w, u), T.N.length * s.N * 1.3 + s.N * 1.5);
  }
  if (T.HK && T.HK.length) {
    // 冒頭の一言（雰囲気の書体。題名より小さく）
    y = blockY.hook;
    reveal(TM.hook, () => { ctx.fillStyle = textC; fill(ctx, T.HK, ax0, blockY.hook, s.HK, 1.22, faceFor(M, s.HK, u), align); }, T.HK.length * s.HK * 1.22);
  }
  if (T.T.length) {
    const bk = T.blocks.find((b) => b.k === 'title');
    y = blockY.title;
    if (T.E.length) reveal(TM.title, () => { ctx.fillStyle = subC; fill(ctx, T.E, ax0, blockY.title, s.E, 1.3, M.body, align, 0.16); }, T.E.length * s.E * 1.3);
    if (T.hero) {
      // 店の名前が主役: 大きく、上下に細い罫線（罫線は字より少し遅れて伸びる）
      const y0 = blockY.title + bk.eh;
      const tw = Math.min(tb.w, wOf(ctx, T.T, M.head, s.T, 0.06));
      const lineW = Math.max(1.5, u * 0.0028);
      const rk = ease.outCubic(prog(lt, (TM.title ?? 0) + 0.12, 0.45 * sl));
      ctx.save(); ctx.translate(shift.x, shift.y);
      ctx.fillStyle = priceC;
      ctx.fillRect(align === 'center' ? ax0 - (tw * rk) / 2 : tb.x, y0, tw * rk, lineW);
      ctx.fillRect(align === 'center' ? ax0 - (tw * rk) / 2 : tb.x + tw * (1 - rk), y0 + s.T * 0.25 + T.T.length * s.T * 1.16 + s.T * 0.2, tw * rk, lineW);
      ctx.restore();
      y = y0 + s.T * 0.25;
      reveal(TM.title, () => { ctx.fillStyle = textC; fill(ctx, T.T, ax0, y0 + s.T * 0.25, s.T, 1.16, M.head, align, 0.06); }, T.T.length * s.T * 1.16, 'mask');
    } else {
      y = blockY.title + bk.eh;
      reveal(TM.title, () => { ctx.fillStyle = textC; fill(ctx, T.T, ax0, blockY.title + bk.eh, s.T, 1.16, M.head, align); }, T.T.length * s.T * 1.16, 'mask');
    }
  }
  if (T.pr) {
    if (T.PL) {
      y = blockY.price;
      reveal(TM.priceAt, () => { ctx.fillStyle = subC; fill(ctx, [T.PL], ax0, blockY.price, s.PL, 1.2, M.body, align, 0.08); }, s.PL * 1.3);
    }
    y = blockY.price + s.Poff;
    drawPrice(ctx, { T, s, M, ax0, align, y: blockY.price + s.Poff, lt, TM, color: priceC, sub: textC, shift, w, u });
  }
  if (T.rows.length) {
    // 値段の右に置くときは、値段の段の下の線にそろえる
    let yy = T.rowsInline ? blockY.price + s.Poff + s.P * 0.92 - s.rowsH : blockY.rows;
    T.rows.forEach((r, j) => {
      const sR = s.R[j], at = TM.rows[r.i], y0 = yy;
      y = y0;
      reveal(at, () => {
        const vw = Math.max(...r.V.map((l) => richW(ctx, l, M, sR, r.k, u, M.body)));
        const gw = (r.label ? s.labW : 0) + vw;
        const x0 = align === 'center' ? ax0 - gw / 2 : tb.x + (T.rowsInline ? T.rowsInline.x : 0);
        if (r.label) { ctx.fillStyle = subC; fill(ctx, [r.label], x0, y0 + (sR - s.L) * 0.75, s.L, 1.2, M.body, 'left'); }
        r.V.forEach((l, li) => richDraw(ctx, l, x0 + (r.label ? s.labW : 0), y0 + sR * 0.88 + li * sR * 1.28, sR, M, { k: r.k, u, color: textC, numColor: textC, face: M.body }));
      }, r.V.length * sR * 1.28);
      yy += r.V.length * sR * 1.28 + G.b * 0.16;
    });
  }
  if (T.C.length) {
    const sC = s.C;
    const ch0 = T.C.length * sC * 1.25 + sC * 0.95;
    // 値段の右に置くときは値段の段の下の線にそろえる
    y = T.ctaInline ? blockY.price + s.Poff + s.P * 0.92 - ch0 : blockY.cta;
    const yIn = y;
    reveal(TM.cta, () => {
      const yy = T.ctaInline ? yIn : blockY.cta;
      const cw = wOf(ctx, T.C, M.body, sC) + sC * 1.6, ch = T.C.length * sC * 1.25 + sC * 0.95;
      const x0 = T.ctaInline ? (align === 'center' ? ax0 - (T.ctaInline.x + cw) / 2 + T.ctaInline.x : tb.x + T.ctaInline.x) : align === 'center' ? ax0 - cw / 2 : tb.x;
      const fillC = panelC === P.accent ? P.bg : P.accent;
      ctx.fillStyle = fillC;
      roundRect(ctx, x0, yy, cw, ch, Math.min(ch / 2, ch * M.radius)); ctx.fill();
      const want = panelC === P.accent ? P.accent : P.onAccent;
      ctx.fillStyle = contrast(want, fillC) >= 4.5 ? want : textOn(fillC, P.ink);
      fill(ctx, T.C, x0 + cw / 2, yy + sC * 0.47, sC, 1.25, M.body, 'center');
    }, T.C.length * sC * 1.25 + sC * 0.95);
  }
}

// 値段: 数字は欧文の書体で大きく、記号と「円」「税込」は小さく。数字は1桁ずつ下から転がって止まる
function drawPrice(ctx, { T, s, M, ax0, align, y, lt, TM, color, sub, shift, u }) {
  const pr = T.pr, sP = s.P, small = sP * 0.34;
  const SF = faceFor(M, small, u);
  const p = prog(lt, TM.priceAt, 0.6);
  if (p <= 0) return;
  setF(ctx, sP, M.num);
  const numW = ctx.measureText(pr.num).width;
  setF(ctx, small, SF);
  const preW = pr.pre ? ctx.measureText(pr.pre).width + small * 0.2 : 0;
  const postW = pr.post ? ctx.measureText(pr.post).width + small * 0.25 : 0;
  const total = preW + numW + postW;
  const x0 = align === 'center' ? ax0 - total / 2 : ax0;
  const base = y + sP * 0.9;
  ctx.save();
  ctx.translate(shift.x, shift.y);
  const unitK = ease.outCubic(prog(lt, TM.priceStop - 0.12, 0.3));
  ctx.fillStyle = sub;
  setF(ctx, small, SF); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (pr.pre) ctx.fillText(pr.pre, x0, base - sP * 0.04);
  if (pr.post && unitK > 0) {
    // 単位は下の線からせり上がる（透けさせない）
    ctx.save(); ctx.beginPath(); ctx.rect(x0 + preW + numW, base - sP * 0.04 - small * 1.2, small * 20, small * 1.45); ctx.clip();
    ctx.fillText(pr.post, x0 + preW + numW + small * 0.25, base - sP * 0.04 + (1 - unitK) * small * 1.3); ctx.restore();
  }
  setF(ctx, sP, M.num);
  ctx.fillStyle = color;
  let x = x0 + preW;
  const chars = [...pr.num];
  let di = 0;
  const top = base - sP * 0.86, hgt = sP * 1.0;
  chars.forEach((ch) => {
    const cw = ctx.measureText(ch).width;
    if (/[0-9]/.test(ch)) {
      // 1桁ずつ、下の線を軸に小さい所から弾んで出る（途中の数字・桁の窓で切れた数字を見せない）
      const st = TM.priceAt + di * 0.07, len = 0.32 * M.m.slow;
      const q = prog(lt, st, len);
      if (q > 0) {
        const e = M.key === 'joushitsu' ? ease.outExpo(q) : ease.outBack(q, M.key === 'genki' ? 2.2 : 1.4);
        ctx.save(); ctx.translate(x + cw / 2, base); ctx.scale(e, e); ctx.translate(-(x + cw / 2), -base);
        ctx.fillText(ch, x, base); ctx.restore();
      }
      di++;
    } else {
      if (q2(lt, TM) > 0) ctx.fillText(ch, x, base);
    }
    x += cw;
  });
  ctx.restore();
}
const q2 = (lt, TM) => prog(lt, TM.priceAt + 0.2, 0.25);

// ---------- notice の締め: チラシ全体を1枚の紙として（切らずに）少し傾けて置き、空いた側の色面に大きく2〜3個だけ組む ----------
// 色面には全部を並べない（細かい情報は上に置いたチラシ自体が持っている）。上から:
//   店名・主催（題名と別の言葉のときだけ・罫線つきの小さい1行）／冒頭の一言（小さめの1行）／題名（大きく・入力の改行どおり）／
//   一番大事な要点 points[0]（とても大きく。値段・日時は数字を大きく単位を小さく。見出しは数字の上に小さく）／
//   残りの要点（字の高さが幅の約3.4%以上で1行に収まる物だけ。収まらなければ出さない）／呼びかけの札（大きな要点の横か、色面の右下）
// 写真の上に字を置かない。紙が縦長で横に空きが無ければ、紙を上に詰めて下に色面。
// 時刻表は closeTimes のまま（音の時刻を変えない）。大きな要点は要点の最初の打点、残りはその後の打点に順に入る。
function mixHex(a, b, k) { const A = hexRgb(a), B = hexRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join(''); }
export function sheetPanelColor(M, P) { return M.key === 'genki' ? P.accent : M.key === 'joushitsu' ? P.bg : mixHex(P.bg, P.accent, 0.1); }
const joinL = (v) => String(v || '').split(NL).map((l) => l.trim()).filter(Boolean).join(' ').replace(/([^ -~]) (?=[^ -~])/g, '$1');
const SH_RMIN = 0.0385; // 残りの要点の字の大きさの下限（u 比。字の高さで幅の約3.4%）
const SH_RSIDE = 0.034; // list で呼びかけの札の左に積むときだけの下限（字の高さで幅の約3%）
const SH_GLYPH = 0.08; // 題名の字面の高さの下限（画面の幅比）
// 色面の字の組み。W=色面の字の幅、TL=題名の行、nRows=残りの要点を前から何個出すか。戻り値は b（基準の字の大きさ）→ 組み
// 字の幅は大きさに比例するので、大きさ100で一度だけ測って覚える（試すページで締めの最初のコマが止まらないように）
const widthMemo = new Map();
function memo(key, fn) {
  if (widthMemo.has(key)) return widthMemo.get(key);
  if (widthMemo.size > 4000) widthMemo.clear();
  const v = fn(); widthMemo.set(key, v); return v;
}
const fk = (F) => (F ? F.fam + '|' + F.wt : '');
const mW = (ctx, lines, F, ls = 0) => memo(JSON.stringify(['w', fk(F), ls, lines]), () => wOf(ctx, lines, F, 100, ls));
const mR = (ctx, l, M, k, u, F) => memo(JSON.stringify(['r', fk(F), fk(M.num), k, l]), () => richW(ctx, l, M, 100, k, u, F));
function sheetModel(ctx, I, M, W, u, TL, nRows, o = {}) {
  const hk = o.noHook ? '' : hookText(I), hj = joinL(hk);
  const HK = hk ? (textUnits(hj) <= 20 ? [hj] : wrapJa(hj, 20)) : [];
  const P0 = I.points[0] || null;
  const pr = P0 && isPriceRow(P0) ? parsePrice(P0.value) : null;
  const HV = P0 && !pr ? (o.heroJoin ? [joinL(P0.value)] : splitValue(P0.value)) : [];
  const hvK = P0 && !pr && richRow(P0, { dates: true }) ? 0.55 : 1;
  const PL = P0 ? P0.label || '' : '';
  // 残りの要点: 下限の大きさで1行に収まる物だけを、前から nRows 個
  const rowsAll = I.points.slice(1).map((p, j) => ({ i: j + 1, label: p.label || '', v: joinL(p.value) }))
    .filter((r) => { const lw = r.label ? mW(ctx, [r.label], M.body) : 0, vw = mW(ctx, [r.v], M.body); return ((lw * 0.8 + vw) * SH_RMIN * u) / 100 + (r.label ? SH_RMIN * u * 0.35 : 0) <= W; });
  const rows = rowsAll.slice(0, nRows);
  const nm = !o.noName && I.name && sq(I.name) !== sq(I.title) && sq(I.name) !== sq(hookText(I)) ? I.name : '';
  const NJ = joinL(nm);
  // 呼びかけが大きな要点と同じ言葉なら出さない（同じ言葉を2か所に置かない）
  const C1 = I.cta && !(P0 && sq(I.cta) === sq(P0.value)) ? [joinL(I.cta)] : [];
  const C2 = C1.length ? I.cta.split(NL).map((l) => l.trim()).filter(Boolean) : [];
  const SF = faceFor(M, 0.05 * u, u);
  // 題名の字面の高さ（字の大きさに対する割合）。行ごとに測って一番低い行
  const gr = TL.length ? Math.min(...TL.map((l) => { setF(ctx, 100, M.head); const m = ctx.measureText(l); const g = (m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0); return g > 0 ? g / 100 : 0.8; })) : 0;
  const wd = {
    T: TL.length ? mW(ctx, TL, M.head) : 0,
    HKs: HK.length ? mW(ctx, HK, SF) : 0, HKh: HK.length ? mW(ctx, HK, M.head) : 0,
    num: pr ? mW(ctx, [pr.num], M.num) : 0,
    pre: pr && pr.pre ? mW(ctx, [pr.pre], SF) : 0, post: pr && pr.post ? mW(ctx, [pr.post], SF) : 0,
    L: PL ? mW(ctx, [PL], M.body, 0.08) : 0,
    R: rows.map((r) => ({ lw: r.label ? mW(ctx, [r.label], M.body) : 0, vw: mW(ctx, [r.v], M.body) })),
    N: nm ? mW(ctx, [NJ], M.body, NAME_LS) : 0,
    C: C1.length ? mW(ctx, C1, M.body) : 0, C2: C2.length ? mW(ctx, C2, M.body) : 0,
  };
  // 値段の幅（drawPrice と同じ組み: 記号と単位は数字の0.34倍）
  const priceW = (sP) => (sP / 100) * (wd.num + (pr && pr.pre ? 0.34 * wd.pre + 6.8 : 0) + (pr && pr.post ? 0.34 * wd.post + 8.5 : 0));
  // 数字を大きく組む要点で数字の無い行は、単位と同じ小ささで組む（行ごとに大きさが跳ねない）
  const hvW = (l, sz) => {
    if (!/[0-9]/.test(l)) { const s2 = hvK < 1 ? sz * hvK : sz; return (s2 / 100) * mR(ctx, l, M, 1, u, faceFor(M, s2, u)); }
    return (sz / 100) * mR(ctx, l, M, hvK, u, faceFor(M, sz * hvK, u));
  };
  const rowW = (j, sR) => ((wd.R[j].lw * 0.8 + wd.R[j].vw) * sR) / 100 + (rows[j].label ? sR * 0.35 : 0);
  // 店名: 1行に収まれば1行、収まらなければ入力の改行で
  const NMIN = 0.036 * u;
  const center = M.align === 'center';
  return (b) => {
    const s = {}, blocks = [];
    const gap = b * 0.3;
    let N = [];
    if (nm) {
      s.N = Math.min(0.042 * u, Math.max(b * 0.3, NMIN));
      const fit1 = (W * 0.98) / (wd.N / 100);
      if (fit1 >= 0.034 * u) { N = [NJ]; s.N = Math.min(s.N, fit1); }
      else { N = nm.split(NL).map((l) => l.trim()).filter(Boolean); s.N = Math.min(s.N, (W * 0.98) / (mW(ctx, N, M.body, NAME_LS) / 100)); }
      s.Nw = (mW(ctx, N, M.body, NAME_LS) * s.N) / 100;
    }
    if (TL.length) s.T = Math.min(b, (W / wd.T) * 100);
    if (HK.length) {
      let x = Math.max(b * 0.4, 0.038 * u);
      if (s.T) x = Math.min(x, s.T * 0.62);
      x = Math.min(x, (W / wd.HKs) * 100);
      if (x >= SMALL_FACE * u) x = Math.min(x, (W / wd.HKh) * 100);
      s.HK = x;
      blocks.push({ k: 'hook', h: HK.length * x * 1.22 });
    }
    if (TL.length) blocks.push({ k: 'title', h: TL.length * s.T * 1.14 });
    let heroLastW = 0, heroLastH = 0;
    if (pr) {
      s.P = Math.min(b * 1.6, (W * 0.97) / (priceW(100) / 100));
      heroLastW = priceW(s.P); heroLastH = s.P;
    } else if (HV.length) {
      let x = b * 1.2;
      for (let k = 0; k < 2; k++) x = Math.min(b * 1.2, (W * 0.97) / (Math.max(...HV.map((l) => hvW(l, x))) / x));
      s.H = x;
      heroLastW = hvW(HV[HV.length - 1], x); heroLastH = x;
    }
    if (pr || HV.length) {
      s.PL = PL ? Math.min(Math.max((s.P || s.H) * 0.24, NMIN), 0.05 * u, (W / wd.L) * 100) : 0;
      s.Poff = PL ? s.PL * 1.4 : 0;
      blocks.push({ k: 'hero', h: s.Poff + (pr ? s.P * 1.1 : HV.length * s.H * 1.16 - s.H * 0.06) });
    }
    let lastRowW = 0;
    if (rows.length) {
      const r0 = Math.min(0.05 * u, Math.max(0.04 * u, b * 0.36));
      s.R = Math.min(r0, ...rows.map((_, j) => (W * r0) / rowW(j, r0)));
      lastRowW = rowW(rows.length - 1, s.R);
    }
    // 呼びかけの札: 大きな要点の最後の行の右 → 最後の要点の右 → 色面の右下（自分の段）
    let ctaAt = null, pw = 0, ph = 0, nameSide = false, C = [];
    // 題名が短く右が空くときは、題名の右に（店名と）札を縦に積む。題名の段の高さに収まるときだけ
    const sideFits = () => {
      const tw = (wd.T * s.T) / 100, th = TL.length * s.T * 1.14 - s.T * 0.14;
      if (tw + b * 0.6 + pw > W || ph > th) return false;
      const nH1 = N.length === 1 ? sheetNameH(N, s.N) : 0;
      nameSide = N.length === 1 && tw + b * 0.6 + Math.max(pw, s.Nw) <= W && nH1 + s.N * 0.6 + ph <= th;
      return true;
    };
    if (C1.length) {
      s.C = Math.min(0.052 * u, Math.max(0.04 * u, b * 0.34));
      s.C = Math.min(s.C, (W * 0.96) / (wd.C / 100 + 1.6));
      C = C1;
      // 1行で小さくなるときは入力の改行どおり2行の札にする
      if (s.C < 0.04 * u && C2.length > 1) { const s2 = Math.min(0.052 * u, Math.max(0.04 * u, b * 0.34), (W * 0.96) / (wd.C2 / 100 + 1.6)); if (s2 > s.C) { s.C = s2; C = C2; } }
      const cw = C === C2 ? wd.C2 : wd.C;
      pw = (cw * s.C) / 100 + s.C * 1.6; ph = C.length * s.C * 1.25 + s.C * 0.95;
      if (!center && heroLastW && heroLastW + b * 0.45 + pw <= W && ph <= heroLastH * 0.95) ctaAt = 'hero';
      else if (!center && rows.length && lastRowW + b * 0.45 + pw <= W && ph <= s.R * 1.75) ctaAt = 'row';
      else if (!center && TL.length && sideFits()) ctaAt = 'side';
      else if (!center && N.length === 1 && s.Nw + b * 0.6 + pw <= W) ctaAt = 'foot';
      else ctaAt = 'block';
      // list: 呼びかけの札が自分の段を取るときは、残りの要点を札の左に小さく積む（段を増やさない。題名と大きな要点の大きさを削らない）
      if (ctaAt === 'block' && o.rowsSide && rows.length) {
        const maxRW = Math.max(...rows.map((_, j) => rowW(j, s.R)));
        const sSide = Math.min(s.R, ((W - b * 0.45 - pw) * s.R) / maxRW);
        if (sSide >= SH_RSIDE * u) { s.R = sSide; ctaAt = 'rowsSide'; lastRowW = rowW(rows.length - 1, s.R); }
      }
    }
    // 札が無いときも、題名の右が空くなら店名を題名の右下に置く
    if (!C1.length && !center && TL.length && N.length === 1) {
      const tw = (wd.T * s.T) / 100, th = TL.length * s.T * 1.14 - s.T * 0.14;
      if (tw + b * 0.6 + s.Nw <= W && sheetNameH(N, s.N) <= th) { ctaAt = 'side'; nameSide = true; ph = 0; }
    }
    // 値段の右が空くときは、残りの要点を値段の右に積む（段を増やさない・右半分を空けない）
    let rowsBeside = false;
    if (pr && rows.length && !center && !o.noBeside && ctaAt !== 'hero' && ctaAt !== 'row') {
      const rw = Math.max(...rows.map((_, j) => rowW(j, s.R)));
      if (heroLastW + b * 0.45 + rw <= W && rows.length * s.R * 1.32 <= s.P * 0.92) rowsBeside = true;
    }
    let rowsH = 0;
    if (rows.length && !rowsBeside) {
      const rh = ctaAt === 'rowsSide' ? Math.max(rows.length * s.R * 1.32, ph) : rows.length * s.R * 1.32 + (ctaAt === 'row' ? Math.max(0, ph - s.R * 1.32) : 0);
      rowsH = rh;
      blocks.push({ k: 'rows', h: rh });
    }
    // 店名は一番下（呼びかけの札と同じ段に並べられるときは並べる）
    const nH = N.length ? sheetNameH(N, s.N) : 0;
    if (ctaAt === 'foot') blocks.push({ k: 'foot', h: Math.max(nH, ph) });
    else if (ctaAt === 'side') { if (N.length && !nameSide) blocks.push({ k: 'name', h: nH }); }
    else {
      if (ctaAt === 'block') blocks.push({ k: 'cta', h: ph });
      if (N.length) blocks.push({ k: 'name', h: nH });
    }
    const h = blocks.reduce((a, x) => a + x.h, 0) + Math.max(0, blocks.length - 1) * gap;
    return { s, blocks, h, gap, b, gr, rowsBeside, rowsH, nFit: rowsAll.length, N, HK, TL, pr, HV, hvK, PL, rows, C, ctaAt, nameSide, pw, ph, heroLastW, lastRowW };
  };
}
const SMALL_FACE = 0.07;
const NAME_LS = 0.12;
// 店名（罫線つきの小さい字・詰めた組み）: 上下に細い罫線
const sheetNameH = (N, sz) => N.length * sz * 1.3 + sz * 0.7;
function drawSheetName(ctx, N, x, y, sz, M, color, align, u) {
  const tw = (wOf(ctx, N, M.body, 100, NAME_LS) * sz) / 100;
  const rx = align === 'center' ? x - tw / 2 : x;
  const lw = Math.max(1, u * 0.0018);
  ctx.fillStyle = color;
  ctx.fillRect(rx, y, tw, lw);
  fill(ctx, N, align === 'center' ? x : x, y + sz * 0.3, sz, 1.3, M.body, align, NAME_LS);
  ctx.fillRect(rx, y + N.length * sz * 1.3 + sz * 0.7 - lw, tw, lw);
}
// 締めの作りは notice の決め技（style）ごとに変える。字の組み（題名・一番大事な要点の大きさの決まり）は共通で、
// 変えるのは色面の形・素材、紙の置き方、行の飾り、入り方だけ。飾りの幅は割り付けの前に字の幅から引く。
//   既定（zoom）: 今まで通り（まっすぐな色面・紙は左へ傾く）
//   list : 本編の斜めの色面と accent の縁の線。要点に 1・2・3 の番号札（色面の左の列）、紙の上の同じ場所に同じ番号の印。紙は本編と同じ右へ傾く
//   book : 色面の代わりにちぎった縁の生成りの紙（粒つき）。要点の左にチェックの印が鉛筆で入り、題名に手書きの線。紙はテープで留める
//   pop  : accent の色面が急な斜めで差し込み、奥に題名がとても大きく薄く敷かれる。紙は上から落ちてつぶれて戻り、大きな要点は弾んで入る
const SHEET_STYLE = {
  // rowBonus: 残りの要点の行を並べる案を少し優先。rowsSide: 呼びかけの札の左に残りの要点を小さく積む案も試す。
  // capped: 題名が幅いっぱいで頭打ち（行を足しても題名が縮まない）なら、題名が目安に届かなくても行を並べる案を加点する
  list: { lcol: 0.075, slope: 0.018, rot: 0.03, noBeside: true, rowBonus: 1.2, rowsSide: true, capped: true }, // 一覧が芯
  book: { lcol: 0.07, slope: 0, rot: -0.02, noBeside: true, top: 0.008, rowBonus: 1.2 },
  // keepDate: 2つ目以降に日付・期間の要点があれば、それを出せる案を必ず選ぶ（セールの期間を締めから落とさない）
  pop: { lcol: 0, slope: 0.03, rot: -0.05, rowBonus: 1.2, capped: true, keepDate: true },
};
export const sheetStyleOf = (style) => (Object.prototype.hasOwnProperty.call(SHEET_STYLE, style) ? style : '');
const sheetCache = new Map();
export function sheetLayout(ctx, L, I, A, style = '') {
  const M = moodOf(I);
  const SS = SHEET_STYLE[sheetStyleOf(style)] || null;
  const key = JSON.stringify([L.w, L.h, A.iw, A.ih, I.title, I.hook, I.points, I.name, I.cta, M.key, sheetStyleOf(style), typeof document !== 'undefined' && document.fonts ? document.fonts.status : '']);
  if (sheetCache.has(key)) return sheetCache.get(key);
  const { w, h } = L, u = Math.min(w, h);
  const pad = 0.075 * w;
  const bMax = 0.17 * u;
  const SAFE = safeRect(w, h);
  const empty = !I.title && !I.name && !I.cta && !I.points.length;
  // 縦の画面に縦長（か正方形）のチラシ: 紙は幅の5割以上（小さいと何のチラシか読めない）。横長のバナーは幅いっぱいまで
  const sized = h > w * 1.3 && A.ih >= A.iw * 0.95;
  const minW = sized ? 0.5 * w : 0, maxW = sized ? 0.64 * w : Infinity;
  const bw = u * 0.012; // 紙の白い縁
  // 紙を rot だけ傾けて置いたときの外形（白い縁を含む）が R に収まる大きさ。紙は上10%〜下12%の内側
  const fitSheet = (R, rot) => {
    const c = Math.cos(rot), sn = Math.abs(Math.sin(rot));
    const s = Math.min((R.w - 2 * bw) / (A.iw * c + A.ih * sn), (R.h - 2 * bw) / (A.ih * c + A.iw * sn), maxW / A.iw);
    const sw = A.iw * s, sh = A.ih * s;
    return { s, x: R.x + (R.w - sw) / 2, y: R.y + (R.h - sh) / 2, w: sw, h: sh };
  };
  let best = null;
  if (empty) {
    const rot = -0.025;
    best = { side: 'none', f: 0, RG: { text: { x: 0, y: 0, w, h: 0 }, edge: h }, sheet: fitSheet({ x: 0.06 * w, y: SAFE.y, w: 0.88 * w, h: SAFE.h }, rot), rot, T: { blocks: [], h: 0, gap: 0, s: {} } };
  } else {
    // 題名の行: 入力の改行どおり。改行が無く長い1行は、意味の切れ目で2行にする案も比べる
    const TLs = [];
    if (I.title) {
      const base = I.title.split(NL).map((l) => l.trim()).filter(Boolean);
      TLs.push(base);
      if (base.length === 1 && textUnits(base[0]) >= 6 && niceWrap(base[0])) TLs.push(niceWrap(base[0]));
    } else TLs.push([]);
    const nR = Math.max(0, I.points.length - 1);
    const hero = I.points.length > 0;
    const cands = [];
    for (let f = 0.3; f <= 0.62; f += 0.02) cands.push(['bottom', f]);
    if (w / h > 0.75) for (let f = 0.4; f <= 0.62; f += 0.02) cands.push(['right', f]);
    const models = new Map();
    // 大きな要点が2行（日時など）のときは、1行につなぐ案も比べる
    const HJ = I.points[0] && !isPriceRow(I.points[0]) && splitValue(I.points[0].value).length > 1 ? [false, true] : [false];
    const hasHook = !!hookText(I), hasName = !!I.name;
    const needDate = !!(SS && SS.keepDate) && I.points.slice(1).some((p) => isDateRow(p));
    // 落とす順: 店名（チラシの上にも書いてある・5番目）→ hook（1番目）→ 両方
    const DROPS = [0, ...(hasName ? [1] : []), ...(hasHook ? [2] : []), ...(hasHook && hasName ? [3] : [])];
    const DROP_PEN = [0, 1.2, 1.6, 2.8];
    // 落とす案は、落とさない案で題名が目安に届かないときだけ調べる
    for (const dr of DROPS) {
    let anyOk = false, found = false;
    for (const pass of [0, 1]) {
      for (const [side, f] of cands) {
        let RGt, R, rot;
        if (side === 'bottom') {
          const e = h * (1 - f);
          RGt = { x: pad, y: e + pad * 0.42, w: w - 2 * pad, h: 0.88 * h - (e + pad * 0.42) - u * 0.01 };
          R = { x: 0.05 * w, y: SAFE.y + u * 0.01, w: 0.9 * w, h: e - u * 0.012 - (SAFE.y + u * 0.01) };
          RGt.edge = e; rot = -0.032;
          if (SS) {
            // 斜めの色面は左が下がる。字は字の左端の所の縁より下から（縁の高さは x で変わる）
            const xl = (RGt.x + (SS.lcol || 0) * w) / w;
            const dy = (SS.slope * Math.max(0, 1 - 2 * xl) + (SS.top || 0)) * h;
            RGt.y += dy; RGt.h -= dy;
            // 紙は斜めの帯に少しかかってよい（字は紙の下の縁より下にしか置かないので、紙が字を隠すことはない）
            rot = SS.rot;
          }
        } else {
          const e = w * (1 - f);
          RGt = { x: e + pad * 0.7, y: SAFE.y, w: w - e - pad * 1.7, h: SAFE.h };
          R = { x: 0.04 * w, y: SAFE.y, w: e - 0.04 * w - u * 0.03, h: SAFE.h };
          RGt.edge = e; rot = 0.028;
          if (SS) { RGt.x += SS.slope * w; RGt.w -= SS.slope * w; R.w -= SS.slope * w; rot = Math.abs(SS.rot); }
        }
        // 番号札・チェックの列を字の左に取る
        if (SS && SS.lcol) { RGt.x += SS.lcol * w; RGt.w -= SS.lcol * w; }
        if (RGt.w < 0.3 * w || RGt.h < 0.12 * h || R.h < 0.15 * h) continue;
        const sh = fitSheet(R, rot);
        // 紙が幅の5割に届かない案は使わない（どの案も届かないときだけ、2回目に許す）
        if (pass === 0 && sized && sh.w < minW * 0.995) continue;
        for (const TL of TLs) for (const hj of HJ) for (let n = nR; n >= 0; n--) {
          const o = { heroJoin: hj, noHook: dr === 2 || dr === 3, noName: dr === 1 || dr === 3, noBeside: !!(SS && SS.noBeside), rowsSide: !!(SS && SS.rowsSide) };
          const mk = [Math.round(RGt.w), TL.join('|'), n, hj, dr].join('/');
          if (!models.has(mk)) models.set(mk, sheetModel(ctx, I, M, RGt.w, u, TL, n, o));
          const model = models.get(mk);
          const b = fitText(model, RGt.h, bMax);
          const T = model(b);
          if (n > T.nFit) continue;
          // 残りの要点が下限の大きさに届かないなら、その数では出さない
          if (n > 0 && T.s.R < (T.ctaAt === 'rowsSide' ? SH_RSIDE : SH_RMIN) * u - 0.01) continue;
          if (T.h > RGt.h + 1) continue;
          const tS = T.s.T || 0, hS = T.s.P ? T.s.P * 0.85 : T.s.H || 0;
          // 題名の字面の高さ（px）で判定する（書体ごとに字の大きさとの比が違う）
          const tG = tS * (T.gr || 0.8), tNeed = SH_GLYPH * w;
          const tOk = !TL.length || tG >= tNeed;
          const spare = Math.max(0, RGt.h - T.h) / RGt.h;
          // 題名が幅で頭打ち（字の大きさが b より小さい＝行を足しても縮んでいない）
          const rowOk = tOk || (SS && SS.capped && TL.length && tS < T.b - 0.5);
          // hook・店名を落とすのは、落とさないと題名が目安に届かないときだけ（どちらもチラシに書いてある）
          const score = -DROP_PEN[dr] + (TL.length ? 3 * Math.min(tG / (0.095 * w), 1) : 0)
            + (hero ? 3 * Math.min(hS / (0.15 * u), 1) : 0)
            + (2.2 * sh.w * sh.h) / (w * h)
            + (rowOk ? (0.75 + (SS && SS.rowBonus ? SS.rowBonus : 0)) * n : 0) - (TL.length ? 30 * Math.max(0, tNeed - tG) / tNeed : 0)
            - 3 * Math.max(0, spare - 0.12)
            + (side === 'bottom' && h > w * 1.3 ? 0.2 : 0)
            + (needDate && T.rows.some((r) => isDateRow(I.points[r.i])) ? 50 : 0);
          if (typeof globalThis !== 'undefined' && globalThis.__sheetDbg) globalThis.__sheetDbg.push({ side, f: +f.toFixed(2), TL: TL.length, hj: +hj, dr, n, b: Math.round(b), G: Math.round(tS * (T.gr || 0.8)), cta: T.ctaAt, T: Math.round(tS), H: Math.round(hS), R: Math.round(T.s.R || 0), sheetW: Math.round(sh.w), spare: +spare.toFixed(2), score: +score.toFixed(2) });
          found = true; if (tOk) anyOk = true;
          if (!best || score > best.score) best = { side, f, RG: { text: RGt, edge: RGt.edge }, sheet: sh, rot, T, score };
        }
      }
      if (found) break;
    }
    if (anyOk) break;
    }
    // どの案も入らない（ふつうは起きない）: 色面を一番大きく、要点・hook・店名なしで組む
    if (!best) {
      const e = h * 0.38, RGt = { x: pad, y: e + pad * 0.42, w: w - 2 * pad, h: 0.88 * h - (e + pad * 0.42) - u * 0.01, edge: e };
      const model = sheetModel(ctx, I, M, RGt.w, u, TLs[0], 0, { noHook: true, noName: true });
      best = { fallback: true, side: 'bottom', f: 0.62, RG: { text: RGt, edge: e }, sheet: fitSheet({ x: 0.05 * w, y: SAFE.y, w: 0.9 * w, h: e - SAFE.y - u * 0.012 }, -0.032), rot: -0.032, T: model(fitText(model, RGt.h, bMax)) };
    }
  }
  const T = best.T;
  // 字の束が色面の高さより小さいときは、段の間を広げて下まで使う（下12%には置かない）
  if (!empty && T.blocks.length > 1) {
    const room = best.RG.text.h * 0.97 - T.h;
    if (room > 0) { const add = Math.min(room / (T.blocks.length - 1), T.gap * 1.6); T.gap += add; T.h += add * (T.blocks.length - 1); }
  }
  const out = { ...best, T, M, pad, empty, style: sheetStyleOf(style), SS, nPoints: I.points.length };
  if (sheetCache.size > 40) sheetCache.clear();
  sheetCache.set(key, out);
  return out;
}
// 色面の上の字（notice の締め）。入る順と入り方は drawText と同じ（線の下から字がせり上がる・半端に透けさせない）
function drawSheetText(ctx, G, TM, P, panelC, lt, w, u) {
  const M = G.M, sl = M.m.slow, T = G.T, s = T.s, tb = G.RG.text;
  const textC = textOn(panelC, P.ink);
  // 数字の色: チラシの差し色（P.hot。値段の赤など）。無ければ accent
  const hot = P.hot || P.accent;
  const priceC = contrast(hot, panelC) >= 3 ? hot : textC;
  const subC = subOn(panelC, textC, 0.78, true);
  // list・book は行の飾りの列があるので左に組む（上質の中央揃えでも）
  const center = M.align === 'center' && !(G.SS && G.SS.lcol);
  const al = center ? 'center' : 'left';
  const ax = center ? tb.x + tb.w / 2 : tb.x;
  const anchors = []; // 行の飾り（番号札・チェック）の位置: { at, cy, sz, n }
  const reveal = (at, y, bh, fn) => {
    if (at == null) return;
    const p = prog(lt, at, 0.42 * sl);
    if (p <= 0) return;
    const e = M.key === 'joushitsu' ? ease.outExpo(p) : ease.outBack(p, M.key === 'genki' ? 2.0 : 1.0);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, y - bh * 0.3, w * 2, bh * 1.32); ctx.clip();
    ctx.translate(0, (1 - e) * bh * 1.05);
    fn();
    ctx.restore();
  };
  let y = tb.y + Math.max(0, (tb.h - T.h) / 2.2);
  const Y = {};
  T.blocks.forEach((bk) => { Y[bk.k] = y; y += bk.h + T.gap; });
  // 要点の打点: 一番早い打点が大きな要点、残りはその後の打点に順に
  const pts = TM.rows.filter((r) => r != null).sort((a, b) => a - b);
  const heroAt = pts[0], restAt = pts.slice(1);
  if (T.N.length) {
    const nh = sheetNameH(T.N, s.N);
    const tBot = T.TL.length ? Y.title + T.TL.length * s.T * 1.14 - s.T * 0.14 : 0;
    const ny = T.ctaAt === 'foot' ? Y.foot + Math.max(0, (T.ph - nh) / 2) : T.ctaAt === 'side' && T.nameSide ? tBot - (T.C.length ? T.ph + s.N * 0.6 : 0) - nh : Y.name;
    const nx = T.ctaAt === 'side' && T.nameSide ? tb.x + tb.w - s.Nw : ax;
    reveal(TM.name, ny, nh, () => drawSheetName(ctx, T.N, nx, ny, s.N, M, subC, al, u));
  }
  if (T.HK.length) reveal(TM.hook, Y.hook, T.HK.length * s.HK * 1.22, () => { ctx.fillStyle = textC; fill(ctx, T.HK, ax, Y.hook, s.HK, 1.22, faceFor(M, s.HK, u), al); });
  if (T.TL.length) reveal(TM.title, Y.title, T.TL.length * s.T * 1.14, () => { ctx.fillStyle = textC; fill(ctx, T.TL, ax, Y.title, s.T, 1.14, M.head, al); });
  let heroBase = 0;
  if (T.pr || T.HV.length) {
    const y0 = Y.hero + s.Poff;
    const hh = T.pr ? s.P : T.HV.length * s.H * 1.16;
    anchors.push({ at: heroAt, cy: Y.hero + (s.Poff + hh) / 2, sz: Math.min(hh, (s.P || s.H) * 1.05), n: 1 });
    // pop: 大きな要点は大きい所から弾んで止まる（字の左下を軸に）
    let popped = false;
    if (G.style === 'pop' && heroAt != null) {
      const p = prog(lt, heroAt, 0.36 * sl);
      const sc = lerp(1.35, 1, ease.outBack(p, 2.4));
      popped = true;
      ctx.save();
      ctx.translate(ax, y0 + hh); ctx.scale(sc, sc); ctx.rotate((1 - ease.outCubic(p)) * -0.06); ctx.translate(-ax, -(y0 + hh));
    }
    if (T.PL) reveal(heroAt, Y.hero, s.PL * 1.3, () => { ctx.fillStyle = subC; fill(ctx, [T.PL], ax, Y.hero, s.PL, 1.2, M.body, al, 0.08); });
    if (T.pr) {
      heroBase = y0 + s.P * 0.9;
      drawPrice(ctx, { T: { pr: T.pr }, s: { P: s.P }, M, ax0: ax, align: al, y: y0, lt, TM: { ...TM, priceAt: heroAt, priceStop: TM.priceAt === heroAt ? TM.priceStop : heroAt + 0.55 }, color: priceC, sub: textC, shift: { x: 0, y: 0 }, u });
    } else {
      heroBase = y0 + s.H * 0.88 + (T.HV.length - 1) * s.H * 1.16;
      reveal(heroAt, y0, T.HV.length * s.H * 1.16, () => T.HV.forEach((l, li) => {
        const small = T.hvK < 1 && !/[0-9]/.test(l);
        richDraw(ctx, l, ax, y0 + s.H * 0.88 + li * s.H * 1.16, small ? s.H * T.hvK : s.H, M, { k: small ? 1 : T.hvK, u, color: textC, numColor: priceC, align: al });
      }));
    }
    if (popped) ctx.restore();
  }
  if (T.rows.length) {
    const sR = s.R, sL = sR * 0.8;
    const rh = sR * 1.32;
    T.rows.forEach((r, j) => {
      const y0 = T.rowsBeside ? heroBase - T.rows.length * rh + j * rh + sR * 0.2
        : Y.rows + j * rh + (T.ctaAt === 'row' && j === T.rows.length - 1 ? Math.max(0, (T.ph - rh) / 2) : 0) + (T.ctaAt === 'rowsSide' ? Math.max(0, (T.rowsH - T.rows.length * rh) / 2) : 0);
      if (!T.rowsBeside) anchors.push({ at: restAt[j], cy: y0 + sR * 0.62, sz: sR * 1.15, n: r.i + 1 });
      reveal(restAt[j], y0, rh, () => {
        let lw = 0;
        if (r.label) { setF(ctx, sL, M.body); lw = ctx.measureText(r.label).width + sR * 0.35; }
        setF(ctx, sR, M.body);
        const vw = ctx.measureText(r.v).width;
        const x0 = center ? ax - (lw + vw) / 2 : tb.x + (T.rowsBeside ? T.heroLastW + T.b * 0.45 : 0);
        if (r.label) { ctx.fillStyle = subC; fill(ctx, [r.label], x0, y0 + (sR - sL) * 0.88, sL, 1.2, M.body, 'left'); }
        ctx.fillStyle = textC; fill(ctx, [r.v], x0 + lw, y0, sR, 1.2, M.body, 'left');
      });
    });
  }
  if (T.C.length) {
    const sC = s.C, pw = T.pw, ph = T.ph;
    let x0, y0;
    if (T.ctaAt === 'hero') { x0 = tb.x + T.heroLastW + T.b * 0.45; y0 = heroBase - ph + (T.pr ? s.P * 0.02 : s.H * 0.1); }
    else if (T.ctaAt === 'row') { const n = T.rows.length; x0 = tb.x + T.lastRowW + T.b * 0.45; y0 = Y.rows + (n - 1) * s.R * 1.32 + Math.max(0, (s.R * 1.32 - ph) / 2); }
    else if (T.ctaAt === 'side') { x0 = tb.x + tb.w - pw; y0 = Y.title + T.TL.length * s.T * 1.14 - s.T * 0.14 - ph; }
    else if (T.ctaAt === 'foot') { x0 = tb.x + tb.w - pw; y0 = Y.foot + Math.max(0, (sheetNameH(T.N, s.N) - ph) / 2); }
    else if (T.ctaAt === 'rowsSide') { x0 = tb.x + tb.w - pw; y0 = Y.rows + Math.max(0, (T.rowsH - ph) / 2); }
    else { x0 = center ? ax - pw / 2 : tb.x + tb.w - pw; y0 = Y.cta; }
    reveal(TM.cta, y0, ph, () => {
      const fillC = panelC === P.accent ? P.bg : P.accent;
      ctx.fillStyle = fillC;
      roundRect(ctx, x0, y0, pw, ph, Math.min(ph / 2, ph * M.radius)); ctx.fill();
      const want = panelC === P.accent ? P.accent : P.onAccent;
      ctx.fillStyle = contrast(want, fillC) >= 4.5 ? want : textOn(fillC, P.ink);
      fill(ctx, T.C, x0 + pw / 2, y0 + sC * 0.47, sC, 1.25, M.body, 'center');
    });
  }
  if (G.style) sheetStyleText(ctx, G, TM, P, panelC, textC, lt, w, u, { Y, anchors, ax, al, center });
}
// 締めの字の飾り（style ごと）。字そのものは drawSheetText が組む。ここは題名の線と、行の左の列の番号札・チェックだけ
function sheetStyleText(ctx, G, TM, P, panelC, textC, lt, w, u, { Y, anchors, ax, al, center }) {
  const M = G.M, T = G.T, s = T.s, tb = G.RG.text, sl = M.m.slow, st = G.style;
  // 題名の下の線: list は accent の帯が左から伸びる（本編の見出しと同じ）、book は鉛筆で引いた線
  if (T.TL.length && TM.title != null && (st === 'list' || st === 'book')) {
    const last = T.TL[T.TL.length - 1];
    const lw = wOf(ctx, [last], M.head, s.T);
    const y = Y.title + (T.TL.length - 1) * s.T * 1.14 + s.T * 1.06;
    const x0 = center ? ax - lw / 2 : ax;
    const p = ease.outExpo(prog(lt, TM.title + 0.32, 0.36 * sl));
    if (st === 'list') {
      const c = contrast(P.accent, panelC) >= 1.6 ? P.accent : textC;
      ctx.fillStyle = c; ctx.fillRect(x0, y, lw * p, Math.max(3, u * 0.008));
    } else {
      const pen = contrast(P.accent, panelC) >= 2.2 ? P.accent : textC;
      strokeLine(ctx, x0 - u * 0.006, y + u * 0.006, x0 + lw * 1.02, y - u * 0.004, p, pen, Math.max(3, u * 0.009));
    }
  }
  if (!G.SS || !G.SS.lcol || !anchors.length) return;
  const colW = G.SS.lcol * w, cx = tb.x - colW * 0.52;
  if (st === 'list') {
    // 番号札は要点が2つ以上のときだけ（本編と同じ）
    if (G.nPoints < 2) return;
    const badge = contrast(P.accent, panelC) >= 1.6 ? P.accent : textC;
    const onBadge = textOn(badge, P.ink === badge ? '#FFFFFF' : P.ink);
    anchors.forEach((a) => {
      if (a.at == null) return;
      const r = Math.min(colW * 0.4, a.sz * 0.42);
      const k = ease.outBack(prog(lt, a.at + 0.06, 0.26 * sl), 2.2);
      numBadge(ctx, M, cx, a.cy, r, a.n, badge, onBadge, clamp(k, 0, 1.3));
    });
  } else if (st === 'book') {
    const pen = contrast(P.accent, panelC) >= 2.2 ? P.accent : textC;
    anchors.forEach((a) => {
      if (a.at == null) return;
      const bs = Math.min(colW * 0.62, a.sz * 0.62);
      const pa = prog(lt, a.at, 0.12);
      if (pa <= 0) return;
      ctx.save();
      ctx.globalAlpha *= pa;
      ctx.strokeStyle = textC; ctx.lineWidth = Math.max(2, u * 0.004);
      roundRect(ctx, cx - bs / 2, a.cy - bs / 2, bs, bs, bs * 0.14); ctx.stroke();
      ctx.restore();
      checkMark(ctx, cx + bs * 0.08, a.cy - bs * 0.05, bs * 1.05, prog(lt, a.at + 0.18, 0.3 * sl), pen, Math.max(3, u * 0.009));
    });
  }
}
// list: 紙の上の要点の場所（focus）に、色面と同じ番号の印（本編の印と同じ形）
function sheetMarks(ctx, G, I, P, TM, lt, sw, shh, u) {
  if (G.style !== 'list' || I.points.length < 2 || !I.focus) return;
  const M = G.M;
  const at = TM.rows.filter((r) => r != null).sort((a, b) => a - b);
  // 締めの要点の打点の順（一番目＝大きな要点 points[0]）に合わせる
  const order = [0, ...I.points.map((_, i) => i).filter((i) => i > 0)];
  ctx.save();
  ctx.translate(-sw / 2, -shh / 2);
  order.forEach((i, j) => {
    const r = I.focus[i];
    if (!r || at[j] == null) return;
    const k = ease.outBack(prog(lt, at[j] + 0.1, 0.3 * M.m.slow), 2);
    const a = clamp((lt - at[j] - 0.1) / 0.06);
    if (a <= 0) return;
    const sc = lerp(1.3, 1, clamp(k));
    const cx = (r.x + r.w / 2) * sw, cy = (r.y + r.h / 2) * shh;
    const ww = r.w * sw * sc + u * 0.016, hh = r.h * shh * sc + u * 0.016;
    ctx.globalAlpha = a;
    const lw = u * 0.0045;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw * 2.4;
    roundRect(ctx, cx - ww / 2, cy - hh / 2, ww, hh, u * 0.008); ctx.stroke();
    ctx.strokeStyle = P.accent; ctx.lineWidth = lw;
    roundRect(ctx, cx - ww / 2, cy - hh / 2, ww, hh, u * 0.008); ctx.stroke();
    const br = u * 0.024;
    const bx = Math.max(br * 0.2, cx - ww / 2), by = cy - hh / 2;
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(bx, by, br * 1.18 * clamp(k), 0, Math.PI * 2); ctx.fill();
    numBadge(ctx, { ...M, key: M.key === 'joushitsu' ? 'yasashii' : M.key }, bx, by, br, i + 1, P.accent, P.onAccent, clamp(k));
  });
  ctx.restore();
}
// 色面の形（style ごと）。off は滑り込みのずれ
function sheetPanel(ctx, G, P, panelC, w, h, u, off, lt) {
  const M = G.M, st = G.style, vert = G.side === 'bottom', e = G.RG.edge;
  const slope = G.SS && !G.fallback ? G.SS.slope * (vert ? h : w) : 0;
  const path = () => {
    ctx.beginPath();
    if (vert) { ctx.moveTo(-10, e + slope + off); ctx.lineTo(w + 10, e - slope + off); ctx.lineTo(w + 10, h + u + off); ctx.lineTo(-10, h + u + off); }
    else { ctx.moveTo(e + slope + off, -10); ctx.lineTo(e - slope + off, h + 10); ctx.lineTo(w + u + off, h + 10); ctx.lineTo(w + u + off, -10); }
    ctx.closePath();
  };
  if (st === 'book') {
    // ちぎった縁の紙（白い切り口・粒・影）。画面の左右から少し内側、下は画面の外まで
    const mx = 0.03 * w;
    const pw = w - 2 * mx, top = e + off, ph = h + u - e;
    ctx.save();
    ctx.translate(w / 2, top + ph / 2); ctx.rotate(-0.008);
    const pts = tornPts(41, pw, ph, u * 0.006, u * 0.02);
    cutout(ctx, u, (c) => polyPath(c, pts), panelC, 0.15, { rim: 0.005 });
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.fillStyle = panelC;
  ctx.shadowColor = 'rgba(20,14,8,0.14)'; ctx.shadowBlur = u * 0.03;
  path(); ctx.fill();
  ctx.restore();
  if (st === 'pop') {
    // 奥に題名をとても大きく薄く（色面の中だけ）
    const word = String(G.T.TL.join('') || '').trim();
    if (word) {
      ctx.save(); path(); ctx.clip();
      const gs = (h - e) * 0.62;
      ctx.fillStyle = hexMixC(panelC, textOn(panelC, P.ink), 0.12);
      setF(ctx, gs, M.head); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const drift = Math.max(0, lt) * u * 0.05;
      ctx.translate(-u * 0.05 - drift, e + off + gs * 0.92); ctx.rotate(-Math.atan2(2 * slope, w));
      ctx.fillText(word, 0, 0);
      ctx.restore();
    }
    return;
  }
  if (st === 'list') {
    // 縁の線（本編の斜めの色面と同じ: accent の帯）
    ctx.save(); path(); ctx.clip();
    ctx.strokeStyle = contrast(P.accent, panelC) >= 1.4 ? P.accent : textOn(panelC, P.ink); ctx.lineWidth = u * 0.01;
    const d = u * 0.006;
    ctx.beginPath();
    if (vert) { ctx.moveTo(-10, e + slope + off + d); ctx.lineTo(w + 10, e - slope + off + d); }
    else { ctx.moveTo(e + slope + off + d, -10); ctx.lineTo(e - slope + off + d, h + 10); }
    ctx.stroke(); ctx.restore();
  }
  if (M.rule) {
    ctx.fillStyle = rgba(P.accent, 0.9);
    const d = u * 0.022, lw = Math.max(1, u * 0.0022);
    if (vert) ctx.fillRect(0, e + off + d, w, lw); else ctx.fillRect(e + off + d, 0, lw, h);
  }
}
function hexMixC(a, b, k) { return mixHex(a, b, k); }
// style ごとの色面の色
function sheetPanelColorOf(G, M, P) {
  if (G.style === 'book') return M.key === 'joushitsu' ? '#FDFBF6' : '#FFFBF0';
  if (G.style === 'pop') return P.accent;
  return sheetPanelColor(M, P);
}
// from: 締めに入る直前の画面上のチラシの矩形（傾き0）
// style: notice の決め技の名前（list・book・pop）。無い・知らない名前なら今までの締め（1画素も変えない）
export function drawSheetClosing(ctx, { A, L, P, I, lt, from, style }) {
  if (sheetStyleOf(style)) return drawSheetClosingStyled(ctx, { A, L, P, I, lt, from, style });
  const w = L.w, h = L.h, u = Math.min(w, h);
  const G = sheetLayout(ctx, { w, h }, I, A);
  const M = G.M, TM = closeTimes(I), sl = M.m.slow;
  const panelC = sheetPanelColor(M, P);
  // 地（紙を置く机）
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
  // 色面が滑り込む（紙より先に下に敷く）
  const pk = G.empty ? 0 : M.key === 'joushitsu' ? ease.inOut(prog(lt, 0, TM.panel)) : ease.outBack(prog(lt, 0, TM.panel), M.key === 'genki' ? 1.5 : 0.9);
  const vert = G.side === 'bottom';
  const full = vert ? h - G.RG.edge + u * 0.05 : w - G.RG.edge + u * 0.05;
  const off = (1 - pk) * full;
  if (!G.empty) {
    ctx.save();
    ctx.fillStyle = panelC;
    ctx.shadowColor = 'rgba(20,14,8,0.14)'; ctx.shadowBlur = u * 0.03;
    if (vert) ctx.fillRect(0, G.RG.edge + off, w, h - G.RG.edge + u);
    else ctx.fillRect(G.RG.edge + off, 0, w - G.RG.edge + u, h);
    ctx.restore();
    if (M.rule) {
      ctx.fillStyle = rgba(P.accent, 0.9);
      const d = u * 0.022, lw = Math.max(1, u * 0.0022);
      if (vert) ctx.fillRect(0, G.RG.edge + off + d, w, lw); else ctx.fillRect(G.RG.edge + off + d, 0, lw, h);
    }
  }
  // 色面の字（紙が運ばれる間は紙の下になる）
  // 字は色面と一緒に運ばない（画面の端で切れる）。色面が着いてから定位置で入る
  if (!G.empty) drawSheetText(ctx, G, TM, P, panelC, lt, w, u);
  // 紙: 直前の位置から定位置へ運ばれ、傾いて置かれる（運ぶ間は浮いて影が離れ、置かれると影が締まる）
  // （style つきの締めは drawSheetClosingStyled。ここは既定のまま）
  const PH = 0.55 * sl;
  const k = ease.inOut(prog(lt, 0, PH));
  const S = G.sheet;
  const f0 = from || S;
  const cx = lerp(f0.x + f0.w / 2, S.x + S.w / 2, k), cy = lerp(f0.y + f0.h / 2, S.y + S.h / 2, k);
  const sw = lerp(f0.w, S.w, k), shh = lerp(f0.h, S.h, k);
  const land = lt - PH;
  const settle = land > 0 ? Math.exp(-7 * land) * Math.sin(16 * land) * 0.012 * (0.5 + M.m.over * 0.5) : 0;
  const drift = Math.max(0, land) * 0.0025;
  const rot = G.rot * (M.key === 'joushitsu' ? ease.inOut(k) : ease.outBack(k, 1.2)) + settle + drift * Math.sign(G.rot);
  const lift = Math.sin(Math.PI * k);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  const bw = u * 0.012; // 紙の白い縁
  ctx.save();
  ctx.shadowColor = `rgba(20,14,8,${0.26 - 0.08 * lift})`; ctx.shadowBlur = u * (0.02 + 0.05 * lift); ctx.shadowOffsetY = u * (0.008 + 0.03 * lift); ctx.shadowOffsetX = u * 0.004;
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-sw / 2 - bw, -shh / 2 - bw, sw + bw * 2, shh + bw * 2);
  ctx.restore();
  ctx.drawImage(A.img, -sw / 2, -shh / 2, sw, shh);
  // 光が1回だけ紙の上を走る
  sweepLight(ctx, sw, shh, lt, TM, sl, (c) => { c.translate(-sw / 2, -shh / 2); c.beginPath(); c.rect(0, 0, sw, shh); c.clip(); });
  ctx.restore();
}
// style つきの締め（list・book・pop）。lt=0 の絵は既定と同じ（地は P.bg・傾き0・平らな紙が from の位置）。style の物は lt>0 で入る
function drawSheetClosingStyled(ctx, { A, L, P, I, lt, from, style }) {
  const w = L.w, h = L.h, u = Math.min(w, h);
  const G = sheetLayout(ctx, { w, h }, I, A, style);
  const M = G.M, TM = closeTimes(I), sl = M.m.slow, st = G.style;
  const panelC = sheetPanelColorOf(G, M, P);
  // 地: lt=0 は P.bg。book は紙が入るのと一緒に、本編の机の色（生成りを少し茶に寄せた色）へ移る（生成りの紙が地に溶けない）
  ctx.fillStyle = st === 'book' ? mixHex(P.bg, '#8A6A3A', 0.16 * ease.inOut(prog(lt, 0, TM.panel))) : P.bg;
  ctx.fillRect(0, 0, w, h);
  const vert = G.side === 'bottom';
  // 色面の入り: list・book は下から（book は紙なので少し遅れて弾む）、pop は強く弾んで差し込む
  const pLen = TM.panel * (st === 'pop' ? 0.8 : 1);
  const pk = G.empty ? 0 : M.key === 'joushitsu' ? ease.inOut(prog(lt, 0, pLen)) : ease.outBack(prog(lt, 0, pLen), st === 'pop' ? 2.2 : M.key === 'genki' ? 1.5 : 0.9);
  const full = vert ? h - G.RG.edge + u * 0.08 + (G.SS ? G.SS.slope * h : 0) : w - G.RG.edge + u * 0.08;
  const off = (1 - pk) * full;
  if (!G.empty) {
    sheetPanel(ctx, G, P, panelC, w, h, u, off, lt);
    drawSheetText(ctx, G, TM, P, panelC, lt, w, u);
  }
  // 紙: 直前の位置から定位置へ。pop は一度上へ跳ねてから落ち、着地でつぶれて戻る
  const PH = 0.55 * sl;
  const k = ease.inOut(prog(lt, 0, PH));
  const S = G.sheet;
  const f0 = from || S;
  let cx = lerp(f0.x + f0.w / 2, S.x + S.w / 2, k), cy = lerp(f0.y + f0.h / 2, S.y + S.h / 2, k);
  if (st === 'pop') cy -= Math.sin(Math.PI * k) * 0.06 * h;
  const sw = lerp(f0.w, S.w, k), shh = lerp(f0.h, S.h, k);
  const land = lt - PH;
  const settle = land > 0 ? Math.exp(-7 * land) * Math.sin(16 * land) * 0.012 * (0.5 + M.m.over * 0.5) : 0;
  const drift = Math.max(0, land) * 0.0025;
  const rot = G.rot * (M.key === 'joushitsu' ? ease.inOut(k) : ease.outBack(k, 1.2)) + settle + drift * Math.sign(G.rot);
  const lift = Math.sin(Math.PI * k);
  // pop の着地のつぶれ（紙の下の縁を軸に）
  const sq = st === 'pop' && land > 0 ? 0.07 * Math.exp(-12 * land) * Math.cos(24 * land) : 0;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  if (sq) { ctx.translate(0, shh / 2); ctx.scale(1 + sq, 1 - sq); ctx.translate(0, -shh / 2); }
  const bw = u * 0.012;
  ctx.save();
  ctx.shadowColor = `rgba(20,14,8,${0.26 - 0.08 * lift})`; ctx.shadowBlur = u * (0.02 + 0.05 * lift); ctx.shadowOffsetY = u * (0.008 + 0.03 * lift); ctx.shadowOffsetX = u * 0.004;
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-sw / 2 - bw, -shh / 2 - bw, sw + bw * 2, shh + bw * 2);
  ctx.restore();
  ctx.drawImage(A.img, -sw / 2, -shh / 2, sw, shh);
  sweepLight(ctx, sw, shh, lt, TM, sl, (c) => { c.translate(-sw / 2, -shh / 2); c.beginPath(); c.rect(0, 0, sw, shh); c.clip(); });
  sheetMarks(ctx, G, I, P, TM, lt, sw, shh, u);
  // book: 置かれたら上の2つの角をテープで留める（大きい所から貼られる）
  if (st === 'book' && land > 0) {
    [[-1, 0.0], [1, 0.08]].forEach(([sx, dt], i) => {
      const p = prog(land, dt, 0.22);
      if (p <= 0) return;
      const sc = lerp(1.25, 1, ease.outCubic(p));
      ctx.save(); ctx.globalAlpha *= clamp(p * 3);
      ctx.translate(sx * sw / 2 - sx * sw * 0.02, -shh / 2); ctx.scale(sc, sc);
      tape(ctx, u, 0, 0, sw * 0.26, sx * 0.62, i + 3);
      ctx.restore();
    });
  }
  ctx.restore();
}

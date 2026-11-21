// 写真の型（product・shop）の決め技「split（色面で割る）」。input.style = "split"。
// 画面を斜めの線（10〜14度）で「平らな色面」と「写真」の2つに割る。色面が主役の半分を持ち、字は全部色面の上（写真にじかに字を置かない）。
//  0秒〜   画面全体が色面。冒頭の一言（hook）が色面いっぱいの大きな字。斜めの線が画面の端を走り、写真が滑り込んで色面を押しのける
//  次      色面に名前（title）が大きく組まれる（hook は小さくなって上に残る）。写真の側は主役の全体
//  見せ場  色面の帯がまるごと反対側へ倒れ込む（斜めの向きも逆になる）。帯が通った後ろの写真が次の見せ場（details／店は details と door）。
//          色面には、その拍の要点が1つ大きく（値段は数字を大きく・単位を小さく）。割れ目が動くこと自体が場面の切り替え
//  締め    （この型専用。lib/closing.js は使わない）割れ目が浅い角度で落ち着き、写真が端まで届く2面のポスターになる。
//          色面に hook（小）・名前（大）・一番大事な要点（とても大きく）・残りの要点・店の名前・呼びかけ。斜めの線と帯の縞はこの型の記号として残す。
//          入り切ったら、写真がごくゆっくり寄り、線に沿って光が1回走る
// 割る向き: 縦長の画面は上下に割る（色面は上か下）。正方形に近い画面は左右に割る。色面の幅は画面の4〜5割で、主役が写真の側に切れずに収まる所まで。
// 雰囲気: yasashii＝生成り（bg）の色面に濃い字・accent の縞・斜めはゆるく／genki＝accent の色面に読める方の字・太い縞・斜めは強く・弾む／
//         joushitsu＝濃い色（ink）の色面に生成りの字・細い2本罫・斜めは浅く・ゆっくり
// draw は t だけで絵が決まる。w,h を決め打ちしない。最上位で document に触らない。
import { clamp, lerp, prog, ease, rgba, textOn, subOn, contrast, wrapJa, textUnits } from '../kit.js';
import { setF, wOf, fill, tagBlock, drawNameRule, nameRuleH, nameRuleW, shade, isPriceRow } from '../parts.js';
import { niceWrap } from '../closing.js';
import { moodOf, faceFor } from '../mood.js';
import { palette, assets, camTransform } from '../photo.js';
import { normInputP } from './product_common.js';
import { normShop, baseTimes } from './shop_common.js';

const MAXCH = 14;
const NL = String.fromCharCode(10);
const DEG = Math.PI / 180;
// 雰囲気ごとの斜め・動き
const LOOK = {
  yasashii: { tilt: 11.5, closeTilt: 5.5, move: 0.46, split: 0.46, bounce: 0 },
  genki: { tilt: 14, closeTilt: 6.5, move: 0.36, split: 0.38, bounce: 1 },
  joushitsu: { tilt: 10, closeTilt: 4.5, move: 0.6, split: 0.6, bounce: 0 },
};
const LOOK_SPLIT = (M) => (LOOK[M.key] || LOOK.yasashii).split;
const SHARE_MAX = 0.5, SHARE_MIN = 0.4, BEAT_SHARE = 0.47;

// ---------- 入力と時刻表 ----------
function model(kind, input, TL) {
  const I = kind === 'shop' ? normShop(input) : normInputP(input);
  const M = moodOf(I);
  const K = LOOK[M.key] || LOOK.yasashii;
  const base = kind === 'shop' ? baseTimes(I) : TL;
  const D = base.D, Tc = base.tClose;
  // 見せ場: product は details（1〜3）、shop は details（0〜2）＋入口
  let beats = kind === 'shop' ? [...I.details, I.door] : I.details.slice();
  // 名前のあとが長く止まるとき（見せ場が少ない）は、主役の全体を反対側で見せる拍を1つ足す
  if ((base.tClose - (0.4 + LOOK_SPLIT(M) + 0.06 + 0.9)) / Math.max(1, beats.length) > 2.3) beats = [I.subject, ...beats];
  const nb = beats.length;
  const T_RUN = 0.08, RUN = 0.3;
  const tSplit = T_RUN + RUN + 0.02, split = K.split;
  const tLand = tSplit + split;
  const tTitle = tLand + 0.06;
  const move = K.move;
  const heroMin = tTitle + 0.9;
  const beatLen = clamp((Tc - heroMin) / Math.max(1, nb), 1.15, 2.3);
  const tB0 = Tc - nb * beatLen;
  const bt = beats.map((_, k) => tB0 + k * beatLen);
  const cmove = move * 1.15;
  const cLand = Tc + cmove;
  // 締めの中身と入る時刻（入り切るまでを締めの長さに収める）
  const items = closeItemKeys(I);
  const room = D - cLand - 1.5;
  const gap = clamp(room / Math.max(1, items.length), 0.18, M.key === 'joushitsu' ? 0.36 : M.key === 'genki' ? 0.26 : 0.3);
  const cAt = items.map((_, i) => cLand + 0.06 + i * gap);
  const cLast = cAt.length ? cAt[cAt.length - 1] + 0.35 : cLand + 0.2;
  const tSweep = Math.min(cLast + 0.25, D - 1.1);
  return { kind, I, M, K, D, Tc, beats, nb, T_RUN, RUN, tSplit, split, tLand, tTitle, move, beatLen, bt, cmove, cLand, items, cAt, cLast, tSweep };
}
function closeItemKeys(I) {
  const out = [];
  if (I.hook) out.push('hook');
  if (I.title) out.push('title');
  if (I.np) out.push('key');
    if (I.name) out.push('name');
  if (I.cta) out.push('cta');
  return out;
}
// 見せ場の拍ごとの言葉: 要点を順に。要点が足りない拍は名前・店名（入力の言葉だけ）
function beatText(I, k) {
  if (I.points[k]) return { p: I.points[k], kicker: I.title || I.name || '' };
  const fb = [I.title, I.name, I.hook].filter(Boolean);
  const extra = k - I.np;
  const word = fb.length ? fb[extra % fb.length] : '';
  return word ? { word, kicker: word === I.title ? I.name : I.title } : null;
}

// ---------- 割り付け（向き・帯の位置・カメラ） ----------
const AX = (L, o) => (o === 'h' ? L.h : L.w);
const AL = (L, o) => (o === 'h' ? L.w : L.h);
const at = (e, s, len) => e.a + ((e.b - e.a) * s) / len;
const P2 = (o, s, c) => (o === 'h' ? [s, c] : [c, s]);
const lerpE = (p, q, k) => ({ a: lerp(p.a, q.a, k), b: lerp(p.b, q.b, k) });
const shiftE = (e, d) => ({ a: e.a + d, b: e.b + d });
function safeAx(L, o) { return o === 'h' ? [0.1 * L.h, 0.88 * L.h] : [0.035 * L.w, 0.965 * L.w]; }
function safeAl(L, o) { return o === 'h' ? [0, L.w] : [0.1 * L.h, 0.88 * L.h]; }
// 帯の縁: side='hi' は色面が下（右）、'lo' は上（左）。share=色面の割合、sg=斜めの向き
function edges(L, o, side, share, sg, deg) {
  const X = AX(L, o), d = Math.tan(deg * DEG) * AL(L, o) / 2;
  const c = side === 'hi' ? (1 - share) * X : share * X;
  const e = { a: c - sg * d, b: c + sg * d };
  const T = share * X + 2 * d + 0.05 * X; // 帯の厚み（色面＋はみ出し）。倒れる途中も両側の写真が見える
  return side === 'hi' ? { e1: e, e2: shiftE(e, T) } : { e1: shiftE(e, -T), e2: e };
}
// 写真の側（region='lo' は e1 の手前、'hi' は e2 の向こう）に、範囲 r（画像の正規化座標）を置くカメラ。
// s が null なら写真の側を覆う最小の大きさ。返す cam は画像の左上の画面座標と倍率
function solveCam(L, A, o, region, E, r, sWant, { relax = 0 } = {}) {
  const X = AX(L, o), Y = AL(L, o);
  const e = region === 'lo' ? E.e1 : E.e2;
  const B0 = region === 'lo' ? 0 : Math.min(e.a, e.b), B1 = region === 'lo' ? Math.max(e.a, e.b) : X;
  const al0 = o === 'h' ? A.iw : A.ih, ac0 = o === 'h' ? A.ih : A.iw;
  const cover = Math.max(Y / al0, (B1 - B0) / ac0) * 1.002;
  const s = Math.max(cover, sWant || 0);
  const Ial = al0 * s, Iac = ac0 * s;
  const r0 = o === 'h' ? r.x : r.y, rl = o === 'h' ? r.w : r.h, rc0 = o === 'h' ? r.y : r.x, rcl = o === 'h' ? r.h : r.w;
  const [sa, sb] = safeAl(L, o);
  let p = (sa + sb) / 2 - (r0 + rl / 2) * Ial;
  p = clamp(p, Y - Ial, 0);
  const s0 = p + r0 * Ial, s1 = s0 + rl * Ial;
  const m = L.u * 0.02;
  const [ax0, ax1] = safeAx(L, o);
  const rx = relax * X;
  const lim0 = region === 'lo' ? ax0 - rx : Math.max(at(e, s0, Y), at(e, s1, Y)) + m;
  const lim1 = region === 'lo' ? Math.min(at(e, s0, Y), at(e, s1, Y)) - m : ax1 + rx;
  let q = (lim0 + lim1) / 2 - (rc0 + rcl / 2) * Iac;
  q = clamp(q, B1 - Iac, B0);
  const c0 = q + rc0 * Iac, c1 = c0 + rcl * Iac;
  const err = Math.max(0, lim0 - c0) + Math.max(0, c1 - lim1) + Math.max(0, sa - s0 - 1) + Math.max(0, s1 - sb - 1);
  const cam = o === 'h' ? { x: p, y: q, s } : { x: q, y: p, s };
  return { cam, fit: err < 1.5, err };
}
// 主役を写真の側に切らずに収める帯の位置と向きを選ぶ（色面は4〜5割。足りなければ一番切れの少ない所）
function heroPlan(L, A, I, M, K, kind) {
  const orients = L.h / L.w >= 1.25 ? ['h'] : ['v', 'h'];
  const protects = [I.subject];
  if (kind === 'shop') {
    const box = (rs) => {
      const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
      return { x: clamp(x0 - 0.04), y: clamp(y0 - 0.05), w: Math.min(1, x1 + 0.04) - clamp(x0 - 0.04), h: Math.min(1, y1 + 0.05) - clamp(y0 - 0.05) };
    };
    // 建物全体が写真の側に入らないときは、入口・見せ場に avoid（のれん・看板など）も含めて色面に隠さない。それも入らなければ入口・見せ場だけ
    if (I.avoid && I.avoid.length) protects.push(box([I.door, ...I.details, ...I.avoid]));
    protects.push(box([I.door, ...I.details]));
  }
  const scx = I.subject.x + I.subject.w / 2, scy = I.subject.y + I.subject.h / 2;
  let best = null;
  for (const relax of [0, 0.035]) {
    for (const pr of protects) {
      for (const o of orients) {
        const pref = o === 'h' ? (scy <= 0.5 ? 'hi' : 'lo') : (scx <= 0.5 ? 'hi' : 'lo');
        for (const side of [pref, pref === 'hi' ? 'lo' : 'hi']) {
          const region = side === 'hi' ? 'lo' : 'hi';
          for (const sg of [1, -1]) {
            for (let sh = SHARE_MAX; sh >= SHARE_MIN - 1e-6; sh -= 0.01) {
              const E = edges(L, o, side, sh, sg, K.tilt);
              const r = solveCam(L, A, o, region, E, pr, null, { relax });
              const Ec = edges(L, o, side, sh, sg, K.closeTilt);
              const rc = solveCam(L, A, o, region, Ec, pr, null, { relax });
              if (r.fit && rc.fit) {
                const score = sh + (side === pref ? 0.015 : 0) + (o === orients[0] ? 0.03 : 0) - (pr !== I.subject ? 0.2 : 0) - relax * 3 + ((side === 'hi') === (sg === 1) ? 0.012 : 0);
                if (!best || score > best.score) best = { o, side, region, sg, share: sh, score, prot: pr, cam: r.cam, ccam: rc.cam, E, Ec, relax };
                break;
              }
            }
          }
        }
      }
      if (best) break;
    }
    if (best) break;
  }
  if (!best) {
    // どこにも収まらない（主役が写真の側より大きい）: 一番切れが少ない置き方。gap.md に書く
    for (const o of orients) for (const side of ['hi', 'lo']) for (const sg of [1, -1]) {
      const region = side === 'hi' ? 'lo' : 'hi';
      const E = edges(L, o, side, SHARE_MIN, sg, K.tilt), Ec = edges(L, o, side, SHARE_MIN, sg, K.closeTilt);
      const r = solveCam(L, A, o, region, E, I.subject, null), rc = solveCam(L, A, o, region, Ec, I.subject, null);
      const err = r.err + rc.err;
      if (!best || err < best.err) best = { o, side, region, sg, share: SHARE_MIN, prot: I.subject, cam: r.cam, ccam: rc.cam, E, Ec, cut: true, err };
    }
  }
  return best;
}
// 見せ場のカメラ: 範囲が写真の側の内側に大きく映るまで寄る（元画像の1pxが幅1080の画面で2.6pxまで）
function detailPlan(L, A, o, side, sg, K, r) {
  const region = side === 'hi' ? 'lo' : 'hi';
  const E = edges(L, o, side, BEAT_SHARE, sg, K.tilt);
  const X = AX(L, o), Y = AL(L, o);
  const e = region === 'lo' ? E.e1 : E.e2;
  const [ax0, ax1] = safeAx(L, o), [sa, sb] = safeAl(L, o);
  const inAc = region === 'lo' ? Math.min(e.a, e.b) - ax0 : ax1 - Math.max(e.a, e.b);
  const inAl = sb - sa;
  const al0 = o === 'h' ? A.iw : A.ih, ac0 = o === 'h' ? A.ih : A.iw;
  const rl = o === 'h' ? r.w : r.h, rc = o === 'h' ? r.h : r.w;
  const want = Math.min((inAl * 0.78) / (rl * al0), (inAc * 0.78) / (rc * ac0));
  const cap = (2.6 * L.w) / 1080;
  const res = solveCam(L, A, o, region, E, r, Math.min(want, cap));
  return { o, side, region, sg, E, cam: res.cam, fit: res.fit };
}

// 主役の全体を反対側で見せる拍: 名前の場面と同じく、主役が切れずに収まる色面の幅を探す
function subjectBeatPlan(L, A, o, side, sg, K, prots) {
  const region = side === 'hi' ? 'lo' : 'hi';
  let best = null;
  for (const pr of prots) {
    for (let sh = SHARE_MAX; sh >= SHARE_MIN - 1e-6; sh -= 0.01) {
      const E = edges(L, o, side, sh, sg, K.tilt);
      const r = solveCam(L, A, o, region, E, pr, null);
      if (r.fit) return { o, side, region, sg, E, cam: r.cam, fit: true, prot: pr };
      if (!best || r.err < best.err) best = { o, side, region, sg, E, cam: r.cam, fit: false, prot: pr, err: r.err };
    }
  }
  return best;
}
// ---------- 色 ----------
function colors(M, P) {
  if (M.key === 'genki') {
    const ink = textOn(P.accent, P.ink);
    const stripe = contrast(P.ink, P.accent) >= 1.8 && ink === '#FFFFFF' ? P.ink : ink === '#FFFFFF' ? '#FFFFFF' : P.ink;
    return { panel: P.accent, ink, num: ink, sub: subOn(P.accent, ink, 0.85), stripe, bar: stripe };
  }
  if (M.key === 'joushitsu') {
    const panel = P.ink;
    const ink = contrast(P.bg, panel) >= 4.5 ? P.bg : textOn(panel, P.ink);
    const num = contrast(P.accent, panel) >= 3 ? shade(P.accent, 0.25) : ink;
    return { panel, ink, num: contrast(num, panel) >= 3 ? num : ink, sub: subOn(panel, ink, 0.72), stripe: ink, bar: ink };
  }
  const num = contrast(P.accent, P.bg) >= 3 ? P.accent : P.ink;
  return { panel: P.bg, ink: P.ink, num, sub: subOn(P.bg, P.ink, 0.7), stripe: P.accent, bar: P.accent };
}

// ---------- 文字の組み（色面の中の箱に、上から順に積む。入らなければ全体を少しずつ小さく） ----------
function linesOf(text, big) {
  const s = String(text || '');
  if (s.includes(NL)) return s.split(NL).map((l) => l.trim()).filter(Boolean);
  return (big && textUnits(s) > 7 && niceWrap(s)) || wrapJa(s, MAXCH);
}
// 長い要点は「・」「、」空白の直後で2行に割る（字は変えず改行だけ。語の途中で切らない）
function softBreak(p) {
  const v = String(p.value || '');
  if (v.includes(NL) || textUnits(v) <= 8 || isPriceRow(p)) return p;
  const ch = [...v], total = textUnits(v);
  let best = -1, bd = 1e9;
  for (let i = 1; i < ch.length - 1; i++) {
    if (!'・、 　／'.includes(ch[i - 1])) continue;
    const d = Math.abs(textUnits(ch.slice(0, i).join('')) - total / 2);
    if (d < bd && d < total * 0.3) { bd = d; best = i; }
  }
  return best < 0 ? p : { ...p, value: ch.slice(0, best).join('').trim() + NL + ch.slice(best).join('').trim() };
}
// 改行を1行にまとめる（lib/closing.js の締めと同じ: 日本語どうしの間には空白を入れない）
const joinL = (v) => String(v || '').split(NL).map((l) => l.trim()).filter(Boolean).join(' ').replace(/([^ -~]) (?=[^ -~])/g, '$1');
// 2行に割る案（niceWrap）は、型の決まりどおり長い言葉だけ（hook は7字超・名前は5字超）。店の名前は割らない
// 14字を超える1行は、字種の切れ目（niceWrap）で2行に。だめなら wrapJa
function wrap14(t) {
  const v = String(t || '');
  if (textUnits(v) <= MAXCH) return [v];
  const b = niceWrap(v);
  return b && b.every((l) => textUnits(l) <= MAXCH) ? b : wrapJa(v, MAXCH);
}
function altLines(text, min = 5) {
  const s = String(text || '');
  if (s.includes(NL)) return [linesOf(s, true)];
  const a = wrapJa(s, MAXCH), b = textUnits(s) > min ? niceWrap(s) : null;
  return b ? [a, b] : [a];
}
function measure(ctx, M, u, sp, W, f) {
  if (sp.t === 'lines' && sp.alts) {
    const ms = sp.alts.map((ls) => measure(ctx, M, u, { ...sp, alts: null, lines: ls }, W, f));
    const room = sp.room || 1e9;
    const sc = (m) => m.s * Math.min(1, room / Math.max(1, m.h));
    return ms.reduce((a, b) => (sc(b) > sc(a) * 1.08 ? b : a));
  }
  if (sp.t === 'lines') {
    const s0 = sp.max * f;
    const F0 = faceFor(M, s0, u);
    let s = Math.min(s0, (W / wOf(ctx, sp.lines, sp.F || F0)) * 100);
    const F = sp.F || faceFor(M, s, u);
    s = Math.min(s, (W / wOf(ctx, sp.lines, F)) * 100);
    return { w: wOf(ctx, sp.lines, F, s), h: sp.lines.length * s * sp.lh, s, lines: sp.lines, draw(c, x, y, al, C) { c.fillStyle = C[sp.col || 'ink']; fill(c, sp.lines, x, y, s, sp.lh, F, al); } };
  }
  if (sp.t === 'tag') {
    const P0 = softBreak(sp.p);
    const b = tagBlock(ctx, M, P0, W, sp.max * f * (P0.label ? 1.6 : 1.2) * (textUnits(sp.p.value) > 8 && !isPriceRow(sp.p) ? 2.1 : 1), sp.max * f, u);
    return { w: b.w, h: b.h, s: b.s, draw(c, x, y, al, C) { b.draw(al === 'center' ? x - b.w / 2 : x, y, { ink: C.ink, num: C.num, sub: C.sub }, al); } };
  }
  if (sp.t === 'row') {
    const n = sp.ps.length, g = u * 0.045;
    let bs = sp.ps.map((p) => tagBlock(ctx, M, p, (W - g * (n - 1)) / n, sp.max * f * 1.3, sp.max * f, u));
    const sm = Math.min(...bs.map((b) => b.s));
    bs = sp.ps.map((p) => tagBlock(ctx, M, p, (W - g * (n - 1)) / n, sp.max * f * 1.3, sm, u));
    const w = bs.reduce((a, b) => a + b.w, 0) + g * (n - 1), h = Math.max(...bs.map((b) => b.h));
    return {
      w, h, s: sm,
      draw(c, x, y, al, C) {
        let xx = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x;
        bs.forEach((b) => { b.draw(xx, y + h - b.h, { ink: C.ink, num: C.num, sub: C.sub }, 'left'); xx += b.w + g; });
      },
    };
  }
  if (sp.t === 'combo') {
    // 一番大事な要点（とても大きく）と、残りの要点を右に縦に積む
    const g = u * 0.05, ps = sp.ps.map(softBreak), rest = ps.slice(1);
    const kw = rest.length ? W * 0.6 : W;
    let kb = tagBlock(ctx, M, ps[0], kw, sp.max * f * (ps[0].label ? 1.6 : 1.2) * (textUnits(ps[0].value) > 8 && !isPriceRow(ps[0]) ? 2.1 : 1), sp.max * f, u);
    let rb = [];
    if (rest.length) {
      const rw = W - kb.w - g;
      const each = Math.max(kb.h, u * 0.12) / rest.length - u * 0.02;
      rb = rest.map((p) => tagBlock(ctx, M, p, rw, each, sp.max * f * 0.42, u));
      const sm = Math.min(...rb.map((b) => b.s));
      rb = rest.map((p) => tagBlock(ctx, M, p, rw, each, sm, u));
    }
    // 右の列が小さすぎる（長い要点）ときは、残りの要点を大きな要点の下に1行ずつ並べる
    const below = rb.length && (sp.below || Math.min(...rb.map((b) => b.s)) < u * 0.034);
    if (below) {
      kb = tagBlock(ctx, M, ps[0], W, sp.max * f * 1.2, sp.max * f * (sp.below ? 1 : 0.8), u);
      const cw = (W - g * (rest.length - 1)) / rest.length;
      rb = rest.map((p) => tagBlock(ctx, M, p, cw, u * 0.16, u * 0.06 * Math.max(0.6, f), u));
      const sm = Math.min(...rb.map((b) => b.s));
      rb = rest.map((p) => tagBlock(ctx, M, p, cw, u * 0.16, sm, u));
    }
    const rh = below ? Math.max(...rb.map((b) => b.h)) : rb.reduce((a, b) => a + b.h, 0) + Math.max(0, rb.length - 1) * u * 0.02;
    const rwid = !rb.length ? 0 : below ? rb.reduce((a, b) => a + b.w, 0) + g * (rb.length - 1) : Math.max(...rb.map((b) => b.w));
    const w = below ? Math.max(kb.w, rwid) : kb.w + (rb.length ? g + rwid : 0), h = below ? kb.h + u * 0.02 + rh : Math.max(kb.h, rh);
    return {
      w, h, s: kb.s,
      draw(c, x, y, al, C) {
        const col = { ink: C.ink, num: C.num, sub: C.sub };
        const x0 = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x;
        const ax = (bw) => (al === 'center' ? x - bw / 2 : al === 'right' ? x - bw : x);
        if (below) {
          kb.draw(ax(kb.w), y, col, 'left');
          let xx = ax(rwid);
          rb.forEach((b) => { b.draw(xx, y + kb.h + u * 0.02, col, 'left'); xx += b.w + g; });
          return;
        }
        kb.draw(x0, y + h - kb.h, col, 'left');
        let yy = y + h - rh;
        rb.forEach((b) => { b.draw(x0 + kb.w + g, yy, col, 'left'); yy += b.h + u * 0.02; });
      },
    };
  }
  if (sp.t === 'cols') {
    const H = sp.Hf || 1e9, g = W * 0.06, wl = W * (sp.wide ? 0.56 : 0.44), wr = W - wl - g;
    const Ls = stack(ctx, M, u, sp.left, wl, H), Rs = stack(ctx, M, u, sp.right, wr, H);
    const h = Math.max(Ls.h, Rs.h);
    const subs = [...Ls.ms.map((m) => ({ m, dx: 0, dy: (h - Ls.h) / 2 + m.y, cw: wl })), ...Rs.ms.map((m) => ({ m, dx: wl + g, dy: (h - Rs.h) / 2 + m.y, cw: wr }))];
    return { w: W, h, s: Rs.ms.length ? Rs.ms[0].s : 0, subs, draw() {} };
  }
  if (sp.t === 'label') {
    // 店の名前（この型の締め）: 字間を空けた1行と、頭に短い棒
    const lines = [joinL(sp.text)];
    const s = Math.min(sp.max * f, (W * 0.85 / wOf(ctx, lines, M.body, 100, 0.18)) * 100);
    const bar = s * 1.6;
    const tw = wOf(ctx, lines, M.body, s, 0.18) + bar + s * 0.6;
    return { w: tw, h: s * 1.3, s, draw(c, x, y, al, C) {
      const x0 = al === 'center' ? x - tw / 2 : al === 'right' ? x - tw : x;
      c.fillStyle = C.bar; c.fillRect(x0, y + s * 0.62, bar, Math.max(2, s * 0.14));
      c.fillStyle = C.sub; fill(c, lines, x0 + bar + s * 0.6, y + s * 0.08, s, 1.3, M.body, 'left', 0.18);
    } };
  }
  if (sp.t === 'name') {
    const lines = [joinL(sp.text)];
    const s = Math.min(sp.max * f, (W * 0.95 / wOf(ctx, lines, M.body, 100, 0.22)) * 100);
    const tw = nameRuleW(ctx, lines, M, s, W);
    return { w: tw, h: nameRuleH(lines, s), s, draw(c, x, y, al, C) { const xx = al === 'right' ? x - tw : x; drawNameRule(c, lines, xx, y, s, M, C.sub, al === 'center' ? 'center' : 'left', W, u); } };
  }
  return { w: 0, h: 0, s: 0, draw() {} };
}
// 入らないときは、まず大きく組む物（flex: 要点・名前）を floor まで縮め、それでも入らなければ全部を縮める
function stack(ctx, M, u, specs, W, H) {
  let f = 1, out = null;
  const fk = specs.map(() => 1);
  for (let i = 0; i < 60; i++) {
    const ms = specs.map((sp, j) => ({ sp, ...measure(ctx, M, u, { ...sp, room: H * 0.8, Hf: H }, W, f * fk[j]) }));
    const gaps = ms.reduce((a, m, j) => a + (j < ms.length - 1 ? (m.sp.gap ?? 0.035) * u * Math.max(0.6, f) : 0), 0);
    const h = ms.reduce((a, m) => a + m.h, 0) + gaps;
    out = { ms, h, w: Math.max(0, ...ms.map((m) => m.w)), f };
    if (h <= H || f < 0.3) break;
    // 縮める順: pri の小さい物から（同じ pri はいっしょに）floor まで
    const open = specs.map((sp, j) => (sp.flex && fk[j] > sp.flex ? j : -1)).filter((j) => j >= 0);
    if (open.length) { const p = Math.min(...open.map((j) => specs[j].pri || 1)); open.forEach((j) => { if ((specs[j].pri || 1) === p) fk[j] = Math.max(specs[j].flex, fk[j] * 0.95); }); } else f *= 0.94;
  }
  let y = 0;
  out.ms.forEach((m, j) => { m.y = y; y += m.h + (j < out.ms.length - 1 ? (m.sp.gap ?? 0.035) * u * Math.max(0.6, out.f) : 0); });
  return out;
}
// 色面の中の文字の箱。上下に割るときは、斜めで背が高い側に寄せて組む（線の手前の三角も使う）
function placeText(ctx, L, M, o, side, E, specs, extraPad = 0) {
  const u = L.u;
  if (!specs.length) return null;
  if (o === 'h') {
    const x0 = 0.075 * L.w, W = 0.85 * L.w;
    const e = side === 'hi' ? E.e1 : E.e2;
    // 背が高い側: 色面が下なら線が上にある側、色面が上なら線が下にある側
    const tallLeft = side === 'hi' ? e.a < e.b : e.a > e.b;
    const al = M.align === 'center' ? 'center' : tallLeft ? 'left' : 'right';
    const padE = u * 0.05 + extraPad, padS = u * 0.025;
    const limit = (bw) => {
      const xa = al === 'left' ? x0 : al === 'right' ? x0 + W - bw : x0 + (W - bw) / 2;
      const ys = [at(e, xa, L.w), at(e, xa + bw, L.w)];
      return side === 'hi'
        ? { top: Math.max(...ys) + padE, bot: Math.min(0.88 * L.h, Math.min(E.e2.a, E.e2.b) - padS) }
        : { top: Math.max(0.1 * L.h, Math.max(E.e1.a, E.e1.b) + padS), bot: Math.min(...ys) - padE };
    };
    let lim = limit(W), B = stack(ctx, M, u, specs, W, lim.bot - lim.top);
    for (let i = 0; i < 2; i++) {
      const l2 = limit(B.w);
      const B2 = stack(ctx, M, u, specs, W, l2.bot - l2.top);
      lim = limit(B2.w);
      if (B2.h <= lim.bot - lim.top + 1) B = B2; else break;
    }
    const bx = al === 'left' ? x0 : al === 'right' ? x0 + W : x0 + W / 2;
    const by = lim.top + Math.max(0, (lim.bot - lim.top - B.h) / 2);
    return { ...B, x: bx, y: by, al, box: { x: x0, y: lim.top, w: W, h: lim.bot - lim.top } };
  }
  const pad = u * 0.05;
  const xa = side === 'hi' ? Math.max(E.e1.a, E.e1.b) + pad : 0.06 * L.w;
  const xb = side === 'hi' ? 0.94 * L.w : Math.min(E.e2.a, E.e2.b) - pad;
  const W = xb - xa, top = 0.11 * L.h, bot = 0.87 * L.h;
  const B = stack(ctx, M, u, specs, W, bot - top);
  const al = M.align === 'center' ? 'center' : 'left';
  return { ...B, x: al === 'center' ? xa + W / 2 : xa, y: top + Math.max(0, (bot - top - B.h) / 2), al, box: { x: xa, y: top, w: W, h: bot - top } };
}

// 段階ごとの中身
function specsFor(I, M, u, stage, k, bandHook = false, cols = false) {
  const hookL = I.hook ? linesOf(I.hook, true) : null;
  if (stage === 'open') {
    const word = I.hook || I.title || I.name;
    return word ? [{ t: 'lines', key: 'hook', lines: linesOf(word, true), alts: altLines(word, word === I.name ? 99 : 7), max: 0.42 * u, lh: 1.1, F: M.head, flex: 0.3 }] : [];
  }
  if (stage === 'hero') {
    const s = [];
    if (hookL && I.title) s.push({ t: 'lines', key: 'hook', lines: hookL, max: 0.065 * u, lh: 1.15, col: 'sub', gap: 0.03 });
    if (I.title) s.push({ t: 'lines', key: 'title', lines: linesOf(I.title, true), alts: altLines(I.title), max: 0.22 * u, lh: 1.12, F: M.head, flex: 0.4 });
    else if (hookL) s.push({ t: 'lines', key: 'hook', lines: hookL, max: 0.2 * u, lh: 1.12, F: M.head });
    if (I.name && !I.title && !hookL) s.push({ t: 'name', key: 'name', text: I.name, max: 0.05 * u });
    return s;
  }
  if (stage === 'beat') {
    const bt = beatText(I, k);
    if (!bt) return [];
    const s = [];
    if (bt.kicker) s.push({ t: 'lines', key: 'kicker', lines: wrap14(joinL(bt.kicker)), max: 0.055 * u, lh: 1.2, col: 'sub', gap: 0.025 });
    if (bt.p) s.push({ t: 'tag', key: 'main', p: bt.p, max: 0.45 * u, flex: 0.3 });
    else s.push({ t: 'lines', key: 'main', lines: bt.word === I.name ? wrapJa(bt.word, MAXCH) : linesOf(bt.word, true), alts: altLines(bt.word, bt.word === I.name ? 99 : 5), max: 0.22 * u, lh: 1.12, F: M.head, flex: 0.4 });
    return s;
  }
  // close
  const s = [];
  if (cols && I.title && I.np && isPriceRow(I.points[0])) {
    // 締め（上下に割るとき）: 色面を2段組みにする。左＝名前（大）と店の名前・呼びかけ、右＝一番大事な要点（とても大きく）と残りの要点
    const left = bandHook || !I.hook ? [] : [{ t: 'lines', key: 'hook', lines: wrap14(joinL(I.hook)), max: 0.045 * u, lh: 1.2, col: 'sub', gap: 0.02 }];
    left.push({ t: 'lines', key: 'title', lines: linesOf(I.title, true), alts: altLines(I.title), max: 0.2 * u, lh: 1.12, F: M.head, gap: 0.03, flex: 0.5, pri: 1 });
    if (I.name) left.push({ t: 'label', key: 'name', text: I.name, max: 0.034 * u, gap: 0.02 });
    if (I.cta) left.push({ t: 'lines', key: 'cta', lines: wrapJa(I.cta, MAXCH), max: 0.045 * u, lh: 1.2, col: 'num' });
    return [{ t: 'cols', key: 'cols', wide: !isPriceRow(I.points[0]), left, right: [{ t: 'combo', key: 'key', ps: I.points, max: 0.4 * u, below: true, flex: 0.35, pri: 2 }] }];
  }
  if (I.hook && !bandHook) s.push({ t: 'lines', key: 'hook', lines: wrap14(joinL(I.hook)), max: 0.05 * u, lh: 1.2, col: 'sub', gap: 0.016 });
  if (I.title) s.push({ t: 'lines', key: 'title', lines: I.title.includes(NL) || textUnits(I.title) > 9 ? linesOf(I.title, true) : [I.title], max: 0.2 * u, lh: 1.12, F: M.head, gap: 0.02, flex: 0.5, pri: 1 });
  if (I.np) s.push({ t: 'combo', key: 'key', ps: I.points, max: 0.32 * u, gap: 0.022, flex: 0.35, pri: 2 });
  if (I.name) s.push({ t: 'label', key: 'name', text: I.name, max: 0.034 * u, gap: 0.02 });
  if (I.cta) s.push({ t: 'lines', key: 'cta', lines: wrap14(joinL(I.cta)), max: 0.05 * u, lh: 1.2, col: 'num' });
  return s;
}

// ---------- 段階の並び（絵の状態） ----------
function plan(ctx, L, A, X) {
  const { I, M, K } = X;
  const H = heroPlan(L, A, I, M, K, X.kind);
  const o = H.o, X0 = AX(L, o);
  const states = [];
  // 冒頭: 色面だけ。線は写真が入ってくる側の端（画面の7%）を走る
  const lead = H.side === 'hi' ? H.E.e1 : H.E.e2;
  const cen = (lead.a + lead.b) / 2;
  const startC = H.side === 'hi' ? 0.07 * X0 + Math.abs(lead.b - lead.a) / 2 : 0.93 * X0 - Math.abs(lead.b - lead.a) / 2;
  const line0 = shiftE(lead, startC - cen);
  const full = H.side === 'hi' ? { e1: line0, e2: H.E.e2 } : { e1: H.E.e1, e2: line0 };
  states.push({ stage: 'open', side: 'full', E: full, lineE: line0, region: null, cam: null, t0: 0, move: 0 });
  states.push({ stage: 'hero', prot: H.prot, side: H.side, E: H.E, region: H.region, cam: H.cam, t0: X.tSplit, move: X.split, glue: 1, drift: [X.tTitle, X.bt.length ? X.bt[0] : X.Tc] });
  X.beats.forEach((r, k) => {
    const side = (k % 2 === 0) === (H.side === 'hi') ? 'lo' : 'hi';
    const sg = H.sg * (k % 2 === 0 ? -1 : 1);
    const whole = r === I.subject;
    const D = whole ? subjectBeatPlan(L, A, o, side, sg, K, H.prot === I.subject ? [I.subject] : [I.subject, H.prot]) : detailPlan(L, A, o, side, sg, K, r);
    states.push({ stage: 'beat', k, side, E: D.E, region: D.region, cam: D.cam, prot: whole ? D.prot : null, t0: X.bt[k], move: X.move, glue: 0.35, drift: [X.bt[k] + X.move, (X.bt[k + 1] ?? X.Tc) + X.move * 0.5] });
  });
  states.push({ stage: 'close', prot: H.prot, bandHook: o === 'h' && !!I.hook && textUnits(joinL(I.hook)) <= MAXCH, side: H.side, E: H.Ec, region: H.region, cam: H.ccam, t0: X.Tc, move: X.cmove, glue: 0.35, drift: [X.cLand, X.D] });
  states.forEach((st) => { st.text = placeText(ctx, L, M, o, st.side === 'full' ? (H.side === 'hi' ? 'hi' : 'lo') : st.side, st.side === 'full' ? { e1: { a: -X0, b: -X0 }, e2: { a: 2 * X0, b: 2 * X0 } } : st.E, specsFor(I, M, L.u, st.stage, st.k, st.bandHook, st.stage === 'close' && o === 'h'), st.bandHook ? bandW(L, M) : 0); });
  // 冒頭の箱は画面全体（線の位置に関係なく真ん中）
  if (states[0].text) {
    const B = states[0].text;
    const top = 0.14 * L.h, bot = 0.86 * L.h;
    const Wb = 0.84 * L.w;
    const S = stack(ctx, M, L.u, specsFor(I, M, L.u, 'open'), Wb, bot - top);
    states[0].text = { ...S, x: L.w / 2, y: top + (bot - top - S.h) / 2, al: 'center' };
    void B;
  }
  return { H, o, states };
}

// ---------- 描く部品 ----------
function bandPoly(c, L, o, f1, f2) {
  const Y = AL(L, o);
  const pts = [P2(o, 0, f1(0)), P2(o, Y, f1(Y)), P2(o, Y, f2(Y)), P2(o, 0, f2(0))];
  c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath();
}
const lineF = (e, Y, d = 0) => (s) => at(e, s, Y) + d;
function drawPhoto(c, A, L, o, region, E, cam, off, drift) {
  if (!cam) return;
  const X = AX(L, o), Y = AL(L, o), ov = 3;
  c.save();
  if (region === 'lo') bandPoly(c, L, o, () => -X, lineF(E.e1, Y, ov));
  else bandPoly(c, L, o, lineF(E.e2, Y, -ov), () => 2 * X);
  c.clip();
  // off: 帯に引かれて動く量（向きの軸に沿って）。drift: 中心へのごくゆっくりした寄り
  let { x, y, s } = cam;
  if (o === 'h') y += off; else x += off;
  if (drift && drift.k > 1) { x = drift.fx + (x - drift.fx) * drift.k; y = drift.fy + (y - drift.fy) * drift.k; s *= drift.k; }
  c.translate(x, y); c.scale(s, s);
  c.drawImage(A.img, 0, 0, A.iw, A.ih);
  c.restore();
}
// 帯の縁の記号（雰囲気で太さが変わる）。色面の内側へ
function drawStripes(c, L, o, M, C, E, full) {
  const Y = AL(L, o), u = L.u;
  const one = (e, dir) => {
    if (M.key === 'joushitsu') {
      const lw = Math.max(1.2, u * 0.0028);
      for (const d of [u * 0.016, u * 0.028]) { c.fillStyle = rgba(C.stripe, 0.85); bandPoly(c, L, o, lineF(e, Y, dir * d), lineF(e, Y, dir * (d + lw))); c.fill(); }
      return;
    }
    const sw = M.key === 'genki' ? u * 0.03 : u * 0.014;
    c.fillStyle = C.stripe;
    bandPoly(c, L, o, lineF(e, Y, 0), lineF(e, Y, dir * sw)); c.fill();
    if (M.key === 'genki') { c.fillStyle = rgba(C.stripe, 0.9); bandPoly(c, L, o, lineF(e, Y, dir * sw * 1.6), lineF(e, Y, dir * sw * 1.9)); c.fill(); }
  };
  if (full) return;
  one(E.e1, 1); one(E.e2, -1);
}
const bandW = (L, M) => L.u * (M.key === 'genki' ? 0.075 : 0.066);
// 締め: 冒頭の一言を、割れ目に沿った帯の上に組む（この型の記号）
function drawBandHook(c, L, o, M, C, P, I, E, side, k1, k2) {
  if (k1 <= 0) return;
  const Y = AL(L, o), u = L.u, bw = bandW(L, M) * ease.outCubic(k1);
  const e = side === 'hi' ? E.e1 : E.e2, dir = side === 'hi' ? 1 : -1;
  const stripe = M.key === 'joushitsu' ? C.ink : C.stripe;
  c.fillStyle = stripe; bandPoly(c, L, o, lineF(e, Y, 0), lineF(e, Y, dir * bw)); c.fill();
  if (k2 <= 0) return;
  const tcol = contrast(C.panel, stripe) >= 3 ? C.panel : textOn(stripe, P.ink);
  const line = joinL(I.hook);
  const sz = bandW(L, M) * 0.56;
  const F = faceFor(M, sz, u);
  const ang = Math.atan2(e.b - e.a, L.w);
  const center = M.align === 'center';
  const x0 = center ? L.w / 2 : 0.075 * L.w;
  const yc = at(e, x0, L.w) + dir * bw / 2;
  c.save();
  bandPoly(c, L, o, lineF(e, Y, 0), lineF(e, Y, dir * bw)); c.clip();
  c.translate(x0, yc); c.rotate(ang);
  c.globalAlpha = clamp(k2 * 2);
  c.translate((1 - ease.outCubic(k2)) * -u * 0.08, 0);
  setF(c, sz, F, sz * 0.12); c.fillStyle = tcol; c.textAlign = center ? 'center' : 'left'; c.textBaseline = 'middle';
  c.fillText(line, 0, sz * 0.04);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.restore();
}
// 走る線（冒頭）: 線が端から端へ伸びる
function drawRun(c, L, o, M, C, e, k, dir) {
  if (k <= 0) return;
  const Y = AL(L, o), u = L.u;
  const sw = M.key === 'genki' ? u * 0.03 : M.key === 'joushitsu' ? Math.max(1.5, u * 0.004) : u * 0.014;
  c.save();
  const len = Y * k;
  if (o === 'h') { c.beginPath(); c.rect(0, -1e4, len, 3e4); c.clip(); } else { c.beginPath(); c.rect(-1e4, 0, 3e4, len); c.clip(); }
  c.fillStyle = M.key === 'joushitsu' ? rgba(C.stripe, 0.85) : C.stripe;
  bandPoly(c, L, o, lineF(e, Y, -dir * sw / 2), lineF(e, Y, dir * sw / 2)); c.fill();
  c.restore();
}
// 線に沿って光が1回走る（締め）
function drawSweep(c, L, o, E, side, k) {
  if (k <= 0 || k >= 1) return;
  const Y = AL(L, o), u = L.u;
  const e = side === 'hi' ? E.e1 : E.e2;
  const s = lerp(-0.15 * Y, 1.15 * Y, ease.inOut(k));
  const w = u * 0.22, bw = u * 0.035;
  c.save();
  bandPoly(c, L, o, lineF(e, Y, -bw), lineF(e, Y, bw)); c.clip();
  const [x0, y0] = P2(o, s - w, at(e, s - w, Y)), [x1, y1] = P2(o, s + w, at(e, s + w, Y));
  const g = c.createLinearGradient(x0, y0, x1, y1);
  const a = 0.6 * Math.sin(Math.PI * k);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(-10, -10, L.w + 20, L.h + 20);
  c.restore();
}
// 文字の入り方（雰囲気）。k: 0→1
function enterT(c, M, m, x, y, al, k) {
  if (k >= 1) return 1;
  const cx = al === 'center' ? x : al === 'right' ? x - m.w / 2 : x + m.w / 2, cy = y + m.h / 2;
  if (M.key === 'genki') {
    const e = ease.outBack(clamp(k), 2.2);
    const sc = lerp(1.35, 1, e);
    c.translate(cx, cy); c.scale(sc, sc); c.translate(-cx, -cy);
    return clamp(k * 4);
  }
  if (M.key === 'joushitsu') { c.translate(0, (1 - ease.outExpo(k)) * m.h * 0.35); return clamp(k * 1.6); }
  c.translate(0, (1 - ease.outCubic(k)) * Math.max(m.h * 0.6, m.s * 0.5)); return clamp(k * 2.5);
}
// 1つの段階の文字を描く。times: key → 入る時刻（無ければ最初から）。off: 帯に引かれる量。alpha: 全体の濃さ
function drawText(c, L, o, M, C, T, t, times, off, alpha, clipFn, slow) {
  if (!T || alpha <= 0) return;
  c.save();
  if (clipFn) { clipFn(c); c.clip(); }
  if (o === 'h') c.translate(0, off); else c.translate(off, 0);
  const list = [];
  T.ms.forEach((m) => {
    if (!m.subs) { list.push({ m, x: T.x, y: T.y + m.y, al: T.al }); return; }
    const x0 = T.al === 'center' ? T.x - m.w / 2 : T.al === 'right' ? T.x - m.w : T.x;
    m.subs.forEach((sb) => list.push({ m: sb.m, x: T.al === 'center' ? x0 + sb.dx + sb.cw / 2 : x0 + sb.dx, y: T.y + m.y + sb.dy, al: T.al === 'center' ? 'center' : 'left' }));
  });
  list.forEach(({ m, x, y, al }) => {
    const a0 = times ? times[m.sp.key] : null;
    const k = a0 == null ? 1 : prog(t, a0, (M.key === 'joushitsu' ? 0.5 : M.key === 'genki' ? 0.3 : 0.38) * slow);
    if (k <= 0) return;
    c.save();
    const a = enterT(c, M, m, x, y, al, k);
    c.globalAlpha = alpha * a;
    m.draw(c, x, y, al, C);
    c.restore();
  });
  c.restore();
}

// ---------- 本体 ----------
const cache = new Map();
function planFor(ctx, L, A, X, input) {
  const key = [L.w, L.h, X.kind, JSON.stringify({ ...input, image: undefined }), A.iw, A.ih].join('|');
  if (cache.has(key)) return cache.get(key);
  const p = plan(ctx, L, A, X);
  globalThis.__splitDbg = p;
  if (cache.size > 24) cache.clear();
  cache.set(key, p);
  return p;
}
function mid(e) { return (e.a + e.b) / 2; }
function drawAll(ctx, t, { w, h, input = {}, state }, kind, TL) {
  const X = model(kind, input, TL);
  const { I, M } = X;
  t = clamp(t, 0, X.D);
  const P = palette(I.colors), C = colors(M, P);
  const A = assets(input, I.colors, state);
  const L = { w, h, u: Math.min(w, h) };
  const PL = planFor(ctx, L, A, X, input);
  const { o, states } = PL;
  const Y = AL(L, o), X0 = AX(L, o);
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, w, h);
  // 今の段階
  let i = 0;
  for (let j = 1; j < states.length; j++) if (t >= states[j].t0) i = j;
  const cur = states[i], prev = states[i - 1];
  const moving = prev && t < cur.t0 + cur.move;
  const k = moving ? prog(t, cur.t0, cur.move) : 1;
  const ek = !moving ? 1 : cur.stage === 'hero' ? (M.key === 'genki' ? ease.outBack(k, 1.3) : M.key === 'joushitsu' ? ease.inOut(k) : ease.outCubic(k)) : M.key === 'genki' ? ease.outBack(k, 1.1) : ease.inOut(k);
  const E = moving ? { e1: lerpE(prev.E.e1, cur.E.e1, ek), e2: lerpE(prev.E.e2, cur.E.e2, ek) } : cur.E;
  // 写真（手前の側・向こうの側）
  const driftOf = (st) => {
    if (!st || !st.cam || !st.drift) return null;
    const amt = st.stage === 'close' ? 0.05 : st.stage === 'hero' ? clamp(0.025 * (st.drift[1] - st.drift[0]), 0.03, 0.07) : 0.045;
    const sub = st.prot || (st.stage === 'beat' ? X.beats[st.k] : I.subject);
    const want = 1 + amt * ease.inOut(prog(t, st.drift[0], Math.max(0.3, st.drift[1] - st.drift[0])));
    const R = { x: st.cam.x + sub.x * A.iw * st.cam.s, y: st.cam.y + sub.y * A.ih * st.cam.s, w: sub.w * A.iw * st.cam.s, h: sub.h * A.ih * st.cam.s };
    // 見せ場の寄り（細部）は切れてよいので、そのまま寄る。主役の全体を見せる所だけ、寄っても主役が切れない量と中心を選ぶ
    if (st.stage === 'beat' && !st.prot) return { k: want, fx: R.x + R.w / 2, fy: R.y + R.h / 2 };
    const [sa, sb] = safeAl(L, o), [ax0, ax1] = safeAx(L, o);
    const X0 = AX(L, o), e = st.region === 'lo' ? st.E.e1 : st.E.e2;
    const rl = 0.02 * X0; // 寄りの間だけ、主役が上下の安全域に2%まで入ってよい（字は入れない）
    const c0 = st.region === 'lo' ? ax0 - rl : Math.max(e.a, e.b), c1 = st.region === 'lo' ? Math.min(e.a, e.b) : ax1 + rl;
    const [p0, p1] = o === 'h' ? [R.x, R.x + R.w] : [R.y, R.y + R.h], [q0, q1] = o === 'h' ? [R.y, R.y + R.h] : [R.x, R.x + R.w];
    // 1つの軸で、範囲 [a0,a1] を枠 [l0,l1] の中に保ったまま寄れる最大の倍率と、そのときの中心
    const best = (a0, a1, l0, l1) => {
      let bk = 1, bp = (a0 + a1) / 2;
      for (let i = 0; i <= 20; i++) {
        const p = a0 + ((a1 - a0) * i) / 20;
        const k = Math.min(p > a0 ? (p - l0) / (p - a0) : 99, p < a1 ? (l1 - p) / (a1 - p) : 99);
        if (k > bk) { bk = k; bp = p; }
      }
      return [bk, bp];
    };
    const [ka, pa] = best(p0, p1, sa, sb), [kc, pc] = best(q0, q1, c0, c1);
    // 寄りきれる量に合わせて寄り全体を縮める（途中で止めない＝最後のコマまで動き続ける）
    const room = Math.min(ka, kc) - 1;
    const kk = room >= amt ? want : 1 + Math.max(0, room) * 0.97 * ((want - 1) / amt);
    const [fx, fy] = o === 'h' ? [pa, pc] : [pc, pa];
    return { k: kk, fx, fy };
  };
  for (const region of ['lo', 'hi']) {
    const eIdx = region === 'lo' ? 'e1' : 'e2';
    const has = (st) => st && st.region === region;
    if (moving && has(cur) && has(prev)) {
      // 同じ側に写真が残る（締めへ）: カメラをなめらかに移す
      const a = prev.cam, b = cur.cam;
      const cam = { x: lerp(a.x, b.x, ek), y: lerp(a.y, b.y, ek), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), ek)) };
      drawPhoto(ctx, A, L, o, region, E, cam, 0, null);
    } else if (moving && has(cur)) {
      drawPhoto(ctx, A, L, o, region, E, cur.cam, (mid(E[eIdx]) - mid(cur.E[eIdx])) * cur.glue, null);
    } else if (moving && has(prev)) {
      drawPhoto(ctx, A, L, o, region, E, prev.cam, (mid(E[eIdx]) - mid(prev.E[eIdx])) * cur.glue, driftOf(prev));
    } else if (!moving && has(cur)) {
      drawPhoto(ctx, A, L, o, region, E, cur.cam, 0, driftOf(cur));
    }
  }
  // 色面（写真の上から塗る＝境目に継ぎ目を作らない）
  const isFull = cur.side === 'full';
  ctx.fillStyle = C.panel;
  if (isFull) ctx.fillRect(0, 0, w, h);
  else { bandPoly(ctx, L, o, lineF(E.e1, Y), lineF(E.e2, Y)); ctx.fill(); }
  drawStripes(ctx, L, o, M, C, E, isFull);
  if (isFull) drawRun(ctx, L, o, M, C, cur.lineE, ease.inOut(prog(t, X.T_RUN, X.RUN)), PL.H.side === 'hi' ? 1 : -1);
  const panelClip = (c) => { if (isFull && !moving) { c.beginPath(); c.rect(0, 0, w, h); } else bandPoly(c, L, o, lineF(E.e1, Y), lineF(E.e2, Y)); };
  const sl = M.m.slow;
  // 文字
  const timesFor = (st) => {
    if (st.stage === 'open') return null;
    if (st.stage === 'hero') return { title: X.tTitle, hook: st.text && st.text.ms.length === 1 ? X.tTitle : null, name: X.tTitle + 0.3 };
    if (st.stage === 'beat') { const land = st.t0 + st.move; return { main: land + 0.02, kicker: land + Math.min(0.55, X.beatLen * 0.35) }; }
    const o2 = {}; X.items.forEach((kk, j) => { o2[kk] = X.cAt[j]; }); return o2;
  };
  if (cur.stage === 'hero' && moving) {
    // 冒頭の一言が、色面に押されながら小さくなって名前の上に収まる
    const A0 = prev.text, B0 = cur.text;
    const ha = A0 && A0.ms.find((m) => m.sp.key === 'hook'), hb = B0 && B0.ms.find((m) => m.sp.key === 'hook');
    if (ha && hb && I.hook) {
      const kk = ek;
      const sz = lerp(ha.s, hb.s, kk);
      const xa = A0.x, ya = A0.y + ha.y, xb = hb ? (B0.al === 'left' ? B0.x : B0.al === 'right' ? B0.x : B0.x) : xa, yb = B0.y + hb.y;
      // 中央揃え → 箱の揃えへ。左右の位置は字の中心で補間
      const cxA = xa, cxB = B0.al === 'center' ? xb : B0.al === 'left' ? xb + hb.w / 2 : xb - hb.w / 2;
      const cx = lerp(cxA, cxB, kk), y = lerp(ya, yb, kk);
      ctx.save(); panelClip(ctx); ctx.clip();
      ctx.fillStyle = kk < 0.5 ? C.ink : C.sub;
      fill(ctx, ha.lines || ha.sp.lines, cx, y, sz, lerp(ha.sp.lh, hb.sp.lh, kk), M.head, 'center');
      ctx.restore();
    } else if (A0) drawText(ctx, L, o, M, C, A0, t, null, (mid(E.e1) - mid(prev.E.e1)) * (PL.H.side === 'hi' ? 1 : 0) + (PL.H.side === 'lo' ? mid(E.e2) - mid(prev.E.e2) : 0), 1 - prog(k, 0, 0.6), panelClip, sl);
  } else if (moving) {
    // 前の段階の字は帯に乗って去る（前半で消える）
    const inner = prev.side === 'hi' || (prev.side === 'full' && PL.H.side === 'hi') ? 'e1' : 'e2';
    const off = mid(E[inner]) - mid(prev.E[inner]);
    drawText(ctx, L, o, M, C, prev.text, t, null, off, 1 - prog(k, 0, 0.45), panelClip, sl);
  }
  if (!moving || cur.stage === 'hero') {
    const times = timesFor(cur);
    if (cur.stage === 'hero' && times && I.hook && cur.text && cur.text.ms.some((m) => m.sp.key === 'hook') && cur.text.ms.length > 1) times.hook = moving ? 1e9 : null;
    if (!(cur.stage === 'hero' && moving)) drawText(ctx, L, o, M, C, cur.text, t, times, 0, 1, panelClip, sl);
  }
  if (cur.stage === 'open' && cur.text) {
    // 0秒目から動く: 大きな字がわずかに縮んで落ち着く
    // （drawText で描いた上に重ねない。ここでは何もしない＝下の settle は drawText 側の入り方を使わない）
  }
  if (cur.stage === 'close' && cur.bandHook && !moving) { const a0 = X.cAt[X.items.indexOf('hook')]; drawBandHook(ctx, L, o, M, C, P, I, E, cur.side, prog(t, a0 - 0.12, 0.28 * sl), prog(t, a0 + 0.1, 0.35 * sl)); }
  if (cur.stage === 'close') drawSweep(ctx, L, o, E, cur.side, prog(t, X.tSweep, 0.9 * sl));
}
// 冒頭の字は 0秒目から少し大きい所から落ち着く（drawAll の open は times=null なので、ここで包む）
function drawOpenSettle(ctx, t, env, kind, TL) {
  const X = model(kind, env.input || {}, TL);
  if (t >= X.tSplit) return drawAll(ctx, t, env, kind, TL);
  const k = ease.outCubic(clamp(t / 0.5));
  const sc = lerp(1.06, 1, k);
  ctx.save();
  // 色面は動かさず、字だけを縮める: 一度描いてから、字の層だけ拡大で描き直すのは重いので、画面全体を中心で縮める（色面は平らなので見分けがつかない）
  ctx.translate(env.w / 2, env.h / 2); ctx.scale(sc, sc); ctx.translate(-env.w / 2, -env.h / 2);
  drawAll(ctx, t, env, kind, TL);
  ctx.restore();
}

// ---------- 音と点検の時刻 ----------
function cuesOf(kind, input, TL) {
  const X = model(kind, input, TL);
  const { I, M } = X;
  const hit = M.key === 'genki' ? 'thud' : 'thudS';
  const c = [{ t: 0.02, k: 'tap' }, { t: X.T_RUN, k: 'swish' }, { t: X.tSplit, k: 'whoosh' }, { t: X.tLand, k: hit }];
  if (I.title) c.push({ t: X.tTitle, k: M.key === 'genki' ? 'stamp' : 'tap' });
  X.bt.forEach((t0, k) => {
    c.push({ t: t0, k: 'whoosh' });
    const bt = beatText(I, k);
    if (bt) c.push({ t: t0 + X.move + 0.02, k: bt.p && isPriceRow(bt.p) ? 'stamp' : 'tap' });
  });
  c.push({ t: X.Tc, k: 'whoosh' }, { t: X.cLand, k: 'thudS' });
  X.items.forEach((kk, j) => c.push({ t: X.cAt[j], k: kk === 'key' ? 'stamp' : 'tap' }));
  return c.filter((x) => x.t < X.D - 0.05).sort((a, b) => a.t - b.t);
}
function checkOf(kind, input, TL) {
  const X = model(kind, input, TL);
  const out = [{ t: 0.05, why: '冒頭: 全面の色面と hook' }, { t: X.T_RUN + X.RUN * 0.6, why: '線が走る' }, { t: X.tSplit + X.split * 0.5, why: '割れる途中（写真が滑り込む）' }, { t: X.tTitle + 0.5, why: '名前が入った・主役の全体' }];
  X.bt.forEach((t0, k) => { out.push({ t: t0 + X.move * 0.5, why: `割れ目が倒れる途中（見せ場${k + 1}へ）` }); out.push({ t: t0 + X.move + 0.6, why: `見せ場${k + 1}・要点` }); });
  out.push({ t: X.Tc + X.cmove * 0.5, why: '締めへ倒れる途中' }, { t: X.cLast + 0.1, why: '締め・入り切った所' }, { t: X.tSweep + 0.45, why: '線に沿って光が走る' }, { t: X.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, X.D - 0.04).toFixed(2) }));
}

// product の決め技として（TL は types/product.js の slam の時刻表。締めに入る時刻をそろえる）
export const product = {
  draw: (ctx, t, env, TL) => drawOpenSettle(ctx, t, env, 'product', TL),
  cues: (input, TL) => cuesOf('product', input, TL),
  checkTimes: (input, TL) => checkOf('product', input, TL),
};
// shop の決め技として（締めに入る時刻は shop_common の baseTimes）
export const shop = {
  draw: (ctx, t, env) => drawOpenSettle(ctx, t, env, 'shop'),
  cues: (input) => cuesOf('shop', input),
  checkTimes: (input) => checkOf('shop', input),
};

// どの画像でも → 携帯ゲーム機で遊んでいるレトロRPG（ドット絵RPG）の画面として見せる縦動画。長さは要点の数で決まる（0〜1個＝10.5秒・2個＝12.5秒・3個＝15秒）。
// 9:16 は画面いっぱいの携帯ゲーム機の筐体（accent を元にした明るい1色・文字なし）。上に黒い縁の画面（四隅とも同じ丸み）、下に十字キー・ひし形に並べた丸ボタン4つ・水平の細長いボタン・丸い穴のスピーカー。特定の機種の形に寄せない。
// ボタンは文字送り・カーソル・決定と同時に光る（操作の痕跡）。1:1 は筐体の縁と画面だけ。
// 画面の中は、写真の形で組みを変えて使い切る:
//   wide（横長の写真）: 写真が上で幅いっぱい、文字の窓が下
//   tall（縦長の写真・チラシ）: 写真が左、右に「顔窓」（見せ場の拡大）と名前の札、下に幅いっぱいの文字の窓
//   side（1:1）: 写真と名前の札が左、文字の窓が右
//  0秒〜   画面が光ってドットで開く。写真は大きなモザイク。「！」とともに hook が1字ずつ出る。▼が点滅
//  hook の後 ボタンが押されて、モザイクが4段でほどけて実写になる。名前（title）の札が筐体と同じ色の面で開く
//  次      ステータスに要点が1行ずつ入る（短いファンファーレ・行が光る・数字は1桁ずつ決まる）。カーソルが見せ場を指し、顔窓／小窓に拡大で映る。
//          チラシ（notice の入力）は小窓を使わず、写真の窓そのものが指した行へ段々に寄る
//  締め前  cta があれば ▶ つきの選択肢が名前の札と入れ替わって出て、決定で光る（無ければ飛ばす）
//  締め    画面が1コマ光り、ドットの帯が上から拭いてタイトル画面風の1枚へ（暗転しない）。名前の札（色の面）に hook（小）と名前（大）、
//          下の窓に一番の要点（大）と店の名前。入り切ったあとは ▼ の点滅と枠のごくゆっくりした明滅だけ（lib/closing.js は使わない）
// 画面に出す言葉は入力（hook・title・points・name・cta）だけ。型は言葉を足さない（記号 ▶ ▼ ！ ★、枠、カーソル、ボタン、光だけ）。数字のゲージも出さない。
// draw は t だけで絵が決まる。乱数は rng(seed)。w,h は決め打ちしない。mood は受けるが見た目は変えない（様式は1つ）。
import { clamp, lerp, prog, ease, textUnits, hexRgb, textOn, subOn, contrast } from '../lib/kit.js';
import {
  durationFor, assets, setupAssets, normRect, normCommon, emojiFields as emojiF, rectOnScreen, detailCam,
} from '../lib/photo.js';
import {
  loadDot, NAVY, SCREEN, hiOf, mixHex, q16, qSize, dotText, dotW, fitDot, typedLines, charCount,
  win, sprite, spriteSize, drawPhoto, blocks, step12, blink,
} from '../lib/game/dot.js';

export const emojiFields = emojiF;
const WHITE = '#FFFFFF';
const SOFT = '#D4DAFF';          // 濃紺の上の小さい字（見出し・店の名前）
const CLOSE_MIN = 3.2, CLOSE_MAX = 4.3;
const WIPE = 0.3;                // 締めへ拭く長さ

// ---------- 入力の整理 ----------
// notice の入力（subject が無く focus・start がある）はチラシとして読む: 画像全体が主役、focus が見せ場
function normInput(input = {}) {
  const C = normCommon(input);
  const flyer = !input.subject && (Array.isArray(input.focus) || !!input.start);
  const subject = flyer ? { x: 0, y: 0, w: 1, h: 1 } : C.subject;
  const src = (Array.isArray(input.details) && input.details.length ? input.details : Array.isArray(input.focus) ? input.focus : [])
    .filter((r) => r && typeof r === 'object').slice(0, 3).map((r) => normRect(r, { w: 0.2, h: 0.2 }));
  const s = subject;
  const details = src.length ? src : [
    { x: s.x + s.w * 0.3, y: s.y + s.h * 0.25, w: s.w * 0.4, h: s.h * 0.4 },
    { x: s.x + s.w * 0.05, y: s.y + s.h * 0.45, w: s.w * 0.45, h: s.h * 0.4 },
  ].map((r) => normRect(r, r));
  const start = input.start ? normRect(input.start, s) : details[0];
  return { ...C, flyer, subject, details, nd: details.length, start };
}

// ---------- 時刻表（JSON だけで決まる。Node の cues() でも同じ値） ----------
function timeline(I) {
  const D = durationFor(I.np);
  const tBang = 0.36, tMsg = 0.4, tType = 0.68;
  const hookN = charCount(I.hook), titleN = charCount(I.title);
  const hdt = hookN ? Math.min(0.065, 1.15 / hookN) : 0;
  const typeEnd = tType + hookN * hdt;
  // 文字送りが終わったらすぐボタンが押される（▼だけの時間を作らない）。モザイクは最低1.3秒は見せる
  const tPress = Math.max(typeEnd + 0.35, 1.3);
  const mos = [0.06, 0.26, 0.46, 0.66].map((d) => tPress + d);
  const tClean = tPress + 0.86;
  const tdt = titleN ? Math.min(0.06, 0.6 / titleN) : 0;
  const stops = I.np > 0 ? I.np : 1;
  const plan = (hold) => {
    const tTitle = tClean + 0.3 + hold;
    const tTitleEnd = tTitle + 0.18 + titleN * tdt;
    const tStatus = tTitleEnd + (titleN ? 0.4 : 0);
    const tRow0 = tStatus + 0.5;
    const tail = (I.cta ? 1.35 : 0) + 0.75;
    const room = D - CLOSE_MIN - tail - tRow0 - 0.4;
    const step = stops > 1 ? clamp(room / (stops - 1), 1.05, 1.75) : 0;
    const rows = Array.from({ length: stops }, (_, k) => tRow0 + k * step);
    const last = rows.length ? rows[rows.length - 1] : tStatus;
    const cap = D - CLOSE_MIN + 0.4;
    const tClose = Math.min(cap, (I.cta ? last + 0.95 + 0.55 + 0.8 : last + 1.15));
    const tCta = I.cta ? Math.max(last + 0.6, Math.min(last + 0.95, tClose - 0.85 - 0.5)) : 0;
    const tDecide = I.cta ? Math.min(tCta + 0.55, tClose - 0.35) : 0;
    return { tTitle, tTitleEnd, tStatus, rows, step, tCta, tDecide, tClose };
  };
  let P = plan(0);
  // 締めが長すぎるときは、実写をそのまま見せる時間（ほどけたあと）を延ばす
  const extra = D - P.tClose - CLOSE_MAX;
  if (extra > 0) P = plan(Math.min(1.2, extra));
  const tClose = P.tClose;
  return {
    D, tBang, tMsg, tType, hdt, typeEnd, tPress, mos, tClean, tdt, stops, ...P,
    moves: P.rows.map((r) => r - 0.42),
    cText: tClose + WIPE * 0.5, cDone: tClose + WIPE + 0.45,
  };
}
export const duration = (input = {}) => durationFor(normInput(input).np);

const digitsOf = (s) => [...String(s || '')].filter((c) => /[0-9０-９]/.test(c)).length;
const DSTEP = 0.07;

export function cues(input = {}) {
  const I = normInput(input);
  const T = timeline(I);
  const c = [{ t: 0, k: 'boot' }];
  if (I.hook) {
    c.push({ t: T.tBang, k: 'bang' }, { t: T.tMsg, k: 'open' });
    const hookN = charCount(I.hook);
    for (let i = 0; i < hookN; i++) if (T.hdt >= 0.045 || i % 2 === 0) c.push({ t: T.tType + i * T.hdt, k: 'blip' });
  }
  c.push({ t: T.tPress, k: 'decide' });
  T.mos.forEach((t) => c.push({ t, k: 'mosaic' }));
  c.push({ t: T.tClean, k: 'reveal' });
  if (I.title) {
    c.push({ t: T.tTitle, k: 'open' });
    const n = charCount(I.title);
    for (let i = 0; i < n; i++) if (T.tdt >= 0.045 || i % 2 === 0) c.push({ t: T.tTitle + 0.18 + i * T.tdt, k: 'blip' });
  }
  c.push({ t: T.tStatus, k: 'swish' });
  T.rows.forEach((t, k) => {
    c.push({ t: T.moves[k], k: 'cursor' });
    if (I.points[k]) {
      c.push({ t, k: 'get' });
      const nd = digitsOf(I.points[k].value);
      for (let j = 0; j < nd; j++) c.push({ t: t + 0.3 + j * DSTEP, k: 'dtick' });
    }
  });
  if (I.cta) c.push({ t: T.tCta, k: 'open' }, { t: T.tDecide, k: 'decide' });
  c.push({ t: T.tClose, k: 'wipe' }, { t: T.tClose + WIPE, k: 'reveal' });
  return c.filter((x) => x.t < T.D - 0.05).sort((a, b) => a.t - b.t);
}

export function checkTimes(input = {}) {
  const I = normInput(input);
  const T = timeline(I);
  const out = [
    { t: 0.2, why: '画面がドットで開く' }, { t: T.tBang + 0.08, why: '！の合図' },
    { t: (T.tType + T.typeEnd) / 2, why: 'hook の文字送り' }, { t: T.tPress - 0.05, why: 'hook が出切った' },
    { t: T.mos[1] + 0.05, why: 'モザイクがほどける途中' }, { t: T.tClean + 0.2, why: '実写になった' },
  ];
  if (I.title) out.push({ t: T.tTitleEnd + 0.1, why: '名前の札' });
  T.rows.forEach((t, k) => out.push({ t: t + 0.05, why: `要点${k + 1}が入る瞬間` }, { t: t + 0.8, why: `要点${k + 1}が入ったあと` }));
  if (I.cta) out.push({ t: T.tDecide + 0.05, why: 'cta の決定' });
  out.push({ t: T.tClose + WIPE * 0.5, why: '締めへ拭く途中' }, { t: T.cDone + 0.2, why: '締め・入り切った所' }, { t: T.D - 0.05, why: '最後のコマ（サムネ）' });
  return out.map((o) => ({ ...o, t: +clamp(o.t, 0, T.D - 0.04).toFixed(2) }));
}

// ---------- 色 ----------
function hsl(hex) {
  const [r, g, b] = hexRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function fromHsl(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}
// 筐体の色: accent の色相のまま、彩度を保って明るさを見やすい所へ（暗すぎ・薄すぎを寄せる）
function bodyOf(accent) {
  const [h, s, l] = hsl(accent || '#E8452C');
  if (s < 0.12) return fromHsl(222, 0.62, 0.5);           // 色の無い accent は青い筐体
  const yellow = h > 40 && h < 70;
  return fromHsl(h, clamp(Math.max(s, 0.68), 0, 0.9), clamp(l, yellow ? 0.5 : 0.46, yellow ? 0.58 : 0.56));
}

// ---------- 割り付け ----------
const inset = (b, d) => ({ x: b.x + d, y: b.y + d, w: b.w - 2 * d, h: b.h - 2 * d });
function fitCam(A, r, box, margin) {
  const cover = Math.max(box.w / A.iw, box.h / A.ih);
  const s = Math.min(cover, (box.w * (1 - margin * 2)) / (r.w * A.iw), (box.h * (1 - margin * 2)) / (r.h * A.ih));
  const iw = A.iw * s, ih = A.ih * s;
  const pos = (len, b0, bl, rc, rl) => {
    const want = b0 + bl / 2 - (rc + rl / 2) * len;
    return len >= bl ? clamp(want, b0 + bl - len, b0) : b0 + (bl - len) / 2;
  };
  return { cx: 0.5, cy: 0.5, s, ax: pos(iw, box.x, box.w, r.x, r.w) + iw / 2, ay: pos(ih, box.y, box.h, r.y, r.h) + ih / 2, r: 0 };
}
function tighten(A, cam, box) {
  const iw = A.iw * cam.s, ih = A.ih * cam.s, x = cam.ax - iw / 2, y = cam.ay - ih / 2;
  const x0 = Math.max(box.x, x), y0 = Math.max(box.y, y), x1 = Math.min(box.x + box.w, x + iw), y1 = Math.min(box.y + box.h, y + ih);
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}
function layout(w, h, A, I) {
  const u = Math.min(w, h), px = Math.max(2, Math.round(u / 180));
  const tall = h / w > 1.5;
  const body = bodyOf(I.colors.accent);
  // 画面の縁（bezel）と画面（D）
  const bz = tall ? { x: Math.round(w * 0.04), y: Math.round(h * 0.03), w: Math.round(w * 0.92), h: Math.round(h * 0.67) }
    : { x: Math.round(w * 0.03), y: Math.round(h * 0.03), w: Math.round(w * 0.94), h: Math.round(h * 0.94) };
  const bt = Math.round(w * (tall ? 0.03 : 0.025));
  const D = inset(bz, bt);
  const g = Math.round(u * 0.012);
  const sub = I.subject, ar = (sub.w * A.iw) / (sub.h * A.ih);
  const bp = 3 * px; // 写真の窓の枠の太さ
  const mode = !tall ? 'side' : ar >= 1.05 ? 'wide' : 'tall';
  let P, S = null, M, card = null;
  const fit = (box) => { const bi = inset(box, bp); const cam = fitCam(A, sub, bi, 0.02); const t = tighten(A, cam, bi); return { cam, Pi: t, P: inset(t, -bp) }; };
  let F;
  if (mode === 'wide') {
    const ph = Math.round(clamp(D.w / ar, 0.42 * D.h, 0.56 * D.h));
    F = fit({ x: D.x, y: D.y, w: D.w, h: ph });
    P = F.P;
    M = { x: D.x, y: P.y + P.h + g, w: D.w, h: D.y + D.h - (P.y + P.h + g) };
  } else if (mode === 'tall') {
    const ph = Math.round(0.6 * D.h);
    const wp = Math.round(clamp(ph * ar, 0.44 * D.w, 0.55 * D.w));
    F = fit({ x: D.x, y: D.y, w: wp, h: Math.min(ph, Math.round(wp / ar) + 2 * bp) });
    P = { ...F.P, x: D.x };
    F.cam = { ...F.cam, ax: F.cam.ax - (F.P.x - D.x) }; F.Pi = { ...F.Pi, x: F.Pi.x - (F.P.x - D.x) };
    S = { x: P.x + P.w + g, y: D.y, w: D.x + D.w - (P.x + P.w + g), h: P.h };
    M = { x: D.x, y: P.y + P.h + g, w: D.w, h: D.y + D.h - (P.y + P.h + g) };
  } else {
    const cw = Math.round(D.w * 0.48);
    const ph = Math.round(clamp(cw / ar, 0.4 * D.h, 0.66 * D.h));
    F = fit({ x: D.x, y: D.y, w: cw, h: ph });
    P = { ...F.P, x: D.x, y: D.y };
    F.cam = { ...F.cam, ax: F.cam.ax - (F.P.x - D.x), ay: F.cam.ay - (F.P.y - D.y) }; F.Pi = { ...F.Pi, x: F.Pi.x - (F.P.x - D.x), y: F.Pi.y - (F.P.y - D.y) };
    card = { x: D.x, y: P.y + P.h + g, w: cw, h: D.y + D.h - (P.y + P.h + g) };
    S = card;
    M = { x: D.x + cw + g, y: D.y, w: D.w - cw - g, h: D.h };
  }
  // tall: 右の列を顔窓（上）と名前の札（下）に分ける（札の字は上10%より下）
  let S1 = null, S2 = null;
  if (mode === 'tall') { const h1 = Math.max(Math.round(S.h * 0.44), Math.round(h * 0.1) - S.y + g); S1 = { ...S, h: h1 }; S2 = { x: S.x, y: S.y + h1 + g, w: S.w, h: S.h - h1 - g }; card = S2; }
  const safeY = [Math.round(h * 0.1), Math.round(h * 0.88)];
  // 締め: wide は写真を低くして窓を広げる。tall は写真を左上に小さめに置き、右に名前の札、下に幅いっぱいの窓
  let C2 = { P, Pi: F.Pi, cam: F.cam, M };
  if (mode === 'tall') {
    const ph2 = Math.round(0.44 * D.h), wp2 = Math.round(clamp(ph2 * ar, 0.3 * D.w, 0.48 * D.w));
    const F2 = fit({ x: D.x, y: D.y, w: wp2, h: Math.min(ph2, Math.round(wp2 / ar) + 2 * bp) });
    const dx = F2.P.x - D.x;
    const P2 = { ...F2.P, x: D.x };
    C2 = { P: P2, Pi: { ...F2.Pi, x: F2.Pi.x - dx }, cam: { ...F2.cam, ax: F2.cam.ax - dx },
      card: { x: P2.x + P2.w + g, y: D.y, w: D.x + D.w - (P2.x + P2.w + g), h: P2.h },
      M: { x: D.x, y: P2.y + P2.h + g, w: D.w, h: D.y + D.h - (P2.y + P2.h + g) } };
  }
  if (mode === 'wide') {
    // 写真が幅いっぱいを覆ったまま主役が切れない高さまでしか低くしない
    const need = Math.ceil(sub.h * A.ih * Math.max(1, ...[0]) * (D.w - 2 * bp) / A.iw / (1 - 0.04)) + 2 * bp;
    const F2 = fit({ x: D.x, y: D.y, w: D.w, h: Math.min(P.h, Math.max(Math.round(0.42 * D.h), need)) });
    C2 = { P: F2.P, Pi: F2.Pi, cam: F2.cam, M: { x: D.x, y: F2.P.y + F2.P.h + g, w: D.w, h: D.y + D.h - (F2.P.y + F2.P.h + g) } };
  }
  return {
    w, h, u, px, tall, mode, body, bz, bt, D, g, P, Pi: F.Pi, cam: F.cam, S, S1, S2, M, card, safeY, C2,
    cap: (3 * w) / 1080, hi: hiOf(I.colors.accent), face: body, onFace: textOn(body, '#141414'), band: mixHex(body, NAVY, 0.4),
    btnA: fromHsl((hsl(body)[0] + 180) % 360, 0.62, 0.44), btnB: fromHsl((hsl(body)[0] + 200) % 360, 0.5, 0.32),
  };
}
// 窓の中の字の箱（上10%・下12%に大事な字を置かない）
function contentBox(L, inn, padX, padY) {
  const y0 = Math.max(inn.y + padY, L.safeY[0]), y1 = Math.min(inn.y + inn.h - padY, L.safeY[1]);
  return { x: inn.x + padX, y: y0, w: inn.w - padX * 2, h: Math.max(10, y1 - y0) };
}
function openBox(b, k) {
  const kk = Math.round(clamp(k) * 4) / 4;
  const hh = Math.max(0, b.h * kk);
  return { x: b.x, y: b.y + (b.h - hh) / 2, w: b.w, h: hh, k: kk };
}
const q = (L) => q16(L.u);
const smallOf = (L, s) => Math.max(48 * L.u / 1080, s); // 小さい字の下限（幅の4.4%。ドットの刻みで3%を割らない）

// ---------- 筐体 ----------
function shade(hex, k) { return mixHex(hex, k < 0 ? '#000000' : '#FFFFFF', Math.abs(k)); }
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), r); }
function drawBody(ctx, L, T, t) {
  const { w, h, u } = L;
  ctx.fillStyle = L.body; ctx.fillRect(0, 0, w, h);
  // 成形の段（縁の少し内側に一段濃い線）
  ctx.strokeStyle = shade(L.body, -0.14); ctx.lineWidth = Math.max(2, u * 0.006);
  rr(ctx, u * 0.016, u * 0.016, w - u * 0.032, h - u * 0.032, u * 0.05); ctx.stroke();
  // 画面の縁（四隅とも同じ丸み。特定の機種の形に寄せない）
  const b = L.bz;
  ctx.fillStyle = shade(L.body, -0.25); rr(ctx, b.x, b.y + u * 0.008, b.w, b.h, u * 0.04); ctx.fill();
  ctx.fillStyle = '#262834'; rr(ctx, b.x, b.y, b.w, b.h, u * 0.04); ctx.fill();
  // ランプ（筐体の上・画面の下の真ん中。点いている。決定の瞬間だけ明るく）
  const lit = [T.tPress, T.tDecide, ...T.rows].some((a) => a && t >= a && t < a + 0.16);
  if (!L.tall) return;
  const lr = Math.max(4, u * 0.009);
  ctx.fillStyle = shade(L.body, -0.3); ctx.beginPath(); ctx.arc(w * 0.5, h * 0.728 + u * 0.004, lr * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = lit ? '#D8FFD0' : '#5FD06A';
  ctx.beginPath(); ctx.arc(w * 0.5, h * 0.728, lr, 0, Math.PI * 2); ctx.fill();
  // 十字キー
  const cx = w * 0.24, cy = h * 0.805, c = Math.round(w * 0.078);
  const press = (list, len = 0.16) => list.some((a) => a && t >= a && t < a + len);
  let dir = '';
  T.moves.forEach((m, k) => { if (t >= m && t < m + 0.2 && T._dirs) dir = T._dirs[k] || ''; });
  const cross = (dx, dy, col) => {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.roundRect(cx - c * 1.5 + dx, cy - c / 2 + dy, c * 3, c, c * 0.18); ctx.fill();
    ctx.beginPath(); ctx.roundRect(cx - c / 2 + dx, cy - c * 1.5 + dy, c, c * 3, c * 0.18); ctx.fill();
  };
  cross(0, u * 0.01, shade(L.body, -0.3));
  cross(0, 0, '#23242C');
  const arm = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] }[dir];
  if (arm) { ctx.fillStyle = L.hi; ctx.beginPath(); ctx.roundRect(cx - c / 2 + arm[0] * c + c * 0.12, cy - c / 2 + arm[1] * c + c * 0.12, c * 0.76, c * 0.76, c * 0.12); ctx.fill(); }
  ctx.fillStyle = '#3A3C48'; ctx.beginPath(); ctx.arc(cx, cy, c * 0.28, 0, Math.PI * 2); ctx.fill();
  // 丸ボタン4つをひし形に（右が決定）
  const btn = (x, y, col, on) => {
    const r = w * 0.047, d = on ? u * 0.008 : 0;
    ctx.fillStyle = shade(L.body, -0.3); ctx.beginPath(); ctx.arc(x, y + u * 0.01, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = on ? shade(col, 0.35) : col; ctx.beginPath(); ctx.arc(x, y + d, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y + d - r * 0.38, r * 0.32, r * 0.18, -0.5, 0, Math.PI * 2); ctx.fill();
  };
  const bx = w * 0.775, by = h * 0.805, bo = w * 0.088;
  btn(bx, by - bo, L.btnB, false);
  btn(bx - bo, by, L.btnB, false);
  btn(bx, by + bo, L.btnB, false);
  btn(bx + bo, by, L.btnA, press([T.tPress, ...T.rows.map((r, k) => (k < T.np ? r - 0.06 : null)), T.tDecide]));
  // 細長いボタン2つ（水平に並べる。下12%はボタンだけ）
  for (const x of [0.42, 0.58]) {
    ctx.save(); ctx.translate(w * x, h * 0.925);
    ctx.fillStyle = shade(L.body, -0.3); ctx.beginPath(); ctx.roundRect(-w * 0.055, -u * 0.012 + u * 0.006, w * 0.11, u * 0.024, u * 0.012); ctx.fill();
    ctx.fillStyle = '#34363F'; ctx.beginPath(); ctx.roundRect(-w * 0.055, -u * 0.012, w * 0.11, u * 0.024, u * 0.012); ctx.fill();
    ctx.restore();
  }
  // スピーカーの穴（丸い穴を千鳥に並べる。斜めの溝にしない）
  ctx.fillStyle = shade(L.body, -0.32);
  const sr = u * 0.0085, sp = u * 0.034;
  for (let j = 0; j < 3; j++) for (let i = 0; i < (j % 2 ? 3 : 4); i++) {
    ctx.beginPath(); ctx.arc(w * 0.17 + (i - (j % 2 ? 1 : 1.5)) * sp, h * 0.928 + (j - 1) * sp * 0.8, sr, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- 中身 ----------
function drawMessage(ctx, L, I, T, t, box) {
  const inn = win(ctx, box.x, box.y, box.w, box.h, L.px);
  if (box.k < 1 || !I.hook) return;
  const cb = contentBox(L, inn, L.px * 4, L.px * 4);
  const f = fitDot(I.hook, cb.w, cb.h - L.px * 4, q(L) * 8, L.u);
  const k = (t - T.tType) / Math.max(1e-3, T.hdt) + 1;
  const lines = typedLines(f.lines, T.hdt ? k : 999);
  const bh = f.lines.length * f.size * f.gap - f.size * (f.gap - 1);
  const y0 = cb.y + (cb.h - bh) / 2;
  lines.forEach((l, i) => dotText(ctx, l, cb.x, y0 + i * f.size * f.gap, f.size, WHITE));
  if (t >= T.typeEnd + 0.1 && blink(t - T.typeEnd, 0.5)) {
    const p = Math.max(2, Math.round(L.px * 1.2)), s = spriteSize('down', p);
    sprite(ctx, 'down', inn.x + inn.w - s.w - L.px * 3, Math.min(inn.y + inn.h, L.safeY[1]) - s.h - L.px * 2, p, WHITE);
  }
}
// 名前の札: 筐体と同じ色の面に名前（色の面を画面に1つ作る）
function drawCard(ctx, L, I, T, t, box, { typing = true, title = I.title, hook = '' } = {}) {
  const inn = win(ctx, box.x, box.y, box.w, box.h, L.px, { fill: L.face });
  if (box.k < 1 || !title) return;
  const cb = contentBox(L, inn, L.px * 3, L.px * 3);
  let hs = 0, hf = null;
  if (hook) { hf = fitDot(hook, cb.w, cb.h * 0.25, q(L) * 4, L.u, 1.15); hs = hf.lines.length * hf.size * 1.15 + q(L); }
  const f = fitDot(title, cb.w, cb.h - hs, q(L) * 10, L.u, 1.15);
  const k = typing ? (t - T.tTitle - 0.18) / Math.max(1e-3, T.tdt) + 1 : 999;
  const lines = typedLines(f.lines, k);
  const bh = hs + f.lines.length * f.size * f.gap - f.size * (f.gap - 1);
  let y = cb.y + (cb.h - bh) / 2;
  if (hf) {
    const col = subOn(L.face, L.onFace, 0.82);
    hf.lines.forEach((l, i) => dotText(ctx, l, cb.x + cb.w / 2 - dotW(l, hf.size) / 2, y + i * hf.size * 1.15, hf.size, col, { shadow: false }));
    y += hs;
  }
  lines.forEach((l, i) => dotText(ctx, l, cb.x + cb.w / 2 - dotW(f.lines[i], f.size) / 2, y + i * f.size * f.gap, f.size, L.onFace));
}
function valueText(ctx, s, x, y, size, color, t0, t, hi) {
  let di = 0, xx = x;
  for (const ch of [...s]) {
    const cw = dotW(ch, size);
    if (/[0-9０-９]/.test(ch)) {
      const at = t0 + 0.3 + di * DSTEP; di++;
      if (t < at) {
        if (blink(t, 0.12)) { ctx.fillStyle = hi; ctx.fillRect(Math.round(xx + cw * 0.1), Math.round(y + size * 0.2), Math.round(cw * 0.8), Math.round(size * 0.65)); }
        xx += cw; continue;
      }
    }
    dotText(ctx, ch, xx, y, size, color);
    xx += cw;
  }
}
function rowsLayout(L, I, cb) {
  const n = I.np;
  if (!n) return [];
  const padX = L.px * 6;
  const avail = cb.w - padX;
  const rowH = cb.h / n;
  const vmax = q(L) * (n === 1 ? 9 : n === 2 ? 7 : 6);
  const small = qSize(Math.min(q(L) * 3, smallOf(L, rowH * 0.3)), L.u, 2.5);
  return I.points.map((p, k) => {
    const lab = p.label || '';
    const labW = lab ? dotW(lab, small) + small * 0.5 : 0;
    let f = fitDot(p.value, avail - labW, rowH * 0.88, vmax, L.u, 1.12);
    let stacked = false;
    if (lab && f.size < small * 1.5) {
      const f2 = fitDot(p.value, avail, rowH * 0.88 - small * 1.1, vmax, L.u, 1.12);
      if (f2.size > f.size) { f = f2; stacked = true; }
    }
    return { k, lab, small, labW, f, stacked, y: cb.y + k * rowH, h: rowH, x: cb.x + padX };
  });
}
function drawStatus(ctx, L, I, T, t, box) {
  const inn = win(ctx, box.x, box.y, box.w, box.h, L.px);
  if (box.k < 1) return;
  const cb = contentBox(L, inn, L.px * 1, L.px * 2);
  const rows = rowsLayout(L, I, cb);
  const cur = T.rows.filter((r, j) => j < I.np && t >= r).length - 1;
  rows.forEach((r) => {
    const t0 = T.rows[r.k];
    if (t < t0) return;
    const x = t - t0;
    // 選んだ行の帯（差し色の面）。入った瞬間は白く光って、帯に落ち着く
    if (r.k === cur && t < T.tClose) {
      ctx.fillStyle = x < 0.08 ? WHITE : x < 0.2 ? L.hi : L.band;
      ctx.fillRect(Math.round(inn.x), Math.round(r.y + r.h * 0.05), Math.round(inn.w), Math.round(r.h * 0.9));
    }
    const on = r.k === cur && t < T.tClose;
    const ink = !on ? WHITE : x < 0.08 ? NAVY : x < 0.2 ? textOn(L.hi, NAVY) : textOn(L.band, NAVY);
    const bh = r.f.lines.length * r.f.size * r.f.gap - r.f.size * (r.f.gap - 1) + (r.stacked ? r.small * 1.1 : 0);
    let y = r.y + (r.h - bh) / 2;
    if (r.lab) {
      if (r.stacked) { dotText(ctx, r.lab, r.x, y, r.small, on ? ink : SOFT); y += r.small * 1.1; }
      else dotText(ctx, r.lab, r.x, y + (r.f.size - r.small) * 0.75, r.small, on ? ink : SOFT);
    }
    const vx = r.x + (r.stacked ? 0 : r.labW);
    let di = 0;
    r.f.lines.forEach((l, i) => { valueText(ctx, l, vx, y + i * r.f.size * r.f.gap, r.f.size, ink, t0 + di * DSTEP, t, L.hi); di += digitsOf(l); });
    if (r.k === cur && t < T.tClose) {
      const p = Math.max(2, Math.round(L.px * 1)), s = spriteSize('arrow', p);
      sprite(ctx, 'arrow', inn.x + L.px, y + r.f.size * 0.5 - s.h / 2, p, ink);
    }
    if (x > 0.04 && x < 0.4) {
      const p = Math.max(2, Math.round(L.px * (x < 0.2 ? 1.3 : 0.9))), s = spriteSize('star', p);
      sprite(ctx, 'star', inn.x + inn.w - s.w - L.px * 2, r.y + r.h / 2 - s.h / 2, p, x < 0.2 ? WHITE : L.hi);
    }
  });
}
// 角の当たり（指した所を囲む）
function corners(ctx, L, R) {
  const p = L.px, len = Math.max(p * 3, Math.min(R.w, R.h) * 0.3);
  for (const [col, o] of [['#000000', p], [L.hi, 0]]) {
    ctx.fillStyle = col;
    const X0 = Math.round(R.x - o), Y0 = Math.round(R.y - o), X1 = Math.round(R.x + R.w + o), Y1 = Math.round(R.y + R.h + o), qq = p + o;
    ctx.fillRect(X0, Y0, len, qq); ctx.fillRect(X0, Y0, qq, len);
    ctx.fillRect(X1 - len, Y0, len, qq); ctx.fillRect(X1 - qq, Y0, qq, len);
    ctx.fillRect(X0, Y1 - qq, len, qq); ctx.fillRect(X0, Y1 - len, qq, len);
    ctx.fillRect(X1 - len, Y1 - qq, len, qq); ctx.fillRect(X1 - qq, Y1 - len, qq, len);
  }
}
// 顔窓／小窓: 見せ場の拡大（写真の窓と同じ段でモザイクがほどける）
function drawZoom(ctx, L, A, I, T, t, box, r, cell, frame = true) {
  const inn = win(ctx, box.x, box.y, box.w, box.h, L.px, { inner: false });
  if (box.k < 1 || !r) return;
  const cam = detailCam(A, r, inn, L.cap);
  drawPhoto(ctx, A, inn, cam, cell, 6);
  if (frame && !cell) {
    const R = rectOnScreen(A, cam, r);
    const x0 = Math.max(inn.x + L.px, R.x), y0 = Math.max(inn.y + L.px, R.y);
    const x1 = Math.min(inn.x + inn.w - L.px, R.x + R.w), y1 = Math.min(inn.y + inn.h - L.px, R.y + R.h);
    if (x1 - x0 > L.px * 4 && y1 - y0 > L.px * 4 && (x1 - x0 < inn.w * 0.9 || y1 - y0 < inn.h * 0.9)) corners(ctx, L, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
}
// 写真の窓のカメラ。チラシは要点のときに指した行（focus）へ段々に寄る
// 実写になってからは、写真がドットの段々でごくゆっくり寄り続ける（止まった絵を作らない）
function baseCam(L, T, t) {
  if (t < T.tClean) return L.cam;
  const k = step12(t) - T.tClean, len = Math.max(1, (T.moves[0] || T.tClose) - T.tClean);
  return { ...L.cam, s: L.cam.s * (1 + 0.03 * clamp(k / len)) };
}
function photoCam(L, A, I, T, t) {
  if (!I.flyer || t < T.moves[0]) return baseCam(L, T, t);
  const camFor = (k) => {
    const B0 = baseCam(L, T, T.moves[0]);
    if (k < 0) return B0;
    const r = I.details[k % I.nd], Pi = L.Pi;
    const s = clamp(Math.min((Pi.w * 0.96) / (r.w * A.iw), (Pi.h * 0.5) / (r.h * A.ih)), B0.s, L.cap);
    const iw = A.iw * s, ih = A.ih * s;
    const cx = clamp(r.x + r.w / 2, Pi.w / 2 / iw, 1 - Pi.w / 2 / iw), cy = clamp(r.y + r.h / 2, Pi.h / 2 / ih, 1 - Pi.h / 2 / ih);
    return { cx: iw >= Pi.w ? cx : 0.5, cy: ih >= Pi.h ? cy : 0.5, s, ax: Pi.x + Pi.w / 2, ay: Pi.y + Pi.h / 2, r: 0 };
  };
  let k = -1;
  T.moves.forEach((m, j) => { if (t >= m) k = j; });
  const a = camFor(k - 1), b = camFor(k);
  const e = Math.floor(clamp((t - T.moves[k]) / 0.34) * 4 + 1e-6) / 4; // 4段で寄る
  const mixc = (p, q2) => ({ cx: lerp(p.cx, q2.cx, e), cy: lerp(p.cy, q2.cy, e), s: Math.exp(lerp(Math.log(p.s), Math.log(q2.s), e)), ax: b.ax, ay: b.ay, r: 0 });
  const toWhole = t >= T.tClose - 0.5 ? Math.floor(clamp((t - (T.tClose - 0.5)) / 0.3) * 4) / 4 : 0;
  const c = mixc(a, b);
  return toWhole ? { ...c, cx: lerp(c.cx, 0.5, toWhole), cy: lerp(c.cy, 0.5, toWhole), s: Math.exp(lerp(Math.log(c.s), Math.log(L.cam.s), toWhole)), ax: lerp(c.ax, L.cam.ax, toWhole), ay: lerp(c.ay, L.cam.ay, toWhole) } : c;
}
function cursorAt(L, A, I, T, t, cam) {
  const pt = (r) => { const R = rectOnScreen(A, cam, r); return { x: R.x + R.w * 0.5, y: R.y + R.h * 0.5, R }; };
  let k = -1;
  T.moves.forEach((m, j) => { if (t >= m) k = j; });
  const s0 = pt(I.start);
  if (k < 0) return { k: -1, x: s0.x, y: s0.y };
  const from = k > 0 ? pt(I.details[(k - 1) % I.nd]) : s0;
  const to = pt(I.details[k % I.nd]);
  const e = ease.inOut(prog(step12(t), T.moves[k], 0.34));
  return { k, x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), arrived: e >= 1, R: to.R, since: t - T.moves[k] - 0.34, dx: to.x - from.x, dy: to.y - from.y };
}
function drawCursor(ctx, L, C) {
  if (C.k < 0) return;
  const V = L.Pi;
  ctx.save(); ctx.beginPath(); ctx.rect(V.x, V.y, V.w, V.h); ctx.clip();
  if (C.arrived && C.R) {
    const R = { x: Math.max(V.x + L.px, C.R.x), y: Math.max(V.y + L.px, C.R.y) };
    R.w = Math.min(V.x + V.w - L.px, C.R.x + C.R.w) - R.x; R.h = Math.min(V.y + V.h - L.px, C.R.y + C.R.h) - R.y;
    if (R.w > 0 && R.h > 0 && (C.since > 0.24 || blink(C.since, 0.12))) corners(ctx, L, R);
  }
  const p = Math.max(2, Math.round(L.px * 1.8));
  const bob = C.arrived ? (blink(C.since + 1, 0.5) ? 0 : p) : 0;
  sprite(ctx, 'cursor', C.x - bob, C.y - bob, p, WHITE);
  ctx.restore();
}
function drawChoice(ctx, L, I, T, t, box) {
  const k = prog(step12(t), T.tCta, 0.16);
  if (!I.cta || k <= 0) return;
  const b = openBox(box, k);
  const flash = t >= T.tDecide && t < T.tDecide + 0.24;
  const inn = win(ctx, b.x, b.y, b.w, b.h, L.px, { line: flash ? L.hi : WHITE });
  if (b.k < 1) return;
  const cb = contentBox(L, inn, L.px * 2, L.px * 2);
  const p = Math.max(2, Math.round(L.px * 1.4)), s = spriteSize('arrow', p);
  const f = fitDot(I.cta, cb.w - s.w - L.px * 3, cb.h, q(L) * 7, L.u, 1.15);
  const tw = Math.max(...f.lines.map((l) => dotW(l, f.size))) + s.w + L.px * 3;
  const x0 = cb.x + (cb.w - tw) / 2;
  const bh = f.lines.length * f.size * f.gap - f.size * (f.gap - 1);
  const y0 = cb.y + (cb.h - bh) / 2;
  const on = t >= T.tDecide ? true : blink(t - T.tCta, 0.4);
  const push = t >= T.tDecide && t < T.tDecide + 0.16 ? L.px : 0;
  if (on) sprite(ctx, 'arrow', x0 + push, y0 + f.size * 0.55 - s.h / 2, p, L.hi);
  f.lines.forEach((l, i) => dotText(ctx, l, x0 + s.w + L.px * 3, y0 + i * f.size * f.gap, f.size, flash ? L.hi : WHITE));
}

// ---------- 本編（画面の中） ----------
const CELLS = [13, 22, 36, 62, 110];
const LEVELS = [5, 6, 7, 9, 12];
function cellAt(L, T, t, base) {
  if (t >= T.tClean) return 0;
  let i = 0; T.mos.forEach((m) => { if (t >= m) i++; });
  return base / CELLS[i];
}
function levelAt(T, t) { let i = 0; T.mos.forEach((m) => { if (t >= m) i++; }); return LEVELS[Math.min(i, 4)]; }
function drawScreenMain(ctx, L, A, I, T, t) {
  const D = L.D;
  ctx.fillStyle = SCREEN; ctx.fillRect(D.x, D.y, D.w, D.h);
  // 写真の窓
  win(ctx, L.P.x, L.P.y, L.P.w, L.P.h, L.px, { inner: false });
  const cw0 = Math.max(L.Pi.w, L.Pi.h * 0.75);
  const cam = photoCam(L, A, I, T, t);
  drawPhoto(ctx, A, L.Pi, cam, cellAt(L, T, t, cw0), levelAt(T, t));
  if (t < 0.34) blocks(ctx, L.Pi, cw0 / CELLS[0], clamp(step12(t) / 0.3), 17, SCREEN, true);
  if (t >= T.tClean && t < T.tClean + 0.07) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(L.Pi.x, L.Pi.y, L.Pi.w, L.Pi.h); }
  const C = cursorAt(L, A, I, T, t, cam);
  drawCursor(ctx, L, C);
  const M = L.M, hasT = !!I.title;
  const zcell = (t < T.tClean ? cellAt(L, T, t, 260 * L.u / 1080) : 0);
  // 顔窓（tall）: 初めは右の列いっぱい、名前が出ると上半分に縮む
  if (L.mode === 'tall') {
    const split = hasT ? Math.round(clamp((step12(t) - T.tTitle) / 0.17) * 3) / 3 : 0;
    const zb = split > 0 ? { ...L.S1, h: Math.round(lerp(L.S.h, L.S1.h, split)) } : L.S;
    const r = !I.flyer && C.k >= 0 ? I.details[C.k % I.nd] : I.start;
    const xin = !I.flyer && C.k >= 0 ? t - (T.rows[C.k] - 0.12) : 1;
    drawZoom(ctx, L, A, I, T, t, { ...zb, k: 1 }, r, zcell || (xin < 0.06 ? zb.w / 10 : xin < 0.12 ? zb.w / 24 : 0), !I.flyer);
    if (t < 0.34) blocks(ctx, inset(zb, L.px * 2), zb.w / 8, clamp(step12(t) / 0.3), 23, SCREEN, true);
    if (hasT && split >= 1) {
      if (I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, L.S2);
      else drawCard(ctx, L, I, T, t, { ...L.S2, k: 1 }, { typing: t < T.tStatus });
    } else if (!hasT && I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, L.S2);
  }
  // 1:1: 写真の下の札（初めは顔窓、名前が出ると札に）
  if (L.mode === 'side') {
    if (hasT && t >= T.tTitle) {
      if (I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, L.card);
      else drawCard(ctx, L, I, T, t, openBox(L.card, prog(step12(t), T.tTitle, 0.16)), { typing: t < T.tStatus });
    } else if (!hasT && I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, L.card);
    else drawZoom(ctx, L, A, I, T, t, { ...L.card, k: 1 }, I.start, zcell, false);
  }
  // メッセージ（hook）: 下（1:1 は右）の窓に、下からせり上がる
  // tall・side は hook の窓を最初の要点が入る直前まで残す（空の窓を見せない）
  const msgEnd = L.mode === 'wide' ? T.tTitle + 0.12 : I.np ? T.rows[0] + 0.12 : T.tStatus + 0.1;
  if (I.hook && t >= T.tMsg && t < msgEnd) {
    let b;
    if (t < msgEnd - 0.12) { const k = ease.outCubic(prog(step12(t), T.tMsg, 0.2)); b = { ...M, y: lerp(L.h + 10, M.y, k), k: k >= 1 ? 1 : 0 }; }
    else b = openBox(M, 1 - prog(step12(t), msgEnd - 0.12, 0.12));
    if (b.h > L.px * 6) drawMessage(ctx, L, I, T, t, b);
  }
  if (I.hook && t >= T.tBang && t < T.tType + 0.3) {
    const p = Math.max(2, Math.round(L.px * 2.4)), s = spriteSize('bang', p);
    const hop = t < T.tBang + 0.1 ? -p * 2 : 0;
    sprite(ctx, 'bang', M.x + M.w - s.w - L.px * 6, Math.max(M.y, L.safeY[0]) + L.px * 4 + hop, p, L.hi);
  }
  // wide: 名前は下の窓いっぱいに出てから、上の帯（色の面）に縮む
  const headH = L.mode === 'wide' ? Math.round(M.h * (I.np ? 0.28 : 0.4)) : L.mode === 'side' ? Math.round(M.h * 0.0) : 0;
  if (L.mode === 'wide' && hasT && t >= T.tTitle) {
    const k2 = prog(step12(t), T.tStatus, 0.17);
    const hh = Math.round(lerp(M.h, headH, Math.round(k2 * 3) / 3));
    if (t < T.tStatus) drawCard(ctx, L, I, T, t, openBox(M, prog(step12(t), T.tTitle, 0.16)));
    else if (I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, { x: M.x, y: M.y, w: M.w, h: headH });
    else drawCard(ctx, L, I, T, t, { x: M.x, y: M.y, w: M.w, h: hh, k: 1 }, { typing: false, title: k2 >= 1 ? oneLine(I.title) : I.title });
  } else if (L.mode === 'wide' && !hasT && I.cta && t >= T.tCta) drawChoice(ctx, L, I, T, t, { x: M.x, y: M.y, w: M.w, h: Math.round(M.h * 0.24) });
  // ステータスと小窓が横から滑り込む
  if (t >= T.tStatus) {
    const gi = L.g;
    const top = L.mode === 'wide' && (hasT || I.cta) ? M.y + (hasT ? headH : Math.round(M.h * 0.24)) + gi : M.y;
    const bodyH = M.y + M.h - top;
    const k = L.mode !== 'wide' && I.np && I.hook ? (t >= T.rows[0] ? 1 : 0) : ease.outCubic(prog(step12(t), T.tStatus + 0.08, 0.25));
    const off = Math.round((1 - k) * (L.w - M.x + 20));
    const zk = ease.outCubic(prog(step12(t), T.tStatus + 0.2, 0.25));
    const zoff = Math.round((1 - zk) * (L.w - M.x + 20));
    const zr = C.k >= 0 ? I.details[C.k % I.nd] : null;
    const zx = C.k >= 0 ? t - (T.rows[C.k] - 0.12) : 1;
    const zc = (bw) => (zx < 0.06 ? bw / 10 : zx < 0.12 ? bw / 24 : 0);
    if (L.mode === 'wide') {
      const useZ = !I.flyer;
      const zw = useZ ? Math.round(M.w * (I.np ? 0.34 : 1)) : 0;
      const sw = I.np ? M.w - zw - (useZ ? gi : 0) : 0;
      if (I.np) drawStatus(ctx, L, I, T, t, { x: M.x + off, y: top, w: sw, h: bodyH, k: k >= 1 ? 1 : 0 });
      if (useZ) drawZoom(ctx, L, A, I, T, t, { x: M.x + (I.np ? sw + gi : 0) + zoff, y: top, w: zw, h: bodyH, k: zk >= 1 ? 1 : 0 }, zr, zc(zw));
    } else if (L.mode === 'tall') {
      if (I.np) drawStatus(ctx, L, I, T, t, { ...M, x: M.x + off, k: k >= 1 ? 1 : 0 });
      else if (I.hook) drawMessage(ctx, L, I, { ...T, hdt: 0, typeEnd: 1e9 }, t, { ...M, k: 1 });
    } else {
      const useZ = !I.flyer;
      const sh = useZ && I.np ? Math.round(bodyH * 0.62) : bodyH;
      if (I.np) drawStatus(ctx, L, I, T, t, { x: M.x + off, y: top, w: M.w, h: sh, k: k >= 1 ? 1 : 0 });
      else if (I.hook && !useZ) drawMessage(ctx, L, I, { ...T, hdt: 0, typeEnd: 1e9 }, t, { x: M.x, y: top, w: M.w, h: sh, k: 1 });
      if (useZ) { const zb = I.np ? { x: M.x, y: top + sh + gi, w: M.w, h: bodyH - sh - gi } : { x: M.x, y: top, w: M.w, h: bodyH }; drawZoom(ctx, L, A, I, T, t, { ...zb, x: zb.x + zoff, k: zk >= 1 ? 1 : 0 }, zr, zc(zb.w)); }
    }
  }
}

// ---------- 締め（タイトル画面風） ----------
const oneLine = (x) => String(x || '').split('\n').reduce((a, b) => (a && b && /[\x21-\x7E]$/.test(a) && /^[\x21-\x7E]/.test(b) ? a + ' ' + b : a + b), '');
// 箱の中に items を同じ倍率で一番大きく組む
function fitItems(L, items, cb) {
  const u = L.u, qq = q(L), gapY = qq * 1.2;
  let out = null;
  for (let k = 1.6; k >= 0.3; k -= 0.025) {
    const o = items.map((it) => {
      const lab = it.label || '';
      const labS = lab ? qSize(Math.max(48 * u / 1080, Math.min(qq * 3.5, it.max * k * 0.35)), u, 2.5) : 0;
      const mx = it.fixed ? it.max : Math.max(it.min || qq * 2.5, it.max * k);
      const ww = cb.w - (lab ? dotW(lab, labS) + labS * 0.6 : 0);
      let f = fitDot(it.text, ww, mx * 1.15 * 1.4, mx, u, 1.15);
      // 改行の入った名前は、1行につないだ組みも試して大きい方
      if (it.lead && String(it.text).includes('\n')) { const f1 = fitDot(oneLine(it.text), ww, mx * 1.15 * 1.4, mx, u, 1.15); if (f1.size > f.size) f = f1; }
      return { ...it, f, lab, labS, hh: f.lines.length * f.size * f.gap - f.size * (f.gap - 1) };
    });
    const head = o.find((x) => x.lead);
    if (head) for (const x of o) if (x.sub && x.f.size > head.f.size * 0.6) {
      x.f = fitDot(x.text, cb.w, 1e5, Math.max(x.min || qq * 2.5, head.f.size * 0.6), u, 1.15);
      x.hh = x.f.lines.length * x.f.size * x.f.gap - x.f.size * (x.f.gap - 1);
    }
    out = o;
    if (o.reduce((a, x) => a + x.hh, 0) + gapY * (o.length - 1) <= cb.h) break;
  }
  const used = out.reduce((a, x) => a + x.hh, 0) + gapY * (out.length - 1);
  let yy = cb.y + Math.max(0, (cb.h - used) / 2);
  out.forEach((o) => { o.y = yy; yy += o.hh + gapY; });
  return out;
}
function drawItems(ctx, L, list, cb) {
  list.forEach((o) => o.f.lines.forEach((l, j) => {
    const lw = dotW(l, o.f.size) + (o.lab && j === 0 ? dotW(o.lab, o.labS) + o.labS * 0.6 : 0);
    let x = cb.x + cb.w / 2 - lw / 2;
    const y = o.y + j * o.f.size * o.f.gap;
    if (o.lab && j === 0) { dotText(ctx, o.lab, x, y + (o.f.size - o.labS) * 0.78, o.labS, o.labColor || SOFT); x += dotW(o.lab, o.labS) + o.labS * 0.6; }
    dotText(ctx, l, x, y, o.f.size, o.color, { shadow: o.shadow !== false });
  }));
}
function closeBoxes(L) {
  // 札（色の面: hook と名前）と、情報の窓（濃紺: 一番の要点と店の名前）
  if (L.mode === 'tall') return { card: L.C2.card, info: L.C2.M };
  if (L.mode === 'side') return { card: { ...L.M, h: Math.round(L.M.h * 0.5) }, info: { ...L.M, y: L.M.y + Math.round(L.M.h * 0.5) + L.g, h: L.M.h - Math.round(L.M.h * 0.5) - L.g }, bottom: L.card };
  const M = L.C2.M, ch = Math.round(M.h * 0.4);
  return { card: { ...M, h: ch }, info: { ...M, y: M.y + ch + L.g, h: M.h - ch - L.g } };
}
function drawScreenClose(ctx, L, A, I, T, t) {
  const D = L.D;
  ctx.fillStyle = SCREEN; ctx.fillRect(D.x, D.y, D.w, D.h);
  win(ctx, L.C2.P.x, L.C2.P.y, L.C2.P.w, L.C2.P.h, L.px, { inner: false });
  drawPhoto(ctx, A, L.C2.Pi, L.C2.cam, 0);
  const B = closeBoxes(L);
  const pulse = t > T.cDone ? 0.5 - 0.5 * Math.cos(((t - T.cDone) / 2.4) * Math.PI * 2) : 0;
  const line = mixHex(WHITE, '#9fb0ff', (Math.round(pulse * 4) / 4) * 0.55);
  if (B.face) drawZoom(ctx, L, A, I, T, t, { ...B.face, k: 1 }, I.start, 0, false);
  // 札: hook（小）と名前（大）
  const hasCard = !!(I.title || I.hook);
  const cardTxt = I.title ? { hook: I.hook ? oneLine(I.hook) : '', title: I.title } : { hook: '', title: oneLine(I.hook) };
  // 情報の窓: 一番の要点（大）と店の名前
  const p0 = I.points[0];
  const price = p0 && /[0-9０-９]/.test(p0.value) && /[円¥￥]/.test(p0.value);
  const info = [];
  if (p0) info.push({ text: p0.value, label: p0.label, max: q(L) * (price ? 18 : 10), color: L.hi, lead: true });
  if (I.name) info.push({ text: oneLine(I.name), max: q(L) * 3, min: 48 * L.u / 1080, color: SOFT, sub: true, shadow: false, fixed: true });
  let cardBox = B.card, infoBox = B.info;
  if (!info.length && hasCard && L.mode !== 'tall') cardBox = { ...B.card, h: B.card.h + B.info.h + L.g };
  if (!hasCard && info.length && L.mode !== 'tall') infoBox = { ...B.card, h: B.card.h + B.info.h + L.g };
  if (hasCard) {
    const inn = win(ctx, cardBox.x, cardBox.y, cardBox.w, cardBox.h, L.px, { fill: L.face, line });
    const cb = contentBox(L, inn, L.px * 1.5, L.px * 2);
    const items = [];
    if (cardTxt.hook) items.push({ text: cardTxt.hook, max: q(L) * 4, min: 48 * L.u / 1080, color: subOn(L.face, L.onFace, 0.82), sub: true, shadow: false });
    items.push({ text: cardTxt.title, max: q(L) * 12, color: L.onFace, lead: true });
    drawItems(ctx, L, fitItems(L, items, cb), cb);
  } else if (L.mode === 'tall') win(ctx, B.card.x, B.card.y, B.card.w, B.card.h, L.px, { fill: L.face, line });
  if (info.length || L.mode === 'tall') {
    const inn = win(ctx, infoBox.x, infoBox.y, infoBox.w, infoBox.h, L.px, { line });
    const cb = contentBox(L, inn, L.px * 1.5, L.px * 2);
    if (info.length) drawItems(ctx, L, fitItems(L, info, { ...cb, h: cb.h - L.px * 4 }), { ...cb, h: cb.h - L.px * 4 });
    if (t >= T.cDone && blink(t - T.cDone, 0.6)) {
      const p = Math.max(2, Math.round(L.px * 1.2)), s = spriteSize('down', p);
      sprite(ctx, 'down', inn.x + inn.w / 2 - s.w / 2, Math.min(inn.y + inn.h, L.safeY[1]) - s.h - L.px * 1.5, p, WHITE);
    }
  }
  if (B.bottom) drawZoom(ctx, L, A, I, T, t, { ...B.bottom, k: 1 }, I.start, 0, false);
}

export default {
  duration,
  async setup(input) {
    const [st] = await Promise.all([setupAssets(input, normInput(input).colors), loadDot()]);
    return st;
  },
  draw(ctx, t, { w, h, input = {}, state }) {
    const I = normInput(input);
    const T = timeline(I);
    t = clamp(t, 0, T.D);
    const A = assets(input, I.colors, state);
    const L = layout(w, h, A, I);
    T.np = I.np;
    T._dirs = T.moves.map((m) => {
      const C = cursorAt(L, A, I, T, m + 0.34, photoCam(L, A, I, T, m - 0.01));
      if (!C.dx && !C.dy) return '';
      return Math.abs(C.dx) > Math.abs(C.dy) ? (C.dx > 0 ? 'r' : 'l') : C.dy > 0 ? 'd' : 'u';
    });
    drawBody(ctx, L, T, t);
    const D = L.D;
    ctx.save(); ctx.beginPath(); ctx.rect(D.x, D.y, D.w, D.h); ctx.clip();
    if (t < T.tClose) drawScreenMain(ctx, L, A, I, T, t);
    else if (t < T.tClose + WIPE) {
      // 締めへ: 1コマ白く光り、ドットの帯が上から拭く（上は締め・下は本編）。暗転しない
      drawScreenMain(ctx, L, A, I, T, Math.min(t, T.tClose - 1e-3));
      const k = Math.floor(clamp((t - T.tClose) / WIPE) * 12 + 1e-6) / 12;
      const by = D.y + D.h * k;
      ctx.save(); ctx.beginPath(); ctx.rect(D.x, D.y, D.w, by - D.y); ctx.clip();
      drawScreenClose(ctx, L, A, I, T, t);
      ctx.restore();
      const cell = Math.round(L.u / 30);
      for (let i = 0; i < Math.ceil(D.w / cell); i++) for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? L.hi : WHITE;
        ctx.fillRect(D.x + i * cell, Math.round(by - cell + j * cell), cell, cell);
      }
      if (t < T.tClose + 1 / 30) { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(D.x, D.y, D.w, D.h); }
    } else drawScreenClose(ctx, L, A, I, T, t);
    // 電源が入る瞬間: 画面が白く光る
    if (t < 0.07) { ctx.fillStyle = 'rgba(235,240,255,0.9)'; ctx.fillRect(D.x, D.y, D.w, D.h); }
    ctx.restore();
  },
};
export const units = textUnits;

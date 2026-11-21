// 文字の入った告知の画像（催しのチラシ・講座のバナー・新商品のPOP）→ 縦動画。長さは要点の数で決まる（0〜1個＝10.5秒・2個＝12.5秒・3個＝15秒）。
//  0〜2秒  引き: 主役の絵に寄った所から引きながら、hook の紙の札が叩きつけられる（影が寄り、つぶれて戻る。0.6秒ごろ角がめくれてパタンと戻る。1秒で下線が引かれる）
//  2秒〜   本体: focus へ順に速く寄って止まり、ピントの枠が閉じ、下の紙の板に points の1行が入る。
//          入り方は行ごとに変える（1行目=下からせり上がって板がつぶれる／2行目=右から滑り込んで板が押される／3行目=上からめくれて落ちる）。前の行は小さく上に積まれる
//          日時・料金は数字を大きく、「年」「月」「日」「（土）」「円」は小さく組む（lib/parts.js）
//  次      引き: 一気に引いてチラシが1枚の紙として机に落ちる（たわんだ紙が平らになり、影が締まり、3コマ揺れる）。題名を1行ずつ叩き込み、寄った場所に印が灯る
//          （要点が少なくて時間が余るときは、最後に主役の絵へもう一度寄る）
//  最後    締め（lib/closing.js の drawSheetClosing）: チラシを切らずに傾けて置き、空いた側の色面に要点を大きく組む（チラシの文字と二重にしない）
// 雰囲気（mood）で書体・弾み・紙の形が変わる。地は bg の平らな色（ぼかした写真を敷かない）。draw は t だけで絵が決まる。w,h は決め打ちしない。
import { clamp, lerp, prog, ease, wrapJa, rgba, roundRect, strokeDouble, stripEmoji, hasEmoji, textUnits, contrast, inkOn, subOn } from '../lib/kit.js';
import { moodKey, moodOf, faceFor } from '../lib/mood.js';
import { flyerField } from '../lib/look.js';
import { drawSheetClosing, closeCues, closeTimes, closeNeed } from '../lib/closing.js';
import { durationFor, assets as assetsB, setupAssets, mesh, camTransform, wobble, swing, palette } from '../lib/photo.js';
import { setF, wOf, fill, richW, richDraw, tagBlock, paperColors, paperShape, drawPaper, shade, richRow } from '../lib/parts.js';
// 決め技（input.style）: list・book・pop は lib/acts/notice_*.js。無い・知らない名前なら下の zoom（今までの動き）
import { actOf } from '../lib/acts/notice_acts.js';
const RICH = (p) => richRow(p, { dates: true }); // 値段と日時の行だけ数字を大きく・単位を小さく

const T_POINTS = 2;
const STOP = 2.0;          // 要点1つぶんの寄りの長さ
const MOVE = 0.45;         // 次の場所へ移る
const BR_AT = 0.38;        // ピントの枠が閉じ始める
const SLAM_AT = 0.6;       // 行が入る
const SQUASH = 0.07;
const PULL_MOVE = 0.5;     // 全体まで引き切る（ここで着地）
const TITLE_AT = 0.9, TITLE_GAP = 0.35;
const MARK_GAP = 0.35;
const CAP_PX = 2.9;
const MAXCH = 14;

export const DEFAULT_FOCUS = [
  { x: 0.08, y: 0.06, w: 0.84, h: 0.26 },
  { x: 0.08, y: 0.37, w: 0.84, h: 0.26 },
  { x: 0.08, y: 0.68, w: 0.84, h: 0.26 },
];
const DEFAULT_START = { x: 0.3, y: 0.36, w: 0.4, h: 0.28 };
const STOP_LOOK = [
  { mul: 1.0, r: 0.03, dx: 0.003 },
  { mul: 0.92, r: -0.025, dx: -0.003 },
  { mul: 1.0, r: 0.02, dx: 0.002 },
];

// ---------- 入力の整理 ----------
function normRect(r, d) {
  if (!r || typeof r !== 'object') return d;
  const x = clamp(+r.x || 0), y = clamp(+r.y || 0);
  return { x, y, w: clamp(+r.w || d.w, 0.02, 1 - x), h: clamp(+r.h || d.h, 0.02, 1 - y) };
}
export function emojiFields(input = {}) {
  const out = [];
  for (const k of ['hook', 'title', 'name', 'cta']) if (hasEmoji(input[k])) out.push(k);
  (input.points || []).forEach((p, i) => { if (p && (hasEmoji(p.label) || hasEmoji(p.value))) out.push(`points[${i}]`); });
  return out;
}
const squash = (s) => String(s || '').replace(/\s+/g, '');
function normInput(input = {}) {
  const colors = { bg: '#FFFFFF', ink: '#111111', accent: '#E8452C', ...(input.colors || {}) };
  const clean = (s) => stripEmoji(s ?? '');
  const points = (input.points || []).filter((p) => p && (p.label || p.value))
    .map((p) => ({ label: clean(p.label), value: clean(p.value) })).filter((p) => p.value).slice(0, 3);
  const n = Math.max(1, points.length);
  const focus = Array.from({ length: n }, (_, i) => normRect((input.focus || [])[i], DEFAULT_FOCUS[i]));
  const hook = clean(input.hook), title = clean(input.title);
  const same = !!hook && squash(hook) === squash(title);
  return {
    colors, hook, title, points, np: points.length, n, focus,
    cta: clean(input.cta), name: clean(input.name), mood: moodKey(input.mood),
    start: normRect(input.start, input.focus && input.focus[0] ? normRect(input.focus[0], DEFAULT_START) : DEFAULT_START),
    hookOn: !!hook,
    titleOn: !!title && !same,
  };
}
const variant = (i) => i % 3; // 行の入り方: 0=せり上がる 1=右から滑り込む 2=上からめくれる

// ---------- 時刻表（要点の数で変わる） ----------
function timeline(I) {
  const n = I.n;
  const D = durationFor(I.points.length);
  const tPull = T_POINTS + n * STOP;
  const closeLen = n >= 3 ? 4 : clamp(closeNeed(I), 2.6, 4);
  const pullLen = D - tPull - closeLen;
  const tClose = tPull + pullLen;
  const titleLines = I.titleOn ? Math.min(3, wrapJa(I.title, MAXCH).length) : 0;
  const markAt = I.titleOn ? TITLE_AT + titleLines * TITLE_GAP + 0.2 : 0.9;
  const markEnd = markAt + n * MARK_GAP + 0.3;
  const remain = pullLen - markEnd;
  const hero = remain >= 1.2 ? { at: markEnd + 0.1, len: Math.min(1.0, remain - 0.4) } : null;
  const slams = Array.from({ length: n }, (_, i) => T_POINTS + i * STOP + SLAM_AT);
  return { D, n, tPull, pullLen, tClose, titleLines, markAt, hero, slams };
}
export function cues(input = {}) {
  const I = normInput(input);
  const TL = timeline(I);
  const act = actOf(input);
  if (act) return act.cues(I, TL);
  const c = [];
  if (I.hookOn) c.push({ t: 0.04, k: 'flop' }, { t: 0.98, k: 'paste' }, { t: 1.0, k: 'swish' });
  for (let i = 0; i < TL.n; i++) {
    const ts = T_POINTS + i * STOP;
    c.push({ t: ts, k: 'whoosh' }, { t: ts + BR_AT + 0.14, k: 'snap' });
    if (I.points[i]) {
      const v = variant(i);
      if (v === 0) c.push({ t: TL.slams[i] - 0.05, k: 'sheet' }, { t: TL.slams[i] + SQUASH, k: 'thudS' });
      else if (v === 1) c.push({ t: TL.slams[i] - 0.08, k: 'sheet' }, { t: TL.slams[i] + 0.1, k: 'tap' });
      else c.push({ t: TL.slams[i] - 0.06, k: 'page' });
    }
  }
  c.push({ t: TL.tPull, k: 'whoosh' }, { t: TL.tPull + PULL_MOVE, k: 'flop' });
  for (let j = 0; j < TL.titleLines; j++) c.push({ t: TL.tPull + TITLE_AT + j * TITLE_GAP + 0.04, k: 'tap' });
  for (let i = 0; i < TL.n; i++) c.push({ t: TL.tPull + TL.markAt + i * MARK_GAP + 0.1, k: 'snap' });
  if (TL.hero) c.push({ t: TL.tPull + TL.hero.at, k: 'swish' });
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(input = {}) {
  const I = normInput(input);
  const TL = timeline(I);
  const act = actOf(input);
  if (act) return act.checkTimes(I, TL);
  const CT = closeTimes(I);
  const out = [{ t: 0.12, why: 'hook の札が叩きつけられた所' }, { t: 0.8, why: 'hook の札の角がめくれる' }];
  for (let i = 0; i < TL.n; i++) out.push({ t: T_POINTS + i * STOP + 1.4, why: `寄り${i + 1}・要点${i + 1}が入った所` });
  out.push({ t: TL.tPull + PULL_MOVE + 0.05, why: '引き・紙の着地' });
  out.push({ t: Math.min(TL.tClose - 0.05, TL.tPull + TL.markAt + TL.n * MARK_GAP + 0.3), why: '引き・題名と印' });
  if (TL.hero) out.push({ t: TL.tPull + TL.hero.at + TL.hero.len + 0.2, why: '主役の絵へもう一度寄る' });
  out.push({ t: TL.tClose + 0.25, why: '締め・紙が運ばれる' });
  out.push({ t: TL.tClose + CT.last + 0.3, why: '締め・要点が組まれた所' });
  out.push({ t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +Math.min(TL.D - 0.05, o.t).toFixed(2) }));
}

// ---------- 画面の割り付け ----------
function layout(w, h, A, I) {
  const u = Math.min(w, h);
  const wide = A.iw / A.ih > 1.2;
  const L = {
    w, h, u, wide,
    plate: { x: 0.035 * w, y: 0.625 * h, w: 0.93 * w, h: 0.255 * h }, // 寄っている間の紙の板（字は下12%より上。紙は画面の下まで続く）
    padX: 0.05 * w, padY: 0.022 * h,
    view: { x: 0.05 * w, y: 0.11 * h, w: 0.9 * w, h: 0.5 * h },
    capS: (CAP_PX * w) / 1080,
  };
  if (!wide) {
    const box = I.titleOn ? { x: 0.05 * w, y: 0.26 * h, w: 0.9 * w, h: 0.7 * h } : { x: 0.05 * w, y: 0.12 * h, w: 0.9 * w, h: 0.84 * h };
    const s = Math.min(box.w / A.iw, box.h / A.ih);
    L.card = { w: A.iw * s, h: A.ih * s, x: box.x + (box.w - A.iw * s) / 2, y: box.y + (box.h - A.ih * s) / 2 };
    L.titleBand = I.titleOn ? { x: 0, y: 0.1 * h, w, h: 0.14 * h } : null;
    L.panel = null;
  } else {
    const ch = Math.min(((w * 0.92) * A.ih) / A.iw, 0.42 * h), cw = (ch * A.iw) / A.ih;
    const tb = I.titleOn ? 0.15 * h : 0;
    const top = 0.1 * h + (tb ? tb + 0.015 * h : 0.02 * h);
    L.card = { x: (w - cw) / 2, y: top, w: cw, h: ch };
    L.titleBand = I.titleOn ? { x: 0, y: 0.1 * h, w, h: tb } : null;
    const py = top + ch + 0.025 * h;
    L.panel = 0.88 * h - py > 0.08 * h ? { x: 0, y: py, w, h: 0.88 * h - py } : null;
  }
  return L;
}

// ---------- カメラ ----------
function fitCam(A, L, r, mul, rot) {
  const s = Math.min(L.view.w / (r.w * A.iw), L.view.h / (r.h * A.ih)) * mul;
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, s: Math.min(s, L.capS), ax: L.w / 2, ay: L.view.y + L.view.h / 2, r: rot };
}
// 寄りの止まり: 縦長の画像は画像の高さが画面の6割に届くまで寄る（下に地が広く出ないように）。
// 横長の画像はこの決まりを使わない（寄りすぎて行が左右で切れる）。どちらも寄った行の幅は画面の84%まで
function stopCam(A, L, r, mul, rot) {
  const c = fitCam(A, L, r, mul, rot);
  if (!L.wide) c.s = Math.max(c.s, Math.min((0.6 * L.h) / A.ih, (L.w * 0.98) / (r.w * A.iw), L.capS));
  c.s = Math.min(c.s, ((L.wide ? 0.78 : 0.84) * L.w) / (r.w * A.iw));
  const ih = A.ih * c.s, iw = A.iw * c.s;
  const rh = r.h * ih, rw = r.w * iw;
  let ay = c.ay;
  const top = ay - c.cy * ih, bot = top + ih;
  if (top > 0) ay -= top;
  else if (bot < L.plate.y) ay += ih >= L.plate.y ? L.plate.y - bot : -top;
  c.ay = clamp(ay, Math.min(L.view.y + rh / 2, c.ay), Math.max(L.view.y + L.view.h - rh / 2, c.ay));
  // 横長で画像の高さが板の上の範囲より低いときは、その範囲の真ん中に置く（上に寄せて下を空けない）
  if (L.wide && ih < L.plate.y - 0.1 * L.h) c.ay = 0.1 * L.h + (L.plate.y - 0.1 * L.h) / 2 + (c.cy - 0.5) * ih;
  let ax = c.ax;
  const left = ax - c.cx * iw, right = left + iw;
  if (iw >= L.w) { if (left > 0) ax -= left; else if (right < L.w) ax += L.w - right; }
  c.ax = clamp(ax, Math.min(rw / 2, c.ax), Math.max(L.w - rw / 2, c.ax));
  return c;
}
function coverCam(A, L, r, box, rot) {
  const s = Math.max(box.w / (r.w * A.iw), box.h / (r.h * A.ih));
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, s: Math.min(s, L.capS), ax: box.x + box.w / 2, ay: box.y + box.h / 2, r: rot };
}
function cardCam(A, L) {
  const c = L.card;
  return { cx: 0.5, cy: 0.5, s: c.w / A.iw, ax: c.x + c.w / 2, ay: c.y + c.h / 2, r: 0 };
}
function mixCam(a, b, k, dip = 0) {
  const ks = clamp(k, -0.2, 1.2);
  return {
    cx: lerp(a.cx, b.cx, k), cy: lerp(a.cy, b.cy, k),
    s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), ks)) * (1 - dip * Math.sin(Math.PI * clamp(k))),
    ax: lerp(a.ax, b.ax, k), ay: lerp(a.ay, b.ay, k), r: lerp(a.r, b.r, k),
  };
}
const hold = (c, h, rate, dx = 0) => ({ ...c, s: c.s * (1 + rate * h), cx: c.cx + dx * h });
function keys(A, L, I) {
  return {
    hookBase: coverCam(A, L, I.start, { x: 0, y: 0, w: L.w, h: 0.62 * L.h }, -0.05),
    hero: coverCam(A, L, I.start, { x: 0, y: 0.1 * L.h, w: L.w, h: 0.78 * L.h }, 0),
    stops: I.focus.map((r, i) => { const lk = STOP_LOOK[i % 3]; return { ...stopCam(A, L, r, lk.mul, lk.r), dx: lk.dx }; }),
    whole: cardCam(A, L),
  };
}
function hookCam(K, t) {
  const p = clamp(t / T_POINTS);
  const c = { ...K.hookBase };
  c.s = K.hookBase.s * lerp(1.0, 0.82, ease.outCubic(p));
  c.r = lerp(-0.06, -0.02, p);
  c.cx += 0.015 * p;
  return c;
}
const HOLD_RATE = 0.02;
const stopEnd = (K, i) => hold(K.stops[i], STOP - MOVE, HOLD_RATE, K.stops[i].dx);
function camAt(K, I, TL, t) {
  if (t < T_POINTS) return { cam: hookCam(K, t), blur: 0 };
  if (t < TL.tPull) {
    const i = Math.min(TL.n - 1, Math.floor((t - T_POINTS) / STOP));
    const lt = t - T_POINTS - i * STOP;
    const from = i === 0 ? hookCam(K, T_POINTS) : stopEnd(K, i - 1);
    const to = K.stops[i];
    if (lt < MOVE) {
      const p = lt / MOVE;
      return { cam: mixCam(from, to, ease.outBack(p, 1.25), 0.15), blur: (1 - p) ** 2 * 0.85 };
    }
    return { cam: hold(to, lt - MOVE, HOLD_RATE, to.dx), blur: 0 };
  }
  const lt = t - TL.tPull;
  if (lt < PULL_MOVE) {
    const p = lt / PULL_MOVE;
    return { cam: mixCam(stopEnd(K, TL.n - 1), K.whole, ease.inOut(p)), blur: (1 - p) ** 2 * 0.6, fall: 1 - p };
  }
  const c = hold(K.whole, lt - PULL_MOVE, 0.006);
  if (TL.hero && lt > TL.hero.at) {
    const k = ease.inOut(prog(lt, TL.hero.at, TL.hero.len));
    const hc = hold(K.hero, Math.max(0, lt - TL.hero.at - TL.hero.len), 0.02);
    return { cam: mixCam(c, hc, k), blur: 0, land: lt - PULL_MOVE };
  }
  return { cam: c, blur: 0, land: lt - PULL_MOVE };
}
const camRect = (A, c) => ({ x: c.ax - c.cx * A.iw * c.s, y: c.ay - c.cy * A.ih * c.s, w: A.iw * c.s, h: A.ih * c.s });

// ---------- チラシ（紙）を描く ----------
// fall: 引きの途中（1=落ち始め、0=着地）。land: 着地してからの秒数。紙はたわんで落ち、着地で平らになって少し跳ね返る
function drawSheet(ctx, A, L, P, M, cam, blur, fall, land) {
  const u = L.u;
  let bend = 0, sq = 0, lift = 0;
  if (fall != null) { bend = 0.05 * fall * (0.6 + 0.4 * Math.sin(Math.PI * fall)); lift = fall; }
  if (land != null && land >= 0 && land < 0.9) {
    bend = -0.018 * Math.exp(-9 * land) * Math.sin(22 * land) * (0.6 + M.m.over * 0.3);
    sq = M.m.squash * 0.6 * Math.exp(-14 * land) * Math.cos(26 * land);
  }
  ctx.save();
  camTransform(ctx, A, cam);
  if (sq) { ctx.translate(A.iw / 2, A.ih); ctx.scale(1 + sq, 1 - sq); ctx.translate(-A.iw / 2, -A.ih); }
  // 影（浮いているほど離れてぼける）と白い縁
  const px = 1 / cam.s;
  const b = u * 0.012 * px;
  ctx.save();
  ctx.shadowColor = `rgba(20,14,8,${0.28 - 0.1 * lift})`;
  ctx.shadowBlur = u * (0.02 + 0.07 * lift);
  ctx.shadowOffsetY = u * (0.01 + 0.06 * lift);
  ctx.shadowOffsetX = u * 0.004;
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-b, -b, A.iw + 2 * b, A.ih + 2 * b);
  ctx.restore();
  if (Math.abs(bend) > 0.002) {
    // たわみ: 紙の中ほどが手前にふくらむ（網目で変形し、ふくらんだ所を少し明るく）
    const pos = (s, q) => [s * A.iw, q * A.ih - Math.sin(Math.PI * s) * bend * A.ih * 0.5 * (1 - 0.3 * q)];
    ctx.fillStyle = '#FFFFFF';
    mesh(ctx, A.img, [0, 0, 1, 1], 12, 8, pos, (s) => (bend > 0 ? 0.1 * Math.sin(Math.PI * s) * (bend / 0.05) : 0));
    // ぶれも同じ網目で（平らなまま重ねると二重に見える）
    if (blur > 0.01 && A.soft) { ctx.globalAlpha = Math.min(1, blur); mesh(ctx, A.soft, [0, 0, 1, 1], 12, 8, pos); ctx.globalAlpha = 1; }
  } else {
    ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
    if (blur > 0.01 && A.soft) { ctx.globalAlpha = Math.min(1, blur); ctx.drawImage(A.soft, 0, 0, A.iw, A.ih); ctx.globalAlpha = 1; }
  }
  ctx.restore();
}
function withCam(ctx, A, cam, fn) { ctx.save(); camTransform(ctx, A, cam); fn(1 / cam.s); ctx.restore(); }

// ---------- hook の紙の札（0〜2秒） ----------
function hookCard(ctx, L, P, M, I, t) {
  if (!I.hookOn || t >= T_POINTS + 0.4) return;
  const pl = L.plate;
  const lines = wrapJa(I.hook, MAXCH);
  const ls = I.hook.includes('\n') ? I.hook.split('\n') : lines.length > 1 ? lines : lines;
  const H = M.head;
  const maxW = pl.w * 0.84, maxH = (0.88 * L.h - pl.y) * 0.72;
  const s = Math.min(0.15 * L.u, (maxW / wOf(ctx, ls, H)) * 100, maxH / (ls.length * 1.14));
  const tw = (wOf(ctx, ls, H) * s) / 100;
  const g = { w: tw + s * 1.1, h: ls.length * s * 1.14 + s * 0.62, rot: -0.025 };
  g.x = L.w / 2 - g.w / 2; g.y = pl.y + (0.88 * L.h - pl.y - g.h) / 2;
  const col = M.key === 'joushitsu' ? paperColors(M, P) : { paper: P.accent, ink: P.onAccent, sub: subOn(P.accent, P.onAccent, 0.8), num: P.onAccent };
  // 叩きつけ: 大きい所から落ちて、影が寄り、つぶれて戻る
  const k = ease.outCubic(clamp(t / (0.14 * M.m.slow)));
  const sink = t > 0.14 ? Math.sin(Math.PI * clamp((t - 0.14) / 0.2)) : 0;
  // 0.55秒ごろ角がめくれ、パタンと戻って札がもう一度小さく揺れる
  const flapLen = 0.42 * M.m.slow;
  const peel = t > 0.55 ? Math.sin(Math.PI * clamp((t - 0.55) / flapLen)) : 0;
  g.rot = -0.025 + swing(t - 0.14, 0.05 * M.m.swing, 14, 4.5) + swing(t - 0.55 - flapLen, 0.025 * Math.max(0.4, M.m.swing), 17, 5);
  // 寄りへ移るとき、札は下へ落ちて抜ける
  const out = ease.inExpo(prog(t, T_POINTS - 0.05, 0.35));
  ctx.save();
  ctx.translate(0, out * (L.h - g.y + L.u * 0.1));
  drawPaper(ctx, L.u, g, col, { a: clamp(t / 0.04), s: 1 + 0.25 * (1 - k) - 0.04 * sink * (0.5 + M.m.over * 0.3), lift: (1 - k) * 0.8 + 0.2 * peel, corner: 0.08 + 0.28 * peel, rot: 0 }, () => {
    ctx.fillStyle = col.ink;
    fill(ctx, ls, L.w / 2, g.y + s * 0.3, s, 1.14, H, 'center');
    // 下線が引かれる
    const ul = ease.outExpo(prog(t, 1.0, 0.4));
    if (ul > 0) {
      const lw = wOf(ctx, [ls[ls.length - 1]], H, s);
      ctx.fillRect(L.w / 2 - lw / 2, g.y + s * 0.3 + ls.length * s * 1.14 + s * 0.02 - s * 0.12, lw * ul, Math.max(2, L.u * 0.006));
    }
  }, 1, paperShape(M));
  ctx.restore();
}

// ---------- 寄っている間の紙の板（points） ----------
function plateColors(M, P) {
  const hot = P.hot || P.accent; // 数字はチラシの差し色（値段の赤など）
  const num = contrast(hot, P.bg) >= 3 ? hot : P.ink;
  return { paper: shade(P.bg, 0.55), ink: P.ink, sub: subOn(P.bg, P.ink, 0.66), num, chip: P.accent, onChip: P.onAccent };
}
function rowGeom(ctx, L, M, I, s, i) {
  const pl = L.plate;
  const x = pl.x + L.padX, w = pl.w - 2 * L.padX, y0 = pl.y + L.padY, H = 0.88 * L.h - L.padY * 0.5 - y0;
  const smallH = Math.min(H * 0.17, 0.034 * L.h);
  const gap = s ? smallH * 0.3 : 0;
  const top = y0 + s * smallH + gap;
  const pt = I.points[i] || { label: '', value: I.title || I.hook };
  const chipS = pt.label ? Math.min(0.034 * L.u, (H - s * smallH) * 0.13) : 0;
  const chipH = chipS * 1.55;
  const valT = top + (pt.label ? chipH + chipS * 0.45 : 0);
  const valH = y0 + H - valT;
  const c = tagBlock(ctx, M, { label: '', value: pt.value }, w, valH, 0.22 * L.u, L.u, { rich: RICH(pt) });
  return { x, w, y0, smallH, top, chipS, chipH, valT, valH, c, pt, vy: valT + (valH - c.h) / 2 };
}
function drawBig(ctx, L, M, col, g, chipK = 1) {
  if (g.pt.label) {
    const F = M.body;
    const cw = wOf(ctx, [g.pt.label], F, g.chipS, 0.1) + g.chipS * 1.3;
    ctx.save();
    ctx.translate(g.x, g.top + g.chipH / 2); ctx.scale(chipK, chipK); ctx.translate(-g.x, -(g.top + g.chipH / 2));
    ctx.fillStyle = col.chip; roundRect(ctx, g.x, g.top, cw, g.chipH, g.chipH * (M.key === 'joushitsu' ? 0 : M.key === 'genki' ? 0.2 : 0.5)); ctx.fill();
    ctx.fillStyle = col.onChip; fill(ctx, [g.pt.label], g.x + g.chipS * 0.65, g.top + (g.chipH - g.chipS) / 2 - g.chipS * 0.04, g.chipS, 1.2, F, 'left', 0.1);
    ctx.restore();
  }
  g.c.draw(g.x, g.vy, col, 'left');
}
function drawSmall(ctx, L, M, col, I, s, i) {
  const g = rowGeom(ctx, L, M, I, s, i);
  const p = I.points[i];
  const y = g.y0 + i * g.smallH;
  const val = p.value.replace(/\n/g, ' ');
  const lab = p.label ? p.label + '　' : '';
  const lw = lab ? wOf(ctx, [lab], M.body, 100) : 0;
  const rk = RICH(p) ? 0.64 : 1;
  const vw = richW(ctx, val, M, 100, rk, L.u, M.body);
  const size = Math.min(g.smallH / 1.25, (g.w * 100) / (lw + vw));
  const base = y + g.smallH * 0.5 + size * 0.36;
  if (lab) { ctx.fillStyle = col.sub; setF(ctx, size * 0.86, M.body); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(lab, g.x, base); }
  richDraw(ctx, val, g.x + (lw * size) / 100, base, size, M, { k: rk, u: L.u, color: col.ink, numColor: col.ink, face: M.body });
}
function plateBody(ctx, L, M, col, x, y, w, h) {
  const r = L.u * (M.key === 'joushitsu' ? 0.004 : M.key === 'genki' ? 0.012 : 0.03);
  ctx.save();
  ctx.shadowColor = 'rgba(20,14,8,0.22)'; ctx.shadowBlur = L.u * 0.03; ctx.shadowOffsetY = -L.u * 0.004;
  ctx.fillStyle = col.paper; roundRect(ctx, x, y, w, h, r); ctx.fill();
  ctx.restore();
  if (M.rule) { ctx.strokeStyle = rgba(P0(col), 0.75); ctx.lineWidth = Math.max(1, L.u * 0.0022); ctx.strokeRect(x + L.u * 0.018, y + L.u * 0.018, w - L.u * 0.036, h - L.u * 0.036); }
  else { ctx.fillStyle = col.chip; ctx.fillRect(x + w * 0.05, y, w * 0.12, Math.max(3, L.u * 0.007)); }
}
const P0 = (col) => col.num;
function lowerPlate(ctx, L, P, M, I, TL, t) {
  if (!I.points.length || t >= TL.tPull + 0.4) return;
  const slams = TL.slams;
  let cur = -1;
  slams.forEach((s, i) => { if (t >= s - 0.12) cur = i; });
  if (cur < 0) return;
  const col = plateColors(M, P);
  const pl = L.plate;
  // 板の出入り: 最初の行で下から上がり、引きで下へ落ちる
  const rise = 1 - ease.outCubic(prog(t, slams[0] - 0.12, 0.2 * M.m.slow));
  const down = ease.inExpo(prog(t, TL.tPull, 0.35));
  const x = t - slams[cur], v = variant(cur);
  // 板の受ける力: 0=つぶれる 1=右から押されて左へ少しずれる 2=上から押されて沈む
  let sx = 1, sy = 1, dx = 0, dy = 0, rot = 0;
  if (x >= 0) {
    if (v === 0) { const q = M.m.squash * 0.5 * Math.exp(-11 * x) * Math.cos(24 * x); sx = 1 + q; sy = 1 - q; }
    else if (v === 1) { dx = -wobble(x, 22, 7) * L.u * 0.03 * (0.6 + M.m.jolt * 0.4); rot = -wobble(x, 20, 7) * 0.012 * M.m.jolt; }
    else { dy = wobble(x, 24, 7) * L.u * 0.02 * (0.6 + M.m.jolt * 0.4); }
  }
  ctx.save();
  ctx.translate(dx, dy + (rise + down) * (L.h - pl.y + L.u * 0.05));
  ctx.translate(pl.x + pl.w / 2, pl.y + pl.h); ctx.rotate(rot); ctx.scale(sx, sy); ctx.translate(-(pl.x + pl.w / 2), -(pl.y + pl.h));
  plateBody(ctx, L, M, col, pl.x, pl.y, pl.w, L.h - pl.y + L.u * 0.2);
  ctx.save();
  ctx.beginPath(); ctx.rect(pl.x, pl.y, pl.w, L.h - pl.y); ctx.clip();
  const k = ease.outExpo(prog(t, slams[cur], 0.32 * M.m.slow));
  for (let i = 0; i < cur - 1; i++) drawSmall(ctx, L, M, col, I, cur, i);
  if (cur > 0) {
    // 前の行は小さくなって上に積まれる
    const big = rowGeom(ctx, L, M, I, cur - 1, cur - 1);
    const sm = rowGeom(ctx, L, M, I, cur, cur - 1);
    const sy0 = sm.y0 + (cur - 1) * sm.smallH;
    const scl = lerp(1, (sm.smallH * 0.9) / Math.max(1, big.vy + big.c.h - big.top), k);
    const a = 1 - clamp((k - 0.55) / 0.35);
    if (a > 0) {
      ctx.save(); ctx.globalAlpha = a;
      ctx.translate(big.x, lerp(big.top, sy0, k)); ctx.scale(scl, scl); ctx.translate(-big.x, -big.top);
      drawBig(ctx, L, M, col, big);
      ctx.restore();
    }
    ctx.save(); ctx.globalAlpha = 1 - a; drawSmall(ctx, L, M, col, I, cur, cur - 1); ctx.restore();
  }
  const g = rowGeom(ctx, L, M, I, cur, cur);
  if (x >= -0.12) {
    const e = M.key === 'joushitsu' ? ease.outExpo(prog(x, -0.04, 0.34 * M.m.slow)) : ease.outBack(prog(x, -0.04, 0.34 * M.m.slow), 1 + M.m.over * 0.4);
    const chipK = ease.outBack(prog(x, 0.05, 0.25), 2);
    ctx.save();
    if (v === 0) {
      // 下からせり上がる（値の矩形の下で切る）
      ctx.beginPath(); ctx.rect(g.x - L.u * 0.02, g.top - L.u * 0.02, g.w + L.u * 0.04, g.valT + g.valH - g.top + L.u * 0.04); ctx.clip();
      ctx.translate(0, (1 - e) * (g.valH + g.chipH) * 0.9);
      drawBig(ctx, L, M, col, g, chipK);
    } else if (v === 1) {
      // 右から滑り込み、行き過ぎて戻る。滑る間は少し傾く（前の行が縮み終わるのを待って0.12秒遅れて入る）
      const e1 = ease.outBack(prog(x, 0.12, 0.3 * M.m.slow), 1 + M.m.over * 0.4);
      const e = M.key === 'joushitsu' ? ease.outExpo(prog(x, 0.12, 0.3 * M.m.slow)) : e1;
      ctx.translate((1 - e) * L.w * 0.9, 0);
      ctx.translate(g.x, g.vy + g.c.h); ctx.transform(1, 0, -0.18 * (1 - e), 1, 0, 0); ctx.translate(-g.x, -(g.vy + g.c.h));
      ctx.globalAlpha = clamp(e * 3);
      drawBig(ctx, L, M, col, g, chipK);
    } else {
      // 上からめくれて落ちる: 上の縁を軸に紙が倒れてくる（倒れている間は暗い）
      const f = ease.outCubic(prog(x, -0.06, 0.3 * M.m.slow));
      const hy = g.top;
      ctx.translate(0, hy); ctx.scale(1, Math.max(0.001, f)); ctx.translate(0, -hy);
      drawBig(ctx, L, M, col, g, chipK);
      if (f < 1) { ctx.fillStyle = `rgba(20,14,8,${0.35 * (1 - f)})`; ctx.fillRect(g.x - L.u * 0.02, g.top, g.w + L.u * 0.04, g.valT + g.valH - g.top); }
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

// 寄りの区間: 止まった場所にピントの枠。四隅が外から閉じる（二重線なので地の色に溶けない）
function focusBrackets(ctx, A, L, P, I, TL, cam, t) {
  if (t < T_POINTS || t >= TL.tPull) return;
  const i = Math.min(TL.n - 1, Math.floor((t - T_POINTS) / STOP));
  const lt = t - T_POINTS - i * STOP;
  const k = ease.outExpo(prog(lt, BR_AT, 0.3));
  if (k <= 0) return;
  const r = I.focus[i];
  withCam(ctx, A, cam, (px) => {
    const g = lerp(1.35, 1.0, k);
    const pad = L.u * 0.018 * px;
    const cx = (r.x + r.w / 2) * A.iw, cy = (r.y + r.h / 2) * A.ih;
    const hw = ((r.w * A.iw) / 2) * g + pad, hh = ((r.h * A.ih) / 2) * g + pad;
    const len = Math.min(hw, hh) * 0.5;
    ctx.globalAlpha = k * (1 - prog(lt, STOP - 0.12, 0.12));
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = cx + sx * hw, y = cy + sy * hh;
      strokeDouble(ctx, () => { ctx.beginPath(); ctx.moveTo(x - sx * len, y); ctx.lineTo(x, y); ctx.lineTo(x, y - sy * len); }, L.u * 0.007 * px, P.ink);
    }
    ctx.globalAlpha = 1;
  });
}

// 引きの場面の上の帯: 題名を1行ずつ叩き込む（雰囲気の書体・下に accent の細い線）
function titleBand(ctx, L, P, M, I, TL, t) {
  const z = L.titleBand;
  if (!z) return;
  const t0 = TL.tPull + TITLE_AT;
  if (t < t0 || t >= TL.tClose) return;
  const ls = wrapJa(I.title, MAXCH).slice(0, 3);
  const H = M.head;
  const size = Math.min(0.12 * L.u, ((z.w * 0.86) / wOf(ctx, ls, H)) * 100, (z.h * 0.8) / (ls.length * 1.12));
  // 締めの直前0.3秒で消える（締めでは色面に組み直す）
  const out = Math.max(TL.hero ? prog(t, TL.tPull + TL.hero.at, 0.25) : 0, ease.inOut(prog(t, TL.tClose - 0.3, 0.3)));
  ctx.save();
  ctx.globalAlpha = 1 - out;
  const bh = ls.length * size * 1.12;
  ls.forEach((l, j) => {
    const x = t - (t0 + j * TITLE_GAP);
    if (x < 0) return;
    const k = M.key === 'joushitsu' ? ease.outExpo(prog(x, 0, 0.3)) : ease.outBack(prog(x, 0, 0.26), 1 + M.m.over * 0.6);
    const s = lerp(1.3, 1, k);
    const ly = z.y + (z.h - bh) / 2 + j * size * 1.12;
    ctx.save(); ctx.globalAlpha *= clamp(k * 2);
    ctx.translate(L.w / 2, ly + size / 2); ctx.scale(s, s); ctx.translate(-L.w / 2, -(ly + size / 2));
    ctx.fillStyle = P.ink;
    fill(ctx, [l], L.w / 2, ly, size, 1.12, H, 'center');
    ctx.restore();
  });
  const ul = ease.outExpo(prog(t, t0 + ls.length * TITLE_GAP, 0.35));
  if (ul > 0) { ctx.fillStyle = P.accent; const lw = (wOf(ctx, ls, H) * size) / 100 * ul; ctx.fillRect(L.w / 2 - lw / 2, z.y + (z.h + bh) / 2 + size * 0.05, lw, Math.max(2, L.u * 0.005)); }
  ctx.restore();
}
// 引きの場面: 寄った場所に印が順に灯る（二重線）
function focusMarks(ctx, A, L, P, I, TL, cam, t) {
  const t0 = TL.tPull + TL.markAt;
  if (t < t0 || t >= TL.tClose) return;
  const out = Math.max(prog(t, TL.tClose - 0.2, 0.2), TL.hero ? prog(t, TL.tPull + TL.hero.at, 0.25) : 0);
  withCam(ctx, A, cam, (px) => {
    I.focus.forEach((r, i) => {
      const k = ease.outExpo(prog(t, t0 + i * MARK_GAP, 0.3));
      if (k <= 0) return;
      const g = lerp(1.3, 1, k);
      const cx = (r.x + r.w / 2) * A.iw, cy = (r.y + r.h / 2) * A.ih;
      const w = r.w * A.iw * g, h = r.h * A.ih * g;
      ctx.globalAlpha = k * (1 - out);
      strokeDouble(ctx, () => roundRect(ctx, cx - w / 2, cy - h / 2, w, h, L.u * 0.012 * px), L.u * 0.006 * px, P.ink);
    });
    ctx.globalAlpha = 1;
  });
}
// 横長の画像の引きの場面: 画像の下に要点を大きく組む（印と同じ時刻に1行ずつ）
function pointPanel(ctx, L, P, M, I, TL, t) {
  const z = L.panel;
  if (!z || !I.points.length) return;
  const t0 = TL.tPull + TL.markAt;
  if (t < TL.tPull + PULL_MOVE || t >= TL.tClose) return;
  const out = Math.max(TL.hero ? prog(t, TL.tPull + TL.hero.at, 0.25) : 0, ease.inOut(prog(t, TL.tClose - 0.3, 0.3)));
  ctx.save();
  ctx.globalAlpha = 1 - out;
  const padX = 0.07 * L.w, innerW = z.w - padX * 2;
  const rowH = (z.h * 0.92) / I.points.length;
  const anyLabel = I.points.some((p) => p.label);
  const labS = anyLabel ? Math.min(rowH * 0.24, 0.042 * L.u) : 0;
  const labW = anyLabel ? Math.max(...I.points.map((p) => (p.label ? wOf(ctx, [p.label], M.body, labS) : 0))) + labS * 0.9 : 0;
  I.points.forEach((p, i) => {
    const k = ease.outExpo(prog(t, t0 + i * MARK_GAP, 0.3));
    if (k <= 0) return;
    const ry = z.y + z.h * 0.04 + i * rowH;
    const c = tagBlock(ctx, M, { label: '', value: p.value }, innerW - labW, rowH * 0.86, 0.1 * L.u, L.u, { rich: RICH(p) });
    ctx.save(); ctx.globalAlpha *= clamp(k * 2); ctx.translate((1 - k) * L.u * 0.05, 0);
    if (p.label) { ctx.fillStyle = subOn(P.bg, P.ink, 0.62); fill(ctx, [p.label], z.x + padX, ry + (rowH - labS) / 2 - labS * 0.1, labS, 1.2, M.body, 'left'); }
    c.draw(z.x + padX + labW, ry + (rowH - c.h) / 2, { ink: P.ink, num: contrast(P.hot || P.accent, P.bg) >= 3 ? P.hot || P.accent : P.ink, sub: subOn(P.bg, P.ink, 0.6) }, 'left');
    ctx.restore();
  });
  ctx.restore();
}
// 画面の揺れ: 当たった瞬間から3コマだけ
function hitShake(L, M, t, at) {
  const f = Math.floor((t - at) * 30 + 1e-6);
  const a = M.m.shake * L.u * 0.8;
  return [[a, -a * 0.6], [-a * 0.7, a * 0.45], [a * 0.3, -a * 0.15]][f] || [0, 0];
}

// 色: 面・札・線の色（P.accent）はチラシの主な色に合わせる（lib/look.js の flyerField）。
// 入力の accent が面積の小さい差し色（値段の赤など）のときは、その色は数字（値段・日時）の色 P.hot にだけ使う
export function noticePalette(colors, A) {
  const f = A && A.img ? flyerField(A.img, colors) : { field: null };
  if (!f.field) return { ...palette(colors), hot: colors.accent };
  return { ...palette({ ...colors, accent: f.field }), hot: colors.accent };
}
export const duration = (input = {}) => durationFor(normInput(input).points.length);
export default {
  duration,
  async setup(input) { return setupAssets(input, normInput(input).colors); },
  draw(ctx, t, { w, h, input = {}, state }) {
    const I = normInput(input);
    const M = moodOf(I);
    const TL = timeline(I);
    t = clamp(t, 0, TL.D);
    const A = assetsB(input, I.colors, state);
    const P = noticePalette(I.colors, A);
    const act = actOf(input);
    if (act) return act.draw(ctx, t, { w, h, I, M, TL, P, A });
    const L = layout(w, h, A, I);
    const K = keys(A, L, I);
    ctx.fillStyle = P.bg; ctx.fillRect(0, 0, w, h);
    if (t < TL.tClose) {
      const { cam, blur, fall, land } = camAt(K, I, TL, t);
      const [ax, ay] = hitShake(L, M, t, 0.04);
      const [bx, by] = hitShake(L, M, t, TL.tPull + PULL_MOVE);
      ctx.save();
      ctx.translate(ax + bx, ay + by);
      drawSheet(ctx, A, L, P, M, cam, blur, fall, land);
      focusBrackets(ctx, A, L, P, I, TL, cam, t);
      focusMarks(ctx, A, L, P, I, TL, cam, t);
      lowerPlate(ctx, L, P, M, I, TL, t);
      hookCard(ctx, L, P, M, I, t);
      titleBand(ctx, L, P, M, I, TL, t);
      pointPanel(ctx, L, P, M, I, TL, t);
      ctx.restore();
    } else {
      const c = camAt(K, I, TL, TL.tClose - 1e-4).cam;
      drawSheetClosing(ctx, { A, L, P, I, lt: t - TL.tClose, from: camRect(A, c) });
    }
  },
};
export const _debug = { layout, keys, normInput, timeline };

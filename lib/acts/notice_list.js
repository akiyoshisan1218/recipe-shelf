// notice の決め技「list（番号つきの一覧）」。サービス紹介・募集・講座向け。
//  0秒〜   チラシは0コマ目から画面の上に少し右へ傾けて置かれている（置かれた反動で揺れて止まる）。下の斜めの色面に冒頭の一言（hook）が大きく叩き込まれる
//  次      hook が色面の上の見出しに縮み、要点が 1・2・3 の番号札つきの紙の帯で1行ずつ右から滑り込む。
//          行が入るたび、チラシはその行が書いてある場所（focus）へ少し寄り、そこに同じ番号の印が灯る。入った行は小さくならず縦に並んで残る
//          （要点が1つなら番号は出さない）。全部並んだら、番号の順に行と印がもう一度光る
//  次      色面が下へ抜け、チラシが浮いて真っすぐになり全体が大きく置かれる。番号の印が全部灯る
//  最後    締め（lib/closing.js の drawSheetClosing）へ。印は締めの直前に消え、チラシだけが渡る
import { drawSheetClosing, closeCues } from '../closing.js';
import { textOn, subOn, contrast, bestWrap } from '../kit.js';
import { isPriceRow, shade, splitValue } from '../parts.js';
import {
  clamp, lerp, prog, ease, rgba, roundRect, wrapJa, textUnits, fitCam, mixCam, camRect, camT, wholeCam, drawFlat,
  setF, wOf, richW, richDraw, valueLines, RICH, numBadge, hitShake, wob, BW, hexMix, hookLines,
} from './notice_common.js';

const MAXCH = 14;

// ---------- 何を並べるか ----------
function rowsOf(I) {
  if (I.points.length) return I.points.map((p, i) => ({ ...p, idx: i, rich: RICH(p), price: isPriceRow(p) }));
  // 要点が無いとき: hook と題名の両方があれば、題名を番号なしの1行に
  if (I.hookOn && I.titleOn) return [{ label: '', value: I.title, idx: -1, rich: false, price: false }];
  return [];
}
const headText = (I) => (I.hookOn ? I.hook : I.title || '');

// ---------- 時刻表 ----------
function times(I, TL) {
  const rows = rowsOf(I), n = rows.length;
  const head = !!headText(I);
  const tC = TL.tClose;
  const WL = clamp(tC * 0.24, 1.6, 2.0);       // 全体を見せる区間（浮いて置かれる0.55秒＋見せる時間）
  const tW = tC - WL;
  const r0 = head ? (n ? 1.45 : tW) : 0.5;
  const gap = n ? clamp((tW - 1.15 - r0) / n, 0.95, 2.1) : 0;
  const R = rows.map((_, i) => r0 + i * gap);
  const tHead = n && head ? r0 - 0.34 : Infinity;
  const last = n ? R[n - 1] : r0;
  // 全部並んだあと、番号の順に行と印がもう一度光る（時間があるときだけ）
  const glowAt = last + 1.0, glowGap = 0.8;
  const glow = n >= 2 && glowAt + (n - 1) * glowGap + 0.7 < tW ? rows.map((_, i) => glowAt + i * glowGap) : [];
  // 全体の区間は色の地のまま（番号の印つき）。地の色に戻すのは締めの直前 tR〜tC の0.42秒だけ
  return { rows, n, head, tC, tW, WL, R, gap, tHead, glow, num: I.points.length >= 2, land: tW + 0.55, tR: tC - 0.48 };
}
export function cues(I, TL) {
  const T = times(I, TL);
  const c = [{ t: 0.0, k: 'flop' }, { t: 0.04, k: 'sheet' }];
  if (T.head) {
    const ls = headLines(I);
    ls.forEach((_, j) => c.push({ t: 0.14 + j * 0.13, k: j ? 'tap' : 'thudS' }));
  }
  if (T.tHead < Infinity) c.push({ t: T.tHead, k: 'swish' });
  T.R.forEach((r, i) => {
    c.push({ t: r - 0.02, k: 'sheet' }, { t: r + 0.2, k: 'tap' });
    if (T.num) c.push({ t: r + 0.12, k: 'pop' });
    if (T.rows[i].idx >= 0) c.push({ t: r + 0.17, k: 'snap' });
  });
  T.glow.forEach((g) => c.push({ t: g, k: 'snap' }));
  c.push({ t: T.tW, k: 'whoosh' }, { t: T.land, k: 'flop' });
  if (I.points.length) I.points.forEach((_, i) => c.push({ t: T.land + 0.15 + i * 0.16, k: 'snap' }));
  c.push(...closeCues(I, TL.tClose));
  return c.filter((x) => x.t < TL.D).sort((a, b) => a.t - b.t);
}
export function checkTimes(I, TL) {
  const T = times(I, TL);
  const out = [{ t: 0.0, why: '0コマ目（チラシが見えている）' }, { t: 0.5, why: 'hook が色面に入った所' }];
  T.R.forEach((r, i) => out.push({ t: r + 0.6, why: `${i + 1}行目が入り、印が灯った所` }));
  if (T.glow.length) out.push({ t: T.glow[T.glow.length - 1] + 0.1, why: '番号の順に光る' });
  out.push({ t: T.tW - 0.05, why: '全部の行が並んでいる所' });
  out.push({ t: T.land + 0.5, why: '全体・印が全部灯った所' });
  out.push({ t: TL.tClose - 1 / 30, why: '締めの1コマ前' }, { t: TL.tClose, why: '締めの頭' });
  out.push({ t: TL.tClose + 0.3, why: '締め・紙が運ばれる' }, { t: TL.D - 0.1, why: '最後のコマ' });
  return out.map((o) => ({ ...o, t: +Math.min(TL.D - 0.05, Math.max(0, o.t)).toFixed(3) }));
}

// ---------- 割り付け ----------
function headLines(I) { const s = headText(I); return s.includes('\n') ? s.split('\n').map((l) => l.trim()).filter(Boolean) : wrapJa(s, MAXCH); }
const cache = new Map();
function geo(ctx, w, h, A, I, M) {
  const key = JSON.stringify([w, h, A.iw, A.ih, I.hook, I.title, I.points, M.key, typeof document !== 'undefined' && document.fonts ? document.fonts.status : '']);
  if (cache.has(key)) return cache.get(key);
  const u = Math.min(w, h);
  const vert = h > w * 1.2 || A.iw / A.ih > 1.2;
  const rot = M.key === 'joushitsu' ? 0.022 : M.key === 'genki' ? 0.05 : 0.04; // 締め（-0.032）と逆向き
  const G = { u, vert, rot };
  if (vert) {
    const box = { x: 0.06 * w, y: 0.105 * h, w: 0.88 * w, h: (h > w * 1.2 ? 0.4 : 0.37) * h };
    G.base = fitCam(A, box, rot, u);
    const s = G.base.s, hh = (A.ih * s * Math.cos(rot) + A.iw * s * Math.sin(rot)) / 2 + u * BW;
    const bottom = G.base.ay + hh;
    G.edge = clamp(bottom + 0.035 * h, 0.34 * h, 0.55 * h); // 色面の上の縁（真ん中の高さ）
    G.slope = 0.022 * h; // 左が下がる斜め
    const y0 = G.edge + G.slope + 0.03 * h;
    G.area = { x: 0.07 * w, y: y0, w: 0.86 * w, h: 0.88 * h - y0 };
  } else {
    const box = { x: 0.04 * w, y: 0.1 * h, w: 0.4 * w, h: 0.78 * h };
    G.base = fitCam(A, box, rot, u);
    G.edge = 0.475 * w; G.slope = 0.02 * w;
    const x0 = G.edge + G.slope + 0.035 * w;
    G.area = { x: x0, y: 0.12 * h, w: 0.955 * w - x0, h: 0.75 * h };
  }
  const ar = G.area;
  // hook（大きい形と、見出しに縮んだ形）
  const H = M.head;
  // hook は一番大きく組める折り返し（入力の改行があればそれに従う・14字まで）
  const HL = headText(I) ? hookLines(ctx, headText(I), ar.w, ar.h * 0.78, 0.24 * u, H).lines : [];
  G.HL = HL;
  if (HL.length) {
    const hw = wOf(ctx, HL, H, 100);
    G.bigS = Math.min(0.24 * u, (ar.w / hw) * 100, (ar.h * 0.78) / (HL.length * 1.14));
    // 見出しは1行に組み直す（入らなければ14字で折る）
    const one = [headText(I).split(String.fromCharCode(10)).join('')];
    G.HS = wOf(ctx, one, H, 100) / 100 * 0.072 * u <= ar.w ? one : headLines(I);
    G.headS = Math.min(0.072 * u, (ar.w / wOf(ctx, G.HS, H, 100)) * 100, (ar.h * 0.22) / (G.HS.length * 1.14));
  }
  // 行（番号札＋見出し＋値）
  const rows = rowsOf(I), n = rows.length;
  const num = I.points.length >= 2;
  const headH = HL.length && n ? G.HS.length * G.headS * 1.14 + 0.03 * h : 0;
  const rowsTop = ar.y + headH, rowsH = ar.y + ar.h - rowsTop;
  G.rowsTop = rowsTop;
  // 横並び（色面が右）のときは、長い1行の値を意味の切れ目で2行に組む（細い面でも字を大きく）
  const lines = rows.map((r) => {
    const v = valueLines(r.value);
    if (vert || v.length > 1 || textUnits(v[0]) <= 6) return v;
    const two = splitValue(v[0], Math.ceil(textUnits(v[0]) * 0.55));
    return two.length === 2 ? two : v;
  });
  const kOf = (r) => (!r.rich ? 1 : r.price ? 0.38 : 0.64);
  // 字の大きさ rs のときの1行の高さ: 余白 0.36rs×2 ＋ 見出し 0.62rs×1.25 ＋ 値の行数×1.16rs。行の間 0.3rs
  // 4字までの見出しは値の左に並べる（段を減らして値を大きく）
  const inl = rows.map((r) => !!r.label && textUnits(r.label) <= 4);
  const coef = rows.reduce((a, r, i) => a + 0.72 + (r.label && !inl[i] ? 0.62 * 1.25 : 0) + lines[i].length * 1.16, 0) + 0.3 * Math.max(0, n - 1);
  let rs = n ? Math.min(n === 1 ? 0.15 * u : n === 2 ? 0.12 * u : 0.1 * u, rowsH / coef) : 0;
  const badgeW = (s) => (num ? s * 1.24 + s * 0.42 : 0);
  // 幅に入る大きさ（行ごとに、一番長い値の行と見出しで決める）
  // 幅に入る大きさ: 余白 0.72rs と番号札 (1.24+0.42)rs も字の大きさに比例するので、まとめて割る
  if (n) {
    const fixed = 0.72 + (num ? 1.66 : 0);
    rows.forEach((r, i) => {
      const vw = Math.max(...lines[i].map((l) => richW(ctx, l, M, 100, kOf(r), u, M.body))) / 100;
      const lw = r.label ? (wOf(ctx, [r.label], M.body, 100) / 100) * 0.62 : 0;
      rs = Math.min(rs, ar.w / (fixed + (inl[i] ? vw + lw + 0.3 : Math.max(vw, lw, 0.01))));
    });
  }
  G.rs = rs; G.num = num;
  let y = rowsTop + Math.max(0, (rowsH - coef * rs) / 2);
  G.rows = rows.map((r, i) => {
    const hgt = rs * (0.72 + (r.label && !inl[i] ? 0.62 * 1.25 : 0) + lines[i].length * 1.16);
    const g = { ...r, lines: lines[i], k: kOf(r), y, h: hgt, inline: inl[i], lw: r.label ? (wOf(ctx, [r.label], M.body, 100) / 100) * 0.62 * rs : 0 };
    y += hgt + rs * 0.3;
    return g;
  });
  if (cache.size > 30) cache.clear();
  cache.set(key, G);
  return G;
}

// ---------- 色 ----------
function colors(M, P) {
  // 締め（上が地・下が色）と逆に、上の地を色にして、下の斜めの面を地の色の紙にする
  const top = M.key === 'genki' ? P.accent : hexMix(P.bg, P.accent, M.key === 'joushitsu' ? 0.12 : 0.3);
  const panel = P.bg;
  const onPanel = textOn(panel, P.ink);
  // 行の紙: 面の上で浮いて見える、accent を少し混ぜた紙
  const card = hexMix(P.bg, P.accent, M.key === 'genki' ? 0.2 : 0.12);
  const ink = textOn(card, P.ink);
  const hot = P.hot || P.accent; // 数字はチラシの差し色（値段の赤など）
  const num = contrast(hot, card) >= 3 ? hot : ink;
  const badge = contrast(P.accent, card) >= 1.6 ? P.accent : ink;
  return { top, panel, onPanel, card, ink, num, sub: subOn(card, ink, 0.66), badge, onBadge: textOn(badge, P.ink), mark: P.accent, onMark: textOn(P.accent, P.ink), line: P.accent };
}

// ---------- チラシの置き方 ----------
function pushCam(G, A, r) {
  // 行が書いてある場所へ少し寄る（中心をその場所へ35%・1.16倍）
  const b = G.base;
  return { ...b, cx: lerp(b.cx, r.x + r.w / 2, 0.35), cy: lerp(b.cy, r.y + r.h / 2, 0.35), s: b.s * 1.16 };
}
function camAt(G, A, I, T, M, t, u, w, h) {
  const b = G.base;
  // 0コマ目: 置かれた反動（少し大きく浮いた所から沈んで止まる）
  const st = clamp(t / (0.36 * M.m.slow));
  const settle = { ...b, s: b.s * (1 + 0.05 * (1 - ease.outCubic(st))), r: b.r + 0.07 * (1 - ease.outCubic(st)) * (0.5 + 0.5 * M.m.swing) };
  const drift = (c, x) => ({ ...c, s: c.s * (1 + 0.01 * x), r: c.r + 0.01 * Math.sin(x * 1.1) });
  if (t < T.tW) {
    // 寄る先の並び: 行が入るたびその場所へ／全部並んだら番号の順にもう一度／最後は元へ
    const fr = (i) => (T.rows[i] && T.rows[i].idx >= 0 ? pushCam(G, A, I.focus[T.rows[i].idx]) : b);
    const keysC = [{ t: -1, c: b }];
    T.R.forEach((r, i) => keysC.push({ t: r - 0.05, c: fr(i) }));
    T.glow.forEach((g, i) => keysC.push({ t: g - 0.12, c: fr(i) }));
    const lastK = keysC[keysC.length - 1].t;
    keysC.push({ t: Math.min(T.tW - 0.6, lastK + Math.max(0.9, T.glow.length ? 0.8 : T.gap * 0.6)), c: b });
    let j = 0;
    for (let q = 0; q < keysC.length; q++) if (t >= keysC[q].t) j = q;
    const from = keysC[Math.max(0, j - 1)].c, to = keysC[j].c;
    const k = j === 0 ? 1 : M.key === 'joushitsu' ? ease.inOut(prog(t, keysC[j].t, 0.42 * M.m.slow)) : ease.outBack(prog(t, keysC[j].t, 0.38 * M.m.slow), 1.1);
    let c = mixCam(from, to, k);
    if (t < 0.4) c = mixCam(settle, c, ease.outCubic(clamp(t / 0.36)));
    const hit = T.R.reduce((a, r) => (t >= r + 0.12 ? r + 0.12 : a), -9);
    c = drift(c, t);
    c.r += hit > 0 ? 0.012 * wob(t - hit, 22, 6) * (0.4 + M.m.jolt * 0.4) : 0;
    return { cam: c, lift: 0.25 * (1 - ease.outCubic(st)) };
  }
  // 全体へ: 浮いて真っすぐになり、大きく置かれる
  const W = wholeCam(A, w, h, u);
  const lt = t - T.tW;
  const from = drift(b, T.tW);
  if (lt < 0.55) {
    const k = ease.inOut(lt / 0.55);
    return { cam: mixCam(from, W, k), lift: Math.sin(Math.PI * k) * 0.7, blur: Math.sin(Math.PI * k) * 0.3 };
  }
  const x = lt - 0.55;
  const sq = M.m.squash * 0.5 * Math.exp(-14 * x) * Math.cos(26 * x);
  return { cam: { ...W, s: W.s * (1 + 0.01 * x) }, lift: 0, sq: x < 0.6 ? sq : 0 };
}

// ---------- 描く ----------
function drawMarks(ctx, A, G, I, T, M, Cc, cam, t, u) {
  ctx.save();
  camT(ctx, A, cam);
  const px = 1 / cam.s;
  T.rows.forEach((row, i) => {
    if (row.idx < 0) return;
    const r = I.focus[row.idx];
    let k = ease.outBack(prog(t, T.R[i] + 0.15, 0.3), 2);
    let a = clamp((t - T.R[i] - 0.15) / 0.06);
    if (t >= T.tW) {
      // 全体: 色面が抜けると一度消え、置かれてから番号の順にもう一度灯る
      const out = 1 - prog(t, T.tW, 0.12);
      const on = prog(t, T.land + 0.15 + i * 0.16, 0.06);
      k = t < T.land ? 1 : ease.outBack(prog(t, T.land + 0.15 + i * 0.16, 0.3), 2);
      a = Math.max(out, on) * (1 - prog(t, T.tC - 0.28, 0.24));
    }
    if (a <= 0) return;
    const g = T.glow[i] != null ? Math.exp(-((t - T.glow[i] - 0.1) ** 2) / 0.012) : 0;
    const cx = (r.x + r.w / 2) * A.iw, cy = (r.y + r.h / 2) * A.ih;
    const sc = lerp(1.35, 1, clamp(k)) * (1 + 0.06 * g);
    const ww = r.w * A.iw * sc + u * 0.03 * px, hh = r.h * A.ih * sc + u * 0.03 * px;
    ctx.globalAlpha = a;
    const lw = u * (0.006 + 0.003 * g) * px;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = M.key === 'joushitsu' ? Cc.mark : '#FFFFFF'; ctx.lineWidth = lw * 2.4;
    roundRect(ctx, cx - ww / 2, cy - hh / 2, ww, hh, u * 0.012 * px); ctx.stroke();
    ctx.strokeStyle = Cc.mark; ctx.lineWidth = lw;
    roundRect(ctx, cx - ww / 2, cy - hh / 2, ww, hh, u * 0.012 * px); ctx.stroke();
    if (T.num) {
      const br = u * 0.034 * px;
      ctx.save();
      // 札の白い縁（チラシの絵の上でも見える）
      // 札は枠の左の外（チラシの字に重ねない）。外が画像の外に出すぎるときは枠の左上の角
      const bx = cx - ww / 2 - br * 1.25 > -br * 0.3 ? cx - ww / 2 - br * 1.25 : cx - ww / 2;
      const byy = cy - hh / 2 + br * (bx === cx - ww / 2 ? 0 : 1.05);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(bx, byy, br * 1.18 * clamp(k), 0, Math.PI * 2); ctx.fill();
      numBadge(ctx, { ...M, key: M.key === 'joushitsu' ? 'yasashii' : M.key }, bx, byy, br, row.idx + 1, Cc.mark, Cc.onMark, clamp(k) * (1 + 0.15 * g));
      ctx.restore();
    }
  });
  ctx.restore();
}
function panelPath(ctx, G, w, h, off) {
  ctx.beginPath();
  if (G.vert) {
    ctx.moveTo(-10, G.edge + G.slope + off); ctx.lineTo(w + 10, G.edge - G.slope + off);
    ctx.lineTo(w + 10, 2 * h + off); ctx.lineTo(-10, 2 * h + off);
  } else {
    ctx.moveTo(G.edge + G.slope + off, -10); ctx.lineTo(G.edge - G.slope + off, h + 10);
    ctx.lineTo(2 * w + off, h + 10); ctx.lineTo(2 * w + off, -10);
  }
  ctx.closePath();
}
function drawPanel(ctx, G, M, P, Cc, t, T, w, h, u) {
  // 出: 0コマ目から下でせり上がる。入: 全体の区間の頭で下（横長は右）へ抜ける
  const inK = ease.outCubic(clamp(t / 0.22));
  // 全体の区間の頭で、面は字ごと下（横長は右）へ抜ける。締めの直前に地の色の面がせり上がって画面を覆う
  const down = ease.inExpo(prog(t, T.tW, 0.34));
  const rise = M.key === 'joushitsu' ? ease.inOut(prog(t, T.tR, 0.42)) : ease.outCubic(prog(t, T.tR, 0.42));
  const full = G.vert ? h - G.edge + G.slope + u * 0.1 : w - G.edge + G.slope + u * 0.1;
  const cover = G.edge + G.slope + u * 0.12;
  const off = (1 - inK) * full * 0.35 + (rise > 0 ? lerp(full, -cover, rise) : down * full);
  ctx.save();
  ctx.shadowColor = 'rgba(20,14,8,0.2)'; ctx.shadowBlur = u * 0.03; ctx.shadowOffsetY = -u * 0.004;
  ctx.fillStyle = Cc.panel; panelPath(ctx, G, w, h, off); ctx.fill();
  ctx.restore();
  // 縁の細い線（上質は accent の罫線、ほかは色面より少し濃い帯）
  ctx.save();
  panelPath(ctx, G, w, h, off); ctx.clip();
  ctx.strokeStyle = M.key === 'joushitsu' ? rgba(P.accent, 0.9) : Cc.line;
  ctx.lineWidth = M.key === 'joushitsu' ? Math.max(1, u * 0.0022) : u * 0.01;
  const d = M.key === 'joushitsu' ? u * 0.02 : u * 0.006;
  ctx.beginPath();
  if (G.vert) { ctx.moveTo(-10, G.edge + G.slope + off + d); ctx.lineTo(w + 10, G.edge - G.slope + off + d); }
  else { ctx.moveTo(G.edge + G.slope + off + d, -10); ctx.lineTo(G.edge - G.slope + off + d, h + 10); }
  ctx.stroke();
  ctx.restore();
  return G.vert ? { dx: 0, dy: off } : { dx: off, dy: 0 };
}
function drawHead(ctx, G, M, Cc, T, t, sh, w, h, u) {
  if (!G.HL.length) return;
  const ar = G.area, H = M.head, HL = G.HL;
  const center = M.align === 'center';
  const ax = center ? ar.x + ar.w / 2 : ar.x;
  const al = center ? 'center' : 'left';
  const bigY = ar.y + (ar.h - HL.length * G.bigS * 1.14) / 2.2;
  // 縮む: 大きい組みが見出しの位置へ縮みながら薄れ、1行の見出しが入れ替わりに入る
  const k = T.tHead < Infinity ? ease.inOut(prog(t, T.tHead, 0.3)) : 0;
  const kf = T.tHead < Infinity ? prog(t, T.tHead + 0.16, 0.16) : 0;
  ctx.save();
  ctx.translate(sh.dx, sh.dy);
  if (kf < 1) {
    const sc = lerp(1, G.headS / G.bigS, k);
    ctx.save();
    ctx.globalAlpha *= 1 - kf;
    ctx.translate(ax, lerp(bigY, ar.y, k)); ctx.scale(sc, sc); ctx.translate(-ax, -bigY);
    const s = G.bigS;
    HL.forEach((l, j) => {
      const x = t - (0.14 + j * 0.13);
      if (x < 0) return;
      // 叩き込み: 大きい所から落ちて、つぶれて戻る
      const e = M.key === 'joushitsu' ? ease.outExpo(prog(x, 0, 0.3)) : ease.outBack(prog(x, 0, 0.24 * M.m.slow), 1 + M.m.over * 0.5);
      const xs = Math.max(0, x - 0.18);
      const sq = x > 0.18 ? M.m.squash * 1.4 * Math.exp(-12 * xs) * Math.cos(26 * xs) : 0;
      const scl = lerp(1.45, 1, e);
      const ly = bigY + j * s * 1.14;
      ctx.save();
      ctx.globalAlpha *= clamp(e * 3);
      ctx.translate(ax, ly + s); ctx.scale(scl * (1 + sq), scl * (1 - sq)); ctx.translate(-ax, -(ly + s));
      setF(ctx, s, H); ctx.fillStyle = Cc.onPanel; ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
      ctx.fillText(l, ax, ly + s * 0.88);
      ctx.restore();
    });
    ctx.restore();
  }
  if (kf > 0) {
    const s = G.headS;
    ctx.save();
    ctx.globalAlpha *= kf;
    setF(ctx, s, H); ctx.fillStyle = Cc.onPanel; ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
    G.HS.forEach((l, j) => ctx.fillText(l, ax, ar.y + s * 0.88 + j * s * 1.14));
    const lw = wOf(ctx, [G.HS[G.HS.length - 1]], H, s);
    const ul = ease.outExpo(prog(t, T.tHead + 0.3, 0.3));
    ctx.fillStyle = Cc.line;
    const yy = ar.y + G.HS.length * s * 1.14 + s * 0.06;
    ctx.fillRect(center ? ax - (lw * ul) / 2 : ax, yy, lw * ul, Math.max(3, u * 0.007));
    ctx.restore();
  }
  ctx.restore();
}
function drawRows(ctx, G, M, P, Cc, T, t, sh, w, h, u) {
  if (!T.n) return;
  const ar = G.area, rs = G.rs;
  ctx.save();
  ctx.translate(sh.dx, sh.dy);
  G.rows.forEach((g, i) => {
    const x = t - T.R[i];
    if (x < -0.02) return;
    const sl = M.m.slow;
    const e = M.key === 'joushitsu' ? ease.outExpo(prog(x, 0, 0.34 * sl)) : ease.outBack(prog(x, 0, 0.32 * sl), 1 + M.m.over * 0.45);
    const glow = T.glow[i] != null ? Math.exp(-((t - T.glow[i] - 0.1) ** 2) / 0.012) : 0;
    const cardX = ar.x, cardW = ar.w;
    ctx.save();
    // 右から傾いて滑り込み、行き過ぎて戻る。前の行は当たって少し揺れる
    const push = T.R[i + 1] != null ? 0.006 * wob(t - T.R[i + 1] - 0.18, 24, 7) * u : 0;
    ctx.translate((1 - e) * w * 0.95 + push, 0);
    const pv = { x: cardX, y: g.y + g.h };
    ctx.translate(pv.x, pv.y); ctx.transform(1, 0, -0.16 * (1 - e), 1, 0, 0); ctx.scale(1 + 0.03 * glow, 1 + 0.03 * glow); ctx.translate(-pv.x, -pv.y);
    ctx.globalAlpha *= clamp(e * 3);
    // 紙の帯（影つき・上質は角ばって細い罫線）
    const r = M.key === 'joushitsu' ? 0 : M.key === 'genki' ? rs * 0.12 : rs * 0.32;
    ctx.save();
    ctx.shadowColor = 'rgba(20,14,8,0.22)'; ctx.shadowBlur = u * 0.018; ctx.shadowOffsetY = u * 0.007;
    ctx.fillStyle = Cc.card; roundRect(ctx, cardX, g.y, cardW, g.h, r); ctx.fill();
    ctx.restore();
    if (M.key === 'joushitsu') { ctx.strokeStyle = rgba(P.accent, 0.8); ctx.lineWidth = Math.max(1, u * 0.002); ctx.strokeRect(cardX + rs * 0.12, g.y + rs * 0.12, cardW - rs * 0.24, g.h - rs * 0.24); }
    let tx = cardX + rs * 0.36;
    if (G.num) {
      const br = rs * 0.62;
      const bk = ease.outBack(prog(x, 0.12, 0.26), 2.2) * (1 + 0.12 * glow);
      numBadge(ctx, M, tx + br, g.y + g.h / 2, br, g.idx + 1, Cc.badge, Cc.onBadge, bk);
      tx += br * 2 + rs * 0.42;
    }
    let ty = g.y + rs * 0.36;
    if (g.label) {
      const ls = rs * 0.62;
      setF(ctx, ls, M.body); ctx.fillStyle = Cc.sub; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      if (g.inline) { ctx.fillText(g.label, tx, ty + rs * 0.92); tx += g.lw + rs * 0.3; }
      else { ctx.fillText(g.label, tx, ty + ls * 0.9); ty += ls * 1.25; }
    }
    g.lines.forEach((l, j) => {
      richDraw(ctx, l, tx, ty + rs * 0.92 + j * rs * 1.16, rs, M, { k: g.k, u, color: Cc.ink, numColor: Cc.num, face: M.body });
    });
    ctx.restore();
  });
  ctx.restore();
}

export function draw(ctx, t, { w, h, I, M, TL, P, A }) {
  const u = Math.min(w, h);
  const T = times(I, TL);
  if (t >= TL.tClose) {
    const c = camAt(geo(ctx, w, h, A, I, M), A, I, T, M, TL.tClose - 1e-4, u, w, h).cam;
    return drawSheetClosing(ctx, { A, L: { w, h }, P, I, lt: t - TL.tClose, style: 'list', from: camRect(A, c) });
  }
  const G = geo(ctx, w, h, A, I, M);
  const Cc = colors(M, P);
  ctx.fillStyle = t < T.tR + 0.42 ? Cc.top : P.bg; ctx.fillRect(0, 0, w, h);
  const { cam, lift, blur, sq } = camAt(G, A, I, T, M, t, u, w, h);
  const [ax, ay] = hitShake(u, M, t, 0.16, 0.7);
  const [bx, by] = hitShake(u, M, t, T.land);
  ctx.save();
  ctx.translate(ax + bx, ay + by);
  if (t < T.tW) {
    drawFlat(ctx, A, cam, u, { lift, blur, sq });
    drawMarks(ctx, A, G, I, T, M, Cc, cam, t, u);
    const sh = drawPanel(ctx, G, M, P, Cc, t, T, w, h, u);
    drawHead(ctx, G, M, Cc, T, t, sh, w, h, u); drawRows(ctx, G, M, P, Cc, T, t, sh, w, h, u);
  } else {
    // 面は字ごと下へ抜け、チラシは色の地の上で浮いて真っすぐ大きく置かれる。締めの直前に地の色の面が下から覆う
    if (t < T.tW + 0.36 || t >= T.tR) {
      const sh = drawPanel(ctx, G, M, P, Cc, t, T, w, h, u);
      if (t < T.tR) { drawHead(ctx, G, M, Cc, T, t, sh, w, h, u); drawRows(ctx, G, M, P, Cc, T, t, sh, w, h, u); }
    }
    drawFlat(ctx, A, cam, u, { lift, blur, sq });
    drawMarks(ctx, A, G, I, T, M, Cc, cam, t, u);
  }
  ctx.restore();
}
export const _debug = { geo, times, rowsOf };

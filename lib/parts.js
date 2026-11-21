// 3つの型が共通で使う「文字と紙」の部品。型ごとに作らない（書体・数字の組み方・店名の罫線・紙の札・貼る手応え）。
// draw は t だけで絵が決まること。最上位で document に触らない（Node でも import できる）。
import { clamp, lerp, ease, rgba, contrast, textUnits, wrapJa, subOn } from './kit.js';
import { faceFor } from './mood.js';

// ---------- 文字の道具（書体は {fam, wt}） ----------
export function setF(ctx, size, F, ls = 0) {
  ctx.font = `${F.wt} ${Math.max(1, size)}px ${F.fam}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${ls}px`;
}
export function wOf(ctx, lines, F, size = 100, lsEm = 0) {
  setF(ctx, size, F, lsEm * size);
  const w = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  return w;
}
export function fill(ctx, lines, x, y, size, gap, F, align, lsEm = 0) {
  setF(ctx, size, F, lsEm * size);
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  // 字間を空けたとき、中央揃えは最後の字の後ろの空きの分だけずれるので戻す
  const dx = align === 'center' ? (lsEm * size) / 2 : 0;
  lines.forEach((l, i) => ctx.fillText(l, x + dx, y + size * 0.88 + i * size * gap));
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

// ---------- 値段 ----------
export const isPriceRow = (p) => !!p && /[0-9]/.test(p.value) && !p.value.includes('\n') && (/[円¥￥]/.test(p.value) || /いくら|料金|価格|値段|税込/.test(p.label || ''));
export function parsePrice(v) {
  const m = String(v).match(/^([^0-9]*?)([0-9][0-9,.]*)(.*)$/);
  if (!m || textUnits(m[1]) > 3 || textUnits(m[3]) > 8) return null;
  return { pre: m[1].trim(), num: m[2], post: m[3].trim() };
}

// 日付・時刻が主役の行（notice の日時の行）。見出しか、値の形（年・月・日・曜日・時:分・月/日）で見分ける。
// 「2階ホール」「先着30名」「朝7時から」は当たらない
export const isDateRow = (p) => !!p && /[0-9]/.test(p.value) && (/日時|日程|日付|開催日|期間/.test(p.label || '') || /[0-9]+\s*年\s*[0-9]+\s*月|[0-9]+\s*月\s*[0-9]+\s*日|[0-9]{1,2}\s*[:：]\s*[0-9]{2}|[0-9]{1,2}\/[0-9]{1,2}/.test(p.value));
// 数字を大きく・単位を小さく組む行か。値段の行はいつも、日時の行は dates のときだけ（notice）。ほかの行は行全体を同じ大きさで組む
export const richRow = (p, { dates = false } = {}) => isPriceRow(p) || (dates && isDateRow(p));
// ---------- 数字は大きく、単位や曜日は小さく（1行） ----------
// k >= 1 のときは行全体を同じ大きさ・同じ書体で組む（数字も本文の書体。隣の行と高さがそろう）
// 数字の並び（0-9 と , . :）は欧文の数字の書体で size、ほかの字は size×k の雰囲気の書体。字と順番は1つも変えない。
const NUM_RE = /([0-9][0-9,.:]*)/;
export const hasDigit = (s) => /[0-9]/.test(String(s || ''));
export function richRuns(line) {
  return String(line).split(NUM_RE).filter((s) => s !== '').map((s) => ({ s, num: /^[0-9]/.test(s) }));
}
function runFace(M, r, size, k, u, face) { return r.num ? M.num : face || faceFor(M, size * k, u); }
// 1行の幅（px）。数字が無い行は全部 size の見出しの書体
export function richW(ctx, line, M, size, k, u, face) {
  if (!hasDigit(line) || k >= 1) return wOf(ctx, [line], face || faceFor(M, size, u), size);
  let w = 0;
  const runs = richRuns(line);
  runs.forEach((r, i) => {
    const s = r.num ? size : size * k;
    w += wOf(ctx, [r.s], runFace(M, r, size, k, u, face), s);
    if (i < runs.length - 1) w += size * 0.05;
  });
  return w;
}
// base は数字の並びのベースライン。color は字、numColor は数字（無ければ color）
export function richDraw(ctx, line, x, base, size, M, { k = 0.5, u = 1000, color, numColor, align = 'left', face } = {}) {
  const W = richW(ctx, line, M, size, k, u, face);
  let xx = align === 'center' ? x - W / 2 : align === 'right' ? x - W : x;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (!hasDigit(line) || k >= 1) { ctx.fillStyle = color; setF(ctx, size, face || faceFor(M, size, u)); ctx.fillText(line, xx, base); return W; }
  const runs = richRuns(line);
  runs.forEach((r, i) => {
    const s = r.num ? size : size * k;
    const F = runFace(M, r, size, k, u, face);
    setF(ctx, s, F);
    ctx.fillStyle = r.num ? numColor || color : color;
    ctx.fillText(r.s, xx, base - (r.num ? 0 : size * 0.03));
    xx += ctx.measureText(r.s).width + (i < runs.length - 1 ? size * 0.05 : 0);
  });
  return W;
}
// 行の高さ（数字の行は数字の書体の高さで組む）
export const RICH_GAP = 1.12;


// 1つの言葉を行に分ける。改行があればそれに従う。max 字（半角0.5）を超えるときは2行に分ける。
// 切る所の優先: 空白 → 閉じ括弧のあと → 数字の並びの前（「…（土）」と「10:00〜」の境目など）→ 字種の変わり目。開き括弧のあとや行頭に来てはいけない字の前では切らない
const NL = String.fromCharCode(10);
const OPEN = '（(「『【［[〈《';
const HEADNG = '、。，．,.)）」』】］]〉》！？!?ー〜～・:：;；ぁぃぅぇぉっゃゅょァィゥェォッャュョ';
export function splitValue(v, max = 14) {
  const str = String(v ?? '');
  if (str.includes(NL)) return str.split(NL);
  if (textUnits(str) <= max) return [str];
  const ch = [...str];
  const total = textUnits(str);
  let best = -1, bestCost = 1e9;
  for (let i = 1; i < ch.length; i++) {
    const a = ch[i - 1], b = ch[i];
    if (OPEN.includes(a) || HEADNG.includes(b)) continue;
    const dig = (c) => /[0-9]/.test(c);
    let pri = 9;
    if (a === ' ' || a === '　') pri = 0;
    else if ('）)」』】'.includes(a)) pri = 1;
    else if (dig(b) && !dig(a) && !',.:'.includes(a)) pri = 2;
    else if (/[ぁ-ゟ]/.test(a) && !/[ぁ-ゟ]/.test(b)) pri = 3;
    else if (/[一-鿿]/.test(a) !== /[一-鿿]/.test(b)) pri = 5;
    if (dig(a) && dig(b)) continue;
    const left = textUnits(ch.slice(0, i).join(''));
    const bal = Math.abs(left - (total - left)) / total;
    const cost = pri + bal * 12;
    if (cost < bestCost) { bestCost = cost; best = i; }
  }
  if (best < 0) return wrapJa(str, max);
  const out = [ch.slice(0, best).join('').trim(), ch.slice(best).join('').trim()];
  return out.flatMap((l) => (textUnits(l) > 14 ? wrapJa(l, 14) : [l]));
}

// ---------- 店の名前（小さく字間を空け、上下に細い罫線） ----------
export function nameRuleH(lines, size) { return lines.length * size * 1.3 + size * 1.5; }
export function nameRuleW(ctx, lines, M, size, maxW) { return Math.min(maxW, wOf(ctx, lines, M.body, size, 0.22) + size * 1.6); }
export function drawNameRule(ctx, lines, x, y, size, M, color, align, maxW, u) {
  const tw = nameRuleW(ctx, lines, M, size, maxW);
  const rx = align === 'center' ? x - tw / 2 : x;
  const lineW = Math.max(1, u * 0.0018);
  ctx.fillStyle = color;
  ctx.fillRect(rx, y, tw, lineW);
  fill(ctx, lines, align === 'center' ? x : x + size * 0.8, y + size * 0.62, size, 1.3, M.body, align, 0.22);
  ctx.fillRect(rx, y + lines.length * size * 1.3 + size * 1.2, tw, lineW);
  return nameRuleH(lines, size);
}

// ---------- 紙の札 ----------
// 札の色: 元気は accent の札に白い字。やさしい・上質は地の色の紙に accent の数字
export function paperColors(M, P) {
  if (M.key === 'genki') return { paper: P.accent, ink: P.onAccent, sub: subOn(P.accent, P.onAccent, 0.82), num: P.onAccent, edge: shade(P.accent, -0.3) };
  const num = contrast(P.accent, P.bg) >= 3 ? P.accent : P.ink;
  return { paper: P.bg, ink: P.ink, sub: subOn(P.bg, P.ink, 0.7), num, edge: shade(P.bg, -0.22) };
}
export function shade(hex, k) {
  const m = String(hex).replace('#', '');
  const v = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) || 0);
  const o = v.map((c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
  return `rgb(${o.join(',')})`;
}
// 札の形（雰囲気で変わる）: やさしい=丸い角、元気=小さい角、上質=角ばって内側に細い罫線
export function paperShape(M) {
  if (!M) return { r: 0.06, rule: false };
  if (M.key === 'genki') return { r: 0.05, rule: false };
  if (M.key === 'joushitsu') return { r: 0.0, rule: true };
  return { r: 0.12, rule: false };
}
// 貼る手応え: 少し大きい所から落ちて、沈んで戻る。影は離れた所から寄ってくる。角が1か所だけ少し浮いたまま残る
export function pasteState(t, at, M) {
  const x = t - at;
  if (x < 0) return null;
  const sl = M.m.slow;
  const drop = ease.outCubic(clamp(x / (0.16 * sl)));
  const sink = x > 0.16 * sl ? Math.sin(Math.PI * clamp((x - 0.16 * sl) / (0.2 * sl))) : 0;
  return {
    a: clamp(x / 0.06),
    s: 1 + 0.14 * (1 - drop) - 0.035 * sink * (0.5 + M.m.over * 0.3),
    lift: 1 - drop,
    corner: lerp(0.32, 0.1, ease.outCubic(clamp(x / (0.5 * sl)))),
    rot: (1 - drop) * 0.12,
  };
}
// 紙1枚（右上の角を折り返した形）。g={x,y,w,h,rot}、st={a,s,lift,corner,rot}
export function drawPaper(ctx, u, g, col, st, contentFn, cornerSide = 1, shape = { r: 0.06, rule: false }) {
  const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
  ctx.save();
  ctx.globalAlpha *= st.a;
  const so = u * (0.004 + 0.03 * st.lift);
  ctx.save();
  ctx.translate(cx + so * 0.5, cy + so); ctx.rotate(g.rot + st.rot * cornerSide); ctx.scale(st.s, st.s);
  ctx.fillStyle = `rgba(20,14,8,${0.16 + 0.08 * (1 - st.lift)})`;
  rr(ctx, -g.w / 2, -g.h / 2, g.w, g.h, Math.min(g.w, g.h) * shape.r); ctx.fill();
  ctx.restore();
  ctx.translate(cx, cy); ctx.rotate(g.rot + st.rot * cornerSide); ctx.scale(st.s, st.s); ctx.translate(-cx, -cy);
  const c = g.h * st.corner, x1 = g.x + g.w, r = Math.min(g.w, g.h) * shape.r;
  ctx.fillStyle = col.paper;
  ctx.beginPath();
  ctx.moveTo(g.x + r, g.y); ctx.lineTo(x1 - c, g.y); ctx.lineTo(x1, g.y + c);
  ctx.lineTo(x1, g.y + g.h - r); ctx.arcTo(x1, g.y + g.h, x1 - r, g.y + g.h, r);
  ctx.lineTo(g.x + r, g.y + g.h); ctx.arcTo(g.x, g.y + g.h, g.x, g.y + g.h - r, r);
  ctx.lineTo(g.x, g.y + r); ctx.arcTo(g.x, g.y, g.x + r, g.y, r);
  ctx.closePath(); ctx.fill();
  if (shape.rule) {
    const d = Math.min(g.w, g.h) * 0.06;
    ctx.strokeStyle = rgba(col.num, 0.7); ctx.lineWidth = Math.max(1, u * 0.0018);
    ctx.strokeRect(g.x + d, g.y + d, g.w - 2 * d, g.h - 2 * d);
  }
  contentFn();
  ctx.fillStyle = 'rgba(20,14,8,0.18)';
  ctx.beginPath(); ctx.moveTo(x1 - c, g.y); ctx.lineTo(x1, g.y + c); ctx.lineTo(x1 - c * 0.9, g.y + c * 1.15); ctx.closePath(); ctx.fill();
  ctx.fillStyle = col.paper === '#FFFFFF' ? '#EDE7DD' : '#FFFFFF';
  ctx.globalAlpha *= 0.92;
  ctx.beginPath(); ctx.moveTo(x1 - c, g.y); ctx.lineTo(x1, g.y + c); ctx.lineTo(x1 - c * 0.92, g.y + c * 0.92); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- 札の中身（見出し＋中身）。値段・日時・時間は数字を大きく ----------
// 返す: { w, h, draw(x, y, col, align) }。maxW×maxH に収まる一番大きい組み（中身は big を超えない）
// rich: 数字を大きく・単位を小さく組むか（既定は値段の行だけ。notice の日時の行は呼ぶ側が richRow で渡す）
export function tagBlock(ctx, M, p, maxW, maxH, big, u, { labMax = 0.05, rich } = {}) {
  const price = isPriceRow(p);
  const isRich = rich == null ? price : rich;
  const k = !isRich ? 1 : price ? 0.38 : 0.64;
  const units = textUnits(p.value);
  const lines = price ? [p.value] : splitValue(p.value, units > 8 ? Math.ceil(units * 0.55) : 14);
  let labS = p.label ? Math.min(maxH * 0.2, maxW * 0.16, u * labMax) : 0;
  const room = maxH - labS * 1.35;
  const ratio = (s) => Math.max(...lines.map((l) => richW(ctx, l, M, s, k, u))) / s;
  let s = Math.min(big, room / (lines.length * RICH_GAP), maxW / ratio(100));
  s = Math.min(s, maxW / ratio(s)); // 書体が小さい字用に替わったときの幅で取り直す
  // 見出しは中身より大きくしない
  if (labS > s * 0.6) labS = s * 0.6;
  const vw = Math.max(...lines.map((l) => richW(ctx, l, M, s, k, u)));
  const lw = p.label ? wOf(ctx, [p.label], M.body, labS, 0.12) : 0;
  const w = Math.max(vw, lw), h = (p.label ? labS * 1.35 : 0) + lines.length * s * RICH_GAP;
  return {
    w, h, s, labS, lines,
    draw(x, y, col, align = 'left') {
      const ax = align === 'center' ? x + w / 2 : x;
      let yy = y;
      if (p.label) { ctx.fillStyle = col.sub; fill(ctx, [p.label], ax, yy, labS, 1.2, M.body, align, 0.12); yy += labS * 1.35; }
      lines.forEach((l, i) => richDraw(ctx, l, ax, yy + s * 0.9 + i * s * RICH_GAP, s, M, { k, u, color: col.ink, numColor: col.num, align }));
    },
  };
}

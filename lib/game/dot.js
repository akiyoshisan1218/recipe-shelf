// game 型（レトロRPGの画面）だけが使う部品。最上位で document・FontFace に触らない（Node でも import できる）。
// ドットの書体の読み込み／ドットの字／二重線のウィンドウ／ドットの図形（▶ ▼ ★ カーソル）／モザイク（色数を絞った粗い絵）
// 書体は DotGothic16（SIL OFL 1.1、lib/fonts/OFL-dotgothic16.txt）。lib/fonts.js の一覧には足さず、ここで別に読む
// （一覧は Promise.all なので、ここが失敗しても他の型の書き出しを巻き込まない）。
import { clamp, rng, hexRgb, contrast, textUnits, wrapJa } from '../kit.js';
import { makeCanvas, camTransform } from '../photo.js';

export const DOT = '"RS-Dot", "Noto Sans JP", monospace';

let loading = null;
export function loadDot() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
  if (loading) return loading;
  loading = (async () => {
    const f = new FontFace('RS-Dot', `url(${new URL('../fonts/DotGothic16-Regular.woff2', import.meta.url).href}) format("woff2")`, { weight: '400' });
    await f.load();
    document.fonts.add(f);
    const ok = document.fonts.check('400 48px "RS-Dot"', 'あ漢1');
    if (!ok) console.error('game: ドットの書体（RS-Dot）が使えない。代わりの書体で描かれる');
    return ok;
  })().catch((e) => { console.error('game: ドットの書体を読めない: ' + e.message); return false; });
  return loading;
}

// ---------- 色 ----------
export const NAVY = '#0b1048';      // ウィンドウの地
export const SCREEN = '#05061a';    // 画面の地（濃紺〜黒）
export function mixHex(a, b, k) {
  const A = hexRgb(a), B = hexRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
// 濃紺の上で光って見える差し色（accent を明るくして、濃紺との差が 4.5:1 に届くまで）
export function hiOf(accent) {
  let c = accent || '#E8452C';
  for (let k = 0; k <= 1.0001 && contrast(c, NAVY) < 4.5; k += 0.08) c = mixHex(accent, '#FFFFFF', k);
  return c;
}

// ---------- ドットの字 ----------
// 字の大きさは 16 の整数倍（幅1080のとき）。ドットの書体は 16 ドットの格子なので、半端な大きさだとにじむ
export const q16 = (u) => (16 * u) / 1080;
export function qSize(s, u, min = 2) {
  const q = q16(u);
  // 大きい字（64px以上・ドット1つ4px以上）は8刻みも使う（にじみが目立たない）
  if (s >= q * 4) return Math.floor(s / (q / 2) + 1e-6) * (q / 2);
  const k = Math.floor(s / q + 1e-6);
  return k >= min ? k * q : Math.max(q, Math.floor((s / q) * 2) / 2 * q);
}
// 幅は字数で決まる（全角1字＝1em、半角＝0.5em の等幅）。Node でも同じ値になる
export const dotW = (s, size) => textUnits(s) * size;
// 字を描く。影はドット1つ分だけ右下に、同じ色を暗くした色で（縁取りはしない）
export function dotText(ctx, s, x, y, size, color, { align = 'left', shadow = true } = {}) {
  if (!s) return;
  ctx.font = `400 ${size}px ${DOT}`;
  ctx.textBaseline = 'top'; ctx.textAlign = align;
  const d = Math.max(1, Math.round(size / 16));
  if (shadow) { ctx.fillStyle = mixHex(color, '#000000', 0.78); ctx.fillText(s, Math.round(x) + d, Math.round(y) + d); }
  ctx.fillStyle = color; ctx.fillText(s, Math.round(x), Math.round(y));
}
// 文字の束を maxW×maxH に一番大きく組む。候補は 14字で折った組み（基本）と、2行に分けた組み。
// 2行に分けるのは、字の種類が変わる所（オトアソブ｜食堂、味噌｜バターコーン）か空白だけ。カタカナの語・漢字の語・英数字の途中、
// 数字と単位の間（3｜時間）、行頭に来てはいけない字の前では切らない。どちらの行も2字以上。大きさは 16 の整数倍に落とす
const NO_HEAD_G = '、。，．,.)）」』】！？!?ー〜～・:：;；ぁぃぅぇぉっゃゅょァィゥェォッャュョ';
function twoLines(s) {
  const cs = [...s], out = [];
  for (let i = 2; i <= cs.length - 2; i++) {
    const a = cs[i - 1], b = cs[i];
    if (a === ' ' || a === '　') { out.push([cs.slice(0, i - 1).join(''), cs.slice(i).join('')]); continue; }
    if (b === ' ' || b === '　') continue;
    if (kindOf(a) === kindOf(b) || /[0-9０-９]/.test(a) || NO_HEAD_G.includes(b)) continue;
    out.push([cs.slice(0, i).join(''), cs.slice(i).join('')]);
  }
  return out.filter((l) => l.every((x) => [...x].length >= 2));
}
export function fitDot(text, maxW, maxH, maxSize, u, gap = 1.3) {
  const s = String(text || '');
  const cands = [wrapJa(s, 14)];
  if (!s.includes('\n') && textUnits(s) <= 28) cands.push(...twoLines(s));
  let best = null;
  for (const lines of cands) {
    const wu = Math.max(1, ...lines.map((l) => textUnits(l)));
    const raw = Math.min(maxSize, maxW / wu, maxH / (lines.length * gap));
    const size = qSize(raw, u);
    if (!best || size > best.size * 1.04 || (size === best.size && lines.length === best.lines.length && wu < best.wu)) best = { lines, size, gap, wu };
  }
  return best;
}
// 1字ずつ出す: lines のうち先頭から k 字（改行は数えない）
export function typedLines(lines, k) {
  const out = [];
  let left = Math.max(0, Math.floor(k));
  for (const l of lines) { const cs = [...l]; out.push(cs.slice(0, left).join('')); left = Math.max(0, left - cs.length); }
  return out;
}
const kindOf = (ch) => (/[ぁ-ゟ]/.test(ch || '') ? 'h' : /[゠-ヿー]/.test(ch || '') ? 'k' : /[A-Za-z0-9０-９Ａ-Ｚａ-ｚ,.]/.test(ch || '') ? 'a' : /[一-鿿々〇]/.test(ch || '') ? 'c' : 'o:' + ch);
export const charCount = (s) => [...String(s || '').replace(/\n/g, '')].length;

// ---------- 二重線のウィンドウ ----------
// 角は丸いが階段（ドット）で落とす。外から: 黒の縁／太い白／地の隙間／細い白／地
function stepRect(ctx, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  c = Math.min(c, w / 3, h / 3);
  ctx.fillRect(x + c, y, w - 2 * c, h);
  ctx.fillRect(x, y + c, w, h - 2 * c);
  ctx.fillRect(x + c / 2, y + c / 2, w - c, h - c);
}
export function win(ctx, x, y, w, h, px, { fill = NAVY, line = '#FFFFFF', inner = true } = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const p = Math.max(2, Math.round(px)), hp = Math.max(1, Math.round(p / 2));
  ctx.fillStyle = '#000000'; stepRect(ctx, x - hp, y - hp, w + 2 * hp, h + 2 * hp, p * 2.5);
  ctx.fillStyle = line; stepRect(ctx, x, y, w, h, p * 2);
  ctx.fillStyle = fill; stepRect(ctx, x + p, y + p, w - 2 * p, h - 2 * p, p * 1.5);
  if (inner) {
    ctx.fillStyle = line; stepRect(ctx, x + p + hp, y + p + hp, w - 2 * (p + hp), h - 2 * (p + hp), p);
    ctx.fillStyle = fill; stepRect(ctx, x + 2 * p, y + 2 * p, w - 4 * p, h - 4 * p, p * 0.5);
  }
  return { x: x + 2 * p, y: y + 2 * p, w: w - 4 * p, h: h - 4 * p };
}

// ---------- ドットの図形 ----------
const SPR = {
  // ▶ 右向き（選んだ行・選択肢の印）
  arrow: ['k.....', 'kak...', 'kaak..', 'kaaak.', 'kaaaak', 'kaaak.', 'kaak..', 'kak...', 'k.....'],
  // ▼ 次へ送る印
  down: ['kkkkkkkkk', 'kaaaaaaak', '.kaaaaak.', '..kaaak..', '...kak...', '....k....'],
  // カーソル（写真の上で見せ場を指す。左上を指す矢印）
  cursor: ['k.......', 'kk......', 'kak.....', 'kaak....', 'kaaak...', 'kaaaak..', 'kaaaaak.', 'kaaaaaak', 'kaaakkkk', 'kakak...', 'kk.kak..', 'k...kak.', '....kak.', '.....k..'],
  // ★ 光（意味を持たない飾り）
  star: ['...a...', '...a...', '..aaa..', 'aaaaaaa', '..aaa..', '.aa.aa.', '.a...a.'],
  // ！ の合図（ドットで描く。書体の「！」とは別）
  bang: ['.kkkkkkkk.', 'kwwwwwwwwk', 'kwwwaawwwk', 'kwwwaawwwk', 'kwwwaawwwk', 'kwwwaawwwk', 'kwwwwwwwwk', 'kwwwaawwwk', 'kwwwwwwwwk', '.kkkkkkkk.', '..kwk.....', '..kk......'],
};
export function sprite(ctx, name, x, y, p, a, k = '#000000') {
  const rows = SPR[name];
  x = Math.round(x); y = Math.round(y); p = Math.max(1, Math.round(p));
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    if (ch === '.') return;
    ctx.fillStyle = ch === 'a' ? a : ch === 'w' ? '#FFFFFF' : k;
    ctx.fillRect(x + i * p, y + j * p, p, p);
  }));
  return { w: rows[0].length * p, h: rows.length * p };
}
export const spriteSize = (name, p) => ({ w: SPR[name][0].length * Math.round(p), h: SPR[name].length * Math.round(p) });

// ---------- モザイク（色数を絞った粗い絵） ----------
// 画像を n 枡の幅に縮め、1色あたり levels 段に絞る。一度作ったら覚えておく（毎コマ作らない）
const mos = new WeakMap();
export function mosaic(A, n, levels) {
  let m = mos.get(A);
  if (!m) { m = new Map(); mos.set(A, m); }
  n = Math.max(2, Math.round(n));
  const key = n + ':' + levels;
  if (m.has(key)) return m.get(key);
  const nh = Math.max(2, Math.round((n * A.ih) / A.iw));
  const c = makeCanvas(n, nh), x = c.getContext('2d');
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  // 縮める元は粗い画像の方が平均がきれい（細かい模様が1枡に残らない）
  x.drawImage(n < A.soft.width ? A.soft : A.img, 0, 0, n, nh);
  try {
    const d = x.getImageData(0, 0, n, nh), q = 255 / (levels - 1);
    for (let i = 0; i < d.data.length; i += 4) for (let ch = 0; ch < 3; ch++) d.data[i + ch] = Math.round(Math.round(d.data[i + ch] / q) * q);
    x.putImageData(d, 0, 0);
  } catch (e) { /* 読めない画像は絞らずに使う */ }
  m.set(key, c);
  return c;
}
// カメラで写真を描く。cell>0 なら画面で cell px の枡のモザイク
export function drawPhoto(ctx, A, box, cam, cell = 0, levels = 6, fill = SCREEN) {
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
  ctx.fillStyle = fill; ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.save(); camTransform(ctx, A, cam);
  if (cell > 0) {
    const n = (A.iw * cam.s) / cell;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mosaic(A, n, levels), 0, 0, A.iw, A.ih);
  } else {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(A.img, 0, 0, A.iw, A.ih);
  }
  ctx.restore();
  ctx.restore();
}
// 枡が乱数の順に現れる（開く）／黒で埋まる（閉じる）。k=0〜1。box を cell px の枡で割る
export function blocks(ctx, box, cell, k, seed, color = '#000000', cover = true) {
  const nx = Math.ceil(box.w / cell), ny = Math.ceil(box.h / cell);
  const r = rng(seed);
  ctx.fillStyle = color;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const at = r();
    // cover=true: まだ現れていない枡を黒で隠す（k が増えると減る）。false: 黒で埋まっていく
    if (cover ? at >= k : at < k) ctx.fillRect(Math.floor(box.x + i * cell), Math.floor(box.y + j * cell), Math.ceil(cell) + 1, Math.ceil(cell) + 1);
  }
}
export const step12 = (t) => Math.floor(t * 12 + 1e-6) / 12; // 動きは1秒12段で（ドットの手ざわり）
export const blink = (t, period = 0.5) => Math.floor(t / (period / 2) + 1e-6) % 2 === 0;
export { clamp };

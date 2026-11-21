// 型が共通で使う部品。draw は t だけで絵が決まること（前のコマを覚えない・Math.random を使わない）。

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const prog = (t, start, len) => clamp((t - start) / len);

export const ease = {
  outExpo: (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k)),
  inExpo: (k) => (k <= 0 ? 0 : 2 ** (10 * k - 10)),
  outBack: (k, s = 1.7) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2,
  outCubic: (k) => 1 - (1 - k) ** 3,
  inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
};

// 同じ seed なら同じ列を返す
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
export const font = (ctx, size, weight = 900, fam = FONT) => { ctx.font = `${weight} ${size}px ${fam || FONT}`; };

// 絵文字は描かない（端末で見た目が変わる）。取り除いた文字列を返す
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}️‍⃣]/gu;
export const hasEmoji = (s) => { EMOJI.lastIndex = 0; return EMOJI.test(String(s ?? '')); };
export function stripEmoji(s) {
  return String(s ?? '').replace(EMOJI, '').split('\n').map((l) => l.replace(/[ 　]{2,}/g, ' ').trim()).filter((l, i, a) => l || a.length === 1).join('\n');
}

// 行頭に来てはいけない字
const NO_HEAD = '、。，．,.)）」』】！？!?ー〜～・:：;；ぁぃぅぇぉっゃゅょァィゥェォッャュョ';
// 文字数の数え方: 半角は0.5字
const cw = (ch) => (/[ -~｡-ﾟ]/.test(ch) ? 0.5 : 1);
export const textUnits = (s) => [...String(s ?? '')].reduce((a, c) => a + cw(c), 0);
const asciiWord = (w) => /^[\x21-\x7E]+$/.test(w || '');

// 日本語の折り返し（max は字数。半角は0.5字）。改行→空白の順で切り、それでも長い所は字種の切れ目で切る。
// keepAscii のときは英語の語の並びを途中で切らない（1行が長くなる分は字を小さくして収める）
export function wrapJa(text, max = 14, { keepAscii = true } = {}) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    const words = para.split(/[ 　]+/).filter(Boolean);
    let line = '', lastWord = '';
    const push = () => { if (line) out.push(line); line = ''; lastWord = ''; };
    for (const wd of words) {
      const cand = line ? line + ' ' + wd : wd;
      if (textUnits(cand) <= max || (keepAscii && line && asciiWord(lastWord) && asciiWord(wd))) { line = cand; lastWord = wd; continue; }
      push();
      let rest = [...wd];
      if (keepAscii && asciiWord(wd)) { line = wd; lastWord = wd; continue; }
      while (textUnits(rest.join('')) > max) {
        let n = 0, u = 0;
        while (n < rest.length && u + cw(rest[n]) <= max) { u += cw(rest[n]); n++; }
        const lim = n;
        // 英数字の並びの途中では切らない（手前の切れ目まで戻す）
        const an = (ch) => /[A-Za-z0-9]/.test(ch || '');
        let back = n;
        while (back > 1 && an(rest[back]) && an(rest[back - 1])) back--;
        if (back < n && back > lim / 2) n = back;
        else if (back === n) {
          // ひらがな（助詞など）の後で字種が変わる所 → 字種が変わる所、の順で探す
          const hira = (ch) => /[ぁ-ゟ]/.test(ch || '');
          const kind = (ch) => (hira(ch) ? 1 : /[゠-ヿ]/.test(ch || '') ? 2 : /[A-Za-z0-9]/.test(ch || '') ? 3 : /[一-鿿々〇]/.test(ch || '') ? 4 : 5);
          let hit = 0;
          for (let m = n; m > lim / 2 && !hit; m--) if (hira(rest[m - 1]) && !hira(rest[m]) && !NO_HEAD.includes(rest[m])) hit = m;
          for (let m = n; m > lim / 2 && !hit; m--) if (kind(rest[m - 1]) !== kind(rest[m]) && !NO_HEAD.includes(rest[m])) hit = m;
          if (hit) n = hit;
        }
        while (n < rest.length && NO_HEAD.includes(rest[n]) && n < lim + 2) n++;
        out.push(rest.slice(0, n).join(''));
        rest = rest.slice(n);
      }
      line = rest.join(''); lastWord = line;
    }
    push();
  }
  return out.length ? out : [''];
}

// 行の束が maxW×maxH に収まる文字サイズ（maxSize を超えない）
export function fitSize(ctx, lines, maxW, maxH, maxSize, weight = 900, gap = 1.22, fam) {
  font(ctx, 100, weight, fam);
  const wMax = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
  return Math.max(4, Math.min(maxSize, (100 * maxW) / wMax, maxH / (lines.length * gap)));
}

// 折り返しと大きさを決める。英語の語の並びは1行を優先し、字が小さくなりすぎるときだけ語の間で折る
export function fitWrap(ctx, text, maxW, maxH, maxSize, weight = 900, gap = 1.2, max = 14, fam) {
  const a = wrapJa(text, max, { keepAscii: true });
  const sa = fitSize(ctx, a, maxW, maxH, maxSize, weight, gap, fam);
  if (sa >= maxSize * 0.55) return { lines: a, size: sa };
  const b = wrapJa(text, max, { keepAscii: false });
  const sb = fitSize(ctx, b, maxW, maxH, maxSize, weight, gap, fam);
  return sb > sa * 1.05 ? { lines: b, size: sb } : { lines: a, size: sa };
}

// 一番大きく組める折り返しを選ぶ（14字・半分・3分の1で試す）。改行が入っていればそれに従う
export function bestWrap(ctx, text, maxW, maxH, maxSize, weight = 900, gap = 1.2, max = 14, fam) {
  const s = String(text ?? '');
  const n = textUnits(s);
  const tries = s.includes('\n') ? [max] : [max, Math.ceil(n / 2), Math.ceil(n / 3)].filter((m) => m >= 3);
  let best = null;
  for (const m of tries) {
    const r = fitWrap(ctx, s, maxW, maxH, maxSize, weight, gap, Math.min(m, max), fam);
    if (!best || r.size > best.size * 1.04) best = r;
  }
  return best;
}

// 行を描く（縁取り・影は付けない）
export function drawLines(ctx, ls, x, y, size, gap, align = 'left', weight = 900, fam) {
  font(ctx, size, weight, fam);
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ls.forEach((l, i) => ctx.fillText(l, x, y + size * 0.88 + i * size * gap));
}

// どんな地の上でも見える線: 濃い色の太線の上に白の線を重ねる（二重線）
export function strokeDouble(ctx, path, lw, dark) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = dark; ctx.lineWidth = lw * 2.4; path(); ctx.stroke();
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw; path(); ctx.stroke();
}

// 色
export function hexRgb(hex) {
  const m = String(hex || '#000').replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
}
export function luminance(hex) {
  const c = hexRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
// 地の色に載せて読める文字色。want が 4.5:1 を超えればそれ、だめなら白か濃色
export function inkOn(bg, want) {
  if (want && contrast(want, bg) >= 4.5) return want;
  return contrast('#FFFFFF', bg) >= contrast('#111111', bg) ? '#FFFFFF' : '#111111';
}
export function rgba(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- 色面の上の字の色（3つの型・3つの雰囲気すべてがここで決める） ----------
// 色面 bg に載せる字は、白か ink のうち明暗の差（コントラスト比）が大きい方。
// 小さい字ほど厳しく見る: 大きい字は 3:1、小さい字は 4.5:1 を目安にし、届かないときは薄めない（不透明のまま）。
export const SMALL_TEXT = 0.045; // u に対してこれ未満の字は「小さい字」
export function textOn(bg, ink) {
  const cands = ['#FFFFFF', ink || '#111111'];
  return contrast(cands[0], bg) >= contrast(cands[1], bg) ? cands[0] : cands[1];
}
// 字を薄めて使うとき（見出しや店の名前）の色。薄めたあとの差が need を下回るなら薄めない
export function subOn(bg, color, alpha, small = true) {
  const need = small ? 4.5 : 3;
  const [r, g, b] = hexRgb(color), [R, G, B] = hexRgb(bg);
  for (let a = alpha; a < 1; a += 0.04) {
    const mix = '#' + [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    if (contrast(mix, bg) >= need) return rgba(color, a);
  }
  return rgba(color, 1);
}

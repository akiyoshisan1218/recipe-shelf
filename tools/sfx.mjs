// 型の打点（types/*.js の cues()）に、コードで合成した効果音を置いて WAV にする。曲は tools/render.mjs の --bgm で別に敷く。
// 耳障りな高い純音は使わない。紙・布・木の手ざわりは帯域を絞った雑音で、胴鳴りは低い正弦の減衰で作る。乱数は固定の種。
//   thud   激突: 低い胴鳴り＋紙の乾いた音          thudS 軽い当たり
//   whoosh 回る・入る: やわらかい風                swish 滑り込む: 紙と布がこすれる短い音
//   cloth  カットの切り替え: 短い布の擦れ          paste 札を貼る: 紙を手で押さえる音
//   tap    文字が入る: 小さな木の当たり             tick  値段の数字が回る: 小さな歯車（ごく短い）
//   stamp  数字が止まる1打                          pop   行が落ちる（notice・shop の締め以外）／click ピントの枠（notice）
//   roll   シャッターの金属の巻き上がり（板が1枚ずつ当たるカタカタ＋低いうなり。だんだん速く）
//   clang  上がり切った棒が箱に当たる（低い金属の胴鳴り。1kHz より上に純音を置かない）
//   rope   札の紐が張る（低い「トン」＋紐のきしみ）    snap  ピントの枠が閉じる小さな音（低め・ごく短い）
//   page   紙がめくれる（帯域が上がる紙の擦れ）        sheet 板の紙が滑り込む         flop  紙が机に置かれる
import { writeFileSync } from 'node:fs';

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s / 4294967296) * 2 - 1; }; }

// RBJ の帯域通過（帯域の中心 f・鋭さ Q）
function bandpass(x, f, Q, sr) {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * Q), c = Math.cos(w);
  const a0 = 1 + al, b0 = al / a0, b2 = -al / a0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
function lowpass(x, f, sr) { const a = 1 - Math.exp((-2 * Math.PI * f) / sr); const y = new Float32Array(x.length); let p = 0; for (let i = 0; i < x.length; i++) { p += a * (x[i] - p); y[i] = p; } return y; }
const noise = (n, r) => Float32Array.from({ length: n }, () => r());
const env = (tt, att, dec) => Math.min(1, tt / att) * Math.exp(-tt * dec);
function body(n, sr, f0, f1, fall, dec, amp) {
  const o = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const tt = i / sr; const f = f1 + (f0 - f1) * Math.exp(-tt * fall); ph += (2 * Math.PI * f) / sr; o[i] = Math.sin(ph) * env(tt, 0.002, dec) * amp; }
  return o;
}
function grain(n, sr, r, f, Q, att, dec, amp) {
  const b = bandpass(noise(n, r), f, Q, sr);
  for (let i = 0; i < n; i++) b[i] *= env(i / sr, att, dec) * amp;
  return b;
}
const mix = (...xs) => { const n = Math.max(...xs.map((x) => x.length)); const o = new Float32Array(n); for (const x of xs) for (let i = 0; i < x.length; i++) o[i] += x[i]; return o; };

const LEN = { roll: 1.3, clang: 0.7, rope: 0.32, snap: 0.07, page: 0.34, sheet: 0.24, flop: 0.32, thud: 0.45, thudS: 0.3, whoosh: 0.42, swish: 0.26, cloth: 0.12, paste: 0.22, tap: 0.09, tick: 0.02, stamp: 0.3, pop: 0.12, click: 0.04 };
// game 型（レトロRPGの画面）の音: 昔のゲーム機の矩形波・三角波の短い音。倍音は 3.5kHz で打ち切って丸め、基音は 1kHz 未満に置く
//   blip 文字送り（ごく短い）  dtick 数字が1桁決まる  bang 「！」の合図  open ウィンドウが開く  mosaic モザイクが1段ほどける
//   reveal 実写になる（上がる分散和音）  cursor カーソルが動く  decide 決定  get 要点が入る（自作の4音。既存のゲーム曲の旋律は使わない）
//   wipe 締めへ切り替わる（下がる音）  boot 画面が開く（低い音）
Object.assign(LEN, { blip: 0.03, dtick: 0.025, bang: 0.2, open: 0.09, mosaic: 0.07, reveal: 0.5, cursor: 0.08, decide: 0.22, get: 0.75, wipe: 0.34, boot: 0.3 });
// 帯域を絞った矩形波（sq）・三角波（tri）の音符の並び。notes: [開始秒, 長さ, 周波数, 減衰, 大きさ]
function chip(n, sr, wave, notes, amp) {
  const o = new Float32Array(n);
  for (const [t0, d, f, dec = 8, a = 1] of notes) {
    const hs = [];
    for (let k = 1; k * f < 3500; k += 2) hs.push([k, wave === 'sq' ? 1 / k : (((k - 1) / 2) % 2 ? -1 : 1) / (k * k)]);
    const i0 = Math.round(t0 * sr), len = Math.round(d * sr);
    for (let i = 0; i < len && i0 + i < n; i++) {
      const tt = i / sr;
      let v = 0;
      for (const [k, g] of hs) v += g * Math.sin(2 * Math.PI * f * k * tt);
      o[i0 + i] += v * Math.min(1, tt / 0.003) * Math.min(1, (d - tt) / 0.006) * Math.exp(-tt * dec) * a * amp;
    }
  }
  return o;
}
function chipSweep(n, sr, f0, f1, amp) {
  const o = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n, f = f0 * (f1 / f0) ** k;
    ph += (2 * Math.PI * f) / sr;
    let v = 0; for (let h = 1; h * f < 3000; h += 2) v += Math.sin(ph * h) / h;
    o[i] = v * amp * Math.min(1, i / (0.004 * sr)) * (1 - k) ** 1.2;
  }
  return o;
}
// product の決め技（lib/acts/）の音: reveal 幕が引かれる布の擦れ（低め・0.7秒）／press 判子がドン（低い胴＋紙を叩く音）
Object.assign(LEN, { reveal: 0.75, press: 0.4 });

function voice(kind, sr, seed) {
  const n = Math.round((LEN[kind] || 0.1) * sr);
  const r = rng(seed);
  switch (kind) {
    case 'thud': // 低い胴鳴り（板の胴）＋紙の乾いた音
      return mix(body(n, sr, 95, 52, 16, 9, 0.95), body(n, sr, 180, 150, 30, 22, 0.25), grain(n, sr, r, 2600, 1.2, 0.001, 70, 1.5), grain(n, sr, r, 900, 0.8, 0.001, 40, 0.6));
    case 'thudS':
      return mix(body(n, sr, 130, 75, 18, 14, 0.5), grain(n, sr, r, 2200, 1.3, 0.001, 80, 0.45));
    case 'whoosh': { // やわらかい風: 帯域が上がって下がる
      const x = noise(n, r), o = new Float32Array(n);
      for (let s = 0; s < 3; s++) {
        const b = bandpass(x, 350 + s * 380, 1.4, sr);
        for (let i = 0; i < n; i++) { const k = i / n; o[i] += b[i] * Math.sin(Math.PI * k) ** 2 * (s === 1 ? 0.9 : 0.5) * (1 - Math.abs(k - (0.35 + s * 0.15)) * 0.8); }
      }
      return o.map((v) => v * 0.55);
    }
    case 'swish': { // 紙と布がこすれて滑る
      const b = lowpass(bandpass(noise(n, r), 1100, 0.9, sr), 4000, sr);
      const am = lowpass(noise(n, rng(seed + 9)).map((v) => Math.abs(v)), 60, sr);
      return b.map((v, i) => v * Math.sin(Math.PI * (i / n)) ** 1.5 * (0.5 + am[i] * 2.5) * 0.5);
    }
    case 'cloth': { // 短い布の擦れ（ざらつきのある短い雑音）
      const b = lowpass(bandpass(noise(n, r), 1300, 0.8, sr), 4000, sr);
      const am = lowpass(noise(n, rng(seed + 3)).map((v) => Math.abs(v)), 120, sr);
      return b.map((v, i) => v * env(i / sr, 0.008, 28) * (0.4 + am[i] * 3) * 0.75);
    }
    case 'paste': // 紙を手で押さえる: 低めの「ペタ」＋ごく小さな胴
      return mix(grain(n, sr, r, 700, 0.7, 0.002, 45, 1.3), grain(n, sr, r, 2000, 1.0, 0.001, 90, 0.4), body(n, sr, 140, 100, 25, 30, 0.08));
    case 'tap':
      return mix(grain(n, sr, r, 900, 1.6, 0.001, 70, 0.8), body(n, sr, 220, 180, 30, 45, 0.06));
    case 'tick': // 小さな歯車: ごく短く、純音にしない
      return grain(n, sr, r, 2000, 2.5, 0.0005, 300, 0.32);
    case 'stamp':
      return mix(body(n, sr, 160, 90, 20, 16, 0.35), grain(n, sr, r, 1200, 1.0, 0.001, 55, 0.9));
    case 'pop':
      return mix(grain(n, sr, r, 650, 1.8, 0.001, 50, 0.7), body(n, sr, 300, 220, 40, 38, 0.08));
    case 'click':
      return grain(n, sr, r, 1100, 2.0, 0.0005, 160, 0.35);
    case 'roll': { // 板が1枚ずつ当たるカタカタ（だんだん速く）＋低いうなり
      const o = new Float32Array(n);
      const rum = lowpass(noise(n, r), 160, sr);
      for (let i = 0; i < n; i++) { const k = i / n; o[i] = rum[i] * 2.2 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.7; }
      let tt = 0.02, j = 0;
      while (tt < LEN.roll - 0.08) {
        const g = grain(Math.round(0.05 * sr), sr, rng(seed + 50 + j), 1400 + (j % 3) * 260, 1.4, 0.0005, 110, 0.55 * (0.6 + 0.4 * Math.min(1, tt / 0.6)));
        const b = body(Math.round(0.05 * sr), sr, 170, 130, 30, 70, 0.05);
        const i0 = Math.round(tt * sr);
        for (let i = 0; i < g.length && i0 + i < n; i++) o[i0 + i] += g[i] + b[i];
        tt += tt < 0.8 ? 0.075 - tt * 0.03 : Math.max(0.028, 0.05 - (tt - 0.8) * 0.05); j++;
      }
      return o.map((v) => v * 0.8);
    }
    case 'clang': { // 低い金属の胴鳴り（非整数倍の部分音・すべて1kHz未満）＋当たりの雑音
      const parts = [[176, 0.5, 7], [291, 0.32, 9], [433, 0.2, 12], [618, 0.12, 16], [866, 0.06, 22]];
      return mix(...parts.map(([f, a, d]) => body(n, sr, f, f, 1, d, a)), grain(n, sr, r, 1100, 0.8, 0.0005, 60, 1.0), body(n, sr, 90, 60, 20, 12, 0.5));
    }
    case 'rope': { // 紐が張る: 低い「トン」＋短いきしみ（帯域を絞った雑音を細かく揺らす）
      const cr = grain(n, sr, r, 620, 3.5, 0.004, 14, 0.9);
      const am = lowpass(noise(n, rng(seed + 7)).map((v) => Math.abs(v)), 90, sr);
      return mix(body(n, sr, 120, 82, 22, 22, 0.32), cr.map((v, i) => v * (0.3 + am[i] * 3)), grain(n, sr, r, 950, 1.2, 0.001, 80, 0.35));
    }
    case 'snap':
      return mix(grain(n, sr, r, 780, 1.3, 0.0005, 120, 0.6), body(n, sr, 260, 200, 40, 60, 0.05));
    case 'page': { // 紙がめくれる: 擦れの帯域が上がっていき、最後に軽くはじく
      const x = noise(n, r), o = new Float32Array(n);
      const am = lowpass(noise(n, rng(seed + 11)).map((v) => Math.abs(v)), 140, sr);
      for (const [f, a] of [[800, 0.6], [1700, 0.45], [3000, 0.25]]) {
        const b = bandpass(x, f, 0.9, sr);
        for (let i = 0; i < n; i++) { const k = i / n; o[i] += b[i] * a * (k < 0.8 ? (k / 0.8) ** 1.5 : Math.max(0, 1 - (k - 0.8) / 0.2) ** 2) * (0.35 + am[i] * 3); }
      }
      return lowpass(o, 5000, sr).map((v) => v * 0.9);
    }
    case 'sheet': { // 紙の板が滑り込む
      const b = lowpass(bandpass(noise(n, r), 1300, 0.7, sr), 4500, sr);
      return b.map((v, i) => v * Math.sin(Math.PI * (i / n)) ** 1.3 * 0.55);
    }
    case 'flop': // 紙が机に置かれる: 低いやわらかい当たり＋紙の面が空気を叩く音
      return mix(body(n, sr, 95, 70, 18, 18, 0.45), grain(n, sr, r, 1300, 0.6, 0.001, 38, 1.1), grain(n, sr, r, 380, 0.8, 0.002, 25, 0.5));
    case 'reveal': { // 幕が引かれる: 布が擦れて流れる（帯域は低め、終わりに向けて少し上がって消える）
      const x = noise(n, r), o = new Float32Array(n);
      const am = lowpass(noise(n, rng(seed + 21)).map((v) => Math.abs(v)), 50, sr);
      for (const [f, a] of [[420, 0.7], [900, 0.5], [1700, 0.22]]) {
        const b = bandpass(x, f, 0.8, sr);
        for (let i = 0; i < n; i++) { const k = i / n; o[i] += b[i] * a * Math.sin(Math.PI * Math.min(1, k * 1.1)) ** 1.2 * (0.45 + am[i] * 2.4); }
      }
      return lowpass(o, 3800, sr).map((v) => v * 0.75);
    }
    case 'press': // 判子がドン: 低い胴鳴り＋紙を叩く乾いた音（高い純音は入れない）
      return mix(body(n, sr, 120, 62, 18, 11, 0.85), grain(n, sr, r, 1500, 0.9, 0.0008, 60, 1.3), grain(n, sr, r, 500, 0.7, 0.001, 30, 0.6));
    // ---- game 型 ----
    case 'blip': return chip(n, sr, 'sq', [[0, 0.026, 523, 30]], 0.11);
    case 'dtick': return chip(n, sr, 'sq', [[0, 0.02, 784, 50]], 0.09);
    case 'bang': return chip(n, sr, 'sq', [[0, 0.06, 659, 10], [0.07, 0.11, 988, 12]], 0.2);
    case 'open': return chip(n, sr, 'tri', [[0, 0.035, 392, 10], [0.035, 0.05, 587, 14]], 0.42);
    case 'mosaic': return mix(chip(n, sr, 'sq', [[0, 0.05, 196, 30]], 0.18), grain(n, sr, r, 1200, 1.2, 0.001, 70, 0.25));
    case 'reveal': return mix(
      chip(n, sr, 'tri', [[0, 0.05, 392, 8], [0.05, 0.05, 523, 8], [0.1, 0.05, 659, 8], [0.15, 0.33, 784, 7]], 0.42),
      chip(n, sr, 'sq', [[0.15, 0.33, 392, 9]], 0.07));
    case 'cursor': return chip(n, sr, 'sq', [[0, 0.03, 587, 25], [0.035, 0.04, 880, 25]], 0.12);
    case 'decide': return mix(chip(n, sr, 'sq', [[0, 0.05, 659, 10], [0.05, 0.16, 988, 14]], 0.13), chip(n, sr, 'tri', [[0, 0.05, 330, 8], [0.05, 0.16, 494, 10]], 0.3));
    case 'get': return mix( // 自作: ソ・ド・レと上がって、高いソを伸ばす
      chip(n, sr, 'sq', [[0, 0.085, 392, 6], [0.095, 0.085, 523, 6], [0.19, 0.085, 587, 6], [0.285, 0.45, 784, 4.5]], 0.1),
      chip(n, sr, 'tri', [[0, 0.085, 196, 5], [0.095, 0.085, 262, 5], [0.19, 0.085, 294, 5], [0.285, 0.45, 392, 4]], 0.34));
    case 'wipe': return mix(chipSweep(n, sr, 620, 140, 0.13), grain(n, sr, r, 900, 0.8, 0.002, 12, 0.18));
    case 'boot': return mix(chip(n, sr, 'tri', [[0, 0.12, 131, 10], [0.1, 0.18, 196, 9]], 0.4), grain(n, sr, r, 500, 0.9, 0.003, 18, 0.2));
    default: return new Float32Array(0);
  }
}

export function synth(cues, dur, sr = 48000) {
  const buf = new Float32Array(Math.ceil(dur * sr));
  cues.forEach((c, j) => {
    if (!LEN[c.k]) return;
    const v = voice(c.k, sr, 1000 + j);
    const i0 = Math.round(c.t * sr);
    for (let i = 0; i < v.length && i0 + i < buf.length; i++) buf[i0 + i] += v[i];
  });
  return buf;
}

export function writeWav(path, buf, sr = 48000, gain = 1) {
  const n = buf.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(buf[i] * gain * 32767))), 44 + i * 2);
  writeFileSync(path, b);
}

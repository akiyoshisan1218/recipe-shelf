// 保存する動画の効果音。型の cues() の時刻に、tools/sfx.mjs と同じ合成の音を置き（shelf/try-sfx.js）、
// tools/render.mjs と同じ手順で音量をそろえる（-18 LUFS を目標に tanh で頭を丸める）。外へは何も送らない。
import { synth } from './try-sfx.js';

export const SR = 48000;
const CEIL = 0.63;

// ITU-R BS.1770 の K 特性（48kHz の係数）で、ゲートつきの積分ラウドネスを測る（モノラル）
function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
export function lufs(buf) {
  const k = biquad(biquad(buf, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585),
    1, -2, 1, -1.99004745483398, 0.99007225036621);
  const blk = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
  const ms = [];
  for (let s = 0; s + blk <= k.length; s += hop) {
    let a = 0; for (let i = s; i < s + blk; i++) a += k[i] * k[i];
    ms.push(a / blk);
  }
  const L = (m) => -0.691 + 10 * Math.log10(Math.max(m, 1e-12));
  const abs = ms.filter((m) => L(m) > -70);
  if (!abs.length) return -70;
  const rel = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const g = abs.filter((m) => L(m) > rel);
  return L(g.reduce((a, b) => a + b, 0) / g.length);
}

// 効果音の波形（モノラル・-1〜1）。render.mjs の makeSfx と同じ: 目標 -18 LUFS、打撃の頭は tanh で丸める
export function sfxTrack(cues, dur) {
  const raw = synth(cues, dur, SR);
  let gain = 1, buf = raw, L = -70;
  for (let pass = 0; pass < 6; pass++) {
    buf = raw.map((v) => CEIL * Math.tanh((v * gain) / CEIL));
    L = lufs(buf);
    if (Math.abs(L + 18) < 0.3) break;
    gain *= 10 ** ((-18 - L) / 20);
  }
  return { buf, lufs: L };
}

// この端末で AAC（mp4 の中で一番どこでも再生できる音）を作れるか
export const AAC = { codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 160_000 };
export async function aacSupported() {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  try { return !!(await AudioEncoder.isConfigSupported(AAC)).supported; } catch { return false; }
}

// 波形を AAC にして muxer に入れる（2ch に同じ音）。ffmpeg の -ac 2 と同じく各チャンネルを 1/√2 にする（棚の見本の mp4 と同じ大きさ）
export async function encodeAac(buf, muxer) {
  let fail = null;
  const stamps = [];
  const enc = new AudioEncoder({
    output: (chunk, meta) => { stamps.push(chunk.timestamp); muxer.addAudioChunk(chunk, meta); },
    error: (e) => { fail = e; },
  });
  enc.configure(AAC);
  const STEP = 4800; // 0.1秒ずつ
  for (let s = 0; s < buf.length; s += STEP) {
    if (fail) throw fail;
    const n = Math.min(STEP, buf.length - s);
    const data = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const v = buf[s + i] * Math.SQRT1_2; data[i] = v; data[n + i] = v; }
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((s * 1e6) / SR), data });
    enc.encode(ad);
    ad.close();
  }
  await enc.flush();
  enc.close();
  if (fail) throw fail;
  return { chunks: stamps.length, first: stamps[0], last: stamps[stamps.length - 1] };
}

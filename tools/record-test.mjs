// try.html を実際に開いて、(1) 画像を入れ、(2) 「動画を保存」を押して保存されたファイルを ffprobe で測り、(3) スマホ幅（390px）の画面を撮る。
//
// node tools/record-test.mjs                 同梱の Chromium（chromium-1223）
// node tools/record-test.mjs --channel msedge  端末の Edge（mp4 の録画を試す）
// node tools/record-test.mjs --kind product   商品の写真（見本 m02_cake.png・要点1つ＝10.5秒）／ --kind shop（m04_bakery.png・要点2つ＝12.5秒）。保存の長さが型の長さと合うかを確かめる
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve, launch } from './render.mjs';
import { sfxTrack, SR } from '../shelf/try-audio.js';
import * as TYPES from './_types.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = join(ROOT, 'out', '_check');
mkdirSync(CHECK, { recursive: true });
const ci = process.argv.indexOf('--channel');
const channel = ci > 0 ? process.argv[ci + 1] : null;
const realtime = process.argv.includes('--realtime');
const ki = process.argv.indexOf('--kind');
const kind = ki > 0 ? process.argv[ki + 1] : 'notice';
const SAMPLE = { notice: 'm01_workshop.png', product: 'm02_cake.png', shop: 'm04_bakery.png' }[kind];
const tag = (channel || 'chromium') + (realtime ? '_realtime' : '') + (kind !== 'notice' ? '_' + kind : '');

const { server, port } = await serve();
const browser = channel ? await chromium.launch({ channel }) : await launch();
console.log(`ブラウザ: ${tag} ${browser.version()}`);
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/try.html${realtime ? "?rec=realtime" : ""}`);
await page.waitForFunction(() => window.__ready === true);

// 画像の選択（ファイルの欄に入れる。スマホの写真選択と同じ道）
await page.evaluate((k) => window.__recipe.setKind(k), kind);
await page.setInputFiles('#file', join(ROOT, 'samples', SAMPLE));
await page.waitForFunction(() => window.__recipe.input().image);
await page.waitForTimeout(500);
const support = await page.evaluate(() => Object.fromEntries(['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].map((m) => [m, MediaRecorder.isTypeSupported(m)])));
console.log('MediaRecorder 対応:', JSON.stringify(support));

const t0 = Date.now();
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('#save')]);
const name = dl.suggestedFilename();
const file = join(CHECK, `saved_${tag}_${name}`);
await dl.saveAs(file);
const last = await page.evaluate(() => window.__lastRecording);
console.log(`保存: ${last.method} ${name} ${last.type} ${(last.size / 1e6).toFixed(2)}MB 押してから ${(Date.now() - t0) / 1000}秒`);

// ffprobe: パケットの時刻から長さ・コマ数・間隔の乱れを数える（webm は頭に長さが入らないので format の値を当てにしない）
const pts = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file], { encoding: 'utf8' })
  .split(/\r?\n/).map((s) => parseFloat(s)).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
const stream = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,avg_frame_rate', '-of', 'default=nw=1', file], { encoding: 'utf8' }).trim().replace(/\r?\n/g, ' ');
const fmtDur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,format_name', '-of', 'default=nw=1', file], { encoding: 'utf8' }).trim().replace(/\r?\n/g, ' ');
const gaps = pts.slice(1).map((v, i) => v - pts[i]);
const span = pts[pts.length - 1] - pts[0];
const late = gaps.filter((g) => g > 1.5 / 30).length;
const maxGap = Math.max(...gaps);
const want = last.duration;
const res = { tag, kind, want, framesWant: Math.round(want * 30), file, stream, fmtDur, frames: pts.length, first: pts[0], last: pts[pts.length - 1], span: +span.toFixed(3), fps: +((pts.length - 1) / span).toFixed(2), gapsOver50ms: late, maxGapMs: Math.round(maxGap * 1000) };
console.log('実測:', JSON.stringify(res));
// 音: ストリームの有無・長さ・音量、と型の cues() から作った同じ効果音との相互相関で、絵に対するずれを測る
let aud = null;
const astream = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,start_time,duration', '-of', 'default=nw=1', file], { encoding: 'utf8' }).trim().split(String.fromCharCode(13)).join('').split(String.fromCharCode(10)).join(' ');
if (astream) {
  const vstart = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time,duration', '-of', 'default=nw=1', file], { encoding: 'utf8' }).trim().split(String.fromCharCode(13)).join('').split(String.fromCharCode(10)).join(' ');
  const pcmB = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const got = new Float32Array(pcmB.buffer, pcmB.byteOffset, pcmB.byteLength / 4);
  const inp = await page.evaluate(() => window.__recipe.input());
  const ref = sfxTrack(TYPES[kind].cues(inp), want).buf;
  // ±150ms を探す（24サンプル刻みで粗く→1サンプル刻みで細かく）
  const corr = (lag) => { let a = 0; for (let i = 0; i < ref.length; i += 2) { const j = i + lag; if (j >= 0 && j < got.length) a += ref[i] * got[j]; } return a; };
  let best = 0, bv = -Infinity;
  for (let lag = -7200; lag <= 7200; lag += 24) { const v = corr(lag); if (v > bv) { bv = v; best = lag; } }
  for (let lag = best - 24; lag <= best + 24; lag++) { const v = corr(lag); if (v > bv) { bv = v; best = lag; } }
  const eb = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const lufs = +(eb.match(/I:\s+(-?[\d.]+) LUFS/g) || ['']).pop().replace(/[^-\d.]/g, '');
  const peak = +(eb.match(/Peak:\s+(-?[\d.]+) dBFS/g) || ['']).pop().replace(/[^-\d.]/g, '');
  aud = { astream, vstart, samples: got.length, seconds: +(got.length / SR).toFixed(3), offsetMs: +((best / SR) * 1000).toFixed(2), lufs, truePeak: peak, page: last.audio };
  console.log('音:', JSON.stringify(aud));
} else console.log('音: なし');
writeFileSync(join(CHECK, `record_${tag}.json`), JSON.stringify({ support, last, res, aud, errors }, null, 2));

// スマホ幅の画面
if (tag === 'chromium' || kind !== 'notice') {
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.goto(`http://127.0.0.1:${port}/try.html`);
  await m.waitForFunction(() => window.__ready === true);
  await m.evaluate((k) => window.__recipe.setKind(k), kind);
  await m.setInputFiles('#file', join(ROOT, 'samples', SAMPLE));
  await m.waitForTimeout(1200);
  const over = await m.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }));
  console.log('390px 幅: 横のはみ出し', over.scrollW > over.clientW ? `あり ${over.scrollW}px` : 'なし');
  await m.screenshot({ path: join(CHECK, `page_390_${kind}.png`), fullPage: true });
}
if (errors.length) console.log('ページのエラー:', errors.join(' | '));
await browser.close();
server.close();

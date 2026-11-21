// 型を mp4・コマ一覧・点検用の原寸コマに書き出す。ページ（index.html）と同じ types/*.js を Chromium で1コマずつ描く。
//
// node tools/render.mjs out/m01_workshop.json --mp4 out/m01_workshop.mp4 --sfx --sheet out/m01_workshop_sheet.jpg
// node tools/render.mjs out/m01_workshop.json --check            点検用の原寸コマを out/_check/<名前>/ に出す（時刻は型が要点の数に合わせて選ぶ）
// node tools/render.mjs out/m01_workshop.json --sheet out/_check/a.jpg --range 2,8,0.25 --cols 8   0.25秒刻みの一覧
// node tools/render.mjs out/m01_workshop.json --format 1:1 --sheet out/_check/m01_1x1.jpg
// node tools/render.mjs out/m01_workshop.json --frames 3.9,9.5 --frames-dir out/_check --guides     時刻を指定して原寸コマ
//   --sfx       型の cues() の時刻に合成の効果音を置く。-18 LUFS 前後・ピーク -3dB 以下に合わせる
//   --bgm <ファイル>  曲を敷く（--sfx と一緒に使う）。効果音の打点で曲を少し下げ、最後は1.6秒かけて自然に消す（曲は切り刻まない）。曲は本人が聴いて選ぶ
//   --type notice|product|shop|game（無ければ JSON の "type"、それも無ければ notice） / --fps 30 / --label "一覧の帯の文字"
// 長さは型が入力から決める（要点の数で 10.5／12.5／15秒）。コマ一覧の既定は1秒ごと
// 字形は lib/fonts/ に同梱した書体（RS-Maru／RS-Gothic／RS-Mincho／RS-Num）。端末の書体に頼らない（外から取り寄せもしない）。
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, rmSync, readdirSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { chromium } from 'playwright';
import { synth, writeWav } from './sfx.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FORMATS = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
// 使う Chromium: 環境変数 CHROME_PATH → Playwright の置き場に入っている Chromium（新しい版から）→ Playwright の既定。
// 同梱の Playwright が求める版が入っていなくても、入っている版で動かすため
function playwrightChromes() {
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH
    || (process.platform === 'win32' ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'ms-playwright')
      : process.platform === 'darwin' ? join(homedir(), 'Library', 'Caches', 'ms-playwright') : join(homedir(), '.cache', 'ms-playwright'));
  const exe = process.platform === 'win32' ? ['chrome-win64', 'chrome.exe'] : process.platform === 'darwin' ? ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'] : ['chrome-linux', 'chrome'];
  try {
    return readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9))).map((d) => join(base, d, ...exe));
  } catch { return []; }
}
const CHROME_CANDIDATES = [process.env.CHROME_PATH, ...playwrightChromes()].filter(Boolean);

// 出力の受け手（| head など）が先に閉じても、書き出しは最後まで続ける（点検コマが途中で止まらない）
for (const st of [process.stdout, process.stderr]) st.on('error', (e) => { if (e.code !== 'EPIPE') throw e; });
const say = (...a) => { try { console.log(...a); } catch (e) { /* 受け手が閉じた */ } };
const argv = process.argv.slice(2);
const pos = [], opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) {
    const k = argv[i].slice(2);
    if (['guides', 'sfx', 'check'].includes(k)) opt[k] = true; else opt[k] = argv[++i];
  } else pos.push(argv[i]);
}
const abs = (p) => resolve(ROOT, p);

export async function launch() {
  const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
  return chromium.launch(executablePath ? { executablePath } : {});
}

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wav': 'audio/wav' };
export function serve(extra = {}, port = 0) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (extra[p]) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(extra[p]); }
    const file = join(ROOT, p === '/' ? 'index.html' : p.slice(1));
    if (p.includes('..') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ server, port: server.address().port })));
}

const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body{margin:0;background:#000}</style></head><body>
<script type="module">
const FONT = '"Noto Sans JP", sans-serif';
let T = null, input = null, state = null, W = 0, H = 0, canvas = null, ctx = null;
window.prepare = async ({ type, json, w, h }) => {
  T = (await import('/types/' + type + '.js')).default;
  input = { ...json };
  if (json.image) input.image = await createImageBitmap(await (await fetch('/' + json.image)).blob());
  await Promise.all(['400', '700', '900'].map((wt) => document.fonts.load(wt + ' 100px "Noto Sans JP"', 'あ漢A1')));
  const F = await import('/lib/fonts.js');
  await F.loadFonts();
  state = T.setup ? (await T.setup(input)) || {} : {};
  W = w; H = h;
  canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  ctx = canvas.getContext('2d');
  const duration = typeof T.duration === 'function' ? T.duration(input) : T.duration;
  return { duration, font: document.fonts.check('900 100px "Noto Sans JP"', 'あ'), bundled: F.fontsReady() };
};
function drawAt(t, guides) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.save(); T.draw(ctx, t, { w: W, h: H, input, state }); ctx.restore();
  if (guides) {
    ctx.save(); ctx.lineWidth = 3; ctx.setLineDash([18, 12]);
    for (const [f, c] of [[0.10, '#00e5ff'], [0.88, '#00e5ff'], [2 / 3, '#ffe100']]) {
      ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(0, H * f); ctx.lineTo(W, H * f); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, 210, 52);
    ctx.fillStyle = '#fff'; ctx.font = '700 36px ' + FONT; ctx.fillText('t=' + t.toFixed(2), 12, 38);
    ctx.restore();
  }
}
window.frames = (ts, q) => ts.map((t) => { drawAt(t, false); return canvas.toDataURL('image/jpeg', q).split(',')[1]; });
window.framePng = (t, guides) => { drawAt(t, guides); return canvas.toDataURL('image/png').split(',')[1]; };
window.sheet = (label, cols, times, guides) => {
  const rows = Math.ceil(times.length / cols), tw = 216, th = Math.round(216 * H / W), band = 56;
  const c = document.createElement('canvas'); c.width = tw * cols; c.height = band + th * rows;
  const x = c.getContext('2d');
  x.fillStyle = '#1b1b1b'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.textBaseline = 'middle';
  let fs = 26; do { x.font = '700 ' + fs + 'px ' + FONT; fs--; } while (x.measureText(label).width > c.width - 24 && fs > 12);
  x.fillText(label, 12, band / 2);
  const m = document.createElement('canvas'); m.width = W / 2; m.height = H / 2;
  const mx = m.getContext('2d'); mx.imageSmoothingQuality = 'high';
  x.imageSmoothingQuality = 'high';
  times.forEach((t, i) => {
    drawAt(t, guides);
    mx.drawImage(canvas, 0, 0, W / 2, H / 2);
    const ox = (i % cols) * tw, oy = band + Math.floor(i / cols) * th;
    x.drawImage(m, ox, oy, tw, th);
    x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(ox, oy, 68, 28);
    x.fillStyle = '#fff'; x.font = '700 18px ' + FONT; x.fillText(t.toFixed(2) + 's', ox + 5, oy + 14);
  });
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
};
window.__ready = true;
</script></body></html>`;

async function openPage() {
  const { server, port } = await serve({ '/__render.html': PAGE });
  const browser = await launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/__render.html`);
  await page.waitForFunction(() => window.__ready === true);
  return { page, errors, close: async () => { await browser.close(); server.close(); } };
}

// 音の大きさを測る（ebur128: 全体の LUFS と true peak）
export function loudness(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  return { lufs: parseFloat((s.match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]), peak: parseFloat((s.match(/Peak:\s+(-?[\d.]+) dBFS/) || [])[1]) };
}

// 曲を 48kHz モノラルの数列にする（短ければ後ろは無音。繰り返さない）
function decodeAudio(file, n) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status) throw new Error('曲を読めない: ' + r.stderr);
  const all = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
  const out = new Float32Array(n); out.set(all.subarray(0, n));
  if (all.length < n) say(`注意: 曲が動画より短い（${(all.length / 48000).toFixed(1)}秒）。後ろは無音になる`);
  return out;
}
// 打点で曲を下げる量（強い打点ほど深く）。下げ始めは打点の30ms前、戻りは0.35秒
const DUCK = { roll: 0.2, clang: 0.4, rope: 0.25, snap: 0.1, page: 0.18, sheet: 0.15, flop: 0.3, thud: 0.42, stamp: 0.38, paste: 0.3, thudS: 0.3, whoosh: 0.18, swish: 0.15, cloth: 0.15, tap: 0.15, pop: 0.18, click: 0.1, tick: 0.04 };
// game 型の音（tools/sfx.mjs）。短い音は浅く、入手の音・決定・切り替えは少し深く
Object.assign(DUCK, { blip: 0.03, dtick: 0.04, bang: 0.2, open: 0.1, mosaic: 0.12, reveal: 0.25, cursor: 0.08, decide: 0.2, get: 0.3, wipe: 0.25, boot: 0.15 });
function bgmBed(file, cues, dur, sr = 48000) {
  const n = Math.ceil(dur * sr);
  const m = decodeAudio(file, n);
  const g = new Float32Array(n).fill(1);
  for (const c of cues) {
    const d = DUCK[c.k] ?? 0.15, i0 = Math.round((c.t - 0.03) * sr), i1 = Math.round(c.t * sr), i2 = Math.round((c.t + 0.35) * sr);
    for (let i = Math.max(0, i0); i < Math.min(n, i2); i++) {
      const k = i < i1 ? (i - i0) / Math.max(1, i1 - i0) : 1 - (i - i1) / Math.max(1, i2 - i1);
      g[i] = Math.min(g[i], 1 - d * Math.sin((Math.PI / 2) * Math.max(0, k)));
    }
  }
  const fin = Math.round(0.04 * sr), fout = Math.round(1.6 * sr);
  for (let i = 0; i < n; i++) {
    let f = g[i];
    if (i < fin) f *= i / fin;
    if (i > n - fout) f *= 0.5 + 0.5 * Math.cos((Math.PI * (i - (n - fout))) / fout);
    m[i] *= f;
  }
  return m;
}
const rms = (b) => Math.sqrt(b.reduce((a, v) => a + v * v, 0) / Math.max(1, b.length));

async function makeSfx(json, type, dur, wavPath) {
  const mod = await import(pathToFileURL(abs(`types/${type}.js`)).href);
  if (!mod.cues) throw new Error(`types/${type}.js に cues() が無い`);
  const cues = mod.cues(json);
  let raw = synth(cues, dur);
  if (opt.bgm) {
    // 曲の大きさを効果音に対して決めてから混ぜる（曲の RMS を効果音の RMS の 0.9 倍に）
    const bed = bgmBed(abs(opt.bgm), cues, dur);
    const k = (rms(raw) * 0.9) / Math.max(1e-6, rms(bed));
    raw = raw.map((v, i) => v + bed[i] * k);
  }
  // 目標 -18 LUFS。打撃の頭は柔らかく丸めて（tanh）、ピークを -3dB より下に収める
  const CEIL = 0.63;
  let gain = 1, m = null;
  for (let pass = 0; pass < 6; pass++) {
    const buf = raw.map((v) => CEIL * Math.tanh((v * gain) / CEIL));
    writeWav(wavPath, buf);
    m = loudness(wavPath);
    if (Math.abs(m.lufs + 18) < 0.3 && m.peak <= -3) break;
    gain *= 10 ** ((-18 - m.lufs) / 20);
  }
  return { cues: cues.length, ...m };
}

async function renderJob(jsonPath) {
  const json = JSON.parse(readFileSync(abs(jsonPath), 'utf8'));
  const format = opt.format || '9:16';
  const [w, h] = FORMATS[format];
  const fps = Number(opt.fps || 30);
  const type = opt.type || json.type || 'notice';
  const name = jsonPath.replace(/^.*[\\/]/, '').replace(/\.json$/, '');
  const mod = await import(pathToFileURL(abs(`types/${type}.js`)).href);
  if (mod.emojiFields) {
    const ef = mod.emojiFields(json);
    if (ef.length) say(`警告: 絵文字が入っている欄があります（${ef.join('・')}）。型は絵文字を描かないので取り除いて描きます`);
  }
  const P = await openPage();
  const info = await P.page.evaluate((a) => window.prepare(a), { type, json, w, h });
  say(`型 ${type} / ${format} / ${info.duration}秒 / 雰囲気 ${json.mood || '(なし→yasashii)'} / 同梱の書体 ${Object.entries(info.bundled).map(([k, v]) => k + (v ? '○' : '×')).join(' ')}`);
  if (opt.mp4) {
    const out = abs(opt.mp4); mkdirSync(dirname(out), { recursive: true });
    const vid = opt.sfx ? out.replace(/\.mp4$/, '.__video.mp4') : out;
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart', vid], { stdio: ['pipe', 'inherit', 'inherit'] });
    const total = Math.round(info.duration * fps);
    for (let i = 0; i < total; i += 10) {
      const ts = []; for (let j = i; j < Math.min(total, i + 10); j++) ts.push(j / fps);
      const imgs = await P.page.evaluate((a) => window.frames(a.ts, 0.95), { ts });
      for (const b of imgs) if (!ff.stdin.write(Buffer.from(b, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on('close', (c) => (c ? j(new Error('ffmpeg ' + c)) : r())));
    if (opt.sfx) {
      const wav = out.replace(/\.mp4$/, '_sfx.wav');
      const m = await makeSfx(json, type, info.duration, wav);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', vid, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-t', String(info.duration), '-movflags', '+faststart', out]);
      rmSync(vid);
      const mm = loudness(out);
      say(`効果音 ${m.cues}個${opt.bgm ? '＋曲 ' + opt.bgm : ''} WAV: ${m.lufs} LUFS / true peak ${m.peak} dBFS → mp4: ${mm.lufs} LUFS / true peak ${mm.peak} dBFS`);
      rmSync(wav);
    }
    say(`mp4 ${out} (${total}コマ)`);
  }
  if (opt.sheet) {
    const out = abs(opt.sheet); mkdirSync(dirname(out), { recursive: true });
    let times;
    if (opt.range) {
      const [a, b, s] = opt.range.split(',').map(Number);
      times = []; for (let t = a; t < b - 1e-6; t += s) times.push(+t.toFixed(3));
    } else { times = []; for (let t = 0.5; t < info.duration; t += 1) times.push(t); }
    const cols = Number(opt.cols || 5);
    const label = opt.label || `${type}／${jsonPath}／${format}`;
    writeFileSync(out, Buffer.from(await P.page.evaluate((a) => window.sheet(a.label, a.cols, a.times, a.g), { label, cols, times, g: !!opt.guides }), 'base64'));
    say(`sheet ${out}`);
  }
  if (opt.frames) {
    const dir = abs(opt['frames-dir'] || 'out/_check'); mkdirSync(dir, { recursive: true });
    const tag = opt.tag || jsonPath.replace(/^.*[\\/]/, '').replace(/\.json$/, '');
    for (const t of opt.frames.split(',').map(Number)) {
      const f = join(dir, `${tag}_${format.replace(':', 'x')}_t${t.toFixed(2)}.png`);
      writeFileSync(f, Buffer.from(await P.page.evaluate((a) => window.framePng(a.t, a.g), { t, g: !!opt.guides }), 'base64'));
    }
    say(`frames ${dir}`);
  }
  if (opt.check) {
    if (!mod.checkTimes) throw new Error(`types/${type}.js に checkTimes() が無い`);
    const dir = abs(`out/_check/${name}`); mkdirSync(dir, { recursive: true });
    // 前の回に自分が出した点検コマ（同じ画面の形の <形>_t<秒>.png）だけを消してから出す。要点の数が変わると時刻も変わるので、古いコマを残さない
    const fmt = format.replace(':', 'x');
    const mine = new RegExp('^' + fmt + '_t\\d+\\.\\d{2}\\.png$');
    let removed = 0;
    for (const f of readdirSync(dir)) if (mine.test(f)) { rmSync(join(dir, f)); removed++; }
    if (removed) say(`前の点検コマ ${removed}枚を消した（${dir}）`);
    const list = mod.checkTimes(json);
    let made = 0;
    for (const c of list) {
      const f = join(dir, `${fmt}_t${c.t.toFixed(2)}.png`);
      writeFileSync(f, Buffer.from(await P.page.evaluate((a) => window.framePng(a.t, true), { t: c.t }), 'base64'));
      made++;
      say(`check t=${c.t.toFixed(2)} ${c.why} → ${f}`);
    }
    P.made = { made, total: list.length, dir };
  }
  if (P.errors.length) say('ページのエラー:', P.errors.join(' | '));
  await P.close();
  // 最後の1行。これが出るまで待つ（途中で読むのをやめると、コマが揃っていないことがある）
  if (P.made) say(`点検コマ ${P.made.made}枚 できた（${P.made.dir}）`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain && pos[0]) await renderJob(pos[0]);
else if (isMain) say(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'));

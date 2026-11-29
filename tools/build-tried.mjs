// 棚のページの「見本に無い画像で試した結果」の段に載せる軽い版を作る。
//   node tools/build-tried.mjs [試した記録の場所]
// 場所は 引数 → 環境変数 TRIED_SRC → 既定 ../tried_src（recipe-shelf の隣）の順に探す。中身の形:
//   results.json          配列。1件＝{ id, industry, label, kind, condition, say, type, style, mood, minutes, retries, score, scores:{a,b,c,d,e}, good, weak, cause }
//   videos/<id>.mp4       できた動画（1080x1920・音つき）
//   inputs/<id>.jpg       わたした画像
// shelf/media/ に次を作る:
//   tried/<id>.mp4         棚の版と同じ流儀（720x1280・H.264・音つき・faststart）。1本3MB以下
//   tried/<id>_poster.jpg  最後のコマ（720x1280）
//   tried/<id>_input.jpg   わたした画像の小さい版（長辺600px）
//   tried.js               一覧（window.SHELF_TRIED = [...]）。ページはこれだけを見て段を組む
// 動画には見本と同じ「見本」の札を焼く（店名は見本用の屋号で架空のため）。置き場は tools/badge-spot.mjs の決まりで動画ごとに選ぶ。
// 全部できてから tried/ と tried.js を差し替える。元が無い・読めないときは今の版を残して止まる。
// 元の動画と画像が前回と同じ（大きさと時刻）本は、前回の版をそのまま使う（流し直しが速い）。
// tools/build-shelf.mjs は shelf/media の tried/ と tried.js に触らない（置き換えるのは自分の作った物だけ・片づけは m??_ と k??_ の名前だけ）。
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, mkdirSync, copyFileSync, renameSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickBadgeSpot } from './badge-spot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(process.cwd(), process.argv[2] || process.env.TRIED_SRC || join(ROOT, '..', 'tried_src'));
const MEDIA = join(ROOT, 'shelf', 'media');
const DEST = join(MEDIA, 'tried');
const LIST = join(MEDIA, 'tried.js');
const BUILD = join(ROOT, 'shelf', '_build'); // 書体の変換と札の画像（build-shelf と共用）。公開する物に含めない
const WORK = join(BUILD, 'tried_work'); // 作業場所（build-shelf の shelf/.work とは別）
const FONT_WOFF2 = join(ROOT, 'lib', 'fonts', 'ZenMaruGothic-Bold.woff2');
// 業種（絞り込みのボタン。並びもこの順）
const INDUSTRIES = ['飲食', '物販', '美容・健康', '教える', '住まい・宿', '催し', '車・暮らし'];
// 画面に出す日本語の名前（試すページ shelf/try.js の ST・STYLES のボタンの名前とそろえる。英語の style 名を画面に出さない）
const TYPE_WORD = { notice: 'チラシ', product: '商品の写真', shop: 'お店の写真', game: 'ゲーム画面風' };
const STYLE_WORD = { reveal: '幕があく', cards: 'カード', bigtype: '大きな文字', split: 'ななめ割り', album: '写真を置く', noren: 'のれん', list: '番号で並べる', book: '飛び出す本', pop: 'はずむ文字', game: 'ゲーム画面風' };
const BASE_WORD = { product: '板がドン', shop: 'シャッター', notice: '寄って指す' }; // style を書かない＝基本
const designWord = (type, style) => (style ? STYLE_WORD[style] || '' : BASE_WORD[type] || '');
const AI_WORD = { codex: '別のAI（Codex）', claude: 'Claude' };
const MAIN = { w: 720, h: 1280, targetMB: 2.6, minMB: 1.8, maxMB: 3.0, audio: 96_000 };
const MB = 1024 * 1024;

// ---------- 「見本」の札（build-shelf.mjs と同じ決まり・同じ見た目） ----------
const BADGE = { text: '見本', glyph: 0.017, top: 0.105, right: 0.035 };
const BADGE_PY = String.raw`
import sys, json
from PIL import Image, ImageDraw, ImageFont
ttf, out, H, text, glyph = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], float(sys.argv[5])
S = 4
target = H * glyph * S
probe = ImageFont.truetype(ttf, 200)
l, t, r, b = probe.getbbox(text)
f = ImageFont.truetype(ttf, max(8, round(200 * target / (b - t))))
l, t, r, b = f.getbbox(text)
tw, th = r - l, b - t
px, py = round(th * 0.6), round(th * 0.42)
w, h = tw + 2 * px, th + 2 * py
im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle([0, 0, w - 1, h - 1], radius=round(h * 0.3), fill=(255, 252, 246, 200), outline=(59, 42, 32, 46), width=S)
d.text((px - l, py - t), text, font=f, fill=(59, 42, 32, 235))
im = im.resize((round(w / S), round(h / S)), Image.LANCZOS)
im.save(out)
print(json.dumps({'w': im.width, 'h': im.height, 'glyph': th / S}))
`;
const FONT_PY = String.raw`
import sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1]); f.flavor = None; f.save(sys.argv[2])
`;
let badge = null;
function badgeMain() {
  if (badge) return badge;
  mkdirSync(BUILD, { recursive: true });
  const ttf = join(BUILD, 'ZenMaruGothic-Bold.ttf');
  if (!existsSync(ttf)) run('python', ['-c', FONT_PY, FONT_WOFF2, ttf]);
  const png = join(BUILD, `badge_${MAIN.h}.png`);
  const m = JSON.parse(run('python', ['-c', BADGE_PY, ttf, png, String(MAIN.h), BADGE.text, String(BADGE.glyph)]));
  return (badge = { png, x: Math.round(MAIN.w - MAIN.w * BADGE.right - m.w), y: Math.round(MAIN.h * BADGE.top), ...m });
}
function badgeSpot(file) {
  const b = badgeMain();
  try {
    const s = pickBadgeSpot(file, b.w / MAIN.w, b.h / MAIN.h);
    return { ...b, x: Math.round(s.x * MAIN.w), y: Math.round(s.y * MAIN.h), id: s.id };
  } catch (e) { console.log(`  注意: 札の置き場を選べない（${e.message}）。右上に置く`); return { ...b, id: '既定' }; }
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * MB });
  if (r.status !== 0) throw new Error(`${cmd} が失敗 [${args.join(' ')}]: ${(r.stderr || '').split('\n').slice(-6).join('\n')}`);
  return r.stdout;
}
function probe(file) {
  const j = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]));
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const duration = Number(j.format.duration);
  if (!v || !(duration > 1)) throw new Error('動画として読めない');
  return { duration, width: v.width, height: v.height, audio: !!a };
}
const probeImage = (file) => JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', file])).streams[0];
const bitrateFor = (targetMB, duration, audio = 0) => Math.max(200_000, Math.floor(((targetMB * MB * 8) / duration - audio) * 0.96));
const keyOf = (file) => { const s = statSync(file); return `${s.size}-${Math.round(s.mtimeMs)}`; };

function encode2pass(src, dest, bitrate, audio, b) {
  const log = join(WORK, 'pass');
  const fc = `[0:v]scale=${MAIN.w}:${MAIN.h}:flags=lanczos[s];[s][1:v]overlay=${b.x}:${b.y},format=yuv420p[v]`;
  const common = ['-y', '-v', 'error', '-i', src, '-i', b.png, '-filter_complex', fc, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-b:v', String(bitrate), '-maxrate', String(Math.round(bitrate * 1.6)), '-bufsize', String(Math.round(bitrate * 2)), '-g', '60', '-passlogfile', log];
  run('ffmpeg', [...common, '-pass', '1', '-an', '-f', 'mp4', process.platform === 'win32' ? 'NUL' : '/dev/null']);
  const a = audio ? ['-map', '0:a?', '-c:a', 'aac', '-b:a', String(audio), '-ac', '2'] : ['-an'];
  run('ffmpeg', [...common, '-pass', '2', ...a, '-movflags', '+faststart', dest]);
  for (const f of readdirSync(WORK)) if (f.startsWith('pass')) rmSync(join(WORK, f), { force: true });
  return statSync(dest).size;
}

// 前回の一覧（同じ元の本は作り直さない）
function previous() {
  try {
    const txt = readFileSync(LIST, 'utf8');
    const m = txt.match(/window\.SHELF_TRIED\s*=\s*(\[[\s\S]*?\]);\s*\n/);
    return Object.fromEntries(JSON.parse(m[1]).map((i) => [i.id, i]));
  } catch { return {}; }
}

function text(v, max = 200) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

function buildOne(r, tmp, prev) {
  const id = String(r.id || '');
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) { console.log(`警告: id「${id}」が使えないので飛ばす`); return null; }
  const video = join(SRC, 'videos', `${id}.mp4`);
  const input = join(SRC, 'inputs', `${id}.jpg`);
  if (!existsSync(video)) { console.log(`${id}: 警告 videos/${id}.mp4 が無いので飛ばす`); return null; }
  if (!existsSync(input)) { console.log(`${id}: 警告 inputs/${id}.jpg が無いので飛ばす`); return null; }
  if (!INDUSTRIES.includes(r.industry)) { console.log(`${id}: 警告 業種「${r.industry}」が決まりの7つに無いので飛ばす`); return null; }
  const score = Number(r.score);
  if (!(score >= 0 && score <= 10)) { console.log(`${id}: 警告 点数「${r.score}」が0〜10でないので飛ばす`); return null; }
  const src = { video: keyOf(video), input: keyOf(input) };
  const files = [`${id}.mp4`, `${id}_poster.jpg`, `${id}_input.jpg`];
  const old = prev[id];
  let made;
  if (old && old.src?.video === src.video && old.src?.input === src.input && files.every((f) => existsSync(join(DEST, f)))) {
    for (const f of files) copyFileSync(join(DEST, f), join(tmp, f));
    made = { duration: old.duration, bytes: old.bytes, input: old.input, badge: old.badge };
    console.log(`${id}: 前回と同じ元なので前回の版を使う`);
  } else {
    console.log(`${id}: ${r.label || ''}`);
    const snap = join(WORK, `${id}_src.mp4`);
    copyFileSync(video, snap);
    const info = probe(snap);
    if (!info.audio) console.log('  注意: 元の動画に音が無い');
    const b = badgeSpot(snap);
    const aud = info.audio ? MAIN.audio : 0;
    const out = join(tmp, `${id}.mp4`);
    let br = bitrateFor(MAIN.targetMB, info.duration, aud);
    let size = encode2pass(snap, out, br, aud, b);
    if (size > MAIN.maxMB * MB || size < MAIN.minMB * MB) {
      br = Math.floor(br * (MAIN.targetMB * MB) / size);
      size = encode2pass(snap, out, br, aud, b);
    }
    if (size > MAIN.maxMB * MB) throw new Error(`${id}.mp4 が ${(size / MB).toFixed(2)}MB で3MBを超える`);
    const outInfo = probe(out);
    run('ffmpeg', ['-y', '-v', 'error', '-sseof', '-0.3', '-i', snap, '-i', b.png, '-filter_complex', `[0:v]scale=${MAIN.w}:${MAIN.h}:flags=lanczos[s];[s][1:v]overlay=${b.x}:${b.y}[v]`, '-map', '[v]', '-frames:v', '1', '-q:v', '5', join(tmp, `${id}_poster.jpg`)]);
    const small = join(tmp, `${id}_input.jpg`);
    run('ffmpeg', ['-y', '-v', 'error', '-i', input, '-vf', "scale='if(gt(iw,ih),600,-2)':'if(gt(iw,ih),-2,600)':flags=lanczos", '-q:v', '5', small]);
    const inInfo = probeImage(small);
    rmSync(snap, { force: true });
    made = { duration: Math.round(outInfo.duration * 10) / 10, bytes: size, input: { w: inInfo.width, h: inInfo.height }, badge: b.id };
    console.log(`  ${outInfo.duration.toFixed(2)}秒  ${(size / MB).toFixed(2)}MB  札 ${b.id}`);
  }
  const sc = r.scores || {};
  return {
    id, industry: r.industry, label: text(r.label, 40), kind: text(r.kind, 20), condition: text(r.condition), say: text(r.say),
    type: text(r.type, 20), style: text(r.style, 20), mood: text(r.mood, 20),
    typeWord: TYPE_WORD[r.type] || '', design: designWord(r.type, r.style),
    ai: text(r.ai, 20), aiWord: AI_WORD[String(r.ai || '').toLowerCase()] || '',
    score, scores: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((k) => [k, Number(sc[k]) || 0])),
    good: text(r.good), weak: text(r.weak),
    ...made, src,
  };
}

function main() {
  const resultsFile = join(SRC, 'results.json');
  if (!existsSync(resultsFile)) throw new Error(`試した記録が無い: ${resultsFile}（引数か TRIED_SRC で場所を指す）。今の shelf/media/tried は残す`);
  let results;
  try { results = JSON.parse(readFileSync(resultsFile, 'utf8')); } catch (e) { throw new Error(`results.json が読めない（${e.message}）。今の版は残す`); }
  if (!Array.isArray(results) || !results.length) throw new Error('results.json が空か配列でない。今の版は残す');
  console.log(`試した記録: ${SRC}（${results.length}件）`);
  const prev = previous();
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const tmp = join(MEDIA, `.tmp-tried-${Date.now()}`);
  mkdirSync(tmp, { recursive: true });
  const items = [];
  const skipped = [];
  try {
    const seen = new Set();
    for (const r of results) {
      if (seen.has(r.id)) { console.log(`警告: id ${r.id} が2回あるので2回目を飛ばす`); continue; }
      seen.add(r.id);
      const it = buildOne(r, tmp, prev);
      if (it) items.push(it); else skipped.push(String(r.id));
    }
    if (!items.length) throw new Error('載せられる本が0本。今の版は残す');
    // 並び: 業種の分類の順にまとめ、分類の中は id 順（点の高い順にしない＝良い物だけ先に見せない）
    items.sort((a, b) => INDUSTRIES.indexOf(a.industry) - INDUSTRIES.indexOf(b.industry) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    for (const i of items) if (!i.aiWord) console.log(`${i.id}: 注意 ai「${i.ai}」が Codex・Claude のどちらでもない（作ったAIは出さない）`);
    const version = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    // 全部できてから置き換える（途中で失敗しても前の版は残る）
    rmSync(DEST, { recursive: true, force: true });
    renameSync(tmp, DEST);
    writeFileSync(LIST, `// tools/build-tried.mjs が書く。手で直さない\nwindow.SHELF_TRIED = ${JSON.stringify(items, null, 1)};\nwindow.SHELF_TRIED_VERSION = ${JSON.stringify(version)};\n`);
    const total = items.reduce((a, b) => a + b.bytes, 0);
    console.log(`できた: shelf/media/tried/（版 ${version}）  載った ${items.length}本  動画の合計 ${(total / MB).toFixed(1)}MB  一番大きい本 ${(Math.max(...items.map((i) => i.bytes)) / MB).toFixed(2)}MB${skipped.length ? `  飛ばした ${skipped.join('・')}` : ''}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(WORK, { recursive: true, force: true });
  }
}
try { main(); } catch (e) { console.error(e.message); process.exit(1); }

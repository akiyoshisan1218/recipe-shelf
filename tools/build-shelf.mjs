// 棚のページ（index.html）に載せる軽い版を作る。
//   node tools/build-shelf.mjs
// 下の SAMPLES の表（12業種の見本）から、shelf/media/ に次を作る:
//   <名前>.mp4         棚に置く版（720x1280・H.264・音つき・faststart・1本2〜4MB）
//   <名前>_hero.mp4    見出しで自動再生する小さい版（432x768・音なし・約1MB）
//   <名前>_poster.jpg  最後のコマ（720x1280）
//   <名前>_input.jpg   渡した画像の縮小版（長辺900px）
//   otoasobu.webp / otoasobu.png  案内役（幅600px）
//   manifest.js        棚の中身（表の文と、長さ・型・大きさ・版の印）。ページはこれだけを見て棚を組む
// out/<名前>.mp4 がまだ無い見本は飛ばして警告を出す（ある物だけで棚を作る）。後で走らせ直せば足される。
// out/ の動画は読むだけ。開いたまま変換せず、作業用の場所へ複製してから変換する（書き出し中の上書きを邪魔しない）。
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, mkdirSync, copyFileSync, renameSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickBadgeSpot } from './badge-spot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MEDIA = join(ROOT, 'shelf', 'media');
const WORK = join(ROOT, 'shelf', '.work');
// 案内役の元画像（切り抜き済みの大きい版）。環境変数 OTOASOBU_SRC で指したときだけ作り直す。無ければ shelf/media の今の版をそのまま使う
const OTOASOBU = process.env.OTOASOBU_SRC || '';

// 業種のくくり（絞り込みのボタン。並びもこの順）
const GROUPS = [
  { key: 'food', label: '飲食' },
  { key: 'beauty', label: '美容・健康' },
  { key: 'shop', label: 'お店・住まい' },
  { key: 'learn', label: '教室・催し・募集' },
];
// 棚に載せる見本（公開してよい物だけ。ここに無い out の動画は載せない）。動画は out/<id>.mp4、型は out/<id>.json の type
const SAMPLES = [
  { id: 'm01_workshop', genre: '催し', group: 'learn', title: '催しのチラシを動画に', input: 'samples/m01_workshop.png', say: 'これで告知動画を作って',
    alt: 'ワークショップの告知チラシ。題名、日時・会場・講師・料金の欄、内容の一覧と、スマホを持ったキャラクターの絵が入っている' },
  { id: 'm02_cake', genre: 'カフェ', group: 'food', title: '新作のケーキを動画に', input: 'samples/m02_cake.png', say: '新作のいちごショート、580円。土日限定。オトアソブ珈琲店',
    alt: '白い皿にのった、いちごのショートケーキの写真。文字は入っていない' },
  { id: 'm03_mug', genre: '雑貨店', group: 'shop', title: '手づくりの器を動画に', input: 'samples/m03_mug.png', say: '手づくりのマグカップ 2,800円 一点もの オトアソブ器店',
    alt: '木の棚に置かれた、手づくりの陶器のマグカップの写真。文字は入っていない' },
  { id: 'm04_bakery', genre: 'パン屋', group: 'food', title: '開店のお知らせを動画に', input: 'samples/m04_bakery.png', say: 'パン屋はじめました。朝7時から、火曜定休。オトアソブ製パン',
    alt: 'のれんのかかった、木の扉のパン屋の店先の写真。文字は入っていない' },
  { id: 'm05_ramen', genre: 'ラーメン店', group: 'food', title: '限定の一杯を動画に', input: 'samples/m05_ramen.png', say: '冬限定の味噌バターコーン、950円。11時から。麺処オトアソブ',
    alt: 'チャーシュー・コーン・ねぎ・煮たまごがのった、味噌ラーメンの写真。文字は入っていない' },
  { id: 'm06_bouquet', genre: '花屋', group: 'shop', title: '季節のブーケを動画に', input: 'samples/m06_bouquet.png', say: '季節のブーケ 3,300円 ご予約うけたまわります オトアソブ生花店',
    alt: 'クラフト紙で包んだ、ピンクと白のバラとかすみ草のブーケの写真。文字は入っていない' },
  { id: 'm07_nail', genre: 'ネイルサロン', group: 'beauty', title: '新しいデザインを動画に', input: 'samples/m07_nail.png', say: '冬の新デザイン フレンチネイル 6,600円 ネイルサロン オトアソブ',
    alt: '白いタオルの上の手。爪先が白いフレンチネイルの写真。文字は入っていない' },
  { id: 'm08_salon', genre: '美容室', group: 'beauty', title: 'リニューアルのお知らせを動画に', input: 'samples/m08_salon.png', say: '美容室オトアソブ リニューアルオープン。平日10時から19時、月曜定休',
    alt: '白い壁と木の扉の、美容室の店先の写真。ガラス越しに鏡といすが見える。文字は入っていない' },
  { id: 'm09_house', genre: '工務店', group: 'shop', title: '完成見学会のお知らせを動画に', input: 'samples/m09_house.png', say: '完成見学会 12月6日・7日 10時から16時 オトアソブ工務店',
    alt: '青空の下の、白とグレーの2階建ての新しい家の写真。文字は入っていない' },
  { id: 'm10_juku', genre: '学習塾', group: 'learn', title: '冬期講習のチラシを動画に', input: 'samples/m10_juku.png', say: 'これで告知動画を作って',
    alt: '学習塾の冬期講習のチラシ。対象の学年、期間、無料体験の案内と、ノートと鉛筆の絵が入っている' },
  { id: 'm11_seitai', genre: '整体院', group: 'beauty', title: 'キャンペーンのPOPを動画に', input: 'samples/m11_seitai.png', say: 'これで告知動画を作って',
    alt: '整体院の初回限定キャンペーンのPOP。料金と時間、予約優先の案内と、人の背中の絵が入っている' },
  { id: 'm12_recruit', genre: '飲食店', group: 'learn', title: 'スタッフ募集のチラシを動画に（ゲーム風）', input: 'samples/m12_recruit.png', say: 'これで告知動画を作って。ゲーム風で',
    alt: '食堂のスタッフ募集のチラシ。時給、働ける日数、未経験歓迎の案内と、エプロンとフライパンの絵が入っている' },
];
const MAIN = { w: 720, h: 1280, targetMB: 3.0, minMB: 2.0, maxMB: 4.0, audio: 96_000 };
const HERO = { w: 432, h: 768, targetMB: 0.9 };
const MB = 1024 * 1024;
// 「見本」の札（棚用の動画だけに焼き込む。out の元の動画には入れない）。置き場は動画ごとに tools/badge-spot.mjs が動画を見て選ぶ
// （左右の端に沿った候補のうち、動画の中で一番静かな所＝主役や字が通らない所。差が小さければ右上）。12本とも同じ決まり
const BUILD = join(ROOT, 'shelf', '_build'); // 書体の変換と札の画像を置く作業場所。公開する物に含めない
const FONT_WOFF2 = join(ROOT, 'lib', 'fonts', 'ZenMaruGothic-Bold.woff2');
const BADGE = { text: '見本', glyph: 0.017, top: 0.105, right: 0.035 }; // 字の高さ＝画面の高さの1.7%・上10%の線より下・端から3.5%内側（top・right は置き場が選べないときの既定）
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
const badges = {};
function badgeFor(W, H) {
  const key = `${W}x${H}`;
  if (badges[key]) return badges[key];
  mkdirSync(BUILD, { recursive: true });
  const ttf = join(BUILD, 'ZenMaruGothic-Bold.ttf');
  if (!existsSync(ttf)) run('python', ['-c', FONT_PY, FONT_WOFF2, ttf]);
  const png = join(BUILD, `badge_${H}.png`);
  const m = JSON.parse(run('python', ['-c', BADGE_PY, ttf, png, String(H), BADGE.text, String(BADGE.glyph)]));
  return (badges[key] = { png, x: Math.round(W - W * BADGE.right - m.w), y: Math.round(H * BADGE.top), ...m });
}
// 置き場（画面に対する割合の左上 spot）をこの大きさの画面の px にする
function badgeAt(W, H, spot) {
  const b = badgeFor(W, H);
  return spot ? { ...b, x: Math.round(spot.x * W), y: Math.round(spot.y * H) } : b;
}
// 動画を見て札の置き場を選ぶ（棚の版 MAIN の大きさの札で測る）。読めなければ既定の右上
function badgeSpotFor(file) {
  const b = badgeFor(MAIN.w, MAIN.h);
  try { return pickBadgeSpot(file, b.w / MAIN.w, b.h / MAIN.h); } catch (e) { console.log(`  注意: 札の置き場を選べない（${e.message}）。右上に置く`); return null; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
function probeImage(file) {
  return JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', file])).streams[0];
}

// 書き出し中でないか（2秒あけて大きさと時刻が変わらない）を見てから、作業用の場所へ複製する。だめなら null
async function snapshot(src, dest) {
  for (let tryNo = 1; tryNo <= 4; tryNo++) {
    try {
      const a = statSync(src);
      await sleep(2000);
      const b = statSync(src);
      if (a.size !== b.size || a.mtimeMs !== b.mtimeMs || a.size < 100_000) throw new Error('書き出し中らしい');
      copyFileSync(src, dest);
      return probe(dest);
    } catch (e) {
      console.log(`  待つ（${tryNo}回目・${e.message}）`);
      await sleep(10_000);
    }
  }
  return null;
}

// 長さから逆算したビットレートで2パス。書いた後に大きさを確かめ、外れたら比で直して1回だけ撃ち直す
function encode2pass(src, dest, { w, h, bitrate, audio, spot }) {
  const log = join(WORK, 'pass');
  const b = badgeAt(w, h, spot);
  const fc = `[0:v]scale=${w}:${h}:flags=lanczos[s];[s][1:v]overlay=${b.x}:${b.y},format=yuv420p[v]`;
  const common = ['-y', '-v', 'error', '-i', src, '-i', b.png, '-filter_complex', fc, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-b:v', String(bitrate), '-maxrate', String(Math.round(bitrate * 1.6)), '-bufsize', String(Math.round(bitrate * 2)), '-g', '60', '-passlogfile', log];
  run('ffmpeg', [...common, '-pass', '1', '-an', '-f', 'mp4', process.platform === 'win32' ? 'NUL' : '/dev/null']);
  const a = audio ? ['-map', '0:a?', '-c:a', 'aac', '-b:a', String(audio), '-ac', '2'] : ['-an'];
  run('ffmpeg', [...common, '-pass', '2', ...a, '-movflags', '+faststart', dest]);
  for (const f of readdirSync(WORK)) if (f.startsWith('pass')) rmSync(join(WORK, f), { force: true });
  return statSync(dest).size;
}
const bitrateFor = (targetMB, duration, audio = 0) => Math.max(200_000, Math.floor(((targetMB * MB * 8) / duration - audio) * 0.96));

function readSpec(id) {
  // kind: 画像の種類（game の見本を試すページで開くときに渡す）。入力の項目から決める: start・focus＝告知、door＝店、それ以外＝商品
  try { const j = JSON.parse(readFileSync(join(ROOT, 'out', `${id}.json`), 'utf8')); const kind = j.type !== 'game' ? j.type || 'notice' : j.start || j.focus ? 'notice' : j.door ? 'shop' : 'product'; return { type: j.type || 'notice', style: j.style || '', kind }; } catch { return null; }
}

async function buildSample(s, tmp) {
  const src = join(ROOT, 'out', `${s.id}.mp4`);
  if (!existsSync(src)) { console.log(`${s.id}: 警告 out/${s.id}.mp4 がまだ無いので飛ばす`); return null; }
  const spec = readSpec(s.id);
  const type = spec?.type;
  if (!spec) { console.log(`${s.id}: 警告 out/${s.id}.json が読めないので飛ばす`); return null; }
  console.log(`${s.id}: out/${s.id}.mp4（${type}）`);
  const snap = join(WORK, `${s.id}_src.mp4`);
  const info = await snapshot(src, snap);
  if (!info) { console.log(`${s.id}: 警告 書き出しが終わっていないらしいので飛ばす（後で走らせ直す）`); return null; }
  if (!info.audio) console.log('  注意: 元の動画に音が無い');
  const spot = badgeSpotFor(snap);
  if (spot) console.log(`  札の置き場 ${spot.id}`);

  let br = bitrateFor(MAIN.targetMB, info.duration, MAIN.audio);
  const main = join(tmp, `${s.id}.mp4`);
  const aud = info.audio ? MAIN.audio : 0;
  let size = encode2pass(snap, main, { ...MAIN, bitrate: br, audio: aud, spot });
  if (size < MAIN.minMB * MB || size > MAIN.maxMB * MB) {
    br = Math.floor(br * (MAIN.targetMB * MB) / size);
    size = encode2pass(snap, main, { ...MAIN, bitrate: br, audio: aud, spot });
  }
  if (size > MAIN.maxMB * MB) throw new Error(`${s.id}.mp4 が ${(size / MB).toFixed(2)}MB で大きすぎる`);
  const outInfo = probe(main);
  const heroSize = encode2pass(snap, join(tmp, `${s.id}_hero.mp4`), { ...HERO, bitrate: bitrateFor(HERO.targetMB, info.duration), audio: 0, spot });
  const poster = join(tmp, `${s.id}_poster.jpg`);
  const pb = badgeAt(MAIN.w, MAIN.h, spot);
  run('ffmpeg', ['-y', '-v', 'error', '-sseof', '-0.3', '-i', snap, '-i', pb.png, '-filter_complex', `[0:v]scale=${MAIN.w}:${MAIN.h}:flags=lanczos[s];[s][1:v]overlay=${pb.x}:${pb.y}[v]`, '-map', '[v]', '-frames:v', '1', '-q:v', '4', poster]);
  const input = join(tmp, `${s.id}_input.jpg`);
  run('ffmpeg', ['-y', '-v', 'error', '-i', join(ROOT, s.input), '-vf', "scale='if(gt(iw,ih),900,-2)':'if(gt(iw,ih),-2,900)':flags=lanczos", '-q:v', '4', input]);
  const inInfo = probeImage(input);
  rmSync(snap, { force: true });
  console.log(`  ${outInfo.duration.toFixed(2)}秒  棚 ${(size / MB).toFixed(2)}MB  見出し ${(heroSize / MB).toFixed(2)}MB`);
  const { input: _in, ...text } = s;
  return {
    ...text, type, style: spec.style, kind: spec.kind,
    duration: Math.round(outInfo.duration * 10) / 10,
    bytes: size, heroBytes: heroSize, posterBytes: statSync(poster).size, inputBytes: statSync(input).size,
    input: { w: inInfo.width, h: inInfo.height },
  };
}

async function main() {
  mkdirSync(MEDIA, { recursive: true });
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const tmp = join(MEDIA, `.tmp-${Date.now()}`);
  mkdirSync(tmp);
  const items = [];
  const missing = [];
  try {
    for (const s of SAMPLES) {
      const it = await buildSample(s, tmp);
      if (it) items.push(it); else missing.push(s.id);
    }
    if (OTOASOBU && existsSync(OTOASOBU)) {
      run('ffmpeg', ['-y', '-v', 'error', '-i', OTOASOBU, '-vf', 'scale=600:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '82', '-lossless', '0', join(tmp, 'otoasobu.webp')]);
      run('ffmpeg', ['-y', '-v', 'error', '-i', OTOASOBU, '-vf', 'scale=600:-2:flags=lanczos', '-compression_level', '9', join(tmp, 'otoasobu.png')]);
    } else if (!existsSync(join(MEDIA, 'otoasobu.png'))) {
      console.log('注意: 案内役の画像が無い（OTOASOBU_SRC で元画像を指す）');
    }
    const version = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    const manifest = { version, groups: GROUPS, items, missing };
    writeFileSync(join(tmp, 'manifest.js'), `// tools/build-shelf.mjs が書く。手で直さない\nwindow.SHELF_MEDIA = ${JSON.stringify(manifest, null, 2)};\n`);
    // 全部できてから置き換える（途中で失敗しても前の棚は残る）
    for (const f of readdirSync(tmp)) {
      const to = join(MEDIA, f);
      rmSync(to, { force: true });
      renameSync(join(tmp, f), to);
    }
    // 今回飛ばした k の見本の古い版を片づける（k??_ で始まる物だけ。try_*.jpg は試すページが使うので触らない）
    const keep = new Set(items.map((i) => i.id));
    for (const f of readdirSync(MEDIA)) {
      const m = f.match(/^((?:k|m)\d\d_[a-z]+)(?:_hero|_poster|_input)?\.(?:mp4|jpg)$/);
      if (m && !keep.has(m[1])) rmSync(join(MEDIA, f), { force: true });
    }
    console.log(`できた: shelf/media/（版 ${version}）  載った ${items.length}本${missing.length ? `  無かった ${missing.join('・')}` : ''}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(WORK, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });

// 棚の動画に焼く「見本」の札の置き場を、動画そのものを見て決める（tools/build-shelf.mjs が使う）。
// 決まり（12本とも同じ）: 動画を1秒に4コマ縮小して読み、候補の場所の「字や物の輪郭の多さ」（明るさの差の平均）を測る。
//   測る値: 一番にぎやかな瞬間（上位5%のコマ）・全体の平均・最後の1秒（棚の止め絵）。
//   1. 右上（上10%の線のすぐ下・前からの場所）。主役や字がはっきりかからなければここ
//   2. かかるときは上端の帯（右→左）。静かな所があればその順で最初の所、無ければ止め絵が静かな中で一番静かな所
//   3. それも駄目なら左上
//   4. それも駄目なら左右の端に沿って一番静かな所を探す。右側の縦 0.55〜0.9 は SNS のボタンの列なので使わない
// node tools/badge-spot.mjs out/m12_recruit.mp4   で選んだ場所と候補の点数を出す（読むだけ。何も書かない）
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GW = 270, GH = 480; // 測るときの縮小の大きさ（9:16）

function grayFrames(file, fps = 4) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${GW}:${GH}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
  if (r.status) throw new Error('動画を読めない: ' + String(r.stderr));
  const n = Math.floor(r.stdout.length / (GW * GH));
  const out = [];
  for (let i = 0; i < n; i++) out.push(r.stdout.subarray(i * GW * GH, (i + 1) * GW * GH));
  return out;
}
// 明るさの差（横と縦）の積分画像。矩形の輪郭の多さを速く測る
function edgeIntegral(g) {
  const I = new Float64Array((GW + 1) * (GH + 1));
  for (let y = 0; y < GH; y++) {
    let row = 0;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const dx = x + 1 < GW ? Math.abs(g[i + 1] - g[i]) : 0, dy = y + 1 < GH ? Math.abs(g[i + GW] - g[i]) : 0;
      row += dx + dy;
      I[(y + 1) * (GW + 1) + x + 1] = I[y * (GW + 1) + x + 1] + row;
    }
  }
  return I;
}
const sumRect = (I, x0, y0, x1, y1) => I[y1 * (GW + 1) + x1] - I[y0 * (GW + 1) + x1] - I[y1 * (GW + 1) + x0] + I[y0 * (GW + 1) + x0];

// 候補（画面に対する割合）。bw,bh は札の大きさ（割合）。right は右端からの余白
export function badgeCandidates(bw, bh, side = 0.035) {
  const out = [];
  // 上10%の線より上（棚はSNSの画面ではないので使ってよいが、線の下が静かならそちらを選ぶよう少し不利にする）
  for (const y of [0.035, 0.06]) {
    out.push({ id: `R${y.toFixed(3)}`, x: 1 - side - bw, y, pref: 0.5 });
    out.push({ id: `L${y.toFixed(3)}`, x: side, y, pref: 0.52 });
  }
  for (let y = 0.105; y + bh <= 0.865; y += 0.03) {
    out.push({ id: `R${y.toFixed(3)}`, x: 1 - side - bw, y, pref: (y - 0.105) * 0.6 });
    out.push({ id: `L${y.toFixed(3)}`, x: side, y, pref: 0.02 + (y - 0.105) * 0.6 });
  }
  return out;
}
// 選ぶ。返すのは画面に対する割合の左上 {x, y} と点数の表
export function pickBadgeSpot(file, bw, bh) {
  const frames = grayFrames(file).map(edgeIntegral);
  const pad = 0.03; // 札のまわり（画面の幅の3%）も静かであること（字や札の縁のすぐ脇に置かない）
  const scored = badgeCandidates(bw, bh).map((c) => {
    const x0 = Math.max(0, Math.floor((c.x - pad) * GW)), x1 = Math.min(GW - 1, Math.ceil((c.x + bw + pad) * GW));
    const y0 = Math.max(0, Math.floor((c.y - pad * 0.56) * GH)), y1 = Math.min(GH - 1, Math.ceil((c.y + bh + pad * 0.56) * GH));
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    const v = frames.map((I) => sumRect(I, x0, y0, x1, y1) / area).sort((a, b) => a - b);
    const p90 = v[Math.min(v.length - 1, Math.floor(v.length * 0.95))];
    const mean = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
    // 最後の1秒（棚の止め絵・サムネになる締め）は別に見る
    const tail = frames.slice(-4).map((I) => sumRect(I, x0, y0, x1, y1) / area);
    const end = Math.max(0, ...tail);
    // 明るさの差の平均は 0〜約30。好みの順は差が 0.6 くらいまでの小さな寄せ
    return { ...c, p90: +p90.toFixed(2), mean: +mean.toFixed(2), end: +end.toFixed(2), score: +(p90 + 0.5 * mean + end + c.pref * 4).toFixed(3) };
  });
  const by = (id) => scored.find((c) => c.id === id);
  // はっきりかかる: 一番にぎやかな瞬間の値が 12 を超える、または止め絵の値が 5 を超える
  const clear = (c) => c && c.p90 <= 12 && c.end <= 5;
  const done = (c, rule) => ({ x: c.x, y: c.y, id: c.id, rule, table: [...scored].sort((a, b) => a.score - b.score) });
  const tr = by('R0.105');
  if (clear(tr)) return done(tr, '右上');
  const band = ['R0.035', 'R0.060', 'L0.035', 'L0.060'].map(by);
  const okBand = band.find(clear);
  if (okBand) return done(okBand, '上端の帯');
  const soft = band.filter((c) => c.end <= 5 && c.mean <= 16).sort((a, b) => a.score - b.score)[0];
  if (soft) return done(soft, '上端の帯（一番静かな所）');
  const tl = by('L0.105');
  if (clear(tl)) return done(tl, '左上');
  const rest = scored.filter((c) => c.y >= 0.105 && !(c.id[0] === 'R' && c.y + bh > 0.55 && c.y < 0.9)).sort((a, b) => a.score - b.score);
  return done(rest[0], '探した');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const f = process.argv[2];
  if (!f) { console.log('node tools/badge-spot.mjs <動画>'); process.exit(0); }
  // 棚の札の大きさ（720x1280 で約 70x40px）を割合で
  const r = pickBadgeSpot(resolve(process.cwd(), f), 0.1, 0.031);
  console.log(`選んだ場所 ${r.id}（x ${r.x.toFixed(3)} / y ${r.y.toFixed(3)}・${r.rule}）`);
  console.log(r.table.slice(0, 6).map((c) => `  ${c.id} p90 ${c.p90} 平均 ${c.mean} 点 ${c.score}`).join('\n'));
  const tr = r.table.find((c) => c.id === 'R0.105');
  if (tr) console.log(`  （右上 R0.105: p90 ${tr.p90} 平均 ${tr.mean} 点 ${tr.score}）`);
}

// shop の決め技（noren・album・layers）が共通で使う下ごしらえ。types/shop.js は import しない（循環させない）。
// 入力の整理・尺と締めの時刻・カメラの小道具・締めへの受け渡し・札の置き場選び。最上位で document に触らない。
import { clamp, textUnits } from '../kit.js';
import { tagBlock, splitValue } from '../parts.js';
import { drawClosing, closeNeed, closeLayout } from '../closing.js';
import { durationFor, normRect, normCommon, camRect, rectOnScreen, overlap, inflate } from '../photo.js';

export const SHOP_STYLES = ['noren', 'album', 'layers'];
export const shopStyleOf = (input) => (input && SHOP_STYLES.includes(input.style) ? input.style : 'shutter');

// types/shop.js の normInput と同じ決まり
export function normShop(input = {}) {
  const C = normCommon(input);
  const s = C.subject;
  const door = normRect(input.door, { x: s.x + s.w * 0.4, y: s.y + s.h * 0.55, w: s.w * 0.2, h: s.h * 0.45 });
  const details = (input.details || []).filter((r) => r && typeof r === 'object').slice(0, 2).map((r) => normRect(r, { w: 0.2, h: 0.15 }));
  const avoid = (Array.isArray(input.avoid) ? input.avoid : []).filter((r) => r && typeof r === 'object').slice(0, 3).map((r) => normRect(r, { w: 0.1, h: 0.1 }));
  return { ...C, door, details, avoid, nd: details.length, start: C.subject, style: shopStyleOf(input) };
}
// 尺と締めに入る時刻（今の shop と同じ式）
export function baseTimes(I) {
  const D = durationFor(I.np);
  const closeLen = clamp(closeNeed(I), 2.6, 4);
  return { D, tClose: D - closeLen };
}
export const layoutOf = (w, h) => { const u = Math.min(w, h); return { w, h, u, cap: (2.9 * w) / 1080 }; };

// 範囲 r を中心に、倍率 s で、画面の (ax,ay) に置く。写真が画面を覆うように注視点を寄せる
export function frameCam(A, r, s, ax, ay, w, h) {
  s = Math.max(s, Math.max(w / A.iw, h / A.ih));
  const iw = A.iw * s, ih = A.ih * s;
  const cx = clamp(r.x + r.w / 2, ax / iw, 1 - (w - ax) / iw);
  const cy = clamp(r.y + r.h / 2, ay / ih, 1 - (h - ay) / ih);
  return { cx, cy, s, ax, ay, r: 0 };
}
export function coverClamp(A, L, c) {
  const iw = A.iw * c.s, ih = A.ih * c.s;
  return { ...c, cx: clamp(c.cx, c.ax / iw, 1 - (L.w - c.ax) / iw), cy: clamp(c.cy, c.ay / ih, 1 - (L.h - c.ay) / ih) };
}

// 札などの置き場を選ぶ。cands: 画面の矩形（body）の候補。protAt(t) → [[画面の矩形, 重み], ...]。times: 点検する時刻
export function pickSpots(cands, n, protAt, times, L, extraCost = () => 0) {
  const chosen = [];
  const maxA = Math.max(...cands.map((c) => c.w * c.h));
  const protList = times.map((t) => protAt(t));
  for (let k = 0; k < n; k++) {
    let best = null;
    cands.forEach((cd, ci) => {
      if (chosen.some((c) => overlap(inflate(c, L.u * 0.02), cd) > 0)) return;
      let hit = 0;
      protList.forEach((pl) => pl.forEach(([r, wt]) => { hit += overlap(inflate(r, L.u * 0.012), cd) * wt; }));
      const area = cd.w * cd.h;
      const cost = (3 * hit) / Math.max(1, protList.length) / area + 0.9 * (1 - area / maxA) + 0.002 * ci + extraCost(cd, k, chosen);
      if (!best || cost < best.cost) best = { ...cd, cost, hit: hit / Math.max(1, protList.length) };
    });
    if (!best) best = { ...cands[k % cands.length], cost: 1e9, hit: 1e9 };
    chosen.push(best);
  }
  return chosen;
}
// 札を何枚かまとめて選ぶ（1枚ずつ先に決めると、1枚目が広い所を取って2枚目がのれん・鉢植えの上しか残らないことがある）。
// costs[k][i]: 札 k を候補 i に置く値段（Infinity は置けない）。clash(i, j): 候補 i と j を同時に使えない。合計が一番安い組を返す（候補の番号の列）
export function jointPick(costs, clash, top = 22) {
  const n = costs.length;
  if (!n) return [];
  const order = costs.map((row) => row.map((c, i) => [c, i]).filter(([c]) => Number.isFinite(c)).sort((a, b) => a[0] - b[0]).slice(0, top));
  let best = null;
  const cur = [];
  const rec = (k, sum) => {
    if (best && sum >= best.sum) return;
    if (k === n) { best = { sum, pick: cur.slice() }; return; }
    for (const [c, i] of order[k]) {
      if (best && sum + c >= best.sum) break;
      if (cur.some((j) => j === i || clash(i, j))) continue;
      cur.push(i); rec(k + 1, sum + c); cur.pop();
    }
  };
  rec(0, 0);
  return best ? best.pick : null;
}
// pickSpots のまとめて選ぶ版。specs[k] = { protAt(t), times, extra(cd) }（札 k ごとに見る時刻が違う）。clash(a, b): 2つの候補を同時に置けないか
export function pickSpotsJoint(cands, specs, L, clash = (a, b) => overlap(inflate(a, L.u * 0.02), b) > 0) {
  const maxA = Math.max(...cands.map((c) => c.w * c.h));
  const hits = [];
  const costs = specs.map((sp) => {
    const protList = sp.times.map((t) => sp.protAt(t));
    const hk = [];
    const row = cands.map((cd, ci) => {
      let hit = 0;
      protList.forEach((pl) => pl.forEach(([r, wt]) => { hit += overlap(inflate(r, L.u * 0.012), cd) * wt; }));
      const area = cd.w * cd.h;
      hk.push(hit / Math.max(1, protList.length));
      const ex = sp.extra ? sp.extra(cd) : 0;
      return ex >= 1e5 ? Infinity : (3 * hit) / Math.max(1, protList.length) / area + 0.9 * (1 - area / maxA) + 0.002 * ci + ex;
    });
    hits.push(hk);
    return row;
  });
  const pick = jointPick(costs, (i, j) => clash(cands[i], cands[j]) || clash(cands[j], cands[i]));
  if (!pick) return specs.map((_, k) => ({ ...cands[k % cands.length], cost: 1e9, hit: 1e9 }));
  return pick.map((i, k) => ({ ...cands[i], cost: costs[k][i], hit: hits[k][i] }));
}
// 置き場の選び直しを毎コマ繰り返さない（入力と画面の大きさが同じなら同じ答え）
const spotCache = new Map();
export function cachedSpots(key, make) {
  if (spotCache.has(key)) return spotCache.get(key);
  const v = make();
  if (spotCache.size > 64) spotCache.delete(spotCache.keys().next().value);
  spotCache.set(key, v);
  return v;
}
export const spotKey = (tag, input, L, A) => tag + '|' + L.w + 'x' + L.h + '|' + A.iw + 'x' + A.ih + '|' + JSON.stringify({ ...input, image: typeof input.image === 'string' ? input.image : 0 });
export const protRects = (A, cam, I) => [[rectOnScreen(A, cam, I.door), 6], ...I.details.map((d) => [rectOnScreen(A, cam, d), 1.5]), ...I.avoid.map((r) => [rectOnScreen(A, cam, r), 4])];

// 締め（types/shop.js の締めと同じ置き方）。from は締めに入る直前の画面上の写真の矩形
export function closeShop(ctx, { A, L, P, I, lt, from, overPhoto }) {
  const { w, h } = L;
  const rs = [I.door, ...I.details];
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y)), x1 = Math.max(...rs.map((r) => r.x + r.w)), y1 = Math.max(...rs.map((r) => r.y + r.h));
  const mx = 0.04, my = 0.05;
  const focus = { x: clamp(x0 - mx), y: clamp(y0 - my), w: Math.min(1, x1 + mx) - clamp(x0 - mx), h: Math.min(1, y1 + my) - clamp(y0 - my) };
  let sub = focus;
  if (I.title || I.np) {
    const G = closeLayout(ctx, { w, h }, { ...I, subject: focus }, A, { nameHero: true });
    if (G.b < 0.06 * L.u) { const d = I.door; sub = { x: clamp(d.x - d.w * 0.3), y: clamp(d.y - d.h * 0.15), w: Math.min(1 - clamp(d.x - d.w * 0.3), d.w * 1.6), h: Math.min(1 - clamp(d.y - d.h * 0.15), d.h * 1.25) }; }
  }
  drawClosing(ctx, { A, L: { w, h, u: L.u }, P, I: { ...I, subject: sub }, lt, from, opts: { nameHero: true, ...(overPhoto ? { overPhoto } : {}) } });
}
export { camRect };

// 札の中身。長い要点は2行に割った組みも試し、字が大きい方を使う（字は変えず改行だけ）
const NL = String.fromCharCode(10);
export function tagFit(ctx, M, p, maxW, maxH, big, u, opts = {}) {
  let c = tagBlock(ctx, M, p, maxW, maxH, big, u, opts);
  const n = textUnits(p.value);
  if (n > 5 && !p.value.includes(NL)) {
    const c2 = tagBlock(ctx, M, { ...p, value: splitValue(p.value, Math.ceil(n / 2)).join(NL) }, maxW, maxH, big, u, opts);
    if (c2.lines.length > 1 && c2.s > c.s * 1.08) c = c2;
  }
  return c;
}

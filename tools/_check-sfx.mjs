// shelf/try-sfx.js（ブラウザ用の写し）が tools/sfx.mjs と同じ音を出すかを全サンプルで比べる。
import { synth as A } from './sfx.mjs';
import { synth as B } from '../shelf/try-sfx.js';
import NOTICE from '../types/notice.js';
import * as N from '../types/notice.js';
import * as P from '../types/product.js';
import * as S from '../types/shop.js';
import { readFileSync } from 'node:fs';
let worst = 0, n = 0;
for (const [mod, f] of [[N, 'm01_workshop'], [P, 'm02_cake'], [P, 'm03_mug'], [S, 'm04_bakery']]) {
  for (const mood of ['yasashii', 'genki', 'joushitsu']) {
    const j = { ...JSON.parse(readFileSync(new URL(`../out/${f}.json`, import.meta.url), 'utf8')), mood };
    const cues = mod.cues(j); const D = typeof mod.default.duration === 'function' ? mod.default.duration(j) : mod.default.duration;
    const a = A(cues, D), b = B(cues, D);
    let d = a.length === b.length ? 0 : Infinity;
    for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    worst = Math.max(worst, d); n += a.length;
    console.log(f, mood, 'cues', cues.length, 'D', D, 'maxdiff', d);
  }
}
console.log('全体の最大差', worst, 'サンプル数', n);

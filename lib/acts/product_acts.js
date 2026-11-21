// product の決め技の一覧（入力の style で選ぶ。無い・知らない名前なら types/product.js の slam）。
// 各決め技は draw(ctx, t, env, TL)・cues(input, TL)・checkTimes(input, TL) を持つ。TL は slam の時刻表（締めに入る時刻を同じにするため）
import * as reveal from './product_reveal.js';
import * as stamp from './product_stamp.js';
import * as layers from './product_layers.js';
export const ACTS = { reveal, stamp, layers };
import * as photoSplit from './photo_split.js'; // split（色面で割る）: photo_split.js の product
ACTS.split = photoSplit.product;
import * as photoBigtype from './photo_bigtype.js'; // bigtype（文字が主役）: photo_bigtype.js の product
ACTS.bigtype = photoBigtype.product;
export const STYLES = ['slam', 'layers', 'stamp', 'reveal'];
export const actOf = (input) => (input && Object.prototype.hasOwnProperty.call(ACTS, input.style) ? ACTS[input.style] : null);
import * as photoCards from './photo_cards.js'; ACTS.cards = photoCards; // cards（カードを並べる）: photo_cards.js（product と shop で共通）

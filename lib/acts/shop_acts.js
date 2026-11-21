// shop の決め技の索引。input.style が noren・album・layers のときだけ別の動きを返す（無い・知らない値は null＝今のシャッター）
import * as noren from './shop_noren.js';
import * as album from './shop_album.js';
import * as layers from './shop_layers.js';
const ACTS = { noren, album, layers };
import * as photoSplit from './photo_split.js'; // split（色面で割る）: photo_split.js の shop
ACTS.split = photoSplit.shop;
import * as photoBigtype from './photo_bigtype.js'; // bigtype（文字が主役）: photo_bigtype.js の shop
ACTS.bigtype = photoBigtype.shop;
export const shopAct = (input) => (input && Object.prototype.hasOwnProperty.call(ACTS, input.style) ? ACTS[input.style] : null);
import * as photoCards from './photo_cards.js'; ACTS.cards = photoCards; // cards（カードを並べる）: photo_cards.js（product と shop で共通）

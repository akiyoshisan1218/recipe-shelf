// notice の決め技の一覧（入力の style で選ぶ。無い・知らない名前なら types/notice.js の zoom）。
// 各決め技は draw(ctx, t, { w, h, I, M, TL, P, A })・cues(I, TL)・checkTimes(I, TL) を持つ。
// I と TL は types/notice.js の normInput・timeline の結果（締めに入る時刻 TL.tClose と尺 TL.D は zoom と同じ）
import * as list from './notice_list.js';
import * as book from './notice_book.js';
import * as pop from './notice_pop.js';
export const ACTS = { list, book, pop };
export const STYLES = ['zoom', 'list', 'book', 'pop'];
export const actOf = (input) => (input && Object.prototype.hasOwnProperty.call(ACTS, input.style) ? ACTS[input.style] : null);

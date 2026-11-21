// 自分の画像で試すページの動き。動画の絵は types/*.js と lib/ をそのまま呼ぶだけ（見た目はここで変えない）。
// 外へは何も送らない。読むのは同じ場所の types・lib・shelf/media だけで、入れた画像は端末の中で描いて保存するだけ。
import NOTICE, { cues as noticeCues } from '../types/notice.js';
import PRODUCT, { cues as productCues } from '../types/product.js';
import SHOP, { cues as shopCues } from '../types/shop.js';
import GAME, { cues as gameCues } from '../types/game.js';
import { photoLook } from '../lib/look.js';
import { loadFonts, fontsReady } from '../lib/fonts.js';
import { sfxTrack, aacSupported, encodeAac, SR } from './try-audio.js';

const fontsLoaded = loadFonts().catch((e) => console.error('書体を読み込めない', e));
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const cv = $('cv');
const ctx = cv.getContext('2d');
const SIZES = { '9:16': [1080, 1920], '1:1': [1080, 1080] };
const TYPES = { notice: NOTICE, product: PRODUCT, shop: SHOP };
const CUES = { notice: noticeCues, product: productCues, shop: shopCues }; // 効果音の打点（型の名前付きの書き出し）
const FIELDS = ['hook', 'title', 'p1', 'p2', 'p3', 'name', 'cta'];

// ---------- 種類ごとの欄と見本の文 ----------
// labels は動画の札に出る見出し（型に渡す points[].label）。fields は欄の名前。text は自分の画像を入れたときの例（架空）
const KINDS = {
  notice: {
    labels: ['日時', '会場', '料金'],
    fields: { hook: '最初に出る言葉', title: '催しの名前', p1: '日時（いつ）', p2: '会場（どこで）', p3: '料金（いくら）', name: '主催の名前', cta: '最後に出る呼びかけ' },
    note: '文字の入った画像なら、チラシ・バナー・お店のPOPなど何でも使えます。',
    text: { hook: '参加者募集', title: 'オトアソブ写真教室', p1: '12月14日（日）\n10:00〜12:00', p2: 'オトアソブ教室の2階', p3: '参加費 1,000円', name: 'オトアソブ写真部', cta: '申し込みはプロフィールのリンクから' },
    samples: ['flyer'],
  },
  product: {
    labels: ['いくら', 'いつ', ''],
    fields: { hook: '最初に出る言葉', title: '商品の名前', p1: '値段', p2: 'いつ（期間など）', p3: 'ひとこと', name: 'お店の名前', cta: '最後に出る呼びかけ' },
    note: '商品が写真の真ん中にあると、きれいに仕上がります。',
    text: { hook: '新作', title: 'いちごショート', p1: '580円', p2: '土日限定', p3: '', name: 'オトアソブ珈琲店', cta: '' },
    samples: ['cake', 'mug'],
  },
  shop: {
    labels: ['いつ', '', 'どこで'],
    fields: { hook: '最初に出る言葉', title: 'お店の名前', p1: '営業時間', p2: 'お休みの日など', p3: '場所', name: 'ほかに添える名前', cta: '最後に出る呼びかけ' },
    note: 'お店の入口が写っている写真だと、入口へ歩いて近づくように動きます。',
    text: { hook: 'パン屋\nはじめました', title: 'オトアソブ製パン', p1: '朝7時から', p2: '火曜定休', p3: '', name: '', cta: '' },
    samples: ['shop'],
  },
};
// 見本の画像。棚の見本（out/m01〜m04 の json）に近い文・雰囲気・色・見せ場の場所
const SAMPLES = {
  flyer: {
    kind: 'notice', label: 'チラシ', thumb: 'shelf/media/m01_workshop_input.jpg', src: 'shelf/media/try_event_flyer.jpg', mood: 'genki',
    colors: { bg: '#FFF5F8', ink: '#012F68', accent: '#E10F5D' },
    text: { hook: 'スマホ1台で\nAI動画デビュー', title: 'Muse動画生成\nワークショップ', p1: '2026年11月21日（土）\n19:00〜20:30', p2: 'イザナギ商店', p3: '2000円', name: 'イザナギ商店 ×\nオトアソブ生成AI 共同主催', cta: '初心者歓迎！\n持ち物：スマホ' },
    rects: {
      start: { x: 0.1465, y: 0.4688, w: 0.3223, h: 0.1693 },
      focus: [{ x: 0.5156, y: 0.4401, w: 0.459, h: 0.0768 }, { x: 0.5156, y: 0.5163, w: 0.33, h: 0.0501 }, { x: 0.5156, y: 0.6185, w: 0.26, h: 0.056 }],
    },
  },
  cake: {
    kind: 'product', label: 'ケーキ', thumb: 'shelf/media/m02_cake_input.jpg', src: 'shelf/media/try_cake.jpg', mood: 'yasashii',
    colors: { bg: '#FBF5EE', ink: '#4A2C1F', accent: '#B6171B' },
    text: { hook: '新作', title: 'いちごショート', p1: '580円', p2: '土日限定', p3: '', name: 'オトアソブ珈琲店', cta: '' },
    rects: {
      subject: { x: 0.1, y: 0.28, w: 0.75, h: 0.53 },
      details: [{ x: 0.2, y: 0.58, w: 0.55, h: 0.19 }, { x: 0.62, y: 0.37, w: 0.22, h: 0.13 }, { x: 0.4, y: 0.28, w: 0.3, h: 0.18 }],
    },
  },
  mug: {
    kind: 'product', label: 'マグカップ', thumb: 'shelf/media/m03_mug_input.jpg', src: 'shelf/media/try_mug.jpg', mood: 'joushitsu',
    colors: { bg: '#F6F0E6', ink: '#3B2A1E', accent: '#5E7468' },
    text: { hook: '一点もの', title: '手づくりのマグカップ', p1: '2,800円', p2: '', p3: '', name: 'オトアソブ器店', cta: '' },
    rects: {
      subject: { x: 0.11, y: 0.26, w: 0.38, h: 0.49 },
      details: [{ x: 0.24, y: 0.46, w: 0.24, h: 0.16 }, { x: 0.24, y: 0.6, w: 0.24, h: 0.15 }, { x: 0.11, y: 0.33, w: 0.14, h: 0.31 }],
    },
  },
  shop: {
    kind: 'shop', label: 'パン屋', thumb: 'shelf/media/m04_bakery_input.jpg', src: 'shelf/media/try_shopfront.jpg', mood: 'joushitsu',
    colors: { bg: '#F8F2E7', ink: '#33261C', accent: '#8A4F22' },
    text: { hook: 'パン屋\nはじめました', title: 'オトアソブ製パン', p1: '朝7時から', p2: '火曜定休', p3: '', name: '', cta: '' },
    rects: {
      avoid: [{ x: 0.48, y: 0.455, w: 0.395, h: 0.095 }, { x: 0.3, y: 0.325, w: 0.515, h: 0.085 }],
      subject: { x: 0.06, y: 0.06, w: 0.9, h: 0.78 },
      door: { x: 0.475, y: 0.54, w: 0.19, h: 0.26 },
      details: [{ x: 0.13, y: 0.47, w: 0.33, h: 0.24 }, { x: 0.68, y: 0.55, w: 0.19, h: 0.12 }],
    },
  },
};
const DEFAULT_SUBJECT = { x: 0.15, y: 0.2, w: 0.7, h: 0.6 }; // lib/photo.js と同じ（何も指さないときの主役）

// ---------- 画面のデザイン（型の input.style。RECIPE.md 2章） ----------
// id '' は style を書かないときの画面。stamp・layers・shutter は載せない（試すページでは選ばせない）。
// 最後の 'game' は style ではなく型（types/game.js）。画像の種類の入力（rects・欄）をそのまま渡す
// fig は小さな模式図（SVG）。外部の画像は使わない
const FIG = {
  slam: '<rect class="ph" x="9" y="13" width="22" height="28" rx="2" transform="rotate(-9 20 27)"/><path class="o" d="M5 9l4 4M35 9l-4 4M20 4v5"/><rect class="k" x="9" y="48" width="22" height="6" rx="1.5"/>',
  reveal: '<rect class="ph" x="5" y="8" width="30" height="40"/><circle class="k" cx="20" cy="24" r="3"/><path class="k" d="M5 8h8q-4 20 0 40H5z"/><path class="k" d="M35 8h-8q4 20 0 40h8z"/><rect class="ln" x="11" y="52" width="18" height="4" rx="1"/>',
  cards: '<rect class="ph" x="5" y="10" width="14" height="18" rx="3"/><rect class="ph" x="21" y="10" width="14" height="18" rx="3"/><rect class="ph" x="5" y="30" width="14" height="18" rx="3"/><rect class="ph o" x="21" y="30" width="14" height="18" rx="3"/><rect class="ln" x="9" y="52" width="22" height="4" rx="1"/>',
  bigtype: '<rect class="sf" x="3" y="3" width="34" height="58" rx="3"/><text class="big" x="20" y="44" text-anchor="middle">あ</text>',
  split: '<path class="ph" d="M3 3h34v26L3 43z"/><circle class="k" cx="26" cy="15" r="4"/><path class="k" d="M3 43L37 29v32H3z"/><rect class="wt" x="8" y="47" width="16" height="4" rx="1"/><rect class="wt" x="8" y="54" width="10" height="3" rx="1"/>',
  shutter: '<rect class="ph" x="6" y="12" width="28" height="40"/><rect class="ln" x="16" y="34" width="8" height="18"/><rect class="k" x="6" y="12" width="28" height="16"/><path class="wl" d="M6 16h28M6 20h28M6 24h28"/><path class="o" d="M20 8V3M17 6l3-3 3 3"/>',
  album: '<rect class="pr" x="5" y="10" width="20" height="22" transform="rotate(-10 15 21)"/><rect class="ph" x="8" y="13" width="14" height="13" transform="rotate(-10 15 21)"/><rect class="pr" x="14" y="30" width="20" height="22" transform="rotate(8 24 41)"/><rect class="ph" x="17" y="33" width="14" height="13" transform="rotate(8 24 41)"/>',
  noren: '<rect class="ph" x="6" y="8" width="28" height="48"/><rect class="ln" x="13" y="30" width="14" height="26"/><path class="k" d="M4 8h32v20H4z"/><path class="wl" d="M12.5 13v15M20 13v15M27.5 13v15"/>',
  zoom: '<rect class="ph" x="6" y="7" width="28" height="44" rx="1"/><rect class="ln" x="10" y="13" width="20" height="5"/><rect class="ln" x="10" y="24" width="14" height="3"/><rect class="ln" x="10" y="31" width="17" height="3"/><path class="o" d="M7 21v-3h3M30 18h3v3M33 34v3h-3M10 37H7v-3"/><rect class="k" x="6" y="54" width="28" height="5" rx="1"/>',
  list: '<rect class="ph" x="9" y="5" width="22" height="22" rx="1" transform="rotate(-6 20 16)"/><circle class="k" cx="9" cy="35" r="3"/><rect class="ln" x="14" y="33" width="21" height="4" rx="1"/><circle class="k" cx="9" cy="44" r="3"/><rect class="ln" x="14" y="42" width="17" height="4" rx="1"/><circle class="k" cx="9" cy="53" r="3"/><rect class="ln" x="14" y="51" width="19" height="4" rx="1"/>',
  book: '<rect class="ph" x="11" y="10" width="18" height="28" rx="1"/><path class="o" d="M16 40v6M24 40v6"/><path class="k" d="M3 48q8.5-5 17 0q8.5-5 17 0v8q-8.5-5-17 0q-8.5-5-17 0z"/>',
  pop: '<rect class="sf" x="3" y="3" width="34" height="58" rx="3"/><rect class="k" x="7" y="9" width="26" height="8" rx="2" transform="rotate(-6 20 13)"/><rect class="k" x="10" y="20" width="20" height="8" rx="2" transform="rotate(5 20 24)"/><rect class="ph" x="11" y="34" width="18" height="22" rx="1" transform="rotate(-4 20 45)"/><path class="o" d="M7 38l3 2M33 38l-3 2"/>',
  game: '<rect class="k" x="5" y="3" width="30" height="58" rx="5"/><rect class="scr" x="9" y="8" width="22" height="24" rx="1"/><rect class="ph" x="12" y="11" width="16" height="11"/><rect class="wt" x="12" y="25" width="16" height="4"/><path class="wt" d="M11 42h3v-3h3v3h3v3h-3v3h-3v-3h-3z"/><circle class="wt" cx="27" cy="41" r="2.4"/><circle class="wt" cx="31" cy="46" r="2.4"/>',
};
const ST = {
  slam: { name: '板がドン', note: '写真の板が滑ってきて当たり、くるっと回って裏に値段が出ます。迷ったらこれ。' },
  reveal: { name: '幕があく', note: '幕が左右に開いて、写真が現れます。「新作」「入荷」などのお披露目に。幕には「最初に出る言葉」が入ります。' },
  cards: { name: 'カード', note: '角の丸いカードを並べて、見どころを入れ替えながら見せます。細かい所に見どころがある物に。' },
  bigtype: { name: '大きな文字', note: '画面いっぱいの大きな文字の形から、写真がのぞきます。「最初に出る言葉」が2〜4字のときに向いています。' },
  split: { name: 'ななめ割り', note: '画面を斜めに分けて、色の面に文字、もう片方に写真。値段や名前を大きく見せたいときに。' },
  shutter: { name: 'シャッター', note: 'シャッターが上がってお店が現れ、入口へ近づきます。迷ったらこれ。' },
  album: { name: '写真を置く', note: '机の上に、お店の写真のプリントを1枚ずつ置いていきます。落ち着いた紹介に。' },
  noren: { name: 'のれん', note: '「最初に出る言葉」を染めたのれんをくぐって、店先へ。飲食・和のお店に。' },
  zoom: { name: '寄って指す', note: '文字の所へ順に寄って、枠で指します。迷ったらこれ。' },
  list: { name: '番号で並べる', note: '傾けたチラシの下に、番号つきの帯で要点を1行ずつ並べます。要点が2〜3個のときに。' },
  book: { name: '飛び出す本', note: '開いた本から、チラシが看板のように立ち上がります。教室・催し・子ども向けに。' },
  pop: { name: 'はずむ文字', note: '大きな文字が弾んで、チラシがドンと落ちてきます。セール・募集など勢いのある告知に。' },
  game: { name: 'ゲーム画面風', note: '携帯ゲーム機で遊ぶ、昔のRPGの画面のように見せます。この画面では「雰囲気」（字の形）は見た目に出ません。' },
};
// 種類ごとに出すデザイン。[style の値, 図と名前の鍵]。'' が基本（style を書かない）
const STYLES = {
  product: [['', 'slam'], ['reveal', 'reveal'], ['cards', 'cards'], ['bigtype', 'bigtype'], ['split', 'split']],
  shop: [['', 'shutter'], ['album', 'album'], ['noren', 'noren'], ['cards', 'cards'], ['bigtype', 'bigtype'], ['split', 'split']],
  notice: [['', 'zoom'], ['list', 'list'], ['book', 'book'], ['pop', 'pop']],
};
const hasStyle = (k, s) => STYLES[k].some(([v]) => v === s);

// ---------- 状態 ----------
let kind = 'notice';
let EVENT = NOTICE;
let mood = 'yasashii';
let style = '';         // 画面のデザイン（'' は基本）
let game = false;       // ゲーム画面風（型を game にする）
let format = '9:16';
let image = null, imageName = '', sampleId = null;
let rects = {};         // 型に渡す場所（subject・details・door・avoid・focus・start）。空なら型の既定
let picked = null;      // 主役の場所を指で選んだか（'tap' | 'drag' | null）
let state = {};
let colors = { bg: '#F4EFE6', ink: '#111111', accent: '#E8452C' };
let busy = false;
let textFromSample = false; // 欄の文が見本の文のまま（自分の画像に替えたら種類の例文に戻す）
const saved = {};       // 種類ごとに打った文（種類を行き来しても消えない）
let canAac = false;

const durOf = (inp) => (typeof EVENT.duration === 'function' ? EVENT.duration(inp) : EVENT.duration);
const typeName = () => (game ? 'game' : kind);   // 実際に描く型
const typeObj = () => (game ? GAME : TYPES[kind]);
const cuesOf = (inp) => (game ? gameCues : CUES[kind])(inp);

function input() {
  const L = KINDS[kind].labels;
  const pts = [[L[0], 'p1'], [L[1], 'p2'], [L[2], 'p3']]
    .map(([label, id]) => ({ label, value: $(id).value.trim() })).filter((p) => p.value);
  return {
    type: typeName(), ...(!game && style ? { style } : {}), image, colors: { ...colors }, mood,
    hook: $('hook').value.trim(), title: $('title').value.trim(), points: pts,
    name: $('name').value.trim(), cta: $('cta').value.trim(),
    ...JSON.parse(JSON.stringify(rects)),
  };
}
// 点検の道具（tools/record-test.mjs・try-check.mjs）が使う口。画像の中身は出さず名前だけ
window.__recipe = {
  input: () => ({ ...input(), image: imageName || null }),
  useUrl: async (url, name) => { await setImage(await bitmapFrom(await (await fetch(url)).blob()), name || url, null); },
  useSample: (id) => useSample(id),
  setKind: (k) => setKind(k),
  setMood: (m) => setMood(m),
  setStyle: (s) => setStyle(s),
  styleNow: () => (game ? 'game' : style),
  styleList: () => [...STYLES[kind].map(([v]) => v), 'game'],
  // 保存の書き出しと同じ道（裏の canvas に型の draw）で時刻 t のコマを描き、縮めた画素を返す
  probeAt: (t) => probeFrame(t),
  pickAt: (u, v) => pickRect(u, v, u, v, 'tap'),
  pickRect: (u0, v0, u1, v1) => pickRect(u0, v0, u1, v1, 'drag'),
  frameAt: (t) => { paused = true; pausedT = t; dirty = true; },
};

// ---------- 欄 ----------
function autoGrow(el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 3}px`; }
function setText(obj) {
  for (const id of FIELDS) { const el = $(id); el.value = obj[id] ?? ''; autoGrow(el); }
  dirty = true;
  updateLen();
}
function readText() { return Object.fromEntries(FIELDS.map((id) => [id, $(id).value])); }
for (const id of FIELDS) {
  $(id).addEventListener('input', (e) => { autoGrow(e.target); textFromSample = false; dirty = true; updateLen(); });
}
window.addEventListener('resize', () => FIELDS.forEach((id) => autoGrow($(id))));
function updateLen() {
  const D = durOf(input());
  $('lenNote').textContent = `いまの長さは ${D} 秒です。日時や値段などの欄が多いほど、少し長くなります（10〜15秒）。`;
}

// ---------- 種類 ----------
async function setKind(k) {
  if (!TYPES[k] || busy) return;
  if (k === kind) return;
  saved[kind] = { text: readText(), fromSample: textFromSample };
  const keepImage = image && (!sampleId || SAMPLES[sampleId].kind === k);
  kind = k;
  if (!hasStyle(k, style)) style = ''; // この種類で使えないデザインは基本にもどす
  EVENT = typeObj();
  for (const b of $('kind').children) b.setAttribute('aria-checked', String(b.dataset.k === k));
  const K = KINDS[k];
  for (const id of FIELDS) $('l-' + id).textContent = K.fields[id];
  $('kindNote').textContent = K.note;
  renderSamples();
  renderStyles();
  syncUrl();
  if (!keepImage && sampleId) {
    // 前の種類の見本の画像は、この種類の見本に置き換える
    await useSample(K.samples[0]);
    return;
  }
  const s = saved[k];
  if (s) { setText(s.text); textFromSample = s.fromSample; } else { setText(K.text); textFromSample = false; }
  if (!sampleId) { rects = {}; picked = null; }
  state = image ? (await EVENT.setup(input())) || {} : {};
  restart();
  updateSubjectUI();
}
$('kind').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) setKind(b.dataset.k); });
radioKeys($('kind'), (b) => setKind(b.dataset.k));

// ---------- 見本の画像 ----------
function renderSamples() {
  const box = $('samples');
  box.textContent = '';
  for (const id of KINDS[kind].samples) {
    const S = SAMPLES[id];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 't-sample'; b.dataset.s = id;
    b.setAttribute('aria-pressed', String(sampleId === id));
    const img = document.createElement('img');
    img.src = S.thumb; img.alt = ''; img.loading = 'lazy'; img.width = 96; img.height = 100;
    b.append(img, document.createTextNode(S.label));
    b.setAttribute('aria-label', `見本の画像（${S.label}）で試す`);
    b.addEventListener('click', () => useSample(id));
    box.appendChild(b);
  }
}
async function useSample(id) {
  const S = SAMPLES[id];
  if (!S || busy) return;
  if (S.kind !== kind) {
    saved[kind] = { text: readText(), fromSample: textFromSample };
    kind = S.kind;
    if (!hasStyle(kind, style)) style = '';
    EVENT = typeObj();
    for (const b of $('kind').children) b.setAttribute('aria-checked', String(b.dataset.k === kind));
    for (const f of FIELDS) $('l-' + f).textContent = KINDS[kind].fields[f];
    $('kindNote').textContent = KINDS[kind].note;
    renderStyles();
    syncUrl();
  }
  setStatus('見本の画像を読みこんでいます…');
  const bmp = await bitmapFrom(await (await fetch(S.src)).blob());
  sampleId = id;
  rects = JSON.parse(JSON.stringify(S.rects));
  picked = null;
  setText(S.text); textFromSample = true;
  setMood(S.mood, true);
  await setImage(bmp, S.src.split('/').pop(), S.colors);
  renderSamples();
}

// ---------- 画像 ----------
async function bitmapFrom(blob) {
  // スマホの写真は向きの情報どおりに起こす
  return createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(blob));
}
async function setImage(bmp, name, presetColors) {
  const first = !image;
  image = bmp; imageName = name || '';
  colors = presetColors ? { ...presetColors } : photoLook(bmp).colors;
  for (const k of ['bg', 'ink', 'accent']) $('c-' + k).value = colors[k];
  state = (await EVENT.setup(input())) || {};
  $('screen').classList.remove('is-empty');
  $('play').hidden = false;
  $('save').disabled = false;
  setStatus('');
  restart();
  updateSubjectUI();
  if (first || !inView($('screen'))) $('stage').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}
async function fromFile(f) {
  if (!f || !f.type.startsWith('image/') || busy) return;
  let bmp;
  try { bmp = await bitmapFrom(f); } catch { setStatus('この画像は読みこめませんでした。JPEG か PNG の画像を選んでください。'); return; }
  sampleId = null; rects = {}; picked = null;
  if (textFromSample) { setText(KINDS[kind].text); textFromSample = false; }
  await setImage(bmp, f.name, null);
  renderSamples();
}
$('file').addEventListener('change', (e) => { fromFile(e.target.files[0]); e.target.value = ''; });
const screen = $('screen');
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); screen.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) screen.classList.remove('drag'); }));
document.addEventListener('drop', (e) => fromFile(e.dataTransfer.files[0]));

// ---------- 雰囲気 ----------
function setMood(m, quiet) {
  if (busy && !quiet) return;
  if (!['yasashii', 'genki', 'joushitsu'].includes(m)) return;
  mood = m;
  for (const b of $('mood').children) b.setAttribute('aria-checked', String(b.dataset.m === m));
  dirty = true;
  if (!quiet) restart();
  updateLen();
}
$('mood').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMood(b.dataset.m); });
radioKeys($('mood'), (b) => setMood(b.dataset.m));

// ---------- 画面のデザイン ----------
// 並びは今の種類のデザイン＋最後に「ゲーム画面風」。選んだ物は URL（?type=・?style=）にも写す（そのまま開き直せる）
function renderStyles() {
  const box = $('style');
  box.textContent = '';
  for (const [v, key] of [...STYLES[kind], ['game', 'game']]) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.st = v;
    b.innerHTML = `<svg class="t-fig" viewBox="0 0 40 64" width="34" height="54" aria-hidden="true" focusable="false"><rect class="fr" x="1" y="1" width="38" height="62" rx="4"/>${FIG[key]}</svg>`
      + `<span class="t-style-name">${ST[key].name}</span>${v === '' ? '<span class="t-style-tag">基本</span>' : ''}`;
    box.appendChild(b);
  }
  markStyles();
}
function markStyles() {
  const now = game ? 'game' : style;
  for (const b of $('style').children) b.setAttribute('aria-checked', String(b.dataset.st === now));
  const key = game ? 'game' : STYLES[kind].find(([v]) => v === style)[1];
  $('styleNote').textContent = ST[key].note;
  $('moodNote').textContent = game ? 'ゲーム画面風では、雰囲気を選んでも見た目は変わりません。' : '';
}
async function setStyle(v, quiet) {
  if (busy && !quiet) return;
  const g = v === 'game';
  if (!g && !hasStyle(kind, v)) return;
  const typeChanged = g !== game;
  game = g; style = g ? style : v;
  // 型が game とほかで入れ替わるときは、型の準備（game はドットの書体）をやり直す
  // （準備が済むまでは前の型で描き続け、型と準備の結果を同時に入れ替える）
  if (typeChanged) {
    const next = typeObj();
    const st = image ? (await next.setup(input())) || {} : {};
    if (typeObj() !== next) return; // 待つ間に別の物が選ばれた
    EVENT = next; state = st;
  }
  markStyles();
  syncUrl();
  dirty = true;
  if (!quiet) restart();
  updateLen();
}
$('style').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) setStyle(b.dataset.st); });
radioKeys($('style'), (b) => setStyle(b.dataset.st));
function syncUrl() {
  const u = new URL(location.href);
  if (game) { u.searchParams.set('type', 'game'); if (kind === 'notice') u.searchParams.delete('kind'); else u.searchParams.set('kind', kind); u.searchParams.delete('style'); }
  else { u.searchParams.set('type', kind); u.searchParams.delete('kind'); if (style) u.searchParams.set('style', style); else u.searchParams.delete('style'); }
  if (u.href !== location.href) history.replaceState(null, '', u.href);
}

// ---------- 色・形 ----------
for (const k of ['bg', 'ink', 'accent']) $('c-' + k).addEventListener('input', (e) => { colors[k] = e.target.value; dirty = true; });
$('c-bg').value = colors.bg; $('c-ink').value = colors.ink; $('c-accent').value = colors.accent;
function setFormat(f) {
  if (busy || !SIZES[f]) return;
  format = f; [cv.width, cv.height] = SIZES[f];
  screen.dataset.fmt = f;
  for (const b of $('fmt').children) b.setAttribute('aria-checked', String(b.dataset.f === f));
  dirty = true;
}
$('fmt').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) setFormat(b.dataset.f); });
radioKeys($('fmt'), (b) => setFormat(b.dataset.f));

// 選ぶボタンの並びを矢印キーで動かす
function radioKeys(group, pick) {
  group.addEventListener('keydown', (e) => {
    const list = [...group.querySelectorAll('[role=radio]')];
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const b = list[(i + d + list.length) % list.length];
    b.focus(); pick(b);
  });
}

// ---------- 主役の場所（商品・店の写真だけ） ----------
// 商品: タップした所を中心に subject を置く（端に近いほど小さくして、タップした所が中心からずれないようにする）。なぞると囲んだ範囲が subject
// 店  : 寄っていく先は door なので、タップした所を中心に door を置く。なぞると囲んだ範囲が door
const pick = $('pick'), pickcv = $('pickcv'), pickbox = $('pickbox');
function centered(u, v, hw, hh) {
  const a = Math.max(0.03, Math.min(hw, u, 1 - u)), b = Math.max(0.03, Math.min(hh, v, 1 - v));
  return { x: +(u - a).toFixed(4), y: +(v - b).toFixed(4), w: +(2 * a).toFixed(4), h: +(2 * b).toFixed(4) };
}
function pickRect(u0, v0, u1, v1, how) {
  if (busy || !image || kind === 'notice') return;
  const cl = (x) => Math.min(1, Math.max(0, x));
  u0 = cl(u0); v0 = cl(v0); u1 = cl(u1); v1 = cl(v1);
  const key = kind === 'shop' ? 'door' : 'subject';
  let r;
  if (how === 'drag') {
    const minW = kind === 'shop' ? 0.08 : 0.15;
    let x = Math.min(u0, u1), y = Math.min(v0, v1), w = Math.abs(u1 - u0), h = Math.abs(v1 - v0);
    if (w < minW) { x = cl(x + w / 2 - minW / 2); w = minW; }
    if (h < minW) { y = cl(y + h / 2 - minW / 2); h = minW; }
    r = { x: +Math.min(x, 1 - w).toFixed(4), y: +Math.min(y, 1 - h).toFixed(4), w: +w.toFixed(4), h: +h.toFixed(4) };
  } else {
    r = kind === 'shop' ? centered(u0, v0, 0.1, 0.13) : centered(u0, v0, 0.3, 0.27);
  }
  rects = { ...rects, [key]: r };
  // 商品の見せ場（details）は主役から自動で決め直す（前の写真の場所を引きずらない）
  if (kind === 'product') delete rects.details;
  picked = how;
  dirty = true; restart();
  drawPickBox();
}
function currentBox() {
  if (kind === 'shop') {
    if (rects.door) return rects.door;
    const s = rects.subject || DEFAULT_SUBJECT; // types/shop.js の door の既定と同じ式
    return { x: s.x + s.w * 0.4, y: s.y + s.h * 0.55, w: s.w * 0.2, h: s.h * 0.45 };
  }
  return rects.subject || DEFAULT_SUBJECT;
}
function drawPickBox() {
  const r = currentBox();
  const W = pickcv.clientWidth, H = pickcv.clientHeight;
  Object.assign(pickbox.style, { left: `${r.x * W}px`, top: `${r.y * H}px`, width: `${r.w * W}px`, height: `${r.h * H}px` });
}
function updateSubjectUI() {
  const on = !!image && kind !== 'notice';
  $('s-subject').hidden = !on;
  $('stage').classList.toggle('has-subject', on);
  if (!on) return;
  $('subject-say').textContent = kind === 'shop'
    ? 'お店の入口（いちばん見せたい所）が真ん中にないときは、下の写真でそこをタップしてください。'
    : '商品が真ん中にないときは、下の写真で商品をタップしてください。指でなぞって囲むこともできます。';
  const maxW = Math.min(pick.parentElement.clientWidth || 300, 280), maxH = window.innerWidth >= 900 ? 170 : 220;
  const k = Math.min(maxW / image.width, maxH / image.height);
  const w = Math.round(image.width * k), h = Math.round(image.height * k);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  pickcv.width = Math.round(w * dpr); pickcv.height = Math.round(h * dpr);
  pickcv.style.width = `${w}px`; pickcv.style.height = `${h}px`;
  pickcv.getContext('2d').drawImage(image, 0, 0, pickcv.width, pickcv.height);
  drawPickBox();
}
{
  let down = null;
  const at = (e) => { const b = pickcv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  pickcv.addEventListener('pointerdown', (e) => { if (busy) return; down = { p: at(e), id: e.pointerId }; pickcv.setPointerCapture(e.pointerId); });
  pickcv.addEventListener('pointermove', (e) => {
    if (!down) return;
    const [u, v] = at(e), [u0, v0] = down.p;
    const W = pickcv.clientWidth, H = pickcv.clientHeight;
    if (Math.hypot((u - u0) * W, (v - v0) * H) > 10) {
      down.drag = true;
      Object.assign(pickbox.style, { left: `${Math.min(u, u0) * W}px`, top: `${Math.min(v, v0) * H}px`, width: `${Math.abs(u - u0) * W}px`, height: `${Math.abs(v - v0) * H}px` });
    }
  });
  pickcv.addEventListener('pointerup', (e) => {
    if (!down) return;
    const [u, v] = at(e), [u0, v0] = down.p;
    if (down.drag) pickRect(u0, v0, u, v, 'drag'); else pickRect(u, v, u, v, 'tap');
    down = null;
  });
  pickcv.addEventListener('pointercancel', () => { down = null; drawPickBox(); });
}
$('pickreset').addEventListener('click', () => {
  if (busy) return;
  if (sampleId) rects = JSON.parse(JSON.stringify(SAMPLES[sampleId].rects)); else rects = {};
  picked = null; dirty = true; restart(); drawPickBox();
});
// パソコン幅では右の動画の欄を画面の高さに収めたいので、主役の欄を左の「画像を入れる」の下へ移す（スマホでは動画のすぐ下）
const wide = window.matchMedia('(min-width: 900px)');
function placeSubject() {
  const box = $('s-subject');
  const home = wide.matches ? $('s-image') : $('stage');
  if (box.parentElement !== home) home.appendChild(box);
  if (image && kind !== 'notice') updateSubjectUI();
  // 画面のデザインも、パソコン幅では左の「画像の種類」の下へ（右の動画を見ながら選べる）。スマホでは雰囲気のすぐ下
  const design = $('s-style');
  const dHome = wide.matches ? $('s-kind') : $('stage');
  if (design.parentElement !== dHome) { if (wide.matches) dHome.appendChild(design); else $('moodNote').after(design); }
}
wide.addEventListener('change', placeSubject);
placeSubject();
window.addEventListener('resize', () => { if (image && kind !== 'notice') updateSubjectUI(); });

// ---------- 再生 ----------
let t0 = performance.now();
let paused = reduce, pausedT = 0, dirty = true;
function restart() { t0 = performance.now(); dirty = true; if (paused) pausedT = stillT(); }
// 止めているときに見せるコマ: 最後のコマ（文字がそろった締めの絵）
function stillT() { return Math.max(0, durOf(input()) - 0.05); }
function setPaused(p) {
  paused = p;
  const b = $('play');
  b.classList.toggle('is-paused', p);
  b.querySelector('.t-play-txt').textContent = p ? '再生する' : 'とめる';
  b.setAttribute('aria-label', p ? '動画を再生する' : '動画をとめる');
  if (p) { pausedT = lastT; dirty = true; } else { t0 = performance.now() - lastT * 1000; }
}
$('play').addEventListener('click', () => setPaused(!paused));
let lastT = 0;
const mini = $('mini'), minictx = $('minicv').getContext('2d');
let stageSeen = true;
new IntersectionObserver((es) => { for (const e of es) stageSeen = e.isIntersecting; showMini(); }, { threshold: 0.15 }).observe(screen);
const textCard = $('s-text');
let textSeen = false;
new IntersectionObserver((es) => { for (const e of es) textSeen = e.isIntersecting; showMini(); }, { threshold: 0 }).observe(textCard);
function showMini() { mini.hidden = !(image && !stageSeen && textSeen && window.innerWidth < 900); }
mini.addEventListener('click', () => $('stage').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }));
function inView(el) { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; }

function frame(now) {
  requestAnimationFrame(frame);
  if (busy) return;
  const inp = input();
  const D = durOf(inp);
  if (paused && !dirty) return;
  const t = paused ? Math.min(pausedT, D - 0.01) : ((now - t0) / 1000) % D;
  lastT = t;
  dirty = false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.save();
  EVENT.draw(ctx, t, { w: cv.width, h: cv.height, input: inp, state });
  ctx.restore();
  $('bar').style.width = `${(t / D) * 100}%`;
  if (!mini.hidden) {
    const mw = 108, mh = Math.round((108 * cv.height) / cv.width);
    if (minictx.canvas.height !== mh) minictx.canvas.height = mh;
    minictx.drawImage(cv, 0, 0, mw, mh);
  }
}

// ---------- 保存 ----------
// WebCodecs で t=0, 1/30, … を1コマずつ描いて符号化し mp4 に詰める（実時間で録らないのでコマが落ちない）。
// 音は型の cues() に合わせた効果音を AAC で入れる（作れない端末では音なし）。WebCodecs が無いブラウザは canvas を実時間で録画する（音なし）
const FPS = 30;
function setStatus(s) { $('status').textContent = s; }
function lockUI(on) {
  busy = on;
  document.body.classList.toggle('is-busy', on);
  for (const el of document.querySelectorAll('.t-kinds button, .t-moods button, .t-styles button, .t-fmts button, .t-sample, #file, .t-fields textarea, #pickreset, .t-colors input')) el.disabled = on;
  $('save').disabled = on || !image;
  $('save').textContent = on ? '書き出し中…' : '動画を保存する';
}
function download(blob, ext, method, audio) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${kind}${game ? '_game' : style ? '_' + style : ''}_${format.replace(':', 'x')}.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  setStatus(`保存しました（${audio ? '効果音つき' : '音なし'}・${(blob.size / 1e6).toFixed(1)}MB）。端末の「ダウンロード」に入っています。`);
  window.__lastRecording = {
    type: blob.type, size: blob.size, ext, method, kind, model: typeName(), style: game ? 'game' : style, mood, duration: durOf(input()),
    audio: audio || null, rects: JSON.parse(JSON.stringify(rects)), probe: probe || null, name: a.download,
  };
}
// 点検用: 縮めた画素（27×48 か 27×27）。書き出しの途中のコマと、同じ時刻を probeFrame で描いた物を比べる
const PW = 27;
function shrink(src) {
  const s = document.createElement('canvas'); s.width = PW; s.height = Math.round((PW * src.height) / src.width);
  const x = s.getContext('2d'); x.drawImage(src, 0, 0, s.width, s.height);
  return Array.from(x.getImageData(0, 0, s.width, s.height).data);
}
function probeFrame(t) {
  const off = document.createElement('canvas'); off.width = cv.width; off.height = cv.height;
  const o = off.getContext('2d');
  o.save(); EVENT.draw(o, t, { w: off.width, h: off.height, input: input(), state }); o.restore();
  return shrink(off);
}
let probe = null;

async function encodeFrames(withAudio) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  const W = cv.width, H = cv.height;
  const inp = input();
  const D = durOf(inp), N = Math.round(D * FPS);
  let config = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032']) {
    const c = { codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS };
    try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) { config = c; break; } } catch { /* 次を試す */ }
  }
  if (!config) return null;
  const { Muxer, ArrayBufferTarget } = await import('../lib/vendor/mp4-muxer.mjs');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    ...(withAudio ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: SR } } : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  let audio = null;
  if (withAudio) {
    setStatus('効果音を作っています…');
    await new Promise((r) => setTimeout(r, 0));
    const cues = cuesOf(inp);
    const { buf, lufs } = sfxTrack(cues, D);
    const info = await encodeAac(buf, muxer);
    audio = { codec: 'aac', cues: cues.length, lufs: +lufs.toFixed(1), ...info };
  }
  let fail = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { fail = e; } });
  enc.configure(config);
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const octx = off.getContext('2d');
  for (let i = 0; i < N; i++) {
    if (fail) throw fail;
    octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, W, H);
    octx.save(); EVENT.draw(octx, i / FPS, { w: W, h: H, input: inp, state }); octx.restore();
    if (i === Math.floor(N / 2)) probe = { t: i / FPS, data: shrink(off) };
    const vf = new VideoFrame(off, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    enc.encode(vf, { keyFrame: i % 60 === 0 });
    vf.close();
    while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4));
    if (i % 15 === 0) {
      const p = Math.round((i / N) * 100);
      setStatus(`書き出し中 ${p}%（この画面のまま、少しお待ちください）`);
      $('bar').style.width = `${p}%`;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await enc.flush();
  enc.close();
  if (fail) throw fail;
  muxer.finalize();
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), audio };
}

const MIMES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const WARM_MS = Number(Q.get('warm') ?? 1200);
function recordRealtime() {
  return new Promise((resolve) => {
    if (!cv.captureStream || typeof MediaRecorder === 'undefined') { setStatus('このブラウザは動画の保存に対応していません。パソコンの Chrome か Edge でお試しください。'); resolve(); return; }
    const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const inp = input(), D = durOf(inp);
    const stream = cv.captureStream(FPS);
    const r = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10_000_000 } : {});
    const chunks = [];
    let start = 0, warm = true;
    r.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      const type = r.mimeType || mime || 'video/webm';
      download(new Blob(chunks, { type }), type.includes('mp4') ? 'mp4' : 'webm', 'MediaRecorder', null);
      resolve();
    };
    const tick = (now) => {
      const t = warm ? 0 : Math.min(D, (now - start) / 1000);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.save(); EVENT.draw(ctx, t, { w: cv.width, h: cv.height, input: inp, state }); ctx.restore();
      setStatus(warm ? '録画の準備中…' : `録画中 ${t.toFixed(1)} / ${D} 秒`);
      if (!warm && t >= D) { setTimeout(() => r.state === 'recording' && r.stop(), 120); return; }
      requestAnimationFrame(tick);
    };
    // 録画の立ち上がりでコマが捨てられることがあるので、始めてすぐ一時停止し、助走してから再開して時計を動かす
    r.start(1000); r.pause();
    requestAnimationFrame(tick);
    setTimeout(() => { warm = false; start = performance.now(); r.resume(); }, WARM_MS);
  });
}

$('save').addEventListener('click', async () => {
  if (busy || !image) return;
  lockUI(true);
  probe = null;
  try {
    if (Q.get('rec') !== 'realtime') {
      let out = null;
      if (canAac && Q.get('audio') !== 'off') {
        try { out = await encodeFrames(true); } catch (e) { console.warn('効果音つきで書き出せなかったので、音なしで書き出します', e); out = null; }
      }
      if (!out) {
        try { out = await encodeFrames(false); } catch (e) { console.warn('WebCodecs で書き出せなかったので実時間の録画に切り替えます', e); out = null; }
      }
      if (out) { download(out.blob, 'mp4', 'WebCodecs', out.audio); return; }
    }
    await recordRealtime();
  } finally {
    lockUI(false);
    restart();
  }
});

// ---------- 始める ----------
{
  // ?type=notice|product|shop|game。game のときの画像の種類は ?kind=（無ければ告知）。?style= はその種類のデザインか game
  const k = Q.get('type'), s = Q.get('style');
  const isKind = (x) => ['notice', 'product', 'shop'].includes(x);
  game = k === 'game' || s === 'game';
  const start = isKind(k) ? k : (k === 'game' && isKind(Q.get('kind')) ? Q.get('kind') : 'notice');
  kind = start;
  style = !game && s && hasStyle(start, s) ? s : '';
  EVENT = typeObj();
  renderStyles();
  if (Q.has('style') || Q.has('kind')) syncUrl(); // 使えない名前などは URL からも直す
  for (const b of $('kind').children) b.setAttribute('aria-checked', String(b.dataset.k === start));
  for (const id of FIELDS) $('l-' + id).textContent = KINDS[start].fields[id];
  $('kindNote').textContent = KINDS[start].note;
  setText(KINDS[start].text);
  saved[start] = null;
  renderSamples();
  $('screen').classList.add('is-empty');
  setPaused(reduce);
}
aacSupported().then((ok) => {
  canAac = ok && typeof VideoEncoder !== 'undefined' && Q.get('audio') !== 'off';
  $('soundNote').textContent = canAac
    ? '保存する動画には、見本と同じ効果音が入ります（音楽は入りません）。'
    : 'このブラウザでは、保存できる動画は音なしになります。';
});
await fontsLoaded;
requestAnimationFrame(frame);
window.__recipe.fontsReady = fontsReady;
window.__ready = true;

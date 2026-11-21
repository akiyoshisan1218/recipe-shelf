// 試すページ（try.html）の点検。画面写真（幅390px・1280px × 3種類、見本の画像を入れた状態）と、動きの確かめを一度にやる。
// node tools/try-check.mjs            → shelf/_check/try_*.png と shelf/_check/try_check.json
// 確かめること: 種類で見本の文が変わる／雰囲気で絵が変わる／打つと絵が変わる／主役の場所をタップすると型の subject・door が変わり絵が変わる／
//               横のはみ出し・44px 未満のタップ先／棚の「この形で試す」から種類が選ばれて来る・「見本にもどる」で戻る／外への通信が0／動きを減らす設定で止まる
// 6. 画面のデザイン: 型×全 style とゲーム画面風を1つずつ選び、絵が基本と変わる／URL の ?type=・?style= で開ける／
//    保存（WebCodecs・効果音つき）に同じデザインが通る（書き出し途中のコマ＝同じ時刻を描いたコマ）／保存の音が tools/sfx.mjs と同じ。
//    画面写真は out/_fix/try_*.png
// node tools/try-check.mjs --styles   → 6 だけ（全部で数分かかる）
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { serve, launch } from './render.mjs';
import { synth as synthNode } from './sfx.mjs';
import { synth as synthPage } from '../shelf/try-sfx.js';
import * as N from '../types/notice.js';
import * as P from '../types/product.js';
import * as S from '../types/shop.js';
import * as G from '../types/game.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'shelf', '_check');
const FIX = join(ROOT, 'out', '_fix');
const ONLY = process.argv.includes('--styles');
mkdirSync(OUT, { recursive: true });
mkdirSync(FIX, { recursive: true });
const { server, port } = await serve();
const BASE = `http://127.0.0.1:${port}`;
const browser = await launch();
const report = { external: [], errors: [], checks: {} };
const ok = (k, v, detail) => { report.checks[k] = { ok: !!v, ...(detail !== undefined ? { detail } : {}) }; console.log(v ? 'OK ' : 'NG ', k, detail !== undefined ? JSON.stringify(detail) : ''); };

async function open(vp, url, extra = {}) {
  const mobile = vp.width < 900;
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, ...extra });
  const page = await ctx.newPage();
  page.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) report.external.push(r.url()); });
  page.on('pageerror', (e) => report.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text()); });
  await page.goto(BASE + url);
  return { ctx, page };
}
const ready = (page) => page.waitForFunction(() => window.__ready === true);
// canvas の中身の指紋（縮めて画素を足し合わせる）
const sig = (page) => page.evaluate(() => {
  const c = document.getElementById('cv'); const s = document.createElement('canvas'); s.width = 54; s.height = Math.round(54 * c.height / c.width);
  const x = s.getContext('2d'); x.drawImage(c, 0, 0, s.width, s.height);
  return Array.from(x.getImageData(0, 0, s.width, s.height).data);
});
const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return +(d / a.length).toFixed(2); };
const still = async (page, t) => { await page.evaluate((tt) => window.__recipe.frameAt(tt), t); await page.waitForTimeout(400); return sig(page); };

// ---------- 1. 画面写真（3種類 × 2幅） ----------
const SAMPLE_OF = { notice: 'flyer', product: 'cake', shop: 'shop' };
if (!ONLY) for (const vp of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  for (const kind of ['notice', 'product', 'shop']) {
    const { ctx, page } = await open(vp, `/try.html?type=${kind}`);
    await ready(page);
    const checked = await page.$eval('#kind [aria-checked=true]', (b) => b.dataset.k);
    ok(`type=${kind} で ${kind} が選ばれている（${vp.width}px）`, checked === kind, checked);
    if (vp.width === 390) {
      // 画像を入れる前の1画面目
      await page.screenshot({ path: join(OUT, `try_390_${kind}_before.png`) });
    }
    await page.click(`.t-sample[data-s="${SAMPLE_OF[kind]}"]`);
    await page.waitForFunction(() => window.__recipe.input().image);
    await page.waitForTimeout(1600);
    if (vp.width === 390) {
      // 画像を入れた直後に見える画面（自動で動画の所へ移る）
      await page.screenshot({ path: join(OUT, `try_390_${kind}_after.png`) });
      const vis = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight }; });
      ok(`画像を入れた直後に動画が画面内（${kind}）`, vis.top >= 0 && vis.bottom <= vis.vh, vis);
      const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      ok(`横のはみ出しなし（390px・${kind}）`, over.sw <= over.cw, over);
      const small = await page.evaluate(() => [...document.querySelectorAll('button, a, input, textarea, summary, label.btn')]
        .filter((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !(e.type === 'file') && !e.closest('[hidden]') && !e.classList.contains('skip'); })
        .map((e) => { const r = e.getBoundingClientRect(); return { el: (e.id || e.className || e.tagName).toString().slice(0, 30), txt: (e.textContent || '').trim().slice(0, 14), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((o) => o.h < 44 || o.w < 44));
      ok(`44px 未満のタップ先なし（${kind}）`, small.length === 0, small);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(OUT, `try_${vp.width}_${kind}.png`), fullPage: true });
    if (vp.width >= 900) await page.screenshot({ path: join(OUT, `try_${vp.width}_${kind}_view.png`) });
    const sc = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return +(r.height / r.width).toFixed(3); });
    ok(`動画の縦横の比が正しい（${vp.width}px・${kind}）`, Math.abs(sc - 16 / 9) < 0.02, sc);
    await ctx.close();
  }
}

// ---------- 2. 動きの確かめ（1280px） ----------
if (!ONLY) {
  const { ctx, page } = await open({ width: 1280, height: 900 }, '/try.html');
  await ready(page);
  // 種類で見本の文が変わる（画像を入れる前）
  const texts = {};
  for (const k of ['notice', 'product', 'shop']) {
    await page.evaluate((kk) => window.__recipe.setKind(kk), k);
    await page.waitForTimeout(100);
    texts[k] = await page.evaluate(() => ({ hook: document.getElementById('hook').value, title: document.getElementById('title').value, p1: document.getElementById('p1').value, p2: document.getElementById('p2').value, labelP1: document.getElementById('l-p1').textContent }));
  }
  ok('種類で見本の文と欄の名前が変わる', texts.notice.title !== texts.product.title && texts.product.title !== texts.shop.title && texts.product.labelP1 === '値段', texts);
  // 見本の画像を選ぶと、その見本の文が入る
  await page.evaluate(() => window.__recipe.useSample('mug'));
  await page.waitForTimeout(600);
  const mugText = await page.evaluate(() => document.getElementById('title').value);
  const mugMood = await page.$eval('#mood [aria-checked=true]', (b) => b.dataset.m);
  ok('見本（マグカップ）を選ぶとその文・雰囲気になる', mugText === '手づくりのマグカップ' && mugMood === 'joushitsu', { mugText, mugMood });
  await page.evaluate(() => window.__recipe.useSample('cake'));
  await page.waitForTimeout(600);
  // 雰囲気で絵が変わる（同じ時刻のコマで比べる）
  const T = 11.5;
  const sm = {};
  for (const m of ['yasashii', 'genki', 'joushitsu']) { await page.evaluate((mm) => window.__recipe.setMood(mm), m); sm[m] = await still(page, T); }
  ok('雰囲気で絵が変わる', diff(sm.yasashii, sm.genki) > 2 && diff(sm.genki, sm.joushitsu) > 2 && diff(sm.yasashii, sm.joushitsu) > 2,
    { yasashii_genki: diff(sm.yasashii, sm.genki), genki_joushitsu: diff(sm.genki, sm.joushitsu), yasashii_joushitsu: diff(sm.yasashii, sm.joushitsu) });
  for (const m of ['yasashii', 'genki', 'joushitsu']) { await page.evaluate((mm) => window.__recipe.setMood(mm), m); await still(page, T); await page.locator('#cv').screenshot({ path: join(OUT, `try_mood_${m}.png`) }); }
  // 打つと絵が変わる
  await page.evaluate(() => window.__recipe.setMood('yasashii'));
  const before = await still(page, T);
  await page.locator('#cv').screenshot({ path: join(OUT, 'try_text_before.png') });
  await page.fill('#title', 'チーズタルト');
  const after = await still(page, T);
  await page.locator('#cv').screenshot({ path: join(OUT, 'try_text_after.png') });
  const val = await page.evaluate(() => window.__recipe.input().title);
  ok('文字を打つと絵が変わる', diff(before, after) > 0.2 && val === 'チーズタルト', { diff: diff(before, after), title: val });
  // 長さの表示が要点の数で変わる
  await page.fill('#p2', '');
  const len1 = await page.evaluate(() => document.getElementById('lenNote').textContent);
  ok('要点を減らすと長さが変わる', /10\.5/.test(len1), len1);
  await ctx.close();
}

// ---------- 3. 主役の場所（自分の画像として入れる＝見本の場所の指定なし） ----------
if (!ONLY) for (const [kind, file, tap, T] of [['product', 'm03_mug.png', [0.3, 0.5], 1.9], ['shop', 'm04_bakery.png', [0.2, 0.7], 6.0]]) {
  const { ctx, page } = await open({ width: 1280, height: 900 }, `/try.html?type=${kind}`);
  await ready(page);
  await page.setInputFiles('#file', join(ROOT, 'samples', file));
  await page.waitForFunction(() => window.__recipe.input().image);
  await page.waitForTimeout(800);
  const shown = await page.$eval('#s-subject', (e) => !e.hidden);
  const r0 = await page.evaluate(() => { const i = window.__recipe.input(); return { subject: i.subject || null, door: i.door || null }; });
  const a = await still(page, T);
  await page.locator('#cv').screenshot({ path: join(OUT, `try_subject_${kind}_center.png`) });
  // 写真の上をタップする（座標は小さな写真の中の割合）
  await page.locator('#pickcv').scrollIntoViewIfNeeded();
  let box = await page.locator('#pickcv').boundingBox();
  await page.mouse.click(box.x + box.width * tap[0], box.y + box.height * tap[1]);
  await page.waitForTimeout(200);
  const r1 = await page.evaluate(() => { const i = window.__recipe.input(); return { subject: i.subject || null, door: i.door || null, details: i.details || null }; });
  const b = await still(page, T);
  await page.locator('#cv').screenshot({ path: join(OUT, `try_subject_${kind}_tap.png`) });
  await page.locator('#s-subject').screenshot({ path: join(OUT, `try_subject_${kind}_pick.png`) });
  const r = kind === 'shop' ? r1.door : r1.subject;
  const cx = r ? +(r.x + r.w / 2).toFixed(3) : null, cy = r ? +(r.y + r.h / 2).toFixed(3) : null;
  ok(`主役の場所（${kind}）: 欄が出る・タップした所が中心になる・絵が変わる`, shown && !r0.subject && !r0.door && Math.abs(cx - tap[0]) < 0.01 && Math.abs(cy - tap[1]) < 0.01 && diff(a, b) > 1,
    { before: r0, after: r1, center: [cx, cy], diff: diff(a, b) });
  // なぞって囲む
  await page.locator('#pickcv').scrollIntoViewIfNeeded();
  box = await page.locator('#pickcv').boundingBox();
  await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.75, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const r2 = await page.evaluate((k) => window.__recipe.input()[k === 'shop' ? 'door' : 'subject'], kind);
  ok(`なぞると囲んだ範囲になる（${kind}）`, r2 && Math.abs(r2.x - 0.05) < 0.02 && Math.abs(r2.w - 0.45) < 0.02 && Math.abs(r2.y - 0.3) < 0.02, r2);
  await page.click('#pickreset');
  const r3 = await page.evaluate(() => { const i = window.__recipe.input(); return { subject: i.subject || null, door: i.door || null }; });
  ok(`真ん中にもどす（${kind}）`, !r3.subject && !r3.door, r3);
  await ctx.close();
}

// ---------- 4. 棚のページから来る・戻る ----------
if (!ONLY) {
  const { ctx, page } = await open({ width: 390, height: 844 }, '/index.html');
  await page.locator('a[href*="try.html?type=product"]').first().click();
  await page.waitForURL(/try\.html\?type=product/);
  await ready(page);
  const k = await page.$eval('#kind [aria-checked=true]', (b) => b.dataset.k);
  const title = await page.$eval('#title', (e) => e.value);
  ok('棚の「この形で試す」（商品）から来ると商品が選ばれ、商品の例文が入る', k === 'product' && title === 'いちごショート', { url: page.url(), k, title });
  await page.click('.t-back');
  await page.waitForURL(/index\.html/);
  ok('「見本にもどる」で棚に戻る', /index\.html#shelf$/.test(page.url()), page.url());
  await page.locator('a[href*="try.html?type=shop"]').first().click();
  await page.waitForURL(/try\.html\?type=shop/);
  await ready(page);
  ok('棚の「この形で試す」（店）から来ると店が選ばれる', (await page.$eval('#kind [aria-checked=true]', (b) => b.dataset.k)) === 'shop');
  // 棚の game の見本（m12）から来ると、ゲーム画面風と画像の種類（告知）が選ばれる
  await page.goto(BASE + '/index.html');
  await page.locator('a[href*="try.html?type=game"]').first().click();
  await page.waitForURL(/try\.html\?type=game/);
  await ready(page);
  const gk = await page.$eval('#kind [aria-checked=true]', (b) => b.dataset.k), gs = await page.evaluate(() => window.__recipe.styleNow());
  ok('棚の「この形で試す」（ゲーム画面風）から来るとゲーム画面風と告知が選ばれる', gk === 'notice' && gs === 'game', { url: page.url(), gk, gs });
  await page.goto(BASE + '/index.html');
  await page.locator('a[data-try=""]').click();
  await page.waitForURL(/try\.html$/);
  await ready(page);
  ok('棚の「自分の画像で試してみる」から来ると告知が選ばれる', (await page.$eval('#kind [aria-checked=true]', (b) => b.dataset.k)) === 'notice');
  await ctx.close();
}

// ---------- 5. 動きを減らす設定 ----------
if (!ONLY) {
  const { ctx, page } = await open({ width: 390, height: 844 }, '/try.html?type=product', { reducedMotion: 'reduce' });
  await ready(page);
  await page.click('.t-sample[data-s="cake"]');
  await page.waitForFunction(() => window.__recipe.input().image);
  await page.waitForTimeout(800);
  const a = await sig(page); await page.waitForTimeout(700); const b = await sig(page);
  const label = await page.$eval('#play .t-play-txt', (e) => e.textContent);
  ok('動きを減らす設定では自動再生しない（止まった絵＋「再生する」）', diff(a, b) === 0 && label === '再生する', { diff: diff(a, b), label });
  await page.click('#play');
  await page.waitForTimeout(400);
  const c = await sig(page);
  ok('「再生する」を押すと動く', diff(b, c) > 0, { diff: diff(b, c) });
  await ctx.close();
}

// ---------- 6. 画面のデザイン（型×style・ゲーム画面風） ----------
{
  const STY = {
    notice: ['', 'list', 'book', 'pop', 'game'],
    product: ['', 'reveal', 'cards', 'bigtype', 'split', 'game'],
    shop: ['', 'album', 'noren', 'cards', 'bigtype', 'split', 'game'],
  };
  const MOD = { notice: N, product: P, shop: S, game: G };
  const table = [];
  // 6a. URL で開ける（画像なしで開いて、選ばれている物を見る）
  {
    const { ctx, page } = await open({ width: 1280, height: 900 }, '/try.html');
    for (const [kind, list] of Object.entries(STY)) for (const s of list) {
      const url = s === 'game' ? `/try.html?type=game${kind === 'notice' ? '' : '&kind=' + kind}` : `/try.html?type=${kind}${s ? '&style=' + s : ''}`;
      await page.goto(BASE + url); await ready(page);
      const got = await page.evaluate(() => ({ kind: document.querySelector('#kind [aria-checked=true]').dataset.k, st: document.querySelector('#style [aria-checked=true]').dataset.st, now: window.__recipe.styleNow(), list: window.__recipe.styleList() }));
      ok(`URL ${url} で開くと ${kind}・${s || '基本'} が選ばれる`, got.kind === kind && got.st === s && got.now === s && JSON.stringify(got.list) === JSON.stringify(list), got);
    }
    // 使えない style は基本にもどる（URL からも消える）・?style=game でも開ける
    await page.goto(BASE + '/try.html?type=notice&style=split'); await ready(page);
    const bad = await page.evaluate(() => ({ now: window.__recipe.styleNow(), url: location.search }));
    ok('種類に無い style（notice の split）は基本になり URL から消える', bad.now === '' && !/style=/.test(bad.url), bad);
    await page.goto(BASE + '/try.html?type=product&style=game'); await ready(page);
    const g2 = await page.evaluate(() => ({ now: window.__recipe.styleNow(), kind: document.querySelector('#kind [aria-checked=true]').dataset.k }));
    ok('?type=product&style=game でゲーム画面風（商品）', g2.now === 'game' && g2.kind === 'product', g2);
    // 種類を替えると、その種類のデザインだけが並ぶ（使えない物は基本へ・使える物は残る）
    await page.goto(BASE + '/try.html?type=product&style=reveal'); await ready(page);
    await page.evaluate(() => window.__recipe.setKind('shop')); await page.waitForTimeout(150);
    const sw1 = await page.evaluate(() => ({ now: window.__recipe.styleNow(), tiles: [...document.querySelectorAll('#style [data-st]')].map((b) => b.dataset.st), url: location.search }));
    await page.evaluate(() => window.__recipe.setStyle('cards')); await page.evaluate(() => window.__recipe.setKind('product')); await page.waitForTimeout(150);
    const sw2 = await page.evaluate(() => ({ now: window.__recipe.styleNow(), url: location.search }));
    ok('種類を替えるとその種類のデザインだけになる（reveal→店で基本・cards は商品へ戻っても残る）',
      sw1.now === '' && JSON.stringify(sw1.tiles) === JSON.stringify(STY.shop) && sw2.now === 'cards' && /type=product/.test(sw2.url) && /style=cards/.test(sw2.url), { sw1, sw2 });
    await ctx.close();
  }
  // 6b. 絵・保存・音（1280px・見本の画像）
  for (const [kind, list] of Object.entries(STY)) {
    const { ctx, page } = await open({ width: 1280, height: 900 }, `/try.html?type=${kind}`);
    await ready(page);
    await page.click(`.t-sample[data-s="${SAMPLE_OF[kind]}"]`);
    await page.waitForFunction(() => window.__recipe.input().image);
    await page.waitForTimeout(800);
    const times = [0.22, 0.45, 0.68, 0.9];
    let base = null;
    for (const s of list) {
      const e0 = report.errors.length;
      await page.click(`#style [data-st="${s}"]`);
      await page.waitForFunction((ss) => window.__recipe.styleNow() === ss, s);
      await page.waitForTimeout(300);
      const inp = await page.evaluate(() => window.__recipe.input());
      const mod = MOD[inp.type];
      const D = typeof mod.default.duration === 'function' ? mod.default.duration(inp) : mod.default.duration;
      const frames = [];
      for (const k of times) frames.push(await page.evaluate((t) => window.__recipe.probeAt(t), k * D));
      if (s === '') base = frames;
      const dv = s === '' ? 0 : +(frames.reduce((a, f, i) => a + diff(f, base[i]), 0) / frames.length).toFixed(2);
      await page.evaluate((t) => window.__recipe.frameAt(t), 0.45 * D); await page.waitForTimeout(350);
      await page.locator('#cv').screenshot({ path: join(FIX, `try_style_${kind}_${s || 'base'}.png`) });
      // 保存
      const t1 = Date.now();
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), page.click('#save')]);
      await page.waitForFunction(() => !document.body.classList.contains('is-busy'), null, { timeout: 240000 });
      const last = await page.evaluate(() => window.__lastRecording);
      const file = await dl.path();
      const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name:format=duration', '-of', 'json', file], { encoding: 'utf8' });
      const pj = JSON.parse(probe);
      const streams = pj.streams.map((x) => x.codec_type + ':' + x.codec_name).join(',');
      const fdur = +(+pj.format.duration).toFixed(2);
      const again = last.probe ? await page.evaluate((t) => window.__recipe.probeAt(t), last.probe.t) : null;
      const pd = again ? diff(again, last.probe.data) : null;
      // 音: ページの input から node で作った打点を、tools/sfx.mjs とブラウザ用の写しで合成して比べる
      const cues = mod.cues(inp);
      const a = synthNode(cues, D), b = synthPage(cues, D);
      let md = a.length === b.length ? 0 : Infinity; for (let i = 0; i < a.length; i++) md = Math.max(md, Math.abs(a[i] - b[i]));
      const known = cues.filter((c) => c.k).length;
      const row = {
        kind, style: s || '基本', model: last.model, draw_vs_base: dv, save_method: last.method, save_style: last.style, file: last.name,
        mp4: { streams, dur: fdur, want: D, mb: +(last.size / 1e6).toFixed(2) }, save_probe_diff: pd, audio_cues: last.audio && last.audio.cues, node_cues: cues.length,
        lufs: last.audio && last.audio.lufs, sfx_maxdiff: md, errors: report.errors.length - e0, sec: Math.round((Date.now() - t1) / 1000),
      };
      const pass = (s === '' || dv > 3) && last.method === 'WebCodecs' && last.style === s && last.model === (s === 'game' ? 'game' : kind)
        && /video:h264/.test(streams) && /audio:aac/.test(streams) && Math.abs(fdur - D) < 0.15 && pd !== null && pd < 1
        && last.audio && last.audio.cues === cues.length && cues.length > 0 && md === 0 && Math.abs(last.audio.lufs + 18) < 1.5 && row.errors === 0;
      row.ok = pass;
      table.push(row);
      ok(`デザイン ${kind}・${s || '基本'}: 絵が変わる・保存に通る・音つき・エラー0`, pass, row);
    }
    // 画面写真（パソコン幅）: 1画面目と、デザインの欄
    await page.click(`#style [data-st="${list[1]}"]`); await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
    await page.screenshot({ path: join(FIX, `try_1280_${kind}.png`) });
    await page.locator('#s-kind').screenshot({ path: join(FIX, `try_1280_${kind}_design.png`) });
    await ctx.close();
  }
  // 6c. スマホ幅（375px）: 横のはみ出し・タップ先・写真
  for (const kind of Object.keys(STY)) {
    const { ctx, page } = await open({ width: 375, height: 812 }, `/try.html?type=${kind}`);
    await ready(page);
    await page.click(`.t-sample[data-s="${SAMPLE_OF[kind]}"]`);
    await page.waitForFunction(() => window.__recipe.input().image);
    await page.waitForTimeout(1200);
    const vis = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight }; });
    await page.screenshot({ path: join(FIX, `try_375_${kind}_after.png`) });
    await page.locator('#s-style').scrollIntoViewIfNeeded();
    await page.click(`#style [data-st="${STY[kind][1]}"]`); await page.waitForTimeout(400);
    const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    const tiles = await page.evaluate(() => [...document.querySelectorAll('#style button')].map((b) => { const r = b.getBoundingClientRect(); const n = b.querySelector('.t-style-name'); return { st: b.dataset.st, w: Math.round(r.width), h: Math.round(r.height), nameLines: Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)) }; }));
    ok(`375px（${kind}）: 動画が画面内・横のはみ出しなし・デザインのボタン44px以上・名前が1行`, vis.top >= 0 && vis.bottom <= vis.vh && over.sw <= over.cw && tiles.every((t) => t.w >= 44 && t.h >= 44 && t.nameLines === 1), { vis, over, tiles });
    await page.locator('#stage').screenshot({ path: join(FIX, `try_375_${kind}_stage.png`) });
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
    await page.screenshot({ path: join(FIX, `try_375_${kind}_full.png`), fullPage: true });
    await ctx.close();
  }
  report.styles = table;
  console.table(table.map((r) => ({ kind: r.kind, style: r.style, ok: r.ok, vsBase: r.draw_vs_base, probe: r.save_probe_diff, cues: `${r.audio_cues}/${r.node_cues}`, lufs: r.lufs, dur: `${r.mp4.dur}/${r.mp4.want}`, err: r.errors, sec: r.sec })));
}

ok('外への通信が0', report.external.length === 0, report.external);
ok('ページのエラーなし', report.errors.length === 0, report.errors);
writeFileSync(join(OUT, ONLY ? 'try_check_styles.json' : 'try_check.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();

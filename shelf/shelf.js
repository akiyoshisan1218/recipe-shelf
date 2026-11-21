// 棚のページの動き。外へは何も送らない（読むのは同じ場所の shelf/media だけ）。
// 棚の中身は shelf/media/manifest.js（tools/build-shelf.mjs が書く）から組む。
(() => {
  const CONFIG = window.SHELF_CONFIG || {};
  const TRY_PAGE = CONFIG.TRY_PAGE || 'try.html';
  const MEDIA = window.SHELF_MEDIA || { version: '', groups: [], items: [] };
  const ITEMS = Array.isArray(MEDIA.items) ? MEDIA.items : [];
  const GROUPS = MEDIA.groups || [];
  const V = MEDIA.version ? `?v=${MEDIA.version}` : '';
  const media = (name) => `shelf/media/${name}${V}`;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const el = (tag, attrs = {}, children = []) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k in e && typeof v === 'boolean') e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) e.appendChild(c);
    return e;
  };
  // 試すページを、見本の型と style を選んだ状態で開く（game は画像の種類 kind も渡す。style が空なら付けない）
  const tryHref = (type, style = '', kind = '') => {
    if (!type) return TRY_PAGE;
    const q = [`type=${encodeURIComponent(type)}`];
    if (type === 'game') { if (kind) q.push(`kind=${encodeURIComponent(kind)}`); } else if (style) q.push(`style=${encodeURIComponent(style)}`);
    return TRY_PAGE + '?' + q.join('&');
  };
  const TYPE_WORD = { notice: 'チラシ', product: '商品の写真', shop: 'お店の写真', game: 'ゲーム画面風' };
  const TRY_TYPES = ['notice', 'product', 'shop', 'game']; // 試すページで選べる型（game は画像の種類 kind と組で選ぶ）

  // ---------- 固定のリンク ----------
  for (const a of $$('[data-try]')) a.href = tryHref(a.dataset.try);
  const recipe = $('recipe-link');
  if (recipe) {
    if (CONFIG.RECIPE_URL) {
      recipe.href = CONFIG.RECIPE_URL;
      recipe.removeAttribute('aria-disabled');
      recipe.querySelector('.soon')?.remove();
    } else {
      recipe.addEventListener('click', (e) => e.preventDefault());
    }
  }
  for (const c of $$('[data-count]')) c.textContent = String(ITEMS.length || 12);

  // ---------- 棚のカード ----------
  const arrowSvg = () => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M4 12h15M12.5 5.5 19 12l-6.5 6.5');
    svg.appendChild(p);
    return svg;
  };
  const grid = $('grid');
  const cards = [];
  for (const it of ITEMS) {
    const video = el('video', { class: 'case-video', 'data-id': it.id, playsinline: '', muted: true, loop: true, preload: 'none', 'aria-label': `${it.genre}の見本の動画。${it.title.replace(/を動画に$/, '')}から作った` });
    video.muted = true;
    const sound = el('button', { class: 'sound', type: 'button', 'aria-label': '音つきで見る' }, [
      el('span', { class: 'sound-ico', 'aria-hidden': 'true' }), el('span', { class: 'sound-txt', text: '音つきで見る' }),
    ]);
    const card = el('article', { class: 'card', id: `case-${it.id}`, 'data-group': it.group }, [
      el('p', { class: 'genre', text: it.genre }),
      el('h3', { text: it.title }),
      el('div', { class: 'card-body' }, [
        el('div', { class: 'given' }, [
          el('p', { class: 'tag', text: 'わたした物' }),
          el('img', { class: 'given-img', src: media(`${it.id}_input.jpg`), width: String(it.input?.w || 600), height: String(it.input?.h || 900), loading: 'lazy', decoding: 'async', alt: it.alt || '' }),
          el('p', { class: 'say', text: `「${it.say}」` }),
        ]),
        el('div', { class: 'arrow', 'aria-hidden': 'true' }, [arrowSvg()]),
        el('div', { class: 'made' }, [
          el('p', { class: 'tag', text: 'できた動画' }),
          el('div', { class: 'player' }, [video, sound]),
        ]),
      ]),
      el('p', { class: 'meta' }, [
        el('span', { text: `長さ ${it.duration}秒` }), el('span', { class: 'sep', 'aria-hidden': 'true', text: '／' }),
        el('span', { text: '画像1枚と一言から' }), el('span', { class: 'sep', 'aria-hidden': 'true', text: '／' }),
        el('span', { text: '動画を作るAIは不使用' }),
      ]),
      TRY_TYPES.includes(it.type)
        ? el('a', { class: 'btn btn-line', href: tryHref(it.type, it.style, it.kind), text: `この形で試す（${TYPE_WORD[it.type] || '画像'}）` })
        : el('p', { class: 'try-later', text: 'この形は、試すページではまだ選べません。' }),
    ]);
    grid.appendChild(card);
    cards.push({ it, card, video });
  }
  if (!ITEMS.length) grid.appendChild(el('p', { class: 'small', text: '見本の動画を準備しています。' }));

  // ---------- 絞り込み ----------
  const filters = $('filters');
  const count = $('shelf-count');
  let current = 'all';
  const usedGroups = GROUPS.filter((g) => ITEMS.some((i) => i.group === g.key));
  const fbtns = [{ key: 'all', label: 'すべて' }, ...usedGroups].map((g) => {
    const b = el('button', { class: 'filter', type: 'button', 'data-group': g.key, 'aria-pressed': String(g.key === 'all') }, [
      el('span', { text: g.label }),
      el('span', { class: 'filter-n', text: String(g.key === 'all' ? ITEMS.length : ITEMS.filter((i) => i.group === g.key).length) }),
    ]);
    b.addEventListener('click', () => setFilter(g.key));
    filters.appendChild(b);
    return b;
  });
  function setFilter(key) {
    current = key;
    for (const b of fbtns) b.setAttribute('aria-pressed', String(b.dataset.group === key));
    let n = 0;
    for (const c of cards) {
      const show = key === 'all' || c.it.group === key;
      c.card.hidden = !show;
      if (show) n++;
      else { if (c.video === owner) release(); unload(c.video); }
    }
    const label = key === 'all' ? 'すべて' : (GROUPS.find((g) => g.key === key)?.label || '');
    count.textContent = ITEMS.length ? `${label}の見本 ${n}本` : '';
  }

  // ---------- 見出しの3本 ----------
  const reel = $('reel');
  const byId = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
  const heroPick = [];
  for (const id of [...(CONFIG.HERO_IDS || []), ...(CONFIG.HERO_FALLBACK || [])]) if (byId[id] && heroPick.length < 3 && !heroPick.includes(byId[id])) heroPick.push(byId[id]);
  // 足りない分は、まだ選ばれていない型 → 業種のくくり の順に違う物で埋める
  for (const it of ITEMS) if (heroPick.length < 3 && !heroPick.some((h) => h.type === it.type)) heroPick.push(it);
  for (const it of ITEMS) if (heroPick.length < 3 && !heroPick.includes(it)) heroPick.push(it);
  const heroVideos = heroPick.map((it) => {
    const v = el('video', { class: 'hero-video', 'data-id': it.id, playsinline: '', muted: true, loop: true, preload: 'none', 'aria-label': `${it.genre}の見本の動画` });
    v.muted = true;
    const link = el('a', { class: 'reel-link', href: `#case-${it.id}` }, [
      el('span', { class: 'frame' }, [v]),
      el('span', { class: 'reel-cap', text: it.genre }),
    ]);
    link.addEventListener('click', () => { if (current !== 'all' && byId[it.id].group !== current) setFilter('all'); });
    reel.appendChild(el('li', { class: 'reel-item' }, [link]));
    return v;
  });
  if (!heroPick.length) document.querySelector('.swipe-hint')?.remove();

  // ---------- 動画（近づいたら読む・画面の中だけ動かす・遠く離れたら手放す） ----------
  const caseVideos = cards.map((c) => c.video);
  const all = [...heroVideos, ...caseVideos];
  const visible = new Set();
  let owner = null; // 音つきで再生中の動画（1つだけ）

  // 無音の自動再生は軽い版（_hero.mp4・音なし約0.85MB）。音つきの版（2〜3MB）はタップしたときだけ読む
  function load(v) {
    if (v.dataset.loaded) return;
    const id = v.dataset.id;
    v.poster = media(`${id}_poster.jpg`);
    v.preload = 'metadata';
    v.src = media(`${id}_hero.mp4`);
    v.dataset.loaded = 'light';
  }
  function loadFull(v) {
    if (v.dataset.loaded === 'full') return;
    const id = v.dataset.id;
    v.poster = media(`${id}_poster.jpg`);
    v.preload = 'auto';
    v.src = media(`${id}.mp4`);
    v.dataset.loaded = 'full';
  }
  function unload(v) {
    visible.delete(v);
    if (!v.dataset.loaded) return;
    v.pause();
    v.removeAttribute('src');
    v.load(); // 読み込んだ分を手放す（ポスターは残る）
    delete v.dataset.loaded;
  }
  function playMuted(v) {
    if (reduce || owner || !v.dataset.loaded) return;
    v.muted = true;
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  }
  function setOwnerUI(v, on) {
    const player = v.closest('.player');
    if (!player) return;
    player.classList.toggle('is-sound', on);
    const btn = player.querySelector('.sound');
    const label = on ? 'とめる' : (reduce ? '再生する（音つき）' : '音つきで見る');
    btn.querySelector('.sound-txt').textContent = label;
    btn.setAttribute('aria-label', label);
  }
  function release() {
    if (!owner) return;
    const v = owner;
    owner = null;
    v.pause();
    v.muted = true;
    v.loop = true;
    setOwnerUI(v, false);
    for (const x of visible) playMuted(x);
  }
  function startSound(v) {
    if (owner === v) { release(); return; }
    if (owner) release();
    loadFull(v);
    owner = v;
    for (const x of all) if (x !== v) x.pause();
    v.loop = false;
    v.muted = false;
    v.currentTime = 0;
    setOwnerUI(v, true);
    const p = v.play();
    if (p && p.catch) p.catch(() => { release(); });
  }

  const nearIO = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) load(e.target);
  }, { rootMargin: '300px 0px' });
  const farIO = new IntersectionObserver((entries) => {
    for (const e of entries) if (!e.isIntersecting) { if (e.target === owner) release(); unload(e.target); }
  }, { rootMargin: '1600px 0px' });
  const viewIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting && e.intersectionRatio >= 0.4) {
        visible.add(v);
        load(v);
        playMuted(v);
      } else {
        visible.delete(v);
        if (v === owner) release();
        else v.pause();
      }
    }
  }, { threshold: [0, 0.4] });
  for (const v of all) { nearIO.observe(v); farIO.observe(v); viewIO.observe(v); }

  for (const v of caseVideos) {
    const player = v.closest('.player');
    player.addEventListener('click', (e) => { e.preventDefault(); startSound(v); });
    v.addEventListener('ended', () => { if (v === owner) { release(); v.currentTime = 0; } });
    setOwnerUI(v, false);
  }

  // 動きを減らす設定の人: 自動再生しない。見出しの動画は再生ボタンで動かす
  if (reduce) {
    for (const v of heroVideos) {
      const badge = el('span', { class: 'play-badge' });
      v.closest('.frame').appendChild(badge);
      v.closest('a').addEventListener('click', (e) => {
        e.preventDefault();
        if (v.paused) { if (owner) release(); for (const x of all) x.pause(); load(v); v.muted = true; v.play().catch(() => {}); badge.hidden = true; }
        else { v.pause(); }
      });
      v.addEventListener('pause', () => { badge.hidden = false; });
    }
  }
  setFilter('all');

  // ---------- コピーの箱 ----------
  for (const btn of $$('[data-copy]')) {
    const src = $(btn.dataset.copy);
    const done = btn.parentElement.querySelector('.copy-done');
    btn.addEventListener('click', async () => {
      const text = src.textContent.trim();
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        ta.remove();
      }
      done.textContent = ok ? 'コピーしました。AIへの頼みごとに貼りつけてください。' : 'コピーできませんでした。文字を長押しして選んでください。';
    });
  }
})();

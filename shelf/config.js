// 棚のページの差し替える所は、ここだけ。
window.SHELF_CONFIG = {
  // 「自分の画像で試してみる」ページ
  TRY_PAGE: 'try.html',
  // レシピを受け取る場所（GitHub）。空のあいだは「準備中」と出て押せない
  RECIPE_URL: 'https://github.com/akiyoshisan1218/recipe-shelf',
  // 見出しの下で自動再生する3本（画面のデザインが違う3本: 文字が主役・プリントを置く・ゲーム画面風）。
  // 名前は tools/build-shelf.mjs の表の id。まだ無い物は、次の候補 → 棚にある別の見本で埋める
  HERO_IDS: ['m05_ramen', 'm09_house', 'm12_recruit'],
  HERO_FALLBACK: ['m03_mug'],
};

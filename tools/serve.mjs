// ページを開くための静的サーバ。外へは出さない（127.0.0.1 だけ）。
// node tools/serve.mjs          → http://127.0.0.1:8000/
// node tools/serve.mjs 8080     → ポートを変える
// スマホで試すときは同じ Wi-Fi で、--lan を付けると 0.0.0.0 で待つ（そのパソコンのIPで開く）
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const port = Number(process.argv.find((a) => /^\d+$/.test(a)) || 8000);
const host = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1';
http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(ROOT, p === '/' ? 'index.html' : p.slice(1));
  if (p.includes('..') || p.startsWith('/tools/node_modules') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(port, host, () => console.log(`http://${host === '0.0.0.0' ? 'このパソコンのIP' : '127.0.0.1'}:${port}/ で開いています（止めるときは Ctrl+C）`));

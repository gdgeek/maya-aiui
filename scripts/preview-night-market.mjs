import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { previewClips } from '../preview/arcade-audio.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || 4179);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('端口应为 1024 至 65535 的整数');
const audioPaths = new Set(Object.values(previewClips).map(file => '/assets/' + file));
const types = { '.wav': 'audio/wav', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = createServer(async (request, response) => {
  const name = new URL(request.url, 'http://127.0.0.1').pathname;
  const file = name === '/' ? '/preview/night-market.html' : name;
  const allowed = file === '/preview/arcade-audio.js' || file === '/preview/timing-overlay.js' || audioPaths.has(file) ||
    /^\/preview\/night-market\.(html|js|css)$/.test(file) || /^\/pages\/index\/[a-z0-9.-]+\.js$/.test(file);
  if (!allowed || !['GET', 'HEAD'].includes(request.method)) { response.writeHead(404); response.end('Not found'); return; }
  try {
    const data = await readFile(path.join(root, file));
    response.writeHead(200, { 'content-type': types[path.extname(file)], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch { response.writeHead(404); response.end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log(`战役试玩 http://127.0.0.1:${port} · 第 40 关 http://127.0.0.1:${port}/?level=40`));

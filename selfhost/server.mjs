// 自架版的伺服器進入點。一支檔案就把這個網站跑起來：
//   node selfhost/server.mjs
//
// 它做三件事，其他一吋邏輯都在既有的檔案裡（functions/handler.mjs 與 web/ 完全不動）：
//   1. web/ 裡的畫面原樣端出去（路徑跟平台上一模一樣，所以前端不用改）。
//   2. /functions/v1/app 交給 handler.mjs——網址不改，前端那支 api.js 就不用動。
//   3. 資料庫換成本機的 SQLite、檔案換成本機的資料夾（見 db.mjs 與 storage.mjs）。
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

import { handleChurchApp } from '../functions/handler.mjs';
import { openDatabase, PROJECT_ROOT } from './db.mjs';
import { createSupabase } from './supabase.mjs';
import { createDiskStorage } from './storage.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = resolve(PROJECT_ROOT, 'web');
const API_PATH = '/functions/v1/app';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

// 畫面與圖檔可以暫存一下；HTML、Service Worker 與清單一定要每次問伺服器，
// 不然改了東西會友的手機還在跑舊的那一份。
const NEVER_CACHE = new Set(['.html', '.webmanifest', '.js']);

const security = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

function staticFile(pathname) {
  if (pathname === '/') return join(WEB_DIR, 'index.html');
  const decoded = decodeURIComponent(pathname);
  if (decoded.includes('\u0000') || decoded.includes('\\')) return null;
  const full = resolve(WEB_DIR, `.${decoded}`);
  if (full !== WEB_DIR && !full.startsWith(WEB_DIR + sep)) return null;
  return full;
}

function serveStatic(request, response, pathname) {
  const file = staticFile(pathname);
  if (!file || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404, { ...security, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    response.end('找不到這個頁面');
    return;
  }
  const extension = extname(file).toLowerCase();
  const isPage = extension === '.html';
  response.writeHead(200, {
    ...security,
    'content-type': MIME.get(extension) ?? 'application/octet-stream',
    'cache-control': NEVER_CACHE.has(extension) ? 'no-cache' : 'public, max-age=300',
    ...(isPage ? { 'cross-origin-opener-policy': 'same-origin' } : {}),
  });
  createReadStream(file).pipe(response);
}

function publicOrigin(request) {
  // 放在反向代理後面（nginx、Caddy、任何 PaaS）時，對外網址要從標頭讀回來，
  // 不然 same-origin 檢查會拿內部網址去比，每個 POST 都被擋掉。
  const host = String(request.headers['x-forwarded-host'] ?? request.headers.host ?? '').split(',')[0].trim();
  const proto = String(request.headers['x-forwarded-proto'] ?? 'http').split(',')[0].trim();
  return { host, proto: ['http', 'https'].includes(proto) ? proto : 'http' };
}

async function webRequest(request, url) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return new Request(url, {
    method: request.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(request), duplex: 'half' } : {}),
  });
}

async function runApp(request, response, url) {
  const started = Date.now();
  try {
    const appRequest = await webRequest(request, url);
    const result = await handleChurchApp({
      request: appRequest,
      supabase: createSupabase(state.db, state.schema),
      storage: state.storage,
      pushFetch: globalThis.fetch,
    });
    const body = Buffer.from(await result.arrayBuffer());
    const headers = { ...security };
    // 平台那層不會把 cookie／授權標頭帶下來，這裡一樣：只有白名單裡的標頭才出去。
    for (const name of ['content-type', 'cache-control', 'allow', 'content-disposition', 'www-authenticate']) {
      const value = result.headers.get(name);
      if (value) headers[name] = value;
    }
    response.writeHead(result.status, headers);
    response.end(body);
    if (!['GET'].includes(request.method)) {
      console.log(`${request.method} ${new URL(url).searchParams.get('action') ?? '-'} ${result.status} ${Date.now() - started}ms`);
    }
  } catch (error) {
    console.error('[app]', request.method, error?.message);
    if (!response.headersSent) response.writeHead(503, { ...security, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end('{"error":"service_unavailable"}');
  }
}

const state = openDatabase(process.env.SELFHOST_DB ?? join(HERE, 'data', 'church.db'));
state.storage = createDiskStorage(process.env.SELFHOST_STORAGE ?? join(HERE, 'storage'));

const server = createServer((request, response) => {
  const { host, proto } = publicOrigin(request);
  const path = (request.url ?? '/').split('?')[0];
  if (!host) {
    response.writeHead(400, { ...security, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    response.end('缺少 Host');
    return;
  }
  const url = `${proto}://${host}${request.url ?? '/'}`;
  if (path === API_PATH) void runApp(request, response, url);
  else if (path === '/healthz') {
    response.writeHead(200, { ...security, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ ok: true, tables: state.tables }));
  } else if (request.method === 'GET' || request.method === 'HEAD') serveStatic(request, response, path);
  else {
    response.writeHead(405, { ...security, 'content-type': 'text/plain; charset=utf-8', 'allow': 'GET, HEAD', 'cache-control': 'no-store' });
    response.end('這一個網址只收 GET');
  }
});

const port = Number(process.env.SELFHOST_PORT ?? process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('SELFHOST_PORT 不是正確的連線端口');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}

server.listen(port, () => {
  console.log(`教會網站：http://localhost:${port}`);
  console.log(`  資料庫 ${state.file}`);
  console.log(`  檔案   ${state.storage.root}`);
  console.log(`  後台   http://localhost:${port}/admin.html`);
});

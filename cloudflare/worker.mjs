// Cloudflare 版的進入點（Worker）。一個 Worker 就把這個網站跑起來：
// 畫面與圖檔走靜態資產（web/），API 交給 handler.mjs——網址完全不改，
// 前端那支 api.js 打的是 /functions/v1/app，搬到哪裡都不用動。
// 資料庫與檔案都放在同一組 D1（不需要 R2，所以不用綁信用卡）。
//
//   /functions/v1/app  → functions/handler.mjs（一吋未改）
//   /healthz           → 看資料庫連不連得到
//   其他               → web/ 裡的靜態資產
import { handleChurchApp } from '../functions/handler.mjs';
import { createSupabase, countTables } from './db.mjs';
import { createFileStorage } from './storage.mjs';

const API_PATH = '/functions/v1/app';

const security = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

// 畫面、Service Worker 與清單一定要每次問伺服器，不然改了東西會友的手機還在跑舊的那一份。
const NEVER_CACHE = ['.html', '.webmanifest', '.js'];

function withSecurity(response, { page = false, path = '' } = {}) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(security)) headers.set(name, value);
  const extension = `.${path.split('.').pop() ?? ''}`.toLowerCase();
  if (!path || page || NEVER_CACHE.includes(extension)) headers.set('cache-control', 'no-cache');
  if (page) headers.set('cross-origin-opener-policy', 'same-origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// 平台那層不會把 cookie／授權標頭帶下來，這裡一樣：只有白名單裡的標頭才出去。
const FUNCTION_HEADERS = ['content-type', 'cache-control', 'allow', 'content-disposition', 'www-authenticate'];

async function runApp(request, env) {
  const started = Date.now();
  const action = new URL(request.url).searchParams.get('action') ?? '-';
  try {
    const result = await handleChurchApp({
      request,
      supabase: createSupabase(env.DB),
      storage: createFileStorage(env.DB),
      pushFetch: globalThis.fetch,
    });
    const headers = new Headers();
    for (const name of FUNCTION_HEADERS) {
      const value = result.headers.get(name);
      if (value) headers.set(name, value);
    }
    for (const [name, value] of Object.entries(security)) headers.set(name, value);
    if (request.method !== 'GET') console.log(`${request.method} ${action} ${result.status} ${Date.now() - started}ms`);
    return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
  } catch (error) {
    console.error('[app]', request.method, action, error?.message);
    return new Response('{"error":"service_unavailable"}', {
      status: 503,
      headers: { ...security, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === API_PATH) return runApp(request, env);
    if (path === '/healthz') {
      const tables = await countTables(env.DB);
      return new Response(JSON.stringify({ ok: true, tables }), {
        headers: { ...security, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('這一個網址只收 GET', {
        status: 405,
        headers: { ...security, 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD', 'cache-control': 'no-store' },
      });
    }
    if (!env.ASSETS) {
      return new Response('沒有綁到靜態資產（wrangler.toml 的 assets.binding 要跟 ASSETS 同名）', {
        status: 500, headers: { ...security, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const asset = await env.ASSETS.fetch(request);
    return withSecurity(asset, { page: path === '/' || path.endsWith('.html'), path });
  },
};

// 本機驗證用的「假 Cloudflare」：用 Node 內建的 SQLite 裝成 D1（檔案也在同一組資料庫的
// files 表裡，線上沒有儲存桶），再用 web/ 資料夾裝成靜態資產。這樣 cloudflare/ 那三支檔案
// （db／storage／worker）可以在自己的電腦上跑真的請求，不用先開帳號、也不會碰到線上的資料。
//
// 只有 dev 用得到；部署出去的 Worker 用的是 Cloudflare 真的 env.DB／env.ASSETS。
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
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

// D1 的介面：prepare(sql) → bind(...) → all()／first()／run()。
// all() 回 { success, meta, results }，first() 直接回那筆列（查不到是 null），run() 只回 meta。
export function createFakeD1({ file = ':memory:', pragmas = true } = {}) {
  const db = new DatabaseSync(file);
  if (pragmas) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = OFF;');
  }
  const statement = (sql, params) => {
    const prepared = db.prepare(sql);
    const fail = (error) => ({ success: false, error: error?.message ?? 'd1_failed', meta: {}, results: [] });
    return {
      all: async () => {
        try {
          const results = prepared.all(...params);
          return { success: true, meta: { changes: results.length }, results };
        } catch (error) { return fail(error); }
      },
      first: async () => {
        try { return prepared.get(...params) ?? null; } catch { return null; }
      },
      raw: async () => {
        try { return prepared.all(...params); } catch { return []; }
      },
      run: async () => {
        try {
          const meta = prepared.run(...params);
          return { success: true, meta: { changes: meta.changes ?? 0 }, results: [] };
        } catch (error) { return fail(error); }
      },
    };
  };
  return {
    __db: db,
    // 真的 D1 允許不 bind 直接 .all()（沒有參數的敘述），所以 prepare() 回來的東西
    // 自己也要有這四個方法，否則本機跑得過、線上跑不過。
    prepare: (sql) => {
      const bound = (...params) => statement(sql, params);
      return { bind: bound, all: () => bound().all(), first: () => bound().first(), run: () => bound().run(), raw: () => bound().raw() };
    },
    // wrangler d1 execute --file 做的事，這裡用同一個方式跑，確保產生出來的 SQL 真的能執行。
    // 雲端對「整個資料庫」執行時不認交易括號（2026-11-26 他真的踩過一次），
    // 所以本機也照同一條規則擋，免得出現「本機過、雲端炸」。
    exec: (sql) => {
      if (/^[ \t]*(BEGIN|COMMIT)([ \t]+TRANSACTION)?;[ \t]*$/im.test(sql)) throw Error('d1_rejects_transaction');
      return db.exec(sql);
    },
  };
}

// Workers 靜態資產：env.ASSETS.fetch(request)。找不到就回 404，跟線上一樣。
export function createFakeAssets(root) {
  const base = resolve(root);
  return {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const rel = path === '/' ? 'index.html' : decodeURIComponent(path).replace(/^\/+/, '');
      const file = join(base, rel);
      if (!file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
        return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
      return new Response(readFileSync(file), {
        status: 200,
        headers: { 'content-type': MIME.get(extname(file).toLowerCase()) ?? 'application/octet-stream' },
      });
    },
  };
}

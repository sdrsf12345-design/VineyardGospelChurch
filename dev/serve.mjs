import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { createFakeStorage } from './fake-storage.mjs';
import { seedBible } from './seed-bible.mjs';

// Optional third argument freezes the server clock so the Sunday window can be
// exercised in a browser. Development only; the deployed Function uses real time.
if (process.argv[4]) {
  const RealDate = Date;
  const fixed = new RealDate(process.argv[4]).getTime();
  class FrozenDate extends RealDate {
    constructor(...args) { super(args.length ? args[0] : fixed); }
    static now() { return fixed; }
  }
  globalThis.Date = FrozenDate;
}

const { handleChurchApp } = await import('../functions/handler.mjs');
const { createFakeSupabase } = await import('./fake-supabase.mjs');

const PORT = Number(process.argv[2] ?? 8000);
const ADMIN_PASSCODE = process.argv[3] ?? 'local-dev-passcode';
const WEB = new URL('../web/', import.meta.url).pathname;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

// Local sample data only. The deployed database starts empty.
const sha256Hex = async (value) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const localSalt = crypto.randomUUID();
const now = new Date().toISOString();
const tables = {
  members: [],
  checkins: [],
  prayers: [],
  votes: [],
  ballots: [],
  home_slides: [],
  notices: [],
  church_events: [],
  notification_reads: [],
  staff_accounts: [],
  push_devices: [],
  admin_logs: [],
  settings: [
    { key: 'admin_salt', value: { v: localSalt }, updated_at: now },
    // `node dev/serve.mjs 8000 -` 這一種寫法模擬剛搬過去的新主機：密碼欄是空的，
    // 後台一進去就該看到「設定後台密碼」那一張表，而不是紅字把人趕走。
    ...(ADMIN_PASSCODE === '-' ? []
      : [{ key: 'admin_hash', value: { v: await sha256Hex(`${localSalt}|${ADMIN_PASSCODE}`) }, updated_at: now }]),
  ],
};

const supabase = createFakeSupabase(tables);
const storage = createFakeStorage();

// 推播在本機一律走這一支替身：不會真的去打 Google、Mozilla 或 Apple 的推播服務，
// 而是把每一趟投遞印在這台的終端機上，讓人在瀏覽器裡按「推播這則」時看得到數字變化。
// 只有 dev 用得到；部署出來的 Function 用的是真的 fetch。
const pushStub = async (endpoint, init) => {
  const assertion = String(init.headers?.authorization ?? '').slice('WebPush '.length);
  let claims = {};
  try { claims = JSON.parse(Buffer.from(assertion.split('.')[1] ?? '', 'base64url').toString()); } catch { /* 印出來就好 */ }
  console.log(`[推播替身] POST ${endpoint} aud=${claims.aud ?? '?'} sub=${claims.sub ?? '?'} ttl=${init.headers?.ttl ?? '?'} key=${String(init.headers?.['crypto-key'] ?? init.headers?.authorization ?? '').slice(0, 24)}…`);
  return { status: 201, body: null };
};

await seedBible(storage);

const server = createServer(async (req, res) => {
  // 網址少打一個斜線就會讓 new URL 丟錯，整臺預覽站跟著死掉，
  // 所以這裡擋掉壞要求，讓畫面還活著。
  let url;
  try {
    url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request');
    return;
  }

  if (url.pathname.startsWith('/functions/v1/app')) {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.append(key, Array.isArray(value) ? value.join(',') : value);
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(url, {
      method: req.method,
      headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const result = await handleChurchApp({ request, supabase, storage, pushFetch: pushStub });
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
    return;
  }

  const relative = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(WEB, relative === '/' ? 'index.html' : relative);
  if (!file.startsWith(WEB)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
});

// 預設只開給這臺電腦自己（127.0.0.1）。加上 SERVE_LAN=1 才開放同一個網路給手機看：
// 這一站跑的只有示範名單，但它是後台畫面，所以不主動開放到家裡或教會的 WiFi 上面。
const HOST = process.env.SERVE_LAN ? '0.0.0.0' : '127.0.0.1';
server.listen(PORT, HOST, () => {
  console.log(`local preview: http://127.0.0.1:${PORT}/`);
  console.log(`worker console: http://127.0.0.1:${PORT}/admin.html (passcode: ${ADMIN_PASSCODE})`);
  if (process.env.SERVE_LAN) console.log(`同一個網路的手機也能開：PORT ${PORT}`);
});

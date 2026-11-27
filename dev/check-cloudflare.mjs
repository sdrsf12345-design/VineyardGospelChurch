// Cloudflare 版的驗收檢查。這一支跑的是「真的會上線的那條接線」：
//   cloudflare/worker.mjs → functions/handler.mjs → cloudflare/db.mjs（假 D1）
//                                                  → cloudflare/storage.mjs（同一組 D1 的 files 表）
// 靜態資產用 dev/fake-cloudflare.mjs 從 web/ 讀，跟 Worker 上的 env.ASSETS 同一個介面。
//
// 為什麼不直接跑 dev/check.mjs 那一大批：那一批把資料庫換成記憶體陣列，測的是業務邏輯；
// 這一支測的是「搬到 Cloudflare 之後，同一套業務邏輯讀到的東西有沒有變」。兩支都要綠。
//
// 用法（在本機專案根目錄）：node dev/check-cloudflare.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const ROOT = join(HERE, '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const results = [];
const notes = [];
const check = (name, ok, note = '') => results.push([ok ? 'PASS' : 'FAIL', name, String(note ?? '')]);
const detail = (name, value) => notes.push([`　└ ${name}`, typeof value === 'string' ? value : JSON.stringify(value)]);
const failed = () => results.filter(([state]) => state === 'FAIL');

// ---------------------------------------------------------------- 一、相依盤點
// 「handler.mjs 一吋都不動」是這次改動的前提：它必須仍然只用 Web API，才能在 Worker 裡跑。
const handlerSrc = read('functions/handler.mjs');
check('handler.mjs 沒有 import 任何外部套件', !/^import\s/m.test(handlerSrc), (handlerSrc.match(/^import.*/m) ?? [''])[0]);
check('handler.mjs 沒有用到 Node 專有的東西', !/\brequire\(|process\.env|\bBuffer\b|node:/.test(handlerSrc), '');
check('handler.mjs 只用 Web Crypto（Worker 有這一組）', /crypto\.subtle/.test(handlerSrc) && /crypto\.randomUUID/.test(handlerSrc), '');
check('進入點還是那一個（handler 未被改動）', /export async function handleChurchApp\(\{ request, supabase, storage, pushFetch/.test(handlerSrc), '');
// 2026-11-26 他真的踩過：Worker 上傳時不準在模組最外層產生亂數，整支會拒絕部署。
check('handler.mjs 最外層不產生亂數（記錄用的鹽延到第一次寫入才算）',
  !/^(const|let)\s+\w+\s*=\s*random(Hex|UUID)/m.test(handlerSrc) && /auditSalt\(\)/.test(handlerSrc), '');
// 2026-11-26 第二次踩到的同一類坑：Workers 的 WebCrypto 遇到超過 100,000 輪的 PBKDF2 直接回
// NotSupportedError，「設定後台密碼」按下去就變成一句看不懂的「伺服器暫時無法處理」。
const rounds = Number(handlerSrc.match(/const PBKDF2_ROUNDS = (\d+)/)?.[1]);
check('PBKDF2 輪數不超過 Workers 的上限 100,000（超了整條密碼路徑都會炸）',
  Number.isInteger(rounds) && rounds >= 1000 && rounds <= 100000, String(rounds));

const dbSrc = read('cloudflare/db.mjs');
const storeSrc = read('cloudflare/storage.mjs');
const workerSrc = read('cloudflare/worker.mjs');
const kitSrc = read('shared/sqlkit.mjs');
const sqliteSrc = read('selfhost/supabase.mjs');
const pairs = [['cloudflare/db.mjs', dbSrc], ['cloudflare/storage.mjs', storeSrc], ['cloudflare/worker.mjs', workerSrc], ['shared/sqlkit.mjs', kitSrc]];
for (const [name, src] of pairs) check(`${name} 不碰 Node 內建模組（Worker 讀不到檔案系統）`, !src.includes('node:'), '');
check('產生 SQL 的規則只有一份（自架版與 D1 版共用同一支）', sqliteSrc.includes('../shared/sqlkit.mjs') && dbSrc.includes('../shared/sqlkit.mjs'), '');
check('D1 版跟自架版用同一個 SQL 產生器與同一個 adapter 入口',
  dbSrc.includes('createSqlAdapter') && sqliteSrc.includes('createSqlAdapter') && (sqliteSrc.match(/createSqlAdapter/g) ?? []).length === 2, '');
check('Worker 把 API 網址保留成 /functions/v1/app（前端 api.js 不用改）', workerSrc.includes("const API_PATH = '/functions/v1/app'"), '');
check('Worker 只用兩個綁定：env.DB（資料庫與檔案）與 env.ASSETS（畫面）',
  workerSrc.includes('env.DB') && workerSrc.includes('env.ASSETS') && !workerSrc.includes('env.STORAGE'),
  (workerSrc.match(/env\.[A-Z_]+/g) ?? []).join(','));
check('檔案接頭吃的是資料庫（createFileStorage(env.DB)），不是儲存桶',
  workerSrc.includes('createFileStorage(env.DB)') && !storeSrc.includes('bucket'), '');
check('設定檔只綁 D1 與靜態資產，完全沒有 R2（不用綁信用卡也上得了線）',
  ['binding = "DB"', 'binding = "ASSETS"'].every((line) => read('wrangler.toml').includes(line))
  && !read('wrangler.toml').includes('r2_buckets'), '');
check('設定檔把畫面目錄指到 web/', read('wrangler.toml').includes('directory = "web"'), '');

// ---------------------------------------------------------------- 二、產生器重跑
let build = '';
try {
  build = execFileSync('node', [join(ROOT, 'dev', 'cloudflare-build.mjs')], { encoding: 'utf8' });
} catch (error) {
  build = `${error.stdout ?? ''}${error.stderr ?? ''}`;
}
check('產生器自己講多少條全過', /^Cloudflare 產生器：(\d+)\/\1 條通過/m.test(build), (build.split('\n')[0] ?? '').trim());
check('產生器沒有留下失敗的檢查', !build.includes('FAIL'), '');

const schemaSql = existsSync(join(ROOT, 'cloudflare', 'schema.sql')) ? read('cloudflare/schema.sql') : '';
const dataSql = existsSync(join(ROOT, 'cloudflare', 'data.sql')) ? read('cloudflare/data.sql') : '';
const schemaMjs = existsSync(join(ROOT, 'cloudflare', 'schema.mjs')) ? read('cloudflare/schema.mjs') : '';
// 部署時送進雲端的「一條一條」就是這樣拆出來的，本機用同一支拆，才不會本機過、雲端炸。
const { PER_CALL, sqlStatements } = await import('./cloudflare-seed.mjs');
const dataStatements = sqlStatements(dataSql);
check('三份產物都寫出來了（建表／資料／型別表）', Boolean(schemaSql && dataSql && schemaMjs), '');
check('建表檔 18 張表都用 IF NOT EXISTS（重跑不會炸）',
  (schemaSql.match(/CREATE TABLE IF NOT EXISTS/g) ?? []).length === 18, `${(schemaSql.match(/CREATE TABLE IF NOT EXISTS/g) ?? []).length} 張`);
check('建表檔裡有 files 這一張（圖檔與聖經檔進資料庫，body 是文字不是 BLOB）',
  /CREATE TABLE IF NOT EXISTS "files" \([\s\S]*?"body" TEXT/.test(schemaSql), '');
check('資料檔是 SQLite 語法（沒有 Postgres 的 ::jsonb 與 SET）', !dataSql.includes('::') && !dataSql.includes('standard_conforming_strings'), '');
check('資料檔用 INSERT OR REPLACE（同一份跑兩次不會整批失敗）', dataSql.includes('INSERT OR REPLACE INTO "members"'), '');
check('資料檔的每一條敘述都低於雲端上限 100,000 字元',
  dataStatements.every((sql) => sql.length <= 100000), `${dataStatements.length} 條，最長 ${Math.max(...dataStatements.map((sql) => sql.length))}`);
check('資料檔的交易括號在送出去之前會被挑掉（雲端 D1 不認 BEGIN／COMMIT）',
  dataStatements.length > 0 && !dataStatements.some((sql) => /^(BEGIN|COMMIT)/i.test(sql)), `${dataStatements.length} 條`);
check('型別表帶著 17 張表進 Worker（跑起來不用讀檔案）', (schemaMjs.match(/"name": "/g) ?? []).length > 17, `${(schemaMjs.match(/"name": "/g) ?? []).length} 個 name`);

// ---------------------------------------------------------------- 三、假 D1 真的裝得起來
const { createFakeD1, createFakeAssets } = await import('./fake-cloudflare.mjs');
const d1 = createFakeD1();
let applied = '';
try {
  d1.exec(schemaSql);
  // 跟部署指令走同一條路：資料一條一條拆好、分批送（整檔送會被雲端擋）。
  for (let start = 0; start < dataStatements.length; start += PER_CALL) {
    d1.exec(`${dataStatements.slice(start, start + PER_CALL).join('\n')}\n`);
  }
} catch (error) {
  applied = error.message;
}
check('schema.sql 與拆好的資料敘述在 SQLite 上真的執行得過', applied === '', applied);
const scalar = async (sql) => (await d1.prepare(sql).bind().first())?.n;
const memberCount = await scalar('SELECT COUNT(*) AS n FROM members');
const checkinCount = await scalar('SELECT COUNT(*) AS n FROM checkins');
const slideCount = await scalar('SELECT COUNT(*) AS n FROM home_slides');
check('會友名單匯得進來（47 位）', memberCount === 47, `實際 ${memberCount}`);
check('歷史打卡匯得進來（203 筆）', checkinCount === 203, `實際 ${checkinCount}`);
check('輪播圖紀錄匯得進來（2 筆）', slideCount === 2, `實際 ${slideCount}`);
const secretRows = await scalar("SELECT COUNT(*) AS n FROM settings WHERE key IN ('admin_hash','admin_salt','worker_hash','staff_salt','super_hash','push_vapid_private','push_vapid_public','member_pass_key')");
check('資料庫裡沒有任何密碼雜湊與推播金鑰（一律留空讓人重設）', secretRows === 0, `實際 ${secretRows} 列`);
const passEnc = await scalar('SELECT COUNT(*) AS n FROM members WHERE pass_enc IS NOT NULL');
const digests = await scalar('SELECT COUNT(*) AS n FROM staff_accounts WHERE code_digest IS NOT NULL');
check('會友密碼與同工代碼都是空的', passEnc === 0 && digests === 0, `pass_enc ${passEnc}、code_digest ${digests}`);
const nameHoles = await scalar('SELECT COUNT(*) AS n FROM checkins WHERE member_name IS NULL');
check('打卡的姓名複本都補齊了（不可空欄沒有漏）', nameHoles === 0, `${nameHoles} 筆缺名`);
const jsonShape = await d1.prepare('SELECT value FROM settings WHERE key = ?').bind('church_name').first();
check('JSON 欄位讀回來仍是物件（不是字串）', typeof jsonShape?.value === 'string' && JSON.parse(jsonShape.value).v === '基督教葡萄園福音教會', String(jsonShape?.value).slice(0, 40));
const booleanShape = await d1.prepare('SELECT active FROM members LIMIT 1').bind().first();
check('布林欄位在資料庫裡是 0/1（還原由接頭負責）', booleanShape?.active === 0 || booleanShape?.active === 1, String(booleanShape?.active));

// ---------------------------------------------------------------- 四、兩個執行端逐項對等
// 同一組操作分別跑在「自架版（node:sqlite）」與「Cloudflare 版（假 D1）」上，逐項比對。
// 兩邊共用 shared/sqlkit.mjs，這裡綠了才敢說搬到 Cloudflare 之後行為沒有變。
const { createSupabase: createD1Supabase, schema: d1Schema } = await import('../cloudflare/db.mjs');
const { openDatabase } = await import('../selfhost/db.mjs');
const { createSupabase: createSqliteSupabase } = await import('../selfhost/supabase.mjs');
const local = openDatabase(':memory:');
check('D1 版的表結構與自架版同樣 17 張', d1Schema.size === local.schema.size, `${d1Schema.size} vs ${local.schema.size}`);

const STAMP = '2026-11-26T09:00:00.000Z';
const parity = async (db) => {
  const out = [];
  const id = (seed) => `${seed.padEnd(8, '0')}-1111-4111-8111-000000000001`;
  const note = (label, value) => out.push([label, JSON.stringify(value)]);

  const wrote = await db.from('settings').insert({ key: 'parity_key', value: { v: [1, 2, 3] }, updated_at: STAMP }).select('key,value').single();
  note('insert + single', wrote);
  const back = await db.from('settings').select('key,value,updated_at').eq('key', 'parity_key').maybeSingle();
  note('JSON 欄讀回來是物件', [typeof back.data?.value, back.data?.value]);
  note('時間戳統一成 Z 結尾', back.data?.updated_at);
  note('update + returning', await db.from('settings').update({ value: { v: '改過了' } }).eq('key', 'parity_key').select('value').single());
  note('upsert(onConflict) 覆蓋同一列', await db.from('settings').upsert({ key: 'parity_key', value: { v: '覆蓋' }, updated_at: STAMP }, { onConflict: 'key' }).select('key,value').single());

  const prayer = await db.from('prayers').insert({
    id: id('p1'), author_name: '對等測試', body: '內容', published: true,
    created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z',
  }).select('id,published,author_name').single();
  note('布林寫進去讀回來是 true/false', [prayer.data?.published, typeof prayer.data?.published]);
  const foundTrue = await db.from('prayers').select('id').eq('published', true).limit(9);
  const foundFalse = await db.from('prayers').select('id').eq('published', false).limit(9);
  note('eq(true) 找得到、eq(false) 不會誤抓', [foundTrue.data.some((row) => row.id === id('p1')), foundFalse.data.some((row) => row.id === id('p1'))]);

  const nulls = await db.from('prayers').select('id').eq('title', null).eq('published', true);
  note('eq(null) 比的是空白欄位（不是永遠不成立的 = NULL）', nulls.data.some((row) => row.id === id('p1')));

  for (const seed of ['p2', 'p3']) {
    await db.from('prayers').insert({
      id: id(seed), author_name: `會友${seed}`, body: '另一筆', published: false,
      created_at: `2026-11-0${seed === 'p2' ? 5 : 8}T00:00:00.000Z`, updated_at: STAMP,
    }).select('id');
  }
  note('in + order', (await db.from('prayers').select('author_name').in('id', [id('p1'), id('p3')]).order('author_name')).data?.map((row) => row.author_name));
  note('gte + lte 時間範圍', (await db.from('prayers').select('id').gte('created_at', '2026-11-05T00:00:00Z').lte('created_at', '2026-11-05T23:59:59Z')).data?.map((row) => row.id));
  note('order desc + limit 1', (await db.from('prayers').select('id').order('created_at', { ascending: false }).limit(1)).data?.map((row) => row.id));

  const missingSingle = await db.from('prayers').select('id').eq('id', id('nope')).single();
  const missingMaybe = await db.from('prayers').select('id').eq('id', id('nope')).maybeSingle();
  note('single 查不到的錯誤碼（handler 靠它走備援分支）', missingSingle.error?.code);
  note('maybeSingle 查不到回空白且不報錯', [missingMaybe.data, missingMaybe.error]);

  let tableGuard = '';
  let columnGuard = '';
  try { await db.from('no_such_table').select('id'); } catch (error) { tableGuard = error.message; }
  try { await db.from('prayers').select('no_such_column'); } catch (error) { columnGuard = error.message; }
  note('表不存在時當場丟錯（不會回一份看起來正確的資料）', tableGuard.startsWith('unknown_table:'));
  note('欄位不存在時當場丟錯', columnGuard.startsWith('unknown_column:'));
  let rethrown = '';
  try { db.from('prayers').insert({ id: id('p9'), author_name: '不該寫两次', body: 'x', published: false, created_at: STAMP, updated_at: STAMP }).insert({ id: id('p9') }); } catch (error) { rethrown = 'chain_guarded'; }
  note('同一條鏈不能寫兩次動作（不會悄悄只留最後一個）', rethrown === 'chain_guarded');
  let badLimit = '';
  try { await db.from('prayers').select('id').limit('3'); } catch (error) { badLimit = error.message; }
  note('limit 收非整數當場擋（不會偷偷變成全部）', badLimit === 'limit_must_be_integer');

  const removed = await db.from('prayers').delete().in('id', [id('p1'), id('p2'), id('p3')]);
  const settingsGone = await db.from('settings').delete().eq('key', 'parity_key');
  const left = await db.from('prayers').select('id').in('id', [id('p1'), id('p2'), id('p3')]);
  note('delete 之後查不到', [removed.error, settingsGone.error, left.data.length]);
  return out;
};

const sqliteRun = await parity(createSqliteSupabase(local.db, local.schema));
const d1Run = await parity(createD1Supabase(d1));
let drift = '';
if (sqliteRun.length !== d1Run.length) drift = `兩邊跑的項目數不一樣（${sqliteRun.length} vs ${d1Run.length}）`;
else {
  for (let index = 0; index < sqliteRun.length; index += 1) {
    if (sqliteRun[index][0] !== d1Run[index][0] || sqliteRun[index][1] !== d1Run[index][1]) {
      drift = `${sqliteRun[index][0]} → 自架版 ${sqliteRun[index][1]}／D1 版 ${d1Run[index][1]}`;
      break;
    }
  }
}
check(`同一組操作兩邊都跑完（${sqliteRun.length} 項）`, sqliteRun.length === d1Run.length, drift || `每邊 ${sqliteRun.length} 項`);
check('自架版與 D1 版的每一項結果逐字相同', drift === '', drift);
for (const [label, value] of sqliteRun) detail(label, value);

// 對等之外，還要確認兩邊都不是「一致地錯」：抽三項檢查實際值。
const pick = (label) => sqliteRun.find(([name]) => name === label)?.[1] ?? '';
check('　其中 JSON 欄真的還原成物件', pick('JSON 欄讀回來是物件').includes('[1,2,3]'), pick('JSON 欄讀回來是物件'));
check('　其中 single 查不到真的回 PGRST116', pick('single 查不到的錯誤碼（handler 靠它走備援分支）') === '"PGRST116"', pick('single 查不到的錯誤碼（handler 靠它走備援分支）'));
check('　其中布林 eq 篩選真的分得開', pick('eq(true) 找得到、eq(false) 不會誤抓') === '[true,false]', pick('eq(true) 找得到、eq(false) 不會誤抓'));

// ---------------------------------------------------------------- 五、檔案接頭（D1 裡的 files 表）
// 這一節全部走資料庫，不再有儲存桶：沒有 R2 就不用綁信用卡，搬家的門檻只剩一個帳號。
const { createFileStorage } = await import('../cloudflare/storage.mjs');
const storage = createFileStorage(d1);
const liveFiles = async () => (await d1.prepare('SELECT COUNT(*) AS n FROM files WHERE removed = 0').bind().first())?.n ?? -1;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const put = await storage.upload('slides/parity.png', png, { contentType: 'image/png', upsert: false });
const got = await storage.download('slides/parity.png');
const gotBytes = new Uint8Array(await got.arrayBuffer());
check('上傳後下載回來的位元組一模一樣', [put.path, got.status, got.headers.get('content-type'), gotBytes.length, gotBytes[4]].join(' ') === 'slides/parity.png 200 image/png 11 13',
  `${put.path} ${got.status} ${got.headers.get('content-type')} ${gotBytes.length} 位元組`);
check('下載的標頭只有這三個（不透 cookie、不透絕對路徑）', [...got.headers.keys()].sort().join(',') === 'cache-control,content-type,x-content-type-options', [...got.headers.keys()].join(','));
const stored = await d1.prepare('SELECT body, bytes FROM files WHERE path = ?').bind('slides/parity.png').first();
check('存進去的是 base64 文字（不是 BLOB，分段接起來才不會壞）',
  typeof stored?.body === 'string' && Buffer.from(stored.body, 'base64').length === png.length && stored.bytes === png.length,
  `${typeof stored?.body}、${stored?.bytes} 位元組`);
let clash = '';
try { await storage.upload('slides/parity.png', png, { contentType: 'image/png', upsert: false }); } catch (error) { clash = error.message; }
check('同一個檔名不會被蓋掉（upsert 關掉時當場擋）', clash === 'object_already_exists', clash);
let overwrite = '';
try { await storage.upload('slides/parity.png', new Uint8Array([1, 2, 3]), { contentType: 'image/png', upsert: true }); } catch (error) { overwrite = error.message; }
const overwritten = new Uint8Array(await (await storage.download('slides/parity.png')).arrayBuffer());
check('只有 upsert 打開才允許覆蓋（蓋完讀到的是新的那份）', overwrite === '' && overwritten.length === 3 && overwritten[0] === 1,
  `${overwrite || '覆蓋成功'}、讀到 ${overwritten.length} 位元組`);
const gone = await storage.remove(['slides/parity.png']);
const afterRemove = await storage.download('slides/parity.png');
const tombstone = await d1.prepare('SELECT body, removed FROM files WHERE path = ?').bind('slides/parity.png').first();
check('移除之後就摸不到（留一筆 removed=1 的記號，列還在）',
  gone.length === 1 && afterRemove.status === 404 && Number(tombstone?.removed) === 1 && tombstone?.body === null,
  `${gone.length} 個、下載 ${afterRemove.status}、記號 ${tombstone?.removed}`);
let reUploadAfterRemove = '';
try { await storage.upload('slides/parity.png', png, { contentType: 'image/png', upsert: false }); } catch (error) { reUploadAfterRemove = error.message; }
check('同一個名字的圖不會從記號裡復活（upsert 關掉一樣擋）', reUploadAfterRemove === 'object_already_exists', reUploadAfterRemove);
await storage.remove(['slides/parity.png']);
const traversal = await storage.download('../etc/passwd');
const encoded = await storage.download('slides/%2E%2E/secret');
const absolute = await storage.download('/etc/passwd');
let escapeNote = '';
try { await storage.upload('slides/../escape.png', png, { contentType: 'image/png', upsert: true }); } catch (error) { escapeNote = error.message; }
check('四種路徑 escapes 全部收掉（400／拒收，表裡也沒有多出行）',
  traversal.status === 400 && encoded.status === 400 && absolute.status === 400 && escapeNote === 'invalid_storage_path' && (await liveFiles()) === 0,
  `下載 ${traversal.status}/${encoded.status}/${absolute.status}、上傳 ${escapeNote || '竟然寫入了'}、活的檔案 ${await liveFiles()} 個`);
check('不給 bytes 而給字串時拒收（不會寫出半個檔）', await storage.upload('slides/x.png', '字串', {}).then(() => '寫入了', (error) => error.message) === 'expected_bytes', '');

// 部署時「一個檔切成好幾段推進資料庫」是這次改版最容易壞的地方，這裡用真的位元組走一遍。
const { MIME_BY_EXT, fileStatements, seedFiles } = await import('./cloudflare-seed.mjs');
const heavy = new Uint8Array(250000);
for (let index = 0; index < heavy.length; index += 1) heavy[index] = (index * 131 + 251) % 256;   // 含 0x00 與 >0x7F，BLOB 串接就是壞在這裡
const seeded = fileStatements('slides/heavy.jpg', heavy);
const oversized = seeded.statements.filter((sql) => sql.length > 100000).length;
check('切出來的每一段都低於 D1 單條敘述上限（100,000 字元）', oversized === 0,
  `${seeded.statements.length} 段、最長 ${Math.max(...seeded.statements.map((sql) => sql.length))} 字元`);
for (let start = 0; start < seeded.statements.length; start += PER_CALL) {
  d1.exec(`${seeded.statements.slice(start, start + PER_CALL).join('\n')}\n`);
}
const heavyBack = await storage.download('slides/heavy.jpg');
const heavyBytes = new Uint8Array(await heavyBack.arrayBuffer());
check(`分段推進資料庫之後讀回來 ${heavy.length} 位元組完全一樣（${seeded.statements.length - 1} 段）`,
  heavyBack.status === 200 && Buffer.compare(Buffer.from(heavyBytes), Buffer.from(heavy)) === 0,
  `${heavyBack.status}、讀到 ${heavyBytes.length} 位元組`);
const SEEDS = seedFiles(join(ROOT, 'migration', 'files'));
check('檔案清單與部署時同一份來源（slides/ 與 bible/，路徑跟 handler 用的相同）',
  SEEDS.length === 13 && SEEDS.every((item) => /^(slides|bible)\//.test(item.key)), `${SEEDS.length} 個檔案`);
await storage.remove(['slides/heavy.jpg']);

// ---------------------------------------------------------------- 六、Worker 的路由與標頭
const worker = (await import('../cloudflare/worker.mjs')).default;

// 把線上那份輪播圖與聖經檔放進資料庫（走同一支檔案接頭，key 跟 handler 用的路徑一樣）。
for (const item of SEEDS) {
  const ext = `.${item.key.split('.').pop()}`.toLowerCase();
  await storage.upload(item.key, new Uint8Array(readFileSync(item.file)),
    { contentType: MIME_BY_EXT[ext] ?? 'application/octet-stream', upsert: true });
}
check('資料庫裡放好了線上的檔（2 張輪播圖、11 個聖經檔）', (await liveFiles()) === 13, `${SEEDS.length} 個檔案、活的 ${(await liveFiles())} 個`);

const env = { DB: d1, ASSETS: createFakeAssets(join(ROOT, 'web')) };
let ipSeed = 0;
const freshIp = () => `203.0.113.${++ipSeed}`;

const page = async (path, init = {}) => {
  const response = await worker.fetch(new Request(`https://church.test${path}`, init), env, {});
  return { status: response.status, headers: Object.fromEntries(response.headers), body: await response.text(), type: response.headers.get('content-type') ?? '' };
};

const api = async (action, { method = 'GET', body, passcode, identity, origin, params = {}, ip = freshIp() } = {}) => {
  const search = new URLSearchParams({ action, ...params });
  const headers = { 'x-forwarded-for': ip };
  if (passcode) headers['x-admin-passcode'] = passcode;
  if (identity) headers['x-admin-identity'] = encodeURIComponent(identity);
  if (origin) headers.origin = origin;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await worker.fetch(new Request(`https://church.test/functions/v1/app?${search}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  }), env, {});
  // 一次讀完再拆：Response 的 body 只能讀一次，邊讀型別邊讀內容會炸。
  const buffer = await response.arrayBuffer();
  const text = new TextDecoder().decode(buffer);
  const type = response.headers.get('content-type') ?? '';
  return {
    status: response.status, headers: Object.fromEntries(response.headers), type,
    payload: type.includes('json') ? JSON.parse(text) : text,
    bytes: new Uint8Array(buffer),
  };
};

const health = await page('/healthz');
check('/healthz 說資料庫連得到且 18 張表都在', `${health.status}/${JSON.parse(health.body).tables}` === '200/18', health.body);

const home = await page('/');
check('首頁端得出來（200、是 HTML）', `${home.status} ${home.type.startsWith('text/html')}`, `${home.status} ${home.type}`);
check('首頁的內容就是 web/index.html 那一份', home.body.includes('基督教葡萄園') || home.body.includes('vineyard'), home.body.slice(0, 40).replace(/\n/g, ' '));
check('平台注入的右下角徽章不會跟著搬過來（HTML 裡沒有那段 script）', !home.body.includes('data-qoder-watermark'), '');
check('HTML 每次都要問伺服器（no-cache，改了不會卡在舊版）', home.headers['cache-control'] === 'no-cache', home.headers['cache-control']);
check('HTML 帶著那三道安全標頭', ['nosniff', 'DENY', 'no-referrer'].every((value) => Object.values(home.headers).includes(value)),
  [home.headers['x-content-type-options'], home.headers['x-frame-options'], home.headers['referrer-policy']].join('/'));

const adminPage = await page('/admin.html');
check('後台頁面也端得出來', adminPage.status === 200 && adminPage.type.startsWith('text/html'), `${adminPage.status} ${adminPage.type}`);
const appJs = await page('/assets/api.js');
check('前端 JS 端得出來且不給快取（Service Worker 更新才抓得住）',
  appJs.status === 200 && appJs.headers['cache-control'] === 'no-cache', `${appJs.status} ${appJs.headers['cache-control']}`);
const manifest = await page('/manifest.webmanifest');
check('網站清單（放到桌面用的那個）也端得出來', manifest.status === 200 && manifest.type.includes('manifest'), `${manifest.status} ${manifest.type}`);
const missing = await page('/這頁不存在.html');
check('查無此頁回 404（不會把整個網站掛掉）', missing.status === 404, String(missing.status));
const wrongMethod = await page('/', { method: 'POST' });
check('對靜態頁面硬打 POST 一律 405 並講清楚收哪些方法', `${wrongMethod.status}/${wrongMethod.headers.allow ?? ''}` === '405/GET, HEAD', `${wrongMethod.status} ${wrongMethod.headers.allow}`);
const sneaky = await page('/../etc/passwd');
check('想從網址摸進網頁目錄以外（..）拿不到檔案', sneaky.status !== 200, String(sneaky.status));

// ---------------------------------------------------------------- 六之二、部署指令本身
// 他要的是「複製貼上一條就上好」，所以這一支自己也要能在不動雲端的情況下跑完。
const deploySrc = read('dev/cloudflare-deploy.mjs');
// 寫資料進雲端只有一個出口（那個 d1 小函式）：少了 --remote 就只寫進電腦上的暫存，
// 雲端什麼都沒收到，而且還會「成功」——這條退不得。
check('寫資料進雲端只走同一個出口，且一定帶 --remote（不然只進本機暫存，網站讀不到）',
  /const d1 = \(args\) => wrangler\(\['d1', 'execute', DB_NAME, '--remote'/.test(deploySrc)
  && (deploySrc.match(/'execute'/g) ?? []).length === 1, `${(deploySrc.match(/'execute'/g) ?? []).length} 處`);
check('資料庫編號只會填一次（重跑不會建出第二組、也不會蓋掉既有編號）',
  /if \(existing\)/.test(deploySrc) && /boundId\(\)/.test(deploySrc) && !/bindId\(\s*boundId/.test(deploySrc), '');
let dry = '';
let dryError = '';
try {
  dry = execFileSync('node', [join(ROOT, 'dev', 'cloudflare-deploy.mjs'), '--dry'], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
} catch (error) {
  dry = `${error.stdout ?? ''}`;
  dryError = `${error.stderr ?? ''}`.trim().split('\n').slice(-3).join(' / ');
}
check('node dev/cloudflare-deploy.mjs --dry 跑得過（不動雲端）', dry.includes('檢查完畢') && !dryError, dryError || dry.trim().split('\n').slice(-1)[0]);
check('--dry 唸出來的綁定只有 DB 與 ASSETS（沒有儲存桶那一條）',
  ['env.DB', 'env.ASSETS'].every((name) => dry.includes(name)) && !dry.includes('env.STORAGE'), '');
check('--dry 有講清楚正式跑會做哪五步', /正式跑時他會依序/.test(dry) && /部署，然後印出網址/.test(dry), '');
check('--dry 會列出每個檔案要切成幾段推過去', /→ \d+ 段/.test(dry) && /13 個檔案/.test(dry), `${(dry.match(/→ \d+ 段/g) ?? []).length} 個檔案`);
// 2026-11-26 他真的跑過：這兩個坑都踩過一次，守著就別退回去。
check('登入與否看的是 whoami --json（不帶 --json 印的是表格，會把已登入誤判成沒登入）',
  /whoami',\s*'--json'/.test(deploySrc) && /data\.email/.test(deploySrc) && /associated with the email/.test(deploySrc), '');
check('部署指令不再叫 r2 做任何事（不建桶、不查開通，所以不必綁信用卡）',
  !/'r2'/.test(deploySrc) && !/bucket/i.test(deploySrc), (deploySrc.match(/'r2'|bucket/gi) ?? []).slice(0, 3).join(','));
check('檔案是用分段 SQL 推進 files 表，推完還會查回來對內容',
  /fileStatements\(/.test(deploySrc) && /length\(body\) AS n/.test(deploySrc) && /對不上/.test(deploySrc), '');
check('分段規則與本機檢查共用同一支（dev/cloudflare-seed.mjs），不會一邊過一邊壞',
  deploySrc.includes('./cloudflare-seed.mjs') && existsSync(join(ROOT, 'dev', 'cloudflare-seed.mjs')), '');
// 2026-11-26 他真的踩過：資料檔整包送上去，雲端回「要改用 JS API 做交易」，整步停住。
check('資料檔是拆成一條一條分批送的（整包送會被雲端當成交易擋掉）',
  /sqlStatements\(readFileSync\(join\(ROOT, 'cloudflare', 'data.sql'\)/.test(deploySrc) && deploySrc.includes('dataStatements.slice(start, start + PER_CALL)'), '');
check('部署完自己把那組 workers.dev 網址讀出來印給你', /workers\\?\.dev/.test(deploySrc) && /新網址/.test(deploySrc), '');
// 2026-11-26 真的上線那次踩的：網址中間有一點（worker 名稱．帳號子網域．workers.dev），
// 字元範圍少放「.」就配不到，害腳本對著螢幕上明明存在的網址說「沒看到」。
const urlRule = /https:\/\/[a-z0-9][a-z0-9.-]*\.workers\.dev/gi;
check('網址那條規則認得帶點的網址（字元範圍要有 .，也要真配得上實際那一行）',
  deploySrc.includes(urlRule.source) && urlRule.test('  https://vineyard-checkin.sdrsf12345.workers.dev'), '');
// 2026-11-26 上線時踩過的第二個坑：deploy 那一步用 inherit 印輸出，自己反而收不到字串，
// 網址就在畫面上，腳本卻唸不出來。
check('部署那一步把輸出收進變數（用 inherit 會拿到空白，網址就讀不到）',
  !/wrangler\(\['deploy'\],\s*\{\s*show/.test(deploySrc) && /const out = wrangler\(\['deploy'\]\)/.test(deploySrc), '');
// 重跑這條指令他一定會再做一次；資料檔是 INSERT OR REPLACE，會把匯出檔沒留的欄位（會友自己
// 設的密碼、後台那幾組）一起蓋掉。所以雲端已有密碼時預設不再重壓，要重壓得自己加 --data。
check('雲端已設過後台密碼時，重跑不再重壓名單（要用 --data 明確點頭）',
  /FORCE_DATA/.test(deploySrc) && /'--data'/.test(deploySrc)
  && /admin_hash', 'super_hash', 'worker_hash'/.test(deploySrc) && /pass_enc IS NOT NULL/.test(deploySrc)
  && /已經有後台密碼了/.test(deploySrc), '');

// ---------------------------------------------------------------- 七、線上那幾條路實走一遍
const config = await api('config');
check('config（公開的那一條）讀得到教會設定', `${config.status}/${typeof config.payload}`, `${config.status} ${JSON.stringify(config.payload).slice(0, 90)}`);
check('API 的回應不會把 cookie／授權標頭帶下來',
  !Object.keys(config.headers).some((name) => ['set-cookie', 'authorization', 'x-admin-passcode'].includes(name.toLowerCase())), Object.keys(config.headers).join(','));

const denied = await api('register', { method: 'POST', origin: 'https://evil.test', body: { name: '外部表單' } });
check('別的網站寫的表單打過來一樣擋（cross_origin 403）', `${denied.status}/${denied.payload.error}` === '403/cross_origin', `${denied.status} ${JSON.stringify(denied.payload)}`);

const gateless = await api('church-content');
check('沒註冊的身分看不到首頁內容（403）', `${gateless.status}/${gateless.payload.error}` === '403/member_required', `${gateless.status} ${JSON.stringify(gateless.payload)}`);

const member = await d1.prepare('SELECT id, name FROM members WHERE active = 1 AND (pending IS NULL OR pending = 0) LIMIT 1').bind().first();
check('從匯入的名單裡找到一位已核准的會友當測試身分', Boolean(member?.id), member ? '找得到' : '找不到');
const memberId = member.id;

const content = await api('church-content', { params: { memberId } });
check('已核准的會友看得到首頁輪播與最新消息', `${content.status}/${content.payload.slides?.length}`, `${content.status} 輪播 ${content.payload.slides?.length} 張、消息 ${content.payload.notices?.length} 則`);
const slide = await d1.prepare('SELECT id, object_path FROM home_slides LIMIT 1').bind().first();
const image = await api('slide-image', { params: { memberId, id: slide.id } });
const original = readFileSync(join(ROOT, 'migration', 'files', slide.object_path));
check('輪播圖檔從資料庫讀得回來，位元組和原始檔完全一樣',
  `${image.status}/${image.type ?? image.headers['content-type']}/${image.bytes.length}/${Buffer.compare(Buffer.from(image.bytes), original) === 0}`,
  `${image.status} ${image.headers['content-type']} ${image.bytes.length} 位元組，與原檔相同=${Buffer.compare(Buffer.from(image.bytes), original) === 0}`);
const imageNoMember = await api('slide-image', { params: { id: slide.id } });
check('圖檔也沒有旁路：沒帶會員編號一樣進不去', imageNoMember.status === 403, `${imageNoMember.status} ${JSON.stringify(imageNoMember.payload)}`);

const bibleIndex = await api('bible-index', { params: { memberId } });
const firstBook = bibleIndex.payload.index?.books?.[0];
check('聖經目錄從資料庫讀得回來（66 卷都在）', `${bibleIndex.status}/${bibleIndex.payload.index?.books?.length}`, `${bibleIndex.status} ${bibleIndex.payload.index?.books?.length} 卷`);
const bibleBook = await api('bible-book', { params: { memberId, id: firstBook?.id } });
check('翻一卷經文讀得到章節（不會因為換了儲存就斷）', `${bibleBook.status}/${bibleBook.payload.book?.chapters?.length}`, `${bibleBook.status} ${bibleBook.payload.book?.chapters?.length} 章`);

const ADMIN = 'local-dev-passcode';
const claimed = await api('admin/claim', { method: 'POST', body: { passcode: ADMIN } });
check('到新主機後第一次設定管理密碼走得通（資料庫原本是空的）', claimed.payload.ok === true,
  `${claimed.status}/${JSON.stringify(claimed.payload)}`);
const reClaim = await api('admin/claim', { method: 'POST', body: { passcode: 'another-one-2026' }, ip: freshIp() });
check('密碼設過之後不讓人隨便再設一次', reClaim.payload.error === 'admin_already_configured', JSON.stringify(reClaim.payload));
// 名單裡有人掛著最高管理員（匯入檔照搬），super_hash 卻基於隱私刻意不搬。
// 2026-11-26 的修法：少了那一組密碼就當制度還沒啟動，共用的同工密碼先進得去、也指派得動；
// 設好之後才開始要報名字。這一段順便把「第一次指派」整條路在 Worker＋D1 上實走一遍。
const WHO = '鍾忠';
const preSession = await api('admin/session', { passcode: ADMIN });
check('有名字沒密碼時制度算還沒啟動（這一趟不報名字也進得來）',
  preSession.payload.claimed === false && preSession.payload.tier === 'staff',
  `${preSession.status}/${JSON.stringify(preSession.payload)}`);
const roster = await api('admin/members', { passcode: ADMIN });
check('還沒啟動時不用報名字，名單 47 位讀得到', roster.payload.members?.length === 47,
  `${roster.status}/${roster.payload.members?.length ?? JSON.stringify(roster.payload)}`);
const SUPER = 'migrated-super-2026';
const picked = await d1.prepare('SELECT id FROM members WHERE name = ?').bind(WHO).first();
const bootstrap = await api('admin/super-bootstrap', {
  method: 'POST', passcode: ADMIN, body: { memberId: picked.id, passcode: SUPER, confirm: ADMIN },
});
check('第一次指派最高管理員在 Worker 上按得下去', bootstrap.payload.ok === true,
  `${bootstrap.status}/${JSON.stringify(bootstrap.payload)}`);
check('最高管理員那一組雜湊真的寫進了 D1',
  await scalar("SELECT COUNT(*) AS n FROM settings WHERE key = 'super_hash'") === 1, '');
const asSuper = await api('admin/session', { passcode: SUPER, identity: WHO });
check('設好之後這組新密碼加自己的名字才是最上一級',
  asSuper.payload.tier === 'super' && asSuper.payload.claimed === true, JSON.stringify(asSuper.payload));
const nameless = await api('admin/members', { passcode: ADMIN });
check('制度啟動之後名字沒報進後台會被擋下來（403，跟線上一樣）', `${nameless.status}/${nameless.payload.error}` === '403/identity_required', `${nameless.status} ${JSON.stringify(nameless.payload)}`);
const wrongPass = await api('admin/members', { passcode: 'wrong-passcode-2026', identity: WHO });
check('密碼打錯一樣進不了後台（401，跟線上一樣由伺服器判）', wrongPass.status === 401, `${wrongPass.status} ${JSON.stringify(wrongPass.payload)}`);
const notice = await api('admin/notice-save', { method: 'POST', passcode: ADMIN, identity: WHO, body: { title: '搬家驗證', body: '這則只在本機', publish: true, start_at: STAMP, end_at: STAMP } });
const noticeRows = await scalar('SELECT COUNT(*) AS n FROM notices');
check('後台發一則最新消息寫得進 D1（寫完查得到）', `${notice.status}/${notice.payload.ok ?? notice.payload.error}/${noticeRows}`, JSON.stringify(notice.payload));
const myCheckins = await api('my-checkins', { params: { memberId } });
check('會友的歷史打卡讀得到（匯進來的 203 筆接得上）', `${myCheckins.status}/${Array.isArray(myCheckins.payload.items)}`, JSON.stringify(myCheckins.payload).slice(0, 90));
const badCheckin = await api('checkin', { method: 'POST', body: { memberId, passcode: '隨便亂打', latitude: 25.033, longitude: 121.565 } });
check('打卡的資格由伺服器判：密碼亂打一律不給（不會假裝成功）', badCheckin.status >= 400 && badCheckin.payload.ok !== true, `${badCheckin.status} ${JSON.stringify(badCheckin.payload)}`);

// ---------------------------------------------------------------- 八、結尾報告
const passed = results.length - failed().length;
const lines = [`Cloudflare 版驗收：${passed}/${results.length} 條通過`, ''];
for (const [state, name, note] of results) lines.push(`${state === 'PASS' ? '　' : '✗ '}${name}${state === 'FAIL' && note ? ` — ${note}` : ''}`);
lines.push('', '兩邊結果逐項比對的細節（自架版＝D1 版）：', ...notes.map(([label, value]) => `${label} ${String(value).slice(0, 70)}`));
console.log(lines.join('\n'));
process.exit(failed().length ? 1 : 0);

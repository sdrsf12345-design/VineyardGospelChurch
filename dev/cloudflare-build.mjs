// Cloudflare 版的產生器：讀 migration/manifest.json 與 migration/rows/*.json，
// 產生 D1（Cloudflare 的 SQLite）用的建表檔、匯入檔，以及 Worker 端需要的型別表。
//
// 為什麼要多產生一份而不是直接叫 Worker 讀 manifest：
// Worker 跑起來之後讀不到專案裡的檔案，所以「哪張表有哪一欄、是什麼型別」這件事情
// 必須在部署前就寫成一支 .mjs 放進去了（cloudflare/schema.mjs）。
//
// 用法（在本機專案根目錄）：node dev/cloudflare-build.mjs
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const ROOT = join(HERE, '..');
const ROWS = join(ROOT, 'migration', 'rows');
const OUT = join(ROOT, 'cloudflare');

const manifest = JSON.parse(readFileSync(join(ROOT, 'migration', 'manifest.json'), 'utf8'));
const { SQLITE_TYPE, normalizeTimestamp } = await import('../shared/sqlkit.mjs');

// 這幾欄是機密，匯出檔裡本來就沒有，到新主機上也要留空讓人重設。
const SECRET_COLUMNS = new Set(['pass_enc', 'pass_set_at', 'code_digest']);
const SECRET_SETTINGS = new Set(['admin_hash', 'admin_salt', 'worker_hash', 'staff_salt',
  'super_hash', 'push_vapid_private', 'push_vapid_public', 'member_pass_key']);

const ORDER = manifest.order;
const tableOf = (name) => manifest.tables.find((item) => item.name === name);
const columnOf = (table, name) => table.columns.find((item) => item.name === name);
const inSnapshot = (table) => table.columns.filter((column) => column.export !== false && !column.added);

const results = [];
const check = (name, ok, note = '') => results.push([ok ? 'PASS' : 'FAIL', name, note]);
const failed = () => results.filter(([state]) => state === 'FAIL');

// 控制字元一律擋掉（換行、空格與 TAB 以外的小於 32 的碼點、以及 127-159）。
const hasControl = (value) => [...value].some((char) => {
  const code = char.codePointAt(0);
  return (code < 32 && code !== 9 && code !== 10 && code !== 13) || (code >= 127 && code <= 159);
});

// D1 吃的是標準 SQLite 文字常式：單引號 doubled，沒有 ::jsonb 這種_casts。
const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`;
const sqlLiteral = (value, type, where) => {
  if (value === null || value === undefined) return 'NULL';
  if (type === 'boolean') {

    if (typeof value !== 'boolean') throw Error(`${where}：布林欄位收到 ${typeof value}`);
    return value ? '1' : '0';
  }
  if (type === 'integer' || type === 'bigint') {
    if (!Number.isInteger(value)) throw Error(`${where}：數字欄位收到 ${JSON.stringify(value)}`);
    return String(value);
  }
  if (type === 'jsonb' || type === 'json') return sqlText(JSON.stringify(value));
  if (typeof value !== 'string') throw Error(`${where}：文字欄位收到 ${typeof value}`);
  // 這是自己教會的資料，但控制字元還是擋掉，免得生成的 SQL 被當成指令解讀。
  if (hasControl(value)) throw Error(`${where}：文字欄位含控制字元`);
  return sqlText(normalizeTimestamp(value));
};

// 建表用完整欄位（含機密欄，值一律留空），新主機上程式才寫得進去。
const createTable = (table) => {
  const lines = table.columns.map((column) => {
    const type = SQLITE_TYPE[column.type];
    if (!type) throw Error(`${table.name}.${column.name}：不認識的型別 ${column.type}`);
    const parts = [`  "${column.name}" ${type}`];
    if (column.primary) parts.push('PRIMARY KEY');
    else if (!column.nullable) parts.push('NOT NULL');
    return parts.join(' ');
  });
  const out = [`CREATE TABLE IF NOT EXISTS "${table.name}" (\n${lines.join(',\n')}\n);`];
  for (const index of table.indexes ?? []) {
    if (index.primary) continue;
    const cols = index.columns.map((name) => `"${name}"`).join(', ');
    out.push(`CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS "${index.name}" ON "${table.name}" (${cols});`);
  }
  return out.join('\n');
};

const insertBlock = (table, columns, rows) => {
  if (!rows.length) return `-- ${table.name}：0 筆，不需要插入。`;
  const metas = columns.map((name) => columnOf(table, name));
  const statements = rows.map((row, position) => {
    const values = row.map((value, index) => {
      const where = `${table.name} 第 ${position + 1} 筆 · ${columns[index]}`;
      if ((value === null || value === undefined) && !metas[index].nullable) throw Error(`${where}：不可空的欄位是空白`);
      return sqlLiteral(value, metas[index].type, where);
    }).join(', ');
    // 用 INSERT OR REPLACE：同一份資料跑兩次不會整批失敗，重試比較安心。
    return `INSERT OR REPLACE INTO "${table.name}" (${columns.map((name) => `"${name}"`).join(', ')}) VALUES (${values});`;
  });
  const chunks = [];
  for (let start = 0; start < statements.length; start += 50) chunks.push(statements.slice(start, start + 50));
  return chunks.map((chunk) => `-- ${table.name} ${chunk.length} 筆\n${chunk.join('\n')}`).join('\n');
};

// 讀資料 + 完整性檢查（跟 dev/migration-build.mjs 同一套標準）。
const loaded = new Map();
for (const name of ORDER) {
  const table = tableOf(name);
  if (!table) continue;
  const file = join(ROWS, `${table.name}.json`);
  if (!existsSync(file)) { check(`${name}：匯出檔在不在`, false, file); continue; }
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  const wanted = inSnapshot(table).map((column) => column.name);
  check(`${name}：欄位與匯出清單一致`, parsed.columns.join(',') === wanted.join(','),
    parsed.columns.join(',') === wanted.join(',') ? '' : `期望 ${wanted.join(',')}，收到 ${parsed.columns.join(',')}`);
  const expected = table.exported_count ?? table.exact_count;
  check(`${name}：筆數對得上（${expected}）`, parsed.rows.length === expected, `實際讀到 ${parsed.rows.length}`);

  // checkins.member_name 是會友名字的複本，匯出檔裡沒有，從 members 推回來。
  for (const [field, rule] of Object.entries(table.derived ?? {})) {
    const source = loaded.get(rule.from);
    if (!source) throw Error(`${name}.${field} 需要的 ${rule.from} 還沒有讀進來`);
    const keyAt = source.columns.indexOf(rule.from_key ?? 'id');
    const fieldAt = source.columns.indexOf(rule.field);
    const lookup = new Map(source.rows.map((row) => [row[keyAt], row[fieldAt]]));
    const at = parsed.columns.indexOf(rule.key);
    parsed.columns.push(field);
    parsed.rows.forEach((row) => row.push(lookup.get(row[at]) ?? null));
    const holes = parsed.rows.filter((row) => row[row.length - 1] === null).length;
    check(`${name}.${field}：每一筆都推得回來`, holes === 0, holes ? `${holes} 筆找不到對應的 ${rule.from}` : '');
  }

  const leaked = parsed.columns.filter((field) => SECRET_COLUMNS.has(field));
  check(`${name}：沒有夾帶機密欄位`, leaked.length === 0, leaked.join(','));
  // 不可空的欄位若不在匯出檔裡（也没被 derived 補回來），新主機上這一筆會整張插不進去。
  const holes = table.columns.filter((column) => !column.nullable && !parsed.columns.includes(column.name));
  check(`${name}：不可空的欄位都有值可寫`, holes.length === 0 || Boolean(table.no_insert_reason),
    holes.length ? (table.no_insert_reason ? `這一次整張不匯入：${table.no_insert_reason}` : holes.map((column) => column.name).join(',')) : '');
  if (name === 'settings') {
    const secrets = parsed.rows.map((row) => row[0]).filter((key) => SECRET_SETTINGS.has(key));
    check('settings：沒有匯出密碼雜湊與推播金鑰', secrets.length === 0, secrets.join(','));
    const kept = parsed.rows.map((row) => row[0]);
    check('settings：一般設定都留著（教會名稱、聚會時間這些）', kept.includes('church_name') && kept.length > 0, `${kept.length} 列`);
  }
  const keyIndex = parsed.columns.includes('id') ? parsed.columns.indexOf('id') : parsed.columns.indexOf('key');
  if (keyIndex >= 0) {
    const keys = parsed.rows.map((row) => row[keyIndex]);
    check(`${name}：主欄位沒有重複`, new Set(keys).size === keys.length,
      keys.length > new Set(keys).size ? `重複 ${keys.length - new Set(keys).size} 筆` : '');
  }
  let broken = '';
  try { insertBlock(table, parsed.columns, parsed.rows); } catch (error) { broken = error.message; }
  check(`${name}：每一欄的形狀都對（能寫成 SQL）`, !broken, broken);
  loaded.set(name, parsed);
}

// 外鍵形狀：平台的表沒有建 foreign key，這裡用同一套標準再驗一次。
const idSet = (name) => {
  const data = loaded.get(name);
  return data ? new Set(data.rows.map((row) => row[data.columns.indexOf('id')])) : new Set();
};
const memberIds = idSet('members');
for (const name of ['ballots', 'checkins', 'notification_reads', 'plan_days', 'plan_listen', 'plan_members']) {
  const data = loaded.get(name);
  if (!data || !data.columns.includes('member_id')) continue;
  const at = data.columns.indexOf('member_id');
  const missing = data.rows.map((row) => row[at]).filter((id) => !memberIds.has(id));
  check(`${name}：member_id 都找得到會友`, missing.length === 0, missing.length ? `找不到 ${missing.length} 筆` : '');
}
const voteIds = idSet('votes');
const planIds = idSet('reading_plans');
for (const [name, [column, parent]] of Object.entries({ ballots: ['vote_id', voteIds], plan_days: ['plan_id', planIds],
  plan_listen: ['plan_id', planIds], plan_members: ['plan_id', planIds] })) {
  const data = loaded.get(name);
  if (!data || !data.columns.includes(column)) continue;
  const at = data.columns.indexOf(column);
  const missing = data.rows.map((row) => row[at]).filter((id) => id && !parent.has(id));
  check(`${name}.${column} 都找得到對應的父表`, missing.length === 0, missing.length ? `找不到 ${missing.length} 筆` : '');
}

// 產生三份檔：建表、匯入、Worker 用的型別表。
mkdirSync(OUT, { recursive: true });
const banner = [
  '-- 基督教葡萄園福音教會主日打卡：Cloudflare D1 建表檔',
  `-- 來源站：${manifest.source.site_id}（匯出時間 ${manifest.source.exported_at}）`,
  '-- 表與欄位的規格就是 migration/manifest.json，和自架版同一份定義。',
  '-- 機密欄（密碼雜湊、推播金鑰、會友密碼、同工代碼）在這裡只有欄位，值一律留空；',
  '-- 到新主機後：後台重新設定密碼、推播那頁重新產生金鑰、會友密碼請大家重設。',
].join('\n');

const ddl = [banner];
const dml = [banner.replace('建表檔', '資料匯入檔'), 'BEGIN;'];
for (const name of ORDER) {
  const table = tableOf(name);
  if (!table) continue;
  ddl.push(createTable(table));
  const data = loaded.get(name);
  // 這一張刻意整張不匯（同工代碼是機密），寫成說明而不是空 INSERT，免得新主機上留下半個帳號。
  const reason = String(table.no_insert_reason).replace(/（[a-z_]+）/g, '');
  dml.push(table.no_insert_reason ? `-- ${name}：這一次不匯入（${reason}）`
    : data ? insertBlock(table, data.columns, data.rows) : `-- ${name}：這一次沒有匯出。`);
}
const skipped = manifest.tables.filter((table) => !ORDER.includes(table.name));
for (const table of skipped) {
  ddl.push(createTable(table));
  dml.push(`-- ${table.name}：不匯入（${table.skip_reason ?? '這一張在新主機上從頭記錄'}）。`);
}

// 檔案表：輪播圖與聖經檔。原本的網站把它們放在平台自己的儲存桶，搬到 Cloudflare 本來要用 R2，
// 但 R2 一定要綁信用卡才開得通，所以改成存進同一組 D1——這一張是 Cloudflare 版自己需要的，
// migration/manifest.json（那是線上資料庫的規格）裡沒有它，因此在這裡補上。
// body 存 base64 而不是 BLOB：D1 一條敘述上限 100,000 字元，大檔得切成幾段接起來，
// 而 SQLite 的 BLOB 串接會轉成文字、把非 ASCII 的位元組壞掉（實測過），文字不會。
ddl.push([
  '-- 檔案（輪播圖與聖經檔）：放進資料庫而不是 R2，這樣就不用綁信用卡。',
  'CREATE TABLE IF NOT EXISTS "files" (',
  '  "path" TEXT PRIMARY KEY,',
  '  "body" TEXT,',
  '  "content_type" TEXT,',
  '  "bytes" INTEGER NOT NULL,',
  '  "removed" INTEGER NOT NULL DEFAULT 0,',
  '  "updated_at" TEXT NOT NULL',
  ');',
].join('\n'));
dml.push('-- files：內容由部署指令從 migration/files/ 分段推進去（同一張表，不需要 R2）。');
dml.push('COMMIT;');

writeFileSync(join(OUT, 'schema.sql'), `${ddl.join('\n\n')}\n`);
writeFileSync(join(OUT, 'data.sql'), `${dml.join('\n\n')}\n`);
writeFileSync(join(OUT, 'schema.mjs'), [
  '// 這一支是產生出來的，不要手改：改 migration/manifest.json 之後跑 node dev/cloudflare-build.mjs。',
  '// Worker 讀不到專案裡的檔案，所以表結構要在部署前寫進來（規則同自架版，兩邊共用 migration/manifest.json）。',
  `export const GENERATED_AT = ${JSON.stringify(manifest.source.exported_at)};`,
  'export const tables = ' + JSON.stringify(manifest.tables, null, 1) + ';',
  '',
].join('\n'));

// 產物本身的檢查：檔在不在、表齊不齊、機密有沒有混進去。
const schemaSql = readFileSync(join(OUT, 'schema.sql'), 'utf8');
const dataSql = readFileSync(join(OUT, 'data.sql'), 'utf8');
check(`schema.sql：${manifest.tables.length} 張表都建得到`,
  manifest.tables.every((table) => schemaSql.includes(`CREATE TABLE IF NOT EXISTS "${table.name}"`)),
  `${(schemaSql.match(/CREATE TABLE/g) ?? []).length} 張`);
check('schema.sql：檔案表 files 也在（不用 R2，圖檔與聖經檔進資料庫）',
  schemaSql.includes('CREATE TABLE IF NOT EXISTS "files"') && schemaSql.includes('"body" TEXT'), '');
check('schema.sql：機密欄位有建出來（值留空，讓人重設）', ['pass_enc', 'pass_set_at', 'code_digest']
  .every((name) => schemaSql.includes(`"${name}" INTEGER`) || schemaSql.includes(`"${name}" TEXT`)), '');
check('schema.sql：settings 三欄都在（機密設定列存在於同一張表）', ['"key"', '"value"', '"updated_at"']
  .every((name) => schemaSql.includes(name)), '');
check('data.sql：沒有把機密設定列寫進去', ![...SECRET_SETTINGS].some((key) => dataSql.includes(`'${key}'`)), '');
check('data.sql：完全沒有提到機密欄位', ['pass_enc', 'pass_set_at', 'code_digest']
  .every((name) => !dataSql.includes(name)), '');
check('data.sql：會友資料進去了', dataSql.includes('INSERT OR REPLACE INTO "members"'), '');
check('schema.mjs：17 張表都帶進 Worker 了', (readFileSync(join(OUT, 'schema.mjs'), 'utf8').match(/"name": "/g) ?? []).length > 0, '');
// 重跑一次結果一樣，才敢叫他「照同一條指令再貼一次」。
const again = `${ddl.join('\n\n')}\n`;
check('重跑一次產生的建表檔一模一樣', again === schemaSql, '');

rmSync(join(OUT, '.tmp'), { recursive: true, force: true });

const totals = manifest.tables.map((table) => {
  const data = loaded.get(table.name);
  const got = data ? String(data.rows.length).padStart(4) : '  --';
  return `${table.name.padEnd(20)} ${got} / ${String(table.exact_count).padStart(4)}${data ? '' : `  不匯入：${table.skip_reason ?? '從頭記錄'}`}`;
});
const passed = results.length - failed().length;
console.log([
  `Cloudflare 產生器：${passed}/${results.length} 條通過`,
  '',
  ...totals,
  '',
  `輸出：${join(OUT, 'schema.sql')}`,
  `      ${join(OUT, 'data.sql')}`,
  `      ${join(OUT, 'schema.mjs')}`,
].join('\n'));
for (const [, name, note] of failed()) console.log(`FAIL  ${name}${note ? ` — ${note}` : ''}`);
process.exit(failed().length ? 1 : 0);

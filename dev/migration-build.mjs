// 搬家用的匯出工具：把 migration/rows/*.json 轉成可以在自己的 Postgres 上跑的
// 建表檔、插入檔、CSV，並檢查這份匯出是不是完整、有沒有把機密夾帶出去。
// 用法：ELECTRON_RUN_AS_NODE=1 /Applications/Qoder.app/Contents/MacOS/Qoder dev/migration-build.mjs
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const ROOT = join(HERE, '..');
const ROWS = join(ROOT, 'migration', 'rows');
const OUT = join(ROOT, 'migration', 'out');

const manifest = JSON.parse(readFileSync(join(ROOT, 'migration', 'manifest.json'), 'utf8'));

// 這幾欄是機密，永遠不該出現在匯出檔裡。
const SECRET_COLUMNS = new Set(['pass_enc', 'pass_set_at', 'code_digest']);
const SECRET_SETTINGS = new Set(['admin_hash', 'admin_salt', 'worker_hash', 'staff_salt',
  'super_hash', 'push_vapid_private', 'push_vapid_public', 'member_pass_key']);

// 匯入順序：先被人指到，再指別人。
const ORDER = manifest.order;
// 這些表的 member_id 必須存在於 members。
const MEMBER_KEYS = ['ballots', 'checkins', 'notification_reads', 'plan_days', 'plan_listen', 'plan_members'];
// 表名 → [自己的欄位, 對應的父表]。平台端沒有建外鍵約束，這裡留註解提醒。
const PARENT_KEYS = { ballots: ['vote_id', 'votes'], plan_days: ['plan_id', 'reading_plans'],
  plan_listen: ['plan_id', 'reading_plans'], plan_members: ['plan_id', 'reading_plans'] };

const results = [];
const check = (name, ok, note = '') => results.push([ok ? 'PASS' : 'FAIL', name, note]);
const failed = () => results.filter(([state]) => state === 'FAIL');
const tableOf = (name) => manifest.tables.find((item) => item.name === name);
const columnOf = (table, name) => table.columns.find((item) => item.name === name);
// 匯出之後才加進表上的欄位（`added`）：新主機上要有這一個欄位，但那一刻的快照裡還沒有值，
// 所以比對欄位清單時要把它算進去，又不能說匯出檔「少了」它。
const inSnapshot = (table) => table.columns.filter((column) => column.export !== false && !column.added);

// standard_conforming_strings=on 之後，單引號只要 doubled 就好，換行可以直接放進去。
const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`;
const sqlValue = (value, type, where) => {
  if (value === null || value === undefined) return 'NULL';
  if (type === 'boolean') {
    if (typeof value !== 'boolean') throw Error(`${where}：布林欄位收到 ${typeof value}`);
    return value ? 'true' : 'false';
  }
  if (type === 'integer' || type === 'bigint') {
    if (!Number.isInteger(value)) throw Error(`${where}：數字欄位收到 ${JSON.stringify(value)}`);
    return String(value);
  }
  if (type === 'jsonb' || type === 'json') return `${sqlText(JSON.stringify(value))}::${type}`;
  if (typeof value !== 'string') throw Error(`${where}：文字欄位收到 ${typeof value}`);
  // 這是自己教會的資料，但控制字元還是擋掉，免得生成的 SQL 被當成指令解讀。
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw Error(`${where}：文字欄位含控制字元`);
  return sqlText(value);
};

const csvCell = (value) => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// 建表用完整欄位（新主機上這些欄位要存在，程式才寫得進去），
// 只有匯入資料時跳過機密欄。
const createTable = (table) => {
  const lines = table.columns.map((column) => {
    const parts = [`  ${column.name} ${column.type}`];
    if (column.primary) parts.push('PRIMARY KEY');
    else if (!column.nullable) parts.push('NOT NULL');
    return parts.join(' ');
  });
  return `CREATE TABLE ${table.name} (\n${lines.join(',\n')}\n);`;
};

const extraSql = (table) => {
  const out = [];
  for (const index of table.indexes ?? []) {
    if (index.primary) continue;
    out.push(`CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX ${index.name} ON ${table.name} (${index.columns.join(', ')});`);
  }
  const parent = PARENT_KEYS[table.name];
  if (parent) out.push(`-- ${table.name}.${parent[0]} 對應 ${parent[1]}.id`);
  if (table.name === 'members') out.push('-- members.name 全站唯一（members_name_key），註冊時靠它認人。');
  return out.join('\n');
};

const insertSql = (table, columns, rows) => {
  if (table.no_insert_reason) return `-- ${table.name}：這一次不匯入（${table.no_insert_reason}）。`;
  if (!rows.length) return `-- ${table.name}：這一次 0 筆，不需要插入。`;
  const metas = columns.map((name) => columnOf(table, name));
  const statements = rows.map((row, position) => {
    const values = row.map((value, index) => {
      const where = `${table.name} 第 ${position + 1} 筆 · ${columns[index]}`;
      // 不可空的欄位留白，到新主機會整批插不進去，在這裡就擋掉。
      if ((value === null || value === undefined) && !metas[index].nullable) throw Error(`${where}：不可空的欄位是空白`);
      return sqlValue(value, metas[index].type, where);
    }).join(', ');
    return `INSERT INTO ${table.name} (${columns.join(', ')}) VALUES (${values});`;
  });
  // 一批一批寫，避免一張表變成一條超長的敘述。
  const chunks = [];
  for (let start = 0; start < statements.length; start += 50) chunks.push(statements.slice(start, start + 50));
  return chunks.map((chunk) => `-- ${table.name} ${chunk.length} 筆\n${chunk.join('\n')}`).join('\n');
};

// 全部先讀進來，外鍵檢查才拿得到 members 與 votes 的 ID。
const loaded = new Map();
for (const table of manifest.tables) {
  if (table.skip_reason) continue;
  const data = readFileSync(join(ROWS, `${table.name}.json`), 'utf8');
  const parsed = JSON.parse(data);
  const wanted = inSnapshot(table).map((column) => column.name);
  const late = table.columns.filter((column) => column.added).map((column) => column.name);
  if (late.length) check(`${table.name}：匯出之後才加的欄位在新主機會補上（${late.join('、')}）`, true);
  check(`${table.name}：欄位與匯出清單一致`, parsed.columns.join(',') === wanted.join(','),
    parsed.columns.join(',') === wanted.join(',') ? '' : `期望 ${wanted.join(',')}，收到 ${parsed.columns.join(',')}`);
  const expected = table.exported_count ?? table.exact_count;
  check(`${table.name}：筆數對得上（${expected}）`, parsed.rows.length === expected, `實際讀到 ${parsed.rows.length}`);
  // checkins.member_name 是當時那筆會友名字的複本，沒有逐筆抄，改從 members 推回，
  // 順帶保證兩個名字一致。
  for (const [name, rule] of Object.entries(table.derived ?? {})) {
    const source = loaded.get(rule.from);
    if (!source) throw Error(`${table.name}.${name} 需要的 ${rule.from} 還沒有讀進來`);
    const keyAt = source.columns.indexOf(rule.from_key ?? 'id');
    const fieldAt = source.columns.indexOf(rule.field);
    const lookup = new Map(source.rows.map((row) => [row[keyAt], row[fieldAt]]));
    const at = parsed.columns.indexOf(rule.key);
    parsed.columns.push(name);
    parsed.rows.forEach((row) => row.push(lookup.get(row[at]) ?? null));
    // 複本欄位在新主機上是不可空的了，推不回來就是缺資料，要在這裡擋下。
    const holes = parsed.rows.filter((row) => row[row.length - 1] === null).length;
    check(`${table.name}.${name}：每一筆都推得回來`, holes === 0, holes ? `${holes} 筆找不到對應的 ${rule.from}` : '');
  }
  const leaked = parsed.columns.filter((name) => SECRET_COLUMNS.has(name));
  check(`${table.name}：沒有夾帶機密欄位`, leaked.length === 0, leaked.join(','));
  if (table.name === 'settings') {
    const secrets = parsed.rows.map((row) => row[0]).filter((key) => SECRET_SETTINGS.has(key));
    check('settings：沒有匯出密碼雜湊與推播金鑰', secrets.length === 0, secrets.join(','));
  }
  const keyIndex = parsed.columns.includes('id') ? parsed.columns.indexOf('id') : parsed.columns.indexOf('key');
  if (keyIndex >= 0) {
    const keys = parsed.rows.map((row) => row[keyIndex]);
    check(`${table.name}：主欄位沒有重複`, new Set(keys).size === keys.length,
      keys.length > new Set(keys).size ? `重複 ${keys.length - new Set(keys).size} 筆` : '');
    check(`${table.name}：主欄位都填了`, keys.every((item) => typeof item === 'string' && item.length > 0));
  }
  let broken = '';
  try {
    insertSql(table, parsed.columns, parsed.rows);
  } catch (error) {
    broken = error.message;
  }
  check(`${table.name}：每一欄的形狀都對`, !broken, broken);
  loaded.set(table.name, parsed);
}

const idSet = (name) => {
  const data = loaded.get(name);
  return data ? new Set(data.rows.map((row) => row[data.columns.indexOf('id')])) : new Set();
};
const memberIds = idSet('members');
const voteIds = idSet('votes');
const planIds = idSet('reading_plans');
const parentSets = { votes: voteIds, reading_plans: planIds };

for (const name of MEMBER_KEYS) {
  const data = loaded.get(name);
  if (!data || !data.columns.includes('member_id')) continue;
  const at = data.columns.indexOf('member_id');
  const missing = data.rows.map((row) => row[at]).filter((id) => !memberIds.has(id));
  check(`${name}：member_id 都找得到會友`, missing.length === 0, missing.length ? `找不到 ${missing.length} 筆` : '');
}

for (const [name, [column, parent]] of Object.entries(PARENT_KEYS)) {
  const data = loaded.get(name);
  if (!data || !data.columns.includes(column)) continue;
  const at = data.columns.indexOf(column);
  const missing = data.rows.map((row) => row[at]).filter((id) => id && !parentSets[parent].has(id));
  check(`${name}.${column} 都找得到對應的 ${parent}`, missing.length === 0, missing.length ? `找不到 ${missing.length} 筆` : '');
}

// notification_reads 允許留著已經關掉或刪除之投票的紀錄，所以這裡只報筆數當提醒。
const reads = loaded.get('notification_reads');
if (reads) {
  const at = reads.columns.indexOf('notice_key');
  const orphans = reads.rows.map((row) => row[at])
    .filter((key) => key.startsWith('vote:') && !voteIds.has(key.slice(5)));
  check('notification_reads：指向不存在投票的筆數（只提醒，不擋）', true, `${orphans.length} 筆`);
}

// 打卡數按主日彙總，讓他能用後台「聚會出席」看過的數字對一次。
const checkins = loaded.get('checkins');
const bySunday = [];
if (checkins) {
  const dateIndex = checkins.columns.indexOf('service_date');
  const counts = new Map();
  for (const row of checkins.rows) counts.set(row[dateIndex], (counts.get(row[dateIndex]) ?? 0) + 1);
  bySunday.push(...[...counts.entries()].sort().map(([date, count]) => `${date} ${count} 筆`));
}

rmSync(join(OUT, 'csv'), { recursive: true, force: true });
mkdirSync(join(OUT, 'csv'), { recursive: true });

const banner = [
  '-- 基督教葡萄園福音教會主日打卡：搬家用的資料庫匯出',
  `-- 來源站：${manifest.source.site_id}`,
  `-- 匯出時間：${manifest.source.exported_at}`,
  '-- 密碼雜湊、推播金鑰、會友密碼、同工代碼這些機密刻意沒有放進來。',
  '-- 到了新的主機：設定頁重新打一次密碼、推播那頁重新產生金鑰、會友密碼請大家重設。',
  'SET standard_conforming_strings = on;',
].join('\n');

const ddl = [banner];
const dml = [banner, 'BEGIN;'];
for (const name of ORDER) {
  const table = tableOf(name);
  if (!table) continue;
  ddl.push(createTable(table));
  const extra = extraSql(table);
  if (extra) ddl.push(extra);
  const data = loaded.get(name);
  dml.push(data ? insertSql(table, data.columns, data.rows) : `-- ${name}：這一次沒有匯出（${table.skip_reason}）。`);
  if (data) {
    const body = [data.columns.join(','), ...data.rows.map((row) => row.map(csvCell).join(','))].join('\n');
    writeFileSync(join(OUT, 'csv', `${name}.csv`), `${body}\n`);
  }
}
dml.push('COMMIT;');

writeFileSync(join(OUT, 'schema.sql'), `${ddl.join('\n\n')}\n`);
writeFileSync(join(OUT, 'data.sql'), `${dml.join('\n\n')}\n`);

const totals = manifest.tables.map((table) => {
  const data = loaded.get(table.name);
  const got = data ? String(data.rows.length).padStart(4) : '  --';
  return `${table.name.padEnd(20)} ${got} / ${String(table.exact_count).padStart(4)}${data ? '' : `  未匯出：${table.skip_reason}`}`;
});

const report = [
  `資料庫匯出檢查：${results.length - failed().length}/${results.length} 條通過`,
  '',
  ...totals,
  '',
  bySunday.length ? `各主日的打卡筆數（拿來跟後台「聚會出席」對數字）：\n  ${bySunday.join('\n  ')}` : '',
  '',
  ...results.map(([state, name, note]) => `${state}  ${name}${note ? `  ->  ${note}` : ''}`),
  '',
  '產出的檔案：',
  '  migration/out/schema.sql  建表（含索引）',
  '  migration/out/data.sql    插入資料',
  '  migration/out/csv/        每張表一份 CSV，可以直接匯進 Google 試算表',
].join('\n');

writeFileSync(join(OUT, 'report.txt'), `${report}\n`);
console.log(report);
process.exit(failed().length ? 1 : 0);

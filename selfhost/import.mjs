// 把匯出來的資料（migration/rows/*.json）放進自架版的資料庫，
// 順手把聖經檔與輪播圖放進自架版的儲存區。
//
//   node selfhost/import.mjs          第一次匯入（資料庫已存在就直接停下，不去動它）
//   node selfhost/import.mjs --fresh  先刪掉再重建（本機測試用）
//
// 機密一律不在這裡：後台密碼、同工代碼、推播金鑰在新主機上重新設定一次。
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadManifest, openDatabase, toSqlValue } from './db.mjs';
import { createDiskStorage } from './storage.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ROWS = join(ROOT, 'migration', 'rows');
const FRESH = process.argv.includes('--fresh');
const file = process.env.SELFHOST_DB ?? join(HERE, 'data', 'church.db');

if (existsSync(file) && !FRESH) {
  console.error(`資料庫已經存在：${file}\n要重來一次請加 --fresh（會先刪掉這個檔）。`);
  process.exit(1);
}
if (FRESH) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${file}${suffix}`, { force: true });
}

const { manifest, schema } = loadManifest();
const { db } = openDatabase(file);

const results = [];
const check = (name, ok, note = '') => results.push([ok ? 'PASS' : 'FAIL', name, note]);
const failed = () => results.filter(([state]) => state === 'FAIL');

// derived：checkins.member_name 是當下那筆會友名字的複本，匯出檔裡沒有逐筆抄，
// 從 members 推回來（跟匯出工具同一個做法）。
const loaded = new Map();
for (const name of manifest.order) {
  const table = manifest.tables.find((item) => item.name === name);
  if (!table || table.skip_reason) continue;
  const path = join(ROWS, `${name}.json`);
  if (!existsSync(path)) { check(`${name}：有匯出檔`, false, `找不到 ${path}`); continue; }
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const expected = table.exported_count ?? table.exact_count;
  check(`${name}：筆數對得上（${expected}）`, data.rows.length === expected, `實際讀到 ${data.rows.length}`);
  for (const [column, rule] of Object.entries(table.derived ?? {})) {
    const source = loaded.get(rule.from);
    if (!source) throw Error(`${name}.${column} 需要的 ${rule.from} 還沒有讀進來`);
    const keyAt = source.columns.indexOf(rule.from_key ?? 'id');
    const fieldAt = source.columns.indexOf(rule.field);
    const lookup = new Map(source.rows.map((row) => [row[keyAt], row[fieldAt]]));
    const at = data.columns.indexOf(rule.key);
    data.columns.push(column);
    data.rows.forEach((row) => row.push(lookup.get(row[at]) ?? null));
  }
  loaded.set(name, data);

  if (table.no_insert_reason) { check(`${name}：這一次不匯入資料`, true, table.no_insert_reason); continue; }
  if (!data.rows.length) { check(`${name}：0 筆，不需要插入`, true); continue; }

  const missing = data.columns.filter((column) => !schema.get(name).columns.has(column));
  check(`${name}：欄位都在表上`, missing.length === 0, missing.join(','));

  db.exec('BEGIN');
  try {
    const statement = db.prepare(`INSERT INTO "${name}" (${data.columns.map((column) => `"${column}"`).join(', ')}) `
      + `VALUES (${data.columns.map(() => '?').join(', ')})`);
    for (const row of data.rows) statement.run(...row.map((value, index) => toSqlValue(schema, name, data.columns[index], value)));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    check(`${name}：全部插得進去`, false, error.message);
  }
  const count = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
  check(`${name}：寫進資料庫後有 ${count} 筆`, count === data.rows.length, `插入後變成 ${count}`);
}

// 儲存區：聖經 11 檔 + 輪播圖 2 張。這些是網站要用的內容，不在資料庫裡。
const storage = createDiskStorage(process.env.SELFHOST_STORAGE ?? join(HERE, 'storage'));
const shelves = join(ROOT, 'assets-src', 'bible-shelves');
for (const name of ['index.json', ...Array.from({ length: 10 }, (_, n) => `shelf-${n}.json`)]) {
  const source = join(shelves, name);
  if (!existsSync(source)) { check(`聖經檔 ${name}`, false, '本機找不到來源檔'); continue; }
  storage.seed(`bible/${name}`, source, 'application/json');
  check(`聖經檔 ${name}`, true);
}
const slides = JSON.parse(readFileSync(join(ROWS, 'home_slides.json'), 'utf8'));
const pathAt = slides.columns.indexOf('object_path');
const typeAt = slides.columns.indexOf('content_type');
for (const row of slides.rows) {
  const source = join(ROOT, 'migration', 'files', row[pathAt]);
  if (!existsSync(source)) { check(`輪播圖 ${row[pathAt]}`, false, `找不到 ${source}`); continue; }
  storage.seed(row[pathAt], source, row[typeAt]);
  check(`輪播圖 ${row[pathAt]}`, true);
}

const report = results.map(([state, name, note]) => `${state}  ${name}${note ? `  ->  ${note}` : ''}`);
console.log(`自架版匯入檢查：${results.length - failed().length}/${results.length} 條通過`);
console.log(report.join('\n'));
console.log(`\n資料庫：${file}`);
console.log(`儲存區：${storage.root}`);
console.log('開始使用：node selfhost/server.mjs 然後用瀏覽器打開它印出的網址。');
console.log('提醒：後台密碼、同工帳號、推播金鑰要在新主機重新設定一次（這三個刻意沒有帶過來）。');
process.exit(failed().length ? 1 : 0);

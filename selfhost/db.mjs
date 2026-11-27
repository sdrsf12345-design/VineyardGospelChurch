// 自架版的資料庫。用 Node 內建的 SQLite（Node 22.5+ 就有），不裝任何外部套件。
// 表與欄位的規格直接沿用 migration/manifest.json，那就是線上真實的結構，
// 所以匯出工具和這裡永遠對同一份定義，不會一邊改了另一邊不知道。
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SQLITE_TYPE, buildSchema } from '../shared/sqlkit.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = join(HERE, '..');
export const DEFAULT_DB = join(HERE, 'data', 'church.db');

// 型別對應、值轉換（布林 0/1、JSON 文字、時間 Z 結尾）都搬到 shared/sqlkit.mjs，
// 那一份和 Cloudflare（D1）共用。這裡原樣轉出去，import.mjs 一吋都不用改。
export { toSqlValue, fromSqlValue, normalizeTimestamp, SQLITE_TYPE } from '../shared/sqlkit.mjs';

export function loadManifest(path = join(PROJECT_ROOT, 'migration', 'manifest.json')) {
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  return { manifest, schema: buildSchema(manifest.tables) };
}

// 建表用「完整欄位」：密碼雜湊這些機密欄在匯出檔裡沒有，但新主機上必須存在，
// 程式才寫得進去（第一次進去會自己重新設定密碼）。
export function createSchema(db, schema) {
  const statements = [];
  for (const { table } of schema.values()) {
    const lines = table.columns.map((column) => {
      const type = SQLITE_TYPE[column.type];
      if (!type) throw Error(`${table.name}.${column.name}：不認識的型別 ${column.type}`);
      const parts = [`"${column.name}" ${type}`];
      if (column.primary) parts.push('PRIMARY KEY');
      else if (!column.nullable) parts.push('NOT NULL');
      return parts.join(' ');
    });
    statements.push(`CREATE TABLE IF NOT EXISTS "${table.name}" (${lines.join(', ')})`);
    for (const index of table.indexes ?? []) {
      if (index.primary) continue;
      const cols = index.columns.map((name) => `"${name}"`).join(', ');
      statements.push(`CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS "${index.name}" ON "${table.name}" (${cols})`);
    }
  }
  db.exec(statements.join(';\n') + ';');
  return statements.length;
}

// 表早就建好了、只是少了後來新增的欄位（個人頁那兩個就是這種）。
// 可空又沒有預設值的欄位補得上來；其餘情形只能重跑 import.mjs，這裡先把話說清楚。
export function addMissingColumns(db, schema) {
  let added = 0;
  for (const { table } of schema.values()) {
    const have = new Set(db.prepare(`PRAGMA table_info("${table.name}")`).all().map((item) => item.name));
    for (const column of table.columns) {
      if (have.has(column.name)) continue;
      if (!column.nullable || column.primary) {
        throw Error(`${table.name}.${column.name}：這個欄位不能事後補，請重跑 node selfhost/import.mjs --fresh`);
      }
      const type = SQLITE_TYPE[column.type];
      if (!type) throw Error(`${table.name}.${column.name}：不認識的型別 ${column.type}`);
      db.exec(`ALTER TABLE "${table.name}" ADD COLUMN "${column.name}" ${type}`);
      added += 1;
    }
  }
  return added;
}

export function openDatabase(file = DEFAULT_DB, manifestPath) {
  const { manifest, schema } = loadManifest(manifestPath);
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('PRAGMA busy_timeout = 5000;');
  createSchema(db, schema);
  const patched = addMissingColumns(db, schema);
  if (patched) console.log(`  補上 ${patched} 個新欄位（資料庫原本沒有）`);
  // /healthz 要報的是「有幾張表」，不是建了幾條語句（表和索引一起算會虛高）。
  const tables = db.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE type = ?').get('table').n;
  return { db, schema, manifest, tables, file };
}

// 產生 SQL 的這一層，自架版（內建 SQLite）與 Cloudflare 版（D1）共用同一份。
// 兩邊的差別只在「怎麼把 SQL 交出去」：一個是同步、一個是romise。
// 型別對應、值轉換、鏈式條件都放在這裡，兩邊就不會一邊改了另一邊不知道。
//
// 這個檔案不 import 任何 Node 內建模組，所以 Worker 裡也能直接載入。

export const DEFAULT_SCHEMA_FILE = 'migration/manifest.json';

// SQLite 只有 TEXT／INTEGER 這幾種，型別對應如下。
// 布林用 0/1 存、JSON 用文字存，讀出來的時候再還原成 true/false 與物件，
// 這樣 handler.mjs 拿到的形狀和平台上一模一樣。
export const SQLITE_TYPE = {
  uuid: 'TEXT',
  text: 'TEXT',
  'timestamp with time zone': 'TEXT',
  integer: 'INTEGER',
  bigint: 'INTEGER',
  boolean: 'INTEGER',
  jsonb: 'TEXT',
  json: 'TEXT',
};

const isTimestamp = (type) => type === 'timestamp with time zone';

// 從 manifest.tables（或任何形狀相同的陣列）建出 schema：表名 → { table, columns }。
export function buildSchema(tables) {
  const schema = new Map();
  for (const table of tables) {
    const columns = new Map();
    for (const column of table.columns) columns.set(column.name, column);
    schema.set(table.name, { table, columns });
  }
  return schema;
}

// 時間統一成 Z 結尾，排順序才比得出新舊。
// 平台吐出來的是 +00:00 結尾，程式自己寫的是 Z 結尾。
export function normalizeTimestamp(value) {
  const text = String(value);
  if (/[+-]\d{2}:\d{2}$/.test(text)) return text.replace(/[+-]\d{2}:\d{2}$/, 'Z');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(text)) return `${text}Z`;
  return text;
}

// 寫進資料庫之前：布林轉 0/1、物件轉 JSON 文字、時間統一成 Z 結尾。
export function toSqlValue(schema, table, column, value) {
  const meta = schema.get(table)?.columns.get(column);
  if (!meta) throw Error(`${table}.${column}：這張表沒有這個欄位`);
  if (value === null || value === undefined) return null;
  if (meta.type === 'boolean') {
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === 0 || value === 1) return value;
    throw Error(`${table}.${column}：布林欄位收到 ${typeof value}`);
  }
  if (meta.type === 'integer' || meta.type === 'bigint') {
    const number = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
    if (!Number.isInteger(number)) throw Error(`${table}.${column}：數字欄位收到 ${JSON.stringify(value)}`);
    return number;
  }
  if (meta.type === 'jsonb' || meta.type === 'json') {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }
  const text = isTimestamp(meta.type) && typeof value === 'string' ? normalizeTimestamp(value) : value;
  if (typeof text !== 'string' && typeof text !== 'number') throw Error(`${table}.${column}：文字欄位收到 ${typeof value}`);
  return typeof text === 'number' ? String(text) : text;
}

// 讀出來之後：0/1 還原成 true/false、JSON 文字還原成物件、時間照原樣（都是字串）。
export function fromSqlValue(schema, table, row) {
  const meta = schema.get(table)?.columns;
  const out = {};
  for (const [column, value] of Object.entries(row)) {
    const type = meta.get(column)?.type;
    if (type === 'boolean') out[column] = value === 1 || value === true;
    else if ((type === 'jsonb' || type === 'json') && typeof value === 'string') out[column] = JSON.parse(value);
    else out[column] = value === undefined ? null : value;
  }
  return out;
}

// 檔案路徑白名單：只能寫成 slides/xxx.jpg 或 bible/index.json 這種形式，
// 出現 .. 、絕對路徑、百分號或控制字元一律收掉。自架版與 R2 版共用同一把尺。
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

export function safePath(value) {
  const text = String(value ?? '').normalize('NFC').trim();
  if (!text || text.length > 512 || text.startsWith('/') || text.includes('\\') || /[\u0000-\u001f\u007f%]/.test(text)) return null;
  const segments = text.split('/');
  if (segments.some((segment) => !SAFE_SEGMENT.test(segment))) return null;
  return segments.join('/');
}

const parseColumns = (value) => String(value ?? '').split(',').map((name) => name.trim()).filter(Boolean);
export const quoted = (names) => names.map((name) => `"${name}"`).join(', ');

const COMPARISON = { eq: '=', gte: '>=', lte: '<=' };

// 產生器只負責「組出 SQL 與參數」；執行交給外面傳進來的 exec：
//   exec.read(sql, params)  → Promise<列陣列>（有 SELECT 或有 RETURNING 時用）
//   exec.write(sql, params) → Promise（純寫入，不回資料）
// 兩邊都實作這兩個方法，行為就完全一致。
class Query {
  constructor(schema, exec, table) {
    this.schema = schema;
    this.exec = exec;
    this.table = table;
    this.op = null;
    this.requested = null;
    this.payload = null;
    this.conflict = null;
    this.filters = [];
    this.orders = [];
    this.take = null;
    this.cardinality = 'all';
  }

  #meta() {
    const entry = this.schema.get(this.table);
    if (!entry) throw Error(`unknown_table:${this.table}`);
    return entry;
  }

  #column(name) {
    if (!this.#meta().columns.has(name)) throw Error(`unknown_column:${this.table}.${name}`);
  }

  #free() {
    if (this.op !== null) throw Error(`chain_misused:${this.table}.${this.op}`);
  }

  select(columns) {
    const list = parseColumns(columns);
    for (const name of list) this.#column(name);
    this.requested = list;
    return this;
  }

  insert(payload) { this.#free(); this.op = 'insert'; this.payload = payload; return this; }
  update(payload) { this.#free(); this.op = 'update'; this.payload = payload; return this; }
  delete() { this.#free(); this.op = 'delete'; return this; }
  upsert(payload, options) {
    this.#free();
    this.op = 'upsert';
    this.payload = payload;
    this.conflict = parseColumns(options?.onConflict);
    if (!this.conflict.length) throw Error('upsert_needs_onConflict');
    for (const name of this.conflict) this.#column(name);
    return this;
  }

  eq(column, value) { this.#column(column); this.filters.push({ kind: 'eq', column, value }); return this; }
  gte(column, value) { this.#column(column); this.filters.push({ kind: 'gte', column, value }); return this; }
  lte(column, value) { this.#column(column); this.filters.push({ kind: 'lte', column, value }); return this; }
  in(column, values) {
    this.#column(column);
    if (!Array.isArray(values)) throw Error(`in_needs_array:${this.table}.${column}`);
    this.filters.push({ kind: 'in', column, value: values });
    return this;
  }

  order(column, options) {
    this.#column(column);
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count) {
    if (!Number.isInteger(count) || count < 0) throw Error('limit_must_be_integer');
    this.take = count;
    return this;
  }

  single() { this.cardinality = 'single'; return this; }
  maybeSingle() { this.cardinality = 'maybeSingle'; return this; }

  // handler.mjs 都寫 await，這裡再补一個 then 讓它也能被當 promise 直接用。
  then(resolve, reject) {
    Promise.resolve().then(() => this.#run()).then((result) => resolve(result), reject);
  }

  #where() {
    const sql = [];
    const params = [];
    for (const filter of this.filters) {
      if (filter.kind === 'in') {
        if (!filter.value.length) return { sql: '1 = 0', params: [] };
        sql.push(`"${filter.column}" IN (${filter.value.map(() => '?').join(', ')})`);
        params.push(...filter.value.map((item) => toSqlValue(this.schema, this.table, filter.column, item)));
        continue;
      }
      const value = toSqlValue(this.schema, this.table, filter.column, filter.value);
      // 平台上 eq(null) 是「比對空白」；SQLite 的 = NULL 永遠不成立，所以要用 IS NULL。
      if (value === null && filter.kind === 'eq') { sql.push(`"${filter.column}" IS NULL`); continue; }
      sql.push(`"${filter.column}" ${COMPARISON[filter.kind]} ?`);
      params.push(value);
    }
    return { sql: sql.length ? sql.join(' AND ') : '1 = 1', params };
  }

  #rows(list) {
    if (this.cardinality === 'single') {
      return list.length === 1
        ? { data: list[0], error: null }
        : { data: null, error: { code: 'PGRST116', message: 'single_row_not_found' } };
    }
    if (this.cardinality === 'maybeSingle') return { data: list[0] ?? null, error: null };
    return { data: list, error: null };
  }

  #returning() {
    return this.requested ? ` RETURNING ${quoted(this.requested)}` : '';
  }

  #selectSql() {
    const where = this.#where();
    const columns = quoted(this.requested ?? [...this.#meta().columns.keys()]);
    const order = this.orders.length
      ? ` ORDER BY ${this.orders.map((item) => `"${item.column}" ${item.ascending ? 'ASC' : 'DESC'}`).join(', ')}`
      : '';
    const limit = this.take === null ? '' : ` LIMIT ${this.take}`;
    return { sql: `SELECT ${columns} FROM "${this.table}" WHERE ${where.sql}${order}${limit}`, params: where.params };
  }

  #writeSql() {
    const where = this.#where();
    const back = (list) => this.#rows(list.map((row) => fromSqlValue(this.schema, this.table, row)));

    if (this.op === 'delete') {
      const statement = `DELETE FROM "${this.table}" WHERE ${where.sql}${this.#returning()}`;
      return this.requested
        ? { kind: 'read', statement, params: where.params, finish: back }
        : { kind: 'write', statement, params: where.params };
    }

    if (this.op === 'update') {
      const names = Object.keys(this.payload);
      for (const name of names) this.#column(name);
      if (!names.length) throw Error('update_without_columns');
      const assignments = names.map((name) => `"${name}" = ?`).join(', ');
      const values = names.map((name) => toSqlValue(this.schema, this.table, name, this.payload[name]));
      const statement = `UPDATE "${this.table}" SET ${assignments} WHERE ${where.sql}${this.#returning()}`;
      return this.requested
        ? { kind: 'read', statement, params: [...values, ...where.params], finish: back }
        : { kind: 'write', statement, params: [...values, ...where.params] };
    }

    const payload = Array.isArray(this.payload) ? this.payload : [this.payload];
    if (!payload.length) return { kind: 'empty' };
    for (const row of payload) if (typeof row !== 'object' || row === null) throw Error('row_must_be_object');
    const names = [...new Set(payload.flatMap((row) => Object.keys(row)))];
    for (const name of names) this.#column(name);
    const placeholders = names.map(() => '?').join(', ');
    const params = payload.flatMap((row) => names.map((name) => toSqlValue(this.schema, this.table, name, row[name] ?? null)));
    let statement = `INSERT INTO "${this.table}" (${quoted(names)}) VALUES ${payload.map(() => `(${placeholders})`).join(', ')}`;
    if (this.op === 'upsert') {
      const updates = names.filter((name) => !this.conflict.includes(name));
      const clause = updates.length
        ? `DO UPDATE SET ${updates.map((name) => `"${name}" = excluded."${name}"`).join(', ')}`
        : 'DO NOTHING';
      statement += ` ON CONFLICT (${quoted(this.conflict)}) ${clause}`;
    }
    statement += this.#returning();
    return this.requested
      ? { kind: 'read', statement, params, finish: back }
      : { kind: 'write', statement, params };
  }

  async #run() {
    try {
      if (this.op === null) {
        const { sql, params } = this.#selectSql();
        return this.#rows((await this.exec.read(sql, params)).map((row) => fromSqlValue(this.schema, this.table, row)));
      }
      const plan = this.#writeSql();
      if (plan.kind === 'empty') return { data: null, error: null };
      if (plan.kind === 'write') {
        await this.exec.write(plan.statement, plan.params);
        return { data: null, error: null };
      }
      return plan.finish(await this.exec.read(plan.statement, plan.params));
    } catch (error) {
      // 不對外吐細節（欄位名、SQL、路徑都可能被拿去做壞事），只在伺服器日誌留一筆。
      console.error('[db]', this.table, this.op ?? 'select', error?.message);
      return { data: null, error: { message: 'database_request_failed' } };
    }
  }
}

export function createSqlAdapter({ schema, exec }) {
  return { from: (table) => new Query(schema, exec, table) };
}

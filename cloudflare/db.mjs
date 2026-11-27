// Cloudflare D1 版資料庫接頭。D1 就是 Cloudflare 上的 SQLite，
// 所以「怎麼把鏈式呼叫變成 SQL」沿用自架版那一份（shared/sqlkit.mjs），
// 這裡只剩下兩件事：D1 是 promise，還有參數要用 .bind() 交過去。
//
// 表結構從產生的 schema.mjs 讀（Worker 跑起來之後讀不到專案裡的檔案）。
// handler.mjs 一吋都不用改：它拿到的還是 .from().select().eq()... 這一套，
// 回傳的还是 { data, error }。
import { buildSchema, createSqlAdapter } from '../shared/sqlkit.mjs';
import { tables } from './schema.mjs';

export const schema = buildSchema(tables);

// D1 的參數只能是字串／數字／null／布林（布林會被它自己轉成 0/1），
// shared/sqlkit.mjs 已經在送出來之前處理過了。
const bindParams = (statement, params) => (params.length ? statement.bind(...params) : statement);

export function createSupabase(d1) {
  return createSqlAdapter({
    schema,
    exec: {
      async read(sql, params) {
        const result = await bindParams(d1.prepare(sql), params).all();
        if (!result.success) throw Error(result.error ?? 'd1_read_failed');
        return result.results ?? [];
      },
      async write(sql, params) {
        const result = await bindParams(d1.prepare(sql), params).run();
        if (!result.success) throw Error(result.error ?? 'd1_write_failed');
      },
    },
  });
}

// 部署後自己看一眼用：資料庫裡有幾張表（/healthz 會報這個數字）。
export async function countTables(d1) {
  const result = await d1.prepare('SELECT COUNT(*) AS n FROM sqlite_master WHERE type = ?').bind('table').first();
  return result?.n ?? 0;
}

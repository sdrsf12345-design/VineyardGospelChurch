// 自架版的資料庫接頭：把 handler.mjs 原本打平台 REST（Supabase）的鏈式呼叫，
// 換成本機 SQLite。產生 SQL 的規則在 shared/sqlkit.mjs，和 Cloudflare（D1）那一份共用，
// 這個檔案只剩「怎麼把 SQL 交給 node:sqlite」。
//
// 只實作計畫真的用到的那幾種鏈式呼叫：select／eq／in／gte／lte／order／limit／
// single／maybeSingle／insert／update／delete／upsert(onConflict)。用到沒實作的就會報錯，
// 不會悄悄把條件吞掉——那種錯會讓人以為資料是對的。
import { createSqlAdapter } from '../shared/sqlkit.mjs';

export function createSupabase(db, schema) {
  return createSqlAdapter({
    schema,
    exec: {
      // node:sqlite 是同步的；包一層 Promise 讓兩邊的介面一模一樣。
      read: async (sql, params) => db.prepare(sql).all(...params),
      write: async (sql, params) => { db.prepare(sql).all(...params); },
    },
  });
}

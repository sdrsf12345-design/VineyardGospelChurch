// 把 migration/files/ 那些檔變成「推得進 D1」的 SQL。部署指令與本機檢查共用這一支，
// 因為這裡有兩條一定要守住的規則（改錯了會表現成「圖上傳成功了，但會友看到壞圖」）：
//
// 1. D1 一條敘述最多 100,000 字元 → 一個檔要切成幾段接起來。
// 2. 段與段之間只能用文字（base64）接：實測 SQLite 的 `BLOB || x'..'` 會把結果轉成文字，
//    非 UTF-8 的位元組在寫回時被換掉，圖就壞了；base64 全是 ASCII，接多少段都不會變。
//
// 讀回來由 cloudflare/storage.mjs 負責（同一套 base64），兩邊對得起來才敢說搬過去了。
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// 一段 base64 的字元數（留一大截餘量給敘述本身的長度）。
export const B64_CHUNK = 60000;
// 一次 d1 execute 送幾條敘述：分批比較穩，真的斷了也只需重跑這一批。
export const PER_CALL = 20;

export const MIME_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json',
};

export const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;

const mimeOf = (name) => MIME_BY_EXT[`.${name.split('.').pop()}`.toLowerCase()] ?? 'application/octet-stream';

// 一個檔 → 敘述清單：第一條寫好那一列（大小與型態先定、body 先留空），後面每一條接一段。
export function fileStatements(name, bytes, { now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" } = {}) {
  const encoded = Buffer.from(bytes).toString('base64');
  const out = [`INSERT OR REPLACE INTO files (path, body, content_type, bytes, removed, updated_at)
  VALUES (${quote(name)}, '', ${quote(mimeOf(name))}, ${bytes.length}, 0, ${now});`];
  for (let start = 0; start < encoded.length; start += B64_CHUNK) {
    out.push(`UPDATE files SET body = body || ${quote(encoded.slice(start, start + B64_CHUNK))} WHERE path = ${quote(name)};`);
  }
  return { statements: out, expected: { bytes: bytes.length, chars: encoded.length, head: encoded.slice(0, 24), tail: encoded.slice(-24) } };
}

// 把檔案（含註解與交易括號）拆成一條一條可單獨送出的敘述。
// 為什麼要拆：對「雲端」的 D1 不認 BEGIN／COMMIT，整檔送過去會直接報錯
// （2026-11-26 他真的踩過：`To execute a transaction, please use the state.storage.transaction() APIs`）。
// 註解與交易括號在這裡挑掉，剩下每條自己一行；一次 d1 execute 本身就是一個原子批次，
// 所以分批送不會留半份資料。
export function sqlStatements(sql) {
  const out = [];
  let pending = '';
  for (const raw of String(sql).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // 還沒開始累積時，整行的說明與交易括號直接跳過。
    if (!pending && (/^--/.test(line) || /^(BEGIN|COMMIT)(\s+TRANSACTION)?;$/i.test(line))) continue;
    pending = pending ? `${pending}\n${raw}` : raw;
    if (line.endsWith(';')) {
      out.push(pending.trim());
      pending = '';
    }
  }
  if (pending.trim()) out.push(pending.trim());
  return out;
}

// 要推的檔案清單；放進表裡的名字跟 handler 用的路徑一致（slides/xxx.jpg、bible/shelf-0.json）。
export function seedFiles(root) {
  const list = [];
  for (const [folder, prefix] of [['slides', 'slides'], ['bible', 'bible']]) {
    const dir = join(root, folder);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).sort()) list.push({ key: `${prefix}/${name}`, file: join(dir, name) });
  }
  return list;
}

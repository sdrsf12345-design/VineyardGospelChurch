// 沒有 R2 的檔案儲存：位元組直接放進 D1 的 `files` 表，不必綁信用卡。
// 介面跟自架版一樣只有 upload／download／remove 三個方法，handler.mjs 一吋都不用改。
//
// 為什麼放得下：這裡的檔案只有聖經檔（11 個，最大 0.8 MB）與輪播圖（每張上限 2 MB），
// D1 免費版整組有 500 MB，單一個欄位上限 2 MB，都夠用。
//
// 為什麼存 base64 文字而不是 BLOB：部署時要從 SQL 檔把舊檔推進去，而 D1 一條敘述最多
// 100,000 字元，大檔只能切成好幾段接起來；SQLite 的 `BLOB || x'..'` 會把結果轉成文字、
// 非 UTF-8 的位元組直接壞掉，文字（base64 全是 ASCII）接起來才不會不見內容。
//
// 刪除為什麼不真的把列收掉：留一筆 removed=1 的記號，download 看到就回 404，
// 不會再往下找同一個名字。
import { safePath } from '../shared/sqlkit.mjs';

const DEFAULT_TYPE = 'application/octet-stream';

// Uint8Array → base64。一次轉一塊，免得字串太長把 String.fromCharCode(...) 的參數上限撐爆。
function toBase64(bytes) {
  let text = '';
  for (let start = 0; start < bytes.length; start += 8192) {
    text += String.fromCharCode(...bytes.subarray(start, start + 8192));
  }
  return btoa(text);
}

function fromBase64(text) {
  const decoded = atob(String(text ?? ''));
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index);
  return bytes;
}

const selectOne = (d1, path) => d1.prepare(
  'SELECT body, content_type, bytes, removed FROM files WHERE path = ?',
).bind(path).first();

export function createFileStorage(d1) {
  return {
    async upload(path, bytes, { contentType, upsert = false } = {}) {
      const name = safePath(path);
      if (!name) throw Error('invalid_storage_path');
      if (!(bytes instanceof Uint8Array)) throw Error('expected_bytes');
      // upsert 關掉時要先確定表裡沒有同一個名字（含標記已刪的），才不會蓋到別人的圖。
      const found = await selectOne(d1, name);
      if (!upsert && found) throw Error('object_already_exists');
      const result = await d1.prepare(`INSERT OR REPLACE INTO files (path, body, content_type, bytes, removed, updated_at)
        VALUES (?, ?, ?, ?, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`).bind(
        name, toBase64(bytes), String(contentType ?? DEFAULT_TYPE), bytes.length,
      ).run();
      if (!result?.success) throw Error(result?.error ?? 'd1_write_failed');
      return { path: name };
    },

    async download(path) {
      const name = safePath(path);
      if (!name) return new Response(null, { status: 400 });
      const row = await selectOne(d1, name);
      if (!row || row.removed) return new Response(null, { status: 404 });
      const body = fromBase64(row.body);
      return new Response(body, {
        headers: {
          'content-type': String(row.content_type || DEFAULT_TYPE),
          'cache-control': 'private, max-age=300',
          'x-content-type-options': 'nosniff',
        },
      });
    },

    async remove(paths) {
      const names = [];
      for (const item of paths ?? []) {
        const name = safePath(item);
        if (name) names.push(name);
      }
      for (const name of names) {
        await d1.prepare(`INSERT OR REPLACE INTO files (path, body, content_type, bytes, removed, updated_at)
          VALUES (?, NULL, '', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`).bind(name).run();
      }
      return names.map((name) => ({ name }));
    },

    // 部署時自己看一眼：表裡有幾個檔案、共多少位元組。
    async stats() {
      const row = await d1.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS total FROM files WHERE removed = 0').first();
      return { files: row?.n ?? 0, bytes: row?.total ?? 0 };
    },
  };
}

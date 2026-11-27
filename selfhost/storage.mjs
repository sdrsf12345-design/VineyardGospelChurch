// 自架版的檔案儲存。平台那個私人桶換成主機上的一个資料夾，
// 介面跟原本一樣：upload／download／remove，handler.mjs 一吋都不用改。
//
// 輪播圖與聖經檔都放在這個資料夾裡，只有經過身分檢查的路由才讀得到
// （程式裡沒有任何一個公開網址能直接摸到這些檔案）。
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { safePath } from '../shared/sqlkit.mjs';

export { safePath };

const INDEX_FILE = 'storage-index.json';

export function createDiskStorage(root) {
  const base = resolve(root);
  mkdirSync(base, { recursive: true });
  const indexFile = join(base, INDEX_FILE);
  const target = (path) => {
    const full = resolve(base, path);
    if (full !== base && !full.startsWith(base + sep)) throw Error('path_escapes_storage');
    return full;
  };
  const readIndex = () => {
    if (!existsSync(indexFile)) return {};
    try {
      return JSON.parse(readFileSync(indexFile, 'utf8'));
    } catch {
      return {};
    }
  };
  const writeIndex = (index) => writeFileSync(indexFile, `${JSON.stringify(index, null, 1)}\n`);

  return {
    root: base,
    async upload(path, bytes, { contentType, upsert = false } = {}) {
      const name = safePath(path);
      if (!name) throw Error('invalid_storage_path');
      if (!(bytes instanceof Uint8Array)) throw Error('expected_bytes');
      const full = target(name);
      if (!upsert && existsSync(full)) throw Error('object_already_exists');
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, bytes);
      const index = readIndex();
      index[name] = { contentType: String(contentType ?? 'application/octet-stream'), size: bytes.length, updated_at: new Date().toISOString() };
      writeIndex(index);
      return { path: name };
    },

    async download(path) {
      const name = safePath(path);
      if (!name) return new Response(null, { status: 400 });
      const full = target(name);
      if (!existsSync(full) || !statSync(full).isFile()) return new Response(null, { status: 404 });
      const meta = readIndex()[name];
      // 只回檔案本身與型態，其餘平台會帶的 cookie／路徑標頭一個都不給。
      return new Response(readFileSync(full), {
        headers: { 'content-type': meta?.contentType ?? 'application/octet-stream', 'cache-control': 'private, max-age=300' },
      });
    },

    async remove(paths) {
      const index = readIndex();
      const removed = [];
      for (const item of paths ?? []) {
        const name = safePath(item);
        if (!name) continue;
        const full = target(name);
        if (existsSync(full)) unlinkSync(full);
        delete index[name];
        removed.push({ name });
      }
      writeIndex(index);
      return removed;
    },

    // 搬家的時候用：把本機已有的檔案（聖經、輪播圖）直接放進儲存區。
    seed(path, sourceFile, contentType) {
      const name = safePath(path);
      if (!name) throw Error('invalid_storage_path');
      const full = target(name);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, readFileSync(sourceFile));
      const index = readIndex();
      index[name] = { contentType, size: statSync(full).size, updated_at: new Date().toISOString() };
      writeIndex(index);
      return name;
    },
  };
}

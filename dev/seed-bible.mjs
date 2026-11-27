import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Loads the shelf files that dev/build-bible.mjs writes into the private bucket
// path the Function expects. Development only — the deployed site reads them
// from real Storage.
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets-src', 'bible-shelves');

export async function seedBible(storage) {
  for (const name of readdirSync(DIR)) {
    if (!name.endsWith('.json')) continue;
    await storage.upload(`bible/${name}`, new Uint8Array(readFileSync(join(DIR, name))), {
      contentType: 'application/json', upsert: true,
    });
  }
}

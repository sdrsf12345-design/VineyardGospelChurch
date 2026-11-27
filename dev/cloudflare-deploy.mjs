// 一條指令把整套搬上 Cloudflare（不需要 R2，所以不用綁信用卡）：
//   node dev/cloudflare-deploy.mjs
//
// 他會先確認帳號登入了，再依序：建 D1 資料庫（已有就沿用，不會建第二組）、
// 建 18 張表並匯進名單與打卡、把輪播圖與聖經檔分段寫進同一組資料庫的 files 表，
// 最後部署並印出網址。
// 每一步都只做「沒有才建、有就蓋上去」的事，所以同一條指令可以再貼一次重新推資料。
// 中途任何一步不對就停下來講原因，不會硬往下做。
//
// 只想先看會做什麼、不真的動到雲端：node dev/cloudflare-deploy.mjs --dry
//
// 這一支只在部署時用得到，上線的網站完全不會碰到它。
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PER_CALL, fileStatements, quote, seedFiles, sqlStatements } from './cloudflare-seed.mjs';

const HERE = new URL('.', import.meta.url).pathname;
const ROOT = join(HERE, '..');
const CONFIG = join(ROOT, 'wrangler.toml');
const DRY = process.argv.slice(2).includes('--dry');
// --data＝堅持要把名單與打卡再壓一次（只有要把匯出檔重灌的時候才用）。
const FORCE_DATA = process.argv.slice(2).includes('--data');
const extra = process.argv.slice(2).filter((flag) => flag !== '--dry' && flag !== '--data');
if (extra.length) stop(`不認識的參數 ${extra.join(' ')}（只有 --dry 與 --data）`);

const DB_NAME = 'vineyard-checkin-db';
const FILES_ROOT = join(ROOT, 'migration', 'files');
const SEED_DIR = join(ROOT, '.wrangler', 'seed');

function stop(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

// 每一條都走 npx wrangler，並加上 CI=1，免得卡在「按任何鍵繼續」那種互動提示。
function wrangler(args, { show = false } = {}) {
  const run = spawnSync('npx', ['wrangler', ...args], {
    cwd: ROOT, encoding: 'utf8', stdio: show ? 'inherit' : 'pipe', env: { ...process.env, CI: '1' },
  });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  if (run.status !== 0) stop(`wrangler ${args.join(' ')} 沒過：\n${output.trim().split('\n').slice(-14).join('\n')}`);
  return output;
}

// 產生器是專案自己的 Node 檔，不走 npx。
function node(args) {
  return spawnSync('node', args.map((arg) => join(ROOT, arg)), {
    cwd: ROOT, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CI: '1' },
  });
}

// wrangler 偶爾會先在前面印幾行進度文字，所以 JSON 要从「第一個以 { 或 [ 開的那一行」才開始讀。
// 注意要同時認陣列：`d1 list --json` 回的是 [ ]，`whoami --json` 回的是 { }，
// 只找 { 會把已經建好的資料庫看成空白，然後去建第二組。
function jsonOf(output) {
  const lines = output.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trimStart();
    if (!line.startsWith('{') && !line.startsWith('[')) continue;
    try { return JSON.parse(lines.slice(index).join('\n')); } catch { /* 這一行的括號不是 JSON 起頭，往下再找 */ }
  }
  return null;
}

// 有的版本把 JSON 包在 { success, result } 裡面，有的直接在最外層；兩種都拆成同一個東西。
function payload(data) {
  if (!data) return null;
  return data.success !== undefined && data.result !== undefined ? data.result : data;
}

// d1 execute --json 回來的列，有的在 result.results、有的在 result[0].results，兩種都認。
function rows(output) {
  const data = payload(jsonOf(output));
  if (!data) return [];
  if (Array.isArray(data)) return data[0]?.results ?? [];
  return data.results ?? data[0]?.results ?? [];
}

// whoami 要讀的是「有沒有登入＋哪一個帳號」。這裡有兩個坑：
// 不帶 --json 印出來的是給人看的表格（不是 JSON）；帶了 --json，不同版本的 wrangler
// 一份把欄位放在最外層、一份放在 result 裡面。三種形狀都認，才不會把已經登入誤判成沒登入。
function signedIn() {
  const raw = wrangler(['whoami', '--json']);
  const data = jsonOf(raw) ?? {};
  const email = data.email ?? data.result?.email
    ?? raw.match(/associated with the email (\S+)/)?.[1] ?? '';
  return { email, accountId: data.account_id ?? data.result?.account_id ?? data.accounts?.[0]?.id ?? '' };
}

const config = () => readFileSync(CONFIG, 'utf8');
const boundId = () => config().match(/database_id = "([^"]*)"/)?.[1] ?? '';
function bindId(id) {
  writeFileSync(CONFIG, config().replace(/database_id = "[^"]*"/, `database_id = "${id}"`));
}
const step = (title) => console.log(`\n=== ${title} ===`);

if (!existsSync(CONFIG)) stop('這個資料夾裡沒有 wrangler.toml，請在專案根目錄跑這一支');

// ---------------------------------------------------------------- 一、帳號
step('一、確認 Wrangler 與 Cloudflare 帳號');
wrangler(['--version']);
const account = signedIn();
if (account.email) console.log(`  登入帳號：${account.email}${account.accountId ? `（帳號編號 ${account.accountId}）` : ''}`);
else if (DRY) console.log('  還沒登入過 Cloudflare（--dry 只是在電腦上算體積，不需要登入）');
else {
  // 第一次跑會自己開瀏覽器，按一次「Allow」就好，之後這台電腦不用再登入。
  wrangler(['login'], { show: true });
  if (!signedIn().email) stop('瀏覽器那邊按完授權了，但這台電腦還是讀不到憑證。請把這段紅字原字貼給我。');
  console.log('  登入成功');
}

// 寫進雲端一定要帶 --remote，否則只進電腦上的暫存，網站讀不到。
const d1 = (args) => wrangler(['d1', 'execute', DB_NAME, '--remote', ...args]);

if (!DRY) {
  // ---------------------------------------------------------------- 二、產生 SQL
  step('二、產生建表檔與資料檔（用專案裡同一份規格，保證兩邊一致）');
  const built = node(['dev/cloudflare-build.mjs']);
  if (built.status !== 0) stop(`產生器沒過：\n${`${built.stdout ?? ''}${built.stderr ?? ''}`.trim().split('\n').slice(-14).join('\n')}`);
  console.log(`  ${`${built.stdout}`.trim().split('\n')[0]}`);

  // ---------------------------------------------------------------- 三、資料庫
  step(`三、資料庫（D1：${DB_NAME}）`);
  const existing = boundId();
  if (existing) console.log(`  已綁定既有資料庫 ${existing}（要換別組，先把 wrangler.toml 裡的 database_id 清空）`);
  else {
    // 帳號裡如果已經有同名的資料庫（以前手動建過），就沿用它，不要再建第二組。
    const listed = payload(jsonOf(wrangler(['d1', 'list', '--json']))) ?? [];
    let id = (Array.isArray(listed) ? listed : []).find((db) => db.name === DB_NAME)?.uuid ?? '';
    if (!id) {
      // 這版 wrangler 的 d1 create 不認 --json，只能從它印出來的文字裡把那組編號讀回來。
      const created = wrangler(['d1', 'create', DB_NAME, '--location', 'apac']);
      id = jsonOf(created)?.result?.uuid ?? created.match(/ID\s*"?([0-9a-fA-F-]{20,})"?/)?.[1] ?? '';
    }
    if (!id) stop(`資料庫建不起來或讀不到編號，請把這段紅字原字貼給我：\n${JSON.stringify(listed).slice(0, 240)}`);
    bindId(id);
    console.log(`  資料庫就緒（位置：亞洲），編號已寫回 wrangler.toml：${id}`);
  }

  // ---------------------------------------------------------------- 四、表與資料
  step('四、建 18 張表並匯入資料');
  mkdirSync(SEED_DIR, { recursive: true });
  d1(['--yes', '--file', join(ROOT, 'cloudflare', 'schema.sql')]);
  console.log('  表建好了（含放檔案的 files 表）');
  // 密碼一旦設過就不要再壓名單：匯入用的是 INSERT OR REPLACE，會把那一列整個換掉，
  // 沒跟著匯出的欄位（會友密碼、後台密碼、同工帳號）會跟著被清空。
  const protectedRows = rows(d1(['--json', '--command',
    "SELECT (SELECT COUNT(*) FROM settings WHERE key IN ('admin_hash', 'super_hash', 'worker_hash')) AS pass, (SELECT COUNT(*) FROM members WHERE pass_enc IS NOT NULL) AS memberPass"]))[0] ?? {};
  if ((protectedRows.pass ?? 0) > 0 && !FORCE_DATA) {
    console.log('  雲端已經有後台密碼了，名單與打卡不再重壓（重壓會把會友自己設的密碼一起清掉）');
    console.log('  真的要從匯出檔重灌名單：node dev/cloudflare-deploy.mjs --data');
  } else {
    // 資料檔整包送會被雲端擋下來（D1 不認 BEGIN／COMMIT，會說要改用 JS API），
    // 所以拆成一條一條分批推；一次批次本身就是一筆一筆做完才回，斷了重跑這條指令即可。
    const dataStatements = sqlStatements(readFileSync(join(ROOT, 'cloudflare', 'data.sql'), 'utf8'));
    for (let start = 0; start < dataStatements.length; start += PER_CALL) {
      const part = join(SEED_DIR, 'data.sql');
      writeFileSync(part, `${dataStatements.slice(start, start + PER_CALL).join('\n')}\n`);
      d1(['--yes', '--file', part]);
      rmSync(part, { force: true });
      console.log(`  資料推進去了 ${Math.min(start + PER_CALL, dataStatements.length)}/${dataStatements.length} 條`);
    }
  }
  const members = rows(d1(['--json', '--command', 'SELECT COUNT(*) AS n FROM members']))[0]?.n;
  if (members === undefined) stop('資料推進去了，但查不到會友人數，請把這段訊息貼給我');
  console.log(`  資料匯好了，名單裡 ${members} 位會友`);

  // ---------------------------------------------------------------- 五、檔案進資料庫
  // 圖檔與聖經檔不再放 R2：切成一段一段的 base64 敘述，直接寫進 files 這一張表。
  step('五、把輪播圖與聖經檔推進資料庫（files 表，不用 R2）');
  if (!existsSync(FILES_ROOT)) stop(`找不到檔案目錄 ${FILES_ROOT}（匯出時下載的那些檔）`);
  const seeds = seedFiles(FILES_ROOT);
  if (!seeds.length) stop('migration/files/ 裡沒有任何檔案，輪播圖與聖經檔會看不到');
  let totalBytes = 0;
  for (const [index, item] of seeds.entries()) {
    const { statements, expected } = fileStatements(item.key, readFileSync(item.file));
    for (let start = 0; start < statements.length; start += PER_CALL) {
      const part = join(SEED_DIR, `${index}.sql`);
      writeFileSync(part, `${statements.slice(start, start + PER_CALL).join('\n')}\n`);
      d1(['--yes', '--file', part]);
      rmSync(part, { force: true });
    }
    // 推完立刻查回來對：大小、長度、起頭與結尾都要跟本機那一份一樣，才算真的進去。
    const back = rows(d1(['--json', '--command',
      `SELECT bytes, length(body) AS n, substr(body, 1, 24) AS head, substr(body, -24) AS tail FROM files WHERE path = ${quote(item.key)}`]))[0] ?? {};
    if (back.bytes !== expected.bytes || back.n !== expected.chars || back.head !== expected.head || back.tail !== expected.tail) {
      stop(`${item.key} 推進去了但對不上（資料庫 ${back.n} 字元／期望 ${expected.chars}），請把這段訊息貼給我`);
    }
    totalBytes += expected.bytes;
    console.log(`  ${item.key}：${(expected.bytes / 1024).toFixed(0)} KB、${statements.length - 1} 段，內容核對一致`);
  }
  console.log(`  共 ${seeds.length} 個檔案、${(totalBytes / 1024 / 1024).toFixed(1)} MB 都在資料庫裡了`);
  rmSync(SEED_DIR, { recursive: true, force: true });
}

// ---------------------------------------------------------------- 六、部署
step(DRY ? '六、檢查完畢（--dry 不會動到雲端）' : '六、部署上線');
if (DRY) {
  wrangler(['deploy', '--dry-run'], { show: true });
  const seeds = existsSync(FILES_ROOT) ? seedFiles(FILES_ROOT) : [];
  console.log([
    '',
    '以上只在自己電腦上算體積，雲端完全沒動。正式跑時他會依序：',
    '  1. 沒登入過就開瀏覽器請你按一次「Allow」',
    `  2. 建資料庫 ${DB_NAME}，編號寫回 wrangler.toml`,
    '  3. 建 18 張表（含放檔案的 files 表）、匯入名單與打卡',
    `  4. 把 ${seeds.length} 個檔案分段推進資料庫（env.DB）——不需要 R2，也不用綁信用卡`,
    '  5. 部署，然後印出網址',
    '',
    '綁定只有兩個：env.DB 放資料庫與檔案、env.ASSETS 放畫面。',
    '這一次要推的檔案與段數：',
    ...seeds.map(({ key, file }) => {
      const bytes = readFileSync(file);
      const segments = fileStatements(key, bytes).statements.length - 1;
      return `  ${key}：${(bytes.length / 1024).toFixed(0)} KB → ${segments} 段`;
    }),
    '',
    '拿到網址後開一次：註冊一位會友 → 打卡，走通就代表搬過來的東西都接上了。',
  ].join('\n'));
} else {
  // 不直接把它印出來：spawnSync 用 inherit 時自己收不到內容，網址就讀不到了。
  const out = wrangler(['deploy']);
  console.log(out.trim().split('\n').slice(-12).join('\n'));
  // 網址中間有一點（ worker 名稱 . 帳號的子網域 . workers.dev ），少了 . 就永遠配不到。
  const url = (out.match(/https:\/\/[a-z0-9][a-z0-9.-]*\.workers\.dev/gi) ?? [])[0] ?? '';
  console.log(url ? `\n新網址：${url}\n健康檢查：${url}/healthz` : '部署跑完了，但上面沒看到 workers.dev 網址，請把那一段原字貼給我');
}

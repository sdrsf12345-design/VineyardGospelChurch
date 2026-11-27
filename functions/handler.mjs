const json = (body, status = 200, headers = {}) => Response.json(body, {
  status,
  headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
// A voting window, typed as Taipei wall-clock text. Zero-padded, so comparing
// two of these as strings compares them as instants.
const LOCAL_STAMP = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]) ([01]\d|2[0-3]):[0-5]\d$/;
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u2060\ufeff]/g;
const IP = /^[\da-fA-F:.]{1,45}$/;

// Cloudflare Workers 的 WebCrypto 不接受超過 100,000 輪的 PBKDF2（實測回
// `NotSupportedError: iteration counts above 100000 are not supported`），一超就整趟請求炸掉。
// 輪數寫在雜湊字串裡，所以舊站那組 210,000 輪的密碼到節點多的主機還是驗得回來；
// 這裡降的是「新寫進去的那一組」。驗證端 `matchPasscode` 容許 1,000～5,000,000 輪。
const PBKDF2_ROUNDS = 100000;
const SALT_BYTES = 16;
// 2026-11-12：投票的字數上限放寬之後（主題／介紹各 1000、選項各 200、會友那一格 500），
// 一張寫滿的表單在中文字元下會超過 4096 bytes，會被這一關擋掉而顯示「內容看不懂」。
// 真正的長度把關在每一個欄位自己那裡，這一關只是防止有人用幾 MB 的東西砸函式，所以放大到 64 KB。
const MAX_BODY_BYTES = 65536;
const EXPORT_SPAN_DAYS = 400;
// 「誰被最高管理員勾了哪幾項、有沒有第二個身分」存在 settings 這張 key/value 表的
// 這一筆裡面。選它而不是在會友表加欄位，是為了這一次完全不用改資料庫結構：
// 既有的會友資料、打卡紀錄、公告、讀經進度一筆都不動。
const GRANTS_KEY = 'perm_grants';
// 「開放會友設定密碼」這一顆開關、它第一次被打開的時間、以及鎖會友密碼用的金鑰，
// 一樣放這張 key/value 表（放在上面那排常數旁邊是因為 READ_ONLY_SETTINGS 要先看到它們）。
const MEMBER_PASS_WINDOW_KEY = 'member_pass_open';
const MEMBER_PASS_OPENED_KEY = 'member_pass_opened_at';
const MEMBER_PASS_KEY = 'member_pass_key';

// A phone at church shares one NAT address with every other phone there, so
// these windows are abuse backstops, not per-person quotas. Keep them well
// above what a full service of members generates in a minute.
const RATE = {
  admin_denied: 15,
  claim: 6,
  code: 6,
  enroll: 60,
  pray: 30,
  vote: 30,
  self_delete: 6,
  write: 240,
  read: 600,
};
const RATE_WINDOW_MS = 60000;


const EDITABLE_SETTINGS = [
  'church_name', 'timezone', 'service_start', 'service_end', 'early_minutes',
  'friday_start', 'friday_end', 'friday_early_minutes',
  'latitude', 'longitude', 'radius_m', 'max_accuracy_m',
];

// 2026-11-27 他把憑證壓成兩組：「所有同工為一個密碼，最高管理員為一個密碼」。
// worker_hash 就是所有同工共用的那一組（雜湊）；staff_salt 是早期同工帳號殘留的舊欄，
// 現在只在比對舊格式 worker_hash 時才會用到。兩者都繼續當機密遮起來，設定頁絕不回傳。
// super_hash 是最高管理員那一組密碼。它跟同工那一組一樣只是「天花板」，不是身分：
// 光有這一組密碼進不來，還得同時報出一個名字是最高管理員的會友（見 staffRole）。
// admin_hash／admin_salt 是舊站「一般管理員」那一組，這一級已經跟著取消了；
// 它們還列在這裡只為兩件事：搬進 worker_hash 的那一次讀得到它，万一還沒搬完也絕不會外洩。
// push_vapid_private 是推播的簽章私鑰：只有公開那一半會給手機（協定上它就是公開值），
// 私鑰跟密碼雜湊同樣從不回傳，連設定頁也只講「有沒有金鑰」。
// member_pass_key 是鎖會友密碼那一組密文用的金鑰（見 sealMemberPass）。它跟上面這些一樣
// 從不回傳給任何頁面：會友端與後台拿到的只有「已設定／未設定」或你親手解開的那一次。
const SECRET_SETTINGS = ['admin_hash', 'admin_salt', 'worker_hash', 'staff_salt', 'super_hash', 'push_vapid_private', 'member_pass_key'];

// push_vapid_public 不是機密（手機就是拿它建立訂閱），但它也不是後台能編輯的欄位，
// 所以另外列一次，讓 loadSettings 會把它撈回來；漏了這一條，每次要金鑰時都讀不到值，
// 伺服器就會一再重簽新鑰匙，把手機上已經建立的訂閱全數弄失效。
// perm_grants 是「每一個人被最高管理員勾了哪幾項」與「他有沒有第二個身分」。
// 它放在這張 key/value 表而不是會友表：這樣不用改資料庫結構，既有的會友資料、
// 打卡紀錄、公告一筆都不動。它也不回傳給設定頁（設定頁只回 editableSettings），
// 所以名單上的誰被勾了什麼，只有後端算權限時讀得到。
const READ_ONLY_SETTINGS = ['push_vapid_public', GRANTS_KEY, MEMBER_PASS_WINDOW_KEY, MEMBER_PASS_OPENED_KEY];

const DEFAULTS = {
  church_name: '基督教葡萄園福音教會',
  timezone: 'Asia/Taipei',
  service_start: '10:00',
  service_end: '12:00',
  early_minutes: 30,
  friday_start: '19:30',
  friday_end: '22:00',
  friday_early_minutes: 0,
  latitude: 25.0330,
  longitude: 121.5650,
  radius_m: 150,
  max_accuracy_m: 100,
  admin_hash: '',
  admin_salt: '',
  worker_hash: '',
  staff_salt: '',
  super_hash: '',
  push_vapid_public: '',
  push_vapid_private: '',
  member_pass_key: '',
  member_pass_open: false,
  member_pass_opened_at: '',
};

// Two gatherings are counted apart: the Sunday worship and the Friday prayer
// meeting. Which one a check-in row belongs to is read from the weekday of its
// service_date, so the tables need no extra column and a report can never mix
// the two — every row has exactly one possible answer.
const SERVICES = [
  {
    key: 'sunday', label: '主日敬拜', short: '主日', weekday: 0,
    startKey: 'service_start', endKey: 'service_end', earlyKey: 'early_minutes',
  },
  {
    key: 'friday', label: '星期五禱告會', short: '禱告會', weekday: 5,
    startKey: 'friday_start', endKey: 'friday_end', earlyKey: 'friday_early_minutes',
  },
];
const SERVICE_BY_KEY = new Map(SERVICES.map((service) => [service.key, service]));

const PASSCODE_MIN = 8;
const PASSCODE_MAX = 64;
const CHILD_LIMIT = 20;

// 2026-11-13 教會要的「會友自己的密碼」：8 到 16 碼，大寫、小寫、數字各至少一個。
// 這一組跟上面那兩組後台密碼不一樣——後台密碼只存無法還原的雜湊，這一組要讓同工
// 在後台看得到內容（使用者點名要的），所以只能可還原地鎖起來存放（見 sealMemberPass）。
// 存放方式、風險與那三道攔門都寫在《主日打卡規則.md》。
const MEMBER_PASS_MIN = 8;
const MEMBER_PASS_MAX = 16;
// 只收這些 ascii 字元：中文字在手機上打了容易看錯，空白（包含前後多按的那一格）
// 更會讓長輩以為自己打對了。前後空白在比對前一律先去掉，中間的空白不收。
const MEMBER_PASS_ALLOWED = /^[A-Za-z0-9!@#$%^&*_+-?=.]+$/;

// 後台只有一組密碼：教會那組管理員密碼。打對的人進來就是全部功能，不再分打卡、
// 消息或管理員這幾層，所以也沒有「哪個代碼能做哪些事」這張表。

// Stored as these three ascii tokens; the Chinese labels live in the pages so a
// name can never smuggle a formula or markup into a report.
const CATEGORIES = ['child', 'youth', 'adult'];
const CATEGORY_LABELS = { child: '兒童', youth: '青年', adult: '大人' };
// 個人頁的性別也是同一種存法：存 ascii 代碼，中文叫法留在頁面裡。
const GENDERS = ['male', 'female'];
const PRAYER_MIN = 2;
const PRAYER_MAX = 500;
const PRAYER_LIST_MAX = 30;
const PRAYER_ADMIN_MAX = 100;
// The church asked for a label on each released request so the 代禱 tab can be
// scanned. A fixed list keeps free text out of the chip and stops a typo from
// inventing a fourth bucket nobody reads.
const PRAYER_TITLE_MAX = 60;
const PRAYER_CATEGORIES = ['身體', '家庭', '工作', '靈性', '感恩', '其他'];

// Ad-hoc votes are written by staff and read back only by staff; a member sees
// their own choice and nothing else. Children are excluded by the church's own
// decision, so the eligibility test is a category check, not a new column.
// 2026-11-12 同工要求「不要限制字數」：這些上限不是排版需要，只是防止有人用機器人
// 把一張表塞爆，所以一律放到現實上寫不這麼長的程度（超過還是整筆不收，不會偷偷切一半）。
const VOTE_TITLE_MAX = 1000;
// 主題下面那段介紹：選填、讓同工把「為什麼問這一題」講清楚。
const VOTE_NOTE_MAX = 1000;
const VOTE_OPTION_MIN = 2;
const VOTE_OPTION_MAX = 6;
const VOTE_OPTION_TEXT_MAX = 200;
const VOTE_LIST_MAX = 20;
const VOTE_ADMIN_MAX = 50;
// One read covers every ballot of the votes on the page; the church is far
// smaller than this, but the cap keeps a runaway export off the function.
const VOTE_BALLOT_MAX = 2000;
// A member with 20 open votes and 6 options each could hold 120 rows once
// multiple choice is allowed, so this read is sized for that worst case.
const VOTE_MEMBER_BALLOT_MAX = 200;
const VOTE_CATEGORIES = ['youth', 'adult'];
// An option can also ask the voter to fill something in: 大人 → 幾位（數字）、
// 其他 → 一段話。三種規格裡 'none' 就是跟以前一樣，所以既有的投票列（inputs 是
// NULL）讀起來跟改版前一模一樣。
const VOTE_INPUT_KINDS = ['none', 'number', 'text'];
const VOTE_INPUT_UNIT_MAX = 12;
// 會友在那一格填的文字：同工說不要讓他寫到一半被擋，所以放到 500 字（還是很夠寫）。
const VOTE_ENTRY_TEXT_MAX = 500;
const VOTE_ENTRY_NUMBER_MAX = 999;

function fail(code, status = 400, headers = {}) {
  return json({ ok: false, error: code }, status, headers);
}

async function readBody(request) {
  const declared = Number(request.headers.get('content-length') ?? NaN);
  if (Number.isFinite(declared) && (declared <= 0 || declared > MAX_BODY_BYTES)) return { error: 'invalid_body' };
  const type = request.headers.get('content-type') ?? '';
  if (!type.startsWith('application/json')) return { error: 'invalid_content_type' };
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: 'invalid_body' };
  }
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) return { error: 'invalid_body' };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'invalid_body' };
    return { body: parsed };
  } catch {
    return { error: 'invalid_json' };
  }
}

function text(value, max, min = 1) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

// Names are typed by anyone with no review, so invisible characters are
// stripped before anything else: they let two visually identical accounts
// exist and confuse the printed roster.
function cleanName(value, max, min = 1) {
  if (typeof value !== 'string') return null;
  const cleaned = value.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length < min || cleaned.length > max) return null;
  return cleaned;
}

// Absent means "leave this field alone", null means "clear it", and anything
// outside the three known buckets is rejected so a typo cannot invent a fourth
// group in the headcount.
function cleanCategory(value) {
  if (value === undefined) return { absent: true };
  if (value === null || value === '') return { category: null };
  if (typeof value !== 'string') return { error: 'invalid_category' };
  const cleaned = value.normalize('NFC').replace(INVISIBLE, '').trim();
  if (!CATEGORIES.includes(cleaned)) return { error: 'invalid_category' };
  return { category: cleaned };
}

// 個人頁那兩欄（性別、受洗與否）。跟身份一樣的規矩：沒送來的欄位不動、送 null 是清空、
// 選單以外的寫法一律不收，免得名單裡多出第四種性別或第三種受洗狀態。
function cleanGender(value) {
  if (value === undefined) return { absent: true };
  if (value === null || value === '') return { gender: null };
  if (typeof value !== 'string') return { error: 'invalid_gender' };
  const cleaned = value.normalize('NFC').replace(INVISIBLE, '').trim().toLowerCase();
  if (!GENDERS.includes(cleaned)) return { error: 'invalid_gender' };
  return { gender: cleaned };
}

function cleanBaptized(value) {
  if (value === undefined) return { absent: true };
  if (value === null || value === '') return { baptized: null };
  if (typeof value === 'boolean') return { baptized: value };
  return { error: 'invalid_baptized' };
}

// Prayer text is free-form, so line breaks survive while the other invisible
// characters are removed. The length caps keep one member from filling the
// staff list with a single request. Public staff content can allow shorter text.
function cleanPrayer(value, min = PRAYER_MIN) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .normalize('NFC')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u2060\ufeff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (cleaned.length < min || cleaned.length > PRAYER_MAX) return null;
  return cleaned;
}

// Absent keeps whatever the row already held; an empty string clears it.
function cleanPrayerTitle(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const cleaned = value.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (cleaned.length > PRAYER_TITLE_MAX) return null;
  return cleaned;
}

function cleanPrayerCategory(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? (PRAYER_CATEGORIES.includes(trimmed) ? trimmed : null) : '';
}

// Rows written before 標題／分類 existed carry null; the pages treat that as blank.
const mapPrayer = (row) => ({ ...row, title: row.title ?? '', category: row.category ?? '' });

function number(value, min, max) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

// Option labels go through the same name cleaner as a person's name: invisible
// characters and formula-leading punctuation are what would make two options
// look identical in the printed tally.
function cleanOptions(value) {
  if (!Array.isArray(value) || value.length < VOTE_OPTION_MIN || value.length > VOTE_OPTION_MAX) {
    return { error: 'invalid_options' };
  }
  const options = [];
  const seen = new Set();
  for (const raw of value) {
    const label = cleanName(raw, VOTE_OPTION_TEXT_MAX);
    if (!label) return { error: 'invalid_options' };
    if (seen.has(label)) return { error: 'duplicate_option' };
    seen.add(label);
    options.push(label);
  }
  return { options };
}

// 主題下面的介紹是選填的：沒給、給空字串、或整段只有空白都存 NULL，這一題讀起來
// 就跟改版前建的投票一模一樣（會友那邊也不會多出空的介紹那一段）。太長不收也不截斷——
// 同工要的是會友真的讀得完整，被切掉一半的說明比沒有更壞。
function cleanVoteNote(value) {
  if (value === undefined || value === null || value === '') return { note: null };
  if (typeof value !== 'string') return { error: 'invalid_vote_note' };
  const cleaned = value
    .normalize('NFC')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u2060\ufeff]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return { note: null };
  if (cleaned.length > VOTE_NOTE_MAX) return { error: 'invalid_vote_note' };
  return { note: cleaned };
}

// 每一項選項要不要讓會友再填東西。前端給的是跟選項一樣長的一排，內容可以是
// 'none'、{kind:'none'} 或 {kind:'number'|'text', unit:'幾位'}；少給的當作不用填，
// 多給（比選項還多）代表兩邊對不上，一律不收。
function cleanInputs(value, count) {
  const list = value === undefined || value === null ? [] : (Array.isArray(value) ? value : null);
  if (list === null || list.length > count) return { error: 'invalid_inputs' };
  const inputs = [];
  for (let index = 0; index < count; index += 1) {
    const raw = list[index];
    if (raw === undefined || raw === null || raw === '' || raw === 'none') {
      inputs.push({ kind: 'none', unit: '' });
      continue;
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_inputs' };
    if (!VOTE_INPUT_KINDS.includes(raw.kind)) return { error: 'invalid_inputs' };
    let unit = '';
    if (raw.kind !== 'none' && raw.unit !== undefined && raw.unit !== null && raw.unit !== '') {
      unit = cleanName(raw.unit, VOTE_INPUT_UNIT_MAX);
      if (unit === null) return { error: 'invalid_inputs' };
    }
    inputs.push({ kind: raw.kind, unit });
  }
  return { inputs, needed: inputs.some((item) => item.kind !== 'none') };
}

// `inputs` is a jsonb array, so a row written by an older version (NULL) or a
// damaged one reads back as "nothing to fill in" instead of throwing.
function voteInputs(vote, options) {
  const stored = Array.isArray(vote.inputs) ? vote.inputs : [];
  return options.map((_, index) => {
    const raw = stored[index];
    const kind = raw && VOTE_INPUT_KINDS.includes(raw.kind) ? raw.kind : 'none';
    const unit = kind === 'none' ? '' : (text(raw.unit, VOTE_INPUT_UNIT_MAX) ?? '');
    return { kind, unit };
  });
}

// 會友在那一格填的東西：數字一律在伺服器端重新驗一次（不靠前端擋），存成文字好讓
// 同一欄也能放文字答案。
function cleanEntry(spec, value) {
  if (spec.kind === 'none') return { entry: null };
  if (value === undefined || value === null || value === '') return { error: 'entry_required' };
  if (spec.kind === 'number') {
    const n = number(value, 0, VOTE_ENTRY_NUMBER_MAX);
    if (n === null || !Number.isInteger(n)) return { error: 'invalid_entry' };
    return { entry: String(n) };
  }
  const typed = cleanName(value, VOTE_ENTRY_TEXT_MAX);
  if (typed === null) return { error: 'invalid_entry' };
  return { entry: typed };
}

// 複選送出來的是一排「選項＋那一項要填的東西」。每一項都要對得上這一題的選項編號、
// 同一項不能出現兩次、要填的項次得各自填好；任何一項不對，整批一起退回，不會只投進一半。
// 沒有設上限是這版的決定：想選幾項就選幾項，最多不會超過選項的總數。
function cleanPicks(value, options, inputs) {
  if (!Array.isArray(value) || value.length === 0 || value.length > options.length) return { error: 'invalid_picks' };
  const seen = new Set();
  const list = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_picks' };
    const choice = number(raw.choice, 0, Math.max(0, options.length - 1));
    if (choice === null || !Number.isInteger(choice) || seen.has(choice)) return { error: 'invalid_picks' };
    seen.add(choice);
    const filled = cleanEntry(inputs[choice], raw.entry);
    if (filled.error) return { error: filled.error };
    list.push({ choice, entry: filled.entry });
  }
  list.sort((a, b) => a.choice - b.choice);
  return { list };
}

function cleanStamp(value) {
  const stamped = text(value, 16);
  return stamped && LOCAL_STAMP.test(stamped) ? stamped : null;
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return hex(buffer);
}

// Lengths of these inputs are fixed by the format, so the only leak worth
// closing is how long the comparison runs on a partially correct guess.
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
  return left.length === right.length && diff === 0;
}

// Audit lines carry no name, no passcode and no coordinate. The address is
// reduced to a salted digest so an incident can be triaged without turning the
// logs into a personal-data store.
// Cloudflare Workers 不準在模組最外層產生亂數（一放上去就部署不起來），
// 所以這顆鹽留到第一次寫紀錄時才算。它本來就是每個執行程序各算一次、不落庫，
// 晚一點算不會改變用途：只是把紀錄裡的 IP 收成一段不可還原的摘要。
let logSalt = null;
const auditSalt = () => (logSalt ??= randomHex(8));

async function audit(event, detail = {}) {
  const fields = { ...detail };
  if (typeof fields.ip === 'string') {
    fields.ip = (await sha256Hex(`${auditSalt()}|${fields.ip}`)).slice(0, 16);
  }
  try {
    console.log(JSON.stringify({ church_audit: event, at: new Date().toISOString(), ...fields }));
  } catch {
    // A runtime without console access simply loses the line.
  }
}

function clientIp(request) {
  const forwarded = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const real = (request.headers.get('x-real-ip') ?? '').trim();
  if (IP.test(forwarded)) return forwarded;
  if (IP.test(real)) return real;
  return 'unknown';
}

const buckets = new Map();

function windowFor(bucket, ip) {
  const key = `${bucket}|${ip}`;
  const now = Date.now();
  const state = buckets.get(key);
  if (state && now < state.reset) return state;
  if (buckets.size > 5000) buckets.clear();
  const fresh = { used: 0, reset: now + RATE_WINDOW_MS };
  buckets.set(key, fresh);
  return fresh;
}

function hit(bucket, ip) {
  const state = windowFor(bucket, ip);
  state.used += 1;
  return state.used <= RATE[bucket];
}

const throttled = (bucket, ip) => windowFor(bucket, ip).used >= RATE[bucket];

function limited() {
  return fail('too_many_attempts', 429, { 'retry-after': String(RATE_WINDOW_MS / 1000) });
}

// The gateway forwards only requests for this site's own address, and inside the
// Function request.url keeps the internal host, so the public host is read from
// the forwarded headers as well. Blocking on request.url alone would reject every
// real browser.
function sameOrigin(request, url) {
  const supplied = request.headers.get('origin');
  if (!supplied) return true;
  let suppliedHost;
  try {
    suppliedHost = new URL(supplied).host;
  } catch {
    return false;
  }
  const candidates = [request.headers.get('x-forwarded-host'), request.headers.get('host'), url.host];
  return candidates.some((value) => {
    const host = (value ?? '').split(',')[0].trim();
    return host !== '' && host === suppliedHost;
  });
}

function haversineM(aLat, aLng, bLat, bLng) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371008.8;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

// Coordinates are only ever used to answer "inside the building or not", so
// they are floored to six decimals (~11 cm) before the comparison.
const round6 = (value) => Math.round(value * 1e6) / 1e6;

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Uuid(seed) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function zonedNow(timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  // Intl reports 24 for midnight in the en-CA hour cycle.
  const hour = get('hour') % 24;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    weekday,
    minuteOfDay: hour * 60 + get('minute'),
  };
}

// A voting window is compared as text against this: both sides are Taipei
// wall-clock, zero-padded, so the string order is the time order.
function zonedStamp(timeZone) {
  const now = zonedNow(timeZone);
  const hh = String(Math.floor(now.minuteOfDay / 60)).padStart(2, '0');
  const mm = String(now.minuteOfDay % 60).padStart(2, '0');
  return `${now.date} ${hh}:${mm}`;
}

// 同一個形狀，但換一個時間點：匯出 CSV 裡的「投票時間」要和後台螢幕上看到的是同一個
// 台北時鐘，不是會友手機或資料庫那串 UTC 的 ISO。
function zonedClock(timeZone, instant) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(instant));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${String(Number(get('hour')) % 24).padStart(2, '0')}:${get('minute')}`;
}

// 同工 can end a vote early, so the flag beats the clock.
// 收回來改（`held`）比時間和「立即結束」都更優先：同工把這一題收回去時，那一段
// 視窗可能早就過了，照時間算會回報 ended，畫面就看不出「這一題正在被修改」。
// 舊的投票這一欄是 NULL，不是 true，所以行為跟以前逐字一樣。
function voteState(vote, stamp) {
  if (vote.held === true) return 'held';
  if (vote.closed) return 'ended';
  if (stamp < vote.opens_at) return 'pending';
  if (stamp > vote.closes_at) return 'ended';
  return 'open';
}

// 匯出 CSV 裡這一欄要的是同工讀得懂的字，不是 open／ended 那種內部代碼。
const VOTE_STATE_LABELS = {
  open: '進行中', pending: '還沒開始', ended: '已結束', held: '收回中（還沒放出）',
};

// One person, one ballot: the row id is derived from the pair, so a second tap
// is refused by the database rather than by a check a race condition can slip.
// 可以複選的題目才把選項也算進 ID——那一個人每一個選項各有一列，同一項重複勾一樣會被
// 資料庫擋下來。單選（含改版前所有的舊投票）不加第三段，ID 跟以前存的逐字一樣，
// 所以舊票不會因為這次改版而變成可以補投第二票。
async function ballotRowId(voteId, memberId, choice = null) {
  const seed = choice === null ? `${voteId}|${memberId}` : `${voteId}|${memberId}|${choice}`;
  return sha256Uuid(seed);
}

// The most recent date on or before `date` that falls on the given weekday, so
// a check-in written any time that week lands on the service it belongs to.
function nearestServiceDate(weekday, date) {
  const [y, m, d] = date.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const back = (new Date(utc).getUTCDay() + 7 - weekday) % 7;
  return new Date(utc - back * 86400000).toISOString().slice(0, 10);
}

// Which gathering a calendar day belongs to — this is the only place that knows
// how a stored service_date turns back into 主日 or 禱告會.
function serviceOfDay(date) {
  if (!DATE.test(date ?? '')) return null;
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return SERVICES.find((service) => service.weekday === weekday) ?? null;
}

// One gathering's open/close, in minutes from midnight in the church's own time.
function windowOf(settings, service) {
  const start = String(settings[service.startKey]);
  const end = String(settings[service.endKey]);
  return {
    open: toMinutes(start) - Number(settings[service.earlyKey]),
    close: toMinutes(end),
    start,
    end,
  };
}

const toMinutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86400000).toISOString().slice(0, 10);
}

// Every meeting of one gathering between two calendar days, inclusive. The
// attendance rate divides by this list, so it never counts a day before the range.
function serviceDaysIn(from, to, service) {
  const list = [];
  let cursor = nearestServiceDate(service.weekday, from);
  if (cursor < from) cursor = addDays(cursor, 7);
  while (cursor <= to) {
    list.push(cursor);
    cursor = addDays(cursor, 7);
  }
  return list;
}

// The first meeting a member becomes countable for: somebody registered on
// Wednesday is not expected to have attended the Sunday before they signed up.
function firstCountableService(createdAtIso, service) {
  const stamp = new Date(createdAtIso);
  if (Number.isNaN(stamp.getTime())) return null;
  return nearestServiceDate(service.weekday, stamp.toISOString().slice(0, 10));
}

async function loadSettings(supabase) {
  const wanted = [...EDITABLE_SETTINGS, ...SECRET_SETTINGS, ...READ_ONLY_SETTINGS];
  const { data, error } = await supabase.from('settings').select('key,value').in('key', wanted);
  if (error) return { error: 'database_request_failed' };
  const merged = { ...DEFAULTS };
  for (const row of data ?? []) {
    if (row && typeof row.value === 'object' && row.value !== null && row.value.v !== undefined) {
      merged[row.key] = row.value.v;
    }
  }
  await adoptLegacyPasscode(supabase, merged);
  return { settings: merged };
}

// 2026-11-27 取消了「一般管理員」這一級，只剩同工與最高管理員兩組密碼。舊資料庫裡只有
// admin_hash 那一筆（教會一直在用的那組），所以第一次讀設定時把它原封不動當成同工密碼：
// 新格式（pbkdf2$...）自己帶著鹽與輪數，舊格式（sha256）的鹽則存在 admin_salt，
// 兩邊要一起搬——只換 key 不換鹽，舊站那組密碼當場比不過，等於把他鎖在自己的後台外面。
// 先寫新的再刪舊的：刪到一半斷線最多是同一組密碼有兩份紀錄，下一趟照樣進得來；
// 反過來的順序會把人鎖在門外。
async function adoptLegacyPasscode(supabase, merged) {
  const legacy = String(merged.admin_hash ?? '');
  if (!legacy || merged.worker_hash) return;
  const legacySalt = String(merged.admin_salt ?? '');
  merged.worker_hash = legacy;
  merged.staff_salt = legacySalt;
  let moved = await writeSetting(supabase, 'worker_hash', legacy);
  if (!moved && legacySalt) moved = await writeSetting(supabase, 'staff_salt', legacySalt);
  if (moved) {
    await audit('worker_passcode_move_failed', {});
    return;
  }
  for (const key of ['admin_hash', 'admin_salt']) {
    const { error: gone } = await supabase.from('settings').delete().eq('key', key);
    if (gone) await audit('legacy_settings_delete_failed', { key });
    merged[key] = DEFAULTS[key];
  }
}

function editableSettings(settings) {
  return Object.fromEntries(EDITABLE_SETTINGS.map((key) => [key, settings[key]]));
}

async function writeSetting(supabase, key, value) {
  const { error } = await supabase.from('settings')
    .upsert({ key, value: { v: value }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  return error ?? null;
}

async function readSetting(supabase, key) {
  const { data, error } = await supabase.from('settings').select('value').eq('key', key).maybeSingle();
  if (error) return '';
  return String(data?.value?.v ?? '');
}

async function derivePasscode(passcode, salt, rounds) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: new TextEncoder().encode(salt),
    iterations: rounds,
    hash: 'SHA-256',
  }, key, 256);
  return hex(new Uint8Array(bits));
}

// Salt, rounds and digest share one settings row so an upgrade can never leave
// a fresh salt paired with an old digest and lock the church out of its own back
// office. The passcode still lives in the table rather than a platform Secret
// so it can be changed from the settings page itself.

// 同工共用的那一組密碼（2026-11-27 起全站只有這一組加最高管理員那一組）。
// 同一種 PBKDF2 存法、同一張 settings 表，鹽寫在雜湊字串裡面，所以換密碼只有一次寫入、
// 不會出現新鹽配舊雜湊把自己鎖在外面。
async function saveWorkerPasscode(supabase, passcode) {
  const salt = randomHex(SALT_BYTES);
  const digest = await derivePasscode(passcode, salt, PBKDF2_ROUNDS);
  return writeSetting(supabase, 'worker_hash', `pbkdf2$${PBKDF2_ROUNDS}$${salt}$${digest}`);
}

// 最高管理員那一組。存法跟同工那一組一模一樣：鹽包在雜湊字串裡，只有一次寫入。
async function saveSuperPasscode(supabase, passcode) {
  const salt = randomHex(SALT_BYTES);
  const digest = await derivePasscode(passcode, salt, PBKDF2_ROUNDS);
  return writeSetting(supabase, 'super_hash', `pbkdf2$${PBKDF2_ROUNDS}$${salt}$${digest}`);
}

async function matchPasscode(supplied, salt, stored) {
  if (typeof stored !== 'string' || !stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const [, roundsText, rowSalt, digest] = stored.split('$');
    const rounds = Number(roundsText);
    if (!Number.isSafeInteger(rounds) || rounds < 1000 || rounds > 5000000) return false;
    return constantTimeEqual(await derivePasscode(supplied, rowSalt, rounds), digest);
  }
  return constantTimeEqual(await sha256Hex(`${salt}|${supplied}`), stored);
}

// A newcomer who already knows the church's back-office password is clearly
// brought in by us, so registration can approve them on the spot. The code is
// only ever right or wrong — nobody is told either way — so the form cannot be
// used to fish for guesses.
async function passcodeOk(supplied, supabase, gate) {
  const code = text(supplied, PASSCODE_MAX, PASSCODE_MIN);
  if (!code) return { ok: false };
  const over = await gate('code');
  if (over) return { over };
  const loaded = await loadSettings(supabase);
  if (loaded.error) return { ok: false };
  const s = loaded.settings;
  return { ok: Boolean(await matchesSomeTier(code, s, ['staff', 'super'])) };
}

// ------------------------------------------------ 會友自己的密碼（2026-11-13）
// 使用者這一點要的是「同工在後台看得到大家的密碼」，所以這一組不能像上面那兩組
// 後台密碼一樣只留無法還原的雜湊。存放方式改成鎖起來：AES-256-GCM，金鑰存在
// settings 的 member_pass_key（跟其他機密一樣從不回傳給任何頁面），密文存在
// 會友那一筆的 pass_enc。
// 這一道鎖擋的是「資料庫被整批拖走時不會一次看到全部密碼」，擋不了拿到金鑰的人，
// 所以看密碼那一條 route 一律要再打一次自己的密碼，而且每一趟都留底。
// 風險與取捨在《主日打卡規則.md》那節也照實寫著。
function hexBytes(value) {
  if (typeof value !== 'string' || !value || value.length % 2 === 1) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = Number.parseInt(value.slice(i * 2, (i * 2) + 2), 16);
    if (Number.isNaN(byte)) return null;
    bytes[i] = byte;
  }
  return bytes;
}

// 金鑰是第一次需要時自己長出來的（跟推播那對金鑰一樣的做法）：這一次上線不用
// 先塞任何機密進資料庫，還沒有人設過密碼時這裡也不會被用到。
async function memberPassKey(supabase) {
  const importKey = async (hexValue) => {
    const raw = hexBytes(hexValue);
    if (!raw || raw.length !== 32) return null;
    try {
      return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    } catch {
      return null;
    }
  };
  const stored = await readSetting(supabase, MEMBER_PASS_KEY);
  if (stored) {
    const existing = await importKey(stored);
    if (existing) return existing;
  }
  const fresh = randomHex(32);
  if (await writeSetting(supabase, MEMBER_PASS_KEY, fresh)) return null;
  return importKey(fresh);
}

// 鎖成一筆可以存進資料庫的字串：iv 跟密文兩段，都是 hex。
async function sealMemberPass(supabase, password) {
  const key = await memberPassKey(supabase);
  if (!key) return null;
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  try {
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, key, new TextEncoder().encode(password),
    );
    return `${hex(iv)}:${hex(new Uint8Array(sealed))}`;
  } catch {
    return null;
  }
}

// 解開來看。壞掉的、或是金鑰換過的密文一律回 null：那一位就當「還沒設過」，
// 由同工替他代設一組新的，不會把任何人卡死在門外面。
async function openMemberPass(supabase, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return null;
  const [ivHex, dataHex] = stored.split(':');
  const iv = hexBytes(ivHex);
  const data = hexBytes(dataHex);
  if (!iv || !data) return null;
  const key = await memberPassKey(supabase);
  if (!key) return null;
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data));
  } catch {
    return null;
  }
}

// 規則在這裡算一次就好：前端那幾顆打勾只是先講給會友聽，真正的牆在這一段
// （教會一貫的要求：不可只靠前端判斷）。
function cleanMemberPass(value) {
  if (typeof value !== 'string') return { error: 'invalid_member_pass' };
  const cleaned = value.trim();
  if (cleaned.length < MEMBER_PASS_MIN || cleaned.length > MEMBER_PASS_MAX) return { error: 'invalid_member_pass' };
  if (!MEMBER_PASS_ALLOWED.test(cleaned)) return { error: 'invalid_member_pass_chars' };
  if (!/[A-Z]/.test(cleaned) || !/[a-z]/.test(cleaned) || !/\d/.test(cleaned)) {
    return { error: 'invalid_member_pass_kinds' };
  }
  return { password: cleaned };
}

// 比對會友打進來的那一組。前後多按的空白先去掉（手機上很容易），比對走常數時間，
// 跟後台密碼一樣不給「差多少」任何線索。解不開也算不對（見 openMemberPass）。
async function matchMemberPass(supabase, stored, supplied) {
  const opened = await openMemberPass(supabase, stored);
  if (opened === null) return false;
  return constantTimeEqual(String(supplied ?? '').trim(), opened);
}

// 「開放設定密碼」開了沒有。這一筆只有最高管理員那顆按鈕會寫；讀到別的
// （不是 true 也不是 'true'）一律當沒開：寧可會友暫時設不了，也不要
// 在沒人知道的情況下把設定密碼的路開出來。
function memberPassWindowOn(settings) {
  return settings[MEMBER_PASS_WINDOW_KEY] === true || settings[MEMBER_PASS_WINDOW_KEY] === 'true';
}

// 2026-11-27 他把憑證壓成兩組：「所有同工為一個密碼，最高管理員為一個密碼」。
// 所以現在只有兩層：staff（同工共用的那一組）與 super（最高管理員那一組）。
// 層級由兩件事一起決定：密碼決定「這一次最多能到哪」，名字（資料庫裡綁的那個職務）
// 決定「你本人到哪」，取兩者較低——同工密碼若落到最高管理員手上，他也只進到同工那一層。
// 瀏覽器自己講的層級一律不算；頁面藏起按鈕也保護不了任何事，真正的牆在這裡。
const TIER_RANK = { staff: 1, super: 2 };
// members.role 的兩個值：最高管理員、同工。'manager' 是舊站「一般管理員」留下的字串，
// 讀進來一律當同工看（能力照他被勾的那些），所以名單不用改、也不會有人突然掉權。
const ROLE_VALUES = ['super', 'manager', 'checker'];
// 一個角色最多對應到哪一層能力（舊的 manager 與 checker 同一層，差別只在被勾了哪些項）。
const ROLE_TIER = { super: 'super', manager: 'staff', checker: 'staff' };
// 每一層用的是哪一組密碼（雜湊存在 settings 的哪個 key）。
const TIER_HASH = { super: 'super_hash', staff: 'worker_hash' };
const TIER_SALT = { super: '', staff: 'staff_salt' };
// 教會 2026-10-26 要的：最高管理員共兩位。制度上這一級不限一位，但也不等於人人都能當——
// 設一個上限，超過就要先退一位，避免名單越加越長、最後誰都進得來。
const SUPER_MAX = 3;
const IDENTITY_MAX = 400;

// 教會 2026-11-01 要的：後台能做什麼不再只有幾套固定的，而是最高管理員對「這一個人」勾選。
// 這份目錄是唯一的來源：前端照 key 畫勾選，伺服器照 key 決定放行哪幾條 route。
// 「能勾的」一律是日常營運；人員與權限、操作紀錄、人員動態、教會設定、兩組密碼、
// 推播裝置金鑰、讀經計畫這一整排不在目錄裡——照教會之前的規定只有最高管理員本人能做，
// 而且它們全部列在 SUPER_ONLY_ACTIONS 或牆外，勾也勾不到。
export const CAPABILITIES = [
  ['checkin', '聚會出席與補打卡', ['admin/week', 'admin/checkin']],
  ['members', '看會友名單', ['admin/members', 'admin/member-pass', 'admin/member-pass-show', 'admin/member-pass-set']],
  ['approve', '確認新註冊的會友', ['admin/members', 'admin/member-approve']],
  ['notices', '發與改最新消息', ['admin/notices', 'admin/notice-save', 'admin/notice-delete']],
  ['push', '推播一則消息', ['admin/notices', 'admin/push-send']],
  ['votes', '辦投票', ['admin/votes', 'admin/vote-create', 'admin/vote-close', 'admin/vote-hold', 'admin/vote-update', 'admin/vote-release', 'admin/vote-delete', 'admin/vote-export.csv']],
  ['events', '活動行事曆', ['admin/events', 'admin/event-save', 'admin/event-delete']],
  ['prayers', '代禱事項', ['admin/prayers', 'admin/prayer-add', 'admin/prayer-edit', 'admin/prayer-publish', 'admin/prayer-delete']],
  ['slides', '首頁輪播', ['admin/slides', 'admin/slide-upload', 'admin/slide-edit', 'admin/slide-sort', 'admin/slide-delete']],
  ['stats', '月度統計與打卡率', ['admin/month', 'admin/rate']],
  ['export', '匯出（CSV 檔案）', ['admin/export.csv', 'admin/rate.csv']],
];
const CAP_ROUTES = new Map(CAPABILITIES.map(([key, , routes]) => [key, routes]));

// 一個名字被最高管理員特別勾過時，只照他勾的走；沒勾過才回到下面這兩組預設。
// 2026-11-27 他重新講過這一級該做什麼：「一般打卡同工只能做打卡的功能，同工只能看到會友名單」。
// 所以預設縮成這樣，其餘要什麼由最高管理員在「各人能做什麼」那一張卡勾給他。
// 舊站掛著「一般管理員」的那一位（role 字串還是 manager）從此刻起就是「同工」，
// 預設也跟著縮成只看名單——要的多一點，最高管理員當場勾給他。
// 最高管理員本人若拿共用的同工密碼進來，身份會被壓到同工這一級（見上面取較低層）。
// 這一行管的是他壓下去之後看到哪幾頁：沒有這一項的話他會拿到一份空清單，
// 連自己的名單都開不了——這一組密碼不該讓他碰到最高管理員那一排，也不該把他鎖在空白畫面。
const ROLE_DEFAULT_CAPS = {
  checker: ['checkin'],
  manager: ['members'],
  super: ['members'],
};

// 第二個身分只剩「打卡同工」這一種：沒有任何職務的會友，也能靠這一顆用同工密碼進來打卡。
const ROLE2_VALUES = ['checker'];
const ROLE_NAMES = { super: '最高管理員', manager: '同工', checker: '打卡同工' };
// 教會撐到幾百位同工，被特別指定的人不可能超過這個數；超出就拒絕再寫，
// 免得 settings 那一筆無限制長下去。
const GRANTS_MAX = 80;

// 從資料庫讀回來的時候一律當做「別人寫的東西」看待：不認得的能力鍵直接丟掉，
// 結構不對就整筆回到「沒有人被特別指定」。這一筆若壞了，全站照舊用三級預設，
// 不會把同工鎖在門外面。
function parseGrants(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [id, item] of Object.entries(value)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (!UUID.test(id)) continue;
    const entry = {
      // 空清單代表「沒有特別指定」，不是「一項都不給」：這樣一個手滑不會把人鎖在
      // 只能開後台、卻看不到任何一頁的狀態，也才有「改回預設」這條路。
      caps: Array.isArray(item.caps) && item.caps.length
        ? [...new Set(item.caps.filter((key) => CAP_ROUTES.has(key)))].slice(0, CAPABILITIES.length)
        : null,
      role2: ROLE2_VALUES.includes(item.role2) ? item.role2 : '',
    };
    if (entry.caps === null && !entry.role2) continue;
    out[id] = entry;
    if (Object.keys(out).length >= GRANTS_MAX) break;
  }
  return out;
}

// 這個人被勾的項目對應到哪些 route。「admin/session」永遠在裡面：
// 後台打開時要先問一次自己是誰，那一問不是權限。
function allowedByCaps(caps) {
  const set = new Set(['admin/session']);
  for (const key of caps) {
    for (const route of CAP_ROUTES.get(key) ?? []) set.add(route);
  }
  return set;
}

// 名字是會友自己打的，進資料庫前先走 cleanName（同 admin/register 那條 route）：
// 名單裡的唯一索引就是靠它對上的。標頭只能放 ascii，所以前端先 encodeURIComponent。
function suppliedIdentity(request) {
  const raw = text(request.headers.get('x-admin-identity'), IDENTITY_MAX, 0);
  if (!raw) return '';
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return '';
  }
  if (decoded.length > IDENTITY_MAX) return '';
  return cleanName(decoded, 40) ?? '';
}

// 這一級可以有幾位由教會自己點（上限 SUPER_MAX）；這個查詢同時也是「制度啟動了沒有」。
async function findSupers(supabase) {
  const { data, error } = await supabase.from('members')
    .select('id,name,role').eq('role', 'super').limit(SUPER_MAX + 2).order('created_at', { ascending: true });
  if (error) return { error: 'database_request_failed' };
  return { supers: data ?? [] };
}

async function staffRole(request, supabase) {
  const loaded = await loadSettings(supabase);
  if (loaded.error) return { error: 'database_request_failed', status: 503 };
  const s = loaded.settings;
  if (!s.worker_hash && !s.super_hash) return { error: 'admin_not_configured', status: 503 };
  const ip = clientIp(request);
  if (throttled('admin_denied', ip)) {
    await audit('admin_rate_limited', { ip });
    return { error: 'too_many_attempts', status: 429, headers: { 'retry-after': String(RATE_WINDOW_MS / 1000) } };
  }
  const supplied = text(request.headers.get('x-admin-passcode'), PASSCODE_MAX);
  const reject = async (reason) => {
    hit('admin_denied', ip);
    await audit('admin_denied', { ip, reason });
    return { error: 'admin_unauthorized', status: 401 };
  };
  if (!supplied) return reject('missing');
  // 由 highest 往下比：同一個字串若同時是兩組密碼，較高的那一組作數。
  // 老格式（sha256）在此順手升級成 pbkdf2 存法。
  const order = [['super', 'super_hash'], ['staff', 'worker_hash']];
  let passwordTier = '';
  for (const [tier, key] of order) {
    const stored = String(s[key] ?? '');
    if (!stored) continue;
    if (await matchPasscode(supplied, String(s[TIER_SALT[tier]] ?? ''), stored)) {
      passwordTier = tier;
      if (!stored.startsWith('pbkdf2$')) {
        const upgraded = await savePasscodeFor(tier, supabase, supplied);
        await audit(upgraded ? `${tier}_passcode_upgrade_failed` : `${tier}_passcode_stretched`, { ip });
      }
      break;
    }
  }
  if (!passwordTier) return reject('wrong');

  const found = await findSupers(supabase);
  if (found.error) return { error: found.error, status: 503 };
  // 「這一級啟動了沒有」同時看兩件：名單上有這一級的人，而且這一組密碼真的存在。
  // 2026-11-26 搬到新主機撞到的死局：名單照搬（有兩位 super）、密碼基於隱私刻意不搬，
  // 結果誰也進不了最高管理員，第一次指派又被「已經指派過了」擋死。少了密碼就當還沒啟動，
  // 共用的同工密碼照舊能用——這個出口本來就是留給「指派做到一半斷線」那種狀況的。
  const claimed = found.supers.length > 0 && Boolean(s.super_hash);
  const identity = suppliedIdentity(request);
  // 還沒指派最高管理員之前，後台跟昨天完全一樣：只用密碼分層，不認名字。
  // 這一條是刻意留的出口——萬一指派做到一半斷線，教會不會被鎖在自己的後台外面。
  if (!claimed) return { ip, tier: passwordTier, actor: null, claimed: false };
  if (!identity) return refused(ip, 'identity_required', '後台進入沒報名字');
  const who = await supabase.from('members')
    .select('id,name,role,active,pending,category').eq('name', identity).maybeSingle();
  if (who.error) return { error: 'database_request_failed', status: 503 };
  if (!who.data) return refused(ip, 'identity_not_found', '名單裡沒有這個名字');
  const actor = who.data;
  if (!actor.active) return refused(ip, 'member_deactivated', '這個帳號已停用');
  if (actor.pending) return refused(ip, 'pending_approval', '這個帳號還沒確認');
  // 第二個身分（最高管理員在「人員與權限」那一張表勾的）跟主職務一起算：
  // 兩個身分取較高的那一層當天花板，但天花板照舊被「這一次用哪組密碼」壓住。
  // 所以「主職務＝同工、第二身分＝打卡同工」這個人，用同工密碼進來算同工，
  // 天花板不會因為多掛一個身分而抬高。
  const grants = parseGrants(s.perm_grants);
  const grant = grants[actor.id] ?? null;
  const role2 = grant && grant.role2 && grant.role2 !== actor.role ? grant.role2 : '';
  const identities = [actor.role, role2].filter((value) => ROLE_VALUES.includes(value));
  if (!identities.length) return refused(ip, 'role_unassigned', '這個會友沒有角色');
  let cap = identities[0];
  for (const value of identities) {
    if (TIER_RANK[ROLE_TIER[value]] > TIER_RANK[ROLE_TIER[cap]]) cap = value;
  }
  const capTier = ROLE_TIER[cap];
  // 最高管理員那一組密碼只認名單上掛著這個職務的名字。2026-11-26 他點名要的就是這件事：
  // 「不是允許的人打了這組密碼」要當場顯示錯誤，不能默默讓他以較低身分進來——那樣別人會
  // 以為自己已經是最上層，也會跟著蓋掉「這一級只靠密碼」這個前提。同工那一組照舊取較低層
  // （最高管理員用同工密碼進來只看得到他那一級），這一刀只砍在最上面。
  if (passwordTier === 'super' && capTier !== 'super') {
    return refused(ip, 'super_role_mismatch', '最高管理員密碼配了沒有這個職務的名字');
  }
  const tier = TIER_RANK[capTier] < TIER_RANK[passwordTier] ? capTier : passwordTier;
  // 2026-11-27 起沒有「一項都沒指定」這種狀態了：沒勾過就是套這一級的預設
  // （見 ROLE_DEFAULT_CAPS），勾過就整個取代。兩條路算出來的 route 清單管用的是同一道牆，
  // 同一道牆（grant_scope_required），所以 requireStaff 只剩一道牆要守。
  // 勾過就整個取代；只掛第二身分卻一項沒勾（grant.caps 是空的）跟「沒特別指定」同一回事，
  // 回到這一級的預設，否則這個人會拿到一份空清單，連自己那一頁都開不了。
  const caps = (grant && grant.caps) ? grant.caps : ROLE_DEFAULT_CAPS[cap] ?? null;
  return {
    ip, tier, actor, claimed: true,
    // 留底用那個「實際生效的身分」：只有第二身分的人也要記成同工，
    // 才會出現在他該出現的那一頁（人員動態），不會掉進操作紀錄。
    role: actor.role || role2,
    role2,
    caps,
    // 「這份清單是最高管理員特別勾的」還是「這一級的預設」——畫面用它決定要不要寫「照預設」。
    fromGrant: Boolean(grant && grant.caps),
    allowed: caps === null ? null : allowedByCaps(caps),
  };
}

// 密碼對、身分也對，但那一個名字做不到這件事。這一類不計入鎖IP的次數：
// 它不是猜密碼，是同一個人手滑選了不該按的按鈕。
async function refused(ip, error, note) {
  await audit('staff_refused', { ip, error, note });
  return { error, status: 403 };
}

async function savePasscodeFor(tier, supabase, passcode) {
  return tier === 'super' ? saveSuperPasscode(supabase, passcode) : saveWorkerPasscode(supabase, passcode);
}

// The whole surface a 打卡同工 may reach is now the `checkin` row of CAPABILITIES
// (admin/week + admin/checkin) — see ROLE_DEFAULT_CAPS. 幫會友註冊（admin/register）
// 不在任何同工的能力裡：那是一筆一筆建帳號，使用者要求的是同工不得管理帳號。

// 只有最高管理員碰得到的 route：任命與撤銷角色、自己的密碼與身分、操作紀錄。
// 同工那一組密碼就算配上一個有職務的名字也到不了這裡（見上面取較低一層）。
// admin/super-bootstrap 不在這裡——它是「制度還沒啟動時」的第一次指派，那時候
// 世上還沒有 super 密碼可認，所以由目前共用的同工密碼執行（見該條 route）。
// 這兩個集合也是測試檔的清單來源（dev/check.mjs 直接 import），
// 新增一條敏感 route 卻忘了列進來，測試就會當場指出來。
export const SUPER_ONLY_ACTIONS = new Set([
  'admin/roles', 'admin/role-grant', 'admin/role-revoke', 'admin/perms-save',
  'admin/logs', 'admin/activity',
  'admin/super-add', 'admin/super-remove', 'admin/super-transfer', 'admin/super-password',
  'admin/pass-window',
]);

// admin/worker-passcode 故意不在上面這一排。最高管理員那一組還沒設好之前，同工共用的這一組
// 就是唯一的鑰匙；把它鎖住會變成「想換密碼卻只有已經進不去的那一級能換」的死局。
// 啟動之後它照樣只有最高管理員動得了——這一條不在任何能力的 route 清單裡，
// 擋它的是 grant_scope_required 那道牆，加上它列在 CONFIRM_ACTIONS 要再打一次自己的密碼。

// 「人員動態」那一頁要看的動作：不是最高管理員的人、而且會改到東西的那幾件。
// 只有 `tier !== 'super'` 的人做了才寫進 admin_logs（最高管理員本人要看的別人，不是自己），
// 所以這幾個值不會出現在「操作紀錄」那一頁的篩選裡，兩頁各管各的、不會互相淹掉。
// 讀取類的（開名單、看本場來了誰）不在這裡：那些每次換頁就一筆，記錄會淹掉，也不是「做了什麼」。
// 2026-11-01 多了下面那幾組（活動、代禱、輪播、確認新會友、匯出檔案）：從這一天起
// 最高管理員可以只對某一位同工開放那幾個頁面；既然他做得到，改到東西就要一起留底，
// 否則這一頁會漏掉他做得到的那幾件。
export const ACTIVITY_ACTIONS = new Set([
  'checkin_marked', 'notice_created', 'notice_updated', 'notice_deleted',
  'push_sent', 'vote_created', 'vote_closed', 'vote_held', 'vote_updated', 'vote_released', 'vote_deleted',
  'event_created', 'event_updated', 'event_deleted',
  'prayer_created', 'prayer_updated', 'prayer_published', 'prayer_deleted',
  'slide_uploaded', 'slide_updated', 'slide_sorted', 'slide_deleted',
  'member_approved', 'data_exported',
]);

// 2026-11-27 這一排整個拿掉。原本它是「一般管理員這一級預設能做哪幾條 route」的白名單，
// 現在同一份內容改由 ROLE_DEFAULT_CAPS（同工＝只看名單、打卡同工＝只能打卡）經 CAPABILITIES
// 換算出來，一律走下面那道 grant_scope_required。理由是他這一次講得很清楚：
// 「所有同工為一個密碼，最高管理員為一個密碼」——同一級不該有兩套不同的算法。
// 牆的另一邊（谁也勾不到的那一排）：人員與權限、操作紀錄、人員動態、教會設定、兩組密碼、
// 推播裝置清單與金鑰重設、會友帳號異動與刪除、讀經計畫這一整排——只有最高管理員本人。

// 需要當場再打一次自己那一組密碼的操作。2026-11-27 他說「每一次進行更改，不要一直叫我
// 重新打一次密碼」，所以這一排從 17 條縮成三類最危險的：改／設密碼、最高管理員加退與移交、
// 刪除會友帳號。其餘（任命職務、勾權限、停用帳號、改讀經計畫、看會友密碼）按了就做，
// 每一筆都照舊寫進「操作紀錄」或「人員動態」。
export const CONFIRM_ACTIONS = new Set([
  // 一、密碼：這三條動到的是「誰能用哪組密碼進門」本身。
  'admin/worker-passcode', 'admin/super-password', 'admin/super-bootstrap',
  // 二、最高管理員這一級的人：加一位、退一位、換人。
  'admin/super-add', 'admin/super-remove', 'admin/super-transfer',
  // 三、刪除會友帳號：按下去資料就回不來。
  'admin/member-delete',
]);

async function requireConfirm(supabase, action, body, tier) {
  if (!CONFIRM_ACTIONS.has(action)) return null;
  const code = text(body?.confirm, PASSCODE_MAX, PASSCODE_MIN);
  if (!code) return { error: 'confirm_required', status: 403 };
  const loaded = await loadSettings(supabase);
  if (loaded.error) return { error: loaded.error, status: 503 };
  const stored = String(loaded.settings[TIER_HASH[tier]] ?? '');
  if (!stored) return { error: 'confirm_required', status: 403 };
  if (!await matchPasscode(code, String(loaded.settings[TIER_SALT[tier]] ?? ''), stored)) {
    return { error: 'confirm_failed', status: 403 };
  }
  return null;
}

// Returns `{ denied }` (a Response) when the caller may not proceed, and
// `{ ip, tier, actor }` otherwise. Who may do what is decided here, once, on every
// staff request — including the one that opens the URL directly.
async function requireStaff(request, supabase, action) {
  const staff = await staffRole(request, supabase);
  if (staff.error) return { denied: fail(staff.error, staff.status, staff.headers ?? {}) };
  if (SUPER_ONLY_ACTIONS.has(action) && staff.tier !== 'super') {
    await audit('super_refused', { ip: staff.ip, action, tier: staff.tier });
    return { denied: fail('super_role_required', 403) };
  }
  const ok = () => ({
    ip: staff.ip, tier: staff.tier, actor: staff.actor, claimed: staff.claimed,
    role: staff.role ?? null, role2: staff.role2 ?? '', caps: staff.caps ?? null,
    granted: Boolean(staff.fromGrant),
  });
  if (staff.tier === 'super') return ok();
  // 制度還沒啟動（還沒有最高管理員，或那一組密碼還不存在）：這一層先整個放行，
  // 否則連「第一次指派最高管理員」與設定密碼都沒有人做得到。
  if (!staff.claimed) return ok();
  // 啟動之後，同工能叫哪幾條後台路徑只由一張清單決定：他被勾過的（或這一級的預設）
  // 對應到的 route。這份名單是伺服器從資料庫讀回來自己算的，瀏覽器改不了，
  // 也跟按鈕藏沒藏無關——從網址直接打進來一樣擋在門外。
  if (!staff.allowed || !staff.allowed.has(action)) {
    await audit('grant_refused', { ip: staff.ip, action, role: staff.role ?? null });
    return { denied: fail('grant_scope_required', 403) };
  }
  return ok();
}

// 操作紀錄：權限變更與帳號停用都要留一筆，而且寫在資料庫而不是只在 console。
// 寫入失敗一律吞掉（記進 audit），因為正式資料庫若還沒建這張表，
// 絕不能讓一個紀錄寫不進去就把教會的正常操作一起擋下來。
async function logAction(supabase, staff, action, target = {}, detail = '') {
  try {
    const { error } = await supabase.from('admin_logs').insert({
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      actor_id: staff.actor?.id ?? null,
      actor_name: staff.actor?.name ?? (staff.claimed ? '' : '（尚未指派，共用密碼進入）'),
      actor_role: staff.role ?? 'shared',
      action,
      target_id: target.id ?? null,
      target_name: target.name ?? null,
      detail: String(detail).slice(0, 200),
    });
    if (error) await audit('admin_log_failed', { action, error: String(error.message ?? error) });
  } catch {
    await audit('admin_log_failed', { action });
  }
}

// 日常動作的留底：同一張 admin_logs 表，但只記「不是最高管理員」的人做了什麼。
// 最高管理員本人那幾筆不寫——這一頁要給他自己看別人今天動了什麼，不是他自己的流水帳。
// 制度還沒啟動（還沒有任何最高管理員）時也不寫：那時候沒有人看得到這一頁，
// 寫了只會讓「操作紀錄」混進一排沒有中文標題的日常動作。
// 寫入失敗一樣只降級成 audit，絕不能因為一筆紀錄寫不進去就把教會的打卡或公告擋下來。
async function logActivity(supabase, staff, action, target = {}, detail = '') {
  if (!ACTIVITY_ACTIONS.has(action)) throw Error('activity_action_unknown');
  if (!staff || !staff.claimed || staff.tier === 'super') return;
  await logAction(supabase, staff, action, target, detail);
}

// 角色只能給「本人還在名單上、已確認、帳號還活著」的會友；這一條把三個條件一次查完，
// 每條改角色的 route 都先過它，就不會有一個停用的帳號還掛著管理員。
const LOG_ROWS_MAX = 200;

async function memberForRole(supabase, id) {
  const { data, error } = await supabase.from('members')
    .select('id,name,role,active,pending').eq('id', id).maybeSingle();
  if (error) return { error: 'database_request_failed', status: 503 };
  if (!data) return { error: 'member_not_found', status: 404 };
  if (!data.active) return { error: 'member_deactivated', status: 409 };
  if (data.pending) return { error: 'pending_approval', status: 409 };
  return { member: data };
}

// 三組密碼彼此必須是三組不同的字串：新密碼若跟指定的那幾組現有密碼相同就拒收，
// 否則「分層」會被同一組密碼悄悄抹掉（原本的 admin/worker 互不重複就是這條規矩）。
async function matchesSomeTier(passcode, settings, tiers) {
  for (const tier of tiers) {
    const stored = String(settings[TIER_HASH[tier]] ?? '');
    if (!stored) continue;
    if (await matchPasscode(passcode, String(settings[TIER_SALT[tier]] ?? ''), stored)) return tier;
  }
  return '';
}

// Reports and exports cover confirmed people only; the roster is the one view
// that has to show the waiting ones so a staff member can tap 確認.
async function listMembers(supabase, includeInactive, includePending = false) {
  let query = supabase.from('members')
    .select('id,name,created_at,active,guardian_id,pending,category,gender,baptized');
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query.order('created_at', { ascending: true });
  if (error) return { error: 'database_request_failed' };
  const rows = (data ?? []).filter((row) => includePending || !row.pending);
  return { members: rows };
}

async function listChildren(supabase, guardianId) {
  const { data, error } = await supabase.from('members')
    .select('id,name,created_at,active,pending,category').eq('guardian_id', guardianId)
    .order('created_at', { ascending: true });
  if (error) return { error: 'database_request_failed' };
  return { children: (data ?? []).filter((row) => row.active && !row.pending) };
}

// 人離開教會之後，屬於他的個人紀錄要跟著走：代禱、開過的公告、推播訂閱留著只是多一個
// 查不到名字的人，推播更不該繼續送到已經離開的那支手機。
// 但投票與讀經進度刻意留下來——後台那兩張表把已經刪掉的人列成「（已移除的會友）」，
// 那一票和那些天是教會已經算過的數字，不能因為人走了就從統計裡消失。
// 後台「刪掉這位會友」和會友自己在個人頁按「刪除帳號」都走這一個，兩邊才不會清得不一樣。
const MEMBER_ROWS = ['checkins', 'prayers', 'notification_reads', 'push_devices'];

async function purgeMemberRows(supabase, memberIds) {
  const removed = {};
  for (const table of MEMBER_ROWS) {
    let count = 0;
    for (const id of memberIds) {
      const { data, error } = await supabase.from(table).delete().eq('member_id', id).select('id');
      if (error) return { error: 'database_write_failed' };
      count += (data ?? []).length;
    }
    removed[table] = count;
  }
  return { removed };
}

// Who may cast a ballot: a confirmed 青年 or 大人. A child record is the
// guardian's phone, not a voter, and somebody still waiting for 同工確認 has
// not been accepted by the church yet.
async function loadVoter(supabase, memberId) {
  const { data, error } = await supabase.from('members')
    .select('id,name,active,pending,guardian_id,category').eq('id', memberId).maybeSingle();
  if (error) return { error: 'database_request_failed', status: 503 };
  if (!data || !data.active) return { error: 'member_not_found', status: 404 };
  if (data.pending) return { error: 'pending_approval', status: 403 };
  if (data.guardian_id || !VOTE_CATEGORIES.includes(data.category)) return { error: 'vote_not_allowed', status: 403 };
  return { member: data };
}

// `options` is a jsonb array, so a damaged row reads as no options rather than
// throwing inside the request.
const voteOptions = (vote) => (Array.isArray(vote.options) ? vote.options : []);

// 改版前建的投票這欄是 NULL，所以沒有介紹的題目讀起來是空字串，畫面就不多一行。
const voteNote = (vote) => (typeof vote.description === 'string' ? vote.description : '');

// 「可以複選」也是可空白欄位：只有真的勾了複選才是 true，舊投票（NULL）一律當單選，
// 行為跟改版前完全一樣。
const voteMultiple = (vote) => vote.multiple === true;

async function loadVote(supabase, voteId) {
  const { data, error } = await supabase.from('votes')
    .select('id,title,options,inputs,multiple,description,opens_at,closes_at,closed,held,created_at').eq('id', voteId).maybeSingle();
  if (error) return { error: 'database_request_failed', status: 503 };
  if (!data) return { error: 'vote_not_found', status: 404 };
  return { vote: data };
}

// 三份匯出（出席紀錄、打卡率、投票結果）共用同一個欄位寫法：每一格都包起來，而且
// 以 = + - @ 或 Tab／CR 開頭的字串在試算表會被當成公式執行——姓名是會友註冊時自己打的，
// 「-100」那種名字或「=HYPERLINK(...)」真的進得來。前面的單引號是中性化，不是資料本身。
const csvCell = (value) => {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

// 計票只有一份算法：後台「投票」那一頁和「下載 CSV」都走這裡，才不會出現螢幕上 12 票、
// 下載下來 13 列這種對不上的結果。roster 要把停用與還沒確認的人都放進來，因為投完才被打
// 下來的會友，他那一張票照舊要列得出來（現行行為）。
async function buildVoteItems(supabase, votes, roster, stamp) {
  const names = new Map(roster.map((m) => [m.id, m.name]));
  const eligible = roster.filter((m) => m.active && !m.pending && !m.guardian_id
    && VOTE_CATEGORIES.includes(m.category));
  const byVote = new Map();
  if (votes.length) {
    const read = await supabase.from('ballots')
      .select('vote_id,member_id,choice,entry,cast_at')
      .in('vote_id', votes.map((vote) => vote.id)).limit(VOTE_BALLOT_MAX);
    if (read.error) return { error: 'database_request_failed', status: 503 };
    for (const row of read.data ?? []) {
      const list = byVote.get(row.vote_id) ?? [];
      list.push(row);
      byVote.set(row.vote_id, list);
    }
  }
  const percent = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
  const items = votes.map((vote) => {
    const options = voteOptions(vote);
    const inputs = voteInputs(vote, options);
    const rows = byVote.get(vote.id) ?? [];
    // 複選的題目下一個人可以有好幾列，所以「已投」與投票率一律按人算，不按列數。
    // 單選（含所有舊投票）一個人就一列，這個數字跟以前的 rows.length 完全一樣。
    const voters = new Set(rows.map((row) => row.member_id)).size;
    const counts = options.map((_, index) => rows.filter((row) => row.choice === index).length);
    // 「大人（幾位）」這一項除了幾票，還要把大家填的數字加起來；只有填數字的
    // 選項有總和，其他選項是 null，前端就不多顯示一行。
    const sums = inputs.map((spec, index) => (spec.kind === 'number'
      ? rows.filter((row) => row.choice === index)
        .reduce((total, row) => total + (Number(row.entry) || 0), 0)
      : null));
    return {
      id: vote.id,
      title: vote.title,
      description: voteNote(vote),
      options,
      inputs,
      multiple: voteMultiple(vote),
      opensAt: vote.opens_at,
      closesAt: vote.closes_at,
      createdAt: vote.created_at,
      closed: Boolean(vote.closed),
      // 收回中：後台靠這一欄決定要不要把編輯表單攤開、並鎖住不能動的那幾項。
      held: vote.held === true,
      state: voteState(vote, stamp),
      total: voters,
      eligible: eligible.length,
      turnout: percent(voters, eligible.length),
      counts,
      sums,
      // 複選時每一項各佔「投票的人」多少，加總可以超過 100%；單選跟以前一樣。
      percentages: counts.map((count) => percent(count, voters)),
      voted: rows.slice().sort((a, b) => (a.cast_at < b.cast_at ? -1 : a.cast_at > b.cast_at ? 1 : 0))
        .map((row) => ({
          name: names.get(row.member_id) ?? '（已移除的會友）',
          choice: row.choice,
          label: options[row.choice] ?? null,
          entry: row.entry ?? null,
          castAt: row.cast_at,
        })),
    };
  });
  return { items };
}

// The live column is `distance_m integer NOT NULL` and the deployed DDL cannot
// drop that constraint, so a staff back-fill with no GPS is stored as -1:
// "nobody measured a distance". Every reader turns it back into null.
const NO_DISTANCE = -1;

async function insertCheckin(supabase, member, serviceDate) {
  const rowId = await sha256Uuid(`${member.id}|${serviceDate}`);
  const inserted = await supabase.from('checkins').insert({
    id: rowId,
    member_id: member.id,
    member_name: member.name,
    service_date: serviceDate,
    checked_in_at: new Date().toISOString(),
    distance_m: member.distanceM ?? NO_DISTANCE,
  }).select('id,checked_in_at,service_date').single();
  if (inserted.error) {
    // A duplicate primary key means this member already checked in this week.
    const current = await supabase.from('checkins')
      .select('id,checked_in_at,service_date').eq('id', rowId).maybeSingle();
    if (current.error) return { error: 'database_request_failed' };
    if (current.data) {
      return { already: true, checkedInAt: current.data.checked_in_at };
    }
    return { error: 'database_write_failed' };
  }
  if (!inserted.data) return { error: 'database_write_failed' };
  return { already: false, checkedInAt: inserted.data.checked_in_at };
}

// Window plus geofence, shared by member check-in and staff back-filling. The
// weekday of today decides which gathering is being checked in to.
async function verifyPresence(body, supabase) {
  const reject = (code, status = 400) => ({ fail: code, status });
  const lat = number(body.latitude, -90, 90);
  const lng = number(body.longitude, -180, 180);
  const accuracy = number(body.accuracy, 1, 2000);
  if (lat === null || lng === null) return reject('invalid_location');
  if (accuracy === null) return reject('invalid_accuracy');
  // 0,0 is what a stubbed geolocation API reports; no member is in the ocean
  // off the Gulf of Guinea, and accepting it invites scripted check-ins.
  if (lat === 0 && lng === 0) return reject('invalid_location');

  const loaded = await loadSettings(supabase);
  if (loaded.error) return reject(loaded.error, 503);
  const s = loaded.settings;
  const now = zonedNow(s.timezone);
  const service = SERVICES.find((item) => item.weekday === now.weekday);
  if (!service) return reject('not_service_day');
  const w = windowOf(s, service);
  if (now.minuteOfDay < w.open) return reject('too_early');
  if (now.minuteOfDay > w.close) return reject('window_closed');
  if (accuracy > s.max_accuracy_m) return reject('location_too_imprecise');
  const distance = haversineM(round6(lat), round6(lng), s.latitude, s.longitude);
  if (distance > s.radius_m) return reject('outside_church');
  return { distance, serviceDate: nearestServiceDate(service.weekday, now.date), serviceKind: service.key };
}

// Every meeting of one kind a member could have attended inside a period,
// divided into the ones they did. Shared by the back-office tab and its CSV.
// Only 主日敬拜 has a rate: for 禱告會 the church just counts who came.
async function rateTable(supabase, periodRaw, kindRaw) {
  const service = SERVICE_BY_KEY.get(text(kindRaw, 12)) ?? SERVICES[0];
  if (service.key !== 'sunday') return { error: 'rate_sunday_only', status: 400 };
  const period = text(periodRaw, 7);
  let from;
  let to;
  if (MONTH.test(period ?? '')) {
    from = `${period}-01`;
    const [y, m] = period.split('-').map(Number);
    to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  } else if (/^\d{4}$/.test(period ?? '')) {
    from = `${period}-01-01`;
    to = `${period}-12-31`;
  } else {
    return { error: 'invalid_period', status: 400 };
  }

  const loaded = await loadSettings(supabase);
  if (loaded.error) return { error: loaded.error, status: 503 };
  const today = zonedNow(loaded.settings.timezone).date;
  // A rate for this month must not be judged on meetings that have not happened.
  if (from > today) return { error: 'period_not_started', status: 400 };
  if (to > today) to = today;

  const members = await listMembers(supabase, false);
  if (members.error) return { error: members.error, status: 503 };
  const days = serviceDaysIn(from, to, service);
  if (!days.length) return { error: 'period_has_no_service_day', status: 400 };

  const { data, error } = await supabase.from('checkins')
    .select('member_id,service_date').gte('service_date', from).lte('service_date', to);
  if (error) return { error: 'database_request_failed', status: 503 };
  const attended = new Set((data ?? []).map((row) => `${row.member_id}|${row.service_date}`));

  const rows = members.members.map((member) => {
    const first = firstCountableService(member.created_at, service);
    const own = first ? days.filter((day) => day >= first) : days;
    const count = own.filter((day) => attended.has(`${member.id}|${day}`)).length;
    return {
      memberId: member.id,
      name: member.name,
      category: member.category ?? null,
      eligible: own.length,
      attended: count,
      rate: own.length ? Math.round((count / own.length) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name, 'zh-Hant'));

  const keys = [...CATEGORIES, 'unset'];
  const headcount = Object.fromEntries(keys.map((key) => [key, 0]));
  const possible = Object.fromEntries(keys.map((key) => [key, 0]));
  const present = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows) {
    const key = CATEGORIES.includes(row.category) ? row.category : 'unset';
    headcount[key] += 1;
    possible[key] += row.eligible;
    present[key] += row.attended;
  }
  const percent = (key) => (possible[key] ? Math.round((present[key] / possible[key]) * 1000) / 10 : 0);
  const totalPossible = keys.reduce((sum, key) => sum + possible[key], 0);
  const totalPresent = keys.reduce((sum, key) => sum + present[key], 0);

  return {
    period,
    from,
    to,
    days,
    serviceKind: service.key,
    serviceLabel: service.label,
    serviceShort: service.short,
    window: windowOf(loaded.settings, service),
    rows,
    headcount,
    groupRates: Object.fromEntries(keys.map((key) => [key, percent(key)])),
    overallRate: totalPossible ? Math.round((totalPresent / totalPossible) * 1000) / 10 : 0,
    totalMembers: rows.length,
    dayCount: days.length,
  };
}

// These tables contain public church content only, never roster data.
const SLIDE_COLUMNS = 'id,title,description,link_url,object_path,content_type,sort_order,created_at';
const NOTICE_COLUMNS = 'id,title,body,kind,author,pinned,important,event_date,ended,published,created_at,updated_at';
const EVENT_COLUMNS = 'id,title,body,starts_at,ends_at,location,signup,created_at,updated_at';
const NOTICE_KINDS = ['system', 'worker'];
const NOTICE_SOURCE_LABELS = { system: '系統', worker: '同工' };
const LINK_MAX = 300;
const NOTICE_LIST_MAX = 100;
const IMAGE_TYPES = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_READ_TIMEOUT_MS = 15000;
const CONTENT_WRITES = new Set([
  'admin/slide-upload', 'admin/slide-edit', 'admin/slide-sort', 'admin/slide-delete',
  'admin/notice-save', 'admin/notice-delete', 'admin/event-save', 'admin/event-delete',
]);

const contentId = (value) => typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null;
// The stored path is always server-generated (slides/<uuid>.<ext>), so the back
// office list can name the file without ever sending its bytes to the page.
const slideFileName = (row) => {
  const name = String(row.object_path ?? '').split('/').pop() ?? '';
  return /^[\w.-]{1,80}$/.test(name) ? name : String(row.id);
};
// A member's home page gets the image URL stamped with this device's member id,
// so the browser can ask for the bytes without ever holding a secret. The back
// office list shows only the file name.
const mapSlide = (row, memberId = null) => ({
  id: row.id, title: row.title, description: row.description ?? '', linkUrl: row.link_url ?? '',
  sortOrder: row.sort_order, fileName: slideFileName(row),
  imageUrl: `/functions/v1/app?action=slide-image&id=${row.id}${memberId ? `&memberId=${memberId}` : ''}`,
});
const mapNotice = (row) => {
  const kind = NOTICE_KINDS.includes(row.kind) ? row.kind : 'worker';
  return {
    id: row.id, title: row.title, body: row.body, kind,
    author: row.author ?? '', pinned: Boolean(row.pinned), important: Boolean(row.important),
    eventDate: row.event_date ?? '', ended: Boolean(row.ended), published: Boolean(row.published),
    createdAt: row.created_at, updatedAt: row.updated_at, source: NOTICE_SOURCE_LABELS[kind],
  };
};
const mapEvent = (row) => ({
  id: row.id, title: row.title, body: row.body ?? '',
  startsAt: row.starts_at, endsAt: row.ends_at, location: row.location ?? '',
  signup: row.signup ?? '', createdAt: row.created_at, updatedAt: row.updated_at,
});

// Newest first, with 置頂 held above everything else. The platform takes one
// order key, so the pin is applied here rather than in the query.
const sortNotices = (rows) => rows.slice().sort((a, b) => (a.pinned === b.pinned
  ? (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
  : (a.pinned ? -1 : 1)));

function contentSortOrder(value) {
  // Query parameters are strings; JSON edits must supply a real integer.
  return Number.isInteger(value) && value >= 0 && value <= 999 ? value : null;
}

function cleanEventStamp(value) {
  const stamp = cleanStamp(value);
  if (!stamp) return null;
  const [y, m, d] = stamp.slice(0, 10).split('-').map(Number);
  if (y < 2000 || y > 2999) return null;
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === stamp.slice(0, 10) ? stamp : null;
}

// A slide's link is opened by a member's own browser, so it is parsed rather than
// pattern-matched: anything that is not a plain web address (javascript:, data:)
// is refused outright instead of being partly rewritten.
function cleanLink(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > LINK_MAX) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  return parsed.toString();
}

// Absent keeps whatever the row already says, so a partial edit cannot quietly
// un-pin or un-publish a notice.
function cleanFlag(value, fallback) {
  if (value === undefined) return fallback;
  return typeof value === 'boolean' ? value : null;
}

function cleanNoticeDate(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!DATE.test(trimmed)) return null;
  const [y, m, d] = trimmed.split('-').map(Number);
  if (y < 2000 || y > 2999) return null;
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === trimmed ? trimmed : null;
}

function eventMonth(month) {
  if (typeof month !== 'string' || !MONTH.test(month)) return null;
  const [y, m] = month.split('-').map(Number);
  if (y < 2000 || y > 2999) return null;
  return {
    from: `${month}-01 00:00`,
    to: `${new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)} 23:59`,
  };
}

function validSlideObject(row) {
  const id = contentId(row.id);
  const extension = IMAGE_TYPES.get(row.content_type);
  // The exact server-generated path also binds an image to its metadata ID.
  return Boolean(id && extension && row.object_path === `slides/${id}.${extension}`);
}

async function listSlides(supabase, memberId = null) {
  const { data, error } = await supabase.from('home_slides').select(SLIDE_COLUMNS)
    .order('sort_order', { ascending: true });
  if (error) throw Error('database_request_failed');
  // The platform supports one order key; apply the timestamp tie-break in JS.
  return (data ?? []).slice().sort((a, b) => a.sort_order - b.sort_order
    || Date.parse(a.created_at) - Date.parse(b.created_at)).map((row) => mapSlide(row, memberId));
}

async function listNotices(supabase, publishedOnly) {
  let query = supabase.from('notices').select(NOTICE_COLUMNS)
    .order('created_at', { ascending: false }).limit(NOTICE_LIST_MAX);
  if (publishedOnly) query = query.eq('published', true);
  const { data, error } = await query;
  if (error) throw Error('database_request_failed');
  return sortNotices((data ?? []).map(mapNotice));
}

async function listEvents(supabase, from, to, limit) {
  const { data, error } = await supabase.from('church_events').select(EVENT_COLUMNS)
    .gte('ends_at', from).lte('starts_at', to).order('starts_at', { ascending: true }).limit(limit);
  if (error) throw Error('database_request_failed');
  return (data ?? []).map(mapEvent);
}

// Notification keys are minted by whoever composes the list — a stored notice,
// a service reminder, an open vote — so the read log keeps the opaque string
// rather than pretending to own it. The shape is bounded here because the same
// table is written from a browser.
const NOTICE_KEY = /^[\w:.\-]{1,120}$/;
const READ_KEYS_MAX = 500;
// Bounded by the 4 KB JSON body ceiling, not by the size of the church.
const READ_BATCH_MAX = 40;

const readRowId = (memberId, key) => sha256Uuid(`${memberId}|${key}`);

async function listReadKeys(supabase, memberId) {
  const { data, error } = await supabase.from('notification_reads').select('notice_key')
    .eq('member_id', memberId).limit(READ_KEYS_MAX);
  if (error) throw Error('database_request_failed');
  return (data ?? []).map((row) => row.notice_key);
}

// ------------------------------------------------------------------- web push
// 「問過沒有」與「收得到嗎」是兩件事，這裡就分成兩欄：asked_at 記錄這台裝置曾經
// 答過，subscribed 只有在瀏覽器真的交出 endpoint、而且這一筆真的寫進資料庫之後
// 才成立。換手機時 device_key 是新的，所以詢問與權限都從那台裝置重新判斷，不會
// 沿用舊手機的「已經同意了」。
//
// endpoint 是推播服務發的一次性位址：拿到它的人就能叫那台手機跳出通知。所以它只
// 存在這張表與 Function 裡，後台清單不列它，任何回應也不回傳它。
const PUSH_PERMISSIONS = ['default', 'granted', 'denied'];
const PUSH_DEVICE_KEY = /^[A-Za-z0-9_-]{16,80}$/;
const PUSH_ENDPOINT_MAX = 2048;
// 只認這幾家推播服務自己的網域。少了這張表，瀏覽器填什麼 endpoint 這支 Function
// 就會去 POST 什麼，等於自己開一條打進任何網址的路。
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'push.apple.com',
  'notify.windows.com',
];
const PUSH_ROSTER_MAX = 200;
const PUSH_BROADCAST_MAX = 400;
const PUSH_CONCURRENCY = 8;
const PUSH_SEND_TIMEOUT_MS = 6000;
// 一整輪投遞的截止時間。逾時就把剩下的記為沒送，不讓一個公告把函式的執行時間用光。
const PUSH_BATCH_DEADLINE_MS = 25000;
const PUSH_ASSERTION_TTL = 240;
// 只有擋在「認不出你」這一關的狀態碼才值得換一種金鑰寫法重打；其他的（例如 500）重打
// 也不會不一樣，反而多一倍請求。
const PUSH_AUTH_RETRY_STATUS = new Set([400, 401, 403]);

const pushRowId = (memberId, deviceKey) => sha256Uuid(`push|${memberId}|${deviceKey}`);

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function unBase64Url(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

// null 是「這個 endpoint 不收」，包括非 https、附帳密、附 port、IP 寫法、不在白名單。
function cleanPushEndpoint(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > PUSH_ENDPOINT_MAX) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (parsed.pathname === '/' || /[\s[\]%\\]/.test(parsed.href)) return null;
  if (parsed.port !== '' || !/^[A-Za-z0-9.-]{4,253}$/.test(parsed.hostname)) return null;
  const host = parsed.hostname.toLowerCase();
  if (!PUSH_HOSTS.some((name) => host === name || host.endsWith(`.${name}`))) return null;
  return trimmed;
}

// 推播的憑證是「自己簽發」的一組 P-256 鑰匙，不需要向任何第三方註冊，所以第一次
// 有人要訂閱時由伺服器產生、存進同一張 settings 表。公開那半給手機，私半只留在
// 這裡簽 JWT。兩欄都要有值才算有金鑰，所以先寫私鑰、再寫公開鑰：中途失敗只會留下
// 一組用不到的私鑰，下一次叫用時會被整組換掉，不會出現簽不出斷言的半成品。
async function createVapid(supabase) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwkPublic = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const jwkPrivate = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const rawPublic = base64Url(publicPoint(unBase64Url(jwkPublic.x), unBase64Url(jwkPublic.y)));
  const rawPrivate = JSON.stringify({ crv: 'P-256', d: jwkPrivate.d, ext: true, kty: 'EC', x: jwkPublic.x, y: jwkPublic.y });
  if (await writeSetting(supabase, 'push_vapid_private', rawPrivate)) return { error: 'database_write_failed' };
  if (await writeSetting(supabase, 'push_vapid_public', rawPublic)) return { error: 'database_write_failed' };
  await audit('push_keys_created');
  // 兩個人同一次打開 App（或有人正在重設金鑰）時，兩組金鑰會前後寫進同一張表，最後
  // 留下的私鑰未必是自己這一組。讀回來核對一次，才不會手機領走的公開金鑰跟伺服器簽名
  // 用的私鑰不是同一組。
  const stored = await readSetting(supabase, 'push_vapid_private');
  const storedPublic = publicPointFromPrivate(stored);
  if (storedPublic && storedPublic !== rawPublic) {
    if (await writeSetting(supabase, 'push_vapid_public', storedPublic)) return { error: 'database_write_failed' };
    return { public: storedPublic, private: stored };
  }
  return { public: rawPublic, private: rawPrivate };
}

function publicPoint(x, y) {
  const point = new Uint8Array(65);
  point[0] = 4;
  point.set(x, 1);
  point.set(y, 33);
  return point;
}

// 私鑰那一欄本身就帶著公開的 x、y，所以公開金鑰隨時能重算出來：這是比對兩欄有沒有配成
// 同一組的依據，也是把它蓋回正確值的依據。對不上就回空字串。
function publicPointFromPrivate(value) {
  let jwk;
  try {
    jwk = JSON.parse(value);
  } catch {
    return '';
  }
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string') return '';
  let x;
  let y;
  try {
    x = unBase64Url(jwk.x);
    y = unBase64Url(jwk.y);
  } catch {
    return '';
  }
  if (x.length !== 32 || y.length !== 32) return '';
  return base64Url(publicPoint(x, y));
}

// 公開那半若不是私鑰對應的那一個（上面那種交叉寫入，或「重設推播金鑰」只寫進一半），
// 推播服務每次都驗不出簽名、一律拒收，記錄上會變成一整排「投遞失敗」，而手機那邊的訂閱
// 還在。所以這裡以簽名用的私鑰為準把公開那欄蓋回來：不重發金鑰，也就不會弄失效任何訂閱。
async function ensureVapid(supabase) {
  const loaded = await loadSettings(supabase);
  if (loaded.error) return { error: 'database_request_failed' };
  const publicKey = String(loaded.settings.push_vapid_public ?? '');
  const privateKey = String(loaded.settings.push_vapid_private ?? '');
  const derived = privateKey ? publicPointFromPrivate(privateKey) : '';
  if (!derived) return createVapid(supabase);
  if (derived === publicKey) return { public: publicKey, private: privateKey };
  if (await writeSetting(supabase, 'push_vapid_public', derived)) return { error: 'database_write_failed' };
  await audit('push_keys_repaired');
  return { public: derived, private: privateKey };
}

// VAPID 斷言：typ/alg ES256 的 JWT，aud 是推播服務的來源、sub 是教會自己的網址。
// WebCrypto 的 ECDSA 簽出來就是 JWS 要的 r‖s 64 位元組，不需要再轉換 DER。
async function vapidAssertion(privateKey, audience, subject) {
  const key = await crypto.subtle.importKey(
    'jwk', JSON.parse(privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const encode = (value) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const body = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({
    aud: audience, sub: subject, exp: Math.floor(Date.now() / 1000) + PUSH_ASSERTION_TTL,
  })}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body),
  );
  return `${body}.${base64Url(new Uint8Array(signature))}`;
}

// 手機要的是教會自己的公開網址（VAPID 的 sub）；正式站只有轉發來的表頭知道那個網域，
// Function 內部的 request.url 是內部主機名，拿它當 sub 推播服務會直接拒收。
function publicOrigin(request, url) {
  for (const value of [request.headers.get('x-forwarded-host'), request.headers.get('host'), url.host]) {
    const host = (value ?? '').split(',')[0].trim();
    if (host && !host.includes(':') && /^[A-Za-z0-9.-]{4,180}$/.test(host)) return `https://${host}`;
  }
  return url.origin;
}

const pushRecord = (row) => (row ? {
  permission: row.permission,
  subscribed: Boolean(row.subscribed && row.endpoint),
  askedAt: row.asked_at,
  lastResult: row.last_result ?? '',
  lastSentAt: row.last_sent_at ?? null,
} : null);

async function loadPushRow(supabase, rowId) {
  const { data, error } = await supabase.from('push_devices')
    .select('id,member_id,device_key,endpoint,permission,subscribed,asked_at,created_at,updated_at,last_sent_at,last_result')
    .eq('id', rowId).maybeSingle();
  if (error) return { error: 'database_request_failed' };
  return { row: data ?? null };
}

// 一個訂閱對應一台裝置。回來的只有狀態，endpoint 本身不出口。
async function writePushRow({ supabase, rowId, memberId, deviceKey, permission, endpoint, note }) {
  const at = new Date().toISOString();
  const existing = await loadPushRow(supabase, rowId);
  if (existing.error) return existing;
  const values = {
    id: rowId,
    member_id: memberId,
    device_key: deviceKey,
    endpoint,
    permission,
    // 只有真的拿到 endpoint、而且手機那一邊確實允許，才算訂閱完成。
    subscribed: Boolean(endpoint) && permission === 'granted',
    asked_at: existing.row?.asked_at ?? at,
    created_at: existing.row?.created_at ?? at,
    updated_at: at,
    last_result: note ?? existing.row?.last_result ?? '',
    last_sent_at: existing.row?.last_sent_at ?? null,
  };
  const { error } = await supabase.from('push_devices').upsert(values, { onConflict: 'id' });
  if (error) return { error: 'database_write_failed' };
  return { row: values };
}

const PUSH_COLUMNS = 'id,endpoint,member_id,device_key,permission,subscribed,last_sent_at,last_result';
// 後台那一頁要看的是「誰開了、誰還沒」，不是 endpoint 本身，所以這組欄位刻意不含它。
const PUSH_ROSTER_COLUMNS = 'member_id,device_key,permission,subscribed,asked_at,updated_at,last_sent_at,last_result';

// 投遞只從「已訂閱」那幾台裡挑，而且白名單再過一次：資料庫裡存過的值不當作永遠可信。
async function subscribedDevices(supabase) {
  const found = await supabase.from('push_devices').select(PUSH_COLUMNS)
    .eq('subscribed', true).limit(PUSH_BROADCAST_MAX);
  if (found.error) return { error: 'database_request_failed' };
  const roster = await listMembers(supabase, false, false);
  if (roster.error) return { error: roster.error };
  // 停用或還沒有確認的會友，手機上那筆訂閱還在也不推：公告只發給名單上的人。
  // 白名單以後改窄時，舊資料列也不會變成打進任意網址的入口。
  const mayReceive = new Set(roster.members.map((row) => row.id));
  return { rows: (found.data ?? []).filter((row) => mayReceive.has(row.member_id) && cleanPushEndpoint(row.endpoint)) };
}

async function pushPost(target, headers, transport) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUSH_SEND_TIMEOUT_MS);
  try {
    const response = await transport(target, {
      method: 'POST',
      headers: { ...headers, ttl: '600', urgency: 'normal' },
      body: null,
      signal: controller.signal,
    });
    await response.body?.cancel().catch(() => {});
    return response.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

// 推播服務要用公開那半驗斷名的簽名，而它只能從這一趟請求裡看到金鑰，所以金鑰非帶不可：
// 少了它每一家都只能回 400/403 拒收，手機的訂閱卻還在，後台就變成一整排「投遞失敗」。
// 帶金鑰有兩代寫法：舊的（RFC 8292）放在 Crypto-Key: k=…，新的（RFC 9749）放在
// Authorization 的 t=…、k=… 裡。各家轉換的進度不同，所以第一趟用相容最廣的舊式，
// 只有被擋在身分這一關時才換新式補打同一台。
async function pushSendOne(endpoint, keys, subject, transport) {
  const target = cleanPushEndpoint(endpoint);
  if (!target) return { status: 0 };
  let assertion;
  try {
    assertion = await vapidAssertion(keys.private, new URL(target).origin, subject);
  } catch {
    return { status: 0 };
  }
  const status = await pushPost(target, {
    authorization: `WebPush ${assertion}`,
    'crypto-key': `k=${keys.public}`,
  }, transport);
  if (!PUSH_AUTH_RETRY_STATUS.has(status)) return { status };
  return {
    status: await pushPost(target, { authorization: `vapid t=${assertion},k=${keys.public}` }, transport),
  };
}

// 一台一台 POST；沒有內文（data-less push），手機上的 Service Worker 自己決定要顯示
// 什麼字，所以這裡不需要、也不存任何訂閱密鑰。

// 回傳的是實際計數：sent / failed / expired（裝置已經不再收）/ skipped（時間到還排著）。
// 410 與 404 一律把該列退訂，免得下一次公告又白打一次。
// 每一台的投遞結果都寫回自己那列：後台要知道的是「這台收不收得到」，
// 記帳失敗不該讓整輪投遞中斷，所以這裡不檢查回傳的錯誤。
async function markPushResult(supabase, id, values) {
  await supabase.from('push_devices').update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', id);
}

async function pushBroadcast({ supabase, request, url, title, transport, only = null }) {
  const keys = await ensureVapid(supabase);
  if (keys.error) return { error: keys.error };
  const subject = publicOrigin(request, url);
  const devices = await subscribedDevices(supabase);
  if (devices.error) return { error: devices.error };
  // only 是「這個計畫的參加名單」；讀經提醒只發給有參與的人，其他手機不會被打。
  const queue = (only ? devices.rows.filter((row) => only.has(row.member_id)) : devices.rows).slice();
  const tally = { total: queue.length, sent: 0, failed: 0, expired: 0, skipped: 0, title };
  const deadline = Date.now() + PUSH_BATCH_DEADLINE_MS;
  const workers = Array.from({ length: Math.min(PUSH_CONCURRENCY, queue.length) }, async () => {
    for (;;) {
      if (Date.now() > deadline) {
        // 一次把剩下的清掉，才不會每個並行 worker 都把同幾台算進 skipped。
        tally.skipped += queue.length;
        queue.length = 0;
        break;
      }
      const row = queue.shift();
      if (!row) break;
      const { status } = await pushSendOne(row.endpoint, keys, subject, transport);
      const now = new Date().toISOString();
      if (status >= 200 && status < 300) {
        tally.sent += 1;
        await markPushResult(supabase, row.id, { last_sent_at: now, last_result: 'sent' });
      } else if (status === 404 || status === 410) {
        // 推播服務說這個位址已經不在：把手機退訂，下一次公告就不必再白打一趟。
        tally.expired += 1;
        await markPushResult(supabase, row.id, {
          subscribed: false, endpoint: null, last_sent_at: now, last_result: `expired_${status}`,
        });
      } else {
        tally.failed += 1;
        await markPushResult(supabase, row.id, {
          last_sent_at: now, last_result: status ? `failed_${status}` : 'failed_no_answer',
        });
      }
    }
  });
  await Promise.all(workers);
  return { tally };
}

const pushSummary = (tally) => ({
  total: tally.total, sent: tally.sent, failed: tally.failed,
  expired: tally.expired, skipped: tally.skipped, title: tally.title,
});

async function rememberPushBatch(supabase, tally) {
  await writeSetting(supabase, 'push_last_batch', {
    at: new Date().toISOString(), ...pushSummary(tally),
  });
}

// ---------------------------------------------------------------- who reads
// The church asked for one door: a phone that has not registered sees only the
// registration page, and everything inside — Scripture, the carousel pictures,
// 最新消息, 活動, the 代禱 list — is checked against the member's own row on the
// server. Hiding a tab is convenience; this is the lock.
//
// Who counts as a reader: anybody with a live row on the list, including a
// person still waiting for 同工確認 — they have asked. A name the church has
// deactivated loses access.
async function churchReader(supabase, rawId) {
  const memberId = text(rawId, 40);
  if (!memberId || !UUID.test(memberId)) return { error: 'member_required', status: 403 };
  const { data, error } = await supabase.from('members')
    .select('id,active').eq('id', memberId.toLowerCase()).maybeSingle();
  if (error) return { error: 'database_request_failed', status: 503 };
  if (!data || !data.active) return { error: 'member_not_found', status: 404 };
  return { id: data.id };
}

// ---------------------------------------------------------------- scripture
// The Bible text is not shipped with the page any more: it lives in the same
// private bucket as the slide photos, so the only way to a chapter is through
// the two routes below, and each one first runs the check above.
const BIBLE_ID = /^[A-Z0-9]{3}$/;

// One isolate reading the whole shelf is what makes 66 objects unnecessary;
// the parsed text is kept for the life of the isolate.
const bibleShelves = new Map();

async function bibleShelf(storage, path) {
  if (bibleShelves.has(path)) return bibleShelves.get(path);
  if (typeof storage?.download !== 'function') return null;
  try {
    const file = await storage.download(path);
    if (!file.ok || !file.body) {
      void file.body?.cancel().catch(() => {});
      return null;
    }
    const shelf = await file.json();
    bibleShelves.set(path, shelf);
    return shelf;
  } catch {
    return null;
  }
}

// The shelf number comes out of our own index, but it is the one thing that
// builds a storage path, so it is kept to a small integer.
const bibleShelfOf = (value, max) => (
  Number.isInteger(value) && value >= 0 && value < max ? value : null
);

async function readBible(action, url, supabase, storage) {
  const reader = await churchReader(supabase, url.searchParams.get('memberId'));
  if (reader.error) return fail(reader.error, reader.status);
  const index = await bibleShelf(storage, 'bible/index.json');
  const books = Array.isArray(index?.books) ? index.books : null;
  if (!books) return fail('bible_unavailable', 503);
  if (action === 'bible-index') return json({ ok: true, index });

  const asked = url.searchParams.get('id');
  const id = typeof asked === 'string' ? asked.toUpperCase() : '';
  if (!BIBLE_ID.test(id)) return fail('invalid_content');
  const meta = books.find((book) => book.id === id);
  const shelfNumber = meta ? bibleShelfOf(meta.shelf, books.length) : null;
  if (shelfNumber === null) return fail('bible_book_not_found', 404);
  const shelf = await bibleShelf(storage, `bible/shelf-${shelfNumber}.json`);
  const book = shelf?.books?.[id];
  if (!book || !Array.isArray(book.chapters)) return fail('bible_book_not_found', 404);
  return json({ ok: true, book });
}

// ---------------------------------------------------------------- 每日讀經計畫
// 排程不是另外存進資料庫的一張日程表，是每次照同一個規則算出來的：第 N 天＝開始日加 N 天，
// 章節是把聖經按正經順序排成長長一條序列（跨到下一卷自動接該卷第 1 章，序列裡本來就只含
// 存在的章），再取第 N×每日章數 起的那幾章。所以不會跳過、不會重複、也不會排出沒這一章。
// 起始日／結束日／起始章被人改動時，變的是「照新規則算」的日子；已經完成的那幾日另有存檔
// （plan_days 帶著當時的章節），所以改計畫不會把過去讀過的紀錄洗掉。
const PLAN_NAME_MAX = 60;
const PLAN_STATUS = ['active', 'paused', 'ended'];
const PLAN_AUDIENCE = ['all', 'picked'];
const PLAN_DAYS_MAX = 731;
const PLAN_PER_DAY_MAX = 5;
const PLAN_PER_MEMBER_MAX = 10;
const PLAN_ADMIN_MAX = 50;
const PLAN_PROGRESS_MAX = 500;
const PLAN_AGGREGATE_MAX = 6000;
const PLAN_CALENDAR_MAX = 400;
const PLAN_MAKEUP_MAX = 14;
const PLAN_COLUMNS = 'id,name,start_date,end_date,start_book,start_chapter,chapters_per_day,'
  + 'audience,status,revision,reminder_time,created_at,updated_at';

// 朗讀這一關，伺服器只認兩件事：節號要一節一節往前走（不能跳），以及自己這台時鐘從「這一章
// 第一節回報」算起確實過了這麼久。最低時間是照播放器允許的**最快**語速算的，所以慢慢聽的人
// 永遠不會被擋，而謊報語速也鬆不開這道門檻。它證明的是「播放器真的把這一章播完了」，
// 並不能證明人有沒有專心聽——瀏覽器辦不到這件事，這裡也不假裝辦得到。
const SPEECH_RATE_MAX = 1.8;
const CHARS_PER_MINUTE = 260;
const PLAN_MS_FLOOR = 4000;

const planRowId = (planId, memberId, date, revision, book, chapter) => (
  sha256Uuid(`planlisten|${planId}|${memberId}|${date}|${revision}|${book}|${chapter}`)
);
const planDayRowId = (planId, memberId, date) => sha256Uuid(`planday|${planId}|${memberId}|${date}`);

// 最快語速下讀完這一章要幾毫秒。字數是伺服器自己從經文算的，不是瀏覽器報的。
const planNeedMs = (chars) => Math.max(
  PLAN_MS_FLOOR, Math.ceil((chars * 60000) / (SPEECH_RATE_MAX * CHARS_PER_MINUTE)),
);

const planBooks = (index) => (index.books ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const normalizePlan = (row) => ({
  ...row,
  start_chapter: Number(row.start_chapter),
  chapters_per_day: Number(row.chapters_per_day),
  revision: Number(row.revision ?? 1),
});

// 會友端與後台看到的是同一個形狀：欄位一律駝峰式出口，資料庫那套底線名不跟著出去。
const planPublic = (plan) => ({
  id: plan.id,
  name: plan.name,
  startDate: plan.start_date,
  endDate: plan.end_date,
  startBook: plan.start_book,
  startChapter: plan.start_chapter,
  chaptersPerDay: plan.chapters_per_day,
  audience: plan.audience,
  status: plan.status,
  revision: plan.revision,
  reminderTime: plan.reminder_time ?? '',
});

// 從起始書卷的起始章一路排到啟示錄最後一章；跨卷就是接下一卷第 1 章。
function planSequence(books, startBook, startChapter) {
  const at = books.findIndex((book) => book.id === startBook);
  if (at < 0) return null;
  if (!Number.isInteger(startChapter) || startChapter < 1 || startChapter > Number(books[at].chapters)) return null;
  const list = [];
  for (let i = at; i < books.length; i += 1) {
    const chapters = Number(books[i].chapters);
    for (let chapter = (i === at ? startChapter : 1); chapter <= chapters; chapter += 1) {
      list.push({ book: books[i].id, chapter, name: books[i].name });
    }
  }
  return list;
}

const planDayCount = (plan) => Math.round(
  (Date.parse(`${plan.end_date}T00:00:00Z`) - Date.parse(`${plan.start_date}T00:00:00Z`)) / 86400000,
) + 1;

const planIndexOf = (plan, date) => Math.round(
  (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${plan.start_date}T00:00:00Z`)) / 86400000,
);

// null＝這一天還沒到計畫裡（比開始日早）；空陣列＝聖經已經讀完了。
function planDayItems(plan, sequence, date) {
  const at = planIndexOf(plan, date);
  if (!Number.isFinite(at) || at < 0) return null;
  const from = at * plan.chapters_per_day;
  return sequence.slice(from, from + plan.chapters_per_day);
}

async function planShelfIndex(storage) {
  const index = await bibleShelf(storage, 'bible/index.json');
  if (!Array.isArray(index?.books)) return { error: 'bible_unavailable', status: 503 };
  return { index, books: planBooks(index) };
}

// 這一章有幾節、多少字，一律從私檔經文自己數：瀏覽器報上來的字數一概不算。
async function planChapterSize(storage, index, bookId, chapter) {
  const meta = (index.books ?? []).find((book) => book.id === bookId);
  const shelfNumber = meta ? bibleShelfOf(meta.shelf, index.books.length) : null;
  if (shelfNumber === null) return null;
  const shelf = await bibleShelf(storage, `bible/shelf-${shelfNumber}.json`);
  const verses = shelf?.books?.[bookId]?.chapters?.[chapter - 1];
  if (!Array.isArray(verses) || !verses.length) return null;
  return { verses: verses.length, chars: verses.join('').replace(/\s+/g, '').length };
}

async function loadPlan(supabase, planId) {
  const { data, error } = await supabase.from('reading_plans').select(PLAN_COLUMNS).eq('id', planId).maybeSingle();
  if (error) return { error: 'database_request_failed', status: 503 };
  if (!data) return { error: 'plan_not_found', status: 404 };
  return { plan: normalizePlan(data) };
}

// 後台那幾條都接受 id：沒帶 id 或查不到，預設就算 plan_not_found，不會把 null 往下傳。
// 只有「建立／編輯兩用」的預覽與保存那兩條會明確要求可以沒有既存計畫。
async function planExisting(supabase, rawId, { required = true } = {}) {
  if (rawId === undefined || rawId === null || rawId === '') {
    return required ? { error: 'plan_not_found', status: 404 } : { plan: null };
  }
  const id = text(rawId, 40);
  if (!id || !UUID.test(id)) return { error: 'plan_not_found', status: 404 };
  return loadPlan(supabase, id.toLowerCase());
}

// 誰算這個計畫的參與者：全站共用的就是名單上還在的人；點名的以 plan_members 為準，
// 但人已被停用或不在名單上就不列（他過去完成的列仍留在資料庫裡，只是不再出現在進度表）。
async function planRoster(supabase, plan, members) {
  let roster = members;
  if (roster === null) {
    const loaded = await listMembers(supabase, false);
    if (loaded.error) return { error: loaded.error, status: 503 };
    roster = loaded.members;
  }
  const names = new Map(roster.map((row) => [row.id, row.name]));
  if (plan.audience === 'all') return { ids: roster.map((row) => row.id), names };
  const rows = await supabase.from('plan_members').select('member_id').eq('plan_id', plan.id).limit(PLAN_PROGRESS_MAX);
  if (rows.error) return { error: 'database_request_failed', status: 503 };
  const ids = [...new Set((rows.data ?? []).map((row) => row.member_id).filter((id) => names.has(id)))];
  return { ids, names };
}

async function loadListen(supabase, rowId) {
  const { data, error } = await supabase.from('plan_listen')
    .select('id,verse,verses,chars,ms,rate,ended,first_at,updated_at').eq('id', rowId).maybeSingle();
  if (error) return { error: 'database_request_failed' };
  return { row: data ?? null };
}

// 已經完成的日子：一列一天，帶著「那一天讀的是哪幾章」的存檔，所以之後改計畫也不會讓
// 過去的紀錄變成對不上。
async function planDoneRows(supabase, planId, memberId = null) {
  let query = supabase.from('plan_days')
    .select('plan_date,member_id,chapters,items,revision,done_at').eq('plan_id', planId);
  if (memberId) query = query.eq('member_id', memberId);
  const { data, error } = await query.order('plan_date', { ascending: true }).limit(PLAN_AGGREGATE_MAX);
  if (error) return { error: 'database_request_failed', status: 503 };
  return { rows: data ?? [], truncated: (data ?? []).length >= PLAN_AGGREGATE_MAX };
}

async function planParticipant(supabase, plan, memberId) {
  if (plan.audience === 'all') return { ok: true };
  const found = await supabase.from('plan_members').select('id').eq('plan_id', plan.id)
    .eq('member_id', memberId).maybeSingle();
  if (found.error) return { error: 'database_request_failed', status: 503 };
  return { ok: Boolean(found.data) };
}

// 會友看自己參與的計畫：全站共用的，或名單裡有點名他的。已經結束的不列（讀完就定案）。
async function plansForMember(supabase, memberId) {
  const found = await supabase.from('reading_plans').select(PLAN_COLUMNS)
    .order('created_at', { ascending: false }).limit(PLAN_ADMIN_MAX);
  if (found.error) return { error: 'database_request_failed', status: 503 };
  const mine = await supabase.from('plan_members').select('plan_id').eq('member_id', memberId).limit(PLAN_ADMIN_MAX);
  if (mine.error) return { error: 'database_request_failed', status: 503 };
  const picked = new Set((mine.data ?? []).map((row) => row.plan_id));
  const plans = (found.data ?? []).map(normalizePlan)
    .filter((plan) => plan.status !== 'ended' && (plan.audience === 'all' || picked.has(plan.id)))
    .slice(0, PLAN_PER_MEMBER_MAX);
  return { plans };
}

function planStats(plan, today, rows) {
  const total = planDayCount(plan);
  const sinceStart = planIndexOf(plan, today);
  const due = Number.isFinite(sinceStart) ? Math.max(0, Math.min(total, sinceStart + 1)) : 0;
  const daysDone = rows.length;
  const chaptersDone = rows.reduce((sum, row) => sum + Number(row.chapters ?? 0), 0);
  return {
    daysDone,
    chaptersDone,
    dueDays: due,
    totalDays: total,
    rate: due ? Math.round((daysDone / due) * 1000) / 10 : 0,
  };
}

// 讀經日曆與「尚未補讀」都用同一批已完成的日子算，不再多讀資料庫。
function planCalendar(plan, today, doneByDate) {
  const total = planDayCount(plan);
  const sinceStart = planIndexOf(plan, today);
  const upto = Number.isFinite(sinceStart) ? Math.max(0, Math.min(total, sinceStart + 1)) : 0;
  const from = Math.max(0, upto - PLAN_CALENDAR_MAX);
  const days = [];
  const todo = [];
  for (let i = from; i < upto; i += 1) {
    const date = addDays(plan.start_date, i);
    const row = doneByDate.get(date) ?? null;
    days.push({ date, done: Boolean(row), chapters: row ? Number(row.chapters) : 0 });
    if (!row) todo.push(date);
  }
  return { days, pendingDays: Math.max(0, total - upto), missed: todo.slice(-PLAN_MAKEUP_MAX) };
}

// 那一天該讀哪幾章（不含節數，所以不用下載經文檔），給待補讀清單用。
function planBriefItems(plan, sequence, date) {
  const items = planDayItems(plan, sequence, date) ?? [];
  return items.map((item) => ({ book: item.book, chapter: item.chapter, name: item.name }));
}

// 某一天的朗讀進度與該讀的章節。日曆上任何一天都能這樣展開，補讀用的就是同一條路。
async function planDayView({ supabase, storage, index, plan, sequence, memberId, date }) {
  const items = planDayItems(plan, sequence, date);
  if (items === null) return { error: 'invalid_date', status: 400 };
  const chapters = [];
  for (const item of items) {
    const size = await planChapterSize(storage, index, item.book, item.chapter);
    if (!size) return { error: 'bible_unavailable', status: 503 };
    const rowId = await planRowId(plan.id, memberId, date, plan.revision, item.book, item.chapter);
    const found = await loadListen(supabase, rowId);
    if (found.error) return { error: found.error, status: 503 };
    const needMs = planNeedMs(size.chars);
    const elapsed = Number(found.row?.ms ?? 0);
    const reached = Number(found.row?.verse ?? 0);
    // 時鐘以資料庫那一筆為準：最後一節報進來了，即使手機後來關掉、沒有再送一次，
    // 時間到了也算播完。這一天該自己記完成，不靠會友再按。
    const startedAt = Date.parse(String(found.row?.first_at ?? ''));
    const clocked = Number.isFinite(startedAt) ? Math.max(elapsed, Date.now() - startedAt) : elapsed;
    const ended = Boolean(found.row?.ended) || (reached >= size.verses && clocked >= needMs);
    chapters.push({
      book: item.book,
      chapter: item.chapter,
      name: item.name,
      verses: size.verses,
      at: reached,
      ended,
      needMs,
      remainingMs: ended ? 0 : Math.max(0, needMs - clocked),
    });
  }
  return {
    day: {
      date,
      chapters,
      allEnded: chapters.length > 0 && chapters.every((item) => item.ended),
      finished: chapters.length === 0,
    },
  };
}

// 讀完了就自己記完成，會友不用按任何按鈕。條件全在伺服器的播放紀錄裡湊：少一章、
// 少一節、或語速時鐘不夠久都寫不進去，前端說什麼都沒用。撞號就是另一台手機早一步
// 記好這一天了，原本的時間一律保留，不會被後來這一次覆寫。
async function planFinishDay({ supabase, plan, memberId, day, ip }) {
  if (!day || !day.chapters.length || !day.allEnded) return { done: false };
  const date = day.date;
  const rowId = await planDayRowId(plan.id, memberId, date);
  const row = {
    id: rowId,
    plan_id: plan.id,
    member_id: memberId,
    plan_date: date,
    revision: plan.revision,
    items: day.chapters.map((item) => ({
      book: item.book, chapter: item.chapter, name: item.name, verses: item.verses,
    })),
    chapters: day.chapters.length,
    done_at: new Date().toISOString(),
  };
  const written = await supabase.from('plan_days').insert(row).select('id,done_at').single();
  if (written.error && !written.data) {
    const known = await supabase.from('plan_days')
      .select('plan_date,member_id,chapters,items,revision,done_at').eq('id', rowId).maybeSingle();
    if (known.error || !known.data) return { done: false };
    return { done: true, doneAt: known.data.done_at, row: known.data, already: true };
  }
  if (written.error || !written.data) return { done: false };
  await audit('plan_day_completed', { ip, planId: plan.id, date, chapters: day.chapters.length });
  return { done: true, doneAt: written.data.done_at, row, wrote: true };
}

// ------------------------------------------------------------------ 計畫驗證
// 建立與編輯共用這一段：欄位一道道驗過，才算得出來一個可以寫進資料庫的草稿。
async function planDraft(body, { supabase, storage, existing }) {
  const name = cleanName(body.name, PLAN_NAME_MAX);
  if (!name) return { error: 'invalid_plan_name' };
  const startDate = text(body.startDate, 10);
  const endDate = text(body.endDate, 10);
  if (!DATE.test(startDate ?? '') || !DATE.test(endDate ?? '')) return { error: 'invalid_plan_dates' };
  if (endDate < startDate) return { error: 'invalid_plan_dates' };
  const span = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000) + 1;
  if (!Number.isFinite(span) || span < 1 || span > PLAN_DAYS_MAX) return { error: 'invalid_plan_span' };

  const shelved = await planShelfIndex(storage);
  if (shelved.error) return { error: shelved.error, status: shelved.status };
  const books = shelved.books;

  const askedBook = text(body.startBook, 10);
  const startBook = typeof askedBook === 'string' ? askedBook.toUpperCase() : '';
  if (!BIBLE_ID.test(startBook)) return { error: 'invalid_plan_book' };
  if (!books.some((book) => book.id === startBook)) return { error: 'invalid_plan_book' };
  const startChapter = number(body.startChapter, 1, 150);
  if (startChapter === null) return { error: 'invalid_plan_chapter' };
  const sequence = planSequence(books, startBook, startChapter);
  if (!sequence) return { error: 'invalid_plan_chapter' };

  const perDay = body.chaptersPerDay === undefined ? 2 : number(body.chaptersPerDay, 1, PLAN_PER_DAY_MAX);
  if (perDay === null) return { error: 'invalid_plan_per_day' };

  const audience = body.audience === undefined
    ? (existing?.audience ?? 'all')
    : (PLAN_AUDIENCE.includes(body.audience) ? body.audience : null);
  if (audience === null) return { error: 'invalid_plan_audience' };

  const status = body.status === undefined
    ? (existing?.status ?? 'active')
    : (PLAN_STATUS.includes(body.status) ? body.status : null);
  if (status === null) return { error: 'invalid_plan_status' };

  const reminderRaw = body.reminderTime;
  const reminderTime = reminderRaw === undefined || reminderRaw === null || reminderRaw === ''
    ? ''
    : (CLOCK.test(String(reminderRaw)) ? String(reminderRaw) : null);
  if (reminderTime === null) return { error: 'invalid_plan_reminder' };

  return {
    draft: {
      name,
      start_date: startDate,
      end_date: endDate,
      start_book: startBook,
      start_chapter: startChapter,
      chapters_per_day: perDay,
      audience,
      status,
      reminder_time: reminderTime,
    },
    books,
    sequence,
    span,
  };
}

// 改了會動到「已經開始或已完成的日子」嗎？動到了就一定要同工當場確認第二次才套用。
function planChangeScope(existing, draft, today, doneDates) {
  const before = { start: existing.start_date, end: existing.end_date, book: existing.start_book, chapter: existing.start_chapter, perDay: existing.chapters_per_day };
  const touched = before.start !== draft.start_date || before.end !== draft.end_date
    || before.book !== draft.start_book || before.chapter !== draft.start_chapter
    || before.perDay !== draft.chapters_per_day;
  const firstAffected = touched
    ? [before.start, draft.start_date].sort()[0]
    : null;
  const started = firstAffected !== null && firstAffected <= today;
  const completedInside = touched
    ? [...doneDates].filter((date) => date >= (firstAffected ?? '9999')).length
    : 0;
  return { touched, started, completedInside };
}

// 預覽：同一份欄位先算給人看，確認了才走寫入那條。這裡完全不碰資料庫的內容，
// 只把「這樣改之後頭三天長什麼樣、總共幾天、聖經會不會在結束日之前就讀完、
// 會動到幾個已經讀完的日子」講出來。
async function planPreview(supabase, draft, sequence, today, existing) {
  const shape = { ...draft, revision: existing?.revision ?? 1 };
  const span = planDayCount(shape);
  const sample = [];
  for (let i = 0; i < Math.min(3, span); i += 1) {
    const date = addDays(shape.start_date, i);
    sample.push({ date, chapters: planBriefItems(shape, sequence, date) });
  }
  const lastDate = addDays(shape.start_date, span - 1);
  const needDays = Math.ceil(sequence.length / shape.chapters_per_day);
  let scope = null;
  if (existing) {
    const done = await planDoneRows(supabase, existing.id);
    if (done.error) return { error: done.error, status: done.status };
    const dates = new Set(done.rows.map((row) => row.plan_date));
    scope = { ...planChangeScope(existing, shape, today, dates), completedTotal: dates.size };
  }
  return {
    days: span,
    chaptersTotal: span * shape.chapters_per_day,
    sequenceLeft: sequence.length,
    firstDay: sample[0]?.chapters ?? [],
    lastDay: planBriefItems(shape, sequence, lastDate),
    // 序列比計畫短時，從這一天起就沒有章節了（頁面會顯示「全本聖經讀完了」而不是硬湊）。
    exhaustedAt: needDays < span ? addDays(shape.start_date, needDays) : null,
    startsBeforeToday: shape.start_date <= today,
    scope,
  };
}

async function readChurchContent(action, url, supabase, storage) {
  try {
    // 首頁的輪播、消息、活動與圖檔全在同一道門內：沒有有效的會員編號，就連一張
    // 圖片的位元組也拿不到。後台現在只列檔名，不需要圖檔，所以沒有第二條路。
    const inside = ['church-content', 'events', 'slide-image'].includes(action);
    let memberId = null;
    if (inside) {
      const reader = await churchReader(supabase, url.searchParams.get('memberId'));
      if (reader.error) return fail(reader.error, reader.status);
      memberId = reader.id;
    }
    if (action === 'church-content') {
      const now = zonedStamp('Asia/Taipei');
      const horizon = `${addDays(now.slice(0, 10), 90)}${now.slice(10)}`;
      // 已結束 keeps a past event on the 最新消息 page for a month instead of
      // dropping it the moment it closes, which is what the church asked for.
      const lookBack = `${addDays(now.slice(0, 10), -30)}${now.slice(10)}`;
      const [slides, notices, upcomingEvents, pastEvents, readKeys] = await Promise.all([
        listSlides(supabase, memberId), listNotices(supabase, true),
        listEvents(supabase, now, horizon, 100), listEvents(supabase, lookBack, now, 60),
        listReadKeys(supabase, memberId),
      ]);
      return json({ ok: true, slides, notices, upcomingEvents, pastEvents, readKeys });
    }
    if (action === 'admin/slides') return json({ ok: true, items: await listSlides(supabase) });
    if (action === 'admin/notices') return json({ ok: true, items: await listNotices(supabase, false) });
    if (action === 'events' || action === 'admin/events') {
      const month = eventMonth(url.searchParams.get('month'));
      if (!month) return fail('invalid_content');
      return json({ ok: true, items: await listEvents(supabase, month.from, month.to, 500) });
    }
    const id = contentId(url.searchParams.get('id'));
    if (!id) return fail('invalid_content');
    const { data, error } = await supabase.from('home_slides').select(SLIDE_COLUMNS).eq('id', id).maybeSingle();
    if (error) return fail('database_request_failed', 503);
    if (!data) return fail('content_not_found', 404);
    if (!validSlideObject(data)) return fail('invalid_image');
    if (typeof storage?.download !== 'function') return fail('storage_unavailable', 503);
    try {
      const file = await storage.download(data.object_path);
      if (!file.ok || !file.body) {
        void file.body?.cancel().catch(() => {});
        return fail('storage_unavailable', 503);
      }
      return new Response(file.body, {
        headers: {
          'content-type': data.content_type,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      return fail('storage_unavailable', 503);
    }
  } catch {
    return fail('database_request_failed', 503);
  }
}

function imageSignature(bytes, type) {
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  return type === 'image/webp' && bytes.length >= 12
    && [82, 73, 70, 70].every((b, i) => bytes[i] === b)
    && [87, 69, 66, 80].every((b, i) => bytes[i + 8] === b);
}

// Called only AFTER requireAdmin. Bound actual bytes and the whole read, even
// without Content-Length; never wait for a stalled stream's cancellation.
async function readImage(request) {
  const contentType = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES.has(contentType)) return { error: 'invalid_image' };
  const declared = Number(request.headers.get('content-length') ?? NaN);
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) return { error: 'image_too_large', status: 413 };
  if (!request.body) return { error: 'invalid_image' };
  const reader = request.body.getReader();
  let timer;
  let complete = false;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('image_read_timeout')), IMAGE_READ_TIMEOUT_MS);
  });
  try {
    const bytes = new Uint8Array(MAX_IMAGE_BYTES);
    let size = 0;
    while (true) {
      const { value, done } = await Promise.race([reader.read(), expired]);
      if (done) { complete = true; break; }
      if (!(value instanceof Uint8Array)) return { error: 'invalid_image' };
      if (value.byteLength > MAX_IMAGE_BYTES - size) return { error: 'image_too_large', status: 413 };
      bytes.set(value, size);
      size += value.byteLength;
    }
    const image = bytes.subarray(0, size);
    if (!imageSignature(image, contentType)) return { error: 'invalid_image' };
    return { bytes: image, contentType };
  } catch {
    return { error: 'invalid_image' };
  } finally {
    clearTimeout(timer);
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function uploadSlide(request, url, supabase, storage, staff) {
  const title = cleanName(url.searchParams.get('title'), 60);
  const rawOrder = url.searchParams.get('sortOrder');
  const sortOrder = rawOrder !== null && /^\d{1,3}$/.test(rawOrder) ? contentSortOrder(Number(rawOrder)) : null;
  // The caption and the activity link travel with the file so 同工 only has to
  // fill one form, not upload and then re-open the row to describe it.
  const description = cleanName(url.searchParams.get('description') ?? '', 120, 0);
  const linkUrl = cleanLink(url.searchParams.get('linkUrl'));
  if (!title || sortOrder === null || description === null) return fail('invalid_content');
  if (linkUrl === null) return fail('invalid_link');
  if (typeof storage?.upload !== 'function' || typeof storage?.remove !== 'function') return fail('storage_unavailable', 503);
  const image = await readImage(request);
  if (image.error) return fail(image.error, image.status ?? 400);
  const id = crypto.randomUUID();
  const path = `slides/${id}.${IMAGE_TYPES.get(image.contentType)}`;
  try {
    await storage.upload(path, image.bytes, { contentType: image.contentType, upsert: false });
  } catch {
    // The outcome might be unknown: no retry and no speculative removal.
    return fail('image_upload_failed', 503);
  }
  try {
    const created = await supabase.from('home_slides').insert({
      id, title, description, link_url: linkUrl, object_path: path, content_type: image.contentType,
      sort_order: sortOrder, created_at: new Date().toISOString(),
    }).select('id').single();
    if (created.error || !created.data) throw Error('database_write_failed');
  } catch {
    // Upload succeeded, so this exact newly written object is safe to roll back.
    try { await storage.remove([path]); } catch { /* Best effort; never retry. */ }
    return fail('database_write_failed', 503);
  }
  await logActivity(supabase, staff, 'slide_uploaded', { id, name: title }, '');
  return json({ ok: true, id });
}

// 不是最高管理員的人發／改／收回一則消息要進「人員動態」，所以這裡自己算好動作與說明，
// 就算 writeChurchContent 外面那個 catch 吞掉了別的問題，這一筆留底也不會被誤當成寫入失敗。
async function logNoticeActivity(supabase, staff, isNew, values, id, title) {
  if (!staff) return;
  const detail = values.published === false ? '還沒發布'
    : values.ended === true ? '已結束' : '';
  await logActivity(supabase, staff, isNew ? 'notice_created' : 'notice_updated', { id, name: title }, detail);
}

// `staff` 只在最新消息那一張表用到：不是最高管理員的人發／改／收回要進「人員動態」。
// 輪播與活動都在最高管理員那一級，傳進來也不會多寫一筆。
async function writeChurchContent(action, request, url, supabase, storage, staff) {
  try {
    if (action === 'admin/slide-upload') return await uploadSlide(request, url, supabase, storage, staff);
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    if (action === 'admin/slide-sort') {
      const orders = Array.isArray(body.orders) && body.orders.length <= 100 ? body.orders : null;
      if (!orders) return fail('invalid_content');
      for (const item of orders) {
        const slideId = contentId(item?.id);
        const order = contentSortOrder(item?.sortOrder);
        if (!slideId || order === null) return fail('invalid_content');
        const moved = await supabase.from('home_slides').update({ sort_order: order })
          .eq('id', slideId).select('id').maybeSingle();
        if (moved.error) return fail('database_write_failed', 503);
        if (!moved.data) return fail('content_not_found', 404);
      }
      await logActivity(supabase, staff, 'slide_sorted', { name: '首頁輪播' }, `調整 ${orders.length} 張的順序`);
      return json({ ok: true });
    }
    const saving = action === 'admin/notice-save' || action === 'admin/event-save';
    const id = contentId(body.id);
    if ((!saving || body.id !== undefined) && !id) return fail('invalid_content');
    const table = action.startsWith('admin/slide-') ? 'home_slides'
      : action.startsWith('admin/notice-') ? 'notices' : 'church_events';
    if (action.endsWith('-delete')) {
      // 刪掉之前先把標題問回來：留底要寫「收回哪一則／哪一個活動」，
      // 行刪掉之後就問不到了。輪播那一張本來就要查一次檔案路徑，順手把標題也選回來。
      let removedTitle = null;
      let removedSlide = null;
      const peeked = staff && staff.tier !== 'super';
      if (peeked && (table === 'notices' || table === 'church_events')) {
        const peek = await supabase.from(table).select('id,title').eq('id', id).maybeSingle();
        if (peek.error) return fail('database_request_failed', 503);
        removedTitle = peek.data ? peek.data.title : null;
      }
      if (table === 'home_slides') {
        const found = await supabase.from(table).select(SLIDE_COLUMNS).eq('id', id).maybeSingle();
        if (found.error) return fail('database_request_failed', 503);
        if (!found.data) return fail('content_not_found', 404);
        if (!validSlideObject(found.data)) return fail('invalid_image');
        if (typeof storage?.remove !== 'function') return fail('storage_unavailable', 503);
        if (peeked) removedSlide = found.data.title;
        try { await storage.remove([found.data.object_path]); } catch { return fail('storage_unavailable', 503); }
      }
      const removed = await supabase.from(table).delete().eq('id', id).select('id').maybeSingle();
      if (removed.error) return fail('database_write_failed', 503);
      if (!removed.data) return fail('content_not_found', 404);
      if (removedTitle !== null) {
        await logActivity(supabase, staff, table === 'notices' ? 'notice_deleted' : 'event_deleted',
          { id, name: removedTitle }, '');
      } else if (removedSlide !== null) {
        await logActivity(supabase, staff, 'slide_deleted', { id, name: removedSlide }, '');
      }
      return json({ ok: true });
    }
    const title = cleanName(body.title, 60);
    if (!title) return fail('invalid_content');
    let values;
    if (table === 'home_slides') {
      const sortOrder = contentSortOrder(body.sortOrder);
      const description = cleanPrayer(body.description === undefined ? '' : body.description, 0);
      const linkUrl = cleanLink(body.linkUrl);
      if (sortOrder === null || description === null) return fail('invalid_content');
      if (linkUrl === null) return fail('invalid_link');
      values = { title, description, link_url: linkUrl, sort_order: sortOrder };
    } else {
      const content = cleanPrayer(body.body === undefined && table === 'church_events' ? '' : body.body,
        table === 'notices' ? 1 : 0);
      if (content === null) return fail('invalid_content');
      values = { title, body: content, updated_at: new Date().toISOString() };
      if (table === 'notices') {
        const kind = NOTICE_KINDS.includes(body.kind) ? body.kind : 'worker';
        const author = cleanName(body.author, 40) ?? '管理員';
        const pinned = cleanFlag(body.pinned, false);
        const important = cleanFlag(body.important, false);
        const ended = cleanFlag(body.ended, false);
        const published = cleanFlag(body.published, true);
        const eventDate = cleanNoticeDate(body.eventDate);
        if (pinned === null || important === null || ended === null || published === null
          || eventDate === null) return fail('invalid_content');
        Object.assign(values, {
          kind, author, pinned, important, ended, published, event_date: eventDate,
        });
      }
      if (table === 'church_events') {
        const startsAt = cleanEventStamp(body.startsAt);
        const endsAt = cleanEventStamp(body.endsAt);
        if (!startsAt || !endsAt || endsAt < startsAt) return fail('invalid_event_window');
        const location = cleanName(body.location === undefined ? '' : body.location, 100, 0);
        const signup = cleanPrayer(body.signup === undefined ? '' : body.signup, 0);
        if (location === null || signup === null) return fail('invalid_content');
        Object.assign(values, { starts_at: startsAt, ends_at: endsAt, location, signup });
      }
    }
    if (id) {
      const updated = await supabase.from(table).update(values).eq('id', id).select('id').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('content_not_found', 404);
      if (table === 'notices') await logNoticeActivity(supabase, staff, false, values, id, title);
      else if (table === 'church_events') {
        await logActivity(supabase, staff, 'event_updated', { id, name: title }, '');
      } else if (table === 'home_slides') {
        await logActivity(supabase, staff, 'slide_updated', { id, name: title }, '');
      }
      return json({ ok: true, id });
    }
    const newId = crypto.randomUUID();
    const created = await supabase.from(table).insert({
      id: newId, ...values, created_at: values.updated_at,
    }).select('id').single();
    if (created.error || !created.data) return fail('database_write_failed', 503);
    if (table === 'notices') await logNoticeActivity(supabase, staff, true, values, newId, title);
    else if (table === 'church_events') {
      await logActivity(supabase, staff, 'event_created', { id: newId, name: title }, '');
    }
    return json({ ok: true, id: newId });
  } catch {
    return fail('database_write_failed', 503);
  }
}

export async function handleChurchApp({ request, supabase, storage, pushFetch = globalThis.fetch }) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action');
  const method = request.method;
  const ip = clientIp(request);

  const gate = async (bucket) => {
    if (throttled(bucket, ip)) {
      await audit('rate_limited', { bucket, ip });
      return limited();
    }
    hit(bucket, ip);
    return null;
  };

  // A form on another site cannot post here even if the gateway rule changes.
  if (method !== 'GET' && !sameOrigin(request, url)) return fail('cross_origin', 403);
  const overdrawn = await gate(method === 'GET' ? 'read' : 'write');
  if (overdrawn) return overdrawn;

  // ------------------------------------------------------- registered members
  // Nothing below this line is reachable by a phone that has not registered:
  // each route first matches the member id against the church's own list.
  if (['church-content', 'events', 'slide-image'].includes(action)) {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    return readChurchContent(action, url, supabase, storage);
  }

  // Which notices this person has already seen. It is stored against the same
  // member id the check-in and prayer rows already use so the unread badge
  // survives a new phone; nothing but a seen/seen-not flag lives in here.
  if (action === 'notice-read') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const reader = await churchReader(supabase, body.memberId);
    if (reader.error) return fail(reader.error, reader.status);
    const memberId = reader.id;
    const keys = Array.isArray(body.keys) && body.keys.length <= READ_BATCH_MAX ? body.keys : null;
    if (!keys) return fail('invalid_content');
    for (const raw of keys) {
      if (typeof raw !== 'string' || !NOTICE_KEY.test(raw)) return fail('invalid_content');
      const rowId = await readRowId(memberId, raw);
      const written = await supabase.from('notification_reads').insert({
        id: rowId, member_id: memberId, notice_key: raw, read_at: new Date().toISOString(),
      }).select('id').single();
      if (written.error && !written.data) {
        // The row id is derived from the pair, so a clash is another device
        // having marked the same thing — not a write to retry.
        const known = await supabase.from('notification_reads').select('id').eq('id', rowId).maybeSingle();
        if (known.error) return fail('database_write_failed', 503);
        if (known.data) continue;
        return fail('database_write_failed', 503);
      }
    }
    return json({ ok: true });
  }

  // ------------------------------------------------------- 推播：問過與收得到
  // 兩條都先過會員那道查核（跟打卡、代禱用的是同一個編號），身分不是瀏覽器講的算。
  // push/state 只是領公開金鑰並讀回這台裝置已有的記錄；要寫記錄走 push/sync。
  // 「問過了」跟「訂閱成功了」在這裡是兩個欄位，不是一個布林。
  if (action === 'push/state' || action === 'push/sync') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const reader = await churchReader(supabase, body.memberId);
    if (reader.error) return fail(reader.error, reader.status);
    const device = text(body.deviceKey, 80);
    if (!device || !PUSH_DEVICE_KEY.test(device)) return fail('invalid_push_device');
    const rowId = await pushRowId(reader.id, device);
    const keys = await ensureVapid(supabase);
    if (keys.error) return fail(keys.error, 503);

    if (action === 'push/state') {
      const found = await loadPushRow(supabase, rowId);
      if (found.error) return fail(found.error, 503);
      return json({ ok: true, applicationServerKey: keys.public, record: pushRecord(found.row) });
    }

    if (!PUSH_PERMISSIONS.includes(body.permission)) return fail('invalid_push_permission');
    const permission = body.permission;
    // 手機說「已允許」卻拿不出 endpoint，就是訂閱沒成功：記錄照實寫，subscribed 不會成立。
    // 反之在拒絕的狀態下送來的 endpoint 也不收，避免這張表變成一台早就收不到的裝置。
    let endpoint = null;
    if (body.endpoint !== undefined && body.endpoint !== null && body.endpoint !== '') {
      if (permission !== 'granted') return fail('push_permission_not_granted');
      endpoint = cleanPushEndpoint(body.endpoint);
      if (!endpoint) return fail('invalid_push_endpoint');
    }
    const written = await writePushRow({
      supabase, rowId, memberId: reader.id, deviceKey: device, permission, endpoint,
    });
    if (written.error) return fail(written.error, 503);
    await audit('push_synced', { ip, permission, subscribed: written.row.subscribed });
    return json({ ok: true, record: pushRecord(written.row) });
  }

  // ---------------------------------------------------------------- scripture
  if (action === 'bible-index' || action === 'bible-book') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    return readBible(action, url, supabase, storage);
  }

  // ------------------------------------------------------- 每日讀經計畫（會友）
  // 三條：這一天該讀什麼、回報實際播到第幾節、申請把這一天標成完成。三條都先過會員
  // 那道查核（跟打卡、代禱用的是同一個編號），而且只能碰自己那幾列；「這一天完成了沒」
  // 是伺服器算的，前端把按鈕畫成亮的不算數。
  if (action === 'plan-today') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    const reader = await churchReader(supabase, url.searchParams.get('memberId'));
    if (reader.error) return fail(reader.error, reader.status);
    const memberId = reader.id;
    const shelved = await planShelfIndex(storage);
    if (shelved.error) return fail(shelved.error, shelved.status);
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    const today = zonedNow(loaded.settings.timezone).date;
    const found = await plansForMember(supabase, memberId);
    if (found.error) return fail(found.error, found.status);

    const wanted = text(url.searchParams.get('planId'), 40);
    const asked = text(url.searchParams.get('date'), 10);
    if (asked !== null && !DATE.test(asked)) return fail('invalid_date');

    const single = asked !== null || wanted !== null;
    if (wanted && !UUID.test(wanted)) return fail('invalid_content');
    const target = wanted
      ? found.plans.find((plan) => plan.id === wanted.toLowerCase()) ?? null
      : found.plans[0] ?? null;
    // 完全沒帶參數、又還沒被放進任何計畫：這是正常的「還沒有計畫」，不是錯誤。
    if (!single && !target) {
      return json({ ok: true, today, timezone: loaded.settings.timezone, plans: [] });
    }
    if (!target) return fail('plan_not_enrolled', 403);
    if (asked !== null && asked > today) return fail('plan_day_future', 409);
    if (asked !== null && asked < target.start_date) return fail('plan_date_out_of_range', 409);

    const summary = async (plan, date) => {
      const sequence = planSequence(shelved.books, plan.start_book, plan.start_chapter);
      if (!sequence) return { error: 'bible_unavailable', status: 503 };
      const done = await planDoneRows(supabase, plan.id, memberId);
      if (done.error) return fail(done.error, done.status);
      const rows = [...done.rows];
      const byDate = new Map(rows.map((row) => [row.plan_date, row]));
      const view = date === null ? { day: null } : await planDayView({
        supabase, storage, index: shelved.index, plan, sequence, memberId, date,
      });
      if (view.error) return fail(view.error, view.status);
      // 這一頁也是補記的機會：章節早就播完了、只是還沒有人把它關掉（例如上一部手機
      // 關掉時網路斷了一下），這裡照同一個條件寫進去，會友看到的還是伺服器的說法。
      if (view.day && !byDate.has(view.day.date)) {
        const finished = await planFinishDay({ supabase, plan, memberId, day: view.day, ip });
        if (finished.done && finished.row) {
          rows.push(finished.row);
          byDate.set(finished.row.plan_date, finished.row);
        }
      }
      return {
        plan: planPublic(plan),
        stats: planStats(plan, today, rows),
        day: view.day
          ? { ...view.day, done: byDate.has(view.day.date), doneAt: byDate.get(view.day.date)?.done_at ?? null }
          : null,
        byDate,
        sequence,
        truncated: done.truncated,
      };
    };

    if (!single) {
      const items = [];
      for (const plan of found.plans) {
        const date = plan.start_date > today ? null : (today > plan.end_date ? plan.end_date : today);
        const entry = await summary(plan, date);
        if (entry.error) return fail(entry.error, entry.status);
        delete entry.byDate;
        delete entry.sequence;
        items.push(entry);
      }
      return json({ ok: true, today, timezone: loaded.settings.timezone, plans: items });
    }

    // 今天還沒開始（或已經結束在結束日那天），日期一律收進計畫的範圍內再算。
    const dayDate = target.start_date > today ? null
      : (today > target.end_date ? target.end_date : today);
    const entry = await summary(target, asked ?? dayDate);
    if (entry.error) return fail(entry.error, entry.status);
    const calendar = planCalendar(target, today, entry.byDate);
    const missed = calendar.missed.map((date) => ({ date, chapters: planBriefItems(target, entry.sequence, date) }));
    const doneDates = calendar.days.filter((item) => item.done).map((item) => item.date);
    const truncated = entry.truncated;
    delete entry.byDate;
    delete entry.sequence;
    delete entry.truncated;
    return json({
      ok: true,
      today,
      timezone: loaded.settings.timezone,
      ...entry,
      doneDates,
      truncated,
      calendar: calendar.days,
      pendingDays: calendar.pendingDays,
      missed,
    });
  }

  if (action === 'plan-listen') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const reader = await churchReader(supabase, body.memberId);
    if (reader.error) return fail(reader.error, reader.status);
    const memberId = reader.id;
    const planId = text(body.planId, 40);
    if (!planId || !UUID.test(planId)) return fail('plan_not_found', 404);
    const date = text(body.date, 10);
    if (!DATE.test(date ?? '')) return fail('invalid_date');
    const book = text(body.book, 10);
    const upperBook = typeof book === 'string' ? book.toUpperCase() : '';
    if (!BIBLE_ID.test(upperBook)) return fail('invalid_content');
    const chapter = number(body.chapter, 1, 150);
    const verse = number(body.verse, 1, 2000);
    if (chapter === null || verse === null) return fail('invalid_content');

    const loaded = await loadPlan(supabase, planId.toLowerCase());
    if (loaded.error) return fail(loaded.error, loaded.status);
    const plan = loaded.plan;
    // 暫停或已結束的計畫不收播放紀錄：這一陣子教會沒在推這個計畫。
    if (plan.status !== 'active') return fail(plan.status === 'paused' ? 'plan_paused' : 'plan_ended', 409);
    const joined = await planParticipant(supabase, plan, memberId);
    if (joined.error) return fail(joined.error, joined.status);
    if (!joined.ok) return fail('plan_not_enrolled', 403);

    const shelved = await planShelfIndex(storage);
    if (shelved.error) return fail(shelved.error, shelved.status);
    const settings = await loadSettings(supabase);
    if (settings.error) return fail(settings.error, 503);
    const today = zonedNow(settings.settings.timezone).date;
    if (date > today) return fail('plan_day_future', 409);
    if (date < plan.start_date || date > plan.end_date) return fail('plan_date_out_of_range', 409);
    const sequence = planSequence(shelved.books, plan.start_book, plan.start_chapter);
    if (!sequence) return fail('bible_unavailable', 503);
    // 只能回報「這一天該讀的那幾章」：拿別人的日子或別的書卷來刷完成，在這裡就擋掉。
    const items = planDayItems(plan, sequence, date) ?? [];
    if (!items.some((item) => item.book === upperBook && item.chapter === chapter)) {
      return fail('plan_item_mismatch', 409);
    }
    const size = await planChapterSize(storage, shelved.index, upperBook, chapter);
    if (!size) return fail('bible_unavailable', 503);
    if (verse > size.verses) return fail('invalid_content');

    const rowId = await planRowId(plan.id, memberId, date, plan.revision, upperBook, chapter);
    const existing = await loadListen(supabase, rowId);
    if (existing.error) return fail(existing.error, 503);
    const prior = existing.row;
    const at = Number(prior?.verse ?? 0);
    // 一節一節往前走；重播同一節可以（中途離開後回來就是從原來那一節繼續），跳著報不行。
    if (verse > at + 1) return fail('plan_listen_jump', 409);
    const nowMs = Date.now();
    const firstAt = prior?.first_at ?? new Date(nowMs).toISOString();
    const startedAt = Date.parse(firstAt);
    const elapsed = Number.isFinite(startedAt) ? Math.max(0, nowMs - startedAt) : 0;
    const reached = Math.max(at, verse);
    const needMs = planNeedMs(size.chars);
    // 完成是伺服器這邊算出來的：最後一節報進來了，而且自己的時鐘確實過了那麼久。
    const ended = reached >= size.verses && elapsed >= needMs;
    const rate = number(body.rate, 0.5, SPEECH_RATE_MAX);
    const row = {
      id: rowId,
      plan_id: plan.id,
      member_id: memberId,
      plan_date: date,
      revision: plan.revision,
      book: upperBook,
      chapter,
      verse: reached,
      verses: size.verses,
      chars: size.chars,
      ms: Math.max(Number(prior?.ms ?? 0), elapsed),
      rate: rate ?? 1,
      ended,
      first_at: firstAt,
      updated_at: new Date(nowMs).toISOString(),
    };
    const written = await supabase.from('plan_listen').upsert(row, { onConflict: 'id' });
    if (written.error) return fail('database_write_failed', 503);
    // 這一章剛在伺服器這邊播完了，順手看看這一天是不是也湊齊了：湊齊就自己記成完成，
    // 會友不用按任何按鈕。這一趟讀經的播放紀錄已經存好了，所以查日子這一步讀不到時
    // 不影響它，下一頁（plan-today）照樣會補上。
    let day = null;
    if (ended) {
      const view = await planDayView({
        supabase, storage, index: shelved.index, plan, sequence, memberId, date,
      });
      if (!view.error) {
        const finished = await planFinishDay({ supabase, plan, memberId, day: view.day, ip });
        day = {
          date,
          chapters: view.day.chapters.length,
          done: finished.done,
          doneAt: finished.doneAt ?? null,
          already: Boolean(finished.already),
        };
      }
    }
    return json({
      ok: true,
      record: {
        book: upperBook, chapter, at: reached, verses: size.verses, ended,
        needMs, remainingMs: ended ? 0 : Math.max(0, needMs - elapsed),
      },
      day,
    });
  }

  if (action === 'config') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    const s = loaded.settings;
    const now = zonedNow(s.timezone);
    const service = SERVICES.find((item) => item.weekday === now.weekday) ?? null;
    // The Sunday of the current week still answers when today is neither
    // gathering, because 本週已打卡 has to be read against something.
    const fallback = { open: toMinutes(s.service_start) - s.early_minutes, close: toMinutes(s.service_end) };
    const w = service ? windowOf(s, service) : fallback;
    return json({
      ok: true,
      churchName: s.church_name,
      // 「現在開放設定密碼了嗎」：認迴頁靠這一個決定要不要出現密碼那一格。
      // 這只是一個開關的狀態，不含任何密碼或金鑰，公開給還沒註冊的手機是安全的。
      memberPassOpen: memberPassWindowOn(s),
      serviceKind: service?.key ?? null,
      serviceLabel: service?.label ?? null,
      serviceDate: nearestServiceDate(service?.weekday ?? 0, now.date),
      todayDate: now.date,
      openMinutes: w.open,
      closeMinutes: w.close,
      minuteOfDay: now.minuteOfDay,
      isSunday: now.weekday === 0,
      services: SERVICES.map((item) => {
        const win = windowOf(s, item);
        return {
          key: item.key,
          label: item.label,
          short: item.short,
          weekday: item.weekday,
          start: win.start,
          end: win.end,
          openMinutes: win.open,
          closeMinutes: win.close,
        };
      }),
    });
  }

  if (action === 'register') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const enrolled = await gate('enroll');
    if (enrolled) return enrolled;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const name = cleanName(body.name, 40);
    if (!name) return fail('invalid_name');
    const wanted = cleanCategory(body.category);
    if (wanted.error) return fail(wanted.error);
    const entry = await passcodeOk(body.passcode, supabase, gate);
    if (entry.over) return entry.over;
    const existing = await supabase.from('members').select('id,name,active,pending,category,pass_enc')
      .eq('name', name).maybeSingle();
    if (existing.error) return fail('database_request_failed', 503);
    if (existing.data) {
      if (!existing.data.active) return fail('member_deactivated');
      // 2026-11-13：這一筆已經有密碼了，就得證明是他本人。走到這裡的只有一種人：
      // 這臺手機不認識他（換了手機、或從桌面圖標重新打開）。同一臺手機早就記住了
      // 編號，不會再問一次——使用者 2026-11-13 選的就是這一級。
      // 還沒設過密碼的人這一欄是空的，這段整個跳過，跟以前一模一樣。
      if (existing.data.pass_enc && !await matchMemberPass(supabase, existing.data.pass_enc, body.password)) {
        return fail('member_password_wrong', 403);
      }
      // Rows written before the confirmation step carry no pending value at
      // all, which reads as approved — nobody already registered is locked out.
      if (existing.data.pending && entry.ok) {
        const released = await supabase.from('members').update({ pending: false })
          .eq('id', existing.data.id).select('id,name').maybeSingle();
        if (released.error || !released.data) return fail('database_write_failed', 503);
      }
      // An older row can be given an identity by registering a second time; once
      // one is on file only the back office may move it.
      let category = existing.data.category ?? null;
      if (!category && typeof wanted.category === 'string') {
        const filled = await supabase.from('members').update({ category: wanted.category })
          .eq('id', existing.data.id).select('id,name,category').maybeSingle();
        if (filled.error || !filled.data) return fail('database_write_failed', 503);
        category = filled.data.category;
      }
      return json({
        ok: true,
        memberId: existing.data.id,
        name: existing.data.name,
        restored: true,
        pending: Boolean(existing.data.pending) && !entry.ok,
        category,
      });
    }
    const created = await supabase.from('members').insert({
      id: crypto.randomUUID(), name, active: true, guardian_id: null,
      pending: !entry.ok,
      category: typeof wanted.category === 'string' ? wanted.category : null,
      created_at: new Date().toISOString(),
    }).select('id,name').single();
    if (created.error || !created.data) return fail('database_write_failed', 503);
    await audit(entry.ok ? 'member_self_approved' : 'member_pending', { ip });
    return json({
      ok: true,
      memberId: created.data.id,
      name: created.data.name,
      restored: false,
      pending: !entry.ok,
      category: typeof wanted.category === 'string' ? wanted.category : null,
    });
  }

  // A child record belongs to a guardian and can only be checked in by them.
  if (action === 'register-child') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const enrolled = await gate('enroll');
    if (enrolled) return enrolled;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const guardianId = text(body.guardianId, 40);
    if (!guardianId || !UUID.test(guardianId)) return fail('invalid_member');
    const name = cleanName(body.name, 40);
    if (!name) return fail('invalid_name');
    const guardian = await supabase.from('members').select('id,name,active,guardian_id,pending')
      .eq('id', guardianId).maybeSingle();
    if (guardian.error) return fail('database_request_failed', 503);
    if (!guardian.data || !guardian.data.active) return fail('member_not_found', 404);
    if (guardian.data.guardian_id) return fail('guardian_is_child');
    // The guardian still has to be a confirmed member first; a pending phone
    // cannot grow a family list before a staff person has said yes.
    if (guardian.data.pending) return fail('pending_approval', 403);
    const family = await listChildren(supabase, guardianId);
    if (family.error) return fail(family.error, 503);
    if (family.children.length >= CHILD_LIMIT) return fail('child_limit_reached');
    const sameName = await supabase.from('members').select('id,guardian_id')
      .eq('name', name).maybeSingle();
    if (sameName.error) return fail('database_request_failed', 503);
    if (sameName.data) return fail('name_taken');
    const created = await supabase.from('members').insert({
      id: crypto.randomUUID(), name, active: true, guardian_id: guardianId,
      // A confirmed guardian is already vetted, so the child comes in with them
      // instead of waiting for a staff member on Sunday morning.
      pending: false,
      // A registered child is a child in the statistics too; there is no other
      // honest answer for somebody who cannot check in for themselves.
      category: 'child',
      created_at: new Date().toISOString(),
    }).select('id,name').single();
    if (created.error || !created.data) return fail('database_write_failed', 503);
    return json({ ok: true, childId: created.data.id, name: created.data.name });
  }

  if (action === 'member') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    const id = url.searchParams.get('memberId');
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const { data, error } = await supabase.from('members')
      .select('id,name,active,guardian_id,pending,category,pass_enc,gender,baptized').eq('id', id).maybeSingle();
    if (error) return fail('database_request_failed', 503);
    if (!data || !data.active) return fail('member_not_found', 404);
    data.pending = Boolean(data.pending);
    data.gender = data.gender ?? null;
    data.baptized = data.baptized ?? null;
    // 密文本身不給任何頁面：會友端只要知道「設過了沒有」，好決定要不要顯示那一張卡。
    const passSet = Boolean(data.pass_enc);
    delete data.pass_enc;
    let guardianName = null;
    if (data.guardian_id) {
      const guardian = await supabase.from('members').select('name').eq('id', data.guardian_id).maybeSingle();
      if (guardian.error) return fail('database_request_failed', 503);
      guardianName = guardian.data?.name ?? null;
    }
    if (data.guardian_id) {
      return json({ ok: true, member: data, passSet, guardianName, children: [] });
    }
    const family = await listChildren(supabase, id);
    if (family.error) return fail(family.error, 503);
    return json({ ok: true, member: data, passSet, guardianName: null, children: family.children });
  }

  // 2026-11-13 會友自己設定／更改密碼。第一次設定要等最高管理員按下「開始開放設定密碼」
  // （使用者點名的那道開關）；設過之後他想自己換一組隨時都可以，但要打對現在那一組。
  // 規則在 cleanMemberPass 算，這裡只是那一道牆——前端那幾顆打勾不算數。
  if (action === 'member-password') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const busy = await gate('write');
    if (busy) return busy;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const id = text(body.memberId, 40);
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const wanted = cleanMemberPass(body.password);
    if (wanted.error) return fail(wanted.error);
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    const found = await supabase.from('members').select('id,active,pass_enc').eq('id', id).maybeSingle();
    if (found.error) return fail('database_request_failed', 503);
    if (!found.data || !found.data.active) return fail('member_not_found', 404);
    const firstTime = !found.data.pass_enc;
    if (!firstTime && !await matchMemberPass(supabase, found.data.pass_enc, body.current)) {
      return fail('member_password_current', 403);
    }
    if (firstTime && !memberPassWindowOn(loaded.settings)) return fail('member_password_window', 403);
    const sealed = await sealMemberPass(supabase, wanted.password);
    if (!sealed) return fail('database_write_failed', 503);
    const written = await supabase.from('members')
      .update({ pass_enc: sealed, pass_set_at: new Date().toISOString() })
      .eq('id', id).select('id').maybeSingle();
    if (written.error || !written.data) return fail('database_write_failed', 503);
    // 只有「設過了／換了」這件事進 audit；密碼本身不落任何日誌。
    await audit('member_password_set', { ip, first: firstTime });
    return json({ ok: true, passSet: true, firstTime });
  }

  // 個人頁改自己那兩欄（性別、受洗與否）。姓名和身份不在這裡：那兩樣按舊規矩
  // 註冊時填一次、之後只有同工在後台改。值一律在這一邊驗完才寫，前端那幾顆膠囊不算數。
  if (action === 'member-profile') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const id = text(body.memberId, 40);
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const gender = cleanGender(body.gender);
    if (gender.error) return fail(gender.error);
    const baptized = cleanBaptized(body.baptized);
    if (baptized.error) return fail(baptized.error);
    const patch = {};
    if (!gender.absent) patch.gender = gender.gender;
    if (!baptized.absent) patch.baptized = baptized.baptized;
    if (!Object.keys(patch).length) return fail('invalid_profile');
    const found = await supabase.from('members').select('id,active,gender,baptized').eq('id', id).maybeSingle();
    if (found.error) return fail('database_request_failed', 503);
    if (!found.data || !found.data.active) return fail('member_not_found', 404);
    // 2026-11-25 他點名這兩欄跟姓名、身份同一個規矩：一輩子只能自己選一次，送出去之後
    // 連清掉都不行，要改只能由同工在後台走 admin/member-profile。牆寫在伺服器這一邊——
    // 個人頁那幾顆膠囊選過就消失，但那只是讓人不必去打；真正的擋是下面這兩行。
    if ('gender' in patch && (found.data.gender ?? null) !== null) return fail('gender_locked', 403);
    if ('baptized' in patch && (found.data.baptized ?? null) !== null) return fail('baptized_locked', 403);
    const written = await supabase.from('members').update(patch).eq('id', id)
      .select('id,gender,baptized').maybeSingle();
    if (written.error || !written.data) return fail('database_write_failed', 503);
    // 只留「改了哪幾欄」，改成的內容本身不進日誌（那是個人資料，不是操作紀錄）。
    await audit('member_profile_set', { ip, fields: Object.keys(patch).join(',') });
    return json({
      ok: true,
      gender: written.data.gender ?? null,
      baptized: written.data.baptized ?? null,
    });
  }

  // 會友自己在個人頁按「刪除帳號」。這比後台那條更嚴：肩上還有職務、或名下還有孩子的
  // 人一律擋下叫同工處理——前者要最高管理員先交出那一職，後者是孩子還要在家長手機上打卡。
  // 名字要照著名單再打一次，為的是讓「手滑按到」刪不掉人；設過密碼的人還要打對現在那一組。
  if (action === 'account-delete') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const tried = await gate('self_delete');
    if (tried) return tried;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const id = text(body.memberId, 40);
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const found = await supabase.from('members')
      .select('id,name,active,role,pass_enc').eq('id', id).maybeSingle();
    if (found.error) return fail('database_request_failed', 503);
    if (!found.data || !found.data.active) return fail('member_not_found', 404);
    if (found.data.role === 'super') return fail('super_protected', 403);
    if (found.data.role) return fail('role_managed_by_super', 403);
    if (cleanName(body.confirmName, 40) !== found.data.name) return fail('delete_name_mismatch');
    if (found.data.pass_enc && !await matchMemberPass(supabase, found.data.pass_enc, body.confirm)) {
      return fail('delete_needs_password', 403);
    }
    const family = await supabase.from('members').select('id').eq('guardian_id', id);
    if (family.error) return fail('database_request_failed', 503);
    if ((family.data ?? []).length) return fail('member_has_children_self', 409);
    const purged = await purgeMemberRows(supabase, [id.toLowerCase()]);
    if (purged.error) return fail(purged.error, 503);
    const gone = await supabase.from('members').delete().eq('id', id).select('id');
    if (gone.error || !gone.data) return fail('database_write_failed', 503);
    // 他若是被單獨勾過能力的人，那一筆也一起清掉，settings 才不會越攢越多對不到人的紀錄。
    const stored = await loadSettings(supabase);
    const grants = parseGrants(stored.settings?.perm_grants);
    if (grants[id.toLowerCase()]) {
      const pruned = { ...grants };
      delete pruned[id.toLowerCase()];
      await writeSetting(supabase, GRANTS_KEY, pruned);
    }
    await audit('member_self_deleted', { ip, name: found.data.name, checkins: purged.removed.checkins });
    return json({ ok: true });
  }

  if (action === 'checkin') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const memberId = text(body.memberId, 40);
    if (!memberId || !UUID.test(memberId)) return fail('invalid_member');

    const member = await supabase.from('members').select('id,name,active,guardian_id,pending')
      .eq('id', memberId).maybeSingle();
    if (member.error) return fail('database_request_failed', 503);
    if (!member.data) return fail('member_not_found', 404);
    if (!member.data.active) return fail('member_deactivated');
    if (member.data.pending) return fail('pending_approval', 403);
    // Children are checked in by their guardian, never from their own device.
    if (member.data.guardian_id) return fail('child_needs_guardian');

    const presence = await verifyPresence(body, supabase);
    if (presence.fail) return fail(presence.fail, presence.status);

    const family = await listChildren(supabase, memberId);
    if (family.error) return fail(family.error, 503);
    const byId = new Map(family.children.map((child) => [child.id, child]));
    const requested = Array.isArray(body.proxyIds) ? body.proxyIds : [];
    if (requested.length > CHILD_LIMIT) return fail('proxy_not_allowed');
    // A family is not one attendance: staff asked for the grown-ups and the
    // children to be checked in apart, because often only one side shows up.
    // Omitting the flag keeps the old all-in-one-tap behaviour.
    const includeSelf = body.includeSelf === undefined ? true : body.includeSelf;
    if (typeof includeSelf !== 'boolean') return fail('invalid_active');
    const targets = includeSelf ? [member.data] : [];
    const seen = new Set(includeSelf ? [memberId] : []);
    for (const rawId of requested) {
      const childId = typeof rawId === 'string' ? rawId : '';
      const child = byId.get(childId);
      if (!child) return fail('proxy_not_allowed');
      if (seen.has(childId)) continue;
      seen.add(childId);
      targets.push(child);
    }
    if (!targets.length) return fail('nothing_to_check_in');

    const results = [];
    for (const target of targets) {
      const written = await insertCheckin(supabase, { ...target, distanceM: presence.distance }, presence.serviceDate);
      if (written.error) return fail(written.error, 503);
      results.push({
        memberId: target.id,
        name: target.name,
        already: written.already,
        checkedInAt: written.checkedInAt,
      });
    }
    return json({
      ok: true,
      serviceDate: presence.serviceDate,
      serviceKind: presence.serviceKind,
      distanceM: presence.distance,
      results,
    });
  }

  if (action === 'my-checkins') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    const id = url.searchParams.get('memberId');
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const people = [{ id, label: null }];
    const self = await supabase.from('members').select('id,name,guardian_id').eq('id', id).maybeSingle();
    if (self.error) return fail('database_request_failed', 503);
    if (!self.data) return fail('member_not_found', 404);
    let family = { children: [] };
    if (!self.data.guardian_id) {
      family = await listChildren(supabase, id);
      if (family.error) return fail(family.error, 503);
    }
    const names = new Map([[id, self.data.name]]);
    for (const child of family.children) {
      names.set(child.id, child.name);
      people.push({ id: child.id, label: child.name });
    }
    const items = [];
    for (const person of people) {
      const { data, error } = await supabase.from('checkins')
        .select('service_date,checked_in_at,distance_m').eq('member_id', person.id)
        .order('service_date', { ascending: false }).limit(24);
      if (error) return fail('database_request_failed', 503);
      for (const row of data ?? []) {
        items.push({
          ...row,
          distance_m: row.distance_m === NO_DISTANCE ? null : row.distance_m,
          memberId: person.id,
          name: names.get(person.id) ?? '',
          serviceKind: serviceOfDay(row.service_date)?.key ?? null,
        });
      }
    }
    items.sort((a, b) => (a.service_date < b.service_date ? 1 : a.service_date > b.service_date ? -1
      : a.name.localeCompare(b.name, 'zh-Hant')));
    return json({ ok: true, items: items.slice(0, 48) });
  }

  // Members write prayer requests here, but nothing reaches this list until a
  // staff member releases it, so unreviewed text is never shown to the church.
  if (action === 'prayers') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    // 代禱內容是會友彼此負重，不是對外公告，所以同樣要在門內。
    const reader = await churchReader(supabase, url.searchParams.get('memberId'));
    if (reader.error) return fail(reader.error, reader.status);
    const { data, error } = await supabase.from('prayers')
      .select('id,title,category,body,author_name,created_at').eq('published', true)
      .order('created_at', { ascending: false }).limit(PRAYER_LIST_MAX);
    if (error) return fail('database_request_failed', 503);
    return json({ ok: true, items: (data ?? []).map(mapPrayer) });
  }

  if (action === 'pray-submit') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const throttled = await gate('pray');
    if (throttled) return throttled;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const memberId = text(body.memberId, 40);
    if (!memberId || !UUID.test(memberId)) return fail('invalid_member');
    const member = await supabase.from('members').select('id,name,active,pending')
      .eq('id', memberId).maybeSingle();
    if (member.error) return fail('database_request_failed', 503);
    if (!member.data || !member.data.active) return fail('member_not_found', 404);
    // A request from somebody still waiting to be confirmed would be text from
    // a person the church has not accepted yet.
    if (member.data.pending) return fail('pending_approval', 403);
    const content = cleanPrayer(body.text);
    if (!content) return fail('invalid_prayer');
    const now = new Date().toISOString();
    const created = await supabase.from('prayers').insert({
      id: crypto.randomUUID(),
      member_id: memberId,
      author_name: member.data.name,
      body: content,
      published: false,
      created_at: now,
      updated_at: now,
    }).select('id').single();
    if (created.error || !created.data) return fail('database_write_failed', 503);
    await audit('prayer_submitted', { ip });
    return json({ ok: true, id: created.data.id });
  }

  // The member view of voting: the topic, the options, and their own ballot.
  // No count, no percentage — those only ever leave `admin/votes`.
  if (action === 'votes') {
    if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
    const id = url.searchParams.get('memberId');
    if (!id || !UUID.test(id)) return fail('invalid_member');
    const asked = await supabase.from('members')
      .select('id,name,active,pending,guardian_id,category').eq('id', id).maybeSingle();
    if (asked.error) return fail('database_request_failed', 503);
    if (!asked.data || !asked.data.active) return fail('member_not_found', 404);
    const canVote = !asked.data.pending && !asked.data.guardian_id
      && VOTE_CATEGORIES.includes(asked.data.category);
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    const stamp = zonedStamp(loaded.settings.timezone);
    const { data, error } = await supabase.from('votes')
      .select('id,title,options,inputs,multiple,description,opens_at,closes_at,closed,held,created_at')
      .order('created_at', { ascending: false }).limit(VOTE_LIST_MAX);
    if (error) return fail('database_request_failed', 503);
    const mine = await supabase.from('ballots').select('vote_id,choice,entry,cast_at')
      .eq('member_id', id).limit(VOTE_MEMBER_BALLOT_MAX);
    if (mine.error) return fail('database_request_failed', 503);
    // 單選一題一列，複選一題可能好幾列，所以在這裡先按題目分好；
    // myChoice／myEntry 仍然取最早那一份，讓舊的單選寫法讀起來跟以前一樣。
    const byVote = new Map();
    for (const row of mine.data ?? []) {
      const list = byVote.get(row.vote_id) ?? [];
      list.push(row);
      byVote.set(row.vote_id, list);
    }
    return json({
      ok: true,
      canVote,
      category: asked.data.category ?? null,
      items: (data ?? []).map((vote) => {
        const options = voteOptions(vote);
        const rows = (byVote.get(vote.id) ?? []).slice()
          .sort((a, b) => (a.cast_at < b.cast_at ? -1 : a.cast_at > b.cast_at ? 1 : 0));
        const first = rows[0] ?? null;
        return {
          id: vote.id,
          title: vote.title,
          description: voteNote(vote),
          options,
          inputs: voteInputs(vote, options),
          multiple: voteMultiple(vote),
          opensAt: vote.opens_at,
          closesAt: vote.closes_at,
          state: voteState(vote, stamp),
          myChoice: first?.choice ?? null,
          myEntry: first?.entry ?? null,
          castAt: first?.cast_at ?? null,
          // 依選項編號排好再回，畫面才不會因為同幾秒投的票而一下 0,2 一下 2,0。
          myPicks: rows.slice().sort((a, b) => a.choice - b.choice)
            .map((row) => ({ choice: row.choice, entry: row.entry ?? null })),
        };
      }),
    });
  }

  // 一個人同一題只有「現在這一票」：先寫新的那幾列，最後才把舊的刪掉，所以改票不會出現
  // 兩票，也不會出現誰都不剩的空檔。2026-11-12 同工改的規則——截止之前會友可以一再
  // 收回重投；舊版那句「送出後不能更改、也不能撤回」由伺服器改擋成別人了（還是認會友編號，
  // 一個人只能動自己那一票）。
  if (action === 'vote-cast') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const throttled = await gate('vote');
    if (throttled) return throttled;
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const voteId = text(body.voteId, 40);
    const memberId = text(body.memberId, 40);
    if (!voteId || !UUID.test(voteId)) return fail('vote_not_found', 404);
    if (!memberId || !UUID.test(memberId)) return fail('invalid_member');
    const found = await loadVote(supabase, voteId);
    if (found.error) return fail(found.error, found.status);
    const vote = found.vote;
    const options = voteOptions(vote);
    const multiple = voteMultiple(vote);
    const inputs = voteInputs(vote, options);
    let picks;
    if (multiple) {
      const asked = cleanPicks(body.picks, options, inputs);
      if (asked.error) return fail(asked.error);
      picks = asked.list;
    } else {
      const choice = number(body.choice, 0, Math.max(0, options.length - 1));
      if (choice === null || !Number.isInteger(choice) || !options.length) return fail('invalid_choice');
      // 這一項要不要填寫、填成什麼樣，由伺服器自己看那題的規格決定；不是前端有沒有
      // 畫出輸入框。既有的投票沒有規格，走進來就是 kind 'none'，跟以前完全一樣。
      const spec = cleanEntry(inputs[choice], body.entry);
      if (spec.error) return fail(spec.error);
      picks = [{ choice, entry: spec.entry }];
    }
    const voter = await loadVoter(supabase, memberId);
    if (voter.error) return fail(voter.error, voter.status);
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    const state = voteState(vote, zonedStamp(loaded.settings.timezone));
    // 收回期間這一題由伺服器擋下來，不靠前端把按鈕藏起來：會友那邊看得到題目和
    // 自己那張票，但直接送投票請求一樣進不來（票一筆也不會寫進去）。
    if (state === 'held') return fail('vote_held');
    if (state === 'pending') return fail('vote_not_open');
    if (state === 'ended') return fail('vote_closed');
    const castAt = new Date().toISOString();
    // 這一個人這一題現有的那幾列（第一次投票時是空的）。留起來有兩個用：新票都寫好之後
    // 靠它比對出「哪幾列已經不是這一票了、該刪掉」，以及萬一中間斷掉時把原本那一票還回去。
    const before = await supabase.from('ballots')
      .select('id,vote_id,member_id,choice,entry,cast_at')
      .eq('vote_id', voteId).eq('member_id', memberId);
    if (before.error) return fail('database_request_failed', 503);
    const previous = before.data ?? [];
    const written = [];
    let stamped = castAt;
    for (const pick of picks) {
      const row = {
        id: await ballotRowId(voteId, memberId, multiple ? pick.choice : null),
        vote_id: voteId,
        member_id: memberId,
        choice: pick.choice,
        entry: pick.entry,
        cast_at: castAt,
      };
      // 蓋進去（upsert）而不是插入：改票時上一個選項那一列的 ID 是同一個，先寫新的、
      // 之後才清舊的，才不會出現「舊票已經刪了、新票還沒寫進去」那個誰都不剩的空檔。
      const saved = await supabase.from('ballots')
        .upsert(row, { onConflict: 'id' }).select('id,cast_at').single();
      if (saved.error || !saved.data) {
        // 半路失敗：這一次多寫出來的列拿掉、原本那一票原封不動還回去，回報「沒送出去」。
        // 會友看到的是「剛剛那一次沒有改到」，他那一票還在，不會變成空白。
        const added = written.filter((id) => !previous.some((old) => old.id === id));
        if (added.length) await supabase.from('ballots').delete().in('id', added);
        for (const old of previous) {
          await supabase.from('ballots').upsert(old, { onConflict: 'id' });
        }
        return fail('database_write_failed', 503);
      }
      if (written.length === 0) stamped = saved.data.cast_at;
      written.push(row.id);
    }
    // 複選從三項改成一項、或單選換了選項，多出來的舊列到這裡才刪：這個人同一題永遠只有
    // 剛剛寫進去的那幾列，票數按最後那一票算。
    const stale = previous.map((old) => old.id).filter((id) => !written.includes(id));
    if (stale.length) {
      const removed = await supabase.from('ballots').delete().in('id', stale);
      if (removed.error) return fail('database_write_failed', 503);
    }
    await audit('ballot_cast', {
      ip,
      voteId,
      filled: picks.some((pick) => pick.entry !== null),
      picks: picks.length,
    });
    return json(multiple
      ? { ok: true, voteId, picks, castAt: stamped }
      : { ok: true, voteId, choice: picks[0].choice, entry: picks[0].entry, castAt: stamped });
  }

  // 第一次設定（FIRST RUN）：還沒有任何一組密碼時只能用一次，設的是所有同工共用的那一組。
  // 最高管理員那一組不在這裡設——它要連名字一起給，走下面的 admin/super-bootstrap。
  if (action === 'admin/claim') {
    if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
    const tried = await gate('claim');
    if (tried) return tried;
    const loaded = await loadSettings(supabase);
    if (loaded.error) return fail(loaded.error, 503);
    if (loaded.settings.worker_hash) return fail('admin_already_configured', 403);
    const { body, error } = await readBody(request);
    if (error) return fail(error);
    const passcode = text(body.passcode, PASSCODE_MAX, PASSCODE_MIN);
    if (!passcode) return fail('invalid_passcode');
    const writeError = await saveWorkerPasscode(supabase, passcode);
    if (writeError) return fail(writeError, 503);
    await audit('passcode_claimed', { ip });
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- staff
  // Everything below is a staff route. Whether a caller is staff, and which of
  // the two passwords opened the door, comes from the server-side passcode alone
  // — never from anything the browser claims. Hiding a button is not what
  // protects these, so the tier check runs before any route is reached.
  if (typeof action === 'string' && action.startsWith('admin/')) {
    const staff = await requireStaff(request, supabase, action);
    if (staff.denied) return staff.denied;

    if (action === 'admin/session') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      // 後台用這一問決定該畫哪一種介面；真正的權限還是每一趟進來都重查一次。
      // 回傳的是「伺服器認定你能到哪」，頁面只照它畫，不做判斷。
      // tier 現在只有兩種：super（最高管理員）與 staff（同工那一組密碼進來的）。
      // caps 是「你現在能用哪幾頁」的清單（最高管理員為 null＝全部都能用）；
      // granted 告訴畫面這一份是最高管理員特別勾的，還是這一級的預設。
      return json({
        ok: true,
        tier: staff.tier,
        role: staff.role,
        role2: staff.role2 ?? '',
        claimed: staff.claimed,
        granted: staff.granted,
        caps: staff.tier === 'super' ? null : staff.caps ?? null,
        actorName: staff.actor?.name ?? null,
      });
    }

    if (['admin/slides', 'admin/notices', 'admin/events'].includes(action)) {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      return readChurchContent(action, url, supabase, storage);
    }
    if (CONTENT_WRITES.has(action)) {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      return writeChurchContent(action, request, url, supabase, storage, staff);
    }

    if (action === 'admin/week') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const requested = url.searchParams.get('serviceDate');
      if (requested !== null && !DATE.test(requested)) return fail('invalid_date');
      const kind = url.searchParams.get('kind');
      if (kind !== null && !SERVICE_BY_KEY.has(kind)) return fail('invalid_service_kind');
      // The date decides which gathering this is; 上一週／下一週 keeps the
      // weekday, so stepping back seven days stays inside the same report.
      const serviceDate = requested
        ?? nearestServiceDate((SERVICE_BY_KEY.get(kind) ?? SERVICES[0]).weekday, zonedNow(loaded.settings.timezone).date);
      const service = serviceOfDay(serviceDate);
      if (!service) return fail('not_service_date');
      const members = await listMembers(supabase, false);
      if (members.error) return fail(members.error, 503);
      const rows = await supabase.from('checkins')
        .select('member_id,checked_in_at,distance_m').eq('service_date', serviceDate)
        .order('checked_in_at', { ascending: true });
      if (rows.error) return fail(rows.error, 503);
      const byMember = new Map((rows.data ?? []).map((c) => [c.member_id, c]));
      const distanceFor = (id) => {
        const stored = byMember.get(id).distance_m;
        return stored === NO_DISTANCE ? null : stored;
      };
      return json({
        ok: true,
        serviceDate,
        serviceKind: service.key,
        serviceLabel: service.label,
        serviceShort: service.short,
        window: windowOf(loaded.settings, service),
        present: members.members.filter((m) => byMember.has(m.id)).map((m) => ({
          ...m, checkedInAt: byMember.get(m.id).checked_in_at, distanceM: distanceFor(m.id),
        })),
        absent: members.members.filter((m) => !byMember.has(m.id)),
      });
    }

    if (action === 'admin/month') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const month = url.searchParams.get('month');
      if (!MONTH.test(month ?? '')) return fail('invalid_month');
      const kind = url.searchParams.get('kind');
      if (kind !== null && !SERVICE_BY_KEY.has(kind)) return fail('invalid_service_kind');
      const service = SERVICE_BY_KEY.get(kind) ?? SERVICES[0];
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const members = await listMembers(supabase, false);
      if (members.error) return fail(members.error, 503);
      const { data, error } = await supabase.from('checkins')
        .select('member_id,service_date').gte('service_date', `${month}-01`)
        .lte('service_date', `${month}-31`).order('service_date', { ascending: true });
      if (error) return fail('database_request_failed', 503);
      let days = [];
      let cursor = nearestServiceDate(service.weekday, `${month}-01`);
      if (cursor.slice(0, 7) !== month) cursor = addDays(cursor, 7);
      while (cursor.slice(0, 7) === month) { days.push(cursor); cursor = addDays(cursor, 7); }
      // Friday and Sunday rows both arrive here; only the selected gathering's
      // dates belong in this table.
      const wanted = new Set(days);
      const tally = new Map();
      for (const row of data ?? []) {
        if (!wanted.has(row.service_date)) continue;
        const dates = tally.get(row.member_id) ?? [];
        dates.push(row.service_date);
        tally.set(row.member_id, dates);
      }
      const rows = members.members.map((m) => ({
        memberId: m.id,
        name: m.name,
        category: m.category ?? null,
        attended: tally.get(m.id)?.length ?? 0,
        dates: tally.get(m.id) ?? [],
      })).sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name, 'zh-Hant'));
      return json({
        ok: true,
        month,
        days,
        serviceKind: service.key,
        serviceLabel: service.label,
        serviceShort: service.short,
        window: windowOf(loaded.settings, service),
        rows,
      });
    }

    if (action === 'admin/members') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const members = await listMembers(supabase, true, true);
      if (members.error) return fail(members.error, 503);
      return json({ ok: true, members: members.members });
    }

    // ------------------------------------------------------ 人員與權限
    // 角色綁在會友帳號上（members.role），不是另一張能隨便增刪的表：這樣一個人
    // 只有一個身分，帳號停用時權限跟著停，名單上不會出現查無此人的管理員。
    if (action === 'admin/roles') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const { data, error } = await supabase.from('members')
        .select('id,name,category,active,pending,role').order('created_at', { ascending: true });
      if (error) return fail('database_request_failed', 503);
      // 這一個人被特別勾了哪幾項、有沒有第二個身分，都從 perm_grants 那筆讀回來併在名單上，
      // 「人員與權限」那一頁才顯示得出「他現在能做什麼」；沒有紀錄的人一併留 null，
      // 代表照這一級的預設，前端不會把沒勾過的人顯示成「一項都沒有」。
      const grants = parseGrants((await loadSettings(supabase)).settings?.perm_grants);
      return json({
        ok: true,
        members: (data ?? []).map((m) => ({
          ...m,
          role2: grants[m.id]?.role2 ?? '',
          caps: grants[m.id]?.caps ?? null,
        })),
      });
    }

    // 最高管理員一對一指定「這個人能做什麼」，以及他有沒有第二個身分。
    // 寫進 settings 的 perm_grants 那一筆（不動資料庫結構），要當場再打一次最高管理員密碼，
    // 這一條 route 本身列在 SUPER_ONLY_ACTIONS，所以同工就算手上有共用的那一組密碼也碰不到。
    // 2026-11-27 起它不再要求當場再打一次密碼（他點名要的是「不要一直叫我重打」），
    // 但每一筆異動照樣寫進「操作紀錄」。
    if (action === 'admin/perms-save') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      if (!Array.isArray(body.caps)) return fail('invalid_caps');
      if (body.caps.length > CAPABILITIES.length) return fail('invalid_caps');
      if (!ROLE2_VALUES.includes(body.role2) && body.role2 !== '') return fail('invalid_role2');
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      // 最高管理員本人本來就能用全部頁面，不需要、也不能被勾（勾了反而像把他的權限縮小）。
      if (found.member.role === 'super') return fail('super_no_grant', 403);
      if (body.role2 === found.member.role) return fail('role2_same', 403);
      const caps = [...new Set(body.caps.map((key) => String(key)))]
        .filter((key) => CAP_ROUTES.has(key));
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const next = { ...parseGrants(loaded.settings.perm_grants) };
      if (!next[id] && Object.keys(next).length >= GRANTS_MAX) return fail('too_many_grants', 403);
      if (caps.length || body.role2) next[id] = { caps, role2: body.role2 };
      else delete next[id];   // 一項都沒勾、也沒有第二身分：等於回到「照這一級的預設」
      const written = await writeSetting(supabase, GRANTS_KEY, next);
      if (written) return fail('database_write_failed', 503);
      const labels = caps.map((key) => CAPABILITIES.find(([one]) => one === key)[1]);
      const detail = (labels.length
        ? `能做：${labels.join('、')}`
        : body.role2 ? '能力照這一級預設（只設第二身分）' : '改回照這一級預設')
        + (body.role2 ? `｜第二身分：${ROLE_NAMES[body.role2]}` : '');
      await logAction(supabase, staff, 'perms_grant', { id, name: found.member.name }, detail);
      await audit('perms_saved', { ip });
      return json({
        ok: true,
        member: { id, name: found.member.name, role: found.member.role, role2: body.role2, caps },
      });
    }

    // 任命：把一個已經確認過的會友設成同工或打卡同工（差別只在預設能做哪幾頁）。
    // 最高管理員這一職不靠這條 route 給出去，只能走下面的「設為最高管理員／移交」。
    if (action === 'admin/role-grant') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      if (body.role === 'super') return fail('super_use_add', 403);
      if (!ROLE_VALUES.includes(body.role)) return fail('invalid_role');
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      const updated = await supabase.from('members').update({ role: body.role })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (updated.error || !updated.data) return fail('database_write_failed', 503);
      // 主職務改成了跟他第二個身分一樣，那第二個身分就沒有意義了（兩個一樣的身分在畫面上
      // 也講不通），順手把那一欄清掉。勾選的能力清單維持不動。
      const current = parseGrants((await loadSettings(supabase)).settings?.perm_grants);
      if (current[id]?.role2 === body.role) {
        const next = { ...current };
        delete next[id];
        if (current[id].caps) next[id] = { caps: current[id].caps, role2: '' };
        await writeSetting(supabase, GRANTS_KEY, next);
      }
      await logAction(supabase, staff, 'role_grant', updated.data, body.role);
      await audit('role_granted', { ip });
      return json({ ok: true, member: updated.data });
    }

    // 撤銷：把角色拿掉，帳號本身留著（他還是會友，只是不再有後台）。
    if (action === 'admin/role-revoke') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      if (found.member.role === 'super') return fail('super_use_remove', 403);
      // 自己把角色撤掉等於自己關掉自己的後台，真要做到只能走上面的「移交」或「取消這一職」。
      if (staff.actor && staff.actor.id === id) return fail('role_self_revoke', 403);
      const updated = await supabase.from('members').update({ role: null })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'role_revoke', updated.data, found.member.role ?? '');
      await audit('role_revoked', { ip });
      return json({ ok: true, member: updated.data });
    }

    // 第一次指派：只在還沒有最高管理員時能用，一次同時把「誰」和「他的密碼」定下來。
    // 先寫密碼再改角色——萬一第二次寫入失敗，制度還沒啟動、後台照舊可進，重試一次就好；
    // 反過來就會出現「已啟動但沒有人能進入最高管理員這一級」的死局。
    if (action === 'admin/super-bootstrap') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      if (staff.claimed) return fail('super_already_configured', 403);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const passcode = text(body.passcode, PASSCODE_MAX, PASSCODE_MIN);
      if (!passcode) return fail('invalid_passcode');
      const current = await loadSettings(supabase);
      if (current.error) return fail(current.error, 503);
      if (await matchesSomeTier(passcode, current.settings, ['staff'])) return fail('same_as_shared');
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      const saved = await saveSuperPasscode(supabase, passcode);
      if (saved) return fail(saved, 503);
      const updated = await supabase.from('members').update({ role: 'super' })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (updated.error || !updated.data) {
        await audit('super_bootstrap_role_failed', { ip });
        return fail('database_write_failed', 503);
      }
      await logAction(supabase, staff, 'super_bootstrap', updated.data, '');
      await audit('super_bootstrapped', { ip });
      return json({ ok: true, member: updated.data });
    }

    // 移交：最高管理員換人，舊的這幾位一律降成同工（後台還進得去），不會無預警被關在門外。
    // 三道保險：先升新的、再降舊的、降失敗就把升回去，任何一刻都至少有一位 super。
    if (action === 'admin/super-transfer') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      if (staff.actor && staff.actor.id === id) return fail('already_super');
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      const current = await findSupers(supabase);
      if (current.error) return fail(current.error, 503);
      if (current.supers.some((one) => one.id === id)) return fail('already_super');
      const outgoing = current.supers.filter((one) => one.id !== id);
      const promoted = await supabase.from('members').update({ role: 'super' })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (promoted.error || !promoted.data) return fail('database_write_failed', 503);
      for (const one of outgoing) {
        const demoted = await supabase.from('members').update({ role: 'manager' })
          .eq('id', one.id).select('id').maybeSingle();
        if (demoted.error || !demoted.data) {
          await supabase.from('members').update({ role: found.member.role ?? null }).eq('id', id);
          return fail('database_write_failed', 503);
        }
      }
      await logAction(supabase, staff, 'super_transfer', promoted.data,
        outgoing.map((one) => one.name).join('、'));
      await audit('super_transferred', { ip });
      return json({ ok: true, member: promoted.data });
    }

    // 多加一位最高管理員（教會要的「共兩個人」）：只有這一級自己做得到，
    // 而且當場要再打一次密碼。新的一位用的是同一組最高管理員密碼，差別在名字——
    // 進後台要報自己的名字，操作紀錄也是按名字留底的。
    if (action === 'admin/super-add') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      if (!staff.claimed) return fail('super_bootstrap_first', 403);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const current = await findSupers(supabase);
      if (current.error) return fail(current.error, 503);
      if (current.supers.some((one) => one.id === id)) return fail('already_super');
      if (current.supers.length >= SUPER_MAX) return fail('super_limit', 403);
      const found = await memberForRole(supabase, id);
      if (found.error) return fail(found.error, found.status ?? 503);
      const updated = await supabase.from('members').update({ role: 'super' })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (updated.error || !updated.data) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'super_add', updated.data,
        current.supers.map((one) => one.name).join('、'));
      await audit('super_added', { ip });
      return json({ ok: true, member: updated.data, supers: [...current.supers.map((one) => one.name), updated.data.name] });
    }

    // 退一位：降成同工（後台還能用，只是不能再動權限與密碼）。
    // 最後一位不給退——不然整個後台會沒有任何人在這一級，誰也任命不了。
    if (action === 'admin/super-remove') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const current = await findSupers(supabase);
      if (current.error) return fail(current.error, 503);
      const target = current.supers.find((one) => one.id === id);
      if (!target) return fail('super_not_one', 409);
      if (current.supers.length <= 1) return fail('super_last_one', 403);
      const updated = await supabase.from('members').update({ role: 'manager' })
        .eq('id', id).select('id,name,role').maybeSingle();
      if (updated.error || !updated.data) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'super_remove', updated.data,
        current.supers.filter((one) => one.id !== id).map((one) => one.name).join('、'));
      await audit('super_removed', { ip });
      return json({ ok: true, member: updated.data, supers: current.supers.filter((one) => one.id !== id).map((one) => one.name) });
    }

    // 換最高管理員密碼：只有這一級自己能改，同工那一組改不了（req. 3）。
    if (action === 'admin/super-password') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const passcode = text(body.passcode, PASSCODE_MAX, PASSCODE_MIN);
      if (!passcode) return fail('invalid_passcode');
      const current = await loadSettings(supabase);
      if (current.error) return fail(current.error, 503);
      if (await matchesSomeTier(passcode, current.settings, ['staff'])) return fail('same_as_shared');
      const saved = await saveSuperPasscode(supabase, passcode);
      if (saved) return fail(saved, 503);
      await logAction(supabase, staff, 'super_password_changed', {}, '');
      await audit('super_passcode_changed', { ip });
      return json({ ok: true });
    }

    // 操作紀錄：只有最高管理員看得全。這裡只讀不寫，寫入散在下面各條敏感 route。
    // 只看「權限與密碼那一類」的異動（actor_role 是 super 或制度啟動前的 shared），
    // 日常那七件（補打卡、發消息、辦投票……）走旁邊的 admin/activity，兩頁不會互相淹掉。
    if (action === 'admin/logs') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const { data, error } = await supabase.from('admin_logs')
        .select('id,created_at,actor_name,actor_role,action,target_name,target_id,detail')
        .in('actor_role', ['super', 'shared'])
        .order('created_at', { ascending: false }).limit(LOG_ROWS_MAX);
      if (error) return fail('database_request_failed', 503);
      return json({ ok: true, items: data ?? [] });
    }

    // 人員動態：同工們今天做了哪些會改到東西的事，最新在前。
    // 同一張 admin_logs、同樣只讀不寫；這一頁也只有最高管理員看得到（SUPER_ONLY_ACTIONS）。
    if (action === 'admin/activity') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const { data, error } = await supabase.from('admin_logs')
        .select('id,created_at,actor_name,actor_role,action,target_name,target_id,detail')
        .in('actor_role', ['manager', 'checker'])
        .order('created_at', { ascending: false }).limit(LOG_ROWS_MAX);
      if (error) return fail('database_request_failed', 503);
      return json({ ok: true, items: data ?? [] });
    }

    // A staff member registers somebody on their behalf: a newcomer whose phone
    // cannot manage the form, or an elder signed up at the counter. These rows
    // arrive already confirmed — the person typing them in is the confirmation.
    if (action === 'admin/register') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const name = cleanName(body.name, 40);
      if (!name) return fail('invalid_name');
      const wanted = cleanCategory(body.category);
      if (wanted.error || wanted.absent) return fail('invalid_category');
      const taken = await supabase.from('members').select('id,name,active').eq('name', name).maybeSingle();
      if (taken.error) return fail('database_request_failed', 503);
      if (taken.data) return fail(taken.data.active ? 'name_taken' : 'member_deactivated');
      const created = await supabase.from('members').insert({
        id: crypto.randomUUID(), name, active: true, guardian_id: null, pending: false,
        category: wanted.category,
        created_at: new Date().toISOString(),
      }).select('id,name,category,created_at').single();
      if (created.error || !created.data) return fail('database_write_failed', 503);
      await audit('member_registered_by_staff', { ip });
      return json({ ok: true, member: created.data });
    }

    // The identity a member chose can be wrong (a youth who picked 兒童); this is
    // the one tap that moves a person between the three groups.
    if (action === 'admin/member-category') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const wanted = cleanCategory(body.category);
      if (wanted.error || wanted.absent) return fail('invalid_category');
      const updated = await supabase.from('members')
        .update({ category: wanted.category }).eq('id', id).select('id,name,category').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('member_not_found', 404);
      await audit('member_category_changed', { ip });
      return json({ ok: true, member: updated.data });
    }

    // 會友那一邊的性別與受洗只能自己選一次（見 member-profile 那兩道牆）；
    // 選錯、後來受洗了、或根本不想填，都從這裡由同工動手改。這一條沒有次數限制，
    // 也收 null 把這一欄清回空白——兩欄本來就可空白。誰能進後台這一格跟「改身份」同一排。
    if (action === 'admin/member-profile') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const gender = cleanGender(body.gender);
      if (gender.error) return fail(gender.error);
      const baptized = cleanBaptized(body.baptized);
      if (baptized.error) return fail(baptized.error);
      const patch = {};
      if (!gender.absent) patch.gender = gender.gender;
      if (!baptized.absent) patch.baptized = baptized.baptized;
      if (!Object.keys(patch).length) return fail('invalid_profile');
      const updated = await supabase.from('members')
        .update(patch).eq('id', id).select('id,name,gender,baptized').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('member_not_found', 404);
      await audit('member_profile_by_staff', { ip, fields: Object.keys(patch).join(',') });
      return json({ ok: true, member: updated.data });
    }

    // How often one person shows up: the Sundays they could have come divided
    // into the Sundays they actually did. The window opens at their own signup.
    if (action === 'admin/rate') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const computed = await rateTable(supabase, url.searchParams.get('period'), url.searchParams.get('kind'));
      if (computed.error) return fail(computed.error, computed.status ?? 503);
      return json({ ok: true, ...computed });
    }

    // The same table as a file, so it can be opened in Google 試算表 by hand.
    if (action === 'admin/rate.csv') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const computed = await rateTable(supabase, url.searchParams.get('period'), url.searchParams.get('kind'));
      if (computed.error) return fail(computed.error, computed.status ?? 503);
      // 轉義規則三份匯出共用同一條（csvCell），這一張表的寫法才不會跟另兩份漂移。
      const cell = csvCell;
      const label = (key) => CATEGORY_LABELS[key] ?? '未選';
      const meeting = computed.serviceShort;
      const lines = [['姓名', '身份', `可參加${meeting}數`, `出席${meeting}數`, '打卡率(%)'].map(cell).join(',')];
      for (const row of computed.rows) {
        lines.push([row.name, label(row.category), row.eligible, row.attended, row.rate].map(cell).join(','));
      }
      lines.push([]);
      lines.push(['統計聚會', computed.serviceLabel].map(cell).join(','));
      lines.push(['統計期間', `${computed.from} ~ ${computed.to}`].map(cell).join(','));
      lines.push([`${meeting}數`, computed.dayCount].map(cell).join(','));
      lines.push(['總人數', computed.totalMembers].map(cell).join(','));
      lines.push(['兒童', computed.headcount.child].map(cell).join(','));
      lines.push(['青年', computed.headcount.youth].map(cell).join(','));
      lines.push(['大人', computed.headcount.adult].map(cell).join(','));
      lines.push(['未選', computed.headcount.unset].map(cell).join(','));
      lines.push(['全堂打卡率(%)', computed.overallRate].map(cell).join(','));
      await logActivity(supabase, staff, 'data_exported', { name: '打卡率表' }, `${computed.period}`);
      await audit('rate_csv_exported', { ip, rows: computed.rows.length });
      return new Response(`\uFEFF${lines.join('\r\n')}`, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-disposition': `attachment; filename="attendance-rate-${computed.serviceKind}-${computed.period}.csv"`,
        },
      });
    }

    if (action === 'admin/member-active') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      if (typeof body.active !== 'boolean') return fail('invalid_active');
      // 停用一個「有職務的人」等於撤他的權，那是最高管理員的工作；同工
      // 照舊能停用一般會友。最高管理員自己那一欄更誰都停不了，免得整間教會失去制度。
      const found = await supabase.from('members').select('id,name,role').eq('id', id).maybeSingle();
      if (found.error) return fail('database_request_failed', 503);
      if (!found.data) return fail('member_not_found', 404);
      if (found.data.role === 'super') return fail('super_protected', 403);
      if (found.data.role && staff.tier !== 'super') return fail('role_managed_by_super', 403);
      const updated = await supabase.from('members').update({ active: body.active })
        .eq('id', id).select('id,name,active').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('member_not_found', 404);
      await logAction(supabase, staff, body.active ? 'member_activated' : 'member_deactivated',
        found.data, found.data.role ?? '');
      await audit('member_active_changed', { ip });
      return json({ ok: true, member: updated.data });
    }

    // -------------------------------------------------- 會友的密碼（2026-11-13）
    // 名單上那一欄「設過了沒有」。這一條只有狀態：金鑰與密文都留在伺服器那一邊，
    // 要把內容解開得走 admin/member-pass-show（再打一次自己的密碼、每一趟都留底）。
    if (action === 'admin/member-pass') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const { data, error } = await supabase.from('members')
        .select('id,name,category,active,pending,pass_enc,pass_set_at')
        .order('created_at', { ascending: true });
      if (error) return fail('database_request_failed', 503);
      const items = (data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category ?? null,
        active: row.active !== false,
        pending: Boolean(row.pending),
        passSet: Boolean(row.pass_enc),
        passSetAt: row.pass_set_at ?? null,
      }));
      return json({ ok: true, items });
    }

    // 教會 2026-11-13 點名的那一個能力：同工看得到大家的密碼。
    // 這一條就是它的代價與補救：要當場再打一次自己的密碼、每一趟都寫進操作紀錄、
    // 而且只在有人真的按下「顯示全部密碼」時才解開（頁面平常只看到圓點）。
    // 存的是可還原的密文，所以拿到資料庫與金鑰的人等於拿到全部密碼——這件事
    // 在《主日打卡規則.md》那一節寫得清清楚楚，不是藏在這裡不說。
    if (action === 'admin/member-pass-show') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const only = typeof body.memberId === 'string' && body.memberId ? body.memberId : '';
      if (only && !UUID.test(only)) return fail('invalid_member');
      const found = only
        ? await supabase.from('members').select('id,name,pass_enc').eq('id', only)
        : await supabase.from('members').select('id,name,pass_enc').order('created_at', { ascending: true });
      if (found.error) return fail('database_request_failed', 503);
      const items = [];
      for (const row of found.data ?? []) {
        items.push({
          id: row.id,
          name: row.name,
          // 沒設過的、以及金鑰換過解不開的，都是 null：頁面顯示「未設定」。
          password: row.pass_enc ? await openMemberPass(supabase, row.pass_enc) : null,
        });
      }
      if (only && !items.length) return fail('member_not_found', 404);
      const opened = items.filter((item) => item.password !== null).length;
      // 留底只講「解開了幾位」，絕不會寫進密碼本身。
      await logAction(supabase, staff, 'member_pass_viewed',
        only ? { id: only, name: items[0].name } : {}, `解開 ${opened} 位`);
      await audit('member_pass_viewed', { ip, rows: opened });
      return json({ ok: true, items });
    }

    // 忘記密碼時的那一條路：同工當面替他設一組新的。這一條不受視窗限制（救急用），
    // 存進去立刻生效，舊的那一組同時失效。
    if (action === 'admin/member-pass-set') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const wanted = cleanMemberPass(body.password);
      if (wanted.error) return fail(wanted.error);
      const found = await supabase.from('members').select('id,name,role').eq('id', id).maybeSingle();
      if (found.error) return fail('database_request_failed', 503);
      if (!found.data) return fail('member_not_found', 404);
      // 最高管理員本人的密碼只能由他自己那一頁改（admin/super-password）：
      // 任何一位拿到名單的同工都不能動到最高管理員那一組，否則那道牆就形同虛設。
      if (found.data.role === 'super' && staff.tier !== 'super') return fail('super_protected', 403);
      const sealed = await sealMemberPass(supabase, wanted.password);
      if (!sealed) return fail('database_write_failed', 503);
      const written = await supabase.from('members')
        .update({ pass_enc: sealed, pass_set_at: new Date().toISOString() })
        .eq('id', id).select('id').maybeSingle();
      if (written.error || !written.data) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'member_pass_reset', found.data, '代設新密碼');
      await audit('member_pass_reset', { ip });
      return json({ ok: true, passSet: true });
    }

    // 那一顆開關：開始開放設定密碼／先暫停。只有最高管理員碰得到，
    // 而且每次按都要再打一次自己的密碼（SUPER_ONLY_ACTIONS＋CONFIRM_ACTIONS）。
    // 「暫停」只是讓會友自己第一次設定那條路暫時走不到；已經設過的人照樣能換自己的，
    // 同工替人代設也照樣能用，否則暫停那一天剛好忘記密碼的人就沒人能救他。
    if (action === 'admin/pass-window') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      if (typeof body.open !== 'boolean') return fail('invalid_active');
      const nowIso = new Date().toISOString();
      if (await writeSetting(supabase, MEMBER_PASS_WINDOW_KEY, body.open)) {
        return fail('database_write_failed', 503);
      }
      // 第一次打開時留一個時間點，讓後面「開放很久了還有人沒設」這件事查得到。
      if (body.open) {
        const loaded = await loadSettings(supabase);
        if (!loaded.error && !loaded.settings[MEMBER_PASS_OPENED_KEY]) {
          await writeSetting(supabase, MEMBER_PASS_OPENED_KEY, nowIso);
        }
      }
      await logAction(supabase, staff, body.open ? 'member_pass_opened' : 'member_pass_paused',
        {}, body.open ? '會友可以自己設密碼了' : '暫時不能第一次設定');
      await audit(body.open ? 'member_pass_window_open' : 'member_pass_window_pause', { ip });
      return json({ ok: true, open: body.open });
    }

    // The one tap that turns a newcomer from "waiting" into a member who can
    // check in. Refusing somebody is 停用 or 刪除, which already exist.
    if (action === 'admin/member-approve') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const updated = await supabase.from('members').update({ pending: false })
        .eq('id', id).select('id,name,pending').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('member_not_found', 404);
      await logActivity(supabase, staff, 'member_approved', { id, name: updated.data.name }, '');
      await audit('member_approved', { ip });
      return json({ ok: true, member: updated.data });
    }

    // Removing a person for good, unlike 停用. Their check-in rows go with them
    // so the reports cannot keep a name that no longer exists in the roster.
    if (action === 'admin/member-delete') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const found = await supabase.from('members').select('id,name,role,guardian_id').eq('id', id).maybeSingle();
      if (found.error) return fail('database_request_failed', 503);
      if (!found.data) return fail('member_not_found', 404);
      const family = await supabase.from('members').select('id,name,role,active').eq('guardian_id', id);
      if (family.error) return fail('database_request_failed', 503);
      const children = family.data ?? [];
      if (children.length && body.includeChildren !== true) return fail('member_has_children', 409);
      // 刪掉一個有職務的人，等於把他的帳號與權限一起抹掉，連帶跟著他的一家人。
      // 所以這條跟停用同一個規矩：最高管理員本人誰都刪不了，有職務的只有最高管理員能刪。
      const targets = [found.data, ...children];
      if (targets.some((row) => row.role === 'super')) return fail('super_protected', 403);
      if (targets.some((row) => row.role) && staff.tier !== 'super') return fail('role_managed_by_super', 403);
      const purged = await purgeMemberRows(supabase, targets.map((target) => target.id));
      if (purged.error) return fail(purged.error, 503);
      const removed = { members: 0, checkins: purged.removed.checkins };
      for (const target of targets) {
        const person = await supabase.from('members').delete().eq('id', target.id).select('id');
        if (person.error) return fail('database_write_failed', 503);
        removed.members += (person.data ?? []).length;
      }
      // 人被刪掉了，他那一筆「被勾了哪幾項」也一起清掉，settings 裡才不會越攢越多
      // 對不到人的紀錄。清不掉不影響任何事（那個人已經不在名單上，本來就進不來）。
      const stored = await loadSettings(supabase);
      const grants = parseGrants(stored.settings?.perm_grants);
      if (targets.some((target) => grants[target.id])) {
        const pruned = { ...grants };
        for (const target of targets) delete pruned[target.id];
        await writeSetting(supabase, GRANTS_KEY, pruned);
      }
      await audit('members_deleted', { ip, members: removed.members, checkins: removed.checkins });
      await logAction(supabase, staff, 'member_deleted', found.data,
        `刪掉 ${removed.members} 個帳號（含子女）、${removed.checkins} 筆打卡`);
      return json({
        ok: true,
        name: found.data.name,
        deletedMemberIds: targets.map((target) => target.id),
        removedMembers: removed.members,
        removedCheckins: removed.checkins,
      });
    }

    // Staff back-filling. Since 2026-10-18 the staff member decides **who** came
    // and **which** gathering, from anywhere and at any time: the passcode and the
    // audit line are what protect this, not the clock or GPS. Members' own
    // check-in (`checkin`) still keeps the window and the geofence.
    if (action === 'admin/checkin') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.memberId, 40);
      if (!id || !UUID.test(id)) return fail('invalid_member');
      const member = await supabase.from('members').select('id,name,active,pending,created_at').eq('id', id).maybeSingle();
      if (member.error) return fail('database_request_failed', 503);
      if (!member.data) return fail('member_not_found', 404);
      if (!member.data.active) return fail('member_deactivated');
      if (member.data.pending) return fail('pending_approval', 403);
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const today = zonedNow(loaded.settings.timezone).date;
      // A client that names no gathering gets the most recent one of either kind.
      const requested = text(body.serviceDate, 10);
      const serviceDate = requested ?? (
        nearestServiceDate(0, today) > nearestServiceDate(5, today)
          ? nearestServiceDate(0, today) : nearestServiceDate(5, today)
      );
      const service = serviceOfDay(serviceDate);
      if (!service) return fail('invalid_service_date');
      // Back-filling a gathering that has not happened yet is not a mistake an
      // honest staff device can make, so it is refused outright.
      if (serviceDate > today) return fail('service_date_in_future');
      const joined = String(member.data.created_at ?? '').slice(0, 10);
      if (joined && serviceDate < joined) return fail('member_not_registered_yet');
      // Location is now optional here: whatever the device sends is recorded as
      // information, but being far away (or silent) no longer blocks the tap.
      const lat = number(body.latitude, -90, 90);
      const lng = number(body.longitude, -180, 180);
      const distance = (lat === null || lng === null || (lat === 0 && lng === 0))
        ? null : haversineM(round6(lat), round6(lng), loaded.settings.latitude, loaded.settings.longitude);
      const written = await insertCheckin(supabase, { ...member.data, distanceM: distance }, serviceDate);
      if (written.error) return fail(written.error, 503);
      await logActivity(supabase, staff, 'checkin_marked',
        { id, name: member.data.name }, `${serviceDate}${written.already ? '（重複點，已有紀錄）' : ''}`);
      await audit('staff_backfill', { ip, memberId: id, serviceDate, distance, already: written.already });
      return json({
        ok: true,
        name: member.data.name,
        already: written.already,
        serviceDate,
        serviceKind: service.key,
        checkedInAt: written.checkedInAt,
      });
    }

    if (action === 'admin/settings') {
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      if (method === 'GET') {
        // 只有「有沒有設定」這一件事會回給設定頁；雜湊與鹽本身永遠不出口。
        // superNames 是名單上那幾位的名字（不是密碼），設定頁與「人員與權限」都要靠它
        // 決定顯示「指派第一位」還是「加一位／改他的密碼」。
        const who = await findSupers(supabase);
        if (who.error) return fail(who.error, 503);
        // 「開放設定密碼」那一顆開關的狀態，還有已經設好幾位：設定頁的開關要靠這兩件
        // 才知道自己現在該顯示「開始開放」還是「先暫停」，也才看得見進度。
        const passRows = await supabase.from('members').select('id,pass_enc');
        if (passRows.error) return fail('database_request_failed', 503);
        const rows = passRows.data ?? [];
        return json({
          ok: true,
          workerConfigured: Boolean(loaded.settings.worker_hash),
          superConfigured: Boolean(loaded.settings.super_hash),
          superNames: who.supers.map((one) => one.name),
          superName: who.supers[0]?.name ?? null,
          memberPassOpen: memberPassWindowOn(loaded.settings),
          memberPassOpenedAt: String(loaded.settings[MEMBER_PASS_OPENED_KEY] ?? ''),
          memberPassSet: rows.filter((row) => Boolean(row.pass_enc)).length,
          memberPassTotal: rows.length,
          settings: editableSettings(loaded.settings),
        });
      }
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'GET,POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const next = { ...loaded.settings };
      if (body.churchName !== undefined) {
        const v = cleanName(body.churchName, 60);
        if (!v) return fail('invalid_church_name');
        next.church_name = v;
      }
      if (body.timezone !== undefined) {
        const v = text(body.timezone, 60);
        try { new Intl.DateTimeFormat('en-CA', { timeZone: v }); } catch { return fail('invalid_timezone'); }
        next.timezone = v;
      }
      if (body.serviceStart !== undefined) {
        const v = text(body.serviceStart, 5);
        if (!v || !CLOCK.test(v)) return fail('invalid_clock');
        next.service_start = v;
      }
      if (body.serviceEnd !== undefined) {
        const v = text(body.serviceEnd, 5);
        if (!v || !CLOCK.test(v)) return fail('invalid_clock');
        next.service_end = v;
      }
      if (body.earlyMinutes !== undefined) {
        const v = number(body.earlyMinutes, 0, 120);
        if (v === null) return fail('invalid_early_minutes');
        next.early_minutes = v;
      }
      if (body.fridayStart !== undefined) {
        const v = text(body.fridayStart, 5);
        if (!v || !CLOCK.test(v)) return fail('invalid_clock');
        next.friday_start = v;
      }
      if (body.fridayEnd !== undefined) {
        const v = text(body.fridayEnd, 5);
        if (!v || !CLOCK.test(v)) return fail('invalid_clock');
        next.friday_end = v;
      }
      if (body.fridayEarlyMinutes !== undefined) {
        const v = number(body.fridayEarlyMinutes, 0, 120);
        if (v === null) return fail('invalid_early_minutes');
        next.friday_early_minutes = v;
      }
      if (body.latitude !== undefined) {
        const v = number(body.latitude, -90, 90);
        if (v === null) return fail('invalid_latitude');
        next.latitude = round6(v);
      }
      if (body.longitude !== undefined) {
        const v = number(body.longitude, -180, 180);
        if (v === null) return fail('invalid_longitude');
        next.longitude = round6(v);
      }
      if (body.radiusM !== undefined) {
        const v = number(body.radiusM, 20, 2000);
        if (v === null) return fail('invalid_radius');
        next.radius_m = Math.round(v);
      }
      if (toMinutes(next.service_end) <= toMinutes(next.service_start)) {
        return fail('invalid_window_order');
      }
      if (toMinutes(next.friday_end) <= toMinutes(next.friday_start)) {
        return fail('invalid_window_order');
      }
      const written = await supabase.from('settings').upsert(EDITABLE_SETTINGS.map((key) => ({
        key,
        value: { v: next[key] },
        updated_at: new Date().toISOString(),
      })), { onConflict: 'key' }).select('key');
      if (written.error) return fail('database_write_failed', 503);
      await audit('settings_saved', { ip });
      return json({ ok: true, settings: editableSettings(next) });
    }

    // --------------------------------------------------------- 推播（管理功能）
    // 這三條都不在 CAPABILITIES 的 push 那一列裡（推播清單與金鑰），所以同工那組密碼
    // 打進來會先被 requireStaff 擋成 403；能在這裡跑的只有最高管理員。
    if (action === 'admin/push-devices') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const found = await supabase.from('push_devices').select(PUSH_ROSTER_COLUMNS)
        .order('updated_at', { ascending: false }).limit(PUSH_ROSTER_MAX);
      if (found.error) return fail('database_request_failed', 503);
      const roster = await listMembers(supabase, true, true);
      if (roster.error) return fail(roster.error, 503);
      const names = new Map(roster.members.map((row) => [row.id, row.name]));
      const devices = (found.data ?? []).map((row) => ({
        name: names.get(row.member_id) ?? '（已移除的會友）',
        // 名單上已經沒有這個人的裝置列會留著，但後台標成停用，才不會被當成「還在收」。
        active: names.has(row.member_id),
        permission: row.permission,
        subscribed: Boolean(row.subscribed),
        askedAt: row.asked_at,
        lastSentAt: row.last_sent_at ?? null,
        lastResult: row.last_result ?? '',
      }));
      const settings = await loadSettings(supabase);
      const storedPublic = String(settings.settings?.push_vapid_public ?? '');
      const derivedPublic = publicPointFromPrivate(String(settings.settings?.push_vapid_private ?? ''));
      const batch = await supabase.from('settings').select('value').eq('key', 'push_last_batch').maybeSingle();
      if (batch.error) return fail('database_request_failed', 503);
      return json({
        ok: true,
        keysReady: Boolean(storedPublic && derivedPublic),
        // 兩半是不是配成同一組：對不上時投遞一律被拒收，下一趟投遞或有人訂閱時會自動蓋回正確值。
        keysPaired: Boolean(derivedPublic) && storedPublic === derivedPublic,
        truncated: (found.data ?? []).length >= PUSH_ROSTER_MAX,
        members: roster.members.filter((row) => row.active).length,
        counts: {
          subscribed: devices.filter((row) => row.subscribed).length,
          waiting: devices.filter((row) => !row.subscribed && row.permission !== 'denied').length,
          refused: devices.filter((row) => row.permission === 'denied').length,
        },
        lastBatch: batch.data?.value?.v ?? null,
        devices,
      });
    }

    if (action === 'admin/push-send') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const noticeId = contentId(body.noticeId);
      if (!noticeId) return fail('invalid_content');
      const notice = await supabase.from('notices').select('id,title,published').eq('id', noticeId).maybeSingle();
      if (notice.error) return fail('database_request_failed', 503);
      if (!notice.data) return fail('content_not_found', 404);
      // 還沒發布的公告推不出去：那一則連會友都還沒看到。
      if (notice.data.published !== true) return fail('notice_not_published');
      const sent = await pushBroadcast({
        supabase, request, url, title: notice.data.title, transport: pushFetch,
      });
      if (sent.error) return fail(sent.error, 503);
      await rememberPushBatch(supabase, sent.tally);
      await logActivity(supabase, staff, 'push_sent',
        { id: notice.data.id, name: notice.data.title }, `送達 ${pushSummary(sent.tally).sent ?? 0} 臺`);
      await audit('push_sent', { ip, ...pushSummary(sent.tally) });
      return json({ ok: true, push: pushSummary(sent.tally) });
    }

    if (action === 'admin/push-rotate') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const keys = await createVapid(supabase);
      if (keys.error) return fail(keys.error, 503);
      // 換金鑰會讓手機上已有的訂閱全部失效，等於全站推播暫停，所以列入再次驗證。
      await logAction(supabase, staff, 'push_rotated', {}, '');
      await audit('push_keys_rotated', { ip });
      return json({ ok: true });
    }

    // 所有同工共用的那一組：設定、更換或停用。列在 SUPER_ONLY_ACTIONS，所以只有最高管理員動得了。
    if (action === 'admin/worker-passcode') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      if (body.passcode === null || body.passcode === '') {
        const cleared = await writeSetting(supabase, 'worker_hash', null);
        if (cleared) return fail(cleared, 503);
        await logAction(supabase, staff, 'worker_password_cleared', {}, '');
        await audit('worker_passcode_cleared', { ip });
        return json({ ok: true, configured: false });
      }
      const passcode = text(body.passcode, PASSCODE_MAX, PASSCODE_MIN);
      if (!passcode) return fail('invalid_passcode');
      const current = await loadSettings(supabase);
      if (current.error) return fail(current.error, 503);
      const clash = await matchesSomeTier(passcode, current.settings, ['super']);
      if (clash === 'super') return fail('same_as_super');
      const writeError = await saveWorkerPasscode(supabase, passcode);
      if (writeError) return fail(writeError, 503);
      await logAction(supabase, staff, 'worker_password_changed', {}, '');
      await audit('worker_passcode_changed', { ip });
      return json({ ok: true, configured: true });
    }

    if (action === 'admin/prayers') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const { data, error } = await supabase.from('prayers')
        .select('id,title,category,body,author_name,published,created_at,updated_at')
        .order('created_at', { ascending: false }).limit(PRAYER_ADMIN_MAX);
      if (error) return fail('database_request_failed', 503);
      // One order key per request keeps the read identical to the queries that
      // already run in production; the pending items are grouped here instead.
      const items = (data ?? []).slice().map(mapPrayer).sort((a, b) => (a.published === b.published
        ? (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)
        : (a.published ? 1 : -1)));
      return json({ ok: true, items });
    }

    if (action === 'admin/prayer-publish') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id) || typeof body.published !== 'boolean') return fail('prayer_not_found', 404);
      const updated = await supabase.from('prayers')
        .update({ published: body.published, updated_at: new Date().toISOString() })
        .eq('id', id).select('id,title,published').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('prayer_not_found', 404);
      await logActivity(supabase, staff, 'prayer_published', { id, name: updated.data.title },
        body.published ? '放出來' : '收回不顯示');
      await audit(body.published ? 'prayer_published' : 'prayer_retracted', { ip });
      return json({ ok: true, id: updated.data.id, published: updated.data.published });
    }

    if (action === 'admin/prayer-edit') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('prayer_not_found', 404);
      const content = cleanPrayer(body.text);
      if (!content) return fail('invalid_prayer');
      const title = cleanPrayerTitle(body.title);
      const category = cleanPrayerCategory(body.category);
      if (title === null || category === null) return fail('invalid_prayer_label');
      const updated = await supabase.from('prayers')
        .update({ body: content, title, category, updated_at: new Date().toISOString() })
        .eq('id', id).select('id,title').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('prayer_not_found', 404);
      await logActivity(supabase, staff, 'prayer_updated', { id, name: updated.data.title },
        category ? `分類：${category}` : '');
      await audit('prayer_edited', { ip });
      return json({ ok: true, id: updated.data.id });
    }

    // A staff-written request is released at once: the publishing rule exists
    // to gate text that nobody reviewed, not to add a click for the reviewer.
    if (action === 'admin/prayer-add') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const content = cleanPrayer(body.text);
      if (!content) return fail('invalid_prayer');
      const author = cleanName(body.author, 40) ?? '同工';
      const title = cleanPrayerTitle(body.title);
      const category = cleanPrayerCategory(body.category);
      if (title === null || category === null) return fail('invalid_prayer_label');
      const now = new Date().toISOString();
      const created = await supabase.from('prayers').insert({
        id: crypto.randomUUID(),
        member_id: null,
        author_name: author,
        title, category,
        body: content,
        published: true,
        created_at: now,
        updated_at: now,
      }).select('id').single();
      if (created.error || !created.data) return fail('database_write_failed', 503);
      await logActivity(supabase, staff, 'prayer_created', { id: created.data.id, name: title }, '');
      await audit('prayer_added', { ip });
      return json({ ok: true, id: created.data.id });
    }

    if (action === 'admin/prayer-delete') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('prayer_not_found', 404);
      const removed = await supabase.from('prayers').delete().eq('id', id).select('id,title');
      if (removed.error) return fail('database_write_failed', 503);
      if (!(removed.data ?? []).length) return fail('prayer_not_found', 404);
      await logActivity(supabase, staff, 'prayer_deleted', { id, name: removed.data[0].title }, '');
      await audit('prayer_deleted', { ip });
      return json({ ok: true });
    }

    // 同工 sets a vote: a topic, two to six choices, and a Taipei window. The
    // window is stored as the same text the staff form types, because that is
    // what the clock gets compared against.
    if (action === 'admin/vote-create') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const title = cleanName(body.title, VOTE_TITLE_MAX);
      if (!title) return fail('invalid_vote_title');
      const wanted = cleanOptions(body.options);
      if (wanted.error) return fail(wanted.error);
      // 主題下面那段介紹（可空白）。沒給就存 NULL，這一題在資料庫裡跟改版前一樣沒有介紹。
      const note = cleanVoteNote(body.description);
      if (note.error) return fail(note.error);
      // 選項旁邊要不要讓會友再填東西（例：大人 → 幾位）。全部不用填就存 NULL，
      // 這一題在資料庫裡跟改版前建的投票一模一樣。
      const specs = cleanInputs(body.inputs, wanted.options.length);
      if (specs.error) return fail(specs.error);
      const opensAt = cleanStamp(body.opensAt);
      const closesAt = cleanStamp(body.closesAt);
      if (!opensAt || !closesAt) return fail('invalid_vote_window');
      if (closesAt <= opensAt) return fail('vote_window_order');
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      // A window that has already shut is not a vote anybody can still join.
      if (closesAt <= zonedStamp(loaded.settings.timezone)) return fail('vote_window_past');
      const created = await supabase.from('votes').insert({
        id: crypto.randomUUID(),
        title,
        description: note.note,
        options: wanted.options,
        inputs: specs.needed ? specs.inputs : null,
        // 只有真的讓人複選才寫 true；單選存 NULL，這一題在資料庫裡就跟以前建的投票
        // 一模一樣（含改版前那幾題）。
        multiple: body.multiple === true ? true : null,
        opens_at: opensAt,
        closes_at: closesAt,
        closed: false,
        created_at: new Date().toISOString(),
      }).select('id,title,description,opens_at,closes_at').single();
      if (created.error || !created.data) return fail('database_write_failed', 503);
      const many = body.multiple === true;
      await logActivity(supabase, staff, 'vote_created', { id: created.data.id, name: title }, '');
      await audit('vote_created', {
        ip,
        options: wanted.options.length,
        filled: specs.needed,
        multiple: many,
        noted: note.note !== null,
      });
      return json({ ok: true, vote: { ...created.data, multiple: many } });
    }

    // The result page is staff-only by construction: no other route reads
    // `ballots`, and the member view above answers without any counts at all.
    if (action === 'admin/votes') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const stamp = zonedStamp(loaded.settings.timezone);
      const { data, error } = await supabase.from('votes')
        .select('id,title,options,inputs,multiple,description,opens_at,closes_at,closed,held,created_at')
        .order('created_at', { ascending: false }).limit(VOTE_ADMIN_MAX);
      if (error) return fail('database_request_failed', 503);
      // A ballot cast by somebody since 停用 or 刪除 still has to be printed, so
      // this read keeps inactive and pending rows.
      const members = await listMembers(supabase, true, true);
      if (members.error) return fail(members.error, 503);
      const tallied = await buildVoteItems(supabase, data ?? [], members.members, stamp);
      if (tallied.error) return fail(tallied.error, tallied.status);
      return json({ ok: true, stamp, items: tallied.items });
    }

    // Ending early is not a deletion: the ballots stay and the tally freezes.
    if (action === 'admin/vote-close') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const updated = await supabase.from('votes').update({ closed: true })
        .eq('id', id).select('id,title,closed').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('vote_not_found', 404);
      await logActivity(supabase, staff, 'vote_closed', { id, name: updated.data.title }, '');
      await audit('vote_closed_early', { ip, voteId: id });
      return json({ ok: true, id: updated.data.id });
    }

    // 收回來改：這一題從「不能再投」開始，票一張都不動。同工隨後改內容、再放出去。
    // 這是「立即結束」之外的另一條路——結束是這題就到此為止，收回是要拿回來改。
    if (action === 'admin/vote-hold') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const paused = await supabase.from('votes').update({ held: true })
        .eq('id', id).select('id,title').maybeSingle();
      if (paused.error) return fail('database_write_failed', 503);
      if (!paused.data) return fail('vote_not_found', 404);
      await logActivity(supabase, staff, 'vote_held', { id, name: paused.data.title }, '');
      await audit('vote_held', { ip, voteId: id });
      return json({ ok: true, id });
    }

    // 改收回中這一題的內容。規矩只有一條：票是事實，不能事後被改表單改到對不上人。
    // ballots 記的是「選項編號」，所以一旦有人投過：
    //   可以改——主題、介紹、開始／結束時間、現有選項的文字、在最後面加新選項；
    //   不可以改——刪掉或縮小現有選項、單選↔複選互換、既有選項「要會友填什麼」。
    // 全部由伺服器自己查 ballots 決定，前端鎖不鎖都擋得住。還沒人投過的題什麼都能改。
    if (action === 'admin/vote-update') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const found = await loadVote(supabase, id);
      if (found.error) return fail(found.error, found.status);
      const vote = found.vote;
      // 收回是修改的前一步：沒有先收回就不能直接改正在進行的題目，
      // 免得會友那邊前一秒還能投、下一秒選項就換了。
      if (vote.held !== true) return fail('vote_not_held');
      const title = cleanName(body.title, VOTE_TITLE_MAX);
      if (!title) return fail('invalid_vote_title');
      const note = cleanVoteNote(body.description);
      if (note.error) return fail(note.error);
      const wanted = cleanOptions(body.options);
      if (wanted.error) return fail(wanted.error);
      const specs = cleanInputs(body.inputs, wanted.options.length);
      if (specs.error) return fail(specs.error);
      const opensAt = cleanStamp(body.opensAt);
      const closesAt = cleanStamp(body.closesAt);
      if (!opensAt || !closesAt) return fail('invalid_vote_window');
      if (closesAt <= opensAt) return fail('vote_window_order');
      // 收回中的這一題會友本來就不能投，所以「先存著不放出」可以把時間先存成已經過去的
      // 時段——同工常常是現在改好、下週聚會才放出。真正放出去那顆才檢查結束時間還在
      // 進行中（見 admin/vote-release），免得按下去結果直接變成「已結束」。
      const before = voteOptions(vote);
      const multiple = body.multiple === true;
      // 一次讀完這一題的票：有票就要鎖住那幾項，同時也是留底要寫的人數。
      const cast = await supabase.from('ballots').select('id').eq('vote_id', id).limit(VOTE_BALLOT_MAX);
      if (cast.error) return fail('database_request_failed', 503);
      const ballots = (cast.data ?? []).length;
      const frozen = ballots > 0;
      if (frozen) {
        if (wanted.options.length < before.length) return fail('vote_locked_options');
        const oldSpecs = voteInputs(vote, before);
        const keptSpecs = specs.inputs.slice(0, before.length);
        if (oldSpecs.some((spec, index) => spec.kind !== keptSpecs[index].kind || spec.unit !== keptSpecs[index].unit)) {
          return fail('vote_locked_inputs');
        }
        if (multiple !== voteMultiple(vote)) return fail('vote_locked_multiple');
      }
      const updated = await supabase.from('votes').update({
        title,
        description: note.note,
        options: wanted.options,
        inputs: specs.needed ? specs.inputs : null,
        multiple: multiple ? true : null,
        opens_at: opensAt,
        closes_at: closesAt,
      }).eq('id', id).select('id,title').maybeSingle();
      if (updated.error) return fail('database_write_failed', 503);
      if (!updated.data) return fail('vote_not_found', 404);
      await logActivity(supabase, staff, 'vote_updated', { id, name: title },
        frozen ? `${title}：保留 ${ballots} 張票，選項數與單複選未變` : '（還沒有票，全部可改）');
      await audit('vote_updated', { ip, voteId: id, frozen, ballots, options: wanted.options.length });
      return json({ ok: true, id, frozen, ballots });
    }

    // 放出去：收回的旗標清掉，同時把「立即結束」也清掉——同工按這一顆的意思就是
    // 「這一題重新開放」，能不能投之後完全由開始／結束時間決定。票一列都不動，
    // 每一個人這一題照樣只有一張票（他重新送一次是把原本那一票換掉，不會多出一票）。
    if (action === 'admin/vote-release') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      // 放出前先查兩件事，都過了才動資料庫：這一題是不是真的在收回中（否則這一顆會
      // 把「已結束」的舊題目重新打開），以及結束時間有沒有已經過了。任何一件不過就是
      // 「都沒有改」，這一題照樣留在同工手上。
      const found = await loadVote(supabase, id);
      if (found.error) return fail(found.error, found.status);
      if (found.vote.held !== true) return fail('vote_not_held');
      if (found.vote.closes_at <= zonedStamp(loaded.settings.timezone)) return fail('vote_window_past');
      const released = await supabase.from('votes')
        .update({ held: false, closed: false })
        .eq('id', id).select('id,title,opens_at,closes_at').maybeSingle();
      if (released.error) return fail('database_write_failed', 503);
      if (!released.data) return fail('vote_not_found', 404);
      const state = voteState({ ...released.data, closed: false, held: false },
        zonedStamp(loaded.settings.timezone));
      await logActivity(supabase, staff, 'vote_released', { id, name: released.data.title }, '');
      await audit('vote_released', { ip, voteId: id, state });
      return json({ ok: true, id, state });
    }

    // Removing a vote takes its ballots with it, so a topic the church no
    // longer wants cannot keep a list of names next to it in the database.
    if (action === 'admin/vote-delete') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const id = text(body.id, 40);
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const found = await supabase.from('votes').select('id,title').eq('id', id).maybeSingle();
      if (found.error) return fail('database_request_failed', 503);
      if (!found.data) return fail('vote_not_found', 404);
      const removed = await supabase.from('ballots').delete().eq('vote_id', id).select('id');
      if (removed.error) return fail('database_write_failed', 503);
      const gone = await supabase.from('votes').delete().eq('id', id).select('id');
      if (gone.error) return fail('database_write_failed', 503);
      if (!(gone.data ?? []).length) return fail('database_write_failed', 503);
      await logActivity(supabase, staff, 'vote_deleted', { id, name: found.data.title },
        `連同 ${(removed.data ?? []).length} 張票`);
      await audit('vote_deleted', { ip, voteId: id, ballots: (removed.data ?? []).length });
      return json({ ok: true, removedBallots: (removed.data ?? []).length });
    }

    if (action === 'admin/export.csv') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      if (!DATE.test(from ?? '') || !DATE.test(to ?? '') || from > to) return fail('invalid_range');
      const kind = url.searchParams.get('kind');
      if (kind !== null && !SERVICE_BY_KEY.has(kind)) return fail('invalid_service_kind');
      const service = SERVICE_BY_KEY.get(kind) ?? SERVICES[0];
      const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
      if (!Number.isFinite(span) || span > EXPORT_SPAN_DAYS) return fail('invalid_range');
      const members = await listMembers(supabase, true);
      if (members.error) return fail(members.error, 503);
      const { data, error } = await supabase.from('checkins')
        .select('member_id,service_date').gte('service_date', from).lte('service_date', to);
      if (error) return fail('database_request_failed', 503);
      const days = serviceDaysIn(from, to, service);
      const seen = new Set((data ?? []).map((r) => `${r.member_id}|${r.service_date}`));
      const cell = csvCell;
      const lines = [['姓名', '身份', '出席次數', ...days, '狀態'].map(cell).join(',')];
      for (const m of members.members) {
        const marks = days.map((d) => (seen.has(`${m.id}|${d}`) ? 'V' : (m.active ? '' : '-')));
        const attended = marks.filter((x) => x === 'V').length;
        lines.push([m.name, CATEGORY_LABELS[m.category] ?? '未選', attended, ...marks, m.active ? '有效' : '已停用'].map(cell).join(','));
      }
      await logActivity(supabase, staff, 'data_exported', { name: '出席紀錄表' }, `${from} ~ ${to}`);
      await audit('csv_exported', { ip, rows: members.members.length });
      return new Response(`\uFEFF${lines.join('\r\n')}`, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-disposition': `attachment; filename="attendance-${service.key}-${from}_${to}.csv"`,
        },
      });
    }

    // 投票結果匯出（2026-11-12 同工要「結束時能用 Google 試算表下載」）。
    // 計票走同一個 buildVoteItems，所以下載到的和螢幕上那一張表逐字一樣，不會出現
    // 「畫面 12 票、檔案 13 列」。誰投了什麼是會友的個人資料，這一條因此跟「辦投票」
    // 同一組人碰得到（見 CAPABILITIES 的 votes 那一列），而且每一趟都留底。
    // 沒有規定要等結束才能下載：同工常要中途先統計一次，票照舊只算最後那一票。
    if (action === 'admin/vote-export.csv') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const id = url.searchParams.get('id');
      if (!id || !UUID.test(id)) return fail('vote_not_found', 404);
      const loaded = await loadSettings(supabase);
      if (loaded.error) return fail(loaded.error, 503);
      const timezone = loaded.settings.timezone;
      const stamp = zonedStamp(timezone);
      const found = await loadVote(supabase, id);
      if (found.error) return fail(found.error, found.status);
      const roster = await listMembers(supabase, true, true);
      if (roster.error) return fail(roster.error, 503);
      const tallied = await buildVoteItems(supabase, [found.vote], roster.members, stamp);
      if (tallied.error) return fail(tallied.error, tallied.status);
      const item = tallied.items[0];
      const lines = [['姓名', '選了哪一項', '填寫內容', '投票時間'].map(csvCell).join(',')];
      for (const ballot of item.voted) {
        lines.push([
          ballot.name,
          `${ballot.choice + 1} 號「${ballot.label ?? ''}」`,
          ballot.entry ?? '',
          zonedClock(timezone, ballot.castAt),
        ].map(csvCell).join(','));
      }
      // 明細之後空一列再補統計，跟打卡率那張表一樣的排版：上面那一段可以直接用
      // 試算表的篩選，下面那一段是這一題的總數。
      lines.push([]);
      lines.push(['投票主題', item.title].map(csvCell).join(','));
      lines.push(['狀態', VOTE_STATE_LABELS[item.state] ?? item.state].map(csvCell).join(','));
      lines.push(['選法', item.multiple ? '可複選（一個人能勾好幾項）' : '單選'].map(csvCell).join(','));
      lines.push(['開始', item.opensAt].map(csvCell).join(','));
      lines.push(['結束', item.closesAt].map(csvCell).join(','));
      lines.push(['已投（人）', item.total].map(csvCell).join(','));
      lines.push(['可投人數', item.eligible].map(csvCell).join(','));
      lines.push(['投票率(%)', item.turnout].map(csvCell).join(','));
      lines.push([]);
      item.options.forEach((label, index) => {
        const spec = item.inputs[index] ?? { kind: 'none', unit: '' };
        const fill = spec.kind === 'number' ? `要填數字（${spec.unit || '數字'}）`
          : (spec.kind === 'text' ? `要填文字（${spec.unit || '文字'}）` : '不用填');
        lines.push([
          `${index + 1} 號選項「${label}」`,
          `${item.counts[index] ?? 0} ${item.multiple ? '人選' : '票'}`,
          `${item.percentages[index] ?? 0}%`,
          fill,
        ].map(csvCell).join(','));
      });
      // 填數字的選項才把合計另列一列：那一格留成純數字，同工在試算表裡按 SUM
      // 也還能自己重算，不會被文字卡住。
      item.options.forEach((label, index) => {
        if ((item.inputs[index] ?? {}).kind !== 'number') return;
        lines.push([`合計：${index + 1} 號選項「${label}」填寫數字`, item.sums[index] ?? 0]
          .map(csvCell).join(','));
      });
      await logActivity(supabase, staff, 'data_exported',
        { name: `投票結果表：${item.title}` }, `已投 ${item.total} 人`);
      await audit('vote_csv_exported', { ip, voteId: id, rows: item.voted.length });
      return new Response(`\uFEFF${lines.join('\r\n')}`, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          // 檔名這一欄一律用 ASCII：主題常常是中文，放進標頭要另外編碼，容易出錯。
          // 同工實際存到的檔名是瀏覽器那一邊照主題取的（見 api.js 的 downloadVoteCsv）。
          'content-disposition': `attachment; filename="vote-${id.slice(0, 8)}.csv"`,
        },
      });
    }

    // ------------------------------------------------------ 每日讀經計畫（同工）
    // 這一整排只有最高管理員碰得到：它們不在 CAPABILITIES 目錄裡，誰都勾不到，
    // 所以同工一律 grant_scope_required（制度啟動前仍開放給共用的同工密碼，
    // 否則第一份計畫沒人建得出來）。
    if (action === 'admin/plans') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const settings = await loadSettings(supabase);
      if (settings.error) return fail(settings.error, 503);
      const today = zonedNow(settings.settings.timezone).date;
      const found = await supabase.from('reading_plans').select(PLAN_COLUMNS)
        .order('created_at', { ascending: false }).limit(PLAN_ADMIN_MAX);
      if (found.error) return fail('database_request_failed', 503);
      const roster = await listMembers(supabase, false);
      if (roster.error) return fail(roster.error, 503);
      const items = [];
      for (const raw of found.data ?? []) {
        const plan = normalizePlan(raw);
        const aggregate = await planDoneRows(supabase, plan.id);
        if (aggregate.error) return fail(aggregate.error, aggregate.status);
        const people = await planRoster(supabase, plan, roster.members);
        if (people.error) return fail(people.error, people.status);
        const days = new Set(aggregate.rows.map((row) => row.plan_date));
        items.push({
          ...planPublic(plan),
          updatedAt: plan.updated_at ?? null,
          participants: people.ids.length,
          daysCompleted: days.size,
          chaptersCompleted: aggregate.rows.reduce((sum, row) => sum + Number(row.chapters ?? 0), 0),
          stats: planStats(plan, today, aggregate.rows),
          truncated: aggregate.truncated,
        });
      }
      return json({ ok: true, today, items });
    }

    // 預覽：把「這樣改之後，頭幾天會變成什麼、動到幾天、動到幾個已完成的」先講清楚，
    // 同工看清楚才走下面那條 plan-save。這一條不寫任何資料。
    if (action === 'admin/plan-preview') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const existing = await planExisting(supabase, body.id, { required: false });
      if (existing.error) return fail(existing.error, existing.status);
      const drafted = await planDraft(body, { supabase, storage, existing: existing.plan });
      if (drafted.error) return fail(drafted.error, drafted.status ?? 400);
      const settings = await loadSettings(supabase);
      if (settings.error) return fail(settings.error, 503);
      const today = zonedNow(settings.settings.timezone).date;
      return json({
        ok: true,
        preview: await planPreview(supabase, drafted.draft, drafted.sequence, today, existing.plan),
      });
    }

    if (action === 'admin/plan-save') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      const existing = await planExisting(supabase, body.id, { required: false });
      if (existing.error) return fail(existing.error, existing.status);
      const drafted = await planDraft(body, { supabase, storage, existing: existing.plan });
      if (drafted.error) return fail(drafted.error, drafted.status ?? 400);
      const settings = await loadSettings(supabase);
      if (settings.error) return fail(settings.error, 503);
      const today = zonedNow(settings.settings.timezone).date;
      const draft = drafted.draft;
      const at = new Date().toISOString();

      if (existing.plan) {
        const aggregate = await planDoneRows(supabase, existing.plan.id);
        if (aggregate.error) return fail(aggregate.error, aggregate.status);
        const doneDates = new Set(aggregate.rows.map((row) => row.plan_date));
        const scope = planChangeScope(existing.plan, draft, today, doneDates);
        // 改動會動到已經開始、或已經有人讀完的日子，非經同工當場確認（帶 ack）不套用；
        // 已完成的列一律留原樣（plan_days 帶著當時的章節），這裡只把「以後的日子」照新規則算。
        if (scope.started && body.ack !== true) {
          return fail('plan_change_needs_ack', 409, { 'x-plan-scope': JSON.stringify(scope) });
        }
        const revision = scope.touched ? existing.plan.revision + 1 : existing.plan.revision;
        const written = await supabase.from('reading_plans').update({
          ...draft, revision, updated_at: at, updated_by: staff.actor?.name ?? '',
        }).eq('id', existing.plan.id).select('id').maybeSingle();
        if (written.error) return fail('database_write_failed', 503);
        if (!written.data) return fail('plan_not_found', 404);
        await logAction(supabase, staff, 'plan_saved', { id: existing.plan.id, name: draft.name },
          `${scope.touched ? `revision ${existing.plan.revision}→${revision}` : '欄位未改'}｜${draft.start_book}${draft.start_chapter}｜${draft.start_date}～${draft.end_date}｜每日 ${draft.chapters_per_day} 章`);
        await audit('plan_saved', { ip, planId: existing.plan.id, revision, started: scope.started });
        return json({ ok: true, id: existing.plan.id, revision, scope });
      }

      const id = crypto.randomUUID();
      const written = await supabase.from('reading_plans').insert({
        id, ...draft, revision: 1, created_at: at, updated_at: at, updated_by: staff.actor?.name ?? '',
      }).select('id').single();
      if (written.error || !written.data) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'plan_created', { id, name: draft.name },
        `${draft.start_book}${draft.start_chapter}｜${draft.start_date}～${draft.end_date}｜每日 ${draft.chapters_per_day} 章｜${draft.audience === 'all' ? '全站會友' : '點名參加'}`);
      await audit('plan_created', { ip, planId: id });
      return json({ ok: true, id, revision: 1, scope: { touched: false, started: false, completedInside: 0 } });
    }

    // 啟用／暫停／結束。結束只是把狀態寫成 ended：過去讀過的紀錄一列都不動。
    if (action === 'admin/plan-status') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const blocked = await requireConfirm(supabase, action, body, staff.tier);
      if (blocked) return fail(blocked.error, blocked.status);
      if (!PLAN_STATUS.includes(body.status)) return fail('invalid_plan_status');
      const existing = await planExisting(supabase, body.id);
      if (existing.error) return fail(existing.error, existing.status);
      const written = await supabase.from('reading_plans')
        .update({ status: body.status, updated_at: new Date().toISOString(), updated_by: staff.actor?.name ?? '' })
        .eq('id', existing.plan.id).select('id,status').maybeSingle();
      if (written.error) return fail('database_write_failed', 503);
      if (!written.data) return fail('plan_not_found', 404);
      await logAction(supabase, staff, 'plan_status', { id: existing.plan.id, name: existing.plan.name },
        `${existing.plan.status}→${body.status}`);
      await audit('plan_status', { ip, planId: existing.plan.id, status: body.status });
      return json({ ok: true, id: written.data.id, status: written.data.status });
    }

    // 參加名單一次一個人（body 上限 4KB，整陣列丟進來比較容易超，也比較容易打錯）。
    // 移出名單不會移除他過去已完成的列：人不在計畫裡了，讀過的紀錄還是他的。
    if (action === 'admin/plan-member') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const existing = await planExisting(supabase, body.planId);
      if (existing.error) return fail(existing.error, existing.status);
      const plan = existing.plan;
      if (plan.audience !== 'picked') return fail('plan_audience_all', 409);
      const memberId = text(body.memberId, 40);
      if (!memberId || !UUID.test(memberId)) return fail('invalid_member');
      const who = await supabase.from('members').select('id,name,active').eq('id', memberId.toLowerCase()).maybeSingle();
      if (who.error) return fail('database_request_failed', 503);
      if (!who.data || !who.data.active) return fail('member_not_found', 404);
      const remove = body.remove === true;
      if (remove) {
        const gone = await supabase.from('plan_members').delete()
          .eq('plan_id', plan.id).eq('member_id', who.data.id).select('id');
        if (gone.error) return fail('database_write_failed', 503);
        await logAction(supabase, staff, 'plan_member_removed', { id: plan.id, name: who.data.name }, plan.name);
        return json({ ok: true, removed: (gone.data ?? []).length });
      }
      const rowId = await sha256Uuid(`planmember|${plan.id}|${who.data.id}`);
      const written = await supabase.from('plan_members').insert({
        id: rowId, plan_id: plan.id, member_id: who.data.id, joined_at: new Date().toISOString(),
      }).select('id').single();
      if (written.error && !written.data) {
        const known = await supabase.from('plan_members').select('id').eq('id', rowId).maybeSingle();
        if (known.error) return fail('database_write_failed', 503);
        if (known.data) return json({ ok: true, already: true });
        return fail('database_write_failed', 503);
      }
      if (written.error) return fail('database_write_failed', 503);
      await logAction(supabase, staff, 'plan_member_added', { id: plan.id, name: who.data.name }, plan.name);
      return json({ ok: true, id: rowId });
    }

    // 所有人的進度：姓名、今天有沒有完成、累積完成章數、完成率、最後更新時間。
    // 姓名搜尋、只看未完成、依完成率排序都在這裡做——同一條 query 也能從瀏覽器直接按名稱搜，
    // 但擋在伺服器才有「誰能看全部」這條線。
    if (action === 'admin/plan-progress') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const existing = await planExisting(supabase, url.searchParams.get('planId'));
      if (existing.error) return fail(existing.error, existing.status);
      const plan = existing.plan;
      const settings = await loadSettings(supabase);
      if (settings.error) return fail(settings.error, 503);
      const today = zonedNow(settings.settings.timezone).date;
      const roster = await listMembers(supabase, false);
      if (roster.error) return fail(roster.error, 503);
      const people = await planRoster(supabase, plan, roster.members);
      if (people.error) return fail(people.error, people.status);
      const aggregate = await planDoneRows(supabase, plan.id);
      if (aggregate.error) return fail(aggregate.error, aggregate.status);
      const byMember = new Map();
      for (const row of aggregate.rows) {
        const list = byMember.get(row.member_id) ?? [];
        list.push(row);
        byMember.set(row.member_id, list);
      }
      const shelved = await planShelfIndex(storage);
      if (shelved.error) return fail(shelved.error, shelved.status);
      const sequence = planSequence(shelved.books, plan.start_book, plan.start_chapter);
      if (!sequence) return fail('bible_unavailable', 503);
      const dayDate = plan.start_date > today ? null
        : (today > plan.end_date ? plan.end_date : today);
      const todays = dayDate === null ? [] : (planDayItems(plan, sequence, dayDate) ?? []);
      const stats = (rows) => planStats(plan, today, rows);
      let rows = people.ids.map((memberId) => {
        const mine = byMember.get(memberId) ?? [];
        return {
          memberId,
          name: people.names.get(memberId) ?? '（已移除的會友）',
          todayDate: dayDate,
          todayDone: dayDate !== null && mine.some((row) => row.plan_date === dayDate),
          todayChapters: todays.map((item) => ({ book: item.book, chapter: item.chapter, name: item.name })),
          ...stats(mine),
          lastDoneAt: mine.reduce((max, row) => (row.done_at > max ? row.done_at : max), ''),
        };
      });
      const q = text(url.searchParams.get('q'), 40, 0);
      if (q) {
        const term = q.normalize('NFC').trim().toLowerCase();
        rows = rows.filter((row) => row.name.toLowerCase().includes(term));
      }
      if (url.searchParams.get('only') === 'todo') rows = rows.filter((row) => !row.todayDone);
      const sort = url.searchParams.get('sort');
      const byName = (a, b) => a.name.localeCompare(b.name, 'zh-Hant');
      if (sort === 'rate') rows.sort((a, b) => b.rate - a.rate || byName(a, b));
      else if (sort === 'chapters') rows.sort((a, b) => b.chaptersDone - a.chaptersDone || byName(a, b));
      else if (sort === 'todo') rows.sort((a, b) => Number(a.todayDone) - Number(b.todayDone) || byName(a, b));
      else rows.sort(byName);
      return json({
        ok: true,
        today,
        plan: planPublic(plan),
        todayDate: dayDate,
        truncated: aggregate.truncated,
        counts: {
          participants: rows.length,
          doneToday: rows.filter((row) => row.todayDone).length,
          untouched: rows.filter((row) => !row.todayDone).length,
        },
        rows: rows.slice(0, PLAN_PROGRESS_MAX),
      });
    }

    // 某個人的一天：章節級的播放進度（同工看得懂他卡在哪一章、哪一節）。
    if (action === 'admin/plan-day') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const existing = await planExisting(supabase, url.searchParams.get('planId'));
      if (existing.error) return fail(existing.error, existing.status);
      const plan = existing.plan;
      const memberId = text(url.searchParams.get('memberId'), 40);
      if (!memberId || !UUID.test(memberId)) return fail('invalid_member');
      const date = text(url.searchParams.get('date'), 10);
      if (!DATE.test(date ?? '')) return fail('invalid_date');
      if (date < plan.start_date || date > plan.end_date) return fail('plan_date_out_of_range', 409);
      const people = await planRoster(supabase, plan, null);
      if (people.error) return fail(people.error, people.status);
      if (!people.ids.includes(memberId)) return fail('plan_not_enrolled', 403);
      const shelved = await planShelfIndex(storage);
      if (shelved.error) return fail(shelved.error, shelved.status);
      const sequence = planSequence(shelved.books, plan.start_book, plan.start_chapter);
      if (!sequence) return fail('bible_unavailable', 503);
      const view = await planDayView({
        supabase, storage, index: shelved.index, plan, sequence, memberId, date,
      });
      if (view.error) return fail(view.error, view.status);
      const rows = await planDoneRows(supabase, plan.id, memberId);
      if (rows.error) return fail(rows.error, rows.status);
      const hit = rows.rows.find((row) => row.plan_date === date) ?? null;
      return json({
        ok: true,
        plan: planPublic(plan),
        memberId,
        date,
        day: { ...view.day, done: Boolean(hit), doneAt: hit?.done_at ?? null },
      });
    }

    // 每日歷史：已完成的日子，帶著「那天地讀的是哪幾章」的原紀錄，跟「照現在的計畫
    // 會排到哪些章」並列——兩者不同時，頁面會明示這是計畫改過以後的差別。
    if (action === 'admin/plan-history') {
      if (method !== 'GET') return fail('method_not_allowed', 405, { allow: 'GET' });
      const existing = await planExisting(supabase, url.searchParams.get('planId'));
      if (existing.error) return fail(existing.error, existing.status);
      const plan = existing.plan;
      const memberId = text(url.searchParams.get('memberId'), 40);
      if (!memberId || !UUID.test(memberId)) return fail('invalid_member');
      const rows = await planDoneRows(supabase, plan.id, memberId.toLowerCase());
      if (rows.error) return fail(rows.error, rows.status);
      const shelved = await planShelfIndex(storage);
      if (shelved.error) return fail(shelved.error, shelved.status);
      const sequence = planSequence(shelved.books, plan.start_book, plan.start_chapter);
      if (!sequence) return fail('bible_unavailable', 503);
      const days = rows.rows.map((row) => ({
        date: row.plan_date,
        chapters: Number(row.chapters),
        revision: Number(row.revision),
        doneAt: row.done_at,
        // 存檔的章節（當時讀的）
        items: Array.isArray(row.items) ? row.items : [],
        // 照目前計畫重算的章節（只有同 revision 時兩者才會一樣）
        now: (planDayItems(plan, sequence, row.plan_date) ?? [])
          .map((item) => ({ book: item.book, chapter: item.chapter, name: item.name })),
      }));
      return json({
        ok: true,
        plan: planPublic(plan),
        memberId: rows.rows[0]?.member_id ?? memberId,
        truncated: rows.truncated,
        stats: planStats(plan, zonedNow((await loadSettings(supabase)).settings.timezone).date, rows.rows),
        days,
      });
    }

    // 每日提醒：同一個計畫在同一個台北日期最多發一次（再按一次只會回報「今天已經發過了」）。
    // 平台的邊界函式沒有排程器，所以「到某一個鐘頭自動發」做不到——這一條是人按的、
    // 也可以讓外部排程每天叫一次；同一天叫第二次不會重複打到手機。
    if (action === 'admin/plan-remind') {
      if (method !== 'POST') return fail('method_not_allowed', 405, { allow: 'POST' });
      const { body, error } = await readBody(request);
      if (error) return fail(error);
      const existing = await planExisting(supabase, body.planId);
      if (existing.error) return fail(existing.error, existing.status);
      const plan = existing.plan;
      if (plan.status !== 'active') return fail(plan.status === 'paused' ? 'plan_paused' : 'plan_ended', 409);
      const settings = await loadSettings(supabase);
      if (settings.error) return fail(settings.error, 503);
      const today = zonedNow(settings.settings.timezone).date;
      const key = `plan_remind_${plan.id}_${today}`;
      const already = await supabase.from('settings').select('value').eq('key', key).maybeSingle();
      if (already.error) return fail('database_request_failed', 503);
      if (already.data) {
        return json({ ok: true, already: true, date: today, push: already.data.value?.v ?? null });
      }
      const roster = await listMembers(supabase, false);
      if (roster.error) return fail(roster.error, 503);
      const people = await planRoster(supabase, plan, roster.members);
      if (people.error) return fail(people.error, people.status);
      const sent = await pushBroadcast({
        supabase,
        request,
        url,
        title: plan.name,
        transport: pushFetch,
        only: new Set(people.ids),
      });
      if (sent.error) return fail(sent.error, 503);
      const summaryValue = pushSummary(sent.tally);
      // writeSetting 本身會再包一層 { v: ... }，這裡要存平的：同一個台北日第二次按時，
      // 讀回來的就是這一包數字，後台要能把「上一次送了幾台」講給同工聽。
      if (await writeSetting(supabase, key, { at: new Date().toISOString(), ...summaryValue })) {
        return fail('database_write_failed', 503);
      }
      await rememberPushBatch(supabase, sent.tally);
      await logAction(supabase, staff, 'plan_reminded', { id: plan.id, name: plan.name },
        `今天發了 ${summaryValue.sent} 台`);
      await audit('plan_reminded', { ip, planId: plan.id, ...summaryValue });
      return json({ ok: true, already: false, date: today, push: summaryValue });
    }

    return fail('not_found', 404);
  }

  return fail('not_found', 404);
}

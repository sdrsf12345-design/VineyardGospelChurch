// Local end-to-end check of the Function business logic against an in-memory
// fake database. The deployed site never runs this file.
const RealDate = Date;
let fixed = RealDate.now();
class FakeDate extends RealDate {
  constructor(...args) {
    super(args.length ? args[0] : fixed);
  }
  static now() { return fixed; }
}
globalThis.Date = FakeDate;

const { handleChurchApp, CONFIRM_ACTIONS, CAPABILITIES, SUPER_ONLY_ACTIONS, ACTIVITY_ACTIONS } = await import('../functions/handler.mjs');

// 2026-11-27 起「這一項能力對應到哪幾條 route」只剩一個來源：CAPABILITIES 那個三元組。
// 測試直接從它算，不再另存一份名單，免得改了 handler 卻測到舊的邊界。
// 最高管理員這一級沒有「預設能勾哪些」這件事（他本來就全開），所以要各包一層。
const routesOf = (cap) => new Set(CAPABILITIES.find(([key]) => key === cap)?.[2] ?? []);
const DEFAULT_CAPS = { checker: ['checkin'], manager: ['members'], super: ['members'] };
const routesFor = (caps) => new Set([...caps.flatMap((cap) => [...routesOf(cap)]), 'admin/session']);
const { createFakeSupabase } = await import('./fake-supabase.mjs');
const { createFakeStorage } = await import('./fake-storage.mjs');
const { seedBible } = await import('./seed-bible.mjs');

// 輪數記在雜湊字串裡面，這兩條檢查要跟著 handler 的常數走，別再寫死一個數字。
// （2026-11-26：Cloudflare Workers 的 WebCrypto 不接受超過 100,000 輪，常數因此往下調，
// 寫死的檢查當場變紅——那正是它該做的事。）
const PBKDF2_ROUNDS = Number((await import('node:fs')).readFileSync(
  new URL('../functions/handler.mjs', import.meta.url), 'utf8',
).match(/const PBKDF2_ROUNDS = (\d+)/)?.[1]);

const tables = { members: [], checkins: [], settings: [], prayers: [], votes: [], ballots: [], staff_accounts: [], admin_logs: [] };
const supabase = createFakeSupabase(tables);
const storage = createFakeStorage();
await seedBible(storage);

const at = (iso) => { fixed = new RealDate(iso).getTime(); };
const CHURCH = { latitude: 25.033, longitude: 121.565 };

async function send(action, { method = 'GET', body, raw, passcode, identity, noConfirm, params = {}, ip, origin, pushFetch, headers: extra = {} }) {
  const search = new URLSearchParams({ action, ...params });
  const headers = { ...extra };
  if (passcode) headers['x-admin-passcode'] = passcode;
  // 最高管理員制度啟動後，後台每一趟都要報名字；標頭只能放 ascii，所以跟前端一樣先編碼。
  if (identity) headers['x-admin-identity'] = encodeURIComponent(identity);
  if (ip) headers['x-forwarded-for'] = ip;
  if (origin) headers.origin = origin;
  // 敏感操作要當場再打一次自己那一組密碼（再次驗證身分）。這裡預設自動補上，
  // 免得三十多處清帳的呼叫都要重寫；要驗「沒補就擋下來」時用 noConfirm 明確關掉，
  // 而下面「三級權限」那一段會用 handler 導出的清單逐條點名。
  if (!noConfirm && body !== undefined && CONFIRM_ACTIONS.has(action) && body.confirm === undefined) {
    body = { ...body, confirm: passcode };
  }
  const request = new Request(`https://site.test/functions/v1/app?${search}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json', ...headers } : headers,
    body: body !== undefined ? JSON.stringify(body) : raw,
  });
  const response = await handleChurchApp({ request, supabase, storage, pushFetch });
  const type = response.headers.get('content-type') ?? '';
  return {
    status: response.status,
    payload: type.includes('json') ? await response.json() : await response.text(),
    headers: Object.fromEntries(response.headers),
  };
}

const run = (action, options = {}) => send(action, options);

const results = [];
const check = (name, actual, expected) => {
  results.push([String(actual) === String(expected) ? 'PASS' : 'FAIL', name, String(actual)]);
};

const PASSCODE = 'test-pass-2026';

// Most tests want a member who is already accepted, so the staff tap lives in
// one helper. The tests about the waiting state use the routes directly.
const confirm = (memberId, code) => run('admin/member-approve', {
  method: 'POST', passcode: code, body: { memberId },
});

at('2026-10-18T01:00:00Z');
let r = await run('admin/members', { passcode: PASSCODE });
check('admin blocked before claim', r.payload.error, 'admin_not_configured');
r = await run('admin/claim', { method: 'POST', body: { passcode: 'abc' } });
check('short passcode rejected', r.payload.error, 'invalid_passcode');
r = await run('admin/claim', { method: 'POST', body: { passcode: PASSCODE } });
check('claim stores passcode', r.payload.ok, true);
r = await run('admin/claim', { method: 'POST', body: { passcode: 'another-one' } });
check('second claim rejected', r.payload.error, 'admin_already_configured');
r = await run('admin/members', { passcode: 'nope' });
check('wrong passcode rejected', r.status, 401);
r = await run('admin/members');
check('missing passcode rejected', r.status, 401);
r = await run('admin/settings');
check('settings needs passcode', r.status, 401);
r = await run('admin/members', { passcode: PASSCODE });
check('roster opens with passcode', r.payload.ok, true);
check('settings hidden from public', !JSON.stringify(r.payload).includes('admin_hash'), true);
r = await run('config');
check('config hides passcode fields', !JSON.stringify(r.payload).includes('admin_'), true);

// Sunday 2026-10-18, 09:00 Taipei = 01:00Z
at('2026-10-18T01:00:00Z');
r = await run('config');
check('config on Sunday', r.payload.isSunday, true);
check('config serviceDate', r.payload.serviceDate, '2026-10-18');
check('openMinutes = 10:00 - 30', r.payload.openMinutes, 570);
check('closeMinutes = 12:00', r.payload.closeMinutes, 720);
check('church name default', r.payload.churchName, '基督教葡萄園福音教會');

r = await run('checkin', { method: 'POST', body: { memberId: '00000000-0000-4000-8000-000000000000', ...CHURCH, accuracy: 15 } });
check('unknown member id rejected', r.payload.error, 'member_not_found');

r = await run('register', { method: 'POST', body: { name: '陳愛信' } });
check('register ok', r.payload.ok, true);
const memberA = r.payload.memberId;
check('a newcomer waits for staff', r.payload.pending, true);

r = await run('checkin', { method: 'POST', body: { memberId: memberA, ...CHURCH, accuracy: 15 } });
check('waiting member cannot check in', r.payload.error, 'pending_approval');

r = await run('member', { params: { memberId: memberA } });
check('member page shows the waiting state', r.payload.member.pending, true);

r = await run('register', { method: 'POST', body: { name: '  陳愛信  ' } });
check('same name restores the same member', r.payload.memberId, memberA);
check('restore flagged', r.payload.restored, true);
check('still waiting after re-register', r.payload.pending, true);

r = await run('admin/member-approve', { method: 'POST', body: { memberId: memberA } });
check('confirming needs the passcode', r.status, 401);
r = await run('admin/member-approve', { method: 'POST', passcode: PASSCODE, body: { memberId: 'nope' } });
check('confirming needs a real id', r.payload.error, 'invalid_member');
r = await run('admin/member-approve', { method: 'POST', passcode: PASSCODE, body: { memberId: '00000000-0000-4000-8000-000000000000' } });
check('confirming a missing row is refused', r.payload.error, 'member_not_found');
r = await confirm(memberA, PASSCODE);
check('staff can confirm a newcomer', r.payload.ok, true);
check('confirmed member is no longer waiting', r.payload.member.pending, false);
r = await run('member', { params: { memberId: memberA } });
check('member page now lets them in', r.payload.member.pending, false);

r = await run('checkin', { method: 'POST', body: { memberId: memberA, ...CHURCH, accuracy: 15 } });
check('checkin at 09:00 still too early', r.payload.error, 'too_early');

// 10:15 Taipei — inside the window
at('2026-10-18T02:15:00Z');
r = await run('checkin', { method: 'POST', body: { memberId: memberA, ...CHURCH, accuracy: 15 } });
check('checkin inside window', r.payload.ok, true);
check('checkin distance', r.payload.distanceM, 0);
check('checkin returns self result', r.payload.results.length, 1);
check('first checkin is new', r.payload.results[0].already, false);

r = await run('checkin', { method: 'POST', body: { memberId: memberA, ...CHURCH, accuracy: 15 } });
check('duplicate checkin is idempotent', r.payload.results[0].already, true);
check('duplicate keeps original time', r.payload.results[0].checkedInAt, '2026-10-18T02:15:00.000Z');

const second = await run('register', { method: 'POST', body: { name: '林恩慈' } });
const memberB = second.payload.memberId;
await confirm(memberB, PASSCODE);

r = await run('checkin', { method: 'POST', body: { memberId: memberB, latitude: 25.05, longitude: 121.565, accuracy: 15 } });
check('checkin 1.9km away rejected', r.payload.error, 'outside_church');

r = await run('checkin', { method: 'POST', body: { memberId: memberB, ...CHURCH, accuracy: 400 } });
check('coarse GPS rejected', r.payload.error, 'location_too_imprecise');

r = await run('checkin', { method: 'POST', body: { memberId: memberB, ...CHURCH, accuracy: 15 } });
check('second member checks in', r.payload.ok, true);

// ---- family: a guardian registers children and checks them in with one tap ----
r = await run('register-child', { method: 'POST', body: { guardianId: memberA, name: '陳小恩' } });
check('child registered', r.payload.ok, true);
const childA = r.payload.childId;
r = await run('register-child', { method: 'POST', body: { guardianId: memberA, name: '陳小滿' } });
const childB = r.payload.childId;

r = await run('register-child', { method: 'POST', body: { guardianId: childA, name: '陳第三代' } });
check('a child cannot register a child', r.payload.error, 'guardian_is_child');
r = await run('register-child', { method: 'POST', body: { guardianId: memberA, name: '林恩慈' } });
check('duplicate name rejected for children', r.payload.error, 'name_taken');

r = await run('member', { params: { memberId: memberA } });
check('guardian sees two children', r.payload.children.length, 2);
r = await run('member', { params: { memberId: childA } });
check('child sees its guardian', r.payload.guardianName, '陳愛信');

r = await run('checkin', { method: 'POST', body: { memberId: childA, ...CHURCH, accuracy: 15 } });
check('child cannot check in alone', r.payload.error, 'child_needs_guardian');

r = await run('checkin', { method: 'POST', body: { memberId: memberB, proxyIds: [childA], ...CHURCH, accuracy: 15 } });
check('adult cannot proxy another adult', r.payload.error, 'proxy_not_allowed');
r = await run('checkin', { method: 'POST', body: { memberId: memberB, proxyIds: [childA], ...CHURCH, accuracy: 15 } });
check('someone else child is refused', r.payload.error, 'proxy_not_allowed');

r = await run('checkin', { method: 'POST', body: { memberId: memberA, proxyIds: [childA, childB], ...CHURCH, accuracy: 15 } });
check('one tap covers the family', r.payload.results.length, 3);
check('children written', r.payload.results.filter((x) => !x.already).length, 2);
r = await run('checkin', { method: 'POST', body: { memberId: memberA, proxyIds: [childA, childB], ...CHURCH, accuracy: 15 } });
check('family re-tap is idempotent', r.payload.results.every((x) => x.already), true);

// A child who stayed home is simply left off the list.
r = await run('register-child', { method: 'POST', body: { guardianId: memberA, name: '陳小足' } });
const childC = r.payload.childId;
r = await run('checkin', { method: 'POST', body: { memberId: memberA, proxyIds: [], ...CHURCH, accuracy: 15 } });
check('unticked child is not written', r.payload.results.length, 1);
r = await run('checkin', {
  method: 'POST',
  body: { memberId: memberA, proxyIds: Array.from({ length: 21 }, () => crypto.randomUUID()), ...CHURCH, accuracy: 15 },
});
check('oversized proxy list rejected', r.payload.error, 'proxy_not_allowed');

// Parent and child are now two separate taps: 「家長有來但是小孩沒來」 has to be
// recordable without dragging the absent one along, and the same in reverse.
const split = await run('register', { method: 'POST', body: { name: '分開打卡家長' } });
const splitGuardian = split.payload.memberId;
await confirm(splitGuardian, PASSCODE);
const splitKid = await run('register-child', { method: 'POST', body: { guardianId: splitGuardian, name: '分開打卡小孩' } });
const kidId = splitKid.payload.childId;

r = await run('checkin', { method: 'POST', body: { memberId: splitGuardian, ...CHURCH, accuracy: 15 } });
check('the parent taps for themselves alone', r.payload.results.length, 1);
r = await run('checkin', {
  method: 'POST',
  body: { memberId: splitGuardian, includeSelf: false, proxyIds: [kidId], ...CHURCH, accuracy: 15 },
});
check('a second tap covers only the child', r.payload.results.length, 1);
check('the parent is not written by the child tap', r.payload.results.some((x) => x.memberId === splitGuardian), false);
r = await run('checkin', {
  method: 'POST',
  body: { memberId: splitGuardian, includeSelf: false, proxyIds: [kidId], ...CHURCH, accuracy: 15 },
});
check('the child re-tap is idempotent', r.payload.results[0].already, true);
r = await run('checkin', {
  method: 'POST', body: { memberId: splitGuardian, includeSelf: false, proxyIds: [], ...CHURCH, accuracy: 15 },
});
check('a children tap with nobody ticked does nothing', r.payload.error, 'nothing_to_check_in');
r = await run('checkin', {
  method: 'POST', body: { memberId: splitGuardian, includeSelf: 'no', ...CHURCH, accuracy: 15 },
});
check('includeSelf has to be a real boolean', r.payload.error, 'invalid_active');
r = await run('checkin', {
  method: 'POST', body: { memberId: splitGuardian, includeSelf: false, proxyIds: [memberB], ...CHURCH, accuracy: 15 },
});
check('a children tap still refuses somebody else', r.payload.error, 'proxy_not_allowed');

const absent = await run('register', { method: 'POST', body: { name: '未到的家長' } });
await confirm(absent.payload.memberId, PASSCODE);
const aloneKid = await run('register-child', { method: 'POST', body: { guardianId: absent.payload.memberId, name: '自己來的孩子' } });
r = await run('checkin', {
  method: 'POST',
  body: { memberId: absent.payload.memberId, includeSelf: false, proxyIds: [aloneKid.payload.childId], ...CHURCH, accuracy: 15 },
});
check('a child can be checked in while the parent has no row', r.payload.results.length, 1);
r = await run('my-checkins', { params: { memberId: absent.payload.memberId } });
check('the absent parent stays absent', r.payload.items.filter((x) => x.memberId === absent.payload.memberId).length, 0);
check('the child row still shows in the family list', r.payload.items.length, 1);

r = await run('admin/member-delete', { method: 'POST', passcode: PASSCODE, body: { memberId: splitGuardian, includeChildren: true } });
check('split-test family removed', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: PASSCODE, body: { memberId: absent.payload.memberId, includeChildren: true } });
check('absent-parent test family removed', r.payload.ok, true);

// 12:05 Taipei — window closed
at('2026-10-18T04:05:00Z');
const third = await run('register', { method: 'POST', body: { name: '王大力' } });
const memberC = third.payload.memberId;
await confirm(memberC, PASSCODE);
r = await run('checkin', { method: 'POST', body: { memberId: third.payload.memberId, ...CHURCH, accuracy: 15 } });
check('checkin after 12:00 rejected', r.payload.error, 'window_closed');

// Monday
at('2026-10-19T02:00:00Z');
r = await run('checkin', { method: 'POST', body: { memberId: memberA, ...CHURCH, accuracy: 15 } });
check('a day with no gathering is refused', r.payload.error, 'not_service_day');

// Records
r = await run('my-checkins', { params: { memberId: memberA } });
check('guardian records cover the family', r.payload.items.length, 3);
check('record serviceDate', r.payload.items[0].service_date, '2026-10-18');
check('records name each child', new Set(r.payload.items.map((x) => x.name)).size, 3);

// Admin gate
r = await run('admin/members', { passcode: 'wrong' });
check('bad passcode rejected', r.status, 401);
r = await run('admin/members');
check('missing passcode rejected', r.status, 401);

r = await run('admin/week', { passcode: PASSCODE });
check('week present count', r.payload.present.length, 4);
check('week absent count', r.payload.absent.length, 2);
check('week serviceDate', r.payload.serviceDate, '2026-10-18');
check('week roster has no phone field', r.payload.present[0].phone, 'undefined');

r = await run('admin/month', { passcode: PASSCODE, params: { month: '2026-10' } });
check('october sundays', r.payload.days.join(','), '2026-10-04,2026-10-11,2026-10-18,2026-10-25');
check('october roster rows', r.payload.rows.length, 6);
check('top row attendance', r.payload.rows[0].attended, 1);

r = await run('admin/member-active', { method: 'POST', passcode: PASSCODE, body: { memberId: memberB, active: false } });
check('deactivate member', r.payload.member.active, false);
at('2026-10-18T02:15:00Z');
r = await run('checkin', { method: 'POST', body: { memberId: memberB, ...CHURCH, accuracy: 15 } });
check('deactivated member cannot check in', r.payload.error, 'member_deactivated');
r = await run('register', { method: 'POST', body: { name: '林恩慈' } });
check('deactivated name cannot re-register', r.payload.error, 'member_deactivated');

r = await run('admin/settings', {
  method: 'POST',
  passcode: PASSCODE,
  body: { earlyMinutes: 45, radiusM: 220, serviceStart: '09:30' },
});
check('settings saved', r.payload.settings.early_minutes, 45);
r = await run('config');
check('config reflects new window', r.payload.openMinutes, 525);

r = await run('admin/settings', { method: 'POST', passcode: PASSCODE, body: { latitude: 200 } });
check('invalid latitude rejected', r.payload.error, 'invalid_latitude');
r = await run('admin/settings', { method: 'POST', passcode: PASSCODE, body: { serviceEnd: '09:00' } });
check('inverted window rejected', r.payload.error, 'invalid_window_order');
r = await run('admin/settings', { method: 'POST', passcode: PASSCODE, body: { radiusM: 5 } });
check('tiny radius rejected', r.payload.error, 'invalid_radius');

r = await run('admin/export.csv', { passcode: PASSCODE, params: { from: '2026-10-01', to: '2026-10-31' } });
const lines = r.payload.trim().split('\r\n');
check('csv line count', lines.length, 7);
check('csv header', lines[0], '"姓名","身份","出席次數","2026-10-04","2026-10-11","2026-10-18","2026-10-25","狀態"');
check('csv marks attendance', /"陳愛信","未選","1","","","V","","有效"/.test(r.payload), true);

// ---- staff back-filling a member who has no phone ----
r = await run('admin/checkin', { method: 'POST', body: { memberId: third.payload.memberId, ...CHURCH, accuracy: 15 } });
check('back-fill needs the passcode', r.status, 401);
r = await run('admin/checkin', {
  method: 'POST', passcode: PASSCODE,
  body: { memberId: '00000000-0000-4000-8000-000000000000', ...CHURCH, accuracy: 15 },
});
check('back-fill unknown member', r.payload.error, 'member_not_found');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: third.payload.memberId } });
check('staff back-fill works with no location at all', r.payload.ok, true);
check('back-fill names the member', r.payload.name, '王大力');
check('and echoes which gathering it wrote', r.payload.serviceDate, '2026-10-18');
r = await run('admin/checkin', {
  method: 'POST', passcode: PASSCODE,
  body: { memberId: childC, latitude: 25.05, longitude: 121.565, accuracy: 15 },
});
check('a staff device far from church still back-fills', r.payload.ok, true);
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: childC, serviceDate: '2026-10-18' } });
check('that back-fill is still one row', r.payload.already, true);
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberB, serviceDate: '2026-10-18' } });
check('back-fill refuses a deactivated member', r.payload.error, 'member_deactivated');
at('2026-10-18T04:05:00Z');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: '2026-10-18' } });
check('the closed window does not stop the staff', r.payload.already, true);
at('2026-10-21T02:00:00Z');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: '2026-10-18' } });
check('a midweek day can back-fill a past Sunday', r.payload.already, true);
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC } });
check('with no date named it falls back to the latest gathering', r.payload.serviceDate, '2026-10-18');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: '2026-10-21' } });
check('a Wednesday cannot be registered as a gathering', r.payload.error, 'invalid_service_date');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: 'xx-yy' } });
check('a malformed date is refused', r.payload.error, 'invalid_service_date');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: '2026-10-25' } });
check('a gathering that has not happened yet is refused', r.payload.error, 'service_date_in_future');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: memberC, serviceDate: '2026-09-06' } });
check('nobody can be back-filled before they signed up', r.payload.error, 'member_not_registered_yet');
// A throwaway registered in September proves the tap really writes a row on a
// midweek day, not just that an existing row is recognised as a duplicate.
at('2026-09-01T02:00:00Z');
const early = await run('admin/register', { method: 'POST', passcode: PASSCODE, body: { name: '補打卡測試', category: 'adult' } });
const earlyId = early.payload.member.id;
at('2026-10-21T02:00:00Z');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: earlyId, serviceDate: '2026-09-06' } });
check('a past Sunday can be registered on a Wednesday with no GPS', r.payload.ok, true);
check('the row lands on the date the staff chose', r.payload.serviceDate, '2026-09-06');
check('and it says which gathering that date is', r.payload.serviceKind, 'sunday');
r = await run('admin/checkin', { method: 'POST', passcode: PASSCODE, body: { memberId: earlyId, serviceDate: '2026-10-16' } });
check('the same staff tap can register a past Friday', r.payload.ok, true);
// The live column is NOT NULL, so "no GPS" has to be stored as a number.
check('stored with the -1 sentinel instead of null',
  tables.checkins.find((c) => c.member_id === earlyId && c.service_date === '2026-10-16').distance_m, -1);
r = await run('admin/week', { passcode: PASSCODE, params: { kind: 'friday', serviceDate: '2026-10-16' } });
check('the back-filled Friday shows up in that week', r.payload.present.some((m) => m.name === '補打卡測試'), true);
check('shown as staff-entered, with no distance to report',
  String(r.payload.present.find((m) => m.name === '補打卡測試').distanceM), 'null');
r = await run('admin/member-delete', { method: 'POST', passcode: PASSCODE, body: { memberId: earlyId } });
check('the throwaway is removed again', r.payload.ok, true);
at('2026-10-18T02:15:00Z');

r = await run('register', { method: 'POST', body: { name: '   ' } });
check('blank name rejected', r.payload.error, 'invalid_name');
r = await run('register', { method: 'POST', body: { name: 'x'.repeat(41) } });
check('overlong name rejected', r.payload.error, 'invalid_name');
r = await run('register', { method: 'POST', body: { name: '測試', phone: '0912345678' } });
check('phone is ignored', r.payload.ok, true);
r = await run('nope');
check('unknown action 404', r.status, 404);
r = await run('checkin', { method: 'GET' });
check('GET on checkin rejected', r.status, 405);

r = await run('admin/settings', { passcode: PASSCODE });
check('settings GET hides passcode fields', !JSON.stringify(r.payload).includes('admin_'), true);
// 2026-11-27 他把憑證壓成兩組：「一般管理員」這一級取消了，改這一組的舊 route 也跟著消失。
// 同工共用那一組現在只能由最高管理員在設定頁改（admin/worker-passcode），最高管理員那一組走 admin/super-password。
r = await run('admin/passcode', { method: 'POST', passcode: PASSCODE, body: { passcode: 'grape-2026' } });
check('舊的 admin/passcode 這條路沒了', r.status, 404);
r = await run('admin/worker-passcode', { method: 'POST', passcode: PASSCODE, noConfirm: true, body: { passcode: 'grape-2026' } });
check('換同工密碼要先再打一次現在這組', r.payload.error, 'confirm_required');
r = await run('admin/worker-passcode', { method: 'POST', passcode: PASSCODE, body: { passcode: 'x'.repeat(65), confirm: PASSCODE } });
check('overlong new passcode rejected', r.payload.error, 'invalid_passcode');
r = await run('admin/worker-passcode', { method: 'POST', passcode: PASSCODE, body: { passcode: 'grape-2026', confirm: PASSCODE } });
check('passcode changed', r.payload.ok, true);
r = await run('admin/members', { passcode: PASSCODE });
check('old passcode no longer works', r.status, 401);
r = await run('admin/members', { passcode: 'grape-2026' });
check('new passcode works', r.payload.ok, true);

// ---- removing a member for good ----
let ADMIN = 'grape-2026';
r = await run('admin/member-delete', { method: 'POST', passcode: PASSCODE, body: { memberId: childC } });
check('delete needs the passcode', r.status, 401);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: 'nope' } });
check('delete rejects a bad id', r.payload.error, 'invalid_member');
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: '00000000-0000-4000-8000-000000000000' } });
check('delete of a missing member', r.payload.error, 'member_not_found');
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: childC } });
check('child deleted', r.payload.ok, true);
check('child delete reports the name', r.payload.name, '陳小足');
check('child delete sweeps his record', r.payload.removedCheckins, 1);
r = await run('member', { params: { memberId: memberA } });
check('guardian loses the deleted child', r.payload.children.length, 2);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: memberA } });
check('guardian delete asks about children', r.payload.error, 'member_has_children');
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: memberA, includeChildren: true } });
check('guardian delete confirmed', r.payload.ok, true);
check('guardian delete takes the family', r.payload.removedMembers, 3);
check('guardian delete clears their records', r.payload.removedCheckins, 3);
r = await run('admin/members', { passcode: ADMIN });
check('roster drops the family', r.payload.members.some((m) => m.name.startsWith('陳小') || m.name === '陳愛信'), false);
r = await run('register', { method: 'POST', body: { name: '陳愛信' } });
check('a deleted name can register again', r.payload.ok, true);
check('and has to be confirmed again', r.payload.pending, true);
r = await run('admin/week', { passcode: ADMIN });
check('week report drops them', r.payload.present.some((m) => m.name === '陳愛信'), false);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: third.payload.memberId } });
check('single member delete', r.payload.ok, true);

// ---- security: passcode storage, brute-force throttle, validation, headers ----
const digestHex = async (value) => {
  const bits = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

at('2026-10-18T02:20:00Z');
const LEGACY_SALT = 'deadbeefcafebabe0123456789abcdef';
const settingRow = (key) => tables.settings.find((row) => row.key === key);
const putSetting = (key, v) => {
  const row = settingRow(key);
  if (row) row.value = { v };
  else tables.settings.push({ key, value: { v } });
};
// 這一節測的是「舊站那組管理員密碼自己搬到同工那一欄」（handler 的 adoptLegacyPasscode）。
// 先把這一臺資料庫假裝成剛從舊站灌進來的樣子：只有 admin_hash／admin_salt 兩筆舊格式，
// 沒有 worker_hash；測完再把後來那組共用密碼原封不動放回原位，後面每一節照舊用 ADMIN 進門。
const LEGACY_ADMIN = 'grape-2026';
const savedWorker = settingRow('worker_hash')?.value.v;
const savedSalt = settingRow('staff_salt')?.value.v;
tables.settings = tables.settings.filter((row) => !['worker_hash', 'staff_salt', 'admin_hash', 'admin_salt'].includes(row.key));
putSetting('admin_hash', await digestHex(`${LEGACY_SALT}|${LEGACY_ADMIN}`));
putSetting('admin_salt', LEGACY_SALT);
r = await run('admin/members', { passcode: LEGACY_ADMIN, ip: '192.0.2.50' });
check('old sha256 verifier still logs in', r.payload.ok, true);
r = await run('admin/members', { passcode: 'not-the-passcode', ip: '192.0.2.50' });
check('old verifier still rejects a wrong passcode', r.status, 401);
check('舊的 admin_hash 這一欄搬完就從資料庫消失', settingRow('admin_hash'), undefined);
check('舊的 admin_salt 也一起搬走', settingRow('admin_salt'), undefined);
check('搬過去以後同一組密碼照樣進得來', (await run('admin/members', { passcode: LEGACY_ADMIN, ip: '192.0.2.50' })).payload.ok, true);
check('login stretched the stored verifier', String(settingRow('worker_hash').value.v).startsWith(`pbkdf2$${PBKDF2_ROUNDS}$`), true);
check('stored verifier no longer holds the passcode itself', String(settingRow('worker_hash').value.v).includes(LEGACY_ADMIN), false);
check('最高管理員那一組不會被舊密碼冒充', (await run('admin/roles', { passcode: LEGACY_ADMIN, identity: '林偉德', ip: '192.0.2.51' })).payload.error, 'super_role_required');
tables.settings = tables.settings.filter((row) => !['worker_hash', 'staff_salt'].includes(row.key));
putSetting('worker_hash', savedWorker);
putSetting('staff_salt', savedSalt);
r = await run('admin/members', { passcode: ADMIN, ip: '192.0.2.50' });
check('搬完以後原本那組共用密碼照舊能用', r.payload.ok, true);

const BRUTE = '198.51.100.9';
const guesses = [];
for (let i = 0; i < 18; i += 1) {
  guesses.push((await run('admin/members', { passcode: `guess-number-${i}`, ip: BRUTE })).status);
}
check('passcode guesses allowed up to the window cap', guesses.filter((c) => c === 401).length, 15);
check('further guesses are refused', guesses.filter((c) => c === 429).length, 3);
r = await run('admin/members', { passcode: ADMIN, ip: BRUTE });
check('a throttled address stays out even with the right passcode', r.status, 429);
check('refusal says when to come back', r.headers['retry-after'], '60');
at('2026-10-18T02:21:30Z');
r = await run('admin/members', { passcode: ADMIN, ip: BRUTE });
check('throttle clears after its window', r.payload.ok, true);

r = await run('admin/members', { passcode: ADMIN });
check('replies refuse to be sniffed as another type', r.headers['x-content-type-options'], 'nosniff');
r = await run('admin/month', { passcode: ADMIN, params: { month: '2026-13' } });
check('impossible month rejected', r.payload.error, 'invalid_month');
r = await run('admin/week', { passcode: ADMIN, params: { serviceDate: '2026-13-01' } });
check('impossible service date rejected', r.payload.error, 'invalid_date');
r = await run('admin/export.csv', { passcode: ADMIN, params: { from: '2020-01-01', to: '2026-01-01' } });
check('overwide export range rejected', r.payload.error, 'invalid_range');
r = await run('register', { method: 'POST', body: { name: '外來測試' }, origin: 'https://evil.test' });
check('foreign origin cannot post here', r.status, 403);

// The deployed Function sees an internal request.url host while the browser sends
// the site's public host, so the forwarded headers must satisfy the check too.
r = await run('register', {
  method: 'POST', body: { name: '站台外測試甲' }, origin: 'https://vineyard.example', headers: { host: 'vineyard.example' },
});
check('same-site post passes on the host header', r.payload.ok, true);
r = await run('register', {
  method: 'POST', body: { name: '站台外測試乙' }, origin: 'https://vineyard.example',
  headers: { 'x-forwarded-host': 'vineyard.example' },
});
check('same-site post passes on the forwarded host', r.payload.ok, true);
r = await run('register', {
  method: 'POST', body: { name: '站台外測試丙' }, origin: 'https://evil.test', headers: { host: 'vineyard.example' },
});
check('host header does not forgive a foreign origin', r.status, 403);

const probe = await run('register', { method: 'POST', body: { name: '安全測試用' } });
await confirm(probe.payload.memberId, ADMIN);
r = await run('checkin', {
  method: 'POST',
  body: { memberId: probe.payload.memberId, latitude: 0, longitude: 0, accuracy: 10 },
});
check('0,0 position rejected as fake', r.payload.error, 'invalid_location');
r = await run('checkin', {
  method: 'POST',
  body: { memberId: probe.payload.memberId, ...CHURCH, accuracy: 0 },
});
check('zero accuracy rejected', r.payload.error, 'invalid_accuracy');
const ZWSP = String.fromCharCode(8203);
const ZWNJ = String.fromCharCode(8204);
r = await run('register', { method: 'POST', body: { name: ZWSP + ZWNJ } });
check('invisible-only name rejected', r.payload.error, 'invalid_name');
r = await run('register', { method: 'POST', body: { name: `林${ZWSP}恩慈` } });
check('zero-width name resolves to the same person', r.payload.error, 'member_deactivated');
const formula = await run('register', { method: 'POST', body: { name: '=HYPERLINK' } });
await confirm(formula.payload.memberId, ADMIN);
r = await run('admin/export.csv', { passcode: ADMIN, params: { from: '2026-10-01', to: '2026-10-31' } });
check('csv neutralises a formula-looking name', r.payload.includes(`"'=HYPERLINK"`), true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: formula.payload.memberId } });
check('formula test member removed', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: probe.payload.memberId } });
check('security test member removed', r.payload.ok, true);

// ---- 代禱事項：會友提交、同工放出，會友頁只看得到放出的 ----
at('2026-10-18T03:00:00Z');
const writer = await run('register', { method: 'POST', body: { name: '代禱測試用' }, ip: '203.0.113.11' });
check('prayer writer registered', writer.payload.ok, true);
r = await run('pray-submit', {
  method: 'POST',
  body: { memberId: writer.payload.memberId, text: '還沒確認就想送出去' },
  ip: '203.0.113.21',
});
check('a waiting person cannot file a request', r.payload.error, 'pending_approval');
await confirm(writer.payload.memberId, ADMIN);
r = await run('pray-submit', {
  method: 'POST',
  body: { memberId: writer.payload.memberId, text: '  請一起禱告 母親手術順利   ' },
  ip: '203.0.113.11',
});
check('member can submit a request', r.payload.ok, true);
const prayerId = r.payload.id;
check('submitted text is tidied', tables.prayers[0].body, '請一起禱告 母親手術順利');
check('a new request stays hidden', tables.prayers[0].published, false);
check('author comes from the roster', tables.prayers[0].author_name, '代禱測試用');
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('hidden request is not on the public list', r.payload.items.length, 0);
r = await run('admin/prayers');
check('staff list needs the passcode', r.status, 401);
r = await run('admin/prayers', { passcode: ADMIN });
check('staff see the hidden request', r.payload.items.length, 1);
check('staff see who wrote it', r.payload.items[0].author_name, '代禱測試用');
r = await run('pray-submit', { method: 'POST', body: { memberId: crypto.randomUUID(), text: '不認識的人' }, ip: '203.0.113.12' });
check('unknown member cannot submit', r.payload.error, 'member_not_found');
r = await run('pray-submit', { method: 'POST', body: { memberId: writer.payload.memberId, text: '一' }, ip: '203.0.113.13' });
check('one character request refused', r.payload.error, 'invalid_prayer');
r = await run('pray-submit', { method: 'POST', body: { memberId: writer.payload.memberId, text: '呀'.repeat(501) }, ip: '203.0.113.14' });
check('overlong request refused', r.payload.error, 'invalid_prayer');
r = await run('pray-submit', { method: 'POST', body: { memberId: writer.payload.memberId, text: '   ' }, ip: '203.0.113.15' });
check('blank request refused', r.payload.error, 'invalid_prayer');
at('2026-10-18T03:00:30Z');
r = await run('pray-submit', { method: 'POST', body: { memberId: writer.payload.memberId, text: `${ZWSP}手術${ZWSP}順利${ZWSP}` }, ip: '203.0.113.16' });
check('zero-width characters are stripped', tables.prayers[1].body, '手術順利');
const prayerId2 = r.payload.id;
let submitAll = [];
for (let i = 0; i < 31; i += 1) {
  submitAll.push((await run('pray-submit', {
    method: 'POST', body: { memberId: writer.payload.memberId, text: `刷屏測試 ${i}` }, ip: '203.0.113.99',
  })).status);
}
check('prayer flood stopped once the window fills', submitAll.filter((c) => c === 429).length >= 1, true);
const submitted = tables.prayers.filter((row) => row.id === prayerId || row.id === prayerId2);
tables.prayers.length = 0;
tables.prayers.push(...submitted);
at('2026-10-18T03:01:00Z');
r = await run('admin/prayer-edit', { method: 'POST', passcode: ADMIN, body: { id: prayerId, text: '一起為姊妹的手術禱告。' } });
check('staff can rewrite the wording', r.payload.ok, true);
r = await run('admin/prayer-edit', { method: 'POST', passcode: ADMIN, body: { id: prayerId, text: '' } });
check('staff cannot blank out a request', r.payload.error, 'invalid_prayer');
r = await run('admin/prayer-publish', { method: 'POST', passcode: ADMIN, body: { id: prayerId, published: true } });
check('staff release the request', r.payload.published, true);
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('released request shows publicly', r.payload.items.length, 1);
check('released wording is the staff version', r.payload.items[0].body, '一起為姊妹的手術禱告。');
check('public list hides the member id', r.payload.items[0].member_id === undefined, true);
r = await run('admin/prayer-publish', { method: 'POST', passcode: ADMIN, body: { id: prayerId2, published: true } });
check('staff release the second request', r.payload.published, true);
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('public list is newest first', r.payload.items[0].id, prayerId2);
r = await run('admin/prayer-publish', { method: 'POST', passcode: ADMIN, body: { id: prayerId2, published: false } });
check('staff can take it back', r.payload.published, false);
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('taken back means gone from the page', r.payload.items.length, 1);
check('the retracted one is the hidden one', r.payload.items[0].id, prayerId);
r = await run('admin/prayers', { passcode: ADMIN });
check('retracted item still waits for staff', r.payload.items.length, 2);
check('unreleased items sort first', r.payload.items[0].id, prayerId2);
r = await run('admin/prayer-publish', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID(), published: true } });
check('release on a missing row is refused', r.payload.error, 'prayer_not_found');
r = await run('admin/prayer-delete', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID() } });
check('delete on a missing row is refused', r.payload.error, 'prayer_not_found');
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN, body: { text: '為教會的週三禱告會開放。', author: '同工甲' } });
check('staff can add a request', r.payload.ok, true);
const staffPrayer = r.payload.id;
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('staff request is public at once', r.payload.items.some((row) => row.body === '為教會的週三禱告會開放。'), true);
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN, body: { text: '沒有署名也照樣公開。' } });
check('staff item without a name falls back', r.payload.ok, true);
const staffPrayer2 = r.payload.id;
r = await run('admin/prayers', { passcode: ADMIN });
check('unnamed staff item is signed 同工', r.payload.items.find((row) => row.id === staffPrayer2).author_name, '同工');
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN,
  body: { text: '為長老們的身體代求。', author: '同工乙', title: '長老身體', category: '身體' } });
check('同工新增代禱能帶標題與分類', r.payload.ok, true);
const labelledPrayer = r.payload.id;
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('會友看得到代禱標題', r.payload.items.find((row) => row.id === labelledPrayer).title, '長老身體');
check('會友看得到代禱分類', r.payload.items.find((row) => row.id === labelledPrayer).category, '身體');
check('沒有標題的舊紀錄讀回空字串而不是壞掉', r.payload.items.find((row) => row.id === staffPrayer).title, '');
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN, body: { text: '分類亂寫。', category: '股票' } });
check('不認識的代禱分類被擋', r.payload.error, 'invalid_prayer_label');
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN, body: { text: '標題太長。', title: '長'.repeat(61) } });
check('代禱標題超過 60 字被擋', r.payload.error, 'invalid_prayer_label');
r = await run('admin/prayer-edit', { method: 'POST', passcode: ADMIN,
  body: { id: labelledPrayer, text: '為長老們的身體代求。', title: '長老的身體', category: '' } });
check('同工能改標題並清空分類', r.payload.ok, true);
r = await run('prayers', { params: { memberId: writer.payload.memberId } });
check('改過的標題讀得回來', r.payload.items.find((row) => row.id === labelledPrayer).title, '長老的身體');
check('清空後的分類是空字串', r.payload.items.find((row) => row.id === labelledPrayer).category, '');
await run('admin/prayer-delete', { method: 'POST', passcode: ADMIN, body: { id: labelledPrayer } });
r = await run('admin/prayer-delete', { method: 'POST', passcode: ADMIN, body: { id: staffPrayer } });
check('staff can delete a request', r.payload.ok, true);
r = await run('admin/prayer-add', { method: 'POST', body: { text: '沒有密碼的同工' } });
check('anonymous cannot add a request', r.status, 401);
r = await run('prayers', { method: 'POST' });
check('public list is read only', r.status, 405);
for (const row of [...tables.prayers]) {
  await run('admin/prayer-delete', { method: 'POST', passcode: ADMIN, body: { id: row.id } });
}
check('prayer test rows cleaned up', tables.prayers.length, 0);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: writer.payload.memberId } });
check('prayer test member removed', r.payload.ok, true);

// ---- 新會友要同工確認；知道同工密碼的人自己就能進來 ----
at('2026-10-18T03:05:00Z');
r = await run('register', { method: 'POST', body: { name: '密碼直接通過', passcode: ADMIN }, ip: '198.51.100.10' });
check('a correct passcode skips the waiting list', r.payload.pending, false);
const fast = r.payload.memberId;
r = await run('checkin', { method: 'POST', body: { memberId: fast, ...CHURCH, accuracy: 15 }, ip: '198.51.100.10' });
check('that person checks in right away', r.payload.ok, true);

r = await run('register', { method: 'POST', body: { name: '猜錯密碼', passcode: 'wrong-passcode-1' }, ip: '198.51.100.11' });
check('a wrong passcode is not refused outright', r.payload.ok, true);
check('a wrong passcode leaves them waiting', r.payload.pending, true);
check('the answer is the same as no passcode', r.status, 200);
const waiting = r.payload.memberId;

r = await run('register', { method: 'POST', body: { name: '長密碼', passcode: 'x'.repeat(200) }, ip: '198.51.100.12' });
check('an overlong passcode is not a way in', r.payload.pending, true);
check('nothing that looks like a passcode is stored',
  Object.keys(tables.members.find((row) => row.name === '長密碼')).join(',').includes('passcode'), false);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: tables.members.find((row) => row.name === '長密碼').id } });
check('overlong passcode test member removed', r.payload.ok, true);

r = await run('register-child', { method: 'POST', body: { guardianId: waiting, name: '等待中的小孩' }, ip: '198.51.100.11' });
check('a waiting guardian cannot add a child', r.payload.error, 'pending_approval');
r = await run('checkin', { method: 'POST', body: { memberId: waiting, ...CHURCH, accuracy: 15 }, ip: '198.51.100.11' });
check('staff back-fill also waits', r.payload.error, 'pending_approval');
r = await confirm(waiting, ADMIN);
check('staff confirm the guardian', r.payload.ok, true);
const kid = await run('register-child', { method: 'POST', body: { guardianId: waiting, name: '確認後的小孩' }, ip: '198.51.100.11' });
check('a confirmed guardian brings the child in', kid.payload.ok, true);
check('the child does not wait', tables.members.find((row) => row.id === kid.payload.childId).pending, false);
r = await run('checkin', { method: 'POST', body: { memberId: waiting, proxyIds: [kid.payload.childId], ...CHURCH, accuracy: 15 }, ip: '198.51.100.11' });
check('the pair checks in together', r.payload.results.length, 2);

const later = await run('register', { method: 'POST', body: { name: '只是等等' }, ip: '198.51.100.13' });
check('this one nobody has confirmed yet', later.payload.pending, true);
r = await run('admin/members', { passcode: ADMIN });
check('the roster still lists a waiting person', r.payload.members.some((m) => m.name === '只是等等' && m.pending === true), true);
r = await run('admin/week', { passcode: ADMIN });
check('the week report leaves the waiting out', r.payload.present.some((m) => m.name === '只是等等'), false);
r = await run('admin/month', { passcode: ADMIN, params: { month: '2026-10' } });
check('the month report leaves the waiting out', r.payload.rows.some((m) => m.name === '只是等等'), false);
r = await run('admin/export.csv', { passcode: ADMIN, params: { from: '2026-10-18', to: '2026-10-18' } });
check('the export leaves the waiting out', String(r.payload).includes('只是等等'), false);

let codeTries = [];
for (let i = 0; i < 8; i += 1) {
  codeTries.push((await run('register', {
    method: 'POST', body: { name: `猜密碼${i}`, passcode: 'wrong-passcode-9' }, ip: '198.51.100.77',
  })).status);
}
check('passcode guessing stops at the sixth try', codeTries.filter((code) => code === 429).length >= 1, true);
r = await run('register', { method: 'POST', body: { name: '換一個網路位置' }, ip: '198.51.100.78' });
check('a fresh address is not blocked', r.payload.ok, true);

for (const name of ['密碼直接通過', '猜錯密碼', '只是等等', '換一個網路位置']) {
  const row = tables.members.find((person) => person.name === name);
  if (row) await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: row.id, includeChildren: true } });
}
for (let i = 0; i < 8; i += 1) {
  const row = tables.members.find((person) => person.name === `猜密碼${i}`);
  if (row) await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: row.id } });
}
r = await run('admin/members', { passcode: ADMIN });
check('confirmation test members removed', r.payload.members.some((m) => m.name === '猜錯密碼'), false);

// ---- identity buckets, staff registration and the attendance rate ----
const CATEGORIES = ['child', 'youth', 'adult'];
// Staff asked to count 兒童／青年／大人 and to be able to sign somebody up for
// them, so these are the routes that make those numbers mean anything.
r = await run('admin/register', { method: 'POST', body: { name: '櫃台登記的大人', category: 'adult' } });
check('staff sign-up needs the passcode', r.payload.error, 'admin_unauthorized');

r = await run('admin/register', {
  method: 'POST', passcode: ADMIN, body: { name: '櫃台登記的大人', category: 'adult' },
});
check('staff can register a member', r.payload.ok, true);
// The roster tab prints the answer straight back, so it has to carry both fields.
check('the sign-up answer carries the name', r.payload.member.name, '櫃台登記的大人');
check('and the identity', r.payload.member.category, 'adult');
check('a signed-up person is already confirmed', r.payload.member.pending ?? false, false);
const deskAdult = tables.members.find((row) => row.name === '櫃台登記的大人');
check('the signed-up row carries the identity', deskAdult.category, 'adult');
check('the signed-up row waits for nobody', deskAdult.pending, false);
check('the signed-up row is a member', deskAdult.active, true);

r = await run('admin/register', {
  method: 'POST', passcode: ADMIN, body: { name: '櫃台登記的大人', category: 'adult' },
});
check('a duplicate name is refused', r.payload.error, 'name_taken');
r = await run('admin/register', {
  method: 'POST', passcode: ADMIN, body: { name: '身份寫錯的人', category: 'senior' },
});
check('an unknown identity is refused', r.payload.error, 'invalid_category');
r = await run('admin/register', {
  method: 'POST', passcode: ADMIN, body: { name: '忘記選身份的人' },
});
check('no identity chosen is refused', r.payload.error, 'invalid_category');

const youth = await run('register', {
  method: 'POST', body: { name: '自己選青年', category: 'youth' }, ip: '198.51.100.61',
});
check('a member can pick 青年', youth.payload.category, 'youth');
check('and it is stored', tables.members.find((row) => row.name === '自己選青年').category, 'youth');
r = await run('register', {
  method: 'POST', body: { name: 'AnotherMember', category: 'grownup' }, ip: '198.51.100.62',
});
check('a made-up identity cannot be registered', r.payload.error, 'invalid_category');
r = await run('register', { method: 'POST', body: { name: '自己選青年', category: 'adult' }, ip: '198.51.100.63' });
check('registering again keeps the first identity', r.payload.category, 'youth');

const youthKid = await run('register', {
  method: 'POST', body: { name: '已被確認的家長', category: 'adult' }, ip: '198.51.100.64',
});
await confirm(youthKid.payload.memberId, ADMIN);
const autoChild = await run('register-child', {
  method: 'POST', body: { guardianId: youthKid.payload.memberId, name: '自動是小孩' }, ip: '198.51.100.64',
});
check('a registered child counts as 兒童',
  tables.members.find((row) => row.id === autoChild.payload.childId).category, 'child');

r = await run('admin/member-category', {
  method: 'POST', passcode: ADMIN, body: { memberId: youth.payload.memberId, category: 'adult' },
});
check('staff can move a member between groups', r.payload.member.category, 'adult');
r = await run('admin/member-category', {
  method: 'POST', passcode: ADMIN, body: { memberId: youth.payload.memberId, category: 'unknown' },
});
check('and only to a real group', r.payload.error, 'invalid_category');
r = await run('admin/member-category', { method: 'POST', body: { memberId: youth.payload.memberId, category: 'adult' } });
check('changing the identity needs the passcode', r.payload.error, 'admin_unauthorized');

r = await run('admin/members', { passcode: ADMIN });
check('the roster reports the identity',
  r.payload.members.find((row) => row.name === '櫃台登記的大人').category, 'adult');
r = await run('admin/week', { passcode: ADMIN });
check('the week report carries it too',
  r.payload.absent.concat(r.payload.present).some((row) => row.name === '櫃台登記的大人' && row.category === 'adult'), true);
// The member page reads exactly this field to print 「我的身份」, so it is pinned
// here instead of in a browser.
r = await run('member', { params: { memberId: deskAdult.id } });
check('the member page gets their own identity', r.payload.member.category, 'adult');
r = await run('member', { params: { memberId: tables.members.find((row) => row.name === '陳愛信').id } });
check('a row with nothing chosen reads as 未選', r.payload.member.category ?? null, null);

// One person who has been around since September, present on two of the three
// Sundays so far, is the fraction the rate page has to show.
const veteran = '99990000-1111-4222-8333-abcdef000123';
tables.members.push({
  id: veteran, name: '九月中來過兩次', active: true, guardian_id: null, pending: false,
  category: 'youth', created_at: '2026-09-20T06:00:00.000Z',
});
for (const day of ['2026-10-04', '2026-10-11']) {
  tables.checkins.push({
    id: `${day.slice(8, 10)}000000-0000-4000-8000-000000000000`,
    member_id: veteran, member_name: '九月中來過兩次', service_date: day,
    checked_in_at: `${day}T02:30:00.000Z`, distance_m: 12,
  });
}
r = await run('admin/rate', { passcode: ADMIN, params: { period: '2026-10' } });
check('the rate window ends today, not next month', r.payload.to, '2026-10-18');
check('October has three Sundays so far', r.payload.days.join(','), '2026-10-04,2026-10-11,2026-10-18');
const veteranRow = r.payload.rows.find((row) => row.memberId === veteran);
check('two of three Sundays is the denominator', `${veteranRow.attended}/${veteranRow.eligible}`, '2/3');
check('and the percentage', veteranRow.rate, 66.7);
check('the rate table labels the identity', veteranRow.category, 'youth');
check('rate needs the passcode', (await run('admin/rate', { params: { period: '2026-10' } })).payload.error, 'admin_unauthorized');
check('a bad period is refused', (await run('admin/rate', { passcode: ADMIN, params: { period: 'Oct' } })).payload.error, 'invalid_period');
check('a future period is refused', (await run('admin/rate', { passcode: ADMIN, params: { period: '2027-01' } })).payload.error, 'period_not_started');
r = await run('admin/rate', { passcode: ADMIN, params: { period: '2026' } });
check('a whole year counts every Sunday of it', r.payload.days[0], '2026-01-04');
check('and the same person is still 2/3 in October',
  r.payload.rows.find((row) => row.memberId === veteran).attended, 2);
// The rate tab reads these exact keys, so they are pinned here rather than in a browser.
check('the rate page gets a headcount per identity',
  ['child', 'youth', 'adult', 'unset'].every((key) => Number.isInteger(r.payload.headcount[key])), true);
check('the rate page gets a rate per identity',
  ['child', 'youth', 'adult', 'unset'].every((key) => typeof r.payload.groupRates[key] === 'number'), true);
check('the rate page gets the church-wide rate', typeof r.payload.overallRate, 'number');
check('and how many people are in the table', r.payload.totalMembers, r.payload.rows.length);
r = await run('admin/rate.csv', { passcode: ADMIN, params: { period: '2026-10' } });
check('the rate file opens with the identity column',
  String(r.payload).includes('"姓名","身份","可參加主日數","出席主日數","打卡率(%)"'), true);check('the rate file lists the person', String(r.payload).includes('"九月中來過兩次","青年","3","2","66.7"'), true);
check('the rate file needs the passcode',
  (await run('admin/rate.csv', { params: { period: '2026-10' } })).status, 401);

const counted = await run('admin/members', { passcode: ADMIN });
const grownUps = counted.payload.members.filter((row) => row.active && !row.pending);
check('every countable member has an identity or is marked 未選',
  grownUps.every((row) => row.category === null || CATEGORIES.includes(row.category)), true);

for (const name of ['櫃台登記的大人', '自己選青年', '已被確認的家長', '自動是小孩']) {
  const row = tables.members.find((person) => person.name === name);
  if (row) await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: row.id, includeChildren: true } });
}
tables.checkins = tables.checkins.filter((row) => row.member_id !== veteran);
const gone = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: veteran } });
check('the throwaway rate member is removed', gone.payload.ok, true);
r = await run('admin/members', { passcode: ADMIN });
check('identity test members removed', r.payload.members.some((m) => m.name === '櫃台登記的大人'), false);

// ---- 星期五禱告會：另一場聚會、另一個時段、分開檢視 ----
// Two gatherings share one table and the schema did not change: the weekday of
// service_date is what turns a row back into 主日 or 禱告會. These checks hold
// that apart, because every report depends on it.
at('2026-10-17T02:00:00Z'); // 星期六 10:00 台北
const both = await run('admin/register', { method: 'POST', passcode: ADMIN, body: { name: '主日禱告都來了', category: 'adult' } });
const fridayOnly = await run('admin/register', { method: 'POST', passcode: ADMIN, body: { name: '只有禱告會', category: 'adult' } });
check('two throwaway members for the two gatherings', `${both.payload.ok},${fridayOnly.payload.ok}`, 'true,true');
const bothId = both.payload.member.id;
const fridayId = fridayOnly.payload.member.id;

at('2026-10-18T02:15:00Z'); // 主日 10:15
r = await run('admin/checkin', { method: 'POST', passcode: ADMIN, body: { memberId: bothId, ...CHURCH, accuracy: 15 } });
check('the Sunday back-fill still works', r.payload.ok, true);
check('and it labels the row 主日', r.payload.serviceKind, 'sunday');

at('2026-10-21T02:00:00Z'); // 星期三 10:00 台北，兩場聚會都不在今天是
r = await run('checkin', { method: 'POST', body: { memberId: fridayId, ...CHURCH, accuracy: 15 } });
check('a midweek day has no gathering', r.payload.error, 'not_service_day');
r = await run('config');
check('midweek config names no gathering', r.payload.serviceKind, null);
check('midweek config still lists both gatherings', r.payload.services.map((s) => s.key).join(','), 'sunday,friday');
check("midweek config points at this week's Sunday", r.payload.serviceDate, '2026-10-18');

at('2026-10-23T10:00:00Z'); // 星期五 18:00 台北
r = await run('config');
check('Friday config names the prayer meeting', r.payload.serviceKind, 'friday');
check('Friday config serviceDate', r.payload.serviceDate, '2026-10-23');
check('the Friday window opens at 19:30', r.payload.openMinutes, 1170);
check('and closes at 22:00', r.payload.closeMinutes, 1320);
check('the Friday window is also listed for the member page',
  r.payload.services.find((s) => s.key === 'friday').openMinutes, 1170);
r = await run('checkin', { method: 'POST', body: { memberId: fridayId, ...CHURCH, accuracy: 15 } });
check('before 19:30 the Friday window is shut', r.payload.error, 'too_early');

at('2026-10-23T11:40:00Z'); // 星期五 19:40 台北，時段內
r = await run('checkin', { method: 'POST', body: { memberId: bothId, ...CHURCH, accuracy: 15 } });
check('the Friday window opens for a Sunday member too', r.payload.ok, true);
check('the Friday row belongs to 禱告會', r.payload.serviceKind, 'friday');
check('the Friday row lands on the right date', r.payload.serviceDate, '2026-10-23');
check('last Sunday does not count as this Friday', r.payload.results?.[0]?.already, false);
r = await run('checkin', { method: 'POST', body: { memberId: bothId, ...CHURCH, accuracy: 15 } });
check('the same Friday cannot be tapped twice', r.payload.results?.[0]?.already, true);
r = await run('checkin', { method: 'POST', body: { memberId: fridayId, ...CHURCH, accuracy: 15 } });
check('the second person checks in on Friday', r.payload.ok, true);

at('2026-10-23T14:05:00Z'); // 星期五 22:05 台北
r = await run('checkin', { method: 'POST', body: { memberId: fridayId, ...CHURCH, accuracy: 15 } });
check('after 22:00 the Friday window is closed', r.payload.error, 'window_closed');
at('2026-10-23T11:45:00Z');

r = await run('my-checkins', { params: { memberId: bothId } });
const history = r.payload.items;
check('the member history labels the Friday row',
  history.find((item) => item.service_date === '2026-10-23')?.serviceKind, 'friday');
check('and the Sunday row below it',
  history.find((item) => item.service_date === '2026-10-18')?.serviceKind, 'sunday');

// The two week reports must never show each other's people.
r = await run('admin/week', { passcode: ADMIN, params: { kind: 'friday' } });
check('the Friday week report is a Friday', r.payload.serviceDate, '2026-10-23');
check('and says so', r.payload.serviceLabel, '星期五禱告會');
check('with the prayer-meeting window', `${r.payload.window.open},${r.payload.window.close}`, '1170,1320');
check('the Friday list holds both Friday people', r.payload.present.length, 2);
r = await run('admin/week', { passcode: ADMIN });
check('the default week report stays on Sunday', r.payload.serviceDate, '2026-10-18');
check('and names the Sunday service', r.payload.serviceLabel, '主日敬拜');
check('the Sunday list has only the one who came',
  r.payload.present.map((m) => m.name).includes('只有禱告會'), false);
check('the Friday-only person is merely absent on Sunday',
  r.payload.absent.map((m) => m.name).includes('只有禱告會'), true);
r = await run('admin/week', { passcode: ADMIN, params: { kind: 'monday' } });
check('an unknown gathering is refused', r.payload.error, 'invalid_service_kind');
r = await run('admin/week', { passcode: ADMIN, params: { serviceDate: '2026-10-21' } });
check('a date that is neither Sunday nor Friday has no report', r.payload.error, 'not_service_date');
r = await run('admin/week', { passcode: ADMIN, params: { serviceDate: '2026-10-16' } });
check('a past Friday can still be reviewed', `${r.payload.serviceDate},${r.payload.serviceKind}`, '2026-10-16,friday');

r = await run('admin/month', { passcode: ADMIN, params: { month: '2026-10', kind: 'friday' } });
check('October Fridays', r.payload.days.join(','), '2026-10-02,2026-10-09,2026-10-16,2026-10-23,2026-10-30');
check('the Friday table counts only the Friday',
  r.payload.rows.find((row) => row.name === '只有禱告會')?.dates.join(','), '2026-10-23');
check('and the other person\'s Sunday does not leak in',
  `${r.payload.rows.find((row) => row.name === '主日禱告都來了')?.attended}|`
  + r.payload.rows.find((row) => row.name === '主日禱告都來了')?.dates.join(','), '1|2026-10-23');
r = await run('admin/month', { passcode: ADMIN, params: { month: '2026-10' } });
check('the Sunday month table still shows four Sundays', r.payload.days.join(','), '2026-10-04,2026-10-11,2026-10-18,2026-10-25');
const sundayRow = r.payload.rows.find((row) => row.name === '主日禱告都來了');
check('where one Sunday is one Sunday, not two', `${sundayRow.attended}|${sundayRow.dates.join(',')}`, '1|2026-10-18');

r = await run('admin/rate', { passcode: ADMIN, params: { period: '2026-10', kind: 'friday' } });
check('the prayer meeting gets no rate at all', r.payload.error, 'rate_sunday_only');
check('and the refusal is a 400, not a server fault', r.status, 400);
r = await run('admin/rate.csv', { passcode: ADMIN, params: { period: '2026-10', kind: 'friday' } });
check('the rate file refuses the prayer meeting too', r.payload.error, 'rate_sunday_only');
r = await run('admin/rate', { passcode: ADMIN, params: { period: '2026-10', kind: 'sunday' } });
check('the Sunday rate stops at today', r.payload.to, '2026-10-23');
check('so three Sundays are countable', `${r.payload.serviceShort},${r.payload.dayCount}`, '主日,3');
check('one Friday never pads a Sunday denominator',
  r.payload.rows.find((row) => row.name === '只有禱告會')?.attended, 0);
r = await run('admin/rate', { passcode: ADMIN, params: { period: '2026-10' } });
check('a client that sends no gathering still means 主日', r.payload.serviceKind, 'sunday');

r = await run('admin/export.csv', { passcode: ADMIN, params: { from: '2026-10-01', to: '2026-10-31', kind: 'friday' } });
check('the Friday export lists only Fridays', String(r.payload).split('\r\n')[0],
  '"姓名","身份","出席次數","2026-10-02","2026-10-09","2026-10-16","2026-10-23","2026-10-30","狀態"');
check('the Friday export marks the Friday', String(r.payload).includes('"只有禱告會","大人","1"'), true);
check('the Friday export names itself',
  String(r.headers['content-disposition']).includes('attendance-friday-2026-10-01_2026-10-31'), true);
r = await run('admin/export.csv', { passcode: ADMIN, params: { from: '2026-10-01', to: '2026-10-31' } });
check('the default export still lists Sundays', String(r.payload).split('\r\n')[0].includes('"2026-10-04"'), true);

r = await run('admin/settings', { passcode: ADMIN });
check('the Friday window is readable in settings',
  `${r.payload.settings.friday_start},${r.payload.settings.friday_end}`, '19:30,22:00');
r = await run('admin/settings', { method: 'POST', passcode: ADMIN, body: { fridayStart: '22:30', fridayEnd: '21:00' } });
check('an inverted Friday window is refused', r.payload.error, 'invalid_window_order');
r = await run('admin/settings', { method: 'POST', passcode: ADMIN, body: { fridayStart: '7:30pm' } });
check('a malformed Friday time is refused', r.payload.error, 'invalid_clock');

for (const id of [bothId, fridayId]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id } });
  check('a Friday test member is removed', r.payload.ok, true);
}

// ---------------------------------------------------------------- 臨時投票
// Friday 2026-10-23, 19:45 Taipei. The window below is open right now, so the
// ballot tests are testing the code and not the clock.
const VOTE_WINDOW = { opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00' };
r = await run('admin/vote-create', { method: 'POST', body: { title: '沒有密碼的主題', options: ['甲', '乙'], ...VOTE_WINDOW } });
check('a vote cannot be created without the passcode', r.status, 401);
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '只有一個選項', options: ['甲'], ...VOTE_WINDOW } });
check('one option is not a vote', r.payload.error, 'invalid_options');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '七個選項', options: ['1', '2', '3', '4', '5', '6', '7'], ...VOTE_WINDOW } });
check('seven options is too many', r.payload.error, 'invalid_options');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '重複的選項', options: ['甲', ' 甲 '], ...VOTE_WINDOW } });
check('two options that look the same are refused', r.payload.error, 'duplicate_option');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '太長的主題', options: ['甲', '乙'], opensAt: '明天晚上', closesAt: '2026-10-23 21:00' } });
check('a window has to be a real date and time', r.payload.error, 'invalid_vote_window');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '先結束後開始', options: ['甲', '乙'], opensAt: '2026-10-23 21:00', closesAt: '2026-10-23 19:00' } });
check('an inverted window is refused', r.payload.error, 'vote_window_order');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '已經結束了', options: ['甲', '乙'], opensAt: '2026-10-22 19:00', closesAt: '2026-10-22 21:00' } });
check('a window that already shut is refused', r.payload.error, 'vote_window_past');
// 2026-11-12 同工說「不要限制字數」：主題從 60 字放到 1000 字，超過仍然整筆不收，
// 不會偷偷切一半（切一半的那段話會永遠看不到，比不寫更壞）。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: `${'長'.repeat(61)}`, options: ['甲', '乙'], ...VOTE_WINDOW } });
check('61 字的主題現在收得下（以前在這裡會被擋）', r.payload.ok, true);
await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: r.payload.vote.id } });
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: `${'長'.repeat(1000)}`, options: ['甲', '乙'], ...VOTE_WINDOW } });
check('寫到 1000 字還是收', r.payload.ok, true);
await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: r.payload.vote.id } });
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: `${'長'.repeat(1001)}`, options: ['甲', '乙'], ...VOTE_WINDOW } });
check('超過 1000 字整筆不收', r.payload.error, 'invalid_vote_title');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '', options: ['甲', '乙'], ...VOTE_WINDOW } });
check('主題不能留空', r.payload.error, 'invalid_vote_title');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '選項寫很長', options: ['甲'.repeat(200), '乙'], ...VOTE_WINDOW } });
check('一個選項可以寫到 200 字', r.payload.ok, true);
await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: r.payload.vote.id } });
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '選項寫甲乙兩百零一字', options: ['甲'.repeat(201), '乙'], ...VOTE_WINDOW } });
check('選項超過 200 字整筆不收', r.payload.error, 'invalid_options');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '要不要加開週三禱告會', options: ['要', '不要'], ...VOTE_WINDOW } });
check('同工 can set a vote', r.payload.ok, true);
const voteId = r.payload.vote.id;

const voterAdult = await run('admin/register', { method: 'POST', passcode: ADMIN, body: { name: '投票測試大人', category: 'adult' } });
const voterYouth = await run('admin/register', { method: 'POST', passcode: ADMIN, body: { name: '投票測試青年', category: 'youth' } });
const voterChild = await run('admin/register', { method: 'POST', passcode: ADMIN, body: { name: '投票測試孩童', category: 'child' } });
const voterNew = await run('register', { method: 'POST', body: { name: '投票測試待確認' }, ip: '203.0.113.91' });
const adultId = voterAdult.payload.member.id;
const youthId = voterYouth.payload.member.id;
const childId = voterChild.payload.member.id;
const newId = voterNew.payload.memberId;

r = await run('votes', { params: { memberId: adultId } });
check('the member sees the topic', r.payload.items[0].title, '要不要加開週三禱告會');
check('and the options', r.payload.items[0].options.join(','), '要,不要');
check('with no count of anybody else', String(r.payload.items[0].myChoice), 'null');
check('the member page gets no totals', String(JSON.stringify(r.payload).includes('counts')), 'false');
check('an adult may vote', r.payload.canVote, true);
r = await run('votes', { params: { memberId: childId } });
check('a child may not vote', r.payload.canVote, false);
r = await run('votes', { params: { memberId: newId } });
check('a waiting newcomer may not vote', r.payload.canVote, false);
r = await run('votes', { params: { memberId: crypto.randomUUID() } });
check('an unknown voter is not found', r.status, 404);
r = await run('votes', { params: { memberId: 'not-a-uuid' } });
check('a malformed voter id is refused', r.payload.error, 'invalid_member');

r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: adultId, choice: 0 } });
check('the first ballot is accepted', r.payload.ok, true);
check('and the choice is echoed back', r.payload.choice, 0);
check('資料庫這一題只有一列票', tables.ballots.filter((row) => row.vote_id === voteId).length, 1);
// 2026-11-12 同工改的規則：還沒截止之前，同一個人可以一再把自己的票收回來重投。
// 舊版在這裡會退回 already_voted，現在退回的是成功，而且寫進去的是「現在這一票」。
r = await run('vote-cast', { method: 'POST', ip: '198.51.100.141', body: { voteId, memberId: adultId, choice: 1 } });
check('同一個人再送一次是換票，不再是「已經投過了」', r.payload.ok, true);
check('換票也回傳新的那一個選項', r.payload.choice, 1);
r = await run('votes', { params: { memberId: adultId } });
check('會友那邊看到的是換過以後的選項', r.payload.items[0].myChoice, 1);
check('但資料庫還是只有那一列，不會多出一票', tables.ballots.filter((row) => row.vote_id === voteId).length, 1);
r = await run('vote-cast', { method: 'POST', ip: '198.51.100.141', body: { voteId, memberId: adultId, choice: 0 } });
check('第三次照樣換得掉（次數不限）', r.payload.ok, true);
r = await run('votes', { params: { memberId: adultId } });
check('the member now sees their own ballot', r.payload.items[0].myChoice, 0);
check('while the vote is still open', r.payload.items[0].state, 'open');
r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: youthId, choice: 5 } });
check('a choice outside the options is refused', r.payload.error, 'invalid_choice');
r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: childId, choice: 1 } });
check('a child ballot is refused', r.payload.error, 'vote_not_allowed');
r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: newId, choice: 1 } });
check('a waiting newcomer ballot is refused', r.payload.error, 'pending_approval');
r = await run('vote-cast', { method: 'POST', body: { voteId: crypto.randomUUID(), memberId: adultId, choice: 0 } });
check('a vote that does not exist is refused', r.payload.error, 'vote_not_found');
r = await run('vote-cast', { method: 'GET' });
check('casting is a POST', r.status, 405);

r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '下週才開始的主題', options: ['好', '不好'], opensAt: '2026-10-25 09:00', closesAt: '2026-10-25 11:00' } });
check('a future window is allowed', r.payload.ok, true);
const laterVoteId = r.payload.vote.id;
r = await run('vote-cast', { method: 'POST', body: { voteId: laterVoteId, memberId: youthId, choice: 0 } });
check('a vote that has not opened takes no ballots', r.payload.error, 'vote_not_open');
r = await run('votes', { params: { memberId: youthId } });
check('and the member sees it as not started',
  r.payload.items.find((item) => item.id === laterVoteId).state, 'pending');

r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: youthId, choice: 1 } });
check('the youth ballot goes in', r.payload.ok, true);
at('2026-10-23T12:30:00Z'); // 星期五 20:30 台北，時段還沒到 21:00
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: voteId } });
check('同工 can end a vote early', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', body: { voteId, memberId: adultId, choice: 1 } });
check('立即結束以後，連自己的票都改不了', r.payload.error, 'vote_closed');
check('那一票也沒被改動', `${tables.ballots.find((row) => row.vote_id === voteId && row.member_id === adultId).choice}`, '0');
check('結束的這一題也只有兩列票', tables.ballots.filter((row) => row.vote_id === voteId).length, 2);
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID() } });
check('closing a missing vote is refused', r.payload.error, 'vote_not_found');

r = await run('admin/votes', { passcode: ADMIN });
check('the tally opens for 同工', r.payload.ok, true);
const tally = r.payload.items.find((item) => item.id === voteId);
check('two ballots counted', tally.total, 2);
check('one for each side', `${tally.counts.join(',')}`, '1,1');
check('so the split is half and half', `${tally.percentages.join(',')}`, '50,50');
check('the early stop is what ended it', tally.state, 'ended');
check('and the who-voted-what list is there', tally.voted.map((row) => row.name).join(','), '投票測試大人,投票測試青年');
check('each name carries its choice', tally.voted[1].label, '不要');
check('the future vote is still waiting', r.payload.items.find((item) => item.id === laterVoteId).state, 'pending');
r = await run('admin/votes');
check('the tally is closed to the public', r.status, 401);
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: { title: '選項裡藏公式', options: ['=SUM(A1)', '乙'], ...VOTE_WINDOW } });
check('a formula-shaped option is stored as plain text', r.payload.ok, true);
const formulaVoteId = r.payload.vote.id;
r = await run('ballots');
check('there is no public ballots route', r.status, 404);
r = await run('admin/votes', { passcode: ADMIN });
check('nothing in the tally is HTML', String(r.payload.items.some((item) => /<|on\w+=/.test(JSON.stringify(item)))), 'false');

// ---- 選項可以另外要求會友填數字或一段話（2026-11-06 起）----
// 教會的那個例子是「大人 → 幾位」。規格存在投票那一列，會友填的答案存在票那一列，
// 所以收不收、要不要填都由伺服器自己判斷；畫面少畫一顆按鈕並不代表能繞過。
r = await run('admin/vote-create', {
  method: 'POST',
  passcode: ADMIN,
  body: {
    title: '主日聚會人數',
    options: ['大人', '同行親友', '我自己來'],
    inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'text', unit: '想說什麼' }, { kind: 'none' }],
    ...VOTE_WINDOW,
  },
});
check('a vote whose options ask for a fill-in is created', r.payload.ok, true);
const entryVoteId = r.payload.vote.id;
const entryRow = tables.votes.find((vote) => vote.id === entryVoteId);
check('the spec is stored beside the options', entryRow.inputs.map((item) => item.kind).join(','), 'number,text,none');
check('and the hint travels with it', entryRow.inputs[0].unit, '幾位');

r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN, body: { title: '不用填的主題', options: ['甲', '乙'], ...VOTE_WINDOW },
});
check('a vote with no spec at all still works', r.payload.ok, true);
const plainVoteId = r.payload.vote.id;
check('and nothing new is written for it', String(tables.votes.find((vote) => vote.id === plainVoteId).inputs), 'null');

r = await run('votes', { params: { memberId: adultId } });
const entryItem = r.payload.items.find((item) => item.id === entryVoteId);
check('the member sees which options ask for something', entryItem.inputs.map((item) => item.kind).join(','), 'number,text,none');
check('with the hint for each one', entryItem.inputs[0].unit, '幾位');
check('and an empty answer so far', String(entryItem.myEntry), 'null');
check('an old-style vote reads as nothing to fill',
  r.payload.items.find((item) => item.id === plainVoteId).inputs.map((item) => item.kind).join(','), 'none,none');

r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0 } });
check('the fill-in is required, not optional', r.payload.error, 'entry_required');
check('and no ballot slipped through', tables.ballots.filter((row) => row.vote_id === entryVoteId).length, 0);
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0, entry: 'abc' } });
check('letters in a number box are refused', r.payload.error, 'invalid_entry');
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0, entry: '1000' } });
check('a number over 999 is refused', r.payload.error, 'invalid_entry');
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0, entry: '-2' } });
check('a negative number is refused', r.payload.error, 'invalid_entry');
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0, entry: '2.5' } });
check('a fraction is refused', r.payload.error, 'invalid_entry');
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: adultId, choice: 0, entry: ' 3 ' } });
check('a plain number is accepted', r.payload.ok, true);
check('and stored trimmed', r.payload.entry, '3');
r = await run('vote-cast', { method: 'POST', ip: '198.51.100.142', body: { voteId: entryVoteId, memberId: youthId, choice: 1, entry: `${'話'.repeat(41)}` } });
check('文字答案寫 41 字現在收得下（以前在這裡被擋）', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: '198.51.100.142', body: { voteId: entryVoteId, memberId: youthId, choice: 1, entry: `${'話'.repeat(500)}` } });
check('寫到 500 字也收（2026-11-12 同工說不要限制字）', r.payload.ok, true);
check('而且存進去的是完整那一段，沒有切一半', r.payload.entry.length, 500);
r = await run('vote-cast', { method: 'POST', ip: '198.51.100.142', body: { voteId: entryVoteId, memberId: youthId, choice: 1, entry: `${'話'.repeat(501)}` } });
check('超過 500 字整票不收', r.payload.error, 'invalid_entry');
r = await run('vote-cast', { method: 'POST', body: { voteId: entryVoteId, memberId: youthId, choice: 1, entry: '想坐在前面' } });
check('a text answer goes in', r.payload.entry, '想坐在前面');
check('改過三次以後，這一題這個人還是只有兩列票',
  tables.ballots.filter((row) => row.vote_id === entryVoteId).length, 2);
// 沒有規格的選項就算收到多打的東西也不留，免得資料庫裡出現「沒人問的答案」。
r = await run('vote-cast', { method: 'POST', body: { voteId: plainVoteId, memberId: adultId, choice: 0, entry: '沒人問我這個' } });
check('an option with no spec takes the ballot', r.payload.ok, true);
check('but keeps no answer with it', String(r.payload.entry), 'null');
// 既有的投票（inputs 是 NULL）完全照舊：不打任何東西一樣投得出去，也不會多存答案。
r = await run('vote-cast', { method: 'POST', body: { voteId: formulaVoteId, memberId: youthId, choice: 1 } });
check('an older vote still needs no fill-in', r.payload.entry, null);

r = await run('votes', { params: { memberId: adultId } });
check('the member reads back what they filled in',
  r.payload.items.find((item) => item.id === entryVoteId).myEntry, '3');
r = await run('admin/votes', { passcode: ADMIN });
const entryTally = r.payload.items.find((item) => item.id === entryVoteId);
check('the tally keeps the spec', entryTally.inputs.map((item) => item.kind).join(','), 'number,text,none');
check('the ticket counts are unchanged', entryTally.counts.join(','), '1,1,0');
check('and the number option adds up', entryTally.sums[0], 3);
check('a text option has no total', String(entryTally.sums[1]), 'null');
check('an unticked option has no total either', String(entryTally.sums[2]), 'null');
check('each name carries the answer', entryTally.voted.find((row) => row.choice === 0).entry, '3');
check('including the typed sentence', entryTally.voted.find((row) => row.choice === 1).entry, '想坐在前面');
check('the public member route leaks no totals',
  String((await run('votes', { params: { memberId: adultId } })).payload.items.some((item) => 'sums' in item)), 'false');

r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN, body: { title: '規格怪怪', options: ['甲', '乙'], inputs: 'oops', ...VOTE_WINDOW },
});
check('a spec list that is not a list is refused', r.payload.error, 'invalid_inputs');
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '規格太多', options: ['甲', '乙'], inputs: [{ kind: 'number' }, { kind: 'text' }, { kind: 'none' }], ...VOTE_WINDOW },
});
check('more specs than options is refused', r.payload.error, 'invalid_inputs');
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '規格亂填', options: ['甲', '乙'], inputs: [{ kind: 'money' }, { kind: 'none' }], ...VOTE_WINDOW },
});
check('a kind that is not number or text is refused', r.payload.error, 'invalid_inputs');
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '提示詞太長', options: ['甲', '乙'], inputs: [{ kind: 'number', unit: '這是一個超過十二個字的提示詞' }, { kind: 'none' }], ...VOTE_WINDOW },
});
check('an over-long hint is refused', r.payload.error, 'invalid_inputs');
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN, body: { title: '只設第一項', options: ['甲', '乙'], inputs: [{ kind: 'number' }], ...VOTE_WINDOW },
});
check('a missing tail of specs means nothing to fill', r.payload.ok, true);
const shortSpecVoteId = r.payload.vote.id;
check('with no hint written', tables.votes.find((vote) => vote.id === shortSpecVoteId).inputs[1].kind, 'none');
r = await run('vote-cast', { method: 'POST', body: { voteId: shortSpecVoteId, memberId: youthId, choice: 1 } });
check('so the second option needs no answer', r.payload.ok, true);

for (const id of [entryVoteId, plainVoteId, shortSpecVoteId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('the fill-in test votes are cleaned up', r.payload.ok, true);
}
check('no ballot is left for the three fill-in test votes',
  tables.ballots.filter((row) => [entryVoteId, plainVoteId, shortSpecVoteId].includes(row.vote_id)).length, 0);

// ---- 同工可以選擇這一題是單選還是複選（2026-11-06 起）----
// 單選跟以前完全一樣（一人一列，ID 由「這一題＋這個人」算出來）；複選是一人每一個
// 選項一列，所以能不能重複投、勾得對不對，全部由伺服器判斷，不是前端有沒有方框。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '今年誰要服事哪一組', options: ['主日學', '詩班', '接待', '清潔'], multiple: true, ...VOTE_WINDOW },
});
check('同工 can open a multiple-choice vote', r.payload.ok, true);
const multiVoteId = r.payload.vote.id;
check('and the topic is flagged 複選', r.payload.vote.multiple, true);
check('the flag is stored on the vote', tables.votes.find((vote) => vote.id === multiVoteId).multiple, true);
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '要不要換詩本', options: ['要', '不要'], ...VOTE_WINDOW },
});
const singleVoteId = r.payload.vote.id;
check('a vote without the flag stays 單選', tables.votes.find((vote) => vote.id === singleVoteId).multiple, 'null');
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '標假假的單選', options: ['要', '不要'], multiple: 'yes', ...VOTE_WINDOW },
});
check('only a real true means 複選', tables.votes.find((vote) => vote.id === r.payload.vote.id).multiple, 'null');
const fakeSingleVoteId = r.payload.vote.id;

r = await run('votes', { params: { memberId: adultId } });
const multiItem = r.payload.items.find((item) => item.id === multiVoteId);
check('the member is told this one takes more than one pick', multiItem.multiple, true);
check('with nothing picked yet', multiItem.myPicks.length, 0);
check('and the old votes still read as single',
  r.payload.items.find((item) => item.id === singleVoteId).multiple, false);
check('the member route still leaks no totals',
  String(r.payload.items.some((item) => 'sums' in item || 'counts' in item)), 'false');

r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: [] } });
check('an empty list of picks is refused', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: '主日學' } });
check('a picks field that is not a list is refused', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: ['主日學'] } });
check('a pick that is not an option and an answer is refused', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 0 }, { choice: 0 }] } });
check('the same option twice is refused', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 9 }] } });
check('an option that does not exist is refused', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 0 }, { choice: 1 }, { choice: 2 }, { choice: 3 }, { choice: 0.5 }] } });
check('a fractional option is refused', r.payload.error, 'invalid_picks');
check('and nothing was written by the refused attempts',
  tables.ballots.filter((row) => row.vote_id === multiVoteId).length, 0);

r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, choice: 0 } });
check('a multiple-choice vote will not take a single choice', r.payload.error, 'invalid_picks');
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: childId, picks: [{ choice: 0 }] } });
check('a child still cannot vote, multiple choice or not', r.payload.error, 'vote_not_allowed');
r = await run('vote-cast', { method: 'POST', body: { voteId: singleVoteId, memberId: adultId, picks: [{ choice: 0 }] } });
check('a single-choice vote ignores a picks list and asks for one choice', r.payload.error, 'invalid_choice');

r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 2 }, { choice: 0 }] } });
check('an adult can pick two options at once', r.payload.ok, true);
check('and the server echoes both back', r.payload.picks.map((pick) => pick.choice).join(','), '0,2');
check('in option order, not the order they were typed', String(r.payload.picks[0].choice), '0');
check('two ballots are written for one person',
  tables.ballots.filter((row) => row.vote_id === multiVoteId && row.member_id === adultId).length, 2);
// 2026-11-12 起：複選的「收回來改」是把整組勾選換掉，不是補勾。舊版在這裡回
// already_voted（不能補勾第三項），現在會寫進去，而且多出來的舊列要一起刪乾淨。
r = await run('vote-cast', {
  method: 'POST', ip: '198.51.100.143',
  body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 1 }] },
});
check('同一個人截止前可以再送一次（換掉整組）', r.payload.ok, true);
check('換成只勾一項時，那一個人就只剩一列',
  tables.ballots.filter((row) => row.vote_id === multiVoteId && row.member_id === adultId).length, 1);
check('原本那兩列不會還留在資料庫裡',
  tables.ballots.filter((row) => row.vote_id === multiVoteId).length, 1);
r = await run('votes', { params: { memberId: adultId } });
check('會友那邊讀回來的是換過以後的那一組',
  r.payload.items.find((item) => item.id === multiVoteId).myPicks.map((pick) => pick.choice).join(','), '1');
r = await run('vote-cast', {
  method: 'POST', ip: '198.51.100.143',
  body: { voteId: multiVoteId, memberId: adultId, picks: [{ choice: 0 }, { choice: 2 }] },
});
check('再改一次也收（改成勾兩項）', r.payload.ok, true);
check('每一個人這一題永遠只有他最後送的那幾列',
  tables.ballots.filter((row) => row.vote_id === multiVoteId && row.member_id === adultId).length, 2);
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: youthId, picks: [{ choice: 0 }] } });
check('one option on its own is a fine multiple-choice vote', r.payload.ok, true);

r = await run('votes', { params: { memberId: adultId } });
const backAgain = r.payload.items.find((item) => item.id === multiVoteId);
check('the member reads back every option they picked', backAgain.myPicks.map((pick) => pick.choice).join(','), '0,2');
check('the first pick still fills myChoice for the old reading', backAgain.myChoice, 0);

r = await run('admin/votes', { passcode: ADMIN });
const multiTally = r.payload.items.find((item) => item.id === multiVoteId);
check('the tally knows it is multiple choice', multiTally.multiple, true);
check('已投 counts people, not ballots', multiTally.total, 2);
check('while the ballots on file are three',
  tables.ballots.filter((row) => row.vote_id === multiVoteId).length, 3);
check('each option shows how many people chose it', multiTally.counts.join(','), '2,0,1,0');
check('so the percentages are of the voters and may pass 100', multiTally.percentages.join(','), '100,0,50,0');
check('one name can appear under two options',
  multiTally.voted.filter((row) => row.name === '投票測試大人').length, 2);
const singleTally = r.payload.items.find((item) => item.id === singleVoteId);
check('an untouched single vote still counts the same way', singleTally.total, 0);

// 複選也可以同時要求某一項要填數字或文字，兩件事會在一起用。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: {
    title: '今年想服事哪些項目（可複選、要填）',
    options: ['大人', '同行親友', '我自己來'],
    inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'text', unit: '想說什麼' }, { kind: 'none' }],
    multiple: true,
    ...VOTE_WINDOW,
  },
});
const multiFillVoteId = r.payload.vote.id;
r = await run('vote-cast', {
  method: 'POST',
  body: { voteId: multiFillVoteId, memberId: youthId, picks: [{ choice: 0 }, { choice: 1, entry: '想坐在後面' }] },
});
check('a required fill-in is still required when several options go together',
  r.payload.error, 'entry_required');
check('and a half-filled batch is not written at all',
  tables.ballots.filter((row) => row.vote_id === multiFillVoteId).length, 0);
r = await run('vote-cast', {
  method: 'POST',
  body: { voteId: multiFillVoteId, memberId: youthId, picks: [{ choice: 1, entry: '想坐在後面' }, { choice: 0, entry: '4.5' }] },
});
check('a fractional head count in a batch is refused', r.payload.error, 'invalid_entry');
check('and that batch is not written either',
  tables.ballots.filter((row) => row.vote_id === multiFillVoteId).length, 0);
r = await run('vote-cast', {
  method: 'POST',
  body: { voteId: multiFillVoteId, memberId: youthId, picks: [{ choice: 0, entry: '4' }, { choice: 1, entry: '想坐在後面' }, { choice: 2 }] },
});
check('the whole batch goes out once every fill-in is filled', r.payload.ok, true);
check('each option keeps its own answer',
  r.payload.picks.map((pick) => `${pick.choice}:${pick.entry ?? '-'}`).join(','), '0:4,1:想坐在後面,2:-');
check('the option nobody was asked about keeps nothing',
  tables.ballots.find((row) => row.vote_id === multiFillVoteId && row.choice === 2).entry, 'null');
r = await run('admin/votes', { passcode: ADMIN });
const fillTally = r.payload.items.find((item) => item.id === multiFillVoteId);
check('the head count still adds up across a multiple-choice vote', fillTally.sums[0], 4);
check('the text option has no total', String(fillTally.sums[1]), 'null');
check('已投 is one person even though three ballots were written', fillTally.total, 1);

r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: multiVoteId } });
check('同工 can still end a multiple-choice vote early', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', body: { voteId: multiVoteId, memberId: youthId, picks: [{ choice: 3 }] } });
check('and nobody can add picks after it is ended', r.payload.error, 'vote_closed');

for (const id of [fakeSingleVoteId, multiVoteId, singleVoteId, multiFillVoteId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('the multiple-choice test votes are cleaned up', r.payload.ok, true);
}
check('no ballot is left for the four multiple-choice test votes',
  tables.ballots.filter((row) => [fakeSingleVoteId, multiVoteId, singleVoteId, multiFillVoteId].includes(row.vote_id)).length, 0);

// ---- 主題下面那段介紹（2026-11-07 起）----
// 介紹是選填的：沒寫就存 NULL，會友那張卡片跟以前一模一樣；寫了則原文存在伺服器，
// 前端只負責搬字。會不會友能投、投了能不能改，完全不因為有沒有介紹而改變。
const INTRO = '這一題是要決定明年要不要加場。\n不用擔心按錯，還沒截止之前可以自己收回來重投。';
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '要不要加開週六晚上場', options: ['要', '不要'], description: INTRO, ...VOTE_WINDOW },
});
check('同工 can write an intro under the topic', r.payload.ok, true);
const introVoteId = r.payload.vote.id;
check('the create reply carries the intro', r.payload.vote.description, INTRO);
check('and the words are stored as written', tables.votes.find((vote) => vote.id === introVoteId).description, INTRO);
r = await run('votes', { params: { memberId: adultId } });
const introItem = r.payload.items.find((item) => item.id === introVoteId);
check('the member reads the intro under the question', introItem.description, INTRO);
check('with the line break kept', String(introItem.description.split('\n').length), '2');
r = await run('admin/votes', { passcode: ADMIN });
check('同工 reads the same words above the tally',
  r.payload.items.find((item) => item.id === introVoteId).description, INTRO);

// 沒寫介紹的三種打法（不給、空字串、整段只有空白）都要存 NULL，這樣改版前建的投票
// 跟現在新建但沒寫介紹的投票，在會友那邊讀起來完全一樣——不會多一行空白介紹。
const blankVoteIds = [];
for (const [label, value] of [['不給', undefined], ['給空字串', ''], ['只有空白', '  \t\n  ']]) {
  const body = { title: `沒有介紹的投票（${label}）`, options: ['要', '不要'], ...VOTE_WINDOW };
  if (value !== undefined) body.description = value;
  r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body });
  check(`這一題${label}還是建得起來`, r.payload.ok, true);
  check('and the intro cell stays NULL', tables.votes.find((vote) => vote.id === r.payload.vote.id).description, 'null');
  blankVoteIds.push(r.payload.vote.id);
}
r = await run('votes', { params: { memberId: adultId } });
check('so a member gets an empty intro, not a blank box',
  blankVoteIds.map((id) => r.payload.items.find((item) => item.id === id).description).join('|'), '||');
r = await run('admin/votes', { passcode: ADMIN });
check('and the result page reads it the same way',
  blankVoteIds.map((id) => r.payload.items.find((item) => item.id === id).description).join('|'), '||');

// 太長不收、也不偷偷切一半：被砍掉一半的說明比沒有更壞，所以叫同工自己刪短。
// 2026-11-12 上限從 200 字放到 1000 字。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '剛好一千字的介紹', options: ['要', '不要'], description: '一'.repeat(1000), ...VOTE_WINDOW },
});
check('介紹寫到 1000 字整段收得下', r.payload.vote.description.length, 1000);
const fullVoteId = r.payload.vote.id;
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '太長的介紹', options: ['要', '不要'], description: '一'.repeat(1001), ...VOTE_WINDOW },
});
check('一千零一個字整筆不收', r.payload.error, 'invalid_vote_note');
check('and a refused intro writes no vote',
  tables.votes.some((vote) => vote.title === '太長的介紹'), false);
for (const [label, value] of [['數字', 2026], ['清單', ['第一段', '第二段']], ['物件', { text: '這樣寫' }]]) {
  r = await run('admin/vote-create', {
    method: 'POST', passcode: ADMIN,
    body: { title: `介紹是${label}`, options: ['要', '不要'], description: value, ...VOTE_WINDOW },
  });
  check(`介紹給${label}不收`, r.payload.error, 'invalid_vote_note');
}
check('so none of those bogus intros reached the table',
  tables.votes.filter((vote) => vote.title.startsWith('介紹是')).length, 0);

// 前後空白、裡面連串空白、看不見的控制字元都會清乾淨；三個以上空行壓成一個，
// 但段落之間的換行留著——長輩才不會看到一整坨。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '排版會整理', options: ['要', '不要'], description: '  第一行   有  空格\n\n\n\n第二行  ', ...VOTE_WINDOW },
});
check('the intro is trimmed', r.payload.vote.description, '第一行 有 空格\n\n第二行');
const tidyVoteId = r.payload.vote.id;
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '藏了控制字元', options: ['要', '不要'], description: '好的\u0000\t\u200b嗎', ...VOTE_WINDOW },
});
check('invisible characters are dropped', r.payload.vote.description, '好的嗎');
const controlVoteId = r.payload.vote.id;
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: { title: '介紹尾端有空白', options: ['要', '不要'], description: `${'一'.repeat(998)}   `, ...VOTE_WINDOW },
});
check('長度算的是字本身，不算前後那幾格空白', r.payload.vote.description.length, 998);
const longTailVoteId = r.payload.vote.id;
// 主題、介紹、選項、提示詞全部寫滿時，整張表單在中文字下有好幾千 bytes；
// 這一條是驗「送得出來」，不是驗欄位上限（上一段已經各別驗過了）。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: {
    title: '長'.repeat(1000),
    description: '一'.repeat(1000),
    options: ['甲'.repeat(200), '乙'.repeat(200), '丙'.repeat(200)],
    inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'text', unit: '想說什麼' }, { kind: 'none' }],
    ...VOTE_WINDOW,
  },
});
check('寫滿的一題送得出去（不會被整張表單的大小擋在門外）', r.payload.ok, true);
const stuffedVoteId = r.payload.vote.id ?? '';

// 介紹跟「可填數字」「可複選」是同加在上的三件事，可以同時用在一題上。
r = await run('admin/vote-create', {
  method: 'POST', passcode: ADMIN,
  body: {
    title: '三件事一起用的投票',
    options: ['大人', '青少年'],
    inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'none' }],
    multiple: true,
    description: '這一題可以複選，選大人的那一項請填人數。',
    ...VOTE_WINDOW,
  },
});
check('an intro, fill-ins and multiple choice live on one vote', r.payload.ok, true);
const allThreeVoteId = r.payload.vote.id;
const allThree = tables.votes.find((vote) => vote.id === allThreeVoteId);
check('each of the three keeps its own column',
  `${allThree.description === '這一題可以複選，選大人的那一項請填人數。'},${allThree.multiple},${allThree.inputs !== null}`,
  'true,true,true');
// 投票那一個計數器是按位址算的，前面兩輪測試已經把預設位址用完，所以這裡自備一個
// 位址——這裡測的是介紹，不是計數器。
const INTRO_IP = '198.51.100.77';
r = await run('vote-cast', {
  method: 'POST', ip: INTRO_IP,
  body: { voteId: allThreeVoteId, memberId: adultId, picks: [{ choice: 0, entry: '3' }] },
});
check('and voting on it still works', r.payload.ok, true);

// 有介紹也不改變投票規則：規則只有一條——還沒截止之前可以一再收回來改。
r = await run('vote-cast', { method: 'POST', ip: INTRO_IP, body: { voteId: introVoteId, memberId: adultId, choice: 0 } });
check('a vote with an intro still takes one choice', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: INTRO_IP, body: { voteId: introVoteId, memberId: adultId, choice: 1 } });
check('有介紹也一樣可以在截止前換票', r.payload.ok, true);
r = await run('votes', { params: { memberId: adultId } });
const votedIntro = r.payload.items.find((item) => item.id === introVoteId);
check('the intro is still readable after voting', votedIntro.description, INTRO);
check('旁邊顯示的是換過以後的那一票', votedIntro.myChoice, 1);
check('而且這一題這個人只留一列',
  tables.ballots.filter((row) => row.vote_id === introVoteId && row.member_id === adultId).length, 1);
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: introVoteId } });
check('同工 can still end a vote that has an intro', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: INTRO_IP, body: { voteId: introVoteId, memberId: adultId, choice: 0 } });
check('結束以後那張票就固定了，改不動', r.payload.error, 'vote_closed');
r = await run('votes', { params: { memberId: youthId } });
const endedIntro = r.payload.items.find((item) => item.id === introVoteId);
check('and the person who did not vote still sees why it was asked',
  `${endedIntro.state},${endedIntro.description === INTRO}`, 'ended,true');

for (const id of [blankVoteIds[0], blankVoteIds[1], blankVoteIds[2], tidyVoteId, controlVoteId, longTailVoteId, fullVoteId, stuffedVoteId, allThreeVoteId, introVoteId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('the intro test votes are cleaned up', r.payload.ok, true);
}
check('no ballot is left for the nine intro test votes',
  tables.ballots.filter((row) => [allThreeVoteId, introVoteId].includes(row.vote_id)).length, 0);

r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: voteId } });
check('同工 can delete a vote', r.payload.ok, true);
check('and its ballots leave with it', tables.ballots.filter((row) => row.vote_id === voteId).length, 0);
r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID() } });
check('deleting a missing vote is refused', r.payload.error, 'vote_not_found');
for (const id of [laterVoteId, formulaVoteId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('test votes cleaned up', r.payload.ok, true);
}
for (const id of [adultId, youthId, childId, newId]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id } });
  check('a voting test member is removed', r.payload.ok, true);
}
check('no test vote is left', tables.votes.length, 0);
check('no test ballot is left', tables.ballots.length, 0);

// ---- 收回來改：放出去的投票可以收回、改內容、再放出，票一筆都不動（2026-11-08 起）----
// 這一段只守著一件事：票是已經發生的事實。收回／修改／放出這三條 route 全都不寫 ballots，
// 而一旦有人投過，「票是按選項編號記的」那幾項（選項能不能少、單複選能不能換、既有選項
// 要會友填什麼）就由伺服器自己數 ballots 擋下來。會友那邊這一題不會消失，只是暫時不能投。
const RECALL_IP = '198.51.100.91';
const recallOf = async (name, category) => (await run('admin/register', {
  method: 'POST', passcode: ADMIN, body: { name, category },
})).payload.member.id;
const recallAdult = await recallOf('收回測試大人', 'adult');
const recallYouth = await recallOf('收回測試青年', 'youth');
const recallLater = await recallOf('收回測試還沒投', 'adult');

r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN,
  body: { title: '要不要借用樓下場地', options: ['可以', '不要'], ...VOTE_WINDOW } });
check('收回測試：題目建立好', r.payload.ok, true);
const holdId = r.payload.vote.id;

// 先讓兩個人把票投出去，之後所有的改動作都發生在「已經有票」的這一題上。
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallAdult, choice: 0 } });
check('收回測試：第一位投出去了', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallYouth, choice: 1 } });
check('收回測試：第二位也投出去了', r.payload.ok, true);
const ballotIds = () => tables.ballots.filter((row) => row.vote_id === holdId).map((row) => row.id).sort().join(',');
const ballotsBefore = ballotIds();

// 收回之前，這一題正在進行中，不能直接動內容。
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN,
  body: { id: holdId, title: '沒收回就想改', options: ['可以', '不要'], ...VOTE_WINDOW } });
check('沒有先收回就不能直接改正在進行的題目', r.payload.error, 'vote_not_held');

r = await run('admin/vote-hold', { method: 'POST', body: { id: holdId } });
check('收回這一題要有同工密碼', r.status, 401);
r = await run('admin/vote-hold', { method: 'GET', passcode: ADMIN, params: { id: holdId } });
check('收回不是用 GET 送得動的', r.payload.error, 'method_not_allowed');
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID() } });
check('收回一題不存在的投票會被擋', r.payload.error, 'vote_not_found');

r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: holdId } });
check('同工可以把放出去的投票收回來', r.payload.ok, true);
check('收回的旗標真的寫進這一列', tables.votes.find((vote) => vote.id === holdId).held, true);
check('收回時一張票都沒有動', ballotIds(), ballotsBefore);

// 會友那邊（使用者選的 A 方案）：卡片還在，狀態是 held，票照樣讀得回來。
r = await run('votes', { params: { memberId: recallAdult } });
const heldItem = r.payload.items.find((item) => item.id === holdId);
check('收回期間會友那邊這一題還在', heldItem.state, 'held');
check('收回期間投過的人仍然看得到自己那一票', heldItem.myChoice, 0);
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallLater, choice: 0 } });
check('收回期間伺服器不收票', r.payload.error, 'vote_held');
check('被擋下來的票沒有進資料庫', tables.ballots.filter((row) => row.vote_id === holdId).length, 2);
// 收回期間連「改自己那一票」也一起擋：這一題現在由同工手上，票必須先凍住，
// 不然同工改到一半時結果頁一直在變。
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallAdult, choice: 1 } });
check('收回期間既有的票也改不了', r.payload.error, 'vote_held');
check('那一票還留在原本的選項上',
  tables.ballots.find((row) => row.vote_id === holdId && row.member_id === recallAdult).choice, 0);
r = await run('admin/votes', { passcode: ADMIN });
const heldTally = r.payload.items.find((item) => item.id === holdId);
check('後台那一題標成收回中', heldTally.held, true);
check('收回中不是結束，兩張票照樣唸得出來', heldTally.total, 2);

// 已經有票時可以改的：主題、介紹、兩項的文字、時間。
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '要不要借用樓下場地（改過）', description: '收回以後補的說明',
  options: ['可以借用', '還是不要'], opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('有票的題目還是能改主題、介紹和選項文字', r.payload.ok, true);
check('改的時候不會順手把題目放出去', tables.votes.find((vote) => vote.id === holdId).held, true);
check('選項文字換了，票還是照原本的編號掛著', tables.votes.find((vote) => vote.id === holdId).options.join(','), '可以借用,還是不要');
check('改完票一張都沒有動', ballotIds(), ballotsBefore);
r = await run('votes', { params: { memberId: recallAdult } });
check('會友那邊跟着看到改過的主題', r.payload.items.find((item) => item.id === holdId).title, '要不要借用樓下場地（改過）');
check('還有補上去的介紹', r.payload.items.find((item) => item.id === holdId).description, '收回以後補的說明');

// 已經有票時不能改的：少選項、單複選互換、既有選項「要會友填什麼」。
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '只剩一項', options: ['可以借用', '還是不要', '看時間'], opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('在最後面加新選項是允許的', r.payload.ok, true);
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '想把一項刪掉', options: ['可以借用', '還是不要'], opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('有票就不能刪掉或減少現有的選項', r.payload.error, 'vote_locked_options');
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '想改成複選', options: ['可以借用', '還是不要', '看時間'], multiple: true, opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('有票不能從單選改成複選', r.payload.error, 'vote_locked_multiple');
// 既有選項的填寫規格：先把一題設成「選到這一項要填幾位」，投出去以後再改那一項的要求。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: {
  title: '主日聚會人數（收回測試）', options: ['大人', '親友'],
  inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'none' }], ...VOTE_WINDOW,
} });
const specVoteId = r.payload.vote.id;
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: specVoteId, memberId: recallAdult, choice: 0, entry: '4' } });
check('收回測試：要填數字的選項也投出去了', r.payload.ok, true);
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: specVoteId } });
check('收回測試：這一題也收回來了', r.payload.ok, true);
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: specVoteId, title: '主日聚會人數（收回測試）',
  options: ['大人', '親友'], inputs: [{ kind: 'text', unit: '想說什麼' }, { kind: 'none' }],
  opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('有票就不能改既有選項「要會友填什麼」', r.payload.error, 'vote_locked_inputs');
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: specVoteId, title: '主日聚會人數（收回測試）',
  options: ['大人', '親友', '小朋友'], inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'none' }, { kind: 'text', unit: '幾位' }],
  opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('新加在最後面那一項要填什麼是允許的', r.payload.ok, true);
check('前面那一項的規格照樣留著', tables.votes.find((vote) => vote.id === specVoteId).inputs[0].kind, 'number');
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: specVoteId } });
check('收回測試：這一題放出以後', r.payload.state, 'open');
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: specVoteId, memberId: recallYouth, choice: 2, entry: '3' } });
check('放出後會友可以選新加的那一項', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: specVoteId, memberId: recallAdult, choice: 0, entry: '9' } });
check('放出以後原本投過的人改得動自己那一票（連填的數字一起換）', r.payload.ok, true);
check('改票不會多補一張',
  tables.ballots.filter((row) => row.vote_id === specVoteId && row.member_id === recallAdult).length, 1);
check('資料庫裡那一列的數字就是新的',
  tables.ballots.find((row) => row.vote_id === specVoteId && row.member_id === recallAdult).entry, '9');

// 還沒有人投過的題目：全部可改，連選項個數與單複選都能換。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN,
  body: { title: '還沒有票的題目', options: ['甲', '乙', '丙'], ...VOTE_WINDOW } });
const freeId = r.payload.vote.id;
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: freeId } });
check('沒收回過的題目不能用這一顆重新打開', r.payload.error, 'vote_not_held');
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: freeId } });
check('收回測試：沒人投的題目也收得回來', r.payload.ok, true);
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: freeId, title: '沒人投過，全部可以改', options: ['丁'], opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('沒人投的題目減少選項不會被鎖（這一項格式先擋）', r.payload.error, 'invalid_options');
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: freeId, title: '沒人投過，全部可以改', options: ['丁', '戊'], multiple: true, opensAt: '2026-10-23 19:00', closesAt: '2026-10-23 21:00',
} });
check('沒人投的題目可以改選項也可以換成複選', r.payload.ok, true);
check('換好的複選真的寫進去', tables.votes.find((vote) => vote.id === freeId).multiple, true);

// 時間：收回中可以存已經過去的時段，但要放出那一顆必須還沒結束。
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '要不要借用樓下場地（改過）', options: ['可以借用', '還是不要', '看時間'],
  opensAt: '2026-10-22 19:00', closesAt: '2026-10-22 21:00',
} });
check('收回中可以先把已經過去的時段存著不放出', r.payload.ok, true);
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: holdId } });
check('結束時間已經過了就不能放出去', r.payload.error, 'vote_window_past');
check('被擋下來時這一題還在收回中', tables.votes.find((vote) => vote.id === holdId).held, true);
check('被擋下來時票也沒有被動過', ballotIds(), ballotsBefore);
r = await run('admin/vote-update', { method: 'POST', passcode: ADMIN, body: {
  id: holdId, title: '要不要借用樓下場地（改過）', options: ['可以借用', '還是不要', '看時間'],
  opensAt: '2026-10-23 20:00', closesAt: '2026-10-23 21:30',
} });
check('改到還在進行的時段就存得起來', r.payload.ok, true);
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: crypto.randomUUID() } });
check('放出一題不存在的投票會被擋', r.payload.error, 'vote_not_found');
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: holdId } });
check('同工可以把改好的題目放出去', r.payload.ok, true);
check('放出時收回的旗標清掉了', tables.votes.find((vote) => vote.id === holdId).held, false);
check('放出後的狀態是進行中', r.payload.state, 'open');
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallLater, choice: 2 } });
check('放出後會友重新能投，也投得到新加的那一項', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallAdult, choice: 2 } });
check('放出後原本那個人換成新增的選項也收', r.payload.ok, true);
check('換票動的是同一列，不是多補一張',
  tables.ballots.filter((row) => row.vote_id === holdId && row.member_id === recallAdult).length, 1);
r = await run('vote-cast', { method: 'POST', ip: RECALL_IP, body: { voteId: holdId, memberId: recallAdult, choice: 0 } });
check('再改回來也收（截止前次數不限）', r.payload.ok, true);
check('這一題前後一共三列票', tables.ballots.filter((row) => row.vote_id === holdId).length, 3);
// 原本那兩張票（第一、第二號選項）還掛在原本的編號上，沒有被改表單改到對不上人。
check('原本那兩張票還掛在原本的選項上',
  tables.ballots.filter((row) => ballotsBefore.split(',').includes(row.id))
    .map((row) => row.choice).sort().join(','), '0,1');

// 收回、修改、放出都算「會改到東西」的動作，也都在「辦投票」這一項能力裡面。
check('收回與放出都列進會改到東西的動作',
  ['vote_held', 'vote_updated', 'vote_released'].every((name) => ACTIVITY_ACTIONS.has(name)), true);
check('收回、改、放出三條 route 都屬於「辦投票」',
  ['admin/vote-hold', 'admin/vote-update', 'admin/vote-release'].every((name) => routesOf('votes').has(name)), true);

// 收回來的題目一樣能刪：票跟著刪，這條 route 這次完全沒改。
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: freeId } });
r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id: freeId } });
check('收回中的題目照樣可以刪除', r.payload.ok, true);

for (const id of [holdId, specVoteId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('收回測試：題目清掉', r.payload.ok, true);
}
for (const id of [recallAdult, recallYouth, recallLater]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id } });
  check('收回測試的會友清掉', r.payload.ok, true);
}
check('收回測試沒有留下投票', tables.votes.length, 0);
check('收回測試沒有留下票', tables.ballots.length, 0);

// ---- 截止前可以一再收回來改（2026-11-12 同工要求的規則）----
// 這一節只守一件事：上一節那些「收回／修改／放出」都不寫票，而會友自己這一邊，
// 同一個人同一題永遠只有「現在這一票」。把關全在伺服器——一到結束時間、同工按了
// 「立即結束」、或這一題被收回中，那一票就凍住；其餘時間可以一再重投，次數不限。
// 舊版在這裡回的是 already_voted（送出後不能更改、也不能撤回），那一句現在由「狀態牆」取代。
const CHANGE_IP = '198.51.100.140';
const changeOf = async (name, category) => (await run('admin/register', {
  method: 'POST', passcode: ADMIN, ip: CHANGE_IP, body: { name, category },
})).payload.member.id;
const changeAdult = await changeOf('改票測試大人', 'adult');
const changeYouth = await changeOf('改票測試青年', 'youth');
const changeChild = await changeOf('改票測試孩童', 'child');

r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN,
  body: { title: '要不要請師兄來帶禱告會', options: ['要', '不要', '都可以'], ...VOTE_WINDOW } });
check('改票測試：題目建好', r.payload.ok, true);
const changeId = r.payload.vote.id;
at('2026-10-23T12:30:00Z'); // 星期五 20:30 台北，這一題還在進行中

r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: changeId, memberId: changeAdult, choice: 0 } });
check('改票測試：第一位投出去', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: changeId, memberId: changeYouth, choice: 1 } });
check('改票測試：第二位投出去', r.payload.ok, true);
r = await run('admin/votes', { passcode: ADMIN });
let changeTally = r.payload.items.find((item) => item.id === changeId);
check('結果頁按當時那兩票算', `${changeTally.total},${changeTally.counts.join(',')}`, '2,1,1,0');

// 換票：換選項、再換一次，票數只認最後那一次。
for (const [next, expect] of [[2, '0,1,1'], [1, '0,2,0'], [0, '1,1,0']]) {
  r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: changeId, memberId: changeAdult, choice: next } });
  check(`改票測試：改成選項 ${next} 收得到`, r.payload.ok, true);
  r = await run('admin/votes', { passcode: ADMIN });
  changeTally = r.payload.items.find((item) => item.id === changeId);
  check(`結果頁跟著換（現在是 ${expect}）`, changeTally.counts.join(','), expect);
  check('已投人數不會因為改票而變成三個人', changeTally.total, 2);
}
r = await run('votes', { params: { memberId: changeAdult } });
check('會友那邊讀回來的是最後那一票', r.payload.items.find((item) => item.id === changeId).myChoice, 0);
check('上一票沒有留在資料庫裡',
  tables.ballots.filter((row) => row.vote_id === changeId && row.member_id === changeAdult).length, 1);
check('別人那一票完全沒被牽動',
  tables.ballots.find((row) => row.vote_id === changeId && row.member_id === changeYouth).choice, 1);
check('改過三次的票，資料庫裡這一題還是只有兩列',
  tables.ballots.filter((row) => row.vote_id === changeId).length, 2);

// 要填數字的選項：換票時數字一起換，結果頁的總和跟著換，不會把舊數字也加進去。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: {
  title: '主日可以帶幾位親友', options: ['一位', '兩位'],
  inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'number', unit: '幾位' }], ...VOTE_WINDOW } });
const fillChangeId = r.payload.vote.id;
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: fillChangeId, memberId: changeAdult, choice: 0, entry: '4' } });
check('填了數字的票投得出去', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: fillChangeId, memberId: changeAdult, choice: 1, entry: '7' } });
check('換到另一個要填數字的選項也收', r.payload.ok, true);
r = await run('admin/votes', { passcode: ADMIN });
const fillChangeTally = r.payload.items.find((item) => item.id === fillChangeId);
check('總和只算最後那一票（4 不見了）', fillChangeTally.sums.join(','), '0,7');
check('舊的那一列也一起刪掉了',
  tables.ballots.filter((row) => row.vote_id === fillChangeId).length, 1);

// 三道牆：收回中／立即結束／時間到了，一律改不了，而且原本那一票一筆都不動。
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: fillChangeId } });
check('改票測試：這一題收回來', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: fillChangeId, memberId: changeAdult, choice: 0, entry: '1' } });
check('收回中改不了自己那一票', r.payload.error, 'vote_held');
check('收回中那一票的數字還是原本的',
  tables.ballots.find((row) => row.vote_id === fillChangeId).entry, '7');
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: fillChangeId } });
check('改票測試：這一題放回去', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: fillChangeId, memberId: changeAdult, choice: 0, entry: '2' } });
check('放出去以後就改得動了', r.payload.ok, true);
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: fillChangeId } });
check('改票測試：立即結束這一題', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: fillChangeId, memberId: changeAdult, choice: 1, entry: '9' } });
check('立即結束以後改不了', r.payload.error, 'vote_closed');
check('那一票停在結束前的最後一次',
  `${tables.ballots.find((row) => row.vote_id === fillChangeId).choice}:${tables.ballots.find((row) => row.vote_id === fillChangeId).entry}`, '0:2');

// 時間自己過了：同一題換成還在進行、再換成已經過去，中間不改任何內容。
at('2026-10-23T14:05:00Z'); // 星期五 22:05 台北，VOTE_WINDOW 的 21:00 已經過了
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: changeId, memberId: changeAdult, choice: 2 } });
check('時間到了就連自己的票都改不了', r.payload.error, 'vote_closed');
r = await run('votes', { params: { memberId: changeAdult } });
check('會友那邊這一題現在是已結束',
  r.payload.items.find((item) => item.id === changeId).state, 'ended');
check('已結束時資料庫裡還是那兩列',
  tables.ballots.filter((row) => row.vote_id === changeId).length, 2);
at('2026-10-23T12:30:00Z'); // 把時鐘調回來，後面幾節用的還是星期五 20:30

// 資格那道牆不因為「改票」而鬆掉：兒童跟還沒確認的會友，連改都改不了。
r = await run('vote-cast', { method: 'POST', ip: CHANGE_IP, body: { voteId: changeId, memberId: changeChild, choice: 1 } });
check('兒童這一題連投都投不了', r.payload.error, 'vote_not_allowed');
check('兒童也沒有偷偷寫進一票',
  tables.ballots.filter((row) => row.vote_id === changeId && row.member_id === changeChild).length, 0);

for (const id of [changeId, fillChangeId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('改票測試：題目清掉', r.payload.ok, true);
}
for (const id of [changeAdult, changeYouth, changeChild]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id } });
  check('改票測試的會友清掉', r.payload.ok, true);
}
check('改票測試沒有留下投票', tables.votes.length, 0);
check('改票測試沒有留下票', tables.ballots.length, 0);

// ---- 投票結果下載成 CSV／複製進試算表（2026-11-12 同工的要求）----
// 這一段最要緊的一件事：檔案裡那幾列和螢幕上的計票出自同一份 buildVoteItems，
// 所以「admin/votes 顯示幾個人投」與「CSV 有幾列明細」必須一直對得上。
const CSV_IP = '198.51.100.141';
const csvMember = async (name) => (await run('admin/register', {
  method: 'POST', passcode: ADMIN, ip: CSV_IP, body: { name, category: 'adult' },
})).payload.member.id;
const csvAdult = await csvMember('匯出測試大人');
const csvYouth = await csvMember('匯出測試青年');
const csvGone = await csvMember('匯出測試已離開');
const csvRisk = await csvMember('匯出測試符號');
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: {
  title: '聯誼要辦在哪一天', options: ['星期六', '主日下午'],
  inputs: [{ kind: 'number', unit: '幾位' }, { kind: 'none', unit: '' }], ...VOTE_WINDOW } });
check('匯出測試：題目建好', r.payload.ok, true);
const csvVoteId = r.payload.vote.id;

r = await run('vote-cast', { method: 'POST', ip: CSV_IP, body: { voteId: csvVoteId, memberId: csvAdult, choice: 0, entry: '3' } });
check('匯出測試：第一位連數字一起投', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CSV_IP, body: { voteId: csvVoteId, memberId: csvYouth, choice: 1 } });
check('匯出測試：第二位選不用填的那一項', r.payload.ok, true);
r = await run('vote-cast', { method: 'POST', ip: CSV_IP, body: { voteId: csvVoteId, memberId: csvGone, choice: 0, entry: '5' } });
check('匯出測試：第三位也投得出去', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: csvGone } });
check('匯出測試：把第三位會友從名單上刪掉', r.payload.ok, true);

const csvBody = async (id = csvVoteId) => run('admin/vote-export.csv', { passcode: ADMIN, params: { id } });
const csvRows = async (id = csvVoteId) => (await run('admin/vote-export.csv',
  { passcode: ADMIN, params: { id } })).payload.replace(/^\uFEFF/, '').split('\r\n');

r = await run('admin/vote-export.csv');
check('下載投票結果要先有同工密碼', r.status, 401);
r = await csvBody('nope');
check('編號不對下載不到別題', `${r.status},${r.payload.error}`, '404,vote_not_found');
r = await run('admin/vote-export.csv', { method: 'POST', passcode: ADMIN, body: { id: csvVoteId } });
check('下載這一步只用 GET', `${r.status},${r.payload.error}`, '405,method_not_allowed');
check('「下載投票結果」歸在辦投票那組能力',
  CAPABILITIES.find(([key]) => key === 'votes')[2].includes('admin/vote-export.csv'), true);
check('「辦投票」這一項裡也算匯出這一條', routesOf('votes').has('admin/vote-export.csv'), true);

const firstCsv = await run('admin/vote-export.csv', { passcode: ADMIN, params: { id: csvVoteId } });
const firstRows = firstCsv.payload.replace(/^\uFEFF/, '').split('\r\n');
// response.text() 依規定會把最前面那一個 BOM 吃掉，所以「檔案頭上有沒有 BOM」這一行
// 要用 bytes 看，不能拿上面那一段的字串來驗。
const csvBytes = async (id = csvVoteId) => new Uint8Array(await (await handleChurchApp({
  request: new Request(`https://site.test/functions/v1/app?action=admin/vote-export.csv&id=${id}`, {
    headers: { 'x-admin-passcode': ADMIN },
  }),
  supabase, storage,
})).arrayBuffer());
check('檔案開頭有 BOM，Excel 與 Google 才認得出中文', (await csvBytes()).slice(0, 3).join(','), '239,187,191');
check('表格用 CRLF 一列一列', firstRows.length > 10, true);
check('第一列是四個欄位名', firstRows[0], '"姓名","選了哪一項","填寫內容","投票時間"');
check('填數字的會友那一列有數字', firstRows[1], '"匯出測試大人","1 號「星期六」","3","2026-10-23 20:30"');
check('不用填的那一列中間是空格子', firstRows[2], '"匯出測試青年","2 號「主日下午」","","2026-10-23 20:30"');
check('已經被刪掉的會友，票照樣列得出來', firstRows[3], '"（已移除的會友）","1 號「星期六」","5","2026-10-23 20:30"');
check('明細之後才空一列換統計', firstRows[4], '');
const csvTally = (await run('admin/votes', { passcode: ADMIN })).payload.items
  .find((item) => item.id === csvVoteId);
check('螢幕上三個人投，檔案就三列明細', `${csvTally.total},${firstRows.slice(1, 4).length}`, '3,3');
check('投票主題那一列帶標題', firstRows.some((line) => line === '"投票主題","聯誼要辦在哪一天"'), true);
check('還在進行中就寫進行中', firstRows.some((line) => line === '"狀態","進行中"'), true);
check('單選的題目標成單選', firstRows.some((line) => line === '"選法","單選"'), true);
check('已投人數那一列', firstRows.some((line) => line === '"已投（人）","3"'), true);
check('第一項是兩票、66.7%、要填數字（幾位）',
  firstRows.some((line) => line === '"1 號選項「星期六」","2 票","66.7%","要填數字（幾位）"'), true);
check('第二項是一票、33.3%、不用填',
  firstRows.some((line) => line === '"2 號選項「主日下午」","1 票","33.3%","不用填"'), true);
check('填數字那一項另有合計（3+5）',
  firstRows.some((line) => line === '"合計：1 號選項「星期六」填寫數字","8"'), true);
check('不用填數字那一項不會多列合計',
  firstRows.some((line) => line.startsWith('"合計：2 號選項')), false);

// 姓名是會友自己打的，裡面可以出現引號、逗號、換行，甚至可以寫成一個算式；
// 這一段把名字直接放進資料庫（走的是舊資料那種情況），確認下載來的檔案不會被這些字元串位。
const risky = tables.members.find((person) => person.id === csvRisk);
r = await run('vote-cast', { method: 'POST', ip: CSV_IP, body: { voteId: csvVoteId, memberId: csvRisk, choice: 1 } });
check('符號測試那一票投得出去', r.payload.ok, true);
risky.name = '林"小龍",主任';
r = await csvBody();
check('名字裡的引號變成兩個、逗號不會切欄',
  r.payload.replace(/^\uFEFF/, '').split('\r\n')
    .some((line) => line === '"林""小龍"",主任","2 號「主日下午」","","2026-10-23 20:30"'), true);
risky.name = '=HYPERLINK("http://x.test")';
r = await csvBody();
check('名字以 = 開頭會被中性化，不會變成公式',
  r.payload.includes('"\'=HYPERLINK(""http://x.test"")"'), true);
risky.name = '兩行\n姓名';
r = await csvBody();
check('名字裡的換行留在同一格', r.payload.includes('"兩行\n姓名"'), true);
check('換行不會把那一列切成兩列',
  r.payload.split('\r\n').filter((line) => line.includes('兩行')).length, 1);

// 空白的題目也下載得動：只有表頭與統計，不會因為沒有票就錯。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, body: {
  title: '完全沒人投的題目', options: ['甲', '乙'], ...VOTE_WINDOW } });
const csvEmptyId = r.payload.vote.id;
const emptyRows = await csvRows(csvEmptyId);
check('沒人投票時第一列還是四個欄位', emptyRows[0], '"姓名","選了哪一項","填寫內容","投票時間"');
check('沒人投票時明細是空的', emptyRows[1], '');
check('沒人投票時已投是 0', emptyRows.some((line) => line === '"已投（人）","0"'), true);
check('沒人投票時比例不會變成 NaN', emptyRows.some((line) => line.includes('NaN')), false);

// 「任何時候都能下載」：收回中與已結束都不擋，只有檔案內容跟著換。
r = await run('admin/vote-hold', { method: 'POST', passcode: ADMIN, body: { id: csvVoteId } });
check('匯出測試：這一題收回來', r.payload.ok, true);
r = await csvBody();
check('收回中照樣下載得到', `${r.status},${r.payload.includes('"狀態","收回中（還沒放出）"')}`, '200,true');
r = await run('admin/vote-release', { method: 'POST', passcode: ADMIN, body: { id: csvVoteId } });
check('匯出測試：這一題放回去', r.payload.ok, true);
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, body: { id: csvVoteId } });
check('匯出測試：立即結束這一題', r.payload.ok, true);
r = await csvBody();
check('結束後才下載也來得及', `${r.status},${r.payload.includes('"狀態","已結束"')}`, '200,true');
check('下載的標頭是 CSV 且不進快取',
  [r.headers['content-type'], r.headers['cache-control'], r.headers['x-content-type-options']].join(','),
  'text/csv; charset=utf-8,no-store,nosniff');
check('檔名那一欄只用 ASCII', /^attachment; filename="vote-[0-9a-f-]{8}\.csv"$/.test(r.headers['content-disposition']), true);

for (const id of [csvVoteId, csvEmptyId]) {
  r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, body: { id } });
  check('匯出測試：題目清掉', r.payload.ok, true);
}
for (const id of [csvAdult, csvYouth, csvRisk]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id } });
  check('匯出測試的會友清掉', r.payload.ok, true);
}
check('匯出測試沒有留下投票', tables.votes.length, 0);
check('匯出測試沒有留下票', tables.ballots.length, 0);

// ---- 最新消息、輪播與活動：後端權限才是真的把關 ----
const joinMember = async (name) => (await run('register', { method: 'POST', body: { name }, ip: '6.6.6.6' })).payload.memberId;
const contentMember = await joinMember('內容測試會友');
const otherMember = await joinMember('內容測試會友二');
const PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89,
  0, 0, 0, 13, 73, 68, 65, 84, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0, 0, 0, 3, 0, 1,
  0x00, 0x00, 0x00, 0, 33, 0, 0, 0, 0x7a, 0xda, 0x54, 0xe9, 0, 0, 0, 0, 73, 69, 78, 68,
  0xae, 0x42, 0x60, 0x82,
]);

const uploadWith = (extra = {}) => send('admin/slide-upload', {
  method: 'POST', raw: PNG.slice(), ip: '9.9.9.9',
  params: { title: '秋季佈道會', sortOrder: '2', description: '11 月 8 日晚上七點', linkUrl: 'https://example.org/harvest' },
  headers: { 'content-type': 'image/png' }, ...extra,
});

// ---- 兩組密碼（2026-11-27 起）：同工共用一組、最高管理員本人一組 ----
// 這一組現在就是「同工密碼」，舊站那組管理員密碼會自己搬到這裡（上一節驗過搬，這一節驗撐新格式）。
// 這個時候制度還沒啟動（super_hash 還不存在），同工那一組還看得到全部頁面——
// 否則連「指派第一位最高管理員」都沒人做得了。真正的牆在下面的最高管理員那一節。
const LEGACY_PERSONAL = 'worker-pass-2026';
const LEGACY_IPS = ['203.0.113.201', '203.0.113.202', '203.0.113.203', '203.0.113.204', '203.0.113.205'];

for (const route of ['staff-list', 'staff-add', 'staff-update', 'staff-code', 'staff-delete']) {
  r = await run(`admin/${route}`, { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: {} });
  check(`同工帳號那條路 admin/${route} 不存在`, r.status, 404);
}

putSetting('worker_hash', await digestHex(`${LEGACY_SALT}|${ADMIN}`));
putSetting('staff_salt', LEGACY_SALT);
tables.staff_accounts.push({
  id: crypto.randomUUID(), label: '門口同工',
  code: await digestHex(`${LEGACY_SALT}|${LEGACY_PERSONAL}`),
  capabilities: ['checkin', 'content', 'admin'], active: true,
});

r = await run('admin/settings', { passcode: ADMIN, ip: '9.9.9.9' });
check('設定頁讀回來時不會把同工密碼一起吐出來',
  [JSON.stringify(r.payload).includes('worker_hash'), JSON.stringify(r.payload).includes(LEGACY_SALT)].join(','), 'false,false');
check('設定頁會告訴管理員同工密碼設定了沒有', r.payload.workerConfigured, true);
r = await run('config', { ip: '7.7.7.20' });
check('公開設定不回傳同工密碼的任何狀態',
  [JSON.stringify(r.payload).includes('workerConfigured'), JSON.stringify(r.payload).includes('worker_hash')].join(','), 'false,false');

r = await run('admin/session', { passcode: ADMIN, ip: '9.9.9.9' });
check('共用密碼回報的是同工這一組', r.payload.tier, 'staff');
check('這一節還在最高管理員設定之前', r.payload.claimed, false);
r = await run('admin/session', { passcode: `${ADMIN}x`, ip: LEGACY_IPS[0] });
check('同工密碼多打一個字就進不來', r.status, 401);
check('舊格式的同工雜湊在登入時被撐成 PBKDF2',
  String(settingRow('worker_hash').value.v).startsWith(`pbkdf2$${PBKDF2_ROUNDS}$`), true);
check('撐成新格式之後資料庫裡存的仍然不是密碼本身',
  String(settingRow('worker_hash').value.v).includes(ADMIN), false);
r = await run('admin/session', { passcode: ADMIN, ip: LEGACY_IPS[0] });
check('撐新之後同一組同工密碼照樣進得來', r.payload.tier, 'staff');
r = await run('admin/session', { passcode: LEGACY_PERSONAL, ip: LEGACY_IPS[1] });
check('以前開給個人的代碼還是進不來', r.status, 401);

// 一般同工那組密碼允許的界面：看這一場來了誰、幫到場的會友補打卡。
r = await run('admin/week', { passcode: ADMIN, ip: LEGACY_IPS[2] });
check('同工密碼看得到聚會出席', r.payload.ok, true);
at('2026-09-01T02:00:00Z');
const tierMember = await run('admin/register', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { name: '分級測試會友', category: 'adult' } });
const tierId = tierMember.payload.member.id;
at('2026-10-23T12:30:00Z');
r = await run('admin/checkin', { method: 'POST', passcode: ADMIN, ip: LEGACY_IPS[3], body: { memberId: tierId, serviceDate: '2026-10-18' } });
check('同工密碼真的打得到卡', [r.status, r.payload.ok].join(','), '200,true');
check('那一筆確實寫進打卡紀錄',
  tables.checkins.some((c) => c.member_id === tierId && c.service_date === '2026-10-18'), true);

// 制度還沒啟動：同工這一組還看得到全部頁面，否則第一次指派沒有人做得了。
// 真正的邊界（哪一項能力對應哪幾條 route）在下面的最高管理員那一節驗。
for (const action of ['admin/members', 'admin/settings', 'admin/notices', 'admin/events',
  'admin/slides', 'admin/prayers', 'admin/votes']) {
  // 活動那一頁一定要講月份（沒有月份伺服器直接當亂打處理），其他幾頁不需要。
  const params = action === 'admin/events' ? { month: '2026-10' } : {};
  r = await run(action, { passcode: ADMIN, ip: LEGACY_IPS[4], params });
  check(`啟動前 ${action} 還進得來`, r.payload.ok, true);
}
// 「人員與權限」「操作紀錄」「教會設定」這一片從頭到尾只認最高管理員那一組，
// 還沒啟動時也一樣擋——第一次指派走的是 admin/super-bootstrap，不在這一排裡面。
for (const action of ['admin/roles', 'admin/logs', 'admin/activity']) {
  r = await run(action, { passcode: ADMIN, ip: LEGACY_IPS[4] });
  check(`啟動前 ${action} 也只屬於最高管理員`, [r.status, r.payload.error].join(','), '403,super_role_required');
}
r = await run('admin/passcode', { method: 'POST', passcode: ADMIN, ip: LEGACY_IPS[4], body: { passcode: 'another-code-2026' } });
check('舊的 admin/passcode 這條路在啟動後也沒有', r.status, 404);
r = await run('admin/session', { passcode: ADMIN, ip: LEGACY_IPS[4], headers: { 'x-staff-tier': 'admin' } });
check('瀏覽器自己講的層級一概不算', r.payload.tier, 'staff');
r = await run('admin/members', { passcode: `${ADMIN}y`, ip: '203.0.113.208' });
check('同工密碼多打一個字還是進不來', r.status, 401);
r = await run('admin/members', { passcode: ADMIN, ip: '9.9.9.9' });
check('這一組共用密碼照舊看得見會友名單', r.payload.ok, true);

r = await uploadWith();
check('上傳輪播圖需要密碼', r.status, 401);
r = await uploadWith({ passcode: ADMIN });
check('管理員可以上傳輪播圖', r.payload.ok, true);
const slideId = r.payload.id;
r = await uploadWith({ passcode: ADMIN, params: { title: '' } });
check('沒有標題的上傳被擋下', r.payload.error, 'invalid_content');
r = await uploadWith({ passcode: ADMIN, headers: { 'content-type': 'image/svg+xml' } });
check('非圖片的上傳被打回', r.payload.error, 'invalid_image');
r = await run('slide-image', { params: { id: slideId, memberId: contentMember }, ip: '7.7.7.7' });
check('會友看得到輪播圖', r.headers['content-type'], 'image/png');
check('輪播圖不準快取，換圖立刻生效', r.headers['cache-control'], 'no-store');
r = await run('slide-image', { params: { id: crypto.randomUUID(), memberId: contentMember }, ip: '7.7.7.7' });
check('查無圖片時回 404 而不是吐 storage 路徑', r.status, 404);

r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '秋季洗禮報名', body: '向張傳道登記，10 月底截止。', kind: 'worker', pinned: true } });
check('管理員能發布最新消息', r.payload.ok, true);
const noticeId = r.payload.id;
r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '系統公告', body: '教會自己發布的口徑。', kind: 'system' } });
check('「系統通知」這一級直接發得出去', r.payload.ok, true);
r = await run('admin/notice-delete', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { id: r.payload.id } });
check('測試用的系統公告收回來', r.payload.ok, true);
r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '過長', body: '長'.repeat(501) } });
check('公告內文受 500 字上限', r.payload.error, 'invalid_content');

r = await run('admin/event-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '主日崇拜', startsAt: '2026-10-25 09:30', endsAt: '2026-10-25 08:00' } });
check('結束早於開始的活動被擋', r.payload.error, 'invalid_event_window');
r = await run('admin/event-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '秋季洗禮', startsAt: '2026-11-08 10:00', endsAt: '2026-11-08 12:00',
    location: '教會堂', signup: '向張傳道登記' } });
check('管理員可以新增活動', r.payload.ok, true);
const eventId = r.payload.id;

r = await run('church-content', { params: { memberId: contentMember }, ip: '7.7.7.7' });
check('會友首頁一次讀回輪播與公告', r.payload.ok, true);
check('輪播帶回剛上傳的那一張', r.payload.slides.length, 1);
check('上傳時的說明會跟著存進資料庫', r.payload.slides[0].description, '11 月 8 日晚上七點');
check('上傳時的活動連結會跟著存進資料庫', r.payload.slides[0].linkUrl, 'https://example.org/harvest');
check('圖檔網址帶著這位會友的編號，手機才取到圖', r.payload.slides[0].imageUrl.includes(`memberId=${contentMember}`), true);
check('置頂公告排在最前面', r.payload.notices[0].id, noticeId);
check('未發布的公告不會混進來', r.payload.notices.every((n) => n.published), true);
check('未來的活動進「即將舉行」', r.payload.upcomingEvents.some((e) => e.id === eventId), true);
check('已結束的活動不會出現在未來清單', r.payload.pastEvents.some((e) => e.id === eventId), false);
check('會友首頁不會拿到任何密碼設定', JSON.stringify(r.payload).includes('worker_hash'), false);
check('圖片檔只存在後端 bucket，不外洩路徑', JSON.stringify(r.payload).includes('slides/'), false);

r = await run('notice-read', { method: 'POST', ip: '7.7.7.7', body: { memberId: contentMember, keys: [`notice:${noticeId}`] } });
check('會友可以標記一則公告已讀', r.payload.ok, true);
r = await run('notice-read', { method: 'POST', ip: '7.7.7.7', body: { memberId: contentMember, keys: [`notice:${noticeId}`] } });
check('同一則重複標已讀不會壞', r.payload.ok, true);
check('已讀只記一行', tables.notification_reads.length, 1);
r = await run('notice-read', { method: 'POST', ip: '7.7.7.7', body: { memberId: contentMember, keys: ['<script>'] } });
check('不合法的通知鍵被擋', r.payload.error, 'invalid_content');
r = await run('notice-read', { method: 'POST', ip: '7.7.7.7', body: { memberId: contentMember, keys: Array.from({ length: 41 }, (v, k) => `k${k}`) } });
check('一次標太多已讀被擋', r.payload.error, 'invalid_content');
r = await run('notice-read', { method: 'POST', ip: '7.7.7.7', body: { memberId: 'not-a-uuid', keys: ['notice:x'] } });
check('會友代碼不合法就當成沒註冊', r.payload.error, 'member_required');
r = await run('church-content', { params: { memberId: contentMember }, ip: '7.7.7.7' });
check('已讀狀態跟著會友走', r.payload.readKeys.includes(`notice:${noticeId}`), true);
r = await run('church-content', { params: { memberId: otherMember }, ip: '7.7.7.7' });
check('別人不看得到別人的已讀', r.payload.readKeys.length, 0);

r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { id: noticeId, title: '秋季洗禮報名', body: '已額滿。', published: false } });
check('管理員能收回公告', r.payload.ok, true);
r = await run('church-content', { params: { memberId: contentMember }, ip: '7.7.7.7' });
check('收回後的公告從會友首頁消失', r.payload.notices.length, 0);
r = await run('admin/notices', { passcode: ADMIN, ip: '9.9.9.9' });
check('後台仍然看得到收回的公告', r.payload.items.length, 1);
r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { id: noticeId, title: '秋季洗禮報名', body: '重新開放報名。', published: true } });
check('管理員能再發布同一則', r.payload.ok, true);
r = await run('admin/events', { passcode: ADMIN, params: { month: '2026-11' }, ip: '9.9.9.9' });
check('後台按月讀活動', r.payload.items.length, 1);
r = await run('events', { params: { month: '2026-2', memberId: contentMember }, ip: '7.7.7.7' });
check('不存在的月份被擋', r.payload.error, 'invalid_content');
r = await run('events', { params: { month: '2026-11', memberId: contentMember }, ip: '7.7.7.7' });
check('會友的行事曆也讀到同一場', r.payload.items[0].id, eventId);

// ---- 全站門禁：沒註冊的人打開網址，只會看到註冊這一片 ----
r = await run('church-content', { ip: '7.7.7.8' });
check('沒註冊讀不到首頁內容', r.payload.error, 'member_required');
r = await run('events', { params: { month: '2026-11' }, ip: '7.7.7.8' });
check('沒註冊翻不到行事曆', r.payload.error, 'member_required');
r = await run('slide-image', { params: { id: slideId }, ip: '7.7.7.8' });
check('沒註冊也拿不到輪播圖檔', r.payload.error, 'member_required');
r = await run('prayers', { ip: '7.7.7.8' });
check('沒註冊看不到代禱清單', r.payload.error, 'member_required');
r = await run('notice-read', { method: 'POST', ip: '7.7.7.8', body: { keys: [`notice:${noticeId}`] } });
check('沒註冊不能標記公告已讀', r.payload.error, 'member_required');
r = await run('slide-image', { params: { id: slideId }, passcode: LEGACY_PERSONAL, ip: '7.7.7.8' });
check('以前發出去的同工代碼也換不到圖檔', r.payload.error, 'member_required');
r = await run('slide-image', { params: { id: slideId }, passcode: PASSCODE, ip: '7.7.7.8' });
check('管理員密碼也不能直接取圖檔', r.payload.error, 'member_required');
r = await run('slide-image', { params: { id: slideId }, passcode: 'guess-me-9999', ip: '7.7.7.9' });
check('亂猜的憑證換不到圖檔', r.payload.error, 'member_required');
r = await run('admin/slides', { passcode: LEGACY_PERSONAL, ip: '203.0.113.206' });
check('舊同工代碼連輪播清單都進不去', r.status, 401);
r = await run('admin/slides', { passcode: ADMIN, ip: '9.9.9.9' });
check('後台輪播列表給檔名，讓管理員認得這一張', r.payload.items[0].fileName.endsWith('.png'), true);
check('後台輪播列表不帶會員編號', r.payload.items[0].imageUrl.includes('memberId'), false);
r = await run('config', { ip: '7.7.7.8' });
check('教會設定照舊公開，陌生人才註冊得到', r.payload.ok, true);

r = await run('admin/member-active', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: otherMember, active: false } });
check('管理員停用另一位測試會友', r.payload.ok, true);
r = await run('church-content', { params: { memberId: otherMember }, ip: '7.7.7.8' });
check('停用的會友讀不到首頁', r.payload.error, 'member_not_found');
r = await run('events', { params: { month: '2026-11', memberId: otherMember }, ip: '7.7.7.8' });
check('停用的會友也翻不到行事曆', r.payload.error, 'member_not_found');
r = await run('slide-image', { params: { id: slideId, memberId: otherMember }, ip: '7.7.7.8' });
check('停用的會友連圖檔都拿不到', r.payload.error, 'member_not_found');
r = await run('admin/member-active', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: otherMember, active: true } });
check('管理員恢復那位測試會友', r.payload.ok, true);
r = await run('church-content', { params: { memberId: otherMember }, ip: '7.7.7.8' });
check('恢復後首頁又讀得到', r.payload.ok, true);

r = await run('admin/slide-sort', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { orders: [{ id: slideId, sortOrder: 0 }] } });
check('管理員能調整輪播順序', r.payload.ok, true);
r = await run('admin/slide-edit', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { id: slideId, title: '危險連結', description: '', linkUrl: 'javascript:alert(1)', sortOrder: 1 } });
check('輪播的連結不能寫成腳本', r.payload.error, 'invalid_link');
r = await run('admin/slide-edit', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { id: slideId, title: '秋季佈道會', description: '11 月每晚上七點', linkUrl: 'https://example.org/a', sortOrder: 1 } });
check('管理員能改這一張的說明與連結', r.payload.ok, true);
r = await run('admin/slide-sort', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { orders: [{ id: crypto.randomUUID(), sortOrder: 0 }] } });
check('排一張不存在的圖會被擋', r.payload.error, 'content_not_found');
r = await run('admin/slide-sort', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { orders: [{ id: slideId, sortOrder: 5000 }] } });
check('順序數字過大被擋', r.payload.error, 'invalid_content');

r = await run('admin/slide-delete', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { id: slideId } });
check('管理員能刪除輪播圖', r.payload.ok, true);
check('刪除輪播會一併清掉圖片檔', [...storage.objects.keys()].filter((path) => !path.startsWith('bible/')).length, 0);
r = await run('admin/notice-delete', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { id: noticeId } });
check('管理員能刪除公告', r.payload.ok, true);
r = await run('admin/event-delete', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { id: eventId } });
check('管理員能刪除活動', r.payload.ok, true);
r = await run('admin/notice-save', { method: 'POST', ip: '7.7.7.7', body: { title: '會友亂寫', body: '沒有密碼' } });
check('一般會友不能發布公告', r.status, 401);
r = await run('admin/event-save', { method: 'POST', ip: '7.7.7.7', body: { title: '會友亂寫', startsAt: '2026-11-08 10:00', endsAt: '2026-11-08 12:00' } });
check('一般會友不能新增活動', r.status, 401);
r = await run('admin/notice-save', { method: 'POST', passcode: contentMember, ip: '7.7.7.7', body: { title: '用會友代碼發布', body: '不該成功' } });
check('會友的註冊編號不能當成同工憑證用', r.payload.error, 'admin_unauthorized');
// ---- 兩組密碼各管各的：換任何一組都不會把另一組帶走 ----
r = await run('admin/worker-passcode', { method: 'POST', passcode: LEGACY_PERSONAL, ip: '203.0.113.207', body: { passcode: 'nobody-else-2026' } });
check('已作廢的個人代碼連同工密碼都改不了', r.status, 401);

const door = await run('admin/register', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { name: '門口登記的大人', category: 'adult' } });
check('管理密碼能在門口幫新人註冊', door.payload.ok, true);
const doorId = door.payload.member.id;
r = await run('admin/member-approve', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: contentMember } });
check('管理密碼能確認會友', r.payload.ok, true);
r = await run('admin/member-category', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: contentMember, category: 'adult' } });
check('管理密碼能改會友身份', r.payload.ok, true);
r = await run('admin/member-active', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: doorId, active: false } });
check('管理密碼能停用會友', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { memberId: doorId } });
check('管理密碼能刪除會友', r.payload.ok, true);
r = await run('admin/settings', { passcode: ADMIN, ip: '9.9.9.9' });
check('管理密碼打得開教會設定', r.payload.ok, true);

// ---- 兩組密碼：這一組是同工共用的，換掉它只影響這一組 ----
// 最高管理員那一組還沒設定，所以這裡換的是全站唯一的一組；換完把 ADMIN 跟著指到新的那一組，
// 後面每一節才繼續用同一組進門。
r = await run('admin/passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { passcode: 'short' } });
check('舊的 admin/passcode 這條路已經不存在', r.status, 404);
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', noConfirm: true, body: { passcode: 'short' } });
check('換同工密碼要先當場再打一次現在這組', r.payload.error, 'confirm_required');
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { passcode: 'short', confirm: 'wrong-confirm-1' } });
check('視窗那一欄打錯就什麼都不寫', [r.status, r.payload.error].join(','), '403,confirm_failed');
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { passcode: 'short', confirm: ADMIN } });
check('新密碼太短一樣被擋', r.payload.error, 'invalid_passcode');
r = await run('admin/members', { passcode: ADMIN, ip: '9.9.9.9' });
check('被拒之後同一組照樣進得來', r.payload.ok, true);

const WORKER2 = 'worker-2026-code';
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { passcode: WORKER2, confirm: ADMIN } });
check('最高管理員還沒設定之前，這一組共用密碼也換得掉', r.payload.ok, true);
ADMIN = WORKER2;
r = await run('admin/session', { passcode: 'grape-2026', ip: '203.0.113.209' });
check('舊的那一組立刻進不來', r.status, 401);
r = await run('admin/session', { passcode: WORKER2, ip: '203.0.113.210' });
check('新的這一組進得來，而且是同工那一組', r.payload.tier, 'staff');
r = await run('register', { method: 'POST', ip: '7.7.7.30', body: { name: '拿同工密碼註冊的人', passcode: WORKER2 } });
// 會友在註冊那欄打同工密碼＝同工當場確認過（規則第十節），這一條邊界不因兩組密碼而變。
check('同工密碼讓新人自己通過註冊', r.payload.pending, false);
const wRegisterId = r.payload.memberId;

// 停用這一組：全站沒有別的鑰匙了，伺服器改回「還沒設定」，畫面換成第一次設定那張表。
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, ip: '9.9.9.9', body: { passcode: '', confirm: ADMIN } });
check('能停用同工密碼', [r.payload.ok, r.payload.configured].join(','), 'true,false');
r = await run('admin/settings', { passcode: ADMIN, ip: '9.9.9.9' });
// 這一組停用、最高管理員那一組又還沒設定：後台沒有第二把鑰匙，整站關在門外。
// 「這一組設定了沒有」那個欄位由上面那條 `configured:false` 負責回報。
check('停用之後設定頁也一起關掉', [r.status, r.payload.error].join(','), '503,admin_not_configured');
r = await run('admin/session', { passcode: WORKER2, ip: '203.0.113.211' });
check('停用之後這一組代碼什麼都開不了', [r.status, r.payload.error].join(','), '503,admin_not_configured');
r = await run('admin/week', { passcode: WORKER2, ip: '203.0.113.211' });
check('停用之後連打卡那一頁也進不去', r.status, 503);
r = await run('admin/claim', { method: 'POST', ip: '203.0.113.212', body: { passcode: WORKER2 } });
check('停用之後從第一次設定那張表重新設一組', r.payload.ok, true);
r = await run('admin/session', { passcode: WORKER2, ip: '203.0.113.213' });
check('重新設好之後又進得來了', r.payload.tier, 'staff');
r = await run('admin/settings', { passcode: WORKER2, ip: '9.9.9.9' });
check('重新設好之後設定頁回報這一組有了', r.payload.workerConfigured, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: wRegisterId }, ip: '9.9.9.9' });
check('同工密碼註冊那個人已清掉', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: tierId }, ip: '9.9.9.9' });
check('分級測試會友已清掉', r.payload.ok, true);

// 以前開給個人的同工帳號列不刪，但程式不再讀它：留在裡面、也不再被動用。
r = await run('admin/session', { passcode: ADMIN, ip: '9.9.9.9' });
check('登入不再回報同工人數', JSON.stringify(r.payload).includes('staffCount'), false);
check('個人同工帳號列原封不動留在資料庫', tables.staff_accounts.length, 1);
check('同工密碼的雜湊仍然當機密遮著',
  tables.settings.some((row) => row.key === 'worker_hash' && String(row.value.v).length >= 16), true);
check('同工密碼用的鹽留在資料庫', tables.settings.some((row) => row.key === 'staff_salt'), true);

for (const id of [contentMember, otherMember]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id }, ip: '9.9.9.9' });
  check('內容測試會友已清掉', r.payload.ok, true);
}
check('沒有測試公告留下', tables.notices.length, 0);
check('沒有測試活動留下', tables.church_events.length, 0);
check('沒有測試輪播留下', tables.home_slides.length, 0);
check('測試的已讀紀錄一併清掉', tables.notification_reads.length, 0);

// ---------------------------------------------------------------- scripture
// The public /bible folder is gone: the only door to the text is these two
// routes, and each one looks the reader up on the church's own list first.
const bibleReaderRow = await run('register', { method: 'POST', body: { name: '聖經讀者' } });
const readerId = bibleReaderRow.payload.memberId;
r = await run('bible-index');
check('沒有會員編號讀不到書目錄', r.payload.error, 'member_required');
r = await run('bible-book', { params: { id: 'GEN' } });
check('沒有會員編號也翻不到經文', r.payload.error, 'member_required');
r = await run('bible-index', { params: { memberId: crypto.randomUUID() } });
check('名單上沒有的編號讀不到書目錄', r.payload.error, 'member_not_found');
r = await run('bible-index', { params: { memberId: 'not-a-uuid' } });
check('亂寫的編號不會進到儲存空間', r.payload.error, 'member_required');
r = await run('bible-index', { method: 'POST', body: { memberId: readerId } });
check('聖經目錄只接受取得', r.payload.error, 'method_not_allowed');

// One shelf taken away is how a missing upload shows up. This has to come
// before any successful read, because the Function keeps a shelf it has opened.
storage.objects.delete('bible/index.json');
r = await run('bible-index', { params: { memberId: readerId } });
check('聖經檔案不在儲存空間時明確失敗', r.payload.error, 'bible_unavailable');
await seedBible(storage);

r = await run('bible-index', { params: { memberId: readerId } });
check('會員可以讀聖經目錄', r.payload.ok, true);
check('目錄一樣是六十六卷', r.payload.index?.books?.length, 66);
check('每一卷都指向一個書架', r.payload.index.books.every((book) => Number.isInteger(book.shelf)), true);
check('還在等候同工確認的人也能讀聖經', bibleReaderRow.payload.pending, true);
r = await run('bible-book', { params: { memberId: readerId, id: 'gen' } });
check('大小寫不會擋住會用的卷名', r.payload.ok, true);
check('創世記還是五十章', r.payload.book?.chapters?.length, 50);
check('第一節真的有經文', Boolean(r.payload.book?.chapters?.[0]?.[0]), true);
r = await run('bible-book', { params: { memberId: readerId, id: 'REV' } });
check('換一個書架也讀得到', r.payload.book?.chapters?.length, 22);
r = await run('bible-book', { params: { memberId: readerId, id: 'XYZ' } });
check('目錄上沒有的卷名回找不到', r.payload.error, 'bible_book_not_found');
r = await run('bible-book', { params: { memberId: readerId, id: '../../etc/passwd' } });
check('路徑字元不會變成檔案路徑', r.payload.error, 'invalid_content');

r = await run('admin/member-active', { method: 'POST', passcode: ADMIN, body: { memberId: readerId, active: false } });
check('管理員停用這位聖經讀者', r.payload.ok, true);
r = await run('bible-index', { params: { memberId: readerId } });
check('停用後聖經也關在門外', r.payload.error, 'member_not_found');
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: readerId }, ip: '9.9.9.9' });
check('聖經測試會友已清掉', r.payload.ok, true);

// ------------------------------------------------- 推播：問過、準不準、收得到是三件事
at('2026-10-19T02:00:00Z');
const toBytes = (value) => Uint8Array.from(atob(String(value).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(value).length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const DEV_A = 'device-aaaaaaaaaaaaaaaaaa';
const DEV_B = 'device-bbbbbbbbbbbbbbbbbbbb';
const DEV_C = 'device-cccccccccccccccccccc';
const DEV_D = 'device-dddddddddddddddddddd';
const DEV_E = 'device-eeeeeeeeeeeeeeeeeeee';
const DEV_F = 'device-ffffffffffffffffffff';
const EP_A = 'https://fcm.googleapis.com/wpush/v2/aaaa';
const EP_C = 'https://updates.push.services.mozilla.com/wpush/v2/cccc';
const EP_D = 'https://web.push.apple.com/dddd';
const EP_E = 'https://push.services.mozilla.com/wpush/v2/eeee';
const EP_F = 'https://notify.windows.com/wpush/v2/ffff';
const pushRow = (key) => tables.push_devices.find((row) => row.device_key === key);
const publicSetting = () => String(tables.settings.find((row) => row.key === 'push_vapid_public')?.value.v ?? '');

const pushMember = (await run('register', {
  method: 'POST', body: { name: '推播測試用', category: 'adult' }, ip: '8.8.8.1',
})).payload.memberId;
await confirm(pushMember, ADMIN);

r = await run('push/state', { method: 'POST', body: { deviceKey: DEV_A } });
check('沒有會員編號不能領推播金鑰', r.payload.error, 'member_required');
r = await run('push/state', { method: 'POST', body: { memberId: crypto.randomUUID(), deviceKey: DEV_A } });
check('名單上沒有的編號領不到金鑰', r.payload.error, 'member_not_found');
r = await run('push/state', { params: { memberId: pushMember } });
check('推播狀態是用送出的，不是取得', r.payload.error, 'method_not_allowed');
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: '短' } });
check('裝置編號不合就不收', r.payload.error, 'invalid_push_device');
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A } });
check('已確認的會友可以領推播金鑰', r.payload.ok, true);
check('這台裝置第一次問時還沒有記錄', r.payload.record, null);
const vapidPoint = toBytes(r.payload.applicationServerKey);
check('金鑰解開是 65 位元組', vapidPoint.length, 65);
check('是未壓縮的 P-256 公開點', vapidPoint[0], 4);
check('回應裡不出現推播私鑰', JSON.stringify(r.payload).includes('push_vapid_private'), false);
check('私鑰只存在設定表裡', tables.settings.some((row) => row.key === 'push_vapid_private' && String(row.value.v).length > 40), true);
const firstVapid = r.payload.applicationServerKey;
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_B } });
check('下一位會友拿到的是同一組金鑰', r.payload.applicationServerKey, firstVapid);
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A } });
check('同一台裝置再問也是同一組金鑰', r.payload.applicationServerKey, firstVapid);
check('金鑰只簽一次', tables.settings.filter((row) => row.key === 'push_vapid_public').length, 1);
r = await run('config');
check('公開設定不回傳任何推播金鑰', JSON.stringify(r.payload).includes('push_vapid'), false);
r = await run('admin/settings', { passcode: ADMIN, ip: '9.9.9.9' });
check('後台設定頁也讀不到推播私鑰', JSON.stringify(r.payload).includes('push_vapid_private'), false);

r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A, permission: 'maybe' } });
check('權限狀態不認識就不寫', r.payload.error, 'invalid_push_permission');
r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A, permission: 'granted' } });
check('手機說允許但拿不出推播位址，記錄不算完成', r.payload.record.subscribed, false);
check('這種情況仍然記下問過的時間', Boolean(r.payload.record.askedAt), true);
r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A, permission: 'denied', endpoint: EP_A } });
check('已拒絕的狀態下送來的位址也不收', r.payload.error, 'push_permission_not_granted');
for (const bad of [
  'http://fcm.googleapis.com/wpush/v2/aaaa',
  'https://fcm.googleapis.com/',
  'https://evil.test/wpush/v2/aaaa',
  'https://fcm.googleapis.com@evil.test/wpush/v2/aaaa',
  'https://fcm.googleapis.com:9443/wpush/v2/aaaa',
  'https://127.0.0.1/wpush/v2/aaaa',
  'https://fcm.googleapis.com/wpush/v2/aaaa?token=1',
  'https://fcm.googleapis.com/wpush/v2/aaaa#frag',
  'https://fcm.googleapis.com.evil.test/wpush/v2/aaaa',
  'https://fcm.googleapis.com/wpush/v2/aaaa'.slice(0, 30) + 'x'.repeat(2100),
]) {
  r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A, permission: 'granted', endpoint: bad } });
  check(`推播位址不對就不存：${bad.slice(0, 42)}`, r.payload.error, 'invalid_push_endpoint');
}

r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A, permission: 'granted', endpoint: EP_A } });
check('允許又拿到位址才算訂閱完成', r.payload.record.subscribed, true);
check('記錄以伺服器寫完的值回來', r.payload.record.permission, 'granted');
check('回應裡看不到推播位址本身', JSON.stringify(r.payload).includes('googleapis'), false);
check('資料庫那列存了位址', tables.push_devices.filter((row) => row.endpoint === EP_A).length, 1);
const askedA = r.payload.record.askedAt;
r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_B, permission: 'default', endpoint: null } });
check('選了暫不同意的那台不算訂閱', r.payload.record.subscribed, false);
const askedB = r.payload.record.askedAt;
check('每一台裝置各一列', tables.push_devices.filter((row) => row.member_id === pushMember).length, 2);
at('2026-10-19T05:00:00Z');
r = await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_B, permission: 'granted' } });
check('問過的時間不會被之後的同步改掉', r.payload.record.askedAt, askedB);
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A } });
check('重新打開 App 讀得到原本那台的訂閱', r.payload.record.subscribed, true);
check('讀回來的記錄跟寫進去的是同一時間', r.payload.record.askedAt, askedA);
await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_C, permission: 'granted', endpoint: EP_C } });
await run('push/sync', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_D, permission: 'granted', endpoint: EP_D } });

const ghostNotice = crypto.randomUUID();
r = await run('admin/push-devices', { passcode: WORKER2, ip: '9.9.9.9' });
check('制度還沒啟動時共用的同工密碼看得到推播清單', r.payload.ok, true);
r = await run('admin/push-send', { method: 'POST', passcode: WORKER2, body: { noticeId: ghostNotice }, ip: '9.9.9.9' });
check('還沒啟動時共用的同工密碼也投得出推播', r.payload.error !== 'grant_scope_required', true);
// 啟動之後這兩條（還有重設金鑰）都在任何能力之外，由後面「啟動之後的牆」那一段逐條點名。
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: {}, ip: '9.9.9.9' });
check('沒帶公告編號不會亂送', r.payload.error, 'invalid_content');
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: ghostNotice }, ip: '9.9.9.9' });
check('推播只跟著已經存在的公告', r.status, 404);

r = await run('admin/push-devices', { passcode: ADMIN, ip: '9.9.9.9' });
check('後台看得到金鑰已就緒', r.payload.keysReady, true);
check('已訂閱三台', r.payload.counts.subscribed, 3);
check('還沒決定一台', r.payload.counts.waiting, 1);
check('已拒絕零台', r.payload.counts.refused, 0);
check('裝置列有會友姓名', r.payload.devices.some((row) => row.name === '推播測試用'), true);
check('後台清單不列推播位址', ['googleapis', 'apple.com', 'mozilla', '"endpoint"'].some((text) => JSON.stringify(r.payload).includes(text)), false);

const draft = await run('admin/notice-save', {
  method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { title: '推播測試公告', body: '這一則只用來測試投遞。', kind: 'worker', published: false },
});
const pushNoticeId = draft.payload.id;
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9' });
check('還沒發布的公告推不出去', r.payload.error, 'notice_not_published');
await run('admin/notice-save', {
  method: 'POST', passcode: ADMIN, ip: '9.9.9.9',
  body: { id: pushNoticeId, title: '推播測試公告', body: '這一則只用來測試投遞。', kind: 'worker', published: true },
});

const pushCalls = [];
const pushTransport = async (endpoint, init) => {
  pushCalls.push({ endpoint, init });
  return { status: endpoint === EP_A ? 201 : endpoint === EP_C ? 410 : 500, body: null };
};
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9', pushFetch: pushTransport });
const pushTally = r.payload.push;
check('投遞數的是已訂閱的裝置', pushTally.total, 3);
check('成功一台', pushTally.sent, 1);
check('暫時失敗一台', pushTally.failed, 1);
check('訂閱已失效一台', pushTally.expired, 1);
check('這一輪沒有來不及送的', pushTally.skipped, 0);
check('三台各打一趟', pushCalls.length, 3);
check('打的就是訂閱自己的位址', new Set(pushCalls.map((call) => call.endpoint)).size, 3);
check('只打白名單上的位址', pushCalls.every((call) => [EP_A, EP_C, EP_D].includes(call.endpoint)), true);
check('每一趟是 POST 而且不帶內文', pushCalls.every((call) => call.init.method === 'POST' && call.init.body === null), true);
check('每一趟都帶 WebPush 斷言', pushCalls.every((call) => /^WebPush [\w-]+\.[\w-]+\.[\w-]+$/.test(call.init.headers.authorization)), true);
check('每一趟都把公開金鑰交給推播服務', pushCalls.every((call) => call.init.headers['crypto-key'] === `k=${toBase64Url(vapidPoint)}`), true);
check('帶 ttl，推播服務不會久留', pushCalls.every((call) => call.init.headers.ttl === '600'), true);
const verifyKey = await crypto.subtle.importKey('jwk', {
  kty: 'EC', crv: 'P-256', use: 'sig',
  x: toBase64Url(vapidPoint.slice(1, 33)), y: toBase64Url(vapidPoint.slice(33, 65)),
}, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const assertions = pushCalls.map((call) => {
  const [header, body, signature] = call.init.headers.authorization.slice('WebPush '.length).split('.');
  return {
    header: JSON.parse(new TextDecoder().decode(toBytes(header))),
    claims: JSON.parse(new TextDecoder().decode(toBytes(body))),
    signature: toBytes(signature),
    signed: new TextEncoder().encode(`${header}.${body}`),
    origin: new URL(call.endpoint).origin,
  };
});
check('斷言標明 ES256', assertions.every((item) => item.header.alg === 'ES256' && item.header.typ === 'JWT'), true);
check('aud 是正在被打的那家推播服務', assertions.every((item) => item.claims.aud === item.origin), true);
check('sub 是教會自己的網址', assertions.every((item) => item.claims.sub === 'https://site.test'), true);
check('斷言幾分鐘後就失效', assertions.every((item) => {
  const now = Math.floor(Date.now() / 1000);
  return item.claims.exp > now && item.claims.exp - now <= 300;
}), true);
const verified = await Promise.all(assertions.map((item) => crypto.subtle.verify(
  { name: 'ECDSA', hash: 'SHA-256' }, verifyKey, item.signature, item.signed,
)));
check('簽核用教會存著的公開金鑰驗得過', verified.every(Boolean), true);
check('送達那台記了結果', pushRow(DEV_A).last_result, 'sent');
check('送達那台記了時間', Boolean(pushRow(DEV_A).last_sent_at), true);
check('失效那台已退訂', pushRow(DEV_C).subscribed, false);
check('失效那台的位址清掉', pushRow(DEV_C).endpoint, null);
check('失效原因寫成 410', pushRow(DEV_C).last_result, 'expired_410');
check('暫時失敗那台還是訂閱著', pushRow(DEV_D).subscribed, true);
check('暫時失敗會記狀態碼', pushRow(DEV_D).last_result, 'failed_500');
r = await run('admin/push-devices', { passcode: ADMIN, ip: '9.9.9.9' });
check('後台看得到上一次投遞的公告', r.payload.lastBatch?.title, '推播測試公告');
check('後台看得到上一次投遞的數字', r.payload.lastBatch?.sent, 1);
check('投遞後已訂閱剩兩台', r.payload.counts.subscribed, 2);

pushCalls.length = 0;
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9', pushFetch: pushTransport });
check('已退訂的那台不再打', pushCalls.some((call) => call.endpoint === EP_C), false);
check('第二次只打還在的兩台', r.payload.push.total, 2);

const pendingPush = (await run('register', {
  method: 'POST', body: { name: '推播還在等待確認', category: 'adult' }, ip: '8.8.8.3',
})).payload.memberId;
await run('push/sync', { method: 'POST', body: { memberId: pendingPush, deviceKey: DEV_E, permission: 'granted', endpoint: EP_E } });
const offPush = (await run('register', {
  method: 'POST', body: { name: '推播已停用', category: 'adult' }, ip: '8.8.8.4',
})).payload.memberId;
await confirm(offPush, ADMIN);
await run('push/sync', { method: 'POST', body: { memberId: offPush, deviceKey: DEV_F, permission: 'granted', endpoint: EP_F } });
await run('admin/member-active', { method: 'POST', passcode: ADMIN, body: { memberId: offPush, active: false }, ip: '9.9.9.9' });
pushCalls.length = 0;
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9', pushFetch: pushTransport });
check('還在等同工確認的會友不被推播', pushCalls.some((call) => call.endpoint === EP_E), false);
check('已停用的會友不被推播', pushCalls.some((call) => call.endpoint === EP_F), false);
check('這一輪還是只打兩台', r.payload.push.total, 2);

const beforeRotate = publicSetting();
r = await run('admin/push-rotate', { method: 'POST', passcode: ADMIN, body: {}, ip: '9.9.9.9' });
check('管理密碼可以重設推播金鑰', r.payload.ok, true);
check('重設後公開金鑰換了一組', publicSetting() !== beforeRotate, true);
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A } });
check('重設後手機拿到的是新金鑰', r.payload.applicationServerKey, publicSetting());
check('金鑰重設不會自己宣稱訂閱失效', r.payload.record.subscribed, true);

// 只認新版（RFC 9749）寫法的推播服務：看到舊式就先擋，換成金鑰跟在 Authorization 裡就收。
const styleCalls = [];
const styleTransport = async (endpoint, init) => {
  styleCalls.push({ endpoint, init });
  return init.headers.authorization.startsWith('WebPush ') ? { status: 403, body: null } : { status: 201, body: null };
};
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9', pushFetch: styleTransport });
check('被擋下來會改用新版寫法補打一次', styleCalls.length, 4);
check('新版寫法每台一趟', styleCalls.filter((call) => call.init.headers.authorization.startsWith('vapid t=')).length, 2);
check('新版寫法也把金鑰帶齊', styleCalls.every((call) => call.init.headers.authorization.startsWith('WebPush ')
  || call.init.headers.authorization.includes(`k=${publicSetting()}`)), true);
check('換過寫法之後仍算送達', r.payload.push.sent, 2);

// 兩半被寫成不同組（同一時間兩組請求交叉寫入，或重設時只寫進一半）：以私鑰為準蓋回公開那欄。
const healedJwk = JSON.parse(String(tables.settings.find((row) => row.key === 'push_vapid_private')?.value.v ?? '{}'));
const healedPublic = toBase64Url(Uint8Array.from([4, ...toBytes(healedJwk.x), ...toBytes(healedJwk.y)]));
tables.settings.find((row) => row.key === 'push_vapid_public').value.v = `A${publicSetting().slice(1)}`;
r = await run('admin/push-devices', { passcode: ADMIN, ip: '9.9.9.9' });
check('對不上時後台看得出配對有問題', r.payload.keysPaired, false);
check('對不上時仍然算有金鑰', r.payload.keysReady, true);
r = await run('push/state', { method: 'POST', body: { memberId: pushMember, deviceKey: DEV_A } });
check('金鑰對不上時以私鑰為準自動修正', publicSetting(), healedPublic);
check('手機領到的也是修正後的金鑰', r.payload.applicationServerKey, healedPublic);
r = await run('admin/push-devices', { passcode: ADMIN, ip: '9.9.9.9' });
check('修正之後配對恢復正常', r.payload.keysPaired, true);

const healedCalls = [];
const healedTransport = async (endpoint, init) => {
  healedCalls.push({ endpoint, init });
  return { status: 201, body: null };
};
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, body: { noticeId: pushNoticeId }, ip: '9.9.9.9', pushFetch: healedTransport });
check('修正後投遞照樣全部送達', r.payload.push.sent, 2);
check('修正後帶出去的就是這組公開金鑰', healedCalls.every((call) => call.init.headers['crypto-key'] === `k=${healedPublic}`), true);
const healedKey = await crypto.subtle.importKey('jwk', {
  kty: 'EC', crv: 'P-256', use: 'sig',
  x: toBase64Url(toBytes(healedPublic).slice(1, 33)), y: toBase64Url(toBytes(healedPublic).slice(33, 65)),
}, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const healedVerified = [];
for (const call of healedCalls) {
  const [header, body, signature] = call.init.headers.authorization.slice('WebPush '.length).split('.');
  healedVerified.push(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, healedKey,
    toBytes(signature), new TextEncoder().encode(`${header}.${body}`)));
}
check('修正後的簽名用這組金鑰驗得過', healedVerified.every(Boolean), true);
check('回應裡不出現推播私鑰', JSON.stringify(r.payload).includes(healedJwk.d), false);

r = await run('member', { params: { memberId: pushMember } });
check('推播之後會友資料照樣讀得到', r.payload.ok, true);
r = await run('admin/week', { passcode: ADMIN, ip: '9.9.9.9', params: { date: '2026-10-18' } });
check('推播之後後台當天名單照樣讀得到', r.payload.ok, true);
r = await run('push/sync', { method: 'GET', params: { memberId: pushMember } });
check('同步記錄不允許取得', r.payload.error, 'method_not_allowed');

for (const id of [pushMember, pendingPush, offPush]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, body: { memberId: id }, ip: '9.9.9.9' });
  check('推播測試會友已清掉', r.payload.ok, true);
}
check('刪除會友也清掉他的推播記錄', tables.push_devices.length, 0);
r = await run('admin/notice-delete', { method: 'POST', passcode: ADMIN, body: { id: pushNoticeId }, ip: '9.9.9.9' });
check('推播測試公告已清掉', r.payload.ok, true);
check('沒有測試公告留下', tables.notices.length, 0);

// ---- 最高管理員制度：三級、名字綁定、再次驗證、操作紀錄 ----
// 這一段一定要排在最後：一旦指派了最高管理員，後台從這一刻起每一趟都要報名字。
// 前面六百多條寫的是「啟動前」的行為，它們順帶證明啟動前跟昨天一模一樣。
const SUPER = 'super-2026-code';
const SUPER2 = 'super-second-2026';
let ipSeed = 0;
const freshIp = () => `10.44.${Math.floor((ipSeed += 1) / 256)}.${ipSeed % 256}`;
const code = (res) => `${res.status},${res.payload.error ?? res.payload.ok}`;

at('2026-10-24T03:00:00Z');
const newMember = async (name) => {
  const created = await run('admin/register', {
    method: 'POST', passcode: ADMIN, ip: freshIp(), body: { name, category: 'adult' },
  });
  return created.payload.member.id;
};
const superId = await newMember('陳治平');
const managerId = await newMember('林偉德');
const checkerId = await newMember('蘇美玲');
const plainId = await newMember('周志豪');

r = await run('admin/settings', { passcode: ADMIN, ip: freshIp() });
check('啟動前設定頁還沒有最高管理員名字', r.payload.superName, null);
check('啟動前也沒有最高管理員密碼', r.payload.superConfigured, false);
r = await run('admin/session', { passcode: ADMIN, ip: freshIp() });
check('啟動前同工密碼照舊直接用', `${r.payload.tier},${r.payload.claimed}`, 'staff,false');
r = await run('admin/roles', { passcode: ADMIN, ip: freshIp() });
check('還沒指派時連管理密碼都碰不到人員與權限', code(r), '403,super_role_required');

r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, ip: freshIp(), body: { memberId: superId, passcode: 'abc' } });
check('最高管理員密碼也要夠長', code(r), '400,invalid_passcode');
r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, ip: freshIp(), body: { memberId: superId, passcode: ADMIN } });
check('最高管理員密碼不能跟管理密碼同字', code(r), '400,same_as_shared');
r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, ip: freshIp(), body: { memberId: superId, passcode: SUPER } });
check('指派最高管理員成功', r.payload.ok, true);
r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, identity: '陳治平', ip: freshIp(), body: { memberId: managerId, passcode: 'another-2026' } });
// 指派過之後，共用的同工密碼這一級就碰不到「再指派一位最高管理員」了：這一條不在任何能力裡。
// 所以要比對「這一組密碼不能跟那一組同字」，得用最高管理員自己的密碼進場。
check('啟動後共用的同工密碼連要指派第二位都到不了', code(r), '403,grant_scope_required');
r = await run('admin/super-bootstrap', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: managerId, passcode: 'another-2026' } });
check('指派過就不能再指派第二位', code(r), '403,super_already_configured');

r = await run('admin/session', { passcode: ADMIN, ip: freshIp() });
check('啟動後沒報名字進不來', code(r), '403,identity_required');
r = await run('admin/session', { passcode: ADMIN, identity: '查無此人', ip: freshIp() });
check('名單外的名字不算身分', code(r), '403,identity_not_found');
r = await run('admin/session', { passcode: ADMIN, identity: '周志豪', ip: freshIp() });
check('沒擔任何職務的會友進不了後台', code(r), '403,role_unassigned');
r = await run('admin/session', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
check('最高管理員密碼配自己的名字才是最上一級', `${r.payload.tier},${r.payload.role}`, 'super,super');
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('用共用的同工密碼即使名字是最高管理員也只到同工那一級', r.payload.tier, 'staff');
r = await run('admin/roles', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('所以同工密碼賦予不了最高管理員權限', code(r), '403,super_role_required');

r = await run('admin/role-grant', { method: 'POST', passcode: ADMIN, identity: '陳治平', ip: freshIp(), body: { memberId: managerId, role: 'manager' } });
check('同工密碼這一級不能任命角色', code(r), '403,super_role_required');
// 2026-11-27 他點名要的事：任命與勾權限不再要求重打密碼，只有密码、最高管理員加退、刪帳號才要。
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), noConfirm: true, body: { memberId: managerId, role: 'manager' } });
check('任命這一項不再要求再打一次密碼', r.payload.ok, true);
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: managerId, role: 'manager' } });
check('最高管理員任命同工', r.payload.ok, true);
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: checkerId, role: 'checker' } });
check('最高管理員任命打卡同工', r.payload.ok, true);
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: plainId, role: 'super' } });
check('任命不能直接把最高管理員送出去', code(r), '403,super_use_add');
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: plainId, role: 'admin' } });
check('角色只能用這三種', code(r), '400,invalid_role');

r = await run('admin/session', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('同工密碼加同工的名字', `${r.payload.tier},${r.payload.role}`, 'staff,manager');
r = await run('admin/roles', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('同工看不到人員與權限頁', code(r), '403,super_role_required');
r = await run('admin/super-password', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { passcode: 'try-2026-code' } });
check('同工改不了最高管理員密碼', code(r), '403,super_role_required');
r = await run('admin/super-transfer', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: managerId } });
check('同工也不能把自己升級', code(r), '403,super_role_required');
r = await run('admin/session', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('同工密碼加打卡同工的名字是最下一級', `${r.payload.tier},${r.payload.role}`, 'staff,checker');
r = await run('admin/week', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('打卡同工看得到當天名單', r.payload.ok, true);
r = await run('admin/members', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('打卡同工碰不到會友名單', code(r), '403,grant_scope_required');
r = await run('admin/session', { passcode: WORKER2, identity: '林偉德', ip: freshIp() });
check('同工密碼加同工的名字就是同工這一級', r.payload.tier, 'staff');
r = await run('admin/session', { passcode: ADMIN, identity: '蘇美玲', ip: freshIp() });
check('同一組密碼配打卡同工的名字仍只做打卡', r.payload.tier, 'staff');
r = await run('admin/members', { passcode: ADMIN, identity: '蘇美玲', ip: freshIp() });
check('沒勾名單這一項就列不出會友名單', code(r), '403,grant_scope_required');

r = await run('admin/member-active', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: checkerId, active: false } });
check('同工連停帳號這一步都到不了（帳號異動不在任何能力裡）', code(r), '403,grant_scope_required');
r = await run('admin/member-active', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: superId, active: false } });
check('連最高管理員自己都停不了自己', code(r), '403,super_protected');
r = await run('admin/member-active', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: checkerId, active: false } });
check('最高管理員停得了同工帳號', r.payload.ok, true);
r = await run('admin/session', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('停用的帳號連登入都擋', code(r), '403,member_deactivated');
r = await run('admin/member-active', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: checkerId, active: true } });
check('最高管理員也救得回來', r.payload.ok, true);
r = await run('admin/member-delete', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: checkerId } });
check('同工也刪不掉任何人（刪帳號不在任何能力裡，先撞这道牆）', code(r), '403,grant_scope_required');
// 「肩負職務的帳號要由最高管理員停用／刪除」那一條仍留在 route 裡，作為第二道牆：
// 同工現在先被能力那一道擋掉，真的會走到那一條的是制度啟動之前、
// 還沒指派最高管理員的那段時間。

// ---- 啟動之後的牆：每一條 admin route 都點名一次 ----
// 這一段跑在「已經有最高管理員、林偉德是同工（沒被特別勾過）」的時間點。
// 預期直接從 handler 導出的 SUPER_ONLY_ACTIONS 與 CAPABILITIES 算出來：
// 日後新增一條 admin route 卻沒想清楚給不給同工，這裡就會把它列出來擋在門外。
const ADMIN_ACTIONS = [
  'admin/session', 'admin/week', 'admin/month', 'admin/rate', 'admin/rate.csv', 'admin/members', 'admin/roles',
  'admin/role-grant', 'admin/role-revoke', 'admin/perms-save', 'admin/super-bootstrap', 'admin/super-transfer',
  'admin/super-add', 'admin/super-remove',
  'admin/super-password', 'admin/logs', 'admin/activity', 'admin/register', 'admin/member-category',
  // 2026-11-25 性別與受洗後台改的這一條，跟「改身份」同一排（同工用不到）。
  'admin/member-profile',
  'admin/member-active', 'admin/member-approve', 'admin/member-delete', 'admin/checkin',
  // 2026-11-13 會友密碼那一排：名單與代設給同工這一級，開那顆關只有最高管理員。
  'admin/member-pass', 'admin/member-pass-show', 'admin/member-pass-set', 'admin/pass-window',
  'admin/settings', 'admin/slides', 'admin/notices', 'admin/events', 'admin/push-devices',
  'admin/push-send', 'admin/push-rotate', 'admin/worker-passcode',
  'admin/prayers', 'admin/prayer-publish', 'admin/prayer-edit', 'admin/prayer-add',
  'admin/prayer-delete', 'admin/vote-create', 'admin/votes', 'admin/vote-close',
  'admin/vote-delete', 'admin/vote-hold', 'admin/vote-update', 'admin/vote-release', 'admin/vote-export.csv',
  'admin/export.csv', 'admin/slide-upload', 'admin/slide-edit',
  'admin/slide-sort', 'admin/slide-delete', 'admin/notice-save', 'admin/notice-delete',
  'admin/event-save', 'admin/event-delete',
  'admin/plans', 'admin/plan-preview', 'admin/plan-save', 'admin/plan-status',
  'admin/plan-member', 'admin/plan-progress', 'admin/plan-day', 'admin/plan-history',
  'admin/plan-remind',
];
const staffDefaultRoutes = routesFor(DEFAULT_CAPS.manager);
const wallOf = (res) => (res.payload.error === 'super_role_required' ? '最高限定'
  : res.payload.error === 'grant_scope_required' ? '這一級用不到' : '用得到');

for (const action of ADMIN_ACTIONS) {
  const want = SUPER_ONLY_ACTIONS.has(action) ? '最高限定'
    : staffDefaultRoutes.has(action) ? '用得到' : '這一級用不到';
  r = await run(action, { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
  check(`同工：${action} 應該「${want}」`, wallOf(r), want);
  r = await run(action, { passcode: SUPER, identity: '陳治平', ip: freshIp() });
  check(`最高管理員：${action} 不會被能力那道牆擋`, wallOf(r) !== '這一級用不到', true);
}

// 沒勾過的這一級只有名單那幾條；要別的功能得由最高管理員當場勾給他。
r = await run('admin/members', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('同工預設看得到的就是會友名單', r.payload.ok, true);
r = await run('admin/week', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('沒勾打卡，同工連當天名單都進不去', code(r), '403,grant_scope_required');

// 要別的功能得由最高管理員當場勾給他：這一排就是「客製化分配」做得到的事。
r = await run('admin/perms-save', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(),
  body: { memberId: managerId, caps: ['members', 'checkin', 'notices', 'push', 'votes'], role2: '' } });
check('最高管理員為一位同工勾好五項', r.payload.ok, true);
r = await run('admin/notice-save', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(),
  body: { title: '同工發的公告', body: '這一則要發得出去。', kind: 'worker' } });
check('勾過消息的同工發得了通知', r.payload.ok, true);
const managerNotice = r.payload.id;
r = await run('admin/push-send', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { noticeId: managerNotice } });
check('勾過推播的同工按得了「推播這則」', r.payload.error !== 'grant_scope_required', true);
// 這一段的時間已被推到 10-24，所以投票視窗要往後開，不能沿用前面那組 VOTE_WINDOW。
r = await run('admin/vote-create', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(),
  body: { title: '同工辦的投票', options: ['好', '不好'], opensAt: '2026-10-24 13:00', closesAt: '2026-10-24 20:00' } });
check('勾過投票的同工辦得了投票', r.payload.ok, true);
const managerVote = r.payload.vote.id;
r = await run('admin/vote-close', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { id: managerVote } });
check('同工關得了自己開的票', r.payload.ok, true);
r = await run('admin/vote-export.csv', { passcode: ADMIN, identity: '林偉德', ip: freshIp(), params: { id: managerVote } });
check('同工下載得了投票結果', [r.status, (r.payload ?? '').startsWith('"姓名"')].join(','), '200,true');
r = await run('admin/vote-delete', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { id: managerVote } });
check('同工刪得掉投票', r.payload.ok, true);
r = await run('admin/notice-delete', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { id: managerNotice } });
check('同工收回自己發的公告', r.payload.ok, true);

// 勾過的五項以外，這一級仍然一條都碰不到（教會設定與讀經計畫那幾條根本不在目錄裡）。
r = await run('admin/settings', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(),
  body: { churchName: '基督教葡萄園福音教會', sundayOpen: '09:30', sundayClose: '12:00', fridayOpen: '19:30', fridayClose: '22:00', latitude: 25.0330, longitude: 121.5650, radius: 150 } });
check('同工改不了教會設定', code(r), '403,grant_scope_required');
r = await run('admin/prayer-add', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { title: '不該成功', body: '這一級沒勾到代禱' } });
check('沒勾代禱就碰不到代禱事項', code(r), '403,grant_scope_required');
r = await run('admin/event-save', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(),
  body: { title: '不該成功的活動', startsAt: '2026-11-01 10:00', endsAt: '2026-11-01 12:00' } });
check('沒勾活動就加不了活動', code(r), '403,grant_scope_required');
r = await run('admin/slide-sort', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { ids: [] } });
check('沒勾輪播就動不了首頁輪播', code(r), '403,grant_scope_required');
r = await run('admin/month', { passcode: ADMIN, identity: '林偉德', ip: freshIp(), params: { month: '2026-10' } });
check('沒勾統計就讀不到月度統計', code(r), '403,grant_scope_required');
r = await run('admin/export.csv', { passcode: ADMIN, identity: '林偉德', ip: freshIp(), params: { from: '2026-10-01', to: '2026-10-31' } });
check('沒勾匯出就匯不出 CSV', code(r), '403,grant_scope_required');
r = await run('admin/push-devices', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('勾了推播也看不到推播裝置清單', code(r), '403,grant_scope_required');
r = await run('admin/register', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { name: '不該被建出來的人', category: 'adult' } });
check('同工幫不了人註冊', code(r), '403,grant_scope_required');
r = await run('admin/member-approve', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: plainId } });
check('沒勾確認這一項就確認不了新會友', code(r), '403,grant_scope_required');
r = await run('admin/member-category', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: plainId, category: 'adult' } });
check('同工改不了會友身份', code(r), '403,grant_scope_required');
r = await run('admin/worker-passcode', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { passcode: 'try-2026-code' } });
check('同工改不了同工密碼', code(r), '403,grant_scope_required');
r = await run('admin/push-rotate', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: {} });
check('同工重設不了推播金鑰', code(r), '403,grant_scope_required');
r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: plainId, passcode: 'nope-2026-code' } });
check('同工也指派不出第二位最高管理員', code(r), '403,grant_scope_required');

r = await run('admin/members', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('上面那一整排擋掉之後，名單這一頁還是照讀得到', r.payload.ok, true);
r = await run('admin/notices', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('最新消息這一頁照讀得到', r.payload.ok, true);
r = await run('admin/votes', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('投票這一頁照讀得到', r.payload.ok, true);
r = await run('admin/week', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('聚會出席這一頁照讀得到', r.payload.ok, true);

// ---- 人員動態：非最高管理員的日常動作要留底，而且只進這一頁 ----
// 站在「林偉德是勾過五項的同工、蘇美玲是打卡同工、陳治平是最高管理員，今天＝2026-10-24」這個時間點，
// 上面那一段剛好讓他把消息與投票各做了一遍（發消息、推播、辦票、關票、刪票、收回）。
r = await run('admin/activity', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
check('最高管理員看得到人員動態這一頁', r.payload.ok, true);
const acts = r.payload.items ?? [];
check('發一則消息留一行', acts.some((x) => x.action === 'notice_created' && x.actor_name === '林偉德'), true);
check('推播這則留一行，對象寫的是那一則標題',
  acts.some((x) => x.action === 'push_sent' && x.target_name === '同工發的公告'), true);
check('辦票、關票、刪票各留一行', ['vote_created', 'vote_closed', 'vote_deleted']
  .every((one) => acts.some((x) => x.action === one && x.target_name === '同工辦的投票')), true);
check('下載投票結果也留一行「匯出檔案」',
  acts.some((x) => x.action === 'data_exported' && x.actor_name === '林偉德'
    && x.target_name === '投票結果表：同工辦的投票' && x.detail === '已投 0 人'), true);
check('收回一則消息留一行', acts.some((x) => x.action === 'notice_deleted'), true);
check('這一頁不會出現最高管理員自己的動作', acts.some((x) => x.actor_role === 'super'), false);
check('這一頁也不會混進權限與密碼那一類異動', acts.some((x) => !ACTIVITY_ACTIONS.has(x.action)), false);
check('人員動態新的排前面', acts.every((x, i) => i === 0 || acts[i - 1].created_at >= x.created_at), true);

// 同工補打卡要留底；最高管理員本人補的不留（這一頁要看的是別人）。
// 補打卡得挑一個「已經開過、而且本人那時已在名單上」的聚會，所以時鐘先推到週一。
at('2026-10-26T03:00:00Z');
r = await run('admin/checkin', { method: 'POST', passcode: WORKER2, identity: '蘇美玲', ip: freshIp(), body: { memberId: plainId } });
check('打卡同工補得了打卡', r.payload.ok, true);
r = await run('admin/checkin', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: managerId } });
check('最高管理員本人一樣補得了打卡', r.payload.ok, true);
r = await run('admin/activity', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
const acted = r.payload.items ?? [];
check('同工補打卡留一行，寫誰、哪一場',
  `${acted[0].action},${acted[0].actor_role},${acted[0].target_name},${acted[0].detail}`,
  'checkin_marked,checker,周志豪,2026-10-25');
check('最高管理員自己補的那一筆不進這一頁', acted.filter((x) => x.action === 'checkin_marked').length, 1);
r = await run('admin/logs', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
const logRows = r.payload.items ?? [];
check('操作紀錄不再被日常動作淹掉', logRows.some((x) => ACTIVITY_ACTIONS.has(x.action)), false);
check('操作紀錄還是看得到任命與指派那幾筆',
  logRows.some((x) => x.action === 'role_grant') && logRows.some((x) => x.action === 'super_bootstrap'), true);
at('2026-10-24T03:00:00Z');

// ---- 各人能做什麼：由最高管理員一對一指定（使用者 2026-11-01 要求的制度）----
// 這一整段站在上面那個時間點跑，時鐘不動（下面的讀經計畫接著要用 2026-10-24）。
// 「誰被勾了哪幾項、有沒有第二個身分」存在 settings 的 perm_grants 那一筆，資料庫結構沒動。
// 段落結束時把每一筆指定都收回、臨時改過的主職務也改回來，
// 後面那幾段（讀經計畫、再次驗證、換密碼、撤銷角色）才仍舊照「這一級的預設」走。
const ALL_CAPS = ['checkin', 'members', 'approve', 'notices', 'push', 'votes',
  'events', 'prayers', 'slides', 'stats', 'export'];
const ZERO_ID = '00000000-0000-4000-8000-000000000000';
const assign = (memberId, caps, role2 = '') => run('admin/perms-save', {
  method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId, caps, role2 } });
const asManager = (action, options = {}) => run(action, { passcode: ADMIN, identity: '林偉德', ip: freshIp(), ...options });
const asChecker = (action, options = {}) => run(action, { passcode: WORKER2, identity: '蘇美玲', ip: freshIp(), ...options });
const asPlain = (action, passcode, options = {}) => run(action, { passcode, identity: '周志豪', ip: freshIp(), ...options });
const reached = (res) => res.payload.error ?? 'ok';
const rowOf = async (name) => {
  const rows = (await run('admin/roles', { passcode: SUPER, identity: '陳治平', ip: freshIp() })).payload.members ?? [];
  return rows.find((m) => m.name === name) ?? {};
};
// 指定記錄就是 settings 裡的一列（值直接是物件，跟其他設定同一種存法），這一題要看它落庫的樣子。
const grantStore = () => ({ ...tables.settings.find((x) => x.key === 'perm_grants').value.v });

// 誰能替別人指定：只有最高管理員本人。2026-11-27 起這一條不再要求重打密碼。
r = await assign(superId, ['members']);
check('最高管理員自己不用勾，也不會被這樣縮權', code(r), '403,super_no_grant');
r = await assign(managerId, ['members']);
check('替別人勾一項不用當場再打一次密碼', r.payload.ok, true);
r = await asManager('admin/perms-save', { method: 'POST', body: { memberId: checkerId, caps: ['members'] } });
check('同工指定不了別人的權限', code(r), '403,super_role_required');
r = await asChecker('admin/perms-save', { method: 'POST', body: { memberId: plainId, caps: ['members'] } });
check('打卡同工也指定不了別人的權限', code(r), '403,super_role_required');

// 表單驗證：能力只能是目錄裡那幾項，第二個身分只有打卡同工這一種。
r = await assign(managerId, '看名單');
check('能力欄位不是清單的一律不收', code(r), '400,invalid_caps');
r = await assign(managerId, ALL_CAPS.concat(['超出目錄的一項']));
check('一次勾得比目錄還多不收', code(r), '400,invalid_caps');
r = await assign(managerId, ['members', '查無此項']);
check('目錄裡沒有的項目自動丟掉，只留勾對的', r.payload.member.caps.join(','), 'members');
r = await assign(managerId, ['members'], 'super');
check('第二個身分不能是最高管理員', code(r), '400,invalid_role2');
r = await assign(managerId, ['members'], 'manager');
check('第二個身分只認打卡同工', code(r), '400,invalid_role2');

// 勾選是「取代」這一級的預設，不是疊加：只勾兩項的同工連聚會出席那頁都進不去。
r = await assign(managerId, ['members', 'notices']);
check('最高管理員為一位同工勾好兩項', r.payload.ok, true);
r = await asManager('admin/members');
check('勾過的項目用得到', reached(r), 'ok');
r = await asManager('admin/week');
check('沒勾的項目連打卡那一頁都進不去（勾選取代預設）', code(r), '403,grant_scope_required');
r = await asManager('admin/session');
check('頁面問自己是誰時，拿到的是伺服器算出來的那幾項',
  `${r.payload.granted},${(r.payload.caps ?? []).join(',')}`, 'true,members,notices');
r = await asManager('admin/push-send', { method: 'POST', body: { noticeId: ZERO_ID } });
check('推播要另外勾才有', code(r), '403,grant_scope_required');
r = await assign(managerId, ['members', 'notices', 'push']);
check('另外把推播勾給他', r.payload.ok, true);
r = await asManager('admin/push-send', { method: 'POST', body: { noticeId: ZERO_ID } });
check('勾了推播才走到推播那條 route', r.payload.error === 'grant_scope_required', false);
const shownManager = await rowOf('林偉德');
check('「人員與權限」那張表顯示他被勾了哪幾項', shownManager.caps.join(','), 'members,notices,push');
check('沒有第二個身分時那一欄留空', shownManager.role2, '');
const savedGrants = grantStore();
check('指定記錄存在 settings 的 perm_grants 那一筆（資料庫結構沒動）',
  `${savedGrants[managerId].caps.join(',')},${savedGrants[managerId].role2}`, 'members,notices,push,');
r = await run('admin/settings', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
check('perm_grants 不出口：設定頁的回應裡找不到這一筆', JSON.stringify(r.payload).includes('perm_grants'), false);

// 目錄裡的項目全勾給他，也升不了級：目錄外的幾項仍然只有最高管理員本人碰得到。
r = await assign(managerId, ALL_CAPS);
check('把目錄裡的十一項全勾給他', r.payload.ok, true);
for (const [action, label] of [['admin/roles', '人員與權限'], ['admin/logs', '操作紀錄'],
  ['admin/activity', '人員動態'], ['admin/role-grant', '任命主職務']]) {
  r = await asManager(action);
  check(`全勾也碰不到${label}（那一項不在目錄裡）`, code(r), '403,super_role_required');
}
r = await asManager('admin/perms-save', { method: 'POST', body: { memberId: checkerId, caps: ['checkin'] } });
check('全勾也換不到「替別人指定」這件事', code(r), '403,super_role_required');
r = await asManager('admin/settings');
check('全勾也碰不到教會設定', code(r), '403,grant_scope_required');
r = await asManager('admin/plans');
check('全勾也碰不到讀經計畫', code(r), '403,grant_scope_required');

// 一項都不勾＝改回這一級的預設，不會把人鎖在「進得去卻看不到任何一頁」。
r = await assign(managerId, [], '');
check('一項都不勾＝收回指定', r.payload.ok, true);
r = await asManager('admin/week');
check('收回之後又回到這一級的預設（只看名單，打卡那頁進不去）', code(r), '403,grant_scope_required');
r = await asManager('admin/members');
check('收回之後名單這一頁照用得到', reached(r), 'ok');
r = await asManager('admin/settings', { method: 'POST', body: { churchName: '基督教葡萄園福音教會' } });
check('收回之後仍是能力那一道牆', code(r), '403,grant_scope_required');
check('收回之後名單上顯示「照預設」', (await rowOf('林偉德')).caps, null);
check('資料庫裡那一筆也把他移除',
  grantStore()[managerId] === undefined, true);

// 第二個身分：周志豪這個時候還沒有任何後台職務。
r = await asPlain('admin/session', WORKER2);
check('還沒有任何職務的人連打卡那一級都進不來', code(r), '403,role_unassigned');
r = await assign(plainId, [], 'checker');
check('只給他第二個身分：打卡同工', r.payload.ok, true);
check('只有第二個身分時不會變出一張能力清單', (r.payload.member.caps ?? []).length, 0);
r = await asPlain('admin/session', WORKER2);
check('有了第二個身分，用同工密碼進得來', r.payload.tier, 'staff');
check('頁面拿得到他的第二個身分', `${r.payload.role},${r.payload.role2}`, 'checker,checker');
check('能力照同工這一級的預設', `${r.payload.granted},${r.payload.caps}`, 'false,checkin');
r = await asPlain('admin/week', WORKER2);
check('第二個身分照預設只有聚會出席這一頁', reached(r), 'ok');
r = await asPlain('admin/members', WORKER2);
check('第二個身分不會自己多開放別的頁面', code(r), '403,grant_scope_required');
r = await asPlain('admin/session', ADMIN);
check('多一個身分不會把任何人抬高：同工密碼進來還是同工這一級', r.payload.tier, 'staff');
r = await asPlain('admin/session', SUPER);
check('只有第二個身分的人打最高管理員密碼＝直接說錯，不放進來', code(r), '403,super_role_mismatch');

// 2026-11-26 他點名要的那一刀：這組密碼只給擔任這個職務的名字用。
// 以前是「密碼與身分取較低層」，同工誤打最高管理員密碼會以較低身分進來，
// 畫面上看不出不對；他要的是當場講錯，別讓人以為自己已經是最上層。
const LOCK_IP = '10.44.250.9';
r = await run('admin/session', { passcode: SUPER, identity: '林偉德', ip: LOCK_IP });
check('同工的名字打最高管理員密碼＝擋下來並說原因', code(r), '403,super_role_mismatch');
r = await run('admin/session', { passcode: SUPER, identity: '蘇美玲', ip: LOCK_IP });
check('打卡同工的名字打最高管理員密碼也一樣擋', code(r), '403,super_role_mismatch');
r = await asPlain('admin/session', SUPER);
check('只有第二個身分的人打這組密碼也一樣擋', code(r), '403,super_role_mismatch');
r = await run('admin/week', { passcode: SUPER, identity: '林偉德', ip: LOCK_IP });
check('這一擋連聚會出席都到不了（不是只擋登入那一步）', code(r), '403,super_role_mismatch');
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '林偉德', ip: freshIp(), body: { memberId: checkerId, role: 'checker' } });
check('這一擋也管到寫入：不對的人動不了權限頁', code(r), '403,super_role_mismatch');
// 猜密碼那一條鎖計的是 admin_denied；這一類是密碼對、名字不對，走 staff_refused，
// 所以同一臺手機手滑幾次都不會把自己鎖在後台外面。
for (let i = 0; i < 6; i += 1) r = await run('admin/session', { passcode: SUPER, identity: '林偉德', ip: LOCK_IP });
check('同一臺手機連按六次還是同一句話，不會被鎖到打不進去', code(r), '403,super_role_mismatch');
r = await run('admin/session', { passcode: ADMIN, identity: '林偉德', ip: LOCK_IP });
check('換回共用的同工密碼馬上就進得來', r.payload.tier, 'staff');
r = await run('admin/session', { passcode: SUPER, identity: '陳治平', ip: LOCK_IP });
check('這一刀只砍不對的人：掛這個職務的人同一趟照進', r.payload.tier, 'super');
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('最高管理員用共用的同工密碼只到同工這一級（取較低層那條沒動）', `${r.payload.tier},${r.payload.role}`, 'staff,super');
r = await run('admin/week', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('可是這一級沒勾打卡，連他都進不去聚會出席', code(r), '403,grant_scope_required');
r = await run('admin/members', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('他看到的還是同工預設那一頁：會友名單', r.payload.ok, true);

// 主是同工、第二個身分是打卡同工：同一個人拿兩組密碼看到的頁面不一樣。
r = await assign(managerId, ['members', 'notices'], 'checker');
check('同工也可以有第二個身分：打卡同工', r.payload.ok, true);
r = await asManager('admin/session');
check('用同工密碼進來是同工這一級，第二個身分一起帶出來', `${r.payload.tier},${r.payload.role2}`, 'staff,checker');
r = await asManager('admin/week');
check('掛了打卡的第二身分，沒勾打卡這一項就進不去', code(r), '403,grant_scope_required');

// 沒被特別勾過的人只有這一級的預設：打卡同工就是「聚會出席」那一頁。
r = await asChecker('admin/members');
check('打卡同工沒被勾名單就進不去會友名單', code(r), '403,grant_scope_required');
r = await assign(checkerId, ['checkin', 'members'], 'checker');
check('第二個身分不能跟主職務一樣', code(r), '403,role2_same');
r = await assign(checkerId, ['checkin', 'members']);
check('最高管理員為打卡同工多勾一項名單', r.payload.ok, true);
r = await asChecker('admin/members');
check('勾過之後她在會友名單這一頁用得到', reached(r), 'ok');
r = await asChecker('admin/notice-save', { method: 'POST', body: { title: '不該成功', body: '這一項沒勾給她' } });
check('沒勾的消息那一項，她照樣碰不到', code(r), '403,grant_scope_required');
r = await run('admin/logs', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
const grantLog = (r.payload.items ?? []).find((x) => x.action === 'perms_grant' && x.target_name === '蘇美玲') ?? {};
check('每一次指定都在操作紀錄留一筆', `${grantLog.actor_name},${grantLog.actor_role}`, '陳治平,super');
check('紀錄寫得清楚：給誰、勾了哪幾項',
  `${grantLog.target_name},${grantLog.detail}`, '蘇美玲,能做：聚會出席與補打卡、看會友名單');

// 主職務改成跟第二個身分一樣時，那一欄自動清掉（兩個一樣的身分在畫面上講不通）。
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(),
  body: { memberId: managerId, role: 'checker' } });
check('把他設成打卡同工（原本第二個身分就是這個）', r.payload.ok, true);
const alsoChecker = await rowOf('林偉德');
check('兩個一樣的身分自動只留一個', `${alsoChecker.role},${alsoChecker.role2}`, 'checker,');
check('收回第二個身分時，勾過的能力清單維持不動', alsoChecker.caps.join(','), 'members,notices');
r = await run('admin/role-grant', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(),
  body: { memberId: managerId, role: 'manager' } });
check('把主職務改回同工（恢復這段開始時的狀態）', r.payload.ok, true);

// 這一級原本只能打卡：統計與匯出是「四件以外」，最高管理員勾了他才有。
r = await assign(checkerId, ['checkin', 'members', 'stats', 'export']);
check('允許這位同工看統計與匯出', r.payload.ok, true);
r = await asChecker('admin/month', { params: { month: '2026-10' } });
check('被勾到的月度統計他用得到', reached(r), 'ok');
r = await asChecker('admin/rate', { params: { period: '2026-10' } });
check('被勾到的打卡率也用得到', reached(r), 'ok');
r = await asChecker('admin/export.csv', { params: { from: '2026-10-01', to: '2026-10-31' } });
check('允許匯出後，他拿到的是真的出席名單', String(r.payload).includes('姓名'), true);
r = await asChecker('admin/notices');
check('沒勾的消息那一頁他照樣進不去', code(r), '403,grant_scope_required');

// 被特別開放的消息項目，日常動作照樣進「人員動態」那一頁。
r = await assign(plainId, ['checkin', 'notices'], 'checker');
check('允許一位只有同工身分的會友發消息', r.payload.ok, true);
r = await run('admin/notice-save', { method: 'POST', passcode: WORKER2, identity: '周志豪', ip: freshIp(),
  body: { title: '同工被開放發的消息', body: '這一則要進人員動態。' } });
check('被另外開放消息項目的同工發得出去', r.payload.ok, true);
const grantedNotice = r.payload.id;
r = await run('admin/activity', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
const acted2 = r.payload.items ?? [];
const noticeAct = acted2.find((x) => x.action === 'notice_created' && x.actor_name === '周志豪') ?? {};
check('被特別開放的動作也進「人員動態」',
  `${noticeAct.actor_role},${noticeAct.target_name}`, 'checker,同工被開放發的消息');
r = await run('admin/logs', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
check('這一則消息不會淹掉「操作紀錄」那一頁',
  (r.payload.items ?? []).some((x) => x.action === 'notice_created'), false);

// 收尾：把這一整段留下的指定全部收回，測試用的公告也收回。
r = await run('admin/notice-delete', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { id: grantedNotice } });
check('把測試用的那則消息收回', r.payload.ok, true);
for (const id of [managerId, checkerId, plainId]) {
  r = await assign(id, [], '');
  check(`收回 ${id} 的指定`, r.payload.ok, true);
}
const leftover = grantStore();
check('指定記錄清空，一個殘留的都沒有', Object.keys(leftover).length, 0);
r = await asManager('admin/members');
check('收回後同工又照這一級的預設（只有名單）', reached(r), 'ok');
r = await asChecker('admin/members');
check('收回後打卡同工又只剩打卡', code(r), '403,grant_scope_required');
r = await asPlain('admin/session', WORKER2);
check('收回第二個身分後周志豪又進不來（回到這段開始時的狀態）', code(r), '403,role_unassigned');

// ---- 每日讀經計畫：排程、朗讀驗證、會友與同工兩邊的界線 ----
// 這一整段站在「最高管理員已指派、今天的台北日期是 2026-10-24」這個時間點上跑，
// 結束時把時鐘歸回原位，後面那幾段（再次驗證、換密碼、移交）才不會被日期牽動。
const asSuper = (action, options = {}) => run(action, { passcode: SUPER, identity: '陳治平', ip: freshIp(), ...options });
const passTime = (ms) => { fixed += ms; };
const PLAN1 = {
  name: '每日讀經測試計畫', startDate: '2026-10-24', endDate: '2026-11-02',
  startBook: '3JN', startChapter: 1, chaptersPerDay: 2, audience: 'all', reminderTime: '07:30',
};
// 從 3JN1 起每讀 2 章：約翰參書只有 1 章、猶大書只有 1 章，所以第一天就跨了兩卷，
// 第二天自動接到啟示錄第 1、2 章——這一組章節正好把「跨卷接續」攤在測試裡。
const dayOf = async (memberId, planIdArg, date) =>
  (await run('plan-today', { params: { memberId, planId: planIdArg, date } })).payload;
const tell = (list) => list.map((item) => `${item.name}${item.chapter}`).join('、');
const doneRowsOf = (memberId) => tables.plan_days.filter((row) => row.member_id === memberId);
// 逐節回報，就像播放器一節一節讀過去；中途停下就用 stopAt，跳節由測試自己製造。
const playVerses = async (memberId, planIdArg, date, ch, from, to, { rate = 1 } = {}) => {
  let last = null;
  for (let v = from; v <= to; v += 1) {
    last = await run('plan-listen', {
      method: 'POST',
      body: { memberId, planId: planIdArg, date, book: ch.book, chapter: ch.chapter, verse: v, rate },
    });
  }
  return last;
};
// 老實讀完一天：先報第一節讓伺服器開始算時間，等夠久以後再把剩下的節一節報完。
const listenWholeDay = async (memberId, planIdArg, date, chapters) => {
  for (const ch of chapters) {
    await run('plan-listen', {
      method: 'POST',
      body: { memberId, planId: planIdArg, date, book: ch.book, chapter: ch.chapter, verse: 1, rate: 1 },
    });
    passTime(ch.needMs + 2000);
    if (ch.verses > 1) await playVerses(memberId, planIdArg, date, ch, 2, ch.verses);
  }
};

at('2026-10-24T03:00:00Z');
r = await asSuper('admin/plans');
check('還沒有讀經計畫時清單是空的', (r.payload.items ?? []).length, 0);

r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, name: '' } });
check('計畫名稱不能空著', code(r), '400,invalid_plan_name');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, endDate: '2026-10-23' } });
check('結束日不能比開始日早', code(r), '400,invalid_plan_dates');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, endDate: '2030-01-01' } });
check('一份計畫最長不超過兩年', code(r), '400,invalid_plan_span');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, startBook: 'XXX' } });
check('聖經裡沒有的書卷不收', code(r), '400,invalid_plan_book');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, startChapter: 5 } });
check('那一卷沒有這一章就不能從這裡開始', code(r), '400,invalid_plan_chapter');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, chaptersPerDay: 9 } });
check('每天最多排 5 章', code(r), '400,invalid_plan_per_day');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, audience: 'nobody' } });
check('參與對象只能全站或點名', code(r), '400,invalid_plan_audience');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, status: 'gone' } });
check('狀態只有啟用、暫停、已結束', code(r), '400,invalid_plan_status');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1, reminderTime: '25:99' } });
check('提醒時間要真的是一個鐘頭', code(r), '400,invalid_plan_reminder');

r = await asSuper('admin/plan-preview', { method: 'POST', body: PLAN1 });
check('預覽算出這是一份 10 天的計畫', r.payload.preview.days, 10);
check('預覽裡第一天就是約翰參書 1 章＋猶大書 1 章',
  tell(r.payload.preview.firstDay), '約翰參書1、猶大書1');
check('新計畫還沒有「會動到誰」的問題', r.payload.preview.scope, null);
const planId = (await asSuper('admin/plan-save', { method: 'POST', body: PLAN1 })).payload.id;
check('最高管理員建好第一份讀經計畫', Boolean(planId), true);
r = await asSuper('admin/plans');
check('後台計畫清單看得到這一條', r.payload.items.length, 1);
check('建立時是第 1 版', r.payload.items[0].revision, 1);
check('全站共用的計畫把名單上的人都算進參與者', r.payload.items[0].participants >= 4, true);
r = await run('admin/plans', { passcode: ADMIN, identity: '林偉德', ip: freshIp() });
check('讀經計畫的清單，同工連讀都不行', code(r), '403,grant_scope_required');
r = await run('admin/plans', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('打卡同工那一級更碰不到讀經計畫', code(r), '403,grant_scope_required');

r = await run('plan-today', { params: {} });
check('沒有會員編號連今日讀經都讀不到', code(r), '403,member_required');
r = await run('plan-today', { params: { memberId: crypto.randomUUID() } });
check('名單上沒有的編號不算會友', code(r), '404,member_not_found');
r = await run('plan-today', { params: { memberId: plainId } });
check('會友端看到的是今天的台北日期', r.payload.today, '2026-10-24');
check('會友今天該讀的正是那兩章', tell(r.payload.plans[0].day.chapters), '約翰參書1、猶大書1');
check('今天還沒讀完，所以還沒完成', r.payload.plans[0].day.done, false);
r = await run('plan-today', { params: { memberId: plainId, planId, date: '2026-10-23' } });
check('開始日以前沒有這一天', code(r), '409,plan_date_out_of_range');
r = await run('plan-today', { params: { memberId: plainId, planId, date: '2026-10-25' } });
check('不能提前讀明天的章節', code(r), '409,plan_day_future');

r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-24', book: 'REV', chapter: 1, verse: 1, rate: 1 },
});
check('回報不是今天該讀的章節，一律不算', code(r), '409,plan_item_mismatch');
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-24', book: '3JN', chapter: 1, verse: 4, rate: 1 },
});
check('跳著報不算數，要一節一節往前走', code(r), '409,plan_listen_jump');
let today1 = await dayOf(plainId, planId, '2026-10-24');
const first3JN = today1.day.chapters[0];
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-24', book: '3JN', chapter: 1, verse: first3JN.verses + 1, rate: 1 },
});
check('這一卷沒有那一節', code(r), '400,invalid_content');
// 謊報語速鬆不開門檻：needMs 是伺服器照經文字數、用最快速語速算的，跟瀏覽器報的 rate 無關。
const rushed = await playVerses(plainId, planId, '2026-10-24', first3JN, 1, first3JN.verses, { rate: 0.5 });
check('報到最後一節，但時鐘不夠久仍不算播完', rushed.payload.record.ended, false);
check('伺服器自己算出還差多少時間', rushed.payload.record.remainingMs > 0, true);
check('這一章還沒播完，資料庫裡不會自己冒出一筆完成', doneRowsOf(plainId).length, 0);
passTime(first3JN.needMs + 2000);
const late3JN = await playVerses(plainId, planId, '2026-10-24', first3JN, first3JN.verses, first3JN.verses);
check('時間夠了再把最後一節報一次，這一章就算播完', late3JN.payload.record.ended, true);
check('另一章還沒開始，這一天仍然不算讀完', late3JN.payload.day.done, false);
check('所以資料庫裡這一天還是空的', doneRowsOf(plainId).length, 0);
const jud1 = today1.day.chapters[1];
await playVerses(plainId, planId, '2026-10-24', jud1, 1, 10);
today1 = await dayOf(plainId, planId, '2026-10-24');
check('中途離開，播放位置留在第 10 節', today1.day.chapters[1].at, 10);
check('中途離開不算這一章讀完', today1.day.chapters[1].ended, false);
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-24', book: 'JUD', chapter: 1, verse: jud1.verses, rate: 1 },
});
check('回來要從原來那一節接著播，不能跳', code(r), '409,plan_listen_jump');
passTime(jud1.needMs + 2000);
const lastJud = await playVerses(plainId, planId, '2026-10-24', jud1, 11, jud1.verses);
check('最後一章也播到最後一節了', lastJud.payload.record.ended, true);
check('這一次伺服器順手把今天記成完成，會友不用按任何東西', lastJud.payload.day.done, true);
check('記好的就是這一天', lastJud.payload.day.date, '2026-10-24');
check('那一天記了 2 章', lastJud.payload.day.chapters, 2);
const stamp = doneRowsOf(plainId)[0]?.done_at;
check('資料庫裡只多了一天', doneRowsOf(plainId).length, 1);
today1 = await dayOf(plainId, planId, '2026-10-24');
check('兩章都播到最後一節，今天才算湊齊', today1.day.allEnded, true);
check('會友那一段沒有做別的事，這一頁已經顯示完成', today1.day.done, true);
check('累積完成一天', today1.stats.daysDone, 1);
// 再聽一次同一節（另一台手機、或自己回來重播）不能把已經記好的時間蓋掉。
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-24', book: 'JUD', chapter: 1, verse: jud1.verses, rate: 1 },
});
check('重複回報不會多算一天', doneRowsOf(plainId).length, 1);
check('伺服器會說這一天早就記好了', r.payload.day.already, true);
check('原本完成的時間不被覆寫', doneRowsOf(plainId)[0]?.done_at, stamp);
r = await run('plan-complete', { method: 'POST', body: { memberId: plainId, planId, date: '2026-10-24' } });
check('會友端沒有「我宣稱讀完」那一條路了', code(r), '404,not_found');

r = await asSuper('admin/plan-progress', { params: { planId } });
const seenPlain = r.payload.rows.find((row) => row.memberId === plainId);
check('同工看得到這位會友今天已完成', seenPlain.todayDone, true);
check('同工看得到累積完成章數', seenPlain.chaptersDone, 2);
check('同工看得到完成率', seenPlain.rate, 100);
check('同工看得到最後更新時間', Boolean(seenPlain.lastDoneAt), true);
check('進度表把參與者全列出來', r.payload.counts.participants >= 4, true);
check('今天已完成的一個人', r.payload.counts.doneToday, 1);
r = await run('admin/plan-progress', { passcode: ADMIN, identity: '林偉德', ip: freshIp(), params: { planId } });
check('同工看不到讀經進度表', code(r), '403,grant_scope_required');
r = await asSuper('admin/plan-day', { params: { planId, memberId: plainId, date: '2026-10-24' } });
check('同工點開某一天，看得到兩章都播完了', r.payload.day.chapters.filter((c) => c.ended).length, 2);
check('這一天在同工那邊也顯示已完成', r.payload.day.done, true);
r = await asSuper('admin/plan-day', { params: { planId, memberId: plainId, date: '2026-11-03' } });
check('同工也不能看計畫以外的日子', code(r), '409,plan_date_out_of_range');

// 第二天：自動接續、跨卷不跳也不重複
at('2026-10-25T03:00:00Z');
today1 = await dayOf(plainId, planId, '2026-10-25');
check('第二天自動接續到啟示錄第 1、2 章', tell(today1.day.chapters), '啟示錄1、啟示錄2');
check('接續不會回頭也不會空一格（累積 2 章）', today1.stats.chaptersDone, 2);
check('前一天讀完的那一天還算完成', today1.doneDates.includes('2026-10-24'), true);
check('該讀兩天、完成一天，所以完成率是 50%', today1.stats.rate, 50);

// 漏掉的日子可以補讀，而且補讀走的還是同一條驗證
at('2026-10-26T03:00:00Z');
today1 = await dayOf(plainId, planId, '2026-10-25');
check('漏掉的那一天照樣排得出該讀的章節', tell(today1.day.chapters), '啟示錄1、啟示錄2');
await listenWholeDay(plainId, planId, '2026-10-25', today1.day.chapters);
today1 = await dayOf(plainId, planId, '2026-10-25');
check('補讀的那一天讀完也自己記成完成，沒有人按東西', today1.day.done, true);
check('記完成的時間是這一次讀完的時間', Boolean(today1.day.doneAt), true);
today1 = await dayOf(plainId, planId, '2026-10-26');
check('補讀以後累積完成天數變成 2', today1.stats.daysDone, 2);
check('日曆把讀完的那兩天留著', today1.calendar.filter((d) => d.done).map((d) => d.date).join('、'),
  '2026-10-24、2026-10-25');
check('還沒讀的那一天出現在待補讀清單', today1.missed.map((m) => m.date).join('、'), '2026-10-26');
check('待補讀清單直接告訴他那一天讀哪幾章', tell(today1.missed[0].chapters), '啟示錄3、啟示錄4');
check('日曆以外的日子還不用排（剩下 7 天）', today1.pendingDays, 7);

// 修改起始書卷：先預覽、非經當場確認不落下去，而且過去的紀錄一列都不動
const PLAN1_EDIT = { ...PLAN1, startBook: 'JUD', startChapter: 1 };
r = await asSuper('admin/plan-preview', { method: 'POST', body: { ...PLAN1_EDIT, id: planId } });
check('預覽會說這一次動到已經讀完的 2 天', r.payload.preview.scope.completedInside, 2);
check('預覽會說這些日子早就開始了', r.payload.preview.scope.started, true);
check('預覽裡新排的第一天的確換了書卷', tell(r.payload.preview.firstDay), '猶大書1、啟示錄1');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1_EDIT, id: planId } });
check('同工沒當場確認第二次，改動不落下去', code(r), '409,plan_change_needs_ack');
r = await asSuper('admin/plans');
check('擋下來之後計畫還是原本那一版', r.payload.items[0].startBook, '3JN');
r = await asSuper('admin/plan-save', { method: 'POST', body: { ...PLAN1_EDIT, id: planId, ack: true } });
check('當場確認過才套用，並把版號升到 2', r.payload.revision, 2);
today1 = await dayOf(plainId, planId, '2026-10-24');
check('改過起始章以後，過去完成的那一天還在',
  today1.calendar.find((d) => d.date === '2026-10-24').done, true);
check('但這一頁現在排的是新計畫的章節', tell(today1.day.chapters), '猶大書1、啟示錄1');
r = await asSuper('admin/plan-history', { params: { planId, memberId: plainId } });
check('歷史裡存的是當天真正讀過的章節', r.payload.days[0].items.map((c) => c.book).join('、'), '3JN、JUD');
check('歷史並列「照現在的計畫」會排到的章節，差別一眼就看得出來',
  r.payload.days[0].now.map((c) => c.book).join('、'), 'JUD、REV');
check('已完成的那一天仍記著兩章', r.payload.days[0].chapters, 2);
check('那一列帶著當時的版號', r.payload.days[0].revision, 1);
check('歷史裡總共兩天', r.payload.days.length, 2);

// 暫停／啟用
r = await asSuper('admin/plan-status', { method: 'POST', body: { id: planId, status: 'paused' } });
check('計畫可以暫停', r.payload.status, 'paused');
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId, date: '2026-10-26', book: 'REV', chapter: 3, verse: 1, rate: 1 },
});
check('暫停期間不收播放紀錄', code(r), '409,plan_paused');
r = await asSuper('admin/plan-status', { method: 'POST', body: { id: planId, status: 'active' } });
check('暫停以後再啟用回來', r.payload.status, 'active');

// 點名參加的計畫：誰在名單上，伺服器的說法才算數
const PLAN2 = {
  name: '長青讀經班', startDate: '2026-10-24', endDate: '2026-11-02',
  startBook: '2JN', startChapter: 1, chaptersPerDay: 1, audience: 'picked',
};
r = await asSuper('admin/plan-save', { method: 'POST', body: PLAN2 });
check('點名參加的計畫也建得起來', Boolean(r.payload.id), true);
const plan2 = r.payload.id;
r = await run('plan-today', { params: { memberId: plainId, planId: plan2 } });
check('沒被點名的人看不到這個計畫', code(r), '403,plan_not_enrolled');
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: plainId, planId: plan2, date: '2026-10-26', book: '2JN', chapter: 1, verse: 1, rate: 1 },
});
check('沒被點名的人也不能替這個計畫回報播放', code(r), '403,plan_not_enrolled');
r = await asSuper('admin/plan-member', { method: 'POST', body: { planId, memberId: plainId } });
check('全站共用的計畫不需要點名', code(r), '409,plan_audience_all');
r = await asSuper('admin/plan-member', { method: 'POST', body: { planId: plan2, memberId: plainId } });
check('把會友加進點名名單', r.payload.ok, true);
r = await asSuper('admin/plan-member', { method: 'POST', body: { planId: plan2, memberId: plainId } });
check('重複點名不會多一列', r.payload.already, true);
r = await asSuper('admin/plan-member', { method: 'POST', body: { planId: plan2, memberId: managerId } });
check('再點名一位同工', r.payload.ok, true);
r = await run('plan-today', { params: { memberId: plainId } });
check('會友現在同時看到兩個計畫', r.payload.plans.length, 2);
r = await asSuper('admin/plan-progress', { params: { planId: plan2 } });
check('點名的計畫只列被點名的兩個人', r.payload.rows.length, 2);
check('進度表上是周志豪與林偉德',
  ['周志豪', '林偉德'].every((name) => r.payload.rows.some((row) => row.name === name)), true);
// 讀完約翰貳書那一天，之後再用它試「移出名單不清歷史」
let only2 = await dayOf(plainId, plan2, '2026-10-24');
await listenWholeDay(plainId, plan2, '2026-10-24', only2.day.chapters);
only2 = await dayOf(plainId, plan2, '2026-10-24');
check('點名的計畫讀完那一章，這一天也自己記成完成', only2.day.done, true);
check('點名的計畫累積一天', only2.stats.daysDone, 1);
r = await asSuper('admin/plan-member', { method: 'POST', body: { planId: plan2, memberId: plainId, remove: true } });
check('把人移出名單', r.payload.removed, 1);
r = await asSuper('admin/plan-progress', { params: { planId: plan2 } });
check('移出以後進度表上不再列他', r.payload.rows.length, 1);
r = await asSuper('admin/plans');
check('但他過去完成的那一天不會跟著消失',
  r.payload.items.find((item) => item.id === plan2).daysCompleted, 1);

// 每日提醒：同一個台北日期只發一次，而且只打給這個計畫的參加者
const REMIND_EP = { manager: 'https://fcm.googleapis.com/wpush/v2/plana', other: 'https://updates.push.services.mozilla.com/wpush/v2/plana' };
const remindFetch = async () => ({ status: 201, body: null });
await run('push/sync', { method: 'POST', body: { memberId: managerId, deviceKey: 'device-planremind000000', permission: 'granted', endpoint: REMIND_EP.manager } });
await run('push/sync', { method: 'POST', body: { memberId: plainId, deviceKey: 'device-planother0000000', permission: 'granted', endpoint: REMIND_EP.other } });
r = await asSuper('admin/plan-remind', { method: 'POST', body: { planId: plan2 }, pushFetch: remindFetch });
check('提醒只發給這個計畫的參加者', r.payload.push.total, 1);
check('那一台確實打出去了', r.payload.push.sent, 1);
r = await asSuper('admin/plan-remind', { method: 'POST', body: { planId: plan2 }, pushFetch: remindFetch });
check('同一天再按一次不會重複打到手機', r.payload.already, true);
// 第二次按的時候，後台要把「上一次送了幾台」講出來，所以那包數字要讀得回來。
check('重複按那一次仍回報上一次的送達數', r.payload.push?.sent, 1);
check('重複按那一次仍回報上一次的總數', r.payload.push?.total, 1);
r = await asSuper('admin/plan-remind', { method: 'POST', body: { planId }, pushFetch: remindFetch });
check('另一份計畫自己算一次（全站的人都收得到）', r.payload.push.total, 2);
at('2026-10-27T03:00:00Z');
r = await asSuper('admin/plan-remind', { method: 'POST', body: { planId: plan2 }, pushFetch: remindFetch });
check('隔了第二天才允許再發一次', r.payload.already, false);

// 結案的計畫從會友端消失，但資料一列留著
r = await asSuper('admin/plan-status', { method: 'POST', body: { id: plan2, status: 'ended' } });
check('計畫可以結案', r.payload.status, 'ended');
r = await run('plan-today', { params: { memberId: managerId } });
check('已結束的計畫不再出現在會友端', r.payload.plans.length, 1);
r = await asSuper('admin/plans');
check('後台的計畫與紀錄還在（結案只是蓋章）',
  r.payload.items.find((item) => item.id === plan2).status, 'ended');
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: managerId, planId: plan2, date: '2026-10-27', book: '2JN', chapter: 1, verse: 1, rate: 1 },
});
check('已結束的計畫不收新的播放紀錄', code(r), '409,plan_ended');

// 會友只能動自己那一份：別人的編號猜不到，而後台那幾條才是看全部的路
r = await run('plan-today', { params: { memberId: plainId, planId, date: '2026-10-24' } });
check('會友端拿到的只有自己這一份進度', r.payload.stats.daysDone, 2);
r = await run('admin/plan-history', { params: { planId, memberId: managerId } });
check('一般會友編號查不到別人的歷史（沒有同工憑證）', r.status, 401);
r = await run('plan-listen', {
  method: 'POST',
  body: { memberId: managerId, planId: plan2, date: '2026-10-24', book: '2JN', chapter: 1, verse: 1, rate: 1 },
});
check('已結束的計畫連名單上的人都不能再報', code(r), '409,plan_ended');

// 會友把手機關掉那一種情況：最後一節當下時鐘還差一點，之後沒有再送一次回報。
// 時鐘是以資料庫那筆的第一次回報時間為準算的，所以再打開這一頁時，伺服器自己看得出來
// 時間早就過了，這一天就自己記成完成——不會因為少送一次就永遠卡著不亮。
const d26 = await dayOf(plainId, planId, '2026-10-26');
check('這一天排的是改過計畫以後的章節', tell(d26.day.chapters), '啟示錄4、啟示錄5');
for (const ch of d26.day.chapters) await playVerses(plainId, planId, '2026-10-26', ch, 1, ch.verses);
let closed = await dayOf(plainId, planId, '2026-10-26');
check('每一節都報了、但時鐘還不夠，這一天先不算完成', closed.day.done, false);
passTime(60 * 60 * 1000);
closed = await dayOf(plainId, planId, '2026-10-26');
check('把手機關掉一段時間後再打開，這一天自己變成完成', closed.day.done, true);
check('這一天的兩章都算進累積章數', closed.stats.chaptersDone, 6);
check('累積完成三天', closed.stats.daysDone, 3);
check('待補讀清單裡不再出現讀完的那一天', closed.missed.map((m) => m.date).join('、'), '2026-10-27');

// 清掉這一整段留下的資料，免得影響後面幾段與之後重跑
for (const row of [...tables.plan_days]) tables.plan_days.splice(tables.plan_days.indexOf(row), 1);
for (const row of [...tables.plan_listen]) tables.plan_listen.splice(tables.plan_listen.indexOf(row), 1);
for (const row of [...tables.plan_members]) tables.plan_members.splice(tables.plan_members.indexOf(row), 1);
for (const row of [...tables.reading_plans]) tables.reading_plans.splice(tables.reading_plans.indexOf(row), 1);
for (let i = tables.settings.length - 1; i >= 0; i -= 1) {
  if (tables.settings[i].key.startsWith('plan_remind_')) tables.settings.splice(i, 1);
}
at('2026-10-24T03:00:00Z');

r = await run('admin/role-revoke', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: checkerId } });
check('最高管理員撤銷同工角色', r.payload.ok, true);
r = await run('admin/session', { passcode: WORKER2, identity: '蘇美玲', ip: freshIp() });
check('撤銷後連打卡那一級都沒了', code(r), '403,role_unassigned');
r = await run('admin/role-revoke', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { memberId: superId } });
check('最高管理員這一級不能靠撤銷處理', code(r), '403,super_use_remove');

for (const action of CONFIRM_ACTIONS) {
  r = await run(action, { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), noConfirm: true, body: {} });
  check(`${action} 少了再次驗證一律擋下`, code(r), '403,confirm_required');
}

for (let i = 0; i < 20; i += 1) await run('admin/session', { passcode: ADMIN, identity: '查無此人', ip: '10.44.9.9' });
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: '10.44.9.9' });
check('身分打錯不會把這個位址鎖在門外', r.payload.tier, 'staff');

r = await run('admin/worker-passcode', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { passcode: SUPER } });
check('同工密碼不能跟最高管理員密碼同字', code(r), '400,same_as_super');

r = await run('admin/super-password', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { passcode: ADMIN } });
check('最高管理員密碼不能改成共用密碼', code(r), '400,same_as_shared');
r = await run('admin/super-password', { method: 'POST', passcode: SUPER, identity: '陳治平', ip: freshIp(), body: { passcode: SUPER2 } });
check('換過最高管理員密碼', r.payload.ok, true);
r = await run('admin/session', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('新密碼進得來', r.payload.tier, 'super');
r = await run('admin/session', { passcode: SUPER, identity: '陳治平', ip: freshIp() });
check('舊密碼不再進得來', code(r), '401,admin_unauthorized');

r = await run('admin/super-transfer', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: managerId } });
check('移交給同工', r.payload.ok, true);
r = await run('admin/session', { passcode: SUPER2, identity: '林偉德', ip: freshIp() });
check('接手的那一位現在才是最上一級', r.payload.tier, 'super');
r = await run('admin/session', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('交出的人再打這組密碼就說錯了（他已不是這個職務）', code(r), '403,super_role_mismatch');
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('交出的人用共用的同工密碼仍進得來，是同工這一級', r.payload.tier, 'staff');
r = await run('admin/super-transfer', { method: 'POST', passcode: SUPER2, identity: '林偉德', ip: freshIp(), body: { memberId: managerId } });
check('不能移交給自己', code(r), '400,already_super');
r = await run('admin/super-transfer', { method: 'POST', passcode: ADMIN, identity: '陳治平', ip: freshIp(), body: { memberId: managerId } });
check('交出的人已經不能再移交', code(r), '403,super_role_required');
r = await run('admin/super-transfer', { method: 'POST', passcode: SUPER2, identity: '林偉德', ip: freshIp(), body: { memberId: superId } });
check('移交回來，制度裡始終只有一位', r.payload.ok, true);
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), noConfirm: true, body: { memberId: managerId } });
check('加一位進來要再打一次密碼', code(r), '403,confirm_required');
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: managerId } });
check('多加一位最高管理員（共兩位）', r.payload.supers?.length, 2);
r = await run('admin/session', { passcode: SUPER2, identity: '林偉德', ip: freshIp() });
check('第二位用最上一級進得來', r.payload.tier, 'super');
r = await run('admin/session', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('加了另一位不會把原本那位擠掉', r.payload.tier, 'super');
r = await run('admin/roles', { passcode: SUPER2, identity: '林偉德', ip: freshIp() });
check('兩位都管得了權限', r.payload.ok, true);
r = await run('admin/super-add', { method: 'POST', passcode: ADMIN, identity: '林偉德', ip: freshIp(), body: { memberId: plainId } });
check('同一個名字換了共用密碼就加不了這一級', code(r), '403,super_role_required');
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '周志豪', ip: freshIp(), body: { memberId: checkerId } });
check('還沒有職務的人拿到最高管理員密碼也進不來', code(r), '403,role_unassigned');
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: managerId } });
check('已經是這一級不用再加', code(r), '400,already_super');
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: plainId } });
check('第三位也加得進去', r.payload.ok, true);
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: checkerId } });
check('這一級有上限（三位）', code(r), '403,super_limit');
r = await run('admin/super-remove', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: plainId } });
check('退一位是降成同工（後台還留著）', r.payload.member.role, 'manager');
r = await run('admin/super-remove', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: superId } });
check('自己也退得下來（還有別人留著）', r.payload.ok, true);
r = await run('admin/session', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('自己退過之後那組最高管理員密碼就不再認他', code(r), '403,super_role_mismatch');
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('退過的人用共用的同工密碼還進得來（同工這一級）', r.payload.tier, 'staff');
r = await run('admin/super-remove', { method: 'POST', passcode: SUPER2, identity: '林偉德', ip: freshIp(), body: { memberId: managerId } });
check('最後一位不能退，否則沒人管得了權限', code(r), '403,super_last_one');
r = await run('admin/super-add', { method: 'POST', passcode: SUPER2, identity: '林偉德', ip: freshIp(), body: { memberId: superId } });
check('退掉的那一位可以再加回來', r.payload.ok, true);
r = await run('admin/super-transfer', { method: 'POST', passcode: SUPER2, identity: '林偉德', ip: freshIp(), body: { memberId: plainId } });
check('移交是把現在這幾位一起換掉', r.payload.ok, true);
r = await run('admin/roles', { passcode: SUPER2, identity: '周志豪', ip: freshIp() });
check('移交之後這一級又只剩一位',
  (r.payload.members ?? []).filter((row) => row.role === 'super').length, 1);
r = await run('admin/super-transfer', { method: 'POST', passcode: SUPER2, identity: '周志豪', ip: freshIp(), body: { memberId: superId } });
check('再移交回原本那一位', r.payload.ok, true);

for (const id of [managerId, checkerId, plainId]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: id } });
  check('最高管理員制度測試帳號已清掉', r.payload.ok, true);
}
r = await run('admin/member-delete', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: superId } });
check('最高管理員本人刪不掉自己', code(r), '403,super_protected');

// ---- 會友的密碼（2026-11-13）----
// 使用者這一條要的是「別人不能只靠你的名字進你的帳號」。分四件事驗：
// ① 規則由伺服器算（前端那幾顆勾勾不算數）② 最高管理員沒按下開關之前，會友自己設不了
// ③ 同工看得到、也能代設，但每一趟都留底 ④ 還沒設過的人一律照舊，不會被新規則卡住。
// 這一區用三位新的測試會友；名字特別，不會跟教會的人撞。
const passOf = async (name) => {
  const created = await run('admin/register', {
    method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { name, category: 'adult' },
  });
  check(`${name}：這一區的測試帳號建好了`, created.payload.ok, true);
  return created.payload.member.id;
};
const passSelf = await passOf('會友密碼甲');
const passFriend = await passOf('會友密碼乙');
const passKid = await passOf('會友密碼丙');

r = await run('member-password', { method: 'POST', body: { memberId: passSelf, password: 'Hello1234' } });
check('開關還沒按，會友自己設不了', code(r), '403,member_password_window');

for (const [label, value, want] of [
  ['太短', 'Ab1', 'invalid_member_pass'],
  ['太長', 'Abcdefghijklmnop1', 'invalid_member_pass'],
  ['沒有大寫', 'abcdef12', 'invalid_member_pass_kinds'],
  ['沒有小寫', 'ABCDEF12', 'invalid_member_pass_kinds'],
  ['沒有數字', 'Abcdefghij', 'invalid_member_pass_kinds'],
  ['有中文', 'abcd1234中', 'invalid_member_pass_chars'],
  ['有空白', 'abcd 1234', 'invalid_member_pass_chars'],
]) {
  r = await run('member-password', { method: 'POST', body: { memberId: passSelf, password: value } });
  check(`密碼規則：${label}收不進去`, code(r), `400,${want}`);
}

r = await run('admin/pass-window', { method: 'POST', passcode: SUPER2, identity: '會友密碼甲', ip: freshIp(), body: { open: true } });
check('還沒有職務的人拿最高管理員密碼也開不了這一顆', code(r), '403,role_unassigned');
r = await run('admin/pass-window', { method: 'POST', passcode: ADMIN, identity: '陳治平', ip: freshIp(), body: { open: true } });
check('管理密碼按得動別頁，按不動這一顆', code(r), '403,super_role_required');
r = await run('admin/pass-window', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), noConfirm: true, body: { open: true } });
check('按這顆開關不再要求當場再打一次密碼', r.payload.ok, true);
r = await run('config');
check('會友端從這一刻看得到那一張卡', r.payload.memberPassOpen, true);
r = await run('admin/settings', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('設定頁那一顆也顯示「已開放」', r.payload.memberPassOpen, true);

r = await run('member-password', { method: 'POST', body: { memberId: passSelf, password: 'Hello1234' } });
check('開放之後會友自己設得成', r.payload.ok, true);
check('這一次算第一次設', r.payload.firstTime, true);
r = await run('member', { params: { memberId: passSelf } });
check('member 這一條現在說他設過了', r.payload.passSet, true);
check('回覆裡不會把密文一起送出', 'pass_enc' in (r.payload.member ?? {}), false);

r = await run('register', { method: 'POST', body: { name: '會友密碼甲', password: 'Hello1234' } });
check('同一組密碼認迴得回來', r.payload.restored, true);
r = await run('register', { method: 'POST', body: { name: '會友密碼甲', password: 'Hello9999' } });
check('密碼不對就進不去', code(r), '403,member_password_wrong');
r = await run('register', { method: 'POST', body: { name: '會友密碼甲' } });
check('設過密碼的人留空也不給進', code(r), '403,member_password_wrong');
r = await run('register', { method: 'POST', body: { name: '會友密碼丙' } });
check('還沒設過的人照舊：填名字就能用', r.payload.restored, true);

r = await run('member-password', { method: 'POST', body: { memberId: passSelf, password: 'World5678' } });
check('換一組要先證明現在這一組', code(r), '403,member_password_current');
r = await run('member-password', { method: 'POST', body: { memberId: passSelf, current: 'Nope1234', password: 'World5678' } });
check('現在那一組打錯，什麼都沒改', code(r), '403,member_password_current');
r = await run('member-password', { method: 'POST', body: { memberId: passSelf, current: 'Hello1234', password: 'World5678' } });
check('打對了才換得掉', r.payload.ok, true);
r = await run('register', { method: 'POST', body: { name: '會友密碼甲', password: 'Hello1234' } });
check('舊的那一組立刻失效', code(r), '403,member_password_wrong');
r = await run('register', { method: 'POST', body: { name: '會友密碼甲', password: 'World5678' } });
check('換好之後用新的這一組進', r.payload.restored, true);

r = await run('admin/member-pass', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
const passRows = r.payload.items ?? [];
const mineRow = passRows.find((row) => row.id === passSelf);
const friendRow = passRows.find((row) => row.id === passFriend);
check('這一欄同工也看得到', r.payload.ok, true);
check('名單上看得出來誰設過了', mineRow?.passSet, true);
check('這一欄不帶密碼內容', Object.keys(mineRow ?? {}).includes('pass_enc'), false);
check('還沒設的顯示沒設定', friendRow?.passSet, false);

r = await run('admin/member-pass-show', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), noConfirm: true, body: {} });
check('解開來看不再要求重打密碼', (r.payload.items ?? []).some((row) => row.password === 'World5678'), true);
r = await run('admin/logs', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('解開這一次寫進操作紀錄', (r.payload.items ?? []).some((row) => row.action === 'member_pass_viewed'), true);

r = await run('admin/member-pass-set', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: passFriend, password: 'Short' } });
check('代設走的也是同一組規則', code(r), '400,invalid_member_pass');
r = await run('admin/member-pass-set', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: passFriend, password: 'Help2026' } });
check('同工替他設一組新的', r.payload.ok, true);
r = await run('register', { method: 'POST', body: { name: '會友密碼乙', password: 'Help2026' } });
check('代設的這一組馬上能用', r.payload.restored, true);
r = await run('admin/member-pass-set', { method: 'POST', passcode: ADMIN, identity: '陳治平', ip: freshIp(), body: { memberId: superId, password: 'Steal1234' } });
check('管理級動不到最高管理員那一組', code(r), '403,super_protected');
r = await run('admin/logs', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('代設這一次也留了底', (r.payload.items ?? []).some((row) => row.action === 'member_pass_reset'), true);

r = await run('admin/pass-window', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { open: false } });
check('要停也可以先暫停', r.payload.ok, true);
r = await run('config');
check('暫停之後那一張卡不再出現', r.payload.memberPassOpen, false);
r = await run('member-password', { method: 'POST', body: { memberId: passKid, password: 'Kid2026ab' } });
check('暫停期間新的人第一次設不了', code(r), '403,member_password_window');
r = await run('member-password', { method: 'POST', body: { memberId: passSelf, current: 'World5678', password: 'Again9999' } });
check('暫停不擋已經設過的人換自己那一組', r.payload.ok, true);
r = await run('admin/member-pass-set', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: passKid, password: 'Staff1234' } });
check('暫停期間同工照樣能代設（救急的那條路留著）', r.payload.ok, true);
r = await run('admin/settings', { passcode: SUPER2, identity: '陳治平', ip: freshIp() });
check('設定頁看得見已經設了幾位', r.payload.memberPassSet >= 3, true);

for (const id of [passSelf, passFriend, passKid]) {
  r = await run('admin/member-delete', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: id } });
  check('會友密碼測試帳號已清掉', r.payload.ok, true);
}

// ---- 個人頁（2026-11-25）：個人資料兩欄、修改密碼、刪除帳號 ----
// 這一區另外開三位會友，名字都不會跟教會的人撞。
const profileOf = async (name, category = 'adult') => {
  const created = await run('admin/register', {
    method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { name, category },
  });
  check(`${name}：這一區的測試帳號建好了`, created.payload.ok, true);
  return created.payload.member.id;
};
const profSelf = await profileOf('個人頁甲');
const profRole = await profileOf('個人頁乙');
const profParent = await profileOf('個人頁丙');

// 剛登記的人這兩欄一定是空的（線上那 47 位也是如此），頁面要顯示「未選」而不是假資料。
r = await run('member', { params: { memberId: profSelf } });
check('member 這一條會回報性別與受洗', 'gender' in r.payload.member, true);
check('剛登記時性別是空的', r.payload.member.gender, 'null');
check('剛登記時受洗也是空的', r.payload.member.baptized, 'null');

r = await run('member-profile', { params: { memberId: profSelf } });
check('個人資料只收 POST', code(r), '405,method_not_allowed');
r = await run('member-profile', { method: 'POST', body: { gender: 'male' } });
check('沒有會員編號就不讓改', r.payload.error, 'invalid_member');
r = await run('member-profile', { method: 'POST', body: { memberId: 'not-a-uuid', gender: 'male' } });
check('編號形狀不對一樣擋', r.payload.error, 'invalid_member');
r = await run('member-profile', { method: 'POST', body: { memberId: crypto.randomUUID(), gender: 'male' } });
check('名單上沒有這位', r.payload.error, 'member_not_found');
r = await run('member-profile', { method: 'POST', body: { memberId: profSelf } });
check('兩欄都沒送，整筆不收', r.payload.error, 'invalid_profile');
for (const [label, value] of [['中文', '男'], ['第四種', 'other'], ['數字', 1], ['陣列', ['male']]]) {
  r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, gender: value } });
  check(`性別不收${label}`, r.payload.error, 'invalid_gender');
}
for (const [label, value] of [['字串', 'yes'], ['數字', 1], ['陣列', [true]]]) {
  r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, baptized: value } });
  check(`受洗與否不收${label}`, r.payload.error, 'invalid_baptized');
}

r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, gender: 'MALE', baptized: true } });
check('性別與受洗第一次存得進去', [r.payload.ok, r.payload.gender, r.payload.baptized].join(','), 'true,male,true');
r = await run('member', { params: { memberId: profSelf } });
check('讀回來還是同一個答案', [r.payload.member.gender, r.payload.member.baptized].join(','), 'male,true');
// 2026-11-25 他點名這兩欄「只能選一次，送出去之後要改得同工同意」。這裡驗的是伺服器的牆，
// 跟個人頁那幾顆膠囊有沒有藏起來無關——繞過前端直接送也一樣擋。
for (const [label, body] of [['換成另一種性別', { gender: 'female' }], ['把性別清掉', { gender: null }]]) {
  r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, ...body } });
  check(`自己${label}會被擋`, [r.status, r.payload.error].join(','), '403,gender_locked');
}
for (const [label, body] of [['改成尚未受洗', { baptized: false }], ['把受洗清掉', { baptized: null }]]) {
  r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, ...body } });
  check(`自己${label}會被擋`, [r.status, r.payload.error].join(','), '403,baptized_locked');
}
r = await run('member', { params: { memberId: profSelf } });
check('擋下來以後這兩欄原封不動', [r.payload.member.gender, r.payload.member.baptized].join(','), 'male,true');
// 同工那一條（admin/member-profile）沒有次數限制：改得動、也清得回空白。
r = await run('admin/member-profile', {
  method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(),
  body: { memberId: profSelf, gender: 'female', baptized: null },
});
check('同工改得性別、也清得掉受洗',
  [r.payload.ok, r.payload.member.gender, r.payload.member.baptized === null].join(','), 'true,female,true');
r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, baptized: true } });
check('同工清空以後這欄又讓會友自己選一次', [r.payload.ok, r.payload.baptized].join(','), 'true,true');
r = await run('member-profile', { method: 'POST', body: { memberId: profSelf, gender: 'male' } });
check('同工改過的性別會友還是動不了', r.payload.error, 'gender_locked');
r = await run('member', { params: { memberId: profSelf } });
check('只改一欄不會動到另一欄', [r.payload.member.gender, r.payload.member.baptized].join(','), 'female,true');
r = await run('admin/member-profile', {
  method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: crypto.randomUUID(), gender: 'male' },
});
check('後台改個人資料也要編號對得上人', r.payload.error, 'member_not_found');
r = await run('admin/member-profile', {
  method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: profSelf, gender: '男' },
});
check('後台這一條照樣不收中文寫法', r.payload.error, 'invalid_gender');

r = await run('admin/member-active', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: profRole, active: false } });
check('先把個人頁乙停用', r.payload.ok, true);
r = await run('member-profile', { method: 'POST', body: { memberId: profRole, gender: 'male' } });
check('停用的人改不了個人資料', r.payload.error, 'member_not_found');
r = await run('admin/member-active', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: profRole, active: true } });
check('再把他啟用回來', r.payload.ok, true);

// 刪除帳號：三道牆都在伺服器，前端那幾顆按鈕擋不住任何人。
// 每一趟都換一個來源位址：這一顆按鈕本身有每格裝置的限流（見 RATE 裡的 self_delete），
// 用同一個 IP 連打會先撞到 429，量不到我要看的那道牆。
const del = (body) => run('account-delete', { method: 'POST', ip: freshIp(), body });
const childOfProfile = await run('register-child', { method: 'POST', body: { guardianId: profParent, name: '個人頁丁' } });
check('名下先掛一個孩子', childOfProfile.payload.ok, true);
r = await run('account-delete', { params: { memberId: profSelf } });
check('刪帳號只收 POST', code(r), '405,method_not_allowed');
r = await del({ confirmName: '個人頁甲' });
check('沒有編號不給刪', r.payload.error, 'invalid_member');
r = await del({ memberId: profSelf, confirmName: '個人頁甲甲' });
check('名字打錯就不刪（資料還在）', r.payload.error, 'delete_name_mismatch');
r = await run('member', { params: { memberId: profSelf } });
check('那一趟什麼都沒刪到', r.payload.member.name, '個人頁甲');
r = await del({ memberId: profParent, confirmName: '個人頁丙' });
check('名下有孩子，自己這一邊擋下來', code(r), '409,member_has_children_self');

tables.members.find((row) => row.id === profRole).role = 'manager';
r = await del({ memberId: profRole, confirmName: '個人頁乙' });
check('肩負職務的人要最高管理員在後台處理', code(r), '403,role_managed_by_super');
tables.members.find((row) => row.id === profRole).role = 'super';
r = await del({ memberId: profRole, confirmName: '個人頁乙' });
check('最高管理員帳號自己刪不了', code(r), '403,super_protected');
tables.members.find((row) => row.id === profRole).role = null;

// 還設過密碼的人，要再證明一次是自己。上面那一區把開放設定的窗口關掉了，這裡再開一次。
r = await run('admin/pass-window', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { open: true } });
check('這一區先把設密碼的窗口打開', r.payload.ok, true);
r = await run('member-password', { method: 'POST', body: { memberId: profSelf, password: 'Hello1234' } });
check('這一區把密碼設定好', r.payload.ok, true);
r = await del({ memberId: profSelf, confirmName: '個人頁甲' });
check('沒打密碼不給刪', code(r), '403,delete_needs_password');
r = await del({ memberId: profSelf, confirmName: '個人頁甲', confirm: 'Nope1234' });
check('密碼不對也不給刪', code(r), '403,delete_needs_password');
r = await run('member', { params: { memberId: profSelf } });
check('兩次密碼不對也沒有把人刪掉', r.payload.member?.name, '個人頁甲');

// 打卡要在聚會時段內才收得進去，這裡把時鐘放到和前面幾區一樣的那個主日上午。
at('2026-10-18T02:15:00Z');
r = await run('checkin', {
  method: 'POST',
  body: { memberId: profSelf, latitude: CHURCH.latitude, longitude: CHURCH.longitude, accuracy: 12 },
});
check('先讓這一位打一次卡（待會要看它跟著一起消失）', r.payload.ok, true);
const profileBallots = await run('admin/votes', { passcode: SUPER2, identity: '陳治平', ip: freshIp(), params: { memberId: profSelf } });
check('刪之前先讀得過投票清單（不影響這一題）', profileBallots.payload.ok, true);

r = await del({ memberId: profSelf, confirmName: '個人頁甲', confirm: 'Hello1234' });
check('名字與密碼都對了才真的刪', r.payload.ok, true);
r = await run('member', { params: { memberId: profSelf } });
check('刪過之後這個編號進不來了', code(r), '404,member_not_found');
check('他的打卡紀錄一起不見', tables.checkins.some((row) => row.member_id === profSelf), false);
check('名單上也沒有這一位', tables.members.some((row) => row.id === profSelf), false);

// 後台那一條刪帳號走同一份清理，兩邊不能清得不一樣。
r = await run('admin/member-delete', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: profParent, includeChildren: true } });
check('後台刪一位家長也照同一條路清乾淨', r.payload.ok, true);
check('孩子那一筆一起移除', tables.members.some((row) => row.name === '個人頁丁'), false);
r = await run('admin/member-delete', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { memberId: profRole, includeChildren: true } });
check('這一區的帳號已清掉', r.payload.ok, true);
r = await run('admin/pass-window', { method: 'POST', passcode: SUPER2, identity: '陳治平', ip: freshIp(), body: { open: false } });
check('這一區把設密碼的窗口關回去', r.payload.ok, true);

// ---- 名單搬過來、密碼沒搬（2026-11-26 搬到 Cloudflare 實際踩到的死局）----
// 新主機灌的是匯出檔：members 裡 role=super 那幾位照搬，super_hash 基於隱私刻意不搬。
// 舊演算法只問「名單上有沒有 super」就當制度已啟動，結果任何人都進不了最高管理員這一級，
// 而第一次指派又被擋成「已經指派過了」——畫面上連一顆按得到的按鈕都沒有。
// 現在少了那一組密碼就退回「還沒啟動」：共用管理密碼照舊全權，直到他把最高管理員密碼設好。
for (let i = tables.settings.length - 1; i >= 0; i -= 1) {
  if (tables.settings[i].key === 'super_hash') tables.settings.splice(i, 1);
}
check('名單上確實還留著最高管理員這些名字', tables.members.some((row) => row.role === 'super'), true);
r = await run('admin/session', { passcode: ADMIN, ip: freshIp() });
check('沒有最高管理員密碼時，制度算還沒啟動', `${r.payload.tier},${r.payload.claimed}`, 'staff,false');
r = await run('admin/members', { passcode: ADMIN, ip: freshIp() });
check('這時候共用管理密碼仍進得了會友名單', r.payload.ok, true);
r = await run('admin/settings', { passcode: ADMIN, ip: freshIp() });
check('設定頁也看見這一組密碼還不存在', r.payload.superConfigured, false);
r = await run('admin/roles', { passcode: ADMIN, ip: freshIp() });
check('但「人員與權限」的資料還是只有最高管理員碰得到', code(r), '403,super_role_required');
const MIGRATED = 'migrated-2026-super';
r = await run('admin/super-bootstrap', { method: 'POST', passcode: ADMIN, ip: freshIp(), body: { memberId: superId, passcode: MIGRATED } });
check('這種機器上第一次指派按得下去', r.payload.ok, true);
r = await run('admin/session', { passcode: MIGRATED, identity: '陳治平', ip: freshIp() });
check('設好之後名字加這組新密碼就是最上一級', `${r.payload.tier},${r.payload.claimed}`, 'super,true');
r = await run('admin/session', { passcode: ADMIN, identity: '陳治平', ip: freshIp() });
check('設好之後每一趟又開始要報名字', `${r.payload.tier},${r.payload.claimed}`, 'staff,true');
r = await run('admin/super-bootstrap', { method: 'POST', passcode: MIGRATED, identity: '陳治平', ip: freshIp(), body: { memberId: managerId, passcode: 'other-2026-code' } });
check('設過之後這條路就關起來', code(r), '403,super_already_configured');

// 文案：一句講完，重點還在。這一區不碰資料庫，只讀前端原始檔，檢查兩件事：
// 1) 最長的一句說明有沒有又慢慢長回去（上限寫在下面，要調高必須先講理由）。
// 2) 該留的關鍵事實還在字面上，刪短不能刪到規則不見。
const guardFs = await import('node:fs');
const guardDir = new URL('../web/assets/', import.meta.url).pathname;

// 註解是寫給工程師看的，不算給會友或同工的句子，先拿掉再量。
const stripComments = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .map((line) => line.replace(/^\s*\/\/.*$/, '').replace(/(\s|;|\}|\)|,|])\/\/[^\n]*$/g, '$1'))
  .join('\n');

const hanCount = (text) => (text.match(/[\u3400-\u9fff]/g) ?? []).length;

// 一句＝到 。！？； 為止的一段中文。中文以外的字（數字、日期格式）不計字數。
function guardSentences(src) {
  const runs = stripComments(src).match(
    /[\u3400-\u9fff][\u3400-\u9fff，。；：、！？「」『』（）％%0-9a-zA-Z./\- ]*/g,
  ) ?? [];
  const out = [];
  for (const run of runs) {
    for (const piece of run.split(/(?<=[。！？；])/)) {
      const text = piece.trim();
      if (hanCount(text) >= 5) out.push(text);
    }
  }
  return out;
}

const COPY_CAPS = [
  ['member.js', 26],
  ['bible.js', 26],
  ['push.js', 26],
  ['api.js', 26],
  ['install.js', 26],
  ['admin.js', 34],
];

for (const [file, cap] of COPY_CAPS) {
  const sentences = guardSentences(guardFs.readFileSync(guardDir + file, 'utf8'));
  const long = sentences.filter((text) => hanCount(text) > cap).sort((a, b) => hanCount(b) - hanCount(a));
  check(`${file} 沒有一句超過 ${cap} 個中文字（共 ${sentences.length} 句）`, long.length, 0);
  for (const text of long.slice(0, 5)) console.log(`    ${hanCount(text)} 字  ${text}`);
}

// 刪短之後，這些句子一個都不能不見（少了就代表規則被講掉了）。
const MUST_KEEP = [
  ['member.js', [
    '填名字就能繼續使用',
    '打名字就會回來',
    '還差同工在後台按「確認」',
    '不用再填名字',
    '截止前可以收回來改',
    '放出來後那一票還在',
    '我的身份',
    '位置只用來確認你在教會範圍內',
  ]],
  ['admin.js', [
    '至少要留一位',
    '最多三位',
    '只有最高管理員',
    '有人投過了',
    '匯出 CSV',
    '收回來改',
    '先算給你看',
    '不是剛輸入的新密碼',
    '不會定時發',
  ]],
  ['bible.js', [
    '從上次那節繼續',
    '不會重頭',
    '這一頁不用按按鈕',
  ]],
  ['push.js', [
    '同意接收',
    '重新檢查',
    '允許',
  ]],
  ['api.js', [
    '再試一次',
    '位置',
    '最高管理員',
  ]],
  ['install.js', [
    '在瀏覽器打開',
    '加入主螢幕',
    '註冊',
  ]],
];

for (const [file, phrases] of MUST_KEEP) {
  const source = guardFs.readFileSync(guardDir + file, 'utf8');
  for (const phrase of phrases) check(`${file} 保留了「${phrase}」`, source.includes(phrase), true);
}

// 2026-11-13 使用者反應「我是新人的話只能填名字，不能填身份」：那一欄原本收在
// 「我是第一次來」的 details 裡，而且排在「開始使用」下面，第一次來的人找不到。
// 這四條把「攤開、排在按鈕上面、仍是選填」鎖住，以後再收合就會被擋。
const registerSrc = stripComments(guardFs.readFileSync(guardDir + 'member.js', 'utf8'));
check('註冊頁不再用「我是第一次來」收合身份', registerSrc.includes('我是第一次來'), false);
check('註冊頁的身份那一欄寫明是選填', registerSrc.includes('你的身份（選填）'), true);
check('身份排在「開始使用」之前送出去', registerSrc.indexOf('你的身份（選填）') < registerSrc.indexOf('box.append(submit'), true);
check('註冊頁照樣講「沒選也能用、同工能補」', registerSrc.includes('沒選也可以，同工之後能幫你補'), true);

// ---- 個人頁（2026-11-25）：畫面本體 ----
// 檢查工具欄五格、五張卡都在，而且該由伺服器說話的地方頁面不自己判斷。
const profileSrc = stripComments(guardFs.readFileSync(guardDir + 'member.js', 'utf8'));
// 只量工具欄那一個函式：『代禱』『聖經』在別處也出現在類似的成對寫法裡，全檔數會數到七格。
const dockStart = profileSrc.indexOf('function bottomNavigation');
const dockSrc = profileSrc.slice(dockStart, profileSrc.indexOf('\n}', dockStart));
check('工具欄有「個人」這一片，而且排在「首頁」左邊',
  dockSrc.indexOf("['profile', '個人']") < dockSrc.indexOf("['home', '首頁']"), true);
check('工具欄五格湊齊', (dockSrc.match(/\['(?:profile|home|prayer|bible|notices)', '[^']*'\]/g) ?? []).length, 5);
check('工具欄那一排的順序是個人、首頁、代禱、聖經、通知',
  dockSrc.includes("const DOCK = ['profile', 'home', 'prayer', 'bible', 'notices']"), true);
check('頂欄這一頁叫「個人」', profileSrc.includes("profile: '個人'"), true);
for (const [label, text] of [['個人資料', "card('個人資料'"], ['讀經進度', "card('讀經進度'"],
  ['修改密碼', "card('修改密碼'"], ['刪除帳號', "card('刪除帳號'"], ['登出', "card('登出'"]]) {
  check(`個人頁有「${label}」那一張卡`, profileSrc.includes(text), true);
}
check('讀經進度那顆按下去到 plan 那一頁', profileSrc.includes("addEventListener('click', () => openSection('plan'))"), true);
check('個人資料是打到伺服器的 member-profile', profileSrc.includes("api('member-profile'"), true);
check('刪帳號是打到伺服器的 account-delete', profileSrc.includes("api('account-delete'"), true);
check('登出那顆清掉這一台手機記住的名字', profileSrc.includes("go.addEventListener('click', () => switchAway())"), true);
// 2026-11-25 他點名不要這兩句（「這一組只有你和同工看得到」、「這一欄是保護你的帳號，不是教會密碼。」），
// 兩張密碼卡和註冊頁都拿掉了；這兩條把它鎖住，以後別再順手寫回去。
check('密碼那兩張卡不再講「只有你和同工看得到」', profileSrc.includes('只有你和同工看得到'), false);
check('註冊頁那欄不再講「這一欄是保護你的帳號」', profileSrc.includes('這一欄是保護你的帳號'), false);
// 2026-11-25 同一輪他對著刪除帳號那格說「就是一個按鈕，不用解釋這麼多」：
// 按鈕就叫「刪除帳號」，上面那句「無法復原」和展開後那句「名下有孩子」都拿掉。
const deleteStart = profileSrc.indexOf('function profileDeleteCard');
const deleteSrc = profileSrc.slice(deleteStart, profileSrc.indexOf('\n}', deleteStart));
check('刪除帳號那一格就是一顆按鈕叫「刪除帳號」', deleteSrc.includes("el('summary', null, '刪除帳號')"), true);
check('刪除帳號那一格不再加說明', /el\('p'[^\n]*(無法復原|名下有孩子)/.test(deleteSrc), false);
check('刪除帳號還是要把名字再打一次才送得出去', deleteSrc.includes('confirmName: name.value'), true);
check('刪帳號伺服端那三道牆沒有被文案改動動到',
  guardFs.readFileSync(new URL('../functions/handler.mjs', import.meta.url), 'utf8')
    .includes("gate('self_delete')"), true);
// 同一輪他對著登出那一格講了同樣的話，鎖法跟刪除帳號一樣。
const logoutStart = profileSrc.indexOf('function logoutCard');
const logoutSrc = profileSrc.slice(logoutStart, profileSrc.indexOf('\n}', logoutStart));
check('登出那一格就是一顆按鈕叫「登出」', logoutSrc.includes("el('button', 'ghost', '登出')"), true);
check('登出那一格不再加說明', logoutSrc.includes("el('p'"), false);
// 2026-11-25 他對著會友手機端說「同工管理後台這個按鈕只要出現在首頁的最下面就好，
// 其他地方都不要出現」——鎖法：整個 member.js 只留一處後台入口，且那一處包在 home 的條件裡。
const footerStart = profileSrc.indexOf('function footerLinks');
const footerSrc = profileSrc.slice(footerStart, profileSrc.indexOf('\n}', footerStart));
check('首頁最下面那一顆仍叫「同工管理後台」', footerSrc.includes('同工管理後台'), true);
check('那一顆只有首頁這一刻才畫', footerSrc.includes("if (section === 'home')"), true);
check('會友端全站只剩這一處後台入口',
  (profileSrc.match(/'\/admin\.html'/g) || []).length, 1);
check('等待同工確認那一頁不再放後台入口',
  (() => {
    const start = profileSrc.indexOf('function renderAwaiting');
    return profileSrc.slice(start, profileSrc.indexOf('\n  root.append(box)', start)).includes('/admin.html');
  })(), false);
check('非首頁那一列空著不撐出空白',
  guardFs.readFileSync(guardDir + 'app.css', 'utf8').includes('.foot-links:empty'), true);
// 2026-11-25 同一輪他對著讀經進度那張卡說「個介紹不用講」：下面那句「按這一列就到…」拿掉，
// 「今日讀經」那一列和完成率照舊留著（他點名要看到的就是這兩樣）。
const planCardStart = profileSrc.indexOf('function profilePlan()');
const planCardSrc = profileSrc.slice(planCardStart, profileSrc.indexOf('\n}', planCardStart));
check('讀經進度那張卡不再寫「按這一列就到」', planCardSrc.includes('按這一列就到'), false);
check('讀經進度那張卡仍有「今日讀經」與完成率',
  planCardSrc.includes('今日讀經') && planCardSrc.includes('完成率'), true);
for (const [code, text] of [['invalid_gender', '性別請從男、女之中選一個'], ['invalid_baptized', '受洗與否請從'],
  ['gender_locked', '性別只能選一次'], ['baptized_locked', '受洗與否只能選一次'],
  ['delete_name_mismatch', '名字和名單上的不一樣'], ['delete_needs_password', '請先打對你現在那組密碼'],
  ['member_has_children_self', '名下還有孩子']]) {
  check(`api.js 有 ${code} 的人話`, guardFs.readFileSync(guardDir + 'api.js', 'utf8').includes(text), true);
}

// 2026-11-25 他把性別與受洗歸到跟姓名、身份同一規矩：「只能選一次，發送出去之後，
// 除非同工同意，不然不可以改。」下面鎖的是這四件事都還在原處。
const handlerSrc = guardFs.readFileSync(new URL('../functions/handler.mjs', import.meta.url), 'utf8');
const adminSrc = guardFs.readFileSync(guardDir + 'admin.js', 'utf8');
check('伺服器那兩道「只能選一次」的牆還在',
  ['gender_locked', 'baptized_locked'].every((code) => handlerSrc.includes(`fail('${code}', 403)`)), true);
check('後台有 admin/member-profile 這條，改得動也清得掉',
  handlerSrc.includes("action === 'admin/member-profile'")
    && !handlerSrc.slice(handlerSrc.indexOf("action === 'admin/member-profile'")).includes('gender_locked'), true);
check('會友端選過以後那一列只剩答案，不再畫膠囊',
  profileSrc.includes('genderLabel(member.gender)') && profileSrc.includes('baptizedLabel(member.baptized)'), true);
check('個人資料卡那句寫明這四樣要找同工', profileSrc.includes('姓名、性別、受洗與身份要改，請找同工。'), true);
check('後台名單有「性別・受洗」這一欄', adminSrc.includes("el('th', null, '性別・受洗')"), true);
check('後台這一欄走的是admin/member-profile', adminSrc.includes("api('admin/member-profile'"), true);
// 2026-11-26 他在新機打開後台：打了名字與密碼只出現「後台密碼還沒有設定，請先在首頁完成設定」，
// 首頁卻什麼都沒有。原因是 admin/claim 這條路只在伺服器那邊，畫面從來沒有一顆按鈕按得到它；
// 舊站是建站當下就設好所以沒露過洞。新機的密碼欄刻意留空，沒有這張表就等于把後台鎖死。
const firstRunSrc = guardFs.readFileSync(guardDir + 'member.js', 'utf8');
check('後台有第一次設定密碼這張表（打 admin/claim）',
  /function renderSetup/.test(adminSrc) && /api\('admin\/claim', \{ body: \{ passcode: value \} \}\)/.test(adminSrc), true);
check('伺服器一說還沒設密碼，後台就換成這張表而不是只印紅字',
  (adminSrc.match(/=== 'admin_not_configured'/g) ?? []).length >= 2, true);
check('這張表只出現在後台，會友首頁沒有它', firstRunSrc.includes('admin/claim'), false);
check('設定時要連打兩次一樣、少於 8 碼不送出',
  adminSrc.includes('兩次打的不一樣') && adminSrc.includes("messageFor('invalid_passcode')"), true);
// 他點「同工管理後台」進來的那一瞬間就要看到這張表，不是先打一組註定無效的密碼才換畫面。
// 問的是 admin/session：還沒設定時伺服器先回 admin_not_configured（比對密碼之前就先擋），
// 設好之後沒帶密碼只會回 admin_unauthorized，所以不會把已經有密碼的機器誤顯示成第一次。
check('第一次進來（手機裡還沒有密碼）就先問一次，直接給設定畫面',
  /if \(!passcode\) \{[\s\S]{0,400}await api\('admin\/session'\)[\s\S]{0,200}renderSetup\(\)/.test(adminSrc), true);
check('那一問遇到網路不通就退回一般登入，不會卡住',
  /if \(!passcode\) \{[\s\S]{0,500}renderLogin\(\);\n    return;/.test(adminSrc), true);
// 同一天的第二個死局：名單有 super、super_hash 卻沒搬過來，伺服器仍當制度已啟動，
// 於是最高管理員這一級永遠進不去，第一次指派又被擋。這一條守的是「啟動」的定義。
check('「這一級啟動了沒有」同時看名單與那一組密碼',
  /const claimed = found\.supers\.length > 0 && Boolean\(s\.super_hash\);/.test(handlerSrc), true);
check('第一次指派那一條仍是看啟動與否，不是看名單',
  /if \(staff\.claimed\) return fail\('super_already_configured', 403\);/.test(handlerSrc), true);
check('指派這張卡把名單上已是最高管理員的人排在最前面',
  adminSrc.includes("const named = new Set(members.filter((m) => m.role === 'super').map((m) => m.id))")
    && /candidates\.sort\(\(a, b\) => Number\(named\.has\(b\.id\)\)/.test(adminSrc), true);
check('這種機器上會先講清楚：是這一臺還沒有那一組密碼',
  adminSrc.includes('這一臺主機還沒有那一組密碼'), true);
// 2026-11-26 他要的第二件事：最高管理員那一組密碼只能給名單上掛這個職務的名字用。
// 原本的規矩是「密碼與職務取較低層」，所以別人誤打這組密碼也會以較低身分進來，畫面上看不出不對。
// 現在只有最上面這一級改成一進門就擋（另外兩組仍取較低層，同工拿管理密碼進來照舊只看打卡）。
check('伺服器那一刀在算完全身之後、放行之前',
  /if \(passwordTier === 'super' && capTier !== 'super'\) \{\s*return refused\(ip, 'super_role_mismatch'/.test(handlerSrc), true);
check('這一句講的是「改用你自己的密碼」',
  guardFs.readFileSync(guardDir + 'api.js', 'utf8')
    .includes("super_role_mismatch: '這組是最高管理員密碼，只給擔任這個職務的名字用；請改用你自己的密碼。'"), true);
// 2026-11-25 他把手機上的名單拍回來：五欄排不下，姓名與註冊日期被擠到畫面外，只剩「狀態」要左右拖。
// 修法只動排版——這一張表掛上 roster 這個 class，窄螢幕由 app.css 改成一位一小卡；資料與路徑一吋未改。
// 隔一會兒他補了一句「是資訊重疊」：量出來真正的源頭是 table select { width: 100% }——同一格放兩顆下拉
// 就各佔滿整格（那一格 180，兩顆各 168），第二顆直接畫到隔壁「狀態」欄上面。這一條手機桌面都會中。
const cssSrc = guardFs.readFileSync(guardDir + 'app.css', 'utf8');
check('名單那一張表掛上了 roster 這個 class', adminSrc.includes("el('table', 'roster')"), true);
check('窄螢幕把名單每一列改成一小卡', cssSrc.includes('table.roster { display: block; }'), true);
check('手機上身份／性別・受洗／狀態各佔一行並留小標題',
  ['content: \'身份\'', 'content: \'性別・受洗\'', 'content: \'狀態\'']
    .every((line) => cssSrc.includes(line)), true);
check('這一小卡只在手機尺寸生效（桌面仍是原本那張表）',
  cssSrc.includes('@media (max-width: 560px) {\n  table.roster { display: block; }')
  && cssSrc.includes('.roster tr:first-child { display: none; }'), true);
check('其他那幾張表不受影響（左右拖的容器照舊留著）', cssSrc.includes('.scroll { overflow-x: auto; }'), true);
// 「資訊重疊」這一條是真正的病頭：兩顆下拉一定要先放進 .pickrow 這一層，CSS 才分得出來它們是同格的。
check('名單那一格有兩顆下拉時放進 pickrow 這一層', adminSrc.includes("el('div', 'pickrow')"), true);
check('pickrow 裡的下拉不再佔滿整格', cssSrc.includes('.pickrow select { width: auto;'), true);
check('兩顆下拉從 84px 起伸、排不下才換行（就不會蓋出格子外）',
  cssSrc.includes('flex: 1 1 84px; min-width: 84px; max-width: 100%;'), true);
check('只有一顆下拉的格子仍撐滿（直系那一顆才撐，兩顆並排的交給 pickrow）',
  cssSrc.includes('.roster td > select { min-width: 0; flex: 1 1 90px; }'), true);
check('姓名那一格留了最小寬 0，洋名換行不頂到註冊日期',
  cssSrc.includes('grid-template-columns: minmax(0, 1fr) auto')
  && cssSrc.includes('.roster td:nth-child(1) { min-width: 0; overflow-wrap: break-word; }'), true);

const failed = results.filter(([state]) => state === 'FAIL');
for (const [state, name, got] of results) console.log(`${state}  ${name}  ->  ${got}`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);

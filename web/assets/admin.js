import {
  api, uploadSlide, downloadCsv, downloadRateCsv, downloadVoteCsv, getPosition, setAdminIdentity,
  messageFor, el, formatClock, formatDate, localDate,
  formatServiceDate, pullToRefresh, CATEGORIES, categoryLabel,
  GENDERS, genderLabel, baptizedLabel,
  SERVICES, serviceShort, BIBLE_BOOKS, bookName, voteUnitNoun,
} from './api.js';

const root = document.getElementById('app');
const PASSCODE_KEY = 'vineyard.adminPasscode';
const IDENTITY_KEY = 'vineyard.adminIdentity';
const KIND_KEY = 'vineyard.reportServiceKind';

// Staff bounce between the member page and the back office during a service, so
// the code stays on this device until somebody taps 退出後台 — but that also
// means whoever holds the phone can open the back office, which is why shared
// devices must sign out.
let passcode = localStorage.getItem(PASSCODE_KEY) || '';
// Which of the two passwords this device got in with. The server answers that on
// login and re-checks it on every request, so the value here only decides what
// to draw — never what is allowed.
let tier = null;
// 最高管理員制度：這一台手機記住的名字（每一趟都要跟著密碼一起送出去），
// 還有伺服器回來的「你是哪一級」與「制度啟動了沒有」。這些只決定畫面上有哪些頁，
// 改了這裡也提不了權限——後端每一條 admin/ route 都重新查過密碼、名字與角色。
let identity = localStorage.getItem(IDENTITY_KEY) || '';
let role = null;
let claimed = true;
let actorName = null;
// 最高管理員一對一指定的結果（伺服器每一趟都重算，這裡只拿來決定畫哪幾頁）：
// granted＝這位有沒有被特別勾過、caps＝勾了哪幾項、role2＝第二個身分。
let granted = false;
let caps = null;
let role2 = '';
setAdminIdentity(identity);
let tab = 'week';
let weekDate = null;
let backfillBusy = false;
// Which gathering every report is currently looking at. The two are never mixed:
// a Sunday row and a Friday row are separate attendance.
let serviceKind = pickService(localStorage.getItem(KIND_KEY)).value;
// Whatever month or year the staff last looked at stays put while they move
// between tabs, so the rate page does not reset on every visit.
let ratePeriod = null;
let rateKind = 'month';
// Which month the 活動行事曆 page is showing.
let eventMonth = null;
// 「讀經計畫」這一頁的狀態：看哪一份計畫、表單開著誰（null／'new'／計畫 id）、
// 進度表的搜尋與篩選與排序、現在打開的是哪一個人的每日歷史、以及那個人展開到哪一天。
// 放在模組層，換頁再回來時都還在，跟 serviceKind、weekDate、calendarMonth 一樣。
let planSel = null;
let planFormKey = null;
let planQuery = '';
let planOnlyTodo = false;
let planSort = '';
let planMember = null;
let planDay = null;
// 表單那一批控件存在模組層，整頁重畫時把同樣的節點搬回去，同工剛打好的字才不會不見。
let planNodes = null;
// 同一刻只讓一個寫入跑：連按兩下不會送出兩次，按鈕自己也會在送出的時候 disable。
let planWriting = false;
// 會友名單那三段說明：同工真的動到那一個控件才亮出來，亮過就留在這一台手機的
// 這一頁，不會因為按了「停用」之後重畫名單又縮回去。
const rosterHintsSeen = { identity: false, active: false, delete: false };

function pickService(value) {
  return SERVICES.find((item) => item.value === value) ?? SERVICES[0];
}

// The two-way switch that keeps 主日 and 禱告會 apart in every report.
function meetingToggle() {
  const bar = el('div', 'row');
  for (const item of SERVICES) {
    const node = button(item.label, serviceKind === item.value ? 'small' : 'small ghost');
    node.addEventListener('click', () => {
      if (serviceKind === item.value) return;
      serviceKind = item.value;
      localStorage.setItem(KIND_KEY, serviceKind);
      // A date picked in the other gathering's calendar is not this one's week.
      weekDate = null;
      render();
    });
    bar.append(node);
  }
  return bar;
}

function defaultPeriod(kind) {
  return kind === 'month' ? taipeiToday().slice(0, 7) : taipeiToday().slice(0, 4);
}

function card(title, en) {
  const box = el('section', 'card');
  const heading = el('h2', null, title);
  if (en) heading.append(el('span', 'en', en));
  box.append(heading);
  return box;
}

function field(labelText, node) {
  const wrap = el('div');
  const label = el('label', null, labelText);
  if (node.id) label.htmlFor = node.id;
  wrap.append(label, node);
  return wrap;
}

function input(id, value, options = {}) {
  const node = el('input');
  node.id = id;
  if (value !== undefined) node.value = value;
  Object.assign(node, options);
  return node;
}

function button(label, className) {
  const node = el('button', className, label);
  node.type = 'button';
  return node;
}

// 2026-11-27 起後台只有兩種職務：最高管理員，以及共用同一組密碼的同工。
// 「同工」預設只看會友名單，「打卡同工」預設只做打卡；兩者的差別也能由最高管理員逐項勾。
const ROLE_LABELS = { super: '最高管理員', manager: '同工', checker: '打卡同工' };
const roleLabel = (value) => ROLE_LABELS[value] ?? '未指派';

// 最高管理員可以對「這一個人」勾的那幾項，跟伺服器的 CAPABILITIES 同一份 key、同一個順序。
// 第三個欄位是他勾到這一項時會多出哪幾頁（只拿來畫頁面清單）。
// 真正的放行在伺服器：這裡少畫一顆按鈕只是不讓人白按，改了這裡也開不了任何權限。
const CAPS = [
  ['checkin', '聚會出席與補打卡', ['week']],
  ['members', '看會友名單（只能看）', ['members']],
  ['approve', '確認新註冊的會友', ['members']],
  ['notices', '發與改最新消息', ['news']],
  ['push', '推播一則消息', ['news']],
  ['votes', '辦投票', ['votes']],
  ['events', '活動行事曆', ['events']],
  ['prayers', '代禱事項', ['prayers']],
  ['slides', '首頁輪播', ['slides']],
  ['stats', '月度統計與打卡率', ['month', 'rate']],
  ['export', '匯出檔案（CSV）', ['month', 'rate']],
];
const capLabel = (key) => CAPS.find(([one]) => one === key)?.[1] ?? key;
const tabsOfCaps = (list) => new Set((list ?? []).flatMap((key) => CAPS.find(([one]) => one === key)?.[2] ?? []));
// 沒被特別勾過時這一級預設能做的事（跟伺服器 ROLE_DEFAULT_CAPS 同一份）。
// 2026-11-27 他重新講過：「一般打卡同工只能做打卡的功能，同工只能看到會員名單」。
const DEFAULT_CAPS = { checker: ['checkin'], manager: ['members'] };

// 2026-11-27 他把原本十七種「要再打一次密碼」壓成三種最危險的：改或設密碼、
// 加退／移交最高管理員、刪除會友帳號。這個視窗只負責取得輸入，
// 比對在伺服器的 CONFIRM_ACTIONS；按「取消」或點外面就當做什麼都沒做，一律不會寫進資料庫。
// 用推播那一套已有的樣式，免得為一個視窗再添一份 CSS。
function askConfirm(title, note) {
  return new Promise((resolve) => {
    const backdrop = el('div', 'push-sheet');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', title);
    const box = el('section', 'push-sheet-card');
    const done = (value) => {
      backdrop.remove();
      resolve(value);
    };
    const code = input('confirm-pass', '', { type: 'password', autoComplete: 'off' });
    const ok = button('確定');
    const cancel = button('取消', 'ghost');
    ok.addEventListener('click', () => {
      const value = code.value.trim();
      if (!value) {
        code.focus();
        return;
      }
      done(value);
    });
    cancel.addEventListener('click', () => done(null));
    code.addEventListener('keydown', (event) => { if (event.key === 'Enter') ok.click(); });
    box.append(el('h2', null, title), el('p', null, note), field('你現在用來進入後台的這組密碼', code), ok, cancel);
    backdrop.append(box);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) done(null); });
    root.append(backdrop);
    code.focus();
  });
}

// 代會友設一組新密碼：只問要設的那一組。2026-11-27 起這一條不再要求當場再打一次自己的密碼
// （他點名要的是「不要一直叫我重打密碼」），每一趟照舊寫進「操作紀錄」。
// 和上面同一套樣式與行為：按「取消」或點外面就什麼都不做，輸入也不會進資料庫。
function askPassSet(name) {
  return new Promise((resolve) => {
    const backdrop = el('div', 'push-sheet');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', `代 ${name} 設一組新密碼`);
    const box = el('section', 'push-sheet-card');
    const done = (value) => {
      backdrop.remove();
      resolve(value);
    };
    const fresh = input('set-pass', '', { type: 'password', autoComplete: 'off', maxLength: 16 });
    const ok = button('確定');
    const cancel = button('取消', 'ghost');
    const warn = el('p', 'error');
    warn.hidden = true;
    ok.addEventListener('click', () => {
      const value = fresh.value.trim();
      if (value.length < 8 || value.length > 16) {
        warn.hidden = false;
        warn.textContent = '替他設的這一組要 8 到 16 碼。';
        fresh.focus();
        return;
      }
      done({ password: value });
    });
    cancel.addEventListener('click', () => done(null));
    fresh.addEventListener('input', () => { warn.hidden = true; });
    fresh.addEventListener('keydown', (event) => { if (event.key === 'Enter') ok.click(); });
    box.append(el('h2', null, `代 ${name} 設一組新密碼`),
      el('p', null, '要有大寫英文、小寫英文，也要有數字。'),
      el('p', null, '設好立刻生效，舊的那一組同時失效。'),
      field('新的密碼', fresh), warn, ok, cancel);
    backdrop.append(box);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) done(null); });
    root.append(backdrop);
    fresh.focus();
  });
}

// The phones in this church turn a time box into a 1–12 dial and a date box into
// a wheel of numbers, so 同工 could not type 19:30 at all. Every clock, date and
// month field below is a plain box they fill in, and these readers are forgiving
// about how it is written (19:30, 19.30, 1930, 9:5, 2026/10/18, 10/18).
function clockBox(id, value, placeholder = '例如 19:30') {
  return input(id, value, { inputMode: 'numeric', maxLength: 5, placeholder, autoComplete: 'off' });
}

function dateBox(id, value) {
  return input(id, value, { inputMode: 'numeric', maxLength: 10, placeholder: '例如 2026-10-18', autoComplete: 'off' });
}

function monthBox(id, value) {
  return input(id, value, { inputMode: 'numeric', maxLength: 7, placeholder: '例如 2026-10', autoComplete: 'off' });
}

// The church's calendar day, not the phone's UTC day: Taipei mornings still look
// like yesterday in UTC.
function taipeiToday() {
  return taipeiStamp().slice(0, 10);
}

function taipeiStamp(at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`;
}

// Voting windows are stored as Taipei wall-clock text, so the helper adds minutes
// to a "YYYY-MM-DD HH:MM" stamp and hands back the same shape. +08:00 is written
// out because Taipei has no daylight saving to worry about.
function shiftFrom(stamp, minutes) {
  const parse = (value) => Date.parse(`${value.replace(' ', 'T')}:00+08:00`);
  const parsed = parse(stamp);
  const base = Number.isNaN(parsed) ? parse(taipeiStamp()) : parsed;
  return taipeiStamp(new Date(base + minutes * 60000));
}

function readClock(node) {
  let raw = String(node.value).trim().replace(/[：.．\-]/g, ':');
  if (/^\d{3,4}$/.test(raw)) raw = `${raw.padStart(4, '0').slice(0, 2)}:${raw.slice(-2)}`;
  const found = raw.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!found) return null;
  const hour = Number(found[1]);
  const minute = Number(found[2]);
  if (hour > 23 || minute > 59) return null;
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  node.value = clock;
  return clock;
}

function readDate(node) {
  let raw = String(node.value).trim().replace(/[/.年月]/g, '-').replace(/日/g, '').replace(/-{2,}/g, '-').replace(/-$/, '');
  if (/^\d{1,2}-\d{1,2}$/.test(raw)) raw = `${taipeiToday().slice(0, 4)}-${raw}`;
  if (/^\d{8}$/.test(raw)) raw = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  const found = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!found) return null;
  const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3])];
  if (year < 2000 || year > 2999) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() + 1 !== month || probe.getUTCDate() !== day) return null;
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  node.value = date;
  return date;
}

function readMonth(node) {
  let raw = String(node.value).trim().replace(/[/.年月]/g, '-').replace(/日/g, '').replace(/-{2,}/g, '-').replace(/-$/, '');
  if (/^\d{1,2}$/.test(raw)) raw = `${taipeiToday().slice(0, 4)}-${raw}`;
  const found = raw.match(/^(\d{4})-(\d{1,2})$/);
  if (!found) return null;
  const month = Number(found[2]);
  if (month < 1 || month > 12) return null;
  const stamp = `${found[1]}-${String(month).padStart(2, '0')}`;
  node.value = stamp;
  return stamp;
}

// el() only takes one text child, so a row of several nodes needs this helper.
function group(className, ...nodes) {
  const wrap = el('div', className);
  wrap.append(...nodes);
  return wrap;
}

function showError(node, code) {
  node.replaceChildren(el('p', 'error', messageFor(code)));
}

// One row of 「label 9」 counts, used by the roster, the week report and the
// rate page so the three agree on what a headcount looks like.
function chipRow(items) {
  const wrap = el('div', 'totals');
  for (const [text, value] of items) {
    const node = el('span');
    node.append(text + ' ');
    node.append(el('b', null, String(value)));
    wrap.append(node);
  }
  return wrap;
}

function identityCount(rows) {
  const count = (value) => rows.filter((row) => (value === null ? !row.category : row.category === value)).length;
  return [['總數', rows.length], ...CATEGORIES.map((item) => [item.label, count(item.value)]), ['未選', count(null)]];
}

// 同一個後台、兩組密碼：最高管理員那一組看得到全部頁面（含人員與權限、操作紀錄），
// 同工那一組只看到「各人能做什麼」那張卡上勾過的那幾頁
// （沒勾過就是這一級的預設，見 DEFAULT_CAPS）。這裡少畫幾頁只是不讓人白按；
// 真的擋掉其他動作的是伺服器那份 route 清單。
const TABS = [
  ['week', '聚會出席'], ['month', '月度統計'], ['rate', '打卡率'], ['members', '會友名單'],
  ['roles', '人員與權限'], ['slides', '首頁輪播'], ['news', '最新消息'], ['events', '活動行事曆'],
  ['prayers', '代禱事項'], ['votes', '投票'], ['plans', '讀經計畫'], ['settings', '教會設定'],
  ['activity', '人員動態'], ['logs', '操作紀錄'],
];

// 只有最高管理員碰得到的頁面：這一排不在「各人能做什麼」的目錄裡，誰都勾不到。
const SUPER_TABS = new Set(['roles', 'logs', 'activity', 'plans', 'settings']);

// 這位目前生效的能力清單（caps 是伺服器算好回傳的：勾過就照勾的，沒勾過就是這一級的預設）。
const myCaps = () => caps ?? DEFAULT_CAPS[role] ?? [];
// 「這一項我能不能做」——最高管理員永遠能；制度還沒啟動時共用的同工密碼也能
// （否則第一次指派與設定密碼在畫面上沒有入口）；啟動之後照那份能力清單。
const can = (key) => tier === 'super' || !claimed || myCaps().includes(key);

// 這一台手機上出現的頁面，就是這個名字用密碼進得來、伺服器也放行那些。
// 還沒指派最高管理員之前先全開，否則第一次指派沒有人做得了。
const allowedTabs = () => TABS.filter(([key]) => {
  if (tier === 'super' || !claimed) return true;
  if (SUPER_TABS.has(key)) return false;
  return tabsOfCaps(myCaps()).has(key);
});

function tabs() {
  const bar = el('nav', 'tabs');
  const items = allowedTabs();
  if (!items.some(([key]) => key === tab)) tab = items[0]?.[0] ?? 'week';
  for (const [key, label] of items) {
    const node = button(label);
    node.setAttribute('aria-selected', String(tab === key));
    node.addEventListener('click', () => { tab = key; render(); });
    bar.append(node);
  }
  return bar;
}

// ------------------------------------------------------------------ 聚會出席
const STAFF_KEY = 'vineyard.staffMemberId';

// One-line result of the tap that just wrote a row. The week view prints it once
// and clears it, so the numbers on the page and the message always agree.
let flash = '';

// Staff serve the desk but are attendees too. Since 2026-10-18 the church's own
// staff decides who was present and for which gathering, so this tap needs no
// GPS and no open window — the passcode and the audit line are the control.
function staffCard(host, week) {
  // 這一欄只需要名字和編號，而「聚會出席」這一頁本來就把全部名單傳回來了，所以不再
  // 另外查會友名單：同工那組密碼沒被勾過時，進得來的 route 只有預設那幾條。
  const members = [...week.present, ...week.absent].filter((m) => m.active && !m.guardian_id);
  const box = card('同工打卡', 'STAFF');
  host.append(box);
  if (!members.length) {
    box.append(el('p', 'empty', '名單裡還沒有可用的會友。同工請先到首頁用名字註冊，註冊好再回到這裡。'));
    return;
  }

  const pick = el('select');
  for (const m of members) {
    const opt = el('option', null, m.name);
    opt.value = m.id;
    pick.append(opt);
  }
  const saved = localStorage.getItem(STAFF_KEY);
  if (saved && members.some((m) => m.id === saved)) pick.value = saved;

  const go = button('為我自己打卡', 'small');
  const feedback = el('p', 'error');
  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = '送出中…';
    feedback.className = 'error';
    feedback.textContent = '';
    try {
      const result = await api('admin/checkin', {
        adminPasscode: passcode,
        body: { memberId: pick.value, serviceDate: week.serviceDate },
      });
      localStorage.setItem(STAFF_KEY, pick.value);
      flash = `${result.name}：${result.already ? `${result.serviceDate} 原本就有紀錄。` : `${result.serviceDate} 已打卡。`}`;
      render();
    } catch (error) {
      feedback.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '為我自己打卡';
    }
  });

  box.append(field('哪位同工', pick), go, feedback);
  box.append(el('p', 'notice', week
    ? `這一場是${week.serviceLabel} ${formatServiceDate(week.serviceDate)}。要看別週或另一場，用「主日／禱告會」再在「要看哪一天」打日期。每一場只記一筆。`
    : '每一場只記一筆。'));
}

async function viewWeek(host) {
  let data;
  try {
    data = await api('admin/week', {
      adminPasscode: passcode,
      params: { kind: serviceKind, ...(weekDate ? { serviceDate: weekDate } : {}) },
    });
  } catch (error) {
    showError(host, error.code);
    return;
  }
  weekDate = data.serviceDate;

  staffCard(host, data);

  const box = card(`${data.serviceLabel}｜${formatServiceDate(data.serviceDate)}`, 'WEEK');
  box.append(meetingToggle());

  // 要翻到哪一天就寫數字，不再用「上一週／下一週」一顆顆按。
  const day = dateBox('week-date', data.serviceDate);
  const dayNote = el('p', 'error');
  const show = () => {
    const date = readDate(day);
    if (!date) {
      dayNote.textContent = '日期請打數字，例如 2026-10-18、20261018 或 10/18。';
      return;
    }
    // 先在這裡擋下週三這種日子：真的送出去，伺服器回錯誤時整頁會被換掉，
    // 同工連一個可以重打日期的格子都留不下。
    const [y, m, d] = date.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (!SERVICES.some((item) => item.weekday === weekday)) {
      dayNote.textContent = '聚會只有週日（主日）與週五（禱告會），請打這兩天的日期。';
      return;
    }
    dayNote.textContent = '';
    weekDate = date;
    render();
  };
  const go = button('看', 'small shrink');
  go.addEventListener('click', show);
  day.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') show();
  });
  box.append(group('row', field('要看哪一天', day), go), dayNote);

  const summary = el('div', 'meta');
  summary.append(
    el('span', null, '出席 '), el('b', null, String(data.present.length)),
    el('span', null, ' ｜ 未打卡 '), el('b', null, String(data.absent.length)),
    el('span', null, ' ｜ 有效會友 '), el('b', null, String(data.present.length + data.absent.length)),
  );
  box.append(summary);
  if (flash) {
    box.append(el('p', 'status open', flash));
    flash = '';
  }

  // Who actually showed up, in the groups the church keeps statistics by.
  if (data.present.length) {
    const chips = identityCount(data.present);
    chips[0] = [`本場${data.serviceShort}出席`, data.present.length];
    box.append(chipRow(chips));
  }

  // 禱告會只登記人數：no rate is worked out for it anywhere in the back office.
  if (data.serviceKind === 'friday') {
    box.append(el('p', 'notice', '禱告會只登記這一晚來了誰、來了多少人，不計算出席率。'));
  }

  const list = el('ul', 'list');
  if (!data.present.length) list.append(el('li', null, '這一場還沒有人打卡。'));
  for (const m of data.present) {
    const item = el('li');
    item.append(
      el('span', null, label(m)),
      el('span', 'tag on', m.distanceM === null
        ? `${formatClock(m.checkedInAt)} · 同工補登記`
        : `${formatClock(m.checkedInAt)} · ${m.distanceM} 公尺`),
    );
    list.append(item);
  }
  box.append(list);

  if (data.absent.length) {
    box.append(el('h3', null, '未打卡'));
    box.append(el('p', 'notice', '這一場沒有紀錄時，同工隨時按「幫他打卡」就能補。要換別週或另一場，先用上面的場次與日期按鈕。'));
    const feedback = el('p', 'error');
    const absentList = el('ul', 'list');
    for (const m of data.absent) {
      const item = el('li');
      item.append(el('span', null, label(m)));
      const back = button('幫他打卡', 'small ghost');
      back.addEventListener('click', () => backfill(back, m, feedback, data.serviceDate));
      item.append(back);
      absentList.append(item);
    }
    box.append(absentList, feedback);
  }
  host.append(box);
}

const label = (m) => (m.guardian_id ? `${m.name}（孩子）` : m.name);

// Back-filling is now the staff's own judgement (2026-10-18): no GPS read and no
// open window, so the passcode plus the audit line is what stands behind it.
async function backfill(node, m, feedback, serviceDate) {
  if (backfillBusy) return;
  backfillBusy = true;
  node.disabled = true;
  node.textContent = '送出中…';
  feedback.className = 'error';
  feedback.textContent = '';
  try {
    const result = await api('admin/checkin', { adminPasscode: passcode, body: { memberId: m.id, serviceDate } });
    flash = `${result.name} 已補登記（${serviceDate}）${result.already ? '：這一場原本就有紀錄。' : '。'}`;
    backfillBusy = false;
    render();
  } catch (error) {
    feedback.textContent = `${m.name}：${messageFor(error.code)}`;
    node.disabled = false;
    node.textContent = '幫他打卡';
  }
  backfillBusy = false;
}

// ----------------------------------------------------------------- 月度統計
async function viewMonth(host) {
  const month = taipeiToday().slice(0, 7);
  const box = card('月度出席統計', 'MONTH');
  box.append(meetingToggle());
  const picker = monthBox('f-month', month);
  const load = button('載入', 'small');
  const exportBtn = button('匯出 CSV', 'small ghost');
  const row = el('div', 'row');
  row.append(picker, load, exportBtn);
  box.append(row);
  const result = el('div');
  box.append(result);
  host.append(box);

  async function run() {
    const month = readMonth(picker);
    if (!month) {
      result.replaceChildren(el('p', 'error', `載入要先選月份，請寫 2026-10 這樣（也可以寫 2026/10），你打的「${picker.value}」不看。`));
      return;
    }
    result.replaceChildren(el('p', 'empty', '讀取中…'));
    try {
      const data = await api('admin/month', {
        adminPasscode: passcode,
        params: { month, kind: serviceKind },
      });
      if (!data.rows.length) {
        result.replaceChildren(el('p', 'empty', '這個月還沒有會友註冊。'));
        return;
      }
      if (!data.days.length) {
        result.replaceChildren(el('p', 'empty', `這個月沒有${data.serviceLabel}。`));
        return;
      }
      const table = el('table');
      const head = el('tr');
      head.append(el('th', null, '姓名'), el('th', null, '次數'));
      for (const day of data.days) {
        head.append(el('th', null, `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`));
      }
      table.append(head);
      for (const m of data.rows) {
        const tr = el('tr');
        tr.append(el('td', null, m.name), el('td', null, String(m.attended)));
        for (const day of data.days) {
          const hit = m.dates.includes(day);
          tr.append(el('td', hit ? 'mark' : null, hit ? 'V' : '·'));
        }
        table.append(tr);
      }
      const scroll = el('div', 'scroll');
      scroll.append(table);
      result.replaceChildren(el('p', 'notice', `這一欄只算${data.serviceLabel}，另一種聚會的紀錄不會混進來。`), scroll);
    } catch (error) {
      showError(result, error.code);
    }
  }

  load.addEventListener('click', run);
  exportBtn.addEventListener('click', () => {
    const month = readMonth(picker);
    if (!month) {
      result.replaceChildren(el('p', 'error', `匯出要先選月份，請寫 2026-10 這樣（也可以寫 2026/10），你打的「${picker.value}」不看。`));
      return;
    }
    downloadCsv(passcode, `${month}-01`, `${month}-31`, serviceKind)
      .catch((error) => showError(result, error.code));
  });
  await run();
}

// ----------------------------------------------------------------- 打卡率
// The question the reports could not answer before: not how many came, but how
// often this one person comes. The denominator is the Sundays they could have
// attended, which starts at their own sign-up and ends today.
// 禱告會 deliberately has no rate here — the church only counts who came, so this
// page is 主日 only and does not carry the gathering toggle.
async function viewRate(host) {
  const box = card('每人主日打卡率', 'ATTENDANCE RATE');
  box.append(el('p', 'notice', '這一頁只算主日。禱告會不算打卡率，只登記來了多少人，請到「聚會出席」。'));
  const picker = input('r-period', '', { inputMode: 'numeric', autoComplete: 'off' });
  const monthTab = button('看這一個月', 'small');
  const yearTab = button('看這一年', 'small ghost');
  const load = button('載入', 'small');
  const exportBtn = button('匯出 CSV', 'small ghost');
  const controls = el('div', 'row');
  controls.append(picker, load, exportBtn);
  const spans = el('div', 'row');
  spans.append(monthTab, yearTab);
  box.append(spans, controls);
  const result = el('div');
  box.append(result);
  host.append(box);

  if (!ratePeriod) ratePeriod = defaultPeriod(rateKind);

  function paintPicker() {
    monthTab.className = rateKind === 'month' ? 'small' : 'small ghost';
    yearTab.className = rateKind === 'year' ? 'small' : 'small ghost';
    if (rateKind === 'month') {
      picker.maxLength = 7;
      picker.placeholder = '月份，例如 2026-10';
      picker.value = /^\d{4}-\d{2}$/.test(ratePeriod) ? ratePeriod : defaultPeriod('month');
    } else {
      picker.maxLength = 4;
      picker.placeholder = '年份，例如 2026';
      picker.value = /^\d{4}$/.test(ratePeriod) ? ratePeriod : defaultPeriod('year');
    }
  }

  // One box for both periods: 2026-10 is a month, 2026 is a whole year.
  function readPeriod() {
    if (rateKind === 'year') {
      const raw = picker.value.trim().replace(/年/g, '');
      if (!/^\d{4}$/.test(raw)) return null;
      picker.value = raw;
      return raw;
    }
    return readMonth(picker);
  }

  async function run() {
    const period = readPeriod();
    if (!period) {
      result.replaceChildren(el('p', 'error', rateKind === 'year'
        ? `年份請打四位數字，例如 2026；你打的「${picker.value}」不看。`
        : `月份請寫 2026-10 這樣（也可以寫 2026/10 或只打 10）；你打的「${picker.value}」不看。`));
      return;
    }
    ratePeriod = period;
    result.replaceChildren(el('p', 'empty', '讀取中…'));
    try {
      const data = await api('admin/rate', {
        adminPasscode: passcode,
        params: { period, kind: 'sunday' },
      });
      if (!data.rows.length) {
        result.replaceChildren(el('p', 'empty', '這一期間還沒有已確認的會友。'));
        return;
      }
      const parts = [];
      const meeting = serviceShort(data.serviceKind);
      parts.push(el('p', 'notice', `${data.serviceLabel}：${formatDate(data.from)} 到 ${formatDate(data.to)}，這期間一共有 ${data.dayCount} 個${meeting}。每一個人只算他註冊之後的${meeting}。`));

      parts.push(chipRow([
        ['總人數', data.totalMembers],
        ['兒童', data.headcount.child],
        ['青年', data.headcount.youth],
        ['大人', data.headcount.adult],
        ['未選', data.headcount.unset],
        ['全堂打卡率', `${data.overallRate}%`],
      ]));
      parts.push(chipRow(CATEGORIES.map((item) => [`${item.label}打卡率`, `${data.groupRates[item.value]}%`])));

      const table = el('table');
      const head = el('tr');
      head.append(el('th', null, '姓名'), el('th', null, '身份'), el('th', null, `可參加${meeting}`), el('th', null, `有來${meeting}`), el('th', null, '打卡率'));
      table.append(head);
      for (const row of data.rows) {
        const tr = el('tr');
        tr.append(
          el('td', null, row.name),
          el('td', null, categoryLabel(row.category)),
          el('td', null, String(row.eligible)),
          el('td', null, String(row.attended)),
          el('td', row.rate >= 60 ? 'mark' : null, `${row.rate}%`),
        );
        table.append(tr);
      }
      const scroll = el('div', 'scroll');
      scroll.append(table);
      parts.push(scroll);
      parts.push(el('p', 'notice', `打卡率＝有來的${meeting} ÷ 可參加的${meeting}。剛註冊的人可算的場次少，比率跳很大是正常的。`));
      parts.push(el('p', 'notice', '這一頁只有主日。按「匯出 CSV」下載這一張表，再用 Google 試算表開啟就能自己加圖或排順序。'));
      result.replaceChildren(...parts);
    } catch (error) {
      showError(result, error.code);
    }
  }

  monthTab.addEventListener('click', () => { rateKind = 'month'; paintPicker(); run(); });
  yearTab.addEventListener('click', () => { rateKind = 'year'; paintPicker(); run(); });
  load.addEventListener('click', run);
  picker.addEventListener('change', run);
  exportBtn.addEventListener('click', () => {
    const period = readPeriod();
    if (!period) {
      result.replaceChildren(el('p', 'error', '匯出要先填對期間（月份 2026-10 或年份 2026）。'));
      return;
    }
    downloadRateCsv(passcode, period, 'sunday').catch((error) => showError(result, error.code));
  });
  paintPicker();
  await run();
}

// ----------------------------------------------------------------- 會友名單
// A name that arrived through the public registration page waits here until a
// staff member taps 確認 — that one tap is what keeps the roster to our own people.
function waitingBox(rows, all, host, reload, readOnly = false, allowDelete = true) {
  const box = el('div', 'waiting');
  box.append(el('h3', null, `待確認（${rows.length}）`));
  box.append(el('p', 'empty', readOnly
    ? '這些是自己註冊的，還不能打卡。要讓新人開始打卡，請最高管理員本人登入按「確認」。'
    : allowDelete
      ? '這些人是自己在手機上註冊的，還不能打卡。是教會的就按「確認」；不是的就按「刪除」。'
      : '這些人是自己在手機上註冊的，還不能打卡。是教會的就按「確認」；要刪帳號請找最高管理員。'));
  for (const m of rows) {
    const line = el('div', 'waiting-row');
    line.append(el('span', null, `${m.name}　${m.created_at.slice(0, 10)}`));
    if (readOnly) {
      box.append(line);
      continue;
    }
    const yes = button('確認', 'small');
    yes.addEventListener('click', async () => {
      yes.disabled = true;
      yes.textContent = '確認中…';
      try {
        await api('admin/member-approve', { adminPasscode: passcode, body: { memberId: m.id } });
        await reload(`${m.name} 已確認，他現在可以在手機上打卡了。`);
      } catch (error) {
        yes.disabled = false;
        yes.textContent = '確認';
        showError(box, error.code);
      }
    });
    line.append(yes);
    if (allowDelete) {
      const no = button('刪除', 'small ghost danger');
      no.addEventListener('click', () => confirmDelete(all, m, host, reload));
      line.append(no);
    }
    box.append(line);
  }
  return box;
}

async function viewMembers(host) {
  const box = card('會友名單', 'ROSTER');
  const body = el('div');
  box.append(body);
  host.append(box);
  // 密碼那一張掛在同一頁：能進「會友名單」的人才有這張，伺服器用的是同一份能力清單。
  // 名單每次重畫都要帶它一起重畫，否則剛註冊好（或剛停用）的人在這張卡上還是舊的。
  const refreshPass = passwordBox(host);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    try {
      const data = await api('admin/members', { adminPasscode: passcode });
      // 這一組分开兩個開關，因為「看名單」「確認新人」是能勾給同工的，
      // 註冊、改身份、停用、刪除這一片從來不在目錄裡，只有最高管理員本人做得到
      // （伺服器那一邊同時擋掉，按鈕只是不讓他白按）。
      const owns = tier === 'super' || !claimed;
      const ro = !can('approve');
      const waiting = data.members.filter((m) => m.pending);
      const known = data.members.filter((m) => !m.pending);
      const parts = owns ? [registerBox(body, run)] : [];
      if (hint) parts.push(el('p', 'status open', hint));
      if (waiting.length) parts.push(waitingBox(waiting, data.members, body, run, ro, owns));
      parts.push(headcount(known));
      if (!known.length) {
        parts.push(el('p', 'empty', owns
          ? '還沒有已確認的會友。請會友先打開首頁完成註冊，或由你在上面按「確認」。'
          : '還沒有已確認的會友。請會友先打開首頁完成註冊，再按「確認」。'));
      } else {
        const notes = {
          identity: rosterNote('identity',
            '身份按下去就能改，立刻存好，不用按儲存。停用的人不能改身份。'),
          active: rosterNote('active',
            '停用後不能打卡，歷史紀錄保留。同名會合併成同一筆，請用不同稱呼區分。'),
          profile: rosterNote('profile',
            '性別與受洗由會友自己選一次；選錯了在這裡改，立刻存好。'),
          delete: rosterNote('delete',
            '「刪除」會連同全部打卡紀錄移除、無法復原。只想暫時不讓他打卡請用停用。'),
        };
        const show = (key) => {
          rosterHintsSeen[key] = true;
          notes[key].hidden = false;
        };
        // 手機上這一張不左右拖：class 給 app.css 那一段窄螢幕的規則用（一位會友一小卡）。
        const table = el('table', 'roster');
        const head = el('tr');
        head.append(el('th', null, '姓名'), el('th', null, '註冊日期'), el('th', null, '身份'),
          el('th', null, '性別・受洗'), el('th', null, '狀態'));
        table.append(head);
        for (const m of known) {
          const tr = el('tr');
          tr.append(el('td', null, label(m)), el('td', null, m.created_at.slice(0, 10)));

          // Members choose their own identity at sign-up; this is where a wrong
          // one gets fixed, and where somebody who skipped it is filled in.
          // 這一欄不在給同工勾的目錄裡，所以只有最高管理員本人看到下拉。
          const idCell = el('td');
          if (!owns) {
            idCell.append(el('span', null, categoryLabel(m.category) || '未選'));
          } else {
            const pick = el('select');
            for (const item of [{ value: '', label: '未選' }, ...CATEGORIES]) {
              const option = el('option', null, item.label);
              option.value = item.value;
              pick.append(option);
            }
            pick.value = m.category ?? '';
            pick.disabled = !m.active;
            pick.addEventListener('focus', () => show('identity'));
            pick.addEventListener('change', async () => {
              show('identity');
              pick.disabled = true;
              try {
                await api('admin/member-category', {
                  adminPasscode: passcode,
                  body: { memberId: m.id, category: pick.value || null },
                });
                run(`${label(m)} 的身份已改成${pick.selectedOptions[0]?.textContent ?? '未選'}`);
              } catch (error) {
                pick.disabled = false;
                showError(body, error.code);
              }
            });
            idCell.append(pick);
          }
          tr.append(idCell);

          // 2026-11-25 這兩欄會友手機上只能選一次（牆在伺服器的 member-profile），
          // 選錯、後來受洗、或想改回來都從這裡動——admin/member-profile 沒有次數限制。
          const profCell = el('td');
          const profPick = (options, value, patch, done) => {
            const pick = el('select');
            for (const item of options) {
              const option = el('option', null, item.label);
              option.value = item.value;
              pick.append(option);
            }
            pick.value = value;
            pick.disabled = !m.active;
            pick.addEventListener('focus', () => show('profile'));
            pick.addEventListener('change', async () => {
              show('profile');
              pick.disabled = true;
              try {
                await api('admin/member-profile', { adminPasscode: passcode, body: { memberId: m.id, ...patch(pick.value) } });
                run(`${label(m)} 的${done(pick)}`);
              } catch (error) {
                pick.disabled = false;
                showError(body, error.code);
              }
            });
            return pick;
          };
          if (!owns) {
            profCell.append(el('span', null, `${genderLabel(m.gender)}・${baptizedLabel(m.baptized)}`));
          } else {
            // 兩個下拉一定要放進這一層再排版：table select 是 width: 100%，
            // 直接並排進同一格會讓兩顆各佔滿整欄、第二顆蓋到隔壁「狀態」那一欄上面。
            const pickRow = el('div', 'pickrow');
            pickRow.append(
              profPick([{ value: '', label: '未選' }, ...GENDERS], m.gender ?? '',
                (value) => ({ gender: value || null }),
                (pick) => `性別已改成${pick.selectedOptions[0]?.textContent ?? '未選'}`),
              profPick([{ value: '', label: '未選' }, { value: 'true', label: '已受洗' }, { value: 'false', label: '尚未受洗' }],
                m.baptized === null || m.baptized === undefined ? '' : String(m.baptized),
                (value) => ({ baptized: value === '' ? null : value === 'true' }),
                (pick) => `受洗與否已改成${pick.selectedOptions[0]?.textContent ?? '未選'}`),
            );
            profCell.append(pickRow);
          }
          tr.append(profCell);

          const cell = el('td');
          cell.append(el('span', `tag ${m.active ? 'on' : 'off'}`, m.active ? '有效' : '已停用'));
          if (owns) {
            const toggle = button(m.active ? '停用' : '恢復', 'small ghost');
            toggle.addEventListener('click', () => show('active'));
            toggle.addEventListener('click', async () => {
              const doing = m.active ? '停用' : '恢復';
              toggle.disabled = true;
              try {
                await api('admin/member-active', {
                  adminPasscode: passcode,
                  body: { memberId: m.id, active: !m.active },
                });
                run();
              } catch (error) {
                toggle.disabled = false;
                showError(body, error.code);
              }
            });
            const del = button('刪除', 'small ghost danger');
            del.addEventListener('click', () => show('delete'));
            del.addEventListener('click', () => confirmDelete(data.members, m, body, run));
            cell.append(toggle, del);
          }
          tr.append(cell);
          table.append(tr);
        }
        const scroll = el('div', 'scroll');
        scroll.append(table);
        parts.push(scroll);
        if (!ro) parts.push(notes.identity, notes.profile, notes.active, notes.delete);
      }
      body.replaceChildren(...parts);
      refreshPass();
    } catch (error) {
      showError(body, error.code);
    }
  }
  await run();
}

// 2026-11-13 使用者點名的這一張：同工看得到大家的密碼。
// 平常只顯示「設過了沒有」，內容要當場再打一次自己的密碼才解開，每一趟都留底。
// 牆在伺服器：admin/member-pass 那一排只有管理級以上碰得到，這裡只是少畫一顆會被擋的按鈕。
function passwordBox(host) {
  const box = card('會友的密碼', 'PASSWORD');
  const body = el('div', null, '讀取中…');
  box.append(body);
  host.append(box);

  async function run(hint, shown) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/member-pass', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const items = (data.items ?? []).filter((row) => row.active);
    const done = items.filter((row) => row.passSet);
    const parts = [];
    if (hint) parts.push(el('p', 'status open', hint));
    if (!items.length) {
      body.replaceChildren(...parts, el('p', 'empty', '名單上還沒有有效的會友。'));
      return;
    }
    parts.push(chipRow([['已設定', done.length], ['還沒設定', items.length - done.length]]));

    if (shown) {
      const byId = new Map(shown.map((row) => [row.id, row.password]));
      const table = el('table');
      const head = el('tr');
      head.append(el('th', null, '姓名'), el('th', null, '密碼'));
      table.append(head);
      for (const row of items) {
        const tr = el('tr');
        tr.append(el('td', null, row.name), el('td', null, byId.get(row.id) ?? '未設定'));
        table.append(tr);
      }
      const scroll = el('div', 'scroll');
      scroll.append(table);
      const hide = button('遮起來', 'small ghost');
      hide.addEventListener('click', () => run());
      parts.push(scroll, group('row', hide));
      parts.push(el('p', 'notice', '按「遮起來」或換一頁，這一欄又變回看不見。'));
      parts.push(el('p', 'notice', '這一次顯示已經寫進「操作紀錄」。'));
      body.replaceChildren(...parts);
      return;
    }

    const reveal = button('顯示全部密碼', 'small ghost');
    reveal.addEventListener('click', async () => {
      reveal.disabled = true;
      try {
        const opened = await api('admin/member-pass-show', { adminPasscode: passcode, body: {} });
        run(null, opened.items ?? []);
      } catch (error) {
        reveal.disabled = false;
        showError(body, error.code);
      }
    });

    const table = el('table');
    const head = el('tr');
    head.append(el('th', null, '姓名'), el('th', null, '設定狀態'), el('th', null, '代設'));
    table.append(head);
    for (const row of items) {
      const tr = el('tr');
      const status = el('td');
      status.append(el('span', `tag ${row.passSet ? 'on' : 'off'}`,
        row.passSet ? `已設定 ${row.passSetAt ? formatDate(localDate(row.passSetAt)) : ''}` : '還沒設定'));
      const act = el('td');
      const set = button(row.passSet ? '代設新的' : '代設一組', 'small ghost');
      set.addEventListener('click', async () => {
        const answer = await askPassSet(row.name);
        if (!answer) return;
        set.disabled = true;
        try {
          await api('admin/member-pass-set', {
            adminPasscode: passcode,
            body: { memberId: row.id, password: answer.password },
          });
          run(`${row.name} 的密碼已設好，舊的那一組同時失效。`);
        } catch (error) {
          set.disabled = false;
          showError(body, error.code);
        }
      });
      act.append(set);
      tr.append(el('td', null, row.name), status, act);
      table.append(tr);
    }
    const scroll = el('div', 'scroll');
    scroll.append(table);
    parts.push(reveal, scroll);
    parts.push(el('p', 'notice', '「代設」是給當面忘記密碼的人救急，開放與否都用得上。'));
    parts.push(el('p', 'notice', '會友自己第一次設定，要看「教會設定」那顆開關有沒有打開。'));
    body.replaceChildren(...parts);
  }

  return run;
}

// Head of the roster: how many people the church actually has, split the way
// the operator asked — 兒童, 青年, 大人, plus those who never picked one.
function headcount(known) {
  const live = known.filter((m) => m.active);
  const count = (value) => live.filter((m) => (value === null ? !m.category : m.category === value)).length;
  const items = [['總數', live.length], ...CATEGORIES.map((c) => [c.label, count(c.value)]), ['未選', count(null)]];
  const stopped = known.length - live.length;
  if (stopped) items.push(['已停用', stopped]);
  const wrap = chipRow(items);
  wrap.append(el('p', 'notice', live.some((m) => !m.category)
    ? '還有人的身份是「未選」：請在下面的名單幫他選一類，統計才會準確。'
    : '這些人數是有效會友的分類，每人只歸一類，加起來等於總數。'));
  return wrap;
}

// 名單那三段說明：平常藏著，同工真的動到那一個控件才亮出來。
function rosterNote(key, text) {
  const node = el('p', 'notice', text);
  node.hidden = !rosterHintsSeen[key];
  return node;
}

// Registering at the counter: an elder whose phone cannot manage the form, or a
// newcomer the staff already knows. These people skip the waiting list because
// the staff member typing the name is the confirmation.
function registerBox(host, reload) {
  const wrap = el('div', 'adder');
  const name = el('input');
  name.maxLength = 40;
  name.placeholder = '姓名（教內稱呼）';
  const pick = el('select');
  for (const item of CATEGORIES) {
    const option = el('option', null, item.label);
    option.value = item.value;
    pick.append(option);
  }
  pick.value = 'adult';
  const submit = button('幫他註冊', 'small');
  submit.addEventListener('click', async () => {
    submit.disabled = true;
    submit.textContent = '送出中…';
    try {
      const result = await api('admin/register', {
        adminPasscode: passcode,
        body: { name: name.value, category: pick.value },
      });
      reload(`${result.member.name} 已經登記好，身份是${categoryLabel(result.member.category)}，馬上就能打卡。`);
    } catch (error) {
      submit.disabled = false;
      submit.textContent = '幫他註冊';
      showError(host, error.code);
    }
  });
  const row = el('div', 'row');
  row.append(field('姓名（教內稱呼）', name), field('身份', pick), submit);
  wrap.append(el('h3', null, '幫會友註冊'), row);
  wrap.append(el('p', 'notice', '不會用手機或沒帶手機的會友：按下去他馬上是已確認會友。當場能打卡，你也能補打。'));
  return wrap;
}

// Deleting is irreversible, so the roster asks once more and names what else
// goes with the person: their check-in rows and any registered children.
function confirmDelete(members, m, host, reload) {
  host.querySelector('.confirm')?.remove();
  const kids = members.filter((row) => row.guardian_id === m.id);
  const panel = el('div', 'confirm');
  const detail = kids.length
    ? `他登記中的孩子 ${kids.map((kid) => kid.name).join('、')} 也會一併刪除。`
    : '';
  panel.append(el('p', null, `確定要永久刪除 ${label(m)} 嗎？這個人的打卡紀錄會跟著消失，無法復原。${detail}`));
  const yes = button('確定刪除', 'small danger');
  const no = button('取消', 'small ghost');
  const note = el('p', 'error');
  yes.addEventListener('click', async () => {
    // 刪除是無法復原的動作，伺服器要求當場再打一次自己的密碼（再次驗證身分）。
    const again = await askConfirm(`刪除 ${label(m)}`, '這個動作無法復原：這個人和他的全部打卡紀錄會一併移除。');
    if (!again) return;
    yes.disabled = true;
    no.disabled = true;
    yes.textContent = '刪除中…';
    try {
      const result = await api('admin/member-delete', {
        adminPasscode: passcode,
        body: { memberId: m.id, includeChildren: kids.length > 0, confirm: again },
      });
      await reload(`${result.name} 已刪除，一併移除 ${result.removedCheckins} 筆打卡紀錄。`);
    } catch (error) {
      yes.disabled = false;
      no.disabled = false;
      yes.textContent = '確定刪除';
      note.textContent = messageFor(error.code);
    }
  });
  no.addEventListener('click', () => panel.remove());
  panel.append(yes, no, note);
  host.append(panel);
}

// ------------------------------------------------------------ 人員與權限
// 這一頁是「最高管理員制度」的管理台：誰被指派成哪一級、怎麼給出去、怎麼收回來。
// 畫面只是把人跟選項擺出來；每一份名單、每一次任命或撤銷、每一組密碼的更動，
// 都是伺服器自己查過「這一組密碼最多到哪裡」加「這個名字被指派到哪裡」才生效的。
const ASSIGNABLE = [
  { value: '', label: '未指派' },
  { value: 'manager', label: '同工' },
  { value: 'checker', label: '打卡同工' },
];

// 會自己申請、還沒確認，或已經停用的帳號，還有未成年的孩子帳號，都不適合拿後台身分。
const assignableTo = (m) => m.active && !m.pending && !m.guardian_id;

function roleSelect(value) {
  const pick = el('select');
  for (const item of ASSIGNABLE) {
    const option = el('option', null, item.label);
    option.value = item.value;
    pick.append(option);
  }
  pick.value = ASSIGNABLE.some((item) => item.value === value) ? value : '';
  return pick;
}

// 第一次指派：整個制度還沒啟動時，這一頁只有這一片卡片。按下去之後，同工那一組密碼
// 照舊能用，但「最高管理員」這一級從此必須用名字＋他自己的密碼才進得來。
function bootstrapCard(body, members) {
  const box = el('section', 'card');
  box.append(el('h3', null, '指派第一位最高管理員'));
  const candidates = members.filter(assignableTo);
  // 2026-11-26 搬到新主機：名單整個搬過來（有人已經掛著最高管理員），密碼那一欄基於隱私刻意留空。
  // 這一種機器上「這一級還沒啟動」指的是密碼不存在，所以名單上那幾位要排在最前面，一眼就看到自己。
  const named = new Set(members.filter((m) => m.role === 'super').map((m) => m.id));
  candidates.sort((a, b) => Number(named.has(b.id)) - Number(named.has(a.id)));
  if (!candidates.length) {
    box.append(el('p', 'empty', '名單裡還沒有能指派的人。請先在「會友名單」註冊並確認，再回這一頁。'));
    body.append(box);
    return;
  }
  if (named.size) {
    box.append(el('p', 'notice',
      `名單上已經有最高管理員：${members.filter((m) => named.has(m.id)).map((m) => m.name).join('、')}。這一臺主機還沒有那一組密碼。`
      + '請挑一位（通常是你自己）設一組新的，不能跟同工密碼相同。'));
  }
  const pick = el('select');
  for (const m of candidates) {
    const option = el('option', null, `${m.name}（${categoryLabel(m.category) || '未選身份'}）`);
    option.value = m.id;
    pick.append(option);
  }
  const code = input('super-pass', '', { type: 'password', autoComplete: 'new-password', maxLength: 64 });
  const go = button('指派為最高管理員');
  const note = el('p', 'error');
  go.addEventListener('click', async () => {
    const value = code.value.trim();
    if (value.length < 8) {
      note.textContent = '最高管理員密碼至少要 8 個字元，建議用一組只有這一級自己知道的詞。';
      return;
    }
    const again = await askConfirm(`指派 ${pick.selectedOptions[0]?.textContent ?? ''}`,
      '這一欄打你現在進後台用的那組密碼，不是剛輸入的新密碼。');
    if (!again) return;
    go.disabled = true;
    go.textContent = '指派中…';
    note.textContent = '';
    try {
      const result = await api('admin/super-bootstrap', {
        adminPasscode: passcode,
        body: { memberId: pick.value, passcode: value, confirm: again },
      });
      claimed = true;
      const stale = root.querySelector(':scope > p.notice');
      if (stale) stale.textContent = '最高管理員已經指派好。請按上面的「退出」，再用他的名字與剛設定的那組密碼重新進入。';
      box.replaceChildren(
        el('h3', null, '已經指派好'),
        el('p', 'status done', `${result.member.name} 現在是最高管理員。`),
        el('p', 'notice', '接下來請按畫面上方的「退出」，再用「名字：' + result.member.name + '」和剛設好的最高管理員密碼重新進入，才能任命同工與打卡同工。不退出這一頁進不來。'),
        el('p', 'notice', '這組新密碼只有他本人知道；忘記了同工那一組改不了，要他本人重設。'),
      );
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '指派為最高管理員';
    }
  });
  box.append(
    field('哪一位會友', pick),
    field('替他設定最高管理員密碼（至少 8 個字元，不能跟同工那組相同）', code),
    go, note,
    el('p', 'notice', '名字要用註冊時那一個：身分綁在本人，不綁密碼。帳號停用時權限也跟著停。'),
    el('p', 'notice', '視窗裡那一欄打現在進後台用的那組密碼，不是剛填的新密碼。'),
  );
  body.append(box);
}

// 2026-11-27 任命與收回按一顆就做，不再要求重打密碼（只有密碼本身的更動、
// 加退最高管理員、刪除帳號那幾種還要）。
// 欄位裡的「未指派」等於收回後台，人還是會友，打卡照樣能用。
function rolesTable(rows, host, run) {
  const box = el('section', 'card');
  const supers = rows.filter((m) => m.role === 'super');
  box.append(el('h3', null, '各人的後台身分'));
  // 這一欄專門接伺服器說「不給」的原因。放獨一個段落，是因為若整卡取代，
  // 上面的表會被一起清掉，同工看不到還有誰在這一級，也不知道下一步要改哪一列。
  const tableError = el('p', 'error');
  box.append(tableError);
  const table = el('table');
  const head = el('tr');
  head.append(el('th', null, '姓名'), el('th', null, '身份'), el('th', null, '現任後台職務'), el('th', null, '要改成'));
  table.append(head);
  for (const m of rows) {
    const tr = el('tr');
    tr.append(el('td', null, label(m)), el('td', null, categoryLabel(m.category) || '未選'));
    const now = el('td');
    now.append(el('span', `tag ${m.role ? 'on' : 'off'}`, roleLabel(m.role)));
    tr.append(now);
    const cell = el('td');
    if (m.role === 'super') {
      const leave = button('取消這一職', 'small ghost');
      leave.addEventListener('click', async () => {
        const again = await askConfirm(`取消 ${m.name} 的最高管理員`,
          supers.length <= 1
            ? '至少要留一位，否則沒人再能任命或收回身分，伺服器會擋。先加另一位再退這位。'
            : '他還是同工，預設只看會友名單；要發通知或辦投票，在下面「各人能做什麼」勾給他。');
        if (!again) return;
        leave.disabled = true;
        leave.textContent = '處理中…';
        tableError.textContent = '';
        try {
          await api('admin/super-remove', { adminPasscode: passcode, body: { memberId: m.id, confirm: again } });
          // 退下來的可能正是這一台手機自己，所以重新問過伺服器再重畫整頁。
          await signIn();
          render();
        } catch (error) {
          tableError.textContent = messageFor(error.code);
          leave.disabled = false;
          leave.textContent = '取消這一職';
        }
      });
      cell.append(leave);
    } else if (!assignableTo(m)) {
      cell.append(el('p', 'notice', m.pending ? '還在等待確認' : !m.active ? '帳號已停用' : '兒童帳號'));
    } else {
      const pick = roleSelect(m.role ?? '');
      const go = button('套用', 'small ghost');
      go.addEventListener('click', async () => {
        if (pick.value === (m.role ?? '')) return;
        go.disabled = true;
        go.textContent = '處理中…';
        try {
          const result = await api(pick.value ? 'admin/role-grant' : 'admin/role-revoke', {
            adminPasscode: passcode,
            body: { memberId: m.id, role: pick.value || null },
          });
          await run(`${result.member.name} 的後台身分已改成${roleLabel(result.member.role)}。`);
        } catch (error) {
          go.disabled = false;
          go.textContent = '套用';
          tableError.textContent = messageFor(error.code);
        }
      });
      cell.append(group('row', pick, go));
    }
    tr.append(cell);
    table.append(tr);
  }
  const scroll = el('div', 'scroll');
  scroll.append(table);
  box.append(scroll);
  box.append(el('p', 'notice', '這個選單只給同工與打卡同工。最高管理員用下面「設為最高管理員」加、用那一列「取消這一職」退，至少要留一位。'));
  host.append(box);
}

// 最高管理員可以有好幾位（教會 2026-10-26 要的「共兩個人」）：加一位是「一起當」，
// 移交是「換人」——舊的這幾位一律降成同工，不會無預警失去後台。
// 兩種都要當場再打一次密碼，而且任何一刻都至少留一位。
function transferCard(rows, host, run) {
  const box = el('section', 'card');
  box.append(el('h3', null, '最高管理員：加一位／換人'));
  const supers = rows.filter((m) => m.role === 'super');
  const candidates = rows.filter((m) => assignableTo(m) && m.role !== 'super');
  if (!candidates.length) {
    box.append(el('p', 'empty', '名單裡還沒有能指派的人。請先在「會友名單」註冊並確認，或先指派一個職務。'));
    host.append(box);
    return;
  }
  const pickOne = () => {
    const pick = el('select');
    for (const m of candidates) {
      const option = el('option', null, `${m.name}（${roleLabel(m.role)}）`);
      option.value = m.id;
      pick.append(option);
    }
    return pick;
  };
  const note = el('p', 'error');

  const addPick = pickOne();
  const add = button('設為最高管理員（多加一位）');
  add.addEventListener('click', async () => {
    const who = candidates.find((m) => m.id === addPick.value);
    const again = await askConfirm(`把 ${who ? who.name : '這一位'} 也設為最高管理員`,
      `加進來後一共 ${supers.length + 1} 位（最多三位）。同一組密碼，進後台報自己名字，紀錄會寫是哪一位做的。`);
    if (!again) return;
    add.disabled = true;
    add.textContent = '處理中…';
    try {
      const result = await api('admin/super-add', { adminPasscode: passcode, body: { memberId: addPick.value, confirm: again } });
      await run(`${result.member.name} 已經是最高管理員了，現在一共 ${result.supers.length} 位。`);
    } catch (error) {
      note.textContent = messageFor(error.code);
      add.disabled = false;
      add.textContent = '設為最高管理員（多加一位）';
    }
  });
  box.append(field('要多加哪一位', addPick), add);

  const swapPick = pickOne();
  const go = button('移交給這位');
  go.addEventListener('click', async () => {
    const again = await askConfirm('移交最高管理員',
      '現在這幾位一律降成同工，後台還能用但不能任命別人。新的一位用自己的名字加最高管理員密碼登入。');
    if (!again) return;
    go.disabled = true;
    go.textContent = '移交中…';
    try {
      await api('admin/super-transfer', {
        adminPasscode: passcode,
        body: { memberId: swapPick.value, confirm: again },
      });
      // 這一台手機的密碼還是同一組，但身分已經變了，所以重新問過伺服器再重畫整頁。
      await signIn();
      flash = '最高管理員已移交。你現在是同工，不能再任命別人的後台身分。';
      render();
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '移交給這位';
    }
  });
  box.append(el('p', 'notice', '上面是「一起當」；下面是「換人」——按了下面這顆，現在那幾位會全部退成同工。'),
    field('或直接換人（上面那幾位全部退下來）', swapPick), go, note);
  host.append(box);
}

// 換最高管理員密碼：只有這一級能改自己那一組；同工那組密碼碰不到這條 route。
function superPasswordCard(host) {
  const box = el('section', 'card');
  box.append(el('h3', null, '更改最高管理員密碼'));
  const next = input('super-next', '', { type: 'password', autoComplete: 'new-password', maxLength: 64 });
  const go = button('更改', 'small ghost');
  const note = el('p', 'error');
  go.addEventListener('click', async () => {
    const value = next.value.trim();
    if (value.length < 8) {
      note.textContent = '新密碼至少 8 個字元。';
      return;
    }
    const again = await askConfirm('更改最高管理員密碼', '舊的那一組立刻作廢，這臺手機自動改用新密碼。同工那一組不受影響。');
    if (!again) return;
    go.disabled = true;
    go.textContent = '儲存中…';
    try {
      await api('admin/super-password', { adminPasscode: passcode, body: { passcode: value, confirm: again } });
      localStorage.setItem(PASSCODE_KEY, value);
      passcode = value;
      next.value = '';
      note.className = 'status done';
      note.textContent = '最高管理員密碼已更新。請把新密碼只交給這一級的本人。';
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
    go.disabled = false;
    go.textContent = '更改';
  });
  box.append(field('新的最高管理員密碼（不能跟同工那組相同）', next), go, note);
  host.append(box);
}

// 2026-11-01 教會要的：不只是把人分成三級，而是最高管理員對「這一個人」勾他能做什麼。
// 這一張卡只負責把人跟選項擺出來；勾完送出去，伺服器寫進 settings 的 perm_grants 那一筆，
// 之後那位同工每一趟請求都照那一筆重算——前端把按鈕藏起來保護不了任何事。
// 不能勾的（也不在本目錄裡）：人員與權限、操作紀錄、人員動態、教會設定、兩組密碼、
// 推播裝置與金鑰、讀經計畫——這些照教會之前的規定只有最高管理員本人做得到。
function permsCard(rows, host, run) {
  const box = el('section', 'card');
  const candidates = rows.filter((m) => assignableTo(m) && m.role !== 'super');
  if (!candidates.length) {
    host.append(box);
    return;
  }
  const note = el('p', 'error');
  // 這位目前生效的能力清單：被特別勾過就用他那一筆，沒勾過就顯示這一級的預設。
  const effective = (m) => (Array.isArray(m.caps) ? m.caps : DEFAULT_CAPS[m.role] ?? []);
  const pick = el('select');
  for (const m of candidates) {
    const extra = m.role2 ? `＋${roleLabel(m.role2)}` : '';
    const option = el('option', null, `${m.name}（${roleLabel(m.role)}${extra}）`);
    option.value = m.id;
    pick.append(option);
  }
  const who = () => candidates.find((m) => m.id === pick.value);
  const statusLine = el('p', 'notice');
  const listBox = el('div');
  const secondBox = el('div');

  function redraw() {
    const m = who();
    if (!m) return;
    const on = new Set(effective(m));
    listBox.replaceChildren();
    for (const [key, label] of CAPS) {
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = on.has(key);
      tick.addEventListener('change', () => { boxState[key] = tick.checked; });
      boxState[key] = tick.checked;
      const rowNode = el('label', 'row');
      rowNode.append(tick, el('span', null, label));
      listBox.append(rowNode);
    }
    secondBox.replaceChildren();
    if (m.role === 'checker') {
      secondBox.append(el('p', 'notice', '他已經是打卡同工，第二個身分不用重複設。'));
    } else {
      const second = el('input');
      second.type = 'checkbox';
      second.checked = m.role2 === 'checker';
      second.addEventListener('change', () => { role2State = second.checked; });
      role2State = second.checked;
      const rowNode = el('label', 'row');
      rowNode.append(second, el('span', null, '另一個身分是打卡同工（他也能用同工那組密碼進來看打卡）'));
      secondBox.append(rowNode);
    }
    statusLine.textContent = m.caps === null || m.caps === undefined
      ? `${m.name}：沒有特別指定過，所以照「${roleLabel(m.role)}」這一級預設能做的那些。`
      : `${m.name}：最高管理員特別勾了 ${m.caps.length} 項。`;
  }

  // 選單換人時，尚未套用的勾選以那一個人目前的狀態為準（不會把上一個人的勾選帶過去）。
  let boxState = {};
  let role2State = false;
  pick.addEventListener('change', () => { boxState = {}; role2State = false; redraw(); });

  const go = button('套用');
  go.addEventListener('click', async () => {
    const m = who();
    if (!m) return;
    const chosen = CAPS.filter(([key]) => boxState[key]).map(([key]) => key);
    const wantSecond = m.role === 'checker' ? '' : (role2State ? 'checker' : '');
    // 勾的一樣就別送出檔案：這一張卡上「沒動到」不該變成一筆資料庫寫入，
    // 也不該把一個還沒被特別指定過的人默默寫成一筆紀錄。
    const now = effective(m);
    const sameAsNow = (list) => list.length === now.length && list.every((key) => now.includes(key));
    if (sameAsNow(chosen) && wantSecond === (m.role2 === 'checker' && m.role !== 'checker' ? 'checker' : '')) {
      note.textContent = '沒有任何改變，先不用套用。';
      return;
    }
    go.disabled = true;
    go.textContent = '處理中…';
    note.textContent = '';
    try {
      await api('admin/perms-save', {
        adminPasscode: passcode,
        body: { memberId: m.id, caps: chosen, role2: wantSecond },
      });
      await run(`${m.name} 的後台權限已更新。`);
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '套用';
    }
  });

  box.append(
    el('h3', null, '各人能做什麼'),
    field('要調整哪一位', pick),
    statusLine, listBox, secondBox, go, note,
    el('p', 'notice', '這些是能額外給他的範圍。權限與紀錄、設定、兩組密碼、推播金鑰、讀經計畫只有最高管理員做得到。'),
    el('p', 'notice', '改完請他按「退出」再登入，頁面才會跟著換。就算沒重登，能做的也只有你勾的那些。'),
  );
  redraw();
  host.append(box);
}

async function viewRoles(host) {
  const box = card('人員與權限', 'ROLES');
  const body = el('div');
  box.append(body);
  host.append(box);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let rows;
    try {
      // 制度還沒啟動時，「人員與權限」這條資料只有最高管理員碰得到，而世上還沒有這一級，
      // 所以第一次指派要的人名改從「會友名單」那條 route 拿（欄位一樣夠用）。
      const data = await api(claimed ? 'admin/roles' : 'admin/members', { adminPasscode: passcode });
      rows = data.members;
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const parts = [];
    if (hint) parts.push(el('p', 'status open', hint));
    if (!claimed) {
      body.replaceChildren(...parts);
      bootstrapCard(body, rows);
      return;
    }
    const supers = rows.filter((m) => m.role === 'super');
    parts.push(el('p', 'notice', supers.length
      ? `現在有 ${supers.length} 位最高管理員：${supers.map((m) => m.name).join('、')}。同一組密碼、各自報名字留底。最多三位，至少要留一位。`
      : '現在沒有人是最高管理員。請用最高管理員密碼加你的名字進入，再用「移交最高管理員」指派新的。'));
    const scoped = el('div');
    rolesTable(rows, scoped, run);
    permsCard(rows, scoped, run);
    transferCard(rows, scoped, run);
    superPasswordCard(scoped);
    body.replaceChildren(...parts, scoped);
  }
  await run();
}

// ------------------------------------------------------------------ 操作紀錄
const LOG_ACTIONS = {
  super_bootstrap: '指派最高管理員',
  super_add: '多加一位最高管理員',
  super_remove: '取消一位最高管理員',
  super_transfer: '移交最高管理員',
  super_password_changed: '更改最高管理員密碼',
  admin_password_changed: '更改管理員密碼',
  worker_password_changed: '更改同工密碼',
  worker_password_cleared: '停用同工密碼',
  role_grant: '任命後台職務',
  role_revoke: '收回後台職務',
  perms_grant: '指定某人能做什麼',
  member_activated: '恢復會友帳號',
  member_deactivated: '停用會友帳號',
  member_deleted: '刪除會友帳號',
  push_rotated: '重設推播金鑰',
  // 會友密碼這四件都要留底：解開看過幾位、替誰代設、開不開放自己設定。
  member_pass_viewed: '解開會友的密碼來看',
  member_pass_reset: '替會友代設密碼',
  member_pass_opened: '開放會友自己設密碼',
  member_pass_paused: '暫停會友自己設密碼',
};

async function viewLogs(host) {
  const box = card('操作紀錄', 'AUDIT');
  const body = el('div');
  box.append(body);
  host.append(box);
  body.replaceChildren(el('p', 'empty', '讀取中…'));
  let data;
  try {
    data = await api('admin/logs', { adminPasscode: passcode });
  } catch (error) {
    showError(body, error.code);
    return;
  }
  if (!data.items.length) {
    body.append(el('p', 'empty', '還沒有需要記錄的操作。任命職務、改密碼、停用或刪除帳號、重設金鑰都會留一筆。'));
    return;
  }
  const table = el('table');
  const head = el('tr');
  head.append(el('th', null, '時間'), el('th', null, '動作'), el('th', null, '誰做的'), el('th', null, '對誰'), el('th', null, '說明'));
  table.append(head);
  for (const row of data.items) {
    const tr = el('tr');
    const detail = ['role_grant', 'role_revoke'].includes(row.action) && row.detail
      ? roleLabel(row.detail)
      : row.detail || '';
    tr.append(
      el('td', null, `${formatDate(localDate(row.created_at))} ${formatClock(row.created_at)}`),
      el('td', null, LOG_ACTIONS[row.action] ?? row.action),
      el('td', null, row.actor_name || '（共用密碼進入）'),
      el('td', null, row.target_name || '—'),
      el('td', null, detail || '—'),
    );
    table.append(tr);
  }
  const scroll = el('div', 'scroll');
  scroll.append(table);
  body.append(scroll);
  body.append(el('p', 'notice', `這裡只留最近 ${data.items.length >= 200 ? 200 : data.items.length} 筆，由新到舊。紀錄不會出現密碼本身，只有誰、何時、動了哪個帳號。`));
}

// 不是最高管理員的人，那些「會改到東西」的動作（跟伺服器的 ACTIVITY_ACTIONS 同一份名字）。
const ACTIVITY_LABELS = {
  checkin_marked: '補打卡',
  notice_created: '發了一則消息',
  notice_updated: '改了一則消息',
  notice_deleted: '收回一則消息',
  push_sent: '推播了一則消息',
  vote_created: '辦了投票',
  vote_closed: '結束投票',
  vote_held: '收回投票要改',
  vote_updated: '改了收回中的投票',
  vote_released: '把收回的投票放出',
  vote_deleted: '刪了投票',
  event_created: '新增一個活動',
  event_updated: '改了活動',
  event_deleted: '刪了活動',
  prayer_created: '新增代禱',
  prayer_updated: '改了代禱',
  prayer_published: '放出來一筆代禱',
  prayer_deleted: '刪了代禱',
  slide_uploaded: '上傳一張輪播',
  slide_updated: '改了輪播文字',
  slide_sorted: '調整輪播順序',
  slide_deleted: '刪掉一張輪播',
  member_approved: '確認新會友',
  data_exported: '匯出檔案',
};

// 一眼看誰做了什麼：四欄，動作寫成短句，說明那欄不塞進來。
// 這一頁只有最高管理員看得到，記的是「會改到東西」的動作；單純開頁面看名單不會出現。
async function viewActivity(host) {
  const box = card('人員動態');
  const body = el('div');
  box.append(body);
  host.append(box);
  body.replaceChildren(el('p', 'empty', '讀取中…'));
  let data;
  try {
    data = await api('admin/activity', { adminPasscode: passcode });
  } catch (error) {
    showError(body, error.code);
    return;
  }
  if (!data.items.length) {
    body.append(el('p', 'empty', '還沒有紀錄。同工或打卡同工一補打卡、一發消息、一辦投票，這裡就多一行。'));
    return;
  }
  const table = el('table');
  const head = el('tr');
  head.append(el('th', null, '時間'), el('th', null, '誰'), el('th', null, '做了什麼'), el('th', null, '對象'));
  table.append(head);
  for (const row of data.items) {
    const tr = el('tr');
    // 補打卡要順便看到是哪一場聚會（detail 存的是聚會日期），其他動作的 detail 不佔欄位。
    const on = row.target_name || '—';
    const what = ACTIVITY_LABELS[row.action] ?? row.action;
    tr.append(
      el('td', null, `${formatDate(localDate(row.created_at))} ${formatClock(row.created_at)}`),
      el('td', null, `${row.actor_name || '—'}（${roleLabel(row.actor_role)}）`),
      el('td', null, what),
      el('td', null, row.action === 'checkin_marked' && row.detail
        ? `${on} ${row.detail.slice(5, 10)}` : on),
    );
    table.append(tr);
  }
  const scroll = el('div', 'scroll');
  scroll.append(table);
  body.append(scroll);
  body.append(el('p', 'notice', `最近 ${data.items.length >= 200 ? 200 : data.items.length} 筆，新的在上面。只有會改到東西的動作才記錄。你自己那幾筆不列在這裡；權限與密碼的異動在「操作紀錄」。`));
}

// ----------------------------------------------------------------- 代禱事項
// Same six buckets the server accepts; anything else is rejected there, so a
// hand-typed category can never split the list into near-duplicates.
const PRAYER_CATEGORIES = ['身體', '家庭', '工作', '靈性', '感恩', '其他'];

function prayerCategory(value) {
  const pick = el('select');
  pick.append(el('option', null, '不分類'));
  for (const label of PRAYER_CATEGORIES) {
    const option = el('option', null, label);
    option.value = label;
    pick.append(option);
  }
  pick.value = PRAYER_CATEGORIES.includes(value) ? value : '';
  return pick;
}

function prayerActions(item, row, reload, note) {
  const fail = (error) => { note.textContent = messageFor(error.code); };

  const toggle = button(item.published ? '收回' : '放出', 'small ghost');
  toggle.addEventListener('click', async () => {
    toggle.disabled = true;
    try {
      await api('admin/prayer-publish', {
        adminPasscode: passcode,
        body: { id: item.id, published: !item.published },
      });
      await reload(item.published ? '已收回，這一筆不會出現在會友頁。' : '已放出，會友頁現在看得到這一筆。');
    } catch (error) { toggle.disabled = false; fail(error); }
  });

  const edit = button('改內容', 'small ghost');
  edit.addEventListener('click', () => {
    if (row.querySelector('textarea')) return;
    const title = input(`prayer-title-${item.id}`, item.title, { maxLength: 60, placeholder: '標題（可不填）' });
    const category = prayerCategory(item.category);
    const area = el('textarea');
    area.maxLength = 500;
    area.rows = 3;
    area.value = item.body;
    const save = button('儲存', 'small');
    const cancel = button('取消', 'small ghost');
    note.textContent = '';
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        await api('admin/prayer-edit', { adminPasscode: passcode,
          body: { id: item.id, text: area.value, title: title.value, category: category.value } });
        await reload('內容已更新。');
      } catch (error) { save.disabled = false; fail(error); }
    });
    cancel.addEventListener('click', () => reload());
    row.replaceChildren(title, category, area, save, cancel);
  });

  const del = button('刪除', 'small ghost danger');
  del.addEventListener('click', () => {
    row.querySelector('.confirm')?.remove();
    const panel = el('div', 'confirm');
    panel.append(el('p', null, '確定要刪除這筆代禱嗎？刪掉就找不回來了。'));
    const yes = button('確定刪除', 'small danger');
    const no = button('取消', 'small ghost');
    yes.addEventListener('click', async () => {
      yes.disabled = true;
      no.disabled = true;
      try {
        await api('admin/prayer-delete', { adminPasscode: passcode, body: { id: item.id } });
        await reload('這筆代禱已刪除。');
      } catch (error) {
        yes.disabled = false;
        no.disabled = false;
        fail(error);
      }
    });
    no.addEventListener('click', () => panel.remove());
    panel.append(yes, no);
    row.append(panel);
  });

  return [toggle, edit, del];
}

function prayerRow(item, reload) {
  const row = el('li', 'prayer');
  const note = el('p', 'error');
  const meta = el('div', 'meta');
  meta.append(el('span', null, `${item.author_name}｜${formatDate(localDate(item.created_at))}`));
  if (item.category) meta.append(el('span', 'tag on', item.category));
  meta.append(el('span', `tag ${item.published ? 'on' : 'off'}`, item.published ? '已放出' : '未放出'));
  const buttons = el('div', 'row');
  buttons.append(...prayerActions(item, row, reload, note));
  if (item.title) row.append(el('h3', 'prayer-title', item.title));
  row.append(el('p', 'prayer-body', item.body), meta, buttons, note);
  return row;
}

async function viewPrayers(host) {
  const box = card('代禱事項', 'PRAYERS');
  const body = el('div');
  box.append(body);
  host.append(box);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/prayers', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    if (!data.items.length) {
      body.replaceChildren(el('p', 'empty', '還沒有代禱事項。會友在首頁寫了就會先以「未放出」出現在這裡，按「放出」後大家才看得到。'));
    } else {
      const list = el('ul', 'prayers');
      for (const item of data.items) list.append(prayerRow(item, run));
      body.replaceChildren(list);
    }
    if (hint) body.prepend(el('p', 'status open', hint));
    body.append(addForm(run));
  }
  await run();
}

// Staff-written requests are released at once: the 放出 button exists to gate
// text nobody has read yet, not to add a step for the person doing the reading.
function addForm(reload) {
  const title = input('p-title', '', { maxLength: 60, placeholder: '標題（可不填）' });
  const category = prayerCategory('');
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 2;
  area.placeholder = '要請教會一起代禱的事';
  const author = input('p-author', '', { maxLength: 40, placeholder: '顯示的署名（可不填）' });
  const go = button('新增並放出');
  const note = el('p', 'error');
  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = '送出中…';
    note.textContent = '';
    try {
      await api('admin/prayer-add', {
        adminPasscode: passcode,
        body: { text: area.value, author: author.value, title: title.value, category: category.value },
      });
      await reload('已新增並放出。');
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
    go.disabled = false;
    go.textContent = '新增並放出';
  });
  const box = el('div');
  box.append(el('h3', null, '同工新增代禱'), author, title, category, area, go, note);
  return box;
}

// ----------------------------------------------------------------- 投票
// The back office is the only place a tally exists: 同工 set the topic, the
// options and the window, and read back the counts, the percentages and — the
// church's own decision — each name with the choice that person sent.
const VOTE_STATES = {
  open: ['進行中', 'on'],
  pending: ['還沒開始', 'off'],
  ended: ['已結束', 'off'],
  held: ['收回中（還沒放出）', 'off'],
};

function stampLabel(stamp) {
  const [date, clock] = String(stamp).split(' ');
  return `${formatDate(date)} ${clock}`;
}

// 2026-11-12 同工說「在軟體裡我希望也能用表格的方式觀看」，而且要能在投票結束時把結果
// 拿到 Google 試算表裡。螢幕上的那一張表、「複製」貼進試算表的文字、和「下載 CSV」的檔案
// 全部用同一份欄位定義（VOTE_COLUMNS／voteRows），所以三邊看到的行列一定一模一樣。
const VOTE_COLUMNS = ['姓名', '選了哪一項', '填寫內容', '投票時間'];

// 時間寫成台北時鐘的「年月日 時:分」，跟伺服器匯出時算的是同一個格式；
// 只寫幾點幾分不夠——一題跨兩天時，同工分不出哪一列是昨天投的。
// castAt 從伺服器過來是 ISO 字串，而 formatToParts 只認 Date 與毫秒，所以要先包成 Date。
const voteRows = (item) => item.voted.map((ballot) => [
  ballot.name,
  `${ballot.choice + 1} 號「${ballot.label ?? ''}」`,
  ballot.entry ?? '',
  taipeiStamp(new Date(ballot.castAt)),
]);

function voteTable(item) {
  const table = el('table', 'vote-table');
  const head = el('tr');
  head.append(...VOTE_COLUMNS.map((label) => el('th', null, label)));
  table.append(head);
  for (const row of voteRows(item)) {
    const tr = el('tr');
    tr.append(...row.map((cell) => el('td', null, cell)));
    table.append(tr);
  }
  return table;
}

// 舊的那種排法照留：同工讀投票是照選項讀的——哪一格有誰、這一格共幾位。
function voteGroups(item) {
  const groups = el('ul', 'vote-groups');
  item.options.forEach((label, index) => {
    const spec = (item.inputs ?? [])[index] ?? { kind: 'none', unit: '' };
    const group = el('li');
    const head = el('div', 'vote-group-head');
    head.append(
      el('span', null, `${index + 1} 號選項「${label}」`),
      el('span', 'tag', `${item.counts[index] ?? 0} ${item.multiple ? '人選' : '票'}`),
      el('span', 'tag on', `${item.percentages[index] ?? 0}%`),
    );
    if (spec.kind === 'number') {
      head.append(el('span', 'tag', `共 ${item.sums?.[index] ?? 0} ${voteUnitNoun(spec.unit)}`));
    } else if (spec.kind === 'text') {
      head.append(el('span', 'tag', `要填${spec.unit || '文字'}`));
    }
    group.append(head);

    const names = el('ul', 'vote-names');
    const chosen = item.voted.filter((ballot) => ballot.choice === index);
    if (!chosen.length) {
      names.append(el('li', 'empty', '沒有人選這一項。'));
    }
    for (const ballot of chosen) {
      const row = el('li');
      const filled = ballot.entry === null || ballot.entry === undefined || ballot.entry === ''
        ? ''
        : (spec.kind === 'number' ? `${ballot.entry} ${voteUnitNoun(spec.unit)}` : ballot.entry);
      row.append(
        el('span', null, ballot.name),
        // 時間緊排在名字後面，兩者一起留在第一列；會友填的那段話（可能很長）排最後，
        // 樣式讓它自己佔一列依螢幕寬度折行，才不會把手機畫面撐到要左右拖。
        el('span', 'tag', formatClock(ballot.castAt)),
        ...(filled ? [el('span', 'vote-entry', filled)] : []),
      );
      names.append(row);
    }
    group.append(names);
    groups.append(group);
  });
  return groups;
}

// 下載這一條走伺服器（admin/vote-export.csv）：誰投了什麼是會友的個人資料，
// 由伺服器決定放行與留底（「人員動態」會多一筆「匯出檔案」），瀏覽器這邊只負責存檔。
function voteExport(item, note) {
  const box = el('div', 'vote-export');
  const down = button('下載 CSV（Google 試算表可開啟）', 'small ghost');
  down.addEventListener('click', async () => {
    down.disabled = true;
    note.textContent = '';
    try {
      await downloadVoteCsv(passcode, item);
      note.textContent = '檔案已經下載。到 Google 試算表按「檔案＞匯入＞上傳」選這個檔案，就會變成一張表；'
        + '上半部是每一列名單，空一行以後是這一題的統計。';
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
    down.disabled = false;
  });
  // 剪貼簿這一邊用跳位符分隔，貼進 Google 試算表才會自動分成欄；這一步不過伺服器，
  // 複製的是螢幕上這一份，所以不留底。
  const copy = button('複製這一題', 'small ghost');
  copy.addEventListener('click', async () => {
    note.textContent = '';
    const text = [VOTE_COLUMNS, ...voteRows(item)]
      .map((row) => row.map((cell) => String(cell).replace(/[\t\r\n]+/g, ' ')).join('\t'))
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      note.textContent = `已經複製好這 ${item.voted.length} 列，到 Google 試算表點 A1 那一格再貼上。`;
    } catch {
      note.textContent = '這台手機不讓網頁寫進剪貼簿，請改用旁邊那顆「下載 CSV」。';
    }
  });
  box.append(down, copy);
  return box;
}

function voteTally(item) {
  const state = VOTE_STATES[item.state] ?? VOTE_STATES.ended;
  const block = el('div', 'vote');
  block.append(el('h3', null, item.title));
  const meta = el('div', 'meta');
  meta.append(
    el('span', null, `開始 ${stampLabel(item.opensAt)}`),
    el('span', null, `結束 ${stampLabel(item.closesAt)}`),
    el('span', `tag ${state[1]}`, state[0]),
  );
  // 可以複選的題目要在標題就講清楚，不然同工看到各選項加起來超過 100% 會以為壞了。
  if (item.multiple) meta.append(el('span', 'tag', '可複選'));
  block.append(meta);
  // 同工在這裡也要看得見會友那一段介紹，不然結果對不上當初問的話。
  if (item.description) block.append(el('p', 'vote-intro', item.description));
  block.append(chipRow([['已投', item.total], ['可投人數', item.eligible], ['投票率(%)', item.turnout]]));
  if (item.multiple) {
    block.append(el('p', 'notice',
      '這一題可複選，同一個人會出現好幾列。「已投」與「投票率」算人，不算勾選次數。'));
  }

  const views = el('div', 'vote-views');
  const tableBtn = button('用表格看', 'small chip on');
  const groupBtn = button('照選項看', 'small chip');
  const area = el('div');
  const note = el('p', 'notice');
  const draw = (mode) => {
    area.replaceChildren(mode === 'table' ? voteTable(item) : voteGroups(item));
    if (!item.voted.length) area.append(el('p', 'empty', '還沒有任何人投票。'));
    tableBtn.classList.toggle('on', mode === 'table');
    groupBtn.classList.toggle('on', mode === 'group');
  };
  tableBtn.addEventListener('click', () => draw('table'));
  groupBtn.addEventListener('click', () => draw('group'));
  views.append(tableBtn, groupBtn);

  // 還沒有人投也給下載：同工偶爾要把「目前 0 票」這張空表先存進試算表備份。
  block.append(views, voteExport(item, note), note, area);
  draw('table');
  return block;
}

function voteActions(item, row, note, reload) {
  const fail = (error) => { note.textContent = messageFor(error.code); };
  const buttons = [];

  if (item.state === 'open') {
    const stop = button('立即結束', 'small ghost');
    stop.addEventListener('click', async () => {
      stop.disabled = true;
      note.textContent = '';
      try {
        await api('admin/vote-close', { adminPasscode: passcode, body: { id: item.id } });
        await reload('這一題已經結束，會友那邊不能再投，已經投過的票還在。');
      } catch (error) { stop.disabled = false; fail(error); }
    });
    buttons.push(stop);
  }

  // 收回來改：這一題從「會友能投」變成「同工手上正在改」，票一張都不動。已經收回的題目
  // 不再給這一顆，改表單的地方就在這一題下面直接攤開。
  if (item.state !== 'held') {
    const hold = button('收回來改', 'small ghost');
    hold.addEventListener('click', async () => {
      hold.disabled = true;
      note.textContent = '';
      try {
        await api('admin/vote-hold', { adminPasscode: passcode, body: { id: item.id } });
        await reload(`已經把「${item.title}」收回來。會友那邊這一題還在，但暫時不能投、也不能改自己那一票；`
          + '這一題下面已經出現編輯表單，改完按「改好，放出去」就重新開放。');
      } catch (error) { hold.disabled = false; fail(error); }
    });
    buttons.push(hold);
  }

  const del = button('刪除', 'small ghost danger');
  del.addEventListener('click', () => {
    row.querySelector('.confirm')?.remove();
    const panel = el('div', 'confirm');
    panel.append(el('p', null,
      `確定要刪除「${item.title}」嗎？${item.multiple
        ? `這一題 ${item.total} 位會友勾的票也會一起刪除，找不回來。`
        : `這一題的 ${item.total} 張票也會一起刪除，找不回來。`}`));
    const yes = button('確定刪除', 'small danger');
    const no = button('取消', 'small ghost');
    yes.addEventListener('click', async () => {
      yes.disabled = true;
      no.disabled = true;
      try {
        await api('admin/vote-delete', { adminPasscode: passcode, body: { id: item.id } });
        await reload('這一題和它的票都已經刪除。');
      } catch (error) {
        yes.disabled = false;
        no.disabled = false;
        fail(error);
      }
    });
    no.addEventListener('click', () => panel.remove());
    panel.append(yes, no);
    row.append(panel);
  });
  buttons.push(del);
  return buttons;
}

// Two option boxes to start with, and the number can grow to six — a staff
// member typing a third choice should not have to know how many the server takes.
// 每一項還可以另外決定「會友選到這一項要再填什麼」：不用填／填人數（數字）／填文字。
const VOTE_KINDS = [['none', '不用填'], ['number', '填人數（數字）'], ['text', '填文字']];
const VOTE_HINT_TEXT = {
  number: '提示詞，例如：幾位',
  text: '提示詞，例如：想說的話',
};
// 整題的選法：預設單選（跟以前一樣，舊的投票也一律當單讀），改成複選後會友那邊的
// 圓點變成方框，可以勾好幾項。最多能選幾項這版沒設上限，想選幾項就選幾項。
const VOTE_MODES = [['single', '只能選一項（單選）'], ['multi', '可以多選幾項（複選）']];
// 2026-11-12 同工說「不要限制字數」，所以這幾個上限跟函式裡那幾個（VOTE_TITLE_MAX／
// VOTE_NOTE_MAX／VOTE_OPTION_TEXT_MAX／VOTE_ENTRY_TEXT_MAX）對齊，改成實際寫不這麼長的數字。
// 這裡的 maxLength 只是讓人打超過時畫面上就停住，真正把關還是在伺服器：兩邊對不上時，
// 以伺服器為準（超長會被整筆拒收，不會偷偷切一半）。
const VOTE_INTRO_MAX = 1000;
const VOTE_TITLE_MAX = 1000;
const VOTE_OPTION_MAX = 200;
// 會友那一格填的文字上限，只在說明裡出現，輸入框在會友端（member.js）。
const VOTE_ENTRY_TEXT_MAX = 500;

// 建立與修改用同一張表單：同工「收回來改」時看到的欄位、按鈕和說明，跟當初建立這一題
// 時一模一樣，只差內容已經先把他原本的標題、介紹、選項和時間填進去。
// `locked` 是「這一題已經有人投過了」。票記的是選項編號，所以現有的選項不能刪、順序
// 不能調、單複選不能換、既有選項「要會友填什麼」不能改；這裡先把控件鎖住並寫明原因，
// 真正的把關在伺服器（admin/vote-update 自己再數一次 ballots），畫面鎖不鎖都擋得住。
// `edit` 有傳進來就是收回來改：底部改成兩顆「改好，放出去」與「先存著不放出」，送到
// admin/vote-update（放出去那一顆接著再送 admin/vote-release）；沒傳就是建立新的一題。
// `reload` 是這一頁抓回最新名單的那個動作，兩邊送完都用它重畫，所以同工看到的一定是
// 伺服器現在的答案，不是表單裡打的那份。
let voteFormKey = 0;

function voteEditor({ heading = null, initial = null, locked = false, edit = null, reload }) {
  const saved = initial ?? {};
  const key = initial ? `-e${(voteFormKey += 1)}` : '';
  const title = input(`v-title${key}`, saved.title ?? '', { maxLength: VOTE_TITLE_MAX, placeholder: '投票主題，例如：要不要加開週三禱告會' });
  const intro = el('textarea', 'v-intro');
  intro.maxLength = VOTE_INTRO_MAX;
  intro.rows = 2;
  intro.placeholder = '為什麼問這一題、會友要怎麼想（可不填，會友在題目下面看得到這段）';
  intro.value = saved.description ?? '';
  const mode = el('select', 'v-mode');
  for (const [value, label] of VOTE_MODES) {
    const choice = el('option');
    choice.value = value;
    choice.textContent = label;
    mode.append(choice);
  }
  mode.value = saved.multiple === true ? 'multi' : 'single';
  if (locked) mode.disabled = true;
  const optionBox = el('div', 'vote-options-form');
  const rows = [];

  // 原本就有幾項就攤開幾項（最少兩項，跟以前一樣）；`existing` 記住這一格是「已有票
  // 掛靠的那一項」，收回期間那一格的「要會友填什麼」就要鎖住，最後面新加的格子不受影響。
  const savedOptions = Array.isArray(saved.options) && saved.options.length ? saved.options : [];
  const savedSpecs = Array.isArray(saved.inputs) ? saved.inputs : [];

  function makeRow(seedLabel, seedSpec, isExisting) {
    const label = input('', seedLabel ?? '', { maxLength: VOTE_OPTION_MAX, placeholder: `選項 ${rows.length + 1}` });
    const kind = el('select');
    for (const [value, text] of VOTE_KINDS) {
      const choice = el('option');
      choice.value = value;
      choice.textContent = text;
      kind.append(choice);
    }
    const hint = input('', seedSpec?.unit ?? '', { maxLength: 12, placeholder: VOTE_HINT_TEXT.number });
    kind.value = seedSpec?.kind ?? 'none';
    const spec = el('div', 'vote-option-spec');
    spec.append(el('span', 'vote-spec-label', '選到這一項要會友：'), kind, hint);
    const node = el('div', 'vote-option-form-row');
    node.append(label, spec);
    const row = { node, label, kind, hint, existing: isExisting };
    // 「不用填」的時候那格提示框根本用不到，收起來比較不會讓人以為非填不可。
    const sync = () => {
      hint.hidden = kind.value === 'none';
      hint.placeholder = VOTE_HINT_TEXT[kind.value] ?? VOTE_HINT_TEXT.number;
    };
    kind.addEventListener('change', sync);
    sync();
    if (locked && isExisting) {
      kind.disabled = true;
      hint.disabled = true;
    }
    return row;
  }
  const addRow = () => {
    const index = rows.length;
    rows.push(makeRow(savedOptions[index] ?? '', savedSpecs[index] ?? null, index < savedOptions.length));
  };
  const more = button('加一個選項', 'small ghost');
  const fewer = button('減少一個選項', 'small ghost');
  const redraw = () => {
    optionBox.replaceChildren(...rows.map((row) => row.node));
    more.disabled = rows.length >= 6;
    // 收回期間只能拿掉「最後面新加的那一項」；原本就有票掛靠的選項一格都不能少。
    fewer.disabled = rows.length <= 2 || (locked && rows[rows.length - 1]?.existing === true);
  };
  more.addEventListener('click', () => { addRow(); redraw(); });
  fewer.addEventListener('click', () => {
    if (rows.length > 2 && !(locked && rows[rows.length - 1]?.existing === true)) { rows.pop(); redraw(); }
  });
  do { addRow(); } while (rows.length < Math.max(2, savedOptions.length));

  // 時間那四格：建立時先填今天、時間留空；收回來改時把這一題原本的開始／結束先填進去，
  // 同工通常只動一兩個數字。
  const today = taipeiToday();
  const openDate = dateBox(`v-opendate${key}`, saved.opensAt ? saved.opensAt.slice(0, 10) : today);
  const openTime = clockBox(`v-opentime${key}`, saved.opensAt ? saved.opensAt.slice(11, 16) : '');
  const closeDate = dateBox(`v-closedate${key}`, saved.closesAt ? saved.closesAt.slice(0, 10) : today);
  const closeTime = clockBox(`v-closetime${key}`, saved.closesAt ? saved.closesAt.slice(11, 16) : '');

  const note = el('p', 'error');

  // 建立與收回來改共用同一個檢查：日期、時間、前後順序、介紹長度一模一樣，同工不會遇到
  // 「那一顆送得出去、這一顆說不通」。檢查過了才回傳要送到伺服器的內容。
  function collect() {
    const opened = readDate(openDate);
    const closed = readDate(closeDate);
    if (!opened || !closed) {
      note.textContent = '開始日和結束日請打 2026-10-18 這樣，時間分另一格填。';
      return null;
    }
    const opening = readClock(openTime);
    const closing = readClock(closeTime);
    if (!opening || !closing) {
      note.textContent = '時間要用 24 小時寫，例如 19:30（晚上七點半）或 09:30。寫 1930、19.30 也看得懂。';
      return null;
    }
    if (`${closed} ${closing}` <= `${opened} ${opening}`) {
      note.textContent = '結束的時間要比開始晚，不然沒有人來得及投。';
      return null;
    }
    const text = intro.value.trim();
    if (text.length > VOTE_INTRO_MAX) {
      note.textContent = `介紹最多 ${VOTE_INTRO_MAX} 字，現在打了 ${text.length} 字，請先刪短一點。`;
      return null;
    }
    return {
      title: title.value,
      description: text,
      options: rows.map((row) => row.label.value),
      inputs: rows.map((row) => ({ kind: row.kind.value, unit: row.hint.value.trim() })),
      multiple: mode.value === 'multi',
      opensAt: `${opened} ${opening}`,
      closesAt: `${closed} ${closing}`,
    };
  }

  // 建立時只有一顆；收回來改時兩顆分開——「先存著不放出」只把內容寫進去（會友那邊這一
  // 題還是不能投），「改好，放出去」是先寫內容再放出。兩顆一起鎖住，送出途中連按兩次
  // 也只會送到一次。
  const go = button(edit ? '先存著不放出' : '建立這一題投票', edit ? 'small ghost' : undefined);
  const release = edit ? button('改好，放出去') : null;

  async function send(pressed, releaseNow) {
    const payload = collect();
    if (!payload) return;
    note.textContent = '';
    const pair = release ? [go, release] : [go];
    pair.forEach((node) => { node.disabled = true; });
    const label = pressed.textContent;
    pressed.textContent = '送出中…';
    try {
      if (edit) {
        await api('admin/vote-update', { adminPasscode: passcode, body: { id: edit.id, ...payload } });
        if (releaseNow) {
          await api('admin/vote-release', { adminPasscode: passcode, body: { id: edit.id } });
        }
      } else {
        await api('admin/vote-create', { adminPasscode: passcode, body: payload });
      }
    } catch (error) {
      note.textContent = messageFor(error.code);
      pair.forEach((node) => { node.disabled = false; });
      pressed.textContent = label;
      return;
    }
    if (edit) {
      // 送成功後這一頁整個重抓，表單跟著伺服器上的新內容重新填一遍，同工看到的是現在
      // 真正存著的版本，不是他剛打的那一份。
      await reload(releaseNow
        ? `已改好並放出「${payload.title}」。會友重新能投；原本投過的票一張都沒有動。`
        : `已存好「${payload.title}」，這一題還在收回中。會友看得到但不能投、不能改自己那一票。要開放按「改好，放出去」。`);
      return;
    }
    title.value = '';
    intro.value = '';
    mode.value = 'single';
    rows.forEach((row) => {
      row.label.value = '';
      row.hint.value = '';
      row.kind.value = 'none';
      row.hint.hidden = true;
    });
    await reload('這一題已經設定好，會友首頁就會看到它。');
  }
  go.addEventListener('click', () => send(go, false));
  if (release) release.addEventListener('click', () => send(release, true));

  // Most votes are opened on the spot and shut again before everybody leaves, so
  // the two rows of buttons fill in the boxes instead of making staff type twice.
  const fill = (stamp, dateNode, timeNode) => {
    dateNode.value = stamp.slice(0, 10);
    timeNode.value = stamp.slice(11, 16);
  };
  const chipRow = (items) => {
    const row = el('div', 'row');
    for (const [label, run] of items) {
      const chip = button(label, 'small ghost');
      chip.addEventListener('click', run);
      row.append(chip);
    }
    return row;
  };
  const openChips = chipRow([
    ['現在', () => fill(taipeiStamp(), openDate, openTime)],
    ['5 分鐘後', () => fill(shiftFrom(taipeiStamp(), 5), openDate, openTime)],
    ['10 分鐘後', () => fill(shiftFrom(taipeiStamp(), 10), openDate, openTime)],
  ]);
  const closeChips = chipRow([
    ['開始＋10 分', () => fill(shiftFrom(startStamp(), 10), closeDate, closeTime)],
    ['開始＋30 分', () => fill(shiftFrom(startStamp(), 30), closeDate, closeTime)],
    ['開始＋1 小時', () => fill(shiftFrom(startStamp(), 60), closeDate, closeTime)],
    ['開始＋2 小時', () => fill(shiftFrom(startStamp(), 120), closeDate, closeTime)],
  ]);
  // The end chips count from whatever is in the start boxes right now; if those
  // are still half-empty they count from this moment instead.
  function startStamp() {
    const stamp = `${openDate.value.trim()} ${openTime.value.trim()}`;
    return readDate(openDate) && readClock(openTime) ? stamp : taipeiStamp();
  }

  const toggles = el('div', 'row');
  toggles.append(more, fewer);
  const opens = el('div', 'row');
  opens.append(field('開始日期', openDate), field('開始時間（24 小時）', openTime));
  const closes = el('div', 'row');
  closes.append(field('結束日期', closeDate), field('結束時間（24 小時）', closeTime));
  const box = el('div');
  // 兩顆按鈕併排；建立時只有那一顆。
  const submit = el('div', 'row');
  submit.append(go, ...(release ? [release] : []));
  // 收回中要先講明這一題現在是什麼狀態，同工才不會以為改完就等於放出去了。
  const heldNote = el('p', 'notice',
    '這一題收在你手上：會友還看得到、暫時不能投。已經投過的票一張都沒動。');
  // 有票的題目那三項被鎖住，原因要寫在不能按的那幾格旁邊，不是只靠伺服器退回。
  const lockedNote = el('p', 'notice',
    '有人投過了：選項不能刪、不能減、不能調順序，單複選與要填什麼也不能改。可以改主題、介紹、時間、選項文字，也能在最下面加新選項。');
  box.append(
    el('h3', null, heading ?? (edit ? '收回來改這一題' : '新的一題投票')),
    ...(edit ? [heldNote, lockedNote] : []),
    field('主題', title),
    field('介紹（可空白）', intro),
    el('p', 'notice', '會友在題目下面看到這段話，不填就跟以前一樣。最多 1000 字，可以換行。'),
    field('會友可以選幾項', mode),
    el('p', 'notice', '單選只能選一個；複選可以勾幾項，一次送出。截止前會友能自己收回來重投，一結束或按「立即結束」就固定了。結果按「人」算，各項加起來可能超過人數。'),
    field('選項（2 到 6 個）', optionBox),
    el('p', 'notice', '每一項可選要會友填什麼：不用填／填人數（數字）／填文字。數字 0 到 999，文字最多 500 字；該填卻沒填，這一票不會送出。結果會多一行把數字加起來。'),
    toggles,
    opens,
    openChips,
    closes,
    closeChips,
    el('p', 'notice', '日期打 2026-10-18，時間打 19:30（24 小時），都用台北時間。上面兩排按鈕能快填，填完還能改。'),
    el('p', 'notice', '開始前會友看得到、不能投。截止前他能把自己那一票收回重投。一結束或被「立即結束」就不能投也不能改。'),
    // 收回中的題目在時間這一格的規矩跟建立時不一樣，這裡要寫清楚，不然同工會以為
    // 「先存著不放出」也被擋。
    ...(edit ? [el('p', 'notice', '收回期間可以存一個已經過去的結束時間。按「改好，放出去」時結束時間必須還沒到，過了要先改到還在進行的時段。')] : []),
    submit,
    note,
  );
  redraw();
  return box;
}

async function viewVotes(host) {
  const box = card('投票', 'VOTES');
  const body = el('div');
  box.append(body);
  host.append(box);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/votes', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    body.replaceChildren();
    if (!data.items.length) {
      body.append(el('p', 'empty', '還沒有投票。下面設定好主題、選項和時間，會友首頁就會出現這一題。'));
    } else {
      for (const item of data.items) {
        const row = el('div');
        const note = el('p', 'error');
        const buttons = el('div', 'row');
        buttons.append(...voteActions(item, row, note, run));
        row.append(voteTally(item), buttons, note);
        // 收回中的這一題把編輯表單攤在它自己下面：欄位跟建立時一模一樣，差別只在內容
        // 已經先把他原本的主題、介紹、選項和時間填好，同工通常只動一兩個字。
        if (item.held) {
          row.append(voteEditor({
            initial: item,
            locked: item.total > 0,
            edit: { id: item.id },
            reload: run,
          }));
        }
        body.append(row);
      }
    }
    if (hint) body.prepend(el('p', 'status open', hint));
    body.append(el('p', 'notice', '人數、比例、誰投什麼只有同工看得到。這裡的票只算每個人最後那一次投的。'));
    body.append(voteEditor({ reload: run }));
  }
  await run();
}

// ------------------------------------------------------------- 每日讀經計畫
// 只有最高管理員排得出計畫、也才看得到所有人的進度（後端每一條 admin/plan-* 都再查一次）。
// 這裡的規矩是：動到「已經開始的日子」或「已經有人讀完的日子」那種改動，不是一顆按鈕就寫
// 進去——先叫伺服器算一份預覽給同工看清楚，同工再按第二顆寫著「套用」的按鈕，並當場再打
// 一次自己的密碼。計畫也沒有刪除鍵：「結束」只把狀態寫下來，過去讀過的一列都不動。
const PLAN_STATUS_TEXT = { active: ['進行中', 'on'], paused: ['暫停中', 'off'], ended: ['已結束', 'off'] };
const PLAN_AUDIENCE_TEXT = { all: '全站會友', picked: '點名參加' };
const PLAN_STATUSES = [['active', '進行中'], ['paused', '暫停中'], ['ended', '已結束']];
const PLAN_AUDIENCES = [['all', '全站會友'], ['picked', '點名參加']];
// 搜尋、只看還沒讀完、排序都是把參數送給伺服器（同一條 route 也是「誰看得到全部」那條線），
// 這裡不再自己篩第二遍，所以畫面和資料庫永遠是同一份答案。
const PLAN_SORTS = [['', '預設按姓名'], ['rate', '完成率'], ['chapters', '累積章數'], ['todo', '還沒讀的排前面']];

const planPlusDays = (date, amount) => new Date(Date.parse(`${date}T00:00:00Z`) + amount * 86400000)
  .toISOString().slice(0, 10);

const planItemText = (item) => `${item.name || bookName(item.book)} ${Number(item.chapter)} 章`;

const planChaptersText = (items) => (items.length ? items.map((item) => planItemText(item)).join('、') : '沒有章節');

const planRemainingText = (ms) => {
  const seconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  return seconds >= 90 ? `還要約 ${Math.ceil(seconds / 60)} 分鐘的播放` : `還要 ${seconds} 秒的播放`;
};

function selectBox(items, value) {
  const pick = el('select');
  for (const [item, text] of items) {
    const option = el('option', null, text);
    option.value = item;
    pick.append(option);
  }
  pick.value = items.some(([item]) => item === value) ? value : items[0][0];
  return pick;
}

// 建立與編輯共用這一張表。結束日預設抓一年，因為教會要的第一份就是全年讀經。
function planFormNodes(item) {
  const key = item ? item.id : 'new';
  const today = taipeiToday();
  const name = input(`pl-name-${key}`, item?.name ?? '', { maxLength: 60, placeholder: '例如：2026 全年讀經' });
  const startDate = dateBox(`pl-start-${key}`, item?.startDate ?? today);
  const endDate = dateBox(`pl-end-${key}`, item?.endDate ?? planPlusDays(today, 364));
  const book = el('select');
  for (const value of BIBLE_BOOKS) {
    const option = el('option', null, `${value.name}（${value.chapters} 章）`);
    option.value = value.id;
    book.append(option);
  }
  book.value = item?.startBook ?? 'GEN';
  const chapter = el('select');
  // 換了書卷就一定要重列章數：前一本選得到 150 章，後一本也許只有 1 章。
  const fillChapters = (keep) => {
    const total = BIBLE_BOOKS.find((value) => value.id === book.value)?.chapters ?? 1;
    const wanted = keep >= 1 && keep <= total ? keep : 1;
    chapter.replaceChildren();
    for (let i = 1; i <= total; i += 1) {
      const option = el('option', null, `第 ${i} 章`);
      option.value = String(i);
      chapter.append(option);
    }
    chapter.value = String(wanted);
  };
  fillChapters(Number(item?.startChapter ?? 1));
  book.addEventListener('change', () => fillChapters(1));
  const perDay = input(`pl-per-${key}`, String(item?.chaptersPerDay ?? 2), { type: 'number', min: 1, max: 5 });
  return {
    key,
    name,
    startDate,
    endDate,
    book,
    chapter,
    perDay,
    audience: selectBox(PLAN_AUDIENCES, item?.audience ?? 'all'),
    status: selectBox(PLAN_STATUSES, item?.status ?? 'active'),
    reminder: clockBox(`pl-remind-${key}`, item?.reminderTime ?? '', '例如 07:30（可留空）'),
  };
}

// 欄位先在這裡讀過一遍（和「聚會時間」那幾欄一樣，1930、7:5 都看得懂），
// 讀不通就講清楚哪一欄要怎麼打，不讓同工去猜伺服器回的那一句話。
function planFormValues(f, note) {
  if (!f.name.value.trim()) {
    note.textContent = '計畫名稱要填，會友在 App 裡看到的就是這幾個字。';
    return null;
  }
  const startDate = readDate(f.startDate);
  const endDate = readDate(f.endDate);
  if (!startDate || !endDate) {
    note.textContent = '開始日和結束日請打 2026-10-18 這樣。';
    return null;
  }
  if (endDate < startDate) {
    note.textContent = '結束日要比開始日晚，不然排不出要讀的日子。';
    return null;
  }
  const chaptersPerDay = Number(f.perDay.value);
  if (!Number.isInteger(chaptersPerDay) || chaptersPerDay < 1 || chaptersPerDay > 5) {
    note.textContent = '每日章數請填 1 到 5 之間的整數（一般設 2 章）。';
    return null;
  }
  let reminderTime = '';
  if (f.reminder.value.trim()) {
    reminderTime = readClock(f.reminder);
    if (!reminderTime) {
      note.textContent = '提醒時間請用 24 小時寫，例如 07:30（寫 730 也看得懂），不要提醒就留空。';
      return null;
    }
  }
  return {
    ...(f.key === 'new' ? {} : { id: f.key }),
    name: f.name.value.trim(),
    startDate,
    endDate,
    startBook: f.book.value,
    startChapter: Number(f.chapter.value),
    chaptersPerDay,
    audience: f.audience.value,
    status: f.status.value,
    reminderTime,
  };
}

// 預覽那一塊：把天數、頭尾各讀什麼、聖經會不會先讀完、會不會動到已經開始或已經讀完的
// 日子講出來，最後才是那顆會真的寫進資料庫的按鈕。
function previewPanel(values, preview, run) {
  const panel = el('div', 'confirm');
  const parts = [];
  const label = values.id ? '我看過預覽了，照這個安排套用' : '我看過預覽了，確認建立這份計畫';
  parts.push(el('h3', null, '預覽：照這樣排會變成什麼'));
  parts.push(el('p', null, `共 ${preview.days} 天，一天 ${values.chaptersPerDay} 章，全期排下來是 ${preview.chaptersTotal} 章。`));
  parts.push(el('p', null, `第一天（${formatDate(values.startDate)}）讀：${planChaptersText(preview.firstDay)}。`));
  parts.push(el('p', null, `最後一天（${formatDate(values.endDate)}）讀：${planChaptersText(preview.lastDay)}。`));
  parts.push(el('p', null, `從 ${bookName(values.startBook)} ${values.startChapter} 章到啟示錄最後一章，一共有 ${preview.sequenceLeft} 章可以排。`));
  if (preview.exhaustedAt) {
    parts.push(el('p', 'error', `聖經會在 ${formatDate(preview.exhaustedAt)} 讀完，之後沒章節可讀。要讀到結束日請把每日章數調小，或換一卷重來。`));
  }
  if (!preview.startsBeforeToday) {
    parts.push(el('p', 'notice', `這份計畫到 ${formatDate(values.startDate)} 才開始，在那之前不會有人出現進度，會友那裡也還沒有東西要讀。`));
  }
  const scope = preview.scope;
  if (!scope) {
    parts.push(el('p', 'notice', '這是一份還沒有建立過的計畫。按下面這顆只會新增這一份，不會動到任何人的紀錄。'));
  } else {
    if (!scope.touched) {
      parts.push(el('p', 'notice', '這幾欄跟現在一樣，排出來的日子不會變。'));
    } else if (scope.started) {
      parts.push(el('p', 'error', '這會動到已經開始的日子：從那一天起（含已經過去的日子）會照新的安排重排。'));
    } else {
      parts.push(el('p', 'notice', '這會重排這一段之後要讀的日子；這期間還沒有開始，所以動不到任何已完成的紀錄。'));
    }
    if (scope.completedInside > 0) {
      parts.push(el('p', 'error', `會動到 ${scope.completedInside} 個已讀完的日子。讀過的不會消失，但之後照新的排，天數與章數會重算。`));
    }
    if (scope.completedTotal) {
      parts.push(el('p', null, `這份計畫到現在一共已有 ${scope.completedTotal} 人次把某一天讀完（同一個人不同日子算兩人次）。`));
    }
  }
  const fail = el('p', 'error');
  const go = button(label);
  const back = button('先不要，讓我再看看', 'small ghost');
  go.addEventListener('click', async () => {
    if (planWriting) return;
    planWriting = true;
    go.disabled = true;
    go.textContent = '寫入中…';
    fail.textContent = '';
    try {
      // ack 是上面那顆按鈕的代價：預覽看過了、也認了，伺服器才讓這一趟動到已開始的日子。
      await api('admin/plan-save', { adminPasscode: passcode, body: { ...values, ack: true } });
      planFormKey = null;
      planNodes = null;
      await run(values.id
        ? '新的安排已經套用，進度表會照新的排。'
        : `「${values.name}」已經建好，會友現在在 App 裡就讀得到這一份。`);
    } catch (error) {
      fail.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = label;
    }
    planWriting = false;
  });
  back.addEventListener('click', () => panel.remove());
  panel.append(...parts, group('row', go, back), fail);
  return panel;
}

// 一條細細的進度條，把「到今天該讀幾天」跟「真的讀完幾天」擺在一起；顏色用全站已有的變數。
function planProgressBar(stats) {
  const wrap = el('div');
  wrap.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0 10px';
  const track = el('div');
  track.style.cssText = 'flex:1;height:8px;border-radius:4px;background:var(--surface-2);overflow:hidden';
  const fill = el('div');
  fill.style.cssText = `height:8px;border-radius:4px;background:var(--green);width:${Math.max(0, Math.min(100, stats.rate))}%`;
  track.append(fill);
  wrap.append(track, el('span', null, `${stats.daysDone}/${stats.dueDays} 天`));
  return wrap;
}

// 狀態那一顆：暫停可以恢復，結束只把狀態寫下來。這裡故意沒有刪除——教會要的是紀錄不會
// 因為一份計畫結束就不見，只是不再記新的進度。
function planStatusButtons(item, note, run) {
  const jobs = item.status === 'active'
    ? [['paused', '暫停'], ['ended', '結束這一份']]
    : item.status === 'paused'
      ? [['active', '恢復進行中'], ['ended', '結束這一份']]
      : [['active', '重新開始']];
  return jobs.map(([status, text]) => {
    const node = button(text, status === 'ended' ? 'small ghost danger' : 'small ghost');
    node.addEventListener('click', async () => {
      node.disabled = true;
      node.textContent = '處理中…';
      note.className = 'error';
      note.textContent = '';
      try {
        await api('admin/plan-status', { adminPasscode: passcode, body: { id: item.id, status } });
        await run(status === 'ended'
          ? '這份計畫已結束：過去讀過的都還在，只是不再記錄新的進度。'
          : '狀態已更新，會友那邊跟著變。');
      } catch (error) {
        note.textContent = messageFor(error.code);
        node.disabled = false;
        node.textContent = text;
      }
    });
    return node;
  });
}

// 平台的後台沒有排程器，所以「每到這個鐘頭自動發」做不到：這一顆是人（或教會自己排的
// 外部排程）每天按一次。同一個台北日第二次按，伺服器只回報「今天已經發過了」，不會重打手機。
function planRemindButton(item, note) {
  const node = button('今天發提醒', 'small ghost');
  node.addEventListener('click', async () => {
    node.disabled = true;
    node.textContent = '發送中…';
    note.className = 'error';
    note.textContent = '';
    try {
      const result = await api('admin/plan-remind', { adminPasscode: passcode, body: { planId: item.id } });
      const tally = result.push;
      note.className = 'status open';
      note.textContent = result.already
        ? `${formatDate(result.date)} 已經發過一次了，這一次沒有再送（同一個台北日只發一次）${tally ? `：上一次成功 ${tally.sent} 台、失敗 ${tally.failed}、訂閱已失效 ${tally.expired}。` : '，上一次發送的結果現在記錄裡看不到。'}`
        : tally && tally.total
          ? `已送達 ${tally.sent} 台（這一份計畫記錄上有訂閱的共 ${tally.total} 台）：失敗 ${tally.failed}、訂閱已失效 ${tally.expired}、來不及送 ${tally.skipped}。`
          : '這幾位還沒有已訂閱的裝置，沒有東西可送。等會友按「同意接收」後再來按一次。';
    } catch (error) {
      note.className = 'error';
      note.textContent = messageFor(error.code);
    }
    node.disabled = false;
    node.textContent = '今天發提醒';
  });
  return node;
}

function planRow(item, run) {
  const row = el('div', 'content-row');
  const state = PLAN_STATUS_TEXT[item.status] ?? PLAN_STATUS_TEXT.ended;
  row.append(el('h3', null, item.name));
  const meta = el('div', 'meta');
  meta.append(
    el('span', null, `${formatDate(item.startDate)} ～ ${formatDate(item.endDate)}`),
    el('span', null, `從 ${bookName(item.startBook)} ${item.startChapter} 章起，每天 ${item.chaptersPerDay} 章`),
    el('span', 'tag', PLAN_AUDIENCE_TEXT[item.audience] ?? item.audience),
    el('span', `tag ${state[1]}`, state[0]),
    el('span', null, item.reminderTime ? `提醒 ${item.reminderTime}` : '沒有填提醒時間'),
    el('span', null, `第 ${item.revision} 版`),
    el('span', null, item.updatedAt ? `最後更新 ${formatDate(localDate(item.updatedAt))}` : '還沒有更新過'),
  );
  row.append(meta);
  row.append(chipRow([
    ['參加人數', item.participants],
    ['讀完的天數', item.daysCompleted],
    ['讀完的章數', item.chaptersCompleted],
    ['到今天該讀', `${item.stats.dueDays} 天`],
    ['平均完成率', `${item.stats.rate}%`],
  ]));
  row.append(planProgressBar(item.stats));
  const note = el('p', 'error');
  const open = button(planSel === item.id ? '收起進度與名單' : '看進度與參加名單', 'small ghost');
  open.addEventListener('click', () => {
    planSel = planSel === item.id ? null : item.id;
    planMember = null;
    planDay = null;
    run();
  });
  const edit = button('編輯', 'small ghost');
  edit.addEventListener('click', () => { planFormKey = item.id; run(); });
  const buttons = group('row', open, edit);
  if (item.status === 'active') buttons.append(planRemindButton(item, note));
  buttons.append(...planStatusButtons(item, note, run));
  row.append(buttons, note);
  return row;
}

function planForm(item, run) {
  const box = card(item ? `編輯「${item.name}」` : '建立一份讀經計畫', item ? 'EDIT' : 'NEW');
  if (!planNodes || planNodes.key !== (item ? item.id : 'new')) planNodes = planFormNodes(item);
  const f = planNodes;
  const note = el('p', 'error');
  const preview = el('div');
  const label = item ? '儲存（先看預覽）' : '建立（先看預覽）';
  const save = button(label);
  save.addEventListener('click', async () => {
    note.className = 'error';
    note.textContent = '';
    const values = planFormValues(f, note);
    if (!values || planWriting) return;
    planWriting = true;
    save.disabled = true;
    save.textContent = '算給你看…';
    preview.replaceChildren(el('p', 'empty', '安排中…'));
    try {
      // 這一步完全不寫資料庫：先把「共幾天、頭尾各讀什麼、會不會動到已有的日子」算出來。
      const data = await api('admin/plan-preview', { adminPasscode: passcode, body: values });
      preview.replaceChildren(previewPanel(values, data.preview, run));
    } catch (error) {
      preview.replaceChildren();
      note.textContent = messageFor(error.code);
    }
    save.disabled = false;
    save.textContent = label;
    planWriting = false;
  });
  const cancel = button('不收不改', 'small ghost');
  cancel.addEventListener('click', () => {
    planFormKey = null;
    planNodes = null;
    run();
  });
  box.append(
    field('計畫名稱', f.name),
    group('row', field('開始日', f.startDate), field('結束日', f.endDate)),
    group('row', field('起始書卷', f.book), field('起始章數', f.chapter), field('每日章數（1 到 5）', f.perDay)),
    group('row', field('參與會友', f.audience), field('提醒時間（可留空）', f.reminder), field('狀態', f.status)),
    el('p', 'notice', '選「全站會友」時每一位有效會友自動算進來；選「點名參加」要在下面一位一位加。'),
    el('p', 'notice', '提醒時間只是記在計畫上；這裡沒有排程器，時間到了不會自己發。'),
    el('p', 'notice', '按第一顆還不會改到資料，先算給你看；按第二顆再打一次密碼才會寫進去。'),
    group('row', save, cancel),
    note,
    preview,
  );
  return box;
}

function progressTable(data, run) {
  const parts = [];
  const todayItems = data.rows[0]?.todayChapters ?? [];
  // 今天的章節是整份計畫共用的，但只能從列出來的人身上拿到；篩選後沒有人時，
  // 「沒有章節」可能是篩選造成的，不是聖經讀完了，所以這一句要分三種狀況講。
  const dayText = !data.todayDate
    ? `這份計畫從 ${formatDate(data.plan.startDate)} 才開始，到今天還沒有要讀的日子。`
    : todayItems.length
      ? `今天是 ${formatDate(data.todayDate)}，該讀的是 ${planChaptersText(todayItems)}。`
      : data.rows.length
        ? `今天是 ${formatDate(data.todayDate)}，這一天的安排裡已經沒有章節了（聖經從頭排到啟示錄最後一章，讀完了）。`
        : `今天是 ${formatDate(data.todayDate)}；篩選後這裡只列符合的人，要列出一個人才看得到他的章節。`;
  parts.push(el('p', 'notice', dayText));
  parts.push(chipRow([
    ['符合篩選的人數', data.counts.participants],
    ['今天已讀完', data.counts.doneToday],
    ['今天還沒讀完', data.counts.untouched],
  ]));
  if (data.truncated) {
    parts.push(el('p', 'notice', '完成紀錄太多，這裡只算了前面一批，累積章數與完成率會比實際少一點。'));
  }
  if (!data.rows.length) {
    parts.push(el('p', 'empty', data.counts.participants
      ? '依上面的關鍵字與勾選，沒有人符合。把關鍵字清空、取消勾選，就可以看到全部的人。'
      : '這份現在沒有參加的人：點名參加要在下面加人；全站會友要名單上有有效會友。'));
  } else {
    const table = el('table');
    const head = el('tr');
    head.append(
      el('th', null, '姓名'), el('th', null, '今天'), el('th', null, '今天該讀'),
      el('th', null, '累積章數'), el('th', null, '完成率'), el('th', null, '最後更新'),
    );
    table.append(head);
    for (const row of data.rows) {
      const tr = el('tr');
      tr.tabIndex = 0;
      tr.style.cursor = 'pointer';
      const open = () => {
        planMember = { id: row.memberId, name: row.name };
        planDay = null;
        run();
      };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', (event) => { if (event.key === 'Enter') open(); });
      tr.append(
        el('td', null, row.name),
        el('td', row.todayDone ? 'mark' : null, row.todayDone ? '已讀完' : '還沒'),
        el('td', null, planChaptersText(row.todayChapters)),
        el('td', null, `${row.chaptersDone} 章（${row.daysDone} 天）`),
        el('td', row.rate >= 60 ? 'mark' : null, `${row.rate}%`),
        el('td', null, row.lastDoneAt ? `${formatDate(localDate(row.lastDoneAt))} ${formatClock(row.lastDoneAt)}` : '還沒有紀錄'),
      );
      table.append(tr);
    }
    const scroll = el('div', 'scroll');
    scroll.append(table);
    parts.push(scroll);
    parts.push(el('p', 'notice', '按一列就看這個人每天讀了哪幾章；用鍵盤時移到該列按 Enter 也打得開。'));
  }
  parts.push(el('p', 'notice', '「讀完」由伺服器定：每一章都播到最後一節才算。它不證明人有沒有專心聽。'));
  return parts;
}

async function progressPanel(plan, host, run) {
  const box = card(`進度表｜${plan.name}`, 'PROGRESS');
  host.append(box);
  if (plan.status !== 'active') {
    box.append(el('p', 'notice', plan.status === 'paused'
      ? '這份計畫暫停中：會友讀得到以前的日子，但不會再記錄新的完成。'
      : '這份計畫已結束：下面這份表留的是過去讀過的紀錄，不再記錄新的進度。'));
  }
  const q = input('plan-search', planQuery, { maxLength: 40, placeholder: '姓名（可留空）', autoComplete: 'off' });
  const only = tickBox('只看還沒讀完的', planOnlyTodo);
  const sort = selectBox(PLAN_SORTS, planSort);
  const reload = button('重新載入', 'small ghost');
  const result = el('div');
  box.append(group('row', field('搜尋姓名', q), only.wrap, field('排序', sort)), reload, result);

  async function load() {
    planQuery = q.value.trim();
    planOnlyTodo = only.box.checked;
    planSort = sort.value;
    result.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/plan-progress', {
        adminPasscode: passcode,
        params: {
          planId: plan.id,
          ...(planQuery ? { q: planQuery } : {}),
          ...(planOnlyTodo ? { only: 'todo' } : {}),
          ...(planSort ? { sort: planSort } : {}),
        },
      });
    } catch (error) {
      showError(result, error.code);
      return;
    }
    result.replaceChildren(...progressTable(data, run));
  }

  reload.addEventListener('click', load);
  only.box.addEventListener('change', load);
  sort.addEventListener('change', load);
  q.addEventListener('change', load);
  q.addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
  await load();
}

// 點名參加的那一份才需要這張名單。移出只是讓這個人不再進進度表，他在資料庫裡讀完的
// 日子一列都不動——教會要的是「不追著人跑」，不是「把讀過的抹掉」，所以這裡要講明白。
async function rosterPanel(plan, host) {
  const box = card(`參加名單｜${plan.name}`, 'ROSTER');
  host.append(box);
  const body = el('div');
  box.append(body);

  async function load(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data, roster;
    try {
      data = await api('admin/plan-progress', { adminPasscode: passcode, params: { planId: plan.id } });
      roster = await api('admin/members', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const records = new Map(roster.members.map((m) => [m.id, m]));
    const parts = [];
    if (hint) parts.push(el('p', 'status open', hint));
    parts.push(el('p', 'notice', '移出名單只是不再進進度表；讀過的日子不會消失，隨時可以再加回來。'));
    if (!data.rows.length) {
      parts.push(el('p', 'empty', '這份計畫還沒有參加的人。在下面選一位會友按「加進來」就好，一位一位加。'));
    } else {
      const list = el('ul', 'list');
      for (const row of data.rows) {
        const item = el('li');
        const m = records.get(row.memberId);
        item.append(el('span', null, m ? label(m) : row.name));
        const out = button('移出', 'small ghost danger');
        out.addEventListener('click', async () => {
          out.disabled = true;
          out.textContent = '處理中…';
          try {
            await api('admin/plan-member', {
              adminPasscode: passcode,
              body: { planId: plan.id, memberId: row.memberId, remove: true },
            });
            await load(`${m ? label(m) : row.name} 已從名單移出；他過去讀完的 ${row.chaptersDone} 章仍然留著，沒有跟著一起移除。`);
          } catch (error) {
            out.disabled = false;
            out.textContent = '移出';
            showError(body, error.code);
          }
        });
        item.append(out);
        list.append(item);
      }
      parts.push(list);
    }

    const enrolled = new Set(data.rows.map((row) => row.memberId));
    const candidates = roster.members.filter((m) => m.active && !enrolled.has(m.id));
    if (!candidates.length) {
      parts.push(el('p', 'empty', roster.members.some((m) => m.active)
        ? '名單上的有效會友都已經在這份計畫裡了。'
        : '名單裡還沒有可用的會友：請先到「會友名單」把新人確認，再回來加人。'));
    } else {
      const pick = el('select');
      for (const m of candidates) {
        const option = el('option', null, `${label(m)}（${categoryLabel(m.category)}）`);
        option.value = m.id;
        pick.append(option);
      }
      const add = button('加進來', 'small');
      add.addEventListener('click', async () => {
        add.disabled = true;
        add.textContent = '處理中…';
        try {
          const result = await api('admin/plan-member', { adminPasscode: passcode, body: { planId: plan.id, memberId: pick.value } });
          const who = candidates.find((m) => m.id === pick.value);
          await load(result.already
            ? `${who ? who.name : '這一個人'} 本來就在名單上，沒有重複加。`
            : `${who ? who.name : '這一個人'} 已加入，從今天起就會出現在進度表裡。`);
        } catch (error) {
          add.disabled = false;
          add.textContent = '加進來';
          showError(body, error.code);
        }
      });
      parts.push(group('row', field('要加哪一位', pick), add));
      parts.push(el('p', 'notice', '一次加一位。孩子也在名單裡，進度獨立記在他名下，不會跟家長混在一起。'));
    }
    body.replaceChildren(...parts);
  }
  await load();
}

// 一天的章節級播放狀態：卡在哪一章、播到第幾節、還差多少播放時間。
function planDayPanel(day) {
  const box = el('div');
  if (day.finished) {
    box.append(el('p', 'notice', '這一天已經沒有要讀的章節了（聖經讀完了），沒有東西要播，也不需要記完成。'));
    return box;
  }
  const list = el('ul', 'list');
  for (const item of day.chapters) {
    const row = el('li');
    row.append(el('span', null, `${planItemText(item)}（共 ${item.verses} 節）`));
    row.append(el('span', `tag ${item.ended ? 'on' : 'off'}`, item.ended
      ? '已播到最後一節'
      : `播到第 ${Number(item.at)} 節，${planRemainingText(item.remainingMs)}`));
    list.append(row);
  }
  box.append(list);
  box.append(el('p', 'notice', day.done
    ? `這一天已算讀完（${day.doneAt ? `${formatDate(localDate(day.doneAt))} ${formatClock(day.doneAt)}` : '時間記錄裡沒有留下'}）。`
    : `這一天還沒有算讀完：${day.allEnded ? '每一章都播到最後一節，時鐘一過就自動記成完成，會友不用按東西。' : '要每一章都播到最後一節，這一天才會自動記成完成。'}「讀完」由伺服器看播放紀錄決定。`));
  return box;
}

function historyDay(plan, memberId, day, autoOpen) {
  const row = el('div', 'content-row');
  const head = el('div', 'meta');
  head.append(
    el('span', null, formatDate(day.date)),
    el('span', 'tag on', `讀完 ${day.chapters} 章`),
    el('span', null, `存檔時是第 ${day.revision} 版`),
    el('span', null, day.doneAt ? `${formatDate(localDate(day.doneAt))} ${formatClock(day.doneAt)} 記為完成` : '沒有留下完成的時間'),
  );
  row.append(head);
  const same = day.items.length === day.now.length
    && day.items.every((item, i) => item.book === day.now[i].book && Number(item.chapter) === Number(day.now[i].chapter));
  if (!day.items.length) {
    row.append(el('p', 'notice', `這一天存的是「讀完 ${day.chapters} 章」，沒留章節清單；照現在的計畫會排「${planChaptersText(day.now)}」。`));
  } else if (same) {
    row.append(el('p', null, `當天實際讀的章節（存檔）：${planChaptersText(day.items)}。跟照現在的計畫排的完全一樣。`));
  } else {
    // 計畫被改過時，存檔那一列才是他當天真的讀過的內容；重算出來的只是「現在會排的」。
    row.append(el('p', 'error', `這一天的紀錄跟現在的計畫不一樣：存檔裡他實際讀的是「${planChaptersText(day.items)}」，照現在第 ${plan.revision} 版的安排這一天會排「${planChaptersText(day.now)}」。計畫改過會留下這差別，兩邊都列出來，不混成一張。`));
  }
  const panel = el('div');
  const more = button('看這一天朗讀到哪裡', 'small ghost');
  const open = async () => {
    panel.hidden = false;
    planDay = { memberId, date: day.date };
    more.textContent = '收起這一天';
    panel.replaceChildren(el('p', 'empty', '讀取中…'));
    try {
      const data = await api('admin/plan-day', {
        adminPasscode: passcode,
        params: { planId: plan.id, memberId, date: day.date },
      });
      panel.replaceChildren(planDayPanel(data.day));
    } catch (error) {
      panel.replaceChildren(el('p', 'error', messageFor(error.code)));
    }
  };
  const close = () => {
    planDay = null;
    panel.hidden = true;
    panel.replaceChildren();
    more.textContent = '看這一天朗讀到哪裡';
  };
  more.addEventListener('click', () => { if (panel.hidden) open(); else close(); });
  row.append(more, panel);
  if (autoOpen) open();
  return row;
}

async function historyPanel(plan, host, run) {
  const box = card(`每日歷史｜${planMember.name}`, 'HISTORY');
  host.append(box);
  const back = button('回到進度表', 'small ghost');
  back.addEventListener('click', () => {
    planMember = null;
    planDay = null;
    run();
  });
  box.append(back);
  let data;
  try {
    data = await api('admin/plan-history', {
      adminPasscode: passcode,
      params: { planId: plan.id, memberId: planMember.id },
    });
  } catch (error) {
    showError(box, error.code);
    return;
  }
  box.append(chipRow([
    ['讀完的天數', data.stats.daysDone],
    ['讀完的章數', data.stats.chaptersDone],
    ['到今天該讀', `${data.stats.dueDays} 天`],
    ['完成率', `${data.stats.rate}%`],
  ]));
  box.append(el('p', 'notice', '每一天列兩份章節：那天存下來實際讀的，和照現在計畫會排的。兩邊不一樣就是計畫改過。'));
  if (data.truncated) {
    box.append(el('p', 'notice', '這個人的紀錄很長，這裡只列最近的一段。'));
  }
  if (!data.days.length) {
    box.append(el('p', 'empty', '這位還沒有任何一天完成。打開這一天的任何一章，播放器就會開始記錄。'));
    return;
  }
  for (const day of data.days) {
    box.append(historyDay(plan, planMember.id, day, planDay
      && planDay.memberId === planMember.id
      && planDay.date === day.date));
  }
}

async function viewPlans(host) {
  const box = card('讀經計畫', 'READING PLAN');
  const body = el('div');
  box.append(body);
  host.append(box);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/plans', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const parts = [];
    if (hint) parts.push(el('p', 'status open', hint));
    parts.push(el('p', 'notice', `今天是 ${formatDate(data.today)}。計畫從某一卷某一章開始，每天排固定章數；每一章播到最後一節才算讀完。`));
    parts.push(el('p', 'notice', '這一頁只有最高管理員看得到。要改已經開始或已有人讀完的日子，一定要先看預覽再確認。'));
    parts.push(el('p', 'notice', '這裡沒有排程器，「今天發提醒」要人按，一天按一次。同一天再按會說「今天已經發過了」，不會重複打。'));
    parts.push(el('p', 'notice', '計畫沒有刪除鍵。「結束這一份」只改狀態，讀過的日子都不動，隨時可以改回來。'));
    if (!data.items.length) {
      parts.push(el('p', 'empty', '還沒有讀經計畫。按「建立一份讀經計畫」，選名字、日子、起點、一天幾章就會排好。建議一天 2 章。'));
    }
    const create = button(planFormKey === 'new' ? '先不要建立了' : '建立一份讀經計畫', planFormKey === 'new' ? 'small ghost' : undefined);
    create.addEventListener('click', () => {
      if (planFormKey === 'new') {
        planFormKey = null;
        planNodes = null;
      } else {
        planFormKey = 'new';
      }
      run();
    });
    parts.push(create);
    for (const item of data.items) parts.push(planRow(item, run));
    if (planFormKey) {
      const editing = planFormKey === 'new' ? null : data.items.find((item) => item.id === planFormKey) ?? null;
      if (planFormKey !== 'new' && !editing) {
        planFormKey = null;
        planNodes = null;
      } else {
        parts.push(planForm(editing, run));
      }
    }
    body.replaceChildren(...parts);

    const selected = data.items.find((item) => item.id === planSel) ?? null;
    if (!selected) return;
    if (planMember) {
      await historyPanel(selected, body, run);
      return;
    }
    await progressPanel(selected, body, run);
    if (selected.audience === 'picked') {
      await rosterPanel(selected, body);
    } else {
      body.append(el('p', 'notice', '這份是給全站會友的，名單自動跟著會友名單。只要幾個人參加，按「編輯」改成「點名參加」再一位一位加。'));
    }
  }
  await run();
}

// ------------------------------------------------------------ 內容管理共用
function tickBox(labelText, checked) {
  const box = el('input');
  box.type = 'checkbox';
  box.checked = Boolean(checked);
  const wrap = el('label', 'tick');
  wrap.append(box, el('span', null, labelText));
  return { wrap, box };
}

// Every content write is refused by the server when the caller is not staff, so
// these panels are about convenience, never about protection.
function contentDelete(panel, host, action, id, question, reload) {
  const yes = button('確定刪除', 'small danger');
  const no = button('取消', 'small ghost');
  const note = el('p', 'error');
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    no.disabled = true;
    try {
      await api(action, { adminPasscode: passcode, body: { id } });
      await reload('已刪除。');
    } catch (error) {
      yes.disabled = false;
      no.disabled = false;
      note.textContent = messageFor(error.code);
    }
  });
  no.addEventListener('click', () => panel.remove());
  panel.append(el('p', null, question), yes, no, note);
  host.append(panel);
}

// ------------------------------------------------------------- 首頁輪播圖片
async function viewSlides(host) {
  const box = card('首頁輪播圖片', 'CAROUSEL');
  const body = el('div');
  box.append(body);
  host.append(box);
  host.append(slideForm());

  let items = [];

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    try {
      items = (await api('admin/slides', { adminPasscode: passcode })).items;
    } catch (error) {
      showError(body, error.code);
      return;
    }
    if (!items.length) {
      body.replaceChildren(el('p', 'empty', '還沒有輪播圖片。上傳一張之後，會友首頁的中間就會開始輪播。'));
    } else {
      items.forEach((item, index) => body.append(slideRow(item, index, items, run)));
    }
    if (hint) body.prepend(el('p', 'status open', hint));
  }
  await run();
}

function slideRow(item, index, all, run) {
  const row = el('div', 'content-row');
  // 只列檔名，不畫圖：一張原圖就能把手機與電腦畫面上的按鈕全部擠出視窗。
  const file = el('p', 'slide-file', `圖片檔：${item.fileName}`);

  const title = input(`slide-title-${item.id}`, item.title, { maxLength: 60 });
  const description = input(`slide-desc-${item.id}`, item.description, { maxLength: 120, placeholder: '一句話說明（可留空）' });
  const link = input(`slide-link-${item.id}`, item.linkUrl, { maxLength: 300, placeholder: '相關活動網址（可留空，https 開頭）' });
  const note = el('p', 'error');

  const save = button('儲存', 'small');
  save.addEventListener('click', async () => {
    if (!title.value.trim()) { note.textContent = '標題要填，會友才知道這一張是什麼。'; return; }
    save.disabled = true;
    save.textContent = '儲存中…';
    note.textContent = '';
    try {
      await api('admin/slide-edit', {
        adminPasscode: passcode,
        body: {
          id: item.id, title: title.value.trim(), description: description.value.trim(),
          linkUrl: link.value.trim(), sortOrder: item.sortOrder,
        },
      });
      await run('這一張已更新。');
    } catch (error) {
      note.textContent = messageFor(error.code);
      save.disabled = false;
      save.textContent = '儲存';
    }
  });

  const move = async (amount) => {
    const next = all.slice();
    const target = index + amount;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try {
      await api('admin/slide-sort', {
        adminPasscode: passcode,
        body: { orders: next.map((slide, position) => ({ id: slide.id, sortOrder: position })) },
      });
      await run('輪播順序已更新。');
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
  };
  const up = button('往前', 'small ghost');
  up.disabled = index === 0;
  up.addEventListener('click', () => move(-1));
  const down = button('往後', 'small ghost');
  down.disabled = index === all.length - 1;
  down.addEventListener('click', () => move(1));

  const del = button('刪除', 'small ghost danger');
  del.addEventListener('click', () => {
    row.querySelector('.confirm')?.remove();
    contentDelete(el('div', 'confirm'), row, 'admin/slide-delete', item.id,
      '確定要把這一張從首頁拿掉嗎？圖片檔也會一併刪除，無法復原。', run);
  });

  row.append(file,
    field(`第 ${index + 1} 張的標題（共 ${all.length} 張）`, title),
    field('簡短說明', description),
    field('相關活動網址', link),
    group('row', save, up, down, del), note);
  return row;
}

function slideForm() {
  const wrap = el('div', 'adder');
  wrap.append(el('h3', null, '上傳新的一張'));
  const file = el('input');
  file.type = 'file';
  file.accept = 'image/jpeg,image/png,image/webp';
  const title = input('slide-new-title', '', { maxLength: 60, placeholder: '這一張的標題' });
  const description = input('slide-new-desc', '', { maxLength: 120, placeholder: '簡短說明（可留空）' });
  const link = input('slide-new-link', '', { maxLength: 300, placeholder: '相關活動網址（可留空）' });
  const go = button('上傳並加入輪播', 'small');
  const note = el('p', 'error');

  go.addEventListener('click', async () => {
    const image = file.files && file.files[0];
    if (!image) { note.textContent = '請先按上面選一個圖片檔（JPG、PNG 或 WebP，2MB 以內）。'; return; }
    if (!title.value.trim()) { note.textContent = '標題要填，會友才知道這一張是什麼。'; return; }
    go.disabled = true;
    go.textContent = '上傳中…';
    note.textContent = '';
    try {
      await uploadSlide(image, {
        title: title.value.trim(), description: description.value.trim(), linkUrl: link.value.trim(),
        sortOrder: 999, adminPasscode: passcode,
      });
      render();
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '上傳並加入輪播';
    }
  });

  wrap.append(
    el('p', 'notice', '只收 JPG／PNG／WebP，上限 2MB。新圖片排在最後，用旁邊的「往前」調順序。'),
    field('選圖片檔', file), field('標題', title), field('簡短說明', description), field('相關活動網址', link),
    go, note,
  );
  const box = card('上傳輪播圖片', 'UPLOAD');
  box.append(wrap);
  return box;
}

// ------------------------------------------------------------------ 最新消息
const NOTICE_KINDS = [['worker', '同工通知'], ['system', '系統通知']];

async function viewNotices(host) {
  const box = card('最新消息與活動公告', 'NOTICES');
  const body = el('div');
  box.append(body);
  host.append(box);
  host.append(noticeForm());

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let items;
    try {
      items = (await api('admin/notices', { adminPasscode: passcode })).items;
    } catch (error) {
      showError(body, error.code);
      return;
    }
    if (!items.length) {
      body.replaceChildren(el('p', 'empty', '還沒有公告。用下面的「新增一則公告」寫第一則，會友首頁的「最新消息」就會出現。'));
    } else {
      for (const item of items) body.append(noticeRow(item, run));
    }
    if (hint) body.prepend(el('p', 'status open', hint));
    body.append(el('p', 'notice', '「置頂」排在最上面；「重要公告」多一個紅色標記。收回來的只有這裡看得到。要推播就在已發布的那一則按「推播這則」。'));
  }
  await run();
}

function noticeRow(item, run) {
  const row = el('div', 'content-row');
  const title = input(`notice-title-${item.id}`, item.title, { maxLength: 60 });
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 3;
  area.value = item.body;

  const kind = el('select');
  for (const [value, label] of NOTICE_KINDS) {
    const option = el('option', null, label);
    option.value = value;
    kind.append(option);
  }
  kind.value = item.kind;

  const author = input(`notice-author-${item.id}`, item.author, { maxLength: 40, placeholder: '發布者（可留空，預設寫「管理員」）' });
  const eventDate = dateBox(`notice-date-${item.id}`, item.eventDate);
  const pinned = tickBox('置頂', item.pinned);
  const important = tickBox('重要公告', item.important);
  const published = tickBox('已發布', item.published);
  const ended = tickBox('已結束', item.ended);
  const note = el('p', 'error');

  const fields = () => ({
    id: item.id,
    title: title.value.trim(),
    body: area.value,
    kind: kind.value,
    author: author.value.trim(),
    pinned: pinned.box.checked,
    important: important.box.checked,
    published: published.box.checked,
    ended: ended.box.checked,
    eventDate: eventDate.value.trim(),
  });

  const send = async (values, message) => {
    if (!values.title) { note.textContent = '標題要填。'; return false; }
    if (values.eventDate && !readDate(eventDate)) {
      note.textContent = `活動日期你打的「${eventDate.value}」不看。請寫 2026-10-25 這種格式。`;
      return false;
    }
    try {
      await api('admin/notice-save', { adminPasscode: passcode, body: values });
      await run(message);
      return true;
    } catch (error) {
      note.textContent = messageFor(error.code);
      return false;
    }
  };

  const save = button('儲存', 'small');
  save.addEventListener('click', async () => {
    save.disabled = true;
    if (!await send(fields(), '這一則已更新。')) save.disabled = false;
  });

  const flip = button(item.published ? '收回（會友看不到）' : '發布（會友看得到）', 'small ghost');
  flip.addEventListener('click', async () => {
    flip.disabled = true;
    const values = fields();
    values.published = !values.published;
    if (!await send(values, values.published
      ? '已發布，會友首頁的「最新消息」現在看得到。'
      : '已收回，只有後台還看得到這一則。')) flip.disabled = false;
  });

  const del = button('刪除', 'small ghost danger');
  del.addEventListener('click', () => {
    row.querySelector('.confirm')?.remove();
    contentDelete(el('div', 'confirm'), row, 'admin/notice-delete', item.id,
      `確定要刪除「${item.title}」嗎？會友那一路也會跟著消失，無法復原。`, run);
  });

  // 推播不是自動排的：這一則推不推，由同工在這裡按一次決定，畫面上就會看到
  // 伺服器回報的實際結果（成功幾台、失敗幾台、訂閱已失效幾台）。
  const pushNote = el('p', 'status wait');
  pushNote.hidden = true;
  const pushBtn = button('推播這則', 'small ghost');
  pushBtn.disabled = !item.published;
  pushBtn.addEventListener('click', async () => {
    pushBtn.disabled = true;
    pushBtn.textContent = '發送中…';
    pushNote.hidden = false;
    pushNote.className = 'status wait';
    pushNote.textContent = '正在一台一台送，請稍等…';
    try {
      const result = await api('admin/push-send', { adminPasscode: passcode, body: { noticeId: item.id } });
      const tally = result.push;
      pushNote.className = `status ${tally.sent ? 'done' : 'shut'}`;
      pushNote.textContent = tally.total
        ? `已送達 ${tally.sent} 台（記錄上共 ${tally.total} 台已訂閱）：失敗 ${tally.failed}、訂閱已失效 ${tally.expired}、來不及送 ${tally.skipped}。`
        : '還沒有已訂閱的裝置，這一則推不出去。等會友按「同意接收」後再來按一次。';
    } catch (error) {
      pushNote.className = 'status shut';
      pushNote.textContent = messageFor(error.code);
    }
    pushBtn.textContent = '推播這則';
    pushBtn.disabled = !item.published;
  });

  const ticks = group('row', pinned.wrap, important.wrap, published.wrap, ended.wrap);
  row.append(
    group('meta',
      el('span', null, `發布於 ${formatDate(item.createdAt)}`),
      el('span', `tag ${item.published ? 'on' : 'off'}`, item.published ? '已發布' : '未發布')),
    field('標題', title), field('內文', area),
    group('row', field('來源', kind), field('發布者', author), field('活動日期', eventDate)),
    ticks, group('row', save, flip, pushBtn, del), pushNote, note,
  );
  return row;
}

function noticeForm() {
  const box = card('新增一則公告', 'NEW');
  const title = input('notice-new-title', '', { maxLength: 60, placeholder: '例如：本週五禱告會改到線上' });
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 4;
  area.placeholder = '要讓會友知道的內容，可以分行寫。';
  const kind = el('select');
  for (const [value, label] of NOTICE_KINDS) {
    const option = el('option', null, label);
    option.value = value;
    kind.append(option);
  }
  kind.value = 'worker';
  const author = input('notice-new-author', '', { maxLength: 40, placeholder: '發布者（可留空，預設寫「管理員」）' });
  const eventDate = dateBox('notice-new-date', '');
  const pinned = tickBox('置頂', false);
  const important = tickBox('重要公告', false);
  const go = button('新增並發布');
  const note = el('p', 'error');

  go.addEventListener('click', async () => {
    if (!title.value.trim()) { note.textContent = '標題要填。'; return; }
    if (eventDate.value.trim() && !readDate(eventDate)) {
      note.textContent = `活動日期你打的「${eventDate.value}」不看。請寫 2026-10-25 這種格式，或留空。`;
      return;
    }
    go.disabled = true;
    go.textContent = '送出中…';
    note.textContent = '';
    try {
      await api('admin/notice-save', {
        adminPasscode: passcode,
        body: {
          title: title.value.trim(), body: area.value, kind: kind.value, author: author.value.trim(),
          pinned: pinned.box.checked, important: important.box.checked, published: true, ended: false,
          eventDate: eventDate.value.trim(),
        },
      });
      render();
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '新增並發布';
    }
  });

  box.append(
    field('標題', title), field('內文', area),
    group('row', field('來源', kind), field('發布者', author), field('活動日期（可留空）', eventDate)),
    group('row', pinned.wrap, important.wrap),
    go, note,
    el('p', 'notice', '新增後直接發布，會友首頁按「最新消息」就看到。還沒寫好就先按新增，再到清單裡按「收回」。'),
  );
  return box;
}

// ------------------------------------------------------------------ 活動行事曆
async function viewEvents(host) {
  const box = card('聚會與活動行事曆', 'EVENTS');
  const body = el('div');
  box.append(body);
  host.append(box);
  host.append(eventForm());

  const now = taipeiToday();
  if (!eventMonth) eventMonth = now.slice(0, 7);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let items;
    try {
      items = (await api('admin/events', { adminPasscode: passcode, params: { month: eventMonth } })).items;
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const bar = el('div', 'row');
    const month = monthBox('event-month', eventMonth);
    const jump = button('看這一個月', 'small ghost');
    jump.addEventListener('click', () => {
      const value = readMonth(month);
      if (!value) { showError(body, 'invalid_content'); return; }
      eventMonth = value;
      run();
    });
    const prev = button('前一個月', 'small ghost');
    prev.addEventListener('click', () => {
      const [year, m] = eventMonth.split('-').map(Number);
      eventMonth = new Date(Date.UTC(year, m - 2, 1)).toISOString().slice(0, 7);
      run();
    });
    const next = button('下一個月', 'small ghost');
    next.addEventListener('click', () => {
      const [year, m] = eventMonth.split('-').map(Number);
      eventMonth = new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 7);
      run();
    });
    bar.append(field(`${eventMonth} 的活動`, month), jump, prev, next);
    body.replaceChildren(bar);
    if (hint) body.append(el('p', 'status open', hint));
    if (!items.length) {
      body.append(el('p', 'empty', '這個月還沒有活動。用下面的「新增一個活動」加一場。'));
    } else {
      for (const item of items) body.append(eventRow(item, run));
    }
    body.append(el('p', 'notice', '活動會同時出現在會友的「教會行事曆」和「最新消息」。結束之後仍保留一個月，標成「已結束」。'));
  }
  await run();
}

function eventRow(item, run) {
  const row = el('div', 'content-row');
  const [startDay, startClock] = String(item.startsAt).split(' ');
  const [endDay, endClock] = String(item.endsAt).split(' ');
  const title = input(`event-title-${item.id}`, item.title, { maxLength: 60 });
  const startDate = dateBox(`event-sd-${item.id}`, startDay);
  const startTime = clockBox(`event-st-${item.id}`, startClock ?? '09:00');
  const endDate = dateBox(`event-ed-${item.id}`, endDay);
  const endTime = clockBox(`event-et-${item.id}`, endClock ?? '09:00');
  const location = input(`event-loc-${item.id}`, item.location, { maxLength: 100, placeholder: '地點（可留空）' });
  const signup = input(`event-signup-${item.id}`, item.signup, { maxLength: 200, placeholder: '怎麼報名（可留空）' });
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 3;
  area.value = item.body;
  const note = el('p', 'error');

  const save = button('儲存', 'small');
  save.addEventListener('click', async () => {
    if (!title.value.trim()) { note.textContent = '標題要填。'; return; }
    const dates = [readDate(startDate), readClock(startTime), readDate(endDate), readClock(endTime)];
    if (dates.some((value) => !value)) {
      note.textContent = '日期請寫 2026-10-25，時間請寫 19:30 這種 24 小時格式。';
      return;
    }
    if (endDate.value < startDate.value || (endDate.value === startDate.value && endTime.value <= startTime.value)) {
      note.textContent = '結束時間要比開始時間晚。';
      return;
    }
    save.disabled = true;
    save.textContent = '儲存中…';
    note.textContent = '';
    try {
      await api('admin/event-save', {
        adminPasscode: passcode,
        body: {
          id: item.id, title: title.value.trim(), body: area.value,
          startsAt: `${startDate.value} ${startTime.value}`, endsAt: `${endDate.value} ${endTime.value}`,
          location: location.value.trim(), signup: signup.value.trim(),
        },
      });
      await run('這一場活動已更新。');
    } catch (error) {
      note.textContent = messageFor(error.code);
      save.disabled = false;
      save.textContent = '儲存';
    }
  });

  const del = button('刪除', 'small ghost danger');
  del.addEventListener('click', () => {
    row.querySelector('.confirm')?.remove();
    contentDelete(el('div', 'confirm'), row, 'admin/event-delete', item.id,
      `確定要刪除「${item.title}」嗎？會友的行事曆與最新消息會一起看不到，無法復原。`, run);
  });

  row.append(
    field('活動名稱', title),
    group('row', field('開始日期', startDate), field('開始時間', startTime), field('結束日期', endDate), field('結束時間', endTime)),
    field('地點', location), field('報名方式', signup), field('說明', area),
    group('row', save, del), note,
  );
  return row;
}

function eventForm() {
  const box = card('新增一個活動', 'NEW');
  const title = input('event-new-title', '', { maxLength: 60, placeholder: '例如：秋季洗禮暨教會聚餐' });
  const today = taipeiToday();
  const startDate = dateBox('event-new-sd', today);
  const startTime = clockBox('event-new-st', '09:30');
  const endDate = dateBox('event-new-ed', today);
  const endTime = clockBox('event-new-et', '11:30');
  const location = input('event-new-loc', '', { maxLength: 100, placeholder: '地點（可留空）' });
  const signup = input('event-new-signup', '', { maxLength: 200, placeholder: '例如：向張傳道登記，10/20 截止' });
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 3;
  area.placeholder = '活動說明（可留空）';
  const go = button('新增並公告');
  const note = el('p', 'error');

  go.addEventListener('click', async () => {
    if (!title.value.trim()) { note.textContent = '活動名稱要填。'; return; }
    const values = [readDate(startDate), readClock(startTime), readDate(endDate), readClock(endTime)];
    if (values.some((value) => !value)) {
      note.textContent = '日期請寫 2026-10-25，時間請寫 19:30 這種 24 小時格式，或按下面那一排按鈕。';
      return;
    }
    if (endDate.value < startDate.value || (endDate.value === startDate.value && endTime.value <= startTime.value)) {
      note.textContent = '結束時間要比開始時間晚。';
      return;
    }
    go.disabled = true;
    go.textContent = '送出中…';
    note.textContent = '';
    try {
      await api('admin/event-save', {
        adminPasscode: passcode,
        body: {
          title: title.value.trim(), body: area.value,
          startsAt: `${startDate.value} ${startTime.value}`, endsAt: `${endDate.value} ${endTime.value}`,
          location: location.value.trim(), signup: signup.value.trim(),
        },
      });
      eventMonth = startDate.value.slice(0, 7);
      render();
    } catch (error) {
      note.textContent = messageFor(error.code);
      go.disabled = false;
      go.textContent = '新增並公告';
    }
  });

  box.append(
    field('活動名稱', title),
    group('row', field('開始日期', startDate), field('開始時間', startTime), field('結束日期', endDate), field('結束時間', endTime)),
    field('地點', location), field('報名方式', signup), field('說明', area),
    go, note,
    el('p', 'notice', '新增後會友的行事曆、最新消息與右上角通知會同時出現這一場。用台灣時間。'),
  );
  return box;
}

// ----------------------------------------------------------------- 教會設定
// ------------------------------------------------------------------- 推播
// 這一張卡跟在「教會設定」後面，而同工那組密碼根本進不到設定這一頁，
// 所以能在這裡按「推播這則」或「重設金鑰」的只有最高管理員（後端每一條都會再查一次）。
// 畫面上不出現推播位址（endpoint）：那串字等於一支可以替教會發通知的憑證，
// 同工只要知道「哪一台、有沒有訂閱、最後一次送出去沒有」就夠了。
const PUSH_PERMISSION_TEXT = { granted: '已允許', default: '還沒決定', denied: '已拒絕' };

// 資料庫裡記的是伺服器看到的原始結果；這一頁把它翻成同工看得懂的一句話。
function pushResultText(row) {
  const code = row.lastResult || '';
  const when = row.lastSentAt ? `${formatDate(localDate(row.lastSentAt))} ${formatClock(row.lastSentAt)}` : '';
  if (code === 'sent') return `已送出　${when}`;
  if (code.startsWith('expired_')) return `訂閱已失效（${code.slice(8)}），已退訂　${when}`;
  if (code.startsWith('failed_')) return `投遞失敗（${code.slice(7).replace('no_answer', '沒有回應')}）　${when}`;
  return '還沒投過';
}

async function pushBox(host) {
  const box = card('推播通知', 'PUSH');
  host.append(box);
  const body = el('div');
  box.append(body);

  async function run(hint) {
    body.replaceChildren(el('p', 'empty', '讀取中…'));
    let data;
    try {
      data = await api('admin/push-devices', { adminPasscode: passcode });
    } catch (error) {
      showError(body, error.code);
      return;
    }
    const fresh = el('div');
    if (hint) fresh.append(el('p', 'status done', hint));

    const counts = data.counts;
    fresh.append(chipRow([
      ['已訂閱', counts.subscribed],
      ['還沒決定', counts.waiting],
      ['已拒絕', counts.refused],
      ['在會的名單', data.members],
    ]));

    // 金鑰的兩半若對不上，簽出來的斷言沒有一家推播服務認得，投遞會整排變成「失敗」，
    // 而手機上的訂閱看起來還是「收得到」——這一條就是為了讓同工一眼看出問題在伺服器這邊。
    fresh.append(el('p', `status ${data.keysReady ? (data.keysPaired ? 'open' : 'shut') : 'wait'}`,
      !data.keysReady
        ? '還沒有推播金鑰。第一位會友按「同意接收」時伺服器會自動產生，不用複製貼上。'
        : data.keysPaired
          ? '推播金鑰已準備好，公開與私鑰配對正常。'
          : '金鑰兩半對不上，投遞一定被擋。不用動手改，按「推播這則」時伺服器會以私鑰為準自動修正；會友下次打開 App 會自己重新訂閱。'));

    const last = data.lastBatch;
    fresh.append(el('p', 'notice', last
      ? `上一次投遞「${last.title}」：成功 ${last.sent} 台、失敗 ${last.failed}、已失效 ${last.expired}、來不及 ${last.skipped}（共 ${last.total} 台），時間 ${formatDate(localDate(last.at))} ${formatClock(last.at)}。`
      : '還沒有投遞過推播。要通知會友，到「最新消息」在已發布的那一則按「推播這則」。'));

    if (!data.devices.length) {
      fresh.append(el('p', 'empty', '目前沒有任何裝置的記錄：表示還沒有會友打開過 App 裡的那一題。'));
    } else {
      const table = el('table');
      const head = el('tr');
      head.append(el('th', null, '姓名'), el('th', null, '手機權限'), el('th', null, '訂閱'),
        el('th', null, '問過的時間'), el('th', null, '最後一次投遞'));
      table.append(head);
      for (const row of data.devices) {
        const tr = el('tr');
        tr.append(
          el('td', null, row.active ? row.name : `${row.name}（已不在名單）`),
          el('td', null, PUSH_PERMISSION_TEXT[row.permission] ?? row.permission),
          el('td', `tag ${row.subscribed ? 'on' : 'off'}`, row.subscribed ? '收得到' : '收不到'),
          el('td', null, `${formatDate(localDate(row.askedAt))} ${formatClock(row.askedAt)}`),
          el('td', null, pushResultText(row)),
        );
        table.append(tr);
      }
      fresh.append(table);
      const blocked = data.devices.filter((row) => /^failed_(400|401|403)$/.test(row.lastResult)).length;
      if (blocked) {
        fresh.append(el('p', 'notice', `其中 ${blocked} 台是被推播服務擋掉（400／401／403），不是手機關掉通知。請那幾台把 App 重新打開一次，會自己重新訂閱。`));
      }
      if (data.truncated) {
        fresh.append(el('p', 'notice', '這裡只列最近變更的 200 台裝置；按「推播這則」時還是會送給全部已訂閱的裝置。'));
      }
    }

    const rotate = button('重設推播金鑰', 'small ghost danger');
    const confirmBox = el('div', 'confirm');
    confirmBox.hidden = true;
    confirmBox.append(el('p', null, '重設後所有訂閱失效，每一台都要重新按「同意接收」才收得到。確定要重設嗎？'));
    const yes = button('確定重設', 'small danger');
    const no = button('先不要', 'small ghost');
    yes.addEventListener('click', async () => {
      yes.disabled = true;
      yes.textContent = '重設中…';
      try {
        await api('admin/push-rotate', { adminPasscode: passcode, body: {} });
        await run('推播金鑰已重設。請提醒會友到「通知」那一頁的「通知設定」重新按「同意接收」。');
      } catch (error) {
        confirmBox.append(el('p', 'error', messageFor(error.code)));
        yes.disabled = false;
        yes.textContent = '確定重設';
      }
    });
    no.addEventListener('click', () => { confirmBox.hidden = true; });
    confirmBox.append(group('row', yes, no));
    rotate.addEventListener('click', () => { confirmBox.hidden = false; });

    fresh.append(rotate, confirmBox);
    fresh.append(el('p', 'notice', '推播只在同工按「推播這則」時送出，不會定時發。手機上只顯示一句標題，內文要打開 App 才看得到。'));
    body.replaceChildren(fresh);
  }
  await run();
  return run;
}

async function viewSettings(host) {
  const box = card('教會與打卡設定', 'SETTINGS');
  host.append(box);

  let settings;
  let workerOn;
  // 「開始開放設定密碼」那一顆開關的狀態與進度，同一份 admin/settings 帶回來的。
  let windowOn;
  let openedAt;
  let passSetCount;
  let passTotal;
  try {
    const res = await api('admin/settings', { adminPasscode: passcode });
    settings = res.settings;
    workerOn = Boolean(res.workerConfigured);
    windowOn = Boolean(res.memberPassOpen);
    openedAt = String(res.memberPassOpenedAt ?? '');
    passSetCount = Number(res.memberPassSet ?? 0);
    passTotal = Number(res.memberPassTotal ?? 0);
  } catch (error) {
    showError(box, error.code);
    return;
  }

  const name = input('s-name', settings.church_name, { maxLength: 60 });
  const start = clockBox('s-start', settings.service_start, '例如 09:30');
  const end = clockBox('s-end', settings.service_end, '例如 12:00');
  const early = input('s-early', String(settings.early_minutes), { type: 'number', min: 0, max: 120 });
  const fStart = clockBox('s-fstart', settings.friday_start, '例如 19:30');
  const fEnd = clockBox('s-fend', settings.friday_end, '例如 22:00');
  const fEarly = input('s-fearly', String(settings.friday_early_minutes), { type: 'number', min: 0, max: 120 });
  const lat = input('s-lat', String(settings.latitude), { type: 'number', step: '0.000001', min: -90, max: 90 });
  const lng = input('s-lng', String(settings.longitude), { type: 'number', step: '0.000001', min: -180, max: 180 });
  const radius = input('s-radius', String(settings.radius_m), { type: 'number', min: 20, max: 2000 });

  const note = el('p', 'notice', '請同工站在聚會地點中央按「用我現在的位置設定」，再儲存。目前以台灣時間計算。');
  const capture = button('用我現在的位置設定', 'small ghost');
  capture.addEventListener('click', async () => {
    capture.disabled = true;
    capture.textContent = '定位中…';
    try {
      const position = await getPosition();
      lat.value = position.latitude.toFixed(6);
      lng.value = position.longitude.toFixed(6);
      note.textContent = `已填入現在位置（精度約 ${Math.round(position.accuracy)} 公尺），請按「儲存設定」生效。`;
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
    capture.disabled = false;
    capture.textContent = '用我現在的位置設定';
  });

  const feedback = el('p', 'error');
  const save = button('儲存設定');
  save.addEventListener('click', async () => {
    feedback.textContent = '';
    const boxes = [['主日開始時間', start], ['主日結束時間', end], ['禱告會開始時間', fStart], ['禱告會結束時間', fEnd]];
    for (const [label, node] of boxes) {
      if (!readClock(node)) {
        feedback.textContent = `「${label}」你打的「${node.value}」不看。請用 24 小時的數字，例如 0930 或 19:30。`;
        return;
      }
    }
    if (end.value <= start.value) {
      feedback.textContent = '主日的結束時間要比開始時間晚（例如開始 09:30、結束 12:00）。';
      return;
    }
    if (fEnd.value <= fStart.value) {
      feedback.textContent = '禱告會的結束時間要比開始時間晚（例如開始 19:30、結束 22:00）。';
      return;
    }
    save.disabled = true;
    save.textContent = '儲存中…';
    try {
      await api('admin/settings', {
        adminPasscode: passcode,
        body: {
          churchName: name.value,
          serviceStart: start.value,
          serviceEnd: end.value,
          earlyMinutes: Number(early.value),
          fridayStart: fStart.value,
          fridayEnd: fEnd.value,
          fridayEarlyMinutes: Number(fEarly.value),
          latitude: Number(lat.value),
          longitude: Number(lng.value),
          radiusM: Number(radius.value),
        },
      });
      feedback.className = 'status open';
      feedback.textContent = '已儲存。會友端下次打開就會套用新設定。';
    } catch (error) {
      feedback.className = 'error';
      feedback.textContent = messageFor(error.code);
    }
    save.disabled = false;
    save.textContent = '儲存設定';
  });

  // 2026-11-27 他把憑證壓成兩組：這一組是「所有同工共用的密碼」，另一組在他本人那裡。
  // 舊站那組「管理員密碼」第一次讀設定時會自己搬到這裡（見伺服器的 adoptLegacyPasscode），
  // 所以他現在手上的密碼照樣進得來，不用重設。
  box.append(
    field('教會名稱', name),
    el('p', 'notice', '時間打數字就好，24 小時：晚上 7:30 寫 1930，早上 9 點寫 900。'),
    el('h3', null, '主日敬拜'),
    group('row', field('開始時間', start), field('結束時間（過了就關卡）', end)),
    field('可提前幾分鐘打卡（0 到 120）', early),
    el('h3', null, '星期五禱告會'),
    group('row', field('開始時間', fStart), field('結束時間（過了就關卡）', fEnd)),
    field('可提前幾分鐘打卡（0 到 120）', fEarly),
    el('h3', null, '地點'),
    field('教會緯度', lat),
    field('教會經度', lng),
    field('打卡半徑（公尺）', radius),
    capture, note, save, feedback,
  );

  // 這一組存的是無法還原的雜湊，所以這裡看得到的只有「有沒有設定」，永遠讀不回密碼。
  const workerBox = card('同工密碼', 'STAFF');
  host.append(workerBox);
  const workerInput = input('s-worker', '', { type: 'password', autocomplete: 'new-password', maxLength: 64 });
  const workerFeedback = el('p', 'error');
  const workerState = el('p', 'notice', workerOn
    ? '已設定同工密碼。要換新的，下面打新的按「設定」，舊的立刻失效。'
    : '還沒有同工密碼：同工暫時進不了後台，會友自己打卡不受影響。');
  const workerSave = button('設定同工密碼', 'small ghost');
  const workerClear = button('停用同工密碼', 'small ghost danger');
  workerClear.disabled = !workerOn;

  async function writeWorker(value, again) {
    workerSave.disabled = true;
    workerClear.disabled = true;
    workerSave.textContent = '儲存中…';
    try {
      await api('admin/worker-passcode', { adminPasscode: passcode, body: { passcode: value, confirm: again } });
      workerInput.value = '';
      workerOn = Boolean(value);
      workerFeedback.className = 'status done';
      workerFeedback.textContent = workerOn
        ? '同工密碼已設定。看到哪幾頁由他那一級的預設決定，也可以一個人在「人員與權限」勾給他。'
        : '同工密碼已停用：這一組代碼馬上進不來，最高管理員那一組照常可用。';
      workerState.textContent = workerOn
        ? '已設定同工密碼。要換新的，下面打新的按「設定」，舊的立刻失效。'
        : '還沒有同工密碼：同工暫時進不了後台，會友自己打卡不受影響。';
    } catch (error) {
      workerFeedback.className = 'error';
      workerFeedback.textContent = messageFor(error.code);
    }
    workerSave.disabled = false;
    workerSave.textContent = '設定同工密碼';
    workerClear.disabled = !workerOn;
  }

  workerSave.addEventListener('click', async () => {
    const value = workerInput.value.trim();
    if (value.length < 8) {
      workerFeedback.className = 'error';
      workerFeedback.textContent = '同工密碼也要至少 8 個字元（伺服器要求 8 個以上）。';
      return;
    }
    const again = await askConfirm('設定同工密碼',
      '這一組是所有同工共用的。下面那一欄打你現在這組舊密碼，不是剛填的新密碼。');
    if (again) writeWorker(value, again);
  });
  workerClear.addEventListener('click', async () => {
    const again = await askConfirm('停用同工密碼',
      '停用之後同工立刻進不來後台；最高管理員與會友打卡都不受影響。');
    if (again) writeWorker('', again);
  });

  workerBox.append(
    field('發給同工共用的那一組密碼', workerInput),
    group('row', workerSave, workerClear),
    workerFeedback,
    workerState,
    el('p', 'notice', '這一組不能跟最高管理員那組相同，伺服器會直接拒收。'),
  );

  // 2026-11-13 使用者點名的那一顆開關：會友能不能自己第一次設密碼，由這裡決定。
  // 「暫停」只擋住自己第一次設定；已經設過的人要換、同工要代設，照樣走得通，
  // 否則暫停的那一天剛好忘記密碼的人就沒人救得了他。
  if (tier === 'super') {
    const passBox = card('會友自己設密碼', 'PASSWORD');
    host.append(passBox);
    const passState = el('p', 'notice');
    const passFeedback = el('p', 'error');
    const passOpened = el('p', 'notice');
    const passToggle = button(windowOn ? '先暫停' : '開始開放設定密碼', 'small ghost');

    // 進度、第一次開放的日期都照最新狀態重畫，不按一次就留一張舊的。
    const drawState = () => {
      passToggle.textContent = windowOn ? '先暫停' : '開始開放設定密碼';
      const left = Math.max(passTotal - passSetCount, 0);
      passState.textContent = windowOn
        ? `已開放。已設定 ${passSetCount} 位，還有 ${left} 位沒設。`
        : `尚未開放。會友看不到那一張卡（目前已有 ${passSetCount} 位設過）。`;
      passOpened.hidden = !openedAt;
      if (openedAt) passOpened.textContent = `第一次開放：${formatDate(localDate(openedAt))}。`;
    };
    drawState();

    passToggle.addEventListener('click', async () => {
      const next = !windowOn;
      passToggle.disabled = true;
      try {
        await api('admin/pass-window', { adminPasscode: passcode, body: { open: next } });
        windowOn = next;
        // 這一邊沒有重跑 admin/settings，所以第一次開放的那一刻自己記下來，
        // 免得按完要在同一頁看到「已開放」卻查不到時候了。
        if (next && !openedAt) openedAt = new Date().toISOString();
        passFeedback.className = 'status done';
        passFeedback.textContent = next
          ? '按好了。請會友打開自己的手機，照著那一張卡設一組。'
          : '按好了。會友那一邊不再出現那一張卡。';
        drawState();
      } catch (error) {
        passFeedback.className = 'error';
        passFeedback.textContent = messageFor(error.code);
      }
      passToggle.disabled = false;
    });

    passBox.append(
      el('p', null, '設了密碼，別人只靠名字進不了他的帳號。'),
      group('row', passToggle),
      passFeedback,
      passState,
      passOpened,
    );
    passBox.append(
      el('p', 'notice', '密碼要 8 到 16 碼，有大寫、小寫和數字。'),
      el('p', 'notice', '同工在「會友名單」下方看得到每一組，也會留一筆操作紀錄。'),
    );
  }

  await pushBox(host);
}

// -------------------------------------------------------------------- 密碼
// 2026-11-27 起只剩兩組憑證：同工共用的一組，和最高管理員本人那一組。
// 是哪一組由伺服器回覆（它自己比對密碼，再查那個名字綁的角色），這一頁只是照著那個答案
// 少畫幾頁；就算有人改這裡的 tier，後端每一條 admin/ route 還是會把密碼、名字與角色各查一次。
const TIERS = ['super', 'staff'];

async function signIn() {
  const session = await api('admin/session', { adminPasscode: passcode });
  tier = TIERS.includes(session.tier) ? session.tier : 'staff';
  role = session.role ?? null;
  claimed = session.claimed !== false;
  actorName = session.actorName ?? null;
  granted = session.granted === true;
  caps = Array.isArray(session.caps) ? session.caps : null;
  role2 = typeof session.role2 === 'string' ? session.role2 : '';
}

// 2026-11-26 搬到新主機才發現：`admin/claim`（第一次設定後台密碼）這條路一直只在伺服器那邊，
// 畫面上一顆按鈕都沒有。舊站是建站當下就直接設好，所以從來沒露出來；新機的資料庫是匯入檔灌進來的，
// 密碼那幾欄基於隱私刻意留空，伺服器就回 `admin_not_configured`。
// 這一道一定要在後台這一頁，不能放到會友首頁：任何人都能搶先將後台密碼設走。
// 所以這裡只在「伺服器自己說還沒設定」時才畫這一張表，其餘時間還是原本的登入畫面。
function renderSetup(message) {
  root.replaceChildren();
  const box = card('設定後台密碼', 'FIRST RUN');
  const first = input('a-claim', '', { type: 'password', autocomplete: 'new-password' });
  const again = input('a-claim2', '', { type: 'password', autocomplete: 'new-password' });
  const submit = button('設好並進入');
  const error = el('p', 'error', message ?? '');

  async function save() {
    const value = first.value.trim();
    if (value.length < 8) {
      error.textContent = messageFor('invalid_passcode');
      return;
    }
    if (value !== again.value.trim()) {
      error.textContent = '兩次打的不一樣，請再確認一次。';
      return;
    }
    submit.disabled = true;
    submit.textContent = '設定中…';
    try {
      await api('admin/claim', { body: { passcode: value } });
      passcode = value;
      localStorage.setItem(PASSCODE_KEY, passcode);
      await signIn();
      render();
    } catch (caught) {
      if (caught.code === 'admin_already_configured') {
        error.textContent = messageFor('admin_already_configured');
        submit.remove();
      } else {
        error.textContent = messageFor(caught.code);
        submit.disabled = false;
        submit.textContent = '設好並進入';
      }
    }
  }
  submit.addEventListener('click', save);
  for (const node of [first, again]) {
    node.addEventListener('keydown', (event) => { if (event.key === 'Enter') save(); });
  }
  again.addEventListener('input', () => {
    error.textContent = again.value === first.value ? '' : error.textContent;
  });

  box.append(el('p', 'notice', '這一臺主機還沒有任何後台密碼。先在這裡設一組，設好就直接進到後台。'),
    field('請想一組後台密碼（至少 8 個字元）', first),
    field('再打一次確認', again),
    submit, error);
  box.append(el('p', 'notice', '只有第一次會問這一題；設好之後這頁改回一般的名字加密碼登入。'));
  box.append(el('p', 'notice', '這一組是所有同工共用的密碼。最高管理員本人那一組，進去後在「人員與權限」指派。'));
  const back = el('a', 'link', '← 回到會友打卡頁');
  back.href = '/';
  box.append(back);
  root.append(box);
}

function renderLogin(message) {
  root.replaceChildren();
  const box = card('同工登入', 'STAFF');
  const name = input('a-name', identity, { autoComplete: 'off', maxLength: 40 });
  const code = input('a-pass', '', { type: 'password', autocomplete: 'off' });
  const submit = button('進入');
  const error = el('p', 'error', message ?? '');

  async function enter() {
    submit.disabled = true;
    submit.textContent = '確認中…';
    passcode = code.value.trim();
    identity = (name.value ?? '').trim();
    setAdminIdentity(identity);
    try {
      await signIn();
      localStorage.setItem(PASSCODE_KEY, passcode);
      localStorage.setItem(IDENTITY_KEY, identity);
      render();
    } catch (caught) {
      // Passcode remembered on this phone is only dropped when the server says
      // the one we just typed is wrong.
      if (caught.code === 'admin_unauthorized') {
        localStorage.removeItem(PASSCODE_KEY);
        localStorage.removeItem(IDENTITY_KEY);
      }
      passcode = '';
      tier = null;
      // 「還沒有密碼」不是打錯，是這一臺主機第一次啟動：直接換成設定畫面。
      if (caught.code === 'admin_not_configured') {
        renderSetup();
        return;
      }
      error.textContent = messageFor(caught.code);
      submit.disabled = false;
      submit.textContent = '進入';
    }
  }
  submit.addEventListener('click', enter);
  code.addEventListener('keydown', (event) => { if (event.key === 'Enter') enter(); });
  name.addEventListener('keydown', (event) => { if (event.key === 'Enter') code.focus(); });

  box.append(field('你的名字（會友註冊時用的那一個）', name), field('請輸入密碼', code), submit, error);
  box.append(el('p', 'notice', '名字與密碼都要對才進得來。最高管理員要用他自己那一組密碼和本名。'));
  box.append(el('p', 'notice', '同工密碼進來看到的是自己那一級那一頁。打卡同工是「聚會出席」，同工是「會友名單」。'));
  box.append(el('p', 'notice', '這臺手機記住名字與密碼，來回兩頁都不用再打；按「退出」後才要重新輸入。'));
  box.append(el('p', 'notice', '共用手機或教會的平板，離開前請按「退出」，否則下一個人不用密碼就能進到這裡。'));
  const back = el('a', 'link', '← 回到會友打卡頁');
  back.href = '/';
  box.append(back);
  root.append(box);
}

async function render() {
  root.replaceChildren();
  root.append(tabs());
  const host = el('div');
  root.append(host);

  // Switching pages never needs a sign-out: the member page keeps its own name
  // and this page keeps the passcode, both stored on the phone.
  const toMember = el('a', 'link', '會友打卡頁 →');
  toMember.href = '/';
  const signout = el('a', 'link', '退出（這台手機不再記住密碼）');
  signout.href = '#';
  signout.addEventListener('click', (event) => {
    event.preventDefault();
    localStorage.removeItem(PASSCODE_KEY);
    localStorage.removeItem(IDENTITY_KEY);
    passcode = '';
    identity = '';
    setAdminIdentity('');
    tier = null;
    role = null;
    granted = false;
    caps = null;
    role2 = '';
    tab = 'week';
    renderLogin();
  });
  const links = el('div', 'row');
  links.append(toMember, signout);
  root.append(links);
  root.append(el('p', 'notice', granted && caps
    ? `最高管理員幫你開放的是：${caps.map(capLabel).join('、') || '暫時還沒有任何一項'}。沒列的頁面你進不去，要增減由最高管理員在「各人能做什麼」改。`
    : tier === 'super'
      ? `你現在是最高管理員${actorName ? `（${actorName}）` : ''}。全部頁面都能用。指派同工與收回在「人員與權限」。每筆異動記在「操作紀錄」。`
      : !claimed
        ? '你現在用同工密碼進入，還看得到全部頁面。最高管理員這一級還沒有密碼，請到「人員與權限」先把他設好。'
        : role === 'super'
          // 這個名字掛著最高管理員，卻是用共用那組密碼進來的：身分還在，權力跟著密碼壓低。
          // 畫面要講清楚是哪一組密碼把他壓下去的，否則他會以为自己這一頁被關掉了。
          ? '你這一次用的是同工那組密碼，只看得到這一級那一頁。要全部頁面請用自己那一組密碼登入。'
          : `你現在是${roleLabel(role)}${actorName ? `（${actorName}）` : ''}。看到的是這一級預設那一頁。要多加由最高管理員在「各人能做什麼」勾。幫自己打卡按上面「會友打卡頁」，不用先退出。`));

  if (role2) {
    root.append(el('p', 'notice', `你這個名字還有第二個身分：${roleLabel(role2)}。用那一組密碼進來就做那個身分能做的事。`));
  }

  if (tab === 'week') await viewWeek(host);
  else if (tab === 'month') await viewMonth(host);
  else if (tab === 'rate') await viewRate(host);
  else if (tab === 'members') await viewMembers(host);
  else if (tab === 'roles') await viewRoles(host);
  else if (tab === 'slides') await viewSlides(host);
  else if (tab === 'news') await viewNotices(host);
  else if (tab === 'events') await viewEvents(host);
  else if (tab === 'prayers') await viewPrayers(host);
  else if (tab === 'votes') await viewVotes(host);
  else if (tab === 'plans') await viewPlans(host);
  else if (tab === 'activity') await viewActivity(host);
  else if (tab === 'logs') await viewLogs(host);
  else await viewSettings(host);
}

async function boot() {
  if (!passcode) {
    // 這一機還沒有人設過密碼時，直接給設定畫面，不要讓人先打一串註定無效的密碼才看到他真正要的東西。
    // 問的是伺服器（admin/session 在還沒設定時回 admin_not_configured）；網路不通就當已設定，走一般登入。
    try {
      await api('admin/session');
    } catch (error) {
      if (error.code === 'admin_not_configured') { renderSetup(); return; }
    }
    renderLogin();
    return;
  }
  try {
    await signIn();
    render();
  } catch (error) {
    // A network blip during the service must not send somebody back to typing
    // the code; only the server saying "wrong passcode" drops the remembered one.
    if (error.code === 'admin_unauthorized') {
      localStorage.removeItem(PASSCODE_KEY);
      passcode = '';
      renderLogin();
      return;
    }
    if (error.code === 'admin_not_configured') {
      // 這臺手機記住的是舊機的密碼，新機根本還沒設密碼——直接給設定畫面，別讓人打無效的密碼。
      passcode = '';
      localStorage.removeItem(PASSCODE_KEY);
      renderSetup();
      return;
    }
    renderLogin(messageFor(error.code));
    return;
  }
}

// Pulling down re-reads whichever tab is open; the remembered passcode stays.
pullToRefresh(render);

boot();

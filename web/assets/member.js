import {
  api, getPosition, messageFor, el, formatClock, formatDate, localDate, formatServiceDate,
  minutesToClock, pullToRefresh, CATEGORIES, serviceLabel, serviceShort, categoryLabel,
  GENDERS, genderLabel, baptizedLabel,
  voteUnitNoun,
} from './api.js';
import { bibleSection, stopVoice } from './bible.js';
import { pushOnOpen, pushSettingsCard } from './push.js';
import { initInstall, installCard, installDismissed, installHidden, installLink, onInstallChange } from './install.js';

const STORAGE_KEY = 'vineyard.memberId';
const BALL_KEY = 'vineyard.ballSpot';
const BALL_SIZE = 58;
const BALL_EDGE = 8;
const root = document.getElementById('app');

let config = null;
let member = null;
// 這一位的帳號有沒有設過密碼，由伺服器的 member 回覆告訴我們（passSet）。
// 沒設過的人才需要那張「設一組自己的密碼」卡；設過的手機不該再看到它。
let passSet = false;
let records = [];
let prayers = [];
let prayersFailed = false;
let prayerDraft = '';
let prayerSent = false;
let votes = [];
let votesFailed = false;
let mayVote = false;
// Chosen but not sent, and the one tap that asks for confirmation first.
let voteChoice = {};
// 選項要求填的數字或文字（例：大人 → 幾位）。換一個選項就清掉，避免把上一格
// 打的東西跟著送到別的選項上。
let voteEntry = {};
// 複選的題目：這一題勾了哪幾項（還沒送出去的）。
let votePicks = {};
let voteError = '';
// 已經投過、但按下「收回來改這一票」正在重選的那幾題（2026-11-12 起截止前可以一再改）。
// 沒有按就一直用唯讀的樣子呈現，長輩不會以為自己還沒投。
const voteEditing = {};
let children = [];
let guardianName = null;
let include = new Set();
let loadedAt = 0;
let ticker = null;
let busy = false;
let ballOpen = false;
let familyOpen = false;
let infoOpen = false;
let section = 'home';
let checkinError = '';
let community = { slides: [], notices: [], upcomingEvents: [], pastEvents: [], readKeys: [] };
let communityFailed = false;
let slideTimer = null;
let calendarMonth = '';
let calendarDate = '';
// 主畫面那張「今日讀經」卡的摘要（plan-today 不帶 planId 的那一份）。
// 抓不到時整張卡不出現：首頁的主角還是打卡，不能讓計畫拖著它一起壞。
let planToday = null;
const READ_NOTICES_KEY = 'vineyard.readNotices';
// 輪播換張的滑動時間，跟 app.css 裡 .carousel-pane 的那個 0.45s 是同一個數字。
const SLIDE_MS = 450;
// Which notices this person has already opened. The server keeps the copy that
// follows them onto a new phone; this set is both merged, so the unread badge
// reacts the instant an item is opened and still agrees after a reload.
let readKeys = new Set();

const UI_ICONS = {
  home: ['M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z'],
  checkin: ['M7 4V2m10 2V2M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm8 15 3 3 5-6'],
  prayer: ['M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z', 'M12 9v7m-3-4h6'],
  bible: ['M12 6v15M2 3h5a5 5 0 0 1 5 3 5 5 0 0 1 5-3h5v16h-5a5 5 0 0 0-5 2 5 5 0 0 0-5-2H2Z'],
  plan: ['M12 6v15M2 3h5a5 5 0 0 1 5 3 5 5 0 0 1 5-3h5v16h-5a5 5 0 0 0-5 2 5 5 0 0 0-5-2H2Z', 'm7 11 2.2 2.2L13.4 9'],
  vote: ['m8 7 3 3 5-6', 'M5 11H3v10h18V11h-2M7 14h10'],
  news: ['M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1Z', 'M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12'],
  bell: ['M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4'],
  profile: ['M20 21a8 8 0 0 0-16 0', 'M12 3a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4Z'],
  calendar: ['M7 5V2m10 3V2M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M7 13h2m3 0h2m3 0h1M7 17h2m3 0h2'],
};

function uiIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ui-icon');
  for (const d of UI_ICONS[name]) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function resetView(withNavigation = false) {
  clearInterval(ticker);
  clearInterval(slideTimer);
  stopVoice();
  root.replaceChildren();
  document.body.classList.toggle('has-dock', withNavigation);
  syncChrome();
}

// 頂欄那一行寫現在在哪一頁，經文只在主畫面出現——會友端要像 App，不要每一頁底下都掛一條網站頁尾。
const PAGE_NAMES = {
  home: '首頁',
  profile: '個人',
  checkin: '聚會打卡',
  bible: '葡萄園聖經',
  plan: '讀經計畫',
  prayer: '代禱事項',
  vote: '投票',
  news: '最新消息',
  notices: '通知',
  calendar: '教會行事曆',
};

function syncChrome() {
  const label = !member ? '加入教會'
    : member.pending ? '等待同工確認'
      : (PAGE_NAMES[section] ?? '首頁');
  const page = document.getElementById('topbar-page');
  if (page) page.textContent = label;
  const verse = document.getElementById('verse-line');
  if (verse) verse.hidden = label !== '首頁';
}

function bottomNavigation() {
  const nav = el('nav', 'bottom-nav');
  nav.setAttribute('aria-label', '主要導覽');
  // 「讀經計畫」就是聖經那一頁的分頁，所以工具列底下亮的是「聖經」那一格。
  const DOCK = ['profile', 'home', 'prayer', 'bible', 'notices'];
  const active = section === 'plan' ? 'bible' : (DOCK.includes(section) ? section : 'home');
  for (const [key, label] of [['profile', '個人'], ['home', '首頁'], ['prayer', '代禱'],
    ['bible', '聖經'], ['notices', '通知']]) {
    const item = el('button', `bottom-item${active === key ? ' active' : ''}`);
    item.type = 'button';
    if (active === key) item.setAttribute('aria-current', 'page');
    item.append(uiIcon(key === 'notices' ? 'bell' : key), el('span', null, label));
    // The badge code looks this button up by id, so the id stays even though the
    // bell moved out of the header and into the dock.
    if (key === 'notices') item.id = 'notice-bell';
    item.addEventListener('click', async () => {
      if (key === 'notices') {
        openSection('notices');
        await loadCommunity();
        if (section === 'notices') renderMain();
        return;
      }
      if (section !== key) openSection(key);
    });
    nav.append(item);
  }
  return nav;
}

const openLabel = () => minutesToClock(config.openMinutes);
const closeLabel = () => minutesToClock(config.closeMinutes);
const nowMinutes = () => config.minuteOfDay + Math.floor((Date.now() - loadedAt) / 60000);
// What this gathering is called when the page talks about today's own rows.
const thisLabel = () => (config.serviceKind === 'friday' ? '本週禱告會' : '本主日');
// One gathering's check-in window, straight from the server's own settings.
const windowText = (key) => {
  const item = config.services.find((service) => service.key === key);
  return item ? `${minutesToClock(item.openMinutes)}–${minutesToClock(item.closeMinutes)}` : '';
};

// Which headcount this person is counted in. Read-only here on purpose: the
// choice is made once at signup and only staff may move it afterwards.
const identityTag = () => {
  const node = el('span');
  node.append('我的身份 ', el('b', null, categoryLabel(member.category)));
  return node;
};
const identityNotice = () => el('p', 'notice', '身份還沒選，只分組算人數，不影響打卡。');

const hasRow = (memberId) => records.some(
  (item) => item.memberId === memberId && item.service_date === config.serviceDate,
);

// Children ticked in the family list, still without a row this week.
function familyTargets() {
  return children.filter((child) => include.has(child.id) && !hasRow(child.id));
}

// The guardian's card and the children's cards are filled by two separate taps:
// a family rarely arrives as a unit, and the old all-in-one tap kept writing
// rows for the child who stayed home.
function attendance() {
  return { selfDone: hasRow(member.id), kidsLeft: familyTargets() };
}

function windowState() {
  if (!config.serviceKind) return { kind: 'other-day' };
  const minutes = nowMinutes();
  if (minutes < config.openMinutes) return { kind: 'early', wait: config.openMinutes - minutes };
  if (minutes > config.closeMinutes) return { kind: 'closed' };
  return { kind: 'open', minutes };
}

function card(title, en) {
  const box = el('section', 'card');
  const heading = el('h2', null, title);
  if (en) heading.append(el('span', 'en', en));
  box.append(heading);
  return box;
}

const rowOf = (memberId) => records.find(
  (item) => item.memberId === memberId && item.service_date === config.serviceDate,
);

// Two gatherings share this one page: whatever today happens to be, the wording
// and the window come from that gathering, never from a hard-coded 主日.
function statusText(state, att) {
  const meeting = serviceLabel(config.serviceKind);
  if (state.kind === 'early') return `還沒到打卡時間，再 ${state.wait} 分鐘（${openLabel()}）開放。`;
  if (state.kind === 'closed') {
    return `${thisLabel()}打卡已於 ${closeLabel()} 截止。今天有到的話，請聯絡同工補登。`;
  }
  if (state.kind === 'other-day') return '今天不用打卡。';
  const mine = formatClock(rowOf(member.id)?.checked_in_at ?? new Date().toISOString());
  if (!att.selfDone) {
    return `現在 ${minutesToClock(state.minutes)}，打卡開放中。按上面圓圈打你自己的卡（只在聚會地點有效）。${children.length ? '孩子的卡在右下角圓圈。' : ''}`;
  }
  if (att.kidsLeft.length) {
    return `你已在 ${mine} 打卡。還有 ${att.kidsLeft.map((child) => child.name).join('、')} 沒打，按右下角圓圈「幫小孩打卡」。`;
  }
  const label = children.length ? `${thisLabel()}你和孩子都已完成打卡` : `${thisLabel()}已完成打卡`;
  return `${label}，你的打卡時間 ${mine}。`;
}

function switchAway() {
  localStorage.removeItem(STORAGE_KEY);
  member = null;
  passSet = false;
  children = [];
  records = [];
  guardianName = null;
  include = new Set();
  readKeys = new Set();
  prayerDraft = '';
  prayerSent = false;
  section = 'home';
  checkinError = '';
  profileNote = null;
  renderRegister();
}

// Registration keeps the name, so this page is a waiting room rather than an
// error: a staff member only has to tap 確認 in the back office.
function renderAwaiting(note) {
  resetView();
  const box = card('等待同工確認', 'PENDING');
  const meta = el('div', 'meta');
  meta.append(el('span', null, '這位手機登記的姓名 '), el('b', null, member.name), identityTag());
  box.append(meta);
  box.append(el('p', null, '還差同工在後台按「確認」，名單才只留教會的人。'));
  box.append(el('p', null, '確認之前，這一頁不能打卡，也看不到代禱事項。'));
  box.append(el('p', 'notice', '可請旁邊同工幫你按確認，再按「再看一下」，不用再填名字。'));

  const again = el('button', null, '再看一下');
  again.addEventListener('click', async () => {
    again.disabled = true;
    again.textContent = '檢查中…';
    const state = await loadMember();
    if (state === 'here') {
      if (member.pending) {
        again.disabled = false;
        again.textContent = '再看一下';
        renderAwaiting('同工還沒有按確認，再等一下試試看。');
        return;
      }
      await Promise.all([loadPrayers(), loadVotes(), loadCommunity(), loadPlanToday()]);
      renderMain();
      return;
    }
    if (state === 'busy') renderBusy('現在讀不到你的資料，請按「再試一次」。');
    else renderRegister();
  });
  box.append(again);
  if (note) box.append(el('p', 'error', note));

  const switchLink = el('a', 'link', '不是本人？換一位');
  switchLink.href = '#';
  switchLink.addEventListener('click', (event) => {
    event.preventDefault();
    switchAway();
  });
  box.append(switchLink);

  root.append(box);
  root.append(homeScreenBall());
}

// 從桌面圖標打開時，這一邊是全新的一個儲存區（蘋果把圖標和瀏覽器分開存），
// 所以這張卡不叫註冊，做認迴：名字打下去，舊資料自己回來。
function renderRegister(message) {
  resetView();
  const box = card('填名字就能繼續使用', 'MEMBERS');
  box.append(el('p', 'empty', '之前註冊過的，打名字就會回來。'));

  const name = el('input');
  name.id = 'f-name';
  name.maxLength = 40;
  name.autocomplete = 'name';
  name.placeholder = '姓名（教內稱呼）';

  const code = el('input');
  code.id = 'f-code';
  code.type = 'password';
  code.maxLength = 64;
  code.autocomplete = 'off';
  code.placeholder = '只有同工幫你登記時才填';

  // 2026-11-13 這一個是「別人不能只靠你的名字進來」那道門。設過密碼的人一定要打對；
  // 還沒設過的人留空就好，進去以後會看到「設一組自己的密碼」那張卡。
  const pass = el('input');
  pass.id = 'f-pass';
  pass.type = 'password';
  pass.maxLength = 16;
  pass.autocomplete = 'off';
  pass.placeholder = '設過密碼的人要填';

  // 這一欄只有換了手機、或從桌面圖標重新打開時才用得到，所以先收起來；
  // 打錯時由送出那一邊自己攤開，不用他去找。
  const passBox = el('details');
  passBox.append(el('summary', null, '我設過密碼了'));
  passBox.append(el('label', null, '密碼'), pass);

  // The church counts 兒童／青年／大人 separately, so the register form is where
  // that choice belongs. Not picking is allowed — the roster then says 未選 and a
  // staff member can set it later; a wrong bucket is worse than an empty one.
  let category = '';
  const chips = el('div', 'chips');
  const pickers = CATEGORIES.map((item) => {
    const chip = el('button', 'chip', item.label);
    chip.type = 'button';
    chip.dataset.value = item.value;
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', () => {
      category = category === item.value ? '' : item.value;
      for (const other of pickers) {
        const on = other.dataset.value === category;
        other.classList.toggle('on', on);
        other.setAttribute('aria-pressed', String(on));
      }
    });
    chips.append(chip);
    return chip;
  });

  const submit = el('button', null, '開始使用');
  // 密碼打錯時不重畫整張卡：名字已經打對了，叫他重打一遍只是逼人放棄。
  const failure = el('p', 'error');
  failure.hidden = true;
  const showFailure = (text) => {
    failure.textContent = text;
    failure.hidden = false;
  };
  submit.addEventListener('click', async () => {
    submit.disabled = true;
    submit.textContent = '送出中…';
    failure.hidden = true;
    try {
      const body = { name: name.value };
      if (category) body.category = category;
      if (code.value.trim()) body.passcode = code.value;
      if (pass.value.trim()) body.password = pass.value.trim();
      const result = await api('register', { body });
      localStorage.setItem(STORAGE_KEY, result.memberId);
      if (result.pending) {
        member = { id: result.memberId, name: result.name, category, guardian_id: null, pending: true };
        renderAwaiting();
        return;
      }
      const state = await loadMember();
      if (state === 'here') {
        await Promise.all([loadPrayers(), loadVotes(), loadCommunity(), loadPlanToday()]);
        renderMain();
      } else if (state === 'busy') renderBusy('完成了，暫時讀不到資料。按「再試一次」，不用再填名字。');
      else renderRegister('完成了，請再按一次「開始使用」。');
    } catch (error) {
      submit.disabled = false;
      submit.textContent = '開始使用';
      if (['member_password_wrong', 'invalid_member_pass', 'invalid_member_pass_chars',
        'invalid_member_pass_kinds'].includes(error.code)) {
        // 這一欄留空時伺服器也回同一個錯誤，但那時候叫他「再打一次」是錯的：
        // 他根本還沒打。先告訴他這一欄一定要填。
        showFailure(pass.value.trim() ? messageFor(error.code) : '他已經設過密碼了，這一欄要填了才進得去。');
        passBox.open = true;
        pass.focus();
        return;
      }
      renderRegister(messageFor(error.code));
    }
  });

  box.append(el('label', null, '姓名'), name);

  // 2026-11-13：這一欄原本收在「我是第一次來」裡面，而且排在「開始使用」下面，
  // 第一次來的人看不到，就登成「身份未選」（不能投票，要同工事後補）。
  // 使用者要的是「第一次來的人能填姓名和身份」，所以攤開在姓名下面、按鈕上面。
  // 還是選填：沒選照樣送得出去，同工之後能幫他補。
  box.append(el('label', null, '你的身份（選填）'), chips);
  box.append(el('p', 'notice', '第一次來選一個；沒選也可以，同工之後能幫你補。'));

  // 教會密碼只有同工代填時用得到，留著收合；收合時清掉打過的。
  const codeBox = el('details');
  codeBox.append(el('summary', null, '同工幫我登記'));
  codeBox.append(el('label', null, '教會密碼'), code);
  codeBox.append(el('p', 'notice', '同工把手機交給你時才填，一般會友留空。'));
  codeBox.addEventListener('toggle', () => { if (!codeBox.open) code.value = ''; });

  box.append(submit, passBox, codeBox, failure);
  // 打錯了要留一句話，但打錯的那一欄改好了，這句話就自己消失。
  for (const field of [name, pass, code]) {
    field.addEventListener('input', () => { failure.hidden = true; });
  }
  if (message) showFailure(message);
  root.append(box);
  root.append(el('p', 'notice', '之後聖經、代禱、投票、打卡都能直接用。'));
  root.append(homeScreenBall());
}

function renderMain() {
  resetView(true);
  if (section === 'home') {
    renderHub();
    // The clock moves while the page sits open, so the status line is re-written
    // in place. Only a change of window — early to open, open to closed — is
    // worth re-rendering, because that is when the button itself appears or goes.
    if (windowState().kind !== 'other-day') {
      let last = windowState().kind;
      ticker = setInterval(() => {
        const state = windowState();
        if (state.kind !== last) { renderMain(); return; }
        const status = root.querySelector('[data-checkin-status]');
        if (!status) return;
        const att = attendance();
        status.className = `status ${state.kind === 'open'
          ? (att.selfDone && !att.kidsLeft.length ? 'done' : 'open')
          : { early: 'wait', closed: 'shut' }[state.kind]}`;
        status.textContent = statusText(state, att);
        const hint = root.querySelector('[data-section="checkin"] .hub-hint');
        if (hint) hint.textContent = tileHint('checkin');
      }, 60000);
    }
  } else if (section === 'checkin') {
    root.append(backLink());
    const state = windowState();
    root.append(checkinCard(state), renderRecords());
    if (state.kind === 'open' && !member.guardian_id) {
      const att = attendance();
      if (!(att.selfDone && !att.kidsLeft.length)) ticker = setInterval(renderMain, 30000);
    }
  } else if (section === 'bible' || section === 'plan') {
    // 同一套聖經頁面，只是落在不同分頁；章節是在那邊播完的，所以回到主畫面時
    // 要重抓今日讀經卡（openSection 裡做），否則讀完了卡上還寫「還有 1 章要播」。
    root.append(bibleSection(() => openSection('home'), member?.id ?? null,
      section === 'plan' ? 'plan' : undefined));
  } else if (section === 'profile') {
    root.append(...profileCards());
  } else if (section === 'prayer') {
    root.append(prayerForm(), prayerList());
  } else if (section === 'vote') {
    root.append(backLink(), votesSection());
  } else if (section === 'news') {
    root.append(backLink(), newsView());
  } else if (section === 'notices') {
    root.append(backLink(), notificationsView(), pushSettingsCard());
  } else if (section === 'calendar') {
    root.append(backLink(), calendarView());
  }

  root.append(footerLinks(), homeScreenBall(windowState()), bottomNavigation());
  // 未讀數的圓點現在畫在工具欄的「通知」那一格上，所以要等工具欄進畫面之後才標。
  updateNoticeBadge();
}

const TILES = [
  ['checkin', '打卡紀錄'],
  ['prayer', '代禱事項'],
  ['vote', '投票'],
  ['bible', '聖經查詢'],
];

function tileHint(key) {
  if (key === 'checkin') {
    if (member.guardian_id) return '孩子由家長的手機代打';
    if (!config.serviceKind) return '今天不用打卡';
    const state = windowState();
    if (state.kind === 'early') return `還沒到時間（${openLabel()} 開放）`;
    if (state.kind === 'closed') return `${thisLabel()} 已截止`;
    return hasRow(member.id) ? (familyTargets().length ? '你已打過，孩子還沒' : '今天已經打過了') : '現在可以打你自己的卡';
  }
  if (key === 'bible') return '和合本繁體・66 卷・可朗讀';
  if (key === 'prayer') return prayersFailed ? '代禱事項暫時讀不到' : (prayers.length ? `${prayers.length} 個已放出的代禱` : '現在沒有已放出的代禱');
  const waiting = votes.filter((item) => item.state === 'open' && item.myChoice === null).length;
  return waiting ? `${waiting} 題等你投票` : '目前沒有要投的題';
}

// 2026-11-13 這一張有兩個條件才出現：最高管理員按了「開始開放設定密碼」，而且這一位
// 還沒有密碼（passSet 由伺服器的 member 回覆告訴我們）。設好之後它自己消失，
// 首頁剩下的還是打卡那張卡。已經設過的人要換一組，找同工在後台代設。
function passwordCard() {
  if (passSet || !config.memberPassOpen) return null;
  const box = card('設一組自己的密碼', 'PASSWORD');

  const mine = el('input');
  mine.type = 'password';
  mine.maxLength = 16;
  mine.autocomplete = 'new-password';
  mine.placeholder = '8 到 16 碼';

  const again = el('input');
  again.type = 'password';
  again.maxLength = 16;
  again.autocomplete = 'new-password';
  again.placeholder = '同一組再打一次';

  const wrong = el('p', 'error');
  wrong.hidden = true;

  const save = el('button', 'big', '存好');
  save.type = 'button';
  save.addEventListener('click', async () => {
    if (mine.value !== again.value) {
      wrong.hidden = false;
      wrong.textContent = '兩次要打得一樣。';
      return;
    }
    save.disabled = true;
    save.textContent = '處理中…';
    wrong.hidden = true;
    try {
      await api('member-password', { body: { memberId: member.id, password: mine.value } });
      passSet = true;
      renderMain();
    } catch (error) {
      wrong.hidden = false;
      wrong.textContent = messageFor(error.code);
      save.disabled = false;
      save.textContent = '存好';
    }
  });

  box.append(el('p', null, '設了密碼，別人只靠你的名字進不來。'));
  box.append(el('label', null, '密碼'), mine, el('label', null, '再打一次'), again);
  box.append(save, wrong);
  box.append(el('p', 'notice', '要有大寫英文、小寫英文，和數字。'));
  return box;
}

// ---------------------------------------------------------------- 個人頁
// 2026-11-25 使用者點名的五樣，由上到下：個人資料、讀經進度、修改密碼、刪除帳號、登出。
// 這一頁只有性別和受洗與否兩樣是會友自己填的，而且**只能填一次**（牆在伺服器的 member-profile，
// 寫過之後這一列就只顯示答案）；姓名、身份、還有改過的這兩欄，都歸同工在後台改。
const BAPTIZED_CHOICES = [{ value: true, label: '已受洗' }, { value: false, label: '尚未受洗' }];
// 剛存好或剛出錯的那一句：重畫整頁之後還要讓人看見，所以記在模組裡，出去就清掉。
let profileNote = null;

function profileCards() {
  const cards = [];
  if (profileNote) cards.push(el('p', profileNote.bad ? 'error' : 'notice', profileNote.text));
  cards.push(profileInfo(), profilePlan(), profilePassword(), profileDeleteCard(), logoutCard());
  return cards;
}

function profileLine(question, answer) {
  const line = el('div', 'profile-line');
  line.append(el('span', 'q', question), answer);
  return line;
}

// 一組只能選一個的膠囊。按下去就交給外面送出，成功的話整頁重畫，
// 畫面顯示的永远是伺服器的說法，不是頁面自己猜的。
function choiceChips(choices, current, onPick) {
  const chips = el('div', 'chips');
  for (const item of choices) {
    const chip = el('button', `chip${item.value === current ? ' on' : ''}`, item.label);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(item.value === current));
    chip.addEventListener('click', () => {
      if (item.value !== current) onPick(item.value);
    });
    chips.append(chip);
  }
  return chips;
}

function profileInfo() {
  const box = card('個人資料', 'PROFILE');
  const save = async (patch, done) => {
    try {
      const result = await api('member-profile', { body: { memberId: member.id, ...patch } });
      member.gender = result.gender;
      member.baptized = result.baptized;
      profileNote = { text: done };
    } catch (error) {
      profileNote = { text: messageFor(error.code), bad: true };
    }
    renderMain();
  };
  // 2026-11-25 他說這兩欄跟姓名、身份一樣「只能選一次，送出去之後要改得同工同意」：
  // 選過之後這一列就只剩一個答案，膠囊不再畫（真正的牆在伺服器的 member-profile）。
  const chosen = (value) => value !== null && value !== undefined;
  const gender = chosen(member.gender)
    ? el('b', null, genderLabel(member.gender))
    : choiceChips(GENDERS, null, (value) => {
      save({ gender: value }, `性別記好了（${genderLabel(value)}）。`);
    });
  const baptized = chosen(member.baptized)
    ? el('b', null, baptizedLabel(member.baptized))
    : choiceChips(BAPTIZED_CHOICES, null, (value) => {
      save({ baptized: value }, value ? '已登記受洗。' : '已登記尚未受洗。');
    });
  box.append(
    profileLine('姓名', el('b', null, member.name)),
    profileLine('性別', gender),
    profileLine('是否受洗', baptized),
    profileLine('身份', el('b', null, categoryLabel(member.category))),
  );
  box.append(el('p', 'notice', '姓名、性別、受洗與身份要改，請找同工。'));
  return box;
}

// 讀完沒有、讀到第幾天，全部照 plan-today 的回答畫；這一頁只多畫一條完成率。
function profilePlanLine(entry) {
  const day = entry.day;
  if (!day) return `${entry.plan.name}：${entry.plan.startDate} 開始，還沒到第一天`;
  if (day.done) return `今天讀完了・累積 ${entry.stats?.daysDone ?? 0} 天`;
  const left = day.chapters.filter((item) => !item.ended).length;
  const chapters = day.chapters.map((item) => `${item.name} ${item.chapter}`).join('、');
  return left ? `${chapters}・還有 ${left} 章要播完` : `${chapters}・都播完了，教會那邊會自己記`;
}

function profilePlan() {
  const box = card('讀經進度', 'READING');
  const list = planToday?.plans ?? [];
  if (!list.length) {
    box.append(el('p', 'empty', '目前沒有參加中的讀經計畫。'));
    box.append(el('p', 'notice', '同工排好計畫以後，這一頁就會出現進度。'));
    return box;
  }
  for (const entry of list) {
    const day = entry.day;
    const row = el('button', `plan-entry${day?.done ? ' done' : ''}`);
    row.type = 'button';
    const title = el('span');
    title.append(el('b', null, day?.done ? '今日讀完' : '今日讀經'), el('small', null, profilePlanLine(entry)));
    row.append(uiIcon('plan'), title, el('span', 'entry-arrow', '›'));
    row.addEventListener('click', () => openSection('plan'));
    const bar = el('div', 'plan-bar');
    const fill = el('i');
    fill.style.width = `${Math.min(100, Math.max(0, entry.stats?.rate ?? 0))}%`;
    bar.append(fill);
    box.append(row, bar);
    box.append(el('p', 'meta', `已完成 ${entry.stats?.daysDone ?? 0} 天・共 ${entry.stats?.totalDays ?? 0} 天・完成率 ${entry.stats?.rate ?? 0}%`));
  }
  // 2026-11-25 他說這一行「個介紹不用講」：卡片留「今日讀經」那一列和完成率，說明拿掉。
  return box;
}

// 還沒設過密碼的人，這裡就是原本那張「設一組自己的密碼」；設過的人換成一組新的，
// 一定要打對現在那一組才改得動（規則在伺服器的 member-password 那邊）。
function profilePassword() {
  if (!passSet) {
    const first = passwordCard();
    if (first) return first;
    const box = card('設定密碼', 'PASSWORD');
    box.append(el('p', 'notice', '還沒開放自己設定密碼，請找同工幫你設一組。'));
    return box;
  }
  const box = card('修改密碼', 'PASSWORD');
  const current = el('input');
  current.type = 'password';
  current.maxLength = 16;
  current.autocomplete = 'current-password';
  current.placeholder = '現在那一組';

  const mine = el('input');
  mine.type = 'password';
  mine.maxLength = 16;
  mine.autocomplete = 'new-password';
  mine.placeholder = '8 到 16 碼';

  const again = el('input');
  again.type = 'password';
  again.maxLength = 16;
  again.autocomplete = 'new-password';
  again.placeholder = '同一組再打一次';

  const wrong = el('p', 'error');
  wrong.hidden = true;
  const show = (text) => {
    wrong.textContent = text;
    wrong.hidden = false;
  };

  const save = el('button', 'big', '改好');
  save.type = 'button';
  save.addEventListener('click', async () => {
    if (mine.value !== again.value) {
      show('兩次要打得一樣。');
      return;
    }
    save.disabled = true;
    save.textContent = '處理中…';
    wrong.hidden = true;
    try {
      await api('member-password', {
        body: { memberId: member.id, current: current.value, password: mine.value },
      });
      profileNote = { text: '密碼改好了，下一次用這一組進來。' };
      renderMain();
    } catch (error) {
      wrong.hidden = false;
      wrong.textContent = messageFor(error.code);
      save.disabled = false;
      save.textContent = '改好';
    }
  });

  box.append(el('label', null, '現在那一組'), current);
  box.append(el('label', null, '新密碼'), mine, el('label', null, '再打一次'), again);
  box.append(save, wrong);
  box.append(el('p', 'notice', '要有大寫英文、小寫英文，和數字。'));
  return box;
}

// 2026-11-25 他說這一格「就是一個按鈕叫刪除帳號，不用解釋這麼多」：說明全拿掉，
// 剩下名字要再打一次、設過密碼要再打對一次——那兩樣是伺服器要的，不是給你看的話。
function profileDeleteCard() {
  const box = card('刪除帳號', 'DELETE');
  const sheet = el('details');
  sheet.append(el('summary', null, '刪除帳號'));

  const name = el('input');
  name.maxLength = 40;
  name.autocomplete = 'off';
  name.placeholder = '照名單再打一次你的名字';

  const pass = el('input');
  pass.type = 'password';
  pass.maxLength = 16;
  pass.autocomplete = 'current-password';
  pass.placeholder = '你設過密碼的話要填';

  const wrong = el('p', 'error');
  wrong.hidden = true;

  const go = el('button', 'danger', '確認刪除');
  go.type = 'button';
  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = '處理中…';
    wrong.hidden = true;
    try {
      await api('account-delete', {
        body: { memberId: member.id, confirmName: name.value, confirm: pass.value },
      });
      localStorage.removeItem(STORAGE_KEY);
      renderGone();
    } catch (error) {
      wrong.textContent = messageFor(error.code);
      wrong.hidden = false;
      go.disabled = false;
      go.textContent = '確認刪除';
    }
  });

  sheet.append(el('label', null, '姓名'), name);
  if (passSet) sheet.append(el('label', null, '你的密碼'), pass);
  sheet.append(go, wrong);
  box.append(sheet);
  return box;
}

function renderGone() {
  resetView();
  const box = card('帳號已經刪掉了', 'DONE');
  box.append(el('p', null, '名單上沒有你了，過去那筆打卡也一併移除。'));
  const back = el('button', 'big', '回到註冊');
  back.type = 'button';
  back.addEventListener('click', () => switchAway());
  box.append(back);
  root.append(box);
}

// 2026-11-25 和刪除帳號同一句話：「就是一個按鈕叫登出，不用講這麼多。」說明拿掉，
// 行為不變——只清這台手機記住的名字，資料庫一吋不動。
function logoutCard() {
  const box = card('登出', 'SIGN OUT');
  const go = el('button', 'ghost', '登出');
  go.type = 'button';
  go.addEventListener('click', () => switchAway());
  box.append(go);
  return box;
}

function renderHub() {
  const whose = el('div', 'meta home-identity');
  const name = el('span');
  name.append('這位手機登記的姓名 ', el('b', null, member.name));
  const switchLink = el('a', 'link', '不是本人？換一位');
  switchLink.href = '#';
  switchLink.addEventListener('click', (event) => {
    event.preventDefault();
    switchAway();
  });
  whose.append(name, identityTag(), switchLink);
  root.append(whose);
  if (!member.category) root.append(identityNotice());

  // Check-in is the one thing this app is opened for, so the card with the live
  // status and the big button sits above everything else on the home screen.
  root.append(checkinCard(windowState()));

  // 還沒設密碼、而且視窗已經打開的人，這一張緊跟在打卡卡下面；設好了就不再出現。
  const passTile = passwordCard();
  if (passTile) root.append(passTile);

  root.append(carousel());

  // 教會要的順序：輪播下面、最新消息上面。
  const planTile = planCard();
  if (planTile) root.append(planTile);

  const news = el('button', 'news-entry');
  news.type = 'button';
  news.append(uiIcon('news'));
  const newsTitle = el('span');
  newsTitle.append(el('b', null, '最新消息'), el('small', null, '公告・活動行事曆・聚會與報名'));
  news.append(newsTitle);
  const unread = unreadCount();
  if (unread) news.append(el('span', 'badge', unread > 99 ? '99+' : String(unread)));
  news.append(el('span', 'entry-arrow', '›'));
  news.addEventListener('click', () => openSection('news'));
  root.append(news);

  const calendar = el('button', 'calendar-entry');
  calendar.type = 'button';
  calendar.append(uiIcon('calendar'));
  const title = el('span');
  title.append(el('b', null, '教會行事曆'), el('small', null, '聚會與活動'));
  calendar.append(title, el('span', 'entry-arrow', '›'));
  calendar.addEventListener('click', () => openSection('calendar'));

  const grid = el('section', 'hub-grid');
  grid.setAttribute('aria-label', '教會服務');
  for (const [key, label] of TILES) {
    const tile = el('button', `hub-tile ${key}`);
    tile.type = 'button';
    tile.dataset.section = key;
    const symbol = el('span', 'hub-symbol');
    symbol.append(uiIcon(key));
    tile.append(symbol, el('span', 'hub-label', label), el('span', 'hub-hint', tileHint(key)));
    tile.addEventListener('click', () => openSection(key));
    grid.append(tile);
  }
  root.append(calendar, grid, prayerList());
  // 「放到桌面」放在最後：它只在還沒放過的手機上出現，放好以後這一輩子都不會再看一次。
  const install = installCard();
  if (install) root.append(install);
}

function openSection(name) {
  const fromBible = section === 'bible' || section === 'plan';
  section = name;
  checkinError = '';
  profileNote = null;
  window.scrollTo(0, 0);
  renderMain();
  if (name === 'home' && fromBible) refreshPlanCard();
  if (name === 'profile') void refreshProfile();
}

// 個人頁的進度是在聖經那一頁由伺服器自己記下的，姓名與身份也可能被同工改過，
// 所以每次進來這一頁都重讀一次，不拿舊畫面糊弄人。
async function refreshProfile() {
  const [state] = await Promise.all([loadMember(), loadPlanToday()]);
  if (section !== 'profile') return;
  if (state === 'gone') {
    renderRegister('這個名字已經不在名單上了，請重新註冊。');
    return;
  }
  if (state === 'here') renderMain();
}

// 今日讀經卡只照著 plan-today 的回答畫，所以從聖經頁回到主畫面時要再問一次；
// 讀完的那一是在那邊由伺服器自己記下的，這一張不能留在舊狀態。
async function refreshPlanCard() {
  await loadPlanToday();
  if (section === 'home') renderMain();
}

function backLink() {
  const link = el('a', 'link back', '← 回到主畫面');
  link.href = '#';
  link.addEventListener('click', (event) => {
    event.preventDefault();
    openSection('home');
  });
  return link;
}

async function loadCommunity() {
  try {
    community = await api('church-content', { params: { memberId: member.id } });
    const local = localReadKeys();
    readKeys = new Set([...(community.readKeys ?? []), ...local]);
    communityFailed = false;
  } catch {
    communityFailed = true;
  }
  updateNoticeBadge();
}

async function loadPlanToday() {
  try {
    planToday = await api('plan-today', { params: { memberId: member.id } });
  } catch {
    planToday = null;
  }
}

// 這一張只負責「今天有沒有要讀的」，點進去才展開整份計畫。今天讀完了沒、該讀哪幾章，
// 全部由 plan-today 那條伺服器的路算出來，這裡照著畫，不自己判斷。
function planCard() {
  const list = planToday?.plans ?? [];
  if (!list.length) return null;
  const entry = list[0];
  const day = entry.day;
  const box = el('button', `plan-entry${day?.done ? ' done' : ''}`);
  box.type = 'button';
  const title = el('span');
  title.append(el('b', null, day?.done ? '今日讀經完成' : '今日讀經'), el('small', null, planLine(entry, list.length)));
  box.append(uiIcon('plan'), title, el('span', 'entry-arrow', '›'));
  box.addEventListener('click', () => openSection('plan'));
  return box;
}

function planLine(entry, count) {
  const day = entry.day;
  const extra = count > 1 ? `・另有 ${count - 1} 份計畫` : '';
  if (!day) return `${entry.plan.name}：${entry.plan.startDate} 開始，還沒到第一天`;
  if (!day.chapters.length) return `${entry.plan.name}：聖經已經排完了，這一天沒有要讀的章節`;
  if (day.done) return `今天（${day.date}）讀完了・累積 ${entry.stats?.daysDone ?? 0} 天・完成率 ${entry.stats?.rate ?? 0}%`;
  const chapters = day.chapters.map((item) => `${item.name} ${item.chapter}`).join('、');
  const left = day.chapters.filter((item) => !item.ended).length;
  return left
    ? `${chapters}・還有 ${left} 章要朗讀播完${extra}`
    : `${chapters}・都播完了，教會那邊會自己記完成${extra}`;
}

function localReadKeys() {
  try {
    const stored = JSON.parse(localStorage.getItem(`${READ_NOTICES_KEY}.${member.id}`) || '[]');
    return Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : [];
  } catch { return []; }
}

function contentFailure() {
  const note = el('div', 'content-failure');
  note.append(el('p', 'error', '教會最新消息暫時讀不到。'));
  const retry = el('button', 'small ghost', '再試一次');
  retry.type = 'button';
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    await loadCommunity();
    if (note.isConnected) renderMain();
  });
  note.append(retry);
  return note;
}

function carousel() {
  const box = el('section', 'home-carousel');
  box.setAttribute('aria-label', '教會圖片輪播');
  box.setAttribute('aria-roledescription', '輪播');
  if (communityFailed) { box.append(contentFailure()); return box; }
  const slides = community.slides;
  if (!slides.length) {
    const empty = el('div', 'carousel-empty');
    const emblem = el('img');
    emblem.src = '/assets/emblem.jpg';
    emblem.alt = '';
    empty.append(emblem, el('b', null, '教會生活'), el('span', null, '同工上傳的圖片會顯示在這裡'));
    box.append(empty);
    return box;
  }
  let index = 0;
  let moving = false;
  const stage = el('div', 'carousel-stage');
  box.append(stage);

  // 讀不到圖時用教會徽號代替，破圖絕不會把首頁一起拖下來；這一張的名字仍留給讀屏。
  const pane = (slide) => {
    const figure = el('figure', 'carousel-pane');
    const image = el('img', 'carousel-image');
    image.decoding = 'async';
    let usingFallback = false;
    image.addEventListener('error', () => {
      if (usingFallback) return;
      usingFallback = true;
      // 換成徽號時這兩組數字就錯了，留著會讓它被壓扁，所以一起拿掉。
      image.removeAttribute('width');
      image.removeAttribute('height');
      image.src = '/assets/emblem.jpg';
    });
    // 原圖的寬高先記在版面上，這一張還沒有解碼完時卡片就已經是它最後的高度，
    // 換張時量到的高度才不會先小後大跳一下。
    if (slide.width && slide.height) { image.width = slide.width; image.height = slide.height; }
    image.src = slide.imageUrl;
    image.alt = slide.title;
    const caption = el('figcaption', 'carousel-caption');
    // 標題與說明顯示在圖片下方；兩邊都沒填的這一張就完全沒有文字。
    const lines = [];
    if (slide.title) lines.push(el('b', null, slide.title));
    if (slide.description) lines.push(el('span', null, slide.description));
    caption.replaceChildren(...lines);
    figure.append(image, caption);
    return figure;
  };

  // 每一張都按原圖比例顯示、不裁不壓，所以換張時卡片的高度也會跟著變。這裡先把新的那一張
  // 放進畫面、量好它的高度，再讓高度跟左右位移、透明度一起滑過去，看起來才是滑動而不是硬切。
  const step = () => {
    if (moving) return;
    const outgoing = stage.lastElementChild;
    const oldHeight = outgoing ? outgoing.offsetHeight : 0;
    index = (index + 1) % slides.length;
    const incoming = pane(slides[index]);
    incoming.classList.add('entering');
    stage.append(incoming);
    moving = true;
    stage.style.height = `${oldHeight}px`;
    // 讀一次高度，等於把「還在右邊、還透明」這個起點樣式推進版面一次，下面三行的改變
    // 才會變成動畫。刻意不用 requestAnimationFrame：瀏覽器在背景分頁會暫停它，那樣的話
    // 新圖會一直停在透明的狀態，使用者切回來只看到一張空白卡片。
    const newHeight = incoming.offsetHeight;
    if (outgoing) outgoing.classList.add('leaving');
    incoming.classList.remove('entering');
    stage.style.height = `${newHeight}px`;
    setTimeout(() => {
      if (outgoing) outgoing.remove();
      stage.style.height = '';
      moving = false;
      // 這一張亮相了，才去抓下一張的尺寸，換下一輪時同樣不會跳。
      warm(slides[index + 1 >= slides.length ? 0 : index + 1]);
    }, SLIDE_MS + 80);
  };

  // 提前抓下一張，換圖時才不會先看到空白再跳出來；順帶把原圖尺寸記回這一張，
  // 下面 pane() 就能先把版面高度留好。
  const warm = (slide) => {
    if (!slide || (slide.width && slide.height)) return;
    const probe = new Image();
    probe.decoding = 'async';
    probe.addEventListener('load', () => {
      slide.width = probe.naturalWidth;
      slide.height = probe.naturalHeight;
    }, { once: true });
    probe.src = slide.imageUrl;
  };

  const show = () => {
    const current = pane(slides[index]);
    stage.replaceChildren(current);
    warm(slides[(index + 1) % slides.length]);
  };
  show();
  // No buttons, no dots, no way to stop it: every slide holds for five seconds,
  // then moves on to the next picture.
  if (slides.length > 1) {
    slideTimer = setInterval(() => {
      if (!document.hidden && box.isConnected) step();
    }, 5000);
  }
  return box;
}

function notificationItems() {
  const items = community.notices.map((notice) => ({ ...notice, key: `notice:${notice.id}:${notice.updatedAt}` }));
  for (const event of community.upcomingEvents) {
    items.push({ key: `event:${event.id}:${event.updatedAt}`, title: event.title,
      body: `${formatServiceDate(event.startsAt.slice(0, 10))} ${event.startsAt.slice(11, 16)}–${event.endsAt.slice(11, 16)}${event.location ? `\n地點：${event.location}` : ''}${event.signup ? `\n報名：${event.signup}` : ''}${event.body ? `\n${event.body}` : ''}`,
      source: '同工', createdAt: event.updatedAt, eventDate: event.startsAt.slice(0, 10) });
  }
  for (const vote of votes.filter((item) => item.state === 'open' && item.myChoice === null)) {
    items.push({ key: `vote:${vote.id}`, title: '有新的投票', body: vote.title, source: '系統', target: 'vote', createdAt: vote.createdAt ?? `${config.todayDate}T00:00:00+08:00` });
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function markNotices(keys) {
  const fresh = [];
  for (const key of keys) {
    if (readKeys.has(key)) continue;
    readKeys.add(key);
    fresh.push(key);
  }
  if (!fresh.length) return;
  try {
    localStorage.setItem(`${READ_NOTICES_KEY}.${member.id}`, JSON.stringify([...readKeys].slice(-300)));
  } catch { /* This copy only avoids a flash; the server one is the durable one. */ }
  // One request holds at most 40 keys, so 「全部標為已讀」 goes out in batches.
  for (let start = 0; start < fresh.length; start += 40) {
    api('notice-read', { body: { memberId: member.id, keys: fresh.slice(start, start + 40) } }).catch(() => {});
  }
  updateNoticeBadge();
}

function unreadCount() {
  if (!member || communityFailed) return 0;
  return notificationItems().filter((item) => !readKeys.has(item.key)).length;
}

function updateNoticeBadge() {
  const count = unreadCount();
  const label = count > 99 ? '99+' : String(count);
  const bell = document.getElementById('notice-bell');
  if (bell) {
    bell.querySelector('.badge')?.remove();
    bell.setAttribute('aria-label', count ? `通知，${count} 則未讀` : '通知');
    if (count) bell.append(el('span', 'badge', label));
  }
  const news = document.querySelector('.news-entry');
  if (!news) return;
  const badge = news.querySelector('.badge');
  if (count) {
    if (badge) badge.textContent = label;
    else news.insertBefore(el('span', 'badge', label), news.querySelector('.entry-arrow'));
  } else if (badge) badge.remove();
}

const sourcePill = (source) => el('span', `pill${source === '系統' ? ' system' : ''}`, source);

function notificationsView() {
  const box = card('通知', 'NOTIFICATIONS');
  if (communityFailed) box.append(contentFailure());
  const items = notificationItems();
  if (!items.length) box.append(el('p', 'empty', '目前沒有新通知。'));
  else {
    const all = el('button', 'small ghost', '全部標為已讀');
    all.type = 'button';
    all.addEventListener('click', () => {
      markNotices(items.map((item) => item.key));
      box.querySelectorAll('.feed-item.unread').forEach((node) => node.classList.remove('unread'));
      box.querySelectorAll('.pill.new').forEach((node) => node.remove());
    });
    box.append(all);
  }
  for (const item of items) {
    const unread = !readKeys.has(item.key);
    const entry = el('details', `feed-item${unread ? ' unread' : ''}`);
    const summary = el('summary', 'feed-head');
    summary.append(sourcePill(item.source), el('b', null, item.title));
    if (unread) summary.append(el('span', 'pill new', '未讀'));
    const body = el('div', 'feed-body');
    body.append(el('p', 'feed-meta', `${formatDate(item.createdAt)} ${formatClock(item.createdAt)}${item.author ? `　發布者 ${item.author}` : ''}`), el('p', null, item.body));
    if (item.eventDate || item.target) {
      const open = el('button', 'small ghost', item.eventDate ? '查看活動' : '前往投票');
      open.type = 'button';
      open.addEventListener('click', () => {
        if (item.eventDate) { calendarMonth = item.eventDate.slice(0, 7); calendarDate = item.eventDate; }
        openSection(item.target ?? 'calendar');
      });
      body.append(open);
    }
    entry.append(summary, body);
    entry.addEventListener('toggle', () => {
      if (!entry.open) return;
      markNotices([item.key]);
      entry.classList.remove('unread');
      summary.querySelector('.pill.new')?.remove();
    });
    box.append(entry);
  }
  return box;
}

// The church wants one page that holds both the written announcements and the
// dated activities, newest first, with 置頂 held above the rest. 已結束 events
// stay in the list for a month instead of vanishing the moment they close.
const nowStamp = () => `${config.todayDate} ${minutesToClock(config.minuteOfDay)}`;

function newsItems() {
  const notices = community.notices.map((notice) => ({
    kind: 'notice', title: notice.title, body: notice.body, source: notice.source,
    author: notice.author, pinned: notice.pinned, important: notice.important,
    eventDate: notice.eventDate, ended: notice.ended, sortAt: notice.createdAt,
  }));
  const events = [...community.upcomingEvents, ...community.pastEvents].map((event) => ({
    kind: 'event', title: event.title, body: event.body, source: '同工',
    startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, signup: event.signup,
    eventDate: event.startsAt.slice(0, 10), ended: event.endsAt < nowStamp(),
    sortAt: event.createdAt, pinned: false, important: false,
  }));
  const all = [...notices, ...events];
  all.sort((a, b) => (Boolean(a.pinned) === Boolean(b.pinned)
    ? (a.sortAt < b.sortAt ? 1 : a.sortAt > b.sortAt ? -1 : 0)
    : (a.pinned ? -1 : 1)));
  return all;
}

function newsEntry(item) {
  const entry = el('details', 'feed-item');
  const summary = el('summary', 'feed-head');
  if (item.pinned) summary.append(el('span', 'pill pin', '置頂'));
  if (item.important) summary.append(el('span', 'pill hot', '重要公告'));
  summary.append(el('b', null, item.title), sourcePill(item.source));
  if (item.ended) summary.append(el('span', 'pill done', '已結束'));

  const meta = el('span', 'feed-meta');
  if (item.kind === 'notice') meta.append(el('span', null, `發布 ${formatDate(item.sortAt)}`));
  else meta.append(el('span', null, `${formatServiceDate(item.startsAt.slice(0, 10))} ${item.startsAt.slice(11, 16)}–${item.endsAt.slice(11, 16)}`));
  if (item.author) meta.append(el('span', null, `發布者 ${item.author}`));
  // An event already states its own day above; only a notice needs the extra line.
  if (item.eventDate && item.kind === 'notice') meta.append(el('span', null, `活動日期 ${formatServiceDate(item.eventDate)}`));
  summary.append(meta);

  const body = el('div', 'feed-body');
  if (item.body) body.append(el('p', null, item.body));
  if (item.location) body.append(el('p', null, `地點：${item.location}`));
  if (item.signup) body.append(el('p', null, `報名：${item.signup}`));
  if (item.kind === 'event') {
    const go = el('button', 'small ghost', '在行事曆中查看');
    go.type = 'button';
    go.addEventListener('click', () => {
      calendarMonth = item.eventDate.slice(0, 7);
      calendarDate = item.eventDate;
      openSection('calendar');
    });
    body.append(go);
  }
  entry.append(summary, body);
  return entry;
}

function newsView() {
  const box = card('最新消息', 'NEWS');
  if (communityFailed) box.append(contentFailure());
  const items = newsItems();
  if (!items.length) box.append(el('p', 'empty', '目前沒有公告與活動。同工發布後會顯示在這裡。'));
  for (const item of items) box.append(newsEntry(item));
  box.append(el('p', 'notice', '這裡的內容由同工發布，會友端只能看。要改請跟同工說。'));
  return box;
}

function calendarView() {
  const box = card('教會行事曆');
  if (!calendarMonth) calendarMonth = config.todayDate.slice(0, 7);
  const month = calendarMonth;
  const [year, m] = month.split('-').map(Number);
  const bar = el('div', 'calendar-toolbar');
  const previous = el('button', 'small ghost', '‹');
  previous.setAttribute('aria-label', '上一個月');
  const next = el('button', 'small ghost', '›');
  next.setAttribute('aria-label', '下一個月');
  const shift = (delta) => {
    calendarMonth = new Date(Date.UTC(year, m - 1 + delta, 1)).toISOString().slice(0, 7);
    calendarDate = '';
    renderMain();
  };
  previous.disabled = year <= 2000 && m === 1;
  next.disabled = year >= 2999 && m === 12;
  previous.addEventListener('click', () => shift(-1));
  next.addEventListener('click', () => shift(1));
  const current = el('button', 'small ghost', '本月');
  current.addEventListener('click', () => { calendarMonth = config.todayDate.slice(0, 7); calendarDate = ''; renderMain(); });
  for (const button of [previous, next, current]) button.type = 'button';
  bar.append(previous, el('b', null, `${year} 年 ${m} 月`), next, current);
  const content = el('div');
  content.append(el('p', 'empty', '讀取活動中…'));
  box.append(bar, content);
  api('events', { params: { month, memberId: member.id } }).then(({ items }) => {
    if (!box.isConnected) return;
    content.replaceChildren();
    const grid = el('div', 'calendar-grid');
    grid.setAttribute('aria-label', `${year} 年 ${m} 月`);
    for (const day of ['日', '一', '二', '三', '四', '五', '六']) grid.append(el('span', 'calendar-weekday', day));
    const offset = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
    for (let i = 0; i < offset; i += 1) grid.append(el('span'));
    const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const list = el('div', 'calendar-events');
    const contains = (event, date) => event.startsAt.slice(0, 10) <= date && event.endsAt.slice(0, 10) >= date;
    const drawEvents = () => {
      list.replaceChildren();
      const heading = el('div', 'calendar-selection');
      heading.append(el('b', null, calendarDate ? formatServiceDate(calendarDate) : '本月活動'));
      if (calendarDate) {
        const all = el('button', 'small ghost', '整月');
        all.type = 'button';
        all.addEventListener('click', () => { calendarDate = ''; drawEvents(); });
        heading.append(all);
      }
      list.append(heading);
      for (const button of grid.querySelectorAll('button')) {
        button.classList.toggle('selected', button.dataset.date === calendarDate);
        button.setAttribute('aria-pressed', String(button.dataset.date === calendarDate));
      }
      const visible = calendarDate ? items.filter((event) => contains(event, calendarDate)) : items;
      if (!visible.length) list.append(el('p', 'empty', calendarDate ? '這一天沒有安排活動。' : '這個月還沒有活動。'));
      for (const event of visible) {
        const entry = el('article', 'calendar-event');
        entry.append(el('h3', null, event.title), el('p', 'event-time', `${event.startsAt} ～ ${event.endsAt}`));
        if (event.location) entry.append(el('p', 'event-location', `地點：${event.location}`));
        if (event.body) entry.append(el('p', 'content-text', event.body));
        list.append(entry);
      }
    };
    for (let day = 1; day <= days; day += 1) {
      const date = `${month}-${String(day).padStart(2, '0')}`;
      const count = items.filter((event) => contains(event, date)).length;
      const button = el('button', `calendar-day${date === config.todayDate ? ' today' : ''}${count ? ' has-events' : ''}`, String(day));
      button.type = 'button';
      button.dataset.date = date;
      button.setAttribute('aria-label', `${date}${count ? `，${count} 個活動` : '，沒有活動'}`);
      if (date === config.todayDate) button.setAttribute('aria-current', 'date');
      button.addEventListener('click', () => { calendarDate = date; drawEvents(); });
      grid.append(button);
    }
    content.append(grid, list);
    drawEvents();
  }, () => {
    if (!box.isConnected) return;
    content.replaceChildren(el('p', 'error', '行事曆暫時讀不到。'));
    const retry = el('button', 'small ghost', '再試一次');
    retry.type = 'button';
    retry.addEventListener('click', renderMain);
    content.append(retry);
  });
  return box;
}

function footerLinks() {
  const row = el('div', 'foot-links');
  // 2026-11-25 他說這顆「只要出現在首頁的最下面就好，其他地方都不要出現」：
  // 工具欄走到的每一格都一樣，只有 section 是 home 的這一刻才畫出來。
  if (section === 'home') {
    const admin = el('a', 'link', '同工管理後台 →');
    admin.href = '/admin.html';
    row.append(admin);
  }
  // 收起來之後仍留一個入口，想裝的人不用去翻設定。
  if (installDismissed()) row.append(installLink());
  return row;
}

function checkinCard(state) {
  const box = card(config.serviceKind ? `${serviceLabel(config.serviceKind)}打卡` : '聚會打卡', 'CHECK IN');
  const att = attendance();

  // One circle to press, with today's date and a plain yes/no beside it: the
  // wording used to make people work out whether the window is open right now.
  const dialRow = el('div', 'dial-row');
  const circle = el('button', `dial${state.kind === 'open' ? ' live' : ''}`);
  circle.type = 'button';
  circle.setAttribute('aria-label', state.kind === 'open' ? '按這裡打卡' : '打卡圓圈，目前沒有開放');
  circle.append(el('span', 'dial-word', '打卡'), el('span', 'dial-sub', config.serviceKind ? serviceLabel(config.serviceKind) : '聚會'));
  const readout = el('div', 'dial-read');
  readout.append(el('p', 'dial-date', formatServiceDate(config.todayDate)));
  readout.append(el('p', `dial-state ${state.kind === 'open' ? 'yes' : 'no'}`,
    state.kind === 'open' ? '現在可以打卡。' : '目前沒有開放打卡。'));
  const dialNote = el('p', 'dial-note');
  circle.addEventListener('click', () => {
    checkinError = '';
    if (member.guardian_id) {
      dialNote.textContent = guardianName
        ? `這是 ${member.name} 的孩子資料，請由家長 ${guardianName} 的手機一併打卡。`
        : `這是 ${member.name} 的孩子資料，請由家長的手機一併打卡。`;
      return;
    }
    if (state.kind !== 'open') {
      dialNote.textContent = statusText(state, att);
      return;
    }
    if (att.selfDone) {
      dialNote.textContent = `${thisLabel()}已經打過卡了，時間是 ${formatClock(rowOf(member.id)?.checked_in_at ?? new Date().toISOString())}。`;
      return;
    }
    dialNote.textContent = '';
    checkIn(circle, 'self');
  });
  dialRow.append(circle, readout);
  box.append(dialRow, dialNote);

  // A day with no gathering has no window to show; the status line below names
  // the next 主日 and the next 禱告會 instead.
  if (config.serviceKind) {
    const meta = el('div', 'meta');
    const left = el('span');
    left.append(`${thisLabel()} `, el('b', null, formatServiceDate(config.serviceDate)));
    const right = el('span');
    right.append('時段 ', el('b', null, `${openLabel()}–${closeLabel()}`));
    meta.append(left, right);
    box.append(meta);
  }

  if (member.guardian_id) {
    const who = guardianName ? `請由家長 ${guardianName} 的手機一併打卡。` : '請由家長的手機一併打卡。';
    box.append(el('div', 'status wait', `${member.name} 是孩子資料，${who}`));
    return box;
  }

  const tone = { early: 'wait', closed: 'shut', 'other-day': 'wait' }[state.kind];
  const status = el('div', `status ${state.kind === 'open' ? (att.selfDone && !att.kidsLeft.length ? 'done' : 'open') : tone}`,
    statusText(state, att));
  status.dataset.checkinStatus = '1';
  box.append(status);

  if (state.kind === 'open') {
    if (!att.selfDone) {
      const button = el('button', 'big', '定位並打卡（我自己）');
      button.addEventListener('click', () => checkIn(button, 'self'));
      box.append(button);
    } else if (att.kidsLeft.length) {
      // Opens the list instead of submitting: tapping straight from here would
      // check in a child who stayed home.
      const kids = el('button', 'big', `幫小孩打卡（${att.kidsLeft.length} 位還沒打）`);
      kids.addEventListener('click', () => {
        ballOpen = true;
        familyOpen = true;
        renderMain();
      });
      box.append(kids);
    }
    box.append(el('p', 'notice', children.length
      ? '誰到教會就幫誰打，沒來的不要勾；孩子用你手機的位置。'
      : '位置只用來確認你在教會範圍內，不會儲存你的行蹤。'));
  }
  if (checkinError) box.append(el('p', 'error', checkinError));
  return box;
}

function familyPicker(state) {
  const wrap = el('div', 'family');
  const open = state?.kind === 'open';
  wrap.append(el('p', 'notice', open
    ? '有來的保持勾選，沒來的取消再按。只打孩子的卡，不動你的。'
    : `可打卡的時間：主日 ${windowText('sunday')}，禱告會 ${windowText('friday')}。那個時段也能幫孩子打。`));

  const mine = el('div', 'family-row');
  mine.append(
    el('span', null, `${member.name}（我自己）`),
    el('span', `tag ${hasRow(member.id) ? 'on' : 'off'}`, hasRow(member.id) ? `${thisLabel()}已打卡` : '尚未打卡'),
  );
  wrap.append(mine);
  for (const child of children) {
    const row = el(open ? 'label' : 'div', 'family-row');
    if (open) {
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = include.has(child.id);
      tick.addEventListener('change', () => {
        if (tick.checked) include.add(child.id);
        else include.delete(child.id);
        renderMain();
      });
      row.append(tick);
    }
    const label = el('span', null, child.name);
    label.append(el('span', `tag ${hasRow(child.id) ? 'on' : 'off'}`, hasRow(child.id) ? `${thisLabel()}已打卡` : '尚未打卡'));
    row.append(label);
    wrap.append(row);
  }

  if (open) {
    const left = familyTargets();
    const submit = el('button', left.length ? 'big' : 'ghost', left.length ? `定位並打卡（${left.length} 位孩子）` : '勾選的孩子都已打卡');
    submit.disabled = !left.length;
    submit.addEventListener('click', () => checkIn(submit, 'children'));
    wrap.append(submit);
  }
  return wrap;
}

// A phone that carries no children never sees any of this: registering one
// lives in the same collapsed menu as the tick list instead of its own card.
function addChildForm() {
  const box = el('div', 'add-child');
  const name = el('input');
  name.id = 'c-name';
  name.maxLength = 40;
  name.placeholder = '孩子姓名';

  const add = el('button', 'small ghost', '登記小孩');
  add.type = 'button';
  const note = el('p', 'error');
  add.addEventListener('click', async () => {
    add.disabled = true;
    add.textContent = '送出中…';
    note.textContent = '';
    try {
      const result = await api('register-child', { body: { guardianId: member.id, name: name.value } });
      children.push({ id: result.childId, name: result.name, active: true });
      include.add(result.childId);
      name.value = '';
      familyOpen = true;
      renderMain();
    } catch (error) {
      add.disabled = false;
      add.textContent = '登記小孩';
      note.textContent = messageFor(error.code);
    }
  });

  const line = el('div', 'row');
  line.append(name, add);
  box.append(el('label', null, '孩子姓名'), line, note);
  box.append(el('p', 'notice', '孩子不用註冊，你在這裡填名字就能幫他打卡。'));
  return box;
}

function renderRecords() {
  const box = card('我的出席紀錄', 'RECORDS');
  const mine = records.filter((item) => item.memberId === member.id);
  const family = records.filter((item) => item.memberId !== member.id);
  if (!mine.length) {
    box.append(el('p', 'empty', '還沒有打卡紀錄。在教會完成第一次打卡後就會出現在這裡。'));
  } else {
    const list = el('ul', 'list');
    for (const item of mine.slice(0, 12)) {
      const row = el('li');
      row.append(
        el('span', null, formatServiceDate(item.service_date)),
        el('span', 'tag', serviceShort(item.serviceKind)),
        el('span', 'tag on', formatClock(item.checked_in_at)),
      );
      list.append(row);
    }
    box.append(list);
    const tally = el('div', 'meta');
    tally.append(el('span', null, '共 '), el('b', null, String(mine.length)), el('span', null, ' 次出席紀錄（主日與禱告會分開計）'));
    box.append(tally);
  }
  if (family.length) {
    box.append(el('h3', null, '孩子紀錄'));
    const list = el('ul', 'list');
    for (const item of family.slice(0, 12)) {
      const row = el('li');
      row.append(
        el('span', null, `${formatServiceDate(item.service_date)}｜${item.name}`),
        el('span', 'tag', serviceShort(item.serviceKind)),
        el('span', 'tag on', formatClock(item.checked_in_at)),
      );
      list.append(row);
    }
    box.append(list);
  }
  return box;
}

// Members write here; a staff member has to release a request before it shows
// up, so this list only ever carries text somebody already read.
async function loadPrayers() {
  try {
    const result = await api('prayers', { params: { memberId: member.id } });
    prayers = result.items;
    prayersFailed = false;
  } catch {
    prayers = [];
    prayersFailed = true;
  }
}

function prayerList() {
  const box = card('代禱事項', 'PRAYERS');
  if (prayersFailed) {
    box.append(el('p', 'error', '暫時讀不到代禱事項，請下拉重新整理頁面再試一次。'));
  } else if (prayers.length) {
    const list = el('ul', 'prayers');
    for (const item of prayers) {
      const row = el('li', 'prayer');
      if (item.title) row.append(el('h3', 'prayer-title', item.title));
      row.append(el('p', 'prayer-body', item.body));
      const meta = el('div', 'meta');
      meta.append(
        el('span', null, item.author_name || ''),
        el('span', null, formatDate(localDate(item.created_at))),
      );
      if (item.category) meta.append(el('span', 'tag on', item.category));
      row.append(meta);
      list.append(row);
    }
    box.append(list);
  } else {
    box.append(el('p', 'empty', '目前沒有已經放出的代禱事項。'));
  }
  box.append(el('p', 'notice', '要寫一筆代禱請求，按主畫面的「我要代禱」。'));
  return box;
}

function prayerForm() {
  const box = card('我要代禱', 'PRAYER');
  const area = el('textarea');
  area.maxLength = 500;
  area.rows = 4;
  area.placeholder = '想請教會一起代禱的事，寫在這裡。';
  area.value = prayerDraft;
  area.addEventListener('input', () => { prayerDraft = area.value; });

  const send = el('button', 'big', '送出代禱');
  send.type = 'button';
  const note = el('p', 'error');
  const sent = '已送出。同工整理後才會公開，這裡不會顯示你寫的內容。';
  if (prayerSent) {
    note.className = 'status done';
    note.textContent = sent;
  }
  send.addEventListener('click', async () => {
    send.disabled = true;
    send.textContent = '送出中…';
    note.className = 'error';
    note.textContent = '';
    try {
      await api('pray-submit', { body: { memberId: member.id, text: area.value } });
      prayerDraft = '';
      area.value = '';
      prayerSent = true;
      note.className = 'status done';
      note.textContent = sent;
    } catch (error) {
      note.textContent = messageFor(error.code);
    }
    send.disabled = false;
    send.textContent = '送出代禱';
  });

  box.append(el('label', null, '我的代禱請求'), area, send, note);
  box.append(el('p', 'notice', '這一欄只有同工看得到，按「放出」才會公開。'));
  return box;
}

// Members see a topic and their own ballot. Every count stays behind the staff
// route, and an old vote this phone did not take part in is left off the screen
// so the main page stays as short as the church asked for.
async function loadVotes() {
  try {
    const result = await api('votes', { params: { memberId: member.id } });
    votes = result.items;
    mayVote = Boolean(result.canVote);
    votesFailed = false;
  } catch {
    votes = [];
    mayVote = false;
    votesFailed = true;
  }
}

// The server keeps the window as Taipei wall-clock text, so it is only split
// for reading — never re-parsed as a date.
function stampText(stamp) {
  const [date, clock] = String(stamp).split(' ');
  return `${formatDate(date)} ${clock}`;
}

const VOTE_TAGS = { open: ['進行中', 'on'], pending: ['還沒開始', 'off'], ended: ['已結束', 'off'], held: ['調整中', 'off'] };

async function castVote(button, voteId, sent) {
  button.disabled = true;
  button.textContent = '送出中…';
  try {
    await api('vote-cast', { body: { voteId, memberId: member.id, ...sent } });
    voteError = '';
    voteChoice = {};
    votePicks = {};
    voteEntry = {};
    // 送出去了就回到唯讀的樣子，並把「正在改」的旗標清掉；下一張票要再按一次收回來改。
    for (const key of Object.keys(voteEditing)) delete voteEditing[key];
    await loadVotes();
  } catch (error) {
    // 送不出去時留在同一張卡片上，把原因寫在按鈕下面，他選的東西不會跟著不見。
    voteError = messageFor(error.code);
  }
  renderMain();
}

// 這一項要不要再填東西，由伺服器那題的規格決定；規格不在前端畫面上，
// 所以這裡只是「照著畫出來」，該不該填還是伺服器說了算。
const VOTE_NO_FILL = { kind: 'none', unit: '' };
const voteSpec = (item, index) => (item.inputs ?? [])[index] ?? VOTE_NO_FILL;

// 單選一題只有一格要填，複選可能同時有兩三格，所以填寫的內容按「哪一題＋哪一項」存。
const entryKey = (voteId, index) => `${voteId}|${index}`;

function filledText(spec, value) {
  if (value === null || value === undefined || value === '') return '';
  return spec.kind === 'number' ? `${value} ${voteUnitNoun(spec.unit)}` : value;
}

function voteFill(item, index, spec) {
  const box = el('div', 'vote-fill');
  const label = el('label');
  label.textContent = `${item.options[index] ?? `選項 ${index + 1}`}${spec.unit ? `（${spec.unit}）` : ''}`;
  const typed = el('input');
  typed.type = spec.kind === 'number' ? 'number' : 'text';
  if (spec.kind === 'number') {
    typed.inputMode = 'numeric';
    typed.min = '0';
    typed.max = '999';
  }
  typed.maxLength = 500;
  typed.value = voteEntry[entryKey(item.id, index)] ?? '';
  // 同工說數字那一格不要預先寫「例：3」：那一格本來就會叫出數字鍵盤，多一行灰字長輩
  // 反而以為要照著打。要填文字那一格的提示留著，因為那個真的要寫一段話。
  typed.placeholder = spec.kind === 'number' ? '' : '寫你要填的內容';
  typed.addEventListener('input', () => {
    voteEntry[entryKey(item.id, index)] = typed.value;
    // 打一打又改主意要換選項：這一格還沒送出去之前都不算數，錯誤訊息先清掉。
    voteError = '';
  });
  box.append(label, typed);
  return box;
}

function voteBlock(item) {
  const block = el('div', 'vote');
  block.append(el('h3', null, item.title));
  const tag = VOTE_TAGS[item.state] ?? VOTE_TAGS.ended;
  const meta = el('div', 'meta');
  meta.append(
    el('span', null, `開始 ${stampText(item.opensAt)}`),
    el('span', null, `結束 ${stampText(item.closesAt)}`),
    el('span', `tag ${tag[1]}`, tag[0]),
  );
  if (item.multiple) meta.append(el('span', 'tag', '可複選'));
  block.append(meta);
  // 介紹在任何狀態都讀得到：還沒開始的人要先看完才決定要不要投，投過的人也會想得起
  // 當時問的是什麼。同工沒寫就什麼都不顯示，卡片跟以前一樣。
  if (item.description) block.append(el('p', 'vote-intro', item.description));

  // 投過的人：除非他按了「收回來改這一票」，卡片還是唯讀，把他現在這一票唸一次。
  const changing = item.myChoice !== null && voteEditing[item.id] === true;
  if (item.myChoice !== null && !changing) {
    // 單選一列、複選好幾列都一律用 myPicks 唸出來，舊的單選題
    // 這裡只會有一項，看起來跟以前完全一樣。
    const picks = (item.myPicks?.length ? item.myPicks : [{ choice: item.myChoice, entry: item.myEntry }])
      .map((pick) => {
        const label = item.options[pick.choice] ?? `選項 ${pick.choice + 1}`;
        const filled = filledText(voteSpec(item, pick.choice), pick.entry);
        return `${label}${filled ? `（${filled}）` : ''}`;
      });
    block.append(el('div', 'status done', `你已投出：${picks.join('、')}`));
    if (item.state === 'open' && mayVote) {
      block.append(el('p', 'notice', '已完成投票。截止前可以收回來改，改幾次都行；一結束就不能改。'));
      const change = el('button', 'ghost', '收回來改這一票');
      change.addEventListener('click', () => {
        // 把他現在這一票先放回選項與填寫格：按下去看到的是同一張表，只是已經選好，
        // 長輩只要改他要動的那一格。
        voteChoice[item.id] = item.myChoice;
        votePicks[item.id] = (item.myPicks ?? []).map((pick) => pick.choice);
        for (const pick of item.myPicks ?? [{ choice: item.myChoice, entry: item.myEntry }]) {
          voteEntry[entryKey(item.id, pick.choice)] = pick.entry ?? '';
        }
        voteEditing[item.id] = true;
        voteError = '';
        renderMain();
      });
      block.append(change);
      return block;
    }
    if (item.state === 'held') {
      block.append(el('p', 'notice', '這一題調整中，暫時不能改。你那一票還在。'));
    } else if (item.state === 'open') {
      // 會友的顏色是他自己那一票還在，但身份被改掉了（例如改成未選）就動不了。
      // 這個時候不能跟他說「已經結束」，那是假訊息。
      block.append(el('p', 'notice', '這一題還沒結束。你那一票照樣算。'));
      block.append(el('p', 'notice', '你現在的身份不能改票，請跟同工說一聲。'));
    } else {
      block.append(el('p', 'notice', '這一題已經結束，你那一票已經交給同工，不能改了。'));
    }
    return block;
  }
  // 同工把這一題收回去改了：卡片照樣留在這裡（長輩不會以為投票被取消），只是暫時
  // 沒有投票控件。投過的人上面那一段已經把他那張票念出來，會先回來這裡，不會走到這格。
  if (item.state === 'held') {
    block.append(el('p', 'notice', '這一題調整中，暫時不能投。放出來後那一票還在，不用重新投。'));
    return block;
  }
  if (item.state === 'pending') {
    block.append(el('p', 'notice', `到 ${stampText(item.opensAt)} 才開始投票。`));
    return block;
  }
  if (item.state === 'ended') {
    block.append(el('p', 'empty', '這一題已經結束，你當時沒有投票。'));
    return block;
  }
  if (!mayVote) {
    // 註冊時身份改成收起來了（要按「我是第一次來」才看得到），所以「未選」變得很常見。
    // 這一題他其實只差身分，就要把那一條路講給他聽，不能只念規則。
    if (!member?.category && !member?.pending) {
      block.append(el('p', 'notice', '你的身份還沒選，選了才能投票。'));
      block.append(el('p', 'notice', '跟同工說一聲，他在後台「會友名單」幫你選，選完立刻能投。'));
    } else {
      block.append(el('p', 'notice', '只有青年和大人可以投；兒童與待確認的會友暫時不能。'));
    }
    return block;
  }
  if (changing) {
    block.append(el('p', 'notice', '收回來改：選好再按「換掉原本那一票」；按「先不改了」就不會動。'));
  }

  const picked = voteChoice[item.id] ?? null;
  const chosen = votePicks[item.id] ?? [];
  const list = el('div', 'vote-options');
  item.options.forEach((label, index) => {
    const spec = voteSpec(item, index);
    const row = el('label', 'vote-option');
    const mark = el('input');
    mark.type = item.multiple ? 'checkbox' : 'radio';
    if (!item.multiple) mark.name = `vote-${item.id}`;
    mark.checked = item.multiple ? chosen.includes(index) : picked === index;
    mark.addEventListener('change', () => {
      if (item.multiple) {
        const next = votePicks[item.id] ?? [];
        if (mark.checked) {
          if (!next.includes(index)) next.push(index);
        } else {
          next.splice(next.indexOf(index), 1);
        }
        votePicks[item.id] = next;
      } else {
        voteChoice[item.id] = index;
        // 換了選項就清掉這一格才要打的東西，不然會出現「選兒童、填的卻是大人的人數」。
        voteEntry[entryKey(item.id, index)] = '';
      }
      voteError = '';
      renderMain();
    });
    row.append(mark, el('span', null, label));
    if (spec.kind !== 'none') {
      row.append(el('span', 'vote-need', spec.unit || (spec.kind === 'number' ? '要填數字' : '要填文字')));
    }
    list.append(row);
  });
  block.append(list);
  if (item.multiple) {
    block.append(el('p', 'notice', '這一題可多選；要求填寫的選項會各出一格。'));
    const need = chosen.filter((index) => voteSpec(item, index).kind !== 'none');
    for (const index of need) block.append(voteFill(item, index, voteSpec(item, index)));
  } else {
    const pickedSpec = picked === null ? VOTE_NO_FILL : voteSpec(item, picked);
    if (pickedSpec.kind !== 'none') block.append(voteFill(item, picked, pickedSpec));
  }

  const note = el('p', 'error', voteError);
  // 要填的那一格沒填時，按鈕照樣能按：按下去就把原因寫在按鈕下面。
  // （這一格一邊打字一邊重畫會讓輸入框失去焦點，長輩打到一半字就跑掉了。）
  const nothing = item.multiple ? chosen.length === 0 : picked === null;
  const go = el('button', nothing ? 'ghost' : 'big', changing ? '換掉原本那一票' : '確定投票');
  go.disabled = nothing;
  go.addEventListener('click', () => {
    note.textContent = '';
    voteError = '';
    const todo = item.multiple ? [...chosen].sort((a, b) => a - b) : [picked];
    if (item.multiple ? chosen.length === 0 : picked === null) {
      note.textContent = item.multiple ? '請先勾你要選的項目（可以只勾一項）。' : '請先選一個選項。';
      return;
    }
    const sent = [];
    for (const index of todo) {
      const spec = voteSpec(item, index);
      const entry = String(voteEntry[entryKey(item.id, index)] ?? '').trim();
      if (spec.kind !== 'none' && entry === '') {
        note.textContent = spec.kind === 'number'
          ? `「${item.options[index] ?? ''}」這一項要填數字，請先把數字打好再投。`
          : `「${item.options[index] ?? ''}」這一項要填內容，請先把內容打好再投。`;
        return;
      }
      sent.push({ choice: index, entry: spec.kind === 'none' ? null : entry });
    }
    const body = item.multiple
      ? { picks: sent }
      : { choice: sent[0].choice, entry: sent[0].entry };
    // 2026-11-12 同工第二次要求：不要按兩次，按一次就送出去，投完再告訴他已經完成、
    // 截止之前還算數，收回來改也可以。所以這裡不再先進確認畫面，直接交給伺服器（該擋的它照擋）。
    castVote(go, item.id, body);
  });
  block.append(go, note);
  if (changing) {
    // 反悔的出口：不按這一顆、直接離開這一頁也算「沒改」，因為伺服器那邊那一票還在。
    const stop = el('button', 'ghost', '先不改了');
    stop.addEventListener('click', () => {
      voteEditing[item.id] = false;
      voteError = '';
      renderMain();
    });
    block.append(stop);
  }
  return block;
}

function renderVotes() {
  if (votesFailed) {
    const box = card('投票', 'VOTES');
    box.append(el('p', 'error', '暫時讀不到投票，請下拉重新整理頁面再試一次。'));
    return box;
  }
  const visible = votes.filter((item) => item.state !== 'ended' || item.myChoice !== null);
  if (!visible.length) return null;
  const box = card('投票', 'VOTES');
  for (const item of visible) box.append(voteBlock(item));
  box.append(el('p', 'notice', '這裡只顯示你自己投了什麼；人數與比例只有同工看得到。'));
  return box;
}

function votesSection() {
  const box = renderVotes();
  if (box) return box;
  const empty = card('投票', 'VOTES');
  empty.append(el('p', 'empty', '目前沒有題目。同工開了新投票，這裡會出現，主畫面也會寫有幾題。'));
  return empty;
}

// 教會聯絡與奉獻資料：放在小圈圈最上面，因為會友問「地址在哪」「怎麼奉獻」
// 的時候，他們手上已經開著這個選單。電話與 email 做成可點的連結，帳號長字可以單擊全選。
function churchInfoBox() {
  const box = el('details');
  box.open = infoOpen;
  box.addEventListener('toggle', () => { infoOpen = box.open; });
  box.append(el('summary', null, '教會資訊'));
  const line = (name, value, className) => {
    const row = el('p', 'info-line');
    row.append(el('span', 'info-label', name));
    row.append(el('span', className ?? '', value));
    return row;
  };
  const linkLine = (name, value, href) => {
    const row = el('p', 'info-line');
    row.append(el('span', 'info-label', name));
    const link = el('a', 'inline', value);
    link.href = href;
    row.append(link);
    return row;
  };
  box.append(
    linkLine('電話', '03-420-0215', 'tel:034200215'),
    line('地址', '桃園市新屋區高洲五街27號1樓'),
    el('p', 'info-hint', '由高洲三街轉入即可看到教會招牌。'),
    linkLine('Email', 'vineyard.group.church@gmail.com', 'mailto:vineyard.group.church@gmail.com'),
    el('p', 'info-group', '奉獻資訊'),
    line('銀行', '聯邦銀行 高榮分行（銀行代號 803）'),
    line('戶名', '社團法人基督教葡萄園福音教會'),
    line('帳號', '086108802435', 'copyable'),
  );
  return box;
}

// The round button is the menu: 幫小孩打卡 and the help wording live inside it,
// so the screen itself only shows the name and the check-in button. It can be
// dragged anywhere, and this phone remembers the spot.
function homeScreenBall(state) {
  const panel = el('div', 'ball-panel');
  panel.hidden = !ballOpen;

  const items = el('div', 'menu-items');

  items.append(churchInfoBox());

  if (member && !member.guardian_id) {
    const familyBox = el('details');
    familyBox.open = familyOpen;
    familyBox.addEventListener('toggle', () => { familyOpen = familyBox.open; });
    familyBox.append(el('summary', null, children.length ? '幫小孩打卡' : '登記小孩'));
    if (children.length) familyBox.append(familyPicker(state));
    familyBox.append(addChildForm());
    items.append(familyBox);
  }

  const shortcuts = el('details');
  shortcuts.append(el('summary', null, '怎麼放到手機主畫面'));
  const how = el('div');
  how.append(
    el('p', null, 'iPhone：Safari 打開網址 → 按「分享」→「添加到主螢幕」。'),
    el('p', null, 'Android：Chrome 打開網址 → 菜單 →「安裝應用程式」。'),
  );
  shortcuts.append(how);

  const locationHelp = el('details');
  locationHelp.append(el('summary', null, '定位怎麼開'));
  const location = el('div');
  location.append(
    el('p', null, '按藍色按鈕後，手機中間會跳出小視窗問位置，選「允許」就好。'),
    el('p', null, '都沒跳出視窗：iPhone 按網址列左邊 aA → 網站設定 → 位置 → 允許；Android 按網址列左邊鎖頭 → 位置 → ALLOW。'),
  );

  const test = el('button', 'small ghost', '先測一下我的手機定位');
  test.type = 'button';
  const testResult = el('p', 'notice');
  test.addEventListener('click', async () => {
    test.disabled = true;
    test.textContent = '定位中…';
    testResult.className = 'notice';
    testResult.textContent = '';
    try {
      const spot = await getPosition();
      testResult.className = 'status done';
      testResult.textContent = `定位成功，精度約 ${Math.round(spot.accuracy ?? 0)} 公尺。當天按藍色按鈕會直接用這個位置。`;
    } catch (error) {
      testResult.className = 'error';
      testResult.textContent = messageFor(error.code);
    }
    test.disabled = false;
    test.textContent = '先測一下我的手機定位';
  });
  location.append(test, testResult);
  locationHelp.append(location);

  items.append(shortcuts, locationHelp, el('p', 'notice', '圓圈可用手指拖，放哪裡下次開就在哪裡。'));

  const close = el('button', 'small ghost', '收合');
  close.type = 'button';
  close.addEventListener('click', () => {
    ballOpen = false;
    panel.hidden = true;
    ball.setAttribute('aria-expanded', 'false');
  });
  items.append(close);
  panel.append(items);

  const ball = el('button', 'ball');
  ball.type = 'button';
  ball.setAttribute('aria-label', '選單：幫小孩打卡與使用說明，可拖曳位置');
  ball.setAttribute('aria-expanded', 'false');
  const mark = el('img');
  mark.src = '/assets/emblem.jpg';
  mark.alt = '';
  mark.draggable = false;
  ball.append(mark);

  const wrap = el('div', 'ball-wrap');
  wrap.append(panel, ball);

  const clampX = (x) => Math.min(Math.max(x, BALL_EDGE), window.innerWidth - BALL_SIZE - BALL_EDGE);
  const clampY = (y) => Math.min(Math.max(y, BALL_EDGE), window.innerHeight - BALL_SIZE - BALL_EDGE);

  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(BALL_KEY) ?? 'null');
  } catch {
    stored = null;
  }
  if (Number.isFinite(stored?.x) && Number.isFinite(stored?.y)) {
    wrap.style.left = `${clampX(stored.x)}px`;
    wrap.style.top = `${clampY(stored.y)}px`;
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
  }

  let drag = null;
  let dragged = false;

  // Window listeners live only for the length of one drag: the screen is
  // re-rendered every 30 seconds, and a permanently attached listener would
  // keep pointing at a ball that is no longer on the page.
  const startDrag = (event) => {
    const rect = wrap.getBoundingClientRect();
    drag = { id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    dragged = false;
    event.preventDefault();
    try {
      ball.setPointerCapture(event.pointerId);
    } catch {
      // Without capture the window listeners below still track the finger.
    }
    window.addEventListener('pointermove', moveDrag, { passive: false });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  };

  const moveDrag = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const rect = wrap.getBoundingClientRect();
    const x = clampX(event.clientX - drag.dx);
    const y = clampY(event.clientY - drag.dy);
    if (!dragged && Math.hypot(x - rect.left, y - rect.top) > 6) {
      dragged = true;
      ball.classList.add('dragging');
      ballOpen = false;
      panel.hidden = true;
      ball.setAttribute('aria-expanded', 'false');
    }
    if (!dragged) return;
    event.preventDefault();
    wrap.style.left = `${x}px`;
    wrap.style.top = `${y}px`;
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
  };

  const endDrag = (event) => {
    window.removeEventListener('pointermove', moveDrag);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    if (!drag || drag.id !== event.pointerId) return;
    drag = null;
    ball.classList.remove('dragging');
    if (!dragged) return;
    const rect = wrap.getBoundingClientRect();
    try {
      localStorage.setItem(BALL_KEY, JSON.stringify({ x: rect.left, y: rect.top }));
    } catch {
      // Remembering the spot is a convenience; the drag still works without it.
    }
  };

  ball.addEventListener('pointerdown', startDrag);

  ball.addEventListener('click', () => {
    if (dragged) {
      dragged = false;
      return;
    }
    ballOpen = !ballOpen;
    panel.hidden = !ballOpen;
    panel.classList.toggle('below', wrap.getBoundingClientRect().top < 280);
    ball.setAttribute('aria-expanded', String(ballOpen));
  });

  return wrap;
}

async function checkIn(button, mode) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  button.replaceChildren(el('span', 'spin'), document.createTextNode('定位中…'));
  let failure = null;
  try {
    const position = await getPosition();
    button.replaceChildren(document.createTextNode('打卡中…'));
    const body = { memberId: member.id, ...position };
    if (mode === 'children') {
      body.proxyIds = familyTargets().map((child) => child.id);
      body.includeSelf = false;
    }
    const result = await api('checkin', { body });
    for (const item of result.results) {
      if (item.already) continue;
      records.unshift({
        service_date: result.serviceDate,
        serviceKind: result.serviceKind,
        checked_in_at: item.checkedInAt,
        distance_m: result.distanceM,
        memberId: item.memberId,
        name: item.name,
      });
    }
    records.sort((a, b) => (a.service_date < b.service_date ? 1 : -1));
  } catch (error) {
    failure = messageFor(error.code);
  }
  busy = false;
  checkinError = failure ?? '';
  renderMain();
}

// 'here' = this phone is signed in, 'gone' = no usable membership on this
// phone, 'busy' = the data is there but we could not read it just now. Keeping
// those apart stops a dropped connection from wiping the stored member id and
// pushing the person back through registration.
async function loadMember() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    member = null;
    return 'gone';
  }
  try {
    const result = await api('member', { params: { memberId: stored } });
    const mine = await api('my-checkins', { params: { memberId: stored } });
    member = result.member;
    passSet = Boolean(result.passSet);
    children = result.children ?? [];
    guardianName = result.guardianName;
    records = mine.items;
    include = new Set(children.map((child) => child.id));
    return 'here';
  } catch (error) {
    member = null;
    passSet = false;
    if (['member_not_found', 'invalid_member', 'member_deactivated'].includes(error.code)) {
      localStorage.removeItem(STORAGE_KEY);
      return 'gone';
    }
    return 'busy';
  }
}

function renderBusy(message) {
  resetView();
  const box = card('暫時讀不到資料');
  box.append(el('p', 'error', message));
  const retry = el('button', 'ghost', '再試一次');
  retry.addEventListener('click', boot);
  box.append(retry);
  box.append(el('p', 'notice', '你的姓名沒有遺失，這一頁只是暫時連不上伺服器。'));
  root.append(box);
}

async function boot() {
  try {
    config = await api('config');
    loadedAt = Date.now();
    document.getElementById('church-name').textContent = config.churchName;
    document.title = `聚會打卡｜${config.churchName}`;
    const state = await loadMember();
    if (state === 'here') {
      if (member.pending) {
        renderAwaiting();
        return true;
      }
      await Promise.all([loadPrayers(), loadVotes(), loadCommunity(), loadPlanToday()]);
      renderMain();
      // 推播的詢問與狀態比對都放在畫面出來之後：它不能擋住打卡，失敗也只留在通知設定那一頁。
      void pushOnOpen(member, renderMain).catch(() => {});
      return true;
    }
    if (state === 'busy') renderBusy('讀不到打卡資料，可能是網路不通或伺服器忙碌。');
    else renderRegister();
    return state !== 'busy';
  } catch (error) {
    clearInterval(ticker);
    root.replaceChildren();
    const box = card('無法連線');
    box.append(el('p', 'error', messageFor(error.code)));
    const retry = el('button', 'ghost', '重新整理');
    retry.addEventListener('click', boot);
    box.append(retry);
    root.append(box);
    return false;
  }
}

// Pulling down is the only way to re-read the list inside a home-screen app.
pullToRefresh(async () => {
  if (!await boot()) throw new Error('reload failed');
});

// 「放到桌面」那一張的出現與消失就地換：整頁重畫會把人從看到的位置跳回最上面。
function syncInstallCard() {
  const box = root.querySelector('.install-card');
  if (installHidden()) {
    box?.remove();
  } else if (box) {
    box.replaceWith(installCard());
  } else if (section === 'home') {
    renderMain();
    requestAnimationFrame(() => {
      document.querySelector('.install-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return;
  }
  const links = root.querySelector('.foot-links');
  if (links) links.replaceWith(footerLinks());
}

// Chrome 那個「立即安裝」的事件來得早，要在畫面出來之前就掛好聽。
initInstall();
onInstallChange(syncInstallCard);

boot();

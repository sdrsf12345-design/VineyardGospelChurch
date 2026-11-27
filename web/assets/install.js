import { el } from './api.js';

// 「把它放到手機桌面」這一張。會友要的是從桌面圖標打開，不是每次從 Line 的視窗點連結進來。
// iPhone 的 Safari 不給網頁任何「安裝」按鈕（蘋果不開放），所以那一邊只能把步驟寫清楚；
// Android 的 Chrome 在條件齊了的時候會給一個可以按的視窗事件，這邊就變成一顆真的按鈕。
// 條件：同一個手機上開過兩次、或一次開超過 30 秒，Chrome 才願意給——所以卡片上也要留一條手動的路。

const DISMISS_KEY = 'vineyard.installDismissed';
const DONE_KEY = 'vineyard.installed';

let deferred = null;
let listeners = [];

function isStandalone() {
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if (window.navigator.standalone === true) return true;
  return document.referrer.startsWith('android-app://');
}

// 只分三種：蘋果、安卓、還有電腦。電腦上不顯示這一張——會友都是在手機上用。
function phoneKind() {
  const ua = navigator.userAgent;
  const touchIos = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (touchIos) return 'ios';
  if (/Android|HarmonyOS|HUAWEI|HONOR|MiuiBrowser|OPPOBrowser|VivoBrowser/i.test(ua)) return 'android';
  if (/Mobile/.test(ua) && navigator.maxTouchPoints > 0) return 'android';
  return 'desktop';
}

// Chrome 要有 Service Worker 才願意給「立即安裝」那一顆。sw.js 本身不攔任何 fetch、
// 不暫存檔案，原本只在要開推播時才註冊，這裡提早一點註冊，推播那邊的流程照樣走。
function earlyRegister() {
  if (!navigator.serviceWorker) return;
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}

function notify() {
  for (const fn of listeners) fn();
}

export function onInstallChange(fn) {
  listeners.push(fn);
}

export function installDismissed() {
  return localStorage.getItem(DISMISS_KEY) === '1';
}

export function installHidden() {
  return isStandalone() || localStorage.getItem(DONE_KEY) === '1' || installDismissed() || phoneKind() === 'desktop';
}

export function initInstall() {
  if (isStandalone()) {
    localStorage.setItem(DONE_KEY, '1');
    return;
  }
  if (phoneKind() === 'desktop') return;
  earlyRegister();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    localStorage.setItem(DONE_KEY, '1');
    deferred = null;
    notify();
  });
}

function step(text, index) {
  const row = el('div', 'install-step');
  row.append(el('span', 'install-no', String(index)), el('p', null, text));
  return row;
}

// Android 這一邊要看用的是哪一套瀏覽器：三星的瀏覽器選單在右下角、寫法也不同，
// Chrome 的三個點在新版也移到右下角。叫錯位置，會友按兩次找不到就放棄了。
function androidSteps() {
  if (/SamsungBrowser/i.test(navigator.userAgent)) {
    return [
      '這臺是三星瀏覽器：按右下角的「≡」（三條線）選單。',
      '選「新增至主螢幕」；找不到時看「加入主螢幕」。',
      '按「加入」，教會的圖標就會出現在桌面。',
      '這種多半沒有「立即安裝」那顆；要那顆請改用 Chrome 開同一網址。',
    ];
  }
  return [
    '按「⋮」（三個點）選單：新版 Chrome 在右下角，舊版在右上角。',
    '選「添加到主螢幕」，或「安裝應用程式」。',
    '按「添加」，教會的圖標就會出現在桌面。',
    '從 Line 開的沒有這個選單：先按「⋯」→「在瀏覽器打開」，再走上面三步。',
  ];
}

function stepsFor(kind) {
  if (kind === 'ios') {
    return [
      '用 iPhone 的 Safari 打開網址；Line 進來的先按「⋯」→「在 Safari 中打開」。',
      '按畫面下方的「分享」（方塊加向上箭頭）。',
      '往上滑，選「添加到主畫面」，再按「添加」。',
      '以後從桌面圖標打開，就不會再看到網址列。',
    ];
  }
  return androidSteps();
}

function installCardBody() {
  const kind = phoneKind();
  const box = el('section', 'card install-card');
  box.append(el('h2', null, '把它放到手機桌面'));
  box.append(el('p', 'install-lede', '以後從桌面圖標打開，不用每次從 Line 點連結，也沒有網址列。'));

  if (kind === 'android' && deferred) {
    const now = el('button', 'install-now');
    now.type = 'button';
    now.append('立即安裝');
    now.addEventListener('click', async () => {
      now.disabled = true;
      now.textContent = '處理中…';
      try {
        deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice?.outcome === 'accepted') {
          localStorage.setItem(DONE_KEY, '1');
          deferred = null;
        } else {
          now.disabled = false;
          now.textContent = '立即安裝';
        }
      } catch {
        now.disabled = false;
        now.textContent = '立即安裝';
      }
      notify();
    });
    box.append(now);
    box.append(el('p', 'install-note', '按了以後往上滑，桌面就會多了「葡萄園教會」那個圖標。'));
    return box;
  }

  const list = el('div', 'install-steps');
  stepsFor(kind).forEach((text, i) => list.append(step(text, i + 1)));
  box.append(list);
  if (kind === 'android') {
    const why = /SamsungBrowser/i.test(navigator.userAgent)
      ? '三星瀏覽器多半不會跳出「立即安裝」；照上面四步按就好。'
      : '這一臺還沒給「立即安裝」那顆；照上面四步按，效果一樣。';
    box.append(el('p', 'install-note', why));
  } else {
    box.append(el('p', 'install-note', '蘋果那邊網頁不能直接幫你裝；照上面四步按一次就好。'));
  }

  const row = el('div', 'install-row');
  const done = el('button', 'install-quiet', '已經放在桌面了');
  done.type = 'button';
  done.addEventListener('click', () => {
    localStorage.setItem(DONE_KEY, '1');
    notify();
  });
  const later = el('button', 'install-quiet', '以後再說');
  later.type = 'button';
  later.addEventListener('click', () => {
    localStorage.setItem(DISMISS_KEY, '1');
    notify();
  });
  row.append(done, later);
  box.append(row);
  return box;
}

export function installCard() {
  if (installHidden()) return null;
  return installCardBody();
}

// 收起來之後，頁尾留一個小小的入口，免得會友想裝卻找不到地方。
export function installLink() {
  const link = el('a', 'link', '怎麼把它放到桌面？');
  link.href = '#';
  link.addEventListener('click', (event) => {
    event.preventDefault();
    localStorage.removeItem(DISMISS_KEY);
    notify();
  });
  return link;
}

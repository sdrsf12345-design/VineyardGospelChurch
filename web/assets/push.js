// 推播通知：一次詢問、授權記錄、以及之後自己開關的入口。
//
// 三個觀念分開處理，不混成一個布林：
//   1. 問過了沒有 —— 記在「這一台裝置」的本機資料裡，所以換手機還會再問一次，
//      因為新手機的權限與訂閱是另一回事（使用者的要求）。
//   2. 手機準不準 —— 一律當場問瀏覽器（Notification.permission），不相信存過的值。
//   3. 收不收得到 —— 要真的有 endpoint，而且那個 endpoint 真的寫進教會的資料庫，
//      才算「已訂閱」。任何一環沒成功，記錄就不會標成完成。
import { api, el } from './api.js';

const ASKED_KEY = 'vineyard.push.asked';
const DEVICE_KEY = 'vineyard.push.device';
const ENDPOINT_KEY = 'vineyard.push.endpoint';
const KEY_KEY = 'vineyard.push.key';
const SW_PATH = '/sw.js';
const DEVICE_PATTERN = /^[A-Za-z0-9_-]{16,80}$/;

let member = null;
let notify = () => {};
let snapshot = { supported: true, permission: 'default', subscribed: false, asked: false, busy: false, note: '' };
let fallbackDeviceKey = null;
// 本機讀不到 localStorage 時（無痕模式），至少同一輪連線內不會重複問。
let askedThisSession = false;

const store = {
  get(key) {
    try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch { /* 留空的就只用記憶體那一份 */ }
  },
};

function deviceKey() {
  const saved = store.get(DEVICE_KEY);
  if (DEVICE_PATTERN.test(saved)) return saved;
  if (!fallbackDeviceKey) fallbackDeviceKey = crypto.randomUUID();
  store.set(DEVICE_KEY, fallbackDeviceKey);
  return fallbackDeviceKey;
}

const askedAlready = () => store.get(ASKED_KEY) === '1' || askedThisSession;
const markAsked = () => { askedThisSession = true; store.set(ASKED_KEY, '1'); };

// 這一台的「事實」：權限跟訂閱都當場讀，讀不到就當作沒有。
async function deviceTruth() {
  const state = { supported: false, permission: 'unsupported', endpoint: '', error: '' };
  if (typeof Notification === 'undefined' || typeof PushManager === 'undefined' || !navigator.serviceWorker) {
    return state;
  }
  state.supported = true;
  state.permission = Notification.permission;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) {
      const subscription = await registration.pushManager.getSubscription();
      state.endpoint = subscription?.endpoint ?? '';
    }
  } catch (error) {
    // Safari 在沒有加到主畫面時會在這裡丟 NotSupportedError：那是裝置的狀態，
    // 不是錯誤到要打斷使用者的地步，所以只記下來給通知設定那一頁說明。
    state.error = typeof error?.name === 'string' ? error.name : 'error';
    state.endpoint = '';
  }
  if (state.permission !== 'granted') state.endpoint = '';
  return state;
}

function applicationServerKey(base64url) {
  const padded = String(base64url).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

// 訂閱是拿「建立當時」的公開金鑰綁在推播服務那邊的，金鑰換過之後再沿用舊位址，每一次
// 投遞都會被擋掉。所以金鑰跟記錄裡的不一致就退掉舊的、用現在這組重建，會友不必自己關再開。
async function ensureSubscription(publicKey, registration) {
  const owner = registration ?? await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
  let subscription = await owner.pushManager.getSubscription();
  if (subscription && store.get(KEY_KEY) !== publicKey) {
    try {
      await subscription.unsubscribe();
    } catch { /* 退不掉也照樣重建 */ }
    subscription = null;
  }
  if (!subscription) {
    subscription = await owner.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey(publicKey),
    });
    store.set(KEY_KEY, publicKey);
  }
  return subscription?.endpoint ?? '';
}

// 把這一台的真實狀況送進教會的記錄；回傳的是伺服器寫完之後的狀態，不是瀏覽器自己講的。
async function sync() {
  const truth = await deviceTruth();
  const known = store.get(ENDPOINT_KEY);
  const result = await api('push/sync', {
    body: {
      memberId: member.id,
      deviceKey: deviceKey(),
      permission: truth.supported ? truth.permission : 'default',
      endpoint: truth.endpoint || null,
    },
  });
  if (truth.endpoint !== known) store.set(ENDPOINT_KEY, truth.endpoint);
  snapshot = { ...snapshot, supported: truth.supported, permission: truth.permission, record: result.record, subscribed: Boolean(result.record?.subscribed) };
  return result.record;
}

async function readServer() {
  const result = await api('push/state', { body: { memberId: member.id, deviceKey: deviceKey() } });
  snapshot = { ...snapshot, record: result.record, key: result.applicationServerKey, subscribed: Boolean(result.record?.subscribed) };
  return result;
}

// 開推播：先叫出瀏覽器自己的許可流程，再建立訂閱，最後才請伺服器記錄。
// 任何一步失敗都在這裡講清楚，不會把「按了同意」當成「已經會收到」。
async function enablePush() {
  if (!snapshot.supported) return { ok: false, reason: 'unsupported' };
  if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };
  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
      // Safari 舊版的 requestPermission 用 callback，await 拿到的是 undefined，
      // 那種情況改讀瀏覽器現在的實際權限，不要把 undefined 當成拒絕或同意。
      if (typeof permission !== 'string') permission = Notification.permission;
    } catch {
      return { ok: false, reason: 'blocked' };
    }
  }
  if (permission !== 'granted') return { ok: false, reason: 'denied', permission };
  let registration = null;
  try {
    registration = await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
  } catch {
    return { ok: false, reason: 'service_worker', permission };
  }
  let endpoint = '';
  try {
    await readServer();
    if (!snapshot.key) return { ok: false, reason: 'subscribe', permission };
    endpoint = await ensureSubscription(snapshot.key, registration);
  } catch (error) {
    return { ok: false, reason: error?.name === 'NotSupportedError' ? 'unsupported' : 'subscribe', permission };
  }
  if (!endpoint) return { ok: false, reason: 'subscribe', permission };
  store.set(ENDPOINT_KEY, endpoint);
  let record = null;
  try {
    const result = await api('push/sync', {
      body: { memberId: member.id, deviceKey: deviceKey(), permission, endpoint },
    });
    record = result.record;
  } catch (error) {
    // 存不進去就不算完成：手機這邊訂閱還在，下一次打開 App 會自動補送一次。
    return { ok: false, reason: error?.code ? `save:${error.code}` : 'save', permission };
  }
  snapshot = { ...snapshot, permission, subscribed: Boolean(record?.subscribed), record };
  return { ok: Boolean(record?.subscribed), reason: record?.subscribed ? '' : 'save', permission, record };
}

async function disablePush() {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (subscription) await subscription.unsubscribe();
  } catch { /* 關不掉手機那一邊也要讓記錄先停掉 */ }
  store.set(ENDPOINT_KEY, '');
  try {
    const result = await api('push/sync', {
      body: { memberId: member.id, deviceKey: deviceKey(), permission: Notification.permission, endpoint: null },
    });
    snapshot = { ...snapshot, subscribed: false, record: result.record };
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error?.code ?? 'save' };
  }
}

// 打開 App 時做的事。問過沒問過、準不準、收不收得到，三件事各查各的。
export async function pushOnOpen(who, onChange) {
  member = who;
  notify = typeof onChange === 'function' ? onChange : notify;
  const truth = await deviceTruth();
  snapshot = { ...snapshot, supported: truth.supported, permission: truth.permission };
  if (!truth.supported) return;
  if (!askedAlready()) {
    markAsked();
    // 手機已經把通知擋了就不彈這個視窗：彈了也只能叫使用者再拒絕一次。
    // 狀態照實記錄，之後要在「通知設定」自己打開隨時都可以。
    if (truth.permission === 'denied') {
      await sync().catch(() => {});
      return;
    }
    askSheet(truth);
    return;
  }
  // 問過了：不再彈視窗，只把這一台的真實狀況跟教會的記錄對一次，不同步就補寫。
  try {
    const state = await readServer();
    // 金鑰換過了（有人重設，或伺服器自己修正過兩半的配對）：這一台的舊位址是拿舊金鑰
    // 綁的，推播服務會一直拒收，趁這一次打開把它重建，不用會友自己關了再開。
    if (truth.permission === 'granted' && truth.endpoint && state.applicationServerKey
      && store.get(KEY_KEY) !== state.applicationServerKey) {
      try {
        truth.endpoint = await ensureSubscription(state.applicationServerKey) || truth.endpoint;
      } catch { /* 這一次重建不成，記錄照舊對，下一次打開再試 */ }
    }
    const stored = state.record;
    const changed = !stored
      || stored.permission !== truth.permission
      || Boolean(stored.subscribed) !== Boolean(truth.endpoint)
      || truth.endpoint !== store.get(ENDPOINT_KEY);
    if (changed) await sync();
  } catch {
    // 讀不到記錄就當這一次沒對到；下一次打開 App 再試，不擋住打卡。
  }
}

const PERMISSION_LABELS = {
  granted: '已允許',
  default: '還沒決定',
  denied: '已拒絕',
  unsupported: '這台裝置收不到推播',
};

function resultText(outcome) {
  if (outcome.ok) return '好了。教會發公告或同工按「推播這則」時，手機會出現通知。';
  if (outcome.reason === 'denied') return '手機沒允許通知，先不開推播；打卡不受影響。要開請到「通知設定」。';
  if (outcome.reason === 'blocked') return '瀏覽器擋了許可視窗。請重新整理再試，或從網址列設定允許通知。';
  if (outcome.reason === 'service_worker') return '推播服務裝不上，先當做沒開。重開 App 再試，或用瀏覽器打開教會網址。';
  if (outcome.reason === 'subscribe') return '已允許，但手機沒給推播位址，記錄還不算完成。請再試一次。';
  if (outcome.reason === 'unsupported') return '這瀏覽器不收網頁推播。Android 用 Chrome；iPhone 用 Safari 並把 App 加到主畫面。';
  if (String(outcome.reason).startsWith('save')) return '訂閱沒存進教會記錄，先當做沒開；再試一次，不會影響打卡。';
  return '這一次沒開成功，先當做沒開；打卡不受影響。';
}

function askSheet(truth) {
  const backdrop = el('div', 'push-sheet');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '要不要接收教會的通知');
  const box = el('section', 'push-sheet-card');

  const close = () => {
    backdrop.remove();
    notify();
  };

  const say = (message, again) => {
    box.replaceChildren(el('h2', null, again ? '還沒有開好' : '通知已開啟'), el('p', null, message));
    const done = el('button', null, '知道了');
    done.type = 'button';
    done.addEventListener('click', close);
    box.append(done);
  };

  box.append(el('h2', null, '要收到教會的通知嗎？'));
  box.append(el('p', null, '開啟之後，不用打開 App 也能收到教會公告與聚會的提醒。'));

  const yes = el('button', null, '同意接收');
  const no = el('button', 'ghost', '暫不同意');
  yes.type = 'button';
  no.type = 'button';

  const busy = (on) => {
    yes.disabled = on;
    no.disabled = on;
    snapshot.busy = on;
  };

  yes.addEventListener('click', async () => {
    busy(true);
    let outcome;
    try {
      outcome = await enablePush();
    } catch (error) {
      outcome = { ok: false, reason: error?.code ?? 'save' };
    }
    busy(false);
    say(resultText(outcome), !outcome.ok);
  });

  no.addEventListener('click', async () => {
    busy(true);
    try {
      await api('push/sync', {
        body: { memberId: member.id, deviceKey: deviceKey(), permission: truth.permission, endpoint: null },
      });
      snapshot = { ...snapshot, permission: truth.permission, subscribed: false };
    } catch {
      // 記錄寫不進去的話，這一台的「問過了」還是算；下一次打開 App 只會補對狀態，不會再問。
    }
    close();
  });

  box.append(yes, no);
  box.append(el('p', 'notice', '按「同意接收」後，手機才會跳出瀏覽器許可視窗，那邊也要選允許。'));
  box.append(el('p', 'notice', '這一題只問一次。之後開或關，都在 App「通知」頁的「通知設定」。'));
  backdrop.append(box);
  document.body.append(backdrop);
}

// 「通知設定」那一張卡：讓當時選了暫不同意的人，之後自己開回來。
export function pushSettingsCard() {
  const box = el('section', 'card');
  const heading = el('h2', null, '通知設定');
  heading.append(el('span', 'en', 'PUSH'));
  box.append(heading);
  const state = el('p', `status ${snapshot.subscribed ? 'open' : snapshot.permission === 'denied' ? 'shut' : 'wait'}`);
  state.textContent = snapshot.subscribed
    ? '現在會收到推播：這台裝置已允許，教會記錄裡也有推播位址。'
    : `瀏覽器那邊：${PERMISSION_LABELS[snapshot.permission] ?? snapshot.permission}；教會記錄：${snapshot.record ? (snapshot.record.subscribed ? '已訂閱' : snapshot.record.permission === 'denied' ? '已記錄為不收' : '尚未完成訂閱') : '還沒有這一台的記錄'}。`;
  box.append(state);

  if (snapshot.permission === 'denied') {
    box.append(el('p', 'notice', '手機已擋通知，這裡不再跳詢問。請到瀏覽器設定裡允許，再按「重新檢查」。'));
  } else if (!snapshot.supported) {
    box.append(el('p', 'notice', '這瀏覽器不收網頁推播。iPhone 先把 App 加到主畫面，再從那個圖示打開；Android 用 Chrome。'));
  } else if (snapshot.permission === 'default') {
    box.append(el('p', 'notice', '這台還沒決定。按「同意接收」後，手機才會跳出瀏覽器許可視窗。'));
  }

  const actions = el('div', 'push-actions');
  if (!snapshot.subscribed) {
    const open = el('button', snapshot.permission === 'denied' || !snapshot.supported ? 'ghost' : null, '同意接收');
    open.type = 'button';
    open.disabled = snapshot.permission === 'denied' || !snapshot.supported;
    open.addEventListener('click', async () => {
      open.disabled = true;
      const outcome = await enablePush().catch((error) => ({ ok: false, reason: error?.code ?? 'save' }));
      notify();
      if (!outcome.ok) flash(resultText(outcome));
    });
    actions.append(open);
  } else {
    const shut = el('button', 'ghost', '關閉推播');
    shut.type = 'button';
    shut.addEventListener('click', async () => {
      shut.disabled = true;
      const out = await disablePush();
      notify();
      if (!out.ok) flash('暫時無法更新這一台的記錄，請再試一次。');
    });
    actions.append(shut);
  }
  const again = el('button', 'small ghost', '重新檢查');
  again.type = 'button';
  again.addEventListener('click', async () => {
    again.disabled = true;
    try {
      await sync();
    } catch { /* 保持畫面上的舊狀態 */ }
    notify();
  });
  actions.append(again);
  box.append(actions);
  box.append(el('p', 'notice', '推播只發教會公告與活動消息，不含個人資料；完整內容要打開 App 才看得到。'));
  return box;
}

let toast = null;
let toastTimer = null;

function flash(message) {
  if (!toast) {
    toast = el('div', 'push-toast');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 6000);
}

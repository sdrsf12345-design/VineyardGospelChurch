import { api, el, MESSAGES, messageFor } from './api.js';

const EMBLEM = '/assets/emblem.jpg';
const RECENT_KEY = 'vineyard.bible.recent';
const MARK_KEY = 'vineyard.bible.bookmarks';
const READ_KEY = 'vineyard.bible.read';
const RATE_KEY = 'vineyard.bible.rate';
const RECENT_LIMIT = 24;
const RESULT_LIMIT = 200;

// Line icons instead of emoji: this screen is a dark app surface and the colour
// of an emoji cannot follow the text colour, so a bookmark could not turn gold
// when a verse is already saved.
const ICONS = {
  book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  history: '<path d="M3 12a9 9 0 1 0 4-8.2"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  voice: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a10 10 0 0 1 0 13"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plan: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/><path d="m8.5 15.5 2.2 2.2 4.3-4.4"/>',
};

function icon(name, extra) {
  const mark = el('span', `bic${extra ? ` ${extra}` : ''}`);
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;
  return mark;
}

function touch(className, content) {
  const node = el('button', className);
  node.type = 'button';
  if (content !== undefined) node.textContent = content;
  return node;
}

const ALIASES = {
  創: 'GEN', 創世: 'GEN', 創世記: 'GEN',
  出: 'EXO', 出埃及: 'EXO', 出埃及記: 'EXO',
  利: 'LEV', 利未: 'LEV', 利未記: 'LEV',
  民: 'NUM', 民數: 'NUM', 民數記: 'NUM',
  申: 'DEU', 申命: 'DEU', 申命記: 'DEU',
  書: 'JOS', 約書亞: 'JOS', 約書亞記: 'JOS',
  士: 'JDG', 士師: 'JDG', 士師記: 'JDG',
  得: 'RUT', 路得: 'RUT', 路得記: 'RUT',
  撒上: '1SA', 撒母耳上: '1SA', 撒母耳記上: '1SA',
  撒下: '2SA', 撒母耳下: '2SA', 撒母耳記下: '2SA',
  王上: '1KI', 列王紀上: '1KI', 王下: '2KI', 列王紀下: '2KI',
  代上: '1CH', 歷代志上: '1CH', 代下: '2CH', 歷代志下: '2CH',
  拉: 'EZR', 以斯拉: 'EZR', 以斯拉記: 'EZR',
  尼: 'NEH', 尼希米: 'NEH', 尼希米記: 'NEH',
  斯: 'EST', 以斯帖: 'EST', 以斯帖記: 'EST',
  伯: 'JOB', 約伯: 'JOB', 約伯記: 'JOB',
  詩: 'PSA', 詩篇: 'PSA',
  箴: 'PRO', 箴言: 'PRO',
  傳: 'ECC', 傳道書: 'ECC',
  歌: 'SNG', 雅歌: 'SNG',
  賽: 'ISA', 以賽亞: 'ISA', 以賽亞書: 'ISA',
  耶: 'JER', 耶利米: 'JER', 耶利米書: 'JER',
  哀: 'LAM', 哀歌: 'LAM', 耶利米哀歌: 'LAM',
  結: 'EZK', 以西結: 'EZK', 以西結書: 'EZK',
  但: 'DAN', 但以理: 'DAN', 但以理書: 'DAN',
  何: 'HOS', 何西阿: 'HOS', 何西阿書: 'HOS',
  珥: 'JOL', 約珥: 'JOL', 約珥書: 'JOL',
  摩: 'AMO', 阿摩司: 'AMO', 阿摩司書: 'AMO',
  俄: 'OBA', 俄巴底亞: 'OBA', 俄巴底亞書: 'OBA',
  拿: 'JON', 約拿: 'JON', 約拿書: 'JON',
  彌: 'MIC', 彌迦: 'MIC', 彌迦書: 'MIC',
  鴻: 'NAM', 那鴻: 'NAM', 那鴻書: 'NAM',
  哈: 'HAB', 哈巴谷: 'HAB', 哈巴谷書: 'HAB',
  番: 'ZEP', 西番雅: 'ZEP', 西番雅書: 'ZEP',
  該: 'HAG', 哈該: 'HAG', 哈該書: 'HAG',
  亞: 'ZEC', 撒迦利亞: 'ZEC', 撒迦利亞書: 'ZEC',
  瑪: 'MAL', 瑪拉基: 'MAL', 瑪拉基書: 'MAL',
  太: 'MAT', 馬太: 'MAT', 馬太福音: 'MAT',
  可: 'MRK', 馬可: 'MRK', 馬可福音: 'MRK',
  路: 'LUK', 路加: 'LUK', 路加福音: 'LUK',
  約: 'JHN', 約翰: 'JHN', 約翰福音: 'JHN',
  徒: 'ACT', 使徒行傳: 'ACT',
  羅: 'ROM', 羅馬: 'ROM', 羅馬書: 'ROM',
  林前: '1CO', 哥林多前: '1CO', 哥林多前書: '1CO',
  林後: '2CO', 哥林多後: '2CO', 哥林多後書: '2CO',
  加: 'GAL', 加拉太: 'GAL', 加拉太書: 'GAL',
  弗: 'EPH', 以弗所: 'EPH', 以弗所書: 'EPH',
  腓: 'PHP', 腓立比: 'PHP', 腓立比書: 'PHP', 腓利比: 'PHP', 腓利比書: 'PHP',
  西: 'COL', 歌羅西: 'COL', 歌羅西書: 'COL',
  帖前: '1TH', 帖撒羅尼迦前: '1TH', 帖撒羅尼迦前書: '1TH',
  帖後: '2TH', 帖撒羅尼迦後: '2TH', 帖撒羅尼迦後書: '2TH',
  提前: '1TI', 提摩太前: '1TI', 提摩太前書: '1TI',
  提後: '2TI', 提摩太後: '2TI', 提摩太後書: '2TI',
  多: 'TIT', 提多: 'TIT', 提多書: 'TIT',
  門: 'PHM', 腓利門: 'PHM', 腓利門書: 'PHM',
  來: 'HEB', 希伯來: 'HEB', 希伯來書: 'HEB',
  雅: 'JAS', 雅各: 'JAS', 雅各書: 'JAS',
  彼前: '1PE', 彼得前: '1PE', 彼得前書: '1PE',
  彼後: '2PE', 彼得後: '2PE', 彼得後書: '2PE',
  約壹: '1JN', 約翰壹: '1JN', 約翰壹書: '1JN', 約翰一書: '1JN',
  約貳: '2JN', 約翰貳: '2JN', 約翰貳書: '2JN', 約翰二書: '2JN',
  約參: '3JN', 約翰參: '3JN', 約翰參書: '3JN', 約翰三書: '3JN',
  猶: 'JUD', 猶大: 'JUD', 猶大書: 'JUD',
  啟: 'REV', 啟示: 'REV', 啟示錄: 'REV',
};

const ALIAS_KEYS = Object.keys(ALIASES).sort((a, b) => b.length - a.length);

// 「詩篇」「Psalms」「PSA」「詩」 should all find the same card, so every short
// name a person may type is folded into one searchable string per book.
const ALIAS_TEXT = new Map();
for (const [alias, id] of Object.entries(ALIASES)) {
  ALIAS_TEXT.set(id, `${ALIAS_TEXT.get(id) ?? ''} ${alias}`);
}

function readStore(key, fallback) {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    return stored ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked in a private window; the text itself still reads.
  }
}

let indexOwner = null;
let indexPromise = null;
const bookCache = new Map();

// The text is no longer a folder of public files. Every page of Scripture comes
// back from the Function, which checks this device's member id against the
// church's list before it opens the private shelf.
function loadIndex(memberId) {
  if (indexOwner !== memberId) {
    indexOwner = memberId;
    bookCache.clear();
    indexPromise = null;
  }
  if (!indexPromise) {
    indexPromise = api('bible-index', { params: { memberId } })
      .then((payload) => payload.index, (error) => {
        indexPromise = null;
        throw error;
      });
  }
  return indexPromise;
}

async function loadBook(id, memberId) {
  if (bookCache.has(id)) return bookCache.get(id);
  const payload = await api('bible-book', { params: { memberId, id } });
  bookCache.set(id, payload.book);
  return payload.book;
}

// A device keeps its own bookmarks, history and progress: the church asks for no
// password and stores no phone data, so nothing here is uploaded anywhere.
// The reading plan is the opposite — its whole point is that the church's server
// decides what is finished, so nothing about a plan is cached on the device
// longer than one screen: 離開這一頁就重新抓 (plan/planPick/planDate reset).
function makeState(onExit, memberId, startView) {
  const rate = Number(readStore(RATE_KEY, 1));
  return {
    view: startView === 'plan' ? 'plan' : 'browse',
    step: 'books',
    testament: 'all',
    category: 'all',
    filter: '',
    bookId: null,
    chapter: null,
    focus: null,
    // 只用在「剛剛點進來的這一節」：讀完就清掉，所以後面重畫同一章不會把頁面拉回去。
    jump: null,
    index: null,
    loadedBook: null,
    recent: readStore(RECENT_KEY, []),
    marks: readStore(MARK_KEY, []),
    read: readStore(READ_KEY, {}),
    rate: Number.isFinite(rate) && rate >= 0.5 && rate <= 1.8 ? rate : 1,
    query: '',
    scope: 'all',
    memberId: memberId ?? null,
    onExit: onExit ?? (() => {}),
    plan: null,
    planPick: null,
    planDate: null,
    planError: null,
    planTrack: null,
  };
}

const findBook = (state, id) => state.index.books.find((item) => item.id === id) ?? null;
const chapterKey = (id, chapter) => `${id} ${chapter}`;
const verseKey = (id, chapter, verse) => `${id} ${chapter}:${verse}`;
const isRead = (state, id, chapter) => Boolean(state.read[chapterKey(id, chapter)]);
const testamentLabel = (meta) => (meta.testament === 'old' ? '舊約' : '新約');

// The highlighted verse is repainted in place — re-rendering the whole chapter
// every few seconds would fight the reader while the voice is still going.
const voice = {
  queue: [],
  at: 0,
  on: false,
  current: null,
  rows: new Map(),
};

function repaint() {
  if (voice.current && voice.current !== repaint.shown) {
    repaint.shown = voice.current;
    voice.rows.get(voice.current)?.scrollIntoView({ block: 'nearest' });
  }
  if (!voice.current) repaint.shown = null;
  for (const [key, node] of voice.rows) node.classList.toggle('speaking', key === voice.current);
}

export function stopVoice() {
  voice.queue = [];
  voice.at = 0;
  voice.on = false;
  voice.current = null;
  repaint.shown = null;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function zhVoice() {
  if (!window.speechSynthesis) return null;
  const list = window.speechSynthesis.getVoices();
  return list.find((item) => /^zh[-_](TW|HK|MO)/i.test(item.lang))
    ?? list.find((item) => /^zh/i.test(item.lang))
    ?? null;
}

function speakChapter(state) {
  const item = voice.queue[voice.at];
  if (!item) {
    voice.on = false;
    voice.current = null;
    repaint();
    return;
  }
  voice.current = item.key;
  repaint();
  const utter = new SpeechSynthesisUtterance(item.text);
  const chosen = zhVoice();
  if (chosen) utter.voice = chosen;
  utter.lang = chosen?.lang ?? 'zh-TW';
  utter.rate = state.rate;
  utter.onend = () => {
    markVersePlayed(state, item);
    voice.at += 1;
    if (voice.on) speakChapter(state);
  };
  utter.onerror = () => {
    voice.on = false;
    voice.current = null;
    repaint();
  };
  window.speechSynthesis.speak(utter);
}

function startReading(state, list, startAt) {
  if (!window.speechSynthesis) {
    toast('這個瀏覽器沒有語音朗讀功能，換 Chrome 或 Safari 再試。');
    return false;
  }
  stopVoice();
  voice.queue = list;
  voice.at = startAt;
  voice.on = true;
  syncPlanTrack(state, list);
  speakChapter(state);
  return true;
}

// Every queued item carries the address it is really at, because the reading
// plan needs to report "verse N finished" and a bare {key, text} could not say
// which book that key belonged to.
function queueOf(book, chapter, verses, from = 1) {
  return verses.slice(from - 1).map((text, position) => ({
    key: verseKey(book.id, chapter, position + from),
    text,
    book: book.id,
    chapter,
    verse: position + from,
  }));
}

// ------------------------------------------------------------------ 讀經計畫回報
// 這一節是整段設計裡最要緊的地方：會友把手機交給同工、或自己按了什麼，都不算讀完。
// 只有內建語音「真的把這一節播完」（utter.onend）才會走到 markVersePlayed，
// 而且一次只往前進一節 —— 伺服器那邊 plan_listen 只接受 at+1，跳節會被退回
// （plan_listen_jump）。單獨點某一節朗讀時 live 會是 false，所以那種點法不會被
// 當成「這一節之前的都播完了」。這仍然不能證明有沒有人專心聽，只能證明播放器播過；
// 這一條已在使用者要求裡說明過，界面上也照實寫。
const PLAN_HARD_STOP = new Set([
  'plan_item_mismatch', 'plan_listen_jump', 'plan_paused', 'plan_ended',
  'plan_not_enrolled', 'plan_not_found', 'plan_day_future', 'plan_date_out_of_range',
  'member_not_found', 'member_required', 'invalid_content',
  'invalid_date', 'bible_unavailable', 'admin_unauthorized',
]);

// live 的判斷：從第 1 節順著播，或正好接在伺服器已經記下的那一節後面，才回報。
function syncPlanTrack(state, list) {
  const t = state.planTrack;
  if (!t || t.broken || t.ended) return;
  const first = list[0];
  if (!first || first.book !== t.book || first.chapter !== t.chapter) {
    t.live = false;
    return;
  }
  t.live = first.verse === 1 || first.verse === t.acked + 1;
  paintTrack(state);
}

function markVersePlayed(state, item) {
  const t = state.planTrack;
  if (!t || !t.live || t.broken || t.ended) return;
  if (item.book !== t.book || item.chapter !== t.chapter) return;
  t.played = Math.max(t.played, item.verse);
  flushTrack(state);
}

// 送出去的不是「我播到哪裡」的總帳，而是「伺服器那筆紀錄的下一節」。
// 網路斷一下也不會少記或多記：失敗就等一下重送同一節。
function flushTrack(state) {
  const t = state.planTrack;
  if (!t || t.broken || t.busy || t.ended) return;
  if (t.played > t.acked) {
    if (!t.live) return;
  } else {
    // 沒有新的節要報。唯一還會再送一次的情況：最後一節已經播完，但伺服器的時鐘
    // 還差幾秒（它要求的是「照正常語速讀完這麼多字」）。時間到了就把同一節再送一次，
    // 請伺服器重新算 ended —— 完成與否仍然是它算的，不是這裡宣告的。
    if (!(t.acked >= t.verses && t.dueAt > 0)) {
      paintTrack(state);
      return;
    }
    if (Date.now() < t.dueAt) {
      clearTimeout(t.timer);
      t.timer = setTimeout(() => flushTrack(state), Math.min(20000, t.dueAt - Date.now()));
      return;
    }
  }
  const verse = t.played > t.acked ? t.acked + 1 : t.acked;
  t.busy = true;
  paintTrack(state);
  api('plan-listen', {
    body: {
      memberId: state.memberId, planId: t.planId, date: t.date,
      book: t.book, chapter: t.chapter, verse, rate: state.rate,
    },
  }).then((payload) => {
    const rec = payload.record ?? {};
    t.busy = false;
    t.acked = Math.max(t.acked, Number(rec.at ?? 0));
    if (Number(rec.verses) > 0) t.verses = Number(rec.verses);
    t.ended = Boolean(rec.ended);
    t.remainingMs = Math.max(0, Number(rec.remainingMs ?? 0));
    t.dueAt = !t.ended && t.acked >= t.verses && t.remainingMs > 0 ? Date.now() + t.remainingMs : 0;
    paintTrack(state);
    if (t.ended) planChapterFinished(state, payload.day);
    else if (t.played > t.acked || t.dueAt) flushTrack(state);
  }, (error) => {
    t.busy = false;
    if (PLAN_HARD_STOP.has(error.code)) {
      t.broken = true;
      t.live = false;
      t.stopNote = messageFor(error.code);
      paintTrack(state);
      toast(t.stopNote);
      return;
    }
    clearTimeout(t.timer);
    t.timer = setTimeout(() => flushTrack(state), 5000);
  });
}

// 這一章在伺服器正式播完了：清掉計畫那一頁的快取，回去時重抓。
// 同一次回報裡伺服器已經順手看過這一天湊齊沒有，所以 day.done 是真的已經記好完成。
function planChapterFinished(state, day) {
  state.plan = null;
  if (day?.done) {
    toast(day.already
      ? '這一章播完了；這一天先前已記完成，原本時間不會被覆寫。'
      : '今天各章都播到最後一節，教會已自動記完成，不用按按鈕。');
    return;
  }
  toast('這一章教會記下了；剩下各章也播完後，這一天會自動變成完成。');
}

function humanMs(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  const m = Math.floor(total / 60);
  return m ? `${m} 分 ${total % 60} 秒` : `${total} 秒`;
}

function trackNote(t) {
  if (t.broken) return t.stopNote ?? '這一章已經停止回報播放進度。';
  if (t.ended) return `這一章 ${t.verses} 節都播完了，教會已記錄完成。`;
  if (t.busy) return '正在把剛播完的那一節記到教會那邊…';
  if (t.acked >= t.verses) {
    return `最後一節播完了，照正常語速還差約 ${humanMs(t.remainingMs)}；時間到會自動記完成。`;
  }
  if (!t.live) return '還沒開始記錄：請從第 1 節或上次那節順著播，跳著點不計。';
  if (t.acked > 0) return `已記到第 ${t.acked}／${t.verses} 節；中途關掉會從這節接續，不會重頭。`;
  return `這一章共 ${t.verses} 節，從第 1 節順著播就會一節一節記下。`;
}

// 只有這一章的條狀列在畫面上時才更新；換頁或重抓後由 planStrip 自己用同樣的文字畫出來。
function paintTrack(state) {
  const t = state.planTrack;
  if (!t) return;
  for (const node of document.querySelectorAll('.b-plan-live')) {
    node.textContent = trackNote(t);
    node.className = `b-plan-live${t.ended ? ' done' : ''}${t.broken ? ' off' : ''}`;
  }
}

function openPlanRead(state, host, entry, row) {
  const previous = state.planTrack;
  if (previous?.timer) clearTimeout(previous.timer);
  const waiting = !row.ended && row.at >= row.verses && row.remainingMs > 0;
  state.planTrack = {
    planId: entry.plan.id,
    planName: entry.plan.name,
    date: entry.day.date,
    book: row.book,
    chapter: row.chapter,
    verses: row.verses,
    acked: row.at,
    played: row.at,
    ended: row.ended,
    remainingMs: row.remainingMs,
    dueAt: waiting ? Date.now() + row.remainingMs : 0,
    live: false,
    busy: false,
    broken: false,
    stopNote: null,
    timer: null,
  };
  openRead(state, host, row.book, row.chapter, row.at > 0 && row.at < row.verses ? row.at + 1 : null);
  if (waiting) flushTrack(state);
}

// 閱讀頁頂部那一條：只在「這一章正好是計畫排的那一章」時出現，讓會友看到教會
// 目前記到第幾節，並給一個「從上次那一節接著播」的按鈕（不用重頭再聽一次）。
function planStrip(state, host, meta, chapter, verses) {
  const t = state.planTrack;
  if (!t || t.book !== meta.id || t.chapter !== chapter) return null;
  const box = el('div', 'b-plan-strip');
  const head = el('div', 'b-plan-strip-top');
  head.append(
    el('span', 'b-plan-tag', '讀經計畫'),
    el('span', 'b-plan-when', `${t.planName} · ${t.date}`),
  );
  const live = el('p', 'b-plan-live', trackNote(t));
  live.className = `b-plan-live${t.ended ? ' done' : ''}${t.broken ? ' off' : ''}`;
  box.append(head, live);

  if (!t.ended && !t.broken) {
    const resume = t.acked > 0 && t.acked < t.verses ? t.acked + 1 : 1;
    const play = touch('b-tool gold');
    play.append(icon('voice'), el('span', null, resume > 1 ? `從第 ${resume} 節接著朗讀` : `整章朗讀（${t.verses} 節）`));
    play.addEventListener('click', () => startReading(state, queueOf(meta, chapter, verses, resume), 0));
    const row = el('div', 'b-toolrow');
    row.append(play);
    box.append(row);
  }
  if (!verses.length) box.append(el('p', 'b-err', '這一章的經文暫時讀不到，請稍後再試一次。'));
  box.append(el('p', 'b-note', '每一節播完就記到教會；關掉或換頁後從上次那節繼續，不會重頭。'));
  return box;
}

let toastTimer = null;

function toast(message) {
  let node = document.querySelector('.b-toast');
  if (!node) {
    node = el('div', 'b-toast');
    node.setAttribute('role', 'status');
    document.body.append(node);
  }
  node.textContent = message;
  node.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('on'), 2600);
}

function legacyCopy(text) {
  const box = el('textarea');
  box.value = text;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.append(box);
  box.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  box.remove();
  return ok;
}

async function copyText(text, done) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    ok = legacyCopy(text);
  }
  toast(ok ? done : '複製不成功，請長按經文自己選起來。');
}

function pushRecent(state, bookId, chapter) {
  const key = chapterKey(bookId, chapter);
  state.recent = [{ key, book: bookId, chapter },
    ...state.recent.filter((item) => item.key !== key)].slice(0, RECENT_LIMIT);
  writeStore(RECENT_KEY, state.recent);
}

function toggleRead(state, bookId, chapter) {
  const key = chapterKey(bookId, chapter);
  if (state.read[key]) delete state.read[key];
  else state.read[key] = new Date().toISOString();
  writeStore(READ_KEY, state.read);
}

function toggleMark(state, mark) {
  const at = state.marks.findIndex((item) => item.key === mark.key);
  if (at >= 0) state.marks.splice(at, 1);
  else state.marks.unshift(mark);
  writeStore(MARK_KEY, state.marks);
}

const isMarked = (state, key) => state.marks.some((item) => item.key === key);

function progressOf(state, meta) {
  let done = 0;
  for (let chapter = 1; chapter <= meta.chapters; chapter += 1) {
    if (isRead(state, meta.id, chapter)) done += 1;
  }
  return [done, meta.chapters];
}

function bar(done, total) {
  const fill = el('div', 'b-bar-fill');
  fill.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
  const track = el('div', 'b-bar');
  track.append(fill);
  return track;
}

function goto(state, host, patch) {
  // 跳節是一次性的：只有 patch 自己帶過來的才留著，所以按「標記本章已讀」那種直接重畫
  // 的情況不會再多捲一次。
  state.jump = null;
  Object.assign(state, patch);
  window.scrollTo(0, 0);
  renderBible(state, host);
}

function openRead(state, host, bookId, chapter, focus) {
  // 從計畫以外的路（書卷清單、上一章／下一章、搜尋、書籤）打開別章時，
  // 播放回報就跟著停掉：只有計畫排定的那一章才會寫 plan_listen。
  const t = state.planTrack;
  if (t && (t.book !== bookId || t.chapter !== chapter)) {
    if (t.timer) clearTimeout(t.timer);
    state.planTrack = null;
  }
  pushRecent(state, bookId, chapter);
  goto(state, host, {
    view: 'browse',
    step: 'read',
    bookId,
    chapter,
    focus: focus ?? null,
    jump: focus ?? null,
  });
}

function navBar(state, host) {
  const barNode = el('header', 'bnav');
  const brand = touch('bbrand');
  const logo = el('img', 'bbrand-img');
  logo.src = EMBLEM;
  logo.alt = '';
  brand.append(logo, el('span', 'bbrand-name', '葡萄園聖經'));
  brand.addEventListener('click', () => {
    stopVoice();
    goto(state, host, { view: 'browse', step: 'books' });
  });

  const tabs = el('nav', 'btabs');
  const tab = (value, label, iconName, withText) => {
    const node = touch(`btab${withText ? '' : ' only'}`);
    if (state.view === value) node.classList.add('on');
    node.append(icon(iconName), el('span', withText ? 'btab-label' : 'sr', label));
    node.setAttribute('aria-label', label);
    node.addEventListener('click', () => {
      stopVoice();
      if (value === 'browse') {
        // 查經 is the wizard itself, so it must not drop a reader back to the
        // book list: from the chapter they were in, 第三步 is one tap away.
        goto(state, host, { view: 'browse', step: state.step === 'read' ? 'verses' : state.step });
        return;
      }
      goto(state, host, { view: value });
    });
    return node;
  };
  tabs.append(
    tab('browse', '查經', 'book', true),
    tab('plan', '讀經計畫', 'plan', true),
    tab('progress', '進度', 'trophy', false),
    tab('marks', '書籤', 'bookmark', false),
    tab('recent', '最近看過', 'history', false),
  );

  barNode.append(brand, tabs);
  return barNode;
}

function stepBar(onBack, backLabel, title, note) {
  const row = el('div', 'b-stepbar');
  const back = touch('b-back');
  back.append(icon('back'), el('span', null, backLabel));
  back.addEventListener('click', onBack);
  const head = el('div', 'b-step');
  head.append(el('b', null, title));
  if (note) head.append(el('span', 'b-step-note', note));
  row.append(back, head);
  return row;
}

function banner(meta, right) {
  const box = el('div', 'b-banner');
  const left = el('div', 'b-banner-left');
  left.append(el('span', 'b-badge big', meta.badge));
  const text = el('div', 'b-banner-text');
  const name = el('div', 'b-banner-name');
  name.append(meta.name, el('span', 'b-chip', `${testamentLabel(meta)} · ${meta.category}`));
  text.append(name, el('div', 'b-banner-sub', `${meta.en} · 共 ${meta.chapters} 章`));
  left.append(text);
  box.append(left);
  if (right) box.append(right);
  return box;
}

function labelRow(left, right) {
  const row = el('div', 'b-labelrow');
  row.append(el('span', null, left), el('span', 'b-labelrow-note', right));
  return row;
}

function filtered(state) {
  const term = state.filter.trim().toLowerCase().replace(/\s+/g, '');
  return state.index.books.filter((meta) => {
    if (state.testament !== 'all' && meta.testament !== state.testament) return false;
    if (state.category !== 'all' && meta.category !== state.category) return false;
    if (!term) return true;
    const hay = `${meta.name}${meta.en}${meta.id}${meta.badge}${ALIAS_TEXT.get(meta.id) ?? ''}`;
    return hay.toLowerCase().replace(/\s+/g, '').includes(term);
  });
}

function bookCard(state, host, meta) {
  const [done, total] = progressOf(state, meta);
  const card = touch('b-book');
  const top = el('div', 'b-book-top');
  top.append(el('span', 'b-badge', meta.badge),
    el('span', `b-book-chaps${done ? ' some' : ''}`, done ? `已讀 ${done}／${total}` : `${total} 章`));
  card.append(top, el('div', 'b-book-name', meta.name));
  const foot = el('div', 'b-book-foot');
  foot.append(el('span', 'b-book-en', meta.en), icon('chevron', 'dim'));
  card.append(foot);
  card.addEventListener('click', () => {
    goto(state, host, { bookId: meta.id, chapter: null, focus: null, step: 'chapters' });
  });
  return card;
}

function booksView(state, host) {
  const box = el('div', 'b-view');
  box.append(stepBar(() => {
    stopVoice();
    state.onExit();
  }, '返回首頁', '第一步：選擇書卷', `共 ${state.index.books.length} 卷`));

  const counts = {
    all: state.index.books.length,
    old: state.index.books.filter((item) => item.testament === 'old').length,
    new: state.index.books.filter((item) => item.testament === 'new').length,
  };
  const seg = el('div', 'b-seg');
  for (const value of ['all', 'old', 'new']) {
    const label = value === 'all' ? `全部 ${counts.all} 卷`
      : `${value === 'old' ? '【舊約】' : '【新約】'} ${counts[value]} 卷`;
    const node = touch(`b-seg-item${state.testament === value ? ' on' : ''}`, label);
    node.addEventListener('click', () => goto(state, host, { testament: value }));
    seg.append(node);
  }
  box.append(seg);

  const grid = el('div', 'b-books');
  const hint = el('div', 'b-findhint');
  const field = el('input', 'b-field');
  field.type = 'search';
  field.maxLength = 20;
  field.value = state.filter;
  field.placeholder = '快速搜尋書卷（例：約翰、創世記）';

  const paint = () => {
    const list = filtered(state);
    grid.replaceChildren(...(list.length
      ? list.map((meta) => bookCard(state, host, meta))
      : [el('p', 'b-empty', '沒有符合的書卷，換一個字或按「全部類別」看看。')]));
    hint.replaceChildren();
    const term = state.filter.trim();
    if (term) {
      const go = touch('b-textlink');
      go.append(icon('search'), el('span', null, `用「${term}」搜全本聖經的經文`));
      go.addEventListener('click', () => goto(state, host, { view: 'search', query: term }));
      hint.append(go);
    }
  };
  field.addEventListener('input', () => {
    state.filter = field.value;
    paint();
  });
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    // Somebody who types 約 3:16 here wants that verse, not a filtered book list.
    const hit = parseReference(state, state.filter);
    if (hit) {
      openRead(state, host, hit.book, hit.chapter, hit.verse);
      return;
    }
    const list = filtered(state);
    if (list.length === 1) {
      goto(state, host, { bookId: list[0].id, chapter: null, focus: null, step: 'chapters' });
      return;
    }
    if (state.filter.trim()) goto(state, host, { view: 'search', query: state.filter.trim() });
  });

  const search = el('div', 'b-box');
  search.append(icon('search', 'dim'), field);
  box.append(search);

  const chips = el('div', 'b-cats');
  const chip = (value, label) => {
    const node = touch(`b-cat${state.category === value ? ' on' : ''}`, label);
    node.addEventListener('click', () => goto(state, host, { category: value }));
    return node;
  };
  chips.append(chip('all', '全部類別'));
  for (const name of state.index.categories ?? []) chips.append(chip(name, name));
  box.append(chips);

  box.append(grid, hint);
  paint();
  return box;
}

function chaptersView(state, host) {
  const meta = findBook(state, state.bookId);
  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { step: 'books' }), '重新選擇書卷', '第二步：選擇章數'));

  const go = touch('b-banner-go');
  go.append(icon('book'), el('span', null, '直接閱讀第 1 章'), icon('chevron'));
  go.addEventListener('click', () => openRead(state, host, meta.id, 1, null));
  box.append(banner(meta, go));

  box.append(labelRow('點選章數以選擇經節（或直接開啟該章）', `1 - ${meta.chapters} 章`));

  const grid = el('div', 'b-cells');
  for (let chapter = 1; chapter <= meta.chapters; chapter += 1) {
    const cell = touch('b-cell');
    cell.append(el('b', null, String(chapter)), el('span', null, `第 ${chapter} 章`));
    if (isRead(state, meta.id, chapter)) cell.classList.add('done');
    cell.addEventListener('click', () => {
      goto(state, host, { step: 'verses', chapter, focus: null });
    });
    grid.append(cell);
  }
  box.append(grid);
  return box;
}

function versesView(state, host, book) {
  const meta = findBook(state, book.id);
  const chapter = state.chapter;
  const verses = book.chapters[chapter - 1] ?? [];
  state.loadedBook = book;

  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { step: 'chapters' }), '返回選擇章', '第三步：選擇節數'));

  const bannerBox = el('div', 'b-banner');
  const left = el('div', 'b-banner-text');
  left.append(
    el('div', 'b-banner-crumb', `${meta.name} / 第 ${chapter} 章（共 ${verses.length} 節）`),
    el('h3', 'b-banner-title', `${meta.name} 第 ${chapter} 章`),
    el('div', 'b-banner-sub', `${meta.en} Chapter ${chapter}`),
  );
  const read = touch('b-cta');
  read.append(icon('book'), el('span', null, `整章閱讀（第 1 - ${verses.length} 節）`), icon('chevron'));
  read.addEventListener('click', () => {
    openRead(state, host, meta.id, chapter, null);
    startReading(state, queueOf(book, chapter, verses), 0);
  });
  bannerBox.append(left, read);
  box.append(bannerBox);

  box.append(labelRow('點選要從哪一節開始讀', `第 1 - ${verses.length} 節`));
  const grid = el('div', 'b-cells verses');
  verses.forEach((text, position) => {
    const number = position + 1;
    const cell = touch('b-cell small');
    cell.append(el('b', null, String(number)), el('span', null, '節'));
    if (isMarked(state, verseKey(meta.id, chapter, number))) cell.classList.add('marked');
    // 選節只是把「要從哪裡開始讀」定下來，並自動捲到那一節；不會一選就播出聲音——
    // 要讀的話是進來以後再按那一顆寫著「從第幾節開始朗讀」的按鈕。
    cell.addEventListener('click', () => openRead(state, host, meta.id, chapter, number));
    grid.append(cell);
  });
  box.append(grid);
  return box;
}

function verseCard(state, host, meta, chapter, verses, number, show) {
  const text = verses[number - 1];
  const key = verseKey(meta.id, chapter, number);
  const card = el('article', 'b-verse');
  const head = el('div', 'b-verse-top');
  head.append(el('span', 'b-vnum', String(number)), el('span', 'b-vref', `${meta.name} ${chapter}:${number}`));

  const acts = el('div', 'b-acts');
  const act = (iconName, label, onClick, marked, extra) => {
    const node = touch(`b-act${extra ? ` ${extra}` : ''}${marked ? ' on' : ''}`);
    node.append(icon(iconName, marked ? 'fill' : ''), el('span', 'sr', label));
    node.setAttribute('aria-label', label);
    node.addEventListener('click', (event) => {
      event.stopPropagation();
      onClick();
    });
    return node;
  };
  const marked = isMarked(state, key);
  acts.append(
    act('voice', `朗讀第 ${number} 節`, () => {
      startReading(state, queueOf(meta, chapter, verses, number), 0);
    }, false, 'read'),
    act('copy', `複製第 ${number} 節`, () => copyText(
      `${meta.name} ${chapter}:${number} ${text}`,
      `已複製第 ${number} 節。`,
    )),
    act('bookmark', marked ? '取消書籤' : '加入書籤', () => {
      toggleMark(state, { key, book: meta.id, chapter, verse: number, text });
      show();
    }, marked, 'mark'),
  );
  head.append(acts);
  card.append(head, el('p', 'b-verse-text', text));
  card.addEventListener('click', () => {
    state.focus = state.focus === number ? null : number;
    show();
  });
  voice.rows.set(key, card);
  return card;
}

function readView(state, host, book) {
  const meta = findBook(state, book.id);
  const chapter = state.chapter;
  const verses = book.chapters[chapter - 1] ?? [];
  state.loadedBook = book;
  voice.rows = new Map();

  const box = el('div', 'b-view b-read');
  box.append(stepBar(() => {
    stopVoice();
    goto(state, host, { step: 'verses' });
  }, '返回選擇節', `${meta.name} 第 ${chapter} 章`, `${meta.en} ${chapter}`));

  const strip = planStrip(state, host, meta, chapter, verses);
  if (strip) box.append(strip);

  const tools = el('div', 'b-tools');
  const move = el('div', 'b-toolrow');
  if (chapter > 1) {
    const prev = touch('b-tool', '‹ 上一章');
    prev.addEventListener('click', () => {
      stopVoice();
      openRead(state, host, meta.id, chapter - 1, null);
    });
    move.append(prev);
  }
  if (chapter < meta.chapters) {
    const next = touch('b-tool', '下一章 ›');
    next.addEventListener('click', () => {
      stopVoice();
      openRead(state, host, meta.id, chapter + 1, null);
    });
    move.append(next);
  }
  const whole = touch('b-tool gold');
  const wholeLabel = el('span', null, '整章朗讀');
  whole.append(icon('voice'), wholeLabel);
  // 已經選定某一節時，這一顆從那一節開始讀，不會把會友剛選的節跳回第 1 節。
  whole.addEventListener('click', () => {
    const from = Number.isInteger(state.focus) && state.focus > 1 ? state.focus : 1;
    startReading(state, queueOf(meta, chapter, verses, from), 0);
  });
  const stop = touch('b-tool');
  stop.append(icon('stop'), el('span', null, '停止'));
  stop.addEventListener('click', () => {
    stopVoice();
    // 停止時把已經播完、但還堵在網路上的那一節送出去（也順便安排最後一節的時間重算）。
    flushTrack(state);
    repaint();
  });
  const done = isRead(state, meta.id, chapter);
  const mark = touch(`b-tool${done ? ' on' : ''}`);
  mark.append(icon('check'), el('span', null, done ? '本章已讀' : '標記本章已讀'));
  mark.addEventListener('click', () => {
    toggleRead(state, meta.id, chapter);
    renderBible(state, host);
  });
  move.append(whole, stop, mark);
  tools.append(move);

  const speed = el('div', 'b-speed');
  const slider = el('input');
  slider.type = 'range';
  slider.min = '0.5';
  slider.max = '1.8';
  slider.step = '0.1';
  slider.value = String(state.rate);
  const rateLabel = el('span', 'b-speed-label', `語速 ${state.rate.toFixed(1)} 倍`);
  slider.addEventListener('input', () => {
    state.rate = Number(slider.value);
    writeStore(RATE_KEY, state.rate);
    rateLabel.textContent = `語速 ${state.rate.toFixed(1)} 倍`;
  });
  slider.addEventListener('change', () => {
    if (voice.on) startReading(state, voice.queue, voice.at);
  });
  speed.append(el('span', 'b-speed-name', '朗讀速度'), slider, rateLabel);
  speed.append(el('p', 'b-note', '沒聲音時，到手機「設定→輔助使用→內容朗讀」把繁體中文語音裝好再回來。'));
  tools.append(speed);
  box.append(tools);

  box.append(el('p', 'b-note', '點一節會框起來，按鈕就變成從那節朗讀；旁邊可讀、複製、加書籤。'));

  const list = el('div', 'b-verses');
  const cards = verses.map((text, position) => verseCard(state, host, meta, chapter, verses, position + 1, show));
  box.append(list);

  const tail = el('div', 'b-toolrow');
  if (chapter > 1) {
    const prev = touch('b-tool', '‹ 上一章');
    prev.addEventListener('click', () => {
      stopVoice();
      openRead(state, host, meta.id, chapter - 1, null);
    });
    tail.append(prev);
  }
  if (chapter < meta.chapters) {
    const next = touch('b-tool', '下一章 ›');
    next.addEventListener('click', () => {
      stopVoice();
      openRead(state, host, meta.id, chapter + 1, null);
    });
    tail.append(next);
  }
  box.append(tail);

  // Tapping a verse redraws only the cards: a full re-render would reload the
  // whole chapter and jump the page while somebody is in the middle of reading.
  function show() {
    cards.forEach((card, position) => {
      const number = position + 1;
      const key = verseKey(meta.id, chapter, number);
      const marked = isMarked(state, key);
      card.classList.toggle('on', state.focus === number);
      const star = card.querySelector('.b-act.mark');
      star?.classList.toggle('on', marked);
      star?.querySelector('.bic')?.classList.toggle('fill', marked);
      if (star) {
        const label = marked ? '取消書籤' : '加入書籤';
        star.setAttribute('aria-label', label);
        star.querySelector('.sr').textContent = label;
      }
    });
    // 選到哪一節，那一顆按鈕就跟著寫「從第幾節開始朗讀」，讓會友按之前看得懂會從哪裡讀起。
    wholeLabel.textContent = Number.isInteger(state.focus) && state.focus > 1
      ? `從第 ${state.focus} 節開始朗讀`
      : '整章朗讀';
    repaint();
  }
  list.append(...cards);
  show();
  return box;
}

function resultRow(state, host, meta, chapter, verse, text, term) {
  const row = touch('b-result');
  row.append(el('span', 'b-result-ref', `${meta.name} ${chapter}:${verse}`));
  const body = el('span', 'b-result-text');
  if (term) {
    const at = text.indexOf(term);
    if (at >= 0) {
      body.append(
        document.createTextNode(text.slice(0, at)),
        el('b', 'hit', term),
        document.createTextNode(text.slice(at + term.length)),
      );
    } else {
      body.textContent = text;
    }
  } else {
    body.textContent = text;
  }
  row.append(body);
  row.addEventListener('click', () => openRead(state, host, meta.id, chapter, verse));
  return row;
}

function parseReference(state, raw) {
  const text = String(raw).trim().replace(/\s+/g, '');
  const match = text.match(/^([^0-9]+)(\d+)?(?:[:：.、\-](\d+))?$/);
  if (!match || !match[2]) return null;
  const alias = ALIAS_KEYS.find((key) => match[1] === key || match[1].startsWith(key));
  if (!alias) return null;
  const meta = findBook(state, ALIASES[alias]);
  const chapter = Number(match[2]);
  if (!meta || chapter < 1 || chapter > meta.chapters) return null;
  return { book: meta.id, chapter, verse: Number(match[3] ?? 0) || null };
}

function searchView(state, host) {
  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { view: 'browse' }), '回到書卷', '搜尋經文'));
  const status = el('p', 'b-note');
  const results = el('div', 'b-results');

  const quick = el('input', 'b-field');
  quick.type = 'search';
  quick.maxLength = 24;
  quick.placeholder = '直接跳到出處，例如 約 3:16、詩 23、創 1:1';
  const jump = touch('b-tool', '跳到那一節');
  jump.addEventListener('click', () => {
    const hit = parseReference(state, quick.value);
    if (!hit) {
      status.textContent = '這組出處讀不懂。書名可用簡稱，例如「約 3:16」。';
      return;
    }
    openRead(state, host, hit.book, hit.chapter, hit.verse);
  });
  quick.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') jump.click();
  });
  const jumpRow = el('div', 'b-inline');
  jumpRow.append(quick, jump);
  box.append(jumpRow);

  const field = el('input', 'b-field');
  field.type = 'search';
  field.maxLength = 40;
  field.placeholder = '輸入關鍵字，例如「愛」「堅強」「平安」';
  field.value = state.query;

  const scopes = el('div', 'b-cats');
  for (const [value, label] of [['all', '全本聖經'], ['old', '舊約'], ['new', '新約']]) {
    const node = touch(`b-cat${state.scope === value ? ' on' : ''}`, label);
    node.addEventListener('click', () => goto(state, host, { scope: value }));
    scopes.append(node);
  }

  const go = touch('b-cta wide', '開始搜尋');
  go.addEventListener('click', async () => {
    const term = field.value.trim();
    if (!term) {
      status.textContent = '請先輸入要搜尋的字。';
      return;
    }
    go.disabled = true;
    state.query = term;
    results.replaceChildren();
    let found = 0;
    const targets = state.scope === 'all'
      ? state.index.books
      : state.index.books.filter((item) => item.testament === state.scope);
    for (const [position, meta] of targets.entries()) {
      status.textContent = `已搜尋 ${position + 1}／${targets.length} 卷（${meta.name}）…`;
      let book;
      try {
        book = await loadBook(meta.id, state.memberId);
      } catch {
        continue;
      }
      book.chapters.forEach((list, index) => {
        list.forEach((line, place) => {
          if (found >= RESULT_LIMIT || !line.includes(term)) return;
          found += 1;
          results.append(resultRow(state, host, meta, index + 1, place + 1, line, term));
        });
      });
      if (found >= RESULT_LIMIT) break;
    }
    status.textContent = found
      ? `找到 ${found} 節${found >= RESULT_LIMIT ? '（只列前 200 節，關鍵字寫長一點會更準）' : ''}。點一下就能打開那一節。`
      : '聖經裡找不到這個字，換一個詞試試看。';
    go.disabled = false;
  });
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') go.click();
  });

  const fieldRow = el('div', 'b-inline');
  fieldRow.append(field);
  box.append(fieldRow, scopes, go, status, results);
  if (state.query) setTimeout(() => go.click(), 0);
  return box;
}

function marksView(state, host) {
  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { view: 'browse' }), '回到書卷', '我的書籤'));
  const kept = state.marks.filter((item) => findBook(state, item.book));
  if (!kept.length) {
    box.append(el('p', 'b-empty', '還沒有書籤。讀經時按那一節右邊的書籤圖示，就會存在這裡。'));
    return box;
  }
  for (const item of kept) {
    const row = el('div', 'b-mark');
    const meta = findBook(state, item.book);
    row.append(resultRow(state, host, meta, item.chapter, item.verse, item.text, ''));
    const drop = touch('b-tool small', '移除');
    drop.addEventListener('click', () => {
      state.marks = state.marks.filter((one) => one.key !== item.key);
      writeStore(MARK_KEY, state.marks);
      renderBible(state, host);
    });
    row.append(drop);
    box.append(row);
  }
  box.append(el('p', 'b-note', '書籤只存在這一台手機，不會上傳到教會伺服器。'));
  return box;
}

function recentView(state, host) {
  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { view: 'browse' }), '回到書卷', '最近看過'));
  if (!state.recent.length) {
    box.append(el('p', 'b-empty', '還沒有讀經紀錄。打開任何一章，這裡就會自動記下來。'));
    return box;
  }
  for (const item of state.recent) {
    const meta = findBook(state, item.book);
    const row = touch('b-result');
    row.append(
      el('span', 'b-result-ref', `${meta.name} 第 ${item.chapter} 章`),
      el('span', 'b-result-text', isRead(state, item.book, item.chapter) ? '已標記讀完' : '尚未標記讀完'),
    );
    row.addEventListener('click', () => openRead(state, host, item.book, item.chapter, null));
    box.append(row);
  }
  const clear = touch('b-tool', '清空這台手機的紀錄');
  clear.addEventListener('click', () => {
    state.recent = [];
    writeStore(RECENT_KEY, []);
    renderBible(state, host);
  });
  box.append(clear);
  return box;
}

function progressView(state, host) {
  const box = el('div', 'b-view');
  box.append(stepBar(() => goto(state, host, { view: 'browse' }), '回到書卷', '讀經進度'));
  const group = (testament) => state.index.books.filter((item) => item.testament === testament)
    .reduce((sum, item) => sum + progressOf(state, item)[0], 0);
  const oldTotal = state.index.books.filter((item) => item.testament === 'old').reduce((n, item) => n + item.chapters, 0);
  const newTotal = state.index.books.filter((item) => item.testament === 'new').reduce((n, item) => n + item.chapters, 0);
  const oldDone = group('old');
  const newDone = group('new');

  for (const [label, done, total] of [['全本聖經', oldDone + newDone, state.index.total_chapters],
    ['舊約', oldDone, oldTotal], ['新約', newDone, newTotal]]) {
    const line = el('div', 'b-prow');
    line.append(
      el('span', null, label),
      el('span', 'b-tag', `${done} / ${total} 章`),
      el('span', 'b-tag gold', `${Math.round((done / total) * 100)}%`),
    );
    box.append(line, bar(done, total));
  }
  box.append(el('p', 'b-note', '在該章按「標記本章已讀」，進度會跟著動；進度只存在這台手機。'));

  for (const meta of state.index.books) {
    const [done, total] = progressOf(state, meta);
    const line = el('div', 'b-prow');
    line.append(el('span', null, meta.name), el('span', 'b-tag', `${done} / ${total} 章`));
    box.append(line, bar(done, total));
  }

  const reset = touch('b-tool', '把進度全部歸零');
  const note = el('p', 'b-err');
  let armed = false;
  reset.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      reset.textContent = '再按一次就真的歸零';
      note.textContent = '歸零後這台手機的讀經進度就沒了；書籤和搜尋不受影響。';
      return;
    }
    state.read = {};
    writeStore(READ_KEY, {});
    renderBible(state, host);
  });
  box.append(reset, note);
  return box;
}

// --------------------------------------------------- 讀經計畫（會友端這一頁）
// 這一頁自己不決定任何事：該讀哪幾章、這一章播到哪裡、這一天完成沒有，全部是
// plan-today / plan-listen 兩條伺服器端算出來的。所以每次進入或
// 按「更新」都把 state.plan 清成 null 重抓，絕不把畫面上的亮暗當成紀錄。
const PLAN_STATUS_LABEL = { active: '進行中', paused: '暫停中', ended: '已結束' };

function loadPlan(state) {
  const params = { memberId: state.memberId };
  if (state.planPick) params.planId = state.planPick;
  if (state.planDate) params.date = state.planDate;
  return api('plan-today', { params }).then(
    (payload) => { state.plan = payload; },
    (error) => { state.planError = error.code ?? 'server'; },
  );
}

function openPlanDetail(state, host, planId, date) {
  goto(state, host, { planPick: planId, planDate: date, plan: null, planError: null });
}

function refreshPlan(state, host) {
  goto(state, host, { plan: null, planError: null });
}

function chapterTag(item) {
  if (item.ended) return `已完整播完（${item.verses} 節）`;
  if (!item.at) return `還沒播放 · 共 ${item.verses} 節`;
  if (item.at >= item.verses) return `最後一節播完了，還差 ${humanMs(item.remainingMs)}`;
  return `播到第 ${item.at}／${item.verses} 節`;
}

const chapterNames = (list) => (list ?? []).map((item) => `${item.name} ${item.chapter}`).join('、');

function planListView(state, host) {
  const box = el('div', 'b-view');
  const today = state.plan.today;
  box.append(stepBar(() => goto(state, host, { view: 'browse', step: 'books' }), '回到書卷', '每日讀經計畫', `今天 ${today}`));
  const plans = state.plan.plans ?? [];
  if (!plans.length) {
    box.append(el('p', 'b-empty', '還沒有你的讀經計畫；請最高管理員在後台建立計畫並把你加進來。'));
    return box;
  }
  for (const entry of plans) box.append(planBriefCard(state, host, entry, today));
  box.append(howto('每天讀哪幾章由教會的伺服器排好；進度存在教會資料庫，換手機還在。'));
  return box;
}

// 長說明在手機上先收起來：會友要的是下一步按哪裡，原理想讀再點開。
function howto(text, label = '這是怎麼運作的？') {
  const box = document.createElement('details');
  box.className = 'howto';
  const head = document.createElement('summary');
  head.textContent = label;
  box.append(head, el('p', null, text));
  return box;
}

function planBriefCard(state, host, entry, today) {
  const plan = entry.plan;
  const s = entry.stats ?? { daysDone: 0, chaptersDone: 0, dueDays: 0, totalDays: 0, rate: 0 };
  const card = el('div', 'b-plan-card');
  const head = el('div', 'b-plan-head');
  head.append(
    el('b', null, plan.name),
    el('span', `b-tag${plan.status === 'active' ? ' gold' : ''}`, PLAN_STATUS_LABEL[plan.status] ?? plan.status),
  );
  card.append(head, el('div', 'b-plan-sub', `${plan.startDate} ～ ${plan.endDate} · 每天 ${plan.chaptersPerDay} 章`));

  const line = el('div', 'b-plan-chaps');
  if (!entry.day) line.append(el('span', 'b-plan-quiet', `還沒開始：第一天是 ${plan.startDate}`));
  else if (!entry.day.chapters.length) line.append(el('span', 'b-plan-quiet', '全本聖經已經排完了，這一天沒有要讀的章節。'));
  else {
    line.append(el('span', 'b-plan-quiet', `${entry.day.date}${entry.day.date === today ? '（今天）' : ''}`));
    for (const item of entry.day.chapters) {
      line.append(el('span', `b-tag${item.ended ? ' gold' : ''}`, `${item.name} ${item.chapter}`));
    }
    if (entry.day.done) line.append(el('span', 'b-tag gold', '這一天已完成'));
  }
  card.append(line);

  const foot = el('div', 'b-plan-foot');
  foot.append(el('span', null, `已完成 ${s.daysDone} 天 · 累積 ${s.chaptersDone} 章 · 完成率 ${s.rate}%（到期 ${s.dueDays} 天）`));
  card.append(foot, bar(s.daysDone, Math.max(s.dueDays, 1)));

  const go = touch('b-cta wide');
  go.append(icon('plan'), el('span', null, entry.day?.done ? '看這一天的明細' : '打開今天要讀的章節'), icon('chevron'));
  go.addEventListener('click', () => openPlanDetail(state, host, plan.id, null));
  card.append(go);
  return card;
}

function planDetailView(state, host) {
  const data = state.plan;
  const plan = data.plan;
  const day = data.day;
  const box = el('div', 'b-view');
  box.append(stepBar(
    () => goto(state, host, { planPick: null, planDate: null, plan: null, planError: null }),
    '返回計畫清單', plan.name, `${plan.startDate} ～ ${plan.endDate} · 每天 ${plan.chaptersPerDay} 章`,
  ));
  if (plan.status !== 'active') {
    box.append(el('p', 'b-err', messageFor(plan.status === 'paused' ? 'plan_paused' : 'plan_ended')));
  }

  const head = el('div', 'b-plan-head');
  head.append(
    el('b', null, day ? day.date : data.today),
    el('span', `b-tag${day?.done ? ' gold' : ''}`, day
      ? (day.date === data.today ? '今天' : day.done ? '已經完成的那一天' : '還沒補讀的那一天')
      : '還沒開始'),
  );
  box.append(head);

  if (!day) {
    box.append(el('p', 'b-empty', `這份計畫從 ${plan.startDate} 才開始；到那天，要讀的章節會自動出現。`));
  } else if (!day.chapters.length) {
    box.append(el('p', 'b-empty', messageFor('plan_day_finished')));
  } else {
    for (const item of day.chapters) box.append(planChapterLine(state, host, data, item));
    box.append(planDoneBox(state, host, data));
  }

  if (state.planDate && day && day.date !== data.today) {
    const back = touch('b-tool', '回到今天');
    back.addEventListener('click', () => openPlanDetail(state, host, plan.id, null));
    box.append(back);
  }

  box.append(planStatsBox(data));
  box.append(planCalendarBox(state, host, data));
  box.append(planMissedBox(state, host, data));
  box.append(howto('有沒有讀完，由教會看你實際播到最後一節與語速時間。這一頁不用按按鈕。', '這一天的完成是怎麼算的？'));
  return box;
}

function planChapterLine(state, host, data, item) {
  const line = el('div', 'b-plan-row');
  const left = el('div', 'b-plan-row-text');
  left.append(
    el('b', null, `${item.name} 第 ${item.chapter} 章`),
    el('span', `b-tag${item.ended ? ' gold' : ''}`, chapterTag(item)),
  );
  line.append(left);
  const go = touch('b-tool gold');
  go.append(icon('voice'), el('span', null, item.ended ? '再聽一次'
    : item.at && item.at < item.verses ? `從第 ${item.at + 1} 節接著播` : '朗讀這一章'));
  go.addEventListener('click', () => openPlanRead(state, host, data, item));
  line.append(go);
  return line;
}

// 讀完了自己就記完成，會友這邊沒有按鈕要按：條件全部在伺服器的播放紀錄裡湊，
// 這一張只把伺服器目前的說法畫出來。
function planDoneBox(state, host, data) {
  const day = data.day;
  const box = el('div', 'b-plan-cta');
  const stamp = el('div', `b-plan-state${day.done ? ' done' : ''}`);
  stamp.append(
    icon(day.done ? 'check' : 'plan'),
    el('b', null, day.done ? '今日讀經完成' : '今日讀經'),
    el('span', null, day.done
      ? `這 ${day.chapters.length} 章都播完了，教會已自動記好，不用按按鈕。`
      : '每一章播到最後一節後，教會就自動把今天記成完成。'),
  );
  box.append(stamp);

  const waiting = Math.max(0, ...day.chapters.map((item) => Number(item.remainingMs ?? 0)));
  const left = day.chapters.filter((item) => !item.ended);
  if (!day.done) {
    box.append(el('p', 'b-note', left.length
      ? `還有 ${left.length} 章沒播到最後一節（${chapterNames(left)}），教會那邊還沒看到全部播完。`
      : `都播完了，照正常語速還差約 ${humanMs(waiting)}；時間到這一頁會自己變完成。`));
  }
  // 最後一節播完、只差時間的時候，這一頁自己等一會兒重抓一次，會友不用反覆按。
  if (!day.done && !left.length && waiting > 0) {
    const planId = data.plan.id;
    setTimeout(() => {
      if (!host.isConnected || state.view !== 'plan' || state.planPick !== planId) return;
      if (day.date !== (state.planDate ?? state.plan?.today)) return;
      refreshPlan(state, host);
    }, waiting + 1500);
  }
  const refresh = touch('b-tool small', '更新這一天的狀態');
  refresh.addEventListener('click', () => refreshPlan(state, host));
  box.append(refresh);
  return box;
}

function planStatsBox(data) {
  const s = data.stats ?? { daysDone: 0, chaptersDone: 0, dueDays: 0, totalDays: 0, rate: 0 };
  const box = el('div', 'b-plan-stats');
  box.append(labelRow('你的進度', `全計畫 ${s.totalDays} 天`));
  for (const [label, value] of [
    ['累積完成天數', `${s.daysDone} / ${s.dueDays} 天（已到期）`],
    ['累積章數', `${s.chaptersDone} 章`],
    ['完成率', `${s.rate}%`],
  ]) {
    const line = el('div', 'b-prow');
    line.append(el('span', null, label), el('span', 'b-tag gold', value));
    box.append(line);
  }
  box.append(bar(s.daysDone, Math.max(s.dueDays, 1)));
  if (data.truncated) box.append(el('p', 'b-note', '這份計畫的完成記錄超過 6000 天，這裡只統計前面那一段。'));
  return box;
}

function planCalendarBox(state, host, data) {
  const days = data.calendar ?? [];
  const done = (data.doneDates ?? []).length;
  const box = el('div', 'b-plan-cal');
  box.append(labelRow('讀經日曆（點一天可以補讀）', `${days.length} 天裡完成 ${done} 天`));
  if (!days.length) {
    box.append(el('p', 'b-empty', '還沒有到期的日子，日曆暫時是空的。'));
    return box;
  }
  const grid = el('div', 'b-cells');
  for (const item of days) {
    const cell = touch('b-cell small');
    if (item.done) cell.classList.add('done');
    cell.append(el('b', null, item.date.slice(8)), el('span', null, `${item.date.slice(5, 7)}月`));
    cell.setAttribute('aria-label', `${item.date}${item.done ? ' 已完成' : ' 尚未完成'}`);
    cell.addEventListener('click', () => openPlanDetail(state, host, data.plan.id, item.date));
    grid.append(cell);
  }
  box.append(grid);
  if (data.pendingDays) box.append(el('p', 'b-note', `之後還有 ${data.pendingDays} 天還沒到，到日子就會自動排進去。`));
  return box;
}

function planMissedBox(state, host, data) {
  // 這一欄是「已經過日子卻還沒讀的」；現在看的那一天（今天，或日曆上剛點開的那一天）
  // 上面已經列過該讀的章節了，再列一次會讓人以為自己要補讀兩次。
  const list = (data.missed ?? []).filter((one) => one.date !== data.day?.date);
  const box = el('div', 'b-plan-missed');
  box.append(labelRow('還沒補讀的日子', list.length ? `${list.length} 天` : '目前沒有欠讀'));
  if (!list.length) return box;
  for (const one of [...list].reverse()) {
    const line = el('div', 'b-plan-row');
    const left = el('div', 'b-plan-row-text');
    left.append(el('b', null, one.date), el('span', 'b-tag', chapterNames(one.chapters)));
    line.append(left);
    const go = touch('b-tool', '補讀這一天');
    go.addEventListener('click', () => openPlanDetail(state, host, data.plan.id, one.date));
    line.append(go);
    box.append(line);
  }
  box.append(el('p', 'b-note', list.length >= 14
    ? '列最近 14 天欠讀（限計畫開始後）；補讀一樣要播到最後一節。'
    : '錯過可補讀：點進去照樣要完整播完，完成會記在日曆上。'));
  return box;
}

function planView(state, host) {
  if (state.planError) {
    const box = el('div', 'b-view');
    box.append(el('p', 'b-err', `${messageFor(state.planError)}請按下面重新抓一次，或下拉重新整理這一頁。`));
    const retry = touch('b-tool', '重新抓一次');
    retry.addEventListener('click', () => refreshPlan(state, host));
    box.append(retry);
    return box;
  }
  if (!state.plan) return el('p', 'b-empty', '讀經計畫載入中…');
  return state.planPick ? planDetailView(state, host) : planListView(state, host);
}

function shell(host, state, body) {
  const app = el('div', 'bible-app');
  app.append(navBar(state, host), body);
  host.replaceChildren(app);
}

// 「第三步：選擇節數」點進來、搜尋跳出處、計畫要從第幾節接著播——這三種都要讓那一節
// 自己出現在畫面中間，長輩不用再用手往下滑找。捲動要等在卡片真的掛進頁面之後才做得動，
// 而那時候點下去的那一格早就被整頁換掉，所以這裡按節數重新找一次現在的那張卡。
function landOnVerse(state, body) {
  const wanted = Number.isInteger(state.jump) && state.jump > 0 ? state.jump : 0;
  state.jump = null;
  if (!wanted || state.step !== 'read') return;
  const card = body.querySelector(`.b-verses > .b-verse:nth-child(${wanted})`);
  if (card) card.scrollIntoView({ block: 'center' });
}

function renderBible(state, host) {
  if (!state.memberId) {
    const body = el('div', 'b-body');
    body.append(el('p', 'b-err', MESSAGES.member_required));
    shell(host, state, body);
    return;
  }
  // 計畫這一頁只要會員編號就好（要讀的章節是伺服器排的），所以放在聖經索引之前：
  // 索引那一趟如果慢或暫時失敗，會友還是看得到今天該讀什麼。
  if (state.view === 'plan') {
    const body = el('div', 'b-body');
    if (state.plan || state.planError) {
      body.append(planView(state, host));
      shell(host, state, body);
      return;
    }
    body.append(el('p', 'b-empty', '讀經計畫載入中…'));
    shell(host, state, body);
    loadPlan(state).then(() => {
      if (host.isConnected && state.view === 'plan') body.replaceChildren(planView(state, host));
    });
    return;
  }
  if (!state.index) {
    const body = el('div', 'b-body');
    body.append(el('p', 'b-empty', '聖經資料載入中…'));
    shell(host, state, body);
    loadIndex(state.memberId).then((index) => {
      if (!host.isConnected) return;
      state.index = index;
      renderBible(state, host);
    }, (error) => {
      body.replaceChildren(el('p', 'b-err', `${messageFor(error.code)}請下拉重新整理頁面再試一次。`));
    });
    return;
  }

  const body = el('div', 'b-body');
  if (state.view === 'search') body.append(searchView(state, host));
  else if (state.view === 'marks') body.append(marksView(state, host));
  else if (state.view === 'recent') body.append(recentView(state, host));
  else if (state.view === 'progress') body.append(progressView(state, host));
  else if (state.step === 'books') body.append(booksView(state, host));
  else if (state.step === 'chapters') body.append(chaptersView(state, host));
  else {
    const cached = state.loadedBook?.id === state.bookId ? state.loadedBook : null;
    const draw = (book) => (state.step === 'verses'
      ? versesView(state, host, book)
      : readView(state, host, book));
    if (!cached) {
      body.append(el('p', 'b-empty', '經文載入中…'));
      shell(host, state, body);
      loadBook(state.bookId, state.memberId).then(
        (book) => {
          if (!host.isConnected || state.view !== 'browse' || (state.step !== 'verses' && state.step !== 'read')) return;
          body.replaceChildren(draw(book));
          landOnVerse(state, body);
        },
        (error) => body.replaceChildren(el('p', 'b-err', `${messageFor(error.code)}請下拉重新整理再試一次。`)),
      );
      return;
    }
    body.append(draw(cached));
  }
  shell(host, state, body);
  landOnVerse(state, body);
}

// 第三參數讓主畫面那張「今日讀經」卡直接落在計畫這一頁，不用會友再找分頁。
export function bibleSection(onExit, memberId, startView) {
  const host = el('div', 'bible-host');
  const state = makeState(onExit, memberId, startView);
  renderBible(state, host);
  return host;
}

// 推播用的 Service Worker。只做兩件事：收到推播時顯示一則通知、按通知時回到 App。
// 不攔任何 fetch、不暫存任何檔案，所以既有的頁面行為跟以前完全一樣。
//
// 教會這一邊送的是「沒有內文的推播」（data-less push）：推播服務不經教會的伺服器
// 傳任何文字，所以這裡顯示的是固定的一句「有新消息」，內容仍要打開 App 才看得到。
// 這麼做是因為要顯示公告文字就得把內文加密塞進推播裡，而推播服務會暫存那份內文;
// 教會的公告、代禱與活動不適合那樣走。
const SELF = '/';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    try {
      await self.registration.showNotification('基督教葡萄園福音教會', {
        tag: 'vineyard-notice',
        title: '基督教葡萄園福音教會',
        body: '教會發布了一則新消息，打開 App 就能看內容。',
        icon: '/assets/icons/icon-192.png',
        badge: '/assets/icons/icon-maskable-512.png',
        data: { url: SELF },
      });
    } catch (error) {
      // 手機那一邊把通知關掉之後，這裡會失敗。送不到是手機的狀態，
      // 不是教會可以決定的，所以只留一行，不驚動任何人。
      console.warn('push_notification_failed', error && error.name);
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = event.notification.data?.url ?? SELF;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.navigate(target).catch(() => {});
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});

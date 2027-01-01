const CACHE_NAME = 'todo-app-v12';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('push', event => {
  let payload = {
    title: 'To-Do · Friday',
    body: 'You have a new update ready in To-Do.',
    tag: 'todo-update',
    url: './?tab=focus',
    tab: 'focus',
    jobId: '',
    taskId: ''
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = Object.assign(payload, parsed);
      }
    } catch (e) {
      try {
        const txt = event.data.text();
        if (txt) payload.body = txt;
      } catch (e2) {}
    }
  }

  const showPromise = self.registration.showNotification(payload.title || 'To-Do', {
    body: payload.body || '',
    icon: './apple-touch-icon.png',
    badge: './icon-192.png',
    tag: payload.tag || 'todo-update',
    renotify: true,
    data: {
      url: payload.url || './',
      tab: payload.tab || 'focus',
      jobId: payload.jobId || '',
      taskId: payload.taskId || ''
    }
  });

  const notifyClients = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    list.forEach(client => {
      try { client.postMessage({ type: 'PUSH_RECEIVED', payload }); } catch (e) {}
    });
  });

  event.waitUntil(Promise.all([showPromise, notifyClients]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = data.url || './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client && 'focus' in client) {
          try {
            client.postMessage({
              type: 'PUSH_OPEN',
              tab: data.tab || 'focus',
              jobId: data.jobId || '',
              taskId: data.taskId || ''
            });
          } catch (e) {}
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept Apps Script API requests
  if (url.hostname.includes('script.google.com') || url.hostname.includes('googleusercontent.com')) {
    return;
  }

  // Cache Google Fonts with stale-while-revalidate so typography works offline after first load
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req).then(cached => {
          const net = fetch(req).then(res => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
          return cached || net;
        })
      )
    );
    return;
  }

  // Same-origin HTML navigation: Network-First so app updates apply immediately, fallback to cache offline
  if (url.origin === self.location.origin) {
    const isHtml = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');
    if (isHtml) {
      event.respondWith(
        caches.open(CACHE_NAME).then(cache =>
          fetch(req, { cache: 'no-cache' }).then(res => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(() => cache.match(req).then(c => c || cache.match('./index.html')))
        )
      );
      return;
    }

    // Icons & manifest: Cache-First with background refresh
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(req).then(cached => {
          const net = fetch(req).then(res => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
          return cached || net;
        })
      )
    );
  }
});

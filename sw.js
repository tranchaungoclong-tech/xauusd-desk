/* Iris XAUUSD — service worker riêng: Web Push (office-push, channel=iris) + cache shell nhẹ.
   PWA standalone (iOS 16.4+ thêm vào màn hình chính) + push -> showNotification,
   bấm thông báo mở Iris Terminal. Subscription của Iris tách khỏi văn phòng
   vì khác scope (/xauusd-desk/ vs /Online-3D-office/). */
'use strict';

var CACHE = 'iris-xauusd-v30-weakline';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(SHELL); })
      .catch(function () { /* thiếu file nào cũng không chặn cài đặt */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* Network-first cho trang (luôn lấy bản mới khi có mạng), cache-first cho icon/manifest.
   Không cache dữ liệu giá ngoài (Binance/gold-api). */
self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});

self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  var title = data.title || 'Iris XAUUSD — có entry mới';
  var options = {
    body: data.body || 'Mở Iris Terminal để xem entry/SL/TP.',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: data.tag || 'iris-entry',
    renotify: true,
    timestamp: Date.now(),
    data: { url: data.url || './index.html' }
  };
  /* iOS yêu cầu mọi push đều hiện thông báo (userVisibleOnly) — luôn showNotification.
     Lọc channel office/iris nằm ở worker, không lọc câm ở đây. */
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || './index.html';
  var targetUrl = new URL(target, self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var client = clients[i];
        if (client.url.indexOf(self.registration.scope) === 0 && 'focus' in client) {
          if ('navigate' in client) client.navigate(targetUrl).catch(function () {});
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

/* Trình duyệt xoay subscription (hiếm): đăng ký lại và báo trang đang mở cập nhật server. */
self.addEventListener('pushsubscriptionchange', function (event) {
  var options = event.oldSubscription && event.oldSubscription.options;
  if (!options) return;
  event.waitUntil(
    self.registration.pushManager.subscribe(options).then(function (sub) {
      return self.clients.matchAll({ type: 'window' }).then(function (clients) {
        clients.forEach(function (client) {
          client.postMessage({ type: 'iris-push-resubscribe', subscription: sub.toJSON() });
        });
      });
    }).catch(function () {})
  );
});

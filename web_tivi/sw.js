// Bản lưu tạm để mở lại nhanh; đổi VER mỗi lần phát hành để máy tự lấy bản mới.
var VER = 'tivi-web-3';
var FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/shim-note.js', 'js/shim-cam.js', 'js/remote.js', 'js/lunar.js', 'js/native.js', 'img/wallpaper.jpg', 'channels.js', 'ghichu.html', 'truyentep.html', 'vendor/firebase-compat.js', 'icons/icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(VER).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) { var c = r.clone(); caches.open(VER).then(function (x) { x.put(e.request, c); }); return r; }).catch(function () { return caches.match(e.request); }));
});

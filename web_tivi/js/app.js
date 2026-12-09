/* Tivi cho Windows (bản web) - dựa trên app TV Android (android_tivi). Không dùng module để mở được cả bằng file://. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var HOUR = 3600e3, DAY = 24 * HOUR, TRASH_MS = 30 * DAY;
  var KEEP_OPTS = [['1 giờ', HOUR], ['1 ngày', DAY], ['3 ngày', 3 * DAY], ['7 ngày', 7 * DAY], ['1 tháng', 30 * DAY], ['Vĩnh viễn', -1]];

  function el(tag, props, kids) {
    var e = document.createElement(tag);
    for (var k in (props || {})) { if (k === 'text') e.textContent = props[k]; else if (k === 'onclick') e.onclick = props[k]; else e.setAttribute(k, props[k]); }
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  var tt = null;
  function toast(m) { var t = $('toast'); t.textContent = m; t.style.opacity = '1'; clearTimeout(tt); tt = setTimeout(function () { t.style.opacity = '0'; }, 2200); }
  function modal(node) { var m = $('modal'); m.innerHTML = ''; m.appendChild(node); m.hidden = false; m.onclick = function (e) { if (e.target === m) closeModal(); }; }
  function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- thanh dưới + chuyển trang ---------- */
  var PANES = [['home', 'Home', '🏠'], ['tv', 'TV', '📺'], ['yt', 'YouTube', '▶️'], ['web', 'Trình duyệt', '🌐'], ['note', 'Ghi chú', '📝'], ['xfer', 'Truyền tệp', '📡'], ['settings', 'Cài đặt', '⚙️'], ['files', 'Tệp', '📂']];
  var BAR = ['tv', 'yt', 'web', 'note', 'xfer', 'settings', 'files', 'home'];   // thứ tự thanh dưới (gần giống app Android)
  var cur = 'home', built = {};
  function show(id) {
    if (cur === 'note' && id !== 'note') post('noteFrame', { tv: 'noteFlush' });
    cur = id;
    PANES.forEach(function (p) { $('p-' + p[0]).classList.toggle('on', p[0] === id); });
    Array.prototype.forEach.call($('bar').querySelectorAll('button[data-p]'), function (b) { b.classList.toggle('on', b.dataset.p === id); });
    if (!built[id]) { built[id] = true; if (builders[id]) builders[id](); }
    if (id === 'files') renderFiles();
    if (id === 'note') post('noteFrame', { tv: 'noteShowList' });
    try { location.hash = id; } catch (e) {}
  }
  function post(frameId, msg) { var f = $(frameId); if (f && f.contentWindow) f.contentWindow.postMessage(msg, '*'); }
  function buildBar() {
    var bar = $('bar');
    BAR.forEach(function (id) {
      var p = PANES.filter(function (x) { return x[0] === id; })[0];
      bar.appendChild(el('button', { 'data-p': p[0], text: p[1], onclick: function () { show(p[0]); } }));
    });
    bar.appendChild(el('span', { 'class': 'sp' }));
    bar.appendChild(el('button', { text: '⛶ Toàn màn hình', onclick: function () { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () {}); } }));
    bar.appendChild(offButton());
    bar.appendChild(el('button', { text: '⟳ Cập nhật', onclick: updateApp }));
  }
  // Nút OFF: nhấn = tắt màn hình (chỉ bản Windows); giữ 2 giây = mở mục Cài đặt (menu nguồn), như app Android
  function offButton() {
    var b = el('button', { text: '⏻ OFF', title: 'Nhấn: tắt màn hình. Giữ 2 giây: mở Cài đặt nguồn' });
    var pressT = null, longDone = false;
    b.addEventListener('pointerdown', function () { longDone = false; clearTimeout(pressT); pressT = setTimeout(function () { longDone = true; show('settings'); }, 2000); });
    b.addEventListener('pointerup', function () { clearTimeout(pressT); });
    b.addEventListener('pointerleave', function () { clearTimeout(pressT); });
    b.addEventListener('click', function () {
      if (longDone) return;
      if (window.TiviNative && TiviNative.available) TiviNative.call('screen.off').catch(function (e) { toast('Lỗi: ' + e.message); });
      else toast('Tắt màn hình chỉ có trên bản Windows (Tivi.exe)');
    });
    return b;
  }
  function updateApp() {
    if (window.TiviNative && TiviNative.available) {
      TiviNative.call('update.open').then(function () { toast('Đã mở trang tải bản mới. Giải nén đè lên thư mục cũ.'); }).catch(function (e) { toast('Lỗi: ' + e.message); });
      return;
    }
    if (location.protocol === 'file:') {
      var d = el('div', { 'class': 'dlg' }, [el('h3', { text: 'Cập nhật' }),
        el('p', { text: 'Đang mở từ tệp trên máy. Tải bản mới nhất (.zip), giải nén đè lên thư mục cũ.' }),
        el('a', { href: 'https://github.com/trinhconghau22111999-arch/cha/releases/latest/download/Tivi-Windows-Web.zip', target: '_blank', rel: 'noopener', text: 'Tải Tivi-Windows-Web.zip' })]);
      modal(d); return;
    }
    var p = (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) ? navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }) : Promise.resolve();
    p.then(function () { return window.caches ? caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }) : 0; })
      .then(function () { toast('Đang tải bản mới...'); setTimeout(function () { location.reload(); }, 400); });
  }

  /* ---------- Home ---------- */
  function tickClock() {
    var d = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    $('clock').textContent = p2(d.getHours()) + ':' + p2(d.getMinutes());
    var days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
    $('date').textContent = days[d.getDay()] + ', ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function buildTiles() {
    PANES.slice(1).forEach(function (p) {
      var b = el('button', { 'class': 'tile', onclick: function () { show(p[0]); } }, [el('i', { text: p[2] }), document.createTextNode(p[1])]);
      $('tiles').appendChild(b);
    });
  }

  var builders = {};

  /* ---------- TV: kênh truyền hình ---------- */
  builders.tv = function () {
    var root = $('p-tv'), groups = (window.TV_CHANNELS || {}).groups || [];
    function list() {
      root.innerHTML = '';
      var w = el('div', { 'class': 'wrap' }, [el('h2', { text: 'Truyền hình' })]);
      var c = el('div', { 'class': 'chips' });
      groups.forEach(function (g, i) { c.appendChild(el('button', { 'class': 'chip', text: g.name, onclick: function () { chans(i); } })); });
      w.appendChild(c); root.appendChild(w);
    }
    function chans(gi) {
      var g = groups[gi]; root.innerHTML = '';
      var w = el('div', { 'class': 'wrap' }, [el('div', { 'class': 'row' }, [el('button', { 'class': 'btn sec', text: '← Quay lại', onclick: list }), el('h2', { text: g.name })])]);
      var c = el('div', { 'class': 'chips' });
      g.channels.forEach(function (ch) { c.appendChild(el('button', { 'class': 'chip', text: ch.name, onclick: function () { play(gi, ch); } })); });
      w.appendChild(c); root.appendChild(w);
    }
    function play(gi, ch) {
      root.innerHTML = '';
      var f = el('div', { 'class': 'frame' }, [
        el('div', { 'class': 'row' }, [el('button', { 'class': 'btn sec', text: '← Kênh', onclick: function () { chans(gi); } }), el('b', { text: ch.name }), el('span', { 'class': 'sp', style: 'flex:1' }),
          el('a', { 'class': 'btn', href: ch.url, target: '_blank', rel: 'noopener', style: 'display:flex;align-items:center;text-decoration:none', text: 'Mở tab mới ↗' })]),
        el('div', { 'class': 'note', text: 'Nếu khung trống: trang kênh không cho nhúng vào ứng dụng, bấm "Mở tab mới".' }),
        el('iframe', { src: ch.url, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: '' })]);
      root.appendChild(f);
    }
    list();
  };

  /* ---------- YouTube ---------- */
  function ytId(s) {
    s = s.trim();
    var m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(s) || /^([A-Za-z0-9_-]{11})$/.exec(s);
    return m ? m[1] : null;
  }
  builders.yt = function () {
    var root = $('p-yt'), inp = el('input', { type: 'text', placeholder: 'Dán link YouTube hoặc gõ từ khoá tìm kiếm...' });
    var holder = el('div', { style: 'flex:1;position:relative' });
    function go() {
      var v = inp.value.trim(); if (!v) return;
      var id = ytId(v);
      if (id) {
        holder.innerHTML = '';
        var yf = el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&enablejsapi=1', allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowfullscreen: '', style: 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#000' });
        yf.onload = function () { try { yf.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch (e) {} };
        holder.appendChild(yf);
      } else { window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent(v), '_blank', 'noopener'); }
    }
    inp.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    root.appendChild(el('div', { 'class': 'frame' }, [el('div', { 'class': 'row' }, [inp, el('button', { 'class': 'btn', text: 'Phát / Tìm', onclick: go })]),
      el('div', { 'class': 'note', text: 'Link video thì phát ngay trong ứng dụng; từ khoá thì mở trang tìm kiếm YouTube ở tab mới (YouTube không cho nhúng trang tìm kiếm). Muốn tự bỏ qua quảng cáo: cài tiện ích trong thư mục extension (xem README).' }), holder]));
  };

  /* ---------- Trình duyệt ---------- */
  builders.web = function () {
    var root = $('p-web'), inp = el('input', { type: 'text', placeholder: 'Nhập địa chỉ trang web...' });
    var fr = el('iframe', { src: 'about:blank', allow: 'fullscreen; clipboard-write' }), marks = ls('tv_marks', []);
    function norm(u) { u = u.trim(); if (!u) return ''; if (/^[a-z]+:\/\//i.test(u)) return u; if (/^[^\s]+\.[^\s]{2,}$/.test(u)) return 'https://' + u; return 'https://www.google.com/search?igu=1&q=' + encodeURIComponent(u); }
    function go(u) { u = norm(u || inp.value); if (!u) return; inp.value = u; fr.src = u; }
    function bm() { var d = el('div', { 'class': 'dlg' }, [el('h3', { text: '★ Dấu trang' })]); if (!marks.length) d.appendChild(el('p', { text: 'Chưa có dấu trang.' }));
      marks.forEach(function (u, i) { d.appendChild(el('div', { 'class': 'row' }, [el('button', { 'class': 'opt', text: u, style: 'margin:0', onclick: function () { closeModal(); go(u); } }), el('button', { 'class': 'fbtn', text: 'Xoá', onclick: function () { marks.splice(i, 1); lsSet('tv_marks', marks); bm(); } })])); }); modal(d); }
    inp.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    root.appendChild(el('div', { 'class': 'frame' }, [el('div', { 'class': 'row' }, [
      el('button', { 'class': 'btn sec', text: 'Đi', onclick: function () { go(); } }), inp,
      el('button', { 'class': 'btn sec', text: '☆ Lưu', onclick: function () { var u = inp.value.trim(); if (u && marks.indexOf(u) < 0) { marks.push(u); lsSet('tv_marks', marks); toast('Đã lưu dấu trang'); } } }),
      el('button', { 'class': 'btn sec', text: '★ Dấu trang', onclick: bm }),
      el('button', { 'class': 'btn', text: 'Tab mới ↗', onclick: function () { var u = norm(inp.value); if (u) window.open(u, '_blank', 'noopener'); } })]),
      el('div', { 'class': 'note', text: 'Nhiều trang (Google, Facebook, Zalo...) không cho nhúng vào khung: dùng "Tab mới".' }), fr]));
  };

  /* ---------- lưu tệp: IndexedDB ---------- */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (ok, err) {
      var r = indexedDB.open('tivi_web', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { err(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, err) { var t = d.transaction('files', mode), s = t.objectStore('files'), out = fn(s); t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : out); }; t.onerror = t.onabort = function () { err(t.error); }; }); }); }
  function allFiles() { return tx('readonly', function (s) { return s.getAll(); }); }
  function putFile(f) { return tx('readwrite', function (s) { s.put(f); }); }
  function delFile(id) { return tx('readwrite', function (s) { s.delete(id); }); }
  function keepMs() { return ls('tv_keep_ms', HOUR); }
  function sweep() {
    return allFiles().then(function (fs) {
      var now = Date.now(), keep = keepMs(), jobs = [];
      fs.forEach(function (f) {
        if (f.trashedAt) { if (now - f.trashedAt > TRASH_MS) jobs.push(delFile(f.id)); }
        else if (keep !== -1 && f.time < now - keep) { f.trashedAt = now; jobs.push(putFile(f)); }   // hết hạn: vào thùng rác
      });
      return Promise.all(jobs);
    }).catch(function () {});
  }
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function fmtTime(t) { var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; }; return p(d.getDate()) + '-' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + 'h' + p(d.getMinutes()); }
  function remain(f) {
    var k = keepMs(); if (k === -1) return 'giữ vĩnh viễn';
    var ms = k - (Date.now() - f.time); if (ms <= 0) return 'sắp xoá';
    return ms > DAY ? 'còn ' + Math.ceil(ms / DAY) + ' ngày' : ms > HOUR ? 'còn ' + Math.ceil(ms / HOUR) + ' giờ' : 'còn ' + Math.max(1, Math.round(ms / 60000)) + ' phút';
  }
  function openFile(f) {
    var url = URL.createObjectURL(f.blob);
    if (/^(image|video|audio)\//.test(f.mime) || f.mime === 'application/pdf' || f.mime === 'text/plain') window.open(url, '_blank');
    else { var a = el('a', { href: url, download: f.name }); document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function chooseKeep() {
    var d = el('div', { 'class': 'dlg' }, [el('h3', { text: 'Xoá tất cả tệp sau bao lâu?' })]);
    KEEP_OPTS.forEach(function (o) { d.appendChild(el('button', { 'class': 'opt' + (o[1] === keepMs() ? ' cur' : ''), text: o[0], onclick: function () { lsSet('tv_keep_ms', o[1]); closeModal(); renderFiles(); } })); });
    modal(d);
  }
  var inTrash = false;
  function renderFiles() {
    var root = $('p-files');
    sweep().then(allFiles).then(function (fs) {
      root.innerHTML = '';
      var live = fs.filter(function (f) { return !f.trashedAt; }).sort(function (a, b) { return b.time - a.time; });
      var trash = fs.filter(function (f) { return f.trashedAt; }).sort(function (a, b) { return b.trashedAt - a.trashedAt; });
      var label = KEEP_OPTS.filter(function (o) { return o[1] === keepMs(); })[0][0];
      if (inTrash) {
        root.appendChild(el('div', { 'class': 'fh' }, [el('button', { 'class': 'fbtn', text: '← Tệp', onclick: function () { inTrash = false; renderFiles(); } }), el('b', { text: 'Thùng rác (' + trash.length + ') · tự dọn sau 30 ngày' }), el('span', { 'class': 'sp' }),
          el('button', { 'class': 'fbtn red', text: 'Xoá tất cả', onclick: function () { Promise.all(trash.map(function (f) { return delFile(f.id); })).then(renderFiles); } })]));
        if (!trash.length) root.appendChild(el('div', { 'class': 'empty', text: 'Thùng rác trống' }));
        trash.forEach(function (f) { root.appendChild(row(f, [el('button', { 'class': 'fbtn', text: 'Khôi phục', onclick: function () { f.trashedAt = 0; f.time = Date.now(); putFile(f).then(renderFiles); } }), el('button', { 'class': 'fbtn red', text: 'Xoá hẳn', onclick: function () { delFile(f.id).then(renderFiles); } })], 'đã xoá ' + fmtTime(f.trashedAt))); });
        return;
      }
      root.appendChild(el('div', { 'class': 'fh' }, [el('b', { text: 'Tổng tệp: ' + live.length }), el('button', { 'class': 'fbtn', text: 'Cài đặt thời gian xoá: ' + label, onclick: chooseKeep }), el('span', { 'class': 'sp' }),
        el('button', { 'class': 'fbtn', text: '🗑 Thùng rác (' + trash.length + ')', onclick: function () { inTrash = true; renderFiles(); } })]));
      if (!live.length) root.appendChild(el('div', { 'class': 'empty', text: 'Chưa có tệp nào. Gửi tệp từ điện thoại bằng mã 221199 (mục Truyền tệp).' }));
      live.forEach(function (f) { root.appendChild(row(f, [el('button', { 'class': 'fbtn', text: 'Tải về', onclick: function () { var u = URL.createObjectURL(f.blob), a = el('a', { href: u, download: f.name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); } }),
        el('button', { 'class': 'fbtn red', text: 'Xoá', onclick: function () { f.trashedAt = Date.now(); putFile(f).then(renderFiles); } })], fmtSize((f.blob && f.blob.size) || 0) + ' · ' + fmtTime(f.time) + ' · ' + remain(f))); });
    }).catch(function () { root.innerHTML = ''; root.appendChild(el('div', { 'class': 'empty', text: 'Trình duyệt không cho lưu tệp (chế độ riêng tư?).' })); });
  }
  function row(f, btns, sub) {
    var left = /^image\//.test(f.mime) ? (function () { var i = el('img'); i.src = URL.createObjectURL(f.blob); i.onload = function () { URL.revokeObjectURL(i.src); }; return i; })() : el('span', { text: '📄', style: 'font-size:30px;width:44px;text-align:center' });
    return el('div', { 'class': 'frow' }, [left, el('div', { 'class': 'nm', onclick: function () { openFile(f); } }, [el('div', { text: f.name }), el('small', { text: sub })])].concat(btns));
  }

  /* ---------- thư từ các khung con ---------- */
  window.addEventListener('message', function (e) {
    var m = e.data || {};
    if (m.tvAd === 'offset?') {          // tiện ích bỏ qua quảng cáo trong khung YouTube hỏi vị trí khung để bấm đúng chỗ
      var fs = document.querySelectorAll('iframe');
      for (var i = 0; i < fs.length; i++) if (fs[i].contentWindow === e.source) { var r = fs[i].getBoundingClientRect(); e.source.postMessage({ tvAd: 'offset', left: r.left, top: r.top }, '*'); break; }
    } else if (m.tv === 'remote') { if (window.Remote) window.Remote.handle(m.json); }
    else if (m.tv === 'file' && m.blob) {
      putFile({ id: m.id, name: m.name, mime: m.mime || 'application/octet-stream', blob: m.blob, time: Date.now(), trashedAt: 0 }).then(function () { toast('📥 Đã nhận: ' + m.name); if (cur === 'files') renderFiles(); });
    } else if (m.tv === 'toast') toast(m.msg);
    else if (m.tv === 'goHome') show('home');
    else if (m.tv === 'showTransfer') show('xfer');
  });

  /* ---------- nút Lùi / Home từ điện thoại ---------- */
  window.TvApp = {
    back: function () {
      if (!$('modal').hidden) { closeModal(); return; }
      if (cur === 'files' && inTrash) { inTrash = false; renderFiles(); return; }
      if (cur === 'note') { post('noteFrame', { tv: 'noteShowList' }); }
      if (cur !== 'home') show('home');
    },
    home: function () { closeModal(); show('home'); },
    // Lưu một ảnh/tệp vào mục Tệp (dùng cho ảnh chụp một phần trên bản Windows)
    saveFile: function (blob, name, mime) {
      var f = { id: 'f' + Date.now() + Math.random().toString(36).slice(2, 6), name: name, mime: mime, blob: blob, size: blob.size, time: Date.now() };
      return putFile(f).then(function () { toast('Đã lưu vào Tệp: ' + name); if (cur === 'files') renderFiles(); });
    }
  };

  /* ---------- khởi động ---------- */
  buildBar(); buildTiles(); tickClock(); setInterval(tickClock, 15000);
  $('noteFrame').addEventListener('load', function () { if (cur === 'note') post('noteFrame', { tv: 'noteShowList' }); });
  // Truyền tệp phải nạp sẵn để luôn nhận được tệp (như dịch vụ chạy ngầm trên TV)
  built.xfer = true;
  sweep(); setInterval(sweep, 60000);
  var start = (location.hash || '').replace('#', '');
  show(PANES.some(function (p) { return p[0] === start; }) ? start : 'home');
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
})();

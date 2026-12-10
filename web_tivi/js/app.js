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
  function modal(node) { var m = $('modal'); m.innerHTML = ''; m.appendChild(node); m.hidden = false; m.onclick = function (e) { if (e.target === m) closeModal(); }; syncView(); }
  function closeModal() { $('modal').hidden = true; $('modal').innerHTML = ''; syncView(); }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ---------- thanh dưới + chuyển trang (giống thanh dưới app TV Android) ---------- */
  var PANES = [['home', 'Home', '🏠'], ['tv', 'TV', '📺'], ['yt', 'YouTube', '▶️'], ['web', 'Trình duyệt', '🌐'], ['note', 'Ghi chú', '📝'], ['xfer', 'Truyền tệp', '📡'], ['files', 'Tệp', '📂']];
  var CLS = { tv: 'b-tv', yt: 'b-yt', web: 'b-web', note: 'b-note', files: 'b-files' };
  var cur = 'home', built = {}, btns = {}, tvBackFn = null;
  var YT_HOME = 'https://www.youtube.com/?hl=vi&gl=VN&persist_hl=1', ytLoaded = false, webLoaded = false, webInput = null;
  /* ---- khung WebView2 riêng của Tivi.exe (YouTube / Trình duyệt / TV): trang thật như WebView trên Android ---- */
  function NATIVE() { return !!(window.TiviNative && TiviNative.available); }
  function noop() {}
  var want = null;                      // khung native cần hiện cho mục đang mở: {name, top, url}
  function setView(w) { want = w; syncView(); }
  function syncView(pause) {
    if (!NATIVE()) return;
    var overlay = menuOpen() || !$('modal').hidden;     // Menu / hộp thoại là HTML nên khung native phải nhường chỗ
    if (want && !overlay) { var w = want; want = { name: w.name, top: w.top }; shown = w.name; TiviNative.call('view.show', w).catch(noop); }
    else { shown = null; TiviNative.call('view.hide', { pause: !!pause && !want }).catch(noop); }
  }
  var shown = null;                     // khung native đang hiện (remote.js dựa vào đây để chuyển lệnh điện thoại sang khung đó)
  window.NativeViewActive = function () { return shown; };
  function webTop() { var r = $('p-web').querySelector('.brchrome') || $('p-web').querySelector('.row'); return r ? Math.ceil(r.getBoundingClientRect().bottom) + 2 : 56; }
  function enterPane(id) {
    if (!NATIVE()) return;
    if (id === 'yt') { setView({ name: 'yt', top: 0, url: ytLoaded ? undefined : YT_HOME }); ytLoaded = true; }
    else if (id === 'web') { var a = brActive(); setView(a ? { name: a.slot, top: webTop() } : null); }
  }
  function show(id) {
    if (cur === 'note' && id !== 'note') post('noteFrame', { tv: 'noteFlush' });
    if (cur === 'tv' && id !== 'tv' && tvBackFn) tvBackFn(true);       // rời TV: dừng kênh, về Chọn Kênh
    if (NATIVE() && cur !== id) { want = null; syncView(true); }       // rời mục có khung native: tạm dừng video
    cur = id; closeMenu(); if (id !== 'files') hlFile = null;
    PANES.forEach(function (p) { $('p-' + p[0]).classList.toggle('on', p[0] === id); });
    Object.keys(btns).forEach(function (k) { btns[k].classList.toggle('on', k === id); });
    if (!built[id]) { built[id] = true; if (builders[id]) builders[id](); }
    if (id === 'files') renderFiles();
    if (id === 'note') post('noteFrame', { tv: 'noteShowList' });
    enterPane(id);
    try { location.hash = id; } catch (e) {}
  }
  function post(frameId, msg) { var f = $(frameId); if (f && f.contentWindow) f.contentWindow.postMessage(msg, '*'); }

  // Bấm lại nút đang mở: về trang chủ của mục đó (như Android)
  function onMode(id) { if (cur === id) { if (id === 'tv' && tvBackFn) tvBackFn(true); else if (id === 'files') { inTrash = false; renderFiles(); } else if (id === 'yt' && NATIVE()) setView({ name: 'yt', top: 0, url: YT_HOME }); return; } show(id); if (id === 'tv' && tvBackFn) tvBackFn(true); }

  function gbtn(text, cls, fn) { var b = el('button', { 'class': cls || '', text: text }); b.onclick = fn; return b; }
  var HIDE_KEY = 'tv_hidden_bar';
  function hiddenSet() { return ls(HIDE_KEY, []); }
  var BAR_NAMES = ['Menu', 'TV', 'YouTube', 'Trình duyệt', 'Ghi chú', 'Cài đặt', 'Tệp', 'Home', 'Cập nhật', '← (Thoát)', 'Bàn phím', 'X', 'OFF'];
  var RIGHT_NAMES = ['Pin', 'Giờ', 'Ngày dương', 'Âm lịch'];
  var barEls = {}, stEls = {};
  function applyBarVisibility() {
    var h = hiddenSet();
    Object.keys(barEls).forEach(function (n) { barEls[n].hidden = n !== 'X' && h.indexOf(n) >= 0; });
    RIGHT_NAMES.forEach(function (n) { stEls[n].hidden = h.indexOf(n) >= 0; });
  }
  function buildBar() {
    var bar = $('bar'), grp = el('div', { 'class': 'grp' });
    function add(name, node) { barEls[name] = node; grp.appendChild(node); }
    add('Menu', gbtn('Menu', 'b-menu', toggleMenu)); btns.menu = barEls.Menu;
    add('TV', gbtn('TV', 'b-tv', function () { onMode('tv'); })); btns.tv = barEls.TV;
    add('YouTube', gbtn('YouTube', 'b-yt', function () { onMode('yt'); })); btns.yt = barEls.YouTube;
    add('Trình duyệt', gbtn('Trình duyệt', 'b-web', function () { onMode('web'); })); btns.web = barEls['Trình duyệt'];
    add('Ghi chú', gbtn('Ghi chú', 'b-note', function () { onMode('note'); })); btns.note = barEls['Ghi chú'];
    add('Cài đặt', gbtn('Cài đặt', '', openSettings));
    add('Tệp', gbtn('Tệp', 'b-files', function () { onMode('files'); })); btns.files = barEls['Tệp'];
    add('Home', gbtn('Home', '', function () { window.TvApp.home(); }));
    add('Cập nhật', gbtn('Cập nhật', '', updateApp));
    var back = gbtn('', '', function () { window.TvApp.back(); }); back.setAttribute('aria-label', 'Thoát'); back.title = 'Thoát';
    back.appendChild(el('span', { 'class': 'arrow' })); add('← (Thoát)', back);
    bar.appendChild(grp);
    var st = el('div', { 'class': 'st' });
    RIGHT_NAMES.forEach(function (n) { stEls[n] = el('span'); st.appendChild(stEls[n]); });
    bar.appendChild(st);
    var kb = gbtn('⌨', 'b-kb', openKeyboard); kb.title = 'Bàn phím'; barEls['Bàn phím'] = kb; bar.appendChild(kb);
    var x = gbtn('X', 'b-x', function () { confirmExit(); }); barEls.X = x; bar.appendChild(x);
    holdPress(x, 1000, showBarToggleDialog);           // nhấn giữ 1 giây: bảng Ẩn/hiện nút (như Android)
    var off = gbtn('OFF', 'b-off', function () { lockScreen(); }); barEls.OFF = off; bar.appendChild(off);
    holdPress(off, 1000, showPowerDialog);             // nhấn giữ 1 giây: bảng tắt nguồn
    applyBarVisibility();
  }
  // nhấn thường = onclick; nhấn giữ đủ ms = fn (và bỏ click đi kèm)
  function holdPress(b, ms, fn) {
    var t = null, held = false;
    b.addEventListener('pointerdown', function () { held = false; clearTimeout(t); t = setTimeout(function () { held = true; fn(); }, ms); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { b.addEventListener(ev, function () { clearTimeout(t); }); });
    b.addEventListener('click', function (e) { if (held) { held = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }

  /* ---- pin / giờ / ngày / âm lịch ở góc phải thanh dưới ---- */
  var batt = null;
  function battText() {
    if (!batt) return '';
    var pct = Math.round(batt.level * 100);
    return (batt.charging ? 'sạc ' : '') + 'Pin ' + pct + '%';
  }
  function tickStatus() {
    var d = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    stEls['Pin'].textContent = battText();
    stEls['Giờ'].textContent = p2(d.getHours()) + ':' + p2(d.getMinutes());
    var dow = d.getDay() === 0 ? 'CN' : 'T' + (d.getDay() + 1);
    stEls['Ngày dương'].textContent = dow + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    try { var l = window.solarToLunar(d.getDate(), d.getMonth() + 1, d.getFullYear()); stEls['Âm lịch'].textContent = 'ÂL ' + l[0] + '/' + l[1] + (l[3] === 1 ? ' nhuận' : ''); } catch (e) {}
  }
  function initBattery() {
    if (!navigator.getBattery) return;
    navigator.getBattery().then(function (b) { batt = b; ['levelchange', 'chargingchange'].forEach(function (ev) { b.addEventListener(ev, tickStatus); }); tickStatus(); }).catch(function () {});
  }

  /* ---- Menu: danh sách mục (thay cho danh sách ứng dụng Android) ---- */
  function menuOpen() { return !$('menu').hidden; }
  function closeMenu() { var was = menuOpen(); $('menu').hidden = true; if (btns.menu) btns.menu.classList.remove('on'); if (was) syncView(); }
  function toggleMenu() {
    if (menuOpen()) { closeMenu(); return; }
    var m = $('menu'), t = el('div', { 'class': 'tiles' });
    PANES.slice(1).forEach(function (p) { t.appendChild(el('button', { 'class': 'tile', onclick: function () { show(p[0]); } }, [el('i', { text: p[2] }), document.createTextNode(p[1])])); });
    m.innerHTML = ''; m.classList.toggle('apps', NATIVE());
    if (NATIVE()) {
      t.className = 'tiles mini';
      var grid = el('div', { 'class': 'appgrid' }, [el('div', { 'class': 'hint', text: 'Đang đọc danh sách ứng dụng...' })]);
      m.appendChild(el('div', { 'class': 'menubox' }, [t, grid]));
      loadApps(grid);
    } else m.appendChild(t);
    m.onclick = function (e) { if (e.target === m) closeMenu(); };
    m.hidden = false; btns.menu.classList.add('on'); syncView();
  }
  /* Menu trên Windows: ứng dụng trong Start Menu, có biểu tượng, chạm một lần là mở */
  function loadApps(grid) {
    TiviNative.call('apps.list', {}).then(function (r) {
      grid.innerHTML = '';
      var list = (r && r.apps) || [], queue = [];
      if (!list.length) { grid.appendChild(el('div', { 'class': 'hint', text: 'Không tìm thấy ứng dụng nào trong Start Menu.' })); return; }
      list.forEach(function (a) {
        var img = el('img', { 'class': 'aic', alt: '' });
        var b = el('button', { 'class': 'app', title: a.name, onclick: function () {
          TiviNative.call('apps.launch', { id: a.id }).then(function () { toast('Đang mở ' + a.name); closeMenu(); }).catch(function (e) { toast('Lỗi: ' + (e && e.message ? e.message : e)); });
        } }, [img, el('span', { text: a.name })]);
        grid.appendChild(b); queue.push([a.id, img]);
      });
      var i = 0;                                   // nạp biểu tượng lần lượt, không chặn giao diện
      (function next() {
        if (i >= queue.length || !menuOpen()) return;
        var q = queue[i++];
        TiviNative.call('apps.icon', { id: q[0] }).then(function (x) { if (x && x.icon) q[1].src = x.icon; }).catch(function () {}).then(function () { setTimeout(next, 0); });
      })();
    }).catch(function (e) { grid.innerHTML = ''; grid.appendChild(el('div', { 'class': 'hint', text: 'Lỗi đọc danh sách ứng dụng: ' + (e && e.message ? e.message : e) })); });
  }

  /* ---- Cài đặt / Cập nhật / bàn phím / OFF / X ---- */
  function nat(cmd, args, okMsg) {
    if (!window.TiviNative || !TiviNative.available) { toast('Chỉ dùng được trong ứng dụng Tivi.exe'); return Promise.resolve(); }
    return TiviNative.call(cmd, args || {}).then(function (r) { if (okMsg) toast(okMsg); return r; }).catch(function (e) { toast('Lỗi: ' + (e && e.message ? e.message : e)); });
  }
  function openSettings() { if (window.TiviNative && TiviNative.available) nat('settings'); else chooseKeep(); }
  function openKeyboard() { nat('keyboard'); }
  function lockScreen() { nat('power', { action: 'lock' }); }
  function confirmExit() {
    var d = el('div', { 'class': 'dlg game' }, [el('h3', { text: 'Thoát Tivi?' }), el('p', { text: 'Đóng ứng dụng Tivi trên máy này.' }),
      el('button', { 'class': 'opt red', text: 'Thoát', onclick: function () { closeModal(); if (window.TiviNative && TiviNative.available) nat('app.exit'); else window.close(); } }),
      el('button', { 'class': 'opt', text: 'Huỷ', onclick: closeModal })]);
    modal(d);
  }
  function showPowerDialog() {
    function ask(label, action, delay) { return el('button', { 'class': 'opt' + (action === 'shutdown' || action === 'restart' ? ' red' : ''), text: label, onclick: function () { closeModal(); nat('power', { action: action, delay: delay || 0 }, action === 'shutdown' || action === 'restart' ? 'Sẽ thực hiện sau ' + delay + ' giây — bấm "Huỷ hẹn" để dừng' : ''); } }); }
    modal(el('div', { 'class': 'dlg game' }, [el('h3', { text: 'Nguồn' }), ask('Khoá màn hình', 'lock'), ask('Ngủ', 'sleep'), ask('Khởi động lại (5 giây)', 'restart', 5), ask('Tắt máy (5 giây)', 'shutdown', 5),
      el('button', { 'class': 'opt', text: 'Huỷ hẹn tắt/khởi động', onclick: function () { closeModal(); nat('power.cancel', {}, 'Đã huỷ hẹn giờ'); } }),
      el('button', { 'class': 'opt', text: 'Đóng', onclick: closeModal })]));
  }
  function showBarToggleDialog() {
    function render() {
      var h = hiddenSet(), d = el('div', { 'class': 'dlg game' }, [el('h3', { text: 'Ẩn / hiện nút' })]), cols = el('div', { 'class': 'cols' }), l = el('div', null, [el('h4', { text: 'Thanh nút' })]), r = el('div', null, [el('h4', { text: 'Góc phải' })]);
      function row(n) { var off = h.indexOf(n) >= 0; return el('button', { 'class': 'opt' + (off ? ' off' : ''), text: (off ? '○ ' : '● ') + n, onclick: function () { var x = hiddenSet(), i = x.indexOf(n); if (i >= 0) x.splice(i, 1); else x.push(n); lsSet(HIDE_KEY, x); applyBarVisibility(); render(); } }); }
      BAR_NAMES.filter(function (n) { return n !== 'X'; }).forEach(function (n) { l.appendChild(row(n)); });
      RIGHT_NAMES.forEach(function (n) { r.appendChild(row(n)); });
      cols.appendChild(l); cols.appendChild(r); d.appendChild(cols);
      d.appendChild(el('button', { 'class': 'opt', text: 'Xong', onclick: closeModal })); modal(d);
    }
    render();
  }
  var UPDATE_URL = 'https://github.com/trinhconghau22111999-arch/cha/releases/latest/download/Tivi-Windows.zip';
  function updateApp() {
    if (window.TiviNative && TiviNative.available) { nat('update.run', { url: UPDATE_URL }); return; }   // tải, giải nén, tự cài và mở lại (tiến trình: sự kiện 'update')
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

  var builders = {};

  /* ---------- TV: kênh truyền hình (giống TvPane Android: Chọn Kênh -> danh sách kênh -> xem toàn khung) ---------- */
  builders.tv = function () {
    var root = $('p-tv'), groups = (window.TV_CHANNELS || {}).groups || [], level = 0, curG = -1;
    function list() {
      level = 0; curG = -1; root.innerHTML = '';
      if (NATIVE()) { setView(null); TiviNative.call('view.stop', { name: 'tv' }).catch(noop); }
      var w = el('div', { 'class': 'wrap' }, [el('h2', { text: 'Chọn Kênh' })]);
      var c = el('div', { 'class': 'chips' });
      groups.forEach(function (g, i) { c.appendChild(el('button', { 'class': 'chip', text: g.name, onclick: function () { chans(i); } })); });
      w.appendChild(c); root.appendChild(w);
    }
    function chans(gi) {
      var g = groups[gi];
      if (g.channels.length === 1) { curG = gi; play(gi, g.channels[0]); return; }      // đài chỉ có 1 kênh: xem luôn
      level = 1; curG = gi; root.innerHTML = '';
      var w = el('div', { 'class': 'wrap' }, [el('h2', { text: g.name })]);
      var c = el('div', { 'class': 'chips one' });
      g.channels.forEach(function (ch) { c.appendChild(el('button', { 'class': 'chip', text: ch.name, onclick: function () { play(gi, ch); } })); });
      w.appendChild(c); root.appendChild(w);
    }
    function play(gi, ch) {
      level = 2; root.innerHTML = '';
      if (NATIVE()) { setView({ name: 'tv', top: 0, url: ch.url }); return; }      // Tivi.exe: kênh chạy trong WebView2 riêng, phủ kín khung
      var f = el('div', { 'class': 'frame' }, [
        el('a', { 'class': 'tvopen', href: ch.url, target: '_blank', rel: 'noopener', title: 'Nếu khung trống: trang kênh không cho nhúng vào ứng dụng', text: 'Mở tab mới ↗' }),
        el('iframe', { src: ch.url, allow: 'autoplay; fullscreen; encrypted-media', allowfullscreen: '' })]);
      root.appendChild(f);
    }
    // ← Thoát: đang xem -> về danh sách kênh (hoặc danh sách đài); bấm lại nút TV (toHome) -> về Chọn Kênh
    tvBackFn = function (toHome) {
      if (toHome || level === 0) { list(); return level === 0 && !toHome ? false : true; }
      if (level === 2 && curG >= 0 && groups[curG].channels.length > 1) { chans(curG); return true; }
      list(); return true;
    };
    list();
  };

  /* ---------- YouTube ---------- */
  function ytId(s) {
    s = s.trim();
    var m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(s) || /^([A-Za-z0-9_-]{11})$/.exec(s);
    return m ? m[1] : null;
  }
  builders.yt = function () {
    if (NATIVE()) return;               // Tivi.exe: dùng WebView2 riêng chạy youtube.com thật (xem enterPane)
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

  /* ---------- Trình duyệt: nhiều tab (mỗi tab một khung WebView2 riêng), lịch sử, tải xuống, chụp màn hình, nút nhanh ---------- */
  var BR_MAX = 5, brTabs = [], brCur = -1, brHist = ls('tv_hist', []), brDl = [], brInp = null, brTabBar = null, brFrame = null;
  function norm(u) { u = u.trim(); if (!u) return ''; if (/^[a-z]+:\/\//i.test(u)) return u; if (/^[^\s]+\.[^\s]{2,}$/.test(u)) return 'https://' + u; return 'https://www.google.com/search?igu=1&q=' + encodeURIComponent(u); }
  function brActive() { return brCur >= 0 && brTabs[brCur] ? brTabs[brCur] : null; }
  function brTabIndex(slot) { for (var i = 0; i < brTabs.length; i++) if (brTabs[i].slot === slot) return i; return -1; }
  function brFreeSlot() { for (var i = 0; i < BR_MAX; i++) if (brTabIndex('wt' + i) < 0) return 'wt' + i; return null; }
  function brActivate(i, navUrl) {
    var t = brTabs[i]; if (!t) return;
    brCur = i;
    var w = { name: t.slot, top: webTop() };
    if (navUrl) { t.url = navUrl; t.loaded = true; w.url = navUrl; }
    else if (!t.loaded && t.url) { t.loaded = true; w.url = t.url; }
    if (brInp) brInp.value = t.url || '';
    setView(w);
    brRenderTabs();
  }
  function brNew(url) {
    var s = brFreeSlot();
    if (!s) { toast('Tối đa ' + BR_MAX + ' tab, hãy đóng bớt'); return; }
    brTabs.push({ slot: s, url: '', title: 'Tab mới', loaded: false });
    brActivate(brTabs.length - 1, url || null);
  }
  function brClose(i) {
    var t = brTabs[i]; if (!t) return;
    TiviNative.call('view.stop', { name: t.slot }).catch(noop);
    var wasCur = brCur === i;
    brTabs.splice(i, 1);
    if (!brTabs.length) { brCur = -1; if (brInp) brInp.value = ''; brRenderTabs(); setView(null); return; }
    if (wasCur) brActivate(Math.min(i, brTabs.length - 1));
    else { if (brCur > i) brCur--; brRenderTabs(); }
  }
  function brGo(u) {
    u = norm(u || (brInp ? brInp.value : ''));
    if (!u) return;
    if (brInp) brInp.value = u;
    if (!NATIVE()) { if (brFrame) brFrame.src = u; return; }
    if (brActive()) brActivate(brCur, u); else brNew(u);
  }
  function brRenderTabs() {
    if (!brTabBar) return;
    brTabBar.innerHTML = '';
    brTabs.forEach(function (t, i) {
      var label = t.title || t.url || 'Tab mới';
      if (label.length > 22) label = label.slice(0, 21) + '…';
      brTabBar.appendChild(el('div', { 'class': 'brtab' + (i === brCur ? ' on' : '') }, [
        el('button', { 'class': 'brtab-t', text: label, title: t.url || '', onclick: function () { if (i !== brCur) brActivate(i); } }),
        el('button', { 'class': 'brtab-x', text: '×', 'aria-label': 'Đóng tab', onclick: function () { brClose(i); } })
      ]));
    });
    if (brTabs.length < BR_MAX) brTabBar.appendChild(el('button', { 'class': 'brtab-add', text: '＋', title: 'Tab mới', 'aria-label': 'Tab mới', onclick: function () { brNew(null); } }));
  }
  function brOnUrl(slot, url) {
    var i = brTabIndex(slot);
    if (i < 0 || !url || url === 'about:blank') return;
    var t = brTabs[i]; t.url = url; t.loaded = true;
    if (i === brCur && brInp && document.activeElement !== brInp) brInp.value = url;
    brHistAdd(url, null);
    brRenderTabs();
  }
  function brOnTitle(slot, title) {
    var i = brTabIndex(slot);
    if (i < 0) return;
    var t = brTabs[i];
    if (title) t.title = title;
    if (t.url && t.url !== 'about:blank') brHistAdd(t.url, title);
    brRenderTabs();
  }
  function brHistAdd(url, title) {
    if (brHist.length && brHist[0].url === url) { if (title) brHist[0].title = title; }
    else { brHist.unshift({ url: url, title: title || url, t: Date.now() }); if (brHist.length > 300) brHist.length = 300; }
    lsSet('tv_hist', brHist);
  }
  function brDownload(m) {
    if (m.state === 'start') { brDl.unshift({ name: m.name, state: 'Đang tải...' }); toast('⬇ Đang tải: ' + m.name); }
    else {
      var d = brDl.filter(function (x) { return x.name === m.name && x.state === 'Đang tải...'; })[0];
      if (d) d.state = m.state === 'done' ? 'Đã lưu vào Downloads' : 'Tải lỗi';
      if (m.state === 'done') toast('✓ Đã tải xong: ' + m.name);
      else toast('Tải lỗi: ' + m.name);
    }
    if (brDl.length > 50) brDl.length = 50;
  }
  function brShot() {
    var a = brActive();
    if (!a) { toast('Chưa có trang để chụp'); return; }
    toast('📷 Đang chụp...');
    TiviNative.call('view.shot', { name: a.slot }).catch(function (e) { toast('Lỗi: ' + (e && e.message ? e.message : e)); });
  }
  function brHistDialog() {
    var d = el('div', { 'class': 'dlg' }, [el('h3', { text: '↶ Lịch sử' })]);
    if (!brHist.length) d.appendChild(el('p', { text: 'Chưa có lịch sử.' }));
    brHist.slice(0, 60).forEach(function (h) {
      d.appendChild(el('button', { 'class': 'opt', text: (h.title || h.url).slice(0, 90), style: 'margin:0', onclick: function () { closeModal(); brGo(h.url); } }));
    });
    if (brHist.length) d.appendChild(el('button', { 'class': 'opt red', text: 'Xoá toàn bộ lịch sử', onclick: function () { brHist = []; lsSet('tv_hist', brHist); closeModal(); toast('Đã xoá lịch sử'); } }));
    d.appendChild(el('button', { 'class': 'opt', text: 'Đóng', onclick: closeModal }));
    modal(d);
  }
  function brDlDialog() {
    var d = el('div', { 'class': 'dlg' }, [el('h3', { text: '⬇ Tải xuống' })]);
    if (!brDl.length) d.appendChild(el('p', { text: 'Chưa có tệp tải xuống nào trong phiên này.' }));
    brDl.forEach(function (x) { d.appendChild(el('p', { text: x.name + ' — ' + x.state })); });
    d.appendChild(el('p', { 'class': 'note', text: 'Tệp lưu vào thư mục Downloads của người dùng Windows.' }));
    d.appendChild(el('button', { 'class': 'opt', text: 'Đóng', onclick: closeModal }));
    modal(d);
  }

  builders.web = function () {
    var root = $('p-web'), marks = ls('tv_marks', []);
    brInp = el('input', { type: 'text', placeholder: 'Nhập địa chỉ trang web...' });
    brInp.onkeydown = function (e) { if (e.key === 'Enter') brGo(); };
    brTabBar = el('div', { 'class': 'brtabs' });
    brFrame = el('iframe', { src: 'about:blank', allow: 'fullscreen; clipboard-write' });
    function bm() { var d = el('div', { 'class': 'dlg' }, [el('h3', { text: '★ Dấu trang' })]); if (!marks.length) d.appendChild(el('p', { text: 'Chưa có dấu trang.' }));
      marks.forEach(function (u, i) { d.appendChild(el('div', { 'class': 'row' }, [el('button', { 'class': 'opt', text: u, style: 'margin:0', onclick: function () { closeModal(); brGo(u); } }), el('button', { 'class': 'fbtn', text: 'Xoá', onclick: function () { marks.splice(i, 1); lsSet('tv_marks', marks); bm(); } })])); }); modal(d); }
    var addr = el('div', { 'class': 'row' }, [
      el('button', { 'class': 'btn sec', text: 'Đi', onclick: function () { brGo(); } }), brInp,
      el('button', { 'class': 'btn sec', text: '☆ Lưu', onclick: function () { var u = brInp.value.trim(); if (u && marks.indexOf(u) < 0) { marks.push(u); lsSet('tv_marks', marks); toast('Đã lưu dấu trang'); } } }),
      el('button', { 'class': 'btn sec', text: '★ Dấu trang', onclick: bm })]);
    if (NATIVE()) {
      var quick = el('div', { 'class': 'brquick' }, [
        el('button', { text: '↶ Lịch sử', onclick: brHistDialog }),
        el('button', { text: '⬇ Tải xuống', onclick: brDlDialog }),
        el('button', { text: '🌍 Dịch', onclick: function () { var a = brActive(); if (a && a.url) brGo('https://translate.google.com/translate?sl=auto&tl=vi&u=' + encodeURIComponent(a.url)); } }),
        el('button', { text: '📷 Chụp', onclick: brShot }),
        el('button', { text: 'Facebook', onclick: function () { brGo('https://m.facebook.com'); } }),
        el('button', { text: 'Zalo', onclick: function () { brGo('https://chat.zalo.me'); } }),
        el('button', { text: 'Telegram', onclick: function () { brGo('https://web.telegram.org/k/'); } })]);
      root.appendChild(el('div', { 'class': 'frame' }, [el('div', { 'class': 'brchrome' }, [brTabBar, addr, quick])]));
    } else {      // bản web: khung nhúng, nhiều trang không cho nhúng nên cần nút mở tab mới. Tivi.exe: WebView2 riêng, mở được mọi trang.
      addr.appendChild(el('button', { 'class': 'btn', text: 'Tab mới ↗', onclick: function () { var u = norm(brInp.value); if (u) window.open(u, '_blank', 'noopener'); } }));
      root.appendChild(el('div', { 'class': 'frame' }, [addr, el('div', { 'class': 'note', text: 'Nhiều trang (Google, Facebook, Zalo...) không cho nhúng vào khung: dùng "Tab mới".' }), brFrame]));
    }
    brRenderTabs();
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
  var hlFile = null;     // id tệp vừa nhận: màn Tệp tô sáng + cuộn tới (giống app TV Android chọn sẵn tệp)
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
      if (hlFile) { var hl = root.querySelector('.frow.hl'); if (hl && hl.scrollIntoView) hl.scrollIntoView({ block: 'center' }); }
    }).catch(function () { root.innerHTML = ''; root.appendChild(el('div', { 'class': 'empty', text: 'Trình duyệt không cho lưu tệp (chế độ riêng tư?).' })); });
  }
  function row(f, btns, sub) {
    var left = /^image\//.test(f.mime) ? (function () { var i = el('img'); i.src = URL.createObjectURL(f.blob); i.onload = function () { URL.revokeObjectURL(i.src); }; return i; })() : el('span', { text: '📄', style: 'font-size:30px;width:44px;text-align:center' });
    return el('div', { 'class': 'frow' + (hlFile && f.id === hlFile ? ' hl' : '') }, [left, el('div', { 'class': 'nm', onclick: function () { openFile(f); } }, [el('div', { text: f.name }), el('small', { text: sub })])].concat(btns));
  }

  /* ---------- thư từ các khung con ---------- */
  window.addEventListener('message', function (e) {
    var m = e.data || {};
    if (m.tvAd === 'offset?') {          // tiện ích bỏ qua quảng cáo trong khung YouTube hỏi vị trí khung để bấm đúng chỗ
      var fs = document.querySelectorAll('iframe');
      for (var i = 0; i < fs.length; i++) if (fs[i].contentWindow === e.source) { var r = fs[i].getBoundingClientRect(); e.source.postMessage({ tvAd: 'offset', left: r.left, top: r.top }, '*'); break; }
    } else if (m.tv === 'remote') { if (window.Remote) window.Remote.handle(m.json); }
    else if (m.tv === 'file' && m.blob) {
      putFile({ id: m.id, name: m.name, mime: m.mime || 'application/octet-stream', blob: m.blob, time: Date.now(), trashedAt: 0 }).then(function () {
        toast('📥 Đã nhận: ' + m.name);
        // Như Android: tự mở màn Tệp và chọn sẵn tệp vừa nhận (kể cả đang xem toàn màn hình hay Tivi đang ở nền)
        hlFile = m.id; inTrash = false; closeModal();
        if (NATIVE()) TiviNative.call('window.front', {}).catch(noop);
        if (cur === 'files') renderFiles(); else show('files');
      });
    } else if (m.tv === 'toast') toast(m.msg);
    else if (m.tv === 'goHome') show('home');
    else if (m.tv === 'showTransfer') show('xfer');
  });

  /* ---------- nút Lùi / Home từ điện thoại ---------- */
  window.TvApp = {
    back: function () {
      if (!$('modal').hidden) { closeModal(); return; }
      if (cur === 'files' && inTrash) { inTrash = false; renderFiles(); return; }
      if (menuOpen()) { closeMenu(); return; }
      if (cur === 'tv' && tvBackFn && tvBackFn(false)) return;      // TV: lùi từng bước, cuối cùng về Home
      function out() { if (cur === 'note') { post('noteFrame', { tv: 'noteShowList' }); } if (cur !== 'home') show('home'); }
      if (NATIVE() && (cur === 'yt' || cur === 'web')) {            // trang thật trong WebView2: lùi trong lịch sử trước, hết thì về Home
        TiviNative.call('view.back', { name: brActive() ? brActive().slot : cur }).then(function (r) { if (!r || !r.went) out(); }).catch(out); return;
      }
      out();
    },
    home: function () { closeModal(); closeMenu(); show('home'); }
  };

  /* ---------- sự kiện từ khung WebView2 riêng ---------- */
  if (window.TiviNative && TiviNative.onEvent) TiviNative.onEvent(function (m) {
    if (m.event === 'viewurl' && /^wt[0-4]$/.test(m.name)) brOnUrl(m.name, m.url);
    else if (m.event === 'viewtitle' && /^wt[0-4]$/.test(m.name)) brOnTitle(m.name, m.title);
    else if (m.event === 'download') brDownload(m);
    else if (m.event === 'shot') toast(m.error ? 'Chụp lỗi: ' + m.error : '📷 Đã lưu ảnh: ' + m.name);
    else if (m.event === 'viewerror') toast('Lỗi khung ' + m.name + ': ' + m.message);
    else if (m.event === 'update') toast(m.text);
  });

  /* ---------- khởi động ---------- */
  buildBar(); tickStatus(); setInterval(tickStatus, 15000); initBattery();
  $('noteFrame').addEventListener('load', function () { if (cur === 'note') post('noteFrame', { tv: 'noteShowList' }); });
  // Truyền tệp phải nạp sẵn để luôn nhận được tệp (như dịch vụ chạy ngầm trên TV)
  built.xfer = true;
  sweep(); setInterval(sweep, 60000);
  var start = (location.hash || '').replace('#', '');
  show(PANES.some(function (p) { return p[0] === start; }) ? start : 'home');
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
})();

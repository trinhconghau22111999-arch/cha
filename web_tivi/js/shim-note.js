/* Thay cầu nối Android (AndroidNote) cho trang ghichu.html chạy trên trình duyệt Windows.
   Ghi chú lưu trong localStorage (khoá tv_notes), cùng khuôn với bản Android:
   tiêu đề "Ghi chú ngày dd-MM lúc HHhmm", lưu tự động, ghi chú trống = xoá. */
(function () {
  var KEY = 'tv_notes', curName = null, curTitle = null;
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function store(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { toast('Lưu ghi chú lỗi (đầy bộ nhớ trình duyệt?)'); return false; } }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(t) { var d = new Date(t); return p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + ' ' + p2(d.getHours()) + 'h' + p2(d.getMinutes()); }
  function safeName(t) { var s = String(t).replace(/[\\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 80); return s || 'Ghi chú'; }
  function unique(n, notes) { var s = n, i = 1; while (notes[s]) { s = n + ' (' + i + ')'; i++; } return s; }
  function makeTitle() {
    var d = new Date(), base = 'Ghi chú ngày ' + p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + ' lúc ' + p2(d.getHours()) + 'h' + p2(d.getMinutes());
    return unique(base, load());
  }
  var tt = null;
  function toast(m) {
    var el = document.getElementById('__toast');
    if (!el) {
      el = document.createElement('div'); el.id = '__toast';
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 18px;border-radius:999px;font:14px sans-serif;z-index:99999;opacity:0;transition:opacity .2s;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = m; el.style.opacity = '1'; clearTimeout(tt); tt = setTimeout(function () { el.style.opacity = '0'; }, 1800);
  }
  function plain(html) { var d = document.createElement('div'); d.innerHTML = html; return (d.innerText || d.textContent || '').trim(); }
  function writeClip(text, html) {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        return navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
      }
    } catch (e) {}
    return navigator.clipboard.writeText(text);
  }

  window.AndroidNote = {
    ready: function () {
      setTimeout(function () {
        if (curTitle == null) { curTitle = makeTitle(); curName = null; loadNote(curTitle, ''); }
      }, 0);
    },
    newTitle: function () { curTitle = makeTitle(); curName = null; return curTitle; },
    save: function (title, html, text, hasImg, manual) {
      var notes = load();
      if (!String(text).trim() && !hasImg) {
        if (curName && notes[curName]) { delete notes[curName]; store(notes); curName = null; if (manual) toast('Ghi chú trống nên đã xoá'); }
        else if (manual) toast('Ghi chú đang trống');
        return;
      }
      var t = String(title).trim() ? title : (curTitle || makeTitle());
      var name = safeName(t);
      if (curName !== name && notes[name]) name = unique(name, notes);
      if (curName && curName !== name) delete notes[curName];
      notes[name] = { title: t, html: html, time: Date.now() };
      if (store(notes)) { curName = name; curTitle = t; if (manual) toast('Đã lưu ghi chú: ' + name); }
    },
    list: function () {
      var notes = load();
      return JSON.stringify(Object.keys(notes).map(function (n) { return { name: n, time: notes[n].time }; })
        .sort(function (a, b) { return b.time - a.time; })
        .map(function (x) { return { name: x.name, time: fmt(x.time) }; }));
    },
    open: function (name) {
      var n = load()[name];
      if (!n) { toast('Không tìm thấy ghi chú'); return; }
      curName = name; curTitle = n.title || name; loadNote(curTitle, n.html);
    },
    delete: function (name) {
      var notes = load();
      if (!notes[name]) { toast('Không tìm thấy ghi chú: ' + name); return false; }
      var was = curName === name;
      delete notes[name]; store(notes);
      if (was) { curName = null; curTitle = null; }
      toast('Đã xoá ghi chú: ' + name);
      return was;
    },
    copyNote: function (name) {
      var n = load()[name]; if (!n) return;
      writeClip(plain(n.html), n.html).then(function () { toast('Đã copy ghi chú: ' + name); }, function () { toast('Copy lỗi'); });
    },
    copy: function (text, html) {
      writeClip(text, html).then(function () { toast('Đã copy ghi chú'); }, function () { toast('Copy lỗi'); });
    },
    copyImage: function (src) {
      fetch(src).then(function (r) { return r.blob(); }).then(function (b) {
        var type = b.type || 'image/png';
        if (type !== 'image/png') {      // Clipboard API chỉ nhận PNG: đổi qua canvas
          return new Promise(function (ok, err) {
            var im = new Image(); im.onload = function () {
              var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
              c.getContext('2d').drawImage(im, 0, 0); c.toBlob(function (x) { x ? ok(x) : err(); }, 'image/png');
            }; im.onerror = err; im.src = src;
          });
        }
        return b;
      }).then(function (png) { return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); })
        .then(function () { toast('Đã copy ảnh'); }, function () { toast('Không copy được ảnh'); });
    },
    pasteText: function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { toast('Trình duyệt không cho dán: dùng Ctrl+V'); return; }
      navigator.clipboard.readText().then(function (t) { if (t) insertText(t); else toast('Chưa có chữ trong bộ nhớ tạm'); },
        function () { toast('Chưa được phép đọc bộ nhớ tạm: dùng Ctrl+V'); });
    },
    pasteImage: function () {
      if (!navigator.clipboard || !navigator.clipboard.read) { toast('Trình duyệt không cho dán ảnh: dùng Ctrl+V'); return; }
      navigator.clipboard.read().then(function (items) {
        for (var i = 0; i < items.length; i++) {
          var ty = items[i].types.filter(function (t) { return t.indexOf('image/') === 0; })[0];
          if (ty) {
            return items[i].getType(ty).then(function (b) {
              var fr = new FileReader(); fr.onload = function () { insertImg(fr.result); }; fr.readAsDataURL(b);
            });
          }
        }
        toast('Chưa có ảnh trong bộ nhớ tạm');
      }, function () { toast('Chưa được phép đọc bộ nhớ tạm: dùng Ctrl+V'); });
    },
    cropImage: function () { toast('Cắt ảnh chưa có trên bản web: dùng Win+Shift+S rồi dán'); },
    openCamera: function () {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Không mở được camera'); return; }
      navigator.mediaDevices.getUserMedia({ video: true }).then(function (st) {
        var box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0;background:#000d;z-index:99998;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px';
        var v = document.createElement('video'); v.autoplay = true; v.playsInline = true; v.srcObject = st; v.style.cssText = 'max-width:90%;max-height:75%;border-radius:12px';
        var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:12px';
        function done() { st.getTracks().forEach(function (t) { t.stop(); }); box.remove(); }
        function btn(t, f) { var b = document.createElement('button'); b.textContent = t; b.onclick = f; b.style.cssText = 'padding:11px 22px;border:0;border-radius:999px;background:#8b2dff;color:#fff;font:600 15px sans-serif;cursor:pointer'; return b; }
        row.appendChild(btn('📸 Chụp', function () {
          var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
          c.getContext('2d').drawImage(v, 0, 0); var d = c.toDataURL('image/jpeg', 0.9); done(); insertPhoto(d);
        }));
        row.appendChild(btn('Đóng', done));
        box.appendChild(v); box.appendChild(row); document.body.appendChild(box);
      }, function () { toast('Không có quyền dùng camera'); });
    },
    toast: toast,
    caretTap: function () {}, clickSound: function () {}, hideIme: function () {}, showIme: function () {},
    listState: function (open) { try { parent.postMessage({ tv: 'noteList', open: !!open }, '*'); } catch (e) {} }
  };

  /* Cha (index.html) điều khiển trang này qua postMessage vì mở bằng file:// thì không gọi trực tiếp được */
  window.addEventListener('message', function (e) {
    var m = e.data || {};
    if (m.tv === 'noteShowList') { try { showList(); } catch (x) {} }
    else if (m.tv === 'noteFlush') { try { flush(false); } catch (x) {} }
  });
  window.addEventListener('pagehide', function () { try { flush(false); } catch (x) {} });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { try { flush(false); } catch (x) {} } });
})();

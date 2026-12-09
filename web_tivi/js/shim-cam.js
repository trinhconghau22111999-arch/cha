/* Thay cầu nối Android (AndroidCam) cho truyentep.html chạy trên trình duyệt Windows.
   Tệp nhận từ điện thoại được gom trong bộ nhớ rồi gửi cho trang cha (index.html) qua postMessage;
   trang cha lưu vào IndexedDB và hiện ở mục "Tệp". */
(function () {
  var open = {}, done = {}, seq = 0;
  function bytes(b64) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function safe(n) { var s = String(n).replace(/[\\\/:*?"<>|\x00-\x1f]/g, '_').trim(); if (!s || /^\.+$/.test(s)) s = 'tep_' + Date.now(); return s.length > 120 ? s.slice(-120) : s; }
  function send(id, f) { try { parent.postMessage({ tv: 'file', id: id, name: f.name, mime: f.mime, blob: f.blob }, '*'); return true; } catch (e) { return false; } }
  function mimeOf(name) {
    var e = (/\.([A-Za-z0-9]+)$/.exec(name) || [])[1]; e = (e || '').toLowerCase();
    return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', pdf: 'application/pdf', txt: 'text/plain', apk: 'application/vnd.android.package-archive' })[e] || 'application/octet-stream';
  }
  window.AndroidCam = {
    keepAwake: function () {},
    remote: function (json) { try { parent.postMessage({ tv: 'remote', json: json }, '*'); } catch (e) {} },
    textEdit: function (del, ins) { try { parent.postMessage({ tv: 'remote', json: JSON.stringify({ action: 'text', del: del | 0, ins: ins || '' }) }, '*'); } catch (e) {} }, close: function () { try { parent.postMessage({ tv: 'goHome' }, '*'); } catch (e) {} },
    showOverlay: function () { try { parent.postMessage({ tv: 'showTransfer' }, '*'); } catch (e) {} },
    toastMsg: function (m) { try { parent.postMessage({ tv: 'toast', msg: String(m) }, '*'); } catch (e) {} },
    startReceived: function (name) {
      var id = 'r' + Date.now() + '_' + (seq++), n = safe(name);
      open[id] = { name: n, parts: [] };
      return JSON.stringify({ id: id, path: id });
    },
    appendChunk: function (id, b64) { var o = open[id]; if (!o) return false; try { o.parts.push(bytes(b64)); return true; } catch (e) { return false; } },
    discardReceived: function (id) { delete open[id]; delete done[id]; },
    finishFile: function (id) {
      var o = open[id]; if (!o) return false; delete open[id];
      done[id] = { name: o.name, mime: mimeOf(o.name), blob: new Blob(o.parts, { type: mimeOf(o.name) }) };
      return true;
    },
    publishDownloadAsync: function (path, mime, name) {
      var f = done[path]; if (!f) return false;
      if (mime) f.mime = mime;
      f.blob = new Blob([f.blob], { type: f.mime });
      var ok = send(path, f);
      setTimeout(function () { if (window.__published) window.__published(f.name, ok); }, 0);
      return true;
    },
    publishDownload: function (path) { var f = done[path]; return !!f && send(path, f); },
    saveEdited: function (path, b64, newExt) {
      var f = done[path]; if (!f) return '';
      if (newExt) f.name = f.name.replace(/\.[A-Za-z0-9]+$/, '') + '.' + newExt;
      f.mime = mimeOf(f.name); f.blob = new Blob([bytes(b64)], { type: f.mime });
      return send(path, f) ? path : '';
    }
  };
})();

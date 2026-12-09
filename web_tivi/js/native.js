/* Cầu nối tới vỏ Windows native (native_tivi). Trên web thường, window.chrome.webview không có và file này không làm gì. */
(function () {
  'use strict';
  var wv = window.chrome && window.chrome.webview;
  var seq = 0, pending = {}, listeners = [];

  window.TiviNative = {
    available: !!wv,
    call: function (cmd, args) {
      if (!wv) return Promise.reject(new Error('Không có cầu nối hệ thống'));
      var id = ++seq;
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { delete pending[id]; reject(new Error('Hết thời gian chờ')); }, 6000);
        pending[id] = {
          resolve: function (v) { clearTimeout(timer); resolve(v); },
          reject: function (e) { clearTimeout(timer); reject(e); }
        };
        wv.postMessage({ id: id, cmd: cmd, args: args || {} });
      });
    },
    onEvent: function (fn) { listeners.push(fn); }
  };
  if (!wv) return;

  wv.addEventListener('message', function (e) {
    var m = e.data;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch (x) { return; } }
    if (!m) return;
    if (m.id != null && pending[m.id]) {
      var p = pending[m.id]; delete pending[m.id];
      if (m.ok) p.resolve(m.result); else p.reject(new Error(m.error || 'Lỗi'));
    } else if (m.event) {
      listeners.forEach(function (fn) { try { fn(m); } catch (x) {} });
    }
  });

  /* ---------- bảng điều khiển hệ thống (trang Home) ---------- */
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    for (var k in (props || {})) { if (k === 'text') e.textContent = props[k]; else if (k === 'onclick') e.onclick = props[k]; else e.setAttribute(k, props[k]); }
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  var css = '#sys{margin:18px auto 0;max-width:620px;display:grid;gap:12px;color:inherit}' +
    '#sys [hidden]{display:none!important}' +
    '#sys .row{display:flex;align-items:center;gap:12px}' +
    '#sys .ic{width:32px;text-align:center;font-size:20px}' +
    '#sys input[type=range]{flex:1}' +
    '#sys .val{width:44px;text-align:right;font-variant-numeric:tabular-nums}' +
    '#sys button{padding:8px 14px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;font-size:14px}' +
    '#sys .btns{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}';
  document.head.appendChild(el('style', { text: css }));

  var muted = false, dragVol = false, dragBri = false;
  var muteBtn = el('button', { text: '🔊', title: 'Tắt/bật tiếng' });
  var vol = el('input', { type: 'range', min: '0', max: '100', value: '0', 'aria-label': 'Âm lượng' });
  var volVal = el('span', { class: 'val', text: '--' });
  var volRow = el('div', { class: 'row' }, [muteBtn, vol, volVal]);

  var bri = el('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Độ sáng' });
  var briVal = el('span', { class: 'val', text: '--' });
  var briRow = el('div', { class: 'row', hidden: 'hidden' }, [el('span', { class: 'ic', text: '☀️' }), bri, briVal]);

  var status = el('div', { class: 'hint', text: '' });
  var btns = el('div', { class: 'btns' }, [
    el('button', { text: 'Khoá màn hình', onclick: function () { TiviNative.call('power', { action: 'lock' }).catch(showErr); } }),
    el('button', { text: 'Ngủ', onclick: function () { if (window.confirm('Đưa máy vào chế độ ngủ?')) TiviNative.call('power', { action: 'sleep' }).catch(showErr); } }),
    el('button', { text: 'Khởi động lại', onclick: function () { if (window.confirm('Khởi động lại máy sau 5 giây?')) TiviNative.call('power', { action: 'restart', delay: 5 }).catch(showErr); } }),
    el('button', { text: 'Tắt máy', onclick: function () { if (window.confirm('Tắt máy sau 5 giây?')) TiviNative.call('power', { action: 'shutdown', delay: 5 }).catch(showErr); } }),
    el('button', { text: 'Huỷ hẹn tắt/khởi động', onclick: function () { TiviNative.call('power.cancel').then(function () { status.textContent = 'Đã huỷ hẹn giờ'; }).catch(showErr); } })
  ]);
  function showErr(e) { status.textContent = 'Lỗi: ' + (e && e.message ? e.message : e); }

  function setMuted(m) { muted = !!m; muteBtn.textContent = muted ? '🔇' : '🔊'; }
  function setVolUI(level, m) {
    if (!dragVol) { vol.value = level; volVal.textContent = level; }
    setMuted(m);
  }
  vol.addEventListener('pointerdown', function () { dragVol = true; });
  window.addEventListener('pointerup', function () { dragVol = false; dragBri = false; });
  var volT = null;
  vol.addEventListener('input', function () {
    volVal.textContent = vol.value;
    clearTimeout(volT);
    volT = setTimeout(function () { TiviNative.call('volume.set', { level: +vol.value }).catch(showErr); }, 120);
  });
  muteBtn.onclick = function () {
    TiviNative.call('volume.mute', { on: !muted }).then(function (r) { setMuted(r.muted); }).catch(showErr);
  };

  bri.addEventListener('pointerdown', function () { dragBri = true; });
  var briT = null;
  bri.addEventListener('input', function () {
    briVal.textContent = bri.value;
    clearTimeout(briT);
    briT = setTimeout(function () { TiviNative.call('brightness.set', { level: +bri.value }).catch(showErr); }, 150);
  });

  var snipBtn = el('button', { text: '✂ Chụp một phần màn hình', onclick: function () {
    TiviNative.call('snip.start').then(function () { status.textContent = 'Chọn vùng cần chụp. Ảnh sẽ tự lưu vào Tệp.'; }).catch(showErr);
  } });
  btns.appendChild(snipBtn);
  var box = el('div', { id: 'sys' }, [volRow, briRow, btns, status]);
  var settings = document.querySelector('#p-settings .home');
  var hint = document.getElementById('setHint');
  if (hint) hint.textContent = 'Điều khiển âm lượng, độ sáng và nguồn của máy này.';
  if (settings) settings.appendChild(box);

  TiviNative.call('volume.get').then(function (r) { setVolUI(r.level, r.muted); }).catch(showErr);
  TiviNative.call('brightness.get').then(function (r) {
    if (r.supported) { bri.value = r.level; briVal.textContent = r.level; briRow.hidden = false; }
  }).catch(function () {});
  TiviNative.onEvent(function (m) {
    if (m.event === 'volume') setVolUI(m.level, m.muted);
    else if (m.event === 'snip' && window.TvApp && window.TvApp.saveFile) {
      var bin = atob(m.data), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var d = new Date(), name = 'Chụp vùng ' + d.getDate() + '-' + (d.getMonth() + 1) + ' ' + d.getHours() + 'h' + d.getMinutes() + '.png';
      window.TvApp.saveFile(new Blob([arr], { type: 'image/png' }), name, 'image/png')
        .then(function () { status.textContent = 'Đã lưu vào Tệp. Muốn chèn vào Ghi chú thì bấm Dán ảnh trong Ghi chú.'; })
        .catch(showErr);
    }
  });
})();

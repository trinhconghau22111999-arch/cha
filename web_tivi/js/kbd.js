/* Bàn phím ảo nổi (như MiniKeyboard của app Android): gõ Telex VN/EN, kéo để di chuyển, tự hiện khi chọn ô nhập.
   Gửi chữ qua window.Remote.handle để dùng chung đường gõ với điện thoại (kể cả ô bên trong Ghi chú / Truyền tệp). */
(function () {
  'use strict';
  if (!window.Remote) return;

  /* ---------- Telex (port từ Telex trong MiniKeyboard.kt) ---------- */
  var TONES = { a: 'aáàảãạ', 'ă': 'ăắằẳẵặ', 'â': 'âấầẩẫậ', e: 'eéèẻẽẹ', 'ê': 'êếềểễệ', i: 'iíìỉĩị', o: 'oóòỏõọ', 'ô': 'ôốồổỗộ', 'ơ': 'ơớờởỡợ', u: 'uúùủũụ', 'ư': 'ưứừửữự', y: 'yýỳỷỹỵ' };
  var MODS = 'ăâêôơư';
  var TONE_KEY = { s: 1, f: 2, r: 3, x: 4, j: 5 };
  function compose(raw) {
    var buf = [], caps = [], tone = 0;
    for (var q = 0; q < raw.length; q++) {
      var ch = raw.charAt(q), up = ch !== ch.toLowerCase(), c = ch.toLowerCase();
      var n = buf.length, last = n ? buf[n - 1] : '\u0000';
      var hasV = buf.some(function (x) { return TONES.hasOwnProperty(x); });
      var t = TONE_KEY[c] || 0;
      if (t && hasV) { if (tone === t) { tone = 0; buf.push(c); caps.push(up); } else tone = t; continue; }
      if (c === 'z' && tone) { tone = 0; continue; }
      if (c === 'd' && last === 'd') { buf[n - 1] = 'đ'; continue; }
      if ((c === 'a' || c === 'e' || c === 'o') && last === c) { buf[n - 1] = { a: 'â', e: 'ê', o: 'ô' }[c]; continue; }
      if (c === 'w') {
        if (last === 'a') { buf[n - 1] = 'ă'; continue; }
        if (last === 'o') { if (n >= 2 && (buf[n - 2] === 'u' || buf[n - 2] === 'ư')) buf[n - 2] = 'ư'; buf[n - 1] = 'ơ'; continue; }
        if (last === 'u') { buf[n - 1] = 'ư'; continue; }
        buf.push('ư'); caps.push(up); continue;
      }
      buf.push(c); caps.push(up);
    }
    if (tone) {
      var idx = [];
      for (var i = 0; i < buf.length; i++) if (TONES.hasOwnProperty(buf[i])) idx.push(i);
      var keep = [];
      for (var k = 0; k < idx.length; k++) {
        var j = idx[k];
        var skip = j > 0 && ((buf[j] === 'u' && buf[j - 1] === 'q') || (buf[j] === 'i' && buf[j - 1] === 'g')) && k + 1 < idx.length;
        if (!skip) keep.push(j);
      }
      idx = keep;
      if (idx.length) {
        var pos = -1;
        for (var m = 0; m < idx.length; m++) if (MODS.indexOf(buf[idx[m]]) >= 0) pos = idx[m];
        if (pos < 0) {
          if (idx.length === 1) pos = idx[0];
          else if (idx.length === 2) {
            var fin = idx[1] !== buf.length - 1, pair = buf[idx[0]] + buf[idx[1]];
            pos = (fin || pair === 'oa' || pair === 'oe' || pair === 'uy') ? idx[1] : idx[0];
          } else pos = idx[1];
        }
        var s = TONES[buf[pos]];
        if (s) buf[pos] = s.charAt(tone);
      }
    }
    var out = '';
    for (var r = 0; r < buf.length; r++) out += caps[r] ? buf[r].toUpperCase() : buf[r];
    return out;
  }

  /* ---------- giao diện ---------- */
  var css = '.kbd{position:fixed;right:16px;bottom:76px;width:min(640px,96vw);z-index:60;display:none;padding:6px;border-radius:12px;background:rgba(10,13,22,.95);border:2px solid #00e5ff;box-shadow:0 8px 24px rgba(0,0,0,.5);user-select:none;touch-action:none}' +
    '.kbd.on{display:block}' +
    '.kbd .top{display:flex;align-items:center;justify-content:space-between;color:#b0bec5;font:12px "Segoe UI",Roboto,Arial,sans-serif;padding:2px 6px 6px;cursor:move}' +
    '.kbd .x{background:#d50000;color:#fff;border:0;border-radius:6px;width:36px;height:24px;cursor:pointer}' +
    '.kbd .r{display:flex}' +
    '.kbd .k{flex:1 1 0;height:44px;margin:2px;border:0;border-radius:6px;background:#1b2340;color:#fff;font:600 16px "Segoe UI",Roboto,Arial,sans-serif;cursor:pointer}' +
    '.kbd .k.w{flex-grow:1.5}.kbd .k.w2{flex-grow:3}.kbd .k.on{background:#7c4dff}.kbd .k.ok{background:#00897b}' +
    '.kbd .k:active{background:#00acc1}' +
    '.kbd .sp{flex:0.5 1 0}' +
    '#kbdBtn.on{background:linear-gradient(135deg,#19e3ff,#2a6cff);color:#04101a}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var vn = true, shift = false, raw = '', shown = 0, repT = null;
  var letterBtns = [];
  var root = document.createElement('div'); root.className = 'kbd'; root.id = 'kbd';

  function send(del, ins) { window.Remote.handle({ action: 'text', del: del, ins: ins }); }
  function resetWord() { raw = ''; shown = 0; }
  function typeLetter(ch) {
    var c = shift ? ch.toUpperCase() : ch;
    if (shift) { shift = false; refresh(); }
    if (!vn) { send(0, c); return; }
    raw += c;
    var out = compose(raw); send(shown, out); shown = out.length;
  }
  function typeOther(s) { resetWord(); send(0, s); }
  function backspace() {
    if (vn && raw.length) { raw = raw.slice(0, -1); var out = compose(raw); send(shown, out); shown = out.length; }
    else { resetWord(); send(1, ''); }
  }
  function enter() { resetWord(); window.Remote.handle({ action: 'enter' }); }
  function refresh() {
    letterBtns.forEach(function (b) { b.textContent = shift ? b.dataset.k.toUpperCase() : b.dataset.k; });
    shiftBtn.classList.toggle('on', shift);
    langBtn.textContent = vn ? 'VN' : 'EN';
  }
  function key(label, cls, fn) {
    var b = document.createElement('button'); b.className = 'k ' + (cls || ''); b.textContent = label; b.type = 'button';
    b.addEventListener('click', fn); return b;
  }
  function letter(c, cls) { var b = key(c, cls, function () { typeLetter(c); }); b.dataset.k = c; letterBtns.push(b); return b; }
  function row(items) { var d = document.createElement('div'); d.className = 'r'; items.forEach(function (x) { d.appendChild(x); }); return d; }
  function spacer() { var s = document.createElement('div'); s.className = 'sp'; return s; }

  // Hàng 0: tiêu đề kéo được + nút đóng
  var top = document.createElement('div'); top.className = 'top';
  top.appendChild(document.createTextNode('⠿  Bàn phím'));
  var closeBtn = document.createElement('button'); closeBtn.className = 'x'; closeBtn.textContent = '✕'; closeBtn.type = 'button';
  closeBtn.addEventListener('click', hide);
  top.appendChild(closeBtn);
  root.appendChild(top);

  root.appendChild(row('1234567890'.split('').map(function (d) { return key(d, '', function () { typeOther(d); }); })));
  root.appendChild(row('qwertyuiop'.split('').map(function (c) { return letter(c, ''); })));
  root.appendChild(row([spacer()].concat('asdfghjkl'.split('').map(function (c) { return letter(c, ''); }), [spacer()])));
  var shiftBtn = key('⇧', 'w on', function () { shift = !shift; refresh(); });
  shiftBtn.classList.remove('on');
  var bsBtn = key('⌫', 'w', null);
  bsBtn.addEventListener('pointerdown', function () {
    backspace(); clearTimeout(repT);
    repT = setTimeout(function again() { backspace(); repT = setTimeout(again, 70); }, 400);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { bsBtn.addEventListener(ev, function () { clearTimeout(repT); }); });
  root.appendChild(row([shiftBtn].concat('zxcvbnm'.split('').map(function (c) { return letter(c, ''); }), [bsBtn])));
  var langBtn = key('VN', 'w', function () { vn = !vn; resetWord(); refresh(); });
  root.appendChild(row([
    langBtn,
    key('@', '', function () { typeOther('@'); }),
    key(',', '', function () { typeOther(','); }),
    key(' ', 'w2', function () { typeOther(' '); }),
    key('.', '', function () { typeOther('.'); }),
    key('?', '', function () { typeOther('?'); }),
    key('↵', 'w ok', enter)
  ]));
  document.body.appendChild(root);
  refresh();

  // Không để chạm trên bàn phím làm mất con trỏ ở ô đang gõ
  root.addEventListener('mousedown', function (e) { e.preventDefault(); });

  // Kéo để di chuyển
  var dx = 0, dy = 0, dragging = false;
  top.addEventListener('pointerdown', function (e) {
    dragging = true; var r = root.getBoundingClientRect(); dx = e.clientX - r.left; dy = e.clientY - r.top;
    root.style.right = 'auto'; root.style.bottom = 'auto'; top.setPointerCapture(e.pointerId);
  });
  top.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var w = root.offsetWidth, h = root.offsetHeight;
    root.style.left = Math.max(0, Math.min(innerWidth - w, e.clientX - dx)) + 'px';
    root.style.top = Math.max(0, Math.min(innerHeight - h, e.clientY - dy)) + 'px';
  });
  top.addEventListener('pointerup', function () { dragging = false; });

  function show() { root.classList.add('on'); var b = document.getElementById('kbdBtn'); if (b) b.classList.add('on'); }
  function hide() { root.classList.remove('on'); var b = document.getElementById('kbdBtn'); if (b) b.classList.remove('on'); resetWord(); }
  function toggle() { if (root.classList.contains('on')) hide(); else show(); }

  function isEditable(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return !/^(checkbox|radio|button|submit|reset|range|file|color|image|hidden)$/.test(el.type);
    return !!el.isContentEditable;
  }
  // Chọn ô nhập ở trang chính: tự hiện bàn phím. Ô trong iframe (Ghi chú, Truyền tệp) thì bấm nút ⌨.
  document.addEventListener('focusin', function (e) {
    if (root.contains(e.target)) return;
    resetWord();
    if (isEditable(e.target)) show();
  });

  var bar = document.getElementById('bar');
  if (bar) {
    var btn = document.createElement('button'); btn.id = 'kbdBtn'; btn.type = 'button'; btn.textContent = '⌨ Bàn phím';
    btn.addEventListener('click', toggle);
    bar.appendChild(btn);
  }
})();

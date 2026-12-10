/* Nhận lệnh từ app điều khiển DKTV trên điện thoại (cùng giao thức với app TV Android:
   move / click / longclick / scroll / key / text / enter / back / home / media / volume / mouse / dragstart / dragend).
   Nạp ở cả trang cha và các khung con (ghichu, truyentep): trang cha vẽ con trỏ và hit-test phần của mình;
   gặp khung con thì chuyển toạ độ cho khung đó qua postMessage (chạy được cả khi mở bằng file://). */
(function () {
  'use strict';
  var isTop = window.parent === window;
  var cx = 0, cy = 0, placed = false, mouseOn = true, dragging = false, cursor = null;

  function mk(type, x, y, extra) {
    var o = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons: 0 };
    for (var k in (extra || {})) o[k] = extra[k];
    try { return /^pointer/.test(type) ? new PointerEvent(type, o) : new MouseEvent(type, o); } catch (e) { return new MouseEvent(type.replace('pointer', 'mouse'), o); }
  }
  function fire(el, type, x, y, extra) { try { el.dispatchEvent(mk(type, x, y, extra)); } catch (e) {} }
  function editable(el) { return el && el.closest && el.closest('input,textarea,[contenteditable=""],[contenteditable="true"]'); }
  function focusable(el) { return el && el.closest && el.closest('input,textarea,select,button,a[href],[tabindex],[contenteditable=""],[contenteditable="true"]'); }

  /* ---- chuột (toạ độ theo khung nhìn của trang này) ---- */
  function pointer(kind, x, y, dy) {
    var el = document.elementFromPoint(x, y); if (!el) return;
    if (el.tagName === 'IFRAME') {
      var r = el.getBoundingClientRect();
      try { el.contentWindow.postMessage({ tv: 'rcPtr', kind: kind, x: x - r.left, y: y - r.top, dy: dy }, '*'); } catch (e) {}
      return;
    }
    if (kind === 'click') {
      fire(el, 'pointerdown', x, y, { buttons: 1 }); fire(el, 'mousedown', x, y, { buttons: 1 });
      var f = focusable(el); if (f && f.focus) { try { f.focus(); } catch (e) {} }
      var ed = editable(el);
      if (ed && ed.isContentEditable && document.caretRangeFromPoint) {
        var rg = document.caretRangeFromPoint(x, y), s = getSelection();
        if (rg) { s.removeAllRanges(); s.addRange(rg); }
      }
      fire(el, 'pointerup', x, y); fire(el, 'mouseup', x, y); fire(el, 'click', x, y);
    } else if (kind === 'longclick') {
      fire(el, 'contextmenu', x, y, { button: 2, buttons: 2 });
    } else if (kind === 'scroll') {
      var n = el;
      while (n && n !== document.body && n !== document.documentElement) {
        var cs = getComputedStyle(n);
        if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight) break;
        n = n.parentElement;
      }
      var tgt = (n && n !== document.body && n !== document.documentElement) ? n : (document.scrollingElement || document.documentElement);
      tgt.scrollBy(0, dy);
    } else if (kind === 'down') { fire(el, 'pointerdown', x, y, { buttons: 1 }); fire(el, 'mousedown', x, y, { buttons: 1 }); }
    else if (kind === 'move') { fire(el, 'pointermove', x, y, { buttons: 1 }); fire(el, 'mousemove', x, y, { buttons: 1 }); }
    else if (kind === 'up') { fire(el, 'pointerup', x, y); fire(el, 'mouseup', x, y); }
  }

  /* ---- chữ gõ từ điện thoại ---- */
  function text(m) {
    var a = document.activeElement;
    if (a && a.tagName === 'IFRAME') { try { a.contentWindow.postMessage({ tv: 'rcText', m: m }, '*'); } catch (e) {} return; }
    if (!a) return;
    if (m.action === 'enter') {
      if (a.isContentEditable) document.execCommand('insertParagraph');
      else if (a.tagName === 'TEXTAREA') { a.setRangeText('\n', a.selectionStart, a.selectionEnd, 'end'); a.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (a.tagName === 'INPUT') {
        ['keydown', 'keypress', 'keyup'].forEach(function (t) { a.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })); });
      }
      return;
    }
    var del = Math.max(0, m.del | 0), ins = typeof m.ins === 'string' ? m.ins : '';
    if (a.isContentEditable) {
      for (var i = 0; i < del; i++) document.execCommand('delete');
      if (ins) document.execCommand('insertText', false, ins);
    } else if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
      var s = a.selectionStart == null ? a.value.length : a.selectionStart, e = a.selectionEnd == null ? s : a.selectionEnd;
      var from = s !== e ? s : Math.max(0, s - del);
      a.setRangeText(ins, from, e, 'end');
      a.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  /* ---- phím mũi tên: ô chọn (viền neon, thanh dưới viền vàng như Android), nhảy theo hướng, mục chọn cuộn giữa màn hình ---- */
  var rcCur = null;
  function rcValid(e) { return !!e && document.body.contains(e) && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'; }
  function rcCandidates() {
    var sel = 'button,a[href],input,textarea,select,[tabindex]:not([tabindex="-1"]),iframe';
    var modal = document.getElementById('modal'), menu = document.getElementById('menu');
    var scopes;
    if (modal && !modal.hidden) scopes = [modal];                                   // hộp thoại: chỉ chọn trong hộp
    else if (menu && !menu.hidden) scopes = [menu];                                 // menu: chỉ chọn trong menu
    else { var pane = document.querySelector('[id^="p-"].on'); scopes = (pane ? [pane] : []).concat([document.getElementById('bar')]); }   // trang đang mở + thanh dưới
    var out = [];
    scopes.forEach(function (sc) {
      if (!sc) return;
      Array.prototype.forEach.call(sc.querySelectorAll(sel), function (e) {
        var r = e.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && out.indexOf(e) < 0) out.push(e);
      });
    });
    return out;
  }
  function rcSelect(e) {
    if (rcCur) rcCur.classList.remove('rc-sel');
    rcCur = e; e.classList.add('rc-sel');
    try { e.focus({ preventScroll: true }); } catch (x) { }
    if (e.scrollIntoView && !(e.closest && e.closest('#bar'))) e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }
  function spatial(dir) {
    var act = document.activeElement;
    if (act && act.tagName === 'IFRAME') { try { act.contentWindow.postMessage({ tv: 'rcKey', key: dir }, '*'); } catch (e) {} return; }
    var list = rcCandidates();
    if (!list.length) return;
    var cur = rcValid(rcCur) && list.indexOf(rcCur) >= 0 ? rcCur : null;
    if (!cur) {                                   // chưa có ô chọn: bắt đầu từ ô đầu tiên (trên-trái)
      if (act && act !== document.body && list.indexOf(act) >= 0) cur = act;
      else {
        rcSelect(list.slice().sort(function (a, b) {
          var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          return (Math.round(ra.top / 24) - Math.round(rb.top / 24)) || (ra.left - rb.left);
        })[0]);
        return;
      }
    }
    var r0 = cur.getBoundingClientRect(), fx = r0.left + r0.width / 2, fy = r0.top + r0.height / 2, best = null, bs = Infinity;
    list.forEach(function (e) {
      if (e === cur) return;
      var r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - fx, dy = y - fy, ok, main, cross;
      if (dir === 'up') { ok = dy < -2; main = -dy; cross = Math.abs(dx); } else if (dir === 'down') { ok = dy > 2; main = dy; cross = Math.abs(dx); }
      else if (dir === 'left') { ok = dx < -2; main = -dx; cross = Math.abs(dy); } else { ok = dx > 2; main = dx; cross = Math.abs(dy); }
      if (!ok) return;
      var sc = main + cross * 2.5; if (sc < bs) { bs = sc; best = e; }
    });
    if (best) rcSelect(best);
  }
  function okKey() {
    var a = document.activeElement;
    if (a && a.tagName === 'IFRAME') { try { a.contentWindow.postMessage({ tv: 'rcKey', key: 'ok' }, '*'); } catch (e) {} return; }
    if (a && a !== document.body) a.click();
  }

  /* ---- media ---- */
  var yt = { state: -1, time: 0 };
  function ytCmd(func, args) {
    Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (f) {
      if (/youtube/.test(f.src)) { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), '*'); } catch (e) {} }
    });
  }
  function media(cmd, level) {
    Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (f) { try { f.contentWindow.postMessage({ tv: 'rcMedia', cmd: cmd, level: level }, '*'); } catch (e) {} });
    Array.prototype.forEach.call(document.querySelectorAll('video,audio'), function (v) {
      if (cmd === 'playpause') { v.paused ? v.play() : v.pause(); }
      else if (cmd === 'rew') v.currentTime = Math.max(0, v.currentTime - 10);
      else if (cmd === 'fwd') v.currentTime += 10;
      else if (cmd === 'volume') v.volume = Math.max(0, Math.min(1, level / 100));
    });
    if (isTop) {
      if (cmd === 'playpause') ytCmd(yt.state === 1 ? 'pauseVideo' : 'playVideo');
      else if (cmd === 'rew') ytCmd('seekTo', [Math.max(0, yt.time - 10), true]);
      else if (cmd === 'fwd') ytCmd('seekTo', [yt.time + 10, true]);
      else if (cmd === 'volume') ytCmd('setVolume', [level]);
    }
  }

  /* ---- vòng điều khiển ở trang cha ---- */
  function showCursor() {
    if (!isTop || !mouseOn) return;
    if (!cursor) {
      cursor = document.createElement('div');
      cursor.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483000;pointer-events:none;filter:drop-shadow(0 0 3px #000);display:none';
      cursor.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l17 9-7 2-3 8z" fill="#19e3ff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      document.body.appendChild(cursor);
    }
    cursor.style.display = 'block'; cursor.style.transform = 'translate(' + cx + 'px,' + cy + 'px)';
  }
  function hideCursor() { if (cursor) cursor.style.display = 'none'; }
  function place() { if (!placed) { cx = innerWidth / 2; cy = innerHeight / 2; placed = true; } }

  var FWD = { move: 1, click: 1, longclick: 1, scroll: 1, dragstart: 1, dragend: 1, mouse: 1, key: 1, text: 1, enter: 1, media: 1 };
  function handle(json) {
    var o; try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return; }
    if (!o || !isTop) return;
    if (o.hasOwnProperty('mouse') && o.action !== 'mouse') mouseOn = !!o.mouse;
    // Đang xem YouTube / Trình duyệt / TV trong khung WebView2 riêng của Tivi.exe: chuyển lệnh sang khung đó (chuột/phím thật)
    if (FWD[o.action] && window.NativeViewActive && window.NativeViewActive() && window.TiviNative && window.TiviNative.available) {
      if (o.action === 'mouse') mouseOn = o.on !== false;
      hideCursor(); window.TiviNative.post('view.remote', o); return;
    }
    switch (o.action) {
      case 'move':
        if (!mouseOn) return; place();
        cx = Math.max(0, Math.min(innerWidth - 1, cx + (o.dx | 0) * 1.6)); cy = Math.max(0, Math.min(innerHeight - 1, cy + (o.dy | 0) * 1.6));
        showCursor(); if (dragging) pointer('move', cx, cy); break;
      case 'click': if (!mouseOn) return; place(); showCursor(); pointer('click', cx, cy); break;
      case 'longclick': if (!mouseOn) return; place(); showCursor(); pointer('longclick', cx, cy); break;
      case 'scroll': if (!mouseOn) return; place(); showCursor(); pointer('scroll', cx, cy, -(o.dy | 0) * 12); break;
      case 'dragstart': if (!mouseOn) return; place(); dragging = true; showCursor(); pointer('down', cx, cy); break;
      case 'dragend': if (dragging) { dragging = false; pointer('up', cx, cy); } break;
      case 'mouse': mouseOn = o.on !== false; if (!mouseOn) hideCursor(); break;
      case 'key':
        if (mouseOn) {      // chuột bật: phím mũi tên dịch con trỏ 60px, OK = bấm
          place();
          if (o.key === 'ok') { showCursor(); pointer('click', cx, cy); return; }
          var st = 60; if (o.key === 'up') cy -= st; else if (o.key === 'down') cy += st; else if (o.key === 'left') cx -= st; else if (o.key === 'right') cx += st; else return;
          cx = Math.max(0, Math.min(innerWidth - 1, cx)); cy = Math.max(0, Math.min(innerHeight - 1, cy)); showCursor();
        } else { hideCursor(); if (o.key === 'ok') okKey(); else spatial(o.key); }
        break;
      case 'text': case 'enter': text(o); break;
      case 'media': media(o.cmd); break;
      case 'volume': if ((o.level | 0) >= 0 && o.level <= 100) {
        if (window.TiviNative && window.TiviNative.available) window.TiviNative.call('volume.set', { level: o.level | 0 }).catch(function () {});  // bản Windows: âm lượng hệ thống
        else media('volume', o.level | 0);
      } break;
      case 'back': case 'home': if (window.TvApp) window.TvApp[o.action](); break;
    }
  }
  window.Remote = { handle: handle };

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (m && m.tv === 'rcPtr') pointer(m.kind, m.x, m.y, m.dy);
    else if (m && m.tv === 'rcText') text(m.m);
    else if (m && m.tv === 'rcKey') { if (m.key === 'ok') okKey(); else spatial(m.key); }
    else if (m && m.tv === 'rcMedia') media(m.cmd, m.level);
    else if (isTop && typeof m === 'string' && /youtube/.test(e.origin)) {   // trạng thái người phát YouTube (để bấm phát/dừng, tua)
      try { var d = JSON.parse(m); if (d.event === 'infoDelivery' && d.info) { if (d.info.playerState != null) yt.state = d.info.playerState; if (d.info.currentTime != null) yt.time = d.info.currentTime; } } catch (x) {}
    }
  });
})();

/* Giống cơ chế của Qrtuxa (webview-preload.js): chỉ TÌM nút "Bỏ qua quảng cáo" đang hiện thật trên màn hình
   >= 500ms rồi báo toạ độ; việc bấm do background.js gửi chuột thật (isTrusted = true).
   Mỗi lần báo cách nhau >= 2 giây; điểm bấm ngẫu nhiên trong vùng giữa nút. */
(function () {
  'use strict';
  var SELECTORS = ['.ytp-ad-skip-button', '.ytp-ad-skip-button-modern', '.ytp-skip-ad-button', '.videoAdUiSkipButton'];
  var shownSince = new WeakMap(), lastSent = 0, isTop = window === window.top, pending = null;

  function hiddenStyle(cs) { return cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1; }
  function reallyVisible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    if (r.bottom <= 0 || r.right <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
    if (hiddenStyle(getComputedStyle(el))) return false;
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) if (hiddenStyle(getComputedStyle(p))) return false;
    return !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  }
  function send(x, y) { try { chrome.runtime.sendMessage({ type: 'tv-skip', x: x, y: y }); } catch (e) {} }

  // Video nhúng (khung con): hỏi trang cha (app Tivi) vị trí khung để đổi sang toạ độ của cả trang. Không ai trả lời thì không bấm.
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!pending || e.source !== window.parent || !d || d.tvAd !== 'offset') return;
    var p = pending; pending = null; clearTimeout(p.t);
    send(p.x + (+d.left || 0), p.y + (+d.top || 0));
  });
  function report(x, y) {
    if (isTop) { send(x, y); return; }
    if (pending) return;
    pending = { x: x, y: y, t: setTimeout(function () { pending = null; }, 500) };
    try { window.parent.postMessage({ tvAd: 'offset?' }, '*'); } catch (e) { pending = null; }
  }

  setInterval(function () {
    try {
      if (document.visibilityState !== 'visible') return;
      var now = Date.now();
      for (var s = 0; s < SELECTORS.length; s++) {
        var list = document.querySelectorAll(SELECTORS[s]);
        for (var i = 0; i < list.length; i++) {
          var btn = list[i];
          if (!reallyVisible(btn)) { shownSince.delete(btn); continue; }
          var t0 = shownSince.get(btn);
          if (!t0) { shownSince.set(btn, now); continue; }
          if (now - t0 < 500 || now - lastSent < 2000) continue;
          var r = btn.getBoundingClientRect();
          lastSent = now; shownSince.delete(btn);
          report(r.left + r.width * (0.35 + Math.random() * 0.3), r.top + r.height * (0.35 + Math.random() * 0.3));
          return;
        }
      }
    } catch (e) {}
  }, 250);
})();

/* Con trỏ chuột vẽ trong trang của khung WebView2 riêng (YouTube / Trình duyệt / TV) khi điện thoại điều khiển.
   Vị trí do Tivi.exe giữ và gọi window.__tvCur(x, y, hiện). Chuột/phím thật được Tivi.exe gửi qua giao thức DevTools. */
(function () {
  'use strict';
  if (window.top !== window) return;
  var el = null;
  window.__tvCur = function (x, y, show) {
    try {
      var host = document.fullscreenElement || document.documentElement;
      if (!host) return;
      if (!el) {
        el = document.createElement('div');
        el.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 0 3px #000);display:none';
        el.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2l17 9-7 2-3 8z" fill="#19e3ff" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      }
      if (el.parentNode !== host) host.appendChild(el);
      el.style.display = show ? 'block' : 'none';
      el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    } catch (e) {}
  };
})();

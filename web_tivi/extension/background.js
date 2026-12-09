/* Bấm chuột THẬT (qua giao thức debugger của trình duyệt) tại toạ độ content.js báo,
   giống performTrustedSkipClick của Qrtuxa: di chuột -> nhấn -> nhả, có độ trễ ngẫu nhiên.
   Khi đang bấm, trình duyệt hiện thanh "... đang gỡ lỗi trình duyệt này" trong vài giây - đó là bình thường. */
var busy = false;
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rnd(a, b) { return a + Math.random() * (b - a); }

chrome.runtime.onMessage.addListener(function (m, sender) {
  if (!m || m.type !== 'tv-skip' || !sender.tab || !isFinite(m.x) || !isFinite(m.y) || busy) return;
  busy = true;
  trustedClick(sender.tab.id, Math.round(m.x), Math.round(m.y)).catch(function () {}).then(function () { busy = false; });
});

async function trustedClick(tabId, x, y) {
  var target = { tabId: tabId };
  try { await chrome.debugger.attach(target, '1.3'); }
  catch (e) { if (!/already attached/i.test(String(e && e.message))) return; }
  var ev = function (type, extra) { return chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', Object.assign({ type: type, x: x, y: y, button: 'left', clickCount: 1 }, extra || {})); };
  try {
    await ev('mouseMoved', { button: 'none', clickCount: 0 });
    await sleep(rnd(70, 160));
    await ev('mousePressed');
    await sleep(rnd(45, 110));
    await ev('mouseReleased');
  } finally {
    setTimeout(function () { chrome.debugger.detach(target).catch(function () {}); }, 1500);
  }
}

using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Threading.Tasks;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Web.WebView2.Core;
using NativeTivi.Native;

namespace NativeTivi
{
    public partial class MainWindow : Window
    {
        // Trang web được phục vụ qua địa chỉ https ảo, nên localStorage, service worker và camera đều hoạt động như trên web.
        private const string Host = "tivi.local";
        private readonly DispatcherTimer _timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(800) };
        private int _lastVolume = -1;
        private bool _lastMuted;

        public MainWindow()
        {
            InitializeComponent();
            Loaded += OnLoaded;
            Closed += (s, e) => _timer.Stop();
        }

        private async void OnLoaded(object sender, RoutedEventArgs e)
        {
            try
            {
                await Web.EnsureCoreWebView2Async();
                CoreWebView2 core = Web.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping(
                    Host, Path.Combine(AppContext.BaseDirectory, "web"),
                    CoreWebView2HostResourceAccessKind.Allow);
                core.WebMessageReceived += OnWebMessage;
                core.Navigate($"https://{Host}/index.html");

                _timer.Tick += (s, ev) => PushVolumeIfChanged();
                _timer.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không khởi tạo được WebView2: " + ex.Message +
                                "\nCài Microsoft Edge WebView2 Runtime rồi mở lại.", "Tivi");
            }
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            // Chỉ nhận lệnh từ trang của chính app (không nhận từ iframe trang ngoài trong mục Trình duyệt).
            if (e.Source == null || !e.Source.StartsWith($"https://{Host}/", StringComparison.OrdinalIgnoreCase))
                return;

            long id = 0;
            object result = null;
            string error = null;
            bool ok = true;
            try
            {
                using JsonDocument doc = JsonDocument.Parse(e.WebMessageAsJson);
                JsonElement root = doc.RootElement;
                if (root.TryGetProperty("id", out JsonElement idEl)) idEl.TryGetInt64(out id);
                string cmd = root.TryGetProperty("cmd", out JsonElement c) ? c.GetString() : "";
                JsonElement args = root.TryGetProperty("args", out JsonElement a) ? a : default;
                result = cmd != null && cmd.StartsWith("view.", StringComparison.Ordinal)
                    ? HandleView(cmd, args)
                    : cmd == "keyboard" ? ToggleKeyboard()
                    : cmd == "window.front" ? BringToFront()
                    : cmd == "update.run" ? StartUpdate(args)
                    : NativeBridge.Handle(cmd, args);
            }
            catch (Exception ex)
            {
                ok = false;
                error = ex.Message;
            }

            string json = JsonSerializer.Serialize(new { id, ok, result, error });
            Web.CoreWebView2?.PostWebMessageAsJson(json);
        }

        // ===== Các khung WebView2 riêng (như WebView của app TV Android): YouTube, Trình duyệt, TV =====
        // Nằm đè lên vùng nội dung, chừa 40px dưới cho thanh nút (HTML) và `top` px trên (thanh địa chỉ của Trình duyệt).
        // wt0..wt4: các tab của Trình duyệt, mỗi tab một khung WebView2 riêng
        private static readonly string[] ViewNames = { "yt", "web", "tv", "wt0", "wt1", "wt2", "wt3", "wt4" };
        private static readonly string[] AdHosts =
        {
            "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
            "google-analytics.com", "adnxs.com", "taboola.com", "outbrain.com", "popads.net",
            "propellerads.com", "adsterra.com", "exoclick.com", "pubmatic.com", "rubiconproject.com",
            "criteo.com", "scorecardresearch.com", "moatads.com", "amazon-adsystem.com"
        };
        private readonly Dictionary<string, WebView2> _views = new Dictionary<string, WebView2>();
        private readonly HashSet<string> _inited = new HashSet<string>();
        private string _active;
        private double _top;
        private bool _full;

        private static bool IsWebUrl(string u)
        {
            if (string.IsNullOrEmpty(u)) return false;
            if (u == "about:blank") return true;
            return Uri.TryCreate(u, UriKind.Absolute, out Uri x) && (x.Scheme == Uri.UriSchemeHttps || x.Scheme == Uri.UriSchemeHttp);
        }

        private static bool IsAdHost(string host)
        {
            string h = (host ?? "").ToLowerInvariant();
            while (true)
            {
                if (Array.IndexOf(AdHosts, h) >= 0) return true;
                int i = h.IndexOf('.');
                if (i < 0) return false;
                h = h.Substring(i + 1);
            }
        }

        private const string MobileUa = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

        private static string ReadInject(string file)
        {
            try { return File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "web", "inject", file)); }
            catch { return ""; }
        }

        // ===== Tự cập nhật (nút Cập nhật): chạy nền, tiến trình gửi về giao diện qua sự kiện "update" =====
        private object StartUpdate(JsonElement args)
        {
            string url = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("url", out JsonElement u) && u.ValueKind == JsonValueKind.String
                ? u.GetString() : "";
            _ = SelfUpdater.RunAsync(url, (state, text) =>
                Dispatcher.BeginInvoke(new Action(() => PostEvent(new { @event = "update", state, text }))));
            return new { started = true };
        }

        // ===== Trình duyệt: tải xuống và chụp màn hình (lưu vào thư mục Downloads của người dùng) =====
        private static string DownloadsDir()
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            Directory.CreateDirectory(dir);
            return dir;
        }

        private static string UniquePath(string dir, string name)
        {
            string p = Path.Combine(dir, name);
            string stem = Path.GetFileNameWithoutExtension(name), ext = Path.GetExtension(name);
            for (int i = 1; File.Exists(p) && i < 1000; i++) p = Path.Combine(dir, stem + " (" + i + ")" + ext);
            return p;
        }

        private void OnDownload(CoreWebView2DownloadStartingEventArgs e)
        {
            string name = Path.GetFileName(e.ResultFilePath);
            if (string.IsNullOrEmpty(name)) name = "tep-tai-xuong";
            string file = UniquePath(DownloadsDir(), name);
            e.ResultFilePath = file;
            e.Handled = true;                     // lưu thẳng vào Downloads, không hiện hộp thoại của WebView2
            string shown = Path.GetFileName(file);
            CoreWebView2DownloadOperation op = e.DownloadOperation;
            PostEvent(new { @event = "download", state = "start", name = shown });
            op.StateChanged += (s, a) =>
            {
                if (op.State == CoreWebView2DownloadState.Completed) PostEvent(new { @event = "download", state = "done", name = shown });
                else if (op.State == CoreWebView2DownloadState.Interrupted) PostEvent(new { @event = "download", state = "error", name = shown });
            };
        }

        private object StartShot(string name)
        {
            if (!_views.TryGetValue(name, out WebView2 wv) || wv.CoreWebView2 == null)
                throw new InvalidOperationException("Chưa có trang để chụp");
            _ = SaveShotAsync(wv.CoreWebView2);
            return new { started = true };
        }

        private async Task SaveShotAsync(CoreWebView2 core)
        {
            try
            {
                string file = UniquePath(DownloadsDir(), "Tivi_" + DateTime.Now.ToString("yyyyMMdd_HHmmss") + ".png");
                using var ms = new MemoryStream();
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms);
                File.WriteAllBytes(file, ms.ToArray());
                PostEvent(new { @event = "shot", name = Path.GetFileName(file) });
            }
            catch (Exception ex)
            {
                PostEvent(new { @event = "shot", error = ex.Message });
            }
        }

        private void PostEvent(object o)
        {
            try { Web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(o)); } catch { }
        }

        private object HandleView(string cmd, JsonElement args)
        {
            string name = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("name", out JsonElement nEl) && nEl.ValueKind == JsonValueKind.String
                ? nEl.GetString() : "";
            switch (cmd)
            {
                case "view.show":
                    {
                        if (Array.IndexOf(ViewNames, name) < 0) throw new ArgumentException("Tên khung không hợp lệ");
                        string url = args.TryGetProperty("url", out JsonElement uEl) && uEl.ValueKind == JsonValueKind.String ? uEl.GetString() : null;
                        double top = args.TryGetProperty("top", out JsonElement tEl) && tEl.ValueKind == JsonValueKind.Number ? tEl.GetDouble() : 0;
                        if (!string.IsNullOrEmpty(url) && !IsWebUrl(url)) throw new ArgumentException("Địa chỉ không hợp lệ");
                        _ = ShowViewAsync(name, url, top);
                        return new { };
                    }
                case "view.hide":
                    {
                        bool pause = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("pause", out JsonElement pEl) && pEl.ValueKind == JsonValueKind.True;
                        HideViews(pause);
                        return new { };
                    }
                case "view.stop":
                    {
                        if (_views.TryGetValue(name, out WebView2 sv) && sv.CoreWebView2 != null) sv.CoreWebView2.Navigate("about:blank");
                        return new { };
                    }
                case "view.back":
                    {
                        bool went = false;
                        if (_views.TryGetValue(name, out WebView2 bv) && bv.CoreWebView2 != null && bv.CoreWebView2.CanGoBack)
                        {
                            bv.CoreWebView2.GoBack();
                            went = true;
                        }
                        return new { went };
                    }
                case "view.shot":
                    return StartShot(name);
                case "view.remote":
                    RemoteToView(args);
                    return new { };
                default:
                    throw new ArgumentException("Lệnh không hỗ trợ: " + cmd);
            }
        }

        // Đưa cửa sổ Tivi lên trước (nhận tệp từ điện thoại khi đang ở nền)
        private object BringToFront()
        {
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Maximized;
            Show();
            Activate();
            Topmost = true; Topmost = false;     // mẹo để Windows cho nổi lên trên các cửa sổ khác
            Focus();
            return new { };
        }

        // ===== Bàn phím mini Telex (nổi, không chiếm tiêu điểm): gõ vào khung đang hiện, hoặc giao diện chính (Ghi chú...) =====
        private MiniKeyboardWindow _kb;

        private object ToggleKeyboard()
        {
            if (_kb == null)
            {
                _kb = new MiniKeyboardWindow(KbSend, KbEnter) { Owner = this };
                _kb.Show();
                _kb.PlaceBottomCenter(Root);
                Closed += (s, e) => { try { _kb.Close(); } catch { } };
                return new { open = true };
            }
            if (_kb.IsVisible) { _kb.Hide(); return new { open = false }; }
            _kb.ResetWord();
            _kb.Show();
            return new { open = true };
        }

        private CoreWebView2 KbTarget()
        {
            if (_active != null && _views.TryGetValue(_active, out WebView2 wv) && wv.CoreWebView2 != null && wv.Visibility == Visibility.Visible)
                return wv.CoreWebView2;
            return Web.CoreWebView2;
        }

        private CoreWebView2 _kbLast;

        private void KbSend(int del, string ins)
        {
            CoreWebView2 core = KbTarget();
            if (core == null) return;
            if (core != _kbLast) { _kbLast = core; if (del > 0) del = 0; }   // đổi khung: không xoá nhầm chữ của khung cũ
            for (int i = 0; i < Math.Min(200, del); i++) Key(core, "Backspace", "Backspace", 8, null);
            if (!string.IsNullOrEmpty(ins)) Cdp(core, "Input.insertText", new { text = ins });
        }

        private void KbEnter()
        {
            CoreWebView2 core = KbTarget();
            if (core != null) Key(core, "Enter", "Enter", 13, "\r");
        }

        private async Task ShowViewAsync(string name, string url, double top)
        {
            try
            {
                if (!_views.TryGetValue(name, out WebView2 wv))
                {
                    wv = new WebView2 { Visibility = Visibility.Collapsed };
                    _views[name] = wv;
                    Root.Children.Add(wv);         // thêm sau -> nằm trên khung giao diện chính
                }
                _active = name;
                _top = top;
                await wv.EnsureCoreWebView2Async(Web.CoreWebView2.Environment);
                if (_inited.Add(name)) await SetupViewAsync(name, wv);
                if (!string.IsNullOrEmpty(url)) wv.CoreWebView2.Navigate(url);
                if (_active != name) return;       // trong lúc chờ đã ẩn / đổi sang khung khác
                foreach (KeyValuePair<string, WebView2> kv in _views)
                    if (kv.Key != name) kv.Value.Visibility = Visibility.Collapsed;
                wv.Margin = _full ? new Thickness(0) : new Thickness(0, _top, 0, 40);
                wv.Visibility = Visibility.Visible;
                wv.Focus();
            }
            catch (Exception ex)
            {
                PostEvent(new { @event = "viewerror", name, message = ex.Message });
            }
        }

        private async Task SetupViewAsync(string name, WebView2 wv)
        {
            CoreWebView2 core = wv.CoreWebView2;
            core.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;                  // không mở cửa sổ mới: mở ngay trong khung này
                if (IsWebUrl(e.Uri)) core.Navigate(e.Uri);
            };
            core.ContainsFullScreenElementChanged += (s, e) => SetFullscreen(core.ContainsFullScreenElement, wv);
            core.Settings.IsPasswordAutosaveEnabled = true;      // lưu mật khẩu bằng hộp hỏi của WebView2 và tự điền
            core.Settings.IsGeneralAutofillEnabled = true;
            core.DocumentTitleChanged += (s, e) => PostEvent(new { @event = "viewtitle", name, title = core.DocumentTitle });
            core.DownloadStarting += (s, e) => OnDownload(e);
            core.SourceChanged += (s, e) => PostEvent(new { @event = "viewurl", name, url = core.Source });
            string cur = ReadInject("cursor.js");
            if (cur.Length > 0) await core.AddScriptToExecuteOnDocumentCreatedAsync(cur);
            core.NavigationCompleted += (s, e) => { if (_active == name && _placed && _mouseOn) ShowCursor(wv, true); };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, e) =>
            {
                try
                {
                    if (IsAdHost(new Uri(e.Request.Uri).Host))
                        e.Response = core.Environment.CreateWebResourceResponse(null, 204, "No Content", "");
                }
                catch { }
            };
            if (name == "yt")
            {
                // Giao diện YouTube bản điện thoại như Android: UA Chrome Android (YouTube tự trả m.youtube.com)
                core.Settings.UserAgent = MobileUa;
                string js = ReadInject("yt.js");
                if (js.Length > 0) await core.AddScriptToExecuteOnDocumentCreatedAsync(js);
                string hide = ReadInject("yt-hide.js");   // ẩn Shorts, thanh lọc trang chủ, danh sách phát bên cạnh
                if (hide.Length > 0) await core.AddScriptToExecuteOnDocumentCreatedAsync(hide);
            }
            else if (name == "tv")
            {
                string js = ReadInject("tv.js");
                if (js.Length > 0) core.NavigationCompleted += (s, e) => { _ = core.ExecuteScriptAsync(js); };
            }
        }

        // ===== Nút ← nổi khi xem toàn màn hình (như Android khi thanh dưới bị ẩn) =====
        private FullscreenBackWindow _fsBack;

        private void ShowFullscreenBack(bool on)
        {
            if (!on)
            {
                if (_fsBack != null && _fsBack.IsVisible) _fsBack.Hide();
                return;
            }
            if (_fsBack == null)
            {
                _fsBack = new FullscreenBackWindow(ExitFullscreenFromButton) { Owner = this };
                LocationChanged += (s, e) => PlaceFsBack();
                SizeChanged += (s, e) => PlaceFsBack();
                Closed += (s, e) => { try { _fsBack.Close(); } catch { } };
            }
            PlaceFsBack();
            if (!_fsBack.IsVisible) _fsBack.Show();
        }

        private void PlaceFsBack()
        {
            if (_fsBack == null) return;
            _fsBack.Left = Left + 8;
            _fsBack.Top = Top + 8;
        }

        private async void ExitFullscreenFromButton()
        {
            try
            {
                if (_active != null && _views.TryGetValue(_active, out WebView2 wv) && wv.CoreWebView2 != null)
                    await wv.CoreWebView2.ExecuteScriptAsync("if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();");
            }
            catch { }
            // Nếu trang không tự thoát, đưa cửa sổ về bình thường (SetFullscreen(false) chạy lại an toàn)
            if (_full && _active != null && _views.TryGetValue(_active, out WebView2 v2)) SetFullscreen(false, v2);
        }

        private void SetFullscreen(bool on, WebView2 wv)
        {
            _full = on;
            ShowFullscreenBack(on);
            if (on)
            {
                WindowStyle = WindowStyle.None;
                WindowState = WindowState.Normal;
                WindowState = WindowState.Maximized;
                wv.Margin = new Thickness(0);
            }
            else
            {
                WindowStyle = WindowStyle.SingleBorderWindow;
                wv.Margin = new Thickness(0, _top, 0, 40);
            }
        }

        private void HideViews(bool pause)
        {
            _active = null;
            ShowFullscreenBack(false);
            if (_full) { _full = false; WindowStyle = WindowStyle.SingleBorderWindow; }
            foreach (WebView2 wv in _views.Values)
            {
                if (pause && wv.CoreWebView2 != null)
                    _ = wv.CoreWebView2.ExecuteScriptAsync("document.querySelectorAll('video,audio').forEach(function(v){try{v.pause()}catch(e){}})");
                wv.Visibility = Visibility.Collapsed;
            }
        }

        // ===== Điện thoại điều khiển (DKTV) -> khung WebView2 đang hiện: chuột / phím / chữ thật qua giao thức DevTools =====
        private double _cx, _cy;
        private bool _placed, _mouseOn = true, _drag;

        private static double Num(JsonElement o, string name) =>
            o.ValueKind == JsonValueKind.Object && o.TryGetProperty(name, out JsonElement v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : 0;

        private static string Text(JsonElement o, string name) =>
            o.ValueKind == JsonValueKind.Object && o.TryGetProperty(name, out JsonElement v) && v.ValueKind == JsonValueKind.String ? v.GetString() : "";

        private static void Cdp(CoreWebView2 core, string method, object p)
        {
            try { _ = core.CallDevToolsProtocolMethodAsync(method, JsonSerializer.Serialize(p)); } catch { }
        }

        private void Mouse(CoreWebView2 core, string type, string button, int buttons, int clicks, double dy)
        {
            Cdp(core, "Input.dispatchMouseEvent", new { type, x = _cx, y = _cy, button, buttons, clickCount = clicks, deltaX = 0, deltaY = dy });
        }

        private static void Key(CoreWebView2 core, string key, string code, int vk, string text)
        {
            Cdp(core, "Input.dispatchKeyEvent", new { type = string.IsNullOrEmpty(text) ? "rawKeyDown" : "keyDown", key, code, windowsVirtualKeyCode = vk, nativeVirtualKeyCode = vk, text = text ?? "" });
            Cdp(core, "Input.dispatchKeyEvent", new { type = "keyUp", key, code, windowsVirtualKeyCode = vk, nativeVirtualKeyCode = vk });
        }

        private void ShowCursor(WebView2 wv, bool show)
        {
            if (wv.CoreWebView2 == null) return;
            string js = string.Format(CultureInfo.InvariantCulture, "window.__tvCur&&window.__tvCur({0},{1},{2})", _cx, _cy, show ? "true" : "false");
            _ = wv.CoreWebView2.ExecuteScriptAsync(js);
        }

        private void RemoteToView(JsonElement o)
        {
            if (_active == null || !_views.TryGetValue(_active, out WebView2 wv) || wv.CoreWebView2 == null || wv.Visibility != Visibility.Visible) return;
            CoreWebView2 core = wv.CoreWebView2;
            string act = Text(o, "action");
            if (o.TryGetProperty("mouse", out JsonElement mEl) && act != "mouse" && (mEl.ValueKind == JsonValueKind.True || mEl.ValueKind == JsonValueKind.False))
                _mouseOn = mEl.ValueKind == JsonValueKind.True;
            double w = Math.Max(1, wv.ActualWidth), h = Math.Max(1, wv.ActualHeight);
            if (!_placed) { _cx = w / 2; _cy = h / 2; _placed = true; }
            _cx = Math.Max(0, Math.Min(w - 1, _cx));
            _cy = Math.Max(0, Math.Min(h - 1, _cy));

            switch (act)
            {
                case "move":
                    if (!_mouseOn) return;
                    _cx = Math.Max(0, Math.Min(w - 1, _cx + (int)Num(o, "dx") * 1.6));
                    _cy = Math.Max(0, Math.Min(h - 1, _cy + (int)Num(o, "dy") * 1.6));
                    Mouse(core, "mouseMoved", "none", _drag ? 1 : 0, 0, 0);
                    ShowCursor(wv, true);
                    break;
                case "click":
                    if (!_mouseOn) return;
                    ClickAt(core, wv);
                    break;
                case "longclick":
                    if (!_mouseOn) return;
                    Mouse(core, "mouseMoved", "none", 0, 0, 0);
                    Mouse(core, "mousePressed", "right", 2, 1, 0);
                    Mouse(core, "mouseReleased", "right", 0, 1, 0);
                    ShowCursor(wv, true);
                    break;
                case "scroll":
                    if (!_mouseOn) return;
                    Mouse(core, "mouseWheel", "none", 0, 0, -(int)Num(o, "dy") * 12);
                    ShowCursor(wv, true);
                    break;
                case "dragstart":
                    if (!_mouseOn) return;
                    _drag = true;
                    Mouse(core, "mouseMoved", "none", 0, 0, 0);
                    Mouse(core, "mousePressed", "left", 1, 1, 0);
                    ShowCursor(wv, true);
                    break;
                case "dragend":
                    if (_drag) { _drag = false; Mouse(core, "mouseReleased", "left", 0, 1, 0); }
                    break;
                case "mouse":
                    _mouseOn = !(o.TryGetProperty("on", out JsonElement onEl) && onEl.ValueKind == JsonValueKind.False);
                    ShowCursor(wv, _mouseOn);
                    break;
                case "key":
                    {
                        string k = Text(o, "key");
                        if (_mouseOn)
                        {
                            // chuột bật: mũi tên dịch con trỏ 60px, OK = bấm
                            if (k == "ok") { ClickAt(core, wv); return; }
                            if (k == "up") _cy -= 60; else if (k == "down") _cy += 60; else if (k == "left") _cx -= 60; else if (k == "right") _cx += 60; else return;
                            _cx = Math.Max(0, Math.Min(w - 1, _cx));
                            _cy = Math.Max(0, Math.Min(h - 1, _cy));
                            Mouse(core, "mouseMoved", "none", 0, 0, 0);
                            ShowCursor(wv, true);
                        }
                        else
                        {
                            ShowCursor(wv, false);
                            if (k == "ok") Key(core, "Enter", "Enter", 13, "\r");
                            else if (k == "up") Key(core, "ArrowUp", "ArrowUp", 38, null);
                            else if (k == "down") Key(core, "ArrowDown", "ArrowDown", 40, null);
                            else if (k == "left") Key(core, "ArrowLeft", "ArrowLeft", 37, null);
                            else if (k == "right") Key(core, "ArrowRight", "ArrowRight", 39, null);
                        }
                        break;
                    }
                case "enter":
                    Key(core, "Enter", "Enter", 13, "\r");
                    break;
                case "text":
                    {
                        int del = Math.Max(0, Math.Min(200, (int)Num(o, "del")));
                        for (int i = 0; i < del; i++) Key(core, "Backspace", "Backspace", 8, null);
                        string ins = Text(o, "ins");
                        if (ins.Length > 0) Cdp(core, "Input.insertText", new { text = ins });
                        if (Text(o, "action") == "enter") Key(core, "Enter", "Enter", 13, "\r");
                        break;
                    }
                case "media":
                    {
                        string cmd = Text(o, "cmd");
                        string body = cmd == "playpause" ? "v.paused?v.play():v.pause()"
                                    : cmd == "rew" ? "v.currentTime=Math.max(0,v.currentTime-10)"
                                    : cmd == "fwd" ? "v.currentTime+=10" : "";
                        if (body.Length > 0)
                            _ = core.ExecuteScriptAsync("(function(){var v=document.querySelector('video.html5-main-video')||document.querySelector('video');if(v){try{" + body + "}catch(e){}}})()");
                        break;
                    }
            }
        }

        private void ClickAt(CoreWebView2 core, WebView2 wv)
        {
            Mouse(core, "mouseMoved", "none", 0, 0, 0);
            Mouse(core, "mousePressed", "left", 1, 1, 0);
            Mouse(core, "mouseReleased", "left", 0, 1, 0);
            ShowCursor(wv, true);
        }

        private void PushVolumeIfChanged()
        {
            try
            {
                int level = SystemVolume.Get();
                bool muted = SystemVolume.IsMuted();
                if (level == _lastVolume && muted == _lastMuted) return;
                _lastVolume = level;
                _lastMuted = muted;
                Web.CoreWebView2?.PostWebMessageAsJson(
                    JsonSerializer.Serialize(new { @event = "volume", level, muted }));
            }
            catch
            {
                // Thiết bị âm thanh có thể tạm thời không có; thử lại ở lần tick sau.
            }
        }
    }
}

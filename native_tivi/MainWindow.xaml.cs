using System;
using System.Collections.Generic;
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
        private static readonly string[] ViewNames = { "yt", "web", "tv" };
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

        private static string ReadInject(string file)
        {
            try { return File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "web", "inject", file)); }
            catch { return ""; }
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
                default:
                    throw new ArgumentException("Lệnh không hỗ trợ: " + cmd);
            }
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
            core.SourceChanged += (s, e) => PostEvent(new { @event = "viewurl", name, url = core.Source });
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
                string js = ReadInject("yt.js");
                if (js.Length > 0) await core.AddScriptToExecuteOnDocumentCreatedAsync(js);
            }
            else if (name == "tv")
            {
                string js = ReadInject("tv.js");
                if (js.Length > 0) core.NavigationCompleted += (s, e) => { _ = core.ExecuteScriptAsync(js); };
            }
        }

        private void SetFullscreen(bool on, WebView2 wv)
        {
            _full = on;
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
            if (_full) { _full = false; WindowStyle = WindowStyle.SingleBorderWindow; }
            foreach (WebView2 wv in _views.Values)
            {
                if (pause && wv.CoreWebView2 != null)
                    _ = wv.CoreWebView2.ExecuteScriptAsync("document.querySelectorAll('video,audio').forEach(function(v){try{v.pause()}catch(e){}})");
                wv.Visibility = Visibility.Collapsed;
            }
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

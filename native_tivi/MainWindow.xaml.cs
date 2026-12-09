using System;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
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
            SourceInitialized += (s, e) =>
            {
                HwndSource src = HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
                src.AddHook(WndProc);
                Snip.Attach(src.Handle);
            };
            Snip.Captured += OnSnipCaptured;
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
                result = NativeBridge.Handle(cmd, args);
            }
            catch (Exception ex)
            {
                ok = false;
                error = ex.Message;
            }

            string json = JsonSerializer.Serialize(new { id, ok, result, error });
            Web.CoreWebView2?.PostWebMessageAsJson(json);
        }

        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (msg == Snip.WM_CLIPBOARDUPDATE) Snip.OnClipboardUpdate();
            return IntPtr.Zero;
        }

        private void OnSnipCaptured(string b64)
        {
            CoreWebView2 core = Web.CoreWebView2;
            if (core == null) return;
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { @event = "snip", data = b64 }));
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

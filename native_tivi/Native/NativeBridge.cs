using System;
using System.Diagnostics;
using System.Text.Json;

namespace NativeTivi.Native
{
    // Bảng lệnh từ giao diện web. Mỗi lệnh trả về một object (được gửi lại JS) hoặc ném lỗi.
    public static class NativeBridge
    {
        public static object Handle(string cmd, JsonElement args)
        {
            switch (cmd)
            {
                case "volume.get":
                    return new { level = SystemVolume.Get(), muted = SystemVolume.IsMuted() };
                case "volume.set":
                    SystemVolume.Set(Int(args, "level"));
                    return new { level = SystemVolume.Get() };
                case "volume.mute":
                    SystemVolume.SetMuted(Bool(args, "on"));
                    return new { muted = SystemVolume.IsMuted() };
                case "brightness.get":
                    {
                        int? b = Brightness.Get();
                        return new { level = b, supported = b.HasValue };
                    }
                case "brightness.set":
                    return new { level = Brightness.Set(Int(args, "level")) };
                case "power":
                    return Power.Run(Str(args, "action"), Int(args, "delay", 5));
                case "power.cancel":
                    Power.CancelPending();
                    return new { };
                case "keyboard.os":
                    Process.Start(new ProcessStartInfo("osk.exe") { UseShellExecute = true });
                    return new { };
                case "settings":
                    Process.Start(new ProcessStartInfo("ms-settings:") { UseShellExecute = true });
                    return new { };
                case "update.open":
                    {
                        string url = Str(args, "url");
                        // Chỉ mở đúng link phát hành của repo này
                        if (!url.StartsWith("https://github.com/trinhconghau22111999-arch/cha/releases/", StringComparison.Ordinal))
                            throw new ArgumentException("Link không hợp lệ");
                        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                        return new { };
                    }
                case "apps.list":
                    return StartMenuApps.List();
                case "apps.icon":
                    return StartMenuApps.GetIcon(Int(args, "id", -1));
                case "apps.launch":
                    return StartMenuApps.Launch(Int(args, "id", -1));
                case "app.exit":
                    System.Windows.Application.Current.Dispatcher.BeginInvoke(new Action(() => System.Windows.Application.Current.Shutdown()));
                    return new { };
                default:
                    throw new ArgumentException("Lệnh không hỗ trợ: " + cmd);
            }
        }

        private static int Int(JsonElement a, string name, int def = 0) =>
            a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number
                ? (int)v.GetDouble() : def;

        private static bool Bool(JsonElement a, string name) =>
            a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

        private static string Str(JsonElement a, string name) =>
            a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
                ? v.GetString() : "";
    }
}

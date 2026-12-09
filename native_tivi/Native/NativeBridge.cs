using System;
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

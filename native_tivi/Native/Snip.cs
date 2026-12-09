using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Media.Imaging;

namespace NativeTivi.Native
{
    // Chụp một phần màn hình: mở công cụ Cắt có sẵn của Windows (Win+Shift+S), rồi lấy ảnh từ clipboard
    // ngay khi người dùng chụp xong (nhận sự kiện clipboard, không quét liên tục).
    public static class Snip
    {
        public const int WM_CLIPBOARDUPDATE = 0x031D;
        private static DateTime _armedUntil = DateTime.MinValue;

        public static event Action<string> Captured; // ảnh PNG dạng base64

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool AddClipboardFormatListener(IntPtr hwnd);

        public static void Attach(IntPtr hwnd) => AddClipboardFormatListener(hwnd);

        public static void Start()
        {
            _armedUntil = DateTime.UtcNow.AddSeconds(90);
            Process.Start(new ProcessStartInfo("ms-screenclip:") { UseShellExecute = true });
        }

        public static void OnClipboardUpdate()
        {
            if (DateTime.UtcNow > _armedUntil) return;
            string b64 = ReadClipboardPng();
            if (b64 == null) return;
            _armedUntil = DateTime.MinValue;
            Captured?.Invoke(b64);
        }

        private static string ReadClipboardPng()
        {
            try
            {
                if (!Clipboard.ContainsImage()) return null;
                BitmapSource img = Clipboard.GetImage();
                if (img == null) return null;
                var enc = new PngBitmapEncoder();
                enc.Frames.Add(BitmapFrame.Create(img));
                using var ms = new MemoryStream();
                enc.Save(ms);
                return Convert.ToBase64String(ms.ToArray());
            }
            catch
            {
                return null; // clipboard đang bị khoá; lần cập nhật sau sẽ thử lại
            }
        }
    }
}

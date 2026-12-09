using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace NativeTivi.Native
{
    // Nguồn: tắt, khởi động lại, ngủ, khoá màn hình. Chỉ nhận đúng các hành động liệt kê ở đây.
    public static class Power
    {
        [DllImport("user32.dll")]
        private static extern bool LockWorkStation();

        public static object Run(string action, int delaySeconds)
        {
            int delay = Math.Clamp(delaySeconds, 0, 300);
            switch (action)
            {
                case "shutdown": Shell("shutdown", $"/s /t {delay}"); break;
                case "restart": Shell("shutdown", $"/r /t {delay}"); break;
                case "sleep": Shell("rundll32.exe", "powrprof.dll,SetSuspendState 0,1,0"); break;
                case "lock": LockWorkStation(); break;
                default: throw new ArgumentException("Hành động không hỗ trợ: " + action);
            }
            return new { action };
        }

        public static void CancelPending() => Shell("shutdown", "/a");

        private static void Shell(string file, string args)
        {
            using var p = Process.Start(new ProcessStartInfo(file, args)
            {
                UseShellExecute = false,
                CreateNoWindow = true
            });
        }
    }
}

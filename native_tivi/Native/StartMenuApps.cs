using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;

namespace NativeTivi.Native
{
    // Danh sách ứng dụng trong Start Menu (các lối tắt .lnk), có biểu tượng, mở bằng một chạm.
    // Chỉ mở đúng các mục đã liệt kê (theo số thứ tự trong danh sách gần nhất), không mở đường dẫn tuỳ ý.
    public static class StartMenuApps
    {
        private static readonly object Gate = new object();
        private static List<KeyValuePair<string, string>> _apps = new List<KeyValuePair<string, string>>();
        private static readonly Dictionary<int, string> IconCache = new Dictionary<int, string>();

        private static readonly string[] Skip = { "uninstall", "gỡ cài đặt", "gỡ bỏ", "readme", "release notes", "help", "trợ giúp", "website" };

        public static object List()
        {
            var found = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (Environment.SpecialFolder sf in new[] { Environment.SpecialFolder.CommonPrograms, Environment.SpecialFolder.Programs })
            {
                string dir;
                try { dir = Environment.GetFolderPath(sf); } catch { continue; }
                if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                IEnumerable<string> files;
                try { files = Directory.EnumerateFiles(dir, "*.lnk", SearchOption.AllDirectories); } catch { continue; }
                foreach (string f in files)
                {
                    string name = Path.GetFileNameWithoutExtension(f);
                    string low = name.ToLowerInvariant();
                    if (Skip.Any(s => low.Contains(s))) continue;
                    if (!found.ContainsKey(name)) found[name] = f;
                }
            }
            lock (Gate)
            {
                _apps = found.OrderBy(k => k.Key, StringComparer.CurrentCultureIgnoreCase).ToList();
                IconCache.Clear();
                return new { apps = _apps.Select((k, i) => new { id = i, name = k.Key }).ToArray() };
            }
        }

        // Biểu tượng của lối tắt, dạng data URI PNG ("" nếu không lấy được)
        public static object GetIcon(int id)
        {
            string path;
            lock (Gate)
            {
                if (IconCache.TryGetValue(id, out string c)) return new { icon = c };
                if (id < 0 || id >= _apps.Count) throw new ArgumentException("Mục không tồn tại");
                path = _apps[id].Value;
            }
            string uri = "";
            try
            {
                using (System.Drawing.Icon ico = System.Drawing.Icon.ExtractAssociatedIcon(path))
                using (Bitmap bmp = ico?.ToBitmap())
                using (var ms = new MemoryStream())
                {
                    if (bmp != null)
                    {
                        bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
                        uri = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
            catch { }
            lock (Gate) IconCache[id] = uri;
            return new { icon = uri };
        }

        public static object Launch(int id)
        {
            string path;
            lock (Gate)
            {
                if (id < 0 || id >= _apps.Count) throw new ArgumentException("Mục không tồn tại");
                path = _apps[id].Value;
            }
            Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            return new { };
        }
    }
}

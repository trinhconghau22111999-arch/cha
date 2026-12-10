using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;

namespace NativeTivi.Native
{
    /// <summary>
    /// Tự cập nhật bản Windows, giống nút "Cập nhật" trên Android: tải Tivi-Windows.zip mới nhất từ GitHub Releases,
    /// giải nén vào thư mục tạm, rồi thoát Tivi. Một script PowerShell nhỏ chờ Tivi.exe thoát, chép đè lên thư mục
    /// cài đặt (không xoá file cũ, nên dữ liệu người dùng còn nguyên) và mở lại Tivi.exe. Nếu chép lỗi thì khôi phục exe cũ.
    /// </summary>
    public static class SelfUpdater
    {
        private const string Prefix = "https://github.com/trinhconghau22111999-arch/cha/releases/";
        private const string ZipName = "Tivi-Windows.zip";
        private static int _running;

        /// <summary>Chạy nền. report(state, text) gửi tiến trình về giao diện: download | extract | restart | error.</summary>
        public static async Task RunAsync(string url, Action<string, string> report)
        {
            if (Interlocked.Exchange(ref _running, 1) == 1)
            {
                report("error", "Đang cập nhật, chờ chút...");
                return;
            }
            string work = null;
            try
            {
                // Chỉ tải đúng gói phát hành của repo này
                if (string.IsNullOrEmpty(url) || !url.StartsWith(Prefix, StringComparison.Ordinal) || !url.EndsWith("/" + ZipName, StringComparison.Ordinal))
                    throw new ArgumentException("Link cập nhật không hợp lệ");

                string exe = Environment.ProcessPath;
                if (string.IsNullOrEmpty(exe)) throw new InvalidOperationException("Không xác định được đường dẫn Tivi.exe");
                string dst = Path.GetDirectoryName(exe);

                work = Path.Combine(Path.GetTempPath(), "TiviUpdate_" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(work);
                string zip = Path.Combine(work, ZipName);
                string staged = Path.Combine(work, "staged");

                report("download", "Đang tải bản mới...");
                await DownloadAsync(url, zip, report);
                if (new FileInfo(zip).Length < 1000000L)
                    throw new InvalidOperationException("Gói tải về quá nhỏ, có thể bị lỗi");

                report("extract", "Đang giải nén...");
                ZipFile.ExtractToDirectory(zip, staged);
                if (!File.Exists(Path.Combine(staged, "Tivi.exe")))
                    throw new InvalidOperationException("Gói cập nhật thiếu Tivi.exe");
                File.Delete(zip);

                string script = Path.Combine(work, "apply-update.ps1");
                File.WriteAllText(script, ApplyScript, new UTF8Encoding(true));
                Process.Start(new ProcessStartInfo("powershell.exe")
                {
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + script + "\"" +
                                " -ParentPid " + Environment.ProcessId +
                                " -Src \"" + staged + "\" -Dst \"" + dst + "\" -Exe \"" + exe + "\""
                });

                report("restart", "Đang cài bản mới, Tivi sẽ tự mở lại...");
                await Task.Delay(1200);   // cho giao diện kịp nhận thông báo
                Application.Current.Dispatcher.BeginInvoke(new Action(() => Application.Current.Shutdown()));
            }
            catch (Exception ex)
            {
                _running = 0;
                report("error", "Cập nhật lỗi: " + ex.Message);
                if (work != null) { try { Directory.Delete(work, true); } catch { } }
            }
        }

        private static async Task DownloadAsync(string url, string zip, Action<string, string> report)
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(15) };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("TiviWindows-Updater");
            using HttpResponseMessage resp = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
            resp.EnsureSuccessStatusCode();
            long total = resp.Content.Headers.ContentLength ?? -1L;
            using Stream src = await resp.Content.ReadAsStreamAsync();
            using FileStream dst = File.Create(zip);
            byte[] buf = new byte[81920];
            long done = 0;
            int lastPct = 0;
            int n;
            while ((n = await src.ReadAsync(buf, 0, buf.Length)) > 0)
            {
                await dst.WriteAsync(buf, 0, n);
                done += n;
                if (total > 0)
                {
                    int pct = (int)(done * 100 / total);
                    if (pct >= lastPct + 10)
                    {
                        lastPct = pct;
                        report("download", "Đang tải bản mới: " + pct + "%");
                    }
                }
            }
        }

        // Script chạy sau khi Tivi thoát. Viết bằng ASCII để chạy chắc trên PowerShell 5.1 (có sẵn trên Windows 10).
        private const string ApplyScript = """
param([int]$ParentPid, [string]$Src, [string]$Dst, [string]$Exe)
$ErrorActionPreference = 'Stop'
$work = Split-Path -Parent $Src
$log = Join-Path $work 'update.log'
$backup = Join-Path $work 'backup'
function Log([string]$m) { try { Add-Content -LiteralPath $log -Value ((Get-Date -Format 's') + ' ' + $m) } catch { } }
try {
  Log "waiting for Tivi (pid $ParentPid) to exit"
  Wait-Process -Id $ParentPid -Timeout 90 -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  $oldExe = Join-Path $Dst 'Tivi.exe'
  if (Test-Path -LiteralPath $oldExe) { Copy-Item -LiteralPath $oldExe -Destination (Join-Path $backup 'Tivi.exe') -Force }
  & robocopy $Src $Dst /E /R:5 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy exit code $LASTEXITCODE" }
  Log 'copy ok'
  Start-Process -FilePath $Exe -WorkingDirectory $Dst
  Log 'relaunched'
  Remove-Item -LiteralPath $Src -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $backup -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  Log "update failed: $_"
  $b = Join-Path $backup 'Tivi.exe'
  if (Test-Path -LiteralPath $b) {
    try { Copy-Item -LiteralPath $b -Destination $oldExe -Force; Log 'restored old Tivi.exe' } catch { Log "restore failed: $_" }
  }
  Start-Process -FilePath $Exe -WorkingDirectory $Dst
}
""";
    }
}

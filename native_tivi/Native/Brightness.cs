using System;
using System.Collections.Generic;
using System.Management;
using System.Runtime.InteropServices;

namespace NativeTivi.Native
{
    // Độ sáng: màn hình trong laptop qua WMI; màn hình rời qua DDC/CI (dxva2). Không phải màn nào cũng hỗ trợ.
    public static class Brightness
    {
        public static int? Get() => WmiGet() ?? DdcGet();

        public static int Set(int percent)
        {
            percent = Math.Clamp(percent, 0, 100);
            if (!WmiSet(percent)) DdcSet(percent);
            return percent;
        }

        // ---- WMI (laptop) ----
        private static int? WmiGet()
        {
            try
            {
                var scope = new ManagementScope(@"root\WMI");
                using var q = new ManagementObjectSearcher(scope,
                    new ObjectQuery("SELECT CurrentBrightness FROM WmiMonitorBrightness"));
                foreach (ManagementObject o in q.Get())
                    return Convert.ToInt32(o["CurrentBrightness"]);
            }
            catch { }
            return null;
        }

        private static bool WmiSet(int percent)
        {
            try
            {
                var scope = new ManagementScope(@"root\WMI");
                using var q = new ManagementObjectSearcher(scope,
                    new ObjectQuery("SELECT * FROM WmiMonitorBrightnessMethods"));
                bool any = false;
                foreach (ManagementObject o in q.Get())
                {
                    o.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)percent });
                    any = true;
                }
                return any;
            }
            catch { return false; }
        }

        // ---- DDC/CI (màn hình rời) ----
        private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdc, IntPtr rect, IntPtr data);

        [DllImport("user32.dll")]
        private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc cb, IntPtr data);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint count);

        [DllImport("dxva2.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint count, [Out] PhysicalMonitor[] arr);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool GetMonitorBrightness(IntPtr handle, out uint min, out uint cur, out uint max);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool SetMonitorBrightness(IntPtr handle, uint value);

        [DllImport("dxva2.dll", SetLastError = true)]
        private static extern bool DestroyPhysicalMonitors(uint count, [In] PhysicalMonitor[] arr);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct PhysicalMonitor
        {
            public IntPtr hPhysicalMonitor;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
            public string szPhysicalMonitorDescription;
        }

        private static List<PhysicalMonitor> Physical()
        {
            var hmons = new List<IntPtr>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (h, dc, rc, d) => { hmons.Add(h); return true; }, IntPtr.Zero);

            var list = new List<PhysicalMonitor>();
            foreach (var h in hmons)
            {
                if (!GetNumberOfPhysicalMonitorsFromHMONITOR(h, out uint n) || n == 0) continue;
                var arr = new PhysicalMonitor[n];
                if (GetPhysicalMonitorsFromHMONITOR(h, n, arr)) list.AddRange(arr);
            }
            return list;
        }

        private static void Destroy(List<PhysicalMonitor> mons)
        {
            if (mons.Count > 0) DestroyPhysicalMonitors((uint)mons.Count, mons.ToArray());
        }

        private static int? DdcGet()
        {
            var mons = Physical();
            try
            {
                foreach (var m in mons)
                {
                    if (GetMonitorBrightness(m.hPhysicalMonitor, out uint min, out uint cur, out uint max) && max > min)
                        return (int)Math.Round((cur - min) * 100.0 / (max - min));
                }
                return null;
            }
            finally { Destroy(mons); }
        }

        private static void DdcSet(int percent)
        {
            var mons = Physical();
            try
            {
                foreach (var m in mons)
                {
                    if (GetMonitorBrightness(m.hPhysicalMonitor, out uint min, out _, out uint max) && max > min)
                    {
                        uint v = min + (uint)Math.Round((max - min) * percent / 100.0);
                        SetMonitorBrightness(m.hPhysicalMonitor, v);
                    }
                }
            }
            finally { Destroy(mons); }
        }
    }
}

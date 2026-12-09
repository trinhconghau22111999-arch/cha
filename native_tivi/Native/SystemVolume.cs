using System;
using NAudio.CoreAudioApi;

namespace NativeTivi.Native
{
    // Âm lượng tổng (master) của thiết bị phát mặc định trong Windows.
    public static class SystemVolume
    {
        private static MMDevice Device()
        {
            using var enumerator = new MMDeviceEnumerator();
            return enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
        }

        public static int Get()
        {
            using var d = Device();
            return (int)Math.Round(d.AudioEndpointVolume.MasterVolumeLevelScalar * 100);
        }

        public static bool IsMuted()
        {
            using var d = Device();
            return d.AudioEndpointVolume.Mute;
        }

        public static void Set(int percent)
        {
            using var d = Device();
            d.AudioEndpointVolume.MasterVolumeLevelScalar = Math.Clamp(percent, 0, 100) / 100f;
        }

        public static void SetMuted(bool on)
        {
            using var d = Device();
            d.AudioEndpointVolume.Mute = on;
        }
    }
}

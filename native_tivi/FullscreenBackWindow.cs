using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;

namespace NativeTivi
{
    /// <summary>
    /// Nút ← nổi khi xem toàn màn hình (giống nút ← nổi của app TV Android khi thanh dưới bị ẩn).
    /// Là cửa sổ nhỏ luôn nằm trên, KHÔNG chiếm tiêu điểm: khung WebView2 là HWND riêng nên nút WPF trong cửa sổ chính
    /// sẽ bị khung che, còn cửa sổ riêng thì vẫn hiện trên video. Bấm để thoát toàn màn hình.
    /// </summary>
    public class FullscreenBackWindow : Window
    {
        public FullscreenBackWindow(Action onClick)
        {
            WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize; ShowInTaskbar = false; Topmost = true;
            ShowActivated = false; Focusable = false;
            Width = 56; Height = 44;
            Background = new SolidColorBrush(Color.FromRgb(0x0A, 0x0D, 0x16));
            Title = "Thoát toàn màn hình";

            var face = new Border
            {
                Margin = new Thickness(2),
                BorderBrush = new SolidColorBrush(Color.FromRgb(0x00, 0xE5, 0xFF)),
                BorderThickness = new Thickness(2),
                CornerRadius = new CornerRadius(8),
                Cursor = Cursors.Hand,
                Child = new TextBlock
                {
                    Text = "←", Foreground = Brushes.White, FontSize = 24, FontWeight = FontWeights.Bold,
                    HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center
                }
            };
            face.MouseLeftButtonDown += (s, e) => { onClick(); e.Handled = true; };
            Content = face;
        }

        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        private const int GWL_EXSTYLE = -20, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x00000080;

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            IntPtr h = new WindowInteropHelper(this).Handle;
            SetWindowLong(h, GWL_EXSTYLE, GetWindowLong(h, GWL_EXSTYLE) | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
        }
    }
}

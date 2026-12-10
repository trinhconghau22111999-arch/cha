using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;

namespace NativeTivi
{
    /// <summary>Bộ gõ tiếng Việt kiểu Telex (port từ MiniKeyboard.kt của app TV Android): ghép các phím đã gõ của TỪ đang gõ thành chữ có dấu.</summary>
    public static class Telex
    {
        private static readonly Dictionary<char, string> Tones = new Dictionary<char, string>
        {
            ['a'] = "aáàảãạ", ['ă'] = "ăắằẳẵặ", ['â'] = "âấầẩẫậ", ['e'] = "eéèẻẽẹ", ['ê'] = "êếềểễệ",
            ['i'] = "iíìỉĩị", ['o'] = "oóòỏõọ", ['ô'] = "ôốồổỗộ", ['ơ'] = "ơớờởỡợ", ['u'] = "uúùủũụ",
            ['ư'] = "ưứừửữự", ['y'] = "yýỳỷỹỵ"
        };
        private const string Mods = "ăâêôơư";

        public static string Compose(string raw)
        {
            var buf = new List<char>();
            var caps = new List<bool>();
            int tone = 0;
            foreach (char ch in raw)
            {
                bool up = char.IsUpper(ch);
                char c = char.ToLowerInvariant(ch);
                int n = buf.Count;
                char last = n == 0 ? '\0' : buf[n - 1];
                bool hasV = buf.Any(x => Tones.ContainsKey(x));
                int t = c == 's' ? 1 : c == 'f' ? 2 : c == 'r' ? 3 : c == 'x' ? 4 : c == 'j' ? 5 : 0;
                if (t != 0 && hasV)
                {
                    if (tone == t) { tone = 0; buf.Add(c); caps.Add(up); } else tone = t;
                    continue;
                }
                if (c == 'z' && tone != 0) { tone = 0; continue; }
                if (c == 'd' && last == 'd') { buf[n - 1] = 'đ'; continue; }
                if ((c == 'a' || c == 'e' || c == 'o') && last == c)
                {
                    buf[n - 1] = c == 'a' ? 'â' : c == 'e' ? 'ê' : 'ô';
                    continue;
                }
                if (c == 'w')
                {
                    if (last == 'a') { buf[n - 1] = 'ă'; continue; }
                    if (last == 'o')
                    {
                        if (n >= 2 && (buf[n - 2] == 'u' || buf[n - 2] == 'ư')) buf[n - 2] = 'ư';
                        buf[n - 1] = 'ơ'; continue;
                    }
                    if (last == 'u') { buf[n - 1] = 'ư'; continue; }
                    buf.Add('ư'); caps.Add(up); continue;
                }
                buf.Add(c); caps.Add(up);
            }
            if (tone != 0)
            {
                var idx = new List<int>();
                for (int i = 0; i < buf.Count; i++) if (Tones.ContainsKey(buf[i])) idx.Add(i);
                var keep = new List<int>();
                for (int k = 0; k < idx.Count; k++)
                {
                    int i = idx[k];
                    bool skip = i > 0 && ((buf[i] == 'u' && buf[i - 1] == 'q') || (buf[i] == 'i' && buf[i - 1] == 'g')) && k + 1 < idx.Count;
                    if (!skip) keep.Add(i);
                }
                idx = keep;
                if (idx.Count > 0)
                {
                    int pos = -1;
                    foreach (int i in idx) if (Mods.IndexOf(buf[i]) >= 0) pos = i;
                    if (pos < 0)
                    {
                        if (idx.Count == 1) pos = idx[0];
                        else if (idx.Count == 2)
                        {
                            bool fin = idx[1] != buf.Count - 1;
                            string pair = "" + buf[idx[0]] + buf[idx[1]];
                            pos = (fin || pair == "oa" || pair == "oe" || pair == "uy") ? idx[1] : idx[0];
                        }
                        else pos = idx[1];
                    }
                    if (Tones.TryGetValue(buf[pos], out string s)) buf[pos] = s[tone];
                }
            }
            var sb = new StringBuilder();
            for (int i = 0; i < buf.Count; i++) sb.Append(caps[i] ? char.ToUpperInvariant(buf[i]) : buf[i]);
            return sb.ToString();
        }
    }

    /// <summary>
    /// Bàn phím mini nổi (giống bàn phím mini của app TV Android), gõ Telex. Là cửa sổ riêng luôn nằm trên, KHÔNG chiếm tiêu điểm
    /// nên chữ vào đúng ô đang chọn trong YouTube / Trình duyệt / Ghi chú. Kéo thanh trên cùng để di chuyển, ✕ để đóng.
    /// send(del, ins): xoá [del] ký tự trước con trỏ rồi chèn [ins]; enter(): phím Enter.
    /// </summary>
    public class MiniKeyboardWindow : Window
    {
        private readonly Action<int, string> _send;
        private readonly Action _enter;
        private readonly StringBuilder _raw = new StringBuilder();
        private int _shown;
        private bool _shift, _vn = true;
        private DateTime _last = DateTime.MinValue;
        private readonly List<KeyValuePair<char, Button>> _letters = new List<KeyValuePair<char, Button>>();
        private Button _shiftKey, _langKey;
        private readonly DispatcherTimer _repeat = new DispatcherTimer();

        private static readonly Brush KeyBg = Br(0x1B, 0x23, 0x40), FuncBg = Br(0x2A, 0x35, 0x56), OnBg = Br(0x7C, 0x4D, 0xFF), EnterBg = Br(0x00, 0x89, 0x7B);
        private static Brush Br(byte r, byte g, byte b) { var x = new SolidColorBrush(Color.FromRgb(r, g, b)); x.Freeze(); return x; }

        public MiniKeyboardWindow(Action<int, string> send, Action enter)
        {
            _send = send; _enter = enter;
            Title = "Bàn phím";
            WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize; ShowInTaskbar = false; Topmost = true;
            ShowActivated = false; Focusable = false;
            SizeToContent = SizeToContent.WidthAndHeight;
            Background = Br(0x0A, 0x0D, 0x16);

            var panel = new StackPanel { Width = 600 };
            // thanh trên: kéo để di chuyển, ✕ để đóng
            var strip = new Grid { Height = 28, Background = Br(0x0A, 0x0D, 0x16), Cursor = Cursors.SizeAll };
            strip.ColumnDefinitions.Add(new ColumnDefinition());
            strip.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(44) });
            strip.Children.Add(new TextBlock { Text = "⠿  Bàn phím", Foreground = Br(0xB0, 0xBE, 0xC5), FontSize = 13, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(8, 0, 0, 0) });
            Button close = Key("✕", 0xD5, 0x00, 0x00, 15);
            Grid.SetColumn(close, 1);
            close.Click += (s, e) => Hide();
            strip.Children.Add(close);
            strip.MouseLeftButtonDown += (s, e) => { try { DragMove(); } catch { } };
            panel.Children.Add(strip);

            panel.Children.Add(Row(Digits()));
            panel.Children.Add(Row(Letters("qwertyuiop").ToArray()));
            var r2 = new List<(UIElement, double)> { (new Border(), 0.5) };
            r2.AddRange(Letters("asdfghjkl"));
            r2.Add((new Border(), 0.5));
            panel.Children.Add(Row(r2.ToArray()));

            _shiftKey = Key("⇧", FuncBg, 16);
            _shiftKey.Click += (s, e) => { _shift = !_shift; Refresh(); };
            Button bs = Key("⌫", FuncBg, 16);
            bs.PreviewMouseLeftButtonDown += (s, e) => { Backspace(); _repeat.Interval = TimeSpan.FromMilliseconds(400); _repeat.Start(); e.Handled = true; };
            bs.PreviewMouseLeftButtonUp += (s, e) => { _repeat.Stop(); e.Handled = true; };
            bs.MouseLeave += (s, e) => _repeat.Stop();
            _repeat.Tick += (s, e) => { _repeat.Interval = TimeSpan.FromMilliseconds(70); Backspace(); };
            var r3 = new List<(UIElement, double)> { (_shiftKey, 1.5) };
            r3.AddRange(Letters("zxcvbnm"));
            r3.Add((bs, 1.5));
            panel.Children.Add(Row(r3.ToArray()));

            _langKey = Key("VN", FuncBg, 14);
            _langKey.Click += (s, e) => { _vn = !_vn; ResetWord(); Refresh(); };
            Button Other(string label, string txt, double w, out double wOut) { wOut = w; var b = Key(label, KeyBg, 16); b.Click += (s, e) => TypeOther(txt); return b; }
            var enterKey = Key("↵", EnterBg, 16);
            enterKey.Click += (s, e) => { ResetWord(); _enter(); };
            panel.Children.Add(Row(new (UIElement, double)[]
            {
                (_langKey, 1.5), (Other("@", "@", 1, out _), 1), (Other(",", ",", 1, out _), 1), (Other("", " ", 3, out _), 3),
                (Other(".", ".", 1, out _), 1), (Other("?", "?", 1, out _), 1), (enterKey, 1.5)
            }));

            Content = new Border
            {
                BorderBrush = Br(0x00, 0xE5, 0xFF), BorderThickness = new Thickness(2), CornerRadius = new CornerRadius(8),
                Background = Br(0x0A, 0x0D, 0x16), Padding = new Thickness(4), Child = panel
            };
            Refresh();
        }

        // ----- dựng phím -----
        private static Button Key(string label, byte r, byte g, byte b, double size) => Key(label, Br(r, g, b), size);
        private static Button Key(string label, Brush bg, double size)
        {
            var btn = new Button
            {
                Content = label, Focusable = false, IsTabStop = false, FontSize = size, FontWeight = FontWeights.Bold,
                Foreground = Brushes.White, Background = bg, BorderThickness = new Thickness(0), Margin = new Thickness(1.5), Height = 38,
                Cursor = Cursors.Hand
            };
            // nền đổi khi nhấn (ControlTemplate gọn, tránh viền mặc định của Windows)
            var tpl = new ControlTemplate(typeof(Button));
            var bd = new FrameworkElementFactory(typeof(Border));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(5));
            bd.SetBinding(Border.BackgroundProperty, new System.Windows.Data.Binding("Background") { RelativeSource = System.Windows.Data.RelativeSource.TemplatedParent });
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            tpl.VisualTree = bd;
            var pressed = new Trigger { Property = Button.IsPressedProperty, Value = true };
            pressed.Setters.Add(new Setter(Button.BackgroundProperty, Br(0x00, 0xAC, 0xC1)));
            tpl.Triggers.Add(pressed);
            btn.Template = tpl;
            return btn;
        }

        private static Grid Row(params (UIElement, double)[] items)
        {
            var g = new Grid();
            for (int i = 0; i < items.Length; i++)
            {
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(items[i].Item2, GridUnitType.Star) });
                Grid.SetColumn(items[i].Item1, i);
                g.Children.Add(items[i].Item1);
            }
            return g;
        }

        private (UIElement, double)[] Digits()
        {
            return "1234567890".Select(d => { Button b = Key(d.ToString(), KeyBg, 16); b.Click += (s, e) => TypeOther(d.ToString()); return ((UIElement)b, 1.0); }).ToArray();
        }

        private IEnumerable<(UIElement, double)> Letters(string chars)
        {
            foreach (char c in chars)
            {
                Button b = Key(c.ToString(), KeyBg, 16);
                char cc = c;
                b.Click += (s, e) => TypeLetter(cc);
                _letters.Add(new KeyValuePair<char, Button>(c, b));
                yield return (b, 1.0);
            }
        }

        // ----- gõ -----
        /// <summary>Quên từ đang gõ (đổi ô, ngưng gõ lâu, đổi khung...) để không xoá / chèn lại chữ cũ.</summary>
        public void ResetWord() { _raw.Clear(); _shown = 0; }

        private void Idle()
        {
            // con trỏ có thể đã đặt sang chỗ khác (chuột / điện thoại): ngưng gõ > 4 giây thì coi như từ mới
            if ((DateTime.Now - _last).TotalSeconds > 4) ResetWord();
            _last = DateTime.Now;
        }

        private void TypeLetter(char ch)
        {
            Idle();
            char c = _shift ? char.ToUpperInvariant(ch) : ch;
            if (_shift) { _shift = false; Refresh(); }
            if (!_vn) { _send(0, c.ToString()); return; }
            _raw.Append(c);
            string output = Telex.Compose(_raw.ToString());
            _send(_shown, output); _shown = output.Length;
        }

        private void TypeOther(string s) { Idle(); ResetWord(); _send(0, s); }

        private void Backspace()
        {
            Idle();
            if (_vn && _raw.Length > 0)
            {
                _raw.Length--;
                string output = Telex.Compose(_raw.ToString());
                _send(_shown, output); _shown = output.Length;
            }
            else { ResetWord(); _send(1, ""); }
        }

        private void Refresh()
        {
            foreach (var kv in _letters) kv.Value.Content = (_shift ? char.ToUpperInvariant(kv.Key) : kv.Key).ToString();
            _shiftKey.Background = _shift ? OnBg : FuncBg;
            _langKey.Content = _vn ? "VN" : "EN";
        }

        // ----- cửa sổ không chiếm tiêu điểm -----
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        private const int GWL_EXSTYLE = -20, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x00000080;

        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e);
            IntPtr h = new WindowInteropHelper(this).Handle;
            SetWindowLong(h, GWL_EXSTYLE, GetWindowLong(h, GWL_EXSTYLE) | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
        }

        /// <summary>Đặt bàn phím ở giữa, sát đáy vùng làm việc của cửa sổ chính (lần đầu mở).</summary>
        public void PlaceBottomCenter(FrameworkElement anchor)
        {
            try
            {
                UpdateLayout();
                Point p = anchor.PointToScreen(new Point(0, 0));
                PresentationSource src = PresentationSource.FromVisual(anchor);
                Point dip = src != null ? src.CompositionTarget.TransformFromDevice.Transform(p) : p;
                Left = dip.X + Math.Max(0, (anchor.ActualWidth - ActualWidth) / 2);
                Top = dip.Y + Math.Max(0, anchor.ActualHeight - ActualHeight - 56);
            }
            catch { }
        }
    }
}

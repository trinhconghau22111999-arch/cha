# native_tivi — Tivi cho Windows (ứng dụng thật)

Vỏ WPF + WebView2 bọc giao diện `../web_tivi/` (dùng chung, không sao chép). Thêm các chức năng mà trình duyệt không làm được:

- Âm lượng hệ thống (và tắt tiếng) qua Core Audio (NAudio).
- Độ sáng: màn hình laptop (WMI) và màn hình rời (DDC/CI). Màn không hỗ trợ sẽ tự ẩn thanh chỉnh.
- Nguồn: khoá màn hình, ngủ, khởi động lại, tắt máy (có hẹn giờ, huỷ được).
- Điện thoại (DKTV) chỉnh âm lượng là chỉnh âm lượng Windows thật.

## Trang thật như app Android (WebView2 riêng)

Trong `Tivi.exe`, mục **YouTube**, **Trình duyệt** và kênh **TV** chạy trong các WebView2 riêng đặt đè lên vùng nội dung (chừa 40px thanh nút phía dưới), nên mở được youtube.com và mọi trang web như WebView trên Android, không bị giới hạn nhúng iframe. Có chặn host quảng cáo, tự bỏ qua quảng cáo YouTube (`web_tivi/inject/yt.js`, lấy từ app Android), kênh TV phóng video phủ kín khung (`inject/tv.js`), xem toàn màn hình được. Nút ← lùi trong lịch sử trang trước khi về Home. Menu và hộp thoại (HTML) tự ẩn khung native khi mở.

Lệnh thêm: `view.show {name: yt|web|tv, url, top}`, `view.hide {pause}`, `view.stop`, `view.back`; cùng `keyboard`, `settings`, `update.open`, `app.exit`. Điện thoại điều khiển (DKTV, mã 221199) điều khiển được cả các khung này: con trỏ xanh vẽ ngay trong trang (`inject/cursor.js`), di chuyển / bấm / bấm giữ (chuột phải) / cuộn / kéo thả và gõ chữ, Enter, phím ▲▼◀▶ + OK đều là chuột và phím **thật** gửi qua giao thức DevTools (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`, `Input.insertText`), nên cả nút "Bỏ qua quảng cáo" cũng bấm được. Media: phát/dừng, tua ±10 giây cho video đang xem; âm lượng vẫn là âm lượng Windows. Lùi / Home từ điện thoại hoạt động như nút ← và Home. Lệnh cầu nối thêm: `view.remote`.

## Bàn phím mini Telex

Nút **Bàn phím** (⌨) mở bàn phím mini nổi giống app TV Android (gõ tiếng Việt Telex, VN/EN, ⇧, ⌫ giữ để xoá liên tục, ↵). Là cửa sổ riêng luôn nằm trên và không chiếm tiêu điểm, nên chữ vào đúng ô đang chọn trong YouTube, Trình duyệt và Ghi chú (gửi qua DevTools như điện thoại điều khiển). Kéo thanh trên cùng để di chuyển, ✕ để đóng. Ngưng gõ hơn 4 giây hoặc đổi khung thì tính là từ mới. Bàn phím ảo của Windows vẫn gọi được bằng lệnh `keyboard.os`.

## Chọn bằng remote

Phím ▲▼◀▶ + OK từ điện thoại (`web_tivi/js/remote.js`): ô chọn có viền neon, ô trên thanh dưới có viền vàng như Android. Mục được chọn tự cuộn giữa màn hình (cuộn mượt). Trong hộp thoại hoặc menu, ô chọn chỉ đi trong hộp/menu đó.

## Trình duyệt

Tối đa 5 tab, mỗi tab một khung WebView2 riêng (`wt0`..`wt4`), chuyển tab giữ nguyên trang. Lịch sử (có tiêu đề trang) lưu trong `localStorage` của Tivi. Tải xuống tự lưu vào thư mục Downloads và báo khi xong. Nút 📷 chụp trang đang xem thành ảnh PNG trong Downloads. Lưu mật khẩu và tự điền dùng trình quản lý của WebView2 (không phải kho mật khẩu riêng như Android). Nút nhanh: Dịch (Google Translate), Facebook, Zalo, Telegram. Chưa có: tìm trong trang, phóng to/thu nhỏ.

## Toàn màn hình

Khi video/trang đang xem toàn màn hình, thanh dưới bị che. Một nút ← nổi ở góc trên trái (`FullscreenBackWindow.cs`, cửa sổ riêng luôn nằm trên như bàn phím mini) để thoát toàn màn hình, giống app Android. Esc vẫn dùng được.

## Tự cập nhật

Nút **Cập nhật** (giống Android): tải `Tivi-Windows.zip` mới nhất từ GitHub Releases, giải nén vào thư mục tạm, thoát Tivi, rồi một script PowerShell chép đè lên thư mục cài đặt (không xoá file cũ) và mở lại `Tivi.exe`. Nếu chép lỗi thì khôi phục `Tivi.exe` cũ. Nhật ký: `%TEMP%\TiviUpdate_*\update.log`. Lệnh cầu nối: `update.run {url}` (chỉ nhận link của repo này), tiến trình gửi về qua sự kiện `update {state, text}`.

## Build

Cần .NET 8 SDK và Windows. Hoặc chỉ cần đẩy code lên GitHub: job `Build Tivi Windows (native .exe)` trong `build-all.yml` tự build và đưa vào release.

```
dotnet publish native_tivi/NativeTivi.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o out
```

Chạy `out/Tivi.exe`. Cần Microsoft Edge WebView2 Runtime (Windows 11 đã có sẵn; Windows 10 có thể cần cài).

## Giao thức cầu nối

Web gửi: `{id, cmd, args}`. Native trả: `{id, ok, result, error}`. Native cũng đẩy sự kiện `{event:"volume", level, muted}` khi âm lượng đổi (kể cả khi đổi bằng phím cứng).

Lệnh: `volume.get`, `volume.set {level}`, `volume.mute {on}`, `brightness.get`, `brightness.set {level}`, `power {action: shutdown|restart|sleep|lock, delay}`, `power.cancel`.

## Lưu ý an toàn

Lệnh nguồn chỉ có trên giao diện cục bộ (có hộp xác nhận). Điện thoại không gửi được lệnh tắt máy. Native chỉ nhận lệnh từ trang `https://tivi.local/`, không nhận từ trang ngoài.

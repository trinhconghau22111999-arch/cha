# native_tivi — Tivi cho Windows (ứng dụng thật)

Vỏ WPF + WebView2 bọc giao diện `../web_tivi/` (dùng chung, không sao chép). Thêm các chức năng mà trình duyệt không làm được:

- Âm lượng hệ thống (và tắt tiếng) qua Core Audio (NAudio).
- Độ sáng: màn hình laptop (WMI) và màn hình rời (DDC/CI). Màn không hỗ trợ sẽ tự ẩn thanh chỉnh.
- Nguồn: khoá màn hình, ngủ, khởi động lại, tắt máy (có hẹn giờ, huỷ được).
- Điện thoại (DKTV) chỉnh âm lượng là chỉnh âm lượng Windows thật.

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

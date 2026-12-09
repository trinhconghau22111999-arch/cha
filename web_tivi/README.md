# web_tivi — Tivi cho Windows (bản web)

App thứ 4 của repo, làm từ app TV Android (`android_tivi/`) để chạy trên máy tính Windows bằng Edge/Chrome. Không cần cài đặt, không cần build.

## Cách chạy

- **Tải về dùng ngay:** tải `Tivi-Windows-Web.zip` ở trang Releases, giải nén, bấm đúp `Chay-Tivi.bat` (mở cửa sổ riêng như app). Hoặc mở thẳng `index.html`.
- **Chạy từ web:** bật GitHub Pages cho repo (Actions → "Deploy web_tivi to Pages" → Run workflow) rồi mở đường dẫn, bấm "cài đặt ứng dụng" trên thanh địa chỉ của Edge/Chrome.

## Có gì (so với app TV Android)

Thanh dưới: Home | TV | YouTube | Trình duyệt | Ghi chú | Truyền tệp | Tệp | Toàn màn hình | Cập nhật.

- **Home**: đồng hồ + ngày, phím tắt vào các mục.
- **TV**: danh sách kênh lấy từ `assets/channels.json` của app TV (34 nhóm). Nếu trang kênh không cho nhúng thì có nút mở tab mới.
- **YouTube**: dán link thì phát ngay trong app; gõ từ khoá thì mở trang tìm kiếm YouTube ở tab mới.
- **Trình duyệt**: thanh địa chỉ, dấu trang ★; trang nào không cho nhúng thì mở tab mới.
- **Ghi chú**: dùng nguyên trang soạn `ghichu.html` của app TV (định dạng, bảng, ảnh, tiêu đề...), lưu tự động trong trình duyệt (localStorage), danh sách ghi chú, copy/dán, camera.
- **Truyền tệp**: dùng nguyên `truyentep.html` của app TV, mã ghép nối cố định **221199** như app điều khiển trên điện thoại; luôn nạp sẵn nên nhận tệp ngay cả khi đang ở mục khác.
- **Tệp**: tệp nhận về; nền trắng; cài đặt thời gian xoá chung (1 giờ mặc định / 1 ngày / 3 ngày / 7 ngày / 1 tháng / vĩnh viễn); nút Xoá bên phải mỗi tệp; thùng rác góc phải trên (khôi phục / xoá tất cả), tự dọn sau 30 ngày. Tệp `.apk` chỉ tải về được (Windows không cài APK).

## Điều khiển từ điện thoại (app DKTV)

Dùng đúng app điều khiển `android_dktv` như điều khiển TV, mã ghép nối **221199**. Ứng dụng web phải đang mở (mục Truyền tệp luôn nạp sẵn nên nhận lệnh từ bất kỳ mục nào).

- Chuột: di chuyển (con trỏ xanh hiện trên màn hình), bấm, nhấn giữ (chuột phải), cuộn, kéo thả.
- Phím ▲▼◀▶ + OK: chuột bật thì dịch con trỏ 60px; chuột tắt thì nhảy ô chọn theo hướng (viền vàng).
- Gõ chữ từ bàn phím điện thoại vào ô đang chọn (kể cả trong Ghi chú), Enter, Lùi (về Home / đóng hộp thoại), Home.
- Media: phát/dừng, tua ±10 giây, âm lượng cho video YouTube nhúng trong mục YouTube (và video/âm thanh trong Ghi chú/Truyền tệp).
- Không làm được trên web: tắt/bật màn hình, chỉnh âm lượng hệ thống, điều khiển trang web bên ngoài được nhúng ở Trình duyệt/TV (trình duyệt cấm); lệnh chuột/phím chỉ tác động lên chính app này.

## Tự bỏ qua quảng cáo YouTube (tiện ích đi kèm)

Giống cách Qrtuxa làm: tìm nút "Bỏ qua quảng cáo" khi nó đã hiện thật trên màn hình ≥ 0,5 giây rồi bấm bằng **chuột thật** (không dùng `click()` giả vì YouTube nhận ra), điểm bấm ngẫu nhiên trong nút, mỗi lần cách nhau ≥ 2 giây. Chỉ bấm nút "Bỏ qua"; quảng cáo không có nút này thì vẫn phải xem hết.

Trang web thường không chạm được vào bên trong khung YouTube nên cần cài tiện ích (thư mục `extension/`, dùng được cho cả video trong mục YouTube và các tab youtube.com):

1. Edge: mở `edge://extensions` (Chrome: `chrome://extensions`), bật **Chế độ nhà phát triển**.
2. Bấm **Tải tiện ích đã giải nén** → chọn thư mục `extension` (nằm trong thư mục đã giải nén).
3. Nếu mở app bằng `Chay-Tivi.bat` thì không cần làm gì thêm; tiện ích tự chạy khi có quảng cáo.

Lưu ý: lúc tiện ích bấm, trình duyệt hiện thanh "… đang gỡ lỗi trình duyệt này" trong vài giây (do dùng chuột thật qua giao thức debugger) — bình thường, tự tắt.

## Khác app Android (chưa có / không áp dụng trên Windows)

- Chưa có: Ái Kara (đồng bộ YouTube với điện thoại), điều khiển TV từ app DKTV, bàn phím ảo, nút OFF/khởi động lại, chụp vùng màn hình, cắt ảnh trong Ghi chú (dùng Win+Shift+S rồi dán).
- Trình duyệt web không chặn quảng cáo / không bỏ được giới hạn nhúng trang của các website.
- Dữ liệu (ghi chú, tệp) nằm trong trình duyệt trên máy đó; xoá dữ liệu duyệt web là mất.

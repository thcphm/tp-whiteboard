# Thiết kế: TP Whiteboard — Ứng dụng Bảng Trắng Cá Nhân (Windows Desktop + Mobile PWA)

## 1. Mục tiêu và Lý do
Người dùng cần một ứng dụng cá nhân hoạt động giống như một chiếc **bảng thông tin / bảng trắng vật lý** treo trước mặt để:
- Ghi chú nhanh và dán giấy nhớ trực quan.
- Theo dõi và sắp xếp công việc theo 3 mốc **Hôm nay (Daily), Tuần này (Weekly), Tháng này (Monthly)** trên cùng một mặt nhìn tổng quan.
- Kết hợp gõ chữ gọn gàng (thẻ việc, giấy nhớ) với thao tác đánh dấu trực quan như dùng bút dạ trên bảng trắng thật (**highlight**, **khoanh tròn**, **kẻ mũi tên** nối các ý).
- Dùng chính trên **máy tính Windows**, đồng thời đồng bộ trực tiếp với **điện thoại** qua mạng Wi-Fi nội bộ mà không cần tạo tài khoản hay phụ thuộc dịch vụ đám mây bên thứ ba.

## 2. Mục tiêu, Phi mục tiêu và Điều cần tránh

### Mục tiêu
- **Mở lên là dùng ngay:** Giao diện sạch, sáng, cảm giác thủ công và tự nhiên như một chiếc bảng trắng men sứ gắn thẻ từ và giấy nhớ, không cần đăng nhập hay thiết lập rườm rà.
- **Bố cục 4 vùng đặt ngang:** Đặt **Hôm nay | Tuần này | Tháng này | Ghi chú tự do** cạnh nhau trên cùng một mặt bảng phẳng (phóng to/thu nhỏ và kéo trượt mượt). Cột việc tự dài xuống dưới khi thêm nhiều task mà không bao giờ đè lên giấy nhớ hay làm lệch nét vẽ.
- **Kéo thả tự nhiên:** Kéo thẻ việc chuyển qua lại giữa Tháng này, Tuần này, Hôm nay (hoặc đổi thứ tự trong cùng cột), kéo giấy nhớ đặt ở bất cứ đâu trên bảng.
- **Công cụ bút trực quan kết hợp thông minh:**
  - Highlight bám theo thẻ việc và mũi tên nối bám theo 2 đầu thẻ/giấy nhớ khi di chuyển hoặc đổi cột.
  - Bút dạ khoanh tròn, bút highlight tự do và mũi tên tự do trên mặt bảng, kèm cục tẩy xóa gọn từng nét và Undo/Redo.
- **Đồng bộ nội bộ mượt mà:** App Windows tích hợp sẵn máy chủ đồng bộ nội bộ và hiện **mã QR**. Điện thoại (iPhone hoặc Android) quét mã, cài ra màn hình chính (PWA), đồng bộ tức thì khi cùng Wi-Fi và vẫn xem/ghi tạm offline khi mất kết nối rồi tự gộp khi quay về Wi-Fi.
- **Chạy nền gọn trong khay hệ thống Windows:** Đóng cửa sổ sẽ thu gọn xuống khay hệ thống (có tùy chọn tắt/bật) để giữ máy chủ đồng bộ luôn sẵn sàng cho điện thoại.

### Phi mục tiêu (phiên bản đầu)
- Không làm cộng tác nhiều người dùng cùng lúc.
- Không đồng bộ qua dịch vụ đám mây bên thứ ba hay hệ thống tài khoản đăng nhập.
- Không tích hợp thông báo đẩy chạy ngầm hay biểu đồ thống kê KPI phức tạp.

### Điều cần tránh
- Giao diện kiểu dashboard công nghiệp (gradient neon, nền tối cầu kỳ, bóng mờ nặng, khung rập khuôn).
- Lệch nét vẽ giữa máy tính và điện thoại.
- Mất dữ liệu khi đồng bộ offline (phải gộp theo từng mục riêng lẻ kèm tombstone).

## 3. Ràng buộc kỹ thuật & lưu trữ
- **Windows Desktop:** Electron + Node.js (`ws`, `qrcode`), đóng gói font tiếng Việt (`Be Vietnam Pro`, `Patrick Hand`) cục bộ.
- **Mobile PWA:** Chung codebase React/TypeScript, lưu bản sao cục bộ trong `IndexedDB`, Service Worker kích hoạt tự động trên kết nối bảo mật (HTTPS / Tailscale Serve hoặc localhost).
- **Lưu trữ an toàn:** File JSON ghi qua bước tạm (`atomic write`) kèm sao lưu xoay vòng tại `userData`.
- **Bảo mật mạng LAN:** Sinh `pairToken` ngẫu nhiên nhúng trong QR, bắt buộc kiểm tra token cho cả HTTP API lẫn WebSocket, hỗ trợ đổi mã kết nối mới để ngắt các thiết bị cũ.

# TP Whiteboard

Ứng dụng bảng trắng cá nhân trên Windows (Electron) kèm bản điện thoại (PWA) đồng bộ trực tiếp qua mạng Wi-Fi nội bộ, không cần tài khoản hay dịch vụ đám mây.

## Tính năng chính
- **4 vùng trên một mặt bảng:** Hôm nay, Tuần này, Tháng này và vùng Ghi chú tự do.
- **Thẻ việc & giấy nhớ:** Thêm nhanh, sửa tại chỗ, tick hoàn thành, kéo thả đổi thứ tự hoặc chuyển cột, dán giấy nhớ pastel tự do, chuyển nhanh giấy nhớ thành việc trong Hôm nay.
- **Bút bảng trắng trực quan:** Highlight dạ quang, bút dạ khoanh tròn/viết tay mượt, kẻ mũi tên thông minh bám theo thẻ việc & giấy nhớ khi di chuyển, cục tẩy từng nét, hoàn tác/làm lại (`Ctrl+Z` / `Ctrl+Y`).
- **Đồng bộ Wi-Fi nội bộ & offline:** Quét mã QR từ app Windows để mở trên iPhone hoặc Android, hỗ trợ gộp dữ liệu an toàn theo từng mục sau khi ngoại tuyến.
- **Chạy gọn trong khay hệ thống:** Thu gọn xuống khay hệ thống Windows khi đóng cửa sổ để luôn giữ đồng bộ sẵn sàng cho điện thoại.

## Chạy ứng dụng

```bash
npm install
npm start
```

- Chạy ở chế độ phát triển: `npm run dev`
- Kiểm tra kiểu TypeScript: `npm run typecheck`
- Chạy kiểm thử: `npm test`
- Đóng gói file chạy Windows Portable (`.exe`): `npm run pack:win`

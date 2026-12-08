---
name: cozy-studio-pdf
description: Magazine-style lightweight Vietnamese PDF reporting standard for Cozy Biên Hòa MMO. Enforces 3-5 pages per map/feature, ~70% high-resolution screenshots + ~30% concise player-friendly Vietnamese bullets, ZERO programming jargon, mandatory page-by-page PNG inspection, and automatic filing in reports/<01..09>/.
---

# Cozy Perfection Studio — Báo Cáo PDF Phong Cách Tạp Chí (Ít Chữ, Giàu Hình Ảnh)

Người chơi / Chủ dự án **rất ghét báo cáo dài dòng, toàn chữ và đầy thuật ngữ kỹ thuật**.
Mọi báo cáo PDF của Studio PHẢI dễ đọc trong **30 giây**, nhìn vào là thấy ngay game đẹp lên và mượt lên ra sao!

## 1. Quy Tắc Vàng (Bắt Buộc 100%)

1. **Độ dài siêu gọn**:
   - Báo cáo từng Map / từng Tính năng: **tối đa 3 – 5 trang A4**.
   - Báo cáo Tổng hợp cuối đợt: **tối đa 6 – 8 trang A4**.
2. **Tỷ lệ 70% Hình Ảnh — 30% Chữ**:
   - Mỗi trang tối đa **3 – 5 gạch đầu dòng siêu ngắn** (mỗi dòng ≤ 18 từ).
   - Ưu tiên ảnh chụp **Trước ↔ Sau (Before / After)** cỡ lớn, sắc nét, không thu nhỏ li ti.
   - Mỗi ảnh chỉ kèm chú thích 1 dòng ngắn gọn dễ hiểu.
3. **Ngôn Ngữ Người Chơi — CẤM TUYỆT ĐỐI Thuật Ngữ Lập Trình**:
   - **KHÔNG BAO GIỜ** viết tên tệp (`*.ts`, `*.tsx`, `src/...`), tên hàm, tên class, tên thư viện hay từ kỹ thuật như: `Phaser`, `Colyseus`, `React`, `Zustand`, `Redis`, `PostgreSQL`, `SQL index`, `WebSocket`, `HTTP 500`, `DOM`, `backdrop-filter`, `toDataURL`, `useMemo`, `pipeline`, `RTT`, `debounce`, `mutex`, `refactor`, `migration`, `endpoint`, `payload`, `schema`, `viewport`, `CSS`.
   - **HÃY DỊCH SANG NGÔN NGỮ ĐỜI THƯỜNG**:
     - ❌ *"Tối ưu Colyseus delta & Spatial Hash giảm 74% WS payload"*
     - ✅ *"20 người chơi cùng lúc di chuyển siêu mượt, không còn giật khung hình"*
     - ❌ *"Fix Phaser scene destroy teardown tránh memory leak khi rời Admin"*
     - ✅ *"Thoát từ trang Quản trị về Thị trấn mượt tức thì, hết đơ máy"*
     - ❌ *"Thêm NPC & interactive props với hitbox depth-sorted"*
     - ✅ *"Bổ sung cô chủ quán, bếp lửa hồng và bàn ăn tương tác sinh động"*
4. **Cấu Trúc Chuẩn 4 Trang (Mẫu Gợi Ý Cho Từng Map)**:
   - **Trang 1 (Bìa & Tóm Tắt Nhanh)**: Ảnh đẹp nhất của Map chiếm nửa trang + Điểm đánh giá Studio (vd: `9.8/10`) + Badge `20 Người Chơi Cùng Lúc: ĐẠT` + 3–4 ý chính nổi bật nhất.
   - **Trang 2 (Lột Xác Đồ Họa: Trước ↔ Sau)**: 2 cặp ảnh Trước ↔ Sau cỡ lớn kèm 1 dòng mô tả điều đã đẹp hơn.
   - **Trang 3 (Tính Năng & Trải Nghiệm Mới)**: 2–3 ảnh cận cảnh các góc tương tác mới / NPC / minigame mới + gạch đầu dòng ngắn.
   - **Trang 4 (Kiểm Định Trải Nghiệm & 20 Người Chơi)**: 1–2 ảnh test đông người / giao diện điện thoại & máy tính + thẻ kết quả xanh (`Mượt mà`, `Không lỗi`, `Dễ chơi`).

## 2. Công Cụ Tạo PDF & Kiểm Duyệt Từng Trang

Chạy công cụ có sẵn của Studio:

```powershell
pnpm studio:pdf -- --manifest <duong-dan-manifest.json>
```

Công cụ sẽ tự động:
1. **Kiểm tra từ cấm (Jargon Linter)**: Báo lỗi ngay nếu phát hiện thuật ngữ lập trình hoặc đoạn chữ quá dài (> 220 ký tự / ô).
2. **Xuất PDF A4** bằng Chromium với bố cục tạp chí sáng đẹp, chữ tiếng Việt chuẩn dấu, không cắt ngang ảnh hay tiêu đề.
3. **Tự động xuất toàn bộ từng trang PDF thành ảnh PNG** vào thư mục `preview_pages/` bên cạnh file manifest.

## 3. Quy Trình Nghiệm Thu Bắt Buộc Sau Khi Xuất PDF

1. Dùng `read_file` mở xem **TỪNG ẢNH TRANG (`page-01.png`, `page-02.png`, ...)** để rà soát bằng mắt thật:
   - Không có trang nào bị tràn lề, vỡ khung, cắt chữ, lỗi dấu tiếng Việt, hay dư khoảng trắng quá nhiều.
   - Ảnh chụp sắc nét, đúng tính năng, dễ nhìn.
2. Lưu file PDF vào đúng thư mục phân hệ theo `reports/README.md`:
   - `reports/<01..09-phan-he>/YYYY-MM-DD_Bao_Cao_<Ten_Hang_Muc>.pdf`
3. Cập nhật ngay 1 dòng ngắn gọn vào bảng **Danh Mục Báo Cáo Hiện Có** trong `reports/README.md`.

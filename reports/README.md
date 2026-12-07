# Kho Báo Cáo Nghiệm Thu PDF — Cozy Biên Hòa MMO

Thư mục này lưu trữ tập trung toàn bộ báo cáo PDF trực quan (kèm ảnh chụp thực tế & kết quả kiểm định) theo từng phân hệ của dự án để dễ tra cứu và quản lý theo tiến độ.

## Cấu Trúc Thư Mục

| Thư mục                             | Phạm vi lưu trữ                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `01-tong-quan-va-release/`          | Báo cáo tổng hợp nhiều phân hệ, các đợt nâng cấp lớn & bàn giao phiên bản               |
| `02-cau-ca-va-dai-duong/`           | Hệ thống câu cá, 113 loài cá 8 bậc, bóng cá, Cá Thần, Sông Đồng Nai & Đại Dương         |
| `03-map-nong-trai/`                 | Map Nông Trại, trồng trọt, chăn nuôi, chuồng/kho, xưởng chế biến & bảng đơn hàng        |
| `04-map-danh-quai-hang-ngoc/`       | Map đánh quái Hang Ngọc, 6 vùng sinh thái, vũ khí, Boss đa giai đoạn & Roguelite        |
| `05-thi-tran-noi-that-va-minigame/` | Thị trấn Biên Hòa, Căn hộ, Bida H2S, CyberNet, Cơm Gà 68, DNTU, Nhiệm vụ ngày & Sự kiện |
| `06-nhan-vat-thoi-trang-va-xe/`     | Nhân vật Chibi, trang phục, phụ kiện/cánh, kho binh khí, Gara & 22 siêu xe              |
| `07-ui-ux-va-do-hoa/`               | Rà soát & chỉnh sửa UI/UX, trang Login, HUD, responsive mobile, typography & đồ họa 2D  |
| `08-admin-va-he-thong/`             | Trang Quản trị Admin, Map Editor, hệ thống Thời tiết & công cụ vận hành                 |
| `09-bao-mat-va-hieu-nang/`          | Bảo mật Server-Authoritative, chống Spam/DDoS, kiểm thử tải, CSDL & tối ưu hiệu năng    |

## Quy Ước Đặt Tên Tệp

```text
reports/<ma-thu-muc>/YYYY-MM-DD_Bao_Cao_<Ten_Hang_Muc>.pdf
```

- Luôn đặt tiền tố ngày `YYYY-MM-DD_` để tự động sắp xếp theo trình tự thời gian.
- Tên tệp dùng tiếng Việt không dấu, phân tách bằng dấu gạch dưới `_`, không chứa khoảng trắng hay ký tự đặc biệt.
- Sau khi xuất PDF mới vào đúng thư mục phân hệ, cập nhật ngay 1 dòng vào bảng **Danh Mục Báo Cáo Hiện Có** bên dưới.

## Danh Mục Báo Cáo Hiện Có

| Ngày       | Phân hệ             | Báo cáo PDF                                                                                                                                  | Nội dung chính                                                                                                                                                                                                                                                  |
| ---------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-05 | Tổng quan & Release | [2026-12-05_Bao_Cao_Nang_Cap_Cozy_Bien_Hoa.pdf](./01-tong-quan-va-release/2026-12-05_Bao_Cao_Nang_Cap_Cozy_Bien_Hoa.pdf)                     | Tổng hợp nâng cấp toàn diện: 113 loài cá 8 bậc, `pixelfx` VFX, Auth mới, Nhiệm vụ ngày, 4 Mini-game nội thất & 22 siêu xe                                                                                                                                       |
| 2026-12-06 | Map Nông Trại       | [2026-12-06_Bao_Cao_Thiet_Ke_Mo_Rong_Nong_Trai.pdf](./03-map-nong-trai/2026-12-06_Bao_Cao_Thiet_Ke_Mo_Rong_Nong_Trai.pdf)                    | Thiết kế & mở rộng bản đồ Nông Trại, công trình, vật nuôi & hệ thống vận hành nông trại                                                                                                                                                                         |
| 2026-12-06 | Map Đánh Quái       | [2026-12-06_Bao_Cao_Nang_Cap_Hang_Ngoc_V2.pdf](./04-map-danh-quai-hang-ngoc/2026-12-06_Bao_Cao_Nang_Cap_Hang_Ngoc_V2.pdf)                    | Nâng cấp Hang Ngọc V2: 6 vùng sinh thái 18 tầng 2.5D, 6 kiếm, 5 quặng, 9 quái, 4 Boss đa giai đoạn, 6 Cổ Ngữ Roguelite & HUD mới                                                                                                                                |
| 2026-12-06 | UI/UX & Đồ Họa      | [2026-12-06_Bao_Cao_Ra_Soat_Chinh_Sua_UI_Do_Hoa.pdf](./07-ui-ux-va-do-hoa/2026-12-06_Bao_Cao_Ra_Soat_Chinh_Sua_UI_Do_Hoa.pdf)                | Rà soát & sửa lỗi toàn diện 63 tệp (8/20 → 19/20 Impeccable), 31 ảnh đối chiếu Trước ↔ Sau (Login, HUD, 24 Modal, Admin, Mobile 390px & Đồ họa 2D)                                                                                                              |
| 2026-12-06 | Bảo mật & Hiệu năng | [2026-12-06_Bao_Cao_Bao_Mat_Chong_Spam_DDoS.pdf](./09-bao-mat-va-hieu-nang/2026-12-06_Bao_Cao_Bao_Mat_Chong_Spam_DDoS.pdf)                   | Gia cố bảo mật, chống Spam, chống DDoS & kiểm định an toàn hệ thống                                                                                                                                                                                             |
| 2026-12-07 | Map Nông Trại       | [2026-12-07_Bao_Cao_Mo_Rong_Nong_Trai_V3.pdf](./03-map-nong-trai/2026-12-07_Bao_Cao_Mo_Rong_Nong_Trai_V3.pdf)                                | Mở rộng Nông Trại 3.0: Thung Lũng Hoa & Cảng Chợ Nổi 56×40, Pixel Art 2×, Máy Cày Lv.1–3, 4 Trợ Lý + Bù Nhìn AI, 4 Ghe Chợ Nổi & Kiểm định Gate A–D                                                                                                             |
| 2026-12-07 | Bảo mật & Hiệu năng | [2026-12-07_Bao_Cao_Toi_Uu_Hieu_Nang_Dong_Nguoi_Choi.pdf](./09-bao-mat-va-hieu-nang/2026-12-07_Bao_Cao_Toi_Uu_Hieu_Nang_Dong_Nguoi_Choi.pdf) | Tối ưu hiệu năng 4 tầng chống giật lag đông người chơi: Spatial Hash (-36.5% đỉnh va chạm), Colyseus Delta (-74.7% WS, -80% Redis), Redis Auth Cache 0ms revoke (-98% DB), Phaser Adaptive LOD/Culling/Batching (60 FPS @ 60p kể cả bão đêm) & Nút Đồ họa 3 mức |
| 2026-12-07 | Câu cá & Đại dương  | [2026-12-07_Bao_Cao_Thiet_Ke_Lai_Can_Cau_Ca.pdf](./02-cau-ca-va-dai-duong/2026-12-07_Bao_Cao_Thiet_Ke_Lai_Can_Cau_Ca.pdf)                    | Thiết kế lại toàn diện cần câu cá (sửa lỗi đảo depth sau thân tàu, vươn 124–141px vượt mũi Tàu Viễn Dương & 4 thuyền, đồ họa 3 lớp viền mực cho 8 bậc cần, Power Cast kéo ngược & uốn cong parabol) + khắc phục khẩn cấp đăng ký OTP & đồng bộ `/auth/config`   |

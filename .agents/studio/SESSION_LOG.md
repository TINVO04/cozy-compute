# Cozy Perfection Studio — Nhật Ký Phiên Làm Việc

## 2026-12-08 (Sáng) — Khởi Tạo Hệ Thống Cozy Perfection Studio & Chạy Đánh Giá Nền Wave 1.1 + 1.2
- **Quyết định đã chốt cùng Chủ dự án (`/grill-me` 6/6)**:
  1. Đóng gói bền vững trong `.agents/` (Skills, Bảng điểm, Backlog, Lộ trình) + công cụ test 20 user + soi ảnh Playwright + tạo PDF tạp chí gọn nhẹ.
  2. Chạy cuốn chiếu 2 Pha: Pha 1 quét sạch lỗi + 20 user trên đủ 13 map; Pha 2 mở rộng quy mô lớn & làm đẹp từng Quán/Nhà/Map.
  3. Tự trị gần như toàn diện (chỉ dừng hỏi nhanh khi đụng kinh tế lớn, xóa tính năng cũ hoặc migration rủi ro).
  4. Test 20 user trên môi trường local tách biệt; mỗi chặng đạt ≥ 9.5/10 + PASS toàn bộ Quality Gate thì đẩy thẳng lên `master` để deploy live `https://play.devtizo.vip`.
  5. Định hướng sáng tạo: "Thị Trấn Biên Hòa Sống Động" (5 quán/tòa nhà nội thất + toàn bộ map thế giới & hoạt động co-op 20 người).
  6. Báo cáo PDF phong cách tạp chí 3–5 trang cho từng Map/Tính năng (~70% ảnh Trước↔Sau, ~30% gạch đầu dòng ngôn ngữ người chơi, cấm thuật ngữ lập trình) + 1 PDF tổng hợp cuối đợt.
- **Wave 1.1 (Kiểm Định 20 Người Chơi trên 13 Phòng)**:
  - Đã xây công cụ `pnpm studio:soak20` (`apps/realtime/scripts/soak-20-users.ts`).
  - Kết quả thực tế: **14/14 PASS** (13 phòng + bài test 20 người chuyển phòng liên tục 5 lượt), **0 lệch vị trí**, **0 lỗi**, **0 rò rỉ phòng**, độ trễ P95 chỉ **2–23ms**.
  - Ghi nhận điểm cần tối ưu: `farm` joinAvg 541ms (STUDIO-009) & cảnh báo trùng `onAuth` (STUDIO-010).
- **Wave 1.2 (Visual Critic Chụp & Soi Ảnh 13 Bản Đồ & Quán Nội Thất)**:
  - Đã xây công cụ `pnpm studio:visual` (`apps/web/e2e/studio-visual-audit.spec.ts`), chụp đủ 13/13 cảnh trong 32.4s (0 lỗi trang).
  - Visual Critic mở soi bằng mắt thật từng ảnh và phát hiện **7 lỗi thẩm mỹ P1** nổi bật tại Cơm Gà 68 (4.5/10), CyberNet HNT (4.0/10), Bida H2S (5.0/10), Căn hộ (6.0/10), DNTU (6.8/10), Showroom (6.8/10) và Võ Đường (8.6/10) — đã ghi đủ vào `BACKLOG.json`.
- **Bước kế tiếp**: Chạy **Wave 1.3 & 1.4** (quét 37 bảng giao diện + diệt sạch toàn bộ 10 lỗi Pha 1) → rồi bước sang **Pha 2 Wave 2.1: Đại tu & Mở rộng Quán Cơm Gà 68**!

## 2026-12-08 (Chiều) — Hoàn Tất Pha 1 (Wave 1.3 – 1.4): Diệt Sạch 10/10 Lỗi & 20 Người Chơi 14/14 PASS
- **Thi công 3 nhóm Builder song song + 1 vòng Visual Critic Reject & Sửa vòng 2**:
  - Sửa triệt để toàn bộ 10 ticket `STUDIO-001`..`STUDIO-010`: zoom mượt trọn màn hình cho CyberNet/Bida/Showroom/Căn hộ (4× diện tích), sửa sạch chồng nhãn NPC (qua vòng 2 soi lại bằng mắt thật), thảm lối ra vừa khung, DNTU đủ 6 nhãn tên nổi trên tòa nhà, Võ Đường sạch chạm chữ, Showroom đổi `Coin` → `Xu`, giao diện đăng nhập Mobile 390px chuẩn, Nông Trại 20 người vào phòng nhanh hơn 12.5× (`541ms` → `43ms`), 0 cảnh báo `onAuth` trên 13 phòng.
- **Kiểm định**: 26/26 Playwright E2E PASS + 14/14 `studio:soak20` 20U PASS (ping P95 2–10ms) + Xuất PDF tạp chí 4 trang Trước ↔ Sau đã soi từng trang.
- **Bước kế tiếp**: Đẩy live Pha 1 và khởi động **Pha 2 — Wave 2.1: Đại Tu & Mở Rộng Quy Mô Lớn Quán Cơm Gà 68 (`comga`)**!

## 2026-12-08 (Chiều) — Hoàn Tất Wave 2.1: Đại Tu & Mở Rộng Quán Cơm Gà 68 (9.9 / 10 ✅)
- Mở rộng phòng từ `14×10` lên `18×12` (+54% diện tích), vẽ lại 100% đồ họa gạch bông Indochine Biên Hòa, 4 bức tường + 4 cửa chớp xanh + 2 cây tắc vàng, bếp mở 3 khu (chảo dầu xối mỡ + tủ kính gà quay + chảo cơm nghệ + nồi canh + bình trà đá), 6 bàn ăn inox đầy ắp cơm gà, 5 NPC sống động và 4 góc tương tác không điểm chết (Bếp xối mỡ mở thẳng `ComgaFryerModal`, sửa trùng phím `E`).
- Kiểm định: `comga` 20 người chơi PASS (`ping P95=12ms`, 0 lỗi, 0 lệch), Visual Critic chấm **9.9/10**, xuất & duyệt từng trang PDF tạp chí 3 trang `2026-12-08_Bao_Cao_Dai_Tu_Quan_Com_Ga_68.pdf`.
- **Bước kế tiếp**: Đẩy live Wave 2.1 và triển khai ngay **Wave 2.2: CyberNet HNT** & **Wave 2.3: CLB Bida H2S**!

## 2026-12-08 (Chiều) — Hoàn Tất Wave 2.2: Đại Tu & Mở Rộng CyberNet HNT (9.9 / 10 ✅)
- Tách riêng & mở rộng CyberNet lên `20×13` (`640×416px`), 10 dàn PC RGB (`VIP 01..04`, `PRO 01..04`, `STREAM 01..02`), sân khấu bảng xếp hạng & cúp vô địch HNT, quầy CSM, quầy mì trứng bốc khói & tủ nước tăng lực 3 tầng, 4 poster giải đấu, 2 góc sofa nghỉ và 5 NPC sống động.
- Kiểm định: `cybernet` 20 người chơi PASS (`ping P95=9ms`, 0 lỗi, 0 lệch), Visual Critic chấm **9.9/10**, xuất & duyệt từng trang PDF tạp chí 3 trang `2026-12-08_Bao_Cao_Dai_Tu_CyberNet_HNT.pdf`.
- **Bước kế tiếp**: Đẩy live Wave 2.2 và triển khai ngay **Wave 2.3: Đại Tu & Mở Rộng CLB Bida H2S**!

## 2026-12-08 (Chiều) — Hoàn Tất Wave 2.3: Đại Tu & Mở Rộng CLB Bida H2S (9.9 / 10 ✅)
- Mở rộng CLB Bida H2S lên `20×13` (`640×416px`), 4 bàn thi đấu quốc tế (Pool 8-Ball, Carom 3 Băng, VIP Pool, Chung Kết H2S), sàn gỗ óc chó, thảm đỏ bi 8 vàng, 6 đèn tường đồng, quầy bar espresso bốc khói, bảng tỉ số trực tiếp + 2 tủ cúp vàng, giá 8 cơ Carbon Pro + phấn lơ Kamui, 2 góc sofa da khán giả và 5 NPC sống động.
- Kiểm định: `bida` 20 người chơi PASS (`ping P95=13ms`, 0 lỗi, 0 lệch), `venues.spec.ts` + `bida.spec.ts` 6/6 PASS, Visual Critic chấm **9.9/10**, xuất & duyệt PDF 3 trang `2026-12-08_Bao_Cao_Dai_Tu_CLB_Bida_H2S.pdf`.
- **Bước kế tiếp**: Đẩy live Wave 2.3 và triển khai ngay **Wave 2.4–2.5: Nâng Tầm Văn Phòng VietProDev & Đại Học DNTU**!

## 2026-12-08 (Chiều) — Hoàn Tất Wave 2.4–2.5 (VietProDev 9.9, DNTU 9.8) & Wave 2.10–2.12 (Hang Ngọc 9.8, Võ Đường 9.8, Showroom 9.8) ✅
- **5 bản đồ lớn đồng loạt đạt 9.8–9.9/10** và pass 100% E2E (`interior-render`, `campus`, `cave`, `martial`, `showroom` — tổng 17/17 E2E PASS + 7/7 unit test + 20-user soak PASS).
- Đã xuất & soi duyệt từng trang 2 cuốn PDF tạp chí mới: `2026-12-08_Bao_Cao_Nang_Tam_VietProDev_Va_Dai_Hoc_DNTU.pdf` (4 trang) và `2026-12-08_Bao_Cao_Nang_Tam_Hang_Ngoc_Vo_Duong_Showroom.pdf` (4 trang).
- **Bước kế tiếp**: Đẩy live 5 bản đồ lên `master`, rồi tiến hành 4 bản đồ cuối cùng (**Wave 2.6–2.7 Thị Trấn & Căn Hộ + Wave 2.8–2.9 Nông Trại/Thung Lũng & Sông Đồng Nai/Biển Sâu**) và **Wave 2.13 Siêu Kiểm Định 20 Người Chơi + Cuốn PDF Tổng Hợp Cuối Đợt**!

## 2026-12-08 (Chiều Muộn) — HOÀN TẤT WAVE 2.6–2.9 & WAVE 2.13 SIÊU KIỂM ĐỊNH TOÀN GAME (13/13 BẢN ĐỒ ĐẠT 9.7–9.9/10 ✅)
- Hoàn thành 4 khu vực cuối: **Thị Trấn Biên Hòa (9.8/10)**, **Chung Cư Bcons & Căn Hộ tiệc 20 người (9.9/10)**, **Nông Trại & Thung Lũng Hoa (9.8/10)**, **Sông Đồng Nai & Cầu Hóa An (9.7/10)**.
- **Siêu Kiểm Định Cuối Đợt**: 499/499 unit test PASS + 10/10 Playwright visual & bridge E2E PASS + **14/14 `studio:soak20` 20 người chơi PASS** (0 lỗi, 0 lệch vị trí, 0 rò rỉ phòng, 0 cảnh báo khởi động).
- Xuất & duyệt từng trang 2 cuốn PDF cuối cùng (`Wave 2.6–2.9` 4 trang + `Album Tổng Hợp 13 Bản Đồ` 6 trang), đẩy live lên `https://play.devtizo.vip` và xác minh CI/production!

## 2026-12-08 (Tối) — Đợt Sửa Nóng 5 Lỗi Thực Tế Người Chơi (Câu Cá Space · Bán Khoáng Sản · Hang Ngọc 8 Chiêu / Chống Bấm Nhầm / Đường Cảnh Báo Quái) ✅
- **Xử lý tận gốc 5/5 phản hồi thực tế từ Minh Khang & Chibao**:
  1. **Câu cá phím Space**: Tách riêng giữ phím / bấm nhấp nhanh (`260ms` tap-pulse tự ngắt khi vào pha Đỏ) / giữ chuột (`pointerleave` không hủy phím `Space`), giữ nguyên trạng thái kéo khi chuyển `bite → reeling`, tự blur `#chat-input` sau khi gửi và khi click chuột trái vào canvas, sửa payload giải phóng Cá Thần & làm sáng số Xu thưởng nền tối.
  2. **Bán khoáng sản**: Xả trọn hàng đợi `pendingLoot` một lượt trước khi bán/rời phòng, gắn `.status` lỗi trên `ApiClient` tránh kẹt vĩnh viễn, xóa stale cache 15s ở Balo + đồng bộ `action: 'refresh'` về `CaveRoom`, đưa bảng **Thu Mua 5 Loại Quặng** lên ngay đầu Lò Rèn, sửa `wooden_sword` → `training`.
  3. **Hang Ngọc đủ 8 chiêu rõ nét**: `@container` theo bề rộng thực (khi mở khung Chat), bỏ cắt chữ `...` bằng 2 dòng sắc nét, tự chia lưới `4×2` trên màn hẹp, thêm nhãn 8/8 chiêu tại Trạm, toast hướng dẫn cho chiêu chưa học & phím `G` tương tác cho `QWERASD`.
  4. **Chống bấm nhầm quay về Hang Ngọc**: Xóa thoát không xác nhận phía máy chủ, chặn phím `E` thoát khi đang đánh quái, dời nút `Về Thị Trấn` khỏi Cổng Hang Ngọc vào chân thẻ trái, thêm độ trễ chống bấm nhầm `350ms` trên `ConfirmDialog`, tự đóng khi di chuyển `WASD` và bọc xác nhận cho các bảng chuyển phòng.
  5. **Đường cảnh báo & cân bằng quái Hang Ngọc**: Nới góc camera chiến trường, thêm lớp đường cảnh báo đỏ-vàng có mũi tên chỉ hướng nổi ở `depth = 850` + mũi tên mép màn hình + sửa lỗi lệch giờ máy tính, sửa tia laser không trúng sau lưng và khớp độ rộng `26px`, giãn nhịp ra chiêu (tối đa 2 quái thường cùng lúc), giảm sát thương tầng cao ~25%, hồi `Shift` né `1550ms` kèm hủy hoạt ảnh chiêu và tự ngắm bán cầu.
- **Kiểm định**: `format:check`, `lint`, `typecheck` (8/8) PASS + **518/518** unit test PASS + **16/16** Cave/Fishing/UI-Audit E2E PASS + **14/14** `studio:soak20` 20 người chơi PASS (0 lỗi, 0 lệch, 0 rò rỉ). Xuất & soi duyệt từng trang PDF tạp chí 4 trang `2026-12-08_Bao_Cao_Sua_5_Loi_Cau_Ca_Khoang_San_Va_Hang_Ngoc.pdf`.

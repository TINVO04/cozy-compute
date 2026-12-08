# Cozy Perfection Studio — Lộ Trình 2 Pha Đại Tu & Mở Rộng Quy Mô Lớn

> **Nguyên tắc vận hành**: Chạy cuốn chiếu 2 Pha, mỗi chặng đều qua rà soát khắc nghiệt của **Visual Critic** & **Gameplay/20-User Critic**. Chỉ chấp nhận khi **0 lỗi mở** và **tất cả 5 tiêu chí ≥ 9.5/10**, kèm báo cáo **PDF phong cách tạp chí (3–5 trang, ~70% ảnh, không thuật ngữ lập trình)** và cập nhật live lên `https://play.devtizo.vip`.

---

## PHA 1 — Nền Tảng 100% Không Lỗi & Chịu Tải 20 Người Chơi Cùng Lúc

Mục tiêu: Đảm bảo toàn bộ **13 phòng chơi** và **37 bảng giao diện** hiện có vận hành trơn tru, không lỗi đồ họa, không nút chết, không đơ máy và **20 người chơi cùng lúc** tương tác mọi tính năng đều mượt.

- **Wave 1.1 — Kiểm Định Nền 20 Người Chơi Toàn Bộ 13 Phòng (`soak-20-users`)**
  - Quét đồng thời 20 tài khoản chạy qua đủ 13 bản đồ (`town`, `ocean`, `farm`, `farm_valley`, `cave`, `martial`, `showroom`, `apartment`, `bida`, `cybernet`, `comga`, `company`, `university`).
  - Kiểm tra đồng bộ vị trí, chat, cảm xúc, chuyển phòng liên tục, chống rò rỉ phòng, độ trễ ổn định.
- **Wave 1.2 — Tổng Kiểm Định Thẩm Mỹ & Giao Diện (13 Map + 37 Bảng + Mobile 390px)**
  - Chụp ảnh tự động toàn bộ bản đồ, các quán/nhà, HUD, modal trên máy tính và điện thoại.
  - Visual Critic mở từng ảnh bắt mọi lỗi lệch khung, chồng chữ, mất dấu tiếng Việt, góc trống trải hoặc đồ họa thô.
- **Wave 1.3 — Tổng Kiểm Định Gameplay & Tương Tác Không Điểm Chết**
  - Rà soát trọn vòng lặp: Câu cá Sông/Biển, Nông trại & Thung lũng, Đánh quái Hang Ngọc & Bán khoáng sản, Bida, CyberNet, Cơm Gà, VietProDev, DNTU, Võ Đường, Showroom, Căn hộ, Tủ đồ, Nhiệm vụ ngày, Sự kiện, Quản trị.
- **Wave 1.4 — Sửa Sạch 100% Lỗi Pha 1 & Nghiệm Thu PDF Pha 1**
  - Sửa triệt để mọi ticket P0/P1/P2 trong `BACKLOG.json`, tái kiểm định 20 user + soi ảnh đến khi đạt **≥ 9.5/10**, xuất PDF Pha 1 và đẩy lên bản live.

---

## PHA 2 — Đại Tu Thẩm Mỹ & Mở Rộng Quy Mô Lớn Từng Quán, Từng Nhà, Từng Map

Định hướng sáng tạo: **"Thị Trấn Biên Hòa Sống Động"** — biến mọi địa điểm thành thế giới có linh hồn, NPC sinh động, vật thể tương tác giàu chiều sâu và hoạt động cùng chơi 20 người.

### Nhóm A — 5 Quán & Tòa Nhà Nội Thất Sống Động
- **Wave 2.1 — Quán Cơm Gà 68 (`comga`)**: Quầy bếp rực lửa, cô chủ quán & khách quen, thực đơn đặc sản Biên Hòa, minigame đứng bếp/chạy bàn nhiều cấp bậc, hiệu ứng khói thơm & bàn ăn tụ tập 20 người.
- **Wave 2.2 — CyberNet HNT (`cybernet`)**: Dàn máy gaming RGB từng khu (Thường / VIP / Thi đấu), quầy nước mì trứng, NPC chủ tiệm & game thủ, minigame leo rank/giải đấu tổ đội.
- **Wave 2.3 — CLB Bida H2S (`bida`)**: Không gian CLB sang trọng với nhiều bàn Bida sáng đèn, bảng tỉ số treo tường, khu khán giả cổ vũ 20 người, giải đấu & cấp cơ thủ.
- **Wave 2.4 — Văn Phòng VietProDev (`company`)**: Khu làm việc mở, phòng họp, góc cà phê pantry, bảng dự án, NPC đồng nghiệp, hệ thống cấp bậc nghề nghiệp & làm việc nhóm co-op.
- **Wave 2.5 — Đại Học DNTU (`university`)**: Sân trường/giảng đường chi tiết, thư viện, câu lạc bộ sinh viên, NPC giảng viên, lịch học/thi đố vui tập thể 20 người & danh hiệu học thuật.

### Nhóm B — Các Bản Đồ Thế Giới & Hoạt Động 20 Người Chơi
- **Wave 2.6 — Thị Trấn Biên Hòa (`town`) & Sự Kiện 20 Người**: Làm đẹp từng góc phố, quảng trường, bến sông, biển hiệu cửa quán đồng bộ, thêm điểm tương tác đường phố & hoạt động cộng đồng 20 người.
- **Wave 2.7 — Chung Cư & Căn Hộ Cá Nhân (`apartment`)**: Nâng cấp đồ họa nội thất, ánh sáng ấm cúng, mở rộng chủ đề trang trí, tiệc tân gia mời bạn bè (20 khách) tương tác ngay trong nhà.
- **Wave 2.8 — Nông Trại (`farm`) & Thung Lũng Hoa (`farm_valley`)**: Trau chuốt chi tiết công trình/cây/vật nuôi, tương tác ghé thăm hỗ trợ nông trại bạn bè, mở rộng chuỗi đặc sản & chợ nổi nhộn nhịp.
- **Wave 2.9 — Biển Sâu & Sông Đồng Nai (`ocean` + Câu Cá)**: Làm giàu cảnh biển, sinh vật biển bơi lội, bến tàu sống động, trải nghiệm câu cá & săn Cá Thần 20 người đồng đội kịch tính.
- **Wave 2.10 — Hang Ngọc Đánh Quái Co-op (`cave`)**: Trau chuốt ánh sáng từng tầng sinh thái, hiệu ứng đòn đánh & cảnh báo Boss siêu rõ, tăng cảm giác co-op tổ đội đông người.
- **Wave 2.11 — Võ Đường (`martial`)**: Thiết kế võ đài uy nghi, giá binh khí, hình nhân luyện công, khu khán đài theo dõi tỷ võ & bảng danh vọng võ sư.
- **Wave 2.12 — Gara & Showroom Siêu Xe (`showroom`)**: Không gian trưng bày ánh đèn showroom hiện đại, bục xoay xe, khu độ/thử xe & diễu hành xe cùng bạn bè.

### Nhóm C — Siêu Nghiệm Thu Tổng Thể
- **Wave 2.13 — Siêu Kiểm Định 20 Người Chơi Toàn Game & Cuốn PDF Tổng Hợp Cuối Đợt**: Chạy full 20 user toàn bộ 13 bản đồ sau khi mở rộng xong, kiểm tra 100% tiêu chí ≥ 9.5/10, xuất cuốn PDF tổng kết cuối cùng và đóng dấu hoàn thiện.

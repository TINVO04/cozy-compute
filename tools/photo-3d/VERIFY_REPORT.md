# Báo Cáo Kiểm Định Thực Tế — Tham Quan 3D Tòa Nhà VietProDev (`/tour`)

- **Ngày kiểm định**: `2026-12-09` (bao gồm đợt nâng cấp kết nối Cửa 2D VietProDev → Mặt tiền 3D, cửa kính tự động mở và đợt bịt kín toàn bộ kẽ hở hở trời nội thất WC 1 / giếng thang / khung cửa 3 tầng)
- **Script kiểm định**: `tools/photo-3d/verify_tour.mjs` (đã xác minh cả production bundle `vite preview` và live dev server `http://127.0.0.1:5173`)
- **Kho ảnh đối chiếu**: `.shots/tour/` (`13` cặp đối chiếu chính `[Ảnh Thực Tế | Góc Nhìn 3D]` + `6` góc ảnh phụ + `26` góc xoay `_angle2`/`_angle3` + `1` ảnh cửa kính mở vào sảnh SIED + `5` ảnh kiểm tra kín nội thất WC 1 / giếng thang / cửa sổ + `13` ảnh walkthrough có HUD + `3` ảnh giao diện)
- **Báo cáo tạp chí PDF tiếng Việt**: `reports/07-ui-ux-va-do-hoa/2026-12-09_Bao_Cao_Tham_Quan_3D_Toa_Nha_VietProDev.pdf`

---

## 1. Cấu Hình Máy & Trình Kết Xuất WebGL

| Hạng mục            | Thông số thực đo                                                                       |
| ------------------- | -------------------------------------------------------------------------------------- |
| Hệ điều hành        | `win32 10.0.26200` (Windows 11)                                                        |
| CPU                 | `11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz` (12 luồng logic)                      |
| RAM hệ thống        | `7.65 GB`                                                                              |
| Trình duyệt kiểm    | Google Chrome Headless (Playwright, `--use-gl=angle --use-angle=d3d11`)                |
| WebGL Version       | `WebGL 2.0 (OpenGL ES 3.0 Chromium)`                                                   |
| GPU (`UNMASKED`)    | `ANGLE (Intel, Intel(R) UHD Graphics (0x00009A68) Direct3D11 vs_5_0 ps_5_0, D3D11)`    |
| `MAX_TEXTURE_SIZE`  | `16384 px`                                                                             |
| Khung hình đo & DPR | `1280 × 720`, `pixelRatio <= 1.5`, bầu trời ban ngày `#74B3D6`, không realtime shadows |

> Kiểm định chạy trực tiếp trên **GPU tích hợp laptop (Intel UHD Graphics)** — khớp chính xác mục tiêu hiệu năng phần cứng phổ thông.

---

## 2. Kiểm Định Tách Bundle Production (`vite build`) & Cầu Nối 2D → 3D

Chạy `pnpm --filter @cozy/web build` xác nhận sau khi nối nút `E` tại cửa `vietprodev` trong `Game.tsx` sang `/tour?from=game&room=mat-tien-cong-ty`, thư viện `three@0.187.0` vẫn được tách hoàn toàn vào lazy chunk riêng và **KHÔNG** tải vào game 2D Phaser:

| Chunk production              | Kích thước    | Gzip        | Chứa `three` (`MeshBasicMaterial`)            |
| ----------------------------- | ------------- | ----------- | --------------------------------------------- |
| `dist/assets/TourScreen-*.js` | `573.24 kB`   | `146.09 kB` | **Có** (`React.lazy` chỉ tải khi vào `/tour`) |
| `dist/assets/phaser-*.js`     | `1,207.94 kB` | `332.12 kB` | **Không** (`false`)                           |
| `dist/assets/index-*.js`      | `2,546.72 kB` | `721.75 kB` | **Không** (`false`)                           |

---

## 3. Hiệu Năng Theo Tầng & Giải Phóng Bộ Nhớ GPU

### 3.1. Thông số thực đo từng tầng (sau khi bổ sung kín WC 1 gầm thang & vách giếng thang 3 tầng)

| Tầng           | Draw calls (ngân sách `< 100`) | Triangles (ngân sách `< 100,000`) | FPS thực đo (production / dev) | GPU Textures / Geometries | Kết quả |
| -------------- | ------------------------------ | --------------------------------- | ------------------------------ | ------------------------- | ------- |
| `tang1` (Trệt) | `43`                           | `3,716`                           | `144 FPS` prod / `75 FPS` dev  | `20 / 32`                 | ĐẠT     |
| `tang2`        | `41`                           | `2,982`                           | `143 FPS` prod / `80 FPS` dev  | `30 / 33`                 | ĐẠT     |
| `tang3`        | `40`                           | `4,136`                           | `143 FPS` prod / `82 FPS` dev  | `30 / 33`                 | ĐẠT     |

> Ngay cả khi đứng ngoài mặt tiền `mat-tien-cong-ty` nhìn xuyên kính trong suốt vào toàn bộ nội thất 3D Tầng 1, 2 cánh cửa kính động và WC 1 gầm thang khép kín, Tầng 1 vẫn chỉ dùng `43 / 100` draw calls và `3,716 / 100,000` triangles.

### 3.2. Kiểm định nạp đơn tầng & `dispose()` GPU (`tang1 → tang2 → tang3 → tang1`)

| Bước chuyển | `loadedFloors` | GPU Textures | GPU Geometries | Draw calls |
| ----------- | -------------- | ------------ | -------------- | ---------- |
| `tang1`     | `["tang1"]`    | `20`         | `32`           | `43`       |
| `tang2`     | `["tang2"]`    | `30`         | `33`           | `41`       |
| `tang3`     | `["tang3"]`    | `30`         | `33`           | `40`       |
| `tang1`     | `["tang1"]`    | `20`         | `32`           | `43`       |

- **Kết quả**: Chỉ dựng đúng tầng đang đứng; toàn bộ geometry, material, texture và cửa kính động của tầng cũ được giải phóng sạch sẽ khi rời tầng (`textures / geometries` quay về chính xác `20 / 32`, **0 rò rỉ bộ nhớ GPU**).

---

## 4. Kiểm Định Dung Lượng & Độ Phân Giải Asset Từng Phòng

- **Tổng số tệp ảnh WebP trên đĩa**: `81` tệp (`80` texture WebP trong `manifest.json`)
- **Tổng dung lượng toàn tòa nhà (gồm Mặt tiền 3 tầng)**: **`2.367 MB`**
- **Kích thước ảnh lớn nhất thực đo**: **`2048 px`** (`100%` WebP `<= 2048 px`)
- **Phòng nặng nhất**: `phong-tiep-khach-hop` = `415.1 KB` (`0.405 MB`, nhỏ hơn `19×` giới hạn `8 MB/phòng`); riêng `mat-tien-cong-ty` chỉ **`43.0 KB`** (`0.042 MB`).

| Tầng    | Mã phòng (`roomId`)       | Tên hiển thị                             | Trạng thái | Số WebP | Dung lượng | Ngân sách `< 8 MB` |
| ------- | ------------------------- | ---------------------------------------- | ---------- | ------- | ---------- | ------------------ |
| `tang1` | `mat-tien-cong-ty`        | Mặt tiền Công Ty VietProDev              | `done`     | `3`     | `43.0 KB`  | ĐẠT                |
| `tang1` | `phong-tiep-khach-hop`    | Phòng tiếp khách & họp (Văn phòng SIED)  | `done`     | `8`     | `415.1 KB` | ĐẠT                |
| `tang1` | `sanh-cau-thang-t1`       | Sảnh cầu thang Tầng 1 & WC 1 (Gầm thang) | `done`     | `5`     | `146.3 KB` | ĐẠT                |
| `tang1` | `khu-bep-phong-sau`       | Khu bếp & Phòng sau (Pantry)             | `done`     | `3`     | `132.6 KB` | ĐẠT                |
| `tang2` | `phong-trong-tang-2`      | Phòng trống Tầng 2                       | `done`     | `5`     | `125.3 KB` | ĐẠT                |
| `tang2` | `hanh-lang-cau-thang-t2`  | Sảnh cầu thang & Hành lang Tầng 2        | `done`     | `6`     | `171.2 KB` | ĐẠT                |
| `tang2` | `nha-ve-sinh-t2`          | Nhà vệ sinh Tầng 2 (WC 2)                | `done`     | `9`     | `292.9 KB` | ĐẠT                |
| `tang2` | `phong-hoc-tang-2`        | Phòng học Tầng 2                         | `done`     | `6`     | `69.0 KB`  | ĐẠT                |
| `tang3` | `sanh-sau-kho-mo-t3`      | Sảnh sau lấy sáng & Kho mở Tầng 3        | `done`     | `5`     | `178.7 KB` | ĐẠT                |
| `tang3` | `nha-ve-sinh-t3`          | Nhà vệ sinh Tầng 3 (WC 3)                | `done`     | `6`     | `105.7 KB` | ĐẠT                |
| `tang3` | `hanh-lang-cau-thang-t3`  | Sảnh cầu thang & Hành lang Tầng 3        | `done`     | `3`     | `167.7 KB` | ĐẠT                |
| `tang3` | `phong-hoc-dev-3`         | Phòng học / Dev 3 (Cạnh cầu thang)       | `done`     | `8`     | `150.4 KB` | ĐẠT                |
| `tang3` | `phong-lam-viec-truoc-t3` | Phòng làm việc trước Tầng 3              | `partial`  | `4`     | `130.3 KB` | ĐẠT                |

---

## 5. Kiểm Định Kết Nối 2D → 3D, Cửa Kính Tự Mở & Hành Trình Đi Bộ 3 Tầng

| Hạng mục kiểm thử                                                          | Kết quả thực đo                                                                                                                                             | Trạng thái |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Đường dẫn từ cửa `vietprodev` 2D (`/tour?from=game&room=mat-tien-cong-ty`) | Khởi sinh chính xác tại `mat-tien-cong-ty` (`2.5, 0.0, 23.0`); nút quay lại hiển thị `"Quay lại Thị trấn 2D"` và về sạch `/`                                | ĐẠT        |
| Cửa kính đôi tự động mở (`animatedDoors`)                                  | Đứng ngoài vỉa hè: cả 2 cánh đóng kín (`angle=0`, `openness=0`) khớp `matngoaicongty.jpg`; bước tới `Z=15.85` mở mượt vào trong (`±1.48 rad`, `openness=1`) | ĐẠT        |
| Hành trình đi bộ liên tục từ ngoài đường → Tầng 3 (không teleport)         | Đạt **`46 / 46` điểm mốc** qua đủ `mat-tien-cong-ty` → xuyên cửa kính vào Tầng 1 → Tầng 2 → Tầng 3 (`15` không gian/cầu thang), `0` điểm kẹt                | ĐẠT        |
| Leo cầu thang giếng trời sân thượng (`cauthang-3-st`)                      | Leo mượt từ `Y=6.80m` lên chiếu nghỉ `Y=8.50m`, rào chắn an toàn chặn rơi khỏi chiếu nghỉ                                                                   | ĐẠT        |
| Va chạm tường & trượt mượt (`CollisionWorld`)                              | Đi chéo vào tường `X=0`: dừng đúng `x=0.25m`, trượt êm dọc `-Z` (`10.20→8.23m`), `y=0.00m`, không xuyên tường / lọt sàn                                     | ĐẠT        |
| Giao diện tiếng Việt (`welcome`, phím `M`, `Esc`, `?debug=1`)              | Hoạt động đầy đủ, hiển thị đủ `13` phòng + tên thư mục gốc + trạng thái ảnh                                                                                 | ĐẠT        |
| Lỗi runtime / mạng trong `/tour`                                           | `0` console error, `0` page error, `0` HTTP 4xx/5xx hay ảnh lỗi                                                                                             | ĐẠT        |

---

## 6. Kiểm Tra Đối Chiếu Hình Ảnh — Các Vòng Sửa Lỗi & Nghiệm Thu

Toàn bộ `13` góc spawn chính (gồm mặt tiền `matngoaicongty.jpg`), `6` góc ảnh phụ, góc cửa kính mở vào SIED và `26` góc xoay `_angle2`/`_angle3` đã qua rà soát từng ảnh bằng mắt thật và ít nhất 1 vòng chỉnh sửa chuyên sâu cho mỗi phân khu:

| Phân khu                                                                                       | Các điểm phát hiện ở Vòng kiểm tra đầu                                                                                                                                                                                                                                                                                                                                                                                                                              | Khắc phục đã xác nhận đạt ở Vòng kiểm tra lại                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mặt tiền 3D & Cửa kính tự mở** (`@assets-f1`)                                                | - Mép trên mái Tầng 3 sát rìa ảnh tại `z=22.4, pitch=0.34`, thiếu khoảng trời xanh phía trên giống `matngoaicongty.jpg`<br>- Bánh xe máy điện hơi nhấc khỏi vỉa hè khi nhìn từ bên trong SIED ra ngoài<br>- Tay nắm dọc trên 2 cánh cửa kính hơi dày (~8cm) khi nhìn cận cảnh lúc mở cửa                                                                                                                                                                            | - Lùi góc nhìn ra `z=23.0, pitch=0.36, fov=72` (`bounds.maxZ=23.8`): dải trời xanh `#74B3D6` phía trên mái cân đối chuẩn `matngoaicongty.jpg`<br>- Hạ lốp xe máy điện & chân chống chạm phẳng `y=0.0`, thêm bóng tiếp đất cho xe và chậu cây<br>- Thu gọn tay nắm inox đôi còn `2.6cm` thanh mảnh kèm chốt trụ chuẩn kiến trúc                                                                                                                                                                |
| **Tầng 1 & Cầu thang 1→2** (`@assets-f1`)                                                      | - Gầm vế 2 cầu thang để lộ bậc đá lơ lửng; bảng `VietProDev` dính trụ gỗ; lan can có vệt đen mờ; vế 2 bị vách xám che bếp<br>- Bàn thờ Ông Địa hở lưng; gạch tường trái nghiêng chữ V; tủ lạnh sáng bạc; cửa hậu dính vết `"V"`; trần bếp ám hồng; khe lối đi sofa ↔ bàn trà hẹp `0.55m`                                                                                                                                                                            | - Đóng gầm cầu thang bằng bản trần trắng nghiêng mượt; bảng `VietProDev` sắc nét; con tiện gỗ sạch nền trong suốt; mở thoáng vế 2 nhìn xuống bếp<br>- Đóng kín thùng bàn thờ, nắn thẳng gạch tường, tủ lạnh đen bóng, cửa hậu sạch, trần bếp trung tính, mở lối đi sofa ↔ bàn trà `0.70m`                                                                                                                                                                                                     |
| **Tầng 2 & Cầu thang 2→3** (`@assets-f2`)                                                      | - Gầm vế 2 hở bậc; tường chiếu nghỉ `X=5.0` xoáy xanh cyan; lan can còn tia xám; CB điện ám hồng; khung cửa dính viền xanh<br>- WC 2: gương hoa sọc tụ tâm; gạch hoa lan lặp đầu vòi xịt; bồn cầu hở nắp hộp; mặt bàn phòng học dính vệt đen góc; rèm xanh đậm hơi nhạt                                                                                                                                                                                             | - Đóng gầm cầu thang dày mượt; tường chiếu nghỉ phẳng trung tính; con tiện sạch; đồng màu CB điện & cắt sạch viền xanh khung cửa<br>- Gương kính bạc mượt, gạch hoa lan sạch vòi xịt, bồn cầu sứ trắng kín khối, khung cửa WC 2 trọn vẹn biển hiệu; mặt bàn trắng sạch, rèm xanh hải quân sâu màu                                                                                                                                                                                             |
| **Tầng 3 & Cầu thang sân thượng** (`@assets-f3`)                                               | - `wall_grey` dính áo khoác & chân bàn trắng lặp khắp tường Tầng 3<br>- 6 bậc đá cầu thang sân thượng đâm xuyên tường bắc phòng Dev 3 (`Z=7.10`)<br>- Tường hành lang dính bóng bình LaVie; bình LaVie tách nhãn đôi; TV bàn trắng quay sai 90°; tường WC 3 lặp vệt bóng; tường cầu thang sân thượng gợn sóng                                                                                                                                                       | - Cắt lại `wall_grey` & tường hành lang thuần phẳng sạch hoàn toàn<br>- Lùi bậc đá cầu thang sân thượng về `maxZ <= 7.02`, tường phòng Dev 3 phẳng sạch 100%<br>- Bình LaVie 3D hình trụ chuẩn nhãn; xoay TV 90° cạnh mỏng hướng cửa; gạch WC 3 sạch bóng & hiện trọn cửa WC/công tắc Panasonic/tủ; tường giếng trời mịn mượt                                                                                                                                                                 |
| **Bịt kín hở nền trời nội thất 3 tầng (`#74B3D6`)** (`@assets-f1`, `@assets-f2`, `@assets-f3`) | - **Tầng 1 (WC 1 gầm thang)**: hở trời xanh `18.46%` (`7,560 px`) khi nhìn `+X` vào gầm cầu thang do thiếu vách bao WC 1, thiếu mảng sàn tam giác lối vào và khe mép sàn `Z=4.30` (`0.45%`)<br>- **Tầng 2 (giếng cầu thang nhìn xuống Tầng 1)**: hở trời `9.71%` (`3,977 px`) xuống khoảng trống giếng thang vì chỉ render 1 tầng tại 1 thời điểm<br>- **Tầng 3**: hở viền cửa sổ phòng làm việc trước (`0.45%`) và khe đáy giếng thang nhìn xuống Tầng 2 (`0.17%`) | - **Đạt `0 px` (`0.00%`) nền trời `#74B3D6` trên toàn bộ `8/8` góc camera kiểm định nội thất** (`skyLeakAudit.pass === true`)<br>- Tầng 1: dựng kín vách bao WC 1 gầm thang (khung cửa + cánh kính mờ hé mở + bồn rửa/gương/bồn cầu), vách má gầm vế 1, mảng sàn đá liền mạch và che khe sàn `Z=4.30` (`18.46% → 0.00%`)<br>- Tầng 2 & Tầng 3: dựng lồng giếng thang kín nhìn xuống tầng dưới (`9.71% → 0.00%`, `0.17% → 0.00%`) và bịt kín khung cửa sổ phòng trước Tầng 3 (`0.45% → 0.00%`) |

### 6.1. Bảng đo kiểm tự động chống lọt nền trời nội thất (`skyLeakAudit`)

| Góc máy kiểm tra (`id`)     | Tầng    | Trước sửa (`#74B3D6`) | Sau sửa (`#74B3D6`)  | Ảnh nghiệm thu                                            |
| --------------------------- | ------- | --------------------- | -------------------- | --------------------------------------------------------- |
| `f1_understair_wc1`         | `tang1` | `18.46%` (`7,560 px`) | **`0.00%` (`0 px`)** | `.shots/tour/tang1/sanh-cau-thang-t1_wc1_understair.png`  |
| `f1_understair_wc1_closeup` | `tang1` | —                     | **`0.00%` (`0 px`)** | `.shots/tour/tang1/sanh-cau-thang-t1_wc1_closeup.png`     |
| `f1_stair_look_up`          | `tang1` | `0.35%`               | **`0.00%` (`0 px`)** | kiểm tra pixel trực tiếp trong `verify_tour.mjs`          |
| `f1_stair_mid_look_down`    | `tang1` | `0.45%`               | **`0.00%` (`0 px`)** | kiểm tra pixel trực tiếp trong `verify_tour.mjs`          |
| `f2_stair_look_void`        | `tang2` | `9.71%` (`3,977 px`)  | **`0.00%` (`0 px`)** | `.shots/tour/tang2/hanh-lang-cau-thang-t2_stair_void.png` |
| `f2_corridor_north`         | `tang2` | `0.13%`               | **`0.00%` (`0 px`)** | kiểm tra pixel trực tiếp trong `verify_tour.mjs`          |
| `f3_stair_look_void`        | `tang3` | `0.17%`               | **`0.00%` (`0 px`)** | `.shots/tour/tang3/hanh-lang-cau-thang-t3_stair_void.png` |
| `f3_front_office_window`    | `tang3` | `0.45%`               | **`0.00%` (`0 px`)** | `.shots/tour/tang3/phong-lam-viec-truoc-t3_window.png`    |

---

## 7. Cổng Chất Lượng Toàn Kho Mã (Quality Gate)

| Lệnh kiểm định      | Kết quả | Ghi chú chi tiết                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check` | ĐẠT     | `All matched files use Prettier code style!`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pnpm lint`         | ĐẠT     | `eslint .` — `0` lỗi, `0` cảnh báo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pnpm typecheck`    | ĐẠT     | `8 / 8` workspace project đạt sạch (`@cozy/web`, `@cozy/api`, `@cozy/realtime`, `@cozy/economy`, `@cozy/game-data`, `@cozy/game-assets`, `@cozy/map-editor`, `@cozy/desktop`)                                                                                                                                                                                                                                                                                                                                           |
| `pnpm test`         | ĐẠT\*   | `infra/deploy` + `@cozy/web` (`26/26` tệp, `223/223` test, gồm `tour.test.ts` `16/16` phủ cầu nối `vietprodev`, `?room=`, `skyColor`, cửa kính tự mở) + `@cozy/economy` (`22/22`) + `@cozy/game-data` (`159/159`) + `@cozy/game-assets` (`8/8`) + `@cozy/map-editor` (`14/14`) + `@cozy/realtime` (`92/92`) + `@cozy/api` unit (`5/5` tệp, `30/30` test) đều **ĐẠT 100%** (`548+` test). \*Lưu ý: `12` tệp tích hợp DB/Redis trong `@cozy/api` (`ECONNREFUSED 127.0.0.1:55432`) yêu cầu Docker Postgres/Redis đang tắt. |

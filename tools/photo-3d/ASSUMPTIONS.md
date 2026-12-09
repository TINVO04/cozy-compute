# Giả Định Dựng Hình 3D & Danh Sách Ảnh Cần Chụp Bổ Sung (ASSUMPTIONS)

Tài liệu ghi nhận minh bạch mọi giả định hình học, ánh sáng, chất liệu và phạm vi dữ liệu thực tế cho chuyến tham quan 3D `/tour` của tòa nhà VietProDev / SIED. Nguyên tắc tuyệt đối: **không tô vẽ lại (inpaint/repaint), không dùng màu phẳng thay cho bề mặt đã chụp, không bịa đặt kết cấu mới không có trong bộ ảnh `vietdevpro/`**.

---

## 1. Giả Định Chung Toàn Tòa Nhà

1. **Nguồn kích thước:** Không có tệp `kich-thuoc.txt` trong `vietdevpro/`. Toàn bộ mặt bằng lấy chính xác theo tỷ lệ `80 SVG units = 1.0 m` của bản vẽ `vietdevpro/so-do-mat-bang-3-tang.svg` (chiều ngang lọt lòng `5.00 m`; chiều sâu Tầng 1 `14.80 m` + hiên `0.80 m`, Tầng 2 & Tầng 3 `15.60 m`; ô cầu thang đồng trục `X = 1.25..5.00 m`, `Z = 4.30..7.10 m`).
2. **Cao độ tầng & trần:**
   - Đối chiếu 20 bậc cầu thang/tầng (`cauthang1-2.jpg`, `cauthang2-1.jpg`, `cauthang3-2.jpg`) với cổ bậc chuẩn nhà phố ~`0.17 m` → cao độ tầng-tới-tầng **`3.40 m`** (Tầng 1: `Y = 0.00`, Tầng 2: `Y = 3.40`, Tầng 3: `Y = 6.80`, Sân thượng: `Y = 10.20`).
   - Chiều dày sàn bê tông `0.20 m` → chiều cao trần thông thủy **`3.20 m`** (trần thả khu WC ~`2.70–2.80 m`, trần hành lang T3 ~`2.85 m`, giếng trời cầu thang T3 vươn lên `Y = 10.60 m`).
3. **Bề dày tường & chuẩn nội thất:** Tường bao `0.20 m`, tường ngăn `0.12 m`; cửa đi chính/phòng cao `2.05–2.10 m`, cửa kính mặt tiền T1 cao `2.40 m`; mặt bàn làm việc/bàn học cao `0.75 m`, bàn bếp cao `0.85 m`; tầm mắt người xem `1.60 m`, bán kính va chạm người đi `0.25 m`, góc nhìn dọc mặc định `FOV = 65°`.
4. **Chuẩn hóa sáng/màu toàn cục (Global-only Photometric Normalization):**
   - Áp dụng **duy nhất** cân bằng trắng (nhân hệ số kênh R/G/B toàn ảnh), nâng gamma và độ sáng tuyến tính toàn cục cho các ảnh bị tối hoặc ám xanh cyan (`satcauthangnhinxuongcuoiphong.jpg`, `cauthang2-1.jpg`, `cauthang3-santhuong.jpg`, nhẹ cho `phonghoctang2canhnvs.jpg` và `cauthang3-2.jpg`).
   - **Cấm hoàn toàn** tô đè, xóa vật thể bằng AI, hoặc vẽ texture giả pixel/flat color.
5. **Bề mặt khuất góc chụp (Unseen Walls / Ceilings / Back Faces):** Khi một bức tường ngược hướng máy ảnh hoặc mảng trần không nằm trong khung hình, tái sử dụng chính mảnh gạch sàn / sơn tường / len chân tường đã nắn phối cảnh (homography) từ **cùng căn phòng đó** (hoặc cùng tầng với cùng loại vật liệu gạch/sơn trong trường hợp tường bị khuất hoàn toàn) với kỹ thuật nối biên mượt (`make_seamless_tile`).

---

## 2. Giả Định Chi Tiết Theo Từng Tầng & Phòng

### Tầng 1 (`tang1` + `cauthang1-2`)

- **`mat-tien-cong-ty` (Mặt tiền Công Ty VietProDev — Lối vào 3D từ game 2D):**
  - Toàn bộ mặt tiền 3 tầng, biển hiệu _CÔNG TY TNHH PHẦN MỀM Viet Pro Dev_, trụ đen, mái hiên, lan can lam gỗ Tầng 2, ban công kính Tầng 3, mặt tiền nhà hàng xóm hai bên (`X = -5.5..10.5`), vỉa hè, xe máy điện bên trái và chậu cây bên phải được trích xuất (rectify/cutout) trực tiếp từ `vietdevpro/matngoaicongty.jpg` kết hợp bầu trời ban ngày `#74B3D6` (trích trực tiếp từ `matngoaicongty.jpg`). Lưu ý `matngoaicongty.jpg` là ảnh dựng 3D tham chiếu mặt tiền (chưa có ảnh chụp ngoài trời thực tế), vẫn giữ nguyên mục P2 đề xuất chụp ảnh mặt tiền thực tế nếu muốn thay thế sau này.
  - Vách kính mặt tiền Tầng 1 (`Z = 14.80`) dùng kính trong suốt (`transparent: true, depthWrite: false, opacity ~0.22`) để từ vỉa hè nhìn xuyên thẳng vào không gian thật của `phong-tiep-khach-hop` (vách logo SIED, vách gỗ CNC, bàn họp & sofa). Hai cánh cửa kính chính (`X = 1.65..3.35`) đóng kín khi đứng ngoài sân khớp 1:1 với `matngoaicongty.jpg`, và tự động mở quay vào trong khi người chơi bước tới gần (`triggerRadius ≈ 2.1 m`) để đi thẳng vào tòa nhà không bị cản.
- **`phong-tiep-khach-hop` (Phòng tiếp khách & họp SIED):**
  - Ảnh `cửa nhìn vào.jpg` chụp từ cửa chính nhìn thẳng vào vách SIED (`-Z`). Bức tường mặt tiền phía sau lưng máy ảnh (`Z = 14.80`) không chụp trực diện từ bên trong nên dựng cửa kính 2 cánh + khung vách kính theo bản vẽ SVG và ảnh tham chiếu mặt tiền `matngoaicongty.jpg` (chỉ dùng cho bố cục khung kính, không thay vật liệu nội thất).
  - Trong ảnh thực tế `cửa nhìn vào.jpg`, dàn lạnh máy lạnh (ML) treo cao trên tường trái (`X = 0.0`) sát góc tường ngăn cầu thang (`Z ≈ 7.2..8.1`, `Y ≈ 2.45..2.75`), hơi lệch so với ký hiệu tượng trưng trên tường `Z = 7.10` của SVG → đặt theo đúng vị trí thực tế trong ảnh để đối chiếu side-by-side chuẩn xác.
  - Phần tường bên phải phía gần mặt tiền có vòm trang trí nhẹ lộ một mép trong ảnh; tái sử dụng tấm đá vân mây viền vàng + tường trắng từ chính ảnh `cửa nhìn vào.jpg`.
- **`sanh-cau-thang-t1` & `cauthang-1-2`:**
  - Bản vẽ và ảnh `cauthang1-2.jpg` có `+1 bậc đá` (~`0.15 m`) từ nền sàn gỗ phòng trước lên nền gạch khu sau. Để luồng di chuyển mượt và không bị kẹt bước chân trong mô phỏng 3D, cốt nền đi bộ Tầng 1 được giữ phẳng tại `Y = 0.00` kèm dải bậc đá granite nổi trang trí thấp (`0.015 m`) tại `Z = 5.75 m`.
  - **WC 1 (Gầm thang, `X = 3.40..5.00`, `Z = 4.30..5.68`):** Không có ảnh chụp bên trong (chỉ thấy cánh cửa nhôm kính mờ trắng hé mở ở `cauthang1-2.jpg`). Dựng cánh cửa hé mở + vách ngoài đúng ảnh, đặt va chạm ngăn bước vào bên trong WC 1 và ghi rõ thiếu ảnh nội thất WC 1.
  - Ảnh `cauthang2-1.jpg` rất tối (`Luma = 37`), chỉ áp dụng nâng gamma & độ sáng toàn cục để giữ đúng vân đá granite và con tiện gỗ thật.
- **`khu-bep-phong-sau` (Khu bếp & Pantry):**
  - Ảnh `satcauthangnhinxuongcuoiphong.jpg` rất tối (`Luma = 50`) và bị ánh sáng cửa kính hậu nhuộm xanh cyan. Áp dụng cân bằng trắng + nâng gamma toàn cục (`pantry_dark_cyan`) để khôi phục màu thật của sàn gạch kem, bàn gỗ kệ, bảng di động và tủ bếp.
  - Tường phía sau lưng máy ảnh (`Z = 4.30`, mặt sau vách bảng VietProDev) và trần phòng bếp dùng texture tường sơn/gạch đã hiệu chỉnh từ chính phòng này.

### Tầng 2 (`tang2` + `cauthang2-3`)

- **`phong-trong-tang-2` (Phòng trống Tầng 2):**
  - Ảnh `phongtrongtang2.jpg` chụp từ cửa đi nhìn chéo về tường sau (`Z = 0`) có cửa sổ song sắt, rèm xám và máy lạnh Panasonic. Ba bức tường còn lại (`X = 0`, `X = 5`, `Z = 4.30`) và trần không lọt trọn vào khung ảnh nên ốp đồng bộ gạch marble chân tường xám nâu (cao ~`1.25 m`) + tường trên trắng xám + sàn gạch bóng vân kem tách từ chính ảnh `phongtrongtang2.jpg`.
- **`hanh-lang-cau-thang-t2` & `cauthang-2-3`:**
  - Ảnh `cauthang3-2.jpg` chụp từ trên nhánh cầu thang T2→T3 nhìn xuống sảnh T2 có vệt ánh sáng xanh từ giếng trời hắt vào góc trái dưới; chỉ cân bằng trắng nhẹ toàn cục.
  - Tường đối diện mặt thang và trần sảnh cầu thang dùng tường sơn trắng xám từ chính `satcauthang2nhinquatrai.jpg` và `cauthang3-2.jpg`.
- **`nha-ve-sinh-t2` (WC Tầng 2):**
  - Có 2 ảnh rất rõ (`nhavesinh2.jpg`, `nhavesinh2-2.jpg`) phủ gần như toàn bộ phòng (sàn vân gỗ, tường gạch sọc + dải hoa lan, lavabo, gương hoa, bồn cầu, vách kính tắm, trần thả, cánh cửa có poster VietProDev). Riêng mặt trong tường `Z = 9.10` phía sau cánh cửa mở vào ốp đồng bộ cùng mảng gạch sọc hoa lan trích từ `nhavesinh2.jpg`.
- **`phong-hoc-tang-2` (Phòng học Tầng 2):**
  - Ảnh `phonghoctang2canhnvs.jpg` chụp chéo từ góc cửa vào (`X ≈ 0.85, Z ≈ 9.55`) hướng ra mặt tiền & tường phải (`X = 5.0`), hơi tối do ngược sáng cửa sổ (`Luma = 86`) → nâng sáng nhẹ toàn cục (`classroom_mild_lift`).
  - Tường trái (`X = 0.0`) và tường ngăn phía sau lưng (`Z = 9.10`) không nằm trọn trong khung hình → ốp đồng bộ chân tường marble xám nâu + mảng tường trắng / khung phào chỉ lấy từ chính ảnh `phonghoctang2canhnvs.jpg`.

### Tầng 3 (`tang3` + `cauthang3-santhuong`)

- **`sanh-sau-kho-mo-t3` (Sảnh sau & Kho mở Tầng 3):**
  - Không có ảnh riêng chụp trực diện bức tường ngăn cầu thang (`Z = 4.30`) và phần tường phía sau tủ nhựa (`X = 5.0`); tái sử dụng đúng tường sơn trắng xám và gạch sàn kem từ `nhinquanvs3.jpg` & `nvstang3.jpg`.
- **`nha-ve-sinh-t3` (WC Tầng 3):**
  - Ảnh `nvstang3.jpg` chụp từ ngoài cửa nhìn vào (`+X`) thấy rõ lavabo, bồn cầu, hộp kỹ thuật (HKT), gạch hoa lan, sàn gạch vân gỗ và cánh cửa mở. Phần góc vòi sen phía tường phải (`X = 5.0`) và mặt trong tường `Z = 2.20` nối dài bằng chính texture gạch sọc hoa lan & sàn vân gỗ từ `nvstang3.jpg`.
- **`hanh-lang-cau-thang-t3` & `cauthang-3-st`:**
  - Ảnh `cauthang3-santhuong.jpg` bị tấm lợp lấy sáng mái nhuộm xanh cyan cực mạnh (`RGB = (19, 138, 130)`). Áp dụng cân bằng trắng toàn cục mạnh (`skylight_cyan`) khôi phục sắc đá granite xám và tường sáng trong khi giữ nguyên màu tấm lợp lấy sáng ở khung trần giếng trời.
  - **Sân thượng (trên cốt `Y = 10.20`):** Chưa có ảnh chụp thực tế khu sân thượng. Người dùng có thể bước lên cầu thang nhánh 1 ngắm giếng trời tới chiếu nghỉ (`Y = 8.50`), đầu nhánh 2 đặt rào chắn an toàn kèm ghi chú thiếu ảnh sân thượng.
  - Cánh cửa gỗ 6 pano cuối hành lang (`Z = 11.40`) trong `satcauthang2.jpg` đang đóng kín; trong không gian 3D, cánh cửa được giữ nguyên texture 6 pano thật và xoay mở hé/vào trong phòng trước (hoặc cho phép đi qua khung cửa) để người tham quan đi bộ thẳng vào `phong-lam-viec-truoc-t3` mà không bị kẹt đường.
- **`phong-hoc-dev-3` (Phòng học / Dev 3):**
  - Ảnh `phonghoc3canhcauthang2.jpg` có người đang ngồi làm việc quanh bàn chữ T. Trong quá trình cắt mẫu texture (homography) cho mặt bàn, sàn gạch và ghế, trích các vùng sạch không bị người che khuất (hoặc dùng patch gạch sàn/mặt bàn sạch từ `phonghoc3canhcauthang.jpg` cùng phòng) — **không vẽ lại hay làm mờ AI**.
- **`phong-lam-viec-truoc-t3` (Phòng làm việc trước Tầng 3 — `status: "partial"`):**
  - **HOÀN TOÀN CHƯA CÓ ẢNH CHỤP NỘI THẤT.** Không tự vẽ texture hay dùng màu phẳng. Toàn bộ vỏ phòng và bố cục bàn ghế/máy tính/tủ kệ được dựng trung thực theo đúng bản vẽ `so-do-mat-bang-3-tang.svg` (2 tủ kệ tường ngăn, dãy bàn trái 2 máy tính, bàn đảo giữa 3 máy tính + 4 ghế), bọc bằng **100% texture thật đã rectify từ Tầng 3 (`tang3/`)**: gạch sàn kem (`nhinquanvs3.jpg` / `phonghoc3canhcauthang.jpg`), tường xám sáng (`phonghoc3canhcauthang.jpg`), cửa gỗ 6 pano (`satcauthang2.jpg`), mặt bàn gỗ sáng & màn hình đen (`phonghoc3canhcauthang.jpg`, `phonghoc3canhcauthang2.jpg`). Đánh dấu rõ `status: "partial"` trên thanh chọn phòng HUD.

---

## 3. Danh Sách Ảnh Cần Chụp Lại / Chụp Thêm

|       Ưu tiên        | Tầng / Thư mục | Phòng                                | Vấn đề hiện tại                                                                                    | Yêu cầu chụp lại / chụp thêm                                                                                                          |
| :------------------: | :------------- | :----------------------------------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
|  **P0 (Bắt buộc)**   | `tang3`        | `phong-lam-viec-truoc-t3`            | **0 ảnh nội thất** (chỉ có cửa đóng từ hành lang)                                                  | Chụp tối thiểu 2–4 góc đối chéo bên trong phòng (từ cửa nhìn ra mặt tiền, từ mặt tiền nhìn ngược lại tủ/kệ và cửa ra vào, bật đủ đèn) |
|  **P0 (Bắt buộc)**   | `tang1`        | `khu-bep-phong-sau`                  | Ảnh `satcauthangnhinxuongcuoiphong.jpg` **rất tối (`Luma=50`) & ám xanh cyan**                     | Bật đủ đèn bếp, chụp lại 2 góc: từ cầu thang nhìn ra cửa hậu + từ góc bếp nhìn ngược về vách cầu thang & tủ lạnh                      |
|  **P0 (Bắt buộc)**   | `cauthang`     | `cauthang-1-2` (Nhánh 2)             | Ảnh `cauthang2-1.jpg` **rất tối (`Luma=37`)**                                                      | Bật đèn cầu thang T1 & T2, chụp lại từ chiếu nghỉ nhìn lên T2 và từ sảnh T2 nhìn xuống chiếu nghỉ                                     |
|  **P0 (Bắt buộc)**   | `cauthang`     | `cauthang-3-st` & Sân thượng         | Ảnh `cauthang3-santhuong.jpg` **ám xanh cyan cực nặng (`R=19`)** & thiếu ảnh sân thượng            | Bật đèn cầu thang (hoặc chụp lúc nắng dịu cân bằng trắng thủ công), chụp thêm 2 ảnh khu sân thượng nếu muốn mở tham quan tầng mái     |
| **P1 (Nên bổ sung)** | `tang1`        | `sanh-cau-thang-t1` (WC 1 gầm thang) | Chưa có ảnh bên trong WC 1                                                                         | Mở cửa bật đèn chụp 1–2 góc bên trong WC 1 và chụp chính diện bảng VietProDev                                                         |
| **P1 (Nên bổ sung)** | `tang1`        | `phong-tiep-khach-hop`               | Thiếu góc nhìn ngược về cửa chính & tường bên phải                                                 | Đứng cạnh bàn họp (trước vách SIED) chụp ngược lại phía cửa kính mặt tiền, sofa và góc tường phải                                     |
| **P1 (Nên bổ sung)** | `tang2`        | `phong-trong-tang-2`                 | Chỉ chụp góc cửa sổ, thiếu 3 bức tường còn lại                                                     | Đứng ở góc cửa sổ chụp ngược về phía cửa kính ra vào và 2 tường hai bên                                                               |
| **P1 (Nên bổ sung)** | `tang2`        | `phong-hoc-tang-2`                   | Ảnh `phonghoctang2canhnvs.jpg` hơi ngược sáng (`Luma=86`), thiếu góc tường trái & tường cửa ra vào | Bật đủ đèn trần, kéo nhẹ rèm tránh cháy sáng, chụp thêm 1 góc từ phía mặt tiền nhìn ngược về cửa gỗ ra hành lang                      |
| **P1 (Nên bổ sung)** | `tang3`        | `phong-hoc-dev-3`                    | Ảnh `phonghoc3canhcauthang2.jpg` có người che một phần mặt bàn/ghế; thiếu góc cửa sổ hành lang     | Chụp khi phòng trống người (từ cửa vào và từ góc quạt treo tường nhìn ngược về cửa sổ hành lang)                                      |
| **P2 (Hoàn thiện)**  | `(root)`       | Mặt tiền tòa nhà                     | `matngoaicongty.jpg` là ảnh render 3D, không phải ảnh chụp thật                                    | Chụp ảnh thực tế mặt tiền tòa nhà VietProDev / SIED ban ngày nếu muốn bổ sung góc đứng từ hiên trước                                  |

---

## 4. Ghi Chú Bổ Sung Từ Quá Trình Dựng Asset 3 Tầng (Homography Build Log)

### Tầng 1 (`build_tang1.py`)

- **`phong-tiep-khach-hop`:** Phần chân `0.90 m` phía dưới vách logo SIED bị bàn họp và ghế che khuất trong `cửa nhìn vào.jpg` sử dụng mảnh đá vân mây trắng đã rectify từ chính bức tường sau này (tránh bóng ma ghế dính lên tường). Mặt trong tường kính mặt tiền (`Z = 14.80`) tái sử dụng vữa tường/đá cột từ cùng phòng kết hợp kính mờ 2 cánh cửa chính. Vách CNC lặp mô-đun họa tiết gỗ sạch vùng giữa bên trong khung trụ gỗ thật; bình nước 20L dựng dạng tấm cắt alpha chéo đặt trên khung chân sắt 3D.
- **`khu-bep-phong-sau`:** Ảnh `satcauthangnhinxuongcuoiphong.jpg` được cân bằng trắng và nâng gamma toàn cục theo profile `pantry_dark_cyan` (không tô vẽ lại). Tường khuất phía trái/nam dùng mảng sơn tường đã rectify từ cùng phòng; vách ngăn phía nam `Z = 4.26` vát dốc theo gầm cầu thang Nhánh 2 để nhìn từ lan can cầu thang xuống đúng khu bếp xanh thực tế.
- **`sanh-cau-thang-t1` & `cauthang-1-2`:** Ảnh `cauthang2-1.jpg` chuẩn hóa toàn cục theo `stair_dark`; tường chiếu nghỉ giữa nâng sáng nhẹ toàn cục (`gain=1.38, gamma=0.66`). Bảng VietProDev giữ nguyên ảnh thực tế đặt đúng vị trí phía sau trụ cái gỗ tiện 3D. Cửa WC 1 hé mở dùng mảng kính mờ trên đối xứng xuống phần khuất, đặt collider chặn tới `maxY = 1.55` để chiếu nghỉ tầng lửng (`Y = 1.70`) hoàn toàn thông thoáng. Mảng tường CB điện sảnh Tầng 2 đặt lệch `-0.005 m` tại `X = -0.005` để tránh z-fighting với tường Tầng 2.

### Tầng 2 (`build_tang2.py`)

- **`phong-trong-tang-2`, `hanh-lang-cau-thang-t2`, `nha-ve-sinh-t2`, `phong-hoc-tang-2`:** Toàn bộ gạch nền, đá marble chân tường, phào chỉ nổi, trần xanh ngọc, tường gạch hoa phong lan 3 dải và cửa kính có poster VietProDev đều được rectify từ ảnh thật Tầng 2.
- **`cauthang-2-1-down` & `cauthang-2-3`:** Nhánh cầu thang đi xuống `cauthang-2-1-down` đặt lệch `-0.006 m` so với cầu thang đi lên của Tầng 1 để triệt tiêu z-fighting khi nạp song song hai tầng lúc chuyển tầng.

### Tầng 3 (`build_tang3.py`)

- **`sanh-sau-kho-mo-t3`, `nha-ve-sinh-t3`, `hanh-lang-cau-thang-t3`, `phong-hoc-dev-3`:** Mọi bề mặt tường, gạch sàn, cửa gỗ 6 pano, cây nước LaVie, bàn dev chữ T, màn hình code IDE/web, bộ phát Wi-Fi 4 ăng-ten, quạt treo tường và thảm nghỉ cuộn tròn đều cắt/rectify từ ảnh thật `tang3/` (không có ảnh hưởng người che mặt bàn). Cánh cửa gỗ 6 pano ở `Z = 11.40` mở quay vào trong phòng trước để hành lang thông suốt cho luồng đi bộ.
- **`phong-lam-viec-truoc-t3` (`status: "partial"`):** Không có ảnh chụp bên trong; bố cục 2 tủ kệ tường ngăn, dãy bàn trái (2 máy tính + hộp kỹ thuật + màn hình dọc), bàn đảo đôi giữa phòng (3 máy tính + 4 ghế tay vịn) và cửa kính mặt tiền dựng đúng 100% theo `mat-bang-tang-3.svg` bằng các texture thật đã rectify từ `tang3/` (tuyệt đối không dùng màu phẳng).
- **`cauthang-3-st` & `cauthang-3-2-down`:** Chuẩn hóa cân bằng trắng toàn cục mái lấy sáng polycarbonate (`skylight_cyan`) tránh vệt dải đỏ 8-bit trong khi vẫn giữ lưới mái lấy sáng thật phía trên; đặt rào chắn an toàn tại `Y >= 8.45` trên chiếu nghỉ (do sân thượng chưa có ảnh); cầu thang đi xuống `cauthang-3-2-down` lùi `-0.008 m` chống z-fighting với Tầng 2.

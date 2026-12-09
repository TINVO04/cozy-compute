# Khảo Sát Hiện Trạng Tòa Nhà 3 Tầng VietProDev / SIED (Step 0 Survey)

- **Ngày khảo sát:** 2026-12-09
- **Thư mục nguồn:** `vietdevpro/`
- **Địa điểm:** Văn phòng VietProDev / SIED — KDC Phú Gia 2, Biên Hòa (nhà phố 3 tầng)
- **Tệp `kich-thuoc.txt`:** **Không tồn tại** trong `vietdevpro/`. Toàn bộ kích thước mặt bằng được trích xuất trực tiếp từ bản vẽ kiến trúc chuẩn tỷ lệ `vietdevpro/so-do-mat-bang-3-tang.svg` (`80 SVG units = 1.0 m`) kết hợp `so-do-mat-bang-3-tang.png`, `ban-ve/mat-bang-tang-{1,2,3}.svg` và đối chiếu vật chuẩn thực tế trong 16 ảnh chụp (cửa đi ~2.05–2.10 m, bàn làm việc ~0.75 m, cổ bậc thang ~0.17 m × 20 bậc = 3.40 m cao tầng, gạch nền 0.60 × 0.60 m).

---

## 1. Cây Thư Mục `vietdevpro/`

Tổng cộng: **24 tệp** gồm **16 ảnh chụp nội thất thực tế** (1920×2560 px, dọc 3:4, không có EXIF focal/orientation), **1 ảnh render 3D mặt tiền** (`matngoaicongty.jpg`, 838×1003 px), và **8 tệp bản vẽ mặt bằng SVG/PNG**:

```text
vietdevpro/
├── matngoaicongty.jpg                     (838×1003, 110 KB — ảnh render 3D mặt tiền, không phải ảnh chụp thực)
├── so-do-mat-bang-3-tang.png              (409 KB — sơ đồ tổng hợp 3 tầng đồng trục)
├── so-do-mat-bang-3-tang.svg              (87 KB — nguồn CAD chuẩn tỷ lệ 80 px = 1.0 m)
├── ban-ve/
│   ├── mat-bang-tang-1.{png,svg}
│   ├── mat-bang-tang-2.{png,svg}
│   └── mat-bang-tang-3.{png,svg}
├── tang1/                                 (2 ảnh thực tế, để phẳng — tách thành 2 phòng + sảnh cầu thang)
│   ├── cửa nhìn vào.jpg                   (1920×2560, 1016 KB)
│   └── satcauthangnhinxuongcuoiphong.jpg  (1920×2560, 313 KB)
├── tang2/                                 (5 ảnh thực tế, để phẳng — tách thành 4 khu vực)
│   ├── phongtrongtang2.jpg                (1920×2560, 529 KB)
│   ├── satcauthang2nhinquatrai.jpg        (1920×2560, 521 KB)
│   ├── nhavesinh2.jpg                     (1920×2560, 684 KB)
│   ├── nhavesinh2-2.jpg                   (1920×2560, 383 KB)
│   └── phonghoctang2canhnvs.jpg           (1920×2560, 293 KB)
├── tang3/                                 (5 ảnh thực tế, để phẳng — tách thành 5 khu vực, phòng trước thiếu ảnh)
│   ├── nhinquanvs3.jpg                    (1920×2560, 425 KB)
│   ├── nvstang3.jpg                       (1920×2560, 488 KB)
│   ├── satcauthang2.jpg                   (1920×2560, 592 KB)
│   ├── phonghoc3canhcauthang.jpg          (1920×2560, 492 KB)
│   └── phonghoc3canhcauthang2.jpg         (1920×2560, 611 KB)
└── cauthang/                              (4 ảnh thực tế — cầu thang bộ 3 nhịp đồng trục)
    ├── cauthang1-2.jpg                    (1920×2560, 532 KB)
    ├── cauthang2-1.jpg                    (1920×2560, 392 KB)
    ├── cauthang3-2.jpg                    (1920×2560, 1062 KB)
    └── cauthang3-santhuong.jpg            (1920×2560, 803 KB)
```

---

## 2. Bảng Thống Kê Chi Tiết Từng Tầng / Phòng & Chất Lượng Ảnh

> **Quy ước đánh giá sáng/màu:** đo trung bình kênh `(R, G, B)` và độ chói `Luma = 0.299R + 0.587G + 0.114B` (thang 0–255). Ảnh `Luma < 70` bị đánh dấu **Tối nặng**, ảnh lệch kênh `G/B` vượt trội so với `R` bị đánh dấu **Ám xanh cyan** và **BẮT BUỘC** cần cân bằng trắng / nâng sáng toàn cục (không tô vẽ lại) + liệt kê vào danh sách chụp lại.

| Thư mục (`vietdevpro/`) | Phòng nhóm (`roomId` / Tên hiển thị)                                                             | Số ảnh & tên tệp                                                                | Chất lượng ảnh (RGB / Luma)                                                                                                                                                                   | Các bề mặt & vật thể nhìn thấy rõ                                                                                                                                                                                                                                                                                                                                                                     | Nguồn kích thước                                                                                              |
| :---------------------- | :----------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `(root)` / `tang1`      | `mat-tien-cong-ty` — Mặt tiền Công Ty VietProDev (Lối vào 3D từ cửa `vietprodev` game 2D)        | 1 (`matngoaicongty.jpg`)                                                        | Ảnh dựng 3D mặt tiền ban ngày, `RGB=(146,162,158)`, `Luma=157`, bầu trời xanh `#74B3D6` (trích trực tiếp từ ảnh)                                                                              | Mặt tiền 3 tầng đồng trục: biển hiệu _CÔNG TY TNHH PHẦN MỀM Viet Pro Dev_, 2 trụ đen trệt + vách kính trong suốt + cửa kính đôi tự động mở nhìn xuyên thẳng vào phòng SIED Tầng 1, mái hiên xám, lan can lam gỗ nâu Tầng 2, ban công kính Tầng 3, nhà hàng xóm hai bên, xe máy điện trái, chậu cây xanh phải                                                                                          | `so-do-mat-bang-3-tang.svg` (ngang `5.0 m`, vỉa hè `Z=14.80..23.80`, mặt tiền cao `10.6 m`)                   |
| `tang1`                 | `phong-tiep-khach-hop` — Phòng tiếp khách & họp (Văn phòng SIED)                                 | 1 (`cửa nhìn vào.jpg`)                                                          | **Đủ sáng, sắc nét** `RGB=(138,119,103)`, `Luma=123`                                                                                                                                          | Sàn vân gỗ vàng nâu; vách logo **SIED — VIỆN PHÁT TRIỂN GIÁO DỤC SÀI GÒN** ốp lam nhựa dọc + đá vân mây viền vàng; trần thạch cao giật cấp điểm nhấn xanh ngọc; bàn họp gỗ nâu + 6 ghế chân quỳ đen; sofa 3 chỗ xám xanh + bàn trà kính hoa văn + đôn + sofa phải; vách gỗ CNC + bàn thờ Ông Địa (trái); cửa lùa nhôm kính, máy lạnh trên tường trái, bình nước 20L xanh có giá sắt                   | `so-do-mat-bang-3-tang.svg` (`5.0 × 7.7 m`, `Z=7.10..14.80`) + đối chiếu cửa lùa (~2.10 m), bàn (~0.75 m)     |
| `tang1`                 | `khu-bep-phong-sau` — Khu bếp & Phòng sau (Pantry)                                               | 1 (`satcauthangnhinxuongcuoiphong.jpg`)                                         | **TỐI NẶNG + ÁM XANH CYAN** `RGB=(41,56,47)`, `Luma=50` — **Cần chụp lại** (xử lý nâng sáng + WB toàn cục)                                                                                    | Tủ lạnh đen lớn + bình nước 20L góc trái; cửa hậu 2 cánh kính xanh + hộp cửa cuốn trắng; bàn gỗ có kệ trên; bảng ghim/bảng di động chân bánh xe; bàn bếp có chậu rửa đôi sát tường phải; sàn gạch bóng vân kem                                                                                                                                                                                        | `so-do-mat-bang-3-tang.svg` (`5.0 × 4.3 m`, `Z=0.00..4.30`) + đối chiếu tủ lạnh (~1.72 m), cửa hậu (~2.15 m)  |
| `cauthang` / `tang1`    | `sanh-cau-thang-t1` + `cauthang-1-2` — Sảnh cầu thang T1, WC 1 gầm thang & Cầu thang T1→T2       | 2 (`cauthang1-2.jpg`, `cauthang2-1.jpg`)                                        | `cauthang1-2.jpg`: **Đủ sáng** `RGB=(111,98,86)`, `Luma=101`; `cauthang2-1.jpg`: **TỐI NẶNG** `RGB=(35,38,31)`, `Luma=37` — **Cần chụp lại**                                                  | Nhánh 1 đi lên +X: 10 bậc đá granite muối tiêu, trụ cái & con tiện gỗ tiện màu cánh gián, tường phải ốp gạch thẻ giả đá + lam gỗ cam đứng, tường trái dán bảng **VietProDev** lớn + cửa kính mờ trắng hé mở vào WC 1 gầm thang (+1 bậc đá sang khu sau). Nhánh 2 đi lên -X: 10 bậc granite, 2 bên lan can gỗ nhìn xuống lam gỗ cam (trái) và khu bếp xanh (phải), tường sảnh T2 có CB điện & công tắc | `so-do-mat-bang-3-tang.svg` (`X=1.25..5.00`, `Z=4.30..7.10`, 20 bậc × 0.17 m = 3.40 m)                        |
| `tang2`                 | `phong-trong-tang-2` — Phòng trống Tầng 2                                                        | 1 (`phongtrongtang2.jpg`)                                                       | **Đủ sáng** `RGB=(121,114,106)`, `Luma=115`                                                                                                                                                   | Sàn gạch bóng vân kem (0.60×0.60 m); chân tường ốp đá marble xám nâu cao ~1.25 m + tường trên sơn trắng xám; cửa sổ song sắt ngang trắng + rèm vải xám một bên; máy lạnh Panasonic phía trên cửa sổ; cánh cửa kính mờ khung đen mở vào trong                                                                                                                                                          | `so-do-mat-bang-3-tang.svg` (`5.0 × 4.3 m`, `Z=0.00..4.30`) + gạch 0.60 m                                     |
| `tang2` / `cauthang`    | `hanh-lang-cau-thang-t2` + `cauthang-2-3` — Sảnh cầu thang, Hành lang T2 & Cầu thang T2→T3       | 2 (`satcauthang2nhinquatrai.jpg`, `cauthang3-2.jpg`)                            | `satcauthang2nhinquatrai.jpg`: **Đủ sáng** `RGB=(118,120,116)`, `Luma=119`; `cauthang3-2.jpg`: **Hơi tối + ám xanh nhẹ ở bậc dưới** `RGB=(85,101,90)`, `Luma=95`                              | Sảnh cầu thang: CB điện + công tắc trên tường trái, trụ ốp đá xám, thảm chùi chân xanh hoa văn đầu cầu thang xuống T1, bậc granite lên T3. Hành lang: sàn gạch kem, tường phải ốp gạch kem bóng ngang ~1.2 m, góc trái có thùng rác nhỏ + cửa kính mờ trắng vào WC 2, cuối hành lang là cửa gỗ nâu đậm mở vào Phòng học T2 (lộ trần xanh ngọc)                                                        | `so-do-mat-bang-3-tang.svg` (hành lang `X=0..1.35`, `Z=4.30..9.10`; cầu thang `X=1.25..5.00`, `Z=4.30..7.10`) |
| `tang2`                 | `nha-ve-sinh-t2` — Nhà vệ sinh Tầng 2 (WC 2)                                                     | 2 (`nhavesinh2.jpg`, `nhavesinh2-2.jpg`)                                        | **Đủ sáng, rất rõ** (`Luma=144` & `118`)                                                                                                                                                      | Sàn gạch thẻ vân gỗ sọc dọc; tường ốp gạch sọc ngang kem/nâu có dải viền hoa phong lan; gương viền hoa + lavabo chân đứng Basics trắng; bồn cầu trắng + vòi xịt; vách tắm kính cường lực + cửa kính mở quay; kệ inox góc tường + chổi đỏ; trần thả ô vuông trắng; cửa nhôm kính mờ trắng có biểu tượng WC gỗ & poster xanh _VietProDev Giữ Vệ Sinh_                                                   | `so-do-mat-bang-3-tang.svg` (`X=1.35..5.00`, `Z=7.10..9.10`, rộng 3.65 × sâu 2.0 m, trần thả ~2.70 m)         |
| `tang2`                 | `phong-hoc-tang-2` — Phòng học Tầng 2                                                            | 1 (`phonghoctang2canhnvs.jpg`)                                                  | **Hơi tối / ngược sáng cửa sổ** `RGB=(88,87,75)`, `Luma=86` (nâng sáng nhẹ toàn cục)                                                                                                          | Sàn gạch bóng vân kem; trần thạch cao giật cấp mảng lớn xanh ngọc; tường phải ốp phào chỉ khung nổi màu trắng + chân tường đá marble xám nâu; quạt treo tường; bàn giáo viên chữ L + 4 dãy bàn khung sắt mặt trắng ghép đôi + ghế chân quỳ lưới/da đen; bàn vuông trắng nhỏ góc phải; rèm xanh navy đậm sát trần + ô cửa sổ sáng bên mặt tiền                                                         | `so-do-mat-bang-3-tang.svg` (`5.0 × 6.5 m`, `Z=9.10..15.60`) + đối chiếu bàn 0.75 m                           |
| `tang3`                 | `sanh-sau-kho-mo-t3` — Sảnh sau lấy sáng & Kho mở Tầng 3                                         | 2 (`nhinquanvs3.jpg` + nửa phải `nvstang3.jpg`)                                 | **Đủ sáng** `RGB=(124,126,116)`, `Luma=125`                                                                                                                                                   | Sàn gạch bóng vân kem (phản chiếu ánh sáng cửa sổ); cửa sổ đôi lớn có song sắt ngang sát tường sau; chổi đót cán vàng góc trái; bàn gỗ sáng màu dọc lối đi; khu kho mở thông sảnh sau chứa tủ sắt cao màu xám và tủ nhựa 4 ngăn màu xanh ngọc                                                                                                                                                         | `so-do-mat-bang-3-tang.svg` (`Z=0.00..4.30`, sảnh `X=0..1.85` + kho mở `Z=2.20..4.30`)                        |
| `tang3`                 | `nha-ve-sinh-t3` — Nhà vệ sinh Tầng 3 (WC 3)                                                     | 1 (`nvstang3.jpg`) + góc nhìn phụ (`nhinquanvs3.jpg`)                           | **Đủ sáng, rõ nét** `RGB=(133,128,114)`, `Luma=128`                                                                                                                                           | Bậc ngưỡng đá granite + thảm nâu; cửa nhôm kính mờ trắng có biểu tượng WC gỗ & poster xanh VietProDev; sàn gạch thẻ vân gỗ; tường gạch sọc ngang kem/nâu + dải hoa phong lan (đồng bộ WC 2); lavabo + bồn cầu trắng + hộp kỹ thuật (HKT) vuông ốp gạch + khu vòi sen; vách ngăn đầu tường có công tắc + ổ cắm Panasonic                                                                               | `so-do-mat-bang-3-tang.svg` (`X=1.85..5.00`, `Z=0.00..2.20`, rộng 3.15 × sâu 2.20 m)                          |
| `tang3` / `cauthang`    | `hanh-lang-cau-thang-t3` + `cauthang-3-st` — Sảnh cầu thang, Hành lang T3 & Thang lên sân thượng | 2 (`satcauthang2.jpg`, `cauthang3-santhuong.jpg`)                               | `satcauthang2.jpg`: **Đủ sáng** (ánh xanh nhẹ góc thang) `Luma=138`; `cauthang3-santhuong.jpg`: **ÁM XANH CYAN RẤT NẶNG** `RGB=(19,138,130)` — **Cần chụp lại / hiệu chỉnh WB toàn cục mạnh** | Hành lang T3: sàn gạch kem, cây nước nóng lạnh LaVie trắng + bình 20L xanh + thảm + 2 bình dự phòng sát tường phải (`X=0`), cửa gỗ nâu đậm vào Phòng học/Dev 3 + cửa sổ khung trắng dọc hành lang bên trái (`X=1.25`), cuối hành lang là cửa gỗ 6 pano nâu đậm. Thang lên sân thượng: bậc granite + lan can gỗ dưới mái lấy sáng khung sắt ô vuông (tấm lợp xanh cyan)                                | `so-do-mat-bang-3-tang.svg` (hành lang `X=0..1.25`, `Z=4.30..11.40`; thang `X=1.25..5.00`, `Z=4.30..7.10`)    |
| `tang3`                 | `phong-hoc-dev-3` — Phòng học / Dev 3 (Cạnh cầu thang)                                           | 2 (`phonghoc3canhcauthang.jpg`, `phonghoc3canhcauthang2.jpg`)                   | **Đủ sáng, sắc nét** (`Luma=137` & `126`)                                                                                                                                                     | Sàn gạch kem; tường sơn xám sáng; bàn khung sắt trắng mặt trắng sát tường thang đặt màn hình/TV đen xoay ngang + kệ gỗ nhỏ; cụm bàn dev chữ T khung sắt đen mặt gỗ sáng đặt nhiều laptop, bộ phát Wi-Fi trắng 4 ăng-ten, ghế văn phòng chân quỳ đen; quạt treo tường sát `X=5.0`; bàn sát vách trước (`Z=11.40`) có thảm nghỉ màu xanh cuộn tròn                                                      | `so-do-mat-bang-3-tang.svg` (`X=1.25..5.00`, `Z=7.10..11.40`, rộng 3.75 × sâu 4.30 m)                         |
| `tang3`                 | `phong-lam-viec-truoc-t3` — Phòng làm việc trước Tầng 3                                          | **0 ảnh nội thất** (chỉ thấy cánh cửa gỗ 6 pano đóng kín từ `satcauthang2.jpg`) | **THIẾU ẢNH NỘI THẤT** (`status: "partial"`)                                                                                                                                                  | Bố cục lấy hoàn toàn theo bản vẽ `so-do-mat-bang-3-tang.svg`: 2 tủ/kệ sát tường ngăn, dãy bàn dọc tường trái với 2 bộ máy tính, bàn đảo nhóm giữa phòng với 3 bộ máy tính & 4 ghế tay vịn, cửa kính mặt tiền. Kết cấu dùng lại texture thật đã rectify từ `tang3/` (gạch sàn, tường sơn, gỗ cửa, mặt bàn, màn hình)                                                                                   | `so-do-mat-bang-3-tang.svg` (`5.0 × 4.2 m`, `Z=11.40..15.60`)                                                 |

---

## 3. Đồ Thị Kết Nối Phòng & Cầu Thang (Room Connectivity Graph)

Trục cầu thang (`X = 1.25..5.00 m`, `Z = 4.30..7.10 m`) thẳng đứng đồng trục xuyên suốt cả 3 tầng:

- **Nhánh 1 (Đi lên `+X`):** `X = 1.25 -> 4.00`, `Z = 5.90..7.10` (`ΔY = +1.70 m`, 10 bậc)
- **Chiếu nghỉ giữa tầng:** `X = 4.00..5.00`, `Z = 4.30..7.10` (`Y = Y_floor + 1.70 m`)
- **Nhánh 2 (Đi lên `-X`):** `X = 4.00 -> 1.25`, `Z = 4.30..5.50` (`ΔY = +1.70 m`, 10 bậc → lên thẳng chiếu tới tầng trên `X = 0.00..1.25`)

```mermaid
flowchart TD
    EXT["T1: mat-tien-cong-ty\n(Mặt tiền VietProDev Z=14.8..23.8)"] <-->|Cửa kính đôi trong suốt tự động mở X=1.65..3.35, Z=14.80| T1_FRONT["T1: phong-tiep-khach-hop\n(Văn phòng SIED)"]
    T1_FRONT <-->|Cửa lùa nhôm X=0.14..1.32, Z=7.10| T1_STAIR["T1: sanh-cau-thang-t1\n(Sảnh thang & WC 1 gầm thang)"]
    T1_STAIR <-->|Lối thông mở X=0..1.25, Z=4.30| T1_BACK["T1: khu-bep-phong-sau\n(Pantry / Bếp)"]
    T1_STAIR <-->|Cầu thang bộ cauthang-1-2\nY: 0.0 → 1.7 → 3.4 m| T2_HALL["T2: hanh-lang-cau-thang-t2\n(Sảnh thang & Hành lang)"]

    T2_HALL <-->|Cửa kính khung đen X=0.22..1.08, Z=4.30| T2_EMPTY["T2: phong-trong-tang-2\n(Phòng trống)"]
    T2_HALL <-->|Cửa nhôm kính mờ X=1.35, Z=8.02..8.84| T2_WC["T2: nha-ve-sinh-t2\n(WC Tầng 2)"]
    T2_HALL <-->|Cửa gỗ nâu đậm X=0.20..1.12, Z=9.10| T2_CLASS["T2: phong-hoc-tang-2\n(Phòng học Tầng 2)"]
    T2_HALL <-->|Cầu thang bộ cauthang-2-3\nY: 3.4 → 5.1 → 6.8 m| T3_HALL["T3: hanh-lang-cau-thang-t3\n(Sảnh thang & Hành lang)"]

    T3_HALL <-->|Lối thông mở X=0..1.25, Z=4.30| T3_BACK["T3: sanh-sau-kho-mo-t3\n(Sảnh sau & Kho mở)"]
    T3_BACK <-->|Cửa nhôm kính mờ X=1.85, Z=1.18..2.00| T3_WC["T3: nha-ve-sinh-t3\n(WC Tầng 3)"]
    T3_HALL <-->|Cửa gỗ nâu đậm X=1.25, Z=7.26..8.12| T3_DEV["T3: phong-hoc-dev-3\n(Phòng học / Dev 3)"]
    T3_HALL <-->|Cửa gỗ 6 pano X=0.18..1.08, Z=11.40| T3_FRONT["T3: phong-lam-viec-truoc-t3\n(Phòng làm việc trước — partial)"]
    T3_HALL -->|Cầu thang mái lấy sáng cauthang-3-st\nY: 6.8 → 8.5 m| ROOF["Chiếu nghỉ lên Sân thượng\n(Sân thượng chưa có ảnh)"]
```

---

## 4. Tóm Tắt Cấu Trúc Định Tuyến `apps/web/src/App.tsx`

- **Thư viện định tuyến:** `react-router` (`Routes`, `Route`, `Navigate`, `useNavigate`).
- **Luồng hiện tại (`App.tsx` dòng 37–191):**
  1. `App()` giữ trạng thái phiên đăng nhập cục bộ `hasSession = Boolean(session.get())`.
  2. Nếu `hasSession === false`, render trực tiếp `<AuthScreen />` (không đi qua `<Routes>`).
  3. Nếu `hasSession === true`, render `<Authed />` gọi `useMe()` (API `/me`) rồi mới mount `<Routes>`:
     - `/` → `<GameScreen />` (game 2D Phaser chính)
     - `/editor` → `lazy(() => import('./editor/EditorApp'))` (chỉ admin)
     - `/admin/*` → `lazy(() => import('./screens/admin/Admin'))` (chỉ admin)
     - `*` → `<Navigate to="/" replace />`
- **Tích hợp `/tour` & Cầu nối từ game 2D (`Game.tsx` → `/tour`):** `@engine-dev` mount route `/tour` bằng `React.lazy(() => import('./tour/TourScreen'))` **TRƯỚC** nhánh `hasSession` (tách riêng khỏi `<Authed />` và `useMe()`), chạy 100% phía trình duyệt và cô lập gói `three` vào chunk riêng. Tại cửa công ty `vietprodev` trong Thị trấn 2D (`apps/web/src/screens/Game.tsx`), nhấn phím `E` (hoặc bấm nút tương tác) điều hướng thẳng sang `/tour?from=game&room=mat-tien-cong-ty` để đứng trước mặt tiền 3D rồi bước qua cửa kính tự động vào tòa nhà; nút _"Quay lại Thị trấn 2D"_ đưa người chơi về `/` mượt mà.

---

## 5. Kiểm Tra Môi Trường Python / OpenCV / Pillow

Đã kiểm tra trực tiếp trên máy chạy (Windows PowerShell 5.1):

- `Python`: `3.12.6`
- `opencv-python` (`cv2`): `4.10.0` (hỗ trợ đầy đủ `cv2.getPerspectiveTransform`, `cv2.warpPerspective`, `cv2.imdecode`)
- `numpy`: `2.5.5`
- `Pillow` (`PIL`): `12.3.0` (`features.check('webp') == True`)
- Lưu ý Windows UTF-8: tên tệp `vietdevpro/tang1/cửa nhìn vào.jpg` chứa ký tự tiếng Việt có dấu, nên `lib_homography.py` đọc tệp qua `np.fromfile` + `cv2.imdecode` thay vì `cv2.imread` để đảm bảo chạy ổn định 100% trên Windows.

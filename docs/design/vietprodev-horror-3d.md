# VietProDev "Ca Đêm" — Tài liệu thiết kế chế độ kinh dị 3D góc nhìn thứ nhất

> **Trạng thái**: BẢN KẾ HOẠCH, CHƯA TRIỂN KHAI. Chưa có dòng code nào được thay đổi.
> **Ngày lập**: 2026-12-08.
> **Dự án**: Cozy Compute (Cozy Biên Hòa MMO).
> **Phạm vi**: thay thế văn phòng 2D VietProDev (`company`) bằng một màn chơi kinh dị 3D gồm 2 tầng và sân thượng.

---

## 1. Tóm tắt

- **Một câu**: bước vào tòa nhà VietProDev từ thị trấn 2D, màn hình chuyển sang góc nhìn thứ nhất 3D; người chơi bị nhốt trong văn phòng ban đêm, phải giải đố qua 2 tầng để lên sân thượng thoát ra, trong khi bị một thứ gì đó săn đuổi.
- **Cảm giác mong muốn**: bất an kéo dài, ít nhưng đắt jumpscare. Người chơi sợ vì **nghe thấy và thoáng thấy**, không phải vì bị hù liên tục.
- **Tương phản có chủ đích**: thế giới bên ngoài là game pixel ấm cúng; bên trong tòa nhà là không gian lạnh, tối. Sự đối lập này là điểm hấp dẫn chính của tính năng.
- **Thời lượng mục tiêu một lượt**: lần đầu khoảng 20–30 phút, khi đã quen khoảng 8–12 phút (để bảng xếp hạng thời gian có ý nghĩa).
- **Không máu me**: kinh dị tâm lý, phù hợp với cộng đồng game hiện tại.

## 2. Các quyết định đã chốt

| #   | Hạng mục            | Quyết định                                                                       |
| --- | ------------------- | -------------------------------------------------------------------------------- |
| 1   | Văn phòng 2D cũ     | Thay hẳn bằng 3D. Gỡ minigame Cứu Server (`company_bugfix`)                      |
| 2   | Số người chơi       | Bản đầu chơi đơn; server thiết kế sẵn để mở co-op sau                            |
| 3   | Nền tảng            | Chỉ máy tính (web và bản Tauri). Điện thoại hiện thông báo chưa hỗ trợ           |
| 4   | Dạng model          | Mảnh ghép rời (`.glb`); tường, sàn, trần dựng bằng code từ bố cục                |
| 5   | Khi bị bắt          | Jumpscare, hồi sinh ở đầu tầng hiện tại, giữ đồ đã nhặt                          |
| 6   | Kỹ năng             | Đèn pin có pin, chạy có thể lực, trốn tủ/gầm bàn, ngồi và đi rón rén             |
| 7   | Phần thưởng         | Xu và Danh vọng khi thoát; vật phẩm độc lần đầu phá đảo; bảng xếp hạng thời gian |
| 8   | Phong cách hình ảnh | Hậu kỳ bật/tắt được cả kiểu PS1 lẫn hiện thực; chốt khi có model                 |
| 9   | Kết thúc            | Mã khóa tầng 2 mở cửa sân thượng (khu nhỏ thứ 3), rượt đuổi cuối rồi thoát       |
| 10  | Câu đố              | Ngẫu nhiên mỗi lượt; server giữ đáp án                                           |
| 11  | Cốt truyện          | Theo đề xuất trong tài liệu này, chờ duyệt                                       |
| 12  | Âm thanh            | Tìm nguồn CC0, ghi rõ nguồn, chờ duyệt trước khi đưa vào                         |

## 3. Hiện trạng code liên quan

Những gì đã kiểm tra trực tiếp trong repo `cozy-compute`:

| Thành phần                  | Vị trí                                                                                                                                        | Ghi chú                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Cảnh 2D văn phòng           | `apps/web/src/game/scenes.ts` (`CompanyScene`)                                                                                                | Kế thừa `InteriorScene`, vẽ nền bằng `paintCompanyOffice()`            |
| Nhân viên ngủ gật           | `apps/web/src/art/company.ts` (`SLEEPING_EMPLOYEES`)                                                                                          | Mr. Hải, Hoàng Tuấn, Nguyệt Quế... sẽ tái dùng làm nhân vật cốt truyện |
| Kích thước, va chạm 2D      | `packages/game-data/src/map.ts` (`COMPANY_COLS = 16`, `COMPANY_ROWS = 11`, `COMPANY_BLOCKERS`)                                                | Điểm đặt tòa nhà trên thị trấn có id `vietprodev`                      |
| Phòng realtime              | `apps/realtime/src/rooms/company.ts` (`CompanyRoom`), đăng ký ở `apps/realtime/src/index.ts`                                                  | Phòng chung nhiều người                                                |
| Vào phòng từ thị trấn       | `apps/web/src/screens/Game.tsx` (case `vietprodev`), `apps/web/src/game/net.ts` (`goCompany`)                                                 |                                                                        |
| Chuyển cảnh theo loại phòng | `apps/web/src/game/GameCanvas.tsx`                                                                                                            | Đổi scene Phaser theo `room.kind`                                      |
| Minigame Cứu Server         | `apps/api/src/services/activities.ts`, `packages/game-data/src/daily.ts` (`COMPANY_INCIDENTS`), `apps/web/src/screens/InteriorActivities.tsx` | Thưởng 42–65 Xu, 4 Danh vọng, giới hạn mềm 25 lượt/ngày                |
| Nhiệm vụ ngày               | `packages/game-data/src/daily.ts` (`dq_interior_2`, `INTERIOR_ACTIVITY_SLUGS`)                                                                | Đang tính VietProDev là một trong 4 địa điểm                           |
| Mẫu phòng riêng có quái     | `apps/realtime/src/rooms/cave.ts` (`CaveRoom`, `maxClients = 1`), `cave-combat.ts`                                                            | Server mô phỏng quái, vé vào phòng. Đây là mẫu để làm theo             |
| Âm thanh                    | `apps/web/src/lib/sound.ts`                                                                                                                   | Chỉ có tiếng tổng hợp; Phaser cấu hình `noAudio`                       |
| Tùy chọn giảm chuyển động   | `useUi().reducedMotion`                                                                                                                       | Sẽ dùng để giảm chớp nháy                                              |
| Engine 3D                   | Chưa có                                                                                                                                       | `apps/web/package.json` chỉ có `phaser`; cần thêm `three`              |

Quy tắc dự án phải tuân theo (`AGENTS.md`): server là nguồn sự thật cho thưởng và tốc độ; không có nút chết; hỗ trợ bàn phím đầy đủ; qua cổng `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`; xuất báo cáo PDF tiếng Việt khi bàn giao.

## 4. Trải nghiệm người chơi và cốt truyện

### 4.1 Cốt truyện đề xuất: "Ca Đêm"

Đêm đó VietProDev có sự cố **SEV-1** trên hệ thống production. Cả nhóm ở lại trực. Sáng hôm sau văn phòng vẫn sáng đèn, máy vẫn chạy, nhưng không ai ra về. Ticket sự cố chưa bao giờ được đóng.

Người chơi bước vào tòa nhà lúc khuya. Cửa chính đóng sập sau lưng. Văn phòng vẫn y như ban ngày, chỉ thiếu người: ghế xoay còn ấm, cốc cà phê còn nửa, màn hình hiện những dòng log lặp đi lặp lại.

Thứ đi lại trong văn phòng là **"Nhân Viên Ca Đêm"**: một dáng người mặc đồ công sở, đeo thẻ nhân viên, cổ gập về phía trước như đang ngủ gật (gợi lại tư thế của các nhân viên ngủ gật trong bản 2D). Nó không chạy lung tung; nó **đi làm**: tuần tra giữa các bàn, dừng lại gõ phím, rồi đi tiếp.

### 4.2 Cách kể chuyện

Không có cắt cảnh. Câu chuyện nằm trong đồ vật đọc được:

- **Email** trên màn hình (sau khi có điện): trao đổi về sự cố, giọng điệu ngày càng lạ.
- **Giấy note** dán trên màn hình và bảng trắng.
- **Log server** ở phòng server tầng 2: dòng cuối cùng lặp lại tên người chơi.
- **Thẻ nhân viên** rơi trên sàn: của Mr. Hải, Hoàng Tuấn, Nguyệt Quế.

Một phần nội dung tái dùng từ `COMPANY_INCIDENTS` (tiêu đề sự cố, người báo cáo, triệu chứng) để người chơi cũ nhận ra.

### 4.3 Nhịp cảm xúc mong muốn

| Đoạn                | Cảm xúc              | Công cụ                                                       |
| ------------------- | -------------------- | ------------------------------------------------------------- |
| 2 phút đầu tầng 1   | Yên ắng, tò mò       | Không có quái. Chỉ âm thanh xa và một hiện tượng nhỏ          |
| Giữa tầng 1         | Nghi ngờ             | Lần đầu thoáng thấy quái ở xa; nó chưa săn                    |
| Sau khi bật cầu dao | Căng thẳng           | Quái bắt đầu tuần tra thật; người chơi phải tìm chìa          |
| Cầu thang           | Thở phào ngắn        | Vùng an toàn, checkpoint                                      |
| Tầng 2              | Ngột ngạt            | Hành lang hẹp, nhiều kính mờ, thêm thứ "đứng yên khi bị nhìn" |
| Nhập mã             | Hồi hộp              | Bàn phím số kêu to, thu hút quái                              |
| Sân thượng          | Bùng nổ rồi giải tỏa | Rượt đuổi theo kịch bản, thoát ra thị trấn lúc bình minh      |

## 5. Vòng chơi và máy trạng thái

### 5.1 Ba tầng vòng lặp

- **Từng giây**: đi, nghe, soi đèn, quyết định chạy hay trốn.
- **Từng lượt**: vào tòa nhà, qua tầng 1, tầng 2, sân thượng, thoát và nhận thưởng.
- **Dài hạn**: phá đảo lần đầu lấy vật phẩm độc; chơi lại để rút ngắn thời gian trên bảng xếp hạng; thưởng Xu đầy đủ một lần mỗi ngày.

### 5.2 Trạng thái của một lượt chơi (phía server)

| Từ trạng thái                    | Sự kiện                        | Sang trạng thái                 |
| -------------------------------- | ------------------------------ | ------------------------------- |
| (bắt đầu)                        | Vào phòng, hiện màn cảnh báo   | `BRIEFING`                      |
| `BRIEFING`                       | Người chơi xác nhận            | `FLOOR1_QUIET`                  |
| `FLOOR1_QUIET`                   | Bật cầu dao                    | `FLOOR1_HUNT`                   |
| `FLOOR1_HUNT`                    | Mở cửa cầu thang bằng chìa     | `STAIRWELL`                     |
| `STAIRWELL`                      | Lên tầng 2 (checkpoint)        | `FLOOR2_HUNT`                   |
| `FLOOR2_HUNT`                    | Nhập đúng mã (checkpoint)      | `ROOF_CHASE`                    |
| `ROOF_CHASE`                     | Tới lối thoát hiểm             | `ESCAPED` (trả thưởng)          |
| Bất kỳ trạng thái `HUNT`/`CHASE` | Bị bắt                         | `CAUGHT`                        |
| `CAUGHT`                         | Sau jumpscare                  | Đầu tầng đang chơi (checkpoint) |
| Bất kỳ                           | Thoát hoặc mất kết nối quá hạn | `ABANDONED` (không thưởng)      |

### 5.3 Trạng thái của người chơi

Các trạng thái: `WALKING`, `SPRINTING`, `CROUCHING`, `HIDING`, `READING` (đang đọc manh mối), `KEYPAD` (đang nhập mã), `CAUGHT`, `RESPAWNING`.

Ràng buộc:

- Không chạy khi đang ngồi. Không ngồi khi đang chạy.
- Khi `READING` hoặc `KEYPAD`, thế giới **không** tạm dừng; quái vẫn di chuyển.
- `Esc` mở menu tạm dừng. Ở bản chơi đơn, server đóng băng AI quái trong lúc menu mở, có giới hạn tổng thời gian để chống lạm dụng. Khi mở co-op thì server không dừng nữa.

## 6. Thiết kế từng khu

Đơn vị bố cục: **lưới ô vuông 1 m**. Trần cao 2,8 m. Hành lang rộng tối thiểu 2 ô. Kích thước dưới đây là đề xuất ban đầu, sẽ tinh chỉnh ở giai đoạn 1 và 2 khi đi thử bằng khối xám.

### 6.1 Tầng 1 — Khu làm việc (khoảng 28 × 20 ô)

| Phòng           | Vai trò                          | Nội dung                                                                  |
| --------------- | -------------------------------- | ------------------------------------------------------------------------- |
| Sảnh lễ tân     | Điểm vào, checkpoint tầng 1      | Cửa chính khóa, quầy lễ tân, điện thoại bàn (hù dọa reo), tủ đựng đèn pin |
| Khu làm việc mở | Không gian chính                 | Hai cụm bàn, gầm bàn trốn được, màn hình hiện email khi có điện           |
| Pantry          | Điểm giấu đồ, hù dọa             | Cây nước, tủ lạnh, lò vi sóng tự bật                                      |
| Nhà vệ sinh     | Điểm giấu đồ, ngõ cụt rủi ro cao | Gương (ảo giác), buồng trốn được                                          |
| Kho thiết bị    | Cầu dao điện                     | Tối hoàn toàn, lối vào hẹp                                                |
| Phòng in ấn     | Điểm giấu đồ                     | Máy in tự chạy                                                            |
| Cửa cầu thang   | Mục tiêu tầng                    | Khóa bằng chìa                                                            |

Sơ đồ khối (không theo tỉ lệ):

```text
+-----------+---------------------------+-----------+
|   Kho     |                           |  Pantry   |
| (cau dao) |      Khu lam viec mo      |           |
+----  -----+   [ban][ban]  [ban][ban]  +----  -----+
|  Phong in |                           |    WC     |
+----  -----+-----------  --------------+----  -----+
|                 Hanh lang chinh                   |
+-----------+-------  ----------+-------------------+
| Cau thang |    Sanh le tan    | (cua chinh khoa)  |
+-----------+-------------------+-------------------+
```

Đường đi có **ít nhất hai vòng lặp** (qua khu làm việc và qua hành lang) để người chơi cắt đuôi quái thay vì chỉ có ngõ cụt.

### 6.2 Tầng 2 — Khu quản lý (khoảng 28 × 20 ô)

| Phòng                | Vai trò                          | Nội dung                                                      |
| -------------------- | -------------------------------- | ------------------------------------------------------------- |
| Chiếu nghỉ cầu thang | Checkpoint tầng 2, vùng an toàn  | Quái không vào                                                |
| Hành lang dài        | Trục chính                       | Đèn chớp, ảo giác kéo dài hành lang, kính mờ hai bên          |
| Phòng họp lớn        | Manh mối 1                       | Đồng hồ treo tường đứng giờ; bóng người sau kính mờ           |
| Phòng giám đốc       | Manh mối 2 và giấy ghi thứ tự mã | Lịch bàn khoanh ngày; khung ảnh nhân viên đổi nét mặt         |
| Khu kế toán          | Manh mối 3                       | Điện thoại bàn dán số máy lẻ; tủ locker trốn được             |
| Phòng server         | Manh mối 4                       | Tủ rack, tiếng quạt át tiếng bước chân (rủi ro), màn hình log |
| Cửa sân thượng       | Mục tiêu tầng                    | Khóa số 4 chữ số                                              |

### 6.3 Sân thượng (khoảng 16 × 12 ô, ngoài trời)

- Cục nóng điều hòa, bồn nước, dây phơi, biển hiệu VietProDev nhìn từ phía sau.
- Nhìn xuống thấy thị trấn (nền tĩnh dựng từ ảnh chụp bản đồ 2D, làm mờ).
- Không có câu đố. Vào được vài giây thì cửa bật mở sau lưng, quái lao ra; người chơi chạy theo một tuyến có 2 chướng ngại (vòng qua bồn nước, chui dưới ống) đến thang thoát hiểm.
- Chạm thang thoát hiểm: màn hình trắng dần, kết thúc, trở về thị trấn 2D tại điểm `vietprodev`.

## 7. Người chơi: điều khiển và kỹ năng

### 7.1 Phím

| Phím                        | Hành động                                                          |
| --------------------------- | ------------------------------------------------------------------ |
| `W A S D` hoặc phím mũi tên | Di chuyển                                                          |
| Chuột                       | Nhìn (khóa con trỏ)                                                |
| `Shift` (giữ)               | Chạy                                                               |
| `Ctrl` hoặc `C`             | Ngồi / đứng                                                        |
| `F`                         | Bật / tắt đèn pin                                                  |
| `E`                         | Tương tác: nhặt, mở cửa, đọc, trốn / ra khỏi chỗ trốn, bật cầu dao |
| `Tab`                       | Xem đồ đã nhặt và manh mối đã đọc                                  |
| `Esc`                       | Nhả chuột, mở menu tạm dừng / thoát                                |
| `0–9`, `Backspace`, `Enter` | Nhập mã ở khóa số                                                  |

Khớp quy ước bàn phím trong `AGENTS.md`. Phím `Q` (biểu cảm) và `Enter` (chat) vô hiệu trong chế độ này ở bản chơi đơn.

### 7.2 Đèn pin

- Nhặt ở sảnh lễ tân. Trước đó chỉ có ánh sáng môi trường yếu.
- Pin hao theo thời gian bật. Dưới ngưỡng thấp thì chập chờn. Hết pin thì tắt.
- Pin dự phòng rải rác (số lượng và vị trí do server quyết định mỗi lượt).
- **Đánh đổi**: bật đèn nhìn rõ hơn nhưng quái nhìn thấy người chơi từ xa hơn. Soi thẳng vào quái đang "ló góc" làm nó rút lui; soi vào quái đang rượt không có tác dụng.

### 7.3 Thể lực

- Chạy tiêu thể lực. Cạn thì không chạy được cho tới khi hồi qua một ngưỡng, kèm tiếng thở dốc (tiếng thở cũng là tiếng động quái nghe được).
- Hồi nhanh hơn khi đứng yên hoặc ngồi.

### 7.4 Ngồi và đi rón rén

- Ngồi: thấp người, đi chậm, gần như không gây tiếng động, chui được gầm bàn.
- Ngồi sau bàn che được tầm nhìn của quái (kiểm tra bằng tia nhìn trên bố cục, có tính chiều cao vật cản).

### 7.5 Trốn

- **Tủ locker**: `E` để vào. Góc nhìn chuyển sang khe cửa tủ. `E` để ra.
- **Gầm bàn**: phải đang ngồi rồi đi vào vùng gầm bàn; không cần bấm phím.
- **Buồng vệ sinh**: như tủ locker, nhưng khe nhìn ở dưới chân cửa.
- Nếu quái **đã thấy** người chơi chui vào thì nó mở tủ và bắt ngay. Nếu chưa thấy, nó lục soát với xác suất cấu hình được, và người chơi nghe tiếng nó đến gần.
- Nín thở trong tủ (giữ `Shift`) là mục mở rộng, không thuộc bản đầu.

## 8. Quái vật và AI

### 8.1 Nhân Viên Ca Đêm (cả hai tầng)

AI chạy **trên server** (theo mẫu `CaveCombat`), client chỉ nội suy vị trí và phát animation.

| Từ trạng thái            | Sự kiện                              | Sang trạng thái                              |
| ------------------------ | ------------------------------------ | -------------------------------------------- |
| `DORMANT`                | Bật cầu dao (tầng 1) hoặc vào tầng 2 | `PATROL`                                     |
| `PATROL`                 | Tới một bàn trong lộ trình           | `WORK` (đứng gõ phím)                        |
| `WORK`                   | Gõ phím xong                         | `PATROL`                                     |
| `PATROL` / `WORK`        | Nghe tiếng động                      | `INVESTIGATE`                                |
| `INVESTIGATE`            | Không thấy gì                        | `PATROL`                                     |
| `PATROL` / `INVESTIGATE` | Nhìn thấy người chơi                 | `CHASE`                                      |
| `CHASE`                  | Mất dấu                              | `SEARCH` (lục soát chỗ trốn)                 |
| `SEARCH`                 | Thấy lại                             | `CHASE`                                      |
| `SEARCH`                 | Hết thời gian lục soát               | `PATROL`                                     |
| `CHASE`                  | Vào tầm bắt                          | `CATCH`                                      |
| `CATCH`                  | Sau jumpscare                        | `RESET` rồi về nút tuần tra xa điểm hồi sinh |

Giác quan:

- **Nhìn**: hình nón phía trước, có tầm xa. Tầm xa tăng khi người chơi bật đèn pin, giảm khi người chơi ngồi trong bóng tối. Bị tường và vật cao chặn.
- **Nghe**: mỗi hành động của người chơi phát ra một "sự kiện tiếng động" có bán kính (chạy lớn hơn đi, đi lớn hơn ngồi; mở cửa; nhập sai mã; thở dốc). Quái đi tới vị trí tiếng động gần nhất.
- **Không gian lận**: quái không biết vị trí người chơi nếu không nhìn hoặc nghe thấy. Ngoại lệ có chủ đích: "đạo diễn nhịp độ" được phép đẩy lộ trình tuần tra về phía người chơi nếu đã quá lâu không có va chạm.

Tìm đường: thuật toán A-star trên lưới ô của bố cục (lưới nhỏ, chi phí thấp). Cửa đóng làm quái chậm lại một khoảng (mở cửa có tiếng), không chặn hẳn.

Vùng an toàn: chiếu nghỉ cầu thang và vài giây đầu sau khi hồi sinh. Quái không vào và không bắt trong đó.

### 8.2 "Thứ Đứng Yên" (chỉ tầng 2)

- Một hình dáng (ma-nơ-canh hoặc nhân viên đứng quay mặt vào tường) chỉ di chuyển khi **không nằm trong khung nhìn** của người chơi.
- Server quyết định dựa trên hướng nhìn do client gửi kèm theo vị trí. Client có thể nói dối hướng nhìn, nhưng việc đó chỉ thay đổi trải nghiệm của chính họ; phần thưởng vẫn bị ràng bởi các kiểm tra thời gian và vị trí ở mục 16.
- Di chuyển theo từng bước ngắn, có giới hạn tốc độ trung bình, để không bất khả thi khi phải vừa trốn con chính.
- Chạm vào người chơi là bị bắt.
- Nếu model thứ hai không kịp có, tính năng này lùi sang đợt sau; tầng 2 vẫn chơi được với con chính nhanh hơn.

### 8.3 Đạo diễn nhịp độ

Một bộ điều phối phía server theo dõi "mức căng thẳng" (tăng khi bị rượt, bị hù; giảm theo thời gian) và quyết định:

- Khi nào cho phép jumpscare tiếp theo (giãn cách tối thiểu, trần số lượng mỗi tầng).
- Khi nào đẩy quái lại gần hoặc cho nó đi xa để người chơi được thở.
- Không bao giờ chồng hai sự kiện lớn trong cùng một khoảng thời gian ngắn.

## 9. Câu đố

Nguyên tắc chung:

- Server sinh đáp án khi tạo lượt chơi từ một seed ngẫu nhiên. Đáp án **không bao giờ** gửi xuống client.
- Nội dung manh mối chỉ gửi khi người chơi đứng đủ gần và bấm `E` (server kiểm tra khoảng cách theo vị trí nó đang giữ).
- Mọi tương tác mang `requestId` để chống gửi lặp.

### 9.1 Tầng 1 — Chìa khóa cầu thang

1. **Lấy đèn pin** ở sảnh (hướng dẫn ngầm về tương tác).
2. **Bật cầu dao** trong kho. Hệ quả: đèn trần chập chờn sáng lại, màn hình bật lên, và quái bắt đầu tuần tra. Đây là điểm không quay lại của tầng.
3. **Đọc manh mối**: một màn hình trong khu làm việc hiện email chỉ ra chìa ở khu nào (ví dụ "chìa cầu thang em để tạm chỗ máy in"). Máy nào hiện manh mối cũng ngẫu nhiên trong vài máy.
4. **Tìm chìa**: 1 trong 6 điểm giấu (ngăn kéo bàn, khay máy in, tủ lạnh pantry, bồn rửa WC, kệ kho, sau quầy lễ tân). Các điểm còn lại chứa pin, giấy note cốt truyện, hoặc trống.
5. **Mở cửa cầu thang** bằng chìa. Lên chiếu nghỉ là checkpoint.

Người chơi có thể bỏ qua bước 3 và lục hết các điểm; như vậy tốn thời gian và rủi ro hơn, nhưng không bị kẹt.

### 9.2 Tầng 2 — Mã khóa 4 số

Mã gồm 4 chữ số, mỗi chữ số đến từ một manh mối vật lý:

| Manh mối         | Nơi            | Cách đọc                                         |
| ---------------- | -------------- | ------------------------------------------------ |
| Đồng hồ đứng giờ | Phòng họp      | Kim giờ chỉ số nào thì lấy số đó                 |
| Lịch bàn         | Phòng giám đốc | Ngày bị khoanh đỏ (lấy chữ số hàng đơn vị)       |
| Số máy lẻ        | Khu kế toán    | Giấy dán trên điện thoại, một chữ số được tô đậm |
| Log server       | Phòng server   | Dòng lỗi lặp lại có mã, lấy chữ số cuối          |

- **Thứ tự** ghép 4 chữ số nằm trên một tờ giấy trong phòng giám đốc (ví dụ "Giờ – Ngày – Máy lẻ – Rack"), và thứ tự này cũng ngẫu nhiên mỗi lượt.
- Client dựng hình manh mối (góc kim đồng hồ, ô lịch) từ dữ liệu server gửi khi đọc.
- **Khóa số**: nhập sai phát tiếng bíp to (sự kiện tiếng động bán kính lớn). Sai quá số lần cho phép thì khóa tạm một khoảng thời gian. Việc này chặn dò mã.
- Nhập đúng: cửa sân thượng mở, checkpoint.

### 9.3 Vật phẩm mang theo

Chỉ có ba loại, không cần hệ thống túi đồ phức tạp: đèn pin, pin dự phòng (đếm số), chìa khóa. Manh mối đã đọc lưu trong sổ tay (`Tab`). Tất cả là trạng thái của lượt chơi, **không** vào kho đồ thật của tài khoản.

## 10. Hệ thống hù dọa

### 10.1 Mô hình dữ liệu

Mỗi hiệu ứng là một mục trong danh mục dùng chung (`game-data`), không viết cứng trong code dựng cảnh:

```ts
interface ScareDef {
  id: string;
  tier: 'ambient' | 'unease' | 'stalker' | 'jumpscare';
  floors: Array<1 | 2 | 3>;
  trigger:
    | { kind: 'zone'; zoneId: string }
    | { kind: 'lookAt'; targetId: string; maxDistance: number }
    | { kind: 'lookAway'; targetId: string }
    | { kind: 'timer'; minMs: number; maxMs: number }
    | { kind: 'progress'; step: string };
  cooldownMs: number;
  maxPerRun: number;
  tensionCost: number; // dao dien chi cho chay khi con "ngan sach"
  authority: 'server' | 'client'; // server: anh huong gameplay; client: thuan hinh anh
  reducedFlashingVariant?: string; // ban thay the khi bat giam chop nhay
}
```

### 10.2 Danh mục đề xuất

| Mức        | Hiệu ứng                                      | Kích hoạt                       | Ghi chú                                     |
| ---------- | --------------------------------------------- | ------------------------------- | ------------------------------------------- |
| Môi trường | Đèn huỳnh quang chớp tắt                      | Hẹn giờ, theo từng đèn          | Cường độ giảm khi bật giảm chớp nháy        |
| Môi trường | Tiếng gõ phím ở phòng trống                   | Hẹn giờ                         | Âm thanh có vị trí                          |
| Môi trường | Máy in tự chạy, nhả giấy                      | Vào vùng                        | Tờ giấy in ra tên người chơi                |
| Môi trường | Điện thoại lễ tân reo                         | Tiến độ (sau khi bật cầu dao)   | Nhấc máy nghe tiếng thở                     |
| Bất an     | Đồng hồ treo tường chạy ngược hoặc nhảy giờ   | Nhìn vào                        | Không áp dụng cho đồng hồ manh mối          |
| Bất an     | Ghế xoay tự quay về phía người chơi           | Quay đi rồi quay lại            |                                             |
| Bất an     | Khung ảnh nhân viên đổi nét mặt               | Quay đi                         | Đổi hình khi ngoài khung nhìn               |
| Bất an     | Màn hình đồng loạt bật, hiện tên người chơi   | Vào vùng                        |                                             |
| Bất an     | Cửa tự khép sau lưng                          | Vào vùng                        | Không khóa, chỉ đóng                        |
| Bất an     | Mất điện toàn tầng vài giây                   | Đạo diễn                        | Buộc dùng đèn pin                           |
| Ảo giác    | Hành lang tầng 2 dài ra                       | Vào vùng, một lần               | Kéo giãn hình học khi không nhìn hai đầu    |
| Ảo giác    | Áo khoác trên ghế trông như người             | Nhìn từ xa                      | Lại gần thì là đồ vật                       |
| Ảo giác    | Hình phản chiếu trong gương WC chậm một nhịp  | Nhìn vào gương                  |                                             |
| Theo dõi   | Quái ló nửa mặt ở góc tường                   | Đạo diễn, khi quái thật ở xa    | Soi đèn thì rút. Dùng bản sao hình ảnh      |
| Theo dõi   | Bóng người đứng sau kính mờ phòng họp         | Vào vùng                        | Mở cửa vào thì không có ai                  |
| Theo dõi   | Đôi mắt sáng trong gầm bàn                    | Soi đèn lướt qua                | Soi lại lần hai thì biến mất                |
| Theo dõi   | Bóng lướt ngang cuối hành lang                | Đạo diễn                        |                                             |
| Jumpscare  | Mở tủ locker thấy mặt quái                    | Điểm giấu cụ thể, theo xác suất | Tối đa 1 lần mỗi lượt                       |
| Jumpscare  | Quái đứng ngay sau khi rời màn hình đọc email | Tiến độ                         | Chỉ khi quái thật đang ở xa; không gây chết |
| Jumpscare  | Bị bắt                                        | Quái vào tầm                    | Luôn có                                     |
| Jumpscare  | Cửa sân thượng bật tung                       | Tiến độ                         | Mở đầu màn rượt cuối                        |

Giới hạn: jumpscare không gây chết tối đa 3 lần mỗi tầng, cách nhau một khoảng tối thiểu do đạo diễn kiểm soát.

### 10.3 Phân quyền

- Hiệu ứng **thuần hình ảnh và âm thanh** chạy ở client, dùng bộ sinh số ngẫu nhiên có seed do server cấp, để sau này các người chơi co-op thấy cùng một thứ.
- Hiệu ứng **ảnh hưởng gameplay** (mất điện, cửa khép, quái ló góc có liên hệ vị trí quái thật) do server phát lệnh.

## 11. Hình ảnh và hậu kỳ

### 11.1 Hai cấu hình hậu kỳ, đổi được lúc chạy

| Tiêu chí               | Kiểu PS1                       | Kiểu hiện thực tối                |
| ---------------------- | ------------------------------ | --------------------------------- |
| Độ phân giải dựng hình | Thấp, phóng to kiểu điểm ảnh   | Theo màn hình, có hệ số giảm      |
| Texture                | Lọc gần nhất, kích thước nhỏ   | Lọc mượt, vật liệu PBR            |
| Hiệu ứng               | Rung đỉnh, dither, giảm số màu | Bóng đổ mềm từ đèn pin, bloom nhẹ |
| Sương                  | Dày, gần                       | Mỏng hơn                          |
| Chi phí máy            | Thấp                           | Cao hơn                           |

Dùng chung cho cả hai: nhiễu hạt, tối viền, méo màu nhẹ khi quái gần, rung camera khi bị rượt.

Cấu hình mặc định sẽ chốt khi nhìn model thật. Hệ thống làm theo dạng tham số nên đổi mặc định không phải sửa code.

### 11.2 Ánh sáng

- Nguồn chính là **đèn pin** (đèn rọi gắn camera, là nguồn duy nhất có bóng đổ).
- Đèn trần huỳnh quang: số lượng đèn động cùng lúc bị giới hạn; đèn xa dùng vật liệu phát sáng thay cho nguồn sáng thật.
- Màn hình máy tính: phát sáng xanh lạnh, là điểm mốc dẫn đường trong khu làm việc.
- Biển thoát hiểm xanh lá: luôn sáng, chỉ hướng cầu thang.

### 11.3 Dựng tường, sàn, trần

Sinh bằng code từ lưới bố cục: gộp các ô liền kề thành mảng lớn để giảm số lần vẽ. Texture ban đầu sinh thủ tục (thảm văn phòng, tường sơn, trần thả ô vuông); có thể thay bằng ảnh do bạn cung cấp qua manifest.

### 11.4 Mục tiêu hiệu năng

- 60 khung hình/giây ở 1080p trên máy có card đồ họa tích hợp đời gần đây với cấu hình PS1; cấu hình hiện thực chấp nhận mức thấp hơn và có hệ số giảm độ phân giải tự động.
- Model lặp lại (bàn, ghế, màn hình) dựng theo lô.
- Phần 3D và tài nguyên chỉ tải khi bước vào tòa nhà, không ảnh hưởng thời gian tải game chính. Rời tòa nhà thì giải phóng toàn bộ hình học, texture, bộ dựng hình.
- Xử lý mất ngữ cảnh WebGL (hiện thông báo và cho vào lại từ checkpoint).

## 12. Âm thanh

Kinh dị phụ thuộc âm thanh nhiều hơn hình ảnh. Game hiện không có file âm thanh nào, nên đây là hạng mục mới hoàn toàn.

### 12.1 Kỹ thuật

- Web Audio API, âm thanh theo vị trí 3D (nghe được quái ở bên trái hay phía sau).
- Tách kênh: môi trường, hiệu ứng, bước chân, quái, giao diện. Tôn trọng cài đặt âm lượng và tắt tiếng hiện có của game.
- Tiếng bị nghẹt khi nguồn ở sau tường hoặc khi người chơi đang trong tủ.
- Trình duyệt chặn âm thanh trước thao tác người dùng: nút xác nhận ở màn cảnh báo chính là thao tác mở khóa âm thanh.

### 12.2 Danh sách cần tìm (CC0)

| Nhóm       | Âm thanh                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------- |
| Nền        | Tiếng ù tòa nhà, ù đèn huỳnh quang, quạt server, gió sân thượng, mưa nhẹ ngoài cửa sổ     |
| Người chơi | Bước chân trên thảm, gạch, kim loại (đi, chạy, rón rén), thở dốc, nhịp tim                |
| Đồ vật     | Cửa gỗ, cửa kính, cửa tủ locker, ngăn kéo, cầu dao, công tắc đèn pin, nhặt chìa, nhặt pin |
| Câu đố     | Bíp bàn phím số, bíp sai, khóa mở, tiếng kim đồng hồ                                      |
| Hù dọa     | Gõ phím, máy in, điện thoại bàn reo, ghế xoay kẽo kẹt, đèn chập điện, tiếng thì thầm      |
| Quái       | Bước chân nặng, tiếng thở, tiếng khi phát hiện, tiếng khi rượt                            |
| Nhấn       | Tiếng jumpscare (2–3 biến thể), nhạc căng thẳng khi bị rượt, nhạc kết thúc                |

Quy trình: lập bảng nguồn (tên file, đường dẫn gốc, giấy phép) trong `apps/web/public/horror/audio/CREDITS.md`, bạn duyệt rồi mới đưa vào. Chỉ dùng giấy phép CC0 để không vướng ghi công. Định dạng nén cho web, chuẩn hóa âm lượng.

## 13. Giao diện (HUD)

Tối giản để giữ không khí. Dựng bằng React phủ lên canvas 3D, theo hệ thiết kế hiện có.

- **Tâm ngắm**: chấm nhỏ; đổi thành biểu tượng tay khi nhìn vào vật tương tác được, kèm chữ gợi ý ("E — Mở", "E — Trốn").
- **Pin đèn**: biểu tượng nhỏ góc dưới, chỉ hiện khi đang bật đèn hoặc pin thấp.
- **Thể lực**: thanh mảnh, chỉ hiện khi đang hao hoặc đang hồi.
- **Mục tiêu hiện tại**: một dòng chữ mờ, hiện vài giây khi đổi mục tiêu ("Tìm cách lên tầng 2"). Bảo đảm không có ngõ cụt về thông tin.
- **Sổ tay** (`Tab`): manh mối đã đọc, đồ đang giữ.
- **Màn đọc**: phóng to email hoặc giấy note, chữ tiếng Việt rõ ràng.
- **Khóa số**: nhập bằng phím số hoặc bấm chuột.
- **Màn bị bắt**: tối dần, một câu ngắn, tự hồi sinh sau vài giây.
- **Màn kết thúc**: thời gian thoát, số lần bị bắt, phần thưởng, thứ hạng, nút về thị trấn.
- **Menu tạm dừng**: tiếp tục, độ nhạy chuột, âm lượng, cấu hình hình ảnh, giảm chớp nháy, thoát về thị trấn.
- **Màn cảnh báo trước khi vào**: nội dung gây sợ, ánh sáng chớp nháy, khuyên dùng tai nghe; có công tắc giảm chớp nháy; phải xác nhận mới vào.
- **Điện thoại và màn hình hẹp**: không vào chế độ 3D; hiện thông báo thân thiện và nút quay lại thị trấn.

## 14. Kiến trúc kỹ thuật

### 14.1 Luồng tổng quan

1. Người chơi bấm vào tòa nhà; web xin API một **vé vào một lần** (theo mẫu vé Hang Ngọc).
2. Web vào phòng realtime `horror` kèm vé.
3. Phòng realtime yêu cầu API tạo **lượt chơi** và nhận seed.
4. Phòng gửi về web: bố cục tầng, trạng thái ban đầu, seed cho hiệu ứng hình ảnh.
5. Mỗi nhịp: web gửi vị trí, hướng nhìn, tư thế; phòng gửi lại ảnh chụp trạng thái (quái, cửa, sự kiện hù dọa).
6. Mỗi tương tác (nhặt, mở, đọc, nhập mã) gửi lên phòng; **server quyết định** kết quả.
7. Khi thoát thành công, phòng realtime báo API hoàn thành lượt (thời gian, số lần bị bắt); API ghi sổ phần thưởng.
8. Phòng gửi màn kết thúc cho web; người chơi về thị trấn.

### 14.2 Gói dữ liệu dùng chung — `packages/game-data/src/horror.ts`

- Bố cục 3 khu: lưới ô, tường, cửa, vật cản có chiều cao (để tính che tầm nhìn), điểm giấu đồ, chỗ trốn, nút tuần tra, vùng kích hoạt, vùng an toàn, điểm hồi sinh.
- `HORROR_CONFIG`: toàn bộ thông số ở mục 15.
- `SCARES`: danh mục ở mục 10.
- Hàm thuần dùng cho cả client và server: `horrorWalkable`, `horrorLineOfSight`, `horrorPath`, `rollHorrorPuzzle(seed)` (chỉ server gọi), kiểu dữ liệu ảnh chụp trạng thái.
- Kèm test: mọi điểm giấu và mọi manh mối đi tới được; không có vùng bị cô lập; mỗi tầng có ít nhất hai vòng lặp đường đi; điểm hồi sinh nằm trong vùng an toàn.

Tọa độ: mặt sàn dùng `(x, y)` theo mét cộng chỉ số tầng. Nhờ vậy việc kiểm tra tốc độ và va chạm phía server vẫn là bài toán 2D, cùng kiểu với các phòng hiện có.

### 14.3 Realtime — `apps/realtime/src/rooms/horror.ts`

- Kế thừa `BaseRoom`, riêng tư, `maxClients = 1` ở bản đầu, vào bằng vé một lần như `CaveRoom`.
- Thay cho `CompanyRoom` trong `apps/realtime/src/index.ts`. Loại phòng mới: `horror`.
- Mô-đun con: `horror-ai.ts` (máy trạng thái quái, giác quan), `horror-director.ts` (nhịp độ), `horror-puzzle.ts` (đáp án, kiểm tra tương tác).

Tin nhắn từ client (đều qua bộ lọc tin nhắn hiện có, có giới hạn tần suất):

| Tin nhắn                       | Nội dung                    | Server kiểm tra                                           |
| ------------------------------ | --------------------------- | --------------------------------------------------------- |
| Di chuyển                      | Vị trí, hướng nhìn, tư thế  | Tốc độ tối đa theo tư thế, va chạm, thể lực còn hay không |
| `horror:interact`              | `targetId`, `requestId`     | Khoảng cách, tầm nhìn tới vật, trạng thái tiến độ         |
| `horror:hide`, `horror:unhide` | `spotId`                    | Khoảng cách, chỗ trốn còn trống                           |
| `horror:flashlight`            | Bật hoặc tắt                | Đã có đèn, còn pin                                        |
| `horror:keypad`                | Chuỗi 4 chữ số, `requestId` | Đứng ở khóa số, chưa bị khóa tạm, so với đáp án           |
| `horror:pause`                 | Bật hoặc tắt                | Giới hạn tổng thời gian tạm dừng                          |

Tin nhắn từ server: ảnh chụp trạng thái định kỳ (quái, cửa, pin, thể lực, tiến độ), sự kiện rời rạc (hù dọa, tiếng động, bị bắt, checkpoint), nội dung manh mối khi được phép đọc.

Thể lực và pin do **server** tính; client chỉ hiển thị (có dự đoán cục bộ để mượt).

### 14.4 API — `apps/api/src/services/horror.ts`

- `startHorrorRun`: tạo bản ghi lượt chơi (tái dùng mẫu `startRun` với slug mới), sinh seed, trả vé.
- `completeHorrorRun`: chỉ nhận từ dịch vụ realtime qua đường nội bộ (`routes/internal.ts`), không nhận trực tiếp từ client. Ghi sổ Xu và Danh vọng, cấp vật phẩm độc lần đầu, ghi thành tích xếp hạng.
- `getHorrorLeaderboard`: bảng thời gian thoát nhanh nhất.
- Migration: cấu hình hoạt động mới trong bảng `activities` (để admin tinh chỉnh như các hoạt động khác), bảng thành tích, định nghĩa vật phẩm độc.

### 14.5 Client — `apps/web/src/horror/`

| File (dự kiến)         | Trách nhiệm                                                  |
| ---------------------- | ------------------------------------------------------------ |
| `HorrorCanvas.tsx`     | Gắn canvas Three.js, vòng đời, tải lười, dọn dẹp             |
| `engine.ts`            | Bộ dựng hình, vòng lặp, đổi kích thước, mất ngữ cảnh         |
| `world-builder.ts`     | Dựng tường, sàn, trần từ bố cục; đặt model theo manifest     |
| `assets.ts`            | Tải `.glb`, bộ đệm, khối xám thay thế khi thiếu model        |
| `player-controller.ts` | Khóa chuột, di chuyển, va chạm cục bộ, ngồi, rung đầu khi đi |
| `flashlight.ts`        | Đèn rọi, chập chờn khi pin yếu                               |
| `interaction.ts`       | Tia nhìn tìm vật tương tác, gợi ý phím                       |
| `monster-view.ts`      | Nội suy vị trí quái, phát animation theo trạng thái          |
| `scares/`              | Từng hiệu ứng hù dọa và bộ chạy theo danh mục                |
| `postfx.ts`            | Hai cấu hình hậu kỳ và các hiệu ứng chung                    |
| `audio.ts`             | Âm thanh vị trí, kênh, nghẹt tiếng                           |
| `net-horror.ts`        | Gửi và nhận tin nhắn với `HorrorRoom`                        |
| `hud/`                 | Các thành phần giao diện ở mục 13                            |

Tích hợp với phần hiện có:

- `net.ts`: thêm đích `horror` và hàm `goHorror()`; `goCompany` bị thay.
- `Game.tsx`: case `vietprodev` gọi `goHorror`; khi ở phòng `horror` thì ẩn HUD 2D (thanh bên, chat, nút về thị trấn kiểu cũ) và hiện `HorrorCanvas`.
- `GameCanvas.tsx`: khi ở phòng `horror`, dừng mọi scene Phaser đang chạy và tạm ngưng vòng lặp Phaser; khi rời thì chạy lại scene thị trấn.
- Phụ thuộc mới: `three`, cài bằng `pnpm add` vào `@cozy/web`, **ghim một phiên bản đã phát hành ít nhất 7 ngày**, không dùng dải phiên bản thả nổi. Thêm `three` vào `manualChunks` trong `vite.config.ts` để tách riêng.
- Giữ nguyên điểm `vietprodev` trong `map.ts`. Tùy chọn: thêm hiệu ứng mặt tiền ban đêm (cửa sổ nhấp nháy) ở `art/town-landscape.ts`.

## 15. Bảng thông số tinh chỉnh

Tất cả nằm trong `HORROR_CONFIG`, không viết cứng. Giá trị dưới đây là **điểm khởi đầu để chơi thử**, chắc chắn sẽ đổi.

| Thông số                         | Mặc định đề xuất                                | Mục đích                                       |
| -------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| `player.walkSpeed`               | 2,2 m/s                                         | Nhịp khám phá                                  |
| `player.sprintSpeed`             | 4,2 m/s                                         | Nhanh hơn quái tầng 1 một chút                 |
| `player.crouchSpeed`             | 1,1 m/s                                         | Giá của sự im lặng                             |
| `player.staminaMaxMs`            | 6 000                                           | Thời gian chạy liên tục                        |
| `player.staminaRegenMs`          | 10 000                                          | Thời gian hồi đầy khi đi bộ                    |
| `player.staminaRecoverThreshold` | 30%                                             | Ngưỡng được chạy lại sau khi cạn               |
| `flashlight.batteryMs`           | 180 000 mỗi viên                                | Áp lực tài nguyên                              |
| `flashlight.lowThreshold`        | 15%                                             | Bắt đầu chập chờn                              |
| `flashlight.pickupsPerFloor`     | 2–3                                             | Độ khoan dung                                  |
| `noise.sprintRadius`             | 12 m                                            | Chạy là bị nghe                                |
| `noise.walkRadius`               | 6 m                                             |                                                |
| `noise.crouchRadius`             | 1,5 m                                           |                                                |
| `noise.doorRadius`               | 8 m                                             |                                                |
| `noise.keypadWrongRadius`        | 20 m                                            | Phạt nhập bừa                                  |
| `monster.patrolSpeed`            | 1,6 m/s                                         |                                                |
| `monster.chaseSpeedFloor1`       | 3,9 m/s                                         | Chậm hơn người chơi chạy; thua khi cạn thể lực |
| `monster.chaseSpeedFloor2`       | 4,3 m/s                                         | Nhanh hơn; buộc phải trốn thay vì chạy thẳng   |
| `monster.visionRange`            | 10 m (16 m nếu bật đèn, 4 m nếu ngồi trong tối) |                                                |
| `monster.visionAngle`            | 70 độ                                           |                                                |
| `monster.catchRadius`            | 0,9 m                                           |                                                |
| `monster.searchMs`               | 12 000                                          | Thời gian lục soát sau khi mất dấu             |
| `monster.hideCheckChance`        | 25% (100% nếu đã thấy người chơi chui vào)      |                                                |
| `monster.doorDelayMs`            | 1 200                                           | Cửa đóng mua thời gian                         |
| `statue.stepDistance`            | 1,5 m                                           | Thứ Đứng Yên                                   |
| `statue.minStepIntervalMs`       | 1 500                                           |                                                |
| `director.jumpscareMinGapMs`     | 90 000                                          | Chống nhờn                                     |
| `director.maxJumpscaresPerFloor` | 3                                               |                                                |
| `director.maxCalmMs`             | 75 000                                          | Quá lâu yên ắng thì đẩy quái lại gần           |
| `keypad.maxWrong`                | 3                                               |                                                |
| `keypad.lockoutMs`               | 30 000                                          |                                                |
| `respawn.safeMs`                 | 5 000                                           | Miễn nhiễm sau hồi sinh                        |
| `respawn.minBattery`             | 30%                                             | Không để kẹt vì hết pin                        |
| `run.minClearMs`                 | 240 000                                         | Dưới mức này coi là bất thường, không thưởng   |
| `run.maxDurationMs`              | 3 600 000                                       | Quá hạn thì hủy lượt                           |
| `pause.maxTotalMs`               | 300 000                                         | Giới hạn tạm dừng                              |

## 16. Phần thưởng, kinh tế, chống gian lận

### 16.1 Phần thưởng (số liệu là đề xuất, chờ chốt)

Để so sánh: minigame Cứu Server cũ trả 42–65 Xu và 4 Danh vọng cho khoảng 30 giây, giới hạn mềm 25 lượt/ngày (tối đa lý thuyết khoảng 1 600 Xu/ngày). Một lượt kinh dị dài gấp nhiều lần, nên thưởng một lượt phải lớn hơn hẳn nhưng tổng trong ngày không vượt mức cũ.

| Mục                                              | Đề xuất                                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Thoát lần đầu trong ngày                         | 600 Xu và 40 Danh vọng                                                                        |
| Thưởng tốc độ                                    | Tới +200 Xu, giảm tuyến tính theo thời gian thoát                                             |
| Thưởng không bị bắt                              | +100 Xu                                                                                       |
| Các lượt sau trong ngày                          | 25% (cùng hệ số `overCapMultiplier` đang dùng cho hoạt động khác)                             |
| Lần đầu phá đảo (một lần duy nhất mỗi tài khoản) | Danh hiệu "Sống Sót Ca Đêm" và một vật phẩm trang phục độc quyền (ví dụ thẻ nhân viên đeo cổ) |
| Bảng xếp hạng                                    | Thời gian thoát nhanh nhất, theo tuần và mọi thời đại                                         |
| Nhiệm vụ ngày                                    | `dq_interior_2` tính một lượt thoát thành công là một hoạt động VietProDev                    |

Thoát giữa chừng hoặc mất kết nối quá hạn: không thưởng. Bị bắt: không mất Xu, chỉ mất thời gian.

### 16.2 Phân quyền và chống gian lận

- **Đáp án ở server**: vị trí chìa, mã số, thứ tự mã không rời server. Manh mối chỉ gửi khi đủ gần.
- **Di chuyển**: server kiểm tra tốc độ theo tư thế và va chạm trên bố cục, như các phòng khác. Dịch chuyển tức thời bị từ chối và gắn cờ qua cơ chế báo cáo bảo mật hiện có.
- **Tiến độ có thứ tự**: không thể mở cửa cầu thang khi chưa nhặt chìa; không thể vào sân thượng khi chưa nhập đúng mã. Server là bên duy nhất đổi trạng thái tiến độ.
- **Thời gian tối thiểu**: thoát nhanh hơn `run.minClearMs` thì không thưởng và gắn cờ (cùng kiểu `impossible_speed` đang dùng).
- **Dò mã**: giới hạn số lần sai và khóa tạm.
- **Chống nhận lặp**: mỗi lượt có mã lượt duy nhất; trả thưởng khóa theo mã lượt nên không thể nhận hai lần. Mỗi tương tác có `requestId`.
- **Hoàn thành chỉ từ realtime**: client không gọi được điểm cuối trả thưởng.
- **Bảng xếp hạng**: chỉ nhận thời gian do server đo.
- **Giới hạn đã biết**: client 3D biết bố cục và nhận vị trí quái trong ảnh chụp trạng thái, nên người sửa client có thể nhìn xuyên tường. Giảm thiểu: chỉ gửi vị trí quái khi nó ở trong một bán kính nhất định hoặc đang phát tiếng động nghe được. Không thể chặn hoàn toàn; rủi ro chấp nhận được vì phần thưởng có trần theo ngày.

## 17. Quy chuẩn và danh sách model

### 17.1 Quy chuẩn kỹ thuật

| Mục                 | Yêu cầu                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| Định dạng           | `.glb` (glTF 2.0, nhị phân, texture nhúng)                                                                 |
| Đơn vị              | 1 đơn vị = 1 m, đúng kích thước thật (bàn cao khoảng 0,75 m, cửa cao khoảng 2,1 m)                         |
| Trục                | Y hướng lên; mặt trước nhìn về +Z                                                                          |
| Gốc tọa độ          | Giữa đáy vật (nằm trên sàn). Cửa: gốc ở bản lề                                                             |
| Số tam giác         | Đồ vật nhỏ dưới 2 000; nội thất dưới 5 000; quái dưới 20 000                                               |
| Texture             | Tối đa 1024 × 1024 cho đồ vật, 2048 × 2048 cho quái; một vật liệu mỗi model nếu được                       |
| Bộ phận chuyển động | Tách thành node riêng, đặt tên rõ: `door`, `drawer_1`, `hand_hour`, `hand_minute`, `seat`                  |
| Quái                | Có xương; animation đặt tên đúng: `idle`, `walk`, `run`, `work`, `search`, `peek`, `attack`, `open_locker` |
| Đặt tên file        | Chữ thường, gạch nối: `office-desk.glb`, `night-shift-employee.glb`                                        |
| Bản quyền           | Kèm nguồn và giấy phép cho từng model                                                                      |

Nơi đặt: `apps/web/public/horror/models/`. Khai báo trong `apps/web/public/horror/manifest.json`:

```json
{
  "office-desk": {
    "file": "models/office-desk.glb",
    "footprint": [1.6, 0.8],
    "height": 0.75,
    "blocksVision": false,
    "hideSpot": "under"
  }
}
```

Thiếu model nào thì hệ thống tự dùng khối xám có cùng kích thước, nên game luôn chạy được và có thể thay dần.

### 17.2 Danh sách model

| Ưu tiên  | Model                                               | Ghi chú                                             |
| -------- | --------------------------------------------------- | --------------------------------------------------- |
| Bắt buộc | Nhân Viên Ca Đêm (quái chính)                       | Có xương và animation như trên                      |
| Bắt buộc | Bàn làm việc                                        | Gầm bàn phải rỗng để chui được                      |
| Bắt buộc | Ghế xoay                                            | Phần `seat` tách node                               |
| Bắt buộc | Màn hình máy tính                                   | Mặt màn hình là vật liệu riêng để hiển thị nội dung |
| Bắt buộc | Tủ locker                                           | Cửa tách node                                       |
| Bắt buộc | Cửa thường, cửa kính mờ, cửa thoát hiểm             | Gốc ở bản lề                                        |
| Bắt buộc | Chìa khóa, pin, đèn pin                             | Vật phẩm nhặt                                       |
| Bắt buộc | Khóa số                                             | Các phím tách node nếu muốn bấm 3D                  |
| Bắt buộc | Đồng hồ treo tường                                  | Kim tách node                                       |
| Bắt buộc | Đèn trần huỳnh quang                                |                                                     |
| Nên có   | Thứ Đứng Yên (quái phụ tầng 2)                      | Model tĩnh, vài tư thế                              |
| Nên có   | Bàn họp, ghế họp                                    |                                                     |
| Nên có   | Tủ rack server                                      |                                                     |
| Nên có   | Máy in, cây nước, tủ lạnh, lò vi sóng               |                                                     |
| Nên có   | Quầy lễ tân, điện thoại bàn                         |                                                     |
| Nên có   | Khung ảnh, lịch bàn, bảng trắng                     | Mặt hiển thị là vật liệu riêng                      |
| Nên có   | Tủ điện / cầu dao                                   | Cần gạt tách node                                   |
| Nên có   | Bồn rửa, buồng vệ sinh, gương                       |                                                     |
| Tùy chọn | Cây cảnh, thùng rác, kệ hồ sơ, hộp giấy, cốc cà phê | Trang trí                                           |
| Tùy chọn | Cục nóng điều hòa, bồn nước, thang thoát hiểm       | Sân thượng                                          |

## 18. Gỡ bỏ và di trú phần cũ

Vì chọn "thay hẳn", các phần sau phải xử lý.

| Phần cũ                                                                                                                                                  | Xử lý đề xuất                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `CompanyScene` trong `scenes.ts`, đăng ký trong `GameCanvas.tsx`                                                                                         | Xóa                                                                                             |
| `apps/web/src/art/company.ts`                                                                                                                            | Giữ dữ liệu `SLEEPING_EMPLOYEES` chuyển sang nội dung cốt truyện; xóa phần vẽ 2D không còn dùng |
| `CompanyRoom` và đăng ký `company`                                                                                                                       | Thay bằng `HorrorRoom`                                                                          |
| `COMPANY_*` trong `map.ts`                                                                                                                               | Xóa sau khi không còn nơi dùng; giữ điểm `vietprodev` trên thị trấn                             |
| Minigame `company_bugfix` (API, dữ liệu, modal)                                                                                                          | Gỡ; hoặc giữ `COMPANY_INCIDENTS` làm nội dung câu đố phòng server (xem mục 24)                  |
| `INTERIOR_ACTIVITY_SLUGS`, `InteriorVenueRoom`, `VENUE_PROMPTS.company`                                                                                  | Bỏ `company` và `company_bugfix`                                                                |
| Nhiệm vụ ngày `dq_interior_2`                                                                                                                            | Sửa mô tả và cách đếm (mục 16.1)                                                                |
| Bảng `activities` trong cơ sở dữ liệu                                                                                                                    | Migration: vô hiệu `company_bugfix`, thêm cấu hình mới. Không xóa lịch sử lượt chơi cũ          |
| Test realtime dùng `CompanyRoom` làm phòng mẫu (`multiplayer.test.ts`, `security/transport-and-auth.test.ts`, `security/message-guard-and-chat.test.ts`) | Chuyển sang một phòng nội thất chung khác còn tồn tại                                           |
| Test API `apps/api/test/daily-and-venues.test.ts`                                                                                                        | Cập nhật                                                                                        |
| E2E `ui-audit.spec.ts`, `studio-visual-audit.spec.ts`, `fixtures/interiors.html`                                                                         | Cập nhật                                                                                        |
| Bài soak 20 người qua phòng `company`                                                                                                                    | Bỏ `company` khỏi danh sách phòng chung; thêm bài riêng cho `horror`                            |
| `.agents/studio/ROADMAP.md` Wave 2.4 (văn phòng co-op có cấp bậc)                                                                                        | Mâu thuẫn trực tiếp; cần quyết định (mục 24)                                                    |
| `docs/design/interior-redesign.md`                                                                                                                       | Cập nhật phần VietProDev                                                                        |

Thứ tự an toàn: dựng chế độ mới song song dưới một cờ tính năng (phòng `horror` chỉ mở cho admin), và chỉ gỡ phần cũ ở giai đoạn 7 khi chế độ mới đã chơi được trọn vẹn. Như vậy bản đang chạy không có lúc nào VietProDev là ngõ cụt.

## 19. Các giai đoạn triển khai

Mỗi giai đoạn kết thúc bằng cổng chất lượng `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`.

| GĐ  | Tên                         | Cần model? |
| --- | --------------------------- | ---------- |
| 0   | Nền móng 3D                 | Không      |
| 1   | Bố cục và dữ liệu           | Không      |
| 2   | Khối xám chơi được          | Không      |
| 3   | Server: phòng, câu đố, quái | Không      |
| 4   | Hù dọa và hậu kỳ            | Không      |
| 5   | Âm thanh                    | Không      |
| 6   | Model thật                  | **Có**     |
| 7   | Thưởng và gỡ phần cũ        | Không      |
| 8   | Hoàn thiện và bàn giao      | Không      |

### Giai đoạn 0 — Nền móng 3D

- Thêm `three` (ghim phiên bản), tách riêng khỏi gói chính.
- `HorrorCanvas` tải lười; chuyển Phaser sang 3D và ngược lại không rò rỉ bộ nhớ.
- Khóa chuột, màn cảnh báo, chặn điện thoại.
- Xác minh chính sách bảo mật nội dung của bản production và bản Tauri không chặn khóa chuột hoặc tải model.
- **Nghiệm thu**: admin vào được một căn phòng trống 3D từ thị trấn, đi lại, thoát về thị trấn; lặp 20 lần không tăng bộ nhớ.

### Giai đoạn 1 — Bố cục và dữ liệu

- `horror.ts` trong `game-data`: 3 khu, cấu hình, danh mục hù dọa, hàm thuần.
- **Nghiệm thu**: test bố cục qua hết (đi tới được, có vòng lặp, vùng an toàn hợp lệ).

### Giai đoạn 2 — Khối xám chơi được

- Dựng tường, sàn, trần từ bố cục; khối xám cho mọi vật.
- Di chuyển, va chạm, ngồi, thể lực, đèn pin, tương tác, cửa, chỗ trốn.
- **Nghiệm thu**: đi hết 3 khu bằng khối xám ở 60 khung hình/giây; không kẹt, không xuyên tường.

### Giai đoạn 3 — Server: phòng, câu đố, quái

- `HorrorRoom`, vé vào, kiểm tra di chuyển.
- Câu đố ngẫu nhiên, tiến độ, checkpoint, hồi sinh.
- AI quái đầy đủ, Thứ Đứng Yên, đạo diễn nhịp độ.
- **Nghiệm thu**: chơi trọn từ đầu đến cuối bằng khối xám; test đơn vị cho AI, câu đố, chống gian lận qua hết.

### Giai đoạn 4 — Hù dọa và hậu kỳ

- Bộ chạy hù dọa theo danh mục; từng hiệu ứng ở mục 10.
- Hai cấu hình hậu kỳ; tùy chọn giảm chớp nháy.
- **Nghiệm thu**: mỗi hiệu ứng kích hoạt được bằng lệnh gỡ lỗi của admin; giới hạn tần suất hoạt động đúng.

### Giai đoạn 5 — Âm thanh

- Lập bảng nguồn CC0, chờ duyệt, đưa vào.
- Âm thanh vị trí, nghẹt tiếng, nhạc theo trạng thái.
- **Nghiệm thu**: nhắm mắt vẫn xác định được hướng quái; không có tiếng nào phát trước thao tác người dùng.

### Giai đoạn 6 — Model thật (cần bạn cung cấp)

- Nhập model theo manifest, chỉnh kích thước va chạm, animation quái, ánh sáng.
- Chốt cấu hình hậu kỳ mặc định.
- **Nghiệm thu**: không còn khối xám ở hạng mục "bắt buộc"; hiệu năng đạt mục tiêu.

### Giai đoạn 7 — Thưởng và gỡ phần cũ

- API thưởng, vật phẩm độc, bảng xếp hạng, nhiệm vụ ngày.
- Gỡ và di trú theo mục 18; mở cho mọi người chơi.
- **Nghiệm thu**: thưởng ghi sổ đúng một lần; mọi test cũ đã cập nhật và qua hết.

### Giai đoạn 8 — Hoàn thiện và bàn giao

- Cân bằng thông số qua chơi thử.
- E2E, đo hiệu năng, kiểm tra trên bản Tauri.
- Báo cáo PDF tiếng Việt kèm ảnh chụp theo quy ước `reports/README.md`.

Giai đoạn 0–5 **không cần model** và làm được ngay. Giai đoạn 6 là điểm duy nhất phụ thuộc vào bạn.

## 20. Kế hoạch kiểm thử

| Loại                 | Nội dung                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đơn vị (`game-data`) | Bố cục hợp lệ; tìm đường; tầm nhìn có vật cản; sinh câu đố luôn giải được với mọi seed; cùng seed cho cùng kết quả                                              |
| Đơn vị (realtime)    | Chuyển trạng thái AI; nghe và nhìn theo tư thế và đèn pin; lục soát chỗ trốn; đạo diễn tôn trọng giới hạn; hồi sinh và checkpoint                               |
| Chống gian lận       | Tốc độ vượt ngưỡng; dịch chuyển; tương tác từ xa; bỏ qua tiến độ; dò mã; gửi lặp `requestId`; client tự gọi hoàn thành; thoát nhanh bất thường; vào không có vé |
| API                  | Thưởng không nhận lặp; hệ số sau lượt đầu trong ngày; vật phẩm độc chỉ cấp một lần; bảng xếp hạng chỉ nhận thời gian server                                     |
| E2E (Playwright)     | Vào tòa nhà, cảnh báo, vào 3D, thoát, về thị trấn; điện thoại bị chặn với thông báo đúng. Phần chơi 3D đầy đủ kiểm bằng bot nội bộ phía server                  |
| Hiệu năng            | Số khung hình, số lần vẽ, bộ nhớ sau nhiều lần vào ra                                                                                                           |
| Hồi quy              | Toàn bộ test hiện có sau khi gỡ `company`                                                                                                                       |
| Chơi thử thủ công    | Bảng kiểm từng hiệu ứng hù dọa; cảm nhận nhịp độ; độ khó tầng 1 và tầng 2                                                                                       |

## 21. Tình huống biên

- **Đóng tab giữa chừng**: lượt bị hủy sau thời hạn kết nối lại; không thưởng. Trong thời hạn thì vào lại ở checkpoint gần nhất.
- **Mất kết nối ngắn**: quái đóng băng trong lúc chờ (bản chơi đơn), tiếp tục khi kết nối lại.
- **Mất khóa chuột** (bấm `Esc`, chuyển cửa sổ): tự mở menu tạm dừng.
- **Chuyển sang tab khác**: coi như tạm dừng, tính vào giới hạn tạm dừng.
- **Hết pin và không còn pin dự phòng**: vẫn chơi được nhờ ánh sáng môi trường yếu và màn hình; hồi sinh trả lại mức pin tối thiểu.
- **Bị bắt khi đang đọc hoặc nhập mã**: đóng giao diện, chạy jumpscare bình thường.
- **Bị bắt ngay sau hồi sinh**: không xảy ra nhờ thời gian miễn nhiễm và việc đưa quái về nút xa.
- **Quái kẹt**: nếu không tiến được trong một khoảng thời gian, đưa về nút tuần tra gần nhất ngoài tầm nhìn người chơi.
- **Người chơi kẹt**: lệnh "thoát kẹt" trong menu đưa về checkpoint (tính như một lần bị bắt).
- **WebGL không khả dụng hoặc mất ngữ cảnh**: thông báo rõ ràng, nút thử lại, nút về thị trấn.
- **Server bảo trì khi đang chơi**: theo luồng thông báo bảo trì hiện có; lượt bị hủy.
- **Tài khoản bị khóa giữa lượt**: theo cơ chế đá khỏi phòng hiện có của `BaseRoom`.
- **Mời tổ đội, chat, thư trong lúc chơi**: thông báo gom lại, chỉ hiện ở menu tạm dừng để không phá không khí.
- **Người nhạy cảm ánh sáng**: tùy chọn giảm chớp nháy thay hiệu ứng chớp bằng mờ dần; mặc định bật theo `reducedMotion`.
- **Qua ngày mới giữa lượt**: thưởng tính theo ngày lúc bắt đầu lượt.

## 22. Rủi ro

| Rủi ro                                                          | Mức           | Giảm thiểu                                                                              |
| --------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------- |
| Mâu thuẫn với lộ trình Wave 2.4                                 | Cao           | Cần bạn quyết định trước khi bắt đầu                                                    |
| Nhiều test đang dựa vào `CompanyRoom`                           | Trung bình    | Dựng song song dưới cờ tính năng; chỉ gỡ ở giai đoạn 7                                  |
| Model không đồng bộ phong cách hoặc kích thước                  | Trung bình    | Quy chuẩn ở mục 17; cấu hình PS1 che được khác biệt; khối xám thay thế                  |
| Hiệu năng trên máy yếu                                          | Trung bình    | Hai cấu hình hậu kỳ; giảm độ phân giải tự động; giới hạn đèn động                       |
| Khóa chuột hoặc chính sách bảo mật trên bản production và Tauri | Chưa xác minh | Kiểm tra ngay ở giai đoạn 0                                                             |
| Kích thước gói tăng                                             | Thấp          | Tải lười, tách riêng, nén model và âm thanh                                             |
| Độ trễ mạng làm quái giật hoặc bị bắt "oan"                     | Trung bình    | Nội suy phía client; bán kính bắt có biên an toàn                                       |
| Nhìn xuyên tường bằng client sửa đổi                            | Thấp          | Chỉ gửi vị trí quái khi gần; thưởng có trần                                             |
| Kinh dị không hợp một phần người chơi game ấm cúng              | Trung bình    | Màn cảnh báo rõ ràng; hoàn toàn tự nguyện; nhiệm vụ ngày vẫn làm được ở 3 địa điểm khác |
| Âm thanh CC0 chất lượng không đều                               | Thấp          | Duyệt trước; chuẩn hóa âm lượng                                                         |

## 23. Chuẩn bị cho co-op

Những lựa chọn ngay từ bản đầu để sau này không phải viết lại:

- Trạng thái người chơi trong phòng lưu theo mã phiên, không giả định chỉ có một người.
- Quái chọn mục tiêu bằng một hàm riêng (hiện trả về người duy nhất).
- Chỗ trốn có trạng thái "đang có người".
- Hiệu ứng hình ảnh dùng seed chung.
- Checkpoint và tiến độ là của **phòng**, không phải của từng người.

Việc phải làm thêm khi mở co-op (không thuộc bản đầu): hiển thị avatar 3D của người khác, đồng bộ đèn pin của nhau, chế độ quan sát khi bị bắt, cứu đồng đội, cân bằng lại độ khó, chat nhanh, tích hợp tổ đội (`PartyPanel`), bỏ đóng băng quái khi tạm dừng.

## 24. Việc còn chờ chốt

1. **Bắt đầu ngay giai đoạn 0–5 bằng khối xám, hay chờ có model?** Khuyến nghị: bắt đầu ngay.
2. **Wave 2.4 của lộ trình** (văn phòng co-op có cấp bậc nghề nghiệp): hủy, hay dời sang địa điểm khác?
3. **Minigame Cứu Server**: xóa hẳn, hay biến thành một câu đố trong phòng server tầng 2 (tái dùng `COMPANY_INCIDENTS`)?
4. **Số Xu và Danh vọng** ở mục 16.1, và **vật phẩm độc** cụ thể là gì (danh hiệu, trang phục, hay cả hai)?
5. **Cốt truyện "Ca Đêm"** và thiết kế quái ở mục 4 và 8: duyệt hay đổi?
6. **Thứ Đứng Yên** ở tầng 2: có làm trong bản đầu không (phụ thuộc có model thứ hai)?
7. **Tên hiển thị trên thị trấn**: giữ "Công Ty VietProDev" để gây bất ngờ, hay ghi rõ là khu kinh dị?
8. **Cảnh báo nội dung**: có cần thêm xác nhận nào ngoài màn cảnh báo ở mục 13 không?

# Đo chuyển động LPC

Từ thư mục gốc có `output/lpc-full` (pack 58ce1aa4), chạy `pnpm lpc:audit`. Không cần máy chủ, tài khoản hoặc mở nhân vật trên trình duyệt. Khi cập nhật pack, tạo lại catalogue và kiểm một thư mục đóng gói **mới, trống**:

```text
node tools/lpc-catalog.mjs
node tools/lpc-web-catalog.mjs
pnpm exec prettier --write apps/web/public/lpc/catalog.json
pnpm lpc:audit
node tools/lpc-web-assets.mjs output/lpc-motion-pack
```

Đặt biến môi trường `LPC_ASSETS=output/lpc-motion-pack` và `LPC_AUDIT_DIR=output/lpc-motion-packed` rồi chạy lại `pnpm lpc:audit`. Thư mục đích chứa trực tiếp các thư mục như `body`, `weapon` và `tools`. Nếu để tệp từ lần đóng gói trước, lỗi quên copy có thể bị che.

## Đọc kết quả

- `output/lpc-motion/audit.json`: xem `issues` trước, rồi lọc `cases` theo ID, dáng, động tác. `col` bắt đầu từ 0. Mã thoát khác 0 nếu sai ảnh, mất lớp, thiếu ảnh ngoài ngoại lệ hoặc không có khung nào. `full-*.png` là dải khung minh họa từ renderer.
- Kiểm âm: `pnpm lpc:audit --inject-drift` phải thất bại đúng một khung Katana, male, right, slash_128, col 2. Dịch lớp trang bị 1 px chỉ trong bộ nhớ. Xem `output/lpc-motion-negative/audit.json` khi không đặt biến thư mục đích.
- `reused`: các chuỗi ảnh giống hệt **ngay trong pack** cho cùng dáng, động tác và biến thể mặc định. Không xóa tự động. Nếu hai món khác ảnh gốc lại dùng chung ảnh khi vẽ, so pixel với từng nguồn sẽ bắt được. Khi kiểm bản đóng gói, mọi tệp ảnh trong các thư mục trang bị liên quan còn được so byte với gốc.
- `notes`: rod, whip, club, wand, arrow và boomerang vẫn thiếu mẫu đi bộ gốc. Không cộng hình thay thế vào số khung khớp gốc. `carryFrames` kiểm riêng ảnh đeo hông lấy từ chính món đó (768 khung ở các block đứng, đi, chạy, ngồi). So có/không trang bị, kiểm chuyển động và trùng chuỗi. Xem `carry-male.png` và `carry-female.png`. Nếu pack bổ sung walk thật, ưu tiên mẫu mới và cập nhật danh sách ngoại lệ.
- `fishingFrames`: 88 khung (11 cột có hình × 4 hướng × 2 dáng). Đối chiếu chân với lớp sit dưới hai lớp cần gốc; kiểm điểm nối dây có pixel và động tác không đứng hình. Xem `fishing-male.png` và `fishing-female.png`, thứ tự hàng bắc, tây, nam, đông. Hai cột trống 0 và 1 không thuộc clip. Không dùng thời gian chờ tải ảnh làm thời lượng vung cần.
- Chạy `pnpm --filter @cozy/web exec vitest run src/game/weapon-swap-refresh.test.ts src/game/fishing-motion.test.ts` để kiểm chuyển pha khi atlas tải muộn, chờ, rỉa, cắn, giật, kéo, thu và thoát. Máy khách khác chỉ có các sự kiện mà máy chủ phát. Không suy diễn kết quả câu từ hình ảnh.

## Không vá bằng offset từng món

Đọc **mọi** `layer_N` theo `custom_animation`, thân và `zPos`. Không suy ra lớp thứ hai luôn nằm sau nhân vật. Ghép lớp cùng cột với thân; riêng slash_reverse chỉ đảo cột thân. Đồng bộ tám hàng kéo dài và chừa lề cả phía dưới. So trên khung chuẩn 192 × 208, không cắt mẫu chuẩn theo kích thước đang kiểm. Hãy sửa nguồn sai (danh mục, đóng gói, chọn động tác hoặc vẽ) trước khi xem xét thay đổi mẫu chuẩn.

Phạm vi: so thân không nhuộm cùng một món mặc định ở hai dáng, bốn hướng, các cột atlas được script liệt kê. Khi thiếu ảnh chạy, một số món dùng 8 bước đi đồng bộ ở tốc độ chạy (`run:walk`). Không chứng minh ảnh do họa sĩ vẽ là đúng, không kiểm mọi màu, mọi tổ hợp quần áo, thời điểm chuyển trạng thái, các động tác không có block như halfslash hay tốc độ phát trên thiết bị.

## Thứ người chơi nhìn thấy: `pnpm avatar:audit`

Bổ sung cho phép đo chuyển động ở trên, chạy trong vài giây, thoát khác 0 khi có lỗi:

- **cards**: mọi món đang bày trong tủ phải vẽ ra hình trên ô đồ, cho cả hai dáng.
- **facings**: món có lớp trước và lớp sau không được mượn ảnh `hurt` (chỉ có mặt trước) khi quay hướng khác.
- **heroes**: đầu và tóc Anime 3D có mặt ở mọi khung mà đầu LPC có mặt.

## Một nhân vật, một bộ vẽ

- Gương trong panel là `LiveAvatar` → `game/mirror.ts`, chạy đúng lớp `Avatar` ngoài phố. Không viết lại hàm vẽ chân dung riêng; `mirror.test.ts` chặn việc này.
- Hiệu ứng quanh người khai báo bằng tọa độ thân (`side`, `front`, `y`) trong `art/body-space.ts`. Không ghi tọa độ màn hình riêng cho từng hướng.
- Nhuộm màu ở `art/lpc-dye.ts`, dùng chung cho nhân vật và ô đồ.

## Nhân vật Anime 3D

`tools/lpc-hero/model.mjs` là mô hình 3D (SDF), `draw.mjs` chuyển thành pixel và vẽ mắt, `sheets.mjs` ghim vào từng khung theo vị trí đầu LPC. Sửa mô hình rồi chạy `pnpm lpc:hero`, sau đó `pnpm avatar:audit`. Xem nhanh: `pnpm exec tsx tools/lpc-hero/preview.mjs anh.png`. Ảnh sinh ra nằm ở `apps/web/public/lpc-hero` và phải commit cùng mã nguồn. Hộp sọ phải giữ kích thước đầu LPC để mũ, kính và tóc cũ còn vừa.

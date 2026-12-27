# Project Guidelines: Cozy Compute Social MMO

This project adheres to the `game-crafting` skill specifications and the Claude Opus 5.5 game design roadmap.

## Key Directives:

1. **Server-Authoritative Game State**: Never trust client claims for rewards, inventory, currency, or speed.
2. **Zero-Dead-Ends**: No mock placeholders or non-functional buttons.
3. **Accessibility**: Full keyboard support (`WASD`/Arrows, `E` interact, `Q` emote, `Enter` chat, `Esc` dismiss).
4. **Credential Security**: Master AI credentials live solely in server-side LiteLLM configuration. Virtual keys are sandboxed with model and balance caps.
5. **Quality Gate**: Code changes must pass `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, and `pnpm test`.
6. **Visual PDF Report on Delivery**: Sau khi người dùng đã thử và chốt một tính năng, nâng cấp hay sửa lỗi (không làm trước khi chốt), xuất báo cáo PDF tiếng Việt kèm ảnh chụp màn hình trực quan đã qua rà soát từng trang, lưu vào đúng thư mục phân hệ trong `reports/<01..09-phan-he>/YYYY-MM-DD_Bao_Cao_<Ten>.pdf` (theo quy ước tại `reports/README.md`) và cập nhật mục lục `reports/README.md`.
7. **Nhân vật**: Khi sửa nhân vật, quần áo hoặc động tác, dựng lại bằng công cụ trong [tools/anime3d](tools/anime3d/README.md), rồi xem tận mắt trong game ở cả bốn hướng, cả nam lẫn nữ. Không dùng ảnh đứng yên để kết luận chuyển động đã đúng.
8. **Chỉ một bộ đang chạy**: Trước khi mở máy chủ hay container, chạy `docker ps` và xem các cổng đang mở, rồi dùng lại cái đang có. Không tạo container mới cho dự án này: dùng `cozy-compute-postgres-1` và `cozy-compute-redis-1`; cần dữ liệu riêng thì tạo cơ sở dữ liệu riêng bên trong. Tắt bản cũ trước khi mở bản mới, tắt ngay thứ chỉ mở để kiểm tra. Nếu thấy buộc phải mở thêm, hoặc ngại ảnh hưởng dữ liệu, hỏi người dùng trước, không tự dựng bộ khác để né.
9. **Commit và push**: Chỉ làm khi người dùng đồng ý cho đúng phần việc đó. Lần cho phép trước không tính cho lần sau.

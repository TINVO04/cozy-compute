# Project Guidelines: Cozy Compute Social MMO

This project adheres to the `game-crafting` skill specifications and the Claude Opus 5.5 game design roadmap.

## Key Directives:

1. **Server-Authoritative Game State**: Never trust client claims for rewards, inventory, currency, or speed.
2. **Zero-Dead-Ends**: No mock placeholders or non-functional buttons.
3. **Accessibility**: Full keyboard support (`WASD`/Arrows, `E` interact, `Q` emote, `Enter` chat, `Esc` dismiss).
4. **Credential Security**: Master AI credentials live solely in server-side LiteLLM configuration. Virtual keys are sandboxed with model and balance caps.
5. **Quality Gate**: Code changes must pass `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, and `pnpm test`.
6. **Visual PDF Report on Delivery**: Sau khi hoàn thành bất kỳ tính năng, nâng cấp hay sửa lỗi nào, luôn xuất báo cáo PDF tiếng Việt kèm ảnh chụp màn hình trực quan đã qua rà soát từng trang, lưu vào đúng thư mục phân hệ trong `reports/<01..09-phan-he>/YYYY-MM-DD_Bao_Cao_<Ten>.pdf` (theo quy ước tại `reports/README.md`) và cập nhật mục lục `reports/README.md`.
7. **LPC**: Khi sửa nhân vật, đồ cầm, catalogue hoặc đóng gói ảnh, chạy thêm `pnpm avatar:audit` và `pnpm lpc:audit` theo [hướng dẫn đo khung](docs/lpc-motion.md). Không dùng ảnh đứng yên hoặc kết quả so với chính catalogue sinh ra để kết luận chuyển động đã đúng.

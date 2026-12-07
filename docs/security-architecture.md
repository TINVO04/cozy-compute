# Kiến Trúc Bảo Mật, Chống Spam & Chống DDoS — Cozy Compute Social MMO

Tài liệu này mô tả đầy đủ kiến trúc phòng thủ đa lớp (_Defense-in-Depth_) cho **Cozy Compute Social MMO** trên toàn bộ stack: **Cloudflare Edge & Tunnel → Caddy v2 Reverse Proxy → Fastify 5 HTTP API → Colyseus WebSocket Realtime → PostgreSQL 17 / Redis 7 / LiteLLM → React/Phaser 3 Web Client & Tauri 2 Desktop Client**.

---

## 1. Tổng Quan Phòng Thủ 5 Lớp

```mermaid
flowchart TB
  U["Người chơi (Web / Tauri 2 Desktop)"] --> CF["Lớp 1A: Cloudflare Edge (L3/L4 Scrubbing, WAF, Rate Limit, Transform Rules)"]
  CF --> TUN["Cloudflare Tunnel (cloudflared — outbound-only, không mở port router)"]
  TUN --> CADDY["Lớp 1B: Caddy v2 Reverse Proxy (Trusted Proxy Strict, Slowloris Timeouts, Body Caps, CSP/HSTS, /v1 Allowlist)"]
  CADDY --> WEB["Lớp 4: Web Static Container (CSP, Non-Root, No-SourceMaps)"]
  CADDY --> API["Lớp 2: Fastify 5 API (2-Phase Redis Rate Limit, Auth/OTP Lockout, Argon2id Semaphore, SSRF/Anti-Cheat, Admin Security Monitor)"]
  CADDY --> RT["Lớp 3: Colyseus Realtime WS (static onAuth, Origin/CSWSH Check, Conn/Room Caps, Token-Bucket + Strike/Mute/Kick, Room Anti-Cheat)"]
  CADDY --> LLM["LiteLLM Gateway (/v1 Player Endpoints Only, Key Redaction)"]
  API <--> REDIS[("Redis 7 (data_internal, maxmemory, command lockdown, sec:block/* & sec:channel:block)")]
  RT <--> REDIS
  API <--> PG[("PostgreSQL 17 (data_internal, advisory locks, security_events, audit logs)")]
```

---

## 2. Lớp 1 — Bảo Mật Edge, Hạ Tầng, Container & Cloudflare

### 2.1. Caddy v2 Reverse Proxy (`infra/caddy/Caddyfile`, `Windows.Caddyfile`, `Web.Caddyfile`)

- **Chống giả mạo IP (`X-Forwarded-For` Spoofing)**:
  - Cấu hình `servers { trusted_proxies static private_ranges; trusted_proxies_strict; client_ip_headers CF-Connecting-IP }` (Docker) và `trusted_proxies static 127.0.0.1/32 ::1/128` (Windows native).
  - Mọi `reverse_proxy` tới `api`, `realtime`, `litellm` đều ghi đè `X-Real-IP {client_ip}`, `X-Forwarded-For {client_ip}` và xóa header thô `-CF-Connecting-IP` để backend luôn nhận đúng 1 địa chỉ IP duy nhất không thể giả mạo.
- **Chống Slowloris & Payload Exhaustion**:
  - Global timeouts: `read_header 10s`, `read_body 20s`, `write 60s`, `idle 90s`, `max_header_size 16KB`.
  - Giới hạn thân request theo nhóm tuyến: `/api/*` & legacy API `64KB`, `/realtime/*` & `/matchmake/*` `16KB`, `/v1/*` `2MB`.
  - Chặn các HTTP method nguy hiểm (`TRACE`, `TRACK`, `CONNECT` → `405`).
- **Thu hẹp bề mặt tấn công (Attack Surface Reduction)**:
  - Trả `404` cho `/internal*`, `/api/internal*`, `/realtime/internal*`, `*/metrics`, `/colyseus*`.
  - Chỉ mở allowlist endpoint inference dành cho người chơi trên LiteLLM (`/v1/models*`, `/v1/chat/completions`, `/v1/completions`, `/v1/embeddings`, `/v1/responses`), chặn toàn bộ tuyến quản trị khác dưới `/v1/*`.
- **Security Headers & CSP chuẩn hóa**:
  - Xóa `-Server`, `-X-Powered-By`.
  - Gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, và `Strict-Transport-Security` (HSTS 1 năm khi HTTPS / `X-Forwarded-Proto: https`).
  - SPA CSP (tương thích 100% với `@fontsource` self-hosted, Phaser 3 Canvas/WebGL `data:`/`blob:`, zero external CDN):
    `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.
- **Tối ưu WebSocket qua Cloudflare**: `flush_interval -1`, `stream_close_delay 5s`, `keepalive 60s` (nhỏ hơn ngưỡng idle timeout 100s của Cloudflare).

### 2.2. Cách Ly Mạng, Container & Redis (`compose.yaml`, `compose.production.yaml`, `compose.tunnel.yaml`)

- **Phân đoạn 3 mạng Docker** trong `compose.production.yaml`:
  - `edge`: chỉ gồm `caddy`, `cloudflared`, `api` (SMTP), `litellm` (outbound AI providers).
  - `app_internal` (`internal: true`): giao tiếp nội bộ giữa `caddy`, `web`, `api`, `realtime`, `litellm` — `web` và `realtime` không có Internet egress.
  - `data_internal` (`internal: true`): cô lập `postgres` và `redis`, hoàn toàn không tiếp cận được từ `caddy`, `cloudflared` hay `web`.
- **Hardening Container**: `read_only: true` + `tmpfs: ['/tmp']`, `cap_drop: [ALL]`, `security_opt: ['no-new-privileges:true']`, `pids_limit`, `mem_limit`, chạy non-root `USER node` cho API và Realtime, bắt buộc secret production `${VAR:?...}` không dùng giá trị mặc định.
- **Dev Compose (`compose.yaml`)**: Ràng buộc mọi cổng dev về `127.0.0.1` (`55432`, `6379`, `4010`, `4000`) tránh lộ Redis/Postgres/LiteLLM ra mạng LAN/Wi-Fi công cộng.
- **Redis Hardening** (cả Docker & Windows supervisor): `--maxmemory 256mb`, `--maxmemory-policy volatile-lru`, `--maxclients 1000`, `--timeout 300`, vô hiệu hóa các lệnh nguy hiểm (`FLUSHALL`, `FLUSHDB`, `CONFIG`, `DEBUG`, `MODULE`), hỗ trợ tùy chọn `REDIS_PASSWORD` (`--requirepass`).
- **Windows Native Supervisor & Deploy (`infra/deploy/**`)**:
  - Xác thực `CONTROL_SECRET` bằng SHA-256 + `crypto.timingSafeEqual`, đặt timeout cho HTTP control server, che giấu thông báo lỗi nội bộ.
  - Bắt buộc độ dài ≥ 32 ký tự và không trùng lặp giữa các secret production trong `deploy.mjs` và `windows-common.mjs`.
- **LiteLLM (`infra/litellm/config.yaml`)**: Bật `redact_user_api_key_info: true`, `num_retries: 0`, `request_timeout: 90`, `allowed_fails: 3`, `cooldown_time: 30`.

### 2.3. Quy Tắc Cloudflare WAF, Rate Limiting & Transform Rules (Khuyến Nghị Production)

Cấu hình trong Cloudflare Dashboard cho hostname `play.devtizo.vip`:

1. **SSL/TLS & Network**:
   - Bật **Always Use HTTPS**, **Automatic HTTPS Rewrites**, **Minimum TLS Version: 1.2**, bật **WebSockets**, **HTTP/2 & HTTP/3**.
2. **Transform Rules → Modify Request Header** (Chống giả mạo chuỗi proxy ở biên Cloudflare):
   - Khi `http.host eq "play.devtizo.vip"`: đặt tĩnh `X-Forwarded-For` = `ip.src` (ghi đè bất kỳ header giả nào từ client).
3. **Cache Rules**:
   - Bypass Cache (`Cache eligibility: Bypass cache`) cho:
     `starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/realtime/") or starts_with(http.request.uri.path, "/v1/") or http.request.uri.path eq "/version.txt"`.
   - Không bật Managed Challenge trên đường dẫn `/api/*` hoặc `/realtime/*` của người chơi hợp lệ để tránh ngắt kết nối WebSocket / desktop client.
4. **WAF Rate Limiting Rules** (theo `CF-Connecting-IP`):
   - **Rule 1 — Auth & OTP Flood**: `http.request.uri.path in {"/api/auth/login" "/api/auth/register" "/api/auth/send-otp" "/api/auth/reverify"}` → tối đa `15 req / 1 min` → hành động `Block` (`60s` – `300s`).
   - **Rule 2 — WebSocket Matchmaking Flood**: `starts_with(http.request.uri.path, "/realtime/matchmake/")` → tối đa `30 req / 1 min` → hành động `Block` (`60s`).
   - **Rule 3 — AI Gateway Burst**: `starts_with(http.request.uri.path, "/v1/")` → tối đa `60 req / 1 min` → hành động `Block` (`60s`).
   - **Rule 4 — API Volumetric Flood**: `starts_with(http.request.uri.path, "/api/")` → tối đa `300 req / 1 min` → hành động `Block` (`60s`).
5. **WAF Custom Rules**:
   - Chặn trực tiếp các đường dẫn nội bộ nếu bị dò quét: `starts_with(http.request.uri.path, "/internal") or contains(http.request.uri.path, "/metrics") or http.request.method in {"TRACE" "TRACK"}` → `Block`.

---

## 3. Hợp Đồng Liên Tầng (Cross-Layer Security Contracts)

### 3.1. HTTP Rate-Limit Headers & Error Contract (`apps/api` ↔ `apps/web`)

- CORS `Access-Control-Expose-Headers`: `Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-Request-Id`.
- Phản hồi lỗi bảo mật chuẩn JSON:
  ```json
  {
    "error": {
      "code": "rate_limited | account_locked | ip_blocked | account_blocked | otp_locked",
      "message": "Thông báo rõ ràng cho người dùng",
      "retryAfterSec": 60,
      "details": { "retryAfterSec": 60, "bucket": "auth.login" }
    }
  }
  ```
- Mã trạng thái: `429` (`rate_limited`, `account_locked`), `403` (`ip_blocked`, `account_blocked`), `400` (`otp_locked`), luôn kèm header `Retry-After: <seconds>`.

### 3.2. WebSocket Close Codes & Sự Kiện Cooldown (`apps/realtime` ↔ `apps/web`)

- Mã đóng kết nối:
  - `4001`: Tài khoản đăng nhập từ tab/thiết bị khác (không tự kết nối lại).
  - `4003`: Tài khoản bị đình chỉ (không tự kết nối lại).
  - `4004`: Chưa xác minh email (không tự kết nối lại).
  - `4029`: `ws_flood` — vượt giới hạn gói tin / chống spam (client tạm dừng và hiển thị đếm ngược, không loop reconnect).
  - `4403`: `ip_blocked` / `account_blocked` — bị chặn bởi hệ thống bảo mật hoặc quản trị viên (không tự kết nối lại).
- Sự kiện server → client `security:cooldown`:
  `{ kind: "muted" | "rate_limited" | "ws_flood", retryAfterSec: number, bucket?: string, text: string }`.

### 3.3. Không Gian Khóa Redis & Kênh Pub/Sub (`apps/api` ↔ `apps/realtime`)

- `sec:block:ip:<ip>`, `sec:block:user:<userId>`, `sec:mute:user:<userId>` (JSON `{ id, targetType, target, reason, createdBy, createdAt, expiresAt }` kèm TTL).
- Chỉ mục tập hợp: `sec:block:index:ips`, `sec:block:index:users`, `sec:mute:index:users`, `sec:lockout:index`.
- Khóa chống brute-force & tích lũy vi phạm: `sec:lockout:email:<sha256>`, `sec:lockout:ip:<ip>`, `sec:strikes:ip:<ip>`, `sec:strikes:user:<userId>`, `sec:rl:<bucket>:<key>`.
- Telemetry thời gian thực: `sec:stats:min:<epochMin>` (HASH, TTL 48h), `sec:events:recent` (LIST tối đa 500 bản ghi).
- Kênh Pub/Sub `sec:channel:block`: `{ action: "block" | "unblock" | "mute" | "unmute", targetType: "ip" | "user" | "mute", target: string, reason?: string, expiresAt?: string }`.

### 3.4. Internal Ingestion & Admin Security Monitor API

- `POST /internal/security/events` (xác thực `x-internal-secret` bằng SHA-256 + `timingSafeEqual`): `apps/realtime` đẩy sự kiện flood/mute/anti-cheat về `apps/api`.
- Nhóm API quản trị (bắt buộc `requireAdmin`, ghi `admin_audit_log`):
  - `GET /admin/security/overview?window=15m|1h|24h`
  - `GET /admin/security/blocks?type=all|ip|user|lockout|mute&q=`
  - `GET /admin/security/events?category=&severity=&limit=100`
  - `POST /admin/security/blocks` (chặn IP / tài khoản / tắt chat, ngăn tự chặn mình hoặc admin khác)
  - `DELETE /admin/security/blocks/:targetType/:target` (gỡ khóa tức thì và phát Pub/Sub hủy chặn).

---

## 4. Lớp 5 — Bảo Mật Desktop Client Tauri 2 (`apps/desktop/src-tauri/**`)

- **Strict CSP (`tauri.conf.json`)**: Thay thế `"csp": null` bằng chính sách CSP nghiêm ngặt chặn inline script, `eval`, object/embed, framing; bật `freezePrototype: true` và `dangerousDisableAssetCspModification: false`; tách riêng `devCsp` cho Vite HMR.
- **Least-Privilege Capabilities (`capabilities/default.json`)**: Chỉ cấp `core:window:default`, `core:event:default`, và `opener:allow-open-url` giới hạn tuyệt đối tới `https://play.devtizo.vip/*` và `https://github.com/TINVO04/cozy-compute/*` (không cấp `opener:default` hay truy cập `file://` / filesystem).
- **WebView Navigation Guard (`src/lib.rs`)**: Khởi tạo cửa sổ `main` qua `WebviewWindowBuilder::from_config(...).on_navigation(...)`, chỉ cho phép điều hướng nội bộ (`tauri://localhost`, `http(s)://tauri.localhost`, `about:blank`, và `localhost` trong bản debug); chặn toàn bộ điều hướng top-level sang tên miền ngoài hoặc scheme `file:`, `javascript:`, `data:`.

---

## 5. Biến Môi Trường Bảo Mật Chuẩn

| Biến                                      | Mặc định Dev             | Production Khuyến Nghị                                 | Tác dụng                                              |
| ----------------------------------------- | ------------------------ | ------------------------------------------------------ | ----------------------------------------------------- |
| `TRUST_PROXY`                             | `loopback`               | `loopback,uniquelocal` (Docker) / `loopback` (Windows) | Chỉ tin cậy reverse proxy nội bộ                      |
| `TRUST_CLOUDFLARE_HEADERS`                | `false`                  | `false` (Caddy đã chuẩn hóa `X-Forwarded-For`)         | Chống client giả `CF-Connecting-IP`                   |
| `ALLOW_PRIVATE_UPSTREAM_URLS`             | `true`                   | `false`                                                | Chặn SSRF vào loopback/metadata trong `/admin/models` |
| `ALLOWED_ORIGINS`                         | `localhost:5173` + Tauri | `https://play.devtizo.vip` + Tauri origins             | Kiểm soát CORS & WS `Origin` (chống CSWSH)            |
| `AUTH_RATE_LIMIT_PER_MIN`                 | `10`                     | `10`                                                   | Giới hạn đăng nhập/đăng ký/OTP theo phút              |
| `MAX_WS_PER_IP` / `MAX_WS_PER_USER`       | `12` / `2`               | `12` / `2`                                             | Chống socket exhaustion & multi-box                   |
| `MAX_REALTIME_CCU` / `MAX_REALTIME_ROOMS` | `2000` / `500`           | `2000` / `500`                                         | Giới hạn tải toàn cụm realtime                        |
| `REDIS_PASSWORD`                          | _(trống)_                | Chuỗi hex ≥ 32 byte                                    | Bảo vệ Redis bằng `requirepass`                       |

---

## 6. Kiểm Soát Chuỗi Cung Ứng (Supply-Chain & CVE Overrides)

Root `package.json` áp dụng `pnpm.overrides` giới hạn cùng major semver để vá toàn bộ lỗ hổng có bản sửa tương thích (`ws >=8.23.0`, `zod >=4.6.6`, `nodemailer >=10.1.4`, `fastify >=5.12.6`, `fast-uri` v3/v4, `react-router >=7.18.5`, `vite >=7.3.7`, `cross-spawn >=7.1.1`, `source-map-js >=1.2.2`, `vitest`/`@vitest/mocker >=4.1.12`, `minimatch >=11.0.8`):

- **`pnpm audit --prod`**: giảm từ **20 lỗ hổng** (`0 critical, 7 high, 8 moderate, 5 low`) xuống **4 lỗ hổng** (`0 critical, 3 high, 1 moderate, 0 low`).
- **Toàn bộ workspace (`pnpm audit`)**: giảm từ **34 lỗ hổng** (`1 critical, 11 high, 15 moderate, 7 low`) xuống **5 lỗ hổng** (`0 critical, 3 high, 1 moderate, 1 low`).
- **Ghi chú ngoại lệ upstream có kiểm soát**: 4 cảnh báo còn lại trong production đều thuộc `nanoid@2.1.11` bị ràng buộc bởi `@colyseus/core@0.16.x` (dùng default export `import nanoid from "nanoid"`, không tương thích ngược với `nanoid@3.x` vốn chuyển sang named export). Tại runtime, `@colyseus/core` chỉ gọi `generateId(length = 9)` với hằng số dương cố định, không truyền đầu vào người dùng nên các lỗi vòng lặp âm/0 không thể bị khai thác.

---

## 7. Quy Trình Ứng Phó Sự Cố DDoS / Spam (Runbook)

1. **Phát hiện sớm**: Mở `/admin/security` (**Bảo mật & Chống DDoS**) kiểm tra trạng thái (`Bình thường` / `Cảnh báo` / `Đang chặn flood`), biểu đồ bucket bị chạm ngưỡng và danh sách Top IP/Tài khoản vi phạm.
2. **Khoanh vùng nhanh trong game**: Dùng nút **Chặn nhanh** ngay trên dòng sự kiện để khóa IP hoặc tài khoản vi phạm — lệnh tự động đẩy qua Redis `sec:channel:block` để ngắt mọi phiên HTTP + WebSocket trong dưới 1 giây.
3. **Leo thang lên biên Cloudflare (khi lưu lượng lớn hơn ngưỡng origin)**:
   - Bật Cloudflare **Under Attack Mode** chỉ trên đường dẫn web `/` (giữ nguyên rule bypass challenge cho WebSocket nếu muốn giữ người chơi đang online).
   - Hạ ngưỡng WAF Rate Limiting cho `/api/auth/*` và `/realtime/matchmake/*`, hoặc chặn theo ASN / IP Range tại Cloudflare WAF Custom Rules.
4. **Hậu kiểm**: Kiểm tra bảng `admin_audit_log` và `security_events`, xuất thống kê và gỡ khóa sau khi hết tấn công bằng nút **Gỡ khóa** trên `/admin/security`.

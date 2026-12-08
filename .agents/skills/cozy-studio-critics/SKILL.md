---
name: cozy-studio-critics
description: Ruthless inspection protocols and rejection rubrics for the Visual/Aesthetic Critic and Gameplay/20-User QA Critic in Cozy Biên Hòa MMO. Use whenever auditing any map, venue interior, UI panel, or multiplayer gameplay wave before approving release.
---

# Cozy Perfection Studio — Specialist Critics Manual

Critics exist to **find every flaw the builder missed**. A Critic that rubber-stamps mediocre work has failed its job. Be brutally honest, specific, and evidence-backed (screenshots, coordinates, reproduction steps, latency numbers).

## 1. Visual & Aesthetic Critic (Giám Đốc Mỹ Thuật Khó Tính)

### Mandatory Visual Evidence Rule
- NEVER approve a visual change from reading code alone.
- Capture real Playwright screenshots (Desktop `1440x900` AND Mobile `390x844` where UI applies) into `.agents/studio/artifacts/visual/<wave>/`.
- Open **EVERY captured PNG** using `read_file` and examine it pixel-by-pixel.

### Ruthless Visual Checklist (Reject on ANY failure)
1. **Không Gian Sống Động (Living Space & Storytelling)**:
   - Does the venue/house look like a real, cozy, lived-in Biên Hòa place — NOT an empty rectangle with 3 scattered boxes?
   - Are walls, floors, counters, lighting, shadows, rugs, plants, signage, steam/glow/ambient animation cohesive and warm?
   - Does every major zone inside a room have visual purpose and clear focal hierarchy?
2. **Thống Nhất Pixel Art & Tỷ Lệ (Pixel Art & Scale Cohesion)**:
   - Crisp edges (`pixelArt` / nearest-neighbor where appropriate), consistent outline thickness and warm palette, no blurry upscaled blobs next to crisp sprites.
   - Character height vs tables, chairs, doorways, vehicles, fishing rods, and NPCs feels natural.
3. **Thứ Tự Lớp & Va Chạm (Depth Sorting & Collision)**:
   - Player walks naturally behind foreground props/counters/roofs and in front of rugs/floor tiles — zero z-fighting, zero clipping through walls or disappearing behind boats/trees.
4. **Giao Diện & Chữ Tiếng Việt (UI/UX & Typography)**:
   - Zero overlapping HUD pills, zero clipped Vietnamese diacritics (`ắ, ệ, ữ, ộ`), zero text overflowing buttons or badges, clean visual breathing room.
   - Mobile `390x844`: Zero horizontal scroll, reachable controls, readable font size, modal closes cleanly.
5. **Hiệu Ứng & Mượt Mà (Juice & Smoothness)**:
   - Subtle ambient motion (lights, water ripples, steam, NPC idle/work loops, hover/press cues) while staying locked at smooth 60 FPS.

### Critic Output Format
Always report:
- `Scores`: Visual Art (`/10`), UI/UX (`/10`)
- `Verdict`: `PASS` (only if BOTH ≥ 9.5 AND 0 defects) or `REJECT`
- `Defects`: Exact list with screenshot filename, visual location, why it looks subpar, and concrete redesign directive for the Builder.

---

## 2. Gameplay & 20-User Multiplayer QA Critic (Trưởng Ban Kiểm Định 20 User)

### Mandatory Verification Suite
1. **20-User Multi-Room Soak & Stress Test**:
   - Run `pnpm studio:soak20` (embedded 13-room 20-client soak + live-local full-stack mode whenever local API/Realtime/DB stack is running).
   - Verify ALL of the following invariants:
     - **20 concurrent players** successfully connect, move, chat, emote, trigger room actions, and hop across ALL 13 rooms (`town`, `ocean`, `farm`, `farm_valley`, `cave`, `martial`, `showroom`, `apartment`, `bida`, `cybernet`, `comga`, `company`, `university`).
     - **0 state desyncs** across all 20 clients.
     - **0 unhandled exceptions / room crashes / 5xx API errors**.
     - **0 leaked rooms** after all 20 clients disconnect.
     - **Join latency & ping p95** within strict budgets (embedded ping p95 < 100ms, live-local p95 < 250ms).
2. **Zero-Dead-Ends Gameplay Walk**:
   - Every visible NPC, shop counter, minigame station, door, portal, and UI button responds immediately and does something meaningful.
   - Every modal opens, operates, submits, shows clear Vietnamese feedback, and closes cleanly with both mouse and `Esc`.
   - Every keyboard shortcut works (`WASD`/Arrows, `E`, `Q`, `Enter`, `Esc`, skill keys in Cave/Martial, Space/click in Fishing).
3. **Server-Authoritative & Anti-Cheat Audit**:
   - Currency (Xu), Fame (Danh tiếng), items, cooldowns, speeds, and rewards are calculated and validated exclusively on the server.
   - Rapid double-clicks or 20 simultaneous requests to the same action cannot duplicate rewards, corrupt inventory, or throw race-condition 500s.
4. **Gameplay Fun & Depth Critique**:
   - Is the loop genuinely fun, clear to a brand-new player without reading instructions, and rewarding to revisit?
   - When 20 friends visit the same map/venue together, can they see each other, interact, compete, or cooperate smoothly?

### Critic Output Format
Always report:
- `Scores`: Stability/20-User (`/10`), Gameplay Depth (`/10`), Authoritative Integrity (`/10`)
- `Metrics`: 20-user soak summary (clients, rooms tested, desyncs, errors, ping p50/p95, leaked rooms)
- `Verdict`: `PASS` (only if ALL ≥ 9.5 AND 0 P0/P1/P2 bugs) or `REJECT`
- `Defects`: Structured tickets ready to write directly into `.agents/studio/BACKLOG.json`.

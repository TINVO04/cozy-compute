# Cozy Farm 3.0 — Flower Valley, Automation, Tractor & Floating Market GDD

> **Version**: 3.0 (`farm` `64×44` Main Estate + Connected `farm_valley` `56×40` Sub-Map)
> **Workspace**: `d:\Game_Cua_Bao` — Cozy Compute Social MMO (Biên Hòa, Đồng Nai)
> **Sources of Truth**: `packages/game-data/src/map.ts`, `packages/game-data/src/farm.ts`, `packages/game-data/src/farm-v3.ts`

---

## 1. Summary & Player Fantasy

- **Elevator Pitch**: Expand the `64×44` Đồng Nai rural homestead via a seamless bidirectional East Gate Portal (`farm_valley_portal`) into a brand-new `56×40` sub-map — **Thung Lũng Hoa & Cảng Chợ Nổi Giao Thương (`farm_valley`)** — introducing 16 terraced highland flower/tea/coffee plots (`60..75`), a drivable Lv 1–3 Farm Tractor with atomic bulk row/bed sweeps, 4 hireable Farm Helpers + Smart AI Scarecrow with deterministic server catch-up, and rotating Floating Market Merchant Boats (_Ghe Chợ Nổi_) with `+35%..+65%` demand surges.
- **Player Fantasy**: Evolve from a hands-on Farm 2.0 artisan into a prosperous Đồng Nai estate manager — steering a classic red-to-gold tractor down terraced flower rows, coordinating helpful villagers and a solar AI scarecrow, and timing riverfront Floating Market boat arrivals to sell Jasmine Tea, Lavender Perfume, and Đồng Nai Phin Coffee at peak demand.
- **Mood**: Cozy, sunlit-to-lantern-lit HD-2D riverfront, tactile, social, zero-punishment, zero-dead-ends.

---

## 2. Connected Sub-Map Spatial Architecture

### 2.1 Main Farmstead (`farm`, `64×44` = `2048×1408px`) — 100% Preserved + East Portal

- All 16 Farm 2.0 zones, 60 main plots (`0..59`), 6 orchard slots, 4 beehives, 4 livestock pens, buildings, and West Town portal remain 100% intact.
- **17th Zone — `farm_valley_portal`**: `t(62, 15, 2, 3)` (`x: 1984..2048, y: 480..576`), extending the Grand East-West Boulevard `t(0, 15, 64, 4)` straight through the East perimeter wall (`rows 15..17`).
- **Zero-Overlap & Zero-Bounce**: Sits 3 rows south of `aquaculture_pond` (`y: 3..13`) and 1 row north of `orchard_grove` (`y: 19..34`). `FARM_VALLEY_PORTAL_EXIT = (63*32, 16.5*32)` and `FARM_VALLEY_RETURN_SPAWN = (59.5*32, 16.5*32)` (`80px` west of trigger).

### 2.2 New Sub-Map: `Thung Lũng Hoa & Cảng Chợ Nổi` (`farm_valley`, `56×40` = `1792×1280px`)

| Zone ID                   | Label                        | Tile Rect `(x, y, w, h)` | Footprint Blocker           | Purpose                                                                           |
| ------------------------- | ---------------------------- | ------------------------ | --------------------------- | --------------------------------------------------------------------------------- |
| `valley_return_portal`    | Cổng Về Nông Trại Chính      | `(0, 16, 2, 3)`          | Open W border `rows 16..18` | Bidirectional return portal (`VALLEY_SPAWN = 4.5, 17.5`, `RETURN_EXIT = 1, 17.5`) |
| `valley_tractor_depot`    | Nhà Xe Máy Cày & Nhiên Liệu  | `(5, 3, 8, 7)`           | `(5.5, 6.0, 7, 3.5)`        | Unlock/upgrade/refuel Tractor Lv 1–3; front concrete pad at `(9.0, 11.2)`         |
| `valley_helper_lodge`     | Nhà Nghỉ Nhân Công Nông Trại | `(16, 3, 8, 7)`          | `(16.5, 6.0, 7, 3.5)`       | Hire/renew/upgrade/assign 4 Farm Helpers & view automation work log               |
| `valley_scarecrow_hub`    | Trạm Bù Nhìn Trợ Lý AI       | `(27, 4, 6, 6)`          | `(28.5, 6.5, 3, 2.5)`       | Activate/upgrade Smart AI Scarecrow (`+5%/+10%/+15%` passive quality buff)        |
| `valley_flower_terrace`   | Đồi Hoa Thơm Biên Hòa        | `(5, 22, 8, 4)`          | Walkable (plots `60..67`)   | 8 terraced stone flower plots (`4×2`, `64×64px` pitch, Lv 3 unlock `2,500 Xu`)    |
| `valley_highland_terrace` | Đồi Trà & Cà Phê Cao Nguyên  | `(22, 22, 8, 4)`         | Walkable (plots `68..75`)   | 8 terraced highland plots (`4×2`, `64×64px` pitch, Lv 5 unlock `5,500 Xu`)        |
| `valley_pavilion`         | Đình Vọng Hoa                | `(13, 30, 9, 6)`         | 4 corner posts (`12×12px`)  | Walk-under floral pergola landmark overlooking the Valley & River                 |
| `valley_floating_market`  | Cảng Chợ Nổi Giao Thương     | `(35, 9, 5, 22)`         | River `t(40, 0, 16, 40)`    | Timber quay with 3 Merchant Boat Berths (`y = 11.5 / 19.5 / 27.5 * 32`)           |

- **Road & Tractor Flow**: 3-tile E-W Valley Avenue (`rows 16..18`), 5-tile North Operations Courtyard (`rows 11..15`), 3-tile Central N-S Promenade (`cols 16..18`), 3-tile north & south terrace tractor turnaround aprons (`rows 19..21`, `rows 26..28`), and 5-tile Timber Quay (`cols 35..39`).
- **BFS Guarantee**: All 8 zones, 16 valley plots (`60..75`), 3 building fronts, pavilion interior, 3 boat berths, and West Return Exit are proven 100% 8px-step BFS-reachable from `FARM_VALLEY_SPAWN` in `packages/game-data/src/farm-layout.test.ts`.

---

## 3. Core Gameplay Mechanics & State Machines

### 3.1 Valley Specialty Crops & Artisan Expansion

- **5 New `valleyOnly: true` Crops (`CROPS`: `9 → 14`)**:
  - `crop_jasmine` (Lv 3, `110 Xu` seed, `68 Xu` sell, `360s`, yield `2–4`, apiary synergy ✓)
  - `crop_lavender` (Lv 4, `150 Xu` seed, `92 Xu` sell, `480s`, yield `2–4`, apiary synergy ✓)
  - `crop_oolong_tea` (Lv 5, `190 Xu` seed, `96 Xu` sell, `540s`, yield `3–5`)
  - `crop_robusta_coffee` (Lv 5, `230 Xu` seed, `118 Xu` sell, `660s`, yield `3–5`)
  - `crop_velvet_rose` (Lv 6, `280 Xu` seed, `195 Xu` sell, `780s`, yield `2–4`, apiary synergy ✓)
- **4 New Valley Artisan Recipes (`ARTISAN_RECIPES`: `10 → 14`)**:
  - `recipe_jasmine_tea` (`jam_kettle`, Lv 3): `3× jasmine + 1× honey` → `2× artisan_jasmine_tea` @ `275 Xu` (`+75%`)
  - `recipe_lavender_perfume` (`craft_bench`, Lv 4): `3× lavender + 1× royal_honey` → `2× artisan_lavender_perfume` @ `435 Xu` (`+79%`)
  - `recipe_dong_nai_coffee` (`grain_mill`, Lv 5): `4× robusta_coffee + 1× milk` → `2× artisan_dong_nai_coffee` @ `650 Xu` (`+78%`)
  - `recipe_velvet_rose_elixir` (`jam_kettle`, Lv 6): `2× velvet_rose + 2× oolong_tea + 1× royal_honey` → `2× artisan_velvet_rose_elixir` @ `735 Xu` (`+86%`)

### 3.2 Drivable Farm Tractor & Bulk Row/Bed Sweep (`[T]` Board/Dismount)

```mermaid
stateDiagram-v2
  [*] --> LOCKED
  LOCKED --> PARKED_LV1: POST /tractor/unlock (Lv3, 4500 Xu)
  PARKED_LV1 --> DRIVING: WS tractor:toggle [T] (Owner, tier>=1)
  DRIVING --> SWEEP_EXEC: [Space/E] -> POST /tractor/sweep
  SWEEP_EXEC --> COOLDOWN: Atomic TX (fuel deducted, XP/yield granted)
  COOLDOWN --> DRIVING: Server now - last_sweep_at >= cooldownMs
  DRIVING --> PARKED_LV1: WS tractor:toggle [T] or Disconnect
```

| Tier | Name                      | Unlock/Upgrade Cost           | Lv  | Max Fuel | Speed     | Max Plots | Geometry Rule              | Fuel / Sweep | Cooldown  | Harvest Bonus                        |
| ---- | ------------------------- | ----------------------------- | --- | -------- | --------- | --------- | -------------------------- | ------------ | --------- | ------------------------------------ |
| Lv 1 | Máy Cày Đỏ Cổ Điển        | `4,500 Xu`                    | 3   | `100`    | `185px/s` | `4`       | Same Bed + Same Row        | `5`          | `2,500ms` | —                                    |
| Lv 2 | Máy Cày Xanh Đa Năng      | `12,000 Xu + 3× tractor_part` | 5   | `180`    | `210px/s` | `8`       | Same Bed (Full Valley Bed) | `6`          | `1,800ms` | `+5%` quality                        |
| Lv 3 | Máy Cày Hoàng Kim Tự Hành | `28,000 Xu + 6× tractor_part` | 7   | `300`    | `235px/s` | `12`      | Same Bed (Full 12-plot)    | `8`          | `1,200ms` | `+10%` quality & `+10%` double yield |

- **Fuel & Parts Loop**: `tractor_bio_fuel` (`+30` fuel: `95 Xu` Market / `120 Xu` Bác Sáu) + emergency coin refuel (`5 Xu/fuel`); `tractor_part` (`850 Xu` Market Lv 3+ / `1,200 Xu` Bác Sáu Lv 5+). No-op sweeps (`0` eligible plots) never burn fuel.

### 3.3 Farm Automation: 4 Hireable Helpers + Smart AI Scarecrow

- **Shift & Catch-Up Bounds**: `6h` shift (`24h` max stack), `MAX_CATCHUP_CYCLES_PER_HELPER = 24` per sync, bounded strictly by `min(now, contractExpiresAt)` and `energy`, advances `lastRunAt` across all elapsed cycles (zero replay), pauses cleanly on Silo full (`siloFullPaused: true`, zero item loss).
- **Specialists**:
  1. `helper_waterer` (**Bé Út Tưới Tiêu**, Lv 2, `600 Xu`): Auto-waters dry planted plots (`6/12/20` plots every `180/140/100s`).
  2. `helper_harvester` (**Anh Tư Thu Hoạch**, Lv 3, `950 Xu`): Auto-harvests mature plots to Silo (`4/8/16` plots every `240/180/120s`); Lv 3 supports optional `replantSeedId`.
  3. `helper_rancher` (**Chú Năm Chăn Nuôi**, Lv 3, `850 Xu`): Auto-collects ready livestock yields, feeds from Silo, pets off-cooldown (`4/8/12` animals every `300/240/180s`).
  4. `helper_botanist` (**Cô Bảy Vườn Quả & Ong**, Lv 4, `1,100 Xu`): Auto-harvests Orchard Trees & Beehives (with Royal Honey synergy) + waters valley flowers (`4/8/12` slots every `300/240/180s`).
  5. `ai_scarecrow` (**Bù Nhìn Trợ Lý AI**, Lv 4, `1,400 Xu + 1× ai_scarecrow_chip`, renew `800 Xu`): Auto-waters & auto-harvests (`6/12/18` plots every `240/180/120s`) + passive **`+5% / +10% / +15%` crop quality buff** while active!

### 3.4 Floating Market Merchant Boats (UTC+7 3-Hour Deterministic Rotation)

- **Schedule**: `8` daily slots (`00:00, 03:00, ..., 21:00` UTC+7), `slotKey = "${dayKey}:s${slotIndex}"`.
- **Fleet (3 of 4 boats docked per slot at Berths `0..2`)**:
  - `boat_huong_hoa` (**Ghe Hoa Thơm Cô Lan**): Flowers, teas & perfumes (`+40%..+65%` surge).
  - `boat_nong_san` (**Ghe Đặc Sản Bến Cát**): Highland tea/coffee, orchard & artisan (`+35%..+60%` surge).
  - `boat_co_khi` (**Ghe Cơ Khí & Trợ Lý**): Core crops/livestock/fish (`+35%..+55%` surge) + discounted `tractor_part`, `tractor_bio_fuel`, `helper_contract_voucher`, `ai_scarecrow_chip`.
  - `boat_hoang_gia` (**Thuyền Buôn Hoàng Gia**): Endgame artisan & rare produce (`+45%..+65%` surge) + rare supplies.
- **Anti-Arbitrage Invariant**: Strictly produce items (`isFarmProduceItem(id) === true`) appear in surge pools; buyable supplies sell at `50%` and are never eligible for surge selling.

---

## 4. Economy Balancing (Faucets vs. Sinks)

| Stage (Farm 3.0)             | Est. Faucet Increase | New Permanent & Consumable Sinks                                                                        | Target TTE   |
| ---------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- | ------------ |
| Early Valley (Lv 3–4)        | `+25%` via surge/hoa | Flower Terrace (`2,500`) + 6 plots (`24,000`), Tractor Lv 1 (`4,500`), Helpers hire (`600–1,400 / 6h`)  | 1.5–3 hours  |
| Mid-Late Valley (Lv 5–7)     | `+40%` via artisan   | Highland Terrace (`5,500`) + 6 plots (`40,000`), Tractor Lv 2 (`12k + 3 parts`), Helper Lv 2 (`~17.5k`) | 4–8 hours    |
| Endgame Automation (Lv 7–20) | `+55%` surge+quality | Tractor Lv 3 (`28k + 6 parts`), Helper Lv 3 upgrades (`~44k` + chips), continuous fuel & shift renewals | 12–25+ hours |

Total new permanent Farm 3.0 sinks exceed **`~175,000+ Xu`** plus ongoing fuel/helper shift consumables, safely absorbing the `+35%..+65%` Floating Market surge faucet without inflating Town luxury economies.

---

## 5. Server Authority, Security & Realtime Invariants

1. **Atomic Locks & Idempotency**: All `/api/farm/tractor/*`, `/api/farm/helpers/*`, and `/api/farm/market/*` mutations execute inside `pg_advisory_xact_lock('farm:' + ownerId)` with `Idempotency-Key` ledger enforcement and `Number.isSafeInteger()` checks.
2. **Per-User Rate Limits & Sanitization**: Dedicated post-auth rate buckets (`api.farm.tractor.sweep` `30/60s`, `api.farm.helpers.sync` `15/60s`, `api.economy` `60/60s`), Zod bounds, and `sanitizeUserText()`.
3. **Realtime `FarmValleyRoom` Security Parity**: Shares `BaseFarmRoom` (`static onAuth`, `authorizeJoin`, `onSecureMessage` token buckets, `kickedSessions`, live `sec:channel:block` and privacy-revocation eviction across BOTH `farm` and `farm_valley`), short-lived Redis anti-teleport portal tickets `farm:portal:${userId}` preserving tractor state, and server-clamped `TRACTOR_SPEED_PX[tier]`.

---

## 6. Acceptance Criteria

- [x] Main `64×44` farm (`17` zones including `farm_valley_portal`, `60` main plots) & `56×40` `farm_valley` (`8` zones, `16` valley plots `60..75`, `3` boat berths) have zero overlaps, zero portal bounce, and 100% 8px-step BFS reachability.
- [x] Exhaustive pure unit tests verify Tractor geometry (`76 × 3` combinations), Helper catch-up anti-exploit bounds, Floating Market UTC+7 deterministic rotation, anti-arbitrage invariants, and safe integer overflow bounds.
- [ ] Full Phase 2B implementation (`@farm3-server`, `@farm3-art`, `@farm3-ui`) + Phase 3 Gate A/B/C/D verification & Vietnamese PDF report (`reports/03-map-nong-trai/2026-12-07_Bao_Cao_Mo_Rong_Nong_Trai_V3.pdf`).

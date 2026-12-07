# Cozy Farm Redesign & Expansion — Game Design Document (GDD)

> **Version**: 2.0 (Expanded `64×44` Rural Estate)
> **Workspace**: `d:\Game_Cua_Bao` — Cozy Compute Social MMO (Biên Hòa, Đồng Nai)
> **Source of Truth**: `packages/game-data/src/map.ts` & `packages/game-data/src/farm.ts`

---

## 1. Summary & Player Fantasy

- **Elevator Pitch**: Transform the cramped `48×32` starter farm into a lush, living `64×44` (`2048×1408px`) Southern Vietnam rural homestead featuring multi-tier crop fields, a walk-in glass greenhouse, perennial fruit orchards, beehives, expanded livestock pastures, a lotus aquaculture pond & brook, an artisan processing windmill, an order board, and a shipping bin.
- **Player Fantasy**: Grow from a humble 4-plot rice & carrot farmer into a prosperous Biên Hòa master agricultural artisan—tending golden-hour crops, petting friendly livestock, brewing Tân Triều Pomelo Honey Tea and Golden Lotus Elixir, and collaborating with visiting friends.
- **Mood**: Cozy, sunlit, tactile, social, zero-punishment, zero-dead-ends.

---

## 2. Expanded Spatial Architecture (`64 × 44` Tiles @ `32px`)

### 2.1 Path Hierarchy & Sightlines

- **Grand East-West Boulevard (4 tiles / `128px`)**: Runs from the West Town Portal Welcome Arch (`rows 15..18`) straight past Homestead, Order Board, Shipping Bin, Tiệm Bác Sáu, Kho Silo, Artisan Mill, and across the **North Brook Bridge** (`cols 50..53`) into the Orchard Head.
- **Central North-South Avenue (4 tiles / `128px`)**: `cols 26..29`, separating the Livestock Quarter (West) from the Greenhouse & Crop Fields (East).
- **Secondary Spurs (3 tiles / `96px`)**: Livestock Spine (`cols 13..15`), Livestock Crossroad (`rows 28..31`), South Orchard Bridge (`rows 31..33`), and Orchard Promenade (`cols 53..55`).
- **Garden & Crop Trails (2 tiles / `64px`)**: Stepping-stone cross aisles separating the 4 outdoor crop beds (`cols 39..40`, `rows 32..33`) and Greenhouse promenade (`rows 24..25`).
- **Zero-Bounce Portal**: West Gate opens `rows 15..17` (`FARM_GATE_PORTAL = t(0, 15, 2, 3)`), `FARM_GATE_EXIT = (32, 528)`, and `FARM_SPAWN = (144, 528)` safely outside the portal trigger.

### 2.2 Sixteen Non-Overlapping Zones & Landmarks

| Zone ID           | Label                        | Tile Rect `(x, y, w, h)` | Gameplay Purpose                                                          |
| ----------------- | ---------------------------- | ------------------------ | ------------------------------------------------------------------------- |
| `farm_gate`       | Cổng Về Thị Trấn             | `(0, 15, 2, 3)`          | Walk-under bamboo/tile Welcome Arch back to Biên Hòa Town                 |
| `farm_homestead`  | Nhà Chính Nông Trại          | `(3, 3, 8, 7)`           | Farm Upgrades (Tools, Facilities, Zones) & Privacy/PIN Settings           |
| `farm_orders`     | Bảng Hợp Đồng Giao Hàng      | `(12, 11, 2, 3)`         | Daily Contracts & Tiered Multi-Item Farm Orders                           |
| `farm_shipping`   | Thùng Xuất Hàng Nhanh        | `(15, 11, 2, 3)`         | Batch sell produce with Quality & Farm Mastery sell bonus                 |
| `farm_shop`       | Tiệm Nông Nghiệp Bác Sáu     | `(18, 4, 7, 7)`          | Buy seeds, saplings, beehives, livestock, feeds, fertilizers, sprinklers  |
| `farm_warehouse`  | Nhà Kho Nông Sản Silo        | `(27, 3, 7, 8)`          | Tiered Silo Storage (100→1000) & Farm Almanac                             |
| `farm_artisan`    | Cối Xay Gió & Xưởng Chế Biến | `(36, 3, 7, 8)`          | 4 Artisan Stations & 10 Value-Added Recipes (+65% to +89%)                |
| `farm_pond`       | Ao Sen Thủy Sản & Guồng Nước | `(46, 3, 15, 10)`        | Aquaculture Pond, Walkable West Pier `(45, 7, 3, 3)` & Waterwheel Aerator |
| `farm_greenhouse` | Nhà Kính Bốn Mùa             | `(30, 19, 14, 5)`        | Walk-in Conservatory with 12 weather-proof, auto-moist plots (`48..59`)   |
| `farm_plots`      | Khu Ruộng Canh Tác Mở Rộng   | `(31, 26, 18, 14)`       | 48 outdoor plots (`0..47`) across 4 distinct `4×3` zone beds              |
| `farm_orchard`    | Vườn Cây Ăn Trái Đồng Nai    | `(54, 19, 8, 15)`        | 6 Perennial Fruit Tree slots (`0..5`) with trunk-only blockers            |
| `farm_apiary`     | Trại Nuôi Ong Mật Hoa        | `(54, 35, 8, 6)`         | 4 Langstroth Beehives (`0..3`) with flower pollination synergy            |
| `barn_poultry`    | Chuồng Gia Cầm               | `(3, 20, 10, 8)`         | Chickens & Ducks (Coop housing)                                           |
| `barn_goat`       | Chuồng Dê & Cừu              | `(16, 20, 9, 8)`         | Goats & Sheep (Barn housing)                                              |
| `barn_pig`        | Chuồng Heo Vườn              | `(3, 32, 10, 8)`         | Pigs & Truffle Wallow (Barn housing)                                      |
| `barn_cattle`     | Đồng Cỏ Bò Sữa               | `(16, 32, 9, 8)`         | Dairy Cows (Barn housing)                                                 |

### 2.3 Footprint-Only Collision & 2.5D Layering

- Building colliders cover only the lower foundation (`Y = 0.5–1.0 * Height`); roof eaves, tree crowns, pergola vines, Welcome Arch, and Greenhouse glass render as `depth >= 2200` overhangs so avatars walk naturally behind them.
- All 4 livestock pens use split back/front fences with centered 2-tile south gates (`64px` wide) and lower-half shelter colliders.
- All 60 plots, 6 orchard tree slots, 4 beehive slots, 4 pens, pier, and 6 buildings are proven 100% BFS-reachable from `FARM_SPAWN` via `stepMovement()` in `packages/game-data/src/farm-layout.test.ts`.

---

## 3. Deepened 3-Tier Gameplay Loops & State Machines

### 3.1 Moment-to-Moment Loop (Seconds)

- **Quick-Action Hotbar (`1–9`) + `[E]` Context Action**: Till (AoE `1/3/6/9` via Hoe tier), Plant, Water (AoE `1/3/6/9` via Watering Can tier), Fertilize (`bio` / `worm` / `golden`), Harvest (AoE via Scythe tier), Pet/Feed/Collect Livestock, Harvest Orchard/Beehives, Start/Collect Artisan Batches.
- **Cozy-Bonus Growth Model**:
  ```mermaid
  stateDiagram-v2
    [*] --> locked
    locked --> untilled: Unlock Plot (Coin)
    untilled --> tilled_dry: Till (+3 XP) or Auto-Till on Plant
    tilled_dry --> tilled_wet: Water / Rain / Sprinkler
    tilled_dry --> growing: Plant Seed (1.0x speed)
    tilled_wet --> growing: Plant Seed (1.5x speed + Quality Roll)
    growing --> mature: Server Timestamp >= readyAt
    mature --> tilled_dry: Harvest (+Crop +Quality +XP)
  ```
- Unwatered crops never wither and still grow at `1.0×`. Watered soil, live Biên Hòa rain (`drizzle|rain|heavy_rain|thunderstorm`), installed Sprinklers, or Greenhouse permanent irrigation grant **`1.5×` speed** and unlock **Silver (`1.35×`), Gold (`1.85×`), and Prismatic (`3.0×`)** crop qualities. Effective duration is strictly floored at `25%` of base duration to prevent instant-harvest exploits.

### 3.2 Session Loop (Minutes)

- **9 Crops** (5 legacy + 4 new): Carrot (`120s`), Rice (`180s`), Tomato (`240s`), Chili (`300s`), Corn (`360s`), Sunflower (`420s`, boosts Beehives `+25%`), Strawberry (`540s`), Watermelon (`600s`), Golden Lotus (`900s`, Greenhouse specialty).
- **Perennial Orchard & Apiary**: Plant Mango, Orange, Tân Triều Pomelo, or Ri6 Durian saplings once; harvest repeatedly every `10–18 min`. Place up to 4 Beehives (`10 min` cycle -> `yield_honey`, upgrading to `yield_royal_honey` at `1.25×` speed when `>= 2` blooming Sunflower/Golden Lotus plots are active).
- **Artisan Mill & Workshop**: Convert raw harvests, fruits, honey, fish, and dairy into 10 value-added goods (`+65%` to `+89%` profit) across 4 stations (`grain_mill`, `dairy_press`, `jam_kettle`, `craft_bench`).
- **Farm Order Board & Shipping Bin**: Deterministic 3 daily tiered orders per farm (`+30%` to `+40%` coin bonus + Farm XP + Fame + Reputation) alongside legacy `DAILY_MARKET_CONTRACTS` and instant batch Shipping Bin sales.

### 3.3 Metagame Progression (Days / Weeks)

- **Farm Mastery (Lv 1–20)**: `xpRequired(lv) = round(100 * lv^1.45)`. Every level grants `+2%` sell price bonus (max `+30%`), raises Silver/Gold/Prismatic quality odds, and unlocks sub-zones, crops, tools, and facilities.
- **5 Unlockable Farm Sub-Zones**: `field_meadow` (Lv 2, `800 Xu`), `orchard_grove` (Lv 3, `1,500 Xu`), `field_river` (Lv 4, `2,000 Xu`), `greenhouse` (Lv 5, `6,000 Xu`), `field_terrace` (Lv 6, `4,500 Xu`).

---

## 4. Economy Balancing (Faucets vs. Sinks)

| Progression Stage                                         | Est. Coin Faucet      | Primary Permanent Sinks                                                                                                                      | Target TTE   |
| --------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Starter (Lv 1–2, 4–12 plots)                              | `1,800–2,400 Xu/hr`   | Plots `4..11` (`3,000 Xu`), Meadow Zone (`800 Xu`), Lv 2 Tools (`2,300 Xu`), Coop Lv 2 (`1,200 Xu`)                                          | 30–60 min    |
| Midgame (Lv 3–5, 24–36 plots + Orchard + Mill)            | `6,000–9,000 Xu/hr`   | Orchard (`1,500`), River (`2,000`), Greenhouse (`6,000`), Barn Lv 2 (`2,500`), Artisan Lv 2–3 (`8,000`), Aerator (`1,500–4,500`), Sprinklers | 2–4 hours    |
| Endgame (Lv 6–20, 60 plots + Greenhouse Lv 2 + Mill Lv 4) | `18,000–25,000 Xu/hr` | Remaining plots (`~190k`), Silo Tiers 1–10 (`360k`), Lv 4 Tools (`17.5k`), Greenhouse Lv 2 (`15k`), Mill Lv 4 (`16k`) + Town Luxury Sinks    | 10–20+ hours |

---

## 5. Server Authority, Security & Anti-Cheat Invariants

1. **Zero-Trust Server Calculations**: All growth timestamps, quality rolls, yield amounts, artisan completion timers, order verification, XP awards, and coin payouts are computed exclusively on `@cozy/api` inside `pg_advisory_xact_lock('farm:' + ownerId)` transactions.
2. **Idempotency & Integer Safety**: Economic endpoints require/honor `Idempotency-Key` via `postLedger` / `gameplayAction`, cap shop purchase quantity to `1..500`, and verify `Number.isSafeInteger()`.
3. **Closed Exploits**:
   - `isFarmShopBuyableItem()` strictly blocks buying raw harvests, animal yields, orchard fruits, pond fish, or artisan goods in Bác Sáu Shop (closing Fame-buying exploits).
   - Guest co-op Fame (watering `+15`, petting `+10`) is strictly capped at `150 Fame / Vietnam UTC+7 day`.
   - `isPlotMoist()` rejects spoofed future timestamps (`elapsed >= 0`).
   - Realtime `FarmRoom` validates movement against expanded `64×44` `FARM_BLOCKERS`, keys permissions by `sessionId` (fixing reconnect wipe), rate-limits legacy WS hints, and broadcasts authoritative `farm:state_delta` via Redis `'farm:updated'`.

---

## 6. Acceptance Criteria & Edge Cases

- [x] `FARM_ZONES` (16) and `FARM_PLOT_CONFIGS` (60) have zero spatial overlap and 100% BFS reachability from `FARM_SPAWN`.
- [x] Zero spawn-portal bounce on both Town and Farm sides.
- [x] Every shop item in `BAC_SAU_SHOP_ITEMS` has real server gameplay functionality (Zero-Dead-Ends).
- [x] All legacy item IDs (`crop_*_harvest`, `yield_*`, `fish_pond_*`), plot indices (`0..35`), Resident Kitchen recipes, Resident Quests, and Daily Quest `dq_farm_care_2` stay 100% compatible.
- [ ] Full quality gate (`pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm map:validate`, live 1280×720 Playwright walkthrough) verified by `@verifier` in Phase 3.

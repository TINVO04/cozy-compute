#!/usr/bin/env python3
"""
Master 64x44 (2048x1408px) Tiled Map Builder & Server Map Synchronizer
for Cozy Bien Hoa Expanded Farm.

Reads tileset_gids.json and emits:
1. apps/web/public/farm/tiled/farm_map.json (Native Phaser 3 Tiled 1.10 JSON)
2. maps/farm-dong-nai.json (Synced 64x44 MapDefinition for pnpm map:validate & map:export-collision)
3. Optional 1:1 composite visual preview PNG for immediate artistic inspection.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from PIL import Image

from palette import Rng

TILE = 32
COLS = 64
ROWS = 44
MAP_W = COLS * TILE  # 2048
MAP_H = ROWS * TILE  # 1408

# Authoritative 64x44 POIs & beds mirrored 1:1 from packages/game-data/src/map.ts
POIS = {
    'homestead_house': (3, 3, 8, 7),
    'order_board': (12, 11, 2, 3),
    'shipping_bin': (15, 11, 2, 3),
    'shop_bac_sau': (18, 4, 7, 7),
    'silo_warehouse': (27, 3, 7, 8),
    'artisan_mill': (36, 3, 7, 8),
    'aquaculture_pond': (46, 3, 15, 10),
    'poultry_coop': (3, 20, 10, 8),
    'goat_pen': (16, 20, 9, 8),
    'pig_pen': (3, 32, 10, 8),
    'cattle_pasture': (16, 32, 9, 8),
    'greenhouse': (30, 19, 14, 5),
    'crops_field': (31, 26, 18, 14),
    'orchard_grove': (54, 19, 8, 15),
    'apiary_yard': (54, 35, 8, 6),
}

PLOT_BEDS = [
    ('field_starter', 0, 12, 4, 3, 31, 26, 0),
    ('field_meadow', 12, 12, 4, 3, 41, 26, 400),
    ('field_river', 24, 12, 4, 3, 31, 34, 1200),
    ('field_terrace', 36, 12, 4, 3, 41, 34, 2500),
    ('greenhouse', 48, 12, 6, 2, 31, 20, 5000),
]

ZONES_DEF = [
    ('farm_gate', 'Cổng Về Thị Trấn', 'Trở về thị trấn Biên Hòa', (0, 15, 2, 3)),
    ('farm_valley_portal', 'Cổng Thung Lũng Hoa', 'Đi sang Thung Lũng Hoa & Cảng Chợ Nổi', (62, 15, 2, 3)),
    ('farm_homestead', 'Nhà Chính Nông Trại', 'Nâng cấp & Cài đặt nông trại', POIS['homestead_house']),
    ('farm_orders', 'Bảng Hợp Đồng Giao Hàng', 'Xem & Giao đơn hàng nông trại', POIS['order_board']),
    ('farm_shipping', 'Thùng Xuất Hàng Nhanh', 'Bán sỉ nông sản thưởng cấp độ', POIS['shipping_bin']),
    ('farm_shop', 'Tiệm Nông Nghiệp Bác Sáu', 'Ghé tiệm hạt giống & vật tư', POIS['shop_bac_sau']),
    ('farm_warehouse', 'Nhà Kho Nông Sản Silo', 'Mở kho Silo & Sổ tay nông trại', POIS['silo_warehouse']),
    ('farm_artisan', 'Cối Xay Gió & Xưởng Chế Biến', 'Chế biến đặc sản thủ công', POIS['artisan_mill']),
    ('farm_pond', 'Ao Sen Thủy Sản & Guồng Nước', 'Chăm sóc & Thu hoạch ao cá', POIS['aquaculture_pond']),
    ('farm_greenhouse', 'Nhà Kính Bốn Mùa', 'Canh tác luống đất nhà kính', POIS['greenhouse']),
    ('farm_plots', 'Khu Ruộng Canh Tác Mở Rộng', 'Canh tác nông sản', POIS['crops_field']),
    ('farm_orchard', 'Vườn Cây Ăn Trái Đồng Nai', 'Trồng & Hái trái cây lâu năm', POIS['orchard_grove']),
    ('farm_apiary', 'Trại Nuôi Ong Mật Hoa', 'Thu hoạch mật ong rừng & hoa sen', POIS['apiary_yard']),
    ('barn_poultry', 'Chuồng Gia Cầm', 'Chăm sóc gà vịt', POIS['poultry_coop']),
    ('barn_cattle', 'Đồng Cỏ Bò Sữa', 'Chăm sóc bò sữa', POIS['cattle_pasture']),
    ('barn_pig', 'Chuồng Heo Vườn', 'Chăm sóc đàn heo', POIS['pig_pen']),
    ('barn_goat', 'Chuồng Dê & Cừu', 'Chăm sóc dê cừu', POIS['goat_pen']),
]


def load_gids() -> dict:
    p = Path(__file__).resolve().parent / 'tileset_gids.json'
    return json.loads(p.read_text(encoding='utf-8'))


def bitmask4(grid: list[list[bool]], c: int, r: int) -> int:
    m = 0
    if r > 0 and grid[r - 1][c]:
        m |= 1  # N
    if c < COLS - 1 and grid[r][c + 1]:
        m |= 2  # E
    if r < ROWS - 1 and grid[r + 1][c]:
        m |= 4  # S
    if c > 0 and grid[r][c - 1]:
        m |= 8  # W
    return m


def build_layers(meta: dict) -> dict[str, list[int]]:
    g = meta['gids']
    rng = Rng(20261205)

    ground = [0] * (COLS * ROWS)
    paths = [0] * (COLS * ROWS)
    deco = [0] * (COLS * ROWS)
    fences_back = [0] * (COLS * ROWS)
    fences_front = [0] * (COLS * ROWS)

    def idx(c: int, r: int) -> int:
        return r * COLS + c

    def set_t(layer: list[int], c: int, r: int, gid: int) -> None:
        if 0 <= c < COLS and 0 <= r < ROWS:
            layer[idx(c, r)] = gid

    # 1. Lush Varied Meadow Grass across entire 64x44 canvas
    for r in range(ROWS):
        for c in range(COLS):
            v = rng.next()
            if v < 0.42:
                gid = g['GRASS_1']
            elif v < 0.78:
                gid = g['GRASS_2']
            elif v < 0.88:
                gid = g['GRASS_TUFT']
            elif v < 0.94:
                gid = g['GRASS_CLOVER']
            elif v < 0.975:
                gid = g['GRASS_DAISY']
            else:
                gid = g['GRASS_WILDFLOWER']
            set_t(ground, c, r, gid)

    # 2. Specialized Sub-Zone Ground Biomes
    # 2a. Poultry & Pig pen interiors (warm packed earth + straw)
    for pen_key in ('poultry_coop', 'pig_pen'):
        px, py, pw, ph = POIS[pen_key]
        for r in range(py, py + ph):
            for c in range(px, px + pw):
                v = rng.next()
                set_t(ground, c, r, g['PEN_STRAW'] if v < 0.28 else (g['PEN_DIRT_1'] if v < 0.65 else g['PEN_DIRT_2']))

    # Pig mud wallow in center of pig pen (organic mud pool cols 7..8, row 36)
    set_t(ground, 7, 36, g['MUD_CENTER'])
    set_t(ground, 8, 36, g['MUD_CENTER'])
    set_t(ground, 6, 36, g['MUD_PUDDLE'])
    set_t(ground, 9, 36, g['MUD_PUDDLE'])

    # 2b. Cattle & Goat pastures (lush sunlit clover turf)
    for pen_key in ('cattle_pasture', 'goat_pen'):
        px, py, pw, ph = POIS[pen_key]
        for r in range(py, py + ph):
            for c in range(px, px + pw):
                v = rng.next()
                set_t(ground, c, r, g['PASTURE_CLOVER'] if v < 0.22 else (g['PASTURE_1'] if v < 0.6 else g['PASTURE_2']))

    # 2c. East Orchard Grove (rich shaded orchard grass)
    ox, oy, ow, oh = POIS['orchard_grove']
    for r in range(oy, oy + oh):
        for c in range(ox, ox + ow):
            set_t(ground, c, r, g['ORCHARD_GRASS'] if rng.next() < 0.7 else g['GRASS_CLOVER'])

    # 2d. Southeast Wildflower Apiary (extra meadow flowers for honeybees!)
    ax, ay, aw, ah = POIS['apiary_yard']
    for r in range(ay, ay + ah):
        for c in range(ax, ax + aw):
            v = rng.next()
            set_t(ground, c, r, g['GRASS_WILDFLOWER'] if v < 0.38 else (g['GRASS_DAISY'] if v < 0.72 else g['GRASS_CLOVER']))

    # 2e. Outdoor Crop Fields crushed-limestone kitchen garden surround (4 beds)
    for bed_id, _s, _cnt, _bc, _br, bx, by, _p in PLOT_BEDS:
        if bed_id == 'greenhouse':
            continue
        for r in range(by, by + 6):
            for c in range(bx, bx + 8):
                set_t(ground, c, r, g['GRAVEL_GARDEN'])

    # 2f. Walk-in Glass Greenhouse Conservatory Floor t(30, 19, 14, 5)
    gx, gy, gw, gh = POIS['greenhouse']
    for r in range(gy, gy + gh):
        for c in range(gx, gx + gw):
            set_t(ground, c, r, g['GREENHOUSE_FLOOR'])

    # 3. Lotus Aquaculture Pond t(47, 4, 13, 9) & Lotus Brook t(51, 13, 2, 29)
    water_mask = [[False] * COLS for _ in range(ROWS)]
    for r in range(4, 13):
        for c in range(47, 60):
            # Soft rounded organic pond corners
            if (r == 4 and c in (47, 59)) or (r == 12 and c in (47, 59)):
                continue
            water_mask[r][c] = True
    # Lotus Brook flowing south (cols 51..52, rows 12..42)
    for r in range(12, 43):
        water_mask[r][51] = True
        water_mask[r][52] = True

    for r in range(ROWS):
        for c in range(COLS):
            if not water_mask[r][c]:
                continue
            is_n = r == 0 or not water_mask[r - 1][c]
            is_s = r == ROWS - 1 or not water_mask[r + 1][c]
            is_w = c == 0 or not water_mask[r][c - 1]
            is_e = c == COLS - 1 or not water_mask[r][c + 1]

            if is_n and is_w:
                set_t(ground, c, r, g['BANK_NW'])
            elif is_n and is_e:
                set_t(ground, c, r, g['BANK_NE'])
            elif is_s and is_w:
                set_t(ground, c, r, g['BANK_SW'])
            elif is_s and is_e:
                set_t(ground, c, r, g['BANK_SE'])
            elif is_n:
                set_t(ground, c, r, g['BANK_N'])
            elif is_s:
                set_t(ground, c, r, g['BANK_S'])
            elif is_w:
                set_t(ground, c, r, g['BANK_W'])
            elif is_e:
                set_t(ground, c, r, g['BANK_E'])
            else:
                # Inner pond deep water vs edge shallow water
                near_shore = (
                    (r > 0 and not water_mask[r - 1][c])
                    or (r < ROWS - 1 and not water_mask[r + 1][c])
                    or (c > 0 and not water_mask[r][c - 1])
                    or (c < COLS - 1 and not water_mask[r][c + 1])
                )
                set_t(ground, c, r, g['WATER_SHALLOW_0'] if near_shore else g['WATER_DEEP_0'])

    # Soften brook entry where pond connects
    for c in (51, 52):
        set_t(ground, c, 12, g['WATER_SHALLOW_0'])
        set_t(ground, c, 13, g['WATER_SHALLOW_0'])

    # 4. Autotiled Road Network & Cobblestone Plazas (4-bit bitmask!)
    sand_mask = [[False] * COLS for _ in range(ROWS)]
    cobble_mask = [[False] * COLS for _ in range(ROWS)]

    def mark_rect(mask_grid: list[list[bool]], x: int, y: int, w: int, h: int) -> None:
        for r in range(max(0, y), min(ROWS, y + h)):
            for c in range(max(0, x), min(COLS, x + w)):
                if not water_mask[r][c]:
                    mask_grid[r][c] = True

    # Cobblestone Plazas (Homestead apron, Market/Silo/Artisan Promenade, Central Crossroads, Well Plaza, East Portal)
    mark_rect(cobble_mask, 0, 15, 6, 3)  # West Gate Entry Plaza
    mark_rect(cobble_mask, 60, 15, 4, 3)  # East Flower Valley Portal Plaza
    mark_rect(cobble_mask, 3, 10, 42, 4)  # Grand North Courtyard connecting Homestead -> Shop -> Silo -> Mill
    mark_rect(cobble_mask, 26, 14, 4, 6)  # Central Town-style Crossroads Square
    mark_rect(cobble_mask, 45, 19, 5, 5)  # Wishing Well & Pergola Courtyard

    # Warm Sandy Garden Lanes (4-tile Grand Boulevard, 3-tile Livestock/Orchard avenues, 2-tile walkways)
    mark_rect(sand_mask, 5, 15, 46, 3)  # Grand E-W Boulevard (cols 5..50, rows 15..17)
    mark_rect(sand_mask, 53, 15, 8, 3)  # Boulevard continuation east of North Bridge -> East Valley Portal!
    mark_rect(sand_mask, 26, 18, 4, 24)  # Central N-S Avenue
    mark_rect(sand_mask, 13, 18, 3, 24)  # West Livestock Spine
    mark_rect(sand_mask, 3, 28, 24, 3)  # Livestock Crossroad
    mark_rect(sand_mask, 3, 40, 27, 2)  # South Livestock Walkway
    mark_rect(sand_mask, 44, 7, 2, 9)  # West Pond Pier Approach
    mark_rect(sand_mask, 29, 24, 21, 2)  # Greenhouse & Crop Promenade
    mark_rect(sand_mask, 30, 40, 20, 2)  # South Crop Walkway
    mark_rect(sand_mask, 53, 18, 2, 23)  # East Orchard & Apiary Trail

    # Ensure cobble overrides sand where they overlap
    for r in range(ROWS):
        for c in range(COLS):
            if cobble_mask[r][c]:
                sand_mask[r][c] = False

    for r in range(ROWS):
        for c in range(COLS):
            if sand_mask[r][c]:
                # Treat adjacent cobble or bridge tiles as connected so curbs never slice across junctions!
                m = 0
                for bit, (dc, dr) in [(1, (0, -1)), (2, (1, 0)), (4, (0, 1)), (8, (-1, 0))]:
                    nc, nr = c + dc, r + dr
                    if 0 <= nc < COLS and 0 <= nr < ROWS and (sand_mask[nr][nc] or cobble_mask[nr][nc]):
                        m |= bit
                set_t(paths, c, r, g[f'PATH_{m}'])
            elif cobble_mask[r][c]:
                m = bitmask4(cobble_mask, c, r)
                set_t(paths, c, r, g[f'COBBLE_{m}'])

    # Stepping-stone garden aisles between the 4 outdoor crop beds!
    for r in range(26, 40):
        set_t(paths, 39, r, g['STEPPING_STONES'])
        set_t(paths, 40, r, g['STEPPING_STONES'])
    for c in range(30, 50):
        set_t(paths, c, 32, g['STEPPING_STONES'])
        set_t(paths, c, 33, g['STEPPING_STONES'])

    # 5. Wooden Plank Bridges & Fishing Pier (Over Water!)
    # North Boulevard Bridge: cols 50..53, rows 15..17 (spans Lotus Brook cols 51..52)
    for c in range(50, 54):
        set_t(paths, c, 15, g['BRIDGE_H_TOP'])
        set_t(paths, c, 16, g['BRIDGE_H_MID'])
        set_t(paths, c, 17, g['BRIDGE_H_BOT'])
    # South Orchard Bridge: cols 50..53, rows 31..33
    for c in range(50, 54):
        set_t(paths, c, 31, g['BRIDGE_H_TOP'])
        set_t(paths, c, 32, g['BRIDGE_H_MID'])
        set_t(paths, c, 33, g['BRIDGE_H_BOT'])
    # West Aquaculture Fishing Pier: cols 45..47, rows 7..9
    for r in range(7, 10):
        for c in range(45, 48):
            set_t(paths, c, r, g['PIER_DECK'])
    for c in range(46, 48):
        set_t(deco, c, 10, g['PIER_PILINGS'])

    # 6. Split 2.5D Livestock Pen Fences (Back/Sides on Fences_Back; South rail on Fences_Front!)
    for pen_key in ('poultry_coop', 'goat_pen', 'pig_pen', 'cattle_pasture'):
        px, py, pw, ph = POIS[pen_key]
        gate_left = px + pw // 2 - 1
        gate_right = px + pw // 2
        # Top rail & corners
        set_t(fences_back, px, py, g['FENCE_TL'])
        set_t(fences_back, px + pw - 1, py, g['FENCE_TR'])
        for c in range(px + 1, px + pw - 1):
            set_t(fences_back, c, py, g['FENCE_H'])
        # Left & right vertical rails
        for r in range(py + 1, py + ph - 1):
            set_t(fences_back, px, r, g['FENCE_VL'])
            set_t(fences_back, px + pw - 1, r, g['FENCE_VR'])
        # South front rail (Y-sorted on Fences_Front!) with 2-tile wide centered south gate!
        bot_r = py + ph - 1
        set_t(fences_front, px, bot_r, g['FENCE_BL'])
        set_t(fences_front, px + pw - 1, bot_r, g['FENCE_BR'])
        for c in range(px + 1, px + pw - 1):
            if c == gate_left - 1:
                set_t(fences_front, c, bot_r, g['FENCE_GATE_L'])
            elif c == gate_right + 1:
                set_t(fences_front, c, bot_r, g['FENCE_GATE_R'])
            elif c in (gate_left, gate_right):
                continue  # 2-tile open doorway!
            else:
                set_t(fences_front, c, bot_r, g['FENCE_FRONT_H'])

        # Interior pen functional ground props (water trough, hay rack, chicken nests)
        set_t(deco, px + pw - 3, py + 2, g['DECO_HAY_RACK'])
        set_t(deco, px + pw - 2, py + 4, g['DECO_WATER_TROUGH'])
        if pen_key == 'poultry_coop':
            set_t(deco, px + 6, py + 2, g['DECO_CHICKEN_NEST'])
            set_t(deco, px + 8, py + 2, g['DECO_CHICKEN_NEST'])

    # Bamboo decorative framing along northern & southern edges of East Orchard/Apiary
    for c in range(55, 62):
        set_t(fences_back, c, 18, g['BAMBOO_H'])
        set_t(fences_back, c, 41, g['BAMBOO_H'])
    set_t(fences_back, 55, 18, g['BAMBOO_POST'])
    set_t(fences_back, 61, 18, g['BAMBOO_POST'])

    # 7. Ground Deco — Environmental Storytelling & Cohesive Framing
    # 7a. Terracotta plaza inlays on Central Crossroads & Market Promenade
    for ic, ir in [(27, 15), (28, 15), (27, 17), (28, 17), (21, 12), (30, 12), (39, 12)]:
        set_t(deco, ic, ir, g['DECO_PLAZA_INLAY'])

    # 7b. Lush Flower Beds, Sunflower & Lavender Ribbons
    for c in range(4, 12):
        set_t(deco, c, 19, g['DECO_SUNFLOWERS'])
    for c in range(17, 24):
        set_t(deco, c, 19, g['DECO_LAVENDER'])
    for c in range(4, 12):
        set_t(deco, c, 31, g['DECO_LAVENDER'])
    for c in range(17, 24):
        set_t(deco, c, 31, g['DECO_SUNFLOWERS'])
    # Lavender & sunflower ribbons beside Apiary (bees love them!)
    for c in range(55, 62):
        set_t(deco, c, 34, g['DECO_SUNFLOWERS'] if c % 2 == 0 else g['DECO_LAVENDER'])
    for r in range(36, 41):
        set_t(deco, 54, r, g['DECO_LAVENDER'])
    # Marigold pots flanking entrances (including East Flower Valley Portal!)
    for mc, mr in [(5, 10), (8, 10), (19, 11), (23, 11), (28, 11), (32, 11), (46, 20), (48, 20), (60, 14), (60, 18)]:
        set_t(deco, mc, mr, g['DECO_FLOWER_POT'])
    # Welcome blossom petals framing East Valley Portal approach
    for pc, pr in [(58, 15), (59, 17), (61, 16)]:
        set_t(deco, pc, pr, g['DECO_PETALS'])
    # Flower planter boxes along boulevard edges
    for c in (19, 20, 22, 23, 28, 32, 37, 41):
        set_t(deco, c, 14, g['FLOWER_BED_H'])

    # 7c. Pond & Brook Floating Lotus Blooms, Lily Pads, Cattails & Mossy Rocks
    for lc, lr, kind in [
        (49, 6, 'DECO_LOTUS'),
        (52, 5, 'DECO_LILY_PAD'),
        (55, 6, 'DECO_LOTUS'),
        (57, 8, 'DECO_LILY_PAD'),
        (54, 10, 'DECO_LOTUS'),
        (50, 11, 'DECO_LILY_PAD'),
        (51, 21, 'DECO_LILY_PAD'),
        (52, 26, 'DECO_LOTUS'),
        (51, 37, 'DECO_LOTUS'),
    ]:
        set_t(deco, lc, lr, g[kind])

    for rc, rr in [(47, 5), (48, 12), (59, 6), (58, 11), (50, 20), (50, 29), (50, 36), (53, 24)]:
        set_t(deco, rc, rr, g['DECO_REEDS'])

    for rkc, rkr in [(47, 11), (59, 5), (56, 12), (50, 14)]:
        set_t(deco, rkc, rkr, g['DECO_MOSSY_ROCKS'])

    # 7d. Scattered Hay Wisps near Silo/Barn & Fallen Petals near Orchard/Blossom trees
    for hc, hr in [(26, 10), (34, 10), (25, 9), (16, 39)]:
        set_t(deco, hc, hr, g['DECO_HAY_WISPS'])
    for pc, pr in [(55, 22), (58, 25), (57, 29), (49, 21), (14, 6)]:
        set_t(deco, pc, pr, g['DECO_PETALS'])

    # 7e. Perimeter Lush Hedge Frame (row 0 & row 43, col 0 & col 63 except West & East Portals rows 15..17)
    for c in range(COLS):
        set_t(deco, c, 0, g['HEDGE_FLOWER'] if c % 5 == 0 else g['HEDGE'])
        set_t(deco, c, ROWS - 1, g['HEDGE_FLOWER'] if c % 6 == 0 else g['HEDGE'])
    for r in range(1, ROWS - 1):
        if r not in (15, 16, 17):
            set_t(deco, 0, r, g['HEDGE'])
            set_t(deco, COLS - 1, r, g['HEDGE'])

    return {
        'Ground_Base': ground,
        'Ground_Paths': paths,
        'Ground_Deco': deco,
        'Fences_Back': fences_back,
        'Fences_Front': fences_front,
    }


def write_tiled_json(repo_root: Path, meta: dict, layers: dict[str, list[int]]) -> None:
    out_tiled = repo_root / 'apps/web/public/farm/tiled/farm_map.json'
    out_tiled.parent.mkdir(parents=True, exist_ok=True)

    poi_objects = [
        {
            'id': 100 + i,
            'name': zid,
            'type': 'poi',
            'x': rx * TILE,
            'y': ry * TILE,
            'width': rw * TILE,
            'height': rh * TILE,
            'rotation': 0,
            'visible': True,
            'properties': [
                {'name': 'label', 'type': 'string', 'value': label},
                {'name': 'prompt', 'type': 'string', 'value': prompt},
            ],
        }
        for i, (zid, label, prompt, (rx, ry, rw, rh)) in enumerate(ZONES_DEF)
    ]

    tiled_map = {
        'compressionlevel': -1,
        'height': ROWS,
        'width': COLS,
        'infinite': False,
        'orientation': 'orthogonal',
        'renderorder': 'right-down',
        'tiledversion': '1.10.2',
        'tileheight': TILE,
        'tilewidth': TILE,
        'type': 'map',
        'version': '1.10',
        'nextlayerid': 8,
        'nextobjectid': 500,
        'tilesets': [
            {
                'columns': meta['columns'],
                'firstgid': 1,
                'image': '../tilesets/farm_master_tileset.png',
                'imageheight': meta['imageHeight'],
                'imagewidth': meta['imageWidth'],
                'margin': 0,
                'name': 'farm_master_tileset',
                'spacing': 0,
                'tilecount': meta['tileCount'],
                'tileheight': TILE,
                'tilewidth': TILE,
            }
        ],
        'layers': [
            {
                'id': 1,
                'name': 'Ground_Base',
                'type': 'tilelayer',
                'width': COLS,
                'height': ROWS,
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'data': layers['Ground_Base'],
            },
            {
                'id': 2,
                'name': 'Ground_Paths',
                'type': 'tilelayer',
                'width': COLS,
                'height': ROWS,
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'data': layers['Ground_Paths'],
            },
            {
                'id': 3,
                'name': 'Ground_Deco',
                'type': 'tilelayer',
                'width': COLS,
                'height': ROWS,
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'data': layers['Ground_Deco'],
            },
            {
                'id': 4,
                'name': 'Fences_Back',
                'type': 'tilelayer',
                'width': COLS,
                'height': ROWS,
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'data': layers['Fences_Back'],
            },
            {
                'id': 5,
                'name': 'Fences_Front',
                'type': 'tilelayer',
                'width': COLS,
                'height': ROWS,
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'data': layers['Fences_Front'],
            },
            {
                'id': 6,
                'name': 'POIs',
                'type': 'objectgroup',
                'draworder': 'topdown',
                'x': 0,
                'y': 0,
                'opacity': 1,
                'visible': True,
                'objects': poi_objects,
            },
        ],
    }

    out_tiled.write_text(json.dumps(tiled_map, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Wrote native Tiled 1.10 map ({COLS}x{ROWS} @ {TILE}px = {MAP_W}x{MAP_H}px) to {out_tiled}')


def write_server_map_definition(repo_root: Path, layers: dict[str, list[int]]) -> None:
    """Sync maps/farm-dong-nai.json with 64x44 dimensions, all 16 zones, and all 60 plots."""
    out_map = repo_root / 'maps/farm-dong-nai.json'

    farm_plots = []
    for bed_id, start_idx, count, bcols, _brows, ox, oy, base_price in PLOT_BEDS:
        for i in range(count):
            idx_num = start_idx + i
            c = ox + (i % bcols) * 2
            r = oy + (i // bcols) * 2
            farm_plots.append(
                {
                    'id': f'plot_{idx_num:02d}',
                    'tileX': c,
                    'tileY': r,
                    'tileWidth': 2,
                    'tileHeight': 2,
                    'soilType': 'greenhouse' if bed_id == 'greenhouse' else 'loam',
                    'purchasable': idx_num >= 4,
                    'price': 0 if idx_num < 4 else base_price + (i // 4) * 250,
                }
            )

    zones = [
        {
            'id': zid,
            'label': label,
            'prompt': prompt,
            'x': rx * TILE,
            'y': ry * TILE,
            'width': rw * TILE,
            'height': rh * TILE,
        }
        for zid, label, prompt, (rx, ry, rw, rh) in ZONES_DEF
    ]

    # Use registered assetIds from @cozy/game-assets defaultAssetRegistry so pnpm map:validate passes 100%!
    structures = [
        {'id': 'obj_farmhouse_main', 'assetId': 'building-farmhouse-rural', 'x': 7 * TILE, 'y': 10 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_shop_bac_sau', 'assetId': 'building-shop-bac-sau', 'x': 21.5 * TILE, 'y': 11 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_silo_grain', 'assetId': 'building-silo-grain', 'x': 30.5 * TILE, 'y': 11 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_chicken_coop', 'assetId': 'building-chicken-coop', 'x': 6 * TILE, 'y': 22 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_0', 'assetId': 'tree-mango-large', 'x': int(56.5 * TILE), 'y': int(21.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_1', 'assetId': 'tree-mango-large', 'x': int(60.0 * TILE), 'y': int(21.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_2', 'assetId': 'tree-mango-large', 'x': int(56.5 * TILE), 'y': int(26.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_3', 'assetId': 'tree-mango-large', 'x': int(60.0 * TILE), 'y': int(26.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_4', 'assetId': 'tree-mango-large', 'x': int(56.5 * TILE), 'y': int(31.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_orchard_mango_5', 'assetId': 'tree-mango-large', 'x': int(60.0 * TILE), 'y': int(31.5 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_bamboo_ne_1', 'assetId': 'tree-bamboo-cluster', 'x': 56 * TILE, 'y': 18 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_bamboo_ne_2', 'assetId': 'tree-bamboo-cluster', 'x': 60 * TILE, 'y': 18 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_banana_se_1', 'assetId': 'tree-banana-clump', 'x': 62 * TILE, 'y': 38 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_lamp_plaza_1', 'assetId': 'prop-lamp-post-rustic', 'x': 25 * TILE, 'y': 15 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_lamp_plaza_2', 'assetId': 'prop-lamp-post-rustic', 'x': 30 * TILE, 'y': 15 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_signpost_gate', 'assetId': 'prop-signpost-wooden', 'x': 3 * TILE, 'y': 15 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_cow_01', 'assetId': 'animal-cow-yellow', 'x': 20 * TILE, 'y': 36 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_chicken_01', 'assetId': 'animal-chicken-rooster', 'x': 8 * TILE, 'y': 25 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_pig_01', 'assetId': 'animal-pig-muddy', 'x': 8 * TILE, 'y': 36 * TILE, 'rotation': 0, 'scale': 1},
    ]

    map_def = {
        'id': 'farm-dong-nai-02',
        'version': 2,
        'tileSize': TILE,
        'width': COLS,
        'height': ROWS,
        'layers': [
            {'id': 'layer_ground', 'name': 'Ground', 'type': 'tilelayer', 'depth': -20, 'visible': True, 'data': layers['Ground_Base']},
            {'id': 'layer_roads', 'name': 'Roads', 'type': 'tilelayer', 'depth': -15, 'visible': True, 'data': layers['Ground_Paths']},
            {'id': 'layer_deco', 'name': 'Deco', 'type': 'tilelayer', 'depth': -10, 'visible': True, 'data': layers['Ground_Deco']},
            {
                'id': 'layer_fences',
                'name': 'Fences',
                'type': 'objectgroup',
                'depth': -8,
                'visible': True,
                'objects': [
                    {'id': f'fence_orchard_{i}', 'assetId': 'prop-fence-bamboo', 'x': (55 + i) * TILE, 'y': 18 * TILE}
                    for i in range(6)
                ],
            },
            {'id': 'layer_structures', 'name': 'Structures', 'type': 'objectgroup', 'depth': 0, 'visible': True, 'objects': structures},
            {'id': 'layer_overhang', 'name': 'Overhang', 'type': 'objectgroup', 'depth': 2200, 'visible': True, 'objects': []},
        ],
        'zones': zones,
        'farmPlots': farm_plots,
        'metadata': {
            'name': 'Nông Trại Mở Rộng Biên Hòa (64×44)',
            'region': 'Đồng Nai',
            'biome': 'tropical-farmland',
            'author': 'Cozy Farm Art Pipeline',
            'createdAt': '2026-12-05T00:00:00Z',
            'description': 'Bản đồ nông trại mở rộng 64×44 chuẩn 32px với 16 phân khu, 60 ô ruộng, nhà kính, xưởng chế biến, vườn cây ăn trái và trại ong.',
        },
    }
    out_map.write_text(json.dumps(map_def, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Synced {out_map} ({COLS}x{ROWS}, {len(zones)} zones, {len(farm_plots)} plots)')


def render_composite_preview(repo_root: Path, meta: dict, layers: dict[str, list[int]], preview_path: Path) -> None:
    """Renders a 1:1 visual composite of the entire 64x44 farm for immediate artistic QA."""
    tileset = Image.open(repo_root / 'apps/web/public/farm/tilesets/farm_master_tileset.png').convert('RGBA')
    b_dir = repo_root / 'apps/web/public/farm/buildings'
    f_dir = repo_root / 'apps/web/public/farm/foliage'
    s_dir = repo_root / 'apps/web/public/farm/sprites'
    tcols = meta['columns']

    canvas = Image.new('RGBA', (MAP_W, MAP_H), (131, 174, 104, 255))

    def draw_tilelayer(data: list[int]) -> None:
        for r in range(ROWS):
            for c in range(COLS):
                gid = data[r * COLS + c]
                if gid <= 0:
                    continue
                idx_0 = gid - 1
                sx = (idx_0 % tcols) * TILE
                sy = (idx_0 // tcols) * TILE
                tile_img = tileset.crop((sx, sy, sx + TILE, sy + TILE))
                canvas.alpha_composite(tile_img, (c * TILE, r * TILE))

    draw_tilelayer(layers['Ground_Base'])
    draw_tilelayer(layers['Ground_Paths'])
    draw_tilelayer(layers['Ground_Deco'])
    draw_tilelayer(layers['Fences_Back'])

    # Sample Plot Beds + Mature Crops so we see the living fields!
    plot_beds = Image.open(s_dir / 'plot_beds.png').convert('RGBA')
    crops = Image.open(s_dir / 'crops_atlas.png').convert('RGBA')
    for bed_id, start_idx, count, bcols, _brows, ox, oy, _p in PLOT_BEDS:
        for i in range(count):
            idx_num = start_idx + i
            px = ox * TILE + (i % bcols) * 64
            py = oy * TILE + (i // bcols) * 64
            if idx_num < 12:
                bed_frame = 5 if idx_num % 2 == 0 else 4
            elif bed_id == 'greenhouse':
                bed_frame = 7 if i < 6 else 6
            else:
                bed_frame = idx_num % 3
            bed_img = plot_beds.crop((bed_frame * 56, 0, (bed_frame + 1) * 56, 48))
            canvas.alpha_composite(bed_img, (px, py))
            if idx_num < 12 or (bed_id == 'greenhouse' and i < 6):
                crop_row = idx_num % 9
                stage_col = 4 if idx_num in (0, 8, 48) else (3 if idx_num % 3 == 0 else (2 if idx_num % 3 == 1 else 1))
                crop_img = crops.crop((stage_col * 56, crop_row * 60, (stage_col + 1) * 56, (crop_row + 1) * 60))
                canvas.alpha_composite(crop_img, (px, py - 12))

    # Helper to paste bottom-centered sprites
    def paste_bc(path: Path, cx: float, bottom_y: float, crop_box=None) -> None:
        im = Image.open(path).convert('RGBA')
        if crop_box:
            im = im.crop(crop_box)
        canvas.alpha_composite(im, (int(round(cx - im.width / 2)), int(round(bottom_y - im.height))))

    # Structures & Shelters (Y-sorted order roughly top->bottom)
    paste_bc(b_dir / 'farmhouse_base.png', 7 * TILE, 10 * TILE)
    paste_bc(b_dir / 'farmhouse_overhang.png', 7 * TILE, 10 * TILE)
    paste_bc(b_dir / 'shop_bac_sau_base.png', 21.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'shop_bac_sau_overhang.png', 21.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'silo_barn_base.png', 30.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'silo_barn_overhang.png', 30.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'artisan_mill_base.png', 39.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'artisan_mill_overhang.png', 39.5 * TILE, 11 * TILE)
    paste_bc(b_dir / 'windmill_sails.png', 37.65 * TILE, 7.1 * TILE)
    paste_bc(b_dir / 'duck_house.png', 57 * TILE, 6.2 * TILE)
    paste_bc(b_dir / 'waterwheel_aerator.png', 52 * TILE, 9.5 * TILE, (0, 0, 64, 64))
    paste_bc(b_dir / 'order_board.png', 13 * TILE, 13 * TILE)
    paste_bc(b_dir / 'shipping_bin.png', 16 * TILE, 13 * TILE, (80, 0, 160, 72))
    paste_bc(b_dir / 'flower_cart.png', 13 * TILE, 8.5 * TILE)
    paste_bc(b_dir / 'tractor.png', 26 * TILE, 5.5 * TILE)
    paste_bc(b_dir / 'gate_arch_base.png', 1.5 * TILE, 18.2 * TILE)
    paste_bc(b_dir / 'valley_gate_arch_base.png', 61.4 * TILE, 18.2 * TILE)
    paste_bc(b_dir / 'wishing_well.png', 46.5 * TILE, 22.3 * TILE)
    paste_bc(b_dir / 'garden_bench.png', 48 * TILE, 24.1 * TILE)
    paste_bc(b_dir / 'pergola_base.png', 47.2 * TILE, 23.0 * TILE)
    paste_bc(b_dir / 'greenhouse_base.png', 37 * TILE, 24 * TILE)

    # Livestock Shelters (Y-sorted inside pens!)
    paste_bc(b_dir / 'chicken_coop.png', 5.6 * TILE, 22.5 * TILE)
    paste_bc(b_dir / 'goat_shelter.png', 18.2 * TILE, 22.5 * TILE)
    paste_bc(b_dir / 'pig_shelter.png', 5.6 * TILE, 34.5 * TILE)
    paste_bc(b_dir / 'cattle_barn.png', 18.5 * TILE, 34.6 * TILE)

    # Orchard Fruit Trees (6 slots showing all 4 species!)
    orch = Image.open(f_dir / 'orchard_trees.png').convert('RGBA')
    orchard_slots = [(56.5, 21.5), (60.0, 21.5), (56.5, 26.5), (60.0, 26.5), (56.5, 31.5), (60.0, 31.5)]
    for i, (sx, sy) in enumerate(orchard_slots):
        sp_row = i % 4
        st_col = 3 if i < 4 else 2
        tree_im = orch.crop((st_col * 96, sp_row * 112, (st_col + 1) * 96, (sp_row + 1) * 112))
        canvas.alpha_composite(tree_im, (int(sx * TILE - 48), int(sy * TILE - 108)))

    # 4 Beehives
    hive = Image.open(b_dir / 'beehive.png').convert('RGBA')
    for i, (bx, by) in enumerate([(56.0, 36.5), (60.0, 36.5), (56.0, 39.5), (60.0, 39.5)]):
        fr = 2 if i < 2 else (1 if i == 2 else 0)
        him = hive.crop((fr * 48, 0, (fr + 1) * 48, 56))
        canvas.alpha_composite(him, (int(bx * TILE - 24), int(by * TILE - 50)))

    # Scarecrow & Lanterns
    paste_bc(b_dir / 'scarecrow.png', 40 * TILE, 25.5 * TILE)
    for lx, ly in [(11.3, 10.5), (25.2, 11.2), (34.8, 11.2), (44.3, 14.5), (49.8, 14.5), (49.8, 30.8)]:
        paste_bc(b_dir / 'farm_lantern_post.png', lx * TILE, ly * TILE)

    # Front pen fences
    draw_tilelayer(layers['Fences_Front'])

    # Woodland Perimeter Trees (varied species: Oak, Blossom, Coconut Palm, Bamboo, Banana!)
    trees = [
        (2, 2), (6, 1.8), (11.5, 2), (15, 2), (20, 2), (25.5, 2), (30, 1.8), (35, 2), (40, 1.8), (44.5, 2),
        (50, 1.8), (55, 1.8), (60, 2), (62, 3),
        (1.6, 4), (1.6, 8), (1.6, 12), (1.6, 20), (1.6, 25), (1.6, 30), (1.6, 35), (1.6, 40),
        (62.2, 7), (62.2, 12), (61.8, 13.8), (62.2, 18.7), (62.2, 24), (62.2, 30), (62.2, 38), (62.2, 42),
        (4, 42.3), (9, 42.3), (14, 42.3), (19, 42.3), (24, 42.3), (31, 42.3), (36, 42.3), (41, 42.3),
        (46, 42.3), (55, 42.3), (59, 42.3),
        (14.5, 5), (44.5, 12.5), (49.5, 20.5), (49.5, 28), (49.5, 37.5),
    ]
    tree_files = ['oak_tree.png', 'oak_tree.png', 'blossom_tree.png', 'coconut_palm.png', 'bamboo_cluster.png', 'banana_clump.png']
    for i, (tx, ty) in enumerate(sorted(trees, key=lambda t: t[1])):
        tf = tree_files[i % len(tree_files)]
        paste_bc(f_dir / tf, tx * TILE, ty * TILE)

    # Overhangs (Greenhouse translucent glass roof, Pergola top, Welcome Arch roof!)
    paste_bc(b_dir / 'greenhouse_overhang.png', 37 * TILE, 24 * TILE)
    paste_bc(b_dir / 'pergola_overhang.png', 47.2 * TILE, 23.0 * TILE)
    paste_bc(b_dir / 'gate_arch_overhang.png', 1.5 * TILE, 18.2 * TILE)
    paste_bc(b_dir / 'valley_gate_arch_overhang.png', 61.4 * TILE, 18.2 * TILE)

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(preview_path, 'PNG')
    print(f'Rendered 1:1 full-map composite preview ({MAP_W}x{MAP_H}) to {preview_path}')


def run(preview_out: str | None = None) -> None:
    repo_root = Path(__file__).resolve().parents[2]
    meta = load_gids()
    layers = build_layers(meta)
    write_tiled_json(repo_root, meta, layers)
    write_server_map_definition(repo_root, layers)
    if preview_out:
        render_composite_preview(repo_root, meta, layers, Path(preview_out))


if __name__ == '__main__':
    preview = sys.argv[1] if len(sys.argv) > 1 else None
    run(preview)

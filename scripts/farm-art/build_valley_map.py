#!/usr/bin/env python3
"""
Farm 3.0 Sub-Map Builder: Thung Lũng Hoa & Cảng Chợ Nổi Giao Thương (56x40 @ 32px = 1792x1280px).

Reads tileset_gids.json (16x8 = 128 tiles) and emits:
1. apps/web/public/farm/tiled/farm_valley_map.json (Native Phaser 3 Tiled 1.10 JSON)
2. maps/farm-valley.json (Synced 56x40 MapDefinition for pnpm map:validate & map:export-collision)
3. Optional 1:1 visual composite preview PNG for immediate artistic inspection.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from PIL import Image

from palette import Rng

TILE = 32
COLS = 56
ROWS = 40
MAP_W = COLS * TILE  # 1792
MAP_H = ROWS * TILE  # 1280

# Authoritative 56x40 POIs & terraces mirrored 1:1 from packages/game-data/src/map.ts
VALLEY_POIS = {
    'return_portal': (0, 16, 2, 3),
    'tractor_depot': (5, 3, 8, 7),
    'helper_lodge': (16, 3, 8, 7),
    'scarecrow_hub': (27, 4, 6, 6),
    'flower_terrace': (5, 22, 8, 4),
    'highland_terrace': (22, 22, 8, 4),
    'pavilion': (13, 30, 9, 6),
    'floating_market': (35, 9, 5, 22),
}

VALLEY_PLOT_BEDS = [
    ('valley_flower_terrace', 60, 8, 4, 2, 5, 22, 3000),
    ('valley_highland_terrace', 68, 8, 4, 2, 22, 22, 5000),
]

VALLEY_ZONES_DEF = [
    ('valley_return_portal', 'Cổng Về Nông Trại Chính', 'Quay lại Nông Trại Chính', VALLEY_POIS['return_portal']),
    ('valley_tractor_depot', 'Nhà Xe Máy Cày & Nhiên Liệu', 'Mở Trạm Máy Cày & Nạp Nhiên Liệu [T]', VALLEY_POIS['tractor_depot']),
    ('valley_helper_lodge', 'Nhà Nghỉ Nhân Công Nông Trại', 'Thuê & Quản lý Trợ Lý Nông Trại', VALLEY_POIS['helper_lodge']),
    ('valley_scarecrow_hub', 'Trạm Bù Nhìn Trợ Lý AI', 'Điều khiển Bù Nhìn Trợ Lý AI', VALLEY_POIS['scarecrow_hub']),
    ('valley_flower_terrace', 'Đồi Hoa Thơm Biên Hòa', 'Canh tác hoa đặc sản Thung Lũng', VALLEY_POIS['flower_terrace']),
    ('valley_highland_terrace', 'Đồi Trà & Cà Phê Cao Nguyên', 'Canh tác Trà Oolong & Cà Phê Đồng Nai', VALLEY_POIS['highland_terrace']),
    ('valley_pavilion', 'Đình Vọng Hoa', 'Thư giãn ngắm cảnh Thung Lũng Hoa', VALLEY_POIS['pavilion']),
    ('valley_floating_market', 'Cảng Chợ Nổi Giao Thương', 'Giao thương cùng Ghe Chợ Nổi', VALLEY_POIS['floating_market']),
]

VALLEY_TREES = [
    (2.5, 1.8), (14.5, 2.0), (25.5, 2.0), (34.5, 2.0), (38.2, 2.2),
    (1.8, 5.0), (1.8, 10.0), (1.8, 13.5), (1.8, 21.5), (1.8, 27.5), (1.8, 33.5),
    (4.0, 37.8), (9.5, 37.8), (24.5, 37.8), (30.5, 37.8), (36.5, 37.8),
    (3.2, 23.8), (31.8, 23.8), (10.5, 33.0), (25.5, 33.0),
]


def load_gids() -> dict:
    p = Path(__file__).resolve().parent / 'tileset_gids.json'
    return json.loads(p.read_text(encoding='utf-8'))


def bitmask4(grid: list[list[bool]], c: int, r: int) -> int:
    m = 0
    if r > 0 and grid[r - 1][c]:
        m |= 1
    if c < COLS - 1 and grid[r][c + 1]:
        m |= 2
    if r < ROWS - 1 and grid[r + 1][c]:
        m |= 4
    if c > 0 and grid[r][c - 1]:
        m |= 8
    return m


def build_layers(meta: dict) -> dict[str, list[int]]:
    g = meta['gids']
    rng = Rng(20261207)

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

    # 1. Lush Flower Valley Meadow Grass across cols 0..39
    for r in range(ROWS):
        for c in range(COLS):
            v = rng.next()
            if v < 0.34:
                gid = g['GRASS_1']
            elif v < 0.62:
                gid = g['GRASS_2']
            elif v < 0.74:
                gid = g['VALLEY_GRASS_PETAL']
            elif v < 0.84:
                gid = g['GRASS_WILDFLOWER']
            elif v < 0.92:
                gid = g['VALLEY_JASMINE_PATCH']
            elif v < 0.96:
                gid = g['VALLEY_ROSE_PATCH']
            else:
                gid = g['GRASS_DAISY']
            set_t(ground, c, r, gid)

    # 2. Flower Valley Terraces crushed limestone surround + terraced stone retaining borders
    for bed_id, _s, _cnt, _bc, _br, bx, by, _p in VALLEY_PLOT_BEDS:
        for r in range(by, by + 4):
            for c in range(bx, bx + 8):
                set_t(ground, c, r, g['GRAVEL_GARDEN'])
        # Carved limestone retaining walls north & south of each terrace
        for c in range(bx, bx + 8):
            set_t(deco, c, by - 1, g['TERRACE_WALL_N'])
            set_t(deco, c, by + 4, g['TERRACE_WALL_S'])
        # Decorative limestone terrace corner capstones
        for cc, cr in [(bx - 1, by - 1), (bx + 8, by - 1), (bx - 1, by + 4), (bx + 8, by + 4)]:
            set_t(deco, cc, cr, g['TERRACE_CORNER'])
        # Scented flower borders flanking west/east of each terrace
        flower_gid = g['DECO_LAVENDER'] if bed_id == 'valley_flower_terrace' else g['DECO_SUNFLOWERS']
        for r in range(by, by + 4):
            set_t(deco, bx - 1, r, flower_gid)
            set_t(deco, bx + 8, r, flower_gid)

    # 3. Đồng Nai River Channel (cols 40..55, rows 0..39)
    water_mask = [[False] * COLS for _ in range(ROWS)]
    for r in range(ROWS):
        for c in range(40, COLS):
            water_mask[r][c] = True

    for r in range(ROWS):
        for c in range(40, COLS):
            if c == 40:
                set_t(ground, c, r, g['BANK_W'])
            elif c in (41, 42):
                set_t(ground, c, r, g['WATER_SHALLOW_0'])
            else:
                set_t(ground, c, r, g['WATER_DEEP_0'])

    # 4. Autotiled Road Network, Cobblestone Courtyards & Concrete Tractor Pad
    sand_mask = [[False] * COLS for _ in range(ROWS)]
    cobble_mask = [[False] * COLS for _ in range(ROWS)]

    def mark_rect(mask_grid: list[list[bool]], x: int, y: int, w: int, h: int) -> None:
        for r in range(max(0, y), min(ROWS, y + h)):
            for c in range(max(0, x), min(COLS, x + w)):
                if not water_mask[r][c]:
                    mask_grid[r][c] = True

    # Cobblestone Plazas (Return Portal entry, Operations Courtyard, Scarecrow Apron, Pavilion Patio)
    mark_rect(cobble_mask, 0, 16, 6, 3)     # West Return Portal Plaza
    mark_rect(cobble_mask, 4, 11, 31, 4)    # North Operations Courtyard (Depot, Lodge, AI Scarecrow)
    mark_rect(cobble_mask, 16, 15, 3, 5)    # Central Valley Crossroads Square
    mark_rect(cobble_mask, 13, 30, 9, 6)    # Đình Vọng Hoa Pavilion Courtyard

    # Warm Sandy Tractor-Friendly Lanes
    mark_rect(sand_mask, 5, 16, 30, 3)      # Grand E-W Valley Avenue (Return Portal -> Wharf Arch)
    mark_rect(sand_mask, 16, 19, 3, 12)     # Central N-S Floral Promenade
    mark_rect(sand_mask, 4, 19, 31, 2)      # North Terrace Tractor Turnaround Apron
    mark_rect(sand_mask, 4, 27, 31, 2)      # South Terrace Tractor Turnaround Apron
    mark_rect(sand_mask, 4, 21, 1, 7)       # West Perimeter Service Trail
    mark_rect(sand_mask, 32, 21, 3, 7)      # East Terrace Connector to Wharf

    for r in range(ROWS):
        for c in range(COLS):
            if cobble_mask[r][c]:
                sand_mask[r][c] = False

    for r in range(ROWS):
        for c in range(COLS):
            if sand_mask[r][c]:
                m = 0
                for bit, (dc, dr) in [(1, (0, -1)), (2, (1, 0)), (4, (0, 1)), (8, (-1, 0))]:
                    nc, nr = c + dc, r + dr
                    if 0 <= nc < COLS and 0 <= nr < ROWS and (sand_mask[nr][nc] or cobble_mask[nr][nc]):
                        m |= bit
                set_t(paths, c, r, g[f'PATH_{m}'])
            elif cobble_mask[r][c]:
                m = bitmask4(cobble_mask, c, r)
                set_t(paths, c, r, g[f'COBBLE_{m}'])

    # Tractor Concrete Parking Pad outside NHÀ XE MÁY CÀY (cols 7..10, rows 10..12)
    for r in range(10, 13):
        for c in range(7, 11):
            set_t(paths, c, r, g['CONCRETE_PAD'])
    # Subtle dusty tractor tire tracks leading from Depot pad onto Grand Avenue!
    for r in range(13, 16):
        set_t(deco, 9, r, g['TIRE_TRACK_V'])
    for c in range(10, 16):
        set_t(deco, c, 17, g['TIRE_TRACK_H'])

    # Terrace stone stairs on Central Promenade leading to Đình Vọng Hoa
    for c in (17,):
        set_t(paths, c, 29, g['TERRACE_STEP_V'])

    # 5. Cảng Chợ Nổi Timber Quay Boardwalk (cols 35..39, rows 5..35) + 3 Jutting Boat Jetties!
    for r in range(5, 36):
        for c in range(35, 39):
            set_t(paths, c, r, g['PIER_DECK'])
        set_t(paths, 39, r, g['WHARF_EDGE_E'])
        set_t(ground, 39, r, g['WATER_SHALLOW_0'])

    # 3 Boat Berth Jetties extending cleanly to water edge (cols 39..40 at rows 10..13, 18..21, 26..29)
    for berth_r0 in (10, 18, 26):
        for r in range(berth_r0, berth_r0 + 4):
            set_t(paths, 39, r, g['PIER_DECK'])
        # Mooring bollards & pilings framing each boat berth
        set_t(deco, 39, berth_r0, g['WHARF_BOLLARD'])
        set_t(deco, 39, berth_r0 + 3, g['WHARF_BOLLARD'])
        set_t(deco, 40, berth_r0, g['MOORING_POST'])
        set_t(deco, 40, berth_r0 + 3, g['MOORING_POST'])
    # Pier pilings along southern wharf end
    for c in range(35, 40):
        set_t(deco, c, 36, g['PIER_PILINGS'])

    # Bamboo decorative railings along scenic wharf north & south overlooks
    for c in range(35, 39):
        set_t(fences_back, c, 5, g['BAMBOO_H'])
        set_t(fences_front, c, 35, g['BAMBOO_H'])
    set_t(fences_back, 35, 5, g['BAMBOO_POST'])
    set_t(fences_back, 38, 5, g['BAMBOO_POST'])

    # 6. Ground Deco — Environmental Storytelling, Flower Baskets, River Lotus & Water Hyacinths
    # Terracotta plaza inlays on Valley Crossroads & Operations Promenade
    for ic, ir in [(17, 16), (17, 18), (19, 12), (29, 12), (36, 17)]:
        set_t(deco, ic, ir, g['DECO_PLAZA_INLAY'])

    # Flower baskets & marigold pots along Wharf & Valley entrances
    for fc, fr in [(36, 10), (36, 14), (36, 22), (36, 25), (36, 30), (14, 10), (24, 10), (15, 30), (20, 30)]:
        set_t(deco, fc, fr, g['FLOWER_BASKET_DECO'])
    for mc, mr in [(4, 15), (4, 19), (15, 11), (24, 11), (34, 15), (34, 19)]:
        set_t(deco, mc, mr, g['DECO_FLOWER_POT'])

    # River blooming lotus, water hyacinths (lục bình), cattails & floating hoa đăng lanterns!
    for lc, lr, kind in [
        (41, 4, 'DECO_REEDS'),
        (42, 6, 'DECO_LOTUS'),
        (46, 5, 'WATER_HYACINTH'),
        (50, 7, 'DECO_LILY_PAD'),
        (49, 14, 'DECO_LOTUS'),
        (52, 16, 'WATER_HYACINTH'),
        (47, 23, 'DECO_LOTUS'),
        (51, 25, 'WATER_HYACINTH'),
        (48, 33, 'DECO_LOTUS'),
        (42, 34, 'DECO_REEDS'),
        (44, 36, 'WATER_HYACINTH'),
        (53, 32, 'DECO_LILY_PAD'),
        # Floating river lotus lanterns (Hoa Đăng) glowing near the Floating Market!
        (41, 9, 'RIVER_LANTERN_FLOAT'),
        (41, 15, 'RIVER_LANTERN_FLOAT'),
        (41, 23, 'RIVER_LANTERN_FLOAT'),
        (41, 31, 'RIVER_LANTERN_FLOAT'),
        (47, 11, 'RIVER_LANTERN_FLOAT'),
        (47, 19, 'RIVER_LANTERN_FLOAT'),
        (47, 27, 'RIVER_LANTERN_FLOAT'),
    ]:
        set_t(deco, lc, lr, g[kind])

    # Flower planter boxes & petals framing Grand Valley Avenue & Operations Courtyard!
    for c in (6, 7, 12, 13, 21, 22, 27, 28, 32, 33):
        set_t(deco, c, 15, g['FLOWER_BED_H'])
    # Fallen blossom petals near Đình Vọng Hoa & Flower Terraces
    for pc, pr in [(11, 29), (14, 29), (20, 29), (23, 29), (12, 34), (22, 34), (7, 20), (26, 20), (9, 17), (25, 17)]:
        set_t(deco, pc, pr, g['DECO_PETALS'])

    # 7. Lush Floral Perimeter Hedge Frame (col 0 except West Return Portal rows 16..18, north/south cols 0..39)
    for c in range(40):
        set_t(deco, c, 0, g['HEDGE_FLOWER'] if c % 3 == 0 else g['HEDGE'])
        set_t(deco, c, ROWS - 1, g['HEDGE_FLOWER'] if c % 4 == 0 else g['HEDGE'])
    for r in range(1, ROWS - 1):
        if r not in (16, 17, 18):
            set_t(deco, 0, r, g['HEDGE_FLOWER'] if r % 4 == 0 else g['HEDGE'])

    return {
        'Ground_Base': ground,
        'Ground_Paths': paths,
        'Ground_Deco': deco,
        'Fences_Back': fences_back,
        'Fences_Front': fences_front,
    }


def write_tiled_json(repo_root: Path, meta: dict, layers: dict[str, list[int]]) -> None:
    out_tiled = repo_root / 'apps/web/public/farm/tiled/farm_valley_map.json'
    out_tiled.parent.mkdir(parents=True, exist_ok=True)

    poi_objects = [
        {
            'id': 200 + i,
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
        for i, (zid, label, prompt, (rx, ry, rw, rh)) in enumerate(VALLEY_ZONES_DEF)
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
        'nextobjectid': 600,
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
            {'id': 1, 'name': 'Ground_Base', 'type': 'tilelayer', 'width': COLS, 'height': ROWS, 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'data': layers['Ground_Base']},
            {'id': 2, 'name': 'Ground_Paths', 'type': 'tilelayer', 'width': COLS, 'height': ROWS, 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'data': layers['Ground_Paths']},
            {'id': 3, 'name': 'Ground_Deco', 'type': 'tilelayer', 'width': COLS, 'height': ROWS, 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'data': layers['Ground_Deco']},
            {'id': 4, 'name': 'Fences_Back', 'type': 'tilelayer', 'width': COLS, 'height': ROWS, 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'data': layers['Fences_Back']},
            {'id': 5, 'name': 'Fences_Front', 'type': 'tilelayer', 'width': COLS, 'height': ROWS, 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'data': layers['Fences_Front']},
            {'id': 6, 'name': 'POIs', 'type': 'objectgroup', 'draworder': 'topdown', 'x': 0, 'y': 0, 'opacity': 1, 'visible': True, 'objects': poi_objects},
        ],
    }

    out_tiled.write_text(json.dumps(tiled_map, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Wrote native Tiled 1.10 Valley map ({COLS}x{ROWS} @ {TILE}px = {MAP_W}x{MAP_H}px) to {out_tiled}')


def write_server_map_definition(repo_root: Path, layers: dict[str, list[int]]) -> None:
    """Sync maps/farm-valley.json with 56x40 dimensions, all 8 zones, and 16 valley plots (60..75)."""
    out_map = repo_root / 'maps/farm-valley.json'

    farm_plots = []
    for _bed_id, start_idx, count, bcols, _brows, ox, oy, base_price in VALLEY_PLOT_BEDS:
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
                    'soilType': 'loam',
                    'purchasable': i >= 2,
                    'price': 0 if i < 2 else (base_price if i < 4 else int(base_price * 1.5)),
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
        for zid, label, prompt, (rx, ry, rw, rh) in VALLEY_ZONES_DEF
    ]

    # Use registered assetIds from @cozy/game-assets defaultAssetRegistry so pnpm map:validate passes 100%!
    structures = [
        {'id': 'obj_valley_tractor_depot', 'assetId': 'building-silo-grain', 'x': 9 * TILE, 'y': 10 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_helper_lodge', 'assetId': 'building-farmhouse-rural', 'x': 20 * TILE, 'y': 10 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_scarecrow_hub', 'assetId': 'prop-signpost-wooden', 'x': 30 * TILE, 'y': 9 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_wharf_lamp_0', 'assetId': 'prop-lamp-post-rustic', 'x': 36 * TILE, 'y': 11 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_wharf_lamp_1', 'assetId': 'prop-lamp-post-rustic', 'x': 36 * TILE, 'y': 19 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_wharf_lamp_2', 'assetId': 'prop-lamp-post-rustic', 'x': 36 * TILE, 'y': 27 * TILE, 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_tree_0', 'assetId': 'tree-mango-large', 'x': int(14.5 * TILE), 'y': int(2 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_tree_1', 'assetId': 'tree-bamboo-cluster', 'x': int(25.5 * TILE), 'y': int(2 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_tree_2', 'assetId': 'tree-banana-clump', 'x': int(34.5 * TILE), 'y': int(2 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_tree_3', 'assetId': 'tree-mango-large', 'x': int(10.5 * TILE), 'y': int(33 * TILE), 'rotation': 0, 'scale': 1},
        {'id': 'obj_valley_tree_4', 'assetId': 'tree-mango-large', 'x': int(25.5 * TILE), 'y': int(33 * TILE), 'rotation': 0, 'scale': 1},
    ]

    map_def = {
        'id': 'farm-valley-01',
        'version': 1,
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
                    {'id': f'valley_wharf_rail_{i}', 'assetId': 'prop-fence-bamboo', 'x': (35 + i) * TILE, 'y': 5 * TILE}
                    for i in range(4)
                ],
            },
            {'id': 'layer_structures', 'name': 'Structures', 'type': 'objectgroup', 'depth': 0, 'visible': True, 'objects': structures},
            {'id': 'layer_overhang', 'name': 'Overhang', 'type': 'objectgroup', 'depth': 2200, 'visible': True, 'objects': []},
        ],
        'zones': zones,
        'farmPlots': farm_plots,
        'metadata': {
            'name': 'Thung Lũng Hoa & Cảng Chợ Nổi Giao Thương (56×40)',
            'region': 'Đồng Nai',
            'biome': 'flower-valley-wharf',
            'author': 'Cozy Farm Art Pipeline',
            'createdAt': '2026-12-07T00:00:00Z',
            'description': 'Bản đồ phân khu mở rộng 56×40 kết nối Nông Trại Chính: 16 ô đồi hoa & trà cà phê (60..75), Nhà Xe Máy Cày, Nhà Nhân Công, Trạm Bù Nhìn AI, Đình Vọng Hoa và Cảng Chợ Nổi 3 Bến Ghe trên Sông Đồng Nai.',
        },
    }
    out_map.write_text(json.dumps(map_def, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'Synced {out_map} ({COLS}x{ROWS}, {len(zones)} zones, {len(farm_plots)} plots)')


def render_composite_preview(repo_root: Path, meta: dict, layers: dict[str, list[int]], preview_path: Path) -> None:
    """Renders a 1:1 visual composite of the entire 56x40 Flower Valley & Wharf for artistic QA."""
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

    # 16 Stone-Terraced Flower & Highland Plots (60..75) showcasing all 5 Valley Specialty Crops!
    plot_beds = Image.open(s_dir / 'plot_beds.png').convert('RGBA')
    crops = Image.open(s_dir / 'crops_atlas.png').convert('RGBA')
    valley_crop_rows = [9, 10, 13, 9, 10, 13, 11, 12]
    highland_crop_rows = [11, 12, 11, 12, 9, 10, 13, 11]
    for bed_idx, (_bed_id, start_idx, count, bcols, _brows, ox, oy, _p) in enumerate(VALLEY_PLOT_BEDS):
        row_seq = valley_crop_rows if bed_idx == 0 else highland_crop_rows
        for i in range(count):
            px = ox * TILE + (i % bcols) * 64
            py = oy * TILE + (i // bcols) * 64
            bed_frame = 13 if i % 2 == 0 else 12
            bed_img = plot_beds.crop((bed_frame * 56, 0, (bed_frame + 1) * 56, 48))
            canvas.alpha_composite(bed_img, (px, py))
            crop_row = row_seq[i % len(row_seq)]
            stage_col = 4 if i in (0, 5) else (3 if i < 6 else 2)
            crop_img = crops.crop((stage_col * 56, crop_row * 60, (stage_col + 1) * 56, (crop_row + 1) * 60))
            canvas.alpha_composite(crop_img, (px, py - 12))

    def paste_bc(path: Path, cx: float, bottom_y: float, crop_box=None) -> None:
        im = Image.open(path).convert('RGBA')
        if crop_box:
            im = im.crop(crop_box)
        canvas.alpha_composite(im, (int(round(cx - im.width / 2)), int(round(bottom_y - im.height))))

    # Operations District Landmarks (Top-down Y order)
    paste_bc(b_dir / 'tractor_depot_base.png', 9 * TILE, 10 * TILE)
    paste_bc(b_dir / 'tractor_depot_overhang.png', 9 * TILE, 10 * TILE)
    paste_bc(b_dir / 'helper_lodge_base.png', 20 * TILE, 10 * TILE)
    paste_bc(b_dir / 'helper_lodge_overhang.png', 20 * TILE, 10 * TILE)
    paste_bc(b_dir / 'scarecrow_hub_base.png', 30 * TILE, 10 * TILE)
    # Animated AI Scarecrow Lv.3 standing proudly on dais!
    paste_bc(s_dir / 'ai_scarecrow.png', 30 * TILE, 8.7 * TILE, (0, 144, 52, 216))

    # Parked Lv.2 Tractor on Depot Concrete Pad + Lv.1 Tractor cruising the Flower Terrace aisle!
    paste_bc(s_dir / 'tractor_lv2.png', 9.0 * TILE, 12.1 * TILE, (0, 0, 72, 72))
    paste_bc(s_dir / 'tractor_lv3.png', 16.5 * TILE, 20.6 * TILE, (0, 144, 72, 216))

    # 4 Animated Helpers visibly patrolling!
    paste_bc(s_dir / 'helper_waterer.png', 10.5 * TILE, 21.3 * TILE, (128, 0, 160, 48))
    paste_bc(s_dir / 'helper_harvester.png', 25.5 * TILE, 21.3 * TILE, (128, 0, 160, 48))
    paste_bc(s_dir / 'helper_botanist.png', 19.5 * TILE, 13.8 * TILE, (64, 0, 96, 48))

    # West Return Arch & Wharf Arch
    paste_bc(b_dir / 'valley_return_arch_base.png', 2.4 * TILE, 19.2 * TILE)
    paste_bc(b_dir / 'wharf_arch_base.png', 35.4 * TILE, 19.2 * TILE)

    # 3 Distinct Floating Market Merchant Boats moored at Berths 0..2!
    paste_bc(s_dir / 'merchant_boat_flower.png', 43.5 * TILE, 13.0 * TILE)
    paste_bc(s_dir / 'merchant_boat_produce.png', 43.5 * TILE, 21.0 * TILE)
    paste_bc(s_dir / 'merchant_boat_supply.png', 43.5 * TILE, 29.0 * TILE)

    # Wharf Twin-Lantern Posts
    for lx, ly in [(37.0, 9.4), (37.0, 15.2), (37.0, 23.2), (37.0, 31.2), (14.2, 11.4), (25.2, 11.4)]:
        paste_bc(b_dir / 'wharf_lantern_post.png', lx * TILE, ly * TILE)

    # Đình Vọng Hoa Pavilion Base
    paste_bc(b_dir / 'flower_pavilion_base.png', 17.5 * TILE, 36.2 * TILE)

    # Front fences
    draw_tilelayer(layers['Fences_Front'])

    # Woodland & Blossom Rim Trees
    tree_files = ['blossom_tree.png', 'oak_tree.png', 'blossom_tree.png', 'coconut_palm.png', 'bamboo_cluster.png']
    for i, (tx, ty) in enumerate(sorted(VALLEY_TREES, key=lambda t: t[1])):
        tf = tree_files[i % len(tree_files)]
        paste_bc(f_dir / tf, tx * TILE, ty * TILE)

    # Overhangs (Return Arch, Wharf Arch, Đình Vọng Hoa!)
    paste_bc(b_dir / 'valley_return_arch_overhang.png', 2.4 * TILE, 19.2 * TILE)
    paste_bc(b_dir / 'wharf_arch_overhang.png', 35.4 * TILE, 19.2 * TILE)
    paste_bc(b_dir / 'flower_pavilion_overhang.png', 17.5 * TILE, 36.2 * TILE)

    preview_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(preview_path, 'PNG')
    print(f'Rendered 1:1 Valley full-map composite preview ({MAP_W}x{MAP_H}) to {preview_path}')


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

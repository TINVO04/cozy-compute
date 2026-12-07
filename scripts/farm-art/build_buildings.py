#!/usr/bin/env python3
"""
Modular Pixel-Art Buildings, Landmarks, Props & Foliage Generator
for Cozy Bien Hoa Expanded Farm (strict 2x integer pixel scale, zero mixels, zero halos).

Splits tall architecture cleanly into `*_base.png` (Y-sorted) and `*_overhang.png`
(depth 2200+ roof eaves / canopies) for true 2.5D top-down occlusion.
"""

from __future__ import annotations

import math
from pathlib import Path

from palette import (
    BAMBOO_BASE,
    BAMBOO_DARK,
    BAMBOO_HI,
    BAMBOO_MID,
    BARN_BASE,
    BARN_DARK,
    BARN_HI,
    BARN_LIGHT,
    BARN_MID,
    GLASS_BASE,
    GLASS_DARK,
    GLASS_GLINT,
    GLASS_HI,
    GLASS_MID,
    GOLD_BASE,
    GOLD_DARK,
    GOLD_HI,
    GOLD_LIGHT,
    GOLD_MID,
    GRASS_SHADE,
    INK_LEAF,
    INK_OLIVE,
    INK_ROOF,
    INK_STONE,
    INK_WATER,
    INK_WOOD,
    LEAF_BASE,
    LEAF_DARK,
    LEAF_HI,
    LEAF_LIGHT,
    LEAF_MID,
    METAL_BASE,
    METAL_DARK,
    METAL_HI,
    METAL_LIGHT,
    METAL_MID,
    ORANGE_BASE,
    ORANGE_HI,
    ORANGE_MID,
    PINK_BASE,
    PINK_DARK,
    PINK_HI,
    PINK_LIGHT,
    PINK_MID,
    PURPLE_BASE,
    PURPLE_HI,
    RED_BASE,
    RED_DARK,
    RED_HI,
    RED_MID,
    SAGE_BASE,
    SAGE_DARK,
    SAGE_HI,
    SAGE_LIGHT,
    SAGE_MID,
    SAND_BASE,
    SAND_EDGE,
    SOIL_BASE,
    SOIL_DARK,
    STONE_BASE,
    STONE_DARK,
    STONE_HI,
    STONE_LIGHT,
    STONE_MID,
    STONE_MORTAR,
    TERRA_BASE,
    TERRA_DARK,
    TERRA_HI,
    TERRA_LIGHT,
    TERRA_MID,
    TRANSPARENT,
    WALL_BASE,
    WALL_DARK,
    WALL_HI,
    WALL_MID,
    WALL_SHADE,
    WATER_BASE,
    WATER_FOAM,
    WATER_GLINT,
    WATER_SHALLOW,
    WOOD_BASE,
    WOOD_DARK,
    WOOD_DEEP,
    WOOD_HI,
    WOOD_LIGHT,
    WOOD_MID,
    PixelCanvas,
    RGBA,
    Rng,
    draw_signboard,
    hex_rgba,
)

SHADOW_SOFT = hex_rgba('#334733', 68)
WINDOW_GLOW = hex_rgba('#fce397')
WINDOW_GLASS = hex_rgba('#9dc9c4')


def draw_window(c: PixelCanvas, x: int, y: int, w: int = 12, h: int = 12, warm: bool = True) -> None:
    c.rect(x, y, w, h, INK_WOOD)
    c.rect(x + 1, y + 1, w - 2, h - 2, WINDOW_GLOW if warm else WINDOW_GLASS)
    c.rect(x + 1, y + 1, (w - 2) // 2, (h - 2) // 2, GOLD_HI if warm else GLASS_GLINT)
    # Cross mullions
    c.vline(x + w // 2, y + 1, h - 2, WOOD_DARK)
    c.hline(x + 1, y + h // 2, w - 2, WOOD_DARK)
    # Sill + flower box accent
    c.rect(x - 1, y + h, w + 2, 2, WOOD_MID)
    c.hline(x - 1, y + h, w + 2, WOOD_HI)


def draw_door(c: PixelCanvas, x: int, y: int, w: int = 16, h: int = 24) -> None:
    c.rect(x, y, w, h, INK_WOOD)
    c.rect(x + 1, y + 1, w - 2, h - 2, WOOD_MID)
    for px in range(x + 2, x + w - 2, 3):
        c.vline(px, y + 2, h - 4, WOOD_LIGHT)
        c.vline(px + 2, y + 2, h - 4, WOOD_DARK)
    # Horizontal iron straps
    c.hline(x + 2, y + 6, w - 4, STONE_DARK)
    c.hline(x + 2, y + h - 7, w - 4, STONE_DARK)
    # Brass handle
    c.rect(x + w - 5, y + h // 2, 2, 2, GOLD_LIGHT)
    # Stone threshold step
    c.rect(x - 2, y + h - 1, w + 4, 3, STONE_MORTAR)
    c.hline(x - 1, y + h - 1, w + 2, STONE_HI)


def draw_gable_dormer(c: PixelCanvas, cx: int, y: int, roof_col: RGBA, roof_hi: RGBA) -> None:
    for r in range(10):
        c.hline(cx - r - 1, y + r, r * 2 + 3, INK_ROOF)
        if r >= 2:
            c.hline(cx - r + 1, y + r, r * 2 - 1, WALL_BASE)
            c.dot(cx - r, y + r, roof_hi)
            c.dot(cx + r, y + r, roof_col)
    c.rect(cx - 7, y + 10, 15, 8, WALL_BASE)
    c.frame(cx - 8, y + 10, 17, 9, INK_WOOD)
    draw_window(c, cx - 4, y + 10, 9, 7, warm=True)


# =============================================================================
# 1. COZY RURAL FARMHOUSE (NHÀ VƯỜN) — Base + Overhang
# =============================================================================


def build_farmhouse(out_dir: Path) -> None:
    w, h = 136, 120  # 272x240 px (footprint t(3,3,8,7) = 256x224)
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    # Contact shadow
    base.ellipse(w // 2, h - 4, 62, 5, SHADOW_SOFT)

    # Stone foundation & raised timber veranda (y: 86..115)
    base.rect(8, 102, 120, 13, INK_STONE)
    base.rect(9, 103, 118, 11, STONE_BASE)
    for sx in range(10, 126, 10):
        base.vline(sx, 103, 11, STONE_MORTAR)
        base.hline(sx + 1, 104, 8, STONE_HI)
    base.hline(9, 108, 118, STONE_MORTAR)

    # Front porch steps (centered)
    base.rect(56, 108, 24, 9, INK_WOOD)
    for sy in (109, 112, 115):
        base.rect(57, sy, 22, 2, WOOD_LIGHT if sy == 109 else WOOD_BASE)
        base.hline(57, sy, 22, WOOD_HI)

    # Main Cream Stucco Walls (y: 52..103)
    base.rect(10, 52, 116, 51, INK_WOOD)
    base.rect(12, 54, 112, 48, WALL_BASE)
    # Right ambient wall shadow & timber framing
    base.rect(116, 54, 8, 48, WALL_MID)
    for py in range(60, 100, 8):
        base.hline(12, py, 112, WALL_MID)
    # Corner & veranda timber columns
    for cx in (12, 46, 86, 120):
        base.rect(cx, 54, 4, 49, WOOD_DARK)
        base.vline(cx + 1, 54, 48, WOOD_LIGHT)

    # Veranda wooden porch railings (left & right of steps)
    for rx, rw in [(15, 32), (89, 32)]:
        base.rect(rx, 92, rw, 3, WOOD_DARK)
        base.hline(rx, 93, rw, WOOD_HI)
        base.rect(rx, 100, rw, 2, WOOD_DARK)
        for bx in range(rx + 2, rx + rw - 1, 5):
            base.rect(bx, 94, 2, 7, WOOD_BASE)

    # Warm Door & Glowing Windows
    draw_door(base, 60, 76, 16, 26)
    draw_window(base, 22, 68, 18, 15, warm=True)
    draw_window(base, 96, 68, 18, 15, warm=True)

    # Porch flower pots & climbing vines
    for px in (50, 84):
        base.rect(px, 95, 6, 7, INK_WOOD)
        base.rect(px + 1, 96, 4, 5, TERRA_BASE)
        base.foliage_puff(px + 3, 92, 4, 3, seed=px, bloom_cols=[ORANGE_BASE, GOLD_LIGHT])

    # Crisp Pixel Signboard on facade
    draw_signboard(base, w // 2, 58, 'NHÀ VƯỜN')

    # --- OVERHANG: Pitched Terracotta Clay Tile Roof + Dormer + Brick Chimney ---
    # Brick Chimney (right rear)
    over.rect(104, 8, 14, 32, INK_ROOF)
    over.rect(105, 9, 12, 30, TERRA_MID)
    for cy in range(11, 36, 4):
        over.hline(105, cy, 12, TERRA_DARK)
        over.vline(108 + (cy % 8 // 4) * 3, cy, 4, TERRA_DARK)
    over.rect(102, 6, 18, 4, INK_STONE)
    over.rect(103, 7, 16, 2, STONE_HI)

    # Main roof body (y: 16..56)
    over.tiled_roof(5, 18, 126, 36, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    # Traditional curved upturned ridge caps (Ngói Nam Bộ)
    for rx in (4, 128):
        over.rect(rx, 14, 4, 6, INK_ROOF)
        over.rect(rx + 1, 15, 2, 4, TERRA_HI)
    over.hline(7, 17, 122, GOLD_LIGHT)
    draw_gable_dormer(over, w // 2, 20, TERRA_BASE, TERRA_HI)

    # Hanging lantern under veranda eave (clear of signboard!)
    base.vline(42, 56, 5, INK_WOOD)
    base.rect(40, 61, 5, 7, INK_WOOD)
    base.rect(41, 62, 3, 5, GOLD_LIGHT)
    base.dot(42, 63, GOLD_HI)

    base.save_2x(str(out_dir / 'farmhouse_base.png'))
    over.save_2x(str(out_dir / 'farmhouse_overhang.png'))


# =============================================================================
# 2. TIỆM NÔNG NGHIỆP BÁC SÁU (PRODUCE MARKET STALL) — Base + Overhang
# =============================================================================


def build_shop_bac_sau(out_dir: Path) -> None:
    w, h = 124, 118  # 248x236 px (footprint t(18,4,7,7) = 224x224)
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    base.ellipse(w // 2, h - 4, 56, 5, SHADOW_SOFT)

    # Foundation & Walls
    base.rect(8, 52, 108, 60, INK_WOOD)
    base.rect(10, 54, 104, 56, WALL_BASE)
    base.rect(10, 104, 104, 7, STONE_BASE)
    base.hline(10, 104, 104, STONE_HI)

    # Open market counter front + door
    draw_door(base, 54, 78, 16, 26)
    draw_window(base, 18, 72, 24, 14, warm=True)
    draw_window(base, 82, 72, 24, 14, warm=True)

    # Produce display counters left & right of entrance
    for cx, items in [(14, [RED_BASE, ORANGE_BASE, GOLD_BASE]), (78, [LEAF_LIGHT, PINK_LIGHT, GOLD_LIGHT])]:
        base.rect(cx, 92, 32, 16, INK_WOOD)
        base.rect(cx + 1, 93, 30, 14, WOOD_BASE)
        base.hline(cx + 1, 93, 30, WOOD_HI)
        # 3 brimming produce crates
        for i, col in enumerate(items):
            bx = cx + 3 + i * 9
            base.rect(bx, 88, 8, 8, WOOD_DARK)
            base.rect(bx + 1, 89, 6, 6, WOOD_LIGHT)
            base.ellipse(bx + 4, 88, 3, 2, col)
            base.dot(bx + 3, 87, WALL_HI)

    # Striped Market Awning across front (y: 58..70)
    base.rect(6, 58, 112, 13, INK_WOOD)
    for sx in range(8, 116, 6):
        stripe = TERRA_LIGHT if ((sx - 8) // 6) % 2 == 0 else WALL_HI
        shade_s = TERRA_MID if ((sx - 8) // 6) % 2 == 0 else WALL_MID
        sw = min(6, 116 - sx)
        base.rect(sx, 59, sw, 9, stripe)
        base.rect(sx, 68, sw, 2, shade_s)
    # Awning posts
    for px in (10, 110):
        base.rect(px, 70, 4, 38, WOOD_DARK)
        base.vline(px + 1, 70, 38, WOOD_HI)

    # Hanging lantern
    base.vline(46, 70, 5, INK_WOOD)
    base.rect(44, 75, 5, 6, INK_WOOD)
    base.rect(45, 76, 3, 4, GOLD_LIGHT)

    # --- OVERHANG: Terracotta Shingle Roof + Chimney + Crisp Signboard ---
    over.rect(92, 8, 12, 24, INK_ROOF)
    over.rect(93, 9, 10, 22, TERRA_MID)
    over.rect(91, 6, 14, 3, STONE_BASE)
    over.tiled_roof(4, 16, 116, 34, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    draw_gable_dormer(over, w // 2, 18, TERRA_BASE, TERRA_HI)
    draw_signboard(over, w // 2, 46, 'TIỆM BÁC SÁU', bg=WALL_HI, border=TERRA_DARK)

    base.save_2x(str(out_dir / 'shop_bac_sau_base.png'))
    over.save_2x(str(out_dir / 'shop_bac_sau_overhang.png'))


# =============================================================================
# 3. KHO NÔNG SẢN SILO & TIMBER BARN — Base + Overhang
# =============================================================================


def build_silo_barn(out_dir: Path) -> None:
    w, h = 128, 136  # 256x272 px (footprint t(27,3,7,8) = 224x256)
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    base.ellipse(w // 2, h - 5, 58, 6, SHADOW_SOFT)

    # Barn main body (right two-thirds: x: 34..120, y: 60..130)
    base.rect(34, 62, 86, 68, INK_WOOD)
    base.rect(36, 64, 82, 64, BARN_BASE)
    # Vertical barn board siding
    for bx in range(38, 118, 5):
        base.vline(bx, 64, 64, BARN_MID)
        base.vline(bx + 1, 64, 64, BARN_LIGHT)
    # White corner trim & stone footing
    base.rect(36, 64, 3, 60, WALL_HI)
    base.rect(115, 64, 3, 60, WALL_BASE)
    base.rect(36, 123, 82, 6, STONE_BASE)
    base.hline(36, 123, 82, STONE_HI)

    # Double cross-braced barn doors
    dx, dy, dw, dh = 56, 88, 42, 39
    base.rect(dx, dy, dw, dh, INK_WOOD)
    base.rect(dx + 2, dy + 2, dw - 4, dh - 3, WOOD_MID)
    base.vline(dx + dw // 2, dy + 2, dh - 3, INK_WOOD)
    # Crisp white X-braces
    for i in range(16):
        base.rect(dx + 3 + i, dy + 3 + int(i * 2.0), 2, 2, WALL_BASE)
        base.rect(dx + 18 - i, dy + 3 + int(i * 2.0), 2, 2, WALL_BASE)
        base.rect(dx + 22 + i, dy + 3 + int(i * 2.0), 2, 2, WALL_BASE)
        base.rect(dx + 37 - i, dy + 3 + int(i * 2.0), 2, 2, WALL_BASE)
    # Hanging barn lantern
    base.rect(75, 81, 5, 6, INK_WOOD)
    base.rect(76, 82, 3, 4, GOLD_LIGHT)

    # Tall Corrugated Grain Silo Tower (left: x: 8..38, y: 26..128)
    base.rect(8, 30, 30, 98, METAL_DARK)
    base.rect(10, 30, 26, 96, METAL_BASE)
    base.rect(12, 30, 7, 96, METAL_HI)
    base.rect(19, 30, 6, 96, METAL_LIGHT)
    base.rect(30, 30, 6, 96, METAL_MID)
    for sy in range(38, 122, 10):
        base.hline(9, sy, 28, METAL_DARK)
        base.hline(10, sy - 1, 26, METAL_HI)
        base.dot(32, sy + 3, METAL_DARK)
    # Silo stone base
    base.rect(8, 122, 30, 7, STONE_BASE)
    base.hline(8, 122, 30, STONE_HI)

    draw_signboard(base, 77, 68, 'KHO SILO', bg=WALL_HI, border=SAGE_DARK)

    # --- OVERHANG: Silo Dome Cap + Sage Shingled Barn Roof + Hayloft ---
    # Silo hemispherical metal dome
    for dy_r in range(16):
        half = int(16 * math.sin((dy_r + 1) / 16 * math.pi / 2))
        over.hline(23 - half, 14 + dy_r, half * 2, METAL_DARK)
        if half > 2:
            over.hline(23 - half + 1, 14 + dy_r, half * 2 - 2, METAL_BASE)
            over.hline(23 - half + 2, 14 + dy_r, max(1, half - 2), METAL_HI)
    over.rect(7, 29, 32, 3, METAL_HI)
    over.hline(7, 31, 32, METAL_DARK)

    # Mossy Sage Roof over Barn
    over.tiled_roof(30, 24, 94, 40, SAGE_HI, SAGE_LIGHT, SAGE_BASE, SAGE_MID, SAGE_DARK, ink=INK_OLIVE)
    # Hayloft dormer window with golden hay peeking out
    draw_gable_dormer(over, 77, 28, SAGE_BASE, SAGE_HI)
    over.rect(74, 40, 7, 5, GOLD_BASE)
    over.hline(74, 40, 7, GOLD_HI)

    base.save_2x(str(out_dir / 'silo_barn_base.png'))
    over.save_2x(str(out_dir / 'silo_barn_overhang.png'))


# =============================================================================
# 4. WINDMILL & ARTISAN WORKSHOP — Base + Overhang + Separate Rotating Sails
# =============================================================================


def build_artisan_mill(out_dir: Path) -> None:
    w, h = 136, 148  # 272x296 px (footprint t(36,3,7,8) = 224x256)
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    base.ellipse(w // 2, h - 5, 62, 6, SHADOW_SOFT)

    # --- LEFT: Tapered Stone Windmill Tower (cx=38, y: 42..142) ---
    base.polygon([(22, 46), (54, 46), (64, 140), (12, 140)], INK_STONE)
    base.polygon([(24, 48), (52, 48), (61, 138), (15, 138)], WALL_BASE)
    base.polygon([(24, 48), (34, 48), (28, 138), (15, 138)], WALL_HI)
    base.polygon([(46, 48), (52, 48), (61, 138), (49, 138)], WALL_MID)
    # Stone masonry courses
    for sy in range(56, 134, 8):
        t = (sy - 48) / 90.0
        lx = int(24 - 9 * t)
        rx = int(52 + 9 * t)
        base.hline(lx + 1, sy, rx - lx - 1, WALL_SHADE)
    draw_window(base, 33, 72, 10, 12, warm=True)
    draw_door(base, 31, 114, 14, 24)

    # --- RIGHT: Timber Artisan Processing Workshop Annex (x: 58..130, y: 74..140) ---
    base.rect(58, 76, 72, 64, INK_WOOD)
    base.rect(60, 78, 68, 60, WALL_BASE)
    base.rect(60, 132, 68, 7, STONE_BASE)
    base.hline(60, 132, 68, STONE_HI)
    # Half-timber beams
    for tx in (60, 82, 104, 124):
        base.rect(tx, 78, 4, 54, WOOD_DARK)
        base.vline(tx + 1, 78, 54, WOOD_LIGHT)
    base.rect(60, 104, 68, 3, WOOD_DARK)
    # Workshop warm wide display window & arched door (clean spacing below signboard)
    draw_window(base, 67, 92, 22, 11, warm=True)
    draw_door(base, 98, 110, 16, 26)
    # Oak barrels & cheese/jam jars outside workshop
    for bx in (65, 76):
        base.rect(bx, 122, 9, 12, INK_WOOD)
        base.rect(bx + 1, 123, 7, 10, WOOD_BASE)
        base.hline(bx + 1, 125, 7, STONE_DARK)
        base.hline(bx + 1, 130, 7, STONE_DARK)
        base.hline(bx + 2, 123, 5, WOOD_HI)

    draw_signboard(base, 99, 77, 'XƯỞNG CHẾ BIẾN', bg=WALL_HI, border=WOOD_DARK, pad_y=2)

    # --- OVERHANG: Windmill Conical Cap + Workshop Terracotta Roof + Brick Kiln Chimney ---
    # Windmill conical roof
    for dy in range(26):
        half = int((dy + 2) * 0.92)
        over.hline(38 - half, 20 + dy, half * 2, INK_ROOF)
        if half > 2:
            col = TERRA_LIGHT if dy % 4 < 2 else TERRA_BASE
            over.hline(38 - half + 1, 20 + dy, half * 2 - 2, col)
            over.hline(38 - half + 2, 20 + dy, max(1, half - 2), TERRA_HI)
    over.hline(16, 46, 44, GOLD_LIGHT)
    # Weathervane finial
    over.vline(38, 10, 11, INK_STONE)
    over.hline(34, 13, 9, GOLD_BASE)
    over.rect(41, 11, 3, 4, GOLD_HI)

    # Workshop brick kiln chimney (smoke spawns here!)
    over.rect(112, 34, 12, 26, INK_ROOF)
    over.rect(113, 35, 10, 24, TERRA_MID)
    over.rect(110, 32, 16, 4, STONE_BASE)
    over.hline(111, 32, 14, STONE_HI)

    # Workshop roof
    over.tiled_roof(55, 50, 77, 28, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)

    base.save_2x(str(out_dir / 'artisan_mill_base.png'))
    over.save_2x(str(out_dir / 'artisan_mill_overhang.png'))

    # --- SEPARATE ROTATING WINDMILL SAILS (84x84 logical -> 168x168 px) ---
    sails = PixelCanvas(84, 84, TRANSPARENT)
    cx, cy = 42, 42
    # 4 cardinal timber-and-canvas lattice blades
    # Up blade
    sails.rect(cx - 2, 4, 4, 38, INK_WOOD)
    sails.vline(cx - 1, 5, 36, WOOD_HI)
    sails.rect(cx + 2, 6, 11, 27, INK_WOOD)
    sails.rect(cx + 3, 7, 9, 25, WALL_BASE)
    sails.rect(cx + 3, 7, 3, 25, WALL_HI)
    for ly in range(11, 32, 5):
        sails.hline(cx + 3, ly, 9, WOOD_MID)
    sails.vline(cx + 7, 7, 25, WOOD_LIGHT)
    # Down blade
    sails.rect(cx - 2, cy, 4, 38, INK_WOOD)
    sails.vline(cx, cy + 1, 36, WOOD_LIGHT)
    sails.rect(cx - 13, cy + 9, 11, 27, INK_WOOD)
    sails.rect(cx - 12, cy + 10, 9, 25, WALL_BASE)
    sails.rect(cx - 12, cy + 10, 3, 25, WALL_HI)
    for ly in range(cy + 14, cy + 35, 5):
        sails.hline(cx - 12, ly, 9, WOOD_MID)
    sails.vline(cx - 8, cy + 10, 25, WOOD_LIGHT)
    # Right blade
    sails.rect(cx, cy - 2, 38, 4, INK_WOOD)
    sails.hline(cx + 1, cy - 1, 36, WOOD_HI)
    sails.rect(cx + 9, cy + 2, 27, 11, INK_WOOD)
    sails.rect(cx + 10, cy + 3, 25, 9, WALL_BASE)
    sails.hline(cx + 10, cy + 3, 25, WALL_HI)
    for lx in range(cx + 14, cx + 35, 5):
        sails.vline(lx, cy + 3, 9, WOOD_MID)
    sails.hline(cx + 10, cy + 7, 25, WOOD_LIGHT)
    # Left blade
    sails.rect(4, cy - 2, 38, 4, INK_WOOD)
    sails.hline(5, cy - 1, 36, WOOD_HI)
    sails.rect(6, cy - 13, 27, 11, INK_WOOD)
    sails.rect(7, cy - 12, 25, 9, WALL_BASE)
    sails.hline(7, cy - 12, 25, WALL_HI)
    for lx in range(11, 32, 5):
        sails.vline(lx, cy - 12, 9, WOOD_MID)
    sails.hline(7, cy - 8, 25, WOOD_LIGHT)
    # Center brass hub
    sails.ellipse(cx, cy, 6, 6, INK_WOOD)
    sails.ellipse(cx, cy, 4, 4, GOLD_MID)
    sails.ellipse(cx - 1, cy - 1, 2, 2, GOLD_HI)
    sails.save_2x(str(out_dir / 'windmill_sails.png'))


# =============================================================================
# 5. WALK-IN GLASS CONSERVATORY GREENHOUSE — Base Frame + Translucent Roof
# =============================================================================


def build_greenhouse(out_dir: Path) -> None:
    # Matches t(30,19,14,5) = 448x160 px footprint (+32px roof height above!)
    # Logical: 224x96 -> 448x192 px
    w, h = 224, 96
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    # Back wall wainscoting & glass panels (top edge y: 16..34)
    base.rect(2, 16, w - 4, 18, SAGE_DARK)
    for gx in range(4, w - 6, 16):
        base.rect(gx, 18, 14, 14, GLASS_BASE)
        base.line(gx + 2, 29, gx + 9, 19, GLASS_GLINT)
        base.rect(gx + 2, 28, 10, 4, LEAF_MID)
        base.dot(gx + 5, 27, PINK_LIGHT)
        base.dot(gx + 9, 27, GOLD_LIGHT)
    base.hline(2, 16, w - 4, WALL_HI)

    # Side glass walls (left x: 2..7, right x: w-8..w-2, y: 16..94)
    for sx in (2, w - 8):
        base.rect(sx, 16, 6, 78, SAGE_DARK)
        base.rect(sx + 1, 18, 4, 72, GLASS_HI)
        for ry in range(28, 90, 16):
            base.hline(sx, ry, 6, SAGE_DARK)
        base.rect(sx, 88, 6, 6, STONE_BASE)

    # South front wall left & right of 4-tile doorway (doorway is cols 35..38 -> logical x 80..144)
    for fx, fw in [(2, 78), (144, 78)]:
        base.rect(fx, 84, fw, 10, INK_STONE)
        base.rect(fx + 1, 85, fw - 2, 8, STONE_BASE)
        base.hline(fx + 1, 85, fw - 2, STONE_HI)
        # Low glass rail panes
        for px in range(fx + 4, fx + fw - 8, 16):
            base.rect(px, 78, 14, 7, SAGE_DARK)
            base.rect(px + 1, 79, 12, 5, GLASS_HI)
            base.dot(px + 3, 80, GLASS_GLINT)

    # Doorway stone pillars flanking opening
    for px in (77, 142):
        base.rect(px, 72, 6, 22, SAGE_DARK)
        base.rect(px + 1, 73, 4, 20, WALL_BASE)
        base.hline(px + 1, 73, 4, WALL_HI)

    # --- OVERHANG: Translucent Glass Conservatory Roof (fades cleanly when inside!) ---
    glass_pane_a = (196, 236, 226, 118)
    glass_pane_b = (158, 212, 204, 118)
    glass_shine = (240, 254, 249, 155)
    # Pitched glass roof spanning y: 4..82 (clipped cleanly inside w-4!)
    over.rect(4, 4, w - 8, 76, glass_pane_a)
    for gx in range(4, w - 16, 16):
        if ((gx - 4) // 16) % 2 == 1:
            over.rect(gx, 6, 16, 72, glass_pane_b)
        # Diagonal sunlight reflection streak
        over.line(gx + 3, 18, gx + 10, 9, glass_shine)
        over.line(gx + 4, 18, gx + 11, 9, glass_shine)
        # Iron rafters
        over.vline(gx, 4, 76, SAGE_DARK)
        over.vline(gx + 1, 5, 74, WALL_BASE)
    over.vline(w - 5, 4, 76, SAGE_DARK)
    over.vline(w - 6, 5, 74, WALL_BASE)
    # Ridge crest & horizontal mullions
    over.rect(2, 2, w - 4, 4, SAGE_DARK)
    over.hline(3, 3, w - 6, WALL_HI)
    over.hline(4, 22, w - 8, SAGE_MID)
    over.hline(4, 79, w - 8, SAGE_DARK)
    over.hline(4, 80, w - 8, WALL_BASE)
    # Crisp Signboard centered above doorway
    draw_signboard(over, w // 2, 69, 'VƯỜN ƯƠM BỐN MÙA', bg=WALL_HI, border=SAGE_DARK, ink=SAGE_DARK)

    base.save_2x(str(out_dir / 'greenhouse_base.png'))
    over.save_2x(str(out_dir / 'greenhouse_overhang.png'))


# =============================================================================
# 6. WELCOME GATE ARCH (CỔNG NÔNG TRẠI) — Base Pillars + Walk-Under Roof
# =============================================================================


def build_welcome_arch(out_dir: Path) -> None:
    # Spans vertical West Gate portal (cols 0..2, rows 15..17 -> 96px tall opening)
    # Logical 44x72 -> 88x144 px
    w, h = 44, 72
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    # Top and bottom bamboo/timber gate posts framing the east-west road
    for py in (14, 58):
        base.ellipse(22, py + 9, 8, 3, SHADOW_SOFT)
        base.rect(17, py - 8, 10, 17, INK_WOOD)
        base.rect(18, py - 7, 8, 15, WOOD_BASE)
        base.vline(19, py - 7, 15, WOOD_HI)
        base.rect(16, py + 5, 12, 4, STONE_BASE)
        base.hline(16, py + 5, 12, STONE_HI)

    # Overhang traditional Vietnamese archway roof spanning overhead (y: 0..24)
    over.tiled_roof(4, 4, 36, 15, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    over.rect(2, 2, 4, 5, TERRA_HI)
    over.rect(38, 2, 4, 5, TERRA_HI)
    # Hanging red-gold festival lanterns dangling cleanly below signboard
    draw_signboard(over, w // 2, 16, 'NÔNG TRẠI', bg=RED_MID, border=GOLD_DARK, ink=GOLD_HI, pad_x=2, pad_y=2)
    for lx in (6, 33):
        over.vline(lx + 2, 27, 3, INK_WOOD)
        over.rect(lx, 30, 5, 7, RED_DARK)
        over.rect(lx + 1, 31, 3, 5, RED_BASE)
        over.dot(lx + 2, 32, GOLD_HI)
        over.hline(lx + 1, 30, 3, GOLD_LIGHT)
        over.hline(lx + 1, 36, 3, GOLD_LIGHT)

    base.save_2x(str(out_dir / 'gate_arch_base.png'))
    over.save_2x(str(out_dir / 'gate_arch_overhang.png'))


# =============================================================================
# 7. ORDER BOARD & SHIPPING BIN (2 frames: closed + open)
# =============================================================================


def build_order_and_shipping(out_dir: Path) -> None:
    # Farm Order Board (44x48 logical -> 88x96 px)
    ob = PixelCanvas(44, 48, TRANSPARENT)
    ob.ellipse(22, 45, 18, 3, SHADOW_SOFT)
    # Support posts
    for px in (7, 33):
        ob.rect(px, 14, 4, 31, INK_WOOD)
        ob.vline(px + 1, 14, 30, WOOD_HI)
        ob.vline(px + 2, 14, 30, WOOD_BASE)
    # Corkboard frame
    ob.rect(5, 14, 34, 22, INK_WOOD)
    ob.rect(7, 16, 30, 18, WOOD_LIGHT)
    ob.frame(7, 16, 30, 18, WOOD_MID)
    # Pinned parchment orders with red wax seals!
    for nx, ny, nw, nh in [(9, 18, 8, 9), (19, 18, 9, 10), (30, 19, 5, 8), (11, 28, 12, 5)]:
        ob.rect(nx, ny, nw, nh, WALL_HI)
        ob.hline(nx + 1, ny + 2, nw - 2, WALL_DARK)
        ob.hline(nx + 1, ny + 4, nw - 3, WALL_DARK)
        ob.dot(nx + nw // 2, ny, RED_BASE)
    # Mini terracotta canopy roof
    ob.tiled_roof(3, 4, 38, 10, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    draw_signboard(ob, 22, 1, 'ĐƠN HÀNG', bg=WALL_HI, border=WOOD_DARK, pad_x=2, pad_y=1)
    ob.save_2x(str(out_dir / 'order_board.png'))

    # Shipping Bin (2 frames side-by-side: 40x36 logical each -> 160x72 px)
    sb = PixelCanvas(80, 36, TRANSPARENT)
    for f in range(2):
        ox = f * 40
        sb.ellipse(ox + 20, 33, 16, 3, SHADOW_SOFT)
        # Chest body
        sb.rect(ox + 5, 14, 30, 19, INK_WOOD)
        sb.rect(ox + 7, 16, 26, 15, WOOD_BASE)
        for py in (20, 25):
            sb.hline(ox + 7, py, 26, WOOD_DARK)
            sb.hline(ox + 7, py + 1, 26, WOOD_LIGHT)
        # Iron reinforcement corners & golden coin clasp
        for ix in (6, 31):
            sb.rect(ox + ix, 15, 3, 17, STONE_DARK)
            sb.dot(ox + ix + 1, 17, STONE_HI)
            sb.dot(ox + ix + 1, 29, STONE_HI)
        sb.rect(ox + 18, 16, 4, 5, GOLD_DARK)
        sb.rect(ox + 19, 17, 2, 3, GOLD_HI)
        if f == 0:
            # Closed lid
            sb.rect(ox + 4, 8, 32, 8, INK_WOOD)
            sb.rect(ox + 6, 9, 28, 6, WOOD_LIGHT)
            sb.hline(ox + 6, 9, 28, WOOD_HI)
            sb.hline(ox + 6, 12, 28, WOOD_MID)
        else:
            # Open lid tilted up + colorful harvested goods peeking inside!
            sb.rect(ox + 4, 2, 32, 8, INK_WOOD)
            sb.rect(ox + 6, 3, 28, 6, WOOD_MID)
            sb.hline(ox + 6, 3, 28, WOOD_HI)
            sb.rect(ox + 6, 10, 28, 6, WOOD_DEEP)
            sb.ellipse(ox + 12, 13, 4, 3, LEAF_BASE)  # watermelon
            sb.ellipse(ox + 20, 13, 3, 3, RED_BASE)  # tomatoes
            sb.ellipse(ox + 27, 13, 4, 3, GOLD_LIGHT)  # corn/wheat
    sb.save_2x(str(out_dir / 'shipping_bin.png'))


# =============================================================================
# 8. LIVESTOCK SHELTERS (INDIVIDUALLY Y-SORTED!)
# =============================================================================


def build_animal_shelters(out_dir: Path) -> None:
    specs = [
        ('chicken_coop', 60, 48, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK, WALL_BASE, 'GIA CẦM'),
        ('goat_shelter', 56, 48, SAGE_HI, SAGE_LIGHT, SAGE_BASE, SAGE_MID, SAGE_DARK, WALL_BASE, 'DÊ & CỪU'),
        ('pig_shelter', 60, 48, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK, WOOD_LIGHT, 'HEO VƯỜN'),
        ('cattle_barn', 68, 54, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK, BARN_BASE, 'BÒ SỮA'),
    ]
    for name, w, h, rhi, rlt, rbs, rmd, rdk, wall_col, label in specs:
        c = PixelCanvas(w, h, TRANSPARENT)
        c.ellipse(w // 2, h - 3, w // 2 - 4, 3, SHADOW_SOFT)
        roof_h = 20 if name != 'cattle_barn' else 24
        wall_y = roof_h + 4
        wall_h = h - wall_y - 3

        # Walls
        c.rect(5, wall_y, w - 10, wall_h, INK_WOOD)
        c.rect(7, wall_y + 1, w - 14, wall_h - 2, wall_col)
        # Plank lines
        for px in range(10, w - 10, 5):
            c.vline(px, wall_y + 1, wall_h - 2, BARN_MID if wall_col == BARN_BASE else WALL_MID)
        # Dark shelter entrance
        dw = 14 if name != 'cattle_barn' else 18
        dh = wall_h - 5
        dx = w // 2 - dw // 2
        c.rect(dx, h - dh - 3, dw, dh, INK_WOOD)
        c.rect(dx + 2, h - dh - 1, dw - 4, dh - 2, WOOD_DEEP)
        c.hline(dx - 1, h - 4, dw + 2, WOOD_HI)
        if name == 'chicken_coop':
            # Little slatted wooden chicken ramp!
            c.rect(dx + 3, h - 5, 8, 5, WOOD_BASE)
            c.hline(dx + 3, h - 4, 8, WOOD_HI)
            c.hline(dx + 3, h - 2, 8, WOOD_HI)
        # Side windows
        if w >= 58:
            draw_window(c, 10, wall_y + 6, 9, 9, warm=True)
            draw_window(c, w - 19, wall_y + 6, 9, 9, warm=True)
        # Roof
        c.tiled_roof(3, 4, w - 6, roof_h, rhi, rlt, rbs, rmd, rdk)
        draw_signboard(c, w // 2, wall_y - 4, label, bg=WALL_HI, border=WOOD_DARK, pad_x=2, pad_y=1)
        c.save_2x(str(out_dir / f'{name}.png'))


# =============================================================================
# 9. SCENIC LANDMARKS & FUNCTIONAL FARM PROPS
# =============================================================================


def build_props_and_landmarks(out_dir: Path) -> None:
    # 9.1 Wishing Well (36x42 logical -> 72x84 px)
    ww = PixelCanvas(36, 42, TRANSPARENT)
    ww.ellipse(18, 39, 14, 3, SHADOW_SOFT)
    # Stone basin
    ww.rect(5, 25, 26, 14, INK_STONE)
    ww.rect(6, 26, 24, 12, STONE_BASE)
    for ry in (29, 33, 37):
        ww.hline(6, ry, 24, STONE_MORTAR)
    for rx in (11, 18, 24):
        ww.vline(rx, 26, 4, STONE_MORTAR)
    ww.rect(8, 25, 20, 4, WATER_BASE)
    ww.hline(10, 26, 12, WATER_GLINT)
    # Moss patches
    ww.rect(7, 32, 4, 3, LEAF_BASE)
    ww.rect(24, 34, 4, 3, LEAF_MID)
    # Upright timber posts & rope winch
    for px in (6, 27):
        ww.rect(px, 11, 3, 16, INK_WOOD)
        ww.vline(px + 1, 11, 15, WOOD_HI)
    ww.rect(9, 15, 18, 3, WOOD_MID)
    ww.rect(14, 14, 8, 5, GOLD_BASE)
    ww.vline(18, 19, 6, GOLD_MID)
    ww.rect(15, 22, 6, 4, WOOD_DARK)
    ww.rect(16, 23, 4, 2, WATER_SHALLOW)
    # Shingled canopy roof
    ww.tiled_roof(3, 3, 30, 9, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    ww.save_2x(str(out_dir / 'wishing_well.png'))

    # 9.2 Walk-under Rose Pergola (base posts + overhead floral trellis)
    pw, ph = 72, 54
    pbase = PixelCanvas(pw, ph, TRANSPARENT)
    pover = PixelCanvas(pw, ph, TRANSPARENT)
    for px in (8, pw - 13):
        pbase.ellipse(px + 2, ph - 3, 5, 2, SHADOW_SOFT)
        pbase.rect(px, 24, 5, 28, INK_WOOD)
        pbase.vline(px + 1, 24, 27, WOOD_HI)
        pbase.vline(px + 2, 24, 27, WOOD_BASE)
        pbase.rect(px - 1, 49, 7, 3, STONE_BASE)
        pbase.foliage_puff(px + 2, 36, 4, 4, seed=px, bloom_cols=[PINK_LIGHT, PINK_HI])
    # Overhead trellis & hanging lanterns
    for rx in range(5, pw - 5, 9):
        pover.rect(rx, 8, 3, 18, WOOD_DARK)
        pover.vline(rx + 1, 8, 17, WOOD_HI)
    for ry in (11, 21):
        pover.rect(2, ry, pw - 4, 4, INK_WOOD)
        pover.hline(3, ry + 1, pw - 6, WOOD_HI)
    for fx in range(8, pw - 6, 10):
        pover.foliage_puff(fx, 11 + (fx % 3), 7, 5, seed=fx + 17, bloom_cols=[PINK_LIGHT, PINK_HI, GOLD_LIGHT])
    for lx in (21, pw - 25):
        pover.vline(lx + 2, 25, 4, INK_WOOD)
        pover.rect(lx, 29, 5, 6, INK_WOOD)
        pover.rect(lx + 1, 30, 3, 4, GOLD_LIGHT)
    pbase.save_2x(str(out_dir / 'pergola_base.png'))
    pover.save_2x(str(out_dir / 'pergola_overhang.png'))

    # 9.3 Animated Waterwheel Aerator (4 frames x 32x32 logical -> 256x64 px)
    aw = PixelCanvas(128, 32, TRANSPARENT)
    for f in range(4):
        ox = f * 32
        cx, cy = ox + 16, 16
        # Swirling white water foam ring
        aw.ellipse(cx, cy + 3, 12, 8, WATER_SHALLOW)
        aw.ellipse(cx, cy + 3, 9, 6, WATER_GLINT)
        aw.ellipse(cx, cy + 3, 6, 4, WATER_FOAM)
        # Floating timber pontoons
        aw.rect(ox + 3, 12, 4, 12, INK_WOOD)
        aw.rect(ox + 4, 13, 2, 10, WOOD_HI)
        aw.rect(ox + 25, 12, 4, 12, INK_WOOD)
        aw.rect(ox + 26, 13, 2, 10, WOOD_HI)
        # Rotating axle & paddles (phase shifts across 4 frames!)
        aw.rect(ox + 6, 15, 20, 3, STONE_DARK)
        aw.hline(ox + 6, 15, 20, METAL_HI)
        for p_idx in range(4):
            ang = (f * 22.5 + p_idx * 90) * math.pi / 180.0
            dy = int(round(math.sin(ang) * 7))
            aw.rect(ox + 10, 15 + dy, 12, 3, INK_WOOD)
            aw.hline(ox + 11, 16 + dy, 10, WOOD_LIGHT if dy <= 0 else WATER_FOAM)
        # Flying water droplets
        for d in range(5):
            ang = (f * 45 + d * 72) * math.pi / 180.0
            dx = int(round(math.cos(ang) * (9 + (d % 3) * 2)))
            dy = int(round(math.sin(ang) * (6 + (d % 2) * 2)))
            aw.dot(cx + dx, cy + dy, WATER_FOAM)
    aw.save_2x(str(out_dir / 'waterwheel_aerator.png'))

    # 9.4 Floating Duck House (44x38 logical -> 88x76 px)
    dh = PixelCanvas(44, 38, TRANSPARENT)
    dh.ellipse(22, 33, 20, 4, WATER_GLINT)
    dh.rect(4, 24, 36, 9, INK_WOOD)
    for py in (25, 28, 31):
        dh.hline(5, py, 34, WOOD_LIGHT)
    dh.rect(10, 12, 24, 15, INK_WOOD)
    dh.rect(12, 13, 20, 13, WALL_BASE)
    dh.rect(18, 18, 8, 9, WOOD_DEEP)
    dh.tiled_roof(8, 4, 28, 10, SAGE_HI, SAGE_LIGHT, SAGE_BASE, SAGE_MID, SAGE_DARK, ink=INK_OLIVE)
    dh.rect(16, 27, 12, 5, WOOD_HI)
    dh.save_2x(str(out_dir / 'duck_house.png'))

    # 9.5 Vietnamese Conical-Hat Scarecrow (Bù Nhìn Nón Lá, 24x34 logical -> 48x68 px)
    sc = PixelCanvas(24, 34, TRANSPARENT)
    sc.ellipse(12, 32, 7, 2, SHADOW_SOFT)
    # Bamboo cross post
    sc.rect(11, 10, 2, 22, WOOD_DARK)
    sc.vline(11, 10, 22, WOOD_BASE)
    sc.rect(2, 15, 20, 2, WOOD_DARK)
    sc.hline(3, 15, 18, WOOD_LIGHT)
    # Straw hand tufts
    for sx in (1, 20):
        sc.rect(sx, 14, 3, 4, GOLD_BASE)
        sc.dot(sx + 1, 15, GOLD_HI)
    # Cozy plaid farmer shirt
    sc.rect(7, 14, 10, 11, BARN_DARK)
    sc.rect(8, 15, 8, 9, BARN_LIGHT)
    sc.vline(10, 15, 9, GOLD_LIGHT)
    sc.vline(14, 15, 9, GOLD_LIGHT)
    sc.hline(8, 19, 8, BARN_MID)
    # Burlap head
    sc.ellipse(12, 11, 4, 4, WOOD_DARK)
    sc.ellipse(12, 11, 3, 3, SAND_BASE)
    sc.dot(11, 11, INK_WOOD)
    sc.dot(13, 11, INK_WOOD)
    # Iconic Vietnamese conical Nón Lá hat!
    for r in range(7):
        sc.hline(12 - r - 2, 2 + r, (r + 2) * 2 + 1, WOOD_DARK)
        if r >= 1:
            sc.hline(12 - r - 1, 2 + r, (r + 1) * 2 + 1, GOLD_LIGHT if r % 2 else GOLD_BASE)
    sc.dot(12, 2, GOLD_HI)
    sc.save_2x(str(out_dir / 'scarecrow.png'))

    # 9.6 Beehives (3 frames: empty stand / active / honey-ready, 24x28 each -> 144x56 px)
    bh = PixelCanvas(72, 28, TRANSPARENT)
    for f in range(3):
        ox = f * 24
        bh.ellipse(ox + 12, 25, 9, 2, SHADOW_SOFT)
        # Timber stand
        bh.rect(ox + 5, 20, 3, 6, INK_WOOD)
        bh.rect(ox + 16, 20, 3, 6, INK_WOOD)
        bh.rect(ox + 4, 18, 16, 3, INK_WOOD)
        bh.hline(ox + 5, 19, 14, WOOD_HI)
        if f >= 1:
            # Tiered Langstroth hive boxes
            bh.rect(ox + 5, 8, 14, 11, INK_WOOD)
            bh.rect(ox + 6, 9, 12, 9, GOLD_BASE)
            bh.hline(ox + 6, 13, 12, WOOD_MID)
            bh.hline(ox + 6, 9, 12, GOLD_HI)
            bh.rect(ox + 9, 16, 6, 2, WOOD_DEEP)  # bee entrance slot
            # Pitched wooden hive lid
            bh.tiled_roof(ox + 4, 3, 16, 5, WOOD_HI, WOOD_LIGHT, WOOD_BASE, WOOD_MID, WOOD_DARK, ink=INK_WOOD)
        if f == 2:
            # Dripping golden honey & bright ready sparkles!
            bh.rect(ox + 10, 17, 4, 3, GOLD_LIGHT)
            bh.dot(ox + 11, 20, GOLD_HI)
            bh.dot(ox + 13, 19, ORANGE_BASE)
            # Ready sparkle star above hive
            bh.dot(ox + 18, 3, GOLD_HI)
            bh.dot(ox + 18, 1, GOLD_LIGHT)
            bh.dot(ox + 18, 5, GOLD_LIGHT)
            bh.dot(ox + 16, 3, GOLD_LIGHT)
            bh.dot(ox + 20, 3, GOLD_LIGHT)
    bh.save_2x(str(out_dir / 'beehive.png'))

    # 9.7 Basic & Gold Sprinklers (4-frame spinning spray each, 20x20 -> 160x40 px)
    for kind, body_hi, body_base, body_dark in [
        ('sprinkler_basic', METAL_HI, METAL_BASE, METAL_DARK),
        ('sprinkler_gold', GOLD_HI, GOLD_BASE, GOLD_DARK),
    ]:
        sp = PixelCanvas(80, 20, TRANSPARENT)
        for f in range(4):
            ox = f * 20
            cx, cy = ox + 10, 12
            sp.ellipse(cx, cy + 3, 5, 2, SHADOW_SOFT)
            sp.rect(cx - 2, cy - 2, 4, 6, body_dark)
            sp.rect(cx - 1, cy - 1, 2, 4, body_base)
            sp.rect(cx - 3, cy - 4, 6, 3, body_dark)
            sp.hline(cx - 2, cy - 3, 4, body_hi)
            # Crisp pixel spray droplets rotating across 4 frames
            for s in range(4):
                ang = (f * 22.5 + s * 90) * math.pi / 180.0
                for dist in (5, 8):
                    dx = int(round(math.cos(ang) * dist))
                    dy = int(round(math.sin(ang) * dist * 0.65)) - 2
                    sp.dot(cx + dx, cy + dy, WATER_FOAM if dist == 5 else WATER_GLINT)
        sp.save_2x(str(out_dir / f'{kind}.png'))

    # 9.8 Rustic Farm Lantern Post (16x34 logical -> 32x68 px)
    lp = PixelCanvas(16, 34, TRANSPARENT)
    lp.ellipse(8, 32, 4, 2, SHADOW_SOFT)
    lp.rect(6, 6, 4, 26, INK_WOOD)
    lp.vline(7, 7, 24, WOOD_BASE)
    lp.vline(8, 7, 24, WOOD_HI)
    lp.rect(6, 5, 8, 3, INK_WOOD)
    lp.hline(7, 6, 6, WOOD_HI)
    lp.vline(12, 8, 2, INK_WOOD)
    lp.rect(10, 10, 5, 7, INK_WOOD)
    lp.rect(11, 11, 3, 5, GOLD_LIGHT)
    lp.dot(12, 12, GOLD_HI)
    lp.save_2x(str(out_dir / 'farm_lantern_post.png'))

    # 9.9 Garden Bench, Tractor, Flower Cart, Hay Bales, Produce Crates
    # Bench (32x20 -> 64x40)
    bn = PixelCanvas(32, 20, TRANSPARENT)
    bn.ellipse(16, 18, 13, 2, SHADOW_SOFT)
    for lx in (4, 25):
        bn.rect(lx, 7, 3, 11, INK_WOOD)
    bn.rect(3, 6, 26, 5, INK_WOOD)
    bn.rect(4, 7, 24, 3, WOOD_LIGHT)
    bn.hline(4, 7, 24, WOOD_HI)
    bn.rect(3, 12, 26, 4, INK_WOOD)
    bn.rect(4, 13, 24, 2, WOOD_BASE)
    bn.save_2x(str(out_dir / 'garden_bench.png'))

    # Classic Red Tractor (44x32 -> 88x64)
    tr = PixelCanvas(44, 32, TRANSPARENT)
    tr.ellipse(22, 29, 19, 3, SHADOW_SOFT)
    # Rear big tire
    tr.ellipse(11, 21, 7, 8, INK_STONE)
    tr.ellipse(11, 21, 5, 6, STONE_DARK)
    tr.ellipse(11, 21, 3, 3, GOLD_BASE)
    tr.dot(10, 20, GOLD_HI)
    # Front tire
    tr.ellipse(35, 24, 5, 5, INK_STONE)
    tr.ellipse(35, 24, 3, 3, STONE_DARK)
    tr.dot(35, 24, GOLD_BASE)
    # Red chassis & engine hood
    tr.rect(15, 13, 22, 11, BARN_DARK)
    tr.rect(16, 14, 20, 9, BARN_LIGHT)
    tr.hline(17, 14, 18, BARN_HI)
    tr.rect(35, 15, 3, 8, STONE_DARK)
    # Exhaust pipe & seat & steering wheel
    tr.rect(30, 4, 3, 10, STONE_DARK)
    tr.vline(31, 4, 10, METAL_HI)
    tr.rect(11, 9, 6, 5, WOOD_DEEP)
    tr.rect(21, 8, 2, 6, STONE_DARK)
    tr.hline(19, 7, 6, STONE_DARK)
    tr.save_2x(str(out_dir / 'tractor.png'))

    # Flower Cart (48x44 -> 96x88)
    fc = PixelCanvas(48, 44, TRANSPARENT)
    fc.ellipse(24, 41, 20, 3, SHADOW_SOFT)
    for wx in (12, 36):
        fc.ellipse(wx, 37, 5, 5, INK_WOOD)
        fc.ellipse(wx, 37, 3, 3, WOOD_LIGHT)
        fc.dot(wx, 37, WOOD_DARK)
    fc.rect(5, 24, 38, 12, INK_WOOD)
    fc.rect(6, 25, 36, 10, WOOD_BASE)
    fc.hline(6, 28, 36, WOOD_LIGHT)
    # Potted blooms on cart
    for px, col in [(10, PINK_LIGHT), (18, GOLD_LIGHT), (26, PURPLE_HI), (34, RED_HI)]:
        fc.rect(px, 21, 6, 4, TERRA_BASE)
        fc.foliage_puff(px + 3, 18, 4, 3, seed=px, bloom_cols=[col])
    # Awning posts & striped canopy
    for px in (6, 40):
        fc.rect(px, 11, 2, 14, WOOD_DARK)
    fc.rect(3, 5, 42, 8, INK_ROOF)
    for sx in range(4, 44, 5):
        fc.rect(sx, 6, min(5, 44 - sx), 6, PINK_BASE if ((sx - 4) // 5) % 2 else WALL_HI)
    fc.save_2x(str(out_dir / 'flower_cart.png'))

    # Stacked Hay Bales (32x24 -> 64x48)
    hb = PixelCanvas(32, 24, TRANSPARENT)
    hb.ellipse(16, 21, 14, 3, SHADOW_SOFT)
    for bx, by in [(2, 11), (16, 11), (9, 4)]:
        hb.rect(bx, by, 14, 10, INK_WOOD)
        hb.rect(bx + 1, by + 1, 12, 8, GOLD_BASE)
        hb.hline(bx + 1, by + 1, 12, GOLD_HI)
        hb.hline(bx + 1, by + 8, 12, GOLD_DARK)
        hb.vline(bx + 4, by + 1, 8, WOOD_DARK)
        hb.vline(bx + 10, by + 1, 8, WOOD_DARK)
    hb.save_2x(str(out_dir / 'hay_bales.png'))

    # Produce Crates & Rice Sacks (32x22 -> 64x44)
    pc = PixelCanvas(32, 22, TRANSPARENT)
    pc.ellipse(16, 20, 14, 2, SHADOW_SOFT)
    # Left tomato crate
    pc.rect(2, 9, 13, 11, INK_WOOD)
    pc.rect(3, 10, 11, 9, WOOD_BASE)
    for tx in (5, 8, 11):
        pc.ellipse(tx, 9, 2, 2, RED_BASE)
        pc.dot(tx, 8, RED_HI)
    # Right burlap rice sack
    pc.ellipse(23, 15, 6, 5, INK_WOOD)
    pc.ellipse(23, 15, 5, 4, SAND_BASE)
    pc.rect(21, 8, 4, 3, SAND_EDGE)
    pc.hline(21, 10, 4, RED_BASE)
    pc.save_2x(str(out_dir / 'produce_crates.png'))


# =============================================================================
# 10. LUSH WOODLAND TREES & 4 PERENNIAL ORCHARD FRUIT TREES (4 STATES EACH)
# =============================================================================


def draw_tree_trunk(c: PixelCanvas, cx: int, base_y: int, h_trunk: int = 16, w_trunk: int = 6) -> None:
    c.ellipse(cx, base_y - 1, 12, 4, SHADOW_SOFT)
    c.rect(cx - w_trunk // 2, base_y - h_trunk, w_trunk, h_trunk, INK_WOOD)
    c.rect(cx - w_trunk // 2 + 1, base_y - h_trunk, w_trunk - 2, h_trunk - 1, WOOD_MID)
    c.vline(cx - w_trunk // 2 + 1, base_y - h_trunk + 1, h_trunk - 3, WOOD_LIGHT)
    # Root flare
    c.hline(cx - w_trunk // 2 - 2, base_y - 2, w_trunk + 4, WOOD_DARK)


def build_foliage_and_orchard(out_dir: Path) -> None:
    # 10.1 Woodland Oak Tree (48x56 logical -> 96x112 px)
    oak = PixelCanvas(48, 56, TRANSPARENT)
    draw_tree_trunk(oak, 24, 54, 18, 6)
    for cx, cy, rx, ry, sd in [(16, 30, 10, 9, 1), (32, 30, 10, 9, 2), (24, 22, 13, 11, 3), (24, 14, 10, 8, 4)]:
        oak.foliage_puff(cx, cy, rx, ry, seed=sd)
    oak.save_2x(str(out_dir / 'oak_tree.png'))

    # 10.2 Pink Blossom Tree (48x56 logical -> 96x112 px)
    bl = PixelCanvas(48, 56, TRANSPARENT)
    draw_tree_trunk(bl, 24, 54, 18, 6)
    pink_ramp = (PINK_HI, PINK_LIGHT, PINK_BASE, PINK_MID, PINK_DARK)
    for cx, cy, rx, ry, sd in [(16, 30, 10, 9, 11), (32, 30, 10, 9, 12), (24, 22, 13, 11, 13), (24, 14, 10, 8, 14)]:
        bl.foliage_puff(cx, cy, rx, ry, seed=sd, ramp=pink_ramp, bloom_cols=[WALL_HI, PINK_HI])
    bl.save_2x(str(out_dir / 'blossom_tree.png'))

    # 10.3 Southern Vietnam Coconut Palm (44x60 logical -> 88x120 px)
    cp = PixelCanvas(44, 60, TRANSPARENT)
    cp.ellipse(22, 57, 10, 3, SHADOW_SOFT)
    # Gently curved segmented trunk
    for i in range(34):
        tx = int(22 + math.sin(i * 0.08) * 3)
        ty = 56 - i
        w_seg = 5 if i < 6 else 4
        cp.rect(tx - w_seg // 2, ty, w_seg, 2, INK_WOOD)
        cp.hline(tx - w_seg // 2 + 1, ty, w_seg - 2, WOOD_LIGHT if i % 4 == 0 else WOOD_BASE)
    # 6 lush arching fronds
    frond_dirs = [(-14, 4), (-16, -4), (-9, -12), (9, -12), (16, -4), (14, 4)]
    top_x, top_y = 24, 22
    for dx, dy in frond_dirs:
        for step in range(1, 13):
            t = step / 12.0
            fx = int(top_x + dx * t)
            fy = int(top_y + dy * t + (t * t) * 7)
            cp.rect(fx - 2, fy - 1, 4, 3, LEAF_MID if t > 0.6 else LEAF_BASE)
            cp.hline(fx - 1, fy - 1, 2, LEAF_HI)
    # Cluster of green coconuts
    for cx_c, cy_c in [(22, 24), (25, 24), (23, 26)]:
        cp.ellipse(cx_c, cy_c, 2, 2, LEAF_DARK)
        cp.dot(cx_c, cy_c - 1, LEAF_LIGHT)
    cp.save_2x(str(out_dir / 'coconut_palm.png'))

    # 10.4 Tropical Bamboo Clump (36x48 logical -> 72x96 px)
    bm = PixelCanvas(36, 48, TRANSPARENT)
    bm.ellipse(18, 46, 12, 3, SHADOW_SOFT)
    for sx, top_y in [(10, 12), (15, 6), (20, 9), (25, 14)]:
        bm.rect(sx, top_y, 3, 45 - top_y, BAMBOO_DARK)
        bm.vline(sx + 1, top_y, 44 - top_y, BAMBOO_HI)
        for ny in range(top_y + 5, 44, 7):
            bm.hline(sx, ny, 3, INK_LEAF)
    for lx, ly, rx, ry, sd in [(12, 16, 8, 5, 41), (22, 12, 9, 6, 42), (18, 22, 10, 5, 43)]:
        bm.foliage_puff(lx, ly, rx, ry, seed=sd)
    bm.save_2x(str(out_dir / 'bamboo_cluster.png'))

    # 10.5 Banana Clump (36x42 logical -> 72x84 px)
    bn = PixelCanvas(36, 42, TRANSPARENT)
    bn.ellipse(18, 40, 11, 3, SHADOW_SOFT)
    for sx, top_y in [(13, 20), (21, 17)]:
        bn.rect(sx, top_y, 4, 39 - top_y, LEAF_DARK)
        bn.vline(sx + 1, top_y, 38 - top_y, LEAF_LIGHT)
        # Broad banana leaves
        for dx, dy in [(-10, -3), (-7, -9), (7, -9), (10, -3)]:
            for st in range(1, 10):
                t = st / 9.0
                fx = int(sx + 2 + dx * t)
                fy = int(top_y + dy * t + t * t * 5)
                bn.rect(fx - 2, fy - 1, 4, 3, LEAF_BASE)
                bn.hline(fx - 1, fy - 1, 2, LEAF_HI)
    # Hanging yellow banana bunch
    bn.rect(18, 24, 4, 6, GOLD_BASE)
    bn.vline(19, 24, 5, GOLD_HI)
    bn.save_2x(str(out_dir / 'banana_clump.png'))

    # 10.6 PERENNIAL ORCHARD FRUIT TREES ATLAS
    # 4 species rows (tree_mango, tree_orange, tree_pomelo, tree_durian) x 4 cols (sapling, growing, blossoming, fruit_ready)
    # Frame size: 48x56 logical (96x112 px) -> sheet 192x224 logical -> 384x448 px
    fw, fh = 48, 56
    orchard = PixelCanvas(fw * 4, fh * 4, TRANSPARENT)

    species_specs = [
        # (name, bloom_col, fruit_fn)
        ('tree_mango', GOLD_LIGHT, 'mango'),
        ('tree_orange', WALL_HI, 'orange'),
        ('tree_pomelo', WALL_HI, 'pomelo'),
        ('tree_durian', GOLD_HI, 'durian'),
    ]
    fruit_spots = [(14, 29), (22, 23), (31, 27), (18, 17), (28, 17), (24, 32)]

    for row, (_name, bloom_col, kind) in enumerate(species_specs):
        oy = row * fh
        for col in range(4):
            ox = col * fw
            t = PixelCanvas(fw, fh, TRANSPARENT)
            if col == 0:
                # Sapling (cute staked young fruit sapling)
                t.ellipse(24, 52, 6, 2, SHADOW_SOFT)
                t.rect(20, 42, 2, 10, WOOD_DARK)  # bamboo stake
                t.rect(23, 38, 2, 14, WOOD_MID)
                t.foliage_puff(24, 34, 6, 5, seed=row * 10 + 1)
            elif col == 1:
                # Growing medium tree
                draw_tree_trunk(t, 24, 54, 14, 5)
                t.foliage_puff(19, 34, 8, 7, seed=row * 10 + 2)
                t.foliage_puff(29, 34, 8, 7, seed=row * 10 + 3)
                t.foliage_puff(24, 26, 10, 8, seed=row * 10 + 4)
            else:
                # Mature lush tree (col 2 = blossoming, col 3 = fruit_ready!)
                draw_tree_trunk(t, 24, 54, 18, 6)
                blooms = [bloom_col, PINK_HI] if col == 2 else None
                for cx, cy, rx, ry, sd in [
                    (15, 30, 10, 9, row * 20 + 1),
                    (33, 30, 10, 9, row * 20 + 2),
                    (24, 22, 13, 11, row * 20 + 3),
                    (24, 14, 10, 8, row * 20 + 4),
                ]:
                    t.foliage_puff(cx, cy, rx, ry, seed=sd, bloom_cols=blooms)

                if col == 3:
                    for fx, fy in fruit_spots:
                        if kind == 'mango':
                            # Drooping golden-orange mango teardrop
                            t.ellipse(fx, fy + 1, 3, 4, INK_WOOD)
                            t.ellipse(fx, fy, 2, 3, ORANGE_BASE)
                            t.rect(fx - 1, fy - 2, 2, 2, GOLD_HI)
                            t.dot(fx, fy - 3, LEAF_DARK)
                        elif kind == 'orange':
                            # Juicy bright tangerine orange
                            t.ellipse(fx, fy, 3, 3, INK_ROOF)
                            t.ellipse(fx, fy, 2, 2, ORANGE_BASE)
                            t.dot(fx - 1, fy - 1, ORANGE_HI)
                            t.dot(fx, fy - 3, LEAF_HI)
                        elif kind == 'pomelo':
                            # Iconic Bien Hoa Bưởi Tân Triều (large pear-shaped yellow-green pomelo!)
                            t.ellipse(fx, fy + 1, 4, 4, INK_LEAF)
                            t.ellipse(fx, fy + 1, 3, 3, BAMBOO_BASE)
                            t.ellipse(fx - 1, fy, 2, 2, BAMBOO_HI)
                            t.dot(fx, fy - 3, WOOD_DARK)
                        elif kind == 'durian':
                            # Unmistakable spiky olive-gold durian!
                            t.ellipse(fx, fy + 1, 4, 4, INK_OLIVE)
                            t.ellipse(fx, fy + 1, 3, 3, BAMBOO_MID)
                            t.dot(fx - 1, fy, GOLD_LIGHT)
                            t.dot(fx + 1, fy + 2, GOLD_BASE)
                            # Crisp pixel spikes around perimeter
                            for sx_d, sy_d in [(-3, 0), (3, 0), (0, -3), (0, 4), (-2, 3), (2, -2)]:
                                t.dot(fx + sx_d, fy + 1 + sy_d, GOLD_HI)
                    # Subtle harvest glint
                    for gx, gy in [(12, 18), (35, 22)]:
                        t.dot(gx, gy, GOLD_HI)
                        t.dot(gx - 1, gy, GOLD_LIGHT)
                        t.dot(gx + 1, gy, GOLD_LIGHT)
                        t.dot(gx, gy - 1, GOLD_LIGHT)
                        t.dot(gx, gy + 1, GOLD_LIGHT)
            orchard.paste(t, ox, oy)

    orchard.save_2x(str(out_dir / 'orchard_trees.png'))


def run() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    b_dir = repo_root / 'apps/web/public/farm/buildings'
    f_dir = repo_root / 'apps/web/public/farm/foliage'
    b_dir.mkdir(parents=True, exist_ok=True)
    f_dir.mkdir(parents=True, exist_ok=True)

    build_farmhouse(b_dir)
    build_shop_bac_sau(b_dir)
    build_silo_barn(b_dir)
    build_artisan_mill(b_dir)
    build_greenhouse(b_dir)
    build_welcome_arch(b_dir)
    build_order_and_shipping(b_dir)
    build_animal_shelters(b_dir)
    build_props_and_landmarks(b_dir)
    build_foliage_and_orchard(f_dir)

    print(f'Generated modular buildings/props in {b_dir} and foliage/orchard in {f_dir}')


if __name__ == '__main__':
    run()

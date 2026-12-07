#!/usr/bin/env python3
"""
Master 32x32 Pixel-Art Tileset Atlas Generator for Cozy Bien Hoa Expanded Farm.

Authors every tile on a 16x16 logical pixel grid, then exports strictly 2x NEAREST
to apps/web/public/farm/tilesets/farm_master_tileset.png (512x256, 16 cols x 8 rows)
plus scripts/farm-art/tileset_gids.json for build_farm_map.py and Phaser animation.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from palette import (
    BAMBOO_BASE,
    BAMBOO_DARK,
    BAMBOO_HI,
    BAMBOO_MID,
    GLASS_BASE,
    GLASS_HI,
    GOLD_BASE,
    GOLD_HI,
    GOLD_LIGHT,
    GOLD_MID,
    GRASS_BASE,
    GRASS_DEEP,
    GRASS_HI,
    GRASS_MID,
    GRASS_SHADE,
    GRASS_SUN,
    INK_LEAF,
    INK_OLIVE,
    INK_STONE,
    INK_WATER,
    INK_WOOD,
    LEAF_BASE,
    LEAF_DARK,
    LEAF_HI,
    LEAF_LIGHT,
    LEAF_MID,
    MUD_BASE,
    MUD_DARK,
    MUD_LIGHT,
    ORANGE_BASE,
    PINK_BASE,
    PINK_HI,
    PINK_LIGHT,
    PINK_MID,
    PURPLE_BASE,
    PURPLE_HI,
    PURPLE_MID,
    RED_BASE,
    SAND_BASE,
    SAND_EDGE,
    SAND_HI,
    SAND_MID,
    SAND_SHADOW,
    SOIL_BASE,
    SOIL_DARK,
    SOIL_HI,
    SOIL_MID,
    STONE_BASE,
    STONE_DARK,
    STONE_HI,
    STONE_LIGHT,
    STONE_MID,
    STONE_MORTAR,
    TERRA_BASE,
    TERRA_HI,
    TRANSPARENT,
    WALL_BASE,
    WALL_HI,
    WATER_BASE,
    WATER_DEEP,
    WATER_FOAM,
    WATER_GLINT,
    WATER_MID,
    WATER_SHALLOW,
    WET_BASE,
    WET_DARK,
    WET_HI,
    WET_MID,
    WOOD_BASE,
    WOOD_DARK,
    WOOD_DEEP,
    WOOD_HI,
    WOOD_LIGHT,
    WOOD_MID,
    PixelCanvas,
    Rng,
)

COLS = 16
ROWS = 8
TILE_LOGICAL = 16
TILE_PX = 32


def tile_origin(gid: int) -> tuple[int, int]:
    idx = gid - 1
    return (idx % COLS) * TILE_LOGICAL, (idx // COLS) * TILE_LOGICAL


def paint_meadow_base(c: PixelCanvas, ox: int, oy: int, seed: int) -> None:
    rng = Rng(seed)
    c.rect(ox, oy, 16, 16, GRASS_BASE)
    # Soft organic tonal mottling (no harsh border breaks)
    for y in range(16):
        for x in range(16):
            r = rng.next()
            if r < 0.14:
                c.dot(ox + x, oy + y, GRASS_SUN)
            elif r < 0.25:
                c.dot(ox + x, oy + y, GRASS_MID)


def paint_grass_blade(c: PixelCanvas, x: int, y: int, bright: bool = True) -> None:
    c.dot(x, y, GRASS_SHADE)
    c.dot(x, y - 1, GRASS_SUN if bright else GRASS_MID)
    c.dot(x + 1, y, GRASS_HI if bright else GRASS_SUN)


def build_row0_meadow_and_grounds(atlas: PixelCanvas) -> dict[str, int]:
    gids: dict[str, int] = {}

    # GID 1: Clean meadow grass A
    ox, oy = tile_origin(1)
    paint_meadow_base(atlas, ox, oy, 101)
    paint_grass_blade(atlas, ox + 3, oy + 5, True)
    paint_grass_blade(atlas, ox + 11, oy + 12, False)
    gids['GRASS_1'] = 1

    # GID 2: Clean meadow grass B
    ox, oy = tile_origin(2)
    paint_meadow_base(atlas, ox, oy, 202)
    paint_grass_blade(atlas, ox + 7, oy + 4, False)
    paint_grass_blade(atlas, ox + 13, oy + 9, True)
    paint_grass_blade(atlas, ox + 2, oy + 13, True)
    gids['GRASS_2'] = 2

    # GID 3: Sunlit meadow tuft
    ox, oy = tile_origin(3)
    paint_meadow_base(atlas, ox, oy, 303)
    for bx, by in [(4, 6), (5, 7), (10, 11), (12, 4)]:
        atlas.dot(ox + bx, oy + by, GRASS_SHADE)
        atlas.dot(ox + bx, oy + by - 1, GRASS_HI)
        atlas.dot(ox + bx + 1, oy + by - 1, GRASS_SUN)
    gids['GRASS_TUFT'] = 3

    # GID 4: Clover patch
    ox, oy = tile_origin(4)
    paint_meadow_base(atlas, ox, oy, 404)
    for cx, cy in [(4, 5), (10, 10), (12, 4)]:
        atlas.dot(ox + cx, oy + cy, GRASS_DEEP)
        atlas.dot(ox + cx - 1, oy + cy, LEAF_LIGHT)
        atlas.dot(ox + cx + 1, oy + cy, LEAF_LIGHT)
        atlas.dot(ox + cx, oy + cy - 1, LEAF_HI)
    gids['GRASS_CLOVER'] = 4

    # GID 5: White & gold daisy cluster
    ox, oy = tile_origin(5)
    paint_meadow_base(atlas, ox, oy, 505)
    for fx, fy in [(4, 5), (11, 10), (7, 12)]:
        atlas.dot(ox + fx, oy + fy + 1, GRASS_SHADE)
        atlas.dot(ox + fx - 1, oy + fy, WALL_HI)
        atlas.dot(ox + fx + 1, oy + fy, WALL_HI)
        atlas.dot(ox + fx, oy + fy - 1, WALL_HI)
        atlas.dot(ox + fx, oy + fy, GOLD_BASE)
    gids['GRASS_DAISY'] = 5

    # GID 6: Pink & lavender wildflower meadow
    ox, oy = tile_origin(6)
    paint_meadow_base(atlas, ox, oy, 606)
    for fx, fy, col in [(5, 5, PINK_LIGHT), (11, 6, PURPLE_HI), (8, 12, GOLD_LIGHT)]:
        atlas.dot(ox + fx, oy + fy + 1, LEAF_MID)
        atlas.dot(ox + fx - 1, oy + fy, col)
        atlas.dot(ox + fx + 1, oy + fy, col)
        atlas.dot(ox + fx, oy + fy - 1, col)
        atlas.dot(ox + fx, oy + fy, GOLD_HI)
    gids['GRASS_WILDFLOWER'] = 6

    # GID 7..9: Pasture turf (cattle & goat meadows)
    for i, name in enumerate(['PASTURE_1', 'PASTURE_2', 'PASTURE_CLOVER']):
        gid = 7 + i
        ox, oy = tile_origin(gid)
        rng = Rng(700 + i * 31)
        atlas.rect(ox, oy, 16, 16, GRASS_SUN)
        for y in range(16):
            for x in range(16):
                r = rng.next()
                if r < 0.22:
                    atlas.dot(ox + x, oy + y, GRASS_BASE)
                elif r < 0.30:
                    atlas.dot(ox + x, oy + y, GRASS_HI)
        if i == 1:
            paint_grass_blade(atlas, ox + 5, oy + 7, True)
            paint_grass_blade(atlas, ox + 11, oy + 12, True)
        elif i == 2:
            for fx, fy in [(4, 6), (11, 11)]:
                atlas.dot(ox + fx, oy + fy, LEAF_BASE)
                atlas.dot(ox + fx, oy + fy - 1, WALL_HI)
                atlas.dot(ox + fx + 1, oy + fy - 1, GOLD_LIGHT)
        gids[name] = gid

    # GID 10..12: Pen straw-earth (poultry & pig enclosures)
    for i, name in enumerate(['PEN_DIRT_1', 'PEN_DIRT_2', 'PEN_STRAW']):
        gid = 10 + i
        ox, oy = tile_origin(gid)
        rng = Rng(1000 + i * 19)
        atlas.rect(ox, oy, 16, 16, SAND_MID)
        for y in range(16):
            for x in range(16):
                r = rng.next()
                if r < 0.20:
                    atlas.dot(ox + x, oy + y, SAND_BASE)
                elif r < 0.32:
                    atlas.dot(ox + x, oy + y, SAND_EDGE)
        if i == 2:
            # Scattered crisp straw stalks
            for sx, sy in [(2, 4), (9, 3), (5, 11), (11, 13)]:
                atlas.hline(ox + sx, oy + sy, 3, GOLD_LIGHT)
                atlas.dot(ox + sx + 1, oy + sy + 1, GOLD_MID)
        gids[name] = gid

    # GID 13..14: Organic Mud Wallow tiles (for pig pen — seamless center + feathered rim)
    ox, oy = tile_origin(13)
    atlas.rect(ox, oy, 16, 16, MUD_BASE)
    atlas.rect(ox + 2, oy + 3, 12, 10, MUD_DARK)
    atlas.hline(ox + 4, oy + 5, 5, MUD_LIGHT)
    atlas.hline(ox + 8, oy + 11, 4, SAND_EDGE)
    gids['MUD_CENTER'] = 13

    ox, oy = tile_origin(14)
    t = PixelCanvas(16, 16, SAND_MID)
    t.ellipse(8, 8, 7, 6, MUD_LIGHT)
    t.ellipse(8, 8, 6, 5, MUD_BASE)
    t.ellipse(8, 8, 4, 3, MUD_DARK)
    t.hline(5, 6, 4, SAND_HI)
    atlas.paste(t, ox, oy)
    gids['MUD_PUDDLE'] = 14

    # GID 15: Gravel garden surround (warm crushed limestone)
    ox, oy = tile_origin(15)
    rng = Rng(1500)
    atlas.rect(ox, oy, 16, 16, STONE_BASE)
    for y in range(16):
        for x in range(16):
            r = rng.next()
            if r < 0.22:
                atlas.dot(ox + x, oy + y, STONE_LIGHT)
            elif r < 0.38:
                atlas.dot(ox + x, oy + y, STONE_MID)
            elif r < 0.44:
                atlas.dot(ox + x, oy + y, STONE_HI)
    gids['GRAVEL_GARDEN'] = 15

    # GID 16: Lush dark orchard grass (rich shade under fruit trees)
    ox, oy = tile_origin(16)
    rng = Rng(1600)
    atlas.rect(ox, oy, 16, 16, GRASS_MID)
    for y in range(16):
        for x in range(16):
            r = rng.next()
            if r < 0.22:
                atlas.dot(ox + x, oy + y, GRASS_BASE)
            elif r < 0.34:
                atlas.dot(ox + x, oy + y, GRASS_SHADE)
    paint_grass_blade(atlas, ox + 4, oy + 6, False)
    paint_grass_blade(atlas, ox + 11, oy + 12, False)
    gids['ORCHARD_GRASS'] = 16

    return gids


def build_row1_sandy_autotile(atlas: PixelCanvas) -> dict[str, int]:
    """Row 1 (GIDs 17..32): 4-bit autotiled sandy lane (mask: N=1, E=2, S=4, W=8)."""
    gids: dict[str, int] = {}
    for mask in range(16):
        gid = 17 + mask
        ox, oy = tile_origin(gid)
        n = bool(mask & 1)
        e = bool(mask & 2)
        s = bool(mask & 4)
        w = bool(mask & 8)

        rng = Rng(2000 + mask * 17)
        # Fill transparent outside exposed edges so it layers cleanly over Ground_Base!
        x0 = 0 if w else 2
        x1 = 16 if e else 14
        y0 = 0 if n else 2
        y1 = 16 if s else 14

        # Base sandy fill
        atlas.rect(ox + x0, oy + y0, x1 - x0, y1 - y0, SAND_BASE)

        # Warm gravel grain inside
        for py in range(y0 + 1, y1 - 1):
            for px in range(x0 + 1, x1 - 1):
                r = rng.next()
                if r < 0.14:
                    atlas.dot(ox + px, oy + py, SAND_HI)
                elif r < 0.28:
                    atlas.dot(ox + px, oy + py, SAND_MID)

        # Crisp limestone/cobble curb along exposed edges
        if not n:
            for px in range(x0, x1):
                atlas.dot(ox + px, oy + y0 - 1, GRASS_SHADE)
                atlas.dot(ox + px, oy + y0, STONE_LIGHT if px % 4 != 0 else STONE_MORTAR)
                atlas.dot(ox + px, oy + y0 + 1, SAND_MID)
        if not s:
            for px in range(x0, x1):
                atlas.dot(ox + px, oy + y1 - 1, STONE_BASE if px % 4 != 0 else STONE_MORTAR)
                atlas.dot(ox + px, oy + y1, SAND_SHADOW)
        if not w:
            for py in range(y0, y1):
                atlas.dot(ox + x0 - 1, oy + py, GRASS_SHADE)
                atlas.dot(ox + x0, oy + py, STONE_LIGHT if py % 4 != 0 else STONE_MORTAR)
                atlas.dot(ox + x0 + 1, oy + py, SAND_MID)
        if not e:
            for py in range(y0, y1):
                atlas.dot(ox + x1 - 1, oy + py, STONE_BASE if py % 4 != 0 else STONE_MORTAR)
                atlas.dot(ox + x1, oy + py, SAND_SHADOW)

        # Soften exposed outer corners
        if not n and not w:
            atlas.dot(ox + x0 - 1, oy + y0 - 1, TRANSPARENT)
            atlas.dot(ox + x0, oy + y0, STONE_HI)
        if not n and not e:
            atlas.dot(ox + x1, oy + y0 - 1, TRANSPARENT)
            atlas.dot(ox + x1 - 1, oy + y0, STONE_MID)
        if not s and not w:
            atlas.dot(ox + x0 - 1, oy + y1, TRANSPARENT)
            atlas.dot(ox + x0, oy + y1 - 1, STONE_MID)
        if not s and not e:
            atlas.dot(ox + x1, oy + y1, TRANSPARENT)
            atlas.dot(ox + x1 - 1, oy + y1 - 1, STONE_MORTAR)

        gids[f'PATH_{mask}'] = gid
    return gids


def build_row2_cobble_autotile(atlas: PixelCanvas) -> dict[str, int]:
    """Row 2 (GIDs 33..48): 4-bit autotiled warm cobblestone courtyard (N=1,E=2,S=4,W=8)."""
    gids: dict[str, int] = {}
    for mask in range(16):
        gid = 33 + mask
        ox, oy = tile_origin(gid)
        n = bool(mask & 1)
        e = bool(mask & 2)
        s = bool(mask & 4)
        w = bool(mask & 8)

        x0 = 0 if w else 1
        x1 = 16 if e else 15
        y0 = 0 if n else 1
        y1 = 16 if s else 15

        atlas.rect(ox + x0, oy + y0, x1 - x0, y1 - y0, STONE_MORTAR)
        # Running-bond sunlit limestone bricks (8x4)
        for row_idx, by in enumerate(range(0, 16, 4)):
            off = 4 if (row_idx % 2 == 1) else 0
            for bx in range(-off, 16, 8):
                rx0 = max(x0, bx + 1)
                ry0 = max(y0, by + 1)
                rx1 = min(x1, bx + 8)
                ry1 = min(y1, by + 4)
                if rx1 > rx0 and ry1 > ry0:
                    tone = STONE_LIGHT if (row_idx + bx // 8) % 3 != 0 else STONE_BASE
                    atlas.rect(ox + rx0, oy + ry0, rx1 - rx0, ry1 - ry0, tone)
                    atlas.hline(ox + rx0, oy + ry0, rx1 - rx0, STONE_HI)
                    if ry1 - ry0 >= 3:
                        atlas.hline(ox + rx0, oy + ry1 - 1, rx1 - rx0, STONE_MID)

        # Subtle moss/kerb edge on exposed boundaries
        if not n:
            atlas.hline(ox + x0, oy + 0, x1 - x0, GRASS_SHADE)
            atlas.hline(ox + x0, oy + 1, x1 - x0, STONE_HI)
        if not s:
            atlas.hline(ox + x0, oy + 15, x1 - x0, STONE_DARK)
        if not w:
            atlas.vline(ox + 0, oy + y0, y1 - y0, GRASS_SHADE)
        if not e:
            atlas.vline(ox + 15, oy + y0, y1 - y0, STONE_DARK)

        gids[f'COBBLE_{mask}'] = gid
    return gids


def build_row3_water_and_banks(atlas: PixelCanvas) -> dict[str, int]:
    """Row 3 (GIDs 49..64): 3-frame animated water + grassy/rocky banks + stepping stones."""
    gids: dict[str, int] = {}

    # 49..51: Deep water frames 0, 1, 2 (serene dappled turquoise ripples)
    for f in range(3):
        gid = 49 + f
        ox, oy = tile_origin(gid)
        t = PixelCanvas(16, 16, WATER_BASE)
        rng = Rng(3100)
        for py in range(16):
            for px in range(16):
                if rng.next() < 0.22:
                    t.dot(px, py, WATER_MID)
        shift = f * 5
        for rx, ry, ln in [(1, 3, 4), (8, 6, 5), (3, 10, 4), (10, 13, 4)]:
            px = (rx + shift) % 13
            t.hline(px, ry, ln, WATER_SHALLOW)
            t.hline(px + 1, ry, max(1, ln - 2), WATER_GLINT)
            if f == 2 and ry == 6:
                t.dot(px + 2, ry, WATER_FOAM)
        atlas.paste(t, ox, oy)
        gids[f'WATER_DEEP_{f}'] = gid

    # 52..54: Shallow water frames 0, 1, 2
    for f in range(3):
        gid = 52 + f
        ox, oy = tile_origin(gid)
        t = PixelCanvas(16, 16, WATER_SHALLOW)
        rng = Rng(3200)
        for py in range(16):
            for px in range(16):
                if rng.next() < 0.16:
                    t.dot(px, py, WATER_BASE)
        shift = f * 5
        for rx, ry, ln in [(1, 4, 4), (8, 9, 4), (3, 13, 3)]:
            px = (rx + shift) % 12
            t.hline(px, ry, ln, WATER_GLINT)
            if f == 1 and ry == 9:
                t.dot(px + 1, ry, WATER_FOAM)
        atlas.paste(t, ox, oy)
        gids[f'WATER_SHALLOW_{f}'] = gid

    # 55..62: 8 Shoreline bank tiles (strictly isolated 16x16 canvases, zero bleed!)
    banks = [
        ('BANK_N', 55),
        ('BANK_S', 56),
        ('BANK_W', 57),
        ('BANK_E', 58),
        ('BANK_NW', 59),
        ('BANK_NE', 60),
        ('BANK_SW', 61),
        ('BANK_SE', 62),
    ]
    for name, gid in banks:
        ox, oy = tile_origin(gid)
        t = PixelCanvas(16, 16, WATER_SHALLOW)
        t.hline(3, 10, 4, WATER_GLINT)
        if name == 'BANK_N':
            t.rect(0, 0, 16, 4, GRASS_BASE)
            t.hline(0, 3, 16, GRASS_SHADE)
            t.rect(0, 4, 16, 2, SAND_EDGE)
            t.hline(0, 6, 16, WATER_MID)
            for rx in (2, 8, 13):
                t.hline(rx, 7, 3, WATER_FOAM)
        elif name == 'BANK_S':
            t.rect(0, 11, 16, 5, GRASS_BASE)
            t.hline(0, 11, 16, GRASS_HI)
            t.hline(0, 10, 16, SAND_BASE)
            for rx in (3, 10):
                t.hline(rx, 9, 3, WATER_FOAM)
        elif name == 'BANK_W':
            t.rect(0, 0, 4, 16, GRASS_BASE)
            t.vline(4, 0, 16, SAND_EDGE)
            t.vline(5, 0, 16, WATER_MID)
            t.vline(6, 3, 4, WATER_FOAM)
        elif name == 'BANK_E':
            t.rect(12, 0, 4, 16, GRASS_BASE)
            t.vline(11, 0, 16, SAND_EDGE)
            t.vline(10, 0, 16, WATER_MID)
            t.vline(9, 5, 4, WATER_FOAM)
        elif name == 'BANK_NW':
            t.rect(0, 0, 16, 16, GRASS_BASE)
            t.ellipse(15, 15, 12, 12, SAND_EDGE)
            t.ellipse(15, 15, 10, 10, WATER_MID)
            t.ellipse(15, 15, 8, 8, WATER_SHALLOW)
            t.dot(10, 10, WATER_FOAM)
        elif name == 'BANK_NE':
            t.rect(0, 0, 16, 16, GRASS_BASE)
            t.ellipse(0, 15, 12, 12, SAND_EDGE)
            t.ellipse(0, 15, 10, 10, WATER_MID)
            t.ellipse(0, 15, 8, 8, WATER_SHALLOW)
            t.dot(5, 10, WATER_FOAM)
        elif name == 'BANK_SW':
            t.rect(0, 0, 16, 16, GRASS_BASE)
            t.ellipse(15, 0, 12, 12, SAND_EDGE)
            t.ellipse(15, 0, 10, 10, WATER_SHALLOW)
            t.dot(11, 6, WATER_FOAM)
        elif name == 'BANK_SE':
            t.rect(0, 0, 16, 16, GRASS_BASE)
            t.ellipse(0, 0, 12, 12, SAND_EDGE)
            t.ellipse(0, 0, 10, 10, WATER_SHALLOW)
            t.dot(5, 6, WATER_FOAM)
        atlas.paste(t, ox, oy)
        gids[name] = gid

    # 63: Stepping Stones on Grass (for 2-tile garden aisles)
    ox, oy = tile_origin(63)
    t = PixelCanvas(16, 16, TRANSPARENT)
    for sx, sy, rx, ry in [(4, 4, 3, 2), (11, 6, 3, 2), (5, 11, 4, 2), (12, 12, 2, 2)]:
        t.ellipse(sx, sy + 1, rx, ry, GRASS_DEEP)
        t.ellipse(sx, sy, rx, ry, STONE_BASE)
        t.ellipse(sx - 1, sy - 1, max(1, rx - 1), max(1, ry - 1), STONE_HI)
    atlas.paste(t, ox, oy)
    gids['STEPPING_STONES'] = 63

    # 64: Greenhouse Conservatory Floor Tile (warm sage-cream diamond stone)
    ox, oy = tile_origin(64)
    t = PixelCanvas(16, 16, STONE_MORTAR)
    t.rect(1, 1, 6, 6, GLASS_HI)
    t.rect(9, 1, 6, 6, WALL_BASE)
    t.rect(1, 9, 6, 6, WALL_BASE)
    t.rect(9, 9, 6, 6, GLASS_HI)
    t.hline(1, 1, 6, WALL_HI)
    t.hline(9, 9, 6, WALL_HI)
    atlas.paste(t, ox, oy)
    gids['GREENHOUSE_FLOOR'] = 64

    return gids


def build_row4_bridges_soil_and_planters(atlas: PixelCanvas) -> dict[str, int]:
    """Row 4 (GIDs 65..80): Bridges, piers, tilled loam, flower beds."""
    gids: dict[str, int] = {}

    def draw_h_bridge_planks(ox: int, oy: int) -> None:
        atlas.rect(ox, oy, 16, 16, WOOD_DARK)
        for px in range(0, 16, 4):
            atlas.rect(ox + px, oy, 3, 16, WOOD_LIGHT if px % 8 == 0 else WOOD_BASE)
            atlas.vline(ox + px, oy, 16, WOOD_HI)
            atlas.dot(ox + px + 1, oy + 2, WOOD_DEEP)
            atlas.dot(ox + px + 1, oy + 13, WOOD_DEEP)

    # 65: Horizontal Bridge Top (with northern timber railing)
    ox, oy = tile_origin(65)
    draw_h_bridge_planks(ox, oy)
    atlas.rect(ox, oy, 16, 4, WOOD_DARK)
    atlas.hline(ox, oy + 1, 16, WOOD_HI)
    atlas.hline(ox, oy + 2, 16, WOOD_BASE)
    for post_x in (1, 13):
        atlas.rect(ox + post_x, oy, 2, 5, WOOD_MID)
        atlas.hline(ox + post_x, oy, 2, WOOD_HI)
    gids['BRIDGE_H_TOP'] = 65

    # 66: Horizontal Bridge Center
    ox, oy = tile_origin(66)
    draw_h_bridge_planks(ox, oy)
    gids['BRIDGE_H_MID'] = 66

    # 67: Horizontal Bridge Bottom (with south railing & water shadow)
    ox, oy = tile_origin(67)
    draw_h_bridge_planks(ox, oy)
    atlas.rect(ox, oy + 11, 16, 4, WOOD_DARK)
    atlas.hline(ox, oy + 12, 16, WOOD_HI)
    atlas.hline(ox, oy + 13, 16, WOOD_BASE)
    atlas.hline(ox, oy + 15, 16, INK_WATER)
    for post_x in (1, 13):
        atlas.rect(ox + post_x, oy + 10, 2, 5, WOOD_MID)
        atlas.hline(ox + post_x, oy + 10, 2, WOOD_HI)
    gids['BRIDGE_H_BOT'] = 67

    # 68..70: Vertical Bridge (Left, Mid, Right)
    for idx, name in enumerate(['BRIDGE_V_LEFT', 'BRIDGE_V_MID', 'BRIDGE_V_RIGHT']):
        gid = 68 + idx
        ox, oy = tile_origin(gid)
        atlas.rect(ox, oy, 16, 16, WOOD_DARK)
        for py in range(0, 16, 4):
            atlas.rect(ox, oy + py, 16, 3, WOOD_LIGHT if py % 8 == 0 else WOOD_BASE)
            atlas.hline(ox, oy + py, 16, WOOD_HI)
        if idx == 0:
            atlas.rect(ox, oy, 3, 16, WOOD_DARK)
            atlas.vline(ox + 1, oy, 16, WOOD_HI)
        elif idx == 2:
            atlas.rect(ox + 13, oy, 3, 16, WOOD_DARK)
            atlas.vline(ox + 14, oy, 16, WOOD_HI)
        gids[name] = gid

    # 71: Wooden Pier Deck
    ox, oy = tile_origin(71)
    atlas.rect(ox, oy, 16, 16, WOOD_DARK)
    for py in range(0, 16, 4):
        atlas.rect(ox, oy + py, 16, 3, WOOD_BASE if py % 8 else WOOD_LIGHT)
        atlas.hline(ox, oy + py, 16, WOOD_HI)
        atlas.dot(ox + 2, oy + py + 1, WOOD_DEEP)
        atlas.dot(ox + 13, oy + py + 1, WOOD_DEEP)
    gids['PIER_DECK'] = 71

    # 72: Pier Support Pilings over water
    ox, oy = tile_origin(72)
    atlas.rect(ox, oy, 16, 4, WOOD_DARK)
    for px in (2, 11):
        atlas.rect(ox + px, oy, 3, 12, WOOD_DARK)
        atlas.vline(ox + px + 1, oy, 11, WOOD_BASE)
        atlas.hline(ox + px - 1, oy + 12, 5, WATER_FOAM)
    gids['PIER_PILINGS'] = 72

    # 73..76: Crop Bed Curb Borders (N, S, W, E)
    for idx, name in enumerate(['CURB_N', 'CURB_S', 'CURB_W', 'CURB_E']):
        gid = 73 + idx
        ox, oy = tile_origin(gid)
        if name == 'CURB_N':
            atlas.rect(ox, oy + 12, 16, 4, STONE_MORTAR)
            atlas.rect(ox, oy + 13, 16, 2, STONE_LIGHT)
        elif name == 'CURB_S':
            atlas.rect(ox, oy, 16, 4, STONE_MORTAR)
            atlas.rect(ox, oy + 1, 16, 2, STONE_BASE)
        elif name == 'CURB_W':
            atlas.rect(ox + 12, oy, 4, 16, STONE_MORTAR)
            atlas.rect(ox + 13, oy, 2, 16, STONE_LIGHT)
        else:
            atlas.rect(ox, oy, 4, 16, STONE_MORTAR)
            atlas.rect(ox + 1, oy, 2, 16, STONE_BASE)
        gids[name] = gid

    # 77: Tilled Dry Soil Tile
    ox, oy = tile_origin(77)
    atlas.rect(ox, oy, 16, 16, SOIL_BASE)
    for py in range(2, 15, 4):
        atlas.hline(ox + 1, oy + py, 14, SOIL_HI)
        atlas.hline(ox + 1, oy + py + 1, 14, SOIL_MID)
        atlas.hline(ox + 1, oy + py + 2, 14, SOIL_DARK)
    gids['SOIL_DRY'] = 77

    # 78: Watered Moist Soil Tile
    ox, oy = tile_origin(78)
    atlas.rect(ox, oy, 16, 16, WET_BASE)
    for py in range(2, 15, 4):
        atlas.hline(ox + 1, oy + py, 14, WET_HI)
        atlas.hline(ox + 1, oy + py + 1, 14, WET_MID)
        atlas.hline(ox + 1, oy + py + 2, 14, WET_DARK)
        atlas.hline(ox + 3 + (py % 5), oy + py, 3, WATER_GLINT)
    gids['SOIL_WET'] = 78

    # 79: Horizontal Flower Planter Box
    ox, oy = tile_origin(79)
    atlas.rect(ox, oy + 5, 16, 9, WOOD_DARK)
    atlas.rect(ox, oy + 6, 16, 7, WOOD_BASE)
    atlas.hline(ox, oy + 6, 16, WOOD_HI)
    atlas.rect(ox + 1, oy + 7, 14, 4, LEAF_MID)
    for fx, col in [(3, PINK_LIGHT), (7, GOLD_LIGHT), (11, PURPLE_HI), (14, WALL_HI)]:
        atlas.rect(ox + fx - 1, oy + 6, 3, 3, LEAF_BASE)
        atlas.dot(ox + fx, oy + 5, col)
        atlas.dot(ox + fx - 1, oy + 6, col)
        atlas.dot(ox + fx + 1, oy + 6, col)
        atlas.dot(ox + fx, oy + 6, GOLD_HI)
    gids['FLOWER_BED_H'] = 79

    # 80: Vertical Flower Planter Box
    ox, oy = tile_origin(80)
    atlas.rect(ox + 4, oy, 8, 16, WOOD_DARK)
    atlas.rect(ox + 5, oy, 6, 16, WOOD_BASE)
    atlas.rect(ox + 6, oy + 1, 4, 14, LEAF_MID)
    for fy, col in [(3, GOLD_LIGHT), (8, PINK_LIGHT), (13, PURPLE_HI)]:
        atlas.dot(ox + 7, oy + fy, col)
        atlas.dot(ox + 8, oy + fy, col)
        atlas.dot(ox + 7, oy + fy - 1, GOLD_HI)
    gids['FLOWER_BED_V'] = 80

    return gids


def build_row5_fences_and_hedges(atlas: PixelCanvas) -> dict[str, int]:
    """Row 5 (GIDs 81..96): Split 2.5D wooden & bamboo fences + hedges."""
    gids: dict[str, int] = {}

    def post(ox: int, oy: int, px: int, py: int = 3, h: int = 11) -> None:
        atlas.rect(ox + px, oy + py, 4, h, INK_WOOD)
        atlas.rect(ox + px + 1, oy + py + 1, 2, h - 2, WOOD_BASE)
        atlas.hline(ox + px + 1, oy + py + 1, 2, WOOD_HI)

    def hrails(ox: int, oy: int, x0: int, w: int) -> None:
        for ry in (5, 10):
            atlas.rect(ox + x0, oy + ry, w, 3, INK_WOOD)
            atlas.hline(ox + x0, oy + ry + 1, w, WOOD_LIGHT)

    # 81: Wooden Fence Horizontal
    ox, oy = tile_origin(81)
    hrails(ox, oy, 0, 16)
    post(ox, oy, 6)
    gids['FENCE_H'] = 81

    # 82: Wooden Fence Vertical Left
    ox, oy = tile_origin(82)
    atlas.rect(ox + 2, oy, 4, 16, INK_WOOD)
    atlas.rect(ox + 3, oy, 2, 16, WOOD_BASE)
    atlas.vline(ox + 3, oy, 16, WOOD_LIGHT)
    atlas.rect(ox + 1, oy + 4, 6, 4, INK_WOOD)
    atlas.rect(ox + 2, oy + 5, 4, 2, WOOD_HI)
    gids['FENCE_VL'] = 82

    # 83: Wooden Fence Vertical Right
    ox, oy = tile_origin(83)
    atlas.rect(ox + 10, oy, 4, 16, INK_WOOD)
    atlas.rect(ox + 11, oy, 2, 16, WOOD_BASE)
    atlas.vline(ox + 11, oy, 16, WOOD_LIGHT)
    atlas.rect(ox + 9, oy + 4, 6, 4, INK_WOOD)
    atlas.rect(ox + 10, oy + 5, 4, 2, WOOD_HI)
    gids['FENCE_VR'] = 83

    # 84..87: Wooden Fence Corners TL, TR, BL, BR
    ox, oy = tile_origin(84)
    hrails(ox, oy, 3, 13)
    atlas.rect(ox + 2, oy + 5, 4, 11, INK_WOOD)
    atlas.rect(ox + 3, oy + 6, 2, 10, WOOD_BASE)
    post(ox, oy, 2)
    gids['FENCE_TL'] = 84

    ox, oy = tile_origin(85)
    hrails(ox, oy, 0, 13)
    atlas.rect(ox + 10, oy + 5, 4, 11, INK_WOOD)
    atlas.rect(ox + 11, oy + 6, 2, 10, WOOD_BASE)
    post(ox, oy, 10)
    gids['FENCE_TR'] = 85

    ox, oy = tile_origin(86)
    atlas.rect(ox + 2, oy, 4, 12, INK_WOOD)
    atlas.rect(ox + 3, oy, 2, 11, WOOD_BASE)
    hrails(ox, oy, 3, 13)
    post(ox, oy, 2)
    gids['FENCE_BL'] = 86

    ox, oy = tile_origin(87)
    atlas.rect(ox + 10, oy, 4, 12, INK_WOOD)
    atlas.rect(ox + 11, oy, 2, 11, WOOD_BASE)
    hrails(ox, oy, 0, 13)
    post(ox, oy, 10)
    gids['FENCE_BR'] = 87

    # 88: Gate Post Left (rail connects left, open on right)
    ox, oy = tile_origin(88)
    hrails(ox, oy, 0, 11)
    post(ox, oy, 9, 2, 13)
    atlas.hline(ox + 9, oy + 2, 4, GOLD_LIGHT)
    gids['FENCE_GATE_L'] = 88

    # 89: Gate Post Right (rail connects right, open on left)
    ox, oy = tile_origin(89)
    hrails(ox, oy, 5, 11)
    post(ox, oy, 3, 2, 13)
    atlas.hline(ox + 3, oy + 2, 4, GOLD_LIGHT)
    gids['FENCE_GATE_R'] = 89

    # 90: Front-facing Low Wooden Rail (rendered on front Y-sorted layer)
    ox, oy = tile_origin(90)
    hrails(ox, oy, 0, 16)
    post(ox, oy, 6, 4, 10)
    gids['FENCE_FRONT_H'] = 90

    # 91..93: Vietnamese Bound Bamboo Fence (Orchard & Apiary)
    ox, oy = tile_origin(91)
    for ry in (5, 10):
        atlas.rect(ox, oy + ry, 16, 3, BAMBOO_DARK)
        atlas.hline(ox, oy + ry + 1, 16, BAMBOO_BASE)
        atlas.hline(ox, oy + ry, 16, BAMBOO_HI)
    for px in (2, 7, 12):
        atlas.rect(ox + px, oy + 3, 3, 12, BAMBOO_DARK)
        atlas.vline(ox + px + 1, oy + 4, 10, BAMBOO_HI)
        atlas.dot(ox + px + 1, oy + 6, WOOD_DARK)
        atlas.dot(ox + px + 1, oy + 11, WOOD_DARK)
    gids['BAMBOO_H'] = 91

    ox, oy = tile_origin(92)
    atlas.rect(ox + 6, oy, 4, 16, BAMBOO_DARK)
    atlas.vline(ox + 7, oy, 16, BAMBOO_HI)
    atlas.vline(ox + 8, oy, 16, BAMBOO_BASE)
    for ry in (3, 11):
        atlas.hline(ox + 6, oy + ry, 4, WOOD_DARK)
    gids['BAMBOO_V'] = 92

    ox, oy = tile_origin(93)
    atlas.rect(ox + 5, oy + 2, 6, 13, BAMBOO_DARK)
    atlas.rect(ox + 6, oy + 3, 4, 11, BAMBOO_BASE)
    atlas.vline(ox + 6, oy + 3, 11, BAMBOO_HI)
    atlas.hline(ox + 6, oy + 7, 4, WOOD_DARK)
    gids['BAMBOO_POST'] = 93

    # 94..95: Lush Perimeter Hedges
    ox, oy = tile_origin(94)
    atlas.foliage_puff(ox + 8, oy + 9, 7, 6, seed=94)
    gids['HEDGE'] = 94

    ox, oy = tile_origin(95)
    atlas.foliage_puff(ox + 8, oy + 9, 7, 6, seed=95, bloom_cols=[PINK_LIGHT, GOLD_LIGHT, WALL_HI])
    gids['HEDGE_FLOWER'] = 95

    # 96: Low Limestone Retaining Wall
    ox, oy = tile_origin(96)
    atlas.rect(ox, oy + 4, 16, 10, INK_STONE)
    atlas.rect(ox, oy + 5, 16, 8, STONE_BASE)
    atlas.hline(ox, oy + 5, 16, STONE_HI)
    atlas.hline(ox, oy + 9, 16, STONE_MORTAR)
    for rx in (4, 12):
        atlas.vline(ox + rx, oy + 5, 4, STONE_MORTAR)
    for rx in (0, 8):
        atlas.vline(ox + rx, oy + 9, 4, STONE_MORTAR)
    gids['STONE_WALL'] = 96

    return gids


def build_row6_ground_deco(atlas: PixelCanvas) -> dict[str, int]:
    """Row 6 (GIDs 97..112): Ground decals, flower ribbons, lily pads, pen props."""
    gids: dict[str, int] = {}

    # 97: Pebbles
    ox, oy = tile_origin(97)
    for px, py, w, h in [(3, 5, 3, 2), (10, 4, 2, 2), (6, 11, 4, 2), (12, 12, 2, 2)]:
        atlas.rect(ox + px, oy + py + 1, w, h, STONE_MORTAR)
        atlas.rect(ox + px, oy + py, w, h, STONE_LIGHT)
    gids['DECO_PEBBLES'] = 97

    # 98: Sunflower Ribbon (3 golden sunflowers)
    ox, oy = tile_origin(98)
    for fx, fy in [(3, 9), (8, 8), (13, 10)]:
        atlas.vline(ox + fx, oy + fy, 6, LEAF_MID)
        atlas.dot(ox + fx - 1, oy + fy + 3, LEAF_BASE)
        atlas.dot(ox + fx + 1, oy + fy + 2, LEAF_LIGHT)
        atlas.ellipse(ox + fx, oy + fy - 1, 2, 2, GOLD_BASE)
        atlas.dot(ox + fx - 1, oy + fy - 2, GOLD_HI)
        atlas.dot(ox + fx, oy + fy - 1, WOOD_DARK)
    gids['DECO_SUNFLOWERS'] = 98

    # 99: Lavender Ribbon (fragrant purple spikes)
    ox, oy = tile_origin(99)
    for fx, fy in [(3, 10), (7, 9), (11, 10), (14, 9)]:
        atlas.vline(ox + fx, oy + fy, 5, LEAF_MID)
        atlas.vline(ox + fx, oy + fy - 4, 4, PURPLE_MID)
        atlas.dot(ox + fx, oy + fy - 4, PURPLE_HI)
        atlas.dot(ox + fx - 1, oy + fy - 2, PURPLE_BASE)
        atlas.dot(ox + fx + 1, oy + fy - 3, PURPLE_BASE)
    gids['DECO_LAVENDER'] = 99

    # 100: Floating Lily Pads (transparent bg, goes on Ground_Deco over pond!)
    ox, oy = tile_origin(100)
    atlas.ellipse(ox + 5, oy + 7, 4, 3, INK_LEAF)
    atlas.ellipse(ox + 5, oy + 6, 4, 2, LEAF_BASE)
    atlas.hline(ox + 3, oy + 5, 3, LEAF_HI)
    atlas.dot(ox + 8, oy + 6, TRANSPARENT)  # notch
    atlas.ellipse(ox + 12, oy + 11, 3, 2, LEAF_MID)
    atlas.ellipse(ox + 12, oy + 10, 3, 2, LEAF_LIGHT)
    gids['DECO_LILY_PAD'] = 100

    # 101: Floating Blooming Pink Lotus
    ox, oy = tile_origin(101)
    atlas.ellipse(ox + 8, oy + 10, 5, 3, LEAF_MID)
    atlas.ellipse(ox + 8, oy + 9, 5, 3, LEAF_BASE)
    atlas.hline(ox + 5, oy + 8, 3, LEAF_HI)
    # Lotus petals
    atlas.ellipse(ox + 8, oy + 7, 3, 2, PINK_MID)
    atlas.ellipse(ox + 8, oy + 6, 3, 2, PINK_LIGHT)
    atlas.rect(ox + 7, oy + 4, 2, 3, PINK_HI)
    atlas.dot(ox + 8, oy + 6, GOLD_LIGHT)
    gids['DECO_LOTUS'] = 101

    # 102: Pond Cattails / Reeds
    ox, oy = tile_origin(102)
    for rx, top_y in [(4, 3), (8, 1), (12, 4)]:
        atlas.vline(ox + rx, oy + top_y + 3, 12 - top_y, LEAF_MID)
        atlas.vline(ox + rx + 1, oy + top_y + 6, 8 - top_y, LEAF_BASE)
        atlas.rect(ox + rx - 1, oy + top_y, 2, 4, WOOD_DARK)
        atlas.vline(ox + rx - 1, oy + top_y, 3, WOOD_MID)
    gids['DECO_REEDS'] = 102

    # 103: Fallen Blossom Petals
    ox, oy = tile_origin(103)
    for px, py in [(3, 4), (6, 8), (11, 5), (9, 12), (4, 13), (13, 10)]:
        atlas.dot(ox + px, oy + py, PINK_LIGHT)
        atlas.dot(ox + px + 1, oy + py, PINK_HI)
    gids['DECO_PETALS'] = 103

    # 104: Scattered Hay Wisps
    ox, oy = tile_origin(104)
    for px, py in [(2, 4), (7, 6), (11, 3), (4, 11), (9, 13)]:
        atlas.hline(ox + px, oy + py, 3, GOLD_BASE)
        atlas.dot(ox + px + 1, oy + py - 1, GOLD_LIGHT)
    gids['DECO_HAY_WISPS'] = 104

    # 105: Terracotta Plaza Inlay Tile
    ox, oy = tile_origin(105)
    atlas.rect(ox + 2, oy + 2, 12, 12, TERRA_BASE)
    atlas.frame(ox + 2, oy + 2, 12, 12, STONE_MORTAR)
    atlas.rect(ox + 4, oy + 4, 8, 8, WALL_BASE)
    atlas.rect(ox + 6, oy + 6, 4, 4, TERRA_HI)
    gids['DECO_PLAZA_INLAY'] = 105

    # 106: Orchard Timber Stepping Planks
    ox, oy = tile_origin(106)
    for py in (2, 7, 12):
        atlas.rect(ox + 2, oy + py, 12, 3, WOOD_DARK)
        atlas.rect(ox + 3, oy + py, 10, 2, WOOD_BASE)
        atlas.hline(ox + 3, oy + py, 10, WOOD_HI)
    gids['DECO_STEPPING_PLANKS'] = 106

    # 107: Mossy Shoreline Rocks
    ox, oy = tile_origin(107)
    atlas.ellipse(ox + 6, oy + 10, 5, 3, INK_STONE)
    atlas.ellipse(ox + 6, oy + 9, 4, 3, STONE_MID)
    atlas.ellipse(ox + 5, oy + 8, 3, 2, STONE_HI)
    atlas.ellipse(ox + 12, oy + 11, 3, 2, STONE_DARK)
    atlas.ellipse(ox + 12, oy + 10, 3, 2, STONE_BASE)
    atlas.hline(ox + 4, oy + 10, 3, LEAF_BASE)
    gids['DECO_MOSSY_ROCKS'] = 107

    # 108: Clover & Red-Cap Mushrooms
    ox, oy = tile_origin(108)
    for mx, my in [(5, 10), (11, 8)]:
        atlas.vline(ox + mx, oy + my, 3, WALL_BASE)
        atlas.rect(ox + mx - 2, oy + my - 2, 5, 2, RED_BASE)
        atlas.dot(ox + mx - 1, oy + my - 2, WALL_HI)
        atlas.dot(ox + mx + 1, oy + my - 1, WALL_HI)
    gids['DECO_MUSHROOMS'] = 108

    # 109: Water Trough (Stone basin filled with turquoise water)
    ox, oy = tile_origin(109)
    atlas.rect(ox + 1, oy + 4, 14, 9, INK_STONE)
    atlas.rect(ox + 2, oy + 5, 12, 7, STONE_BASE)
    atlas.hline(ox + 2, oy + 5, 12, STONE_HI)
    atlas.rect(ox + 3, oy + 6, 10, 4, WATER_BASE)
    atlas.hline(ox + 4, oy + 7, 6, WATER_GLINT)
    gids['DECO_WATER_TROUGH'] = 109

    # 110: Wooden Hay Feed Rack
    ox, oy = tile_origin(110)
    atlas.rect(ox + 1, oy + 3, 14, 10, INK_WOOD)
    atlas.rect(ox + 2, oy + 4, 12, 8, WOOD_BASE)
    atlas.rect(ox + 3, oy + 5, 10, 6, GOLD_BASE)
    for sx in range(3, 13, 2):
        atlas.vline(ox + sx, oy + 5, 5, GOLD_LIGHT)
        atlas.vline(ox + sx + 1, oy + 4, 8, WOOD_MID)
    gids['DECO_HAY_RACK'] = 110

    # 111: Chicken Straw Nest with Speckled Eggs
    ox, oy = tile_origin(111)
    atlas.ellipse(ox + 8, oy + 10, 6, 4, WOOD_DARK)
    atlas.ellipse(ox + 8, oy + 9, 6, 3, GOLD_MID)
    atlas.ellipse(ox + 8, oy + 8, 5, 3, GOLD_LIGHT)
    atlas.ellipse(ox + 8, oy + 8, 3, 2, WOOD_MID)
    # 2 cozy cream eggs inside nest
    atlas.rect(ox + 6, oy + 7, 2, 2, WALL_HI)
    atlas.rect(ox + 9, oy + 7, 2, 2, WALL_BASE)
    atlas.dot(ox + 9, oy + 7, WALL_HI)
    gids['DECO_CHICKEN_NEST'] = 111

    # 112: Decorative Orange Marigold Pot
    ox, oy = tile_origin(112)
    atlas.rect(ox + 5, oy + 9, 6, 5, INK_WOOD)
    atlas.rect(ox + 6, oy + 10, 4, 3, TERRA_BASE)
    atlas.hline(ox + 5, oy + 9, 6, TERRA_HI)
    atlas.ellipse(ox + 8, oy + 7, 4, 3, LEAF_BASE)
    for fx, fy in [(6, 6), (8, 5), (10, 6)]:
        atlas.dot(ox + fx, oy + fy, ORANGE_BASE)
        atlas.dot(ox + fx, oy + fy - 1, GOLD_LIGHT)
    gids['DECO_FLOWER_POT'] = 112

    return gids


def build_row7_valley_and_wharf(atlas: PixelCanvas) -> dict[str, int]:
    """Row 7 (GIDs 113..128): Flower Valley stone terraces, floral turf, wharf & tractor pad."""
    gids: dict[str, int] = {}

    # 113: Highland Stone Terrace Wall North Edge (top capstone edge)
    ox, oy = tile_origin(113)
    atlas.rect(ox, oy + 9, 16, 7, INK_STONE)
    atlas.rect(ox, oy + 10, 16, 5, STONE_BASE)
    atlas.hline(ox, oy + 10, 16, STONE_HI)
    for rx in (0, 8):
        atlas.vline(ox + rx, oy + 10, 5, STONE_MORTAR)
    gids['TERRACE_WALL_N'] = 113

    # 114: Highland Stone Terrace Retaining Facade South (with drop shadow & moss tufts)
    ox, oy = tile_origin(114)
    atlas.rect(ox, oy + 1, 16, 13, INK_STONE)
    atlas.rect(ox, oy + 2, 16, 11, STONE_BASE)
    atlas.hline(ox, oy + 2, 16, STONE_HI)
    atlas.hline(ox, oy + 3, 16, STONE_LIGHT)
    atlas.hline(ox, oy + 7, 16, STONE_MORTAR)
    atlas.hline(ox, oy + 11, 16, STONE_DARK)
    for rx in (4, 12):
        atlas.vline(ox + rx, oy + 3, 4, STONE_MORTAR)
    for rx in (0, 8):
        atlas.vline(ox + rx, oy + 7, 5, STONE_MORTAR)
    atlas.rect(ox + 2, oy + 10, 3, 2, LEAF_BASE)
    atlas.rect(ox + 11, oy + 9, 3, 2, LEAF_MID)
    atlas.hline(ox, oy + 14, 16, GRASS_DEEP)
    gids['TERRACE_WALL_S'] = 114

    # 115: Terrace Stone Steps (vertical garden stairs)
    ox, oy = tile_origin(115)
    atlas.rect(ox + 1, oy, 14, 16, STONE_MORTAR)
    for sy in (0, 4, 8, 12):
        atlas.rect(ox + 2, oy + sy, 12, 3, STONE_LIGHT if sy % 8 == 0 else STONE_BASE)
        atlas.hline(ox + 2, oy + sy, 12, STONE_HI)
        atlas.hline(ox + 2, oy + sy + 3, 12, STONE_DARK)
    gids['TERRACE_STEP_V'] = 115

    # 116: Terrace Limestone Corner Post
    ox, oy = tile_origin(116)
    atlas.rect(ox + 3, oy + 2, 10, 12, INK_STONE)
    atlas.rect(ox + 4, oy + 3, 8, 10, STONE_LIGHT)
    atlas.hline(ox + 4, oy + 3, 8, STONE_HI)
    atlas.rect(ox + 5, oy + 5, 6, 6, STONE_BASE)
    atlas.dot(ox + 5, oy + 5, GOLD_LIGHT)
    gids['TERRACE_CORNER'] = 116

    # 117: Valley Petal-Speckled Meadow Grass
    ox, oy = tile_origin(117)
    paint_meadow_base(atlas, ox, oy, 7117)
    for px, py, col in [(3, 4, PINK_HI), (10, 3, WALL_HI), (6, 9, PINK_LIGHT), (13, 11, GOLD_HI), (4, 13, PURPLE_HI)]:
        atlas.dot(ox + px, oy + py, col)
        atlas.dot(ox + px + 1, oy + py, PINK_BASE if col == PINK_HI else col)
    gids['VALLEY_GRASS_PETAL'] = 117

    # 118: Valley Jasmine Blossom Turf Patch
    ox, oy = tile_origin(118)
    paint_meadow_base(atlas, ox, oy, 7118)
    for fx, fy in [(4, 5), (11, 6), (6, 12), (12, 12)]:
        atlas.ellipse(ox + fx, oy + fy, 2, 2, LEAF_MID)
        atlas.dot(ox + fx, oy + fy - 1, WALL_HI)
        atlas.dot(ox + fx - 1, oy + fy, WALL_HI)
        atlas.dot(ox + fx + 1, oy + fy, WALL_HI)
        atlas.dot(ox + fx, oy + fy, GOLD_LIGHT)
    gids['VALLEY_JASMINE_PATCH'] = 118

    # 119: Valley Velvet Rose & Lavender Patch
    ox, oy = tile_origin(119)
    paint_meadow_base(atlas, ox, oy, 7119)
    for fx, fy, col in [(4, 5, RED_BASE), (11, 5, PURPLE_BASE), (7, 11, PINK_BASE), (12, 12, RED_BASE)]:
        atlas.ellipse(ox + fx, oy + fy + 1, 2, 2, LEAF_DARK)
        atlas.dot(ox + fx, oy + fy, col)
        atlas.dot(ox + fx + 1, oy + fy, PINK_HI if col != PURPLE_BASE else PURPLE_HI)
        atlas.dot(ox + fx, oy + fy - 1, GOLD_HI if col == RED_BASE else PURPLE_HI)
    gids['VALLEY_ROSE_PATCH'] = 119

    # 120: Wharf Eastern Timber Edge with pilings over river
    ox, oy = tile_origin(120)
    atlas.rect(ox, oy, 11, 16, WOOD_DARK)
    for py in range(0, 16, 4):
        atlas.rect(ox, oy + py, 10, 3, WOOD_LIGHT if py % 8 == 0 else WOOD_BASE)
        atlas.hline(ox, oy + py, 10, WOOD_HI)
    atlas.vline(ox + 10, oy, 16, WOOD_DEEP)
    atlas.rect(ox + 11, oy, 5, 16, WATER_SHALLOW)
    atlas.vline(ox + 11, oy, 16, WATER_MID)
    atlas.vline(ox + 12, oy + 2, 4, WATER_FOAM)
    atlas.vline(ox + 12, oy + 10, 4, WATER_FOAM)
    gids['WHARF_EDGE_E'] = 120

    # 121: Wharf Timber Mooring Bollard with Coiled Rope (transparent bg for Deco)
    ox, oy = tile_origin(121)
    atlas.ellipse(ox + 8, oy + 12, 5, 3, WOOD_DEEP)
    atlas.rect(ox + 5, oy + 5, 6, 8, INK_WOOD)
    atlas.rect(ox + 6, oy + 6, 4, 6, WOOD_MID)
    atlas.hline(ox + 6, oy + 5, 4, WOOD_HI)
    # Coiled golden-hemp mooring rope
    atlas.hline(ox + 4, oy + 9, 8, GOLD_MID)
    atlas.hline(ox + 4, oy + 10, 8, GOLD_LIGHT)
    atlas.hline(ox + 5, oy + 11, 6, GOLD_BASE)
    gids['WHARF_BOLLARD'] = 121

    # 122: Floating Đồng Nai Water Hyacinth (Lục Bình — purple spikes over green floating pads)
    ox, oy = tile_origin(122)
    atlas.ellipse(ox + 5, oy + 9, 4, 3, LEAF_MID)
    atlas.ellipse(ox + 5, oy + 8, 3, 2, LEAF_BASE)
    atlas.ellipse(ox + 11, oy + 11, 4, 3, LEAF_MID)
    atlas.ellipse(ox + 11, oy + 10, 3, 2, LEAF_LIGHT)
    for hx, hy in [(5, 6), (10, 8)]:
        atlas.rect(ox + hx, oy + hy - 2, 2, 4, PURPLE_MID)
        atlas.dot(ox + hx, oy + hy - 2, PURPLE_HI)
        atlas.dot(ox + hx + 1, oy + hy - 1, PURPLE_BASE)
    gids['WATER_HYACINTH'] = 122

    # 123: Tractor Garage Concrete Parking Pad
    ox, oy = tile_origin(123)
    rng = Rng(7123)
    atlas.rect(ox, oy, 16, 16, STONE_BASE)
    atlas.frame(ox, oy, 16, 16, STONE_MORTAR)
    atlas.hline(ox + 1, oy + 1, 14, STONE_HI)
    atlas.vline(ox + 1, oy + 1, 14, STONE_LIGHT)
    for y in range(2, 14):
        for x in range(2, 14):
            r = rng.next()
            if r < 0.12:
                atlas.dot(ox + x, oy + y, STONE_LIGHT)
            elif r < 0.22:
                atlas.dot(ox + x, oy + y, STONE_MID)
    gids['CONCRETE_PAD'] = 123

    # 124: Subtle Horizontal Tractor Tire Tread Decal (transparent bg for Deco)
    ox, oy = tile_origin(124)
    for tx in range(1, 15, 3):
        atlas.rect(ox + tx, oy + 3, 2, 2, SAND_EDGE)
        atlas.rect(ox + tx, oy + 11, 2, 2, SAND_EDGE)
    gids['TIRE_TRACK_H'] = 124

    # 125: Subtle Vertical Tractor Tire Tread Decal (transparent bg for Deco)
    ox, oy = tile_origin(125)
    for ty in range(1, 15, 3):
        atlas.rect(ox + 3, oy + ty, 2, 2, SAND_EDGE)
        atlas.rect(ox + 11, oy + ty, 2, 2, SAND_EDGE)
    gids['TIRE_TRACK_V'] = 125

    # 126: Riverbank Mooring Post with Red-Gold Tassel
    ox, oy = tile_origin(126)
    atlas.rect(ox + 6, oy + 3, 4, 11, INK_WOOD)
    atlas.rect(ox + 7, oy + 4, 2, 9, WOOD_BASE)
    atlas.hline(ox + 7, oy + 4, 2, WOOD_HI)
    atlas.rect(ox + 5, oy + 7, 6, 2, RED_BASE)
    atlas.dot(ox + 10, oy + 9, GOLD_LIGHT)
    atlas.hline(ox + 4, oy + 14, 8, WATER_FOAM)
    gids['MOORING_POST'] = 126

    # 127: Floating River Lotus Lantern (Hoa Đăng)
    ox, oy = tile_origin(127)
    atlas.ellipse(ox + 8, oy + 10, 5, 3, WATER_GLINT)
    atlas.ellipse(ox + 8, oy + 9, 4, 2, PINK_MID)
    atlas.ellipse(ox + 8, oy + 8, 3, 2, PINK_LIGHT)
    atlas.rect(ox + 7, oy + 5, 2, 3, GOLD_BASE)
    atlas.dot(ox + 8, oy + 5, GOLD_HI)
    gids['RIVER_LANTERN_FLOAT'] = 127

    # 128: Wicker Flower Harvest Basket (for Valley & Floating Market quay)
    ox, oy = tile_origin(128)
    atlas.ellipse(ox + 8, oy + 12, 6, 3, INK_WOOD)
    atlas.rect(ox + 3, oy + 7, 10, 6, INK_WOOD)
    atlas.rect(ox + 4, oy + 8, 8, 4, WOOD_BASE)
    for bx in (5, 7, 9, 11):
        atlas.vline(ox + bx, oy + 8, 4, WOOD_LIGHT)
    for fx, fy, col in [(5, 6, PINK_LIGHT), (8, 5, WALL_HI), (11, 6, PURPLE_HI), (7, 7, GOLD_LIGHT)]:
        atlas.dot(ox + fx, oy + fy, col)
        atlas.dot(ox + fx + 1, oy + fy, col)
    gids['FLOWER_BASKET_DECO'] = 128

    return gids


def run() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    out_png = repo_root / 'apps/web/public/farm/tilesets/farm_master_tileset.png'
    out_gids = Path(__file__).resolve().parent / 'tileset_gids.json'
    out_png.parent.mkdir(parents=True, exist_ok=True)

    atlas = PixelCanvas(COLS * TILE_LOGICAL, ROWS * TILE_LOGICAL, TRANSPARENT)
    gids: dict[str, int] = {}
    gids.update(build_row0_meadow_and_grounds(atlas))
    gids.update(build_row1_sandy_autotile(atlas))
    gids.update(build_row2_cobble_autotile(atlas))
    gids.update(build_row3_water_and_banks(atlas))
    gids.update(build_row4_bridges_soil_and_planters(atlas))
    gids.update(build_row5_fences_and_hedges(atlas))
    gids.update(build_row6_ground_deco(atlas))
    gids.update(build_row7_valley_and_wharf(atlas))

    atlas.save_2x(str(out_png))
    out_gids.write_text(
        json.dumps(
            {
                'columns': COLS,
                'rows': ROWS,
                'tileSize': TILE_PX,
                'tileCount': COLS * ROWS,
                'imageWidth': COLS * TILE_PX,
                'imageHeight': ROWS * TILE_PX,
                'gids': gids,
                'animatedWater': {
                    'deep': [gids['WATER_DEEP_0'], gids['WATER_DEEP_1'], gids['WATER_DEEP_2']],
                    'shallow': [gids['WATER_SHALLOW_0'], gids['WATER_SHALLOW_1'], gids['WATER_SHALLOW_2']],
                },
            },
            indent=2,
        ),
        encoding='utf-8',
    )
    print(f'Generated {out_png} ({COLS * TILE_PX}x{ROWS * TILE_PX}px, {len(gids)} named tiles)')


if __name__ == '__main__':
    run()

#!/usr/bin/env python3
"""
9-Crop Growth Atlas, Plot Bed Sprites, Unified 2x Livestock Spritesheets,
Bee Swarm & Crisp Pixel Readiness Bubbles Generator.

Strict 2x integer pixel scale (1x logical -> 2x NEAREST) matching player AV_SCALE=2.
Zero mixels, zero #000000, zero anti-aliased strokes.
"""

from __future__ import annotations

import json
from pathlib import Path

from palette import (
    BAMBOO_BASE,
    BAMBOO_HI,
    BARN_BASE,
    BARN_HI,
    BARN_LIGHT,
    GLASS_HI,
    GOLD_BASE,
    GOLD_DARK,
    GOLD_HI,
    GOLD_LIGHT,
    GOLD_MID,
    GRASS_BASE,
    GRASS_DEEP,
    GRASS_HI,
    GRASS_MID,
    GRASS_SHADE,
    GRASS_SUN,
    INK_CREATURE,
    INK_LEAF,
    INK_OLIVE,
    INK_ROOF,
    INK_STONE,
    INK_WOOD,
    LEAF_BASE,
    LEAF_DARK,
    LEAF_HI,
    LEAF_LIGHT,
    LEAF_MID,
    METAL_BASE,
    METAL_DARK,
    METAL_HI,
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
    PURPLE_MID,
    RED_BASE,
    RED_DARK,
    RED_HI,
    RED_MID,
    SAGE_BASE,
    SAGE_DARK,
    SAGE_HI,
    SAGE_MID,
    SAND_BASE,
    SAND_EDGE,
    SAND_HI,
    SAND_MID,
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
    WALL_DARK,
    WALL_HI,
    WALL_MID,
    WALL_SHADE,
    WATER_BASE,
    WATER_FOAM,
    WATER_GLINT,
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
    RGBA,
    Rng,
    hex_rgba,
)

SHADOW = hex_rgba('#304231', 64)
COW_PATCH = hex_rgba('#433e47')
SHEEP_FACE = hex_rgba('#4c4a54')
CHICK_YELLOW = hex_rgba('#fae175')
CHICK_SHADE = hex_rgba('#d9a738')
PIG_LIGHT = hex_rgba('#ffd6df')
PIG_BASE = hex_rgba('#f2a5b6')
PIG_MID = hex_rgba('#d6788e')
PIG_DARK = hex_rgba('#9e4c62')


# =============================================================================
# 1. PLOT BED BASES & FERTILIZER OVERLAYS (11 frames x 28x24 logical -> 56x48 px)
# =============================================================================


def build_plot_beds(out_dir: Path) -> dict:
    fw, fh = 28, 24
    count = 14
    sheet = PixelCanvas(fw * count, fh, TRANSPARENT)

    # Frames 0..2: Clean locked overgrown meadow plots (cozy grass, clover, daisy, tiny wooden survey stake)
    for i in range(3):
        t = PixelCanvas(fw, fh, TRANSPARENT)
        rng = Rng(800 + i * 53)
        t.rect(1, 1, fw - 2, fh - 2, GRASS_SHADE)
        t.rect(2, 2, fw - 4, fh - 4, GRASS_BASE)
        for py in range(2, fh - 2):
            for px in range(2, fw - 2):
                r = rng.next()
                if r < 0.16:
                    t.dot(px, py, GRASS_SUN)
                elif r < 0.28:
                    t.dot(px, py, GRASS_MID)
        # Soft corner grass tufts
        for tx, ty in [(5, 7), (14, 15), (21, 8), (8, 18)]:
            t.dot(tx, ty, GRASS_DEEP)
            t.dot(tx, ty - 1, GRASS_HI)
            t.dot(tx + 1, ty - 1, GRASS_SUN)
        if i == 0:
            # Clover cluster
            for cx, cy in [(8, 9), (18, 14)]:
                t.dot(cx - 1, cy, LEAF_LIGHT)
                t.dot(cx + 1, cy, LEAF_LIGHT)
                t.dot(cx, cy - 1, LEAF_HI)
        elif i == 1:
            # Tiny daisies
            for fx, fy in [(9, 10), (19, 13)]:
                t.dot(fx - 1, fy, WALL_HI)
                t.dot(fx + 1, fy, WALL_HI)
                t.dot(fx, fy - 1, WALL_HI)
                t.dot(fx, fy, GOLD_BASE)
        else:
            # Small mossy pebble + flower
            t.ellipse(8, 16, 3, 2, STONE_MID)
            t.ellipse(7, 15, 2, 1, STONE_HI)
            t.dot(18, 8, PINK_LIGHT)
            t.dot(19, 8, PINK_HI)
        # Subtle wooden survey stake in bottom-right corner
        t.rect(fw - 7, fh - 8, 3, 5, INK_WOOD)
        t.vline(fw - 6, fh - 7, 3, WOOD_HI)
        t.dot(fw - 6, fh - 8, GOLD_LIGHT)
        sheet.paste(t, i * fw, 0)

    # Frame 3: Unlocked untilled garden bed (warm timber frame around fertile grass)
    t = PixelCanvas(fw, fh, TRANSPARENT)
    t.rect(0, 0, fw, fh, INK_WOOD)
    t.rect(1, 1, fw - 2, fh - 2, WOOD_BASE)
    t.hline(1, 1, fw - 2, WOOD_HI)
    t.rect(2, 2, fw - 4, fh - 4, GRASS_SUN)
    for tx, ty in [(6, 8), (14, 12), (20, 7), (10, 17), (19, 17)]:
        t.dot(tx, ty, GRASS_SHADE)
        t.dot(tx, ty - 1, GRASS_HI)
    sheet.paste(t, 3 * fw, 0)

    # Frames 4..5: Tilled dry & tilled wet wooden beds
    for idx, is_wet in [(4, False), (5, True)]:
        t = PixelCanvas(fw, fh, TRANSPARENT)
        t.rect(0, 0, fw, fh, INK_WOOD)
        t.rect(1, 1, fw - 2, fh - 2, WOOD_BASE)
        t.hline(1, 1, fw - 2, WOOD_HI)
        for cx, cy in [(1, 1), (fw - 3, 1), (1, fh - 3), (fw - 3, fh - 3)]:
            t.rect(cx, cy, 2, 2, WOOD_HI)
            t.dot(cx + 1, cy + 1, WOOD_DARK)
        bg = WET_BASE if is_wet else SOIL_BASE
        hi = WET_HI if is_wet else SOIL_HI
        mid = WET_MID if is_wet else SOIL_MID
        dk = WET_DARK if is_wet else SOIL_DARK
        t.rect(2, 2, fw - 4, fh - 4, bg)
        for fy in range(4, fh - 4, 4):
            t.hline(4, fy, fw - 8, hi)
            t.hline(4, fy + 1, fw - 8, mid)
            t.hline(4, fy + 2, fw - 8, dk)
            if is_wet:
                t.hline(6 + (fy * 3) % 10, fy, 3, WATER_GLINT)
        sheet.paste(t, idx * fw, 0)

    # Frames 6..7: Greenhouse stone-framed beds (dry & wet)
    for idx, is_wet in [(6, False), (7, True)]:
        t = PixelCanvas(fw, fh, TRANSPARENT)
        t.rect(0, 0, fw, fh, SAGE_DARK)
        t.rect(1, 1, fw - 2, fh - 2, STONE_LIGHT)
        t.hline(1, 1, fw - 2, STONE_HI)
        bg = WET_BASE if is_wet else SOIL_BASE
        hi = WET_HI if is_wet else SOIL_HI
        dk = WET_DARK if is_wet else SOIL_DARK
        t.rect(2, 2, fw - 4, fh - 4, bg)
        for fy in range(4, fh - 4, 4):
            t.hline(4, fy, fw - 8, hi)
            t.hline(4, fy + 2, fw - 8, dk)
            if is_wet:
                t.hline(7 + (fy * 2) % 9, fy, 3, GLASS_HI)
        sheet.paste(t, idx * fw, 0)

    # Frame 8: Bio fertilizer overlay (emerald nutrient crystals)
    t = PixelCanvas(fw, fh, TRANSPARENT)
    for px, py in [(5, 5), (12, 7), (21, 6), (7, 15), (16, 17), (22, 14)]:
        t.dot(px, py, LEAF_HI)
        t.dot(px + 1, py, LEAF_LIGHT)
        t.dot(px, py - 1, WALL_HI)
    sheet.paste(t, 8 * fw, 0)

    # Frame 9: Worm compost overlay (rich humus specks)
    t = PixelCanvas(fw, fh, TRANSPARENT)
    for px, py in [(6, 6), (14, 5), (20, 9), (8, 16), (18, 18), (11, 12)]:
        t.rect(px, py, 2, 1, SOIL_DARK)
        t.dot(px + 1, py - 1, PINK_BASE)
    sheet.paste(t, 9 * fw, 0)

    # Frame 10: Golden fertilizer overlay (radiant gold motes)
    t = PixelCanvas(fw, fh, TRANSPARENT)
    for px, py in [(5, 6), (13, 4), (22, 7), (8, 16), (17, 14), (21, 18)]:
        t.dot(px, py, GOLD_HI)
        t.dot(px - 1, py, GOLD_BASE)
        t.dot(px + 1, py, GOLD_BASE)
        t.dot(px, py - 1, GOLD_LIGHT)
    sheet.paste(t, 10 * fw, 0)

    # Frame 11: Valley Flower Terrace locked highland bed (petal-speckled turf + ornate bamboo marker)
    t = PixelCanvas(fw, fh, TRANSPARENT)
    rng = Rng(811)
    t.rect(1, 1, fw - 2, fh - 2, STONE_MORTAR)
    t.rect(2, 2, fw - 4, fh - 4, GRASS_SUN)
    for py in range(2, fh - 2):
        for px in range(2, fw - 2):
            r = rng.next()
            if r < 0.18:
                t.dot(px, py, GRASS_HI)
            elif r < 0.30:
                t.dot(px, py, GRASS_BASE)
    for fx, fy, col in [(6, 7, PINK_LIGHT), (13, 15, WALL_HI), (19, 8, PURPLE_HI), (10, 17, GOLD_LIGHT)]:
        t.dot(fx, fy + 1, LEAF_MID)
        t.dot(fx - 1, fy, col)
        t.dot(fx + 1, fy, col)
        t.dot(fx, fy - 1, col)
        t.dot(fx, fy, GOLD_HI)
    # Ornate bamboo stake with pink ribbon
    t.rect(fw - 7, fh - 9, 3, 6, INK_WOOD)
    t.vline(fw - 6, fh - 8, 4, BAMBOO_HI)
    t.dot(fw - 5, fh - 7, PINK_BASE)
    sheet.paste(t, 11 * fw, 0)

    # Frames 12..13: Valley Flower Terrace carved stone-framed beds (dry & wet)
    for idx, is_wet in [(12, False), (13, True)]:
        t = PixelCanvas(fw, fh, TRANSPARENT)
        t.rect(0, 0, fw, fh, INK_STONE)
        t.rect(1, 1, fw - 2, fh - 2, STONE_BASE)
        t.hline(1, 1, fw - 2, STONE_HI)
        t.vline(1, 1, fh - 2, STONE_LIGHT)
        # Carved limestone corner floral studs
        for cx, cy in [(1, 1), (fw - 3, 1), (1, fh - 3), (fw - 3, fh - 3)]:
            t.rect(cx, cy, 2, 2, STONE_HI)
            t.dot(cx + 1, cy + 1, GOLD_MID)
        bg = WET_BASE if is_wet else SOIL_BASE
        hi = WET_HI if is_wet else SOIL_HI
        mid = WET_MID if is_wet else SOIL_MID
        dk = WET_DARK if is_wet else SOIL_DARK
        t.rect(2, 2, fw - 4, fh - 4, bg)
        for fy in range(4, fh - 4, 4):
            t.hline(4, fy, fw - 8, hi)
            t.hline(4, fy + 1, fw - 8, mid)
            t.hline(4, fy + 2, fw - 8, dk)
            if is_wet:
                t.hline(6 + (fy * 3) % 10, fy, 3, WATER_GLINT)
        sheet.paste(t, idx * fw, 0)

    sheet.save_2x(str(out_dir / 'plot_beds.png'))
    return {
        'file': '/farm/sprites/plot_beds.png',
        'frameWidth': fw * 2,
        'frameHeight': fh * 2,
        'frames': {
            'locked_0': 0,
            'locked_1': 1,
            'locked_2': 2,
            'untilled': 3,
            'tilled_dry': 4,
            'tilled_wet': 5,
            'greenhouse_dry': 6,
            'greenhouse_wet': 7,
            'fert_bio': 8,
            'fert_worm': 9,
            'fert_golden': 10,
            'valley_locked': 11,
            'valley_dry': 12,
            'valley_wet': 13,
        },
    }


# =============================================================================
# 2. 9-CROP GROWTH ATLAS (9 rows x 6 cols, 28x30 logical -> 56x60 px per frame)
# =============================================================================

CROP_IDS = [
    'crop_rice',
    'crop_corn',
    'crop_watermelon',
    'crop_tomato',
    'crop_chili',
    'crop_carrot',
    'crop_sunflower',
    'crop_strawberry',
    'crop_golden_lotus',
    # Farm 3.0 Valley Specialty Crops (rows 9..13)
    'crop_jasmine',
    'crop_lavender',
    'crop_oolong_tea',
    'crop_robusta_coffee',
    'crop_velvet_rose',
]


def paint_crop_frame(crop_id: str, stage: int) -> PixelCanvas:
    """stage: 0=seed, 1=sprout, 2=blooming, 3=mature, 4=mature_golden, 5=withered."""
    w, h = 28, 30
    c = PixelCanvas(w, h, TRANSPARENT)
    cx, by = 14, 24  # ground root baseline

    if stage == 5:
        # Withered drooping dry stalks
        for dx in (-5, 0, 5):
            c.vline(cx + dx, by - 7, 7, GOLD_DARK)
            c.hline(cx + dx, by - 7, 3, SAND_EDGE)
            c.dot(cx + dx + 3, by - 6, WOOD_DARK)
        return c

    if stage == 0:
        # Distinct planted seed mounds / cotyledons
        seed_col = {
            'crop_rice': BAMBOO_HI,
            'crop_corn': GOLD_LIGHT,
            'crop_watermelon': INK_WOOD,
            'crop_tomato': SAND_HI,
            'crop_chili': RED_HI,
            'crop_carrot': ORANGE_HI,
            'crop_sunflower': GOLD_BASE,
            'crop_strawberry': PINK_LIGHT,
            'crop_golden_lotus': GOLD_HI,
            'crop_jasmine': WALL_HI,
            'crop_lavender': PURPLE_HI,
            'crop_oolong_tea': LEAF_HI,
            'crop_robusta_coffee': TERRA_BASE,
            'crop_velvet_rose': RED_HI,
        }[crop_id]
        for dx, dy in [(-5, -1), (0, 1), (5, -1), (-2, -4), (3, -4)]:
            c.rect(cx + dx - 1, by + dy, 3, 2, SOIL_DARK)
            c.dot(cx + dx, by + dy - 1, seed_col)
            if crop_id in ('crop_rice', 'crop_golden_lotus'):
                c.dot(cx + dx, by + dy - 2, LEAF_HI)
        return c

    if stage == 1:
        # Distinct young sprouts per crop!
        if crop_id == 'crop_rice':
            for dx in (-6, -2, 2, 6):
                c.vline(cx + dx, by - 7, 7, LEAF_BASE)
                c.vline(cx + dx + 1, by - 6, 4, LEAF_HI)
        elif crop_id in ('crop_corn', 'crop_sunflower'):
            for dx in (-4, 4):
                c.rect(cx + dx, by - 9, 2, 9, LEAF_MID)
                c.hline(cx + dx - 2, by - 7, 6, LEAF_LIGHT)
                c.dot(cx + dx, by - 10, LEAF_HI)
        elif crop_id == 'crop_watermelon':
            c.hline(cx - 6, by - 2, 13, LEAF_MID)
            for dx in (-5, 0, 5):
                c.ellipse(cx + dx, by - 4, 2, 2, LEAF_BASE)
                c.dot(cx + dx, by - 5, LEAF_HI)
        elif crop_id == 'crop_carrot':
            for dx in (-5, 0, 5):
                c.vline(cx + dx, by - 6, 6, LEAF_BASE)
                c.dot(cx + dx - 1, by - 6, LEAF_HI)
                c.dot(cx + dx + 1, by - 6, LEAF_HI)
        elif crop_id == 'crop_golden_lotus':
            c.ellipse(cx, by - 2, 6, 3, LEAF_BASE)
            c.hline(cx - 3, by - 3, 4, LEAF_HI)
            c.rect(cx - 1, by - 6, 2, 4, GOLD_LIGHT)
        elif crop_id == 'crop_lavender':
            for dx in (-5, 0, 5):
                c.vline(cx + dx, by - 7, 7, SAGE_BASE)
                c.dot(cx + dx, by - 8, PURPLE_HI)
        elif crop_id in ('crop_oolong_tea', 'crop_robusta_coffee'):
            for dx in (-4, 4):
                c.vline(cx + dx, by - 7, 7, WOOD_MID)
                c.ellipse(cx + dx, by - 7, 3, 3, LEAF_MID)
                c.dot(cx + dx - 1, by - 8, LEAF_HI)
        else:
            # Tomato, Chili, Strawberry, Jasmine, Velvet Rose bushy seedlings
            for dx in (-4, 4):
                c.vline(cx + dx, by - 6, 6, LEAF_MID)
                c.ellipse(cx + dx, by - 6, 3, 2, LEAF_BASE)
                c.dot(cx + dx - 1, by - 7, LEAF_HI)
        return c

    if stage == 2:
        # Distinct blooming / growing mid-stage per crop!
        if crop_id == 'crop_rice':
            for dx in (-7, -3, 1, 5):
                c.vline(cx + dx, by - 12, 12, LEAF_MID)
                c.vline(cx + dx + 1, by - 13, 8, LEAF_LIGHT)
                c.hline(cx + dx + 1, by - 13, 3, BAMBOO_HI)
        elif crop_id == 'crop_corn':
            for dx in (-5, 3):
                c.rect(cx + dx, by - 15, 2, 15, LEAF_MID)
                c.hline(cx + dx - 3, by - 10, 8, LEAF_BASE)
                c.hline(cx + dx - 2, by - 13, 6, LEAF_HI)
                c.vline(cx + dx + 1, by - 17, 3, GOLD_LIGHT)  # corn tassel
        elif crop_id == 'crop_watermelon':
            c.foliage_puff(cx - 4, by - 4, 6, 4, seed=10)
            c.foliage_puff(cx + 5, by - 3, 5, 4, seed=11)
            c.ellipse(cx, by - 4, 3, 3, LEAF_DARK)
            c.dot(cx - 1, by - 5, LEAF_HI)  # baby melon
            c.dot(cx + 5, by - 6, GOLD_LIGHT)  # yellow flower
        elif crop_id == 'crop_tomato':
            # Staked leafy bush with yellow tomato blossoms
            c.vline(cx, by - 15, 15, WOOD_MID)
            c.foliage_puff(cx, by - 8, 8, 6, seed=21, bloom_cols=[GOLD_LIGHT, GOLD_HI])
        elif crop_id == 'crop_chili':
            c.foliage_puff(cx, by - 7, 7, 5, seed=22, bloom_cols=[WALL_HI])
            for dx in (-4, 0, 4):
                c.rect(cx + dx, by - 11, 2, 4, LEAF_HI)  # green young chilies
        elif crop_id == 'crop_carrot':
            for dx in (-6, 0, 6):
                c.rect(cx + dx - 1, by - 2, 3, 3, ORANGE_MID)  # carrot shoulder peeking
                c.foliage_puff(cx + dx, by - 6, 3, 3, seed=30 + dx)
        elif crop_id == 'crop_sunflower':
            for dx in (-4, 4):
                c.rect(cx + dx, by - 14, 2, 14, LEAF_MID)
                c.ellipse(cx + dx - 2, by - 8, 3, 2, LEAF_BASE)
                c.ellipse(cx + dx + 3, by - 10, 3, 2, LEAF_LIGHT)
                c.ellipse(cx + dx + 1, by - 15, 3, 3, LEAF_DARK)
                c.dot(cx + dx + 1, by - 15, GOLD_BASE)  # unopened flower bud
        elif crop_id == 'crop_strawberry':
            c.foliage_puff(cx, by - 5, 9, 5, seed=41, bloom_cols=[WALL_HI, WALL_HI])
        elif crop_id == 'crop_golden_lotus':
            c.ellipse(cx - 4, by - 3, 6, 3, LEAF_BASE)
            c.ellipse(cx + 5, by - 2, 5, 3, LEAF_MID)
            c.ellipse(cx, by - 8, 4, 5, GOLD_BASE)
            c.ellipse(cx, by - 9, 2, 3, GOLD_HI)
        elif crop_id == 'crop_jasmine':
            c.foliage_puff(cx, by - 7, 8, 6, seed=91)
            for jx, jy in [(cx - 4, by - 9), (cx + 3, by - 8), (cx, by - 5)]:
                c.dot(jx, jy, WALL_HI)
                c.dot(jx + 1, jy, WALL_BASE)
        elif crop_id == 'crop_lavender':
            c.foliage_puff(cx, by - 4, 8, 4, seed=92, ramp=(SAGE_HI, SAGE_BASE, SAGE_MID, SAGE_DARK, INK_OLIVE))
            for dx in (-5, -1, 3, 6):
                c.vline(cx + dx, by - 13, 8, SAGE_MID)
                c.rect(cx + dx, by - 14, 2, 4, PURPLE_BASE)
                c.dot(cx + dx, by - 14, PURPLE_HI)
        elif crop_id == 'crop_oolong_tea':
            c.foliage_puff(cx - 3, by - 6, 6, 5, seed=93)
            c.foliage_puff(cx + 4, by - 6, 6, 5, seed=94)
            for tx in (cx - 5, cx, cx + 5):
                c.hline(tx, by - 11, 2, LEAF_HI)
        elif crop_id == 'crop_robusta_coffee':
            c.vline(cx, by - 12, 12, WOOD_DARK)
            c.foliage_puff(cx, by - 9, 8, 6, seed=95, bloom_cols=[WALL_HI, WALL_BASE])
        elif crop_id == 'crop_velvet_rose':
            c.foliage_puff(cx, by - 8, 8, 6, seed=96)
            for rx, ry in [(cx - 4, by - 10), (cx + 4, by - 9), (cx, by - 12)]:
                c.rect(rx, ry, 2, 2, RED_MID)
                c.dot(rx, ry, PINK_BASE)
        return c

    # stage == 3 (mature) or stage == 4 (mature_golden)
    is_gold = stage == 4

    if crop_id == 'crop_rice':
        # Heavy drooping golden rice stalks (Lúa Nàng Thơm)
        for dx in (-8, -4, 0, 4, 8):
            c.vline(cx + dx, by - 14, 14, LEAF_MID if not is_gold else GOLD_MID)
            c.vline(cx + dx + 1, by - 12, 10, LEAF_BASE if not is_gold else GOLD_BASE)
            # Drooping grain panicle arch
            c.rect(cx + dx, by - 17, 3, 4, GOLD_MID)
            c.rect(cx + dx + 2, by - 16, 3, 5, GOLD_BASE)
            c.rect(cx + dx + 3, by - 14, 2, 4, GOLD_HI if is_gold else GOLD_LIGHT)
    elif crop_id == 'crop_corn':
        # Tall corn stalks with plump yellow cobs
        for dx in (-6, 2):
            c.rect(cx + dx + 1, by - 19, 2, 19, LEAF_MID)
            c.hline(cx + dx - 2, by - 12, 8, LEAF_BASE)
            c.hline(cx + dx - 1, by - 16, 7, LEAF_LIGHT)
            # Corn cob
            c.rect(cx + dx + 2, by - 13, 4, 7, INK_WOOD)
            c.rect(cx + dx + 3, by - 12, 2, 5, GOLD_HI if is_gold else GOLD_LIGHT)
            c.dot(cx + dx + 3, by - 10, GOLD_BASE)
            # Golden silk tassel at top
            c.hline(cx + dx, by - 20, 4, GOLD_LIGHT)
    elif crop_id == 'crop_watermelon':
        # Lush vines + 2 iconic striped Long An watermelons!
        c.foliage_puff(cx - 6, by - 8, 5, 4, seed=51)
        c.foliage_puff(cx + 6, by - 8, 5, 4, seed=52)
        for mx, my, rx, ry in [(cx - 3, by - 4, 6, 5), (cx + 6, by - 3, 5, 4)]:
            body = GOLD_BASE if is_gold else LEAF_BASE
            stripe = GOLD_DARK if is_gold else LEAF_DARK
            hi = GOLD_HI if is_gold else LEAF_HI
            c.ellipse(mx, my, rx + 1, ry + 1, INK_LEAF)
            c.ellipse(mx, my, rx, ry, body)
            for sx in (-3, 0, 3):
                c.vline(mx + sx, my - ry + 1, ry * 2 - 1, stripe)
            c.rect(mx - 2, my - ry + 1, 3, 2, hi)
    elif crop_id == 'crop_tomato':
        # Staked lush bush laden with glossy red cherry tomatoes!
        c.vline(cx, by - 18, 18, WOOD_MID)
        c.foliage_puff(cx, by - 10, 9, 7, seed=61)
        t_col = GOLD_BASE if is_gold else RED_BASE
        t_hi = GOLD_HI if is_gold else RED_HI
        for tx, ty in [(cx - 5, by - 8), (cx + 4, by - 9), (cx - 1, by - 13), (cx + 2, by - 5), (cx - 4, by - 4)]:
            c.ellipse(tx, ty, 3, 3, INK_ROOF)
            c.ellipse(tx, ty, 2, 2, t_col)
            c.dot(tx - 1, ty - 1, t_hi)
            c.dot(tx, ty - 2, LEAF_HI)
    elif crop_id == 'crop_chili':
        # Bushy plant with blazing red upright chili pods (Ớt Hiểm Chỉ Thiên)
        c.foliage_puff(cx, by - 7, 8, 6, seed=71)
        p_col = GOLD_BASE if is_gold else RED_BASE
        p_hi = GOLD_HI if is_gold else RED_HI
        for px, py in [(cx - 6, by - 11), (cx - 2, by - 14), (cx + 2, by - 13), (cx + 6, by - 10), (cx, by - 9)]:
            c.rect(px, py, 2, 5, INK_ROOF)
            c.vline(px, py, 4, p_col)
            c.dot(px, py, p_hi)
            c.dot(px, py + 4, LEAF_HI)
    elif crop_id == 'crop_carrot':
        # Plump orange carrots bursting out of soil with feathery greens!
        c_base = GOLD_BASE if is_gold else ORANGE_BASE
        c_hi = GOLD_HI if is_gold else ORANGE_HI
        for dx in (-6, 0, 6):
            c.foliage_puff(cx + dx, by - 11, 4, 4, seed=80 + dx)
            c.polygon([(cx + dx - 3, by - 7), (cx + dx + 3, by - 7), (cx + dx, by + 1)], INK_WOOD)
            c.polygon([(cx + dx - 2, by - 7), (cx + dx + 2, by - 7), (cx + dx, by)], c_base)
            c.vline(cx + dx - 1, by - 7, 5, c_hi)
    elif crop_id == 'crop_sunflower':
        # Two towering sunflowers with big radiant petals!
        for dx, top_y in [(-4, by - 18), (5, by - 15)]:
            c.rect(cx + dx, top_y + 4, 2, by - top_y - 4, LEAF_MID)
            c.ellipse(cx + dx - 3, top_y + 10, 3, 2, LEAF_BASE)
            c.ellipse(cx + dx + 4, top_y + 12, 3, 2, LEAF_LIGHT)
            # Flower head
            c.ellipse(cx + dx + 1, top_y, 6, 6, INK_WOOD)
            c.ellipse(cx + dx + 1, top_y, 5, 5, GOLD_BASE)
            c.ellipse(cx + dx, top_y - 1, 4, 4, GOLD_HI if is_gold else GOLD_LIGHT)
            c.ellipse(cx + dx + 1, top_y, 2, 2, WOOD_DARK)
            c.dot(cx + dx, top_y - 1, GOLD_MID)
    elif crop_id == 'crop_strawberry':
        # Scalloped berry bush with juicy ruby strawberries!
        c.foliage_puff(cx, by - 7, 9, 6, seed=91)
        b_col = GOLD_BASE if is_gold else RED_BASE
        b_hi = GOLD_HI if is_gold else PINK_LIGHT
        for bx, by_s in [(cx - 5, by - 4), (cx, by - 3), (cx + 5, by - 5), (cx - 2, by - 9), (cx + 3, by - 10)]:
            c.ellipse(bx, by_s, 3, 3, INK_ROOF)
            c.ellipse(bx, by_s, 2, 2, b_col)
            c.dot(bx - 1, by_s - 1, b_hi)
            c.dot(bx + 1, by_s, GOLD_HI)  # tiny seeds
            c.hline(bx - 1, by_s - 2, 3, LEAF_HI)
    elif crop_id == 'crop_golden_lotus':
        # Radiant Imperial Golden Lotus (Sen Vàng Hoàng Kim)
        c.ellipse(cx - 5, by - 3, 7, 4, LEAF_MID)
        c.ellipse(cx - 5, by - 4, 6, 3, LEAF_BASE)
        c.ellipse(cx + 5, by - 2, 6, 3, LEAF_BASE)
        c.hline(cx - 8, by - 5, 5, LEAF_HI)
        # Luminous multi-tiered golden petals
        c.ellipse(cx, by - 9, 7, 6, GOLD_DARK)
        c.ellipse(cx, by - 10, 6, 5, GOLD_BASE)
        c.ellipse(cx, by - 11, 5, 4, GOLD_LIGHT)
        c.ellipse(cx, by - 12, 3, 4, GOLD_HI)
        c.dot(cx, by - 13, WALL_HI)
        if is_gold:
            c.dot(cx - 6, by - 15, GLASS_HI)
            c.dot(cx + 6, by - 14, GLASS_HI)
    elif crop_id == 'crop_jasmine':
        # Fragrant Bien Hoa White Jasmine shrub studded with ivory star blossoms!
        c.foliage_puff(cx - 3, by - 7, 7, 6, seed=101)
        c.foliage_puff(cx + 4, by - 8, 7, 6, seed=102)
        p_col = GOLD_HI if is_gold else WALL_HI
        p_mid = GOLD_LIGHT if is_gold else WALL_BASE
        for jx, jy in [(cx - 6, by - 10), (cx, by - 13), (cx + 6, by - 10), (cx - 3, by - 6), (cx + 3, by - 6)]:
            c.dot(jx, jy - 1, p_col)
            c.dot(jx - 1, jy, p_col)
            c.dot(jx + 1, jy, p_mid)
            c.dot(jx, jy + 1, p_mid)
            c.dot(jx, jy, GOLD_BASE)
    elif crop_id == 'crop_lavender':
        # Tall fragrant royal-lavender plumes rising over silvery-sage bush
        c.foliage_puff(cx, by - 5, 9, 5, seed=103, ramp=(SAGE_HI, SAGE_BASE, SAGE_MID, SAGE_DARK, INK_OLIVE))
        sp_hi = GOLD_HI if is_gold else PURPLE_HI
        sp_bs = GOLD_BASE if is_gold else PURPLE_BASE
        sp_dk = GOLD_DARK if is_gold else PURPLE_MID
        for dx, top_y in [(-7, by - 17), (-3, by - 20), (1, by - 19), (5, by - 20), (8, by - 16)]:
            c.vline(cx + dx, top_y + 4, by - top_y - 6, SAGE_MID)
            c.rect(cx + dx - 1, top_y + 1, 3, 7, sp_dk)
            c.rect(cx + dx - 1, top_y, 2, 6, sp_bs)
            c.dot(cx + dx, top_y, sp_hi)
            c.dot(cx + dx - 1, top_y + 3, sp_hi)
    elif crop_id == 'crop_oolong_tea':
        # Sculpted highland terraced emerald Oolong tea shrub topped with tender jade-gold buds!
        c.rect(cx - 2, by - 6, 4, 6, WOOD_DARK)
        c.foliage_puff(cx - 5, by - 8, 6, 5, seed=105)
        c.foliage_puff(cx + 5, by - 8, 6, 5, seed=106)
        c.foliage_puff(cx, by - 11, 8, 6, seed=107)
        bud_col = GOLD_HI if is_gold else BAMBOO_HI
        bud_hi = WALL_HI if is_gold else LEAF_HI
        for bx, by_t in [(cx - 6, by - 12), (cx - 2, by - 15), (cx + 2, by - 15), (cx + 6, by - 12), (cx, by - 11)]:
            c.rect(bx, by_t, 2, 3, bud_col)
            c.dot(bx, by_t - 1, bud_hi)
    elif crop_id == 'crop_robusta_coffee':
        # Rich Dong Nai Robusta coffee bush laden with crimson coffee cherries!
        c.rect(cx - 1, by - 12, 3, 12, WOOD_DARK)
        c.foliage_puff(cx, by - 11, 9, 7, seed=109)
        ch_col = GOLD_BASE if is_gold else RED_BASE
        ch_hi = GOLD_HI if is_gold else RED_HI
        for kx, ky in [(cx - 6, by - 10), (cx - 2, by - 14), (cx + 3, by - 13), (cx + 6, by - 9), (cx - 1, by - 7), (cx + 4, by - 7)]:
            c.ellipse(kx, ky, 2, 2, INK_ROOF)
            c.dot(kx, ky, ch_col)
            c.dot(kx - 1, ky - 1, ch_hi)
            c.dot(kx + 1, ky, RED_DARK if not is_gold else GOLD_DARK)
    elif crop_id == 'crop_velvet_rose':
        # Heirloom Crimson Velvet Rose bush with layered petals & glistening dew!
        c.foliage_puff(cx, by - 8, 9, 6, seed=111)
        r_dk = GOLD_DARK if is_gold else RED_DARK
        r_bs = GOLD_BASE if is_gold else RED_BASE
        r_hi = GOLD_HI if is_gold else PINK_HI
        for rx, ry in [(cx - 5, by - 11), (cx + 5, by - 11), (cx, by - 15), (cx - 3, by - 6), (cx + 4, by - 6)]:
            c.ellipse(rx, ry, 3, 3, r_dk)
            c.ellipse(rx, ry, 2, 2, r_bs)
            c.dot(rx - 1, ry - 1, r_hi)
            c.dot(rx, ry, GOLD_LIGHT if is_gold else PINK_LIGHT)

    # Golden mutation radiant sparkles (plus subtle mature shimmer)
    glints = [(cx - 9, by - 16), (cx + 9, by - 14), (cx, by - 21)] if is_gold else [(cx + 8, by - 15)]
    for gx, gy in glints:
        c.dot(gx, gy, WALL_HI)
        c.dot(gx - 1, gy, GOLD_LIGHT)
        c.dot(gx + 1, gy, GOLD_LIGHT)
        c.dot(gx, gy - 1, GOLD_LIGHT)
        c.dot(gx, gy + 1, GOLD_LIGHT)

    return c


def build_crops_atlas(out_dir: Path) -> dict:
    fw, fh = 28, 30
    cols = 6
    rows = len(CROP_IDS)
    atlas = PixelCanvas(fw * cols, fh * rows, TRANSPARENT)
    for r, cid in enumerate(CROP_IDS):
        for s in range(cols):
            frame = paint_crop_frame(cid, s)
            atlas.paste(frame, s * fw, r * fh)
    atlas.save_2x(str(out_dir / 'crops_atlas.png'))
    return {
        'file': '/farm/sprites/crops_atlas.png',
        'frameWidth': fw * 2,
        'frameHeight': fh * 2,
        'columns': cols,
        'cropRows': {cid: i for i, cid in enumerate(CROP_IDS)},
        'stageCols': {'seed': 0, 'sprout': 1, 'blooming': 2, 'mature': 3, 'mature_golden': 4, 'withered': 5},
    }


# =============================================================================
# 3. UNIFIED 2x LIVESTOCK SPRITESHEETS (ZERO MIXELS, TRUE PECK & SWIM FRAMES!)
# =============================================================================


def build_livestock_sheets(out_dir: Path) -> dict:
    meta: dict = {}

    # --- 3.1 CHICKEN SHEET (3 rows: rooster, hen, chick x 8 cols: 0-1 idle, 2-3 TRUE PECK, 4-7 walk) ---
    # 16x16 logical -> 32x32 px
    cfw, cfh = 16, 16
    ch = PixelCanvas(cfw * 8, cfh * 3, TRANSPARENT)
    roles = [
        ('rooster', TERRA_BASE, TERRA_HI, RED_BASE, LEAF_DARK),
        ('hen', WALL_BASE, WALL_HI, RED_BASE, SAND_EDGE),
        ('chick', CHICK_YELLOW, GOLD_HI, ORANGE_BASE, CHICK_SHADE),
    ]
    for row, (role, body, hi, comb, wing) in enumerate(roles):
        for f in range(8):
            t = PixelCanvas(cfw, cfh, TRANSPARENT)
            is_peck = f in (2, 3)
            is_walk = f >= 4
            step = f - 4 if is_walk else 0
            bob = -1 if (f == 1 or (is_walk and step in (1, 3))) else 0

            if role == 'chick':
                t.hline(5, 14, 6, SHADOW)
                # Tiny orange feet
                fl = 6 + (1 if is_walk and step == 0 else 0)
                fr = 9 - (1 if is_walk and step == 2 else 0)
                t.dot(fl, 13, ORANGE_BASE)
                t.dot(fr, 13, ORANGE_BASE)
                # Chubby chick body
                t.ellipse(8, 10 + bob, 4, 3, INK_CREATURE)
                t.ellipse(8, 10 + bob, 3, 2, body)
                t.dot(7, 9 + bob, hi)
                if is_peck:
                    t.dot(12, 12 + (1 if f == 3 else 0), ORANGE_BASE)
                    t.dot(10, 11, INK_CREATURE)
                else:
                    t.dot(10, 9 + bob, INK_CREATURE)
                    t.dot(12, 10 + bob, ORANGE_BASE)
            else:
                t.hline(4, 14, 8, SHADOW)
                # Feet (4-frame walk cycle)
                lx = 6 + (1 if is_walk and step == 0 else (-1 if is_walk and step == 2 else 0))
                rx = 10 + (-1 if is_walk and step == 0 else (1 if is_walk and step == 2 else 0))
                t.rect(lx, 12, 2, 2, ORANGE_BASE)
                t.rect(rx, 12, 2, 2, ORANGE_MID)
                # Tail feathers (rooster has proud curved plume!)
                if role == 'rooster':
                    t.rect(2, 6 + bob, 3, 4, LEAF_DARK)
                    t.dot(2, 5 + bob, LEAF_BASE)
                    t.dot(3, 6 + bob, TERRA_HI)
                else:
                    t.rect(3, 8 + bob, 2, 3, wing)
                # Plump body
                t.ellipse(8, 9 + bob, 5, 4, INK_CREATURE)
                t.ellipse(8, 9 + bob, 4, 3, body)
                t.hline(6, 7 + bob, 4, hi)
                t.rect(5, 9 + bob, 4, 2, wing)
                if is_peck:
                    # TRUE downward pecking pose! Head dips to ground!
                    dip = 1 if f == 3 else 0
                    t.ellipse(12, 11 + dip, 3, 2, INK_CREATURE)
                    t.ellipse(12, 11 + dip, 2, 1, body)
                    t.dot(13, 11 + dip, INK_CREATURE)
                    t.dot(14, 12 + dip, ORANGE_BASE)  # beak pecking grain
                    t.dot(11, 9 + dip, comb)
                else:
                    # Upright head, comb, eye, beak
                    t.ellipse(11, 6 + bob, 3, 3, INK_CREATURE)
                    t.ellipse(11, 6 + bob, 2, 2, body)
                    t.dot(10, 5 + bob, hi)
                    t.hline(10, 3 + bob, 3 if role == 'rooster' else 2, comb)
                    t.dot(11, 2 + bob, RED_HI if role == 'rooster' else comb)
                    t.dot(12, 6 + bob, INK_CREATURE)
                    t.rect(13, 6 + bob, 2, 2, ORANGE_BASE)
                    if role == 'rooster':
                        t.dot(12, 8 + bob, RED_BASE)  # wattle
            ch.paste(t, f * cfw, row * cfh)
    ch.save_2x(str(out_dir / 'livestock_chicken.png'))
    meta['chicken'] = {
        'file': '/farm/sprites/livestock_chicken.png',
        'frameWidth': cfw * 2,
        'frameHeight': cfh * 2,
        'columns': 8,
        'rows': {'rooster': 0, 'hen': 1, 'chick': 2},
    }

    # --- 3.2 DUCK SHEET (2 rows x 4 cols: Row 0 = Land idle/waddle, Row 1 = DEDICATED WATER SWIM!) ---
    # 16x16 logical -> 32x32 px
    dfw, dfh = 16, 16
    dk = PixelCanvas(dfw * 4, dfh * 2, TRANSPARENT)
    for row in range(2):
        swimming = row == 1
        for f in range(4):
            t = PixelCanvas(dfw, dfh, TRANSPARENT)
            bob = -1 if (f % 2 == 1) else 0
            if not swimming:
                # Land shadow & orange webbed feet
                t.hline(4, 14, 8, SHADOW)
                lx = 6 + (1 if f == 2 else 0)
                rx = 9 + (1 if f == 3 else 0)
                t.rect(lx, 12, 2, 2, ORANGE_BASE)
                t.rect(rx, 12, 2, 2, ORANGE_MID)
            else:
                # Swimming water wake ring — NO FEET VISIBLE IN WATER!
                ring_r = 6 if f % 2 == 0 else 7
                t.ellipse(8, 12, ring_r, 2, WATER_GLINT)
                t.hline(4, 12, 8, WATER_FOAM)
                t.dot(2 if f % 2 == 0 else 3, 12, WATER_FOAM)
            # Plumage body (sits slightly lower when floating on water)
            by = 10 if swimming else 9
            t.ellipse(7, by + bob, 5, 3, INK_CREATURE)
            t.ellipse(7, by + bob, 4, 2, WALL_HI)
            t.hline(5, by + 1 + bob, 4, WALL_MID)
            t.rect(3, by - 1 + bob, 2, 2, WALL_BASE)  # tail
            # Neck & Head
            t.ellipse(11, by - 4 + bob, 3, 3, INK_CREATURE)
            t.ellipse(11, by - 4 + bob, 2, 2, WALL_HI)
            t.dot(12, by - 4 + bob, INK_CREATURE)
            t.rect(13, by - 4 + bob, 3, 2, ORANGE_BASE)
            t.hline(13, by - 4 + bob, 2, ORANGE_HI)
            if swimming:
                # Waterline gently clips bottom of floating duck belly
                t.hline(3, 12, 10, WATER_SHALLOW)
                t.hline(4, 12, 4, WATER_FOAM)
            dk.paste(t, f * dfw, row * dfh)
    dk.save_2x(str(out_dir / 'livestock_duck.png'))
    meta['duck'] = {
        'file': '/farm/sprites/livestock_duck.png',
        'frameWidth': dfw * 2,
        'frameHeight': dfh * 2,
        'columns': 4,
        'rows': {'land': 0, 'swim': 1},
    }

    # --- 3.3 COW SHEET (26x22 logical -> 52x44 px, 2 rows: Holstein / Golden x 6 cols: 0-1 idle, 2-5 walk) ---
    cow_w, cow_h = 26, 22
    cw = PixelCanvas(cow_w * 6, cow_h * 2, TRANSPARENT)
    cow_variants = [
        ('holstein', WALL_HI, WALL_MID, COW_PATCH),
        ('golden', SAND_HI, SAND_BASE, WOOD_MID),
    ]
    for row, (_vname, coat, shade, patch) in enumerate(cow_variants):
        for f in range(6):
            t = PixelCanvas(cow_w, cow_h, TRANSPARENT)
            is_walk = f >= 2
            step = f - 2 if is_walk else 0
            bob = -1 if (is_walk and step in (1, 3)) else 0
            t.ellipse(13, 20, 10, 2, SHADOW)
            # 4 legs with crisp hooves
            offsets = [0, 0, 0, 0] if not is_walk else ([1, -1, -1, 1] if step in (0, 1) else [-1, 1, 1, -1])
            for idx, lx in enumerate([6, 9, 14, 17]):
                t.rect(lx + offsets[idx], 15 + bob, 2, 5, INK_CREATURE)
                t.vline(lx + offsets[idx], 15 + bob, 4, shade)
                t.hline(lx + offsets[idx], 19 + bob, 2, INK_CREATURE)
            # Tail
            t.vline(3, 10 + bob, 5, INK_CREATURE)
            t.dot(3, 15 + bob + (1 if f == 1 else 0), patch)
            # Body
            t.ellipse(12, 11 + bob, 8, 5, INK_CREATURE)
            t.ellipse(12, 11 + bob, 7, 4, coat)
            t.hline(6, 14 + bob, 11, shade)
            # Cute cow patches
            t.rect(8, 8 + bob, 4, 4, patch)
            t.rect(14, 10 + bob, 3, 3, patch)
            # Head
            t.ellipse(20, 9 + bob, 5, 5, INK_CREATURE)
            t.ellipse(20, 9 + bob, 4, 4, coat)
            t.rect(18, 6 + bob, 3, 2, patch)
            # Horns & Ears
            t.rect(17, 4 + bob, 2, 2, GOLD_LIGHT)
            t.rect(21, 4 + bob, 2, 2, GOLD_LIGHT)
            t.dot(16, 7 + bob, shade)
            # Pink muzzle + chewing animation on frame 1!
            chew = 1 if f == 1 else 0
            t.rect(20, 10 + bob + chew, 5, 4, PINK_LIGHT)
            t.dot(21, 11 + bob + chew, PINK_DARK)
            t.dot(23, 11 + bob + chew, PINK_DARK)
            # Eyes
            t.dot(19, 8 + bob, INK_CREATURE)
            t.dot(22, 8 + bob, INK_CREATURE)
            cw.paste(t, f * cow_w, row * cow_h)
    cw.save_2x(str(out_dir / 'livestock_cow.png'))
    meta['cow'] = {'file': '/farm/sprites/livestock_cow.png', 'frameWidth': cow_w * 2, 'frameHeight': cow_h * 2, 'columns': 6}

    # --- 3.4 PIG SHEET (22x18 logical -> 44x36 px, 6 cols: 0-1 idle/snuffle, 2-5 trot) ---
    pw, ph = 22, 18
    pg = PixelCanvas(pw * 6, ph, TRANSPARENT)
    for f in range(6):
        t = PixelCanvas(pw, ph, TRANSPARENT)
        is_walk = f >= 2
        step = f - 2 if is_walk else 0
        bob = -1 if (is_walk and step in (1, 3)) else 0
        t.ellipse(11, 16, 8, 2, SHADOW)
        offs = [0, 0] if not is_walk else ([1, -1] if step < 2 else [-1, 1])
        for idx, lx in enumerate([6, 13]):
            t.rect(lx + offs[idx], 13 + bob, 3, 3, PIG_MID)
            t.hline(lx + offs[idx], 15 + bob, 3, PIG_DARK)
        # Curly tail
        t.dot(3, 9 + bob + (1 if f == 1 else 0), PIG_MID)
        t.dot(2, 8 + bob, PIG_BASE)
        # Chubby Nam Bo spotted pig body
        t.ellipse(10, 10 + bob, 7, 5, INK_CREATURE)
        t.ellipse(10, 10 + bob, 6, 4, PIG_BASE)
        t.ellipse(9, 9 + bob, 4, 2, PIG_LIGHT)
        # Rustic dark mud/dapple spots
        t.rect(7, 7 + bob, 3, 3, WOOD_DARK)
        t.rect(11, 9 + bob, 3, 2, WOOD_MID)
        # Head, floppy ear & snout
        t.ellipse(16, 9 + bob, 4, 4, INK_CREATURE)
        t.ellipse(16, 9 + bob, 3, 3, PIG_BASE)
        t.rect(14, 5 + bob, 3, 3, PIG_DARK)
        t.dot(17, 8 + bob, INK_CREATURE)
        t.rect(18, 9 + bob + (1 if f == 1 else 0), 3, 3, PIG_MID)
        t.dot(19, 10 + bob + (1 if f == 1 else 0), PIG_DARK)
        pg.paste(t, f * pw, 0)
    pg.save_2x(str(out_dir / 'livestock_pig.png'))
    meta['pig'] = {'file': '/farm/sprites/livestock_pig.png', 'frameWidth': pw * 2, 'frameHeight': ph * 2, 'columns': 6}

    # --- 3.5 GOAT SHEET (22x20 logical -> 44x40 px, 6 cols) ---
    gw, gh = 22, 20
    gt = PixelCanvas(gw * 6, gh, TRANSPARENT)
    for f in range(6):
        t = PixelCanvas(gw, gh, TRANSPARENT)
        is_walk = f >= 2
        step = f - 2 if is_walk else 0
        bob = -1 if (is_walk and step in (1, 3)) else 0
        t.ellipse(11, 18, 7, 2, SHADOW)
        offs = [0, 0, 0, 0] if not is_walk else ([1, -1, -1, 1] if step < 2 else [-1, 1, 1, -1])
        for idx, lx in enumerate([6, 8, 12, 14]):
            t.rect(lx + offs[idx], 13 + bob, 2, 5, WOOD_DARK)
            t.vline(lx + offs[idx], 13 + bob, 4, WOOD_BASE)
        t.ellipse(10, 10 + bob, 6, 4, INK_CREATURE)
        t.ellipse(10, 10 + bob, 5, 3, WOOD_LIGHT)
        t.ellipse(9, 10 + bob, 3, 2, WALL_BASE)
        t.rect(4, 8 + bob, 2, 2, WALL_HI)  # upturned tail
        # Slender neck, horns & goatee
        t.ellipse(16, 7 + bob, 4, 4, INK_CREATURE)
        t.ellipse(16, 7 + bob, 3, 3, WOOD_LIGHT)
        t.rect(14, 2 + bob, 2, 3, GOLD_LIGHT)  # horn
        t.dot(17, 6 + bob, INK_CREATURE)
        t.rect(18, 8 + bob, 3, 2, WALL_HI)
        t.rect(17 + (1 if f == 1 else 0), 10 + bob, 2, 3, WALL_HI)  # goatee
        gt.paste(t, f * gw, 0)
    gt.save_2x(str(out_dir / 'livestock_goat.png'))
    meta['goat'] = {'file': '/farm/sprites/livestock_goat.png', 'frameWidth': gw * 2, 'frameHeight': gh * 2, 'columns': 6}

    # --- 3.6 SHEEP SHEET (22x20 logical -> 44x40 px, 2 rows: fluffy / sheared x 6 cols) ---
    sh = PixelCanvas(gw * 6, gh * 2, TRANSPARENT)
    for row in range(2):
        sheared = row == 1
        for f in range(6):
            t = PixelCanvas(gw, gh, TRANSPARENT)
            is_walk = f >= 2
            step = f - 2 if is_walk else 0
            bob = -1 if (is_walk and step in (1, 3)) else 0
            t.ellipse(11, 18, 8, 2, SHADOW)
            offs = [0, 0] if not is_walk else ([1, -1] if step < 2 else [-1, 1])
            for idx, lx in enumerate([6, 13]):
                t.rect(lx + offs[idx], 14 + bob, 2, 4, SHEEP_FACE)
            if not sheared:
                # Fluffy cloud wool with crisp soft slate outline!
                t.ellipse(7, 8 + bob, 4, 3, INK_STONE)
                t.ellipse(12, 8 + bob, 4, 3, INK_STONE)
                t.ellipse(10, 10 + bob, 7, 5, INK_STONE)
                t.ellipse(10, 10 + bob, 6, 4, WALL_HI)
                t.ellipse(7, 8 + bob, 3, 2, WALL_HI)
                t.ellipse(12, 8 + bob, 3, 2, WALL_HI)
                t.hline(6, 13 + bob, 8, WALL_MID)
            else:
                # Slim warm-cream sheared body
                t.ellipse(10, 11 + bob, 5, 4, INK_STONE)
                t.ellipse(10, 11 + bob, 4, 3, SAND_HI)
            # Cute dark face & wool tuft
            t.ellipse(17, 9 + bob, 3, 3, INK_CREATURE)
            t.ellipse(17, 9 + bob, 2, 2, SHEEP_FACE)
            t.dot(18, 9 + bob, WALL_HI)  # eye highlight
            if not sheared:
                t.hline(16, 6 + bob, 3, WALL_HI)
            sh.paste(t, f * gw, row * gh)
    sh.save_2x(str(out_dir / 'livestock_sheep.png'))
    meta['sheep'] = {
        'file': '/farm/sprites/livestock_sheep.png',
        'frameWidth': gw * 2,
        'frameHeight': gh * 2,
        'columns': 6,
        'rows': {'fluffy': 0, 'sheared': 1},
    }

    # --- 3.7 BUZZING BEE SWARM (4 frames x 16x16 logical -> 128x32 px) ---
    bs = PixelCanvas(64, 16, TRANSPARENT)
    bee_paths = [
        [(4, 6), (11, 10), (8, 4)],
        [(6, 4), (10, 11), (5, 9)],
        [(9, 5), (6, 11), (12, 8)],
        [(7, 8), (12, 6), (4, 10)],
    ]
    for f, positions in enumerate(bee_paths):
        t = PixelCanvas(16, 16, TRANSPARENT)
        for bx, by in positions:
            t.dot(bx, by - 1, GLASS_HI)  # fluttering wing
            t.dot(bx, by, GOLD_HI)
            t.dot(bx + 1, by, INK_WOOD)
            t.dot(bx + 2, by, GOLD_BASE)
        bs.paste(t, f * 16, 0)
    bs.save_2x(str(out_dir / 'livestock_bees.png'))
    meta['bees'] = {'file': '/farm/sprites/livestock_bees.png', 'frameWidth': 32, 'frameHeight': 32, 'columns': 4}

    return meta


# =============================================================================
# 4. CRISP PIXEL READINESS & STATUS BUBBLES (16 icons x 16x16 logical -> 32x32 px)
# =============================================================================

ICON_NAMES = [
    'egg',
    'duck_egg',
    'milk',
    'goat_milk',
    'wool',
    'truffle',
    'honey',
    'royal_honey',
    'fruit',
    'artisan_done',
    'order_ready',
    'hungry',
    'heart',
    'water_drop',
    'golden_star',
    'lock',
    # Farm 3.0 badges (16..19)
    'tractor',
    'helper_work',
    'surge_coin',
    'valley_portal',
]


def build_status_icons(out_dir: Path) -> dict:
    fw, fh = 16, 16
    sheet = PixelCanvas(fw * len(ICON_NAMES), fh, TRANSPARENT)

    for idx, name in enumerate(ICON_NAMES):
        t = PixelCanvas(fw, fh, TRANSPARENT)
        # Warm cream pixel bubble with bottom pointer tail
        t.rect(2, 1, 12, 11, INK_WOOD)
        t.rect(1, 2, 14, 9, INK_WOOD)
        t.rect(2, 2, 12, 9, WALL_HI)
        t.hline(3, 2, 10, GOLD_HI)
        t.hline(2, 10, 12, WALL_MID)
        # Speech pointer
        t.rect(6, 12, 4, 2, INK_WOOD)
        t.rect(7, 11, 2, 2, WALL_HI)
        t.dot(7, 14, INK_WOOD)

        if name == 'egg':
            t.ellipse(8, 7, 3, 3, WOOD_DARK)
            t.ellipse(8, 7, 2, 2, WALL_BASE)
            t.dot(7, 6, WALL_HI)
        elif name == 'duck_egg':
            t.ellipse(8, 7, 3, 3, SAGE_DARK)
            t.ellipse(8, 7, 2, 2, GLASS_HI)
            t.dot(7, 6, WALL_HI)
        elif name in ('milk', 'goat_milk'):
            c_band = WATER_BASE if name == 'milk' else SAGE_BASE
            t.rect(6, 3, 4, 7, INK_STONE)
            t.rect(7, 4, 2, 5, WALL_HI)
            t.hline(7, 6, 2, c_band)
        elif name == 'wool':
            t.ellipse(8, 7, 4, 3, STONE_DARK)
            t.ellipse(6, 6, 2, 2, STONE_DARK)
            t.ellipse(10, 6, 2, 2, STONE_DARK)
            t.ellipse(8, 7, 3, 2, WALL_BASE)
            t.ellipse(6, 6, 1, 1, WALL_HI)
            t.ellipse(10, 6, 1, 1, WALL_HI)
            t.hline(7, 6, 3, WALL_HI)
        elif name == 'truffle':
            t.ellipse(8, 7, 3, 3, INK_WOOD)
            t.ellipse(8, 7, 2, 2, WOOD_MID)
            t.dot(7, 6, SAND_BASE)
        elif name in ('honey', 'royal_honey'):
            t.rect(5, 4, 6, 6, INK_WOOD)
            t.rect(6, 5, 4, 4, GOLD_BASE if name == 'honey' else ORANGE_BASE)
            t.hline(6, 5, 4, GOLD_HI)
            t.hline(6, 3, 4, PURPLE_BASE if name == 'royal_honey' else RED_BASE)
        elif name == 'fruit':
            t.ellipse(8, 7, 3, 3, INK_ROOF)
            t.ellipse(8, 7, 2, 2, ORANGE_BASE)
            t.dot(7, 6, GOLD_HI)
            t.dot(8, 4, LEAF_BASE)
        elif name == 'artisan_done':
            # Glowing golden star + gear sparkle
            t.ellipse(8, 6, 3, 3, GOLD_DARK)
            t.ellipse(8, 6, 2, 2, GOLD_HI)
            t.dot(8, 3, GOLD_BASE)
            t.dot(8, 9, GOLD_BASE)
            t.dot(5, 6, GOLD_BASE)
            t.dot(11, 6, GOLD_BASE)
        elif name == 'order_ready':
            t.rect(5, 3, 6, 7, WOOD_DARK)
            t.rect(6, 4, 4, 5, WALL_BASE)
            t.hline(7, 5, 2, INK_WOOD)
            t.dot(8, 8, RED_BASE)
        elif name == 'hungry':
            t.rect(5, 5, 6, 4, GOLD_DARK)
            t.rect(6, 6, 4, 2, GOLD_LIGHT)
            t.vline(8, 3, 2, RED_BASE)
        elif name == 'heart':
            t.rect(5, 5, 2, 2, RED_BASE)
            t.rect(9, 5, 2, 2, RED_BASE)
            t.rect(5, 6, 6, 2, RED_BASE)
            t.rect(6, 8, 4, 1, RED_BASE)
            t.rect(7, 9, 2, 1, RED_MID)
            t.dot(6, 5, RED_HI)
        elif name == 'water_drop':
            t.dot(8, 3, WATER_BASE)
            t.rect(7, 4, 2, 2, WATER_BASE)
            t.rect(6, 6, 4, 3, WATER_BASE)
            t.rect(7, 9, 2, 1, WATER_SHALLOW)
            t.dot(7, 6, WATER_FOAM)
        elif name == 'golden_star':
            t.vline(8, 3, 7, GOLD_BASE)
            t.hline(5, 6, 7, GOLD_BASE)
            t.rect(7, 5, 3, 3, GOLD_HI)
        elif name == 'lock':
            t.rect(6, 3, 4, 3, STONE_DARK)
            t.rect(7, 4, 2, 2, WALL_HI)
            t.rect(5, 6, 6, 4, GOLD_DARK)
            t.rect(6, 7, 4, 2, GOLD_BASE)
        elif name == 'tractor':
            # Mini red-gold tractor glyph
            t.rect(5, 5, 6, 4, BARN_BASE)
            t.hline(5, 5, 6, BARN_HI)
            t.vline(10, 3, 2, STONE_DARK)
            t.rect(4, 7, 3, 3, STONE_DARK)
            t.dot(5, 8, GOLD_LIGHT)
            t.rect(9, 8, 2, 2, STONE_DARK)
        elif name == 'helper_work':
            # Sparkling turquoise automation emblem
            t.ellipse(8, 6, 3, 3, WATER_BASE)
            t.dot(8, 6, GOLD_HI)
            t.dot(5, 4, WATER_GLINT)
            t.dot(11, 8, WATER_GLINT)
        elif name == 'surge_coin':
            # Hot-demand gold coin + blazing upward surge arrow
            t.ellipse(6, 7, 3, 3, GOLD_DARK)
            t.ellipse(6, 7, 2, 2, GOLD_HI)
            t.vline(11, 4, 6, RED_BASE)
            t.dot(10, 5, RED_HI)
            t.dot(12, 5, RED_HI)
            t.dot(11, 3, GOLD_HI)
        elif name == 'valley_portal':
            # Pink blossom archway emblem
            t.rect(4, 4, 8, 2, TERRA_BASE)
            t.vline(5, 6, 4, WOOD_DARK)
            t.vline(10, 6, 4, WOOD_DARK)
            t.dot(8, 6, PINK_BASE)
            t.dot(7, 7, PINK_HI)
            t.dot(9, 7, PINK_HI)

        sheet.paste(t, idx * fw, 0)

    sheet.save_2x(str(out_dir / 'farm_icons_atlas.png'))
    return {
        'file': '/farm/sprites/farm_icons_atlas.png',
        'frameWidth': fw * 2,
        'frameHeight': fh * 2,
        'icons': {name: i for i, name in enumerate(ICON_NAMES)},
    }


def run() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    s_dir = repo_root / 'apps/web/public/farm/sprites'
    s_dir.mkdir(parents=True, exist_ok=True)

    manifest = {
        'plotBeds': build_plot_beds(s_dir),
        'crops': build_crops_atlas(s_dir),
        'livestock': build_livestock_sheets(s_dir),
        'icons': build_status_icons(s_dir),
        'orchard': {
            'file': '/farm/foliage/orchard_trees.png',
            'frameWidth': 96,
            'frameHeight': 112,
            'columns': 4,
            'speciesRows': {'tree_mango': 0, 'tree_orange': 1, 'tree_pomelo': 2, 'tree_durian': 3},
            'stageCols': {'sapling': 0, 'growing': 1, 'blossoming': 2, 'fruit_ready': 3},
        },
    }
    (s_dir / 'sprites_manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(f'Generated crops, plot beds, livestock, and icon atlases in {s_dir}')


if __name__ == '__main__':
    run()

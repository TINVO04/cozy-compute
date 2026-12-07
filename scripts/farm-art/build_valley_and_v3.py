#!/usr/bin/env python3
"""
Farm 3.0 Museum-Grade 2x Pixel-Art Generator:
- Bidirectional Floral Portal Arches (East Valley Gate, Valley Return Gate, Wharf Arch)
- Flower Valley Landmarks (Tractor Depot, Helper Lodge, AI Scarecrow Pedestal, Flower Pavilion)
- 3 Distinct Vietnamese Floating Market Merchant Boats (Ghe Cho Noi)
- 4-Direction Animated Drivable Tractors (Lv.1 Barn Red, Lv.2 Emerald Steel, Lv.3 Imperial Gold)
- 4 Animated 2x Farm Helpers (4-dir x 6-col idle/walk/work) & 3-Tier Animated Smart AI Scarecrow

Strict 2x integer pixel scale (1x logical -> 2x NEAREST), zero #000000, zero alpha halos.
Direction row order strictly matches players.ts: 0=Down, 1=Left, 2=Right, 3=Up.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from build_buildings import SHADOW_SOFT, draw_door, draw_gable_dormer, draw_window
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
    GLASS_GLINT,
    GLASS_HI,
    GOLD_BASE,
    GOLD_DARK,
    GOLD_HI,
    GOLD_LIGHT,
    GOLD_MID,
    INK_CREATURE,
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
    SAGE_LIGHT,
    SAGE_MID,
    SAND_BASE,
    SAND_EDGE,
    SAND_HI,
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
    WALL_HI,
    WALL_MID,
    WALL_SHADE,
    WATER_BASE,
    WATER_DEEP,
    WATER_FOAM,
    WATER_GLINT,
    WATER_MID,
    WATER_SHALLOW,
    WOOD_BASE,
    WOOD_DARK,
    WOOD_DEEP,
    WOOD_HI,
    WOOD_LIGHT,
    WOOD_MID,
    PixelCanvas,
    RGBA,
    draw_signboard,
    hex_rgba,
)

SKIN_LIGHT = hex_rgba('#fce0c5')
SKIN_BASE = hex_rgba('#f0c29e')
SKIN_SHADE = hex_rgba('#d49a74')
HAIR_DARK = hex_rgba('#3b2d30')
TEAL_HI = hex_rgba('#8be0db')
TEAL_BASE = hex_rgba('#43a8ab')
TEAL_DARK = hex_rgba('#296d78')
INDIGO_HI = hex_rgba('#8ca2d6')
INDIGO_BASE = hex_rgba('#566da3')
INDIGO_DARK = hex_rgba('#364670')
AI_CYAN_HI = hex_rgba('#c7fff9')
AI_CYAN_BASE = hex_rgba('#4ae3db')
AI_CYAN_DARK = hex_rgba('#1e8e94')


# =============================================================================
# 1. BIDIRECTIONAL FLORAL PORTAL ARCHES & FLOATING MARKET WHARF ARCH
# =============================================================================


def _build_floral_arch(
    out_dir: Path,
    prefix: str,
    label: str,
    plaque_bg: RGBA,
    plaque_border: RGBA,
    plaque_ink: RGBA,
    bloom_cols: list[RGBA],
    w: int = 72,
    h: int = 76,
) -> None:
    """Walk-under Vietnamese bamboo & terracotta floral archway framing a 3-tile E-W road."""
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    cx = w // 2
    # Top and bottom stone-footed timber/bamboo gate pillars spanning rows 15..17 / 16..18
    for py in (18, 62):
        base.ellipse(cx, py + 8, 9, 3, SHADOW_SOFT)
        base.rect(cx - 5, py - 9, 10, 17, INK_WOOD)
        base.rect(cx - 4, py - 8, 8, 15, WOOD_BASE)
        base.vline(cx - 3, py - 8, 15, WOOD_HI)
        base.vline(cx + 2, py - 8, 15, WOOD_DARK)
        # Decorative bamboo wrapping bands
        base.hline(cx - 4, py - 3, 8, BAMBOO_HI)
        base.hline(cx - 4, py + 2, 8, BAMBOO_BASE)
        # Carved stone plinth
        base.rect(cx - 6, py + 5, 12, 4, INK_STONE)
        base.rect(cx - 5, py + 6, 10, 2, STONE_HI)
        # Climbing floral foliage around pillar bases
        base.foliage_puff(cx - 6, py + 2, 4, 3, seed=py + 1, bloom_cols=bloom_cols)
        base.foliage_puff(cx + 6, py + 2, 4, 3, seed=py + 9, bloom_cols=bloom_cols)

    # Overhead curved terracotta roof + floral trellis + signboard + twin hanging lanterns
    roof_w = w - 10
    over.tiled_roof(5, 4, roof_w, 15, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    over.rect(3, 2, 4, 5, TERRA_HI)
    over.rect(w - 7, 2, 4, 5, TERRA_HI)
    over.hline(7, 3, roof_w - 4, GOLD_LIGHT)

    # Trailing bougainvillea / jasmine blossoms along roof corners
    over.foliage_puff(10, 16, 6, 4, seed=11, bloom_cols=bloom_cols)
    over.foliage_puff(w - 11, 16, 6, 4, seed=22, bloom_cols=bloom_cols)

    draw_signboard(over, cx, 17, label, bg=plaque_bg, border=plaque_border, ink=plaque_ink, pad_x=3, pad_y=2)

    # Twin glowing festival lanterns cleanly below plaque
    for lx in (10, w - 15):
        over.vline(lx + 2, 28, 3, INK_WOOD)
        over.rect(lx, 31, 5, 7, RED_DARK)
        over.rect(lx + 1, 32, 3, 5, GOLD_LIGHT if plaque_bg == RED_MID else RED_BASE)
        over.dot(lx + 2, 33, GOLD_HI)
        over.hline(lx + 1, 31, 3, GOLD_LIGHT)
        over.hline(lx + 1, 37, 3, GOLD_LIGHT)

    base.save_2x(str(out_dir / f'{prefix}_base.png'))
    over.save_2x(str(out_dir / f'{prefix}_overhang.png'))


def build_portal_and_wharf_arches(out_dir: Path) -> None:
    _build_floral_arch(
        out_dir,
        prefix='valley_gate_arch',
        label='THUNG LŨNG HOA',
        plaque_bg=WALL_HI,
        plaque_border=PINK_DARK,
        plaque_ink=INK_WOOD,
        bloom_cols=[PINK_HI, PINK_LIGHT, WALL_HI, GOLD_LIGHT],
        w=78,
        h=76,
    )
    _build_floral_arch(
        out_dir,
        prefix='valley_return_arch',
        label='VỀ NÔNG TRẠI',
        plaque_bg=WALL_HI,
        plaque_border=SAGE_DARK,
        plaque_ink=INK_WOOD,
        bloom_cols=[GOLD_LIGHT, LEAF_HI, WALL_HI],
        w=72,
        h=76,
    )
    _build_floral_arch(
        out_dir,
        prefix='wharf_arch',
        label='CHỢ NỔI',
        plaque_bg=RED_MID,
        plaque_border=GOLD_DARK,
        plaque_ink=GOLD_HI,
        bloom_cols=[GOLD_HI, ORANGE_HI, PINK_LIGHT],
        w=58,
        h=76,
    )


# =============================================================================
# 2. FLOWER VALLEY LANDMARK BUILDINGS (BASE + OVERHANG)
# =============================================================================


def build_tractor_depot(out_dir: Path) -> None:
    """NHÀ XE MÁY CÀY — Open-bay timber & corrugated-sage garage shed (256x236px @ 2x)."""
    w, h = 128, 118
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    base.ellipse(w // 2, h - 4, 58, 5, SHADOW_SOFT)

    # Concrete workshop slab floor
    base.rect(8, 102, 112, 12, INK_STONE)
    base.rect(9, 103, 110, 10, STONE_BASE)
    base.hline(9, 103, 110, STONE_HI)
    for sx in range(20, 112, 18):
        base.vline(sx, 104, 8, STONE_MORTAR)

    # Main Garage Walls (warm cream stucco + dark timber beams)
    base.rect(10, 50, 108, 54, INK_WOOD)
    base.rect(12, 52, 104, 51, WALL_BASE)
    for bx in (12, 34, 92, 112):
        base.rect(bx, 52, 4, 51, WOOD_DARK)
        base.vline(bx + 1, 52, 51, WOOD_LIGHT)

    # Wide Open Tractor Parking Bay in center (x: 38..90, y: 66..103)
    base.rect(38, 66, 52, 37, INK_WOOD)
    base.rect(40, 68, 48, 35, WOOD_DEEP)
    # Interior warm wooden wall planks & hanging wrench rack
    for py in range(72, 100, 5):
        base.hline(41, py, 46, WOOD_DARK)
    # Rolled corrugated shutter top edge
    base.rect(40, 68, 48, 5, METAL_MID)
    base.hline(40, 68, 48, METAL_HI)
    base.hline(40, 72, 48, METAL_DARK)
    # Wrench & gear pegboard inside bay
    base.rect(45, 77, 16, 10, WOOD_BASE)
    base.hline(47, 80, 5, METAL_HI)
    base.hline(54, 82, 5, GOLD_LIGHT)
    base.ellipse(76, 84, 5, 5, STONE_DARK)
    base.ellipse(76, 84, 2, 2, GOLD_BASE)  # spare tractor wheel hanging inside!

    # Left side: Bio-Fuel Dispenser Pump & Fuel Canisters!
    base.rect(16, 78, 12, 24, INK_WOOD)
    base.rect(17, 79, 10, 22, BARN_LIGHT)
    base.hline(17, 79, 10, BARN_HI)
    base.rect(19, 82, 6, 5, WALL_HI)  # fuel meter dial
    base.dot(22, 84, RED_BASE)
    # Black/dark fuel hose
    base.vline(28, 84, 12, INK_STONE)
    base.hline(28, 95, 3, INK_STONE)
    # Window above pump
    draw_window(base, 17, 60, 13, 11, warm=True)

    # Right side: Workshop Tool Chest, Oil Drum & Window
    draw_window(base, 97, 60, 13, 11, warm=True)
    base.rect(96, 86, 12, 16, INK_STONE)
    base.rect(97, 87, 10, 14, TEAL_BASE)
    base.hline(97, 90, 10, TEAL_HI)
    base.hline(97, 96, 10, TEAL_DARK)
    base.hline(97, 87, 10, GOLD_LIGHT)

    # --- OVERHANG: Corrugated Sage Metal Shed Roof + Solar Vent + Crisp Signboard ---
    over.tiled_roof(5, 16, 118, 34, SAGE_HI, SAGE_LIGHT, SAGE_BASE, SAGE_MID, SAGE_DARK, ink=INK_OLIVE)
    # Metal roof skylight ribs
    for rx in range(18, 112, 18):
        over.vline(rx, 17, 32, SAGE_HI)
    # Mini cupola / exhaust vent
    over.rect(54, 8, 20, 10, INK_OLIVE)
    over.rect(56, 10, 16, 6, METAL_BASE)
    over.hline(56, 10, 16, METAL_HI)
    over.rect(52, 6, 24, 3, SAGE_DARK)
    over.hline(53, 6, 22, SAGE_HI)

    draw_signboard(over, w // 2, 45, 'NHÀ XE MÁY CÀY', bg=WALL_HI, border=SAGE_DARK, ink=INK_WOOD)

    # Warm overhead garage work lamp
    over.vline(w // 2, 59, 4, INK_STONE)
    over.rect(w // 2 - 4, 63, 8, 3, GOLD_DARK)
    over.hline(w // 2 - 2, 66, 4, GOLD_HI)

    base.save_2x(str(out_dir / 'tractor_depot_base.png'))
    over.save_2x(str(out_dir / 'tractor_depot_overhang.png'))


def build_helper_lodge(out_dir: Path) -> None:
    """NHÀ NHÂN CÔNG — Cozy Nam Bộ Helper Rest House & Roster Porch (256x236px @ 2x)."""
    w, h = 128, 118
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    base.ellipse(w // 2, h - 4, 58, 5, SHADOW_SOFT)

    # Raised stone-and-timber veranda
    base.rect(8, 98, 112, 15, INK_STONE)
    base.rect(9, 99, 110, 13, STONE_BASE)
    base.hline(9, 99, 110, STONE_HI)
    # Porch steps
    base.rect(52, 106, 24, 9, INK_WOOD)
    for sy in (107, 110, 113):
        base.rect(53, sy, 22, 2, WOOD_LIGHT if sy == 107 else WOOD_BASE)
        base.hline(53, sy, 22, WOOD_HI)

    # Cozy Cream Stucco Walls + Warm Wood Columns
    base.rect(10, 50, 108, 50, INK_WOOD)
    base.rect(12, 52, 104, 47, WALL_BASE)
    base.rect(108, 52, 8, 47, WALL_MID)
    for cx in (12, 44, 80, 112):
        base.rect(cx, 52, 4, 48, WOOD_DARK)
        base.vline(cx + 1, 52, 47, WOOD_LIGHT)

    # Bamboo veranda railing left & right
    for rx, rw in [(16, 29), (83, 29)]:
        base.rect(rx, 89, rw, 3, BAMBOO_DARK)
        base.hline(rx, 90, rw, BAMBOO_HI)
        for bx in range(rx + 2, rx + rw - 1, 5):
            base.rect(bx, 91, 2, 7, BAMBOO_BASE)

    # Door, Glowing Windows & Cozy Helper Gear (watering can + straw hat + roster board!)
    draw_door(base, 56, 72, 16, 26)
    draw_window(base, 20, 66, 18, 14, warm=True)
    draw_window(base, 88, 66, 18, 14, warm=True)

    # Roster notice mini-board beside door
    base.rect(74, 72, 9, 11, INK_WOOD)
    base.rect(75, 73, 7, 9, WOOD_LIGHT)
    base.rect(76, 75, 5, 4, WALL_HI)
    base.dot(78, 74, RED_BASE)

    # Porch watering can & conical nón lá hanging on left wall
    base.rect(47, 89, 6, 6, TEAL_DARK)
    base.rect(48, 90, 4, 4, TEAL_BASE)
    base.hline(48, 90, 4, TEAL_HI)
    base.line(44, 91, 47, 93, TEAL_BASE)  # spout
    # Hanging nón lá on post
    for r in range(4):
        base.hline(42 - r, 62 + r, r * 2 + 1, GOLD_LIGHT if r % 2 == 0 else GOLD_BASE)

    # Flower pots on steps
    for px in (46, 77):
        base.rect(px, 99, 6, 7, INK_WOOD)
        base.rect(px + 1, 100, 4, 5, TERRA_BASE)
        base.foliage_puff(px + 3, 96, 4, 3, seed=px + 5, bloom_cols=[PINK_LIGHT, GOLD_LIGHT])

    # --- OVERHANG: Warm Terracotta Roof + Brick Chimney (smoke!) + Dormer + Signboard ---
    over.rect(98, 8, 12, 28, INK_ROOF)
    over.rect(99, 9, 10, 26, TERRA_MID)
    over.rect(96, 6, 16, 4, INK_STONE)
    over.rect(97, 7, 14, 2, STONE_HI)

    over.tiled_roof(5, 16, 118, 34, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    draw_gable_dormer(over, w // 2, 18, TERRA_BASE, TERRA_HI)
    draw_signboard(over, w // 2, 46, 'NHÀ NHÂN CÔNG', bg=WALL_HI, border=WOOD_DARK, ink=INK_WOOD)

    base.save_2x(str(out_dir / 'helper_lodge_base.png'))
    over.save_2x(str(out_dir / 'helper_lodge_overhang.png'))


def build_scarecrow_hub(out_dir: Path) -> None:
    """TRẠM BÙ NHÌN AI — Octagonal limestone pedestal & solar relay dais (192x168px @ 2x)."""
    w, h = 96, 84
    c = PixelCanvas(w, h, TRANSPARENT)

    cx, cy = w // 2, 58
    # Ground shadow & carved octagonal limestone dais
    c.ellipse(cx, cy + 16, 40, 12, SHADOW_SOFT)
    c.ellipse(cx, cy + 12, 38, 13, INK_STONE)
    c.ellipse(cx, cy + 10, 36, 12, STONE_MID)
    c.ellipse(cx, cy + 8, 34, 11, STONE_BASE)
    c.ellipse(cx, cy + 6, 30, 9, STONE_LIGHT)
    c.ellipse(cx, cy + 6, 22, 6, WALL_BASE)

    # Golden compass rose & glowing cyan AI telemetry ring embedded in dais floor
    c.ellipse(cx, cy + 6, 15, 4, GOLD_MID)
    c.ellipse(cx, cy + 6, 13, 3, AI_CYAN_DARK)
    c.ellipse(cx, cy + 6, 11, 2, STONE_HI)
    for dx, dy in [(-18, 6), (18, 6), (0, 0), (0, 12)]:
        c.rect(cx + dx - 1, cy + dy - 1, 3, 2, GOLD_HI)

    # Flanking mini solar sensor lanterns left & right
    for sx in (16, w - 22):
        c.rect(sx, 36, 5, 22, INK_WOOD)
        c.vline(sx + 1, 37, 20, WOOD_BASE)
        c.vline(sx + 2, 37, 20, WOOD_HI)
        # Solar crystal panel angled on top
        c.rect(sx - 2, 28, 9, 8, INK_STONE)
        c.rect(sx - 1, 29, 7, 6, AI_CYAN_DARK)
        c.hline(sx - 1, 30, 7, AI_CYAN_BASE)
        c.dot(sx + 1, 30, AI_CYAN_HI)
        c.dot(sx + 4, 32, GOLD_HI)
        # Base flower tufts
        c.foliage_puff(sx + 2, 57, 5, 3, seed=sx, bloom_cols=[PINK_LIGHT, GOLD_LIGHT])

    # Crisp wooden plaque at front rim of dais
    draw_signboard(c, cx, 67, 'TRẠM BÙ NHÌN', bg=WALL_HI, border=AI_CYAN_DARK, ink=INK_WOOD, pad_x=2, pad_y=1)

    c.save_2x(str(out_dir / 'scarecrow_hub_base.png'))


def build_flower_pavilion(out_dir: Path) -> None:
    """ĐÌNH VỌNG HOA — Walk-under octagonal Vietnamese Flower Pavilion (288x208px @ 2x)."""
    w, h = 144, 104
    base = PixelCanvas(w, h, TRANSPARENT)
    over = PixelCanvas(w, h, TRANSPARENT)

    # Raised floral garden terrace floor mat (walkable!)
    base.ellipse(w // 2, 76, 62, 20, SHADOW_SOFT)
    base.rect(14, 54, 116, 40, STONE_MORTAR)
    base.rect(16, 56, 112, 36, STONE_LIGHT)
    base.frame(20, 59, 104, 30, TERRA_LIGHT)
    base.rect(22, 61, 100, 26, WALL_BASE)
    # Terracotta blossom mosaic medallion in center
    base.ellipse(w // 2, 74, 16, 8, TERRA_BASE)
    base.ellipse(w // 2, 74, 12, 6, WALL_HI)
    base.ellipse(w // 2, 74, 6, 3, PINK_LIGHT)
    base.dot(w // 2, 74, GOLD_HI)

    # 4 Carved Wooden Corner Pillars matching FARM_VALLEY_SCENERY.pavilionPosts!
    for px, py in [(14, 60), (124, 60), (14, 92), (124, 92)]:
        base.rect(px, py - 24, 6, 25, INK_WOOD)
        base.vline(px + 1, py - 23, 23, WOOD_HI)
        base.vline(px + 2, py - 23, 23, WOOD_BASE)
        base.vline(px + 4, py - 23, 23, WOOD_DARK)
        base.rect(px - 1, py - 2, 8, 4, INK_STONE)
        base.hline(px, py - 1, 6, STONE_HI)
        # Climbing rose vines hugging pillars
        base.foliage_puff(px + 3, py - 12, 5, 4, seed=px + py, bloom_cols=[PINK_HI, RED_HI, WALL_HI])

    # Decorative corner flower boxes along north edge
    for fx in (34, 96):
        base.rect(fx, 52, 14, 6, INK_WOOD)
        base.rect(fx + 1, 53, 12, 4, WOOD_BASE)
        base.foliage_puff(fx + 7, 51, 6, 3, seed=fx, bloom_cols=[PINK_LIGHT, PURPLE_HI, GOLD_LIGHT])

    # --- OVERHANG: Sweeping Double-Tier Curved Pavilion Roof + Hanging Paper Lanterns ---
    # Lower broad eave tier
    over.tiled_roof(6, 22, 132, 24, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    # Upturned traditional dragon-tail eaves
    for ex in (3, 137):
        over.rect(ex, 18, 4, 7, INK_ROOF)
        over.rect(ex + 1, 19, 2, 5, TERRA_HI)
    # Upper crown tier
    over.tiled_roof(26, 8, 92, 16, TERRA_HI, TERRA_LIGHT, TERRA_BASE, TERRA_MID, TERRA_DARK)
    over.rect(23, 5, 4, 6, TERRA_HI)
    over.rect(117, 5, 4, 6, TERRA_HI)
    # Golden lotus finial at roof apex
    over.rect(w // 2 - 2, 2, 5, 6, GOLD_DARK)
    over.rect(w // 2 - 1, 3, 3, 4, GOLD_HI)
    over.dot(w // 2, 1, WALL_HI)

    # Lush garland of jasmine & velvet roses draping the front roof eave
    for gx in range(14, 134, 16):
        over.foliage_puff(gx, 44, 6, 4, seed=gx + 3, bloom_cols=[PINK_HI, WALL_HI, GOLD_LIGHT])

    draw_signboard(over, w // 2, 34, 'ĐÌNH VỌNG HOA', bg=WALL_HI, border=TERRA_DARK, ink=INK_WOOD)

    # 4 Warm Glowing Lanterns dangling under the pavilion corners
    for lx in (22, 46, 94, 118):
        over.vline(lx + 2, 47, 4, INK_WOOD)
        over.rect(lx, 51, 5, 7, RED_DARK)
        over.rect(lx + 1, 52, 3, 5, GOLD_LIGHT)
        over.dot(lx + 2, 53, GOLD_HI)
        over.hline(lx + 1, 51, 3, RED_BASE)

    base.save_2x(str(out_dir / 'flower_pavilion_base.png'))
    over.save_2x(str(out_dir / 'flower_pavilion_overhang.png'))


def build_wharf_lantern_post(out_dir: Path) -> None:
    """Festive twin-lantern riverside wharf post (32x76px @ 2x)."""
    c = PixelCanvas(16, 38, TRANSPARENT)
    c.ellipse(8, 36, 4, 2, SHADOW_SOFT)
    c.rect(6, 6, 4, 30, INK_WOOD)
    c.vline(7, 7, 28, WOOD_BASE)
    c.vline(8, 7, 28, WOOD_HI)
    # Crossarm holding twin festive red-gold lanterns
    c.rect(1, 7, 14, 3, INK_WOOD)
    c.hline(2, 8, 12, WOOD_HI)
    c.rect(6, 4, 4, 3, GOLD_BASE)
    c.hline(7, 4, 2, GOLD_HI)
    for lx in (1, 10):
        c.vline(lx + 2, 10, 2, INK_WOOD)
        c.rect(lx, 12, 5, 7, RED_DARK)
        c.rect(lx + 1, 13, 3, 5, GOLD_LIGHT)
        c.dot(lx + 2, 14, GOLD_HI)
        c.hline(lx + 1, 12, 3, RED_BASE)
        c.hline(lx + 1, 18, 3, RED_BASE)
    c.save_2x(str(out_dir / 'wharf_lantern_post.png'))


# =============================================================================
# 3. THREE DISTINCT VIETNAMESE MERCHANT BOATS (GHE CHỢ NỔI, 160x96px @ 2x)
# =============================================================================


def build_merchant_boats(out_dir: Path) -> dict:
    """
    3 distinct 2x Vietnamese Floating Market wooden riverboats (80x48 logical -> 160x96px).
    Prow points LEFT (toward the timber wharf), curved stern to the RIGHT, with authentic
    painted mắt thuyền (boat eyes), arched bamboo canopy (mui thuyền), cây bẹo bamboo pole
    with glowing lantern, and rich theme cargo!
    """
    specs = [
        (
            'merchant_boat_flower',
            'flower',
            PINK_HI,
            PINK_BASE,
            PINK_DARK,
            WOOD_BASE,
            WOOD_DARK,
        ),
        (
            'merchant_boat_produce',
            'produce',
            TERRA_HI,
            TERRA_BASE,
            TERRA_DARK,
            WOOD_MID,
            WOOD_DEEP,
        ),
        (
            'merchant_boat_supply',
            'supply',
            SAGE_HI,
            SAGE_BASE,
            SAGE_DARK,
            METAL_MID,
            METAL_DARK,
        ),
    ]
    meta: dict = {}

    for filename, theme, can_hi, can_base, can_dark, hull_main, hull_dk in specs:
        w, h = 80, 48
        c = PixelCanvas(w, h, TRANSPARENT)

        # Soft turquoise-white waterline wake around hull
        c.ellipse(41, 39, 34, 6, WATER_SHALLOW)
        c.ellipse(41, 39, 31, 4, WATER_GLINT)
        for fx in (12, 24, 52, 65):
            c.hline(fx, 41, 5, WATER_FOAM)

        # Classic curved Southern Vietnam Ghe wooden hull (pointed prow left, raised stern right)
        hull_pts = [
            (7, 25),
            (16, 29),
            (64, 29),
            (74, 24),
            (72, 33),
            (63, 39),
            (18, 39),
            (10, 34),
        ]
        c.polygon([(x, y + 1) for x, y in hull_pts], INK_WATER)
        c.polygon(hull_pts, INK_WOOD)
        inner_hull = [
            (10, 27),
            (17, 30),
            (63, 30),
            (71, 26),
            (69, 32),
            (62, 37),
            (19, 37),
            (12, 33),
        ]
        c.polygon(inner_hull, hull_main)
        # Plank bevel & gunwale trim
        c.hline(17, 30, 47, WOOD_HI if theme != 'supply' else METAL_HI)
        c.hline(15, 34, 50, hull_dk)
        # Painted accent band along prow
        accent_band = PINK_LIGHT if theme == 'flower' else (GOLD_LIGHT if theme == 'produce' else TEAL_HI)
        c.hline(12, 31, 14, accent_band)

        # Authentic Southern Vietnam "Mắt Thuyền" (Boat Eye painted on the bow!)
        c.rect(14, 32, 4, 3, WALL_HI)
        c.rect(15, 33, 2, 2, INK_WOOD)
        c.dot(15, 33, RED_BASE)

        # Interior dark boat hold & themed cargo (front deck x: 18..36)
        c.rect(18, 26, 18, 4, WOOD_DEEP)
        if theme == 'flower':
            # Overflowing wicker baskets of Jasmine, Lavender & Velvet Roses!
            for bx, bcol in [(20, PINK_HI), (26, PURPLE_HI), (32, WALL_HI)]:
                c.rect(bx, 24, 6, 6, WOOD_DARK)
                c.rect(bx + 1, 25, 4, 4, WOOD_LIGHT)
                c.foliage_puff(bx + 3, 23, 3, 3, seed=bx, bloom_cols=[bcol, GOLD_HI])
        elif theme == 'produce':
            # Baskets of Bien Hoa Pomelos, Coffee sacks & Tea chests!
            c.rect(19, 23, 8, 7, INK_WOOD)
            c.rect(20, 24, 6, 5, WOOD_BASE)
            for px_f in (21, 24):
                c.ellipse(px_f, 23, 2, 2, BAMBOO_HI)  # pomelos
            c.ellipse(31, 26, 4, 4, SAND_BASE)  # coffee burlap sack
            c.hline(29, 23, 4, RED_BASE)
            c.ellipse(35, 25, 3, 2, ORANGE_BASE)  # mangoes/oranges
        else:
            # Blue-gold bio-fuel drums, brass tractor gear & helper scrolls!
            c.rect(19, 21, 7, 9, INK_STONE)
            c.rect(20, 22, 5, 7, TEAL_BASE)
            c.hline(20, 24, 5, TEAL_HI)
            c.hline(20, 27, 5, GOLD_LIGHT)
            c.ellipse(30, 25, 4, 4, GOLD_DARK)
            c.ellipse(30, 25, 3, 3, GOLD_HI)
            c.dot(30, 25, STONE_DARK)  # brass gear

        # Curved Arched Bamboo Canopy (Mui Thuyền, x: 35..66, y: 12..30)
        # Tapered arched crown (chamfered corners for iconic curved Vietnamese boat canopy!)
        c.rect(38, 12, 24, 1, INK_WOOD)
        c.rect(37, 13, 26, 2, can_dark)
        c.rect(36, 15, 28, 15, can_dark)
        c.rect(38, 13, 24, 2, can_hi)
        c.rect(37, 15, 26, 14, can_base)
        # Canopy ribbing & sunlit top ridge
        c.hline(38, 13, 24, can_hi)
        c.hline(37, 15, 26, can_hi)
        for rx in range(40, 62, 5):
            c.vline(rx, 14, 15, can_dark)
            if theme == 'produce' and ((rx - 40) // 5) % 2 == 0:
                c.rect(rx + 1, 15, 4, 13, WALL_HI)  # classic striped market awning!
        # Canopy open front arch shadow & warm interior lantern glow
        c.rect(35, 16, 4, 14, INK_WOOD)
        c.rect(36, 18, 3, 11, WOOD_DEEP)
        c.rect(36, 19, 2, 4, GOLD_LIGHT)
        c.dot(36, 20, GOLD_HI)

        # Theme trim along canopy crest
        if theme == 'flower':
            for fx in (38, 46, 54, 61):
                c.foliage_puff(fx, 13, 3, 2, seed=fx + 7, bloom_cols=[PINK_HI, WALL_HI, GOLD_HI])
        elif theme == 'supply':
            c.hline(37, 17, 26, GOLD_LIGHT)
            c.rect(47, 10, 6, 4, METAL_HI)  # metallic canopy vent

        # Stern wooden tiller rudder & hanging rear pennant
        c.line(66, 24, 75, 29, WOOD_DARK)
        c.line(66, 23, 74, 28, WOOD_HI)

        # Traditional "Cây Bẹo" tall bamboo advertisement pole on prow with hanging lantern & goods!
        c.line(12, 26, 8, 5, INK_WOOD)
        c.line(13, 26, 9, 5, BAMBOO_HI)
        # Cross branch at pole top
        c.hline(5, 8, 9, BAMBOO_BASE)
        # Glowing hanging red-gold market lantern on bow pole
        c.vline(6, 9, 3, INK_WOOD)
        c.rect(4, 12, 5, 7, RED_DARK)
        c.rect(5, 13, 3, 5, GOLD_LIGHT)
        c.dot(6, 14, GOLD_HI)
        c.hline(5, 12, 3, RED_BASE)
        c.hline(5, 18, 3, RED_BASE)
        # Signature hanging sample item on cây bẹo (flower wreath / fruit / brass wrench)
        sample_col = PINK_HI if theme == 'flower' else (ORANGE_HI if theme == 'produce' else AI_CYAN_BASE)
        c.rect(11, 9, 3, 4, sample_col)
        c.dot(12, 10, GOLD_HI)

        c.save_2x(str(out_dir / f'{filename}.png'))
        meta[filename] = {
            'file': f'/farm/sprites/{filename}.png',
            'width': w * 2,
            'height': h * 2,
            'lanternOffset': {'x': -64, 'y': -18},
        }

    return meta


# =============================================================================
# 4. 4-DIRECTION ANIMATED 2x DRIVABLE FARM TRACTORS (LV 1..3)
# Row order matches players.ts: 0=Down, 1=Left, 2=Right, 3=Up | 4 cols (drive/tread)
# =============================================================================


def _draw_tractor_frame(
    direction: int,
    step: int,
    tier: int,
    body_hi: RGBA,
    body_lt: RGBA,
    body_bs: RGBA,
    body_md: RGBA,
    body_dk: RGBA,
    trim_col: RGBA,
    hub_col: RGBA,
) -> PixelCanvas:
    """Draws one 36x36 logical frame (-> 72x72px @ 2x) of a drivable farm tractor."""
    w, h = 36, 36
    c = PixelCanvas(w, h, TRANSPARENT)
    # Subtle 1px engine hum / drive bounce
    vib = -1 if step in (1, 3) else 0
    tread_shift = step % 2

    def draw_side(facing_right: bool) -> None:
        buf = PixelCanvas(w, h, TRANSPARENT)
        buf.ellipse(18, 31, 14, 3, SHADOW_SOFT)

        # Rear big knobby tractor tire (left side when facing right)
        rx, ry = 10, 23
        buf.ellipse(rx, ry, 6, 7, INK_STONE)
        buf.ellipse(rx, ry, 5, 6, STONE_DARK)
        # Animated knobby tire lugs around circumference
        for ang_deg in range(0, 360, 45):
            ang = (ang_deg + step * 22.5) * math.pi / 180.0
            lx = int(round(rx + math.cos(ang) * 5.2))
            ly = int(round(ry + math.sin(ang) * 6.0))
            buf.dot(lx, ly, STONE_MID if ang_deg % 90 == 0 else INK_STONE)
        buf.ellipse(rx, ry, 3, 3, hub_col)
        buf.dot(rx - 1 + tread_shift, ry - 1, GOLD_HI)

        # Front wheel (right side when facing right)
        fx, fy = 28, 26
        buf.ellipse(fx, fy, 4, 4, INK_STONE)
        buf.ellipse(fx, fy, 3, 3, STONE_DARK)
        buf.dot(fx + (1 if tread_shift else -1), fy - 2, STONE_MID)
        buf.ellipse(fx, fy, 1, 1, hub_col)

        # Tier 2/3 front cultivator plow / golden harvester bar!
        if tier >= 2:
            bar_col = GOLD_HI if tier == 3 else METAL_LIGHT
            bar_dk = GOLD_DARK if tier == 3 else METAL_DARK
            buf.rect(31, 22 + vib, 4, 5, bar_dk)
            buf.vline(32, 22 + vib, 4, bar_col)
            for ty in (23, 25, 27):
                buf.hline(33, ty + vib, 2, bar_col)

        # Chassis & Engine Hood
        buf.rect(13, 14 + vib, 18, 11, body_dk)
        buf.rect(14, 15 + vib, 16, 9, body_bs)
        buf.hline(14, 15 + vib, 16, body_hi)
        buf.hline(14, 16 + vib, 16, body_lt)
        buf.hline(14, 23 + vib, 16, body_md)
        # Racing trim stripe & engine grille louvers
        buf.hline(15, 19 + vib, 14, trim_col)
        for gx in (21, 24, 27):
            buf.vline(gx, 17 + vib, 5, body_dk)
        # Radiator nose & warm headlamp
        buf.rect(29, 15 + vib, 3, 9, STONE_DARK)
        buf.rect(30, 16 + vib, 2, 3, GOLD_HI if tier >= 2 else GOLD_LIGHT)

        # Rear fender arching over big wheel
        buf.rect(6, 15 + vib, 10, 3, body_dk)
        buf.hline(7, 16 + vib, 8, body_hi)

        # Open driver seat & steering wheel (leaves clear room for seated player avatar!)
        buf.rect(9, 11 + vib, 5, 4, WOOD_DEEP)
        buf.hline(10, 11 + vib, 3, WOOD_BASE)
        buf.rect(18, 10 + vib, 2, 5, STONE_DARK)
        buf.hline(16, 9 + vib, 5, INK_STONE)

        # Vertical chrome exhaust stack (twin pipes on Lv2/3!)
        buf.rect(25, 5 + vib, 3, 10, STONE_DARK)
        buf.vline(26, 5 + vib, 10, METAL_HI)
        buf.hline(25, 5 + vib, 4, METAL_HI)
        if tier >= 2:
            buf.rect(22, 7 + vib, 2, 8, STONE_DARK)
            buf.vline(23, 7 + vib, 8, GOLD_HI if tier == 3 else METAL_HI)

        if tier == 3:
            # Imperial gold crown emblem & subtle sparkle
            buf.dot(28, 12 + vib, GOLD_HI)
            buf.dot(11, 13 + vib, GOLD_HI)

        if facing_right:
            c.paste(buf, 0, 0)
        else:
            # Crisp horizontal pixel mirror for Left!
            for py in range(h):
                for px in range(w):
                    col = buf.get(px, py)
                    if col[3] > 0:
                        c.dot(w - 1 - px, py, col)

    if direction == 2:
        draw_side(facing_right=True)
    elif direction == 1:
        draw_side(facing_right=False)
    elif direction == 0:
        # DOWN (facing South — front radiator grille & twin headlamps visible!)
        c.ellipse(18, 32, 13, 3, SHADOW_SOFT)
        # Wide rear tires peeking out behind
        for wx in (6, 26):
            c.rect(wx, 15, 5, 13, INK_STONE)
            c.rect(wx + 1, 16, 3, 11, STONE_DARK)
            for ty in range(16 + tread_shift, 27, 2):
                c.hline(wx + 1, ty, 3, STONE_MID)
        # Rear fenders
        for fx in (5, 26):
            c.rect(fx, 13 + vib, 6, 4, body_dk)
            c.hline(fx + 1, 14 + vib, 4, body_hi)
        # Front wheels
        for wx in (9, 23):
            c.rect(wx, 23, 4, 9, INK_STONE)
            c.rect(wx + 1, 24, 2, 7, STONE_DARK)
            for ty in range(24 + tread_shift, 31, 2):
                c.hline(wx + 1, ty, 2, STONE_MID)
        # Hood & Engine Cowling
        c.rect(12, 14 + vib, 12, 14, body_dk)
        c.rect(13, 15 + vib, 10, 12, body_bs)
        c.rect(14, 15 + vib, 8, 4, body_hi)
        c.hline(13, 19 + vib, 10, trim_col)
        # Front radiator grille slats
        c.rect(14, 21 + vib, 8, 6, STONE_DARK)
        for gy in (22, 24, 26):
            c.hline(15, gy + vib, 6, METAL_LIGHT if tier >= 2 else STONE_BASE)
        # Twin glowing brass headlamps!
        for lx in (10, 23):
            c.rect(lx, 20 + vib, 3, 3, INK_STONE)
            c.dot(lx + 1, 21 + vib, GOLD_HI)
        # Exhaust stack rising left of hood
        c.rect(10, 7 + vib, 3, 8, STONE_DARK)
        c.vline(11, 7 + vib, 8, METAL_HI)
        if tier >= 2:
            # Front steel/gold cultivator rake bar!
            bar_col = GOLD_HI if tier == 3 else METAL_HI
            c.rect(8, 28 + vib, 20, 3, STONE_DARK)
            c.hline(9, 29 + vib, 18, bar_col)
            for px_t in range(10, 27, 4):
                c.vline(px_t, 30 + vib, 3, bar_col)
        # Steering wheel behind hood
        c.hline(15, 12 + vib, 6, INK_STONE)
    else:
        # UP (facing North — wide rear tires, open driver seatback & rear hitch!)
        c.ellipse(18, 32, 13, 3, SHADOW_SOFT)
        # Front hood peeking forward
        c.rect(13, 11 + vib, 10, 8, body_dk)
        c.rect(14, 12 + vib, 8, 6, body_lt)
        # Exhaust stack visible ahead
        c.rect(23, 6 + vib, 3, 7, STONE_DARK)
        c.vline(24, 6 + vib, 7, METAL_HI)
        # Wide heavy rear tires
        for wx in (5, 25):
            c.rect(wx, 16, 6, 15, INK_STONE)
            c.rect(wx + 1, 17, 4, 13, STONE_DARK)
            for ty in range(17 + tread_shift, 30, 2):
                c.hline(wx + 1, ty, 4, STONE_MID)
        # Curved rear fenders + red taillights
        for fx in (5, 25):
            c.rect(fx, 14 + vib, 6, 4, body_dk)
            c.hline(fx + 1, 15 + vib, 4, body_hi)
            c.rect(fx + 2, 19 + vib, 2, 2, RED_HI)
        # Rear axle housing & golden hitch bar
        c.rect(11, 21 + vib, 14, 8, body_dk)
        c.rect(12, 22 + vib, 12, 6, body_md)
        c.hline(12, 22 + vib, 12, trim_col)
        c.rect(16, 26 + vib, 4, 4, hub_col)
        # Driver seatback
        c.rect(14, 15 + vib, 8, 6, INK_WOOD)
        c.rect(15, 16 + vib, 6, 4, WOOD_MID)
        c.hline(15, 16 + vib, 6, WOOD_HI)
        if tier >= 2:
            bar_col = GOLD_HI if tier == 3 else METAL_HI
            c.rect(9, 29 + vib, 18, 3, STONE_DARK)
            c.hline(10, 30 + vib, 16, bar_col)

    return c


def build_drivable_tractors(out_dir: Path) -> dict:
    """Exports tractor_lv1.png, tractor_lv2.png, tractor_lv3.png (288x288px = 4 dirs x 4 cols @ 72x72px)."""
    fw, fh = 36, 36
    tier_palettes = [
        (1, 'tractor_lv1', BARN_HI, BARN_LIGHT, BARN_BASE, BARN_MID, BARN_DARK, GOLD_LIGHT, GOLD_BASE),
        (2, 'tractor_lv2', SAGE_HI, SAGE_LIGHT, SAGE_BASE, SAGE_MID, SAGE_DARK, TEAL_HI, METAL_HI),
        (3, 'tractor_lv3', GOLD_HI, GOLD_LIGHT, GOLD_BASE, GOLD_MID, GOLD_DARK, WALL_HI, ORANGE_HI),
    ]
    meta: dict = {}
    for tier, key, bhi, blt, bbs, bmd, bdk, trim, hub in tier_palettes:
        sheet = PixelCanvas(fw * 4, fh * 4, TRANSPARENT)
        for d in range(4):
            for step in range(4):
                frame = _draw_tractor_frame(d, step, tier, bhi, blt, bbs, bmd, bdk, trim, hub)
                sheet.paste(frame, step * fw, d * fh)
        sheet.save_2x(str(out_dir / f'{key}.png'))
        meta[key] = {
            'file': f'/farm/sprites/{key}.png',
            'frameWidth': fw * 2,
            'frameHeight': fh * 2,
            'columns': 4,
            'rows': {'down': 0, 'left': 1, 'right': 2, 'up': 3},
        }
    return meta


# =============================================================================
# 5. FOUR ANIMATED 2x FARM HELPERS & 3-TIER SMART AI SCARECROW
# =============================================================================


def _draw_helper_frame(
    role: str,
    direction: int,
    col: int,
    shirt_hi: RGBA,
    shirt_base: RGBA,
    shirt_dark: RGBA,
    pants_col: RGBA,
    hat_style: str,
    accent: RGBA,
) -> PixelCanvas:
    """Draws 16x24 logical (-> 32x48px @ 2x) Vietnamese countryside Farm Helper frame."""
    w, h = 16, 24
    c = PixelCanvas(w, h, TRANSPARENT)
    is_work = col in (4, 5)
    is_walk = col in (2, 3)
    bob = -1 if (col == 1 or (is_walk and col == 2)) else 0
    swing = 1 if col == 5 else 0

    # Ground contact shadow
    c.ellipse(8, 22, 5, 2, SHADOW_SOFT)

    # Legs / Feet
    if is_walk:
        ly = 19 + (1 if col == 2 else 0)
        ry = 19 + (0 if col == 2 else 1)
    else:
        ly = ry = 19
    if direction in (0, 3):
        c.rect(5, ly, 2, 3, INK_WOOD)
        c.rect(9, ry, 2, 3, INK_WOOD)
        c.rect(5, 17, 2, 3, pants_col)
        c.rect(9, 17, 2, 3, pants_col)
    else:
        step_x = 1 if (is_walk and col == 2) else (-1 if (is_walk and col == 3) else 0)
        c.rect(7 + step_x, 19, 2, 3, INK_WOOD)
        c.rect(7 - step_x, 19, 2, 3, WOOD_DARK)
        c.rect(6, 17, 4, 3, pants_col)

    # Torso (cozy bà ba / farmer vest / apron)
    c.rect(4, 11 + bob, 8, 7, INK_WOOD)
    c.rect(5, 12 + bob, 6, 5, shirt_base)
    c.hline(5, 12 + bob, 6, shirt_hi)
    c.hline(5, 16 + bob, 6, shirt_dark)
    if role == 'helper_harvester':
        # Iconic Nam Bộ checkered khăn rằn scarf!
        c.hline(5, 12 + bob, 6, RED_BASE)
        c.dot(6, 12 + bob, WALL_HI)
        c.dot(8, 12 + bob, WALL_HI)
        c.dot(10, 12 + bob, WALL_HI)
    elif role == 'helper_botanist':
        # Floral apron front pocket
        c.rect(6, 13 + bob, 4, 4, WALL_HI)
        c.dot(7, 14 + bob, PINK_BASE)
        c.dot(8, 14 + bob, GOLD_LIGHT)
    elif role == 'helper_rancher':
        # Cream undershirt placket + brass belt buckle
        c.vline(8, 12 + bob, 4, WALL_HI)
        c.dot(8, 16 + bob, GOLD_LIGHT)

    # Arms + Role Tool Animation on frames 4..5!
    arm_y = 12 + bob - (1 if is_work and swing else 0)
    if direction == 0:
        c.rect(3, arm_y, 2, 4, shirt_dark)
        c.rect(11, arm_y, 2, 4, shirt_dark)
        c.dot(3, arm_y + 3, SKIN_BASE)
        c.dot(12, arm_y + 3, SKIN_BASE)
    elif direction == 3:
        c.rect(3, arm_y, 2, 4, shirt_dark)
        c.rect(11, arm_y, 2, 4, shirt_dark)
    elif direction == 1:
        c.rect(5, arm_y, 2, 4, shirt_hi)
        c.dot(5, arm_y + 3, SKIN_BASE)
    else:
        c.rect(9, arm_y, 2, 4, shirt_hi)
        c.dot(10, arm_y + 3, SKIN_BASE)

    # Head & Expressive Pixel Face
    c.ellipse(8, 8 + bob, 4, 4, INK_WOOD)
    c.ellipse(8, 8 + bob, 3, 3, SKIN_BASE)
    c.hline(6, 6 + bob, 4, SKIN_LIGHT)
    if direction == 0:
        # Front cute eyes + warm cheek blush
        c.dot(6, 8 + bob, INK_CREATURE)
        c.dot(10, 8 + bob, INK_CREATURE)
        c.dot(5, 9 + bob, PINK_LIGHT)
        c.dot(11, 9 + bob, PINK_LIGHT)
    elif direction == 1:
        c.dot(6, 8 + bob, INK_CREATURE)
        c.rect(9, 7 + bob, 2, 3, HAIR_DARK)
    elif direction == 2:
        c.dot(10, 8 + bob, INK_CREATURE)
        c.rect(5, 7 + bob, 2, 3, HAIR_DARK)
    else:
        # Back of head hair
        c.rect(5, 6 + bob, 6, 5, HAIR_DARK)

    # Traditional Vietnamese Hats (Nón Lá / Straw Hat / Floral Sunhat)
    if hat_style == 'non_la':
        for r in range(5):
            c.hline(8 - r - 1, 1 + r + bob, (r + 1) * 2 + 1, WOOD_DARK)
            if r >= 1:
                c.hline(8 - r, 1 + r + bob, r * 2 + 1, GOLD_LIGHT if r % 2 else GOLD_BASE)
        c.dot(8, 1 + bob, GOLD_HI)
    elif hat_style == 'straw_ribbon':
        c.hline(2, 5 + bob, 12, WOOD_DARK)
        c.hline(3, 4 + bob, 10, GOLD_LIGHT)
        c.rect(5, 2 + bob, 6, 3, GOLD_BASE)
        c.hline(5, 2 + bob, 6, GOLD_HI)
        c.hline(5, 4 + bob, 6, accent)  # colorful hatband!
        if role == 'helper_botanist':
            c.dot(10, 3 + bob, PINK_HI)
            c.dot(11, 4 + bob, PINK_BASE)

    # Active Tool VFX when working (cols 4..5)!
    if is_work:
        tx = 1 if direction == 1 else (12 if direction in (0, 2) else 11)
        ty = 13 + bob + (1 if swing else 0)
        if role == 'helper_waterer':
            # Pouring turquoise watering can + crisp droplets!
            c.rect(tx, ty, 3, 3, TEAL_DARK)
            c.rect(tx + 1, ty + 1, 2, 2, TEAL_HI)
            dx_drop = -1 if direction == 1 else 3
            c.dot(tx + dx_drop, ty + 2, WATER_FOAM)
            c.dot(tx + dx_drop, ty + 4 + swing, WATER_GLINT)
        elif role == 'helper_harvester':
            # Curved golden-steel harvest sickle arc!
            c.vline(tx + 1, ty, 3, WOOD_DARK)
            c.hline(tx, ty - 1, 3, METAL_HI)
            c.dot(tx + (0 if direction == 1 else 2), ty - 2, GOLD_HI)
        elif role == 'helper_rancher':
            # Cozy feed bucket / heart sparkle
            c.rect(tx, ty, 3, 4, METAL_BASE)
            c.hline(tx, ty, 3, GOLD_LIGHT)
            if swing:
                c.dot(tx + 1, ty - 2, RED_HI)
        elif role == 'helper_botanist':
            # Blossom basket & golden pruning gleam
            c.rect(tx, ty, 3, 3, WOOD_BASE)
            c.dot(tx + 1, ty - 1, PINK_HI)
            c.dot(tx + 2, ty - 1, GOLD_HI)

    return c


def build_farm_helpers_and_scarecrow(out_dir: Path) -> dict:
    meta: dict = {}
    fw, fh = 16, 24

    helper_specs = [
        ('helper_waterer', TEAL_HI, TEAL_BASE, TEAL_DARK, INDIGO_DARK, 'non_la', WATER_GLINT),
        ('helper_harvester', GOLD_LIGHT, WOOD_LIGHT, WOOD_MID, WOOD_DEEP, 'straw_ribbon', RED_BASE),
        ('helper_rancher', INDIGO_HI, INDIGO_BASE, INDIGO_DARK, WOOD_DARK, 'straw_ribbon', GOLD_BASE),
        ('helper_botanist', SAGE_HI, SAGE_BASE, SAGE_DARK, WOOD_MID, 'straw_ribbon', PINK_BASE),
    ]

    for hid, shi, sbs, sdk, pants, hat, acc in helper_specs:
        sheet = PixelCanvas(fw * 6, fh * 4, TRANSPARENT)
        for d in range(4):
            for col in range(6):
                frame = _draw_helper_frame(hid, d, col, shi, sbs, sdk, pants, hat, acc)
                sheet.paste(frame, col * fw, d * fh)
        sheet.save_2x(str(out_dir / f'{hid}.png'))
        meta[hid] = {
            'file': f'/farm/sprites/{hid}.png',
            'frameWidth': fw * 2,
            'frameHeight': fh * 2,
            'columns': 6,
            'rows': {'down': 0, 'left': 1, 'right': 2, 'up': 3},
        }

    # Smart AI Scarecrow (3 tier rows Lv1..3 x 4 anim cols @ 26x36 logical -> 52x72px)
    sw, sh = 26, 36
    sc_sheet = PixelCanvas(sw * 4, sh * 3, TRANSPARENT)
    for tier_idx in range(3):
        tier = tier_idx + 1
        for f in range(4):
            t = PixelCanvas(sw, sh, TRANSPARENT)
            cx = 13
            sway = -1 if f == 1 else (1 if f == 3 else 0)
            pulse = f in (1, 2)

            # Contact shadow + crisp hollow orbital ward ring on Lv2/3
            t.ellipse(cx, 33, 8, 2, SHADOW_SOFT)
            if tier >= 2:
                ring_col = GOLD_HI if (tier == 3 and pulse) else AI_CYAN_BASE
                for deg in range(0, 360, 20):
                    ang = (deg + f * 15) * math.pi / 180.0
                    rx = int(round(cx + math.cos(ang) * 9.5))
                    ry = int(round(32 + math.sin(ang) * 2.6))
                    t.dot(rx, ry, ring_col if deg % 40 == 0 else AI_CYAN_DARK)

            # Bamboo & brass reinforced pole
            t.rect(cx - 1, 12, 3, 21, INK_WOOD)
            t.vline(cx, 12, 20, GOLD_BASE if tier == 3 else WOOD_BASE)
            # Crossbar arms with gentle sway
            t.rect(3, 17 + sway, 20, 2, INK_WOOD)
            t.hline(4, 17 + sway, 18, WOOD_HI)
            # Solar wing fins / straw tufts at hands
            for sx in (1, 22):
                if tier >= 2:
                    t.rect(sx, 15 + sway, 3, 5, AI_CYAN_DARK)
                    t.vline(sx + 1, 16 + sway, 3, AI_CYAN_HI if pulse else AI_CYAN_BASE)
                else:
                    t.rect(sx, 16 + sway, 3, 4, GOLD_BASE)
                    t.dot(sx + 1, 17 + sway, GOLD_HI)

            # Cozy tunic (Lv1 terracotta plaid, Lv2 sage-teal coat, Lv3 imperial gold cloak!)
            coat_dk = BARN_DARK if tier == 1 else (SAGE_DARK if tier == 2 else GOLD_DARK)
            coat_bs = BARN_LIGHT if tier == 1 else (SAGE_BASE if tier == 2 else GOLD_BASE)
            coat_hi = GOLD_LIGHT if tier == 1 else (AI_CYAN_BASE if tier == 2 else GOLD_HI)
            t.rect(8, 16, 10, 11, coat_dk)
            t.rect(9, 17, 8, 9, coat_bs)
            t.vline(11, 17, 9, coat_hi)
            t.vline(15, 17, 9, coat_hi)
            # Chest solar core gem!
            t.rect(12, 19, 3, 3, INK_STONE)
            t.dot(13, 20, AI_CYAN_HI if pulse else AI_CYAN_BASE)

            # Burlap / brass head with glowing AI eyes!
            t.ellipse(cx, 12, 4, 4, WOOD_DARK)
            t.ellipse(cx, 12, 3, 3, SAND_HI if tier < 3 else GOLD_LIGHT)
            eye_col = AI_CYAN_HI if pulse else AI_CYAN_BASE
            t.dot(cx - 1, 12, eye_col)
            t.dot(cx + 1, 12, eye_col)

            # Conical Vietnamese Nón Lá with animated copper anemometer spinner on peak!
            for r in range(7):
                t.hline(cx - r - 2, 4 + r, (r + 2) * 2 + 1, WOOD_DARK)
                if r >= 1:
                    col = GOLD_HI if (tier == 3 and r % 2 == 0) else (GOLD_LIGHT if r % 2 else GOLD_BASE)
                    t.hline(cx - r - 1, 4 + r, (r + 1) * 2 + 1, col)
            # Spinning wind-vane / sensor antenna on top
            t.vline(cx, 1, 3, STONE_DARK)
            if f % 2 == 0:
                t.hline(cx - 3, 2, 7, GOLD_HI)
                t.dot(cx - 3, 2, AI_CYAN_HI)
                t.dot(cx + 3, 2, AI_CYAN_HI)
            else:
                t.hline(cx - 1, 1, 3, GOLD_HI)
                t.dot(cx, 1, AI_CYAN_HI)

            if tier == 3 and pulse:
                # Floating golden sparkle motes
                t.dot(4, 9, GOLD_HI)
                t.dot(22, 11, AI_CYAN_HI)

            sc_sheet.paste(t, f * sw, tier_idx * sh)

    sc_sheet.save_2x(str(out_dir / 'ai_scarecrow.png'))
    meta['ai_scarecrow'] = {
        'file': '/farm/sprites/ai_scarecrow.png',
        'frameWidth': sw * 2,
        'frameHeight': sh * 2,
        'columns': 4,
        'rows': {'lv1': 0, 'lv2': 1, 'lv3': 2},
    }
    return meta


def run() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    b_dir = repo_root / 'apps/web/public/farm/buildings'
    s_dir = repo_root / 'apps/web/public/farm/sprites'
    b_dir.mkdir(parents=True, exist_ok=True)
    s_dir.mkdir(parents=True, exist_ok=True)

    build_portal_and_wharf_arches(b_dir)
    build_tractor_depot(b_dir)
    build_helper_lodge(b_dir)
    build_scarecrow_hub(b_dir)
    build_flower_pavilion(b_dir)
    build_wharf_lantern_post(b_dir)

    v3_meta = {
        'boats': build_merchant_boats(s_dir),
        'tractors': build_drivable_tractors(s_dir),
        'helpers': build_farm_helpers_and_scarecrow(s_dir),
    }

    manifest_path = s_dir / 'sprites_manifest.json'
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    else:
        manifest = {}
    manifest['v3'] = v3_meta
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(f'Generated Farm 3.0 arches, valley buildings, 3 merchant boats, 3 tractors, 4 helpers & AI scarecrow!')


if __name__ == '__main__':
    run()

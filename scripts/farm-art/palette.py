#!/usr/bin/env python3
"""
Master Pixel-Art Palette, Drawing Primitives & Crisp Pixel Bitmap Font
for the Cozy Bien Hoa Expanded Farm (64x44 @ 32px, strict 2x integer pixel scale).

Design Rules (pixel-art-studio & image-to-interactive-map):
- Author everything on a 1x logical pixel grid (16x16 per tile), then scale 2x via NEAREST.
- Zero pure black (#000000); use hue-shifted dark olive/espresso inks for warm selout.
- Zero anti-aliasing, zero orphan noise, zero translucent edge halos.
"""

from __future__ import annotations

import math
from PIL import Image

RGBA = tuple[int, int, int, int]


def hex_rgba(h: str, a: int = 255) -> RGBA:
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# =============================================================================
# MASTER BIEN HOA COZY FARM PALETTE (Hue-shifted ramps: warm lights, cool darks)
# =============================================================================

TRANSPARENT: RGBA = (0, 0, 0, 0)

# Selective Outlines (never #000000)
INK_OLIVE = hex_rgba('#364538')
INK_WOOD = hex_rgba('#473328')
INK_STONE = hex_rgba('#4a4d4c')
INK_WATER = hex_rgba('#214f5e')
INK_ROOF = hex_rgba('#4f2e28')
INK_LEAF = hex_rgba('#2c4d32')
INK_CREATURE = hex_rgba('#3e2f30')

# Lush Meadow Grass Ramp
GRASS_HI = hex_rgba('#b3cf80')
GRASS_SUN = hex_rgba('#9ac172')
GRASS_BASE = hex_rgba('#83ae68')
GRASS_MID = hex_rgba('#719c59')
GRASS_SHADE = hex_rgba('#598348')
GRASS_DEEP = hex_rgba('#43693c')

# Warm Sandy Path Ramp
SAND_HI = hex_rgba('#f0dfb6')
SAND_BASE = hex_rgba('#dcc393')
SAND_MID = hex_rgba('#c7a976')
SAND_EDGE = hex_rgba('#a6885b')
SAND_SHADOW = hex_rgba('#7e6545')

# Cobblestone & Courtyard Paving Ramp
STONE_HI = hex_rgba('#f4ecd9')
STONE_LIGHT = hex_rgba('#e2d9c2')
STONE_BASE = hex_rgba('#c7bfa7')
STONE_MID = hex_rgba('#a59f8c')
STONE_MORTAR = hex_rgba('#827f71')
STONE_DARK = hex_rgba('#5e5f57')

# Tropical Timber & Bamboo Ramp
WOOD_HI = hex_rgba('#f0d4a0')
WOOD_LIGHT = hex_rgba('#d9b179')
WOOD_BASE = hex_rgba('#b88955')
WOOD_MID = hex_rgba('#91663e')
WOOD_DARK = hex_rgba('#6b482e')
WOOD_DEEP = hex_rgba('#4d3324')

BAMBOO_HI = hex_rgba('#dce39d')
BAMBOO_BASE = hex_rgba('#b7c774')
BAMBOO_MID = hex_rgba('#8ba356')
BAMBOO_DARK = hex_rgba('#5d753e')

# Warm Cream Stucco / Plaster Walls
WALL_HI = hex_rgba('#fcf5e1')
WALL_BASE = hex_rgba('#f0e2c2')
WALL_MID = hex_rgba('#dbc9a2')
WALL_SHADE = hex_rgba('#baa680')
WALL_DARK = hex_rgba('#8f7d60')

# Terracotta Clay Roof Tiles (Ngoi Am Duong)
TERRA_HI = hex_rgba('#eba37f')
TERRA_LIGHT = hex_rgba('#d48261')
TERRA_BASE = hex_rgba('#b8654b')
TERRA_MID = hex_rgba('#944b3b')
TERRA_DARK = hex_rgba('#6e362e')

# Red Barn Timber Siding
BARN_HI = hex_rgba('#e3836d')
BARN_LIGHT = hex_rgba('#cc634f')
BARN_BASE = hex_rgba('#ad493b')
BARN_MID = hex_rgba('#87362f')
BARN_DARK = hex_rgba('#5e2626')

# Sage / Mossy Metal & Shingle Roof
SAGE_HI = hex_rgba('#b8cca0')
SAGE_LIGHT = hex_rgba('#93ab7e')
SAGE_BASE = hex_rgba('#718a62')
SAGE_MID = hex_rgba('#546b4c')
SAGE_DARK = hex_rgba('#3b4f3a')

# Galvanized Silo Metal
METAL_HI = hex_rgba('#e8ede3')
METAL_LIGHT = hex_rgba('#c8d4c8')
METAL_BASE = hex_rgba('#a2b3a8')
METAL_MID = hex_rgba('#7c8f88')
METAL_DARK = hex_rgba('#586a69')

# Glass Greenhouse
GLASS_GLINT = hex_rgba('#effcf8')
GLASS_HI = hex_rgba('#ccebe2')
GLASS_BASE = hex_rgba('#98cfc4')
GLASS_MID = hex_rgba('#6ba8a2')
GLASS_DARK = hex_rgba('#4a7c7c')

# Lotus Pond & Brook Water (Bien Hoa Turquoise)
WATER_FOAM = hex_rgba('#e8faf5')
WATER_GLINT = hex_rgba('#a9e8e0')
WATER_SHALLOW = hex_rgba('#69cbc5')
WATER_BASE = hex_rgba('#43abb5')
WATER_MID = hex_rgba('#328999')
WATER_DEEP = hex_rgba('#276a7d')

# Loam Soil (Dry, Watered, Mud)
SOIL_HI = hex_rgba('#c49b6c')
SOIL_BASE = hex_rgba('#9e7750')
SOIL_MID = hex_rgba('#805c3c')
SOIL_DARK = hex_rgba('#61442d')

WET_HI = hex_rgba('#7d5d47')
WET_BASE = hex_rgba('#614434')
WET_MID = hex_rgba('#4c3328')
WET_DARK = hex_rgba('#38241e')

MUD_LIGHT = hex_rgba('#997a5c')
MUD_BASE = hex_rgba('#785b46')
MUD_DARK = hex_rgba('#574135')

# Gold / Warm Lantern / Honey / Straw
GOLD_HI = hex_rgba('#fff7cc')
GOLD_LIGHT = hex_rgba('#fce083')
GOLD_BASE = hex_rgba('#eab64d')
GOLD_MID = hex_rgba('#c98d32')
GOLD_DARK = hex_rgba('#946024')

# Foliage / Canopies / Crops
LEAF_HI = hex_rgba('#b8d97c')
LEAF_LIGHT = hex_rgba('#8ec263')
LEAF_BASE = hex_rgba('#659c4d')
LEAF_MID = hex_rgba('#497a3e')
LEAF_DARK = hex_rgba('#335c33')

# Blossom Pink / Lotus / Berry / Chili / Lavender
PINK_HI = hex_rgba('#ffe8ec')
PINK_LIGHT = hex_rgba('#f7c1ce')
PINK_BASE = hex_rgba('#e391a6')
PINK_MID = hex_rgba('#bf6882')
PINK_DARK = hex_rgba('#8c465f')

RED_HI = hex_rgba('#ff9c8a')
RED_BASE = hex_rgba('#e35644')
RED_MID = hex_rgba('#b83830')
RED_DARK = hex_rgba('#822526')

ORANGE_HI = hex_rgba('#ffd380')
ORANGE_BASE = hex_rgba('#f09537')
ORANGE_MID = hex_rgba('#c76b24')

PURPLE_HI = hex_rgba('#e2d0f7')
PURPLE_BASE = hex_rgba('#b192d9')
PURPLE_MID = hex_rgba('#7f62ab')

# =============================================================================
# DETERMINISTIC PRNG & INTEGER PIXEL CANVAS
# =============================================================================


class Rng:
    """Mulberry32 deterministic PRNG for reproducible pixel art."""

    def __init__(self, seed: int = 20261205) -> None:
        self.s = seed & 0xFFFFFFFF

    def next(self) -> float:
        self.s = (self.s + 0x6D2B79F5) & 0xFFFFFFFF
        t = ((self.s ^ (self.s >> 15)) * (1 | self.s)) & 0xFFFFFFFF
        t = (t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    def randint(self, lo: int, hi: int) -> int:
        return lo + int(self.next() * (hi - lo + 1))

    def choice(self, seq):
        return seq[int(self.next() * len(seq))]


class PixelCanvas:
    """1x logical pixel art buffer with crisp integer primitives & 2x NEAREST export."""

    def __init__(self, w: int, h: int, bg: RGBA = TRANSPARENT) -> None:
        self.w = w
        self.h = h
        self.img = Image.new('RGBA', (w, h), bg)
        self.px = self.img.load()

    def copy(self) -> PixelCanvas:
        out = PixelCanvas(self.w, self.h)
        out.img = self.img.copy()
        out.px = out.img.load()
        return out

    def get(self, x: int, y: int) -> RGBA:
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.px[x, y]
        return TRANSPARENT

    def dot(self, x: int, y: int, col: RGBA) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            if col[3] == 255:
                self.px[x, y] = col
            elif col[3] > 0:
                dst = self.px[x, y]
                a = col[3] / 255.0
                da = dst[3] / 255.0
                out_a = a + da * (1.0 - a)
                if out_a <= 0:
                    return
                r = int((col[0] * a + dst[0] * da * (1.0 - a)) / out_a)
                g = int((col[1] * a + dst[1] * da * (1.0 - a)) / out_a)
                b = int((col[2] * a + dst[2] * da * (1.0 - a)) / out_a)
                self.px[x, y] = (r, g, b, int(out_a * 255))

    def rect(self, x: int, y: int, w: int, h: int, col: RGBA) -> None:
        x0 = max(0, x)
        y0 = max(0, y)
        x1 = min(self.w, x + w)
        y1 = min(self.h, y + h)
        for py in range(y0, y1):
            for px in range(x0, x1):
                self.dot(px, py, col)

    def hline(self, x: int, y: int, length: int, col: RGBA) -> None:
        self.rect(x, y, length, 1, col)

    def vline(self, x: int, y: int, length: int, col: RGBA) -> None:
        self.rect(x, y, 1, length, col)

    def frame(self, x: int, y: int, w: int, h: int, col: RGBA) -> None:
        self.hline(x, y, w, col)
        self.hline(x, y + h - 1, w, col)
        self.vline(x, y, h, col)
        self.vline(x + w - 1, y, h, col)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, col: RGBA) -> None:
        """Crisp pixel-art ellipse without ugly 1px cardinal nubs."""
        if rx <= 0 or ry <= 0:
            return
        y0 = max(0, int(math.floor(cy - ry)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry)))
        x0 = max(0, int(math.floor(cx - rx)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx)))
        rx2 = rx * rx
        ry2 = ry * ry
        # Slight threshold (< 0.96 for r >= 2) removes protruding 1px spikes on small sprites
        thresh = 0.92 if (rx >= 2 and ry >= 2) else 1.0
        for py in range(y0, y1 + 1):
            dy2 = ((py - cy) ** 2) / ry2
            if dy2 > thresh:
                continue
            for px in range(x0, x1 + 1):
                if (((px - cx) ** 2) / rx2) + dy2 <= thresh:
                    self.dot(px, py, col)

    def polygon(self, pts: list[tuple[int, int]], col: RGBA) -> None:
        if len(pts) < 3:
            return
        min_y = max(0, min(p[1] for p in pts))
        max_y = min(self.h - 1, max(p[1] for p in pts))
        n = len(pts)
        for py in range(min_y, max_y + 1):
            nodes: list[float] = []
            j = n - 1
            for i in range(n):
                yi, yj = pts[i][1], pts[j][1]
                xi, xj = pts[i][0], pts[j][0]
                if (yi <= py < yj) or (yj <= py < yi):
                    nodes.append(xi + (py - yi) * (xj - xi) / (yj - yi))
                j = i
            nodes.sort()
            for k in range(0, len(nodes) - 1, 2):
                x0 = max(0, int(math.ceil(nodes[k])))
                x1 = min(self.w - 1, int(math.floor(nodes[k + 1])))
                for px in range(x0, x1 + 1):
                    self.dot(px, py, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: RGBA) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.dot(x0, y0, col)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def dither_rect(self, x: int, y: int, w: int, h: int, c1: RGBA, c2: RGBA, phase: int = 0) -> None:
        for py in range(max(0, y), min(self.h, y + h)):
            for px in range(max(0, x), min(self.w, x + w)):
                self.dot(px, py, c1 if ((px + py + phase) % 2 == 0) else c2)

    def outline(self, col: RGBA, skip_bottom: bool = False) -> None:
        """Crisp 4-neighbor outer silhouette outline with zero orphan halos."""
        snap = self.img.copy().load()
        to_paint: list[tuple[int, int]] = []
        for y in range(self.h):
            for x in range(self.w):
                if snap[x, y][3] >= 180:
                    continue
                neighbors = ((x - 1, y), (x + 1, y), (x, y - 1)) + (() if skip_bottom else ((x, y + 1),))
                for nx, ny in neighbors:
                    if 0 <= nx < self.w and 0 <= ny < self.h and snap[nx, ny][3] >= 200:
                        to_paint.append((x, y))
                        break
        for x, y in to_paint:
            self.px[x, y] = col

    def paste(self, other: PixelCanvas, ox: int, oy: int) -> None:
        self.img.alpha_composite(other.img, (ox, oy))

    def tiled_roof(
        self,
        x: int,
        y: int,
        w: int,
        h: int,
        hi: RGBA,
        light: RGBA,
        base: RGBA,
        mid: RGBA,
        dark: RGBA,
        ink: RGBA = INK_ROOF,
        ridge_col: RGBA | None = None,
    ) -> None:
        """Crisp Southern Vietnam clay/shingle roof with curved-tile shading."""
        self.rect(x - 1, y - 1, w + 2, h + 3, ink)
        self.rect(x, y, w, h, base)
        row_h = 4
        for ry in range(y, y + h, row_h):
            row_idx = (ry - y) // row_h
            off = 2 if (row_idx % 2 == 1) else 0
            self.hline(x, ry, w, light)
            if ry + row_h - 1 < y + h:
                self.hline(x, ry + row_h - 1, w, mid)
            for rx in range(x + off, x + w, 5):
                self.vline(rx, ry + 1, min(row_h - 1, y + h - ry - 1), dark)
                if rx + 1 < x + w and ry + 1 < y + h:
                    self.dot(rx + 1, ry + 1, hi)
        # Ridge beam & bottom eave trim
        self.hline(x, y, w, ridge_col or hi)
        self.hline(x - 1, y + h, w + 2, dark)
        self.hline(x, y + h + 1, w, ink)

    def foliage_puff(
        self,
        cx: int,
        cy: int,
        rx: int,
        ry: int,
        seed: int = 1,
        bloom_cols: list[RGBA] | None = None,
        ramp: tuple[RGBA, RGBA, RGBA, RGBA, RGBA] = (LEAF_HI, LEAF_LIGHT, LEAF_BASE, LEAF_MID, LEAF_DARK),
    ) -> None:
        """Clustered pixel-art bush/canopy puff with upper-left sunlight."""
        hi, light, base, mid, dark = ramp
        self.ellipse(cx, cy + 1, rx + 1, ry + 1, INK_LEAF)
        self.ellipse(cx, cy, rx, ry, dark)
        self.ellipse(cx, cy - 1, max(1, rx - 1), max(1, ry - 1), mid)
        self.ellipse(cx - 1, cy - 2, max(1, int(rx * 0.8)), max(1, int(ry * 0.72)), base)
        self.ellipse(cx - 2, cy - 3, max(1, int(rx * 0.55)), max(1, int(ry * 0.45)), light)
        rng = Rng(seed * 73 + cx * 13 + cy * 7)
        for _ in range(max(2, rx)):
            dx = rng.randint(-rx + 2, rx - 2)
            dy = rng.randint(-ry + 1, ry - 2)
            if dx * dx / max(1, rx * rx) + dy * dy / max(1, ry * ry) <= 0.65:
                self.dot(cx + dx, cy + dy, hi if dy < 0 else dark)
                if bloom_cols and rng.next() < 0.45:
                    bc = rng.choice(bloom_cols)
                    self.dot(cx + dx, cy + dy, bc)
                    self.dot(cx + dx + 1, cy + dy, bc)
                    self.dot(cx + dx, cy + dy - 1, GOLD_HI)

    def to_image_2x(self) -> Image.Image:
        """Strictly integer 2x upscale via NEAREST for zero mixels."""
        return self.img.resize((self.w * 2, self.h * 2), Image.Resampling.NEAREST)

    def save_2x(self, path: str) -> None:
        self.to_image_2x().save(path, 'PNG')


# =============================================================================
# CRISP 3x5 / 4x5 PIXEL BITMAP FONT (ZERO BLURRY fillText!)
# Supports ASCII uppercase + Vietnamese diacritics (rendered cleanly on 1x grid)
# =============================================================================

_GLYPHS: dict[str, tuple[str, ...]] = {
    'A': ('010', '101', '111', '101', '101'),
    'B': ('110', '101', '110', '101', '110'),
    'C': ('011', '100', '100', '100', '011'),
    'D': ('110', '101', '101', '101', '110'),
    'E': ('111', '100', '110', '100', '111'),
    'F': ('111', '100', '110', '100', '100'),
    'G': ('011', '100', '101', '101', '011'),
    'H': ('101', '101', '111', '101', '101'),
    'I': ('111', '010', '010', '010', '111'),
    'J': ('001', '001', '001', '101', '010'),
    'K': ('101', '101', '110', '101', '101'),
    'L': ('100', '100', '100', '100', '111'),
    'M': ('10001', '11011', '10101', '10001', '10001'),
    'N': ('1001', '1101', '1011', '1001', '1001'),
    'O': ('010', '101', '101', '101', '010'),
    'P': ('110', '101', '110', '100', '100'),
    'Q': ('010', '101', '101', '111', '011'),
    'R': ('110', '101', '110', '101', '101'),
    'S': ('011', '100', '010', '001', '110'),
    'T': ('111', '010', '010', '010', '010'),
    'U': ('101', '101', '101', '101', '010'),
    'V': ('101', '101', '101', '101', '010'),
    'W': ('10001', '10001', '10101', '11011', '10001'),
    'X': ('101', '101', '010', '101', '101'),
    'Y': ('101', '101', '010', '010', '010'),
    'Z': ('111', '001', '010', '100', '111'),
    '0': ('010', '101', '101', '101', '010'),
    '1': ('010', '110', '010', '010', '111'),
    '2': ('110', '001', '010', '100', '111'),
    '3': ('110', '001', '010', '001', '110'),
    '4': ('101', '101', '111', '001', '001'),
    '5': ('111', '100', '110', '001', '110'),
    '6': ('011', '100', '111', '101', '010'),
    '7': ('111', '001', '010', '010', '010'),
    '8': ('010', '101', '010', '101', '010'),
    '9': ('010', '101', '011', '001', '110'),
    '&': ('010', '101', '010', '101', '011'),
    '-': ('000', '000', '111', '000', '000'),
    '!': ('1', '1', '1', '0', '1'),
    '.': ('0', '0', '0', '0', '1'),
    ' ': ('00', '00', '00', '00', '00'),
}

# Map Vietnamese accented chars -> (base char, accent kind)
_VI_MAP: dict[str, tuple[str, str]] = {
    'Á': ('A', 'acute'), 'À': ('A', 'grave'), 'Ả': ('A', 'hook'), 'Ã': ('A', 'tilde'), 'Ạ': ('A', 'dot'),
    'Â': ('A', 'hat'), 'Ấ': ('A', 'hat'), 'Ầ': ('A', 'hat'), 'Ẩ': ('A', 'hat'), 'Ẫ': ('A', 'hat'), 'Ậ': ('A', 'hat_dot'),
    'Ă': ('A', 'breve'), 'Ắ': ('A', 'breve'), 'Ằ': ('A', 'breve'), 'Ẳ': ('A', 'breve'), 'Ẵ': ('A', 'breve'), 'Ặ': ('A', 'breve'),
    'Đ': ('D', 'bar'),
    'É': ('E', 'acute'), 'È': ('E', 'grave'), 'Ẻ': ('E', 'hook'), 'Ẽ': ('E', 'tilde'), 'Ẹ': ('E', 'dot'),
    'Ê': ('E', 'hat'), 'Ế': ('E', 'hat'), 'Ề': ('E', 'hat'), 'Ể': ('E', 'hat'), 'Ễ': ('E', 'hat'), 'Ệ': ('E', 'hat_dot'),
    'Í': ('I', 'acute'), 'Ì': ('I', 'grave'), 'Ỉ': ('I', 'hook'), 'Ĩ': ('I', 'tilde'), 'Ị': ('I', 'dot'),
    'Ó': ('O', 'acute'), 'Ò': ('O', 'grave'), 'Ỏ': ('O', 'hook'), 'Õ': ('O', 'tilde'), 'Ọ': ('O', 'dot'),
    'Ô': ('O', 'hat'), 'Ố': ('O', 'hat'), 'Ồ': ('O', 'hat'), 'Ổ': ('O', 'hat'), 'Ỗ': ('O', 'hat'), 'Ộ': ('O', 'hat_dot'),
    'Ơ': ('O', 'horn'), 'Ớ': ('O', 'horn'), 'Ờ': ('O', 'horn'), 'Ở': ('O', 'horn'), 'Ỡ': ('O', 'horn'), 'Ợ': ('O', 'horn_dot'),
    'Ú': ('U', 'acute'), 'Ù': ('U', 'grave'), 'Ủ': ('U', 'hook'), 'Ũ': ('U', 'tilde'), 'Ụ': ('U', 'dot'),
    'Ư': ('U', 'horn'), 'Ứ': ('U', 'horn'), 'Ừ': ('U', 'horn'), 'Ử': ('U', 'horn'), 'Ữ': ('U', 'horn'), 'Ự': ('U', 'horn_dot'),
    'Ý': ('Y', 'acute'), 'Ỳ': ('Y', 'grave'), 'Ỷ': ('Y', 'hook'), 'Ỹ': ('Y', 'tilde'), 'Ỵ': ('Y', 'dot'),
}


def measure_pixel_text(text: str) -> int:
    s = text.upper()
    total = 0
    for idx, ch in enumerate(s):
        base = _VI_MAP.get(ch, (ch, ''))[0]
        glyph = _GLYPHS.get(base, _GLYPHS[' '])
        total += len(glyph[0]) + (1 if idx < len(s) - 1 else 0)
    return total


def draw_pixel_text(
    canvas: PixelCanvas,
    text: str,
    cx: int,
    y: int,
    col: RGBA,
    shadow: RGBA | None = None,
    centered: bool = True,
) -> None:
    """Draws crisp 1x bitmap pixel text with Vietnamese diacritics (upscaled 2x cleanly)."""
    s = text.upper()
    width = measure_pixel_text(s)
    cursor = cx - width // 2 if centered else cx

    for ch in s:
        base, accent = _VI_MAP.get(ch, (ch, ''))
        glyph = _GLYPHS.get(base, _GLYPHS[' '])
        gw = len(glyph[0])

        def plot(px: int, py: int) -> None:
            if shadow is not None:
                canvas.dot(px, py + 1, shadow)
            canvas.dot(px, py, col)

        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == '1':
                    plot(cursor + rx, y + ry)

        # Crisp 1px diacritics above/below glyph
        mid = cursor + gw // 2
        if accent == 'acute':
            plot(mid + 1, y - 2)
            plot(mid, y - 1)
        elif accent == 'grave':
            plot(mid - 1, y - 2)
            plot(mid, y - 1)
        elif accent in ('hat', 'hat_dot'):
            plot(mid, y - 2)
            plot(mid - 1, y - 1)
            plot(mid + 1, y - 1)
        elif accent == 'breve':
            plot(mid - 1, y - 2)
            plot(mid + 1, y - 2)
            plot(mid, y - 1)
        elif accent in ('horn', 'horn_dot'):
            plot(cursor + gw, y)
            plot(cursor + gw, y - 1)
        elif accent == 'bar':
            plot(cursor - 1, y + 2)
            plot(cursor, y + 2)
            plot(cursor + 1, y + 2)
        elif accent == 'tilde':
            plot(mid - 1, y - 1)
            plot(mid, y - 2)
            plot(mid + 1, y - 1)
        elif accent == 'hook':
            plot(mid, y - 2)
            plot(mid + 1, y - 2)
            plot(mid, y - 1)

        if accent in ('dot', 'hat_dot', 'horn_dot'):
            plot(mid, y + 6)

        cursor += gw + 1


def draw_signboard(
    canvas: PixelCanvas,
    cx: int,
    y: int,
    text: str,
    bg: RGBA = WALL_BASE,
    border: RGBA = WOOD_DARK,
    ink: RGBA = INK_WOOD,
    pad_x: int = 3,
    pad_y: int = 2,
) -> None:
    """Draws a crisp pixel-art wooden plaque with centered Vietnamese bitmap text."""
    tw = measure_pixel_text(text)
    top_pad = max(pad_y, 3)  # room for Vietnamese diacritics above caps
    bot_pad = max(pad_y, 2)
    bw = tw + pad_x * 2 + 2
    bh = 5 + top_pad + bot_pad + 2
    bx = cx - bw // 2
    canvas.rect(bx, y, bw, bh, border)
    canvas.rect(bx + 1, y + 1, bw - 2, bh - 2, bg)
    canvas.hline(bx + 1, y + 1, bw - 2, WALL_HI)
    canvas.hline(bx + 1, y + bh - 2, bw - 2, WALL_SHADE)
    # Corner brass rivets
    canvas.dot(bx + 1, y + 1, GOLD_MID)
    canvas.dot(bx + bw - 2, y + 1, GOLD_MID)
    draw_pixel_text(canvas, text, cx, y + top_pad + 1, ink, centered=True)

#!/usr/bin/env python3
"""
Floor 3 (`tang3`) & Staircase 3 -> Rooftop Skylight (`cauthang-3-st`) Photo-3D Asset Builder.

Hybrid Real-Photo + Clean Orthographic Color-Matched 3D Architecture Pipeline (matching Floor 2 `#72`):
- Preserves crisp straight real-photo textures where straight & iconic:
  - Real beige marble floor veining enhanced with straight 60x60cm porcelain grout lines
  - Real WC orchid floral ceramic tile band (straight, zero chevron kink)
  - Real VietProDev "GIỮ VỆ SINH KHI SỬ DỤNG NHÀ VỆ SINH" poster & circular wooden WC plaque
    (projectively rectified together on the exact poster plane so plaque is 100% round & poster 100% straight)
  - Real LaVie 19L bottle label wrapped cleanly onto 3D blue water jug
  - Real patterned corridor doormat, red Hanami snack tin, and teal spray can (clean non-bleeding crops)
- Replaces EVERY skewed/oblique door, mottled wall, tilted screen/keyboard, flat cutout, and blocky prop
  with clean smooth `#D9DCDA` plaster walls (unified w/ Floor 2), crisp straight baseboards, straight
  orthographic 6-panel mahogany & frosted-glass WC doors + real 3D metallic lever handles, real protruding
  3D Panasonic light switches & wall outlets, 3D turquoise 4-drawer cabinet, 3D grey steel double-door
  cabinets, 3D LaVie dispenser w/ protruding taps & drip tray, 3D barred casement window, 3D wall fan w/
  transparent safety grille & blades, 3D 4-antenna Wi-Fi router, 3D WC porcelain/chrome fixtures, crisp
  orthographic IDE/doc screens & RGB keyboards, and full 3D turned mahogany staircase balusters, carved
  ball-finial newel posts, smooth 3D handrails & seamless speckled grey granite steps!

Outputs:
- `apps/web/public/tour/tang3/<room>/**` (WebP atlases <= 2048px, < 8 MB/room)
- `apps/web/public/tour/cauthang/tang3-st/**`
- `tools/photo-3d/manifests/floor-3.json`
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import lib_homography as lh  # noqa: E402

PUBLIC_TOUR = REPO_ROOT / "apps" / "web" / "public" / "tour"
ROOMS_DIR = SCRIPT_DIR / "rooms"
MANIFESTS_DIR = SCRIPT_DIR / "manifests"
BLUEPRINT_PATH = SCRIPT_DIR / "blueprint_spec.json"

# Exact shared palette anchors — authentic Vietnamese matte interior paint sampled from real photos (BGR order)
WALL_WARM_ALABASTER_BGR = (209, 217, 220)  # Soft warm pearl alabaster (#DCD9D1) for living/office rooms
WALL_COOL_PLASTER_BGR = (206, 208, 201)    # Cool architectural plaster grey-sage (#C9D0CE) for stairwell & corridor
STAIR_SOFFIT_BGR = (196, 199, 193)         # Subtle matte painted concrete soffit (#C1C7C4)
PLASTER_WALL_BGR = WALL_WARM_ALABASTER_BGR
PLASTER_CEIL_BGR = (224, 228, 229)         # Soft matte warm gypsum ceiling (#E5E4E0, zero stark plastic white)
BASEBOARD_BGR = (160, 179, 196)            # Warm beige marble 12cm skirting baseboard
MAHOGANY_DARK_BGR = (24, 39, 82)         # Rich reddish-dark mahogany wood matching Floor 2/3 doors & stairs
MAHOGANY_LIGHT_BGR = (42, 64, 118)       # Warm mahogany grain highlight
BIRCH_DARK_BGR = (168, 198, 218)         # Light birch melamine dev desk laminate
BIRCH_LIGHT_BGR = (188, 216, 234)        # Light birch grain highlight
OAK_DARK_BGR = (122, 158, 192)           # Golden oak desk & organizer wood
OAK_LIGHT_BGR = (148, 184, 216)          # Golden oak highlight
WHITE_LAM_BGR = (242, 244, 243)          # Spotless white laminate & Panasonic switch plate
WHITE_ALU_BGR = (236, 238, 237)          # Crisp white aluminum door/window frame
CHROME_BGR = (212, 207, 201)             # Brushed stainless chrome hardware
DARK_STEEL_BGR = (42, 39, 36)            # Matte charcoal-black steel desk frame & monitor bezel
CHAIR_BLACK_BGR = (38, 35, 34)           # Matte charcoal-black leather/mesh office chair
PORCELAIN_WHITE_BGR = (245, 246, 245)    # Gleaming white sanitary porcelain
PORCELAIN_SHADOW_BGR = (206, 212, 214)   # Recessed inner porcelain bowl shading
FROSTED_WC3_BGR = (166, 174, 160)        # Frosted sage-grey WC 3 door glass (sampled from nvstang3.jpg)
TURQ_BASE_BGR = (158, 154, 18)           # Iconic turquoise 4-drawer cabinet (#129A9E)
GREY_STEEL_BGR = (114, 112, 108)         # Matte charcoal-grey metal storage locker
SWITCH_BEVEL_BGR = (196, 198, 196)       # Subtle recessed trim on Panasonic switches


# ---------------------------------------------------------------------------
# Deterministic Orthographic Color-Matched Texture Synthesizers
# ---------------------------------------------------------------------------


def _blur_wrap(arr: np.ndarray, ksize: int, sigma: float) -> np.ndarray:
    """Truly toroidal (seamless wrap-around) Gaussian blur compatible with all OpenCV builds."""
    pad = ksize // 2 + 1
    if arr.ndim == 2:
        padded = np.pad(arr, ((pad, pad), (pad, pad)), mode="wrap")
        blurred = cv2.GaussianBlur(padded, (ksize, ksize), sigma)
        return blurred[pad:-pad, pad:-pad]
    padded = np.pad(arr, ((pad, pad), (pad, pad), (0, 0)), mode="wrap")
    blurred = cv2.GaussianBlur(padded, (ksize, ksize), sigma)
    return blurred[pad:-pad, pad:-pad, :]


def make_realistic_plaster(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int],
    *,
    stipple_amp: float = 2.8,
    roller_amp: float = 2.2,
    seed: int = 11,
) -> np.ndarray:
    """
    Authentic Vietnamese matte painted interior plaster (seamless tileable):
    - Multi-scale ultra-fine roller-paint micro-grain (1px crisp mineral stipple + 3px soft roller nap)
    - Toroidal wrap-around blur so edges tile 100% seamlessly with ZERO blotches or seams!
    """
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)

    # 1. Fine crisp matte mineral stucco micro-speckle (±2.5-3.2 RGB)
    fine = rng.normal(0.0, stipple_amp, (h, w)).astype(np.float32)
    fine = _blur_wrap(fine, 3, 0.55)[:, :, np.newaxis]

    # 2. Subtle paint-roller nap micro-texture (medium-high frequency, zero low-frequency blotchy clouds!)
    sh, sw = max(16, h // 3), max(16, w // 3)
    nap = rng.normal(0.0, roller_amp, (sh, sw)).astype(np.float32)
    nap = _blur_wrap(nap, 5, 1.1)
    nap = cv2.resize(nap, (w, h), interpolation=cv2.INTER_LINEAR)[:, :, np.newaxis]

    # 3. Very gentle tonal warmth micro-variation across RGB channels (±0.9 RGB)
    tint = rng.normal(0.0, 0.85, (max(8, h // 4), max(8, w // 4), 3)).astype(np.float32)
    tint = _blur_wrap(tint, 5, 1.2)
    tint = cv2.resize(tint, (w, h), interpolation=cv2.INTER_LINEAR)

    return np.clip(img + fine + nap + tint, 0, 255).astype(np.uint8)


def make_smooth_plaster(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int],
    noise_amp: float = 2.0,
    seed: int = 11,
    grad_y: float = 0.0,
) -> np.ndarray:
    """Clean, uniform architectural matte surface with seamless micro-grain (zero blotches)."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    if abs(grad_y) > 1e-4:
        g = np.linspace(grad_y, -grad_y, h, dtype=np.float32).reshape(h, 1, 1)
        img += g
    grain = rng.normal(0.0, noise_amp, (h, w)).astype(np.float32)
    grain = _blur_wrap(grain, 3, 0.6)[:, :, np.newaxis]
    return np.clip(img + grain, 0, 255).astype(np.uint8)


def synth_wall_plaster_with_baseboard(
    w: int = 512,
    h: int = 768,
    wall_bgr: Tuple[int, int, int] = WALL_WARM_ALABASTER_BGR,
    skirt_bgr: Tuple[int, int, int] = BASEBOARD_BGR,
    skirt_ratio: float = 0.042,
    seed: int = 11,
) -> np.ndarray:
    """
    Realistic Vietnamese matte painted interior plaster wall:
    - Seamless ultra-fine roller-paint micro-grain (zero low-frequency JPEG blotches)
    - Subtle vertical architectural bounce-light gradient (soft ceiling cornice AO, gently brighter
      warm upper-mid bounce, soft lower-wall falloff + delicate contact shadow above marble baseboard)
    - Crisp straight 12cm warm beige marble baseboard skirting along bottom edge.
    """
    img = make_realistic_plaster(w, h, wall_bgr, stipple_amp=2.9, roller_amp=2.3, seed=seed).astype(
        np.float32
    )
    sh = max(8, int(round(h * skirt_ratio)))
    y_top = h - sh

    # Subtle vertical indoor bounce-light & ceiling/baseboard contact-AO curve across wall height [0..y_top]
    t = np.linspace(0.0, 1.0, y_top, dtype=np.float32)  # 0 = ceiling joint, 1 = top of baseboard
    ceil_ao = -10.5 * np.exp(-t / 0.045)                # Delicate ceiling cornice shadow
    upper_bounce = 4.5 * np.exp(-np.power((t - 0.24) / 0.28, 2))
    lower_falloff = -7.5 * np.power(t, 1.65)
    base_ao = -7.0 * np.exp(-(1.0 - t) / 0.025)         # Delicate contact shadow right above baseboard
    vert_luma = (ceil_ao + upper_bounce + lower_falloff + base_ao).reshape(y_top, 1, 1)
    # Slight warm top / cool lower bounce color shift (realistic global illumination feel)
    warm_shift = np.stack(
        [
            -1.4 * (1.0 - 2.0 * t),  # B: subtly warmer top, subtly cooler bottom
            0.0 * t,
            1.4 * (1.0 - 2.0 * t),   # R: subtly warmer top
        ],
        axis=-1,
    ).reshape(y_top, 1, 3)
    img[:y_top, :, :] = np.clip(img[:y_top, :, :] + vert_luma + warm_shift, 0, 255)

    # Warm beige marble 12cm baseboard skirting with subtle horizontal veining
    skirt = make_smooth_plaster(w, sh, skirt_bgr, noise_amp=2.4, seed=seed + 100, grad_y=3.5).astype(
        np.float32
    )
    xx = np.linspace(0, 4.0 * math.pi, w, dtype=np.float32).reshape(1, w)
    yy = np.linspace(0, 1.5 * math.pi, sh, dtype=np.float32).reshape(sh, 1)
    vein = (np.sin(xx + yy * 1.8) * 4.5 + np.cos(xx * 2.1 - yy) * 2.5)[:, :, None]
    skirt = np.clip(skirt + vein, 0, 255)
    img[y_top:h, :] = skirt

    out = np.clip(img, 0, 255).astype(np.uint8)
    # Crisp 2px shadow bevel & 1px highlight on top edge of marble baseboard
    out[max(0, y_top - 2) : y_top, :] = np.clip(
        out[max(0, y_top - 2) : y_top, :].astype(np.int32) - 24, 0, 255
    ).astype(np.uint8)
    out[y_top : min(h, y_top + 2), :] = np.clip(
        out[y_top : min(h, y_top + 2), :].astype(np.int32) + 12, 0, 255
    ).astype(np.uint8)
    return out


def synth_ceiling_grid(
    w: int = 512,
    h: int = 512,
    tile_bgr: Tuple[int, int, int] = PLASTER_CEIL_BGR,
    bar_bgr: Tuple[int, int, int] = (188, 191, 190),
    cols: int = 2,
    rows: int = 2,
    seed: int = 21,
) -> np.ndarray:
    """Bright neutral off-white 60x60cm drop-ceiling acoustic grid tiles (100% straight orthographic)."""
    img = make_smooth_plaster(w, h, tile_bgr, noise_amp=1.6, seed=seed)
    bar_w = max(4, w // 64)
    for c in range(cols):
        x = int(round(c * w / cols))
        img[:, max(0, x - bar_w // 2) : min(w, x + (bar_w + 1) // 2)] = bar_bgr
    for r in range(rows):
        y = int(round(r * h / rows))
        img[max(0, y - bar_w // 2) : min(h, y + (bar_w + 1) // 2), :] = bar_bgr
    img[: bar_w // 2, :] = bar_bgr
    img[-bar_w // 2 :, :] = bar_bgr
    img[:, : bar_w // 2] = bar_bgr
    img[:, -bar_w // 2 :] = bar_bgr
    return img


def make_woodgrain(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int] = MAHOGANY_DARK_BGR,
    hi_bgr: Tuple[int, int, int] = MAHOGANY_LIGHT_BGR,
    vertical: bool = True,
    seed: int = 23,
) -> np.ndarray:
    """Straight orthographic multi-scale Gaussian fiber woodgrain texture (zero skew, matching Floor 2)."""
    rng = np.random.default_rng(seed)
    axis_len = w if vertical else h
    along_len = h if vertical else w
    fibers = rng.normal(0.0, 1.0, (1, axis_len)).astype(np.float32)
    fibers = cv2.GaussianBlur(fibers, (15, 1), 3.0)
    fibers = (fibers - fibers.min()) / max(1e-4, fibers.max() - fibers.min())
    fine = rng.normal(0.0, 0.22, (along_len, axis_len)).astype(np.float32)
    fine = cv2.GaussianBlur(fine, (3, 19), 0)
    t = np.clip(fibers * 0.72 + fine + 0.14, 0.0, 1.0)
    if not vertical:
        t = t.T
    base = np.array(base_bgr, dtype=np.float32).reshape(1, 1, 3)
    hi = np.array(hi_bgr, dtype=np.float32).reshape(1, 1, 3)
    img = base * (1.0 - t[:, :, None]) + hi * t[:, :, None]
    return np.clip(img, 0, 255).astype(np.uint8)


def synth_6panel_mahogany_door(w: int = 384, h: int = 768) -> np.ndarray:
    """
    Razor-straight orthographic 6-panel dark mahogany wooden door (sampled from satcauthang2.jpg &
    phonghoc3canhcauthang.jpg — crisp beveled molded rails & 6 raised panels, ZERO skew/wall bleed/baked handle!).
    """
    img = make_woodgrain(w, h, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=41).astype(
        np.float32
    )
    rail_h = make_woodgrain(
        w, h, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=False, seed=42
    ).astype(np.float32)

    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (14, 24, 52), 6)

    mx = int(w * 0.13)
    cx_gap = int(w * 0.08)
    pw = (w - 2 * mx - cx_gap) // 2
    x_cols = [mx, mx + pw + cx_gap]
    y_rows = [
        (int(h * 0.055), int(h * 0.215)),
        (int(h * 0.275), int(h * 0.565)),
        (int(h * 0.630), int(h * 0.925)),
    ]

    for ry0, ry1 in [
        (0, int(h * 0.055)),
        (int(h * 0.215), int(h * 0.275)),
        (int(h * 0.565), int(h * 0.630)),
        (int(h * 0.925), h),
    ]:
        img[ry0:ry1, mx : w - mx] = rail_h[ry0:ry1, mx : w - mx] * 0.96

    for y0, y1 in y_rows:
        for x0 in x_cols:
            x1 = x0 + pw
            cv2.rectangle(img, (x0, y0), (x1, y1), (12, 20, 44), 5)
            cv2.line(img, (x0 + 6, y0 + 6), (x1 - 6, y0 + 6), (54, 78, 138), 3)
            cv2.line(img, (x0 + 6, y0 + 6), (x0 + 6, y1 - 6), (50, 72, 130), 3)
            cv2.line(img, (x0 + 6, y1 - 6), (x1 - 6, y1 - 6), (12, 20, 42), 3)
            cv2.line(img, (x1 - 6, y0 + 6), (x1 - 6, y1 - 6), (12, 20, 42), 3)
            ins = 14
            img[y0 + ins : y1 - ins, x0 + ins : x1 - ins] *= 1.08
            cv2.rectangle(img, (x0 + ins, y0 + ins), (x1 - ins, y1 - ins), (18, 30, 62), 3)
            cv2.line(
                img, (x0 + ins + 3, y0 + ins + 3), (x1 - ins - 3, y0 + ins + 3), (58, 84, 146), 2
            )
            cv2.line(
                img, (x0 + ins + 3, y0 + ins + 3), (x0 + ins + 3, y1 - ins - 3), (54, 78, 138), 2
            )
    return np.clip(img, 0, 255).astype(np.uint8)


def make_speckled_granite(
    w: int = 512, h: int = 512, base_bgr: Tuple[int, int, int] = (96, 98, 92), seed: int = 41
) -> np.ndarray:
    """Clean seamless dark-grey & white speckled Vietnamese granite matching Floor 2 & stair photos."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), base_bgr, dtype=np.float32)
    for scale, weight in ((1, 32.0), (2, 24.0), (4, 14.0)):
        sw, sh = max(4, w // scale), max(4, h // scale)
        n = rng.normal(0.0, weight, (sh, sw, 1)).astype(np.float32)
        n = cv2.resize(
            n, (w, h), interpolation=cv2.INTER_NEAREST if scale == 1 else cv2.INTER_LINEAR
        )
        base += n[:, :, None]
    flecks_hi = rng.random((h, w)) > 0.87
    flecks_lo = rng.random((h, w)) > 0.85
    base[flecks_hi] += np.array([42, 44, 42], dtype=np.float32)
    base[flecks_lo] -= np.array([38, 38, 36], dtype=np.float32)
    return np.clip(base, 28, 224).astype(np.uint8)


def make_beige_marble_floor_grid(dev1_img: np.ndarray, size: int = 512, tiles_per_side: int = 2) -> np.ndarray:
    """
    Real beige marble tile extracted from Floor 3 photo (`dev1`), made seamlessly organic
    (no Rorschach mirror butterfly!) and framed with crisp straight 60x60cm porcelain grout lines.
    """
    patch = lh.rectify_quad(
        dev1_img, [[1335, 1945], [1825, 1945], [1845, 2495], [1340, 2500]], size, size, flatten_lighting=0.35
    )
    # Build 2x2 non-mirrored tile grid with slightly varied 90-degree rotations so veins look natural & organic!
    sub = size // tiles_per_side
    p0 = cv2.resize(patch, (sub, sub), interpolation=cv2.INTER_AREA)
    # Gently smooth perimeter seams of each porcelain tile
    grid = np.zeros((size, size, 3), dtype=np.uint8)
    rots = [p0, cv2.rotate(p0, cv2.ROTATE_90_CLOCKWISE), cv2.rotate(p0, cv2.ROTATE_180), cv2.rotate(p0, cv2.ROTATE_90_COUNTERCLOCKWISE)]
    idx = 0
    for r in range(tiles_per_side):
        for c in range(tiles_per_side):
            tile = rots[idx % 4]
            # Slight per-tile tonal authenticity (+/- 2.5%)
            scale = 1.0 + (idx % 2) * 0.015 - 0.008
            tile = np.clip(tile.astype(np.float32) * scale, 0, 255).astype(np.uint8)
            grid[r * sub : (r + 1) * sub, c * sub : (c + 1) * sub] = tile
            idx += 1
    # Crisp straight 60x60cm porcelain grout lines
    grout_col = (144, 152, 160)
    for k in range(tiles_per_side):
        gp = k * sub
        cv2.line(grid, (gp, 0), (gp, size - 1), grout_col, 2)
        cv2.line(grid, (0, gp), (size - 1, gp), grout_col, 2)
    return grid


def make_wc_ribbed_tile_band(
    w: int, h: int, base_bgr: Tuple[int, int, int], rows: int, seed: int = 81
) -> np.ndarray:
    """Clean straight horizontal-ribbed ceramic WC wall tiles (zero chevron kink, matching Floor 2/3 WC)."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    ribs = 7.0 * np.sin(ys * 2.0 * math.pi / 16.0) + 2.8 * np.sin(ys * 2.0 * math.pi / 7.0)
    img += ribs[:, None, None]
    glaze = rng.normal(0.0, 2.0, (h // 4, w // 4, 1)).astype(np.float32)
    glaze = cv2.resize(glaze, (w, h), interpolation=cv2.INTER_LINEAR)
    img += glaze[:, :, None]
    grout = tuple(max(40, c - 34) for c in base_bgr)
    row_h = max(16, h // max(1, rows))
    for r in range(rows):
        gy = r * row_h
        cv2.line(img, (0, gy), (w - 1, gy), grout, 2)
    for c in range(2):
        gx = c * (w // 2)
        cv2.line(img, (gx, 0), (gx, h - 1), grout, 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_wc3_wall_3band(nvs2_img: np.ndarray) -> np.ndarray:
    """
    Seamless 3-band WC 3 ceramic tile sheet (1024x1024):
    - Upper clean straight horizontal-ribbed warm cream-beige tiles
    - Real straight white/brown orchid floral decorative band (ZERO chevron kink!)
    - Lower clean straight horizontal-ribbed warm cocoa-brown tiles
    """
    # Exact top plaster strip (top ~18% of 2.8m WC 3 height -> above Y=9.10) + beige + orchid + brown!
    plaster_top = make_smooth_plaster(1024, 180, PLASTER_CEIL_BGR, noise_amp=1.5, seed=300)
    upper_band = make_wc_ribbed_tile_band(1024, 412, (196, 206, 214), rows=4, seed=301)
    # Real crisp straight orchid band from the building's identical ceramic tile model (nhavesinh2.jpg)
    orchid_raw = lh.rectify_quad(
        nvs2_img, [[375, 1135], [715, 1094], [715, 1340], [375, 1432]], 512, 100, flatten_lighting=0.14
    )
    orchid_band = np.concatenate([orchid_raw, cv2.flip(orchid_raw, 1)], axis=1)
    lower_band = make_wc_ribbed_tile_band(1024, 332, (118, 136, 156), rows=3, seed=302)
    sheet = np.concatenate([plaster_top, upper_band, orchid_band, lower_band], axis=0)
    # Crisp horizontal tile trim lines separating bands
    cv2.line(sheet, (0, 180), (1023, 180), (156, 162, 166), 3)
    cv2.line(sheet, (0, 592), (1023, 592), (140, 148, 154), 2)
    cv2.line(sheet, (0, 692), (1023, 692), (106, 116, 126), 2)
    return sheet


def make_wc_woodstrip_floor(w: int = 512, h: int = 512, strips: int = 12, seed: int = 91) -> np.ndarray:
    """Clean straight parallel warm golden-oak wood-grain ceramic strip floor tiles (zero cross-fade blur!)."""
    palette = [
        (134, 158, 180),
        (152, 176, 198),
        (124, 148, 170),
        (146, 170, 192),
        (160, 182, 202),
    ]
    img = np.zeros((h, w, 3), dtype=np.float32)
    strip_h = h / float(strips)
    for s in range(strips):
        y0 = int(round(s * strip_h))
        y1 = int(round((s + 1) * strip_h))
        col = np.array(palette[s % len(palette)], dtype=np.float32)
        grain = make_woodgrain(
            w,
            max(4, y1 - y0),
            tuple(int(c * 0.90) for c in col),
            tuple(min(255, int(c * 1.08)) for c in col),
            vertical=False,
            seed=seed + s,
        )
        img[y0:y1, :, :] = grain
        cv2.line(img, (0, y0), (w - 1, y0), (108, 124, 138), 2)
    cv2.line(img, (w // 2, 0), (w // 2, h - 1), (114, 130, 142), 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_wc_shaggy_mat(w: int = 256, h: int = 192, seed: int = 109) -> np.ndarray:
    """Clean orthographic dark-teal shaggy microfiber bath mat (zero doorframe bleed!)."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), (62, 68, 44), dtype=np.float32)
    # Soft tufted noodle strokes
    for _ in range(900):
        x0 = int(rng.integers(8, w - 8))
        y0 = int(rng.integers(8, h - 8))
        dx = int(rng.integers(-12, 13))
        dy = int(rng.integers(-8, 9))
        shade = float(rng.uniform(0.68, 1.38))
        col = (int(min(255, 76 * shade)), int(min(255, 84 * shade)), int(min(255, 52 * shade)))
        cv2.line(img, (x0, y0), (np.clip(x0 + dx, 4, w - 5), np.clip(y0 + dy, 4, h - 5)), col, 3, cv2.LINE_AA)
    cv2.rectangle(img, (2, 2), (w - 3, h - 3), (44, 48, 32), 4)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_brown_doormat(w: int = 384, h: int = 192, seed: int = 113) -> np.ndarray:
    """Clean orthographic woven dark-brown doormat with stitched border (zero granite bleed!)."""
    rng = np.random.default_rng(seed)
    img = make_smooth_plaster(w, h, (56, 74, 94), noise_amp=5.0, seed=seed).astype(np.float32)
    # Subtle ribbed weave texture
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    weave = 4.5 * np.sin(xs[None, :] * 0.65) + 3.0 * np.sin(ys[:, None] * 0.85)
    img += weave[:, :, None]
    out = np.clip(img, 0, 255).astype(np.uint8)
    # Crisp woven hem border
    cv2.rectangle(out, (3, 3), (w - 4, h - 4), (36, 48, 62), 6)
    cv2.rectangle(out, (12, 12), (w - 13, h - 13), (78, 98, 118), 2)
    return out


def make_wc3_frosted_glass_outer(nhavesinh2_2_img: np.ndarray, w: int = 384, h: int = 768) -> np.ndarray:
    """
    Crisp straight orthographic frosted sage-grey WC 3 glass pane compositing the REAL
    round wooden WC plaque (100% geometric circle!) & REAL VietProDev blue WC hygiene poster
    (100% straight, uncropped, readable Vietnamese text!).
    Uses the exact poster 4-corner homography on `nhavesinh2-2.jpg` (same plane for both items!).
    """
    dw = lh.normalize_photo_global(nhavesinh2_2_img, gain=1.04, gamma=0.96)
    src_poster = np.array([[1460, 745], [1737, 694], [1641, 1165], [1410, 1126]], dtype=np.float32)
    dst_poster = np.array([[100, 280], [356, 280], [356, 620], [100, 620]], dtype=np.float32)
    H = cv2.getPerspectiveTransform(src_poster, dst_poster)
    rect_both = cv2.warpPerspective(dw, H, (456, 680), flags=cv2.INTER_LANCZOS4)

    # Extract perfectly circular wooden WC plaque & perfectly rectangular blue VietProDev poster
    pcx, pcy, prad = 220, 188, 81
    plaque_sq = rect_both[pcy - prad : pcy + prad, pcx - prad : pcx + prad].copy()
    poster_rect = rect_both[282:618, 102:354].copy()

    # Frosted sage-grey glass pane (exact WC 3 frosted glass tone from nvstang3.jpg)
    img = make_smooth_plaster(w, h, FROSTED_WC3_BGR, noise_amp=2.0, seed=95, grad_y=7.0)

    # Composite circular wooden WC plaque cleanly centered near upper third
    pw = 112
    plaque_rs = cv2.resize(plaque_sq, (pw, pw), interpolation=cv2.INTER_AREA)
    pmask = np.zeros((pw, pw), dtype=np.uint8)
    cv2.circle(pmask, (pw // 2, pw // 2), pw // 2 - 2, 255, -1, cv2.LINE_AA)
    px0 = w // 2 - pw // 2
    py0 = int(h * 0.145)
    alpha = (pmask.astype(np.float32) / 255.0)[:, :, None]
    roi = img[py0 : py0 + pw, px0 : px0 + pw].astype(np.float32)
    img[py0 : py0 + pw, px0 : px0 + pw] = np.clip(
        plaque_rs.astype(np.float32) * alpha + roi * (1.0 - alpha), 0, 255
    ).astype(np.uint8)
    # Crisp dark-wood rim shadow around circular plaque
    cv2.circle(img, (px0 + pw // 2, py0 + pw // 2), pw // 2 - 1, (48, 54, 62), 3, cv2.LINE_AA)

    # Composite VietProDev blue WC rules poster cleanly straight below the plaque
    tw, th = 148, 198
    poster_rs = cv2.resize(poster_rect, (tw, th), interpolation=cv2.INTER_AREA)
    tx0 = w // 2 - tw // 2
    ty0 = py0 + pw + 18
    img[ty0 : ty0 + th, tx0 : tx0 + tw] = poster_rs
    cv2.rectangle(img, (tx0, ty0), (tx0 + tw, ty0 + th), (138, 146, 142), 2)
    return img


def synth_turquoise_drawer_face(w: int = 384, h: int = 160, seed: int = 51) -> np.ndarray:
    """Clean orthographic single turquoise plastic cabinet drawer front w/ 8 vertical molded ribs."""
    img = make_smooth_plaster(w, h, TURQ_BASE_BGR, noise_amp=2.2, seed=seed, grad_y=5.0)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (96, 94, 10), 4)
    cv2.line(img, (4, 4), (w - 5, 4), (184, 180, 38), 2)
    # Molded inner frame
    cv2.rectangle(img, (16, 14), (w - 16, h - 14), (112, 110, 14), 3)
    # Recessed top grip trough
    cv2.rectangle(img, (w // 2 - 54, 18), (w // 2 + 54, 34), (78, 76, 8), -1)
    # 8 crisp vertical molded plastic ribs
    for k in range(8):
        rx = int(34 + k * (w - 68) / 7.0)
        cv2.rectangle(img, (rx - 6, 44), (rx + 6, h - 24), (122, 118, 14), -1)
        cv2.line(img, (rx - 6, 44), (rx - 6, h - 24), (180, 176, 34), 2)
    return img


def synth_grey_locker_door(w: int = 192, h: int = 768, seed: int = 61) -> np.ndarray:
    """Clean orthographic matte charcoal-grey metal storage locker single door leaf w/ top louvers."""
    img = make_smooth_plaster(w, h, GREY_STEEL_BGR, noise_amp=2.0, seed=seed, grad_y=5.0)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (68, 66, 64), 4)
    cv2.line(img, (4, 4), (w - 5, 4), (138, 136, 132), 2)
    # Clean top louver vent slots
    for vy in (44, 58, 72, 86):
        cv2.rectangle(img, (34, vy), (w - 34, vy + 5), (62, 60, 58), -1)
        cv2.line(img, (34, vy + 6), (w - 34, vy + 6), (136, 134, 130), 1)
    return img


def synth_lavie_dispenser_front(w: int = 256, h: int = 512) -> np.ndarray:
    """Clean orthographic white LaVie water dispenser front panel (pairs w/ real 3D taps & drip tray!)."""
    img = make_smooth_plaster(w, h, WHITE_LAM_BGR, noise_amp=1.2, seed=71)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (204, 206, 206), 3)
    # Top indicator strip w/ hot red & cold blue LEDs
    cv2.rectangle(img, (22, 18), (w - 22, 46), (222, 224, 226), -1)
    cv2.circle(img, (w // 2 - 26, 32), 5, (48, 52, 214), -1, cv2.LINE_AA)
    cv2.circle(img, (w // 2 + 26, 32), 5, (214, 140, 38), -1, cv2.LINE_AA)
    # Recessed dark dispensing alcove interior backing
    cv2.rectangle(img, (36, 68), (w - 36, 216), (48, 52, 56), -1)
    cv2.rectangle(img, (36, 68), (w - 36, 216), (156, 160, 164), 3)
    # Lower storage cabinet door groove
    cv2.rectangle(img, (18, 246), (w - 18, h - 20), (208, 210, 210), 2)
    return img


def synth_lavie_jug_texture(cor_img: np.ndarray, w: int = 512, h: int = 384) -> np.ndarray:
    """
    Clean 360-degree cylindrical 20L LaVie water jug wrap: translucent sky-blue polycarbonate
    with horizontal structural bottle ribs + REAL crisp LaVie 19L label centered cleanly (ZERO cup bleed!).
    """
    img = make_smooth_plaster(w, h, (176, 138, 86), noise_amp=2.5, seed=77, grad_y=12.0).astype(
        np.float32
    )
    # Subtle horizontal polycarbonate water-jug ribs & bright vertical specular sheen
    ys = np.arange(h, dtype=np.float32)
    ribs = 10.0 * np.sin(ys * 2.0 * math.pi / 62.0)
    img += ribs[:, None, None]
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    sheen = 28.0 * np.exp(-np.power((xs - 0.34) / 0.08, 2)) + 16.0 * np.exp(
        -np.power((xs - 0.78) / 0.06, 2)
    )
    img += sheen[None, :, None]
    out = np.clip(img, 0, 255).astype(np.uint8)

    # Rectify ONLY the crisp blue/red LaVie 19L label strip from satcauthang2.jpg (zero cup, zero groove shadow!)
    label = lh.rectify_quad(
        cor_img, [[1488, 950], [1662, 948], [1661, 1034], [1487, 1036]], 360, 144
    )
    # Place centered horizontally so it wraps cleanly on the front half of the jug
    lx0 = (w - 360) // 2
    ly0 = int(h * 0.44)
    out[ly0 : ly0 + 144, lx0 : lx0 + 360] = label
    return out


def synth_code_ide_screen(w: int = 384, h: int = 256) -> np.ndarray:
    """Razor-sharp orthographic dark-mode VS Code IDE screen (zero skew, zero bezel bleed!)."""
    img = np.full((h, w, 3), (34, 30, 28), dtype=np.uint8)
    # Title bar & tab bar
    cv2.rectangle(img, (0, 0), (w, 16), (48, 44, 42), -1)
    cv2.rectangle(img, (54, 16), (w, 30), (42, 38, 36), -1)
    cv2.rectangle(img, (54, 16), (138, 30), (34, 30, 28), -1)
    cv2.line(img, (54, 17), (138, 17), (220, 152, 62), 2)
    # Left explorer sidebar
    cv2.rectangle(img, (0, 16), (54, h - 14), (44, 40, 38), -1)
    for fi in range(11):
        fy = 26 + fi * 14
        fw = 24 + (fi * 11) % 20
        cv2.line(img, (10, fy), (10 + fw, fy), (146, 142, 136), 3)
    # Syntax-highlighted code lines in editor pane
    code_colors = [
        (225, 168, 92),   # cyan/blue keyword
        (140, 212, 162),  # mint green string
        (215, 198, 224),  # light lavender identifier
        (132, 196, 232),  # warm yellow function
        (198, 136, 206),  # soft purple control
    ]
    rng = np.random.default_rng(141)
    for row in range(13):
        ry = 40 + row * 12
        indent = 66 + int((row % 4) * 10)
        x = indent
        for seg in range(int(rng.integers(2, 5))):
            seg_w = int(rng.integers(18, 56))
            if x + seg_w > w - 18:
                break
            col = code_colors[int(rng.integers(0, len(code_colors)))]
            cv2.line(img, (x, ry), (x + seg_w, ry), col, 3)
            x += seg_w + 8
    # Bottom terminal & status bar
    cv2.rectangle(img, (54, h - 56), (w, h - 14), (26, 23, 22), -1)
    cv2.line(img, (54, h - 56), (w, h - 56), (68, 64, 60), 1)
    cv2.line(img, (64, h - 42), (176, h - 42), (124, 210, 146), 3)
    cv2.line(img, (64, h - 28), (228, h - 28), (186, 186, 184), 3)
    cv2.rectangle(img, (0, h - 14), (w, h), (192, 118, 36), -1)
    return img


def synth_white_doc_screen(w: int = 320, h: int = 224) -> np.ndarray:
    """Razor-sharp orthographic clean light-mode web/docs workspace screen (zero skew!)."""
    img = np.full((h, w, 3), (242, 240, 238), dtype=np.uint8)
    # Browser/app top chrome bar
    cv2.rectangle(img, (0, 0), (w, 22), (76, 62, 58), -1)
    cv2.rectangle(img, (48, 5), (w - 48, 17), (108, 96, 92), -1)
    # Left light sidebar
    cv2.rectangle(img, (0, 22), (62, h), (228, 226, 224), -1)
    for i in range(7):
        cv2.line(img, (10, 36 + i * 18), (50, 36 + i * 18), (156, 158, 162), 4)
    # Main white document card & blue header accent
    cv2.rectangle(img, (72, 32), (w - 14, h - 14), (252, 252, 250), -1)
    cv2.rectangle(img, (72, 32), (w - 14, 52), (210, 152, 74), -1)
    for row in range(8):
        ry = 68 + row * 16
        rw = 140 + ((row * 37) % 68)
        cv2.line(img, (84, ry), (min(w - 24, 84 + rw), ry), (168, 172, 176), 4)
    return img


def synth_rgb_keyboard(w: int = 256, h: int = 128) -> np.ndarray:
    """Razor-sharp orthographic black keyboard w/ glowing pink-magenta RGB backlit keycaps (zero trapezoid!)."""
    img = np.full((h, w, 3), (28, 24, 28), dtype=np.uint8)
    cv2.rectangle(img, (4, 4), (w - 5, h - 5), (46, 38, 46), 2)
    rows, cols = 5, 13
    pad_x, pad_y = 12, 12
    cw = (w - 2 * pad_x) / float(cols)
    ch = (h - 2 * pad_y - 24) / float(rows)
    for r in range(rows):
        for c in range(cols):
            if r == rows - 1 and 3 <= c <= 8:
                continue  # spacebar rendered below
            x0 = int(pad_x + c * cw + 2)
            y0 = int(pad_y + r * ch + 2)
            x1 = int(pad_x + (c + 1) * cw - 2)
            y1 = int(pad_y + (r + 1) * ch - 2)
            # Magenta-pink RGB underglow border + dark keycap center
            t = c / float(cols)
            glow = (int(210 - 30 * t), int(58 + 30 * t), int(238 - 18 * t))
            cv2.rectangle(img, (x0, y0), (x1, y1), glow, -1)
            cv2.rectangle(img, (x0 + 2, y0 + 2), (max(x0 + 2, x1 - 2), max(y0 + 2, y1 - 2)), (44, 28, 48), -1)
            cv2.line(img, (x0 + 4, (y0 + y1) // 2), (max(x0 + 4, x1 - 4), (y0 + y1) // 2), (242, 145, 250), 1)
    # Spacebar
    sx0 = int(pad_x + 3 * cw + 2)
    sx1 = int(pad_x + 9 * cw - 2)
    sy0 = int(pad_y + (rows - 1) * ch + 2)
    sy1 = int(pad_y + rows * ch - 2)
    cv2.rectangle(img, (sx0, sy0), (sx1, sy1), (205, 62, 232), -1)
    cv2.rectangle(img, (sx0 + 2, sy0 + 2), (sx1 - 2, sy1 - 2), (44, 28, 48), -1)
    # Subtle trackpad rectangle at bottom
    cv2.rectangle(img, (w // 2 - 36, h - 28), (w // 2 + 36, h - 8), (42, 40, 44), -1)
    cv2.rectangle(img, (w // 2 - 36, h - 28), (w // 2 + 36, h - 8), (74, 70, 76), 1)
    return img


def make_toilet_lid_front(w: int = 256, h: int = 320) -> np.ndarray:
    """Clean orthographic raised white porcelain toilet seat & lid front face."""
    img = np.full((h, w, 3), PORCELAIN_WHITE_BGR, dtype=np.uint8)
    cx, cy = w // 2, int(h * 0.50)
    cv2.ellipse(img, (cx, cy), (int(w * 0.43), int(h * 0.44)), 0, 0, 360, (206, 210, 210), 4, cv2.LINE_AA)
    cv2.ellipse(img, (cx, cy + 4), (int(w * 0.27), int(h * 0.30)), 0, 0, 360, (230, 234, 234), -1, cv2.LINE_AA)
    cv2.ellipse(img, (cx, cy + 4), (int(w * 0.27), int(h * 0.30)), 0, 0, 360, (182, 188, 188), 3, cv2.LINE_AA)
    return img


def make_led_panel(w: int = 128, h: int = 128, bg_bgr: Tuple[int, int, int] = PLASTER_CEIL_BGR) -> np.ndarray:
    """Crisp circular recessed ceiling LED downlight fixture."""
    img = np.full((h, w, 3), bg_bgr, dtype=np.uint8)
    cx, cy = w // 2, h // 2
    r_out = int(min(w, h) * 0.44)
    r_in = int(min(w, h) * 0.36)
    cv2.circle(img, (cx, cy), r_out, (198, 202, 202), -1, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r_out, (160, 164, 164), 2, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r_in, (254, 254, 252), -1, cv2.LINE_AA)
    return img


def make_fan_grille_cutout(size: int = 256) -> np.ndarray:
    """Clean transparent BGRA orthographic circular electric wall fan grille + 3 blades (matching Floor 2)."""
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    cx, cy = size // 2, size // 2
    r_outer = int(size * 0.45)
    for ang_deg in (20, 140, 260):
        rad = math.radians(ang_deg)
        bx = int(cx + math.cos(rad) * r_outer * 0.48)
        by = int(cy + math.sin(rad) * r_outer * 0.48)
        cv2.ellipse(
            bgra,
            (bx, by),
            (int(r_outer * 0.38), int(r_outer * 0.21)),
            ang_deg,
            0,
            360,
            (182, 190, 188, 218),
            -1,
            cv2.LINE_AA,
        )
    for frac, thick in ((1.0, 5), (0.82, 2), (0.64, 2), (0.46, 2), (0.28, 2)):
        cv2.circle(bgra, (cx, cy), int(r_outer * frac), (222, 226, 226, 255), thick, cv2.LINE_AA)
    for k in range(16):
        rad = math.radians(k * 22.5)
        x1 = int(cx + math.cos(rad) * r_outer)
        y1 = int(cy + math.sin(rad) * r_outer)
        cv2.line(bgra, (cx, cy), (x1, y1), (206, 212, 212, 238), 2, cv2.LINE_AA)
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.22), (242, 245, 245, 255), -1, cv2.LINE_AA)
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.22), (166, 172, 172, 255), 2, cv2.LINE_AA)
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.11), (108, 148, 138, 255), -1, cv2.LINE_AA)
    return lh.defringe_rgba(bgra, iterations=4)


def synth_polycarbonate_skylight(w: int = 512, h: int = 512) -> np.ndarray:
    """Clean luminous translucent cyan-aqua corrugated polycarbonate roof panel matching cauthang3-santhuong.jpg."""
    img = make_smooth_plaster(w, h, (226, 214, 108), noise_amp=2.0, seed=81, grad_y=9.0).astype(
        np.float32
    )
    x = np.linspace(0, 32.0 * math.pi, w, dtype=np.float32).reshape(1, w, 1)
    rib = np.sin(x) * 9.0
    return np.clip(img + rib, 0, 255).astype(np.uint8)


def synth_daylight_window_backing(w: int = 512, h: int = 512) -> np.ndarray:
    """Crisp soft bright overcast daylight glazing backdrop for Floor 3 back & front windows."""
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    top_bgr = np.array([250.0, 244.0, 232.0], dtype=np.float32)
    bot_bgr = np.array([232.0, 236.0, 238.0], dtype=np.float32)
    img = top_bgr * (1.0 - ys) + bot_bgr * ys
    return np.clip(np.broadcast_to(img, (h, w, 3)), 0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------
# Geometry builder helpers (100% aligned with apps/web/src/tour/FloorBuilder.ts)
# ---------------------------------------------------------------------------


def r3(v: float) -> float:
    return round(float(v), 4)


def floor_quad(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    y: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    id_name: Optional[str] = None,
    double_side: bool = False,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [
            [r3(x0), r3(y), r3(z0)],
            [r3(x1), r3(y), r3(z0)],
            [r3(x1), r3(y), r3(z1)],
            [r3(x0), r3(y), r3(z1)],
        ],
    }
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if tile_size is not None:
        m["tileSize"] = tile_size
    if double_side:
        m["doubleSide"] = True
    return m


def ceiling_quad(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    y: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    id_name: Optional[str] = None,
    double_side: bool = False,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [
            [r3(x0), r3(y), r3(z1)],
            [r3(x1), r3(y), r3(z1)],
            [r3(x1), r3(y), r3(z0)],
            [r3(x0), r3(y), r3(z0)],
        ],
    }
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if tile_size is not None:
        m["tileSize"] = tile_size
    if double_side:
        m["doubleSide"] = True
    return m


def vquad(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    y0: float,
    y1: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    color: Optional[str] = None,
    id_name: Optional[str] = None,
    double_side: bool = False,
    transparent: bool = False,
    opacity: Optional[float] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [
            [r3(x0), r3(y1), r3(z0)],
            [r3(x1), r3(y1), r3(z1)],
            [r3(x1), r3(y0), r3(z1)],
            [r3(x0), r3(y0), r3(z0)],
        ],
    }
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if tile_size is not None:
        m["tileSize"] = tile_size
    if color is not None:
        m["color"] = color
    if double_side:
        m["doubleSide"] = True
    if transparent:
        m["transparent"] = True
    if opacity is not None:
        m["opacity"] = opacity
    return m


def box_mesh(
    x0: float,
    y0: float,
    z0: float,
    x1: float,
    y1: float,
    z1: float,
    *,
    uv: Optional[List[float]] = None,
    face_uvs: Optional[Dict[str, Optional[List[float]]]] = None,
    hidden_faces: Optional[List[str]] = None,
    texture: Optional[str] = None,
    tile_size: Optional[List[float]] = None,
    rotation_y: Optional[float] = None,
    rotation: Optional[List[float]] = None,
    id_name: Optional[str] = None,
    transparent: bool = False,
    opacity: Optional[float] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "box",
        "bounds": [r3(x0), r3(y0), r3(z0), r3(x1), r3(y1), r3(z1)],
    }
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if face_uvs is not None:
        m["faceUvs"] = face_uvs
    if hidden_faces:
        m["hiddenFaces"] = hidden_faces
    if tile_size is not None:
        m["tileSize"] = tile_size
    if rotation is not None:
        m["rotation"] = [r3(v) for v in rotation]
    elif rotation_y is not None:
        m["rotationY"] = r3(rotation_y)
    if transparent:
        m["transparent"] = True
    if opacity is not None:
        m["opacity"] = opacity
    return m


def wall_mesh(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    y0: float,
    y1: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    thickness: float = 0.0,
    facing: str = "right",
    openings: Optional[List[Dict[str, float]]] = None,
    id_name: Optional[str] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "wall",
        "start": [r3(x0), r3(z0)],
        "end": [r3(x1), r3(z1)],
        "yMin": r3(y0),
        "yMax": r3(y1),
        "facing": facing,
    }
    if thickness > 0:
        m["thickness"] = r3(thickness)
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if tile_size is not None:
        m["tileSize"] = tile_size
    if openings:
        m["openings"] = openings
    return m


def cyl_mesh(
    cx: float,
    cy: float,
    cz: float,
    r_top: float,
    r_bot: float,
    height: float,
    *,
    uv: Optional[List[float]] = None,
    texture: Optional[str] = None,
    rotation: Optional[List[float]] = None,
    segs: int = 12,
    id_name: Optional[str] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "cylinder",
        "position": [r3(cx), r3(cy), r3(cz)],
        "radiusTop": r3(r_top),
        "radiusBottom": r3(r_bot),
        "height": r3(height),
        "radialSegments": segs,
    }
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if rotation is not None:
        m["rotation"] = [r3(v) for v in rotation]
    return m


def aabb(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    *,
    y0: Optional[float] = None,
    y1: Optional[float] = None,
    id_name: Optional[str] = None,
) -> Dict[str, Any]:
    c: Dict[str, Any] = {
        "minX": r3(min(x0, x1)),
        "maxX": r3(max(x0, x1)),
        "minZ": r3(min(z0, z1)),
        "maxZ": r3(max(z0, z1)),
    }
    if y0 is not None:
        c["minY"] = r3(y0)
    if y1 is not None:
        c["maxY"] = r3(y1)
    if id_name:
        c["id"] = id_name
    return c


# ---------------------------------------------------------------------------
# True-3D Architectural Hardware, Doors, Switches, Cabinets & Stair Builders
# ---------------------------------------------------------------------------


def add_wall_switch_3d(
    meshes: List[Dict[str, Any]],
    wx: float,
    wy: float,
    wz: float,
    *,
    facing: str,  # '+x', '-x', '+z', '-z'
    white_uv: List[float],
    bevel_uv: List[float],
    dark_uv: Optional[List[float]] = None,
    with_outlet: bool = True,
    switch_count: int = 1,
    prefix: str = "sw",
) -> None:
    """Real protruding 3D white Panasonic light switch (+ optional power outlet) plate."""
    rot_map = {"+z": 0.0, "-z": math.pi, "+x": math.pi * 0.5, "-x": -math.pi * 0.5}
    ry = rot_map[facing]
    cos_y = math.cos(ry)
    sin_y = math.sin(ry)
    slot_uv = dark_uv or bevel_uv

    def lbox(lx: float, ly: float, lz: float, sx: float, sy: float, sz: float, uv: List[float], sfx: str) -> None:
        px = wx + lx * cos_y + lz * sin_y
        pz = wz - lx * sin_y + lz * cos_y
        meshes.append(
            {
                "kind": "box",
                "id": f"{prefix}_{sfx}",
                "position": [r3(px), r3(wy + ly), r3(pz)],
                "size": [r3(sx), r3(sy), r3(sz)],
                "rotationY": r3(ry),
                "hiddenFaces": ["nz"],
                "uv": uv,
            }
        )

    plate_h = 0.130 if with_outlet else (0.115 if switch_count > 1 else 0.090)
    # Main white wall faceplate protruding cleanly off wall (back hidden, front at +10mm)
    lbox(0.0, 0.0, 0.005, 0.078, plate_h, 0.010, white_uv, "plate")
    # Inner trim, rockers, outlet & slots step forward cleanly >= 6mm per layer (zero coplanar z-fight!)
    lbox(0.0, 0.0, 0.0132, 0.060, plate_h - 0.018, 0.0065, bevel_uv, "trim")
    if switch_count == 1:
        ry_off = 0.028 if with_outlet else 0.0
        lbox(0.0, ry_off, 0.0205, 0.038, 0.024, 0.008, white_uv, "rocker0")
    else:
        for si in range(switch_count):
            ry_off = 0.024 if si == 0 else -0.024
            lbox(0.0, ry_off, 0.0205, 0.038, 0.022, 0.008, white_uv, f"rocker{si}")
    if with_outlet:
        lbox(0.0, -0.028, 0.0198, 0.040, 0.028, 0.0065, white_uv, "outlet")
        lbox(-0.009, -0.028, 0.0260, 0.005, 0.011, 0.006, slot_uv, "slotL")
        lbox(0.009, -0.028, 0.0260, 0.005, 0.011, 0.006, slot_uv, "slotR")


def add_3d_door_with_handle(
    meshes: List[Dict[str, Any]],
    hx: float,
    y0: float,
    hz: float,
    *,
    width: float,
    height: float,
    thickness: float,
    rot_y: float,
    leaf_uv: List[float],
    edge_uv: List[float],
    handle_uv: List[float],
    back_uv: Optional[List[float]] = None,
    prefix: str = "door",
) -> None:
    """
    Build an upright 3D wooden door leaf hinged at (hx, y0, hz) extending along local +X
    by `width`, rotated around Y by `rot_y`, with real 3D brushed-chrome lever handles,
    spindle stems & escutcheon lock plates on BOTH faces (zero skewed/warped photo handles!).
    """
    cos_y = math.cos(rot_y)
    sin_y = math.sin(rot_y)

    def lbox(
        lx: float,
        ly: float,
        lz: float,
        sx: float,
        sy: float,
        sz: float,
        uv: List[float],
        sfx: str,
        face_uvs: Optional[Dict[str, Optional[List[float]]]] = None,
    ) -> None:
        px = hx + lx * cos_y + lz * sin_y
        pz = hz - lx * sin_y + lz * cos_y
        spec: Dict[str, Any] = {
            "kind": "box",
            "id": f"{prefix}_{sfx}",
            "position": [r3(px), r3(y0 + ly), r3(pz)],
            "size": [r3(sx), r3(sy), r3(sz)],
            "rotationY": r3(rot_y),
            "uv": uv,
        }
        if face_uvs is not None:
            spec["faceUvs"] = face_uvs
        meshes.append(spec)

    # Solid orthographic 6-panel door leaf
    lbox(
        width * 0.5,
        height * 0.5,
        0.0,
        width,
        height,
        thickness,
        edge_uv,
        "leaf",
        face_uvs={"nz": leaf_uv, "pz": back_uv or leaf_uv, "ny": None},
    )

    # Real 3D brushed-chrome lever handle & escutcheon lock plate on BOTH sides of door leaf (non-overlapping butt joints!)
    hx_local = width - 0.09
    hy_local = 0.98
    for side, sname in ((-1.0, "F"), (1.0, "B")):
        back_face = "pz" if side < 0 else "nz"
        z_surf = side * (thickness * 0.5 + 0.005)
        lbox(
            hx_local, hy_local, z_surf, 0.044, 0.172, 0.010, handle_uv, f"plate{sname}",
            face_uvs={back_face: None},
        )
        # Stem butts cleanly between plate outer face (t/2+0.010) and lever inner face (t/2+0.042)
        lbox(
            hx_local,
            hy_local + 0.028,
            side * (thickness * 0.5 + 0.026),
            0.020,
            0.020,
            0.032,
            handle_uv,
            f"stem{sname}",
            face_uvs={"pz": None, "nz": None},
        )
        lbox(
            hx_local - 0.054,
            hy_local + 0.028,
            side * (thickness * 0.5 + 0.050),
            0.120,
            0.020,
            0.016,
            handle_uv,
            f"lever{sname}",
        )


def add_3d_wc_door(
    meshes: List[Dict[str, Any]],
    hx: float,
    y0: float,
    hz: float,
    *,
    width: float,
    height: float,
    rot_y: float,
    glass_outer_uv: List[float],
    glass_inner_uv: List[float],
    frame_uv: List[float],
    handle_uv: List[float],
    prefix: str = "wc3_door",
) -> None:
    """
    True 3D white-aluminum framed frosted-glass WC 3 door leaf (protruding 3D stiles/rails +
    inset frosted glass w/ razor-straight VietProDev poster & circular wooden WC plaque +
    real 3D white aluminum lever handles & escutcheon lock plates on BOTH sides!).
    """
    cos_y = math.cos(rot_y)
    sin_y = math.sin(rot_y)
    fw = 0.062  # crisp white aluminum stile/rail width
    ft = 0.046  # aluminum frame depth
    gt = 0.020  # inset frosted glass depth

    def lbox(
        lx: float,
        ly: float,
        lz: float,
        sx: float,
        sy: float,
        sz: float,
        uv: List[float],
        sfx: str,
        face_uvs: Optional[Dict[str, Optional[List[float]]]] = None,
    ) -> None:
        px = hx + lx * cos_y + lz * sin_y
        pz = hz - lx * sin_y + lz * cos_y
        spec: Dict[str, Any] = {
            "kind": "box",
            "id": f"{prefix}_{sfx}",
            "position": [r3(px), r3(y0 + ly), r3(pz)],
            "size": [r3(sx), r3(sy), r3(sz)],
            "rotationY": r3(rot_y),
            "uv": uv,
        }
        if face_uvs is not None:
            spec["faceUvs"] = face_uvs
        meshes.append(spec)

    # 3D perimeter white aluminum stiles & rails
    lbox(fw * 0.5, height * 0.5, 0.0, fw, height, ft, frame_uv, "stile_hinge")
    lbox(width - fw * 0.5, height * 0.5, 0.0, fw, height, ft, frame_uv, "stile_latch")
    lbox(width * 0.5, height - fw * 0.5, 0.0, width - 2 * fw, fw, ft, frame_uv, "rail_top")
    lbox(width * 0.5, fw * 0.5, 0.0, width - 2 * fw, fw, ft, frame_uv, "rail_bot")

    # Inset frosted glass panel (exact inner opening, zero overlap w/ stiles or rails!)
    lbox(
        width * 0.5,
        height * 0.5,
        0.0,
        width - 2 * fw,
        height - 2 * fw,
        gt,
        glass_inner_uv,
        "glass",
        face_uvs={"nz": glass_outer_uv, "pz": glass_inner_uv, "ny": None, "py": None, "nx": None, "px": None},
    )

    # Real 3D white aluminum lever handles & escutcheon lock plates on BOTH sides (clean butt joints!)
    hx_local = width - fw * 0.55
    hy_local = 0.96
    for side, sname in ((-1.0, "F"), (1.0, "B")):
        back_face = "pz" if side < 0 else "nz"
        z_surf = side * (ft * 0.5 + 0.005)
        lbox(
            hx_local, hy_local, z_surf, 0.036, 0.155, 0.010, handle_uv, f"plate{sname}",
            face_uvs={back_face: None},
        )
        # Stem butts cleanly between plate outer face (ft/2+0.010) and lever inner face (ft/2+0.038)
        lbox(
            hx_local,
            hy_local + 0.025,
            side * (ft * 0.5 + 0.024),
            0.018,
            0.018,
            0.028,
            handle_uv,
            f"stem{sname}",
            face_uvs={"pz": None, "nz": None},
        )
        lbox(
            hx_local - 0.048,
            hy_local + 0.025,
            side * (ft * 0.5 + 0.046),
            0.105,
            0.018,
            0.016,
            handle_uv,
            f"lever{sname}",
        )


def add_3d_turquoise_cabinet(
    meshes: List[Dict[str, Any]],
    x0: float,
    y0: float,
    z0: float,
    x1: float,
    y1: float,
    z1: float,
    *,
    side_uv: List[float],
    drawer_uv: List[float],
    handle_uv: List[float],
    prefix: str = "tu_nhua",
) -> None:
    """
    Real 3D 4-drawer turquoise plastic cabinet (matching nvstang3.jpg):
    - Carcass + 4 short corner feet + overhanging top cap
    - 4 separate protruding 3D drawer fronts on -X (front) w/ crisp recessed horizontal gaps & 3D handles!
    """
    foot_h = 0.045
    top_h = 0.035
    body_y0 = y0 + foot_h
    body_y1 = y1 - top_h
    # 4 corner feet
    for i, (fx, fz) in enumerate(
        [(x0 + 0.02, z0 + 0.02), (x1 - 0.07, z0 + 0.02), (x0 + 0.02, z1 - 0.07), (x1 - 0.07, z1 - 0.07)]
    ):
        meshes.append(box_mesh(fx, y0, fz, fx + 0.05, body_y0, fz + 0.05, uv=side_uv, hidden_faces=["py", "ny"], id_name=f"{prefix}_foot{i}"))
    # Main carcass recessed 2cm from front (-X) so the 4 drawer faces physically protrude!
    meshes.append(box_mesh(x0 + 0.022, body_y0, z0, x1, body_y1, z1, uv=side_uv, hidden_faces=["ny"], id_name=f"{prefix}_body"))
    # Molded overhanging top lid
    meshes.append(box_mesh(x0 - 0.005, body_y1, z0 - 0.005, x1 + 0.005, y1, z1 + 0.005, uv=side_uv, id_name=f"{prefix}_top"))

    # 4 distinct protruding 3D drawers on -X front face with horizontal shadow gaps + 3D pull grips
    dh = (body_y1 - body_y0) / 4.0
    gap = 0.014
    zc = (z0 + z1) * 0.5
    for d in range(4):
        dy0 = body_y0 + d * dh + gap * 0.5
        dy1 = body_y0 + (d + 1) * dh - gap * 0.5
        meshes.append(
            box_mesh(
                x0, dy0, z0 + 0.012, x0 + 0.024, dy1, z1 - 0.012,
                uv=side_uv,
                face_uvs={"nx": drawer_uv, "px": None},
                id_name=f"{prefix}_drawer{d}",
            )
        )
        # Protruding 3D horizontal grip lip at top center of each drawer
        meshes.append(
            box_mesh(
                x0 - 0.012, dy1 - 0.062, zc - 0.095, x0 + 0.002, dy1 - 0.038, zc + 0.095,
                uv=handle_uv,
                hidden_faces=["px"],
                id_name=f"{prefix}_pull{d}",
            )
        )


def add_3d_steel_cabinet(
    meshes: List[Dict[str, Any]],
    x0: float,
    y0: float,
    z0: float,
    x1: float,
    y1: float,
    z1: float,
    *,
    side_uv: List[float],
    door_uv: List[float],
    handle_uv: List[float],
    top_uv: Optional[List[float]] = None,
    foot_uv: Optional[List[float]] = None,
    prefix: str = "tu_xam",
) -> None:
    """
    Real 3D matte charcoal-grey steel double-door storage cabinet facing +Z:
    - Carcass + 4 short dark feet + optional oak top cap
    - 2 separate protruding 3D door leaf panels w/ center shadow seam + 2 real 3D chrome vertical bar handles!
    """
    foot_h = 0.05
    body_y0 = y0 + foot_h
    body_y1 = y1 - (0.03 if top_uv else 0.0)
    fuv = foot_uv or side_uv
    for i, (fx, fz) in enumerate(
        [(x0 + 0.02, z0 + 0.02), (x1 - 0.07, z0 + 0.02), (x0 + 0.02, z1 - 0.07), (x1 - 0.07, z1 - 0.07)]
    ):
        meshes.append(box_mesh(fx, y0, fz, fx + 0.05, body_y0, fz + 0.05, uv=fuv, hidden_faces=["py", "ny"], id_name=f"{prefix}_foot{i}"))
    # Main steel carcass (recessed 1.8cm from +Z front for protruding doors)
    meshes.append(box_mesh(x0, body_y0, z0, x1, body_y1, z1 - 0.018, uv=side_uv, hidden_faces=["ny"], id_name=f"{prefix}_body"))
    if top_uv is not None:
        meshes.append(box_mesh(x0 - 0.005, body_y1, z0 - 0.005, x1 + 0.005, y1, z1 + 0.005, uv=top_uv, id_name=f"{prefix}_top"))

    xm = (x0 + x1) * 0.5
    gap = 0.008
    # Left & right protruding 3D steel doors
    meshes.append(
        box_mesh(
            x0 + 0.01, body_y0 + 0.01, z1 - 0.018, xm - gap * 0.5, body_y1 - 0.01, z1,
            uv=side_uv, face_uvs={"pz": door_uv, "nz": None}, id_name=f"{prefix}_doorL",
        )
    )
    meshes.append(
        box_mesh(
            xm + gap * 0.5, body_y0 + 0.01, z1 - 0.018, x1 - 0.01, body_y1 - 0.01, z1,
            uv=side_uv, face_uvs={"pz": door_uv, "nz": None}, id_name=f"{prefix}_doorR",
        )
    )
    # 2 real 3D brushed-chrome vertical bar handles (standoffs butt cleanly at z1+0.012, zero overlap w/ handle bar!)
    hy_mid = body_y0 + (body_y1 - body_y0) * 0.52
    for sfx, hx in (("L", xm - 0.036), ("R", xm + 0.036)):
        meshes.append(box_mesh(hx - 0.008, hy_mid - 0.08, z1 + 0.012, hx + 0.008, hy_mid + 0.08, z1 + 0.026, uv=handle_uv, id_name=f"{prefix}_hdl{sfx}"))
        meshes.append(box_mesh(hx - 0.007, hy_mid + 0.064, z1, hx + 0.007, hy_mid + 0.078, z1 + 0.012, uv=handle_uv, hidden_faces=["nz", "pz"], id_name=f"{prefix}_hdl{sfx}_t"))
        meshes.append(box_mesh(hx - 0.007, hy_mid - 0.078, z1, hx + 0.007, hy_mid - 0.064, z1 + 0.012, uv=handle_uv, hidden_faces=["nz", "pz"], id_name=f"{prefix}_hdl{sfx}_b"))


def add_open_frame_desk(
    meshes: List[Dict[str, Any]],
    x0: float,
    y0: float,
    z0: float,
    x1: float,
    y1: float,
    z1: float,
    *,
    top_uv: List[float],
    leg_uv: List[float],
    top_thick: float = 0.032,
    leg_w: float = 0.038,
    end_bar_axis: str = "z",
    lower_shelf_uv: Optional[List[float]] = None,
    lower_shelf_z_range: Optional[Tuple[float, float]] = None,
    lower_shelf_x_range: Optional[Tuple[float, float]] = None,
    prefix: str = "desk",
) -> None:
    meshes.append(
        box_mesh(x0, y1 - top_thick, z0, x1, y1, z1, uv=top_uv, id_name=f"{prefix}_top")
    )
    ins = 0.025
    lx0, lx1 = x0 + ins, x1 - ins
    lz0, lz1 = z0 + ins, z1 - ins
    leg_top = y1 - top_thick
    leg_bot = y0 + leg_w
    for i, (cx, cz) in enumerate(
        [(lx0, lz0), (lx1 - leg_w, lz0), (lx0, lz1 - leg_w), (lx1 - leg_w, lz1 - leg_w)]
    ):
        meshes.append(
            box_mesh(
                cx, leg_bot, cz, cx + leg_w, leg_top, cz + leg_w,
                uv=leg_uv, hidden_faces=["py", "ny"], id_name=f"{prefix}_leg{i}",
            )
        )
    if end_bar_axis == "z":
        meshes.append(box_mesh(lx0, y0, lz0, lx0 + leg_w, y0 + leg_w, lz1, uv=leg_uv, hidden_faces=["ny"], id_name=f"{prefix}_rail0"))
        meshes.append(box_mesh(lx1 - leg_w, y0, lz0, lx1, y0 + leg_w, lz1, uv=leg_uv, hidden_faces=["ny"], id_name=f"{prefix}_rail1"))
    else:
        meshes.append(box_mesh(lx0, y0, lz0, lx1, y0 + leg_w, lz0 + leg_w, uv=leg_uv, hidden_faces=["ny"], id_name=f"{prefix}_rail0"))
        meshes.append(box_mesh(lx0, y0, lz1 - leg_w, lx1, y0 + leg_w, lz1, uv=leg_uv, hidden_faces=["ny"], id_name=f"{prefix}_rail1"))
    if lower_shelf_uv is not None:
        sx0, sx1 = lower_shelf_x_range if lower_shelf_x_range else (x0 + 0.04, x1 - 0.04)
        sz0, sz1 = lower_shelf_z_range if lower_shelf_z_range else (z0 + 0.04, z1 - 0.04)
        meshes.append(
            box_mesh(sx0, y0 + 0.08, sz0, sx1, y0 + 0.105, sz1, uv=lower_shelf_uv, id_name=f"{prefix}_shelf")
        )


def add_cantilever_chair(
    meshes: List[Dict[str, Any]],
    cx: float,
    y0: float,
    cz: float,
    *,
    facing: str,
    fabric_uv: List[float],
    chrome_uv: List[float],
    width: float = 0.48,
    depth: float = 0.46,
    seat_h: float = 0.45,
    back_h: float = 0.90,
    prefix: str = "chair",
) -> None:
    rot_map = {"+z": 0.0, "-z": math.pi, "+x": math.pi * 0.5, "-x": -math.pi * 0.5}
    ry = rot_map[facing]
    cos_y, sin_y = math.cos(ry), math.sin(ry)

    def local_box(
        lx: float,
        ly: float,
        lz: float,
        sx: float,
        sy: float,
        sz: float,
        uv: List[float],
        suffix: str,
        hidden_faces: Optional[List[str]] = None,
    ) -> None:
        wx = cx + lx * cos_y + lz * sin_y
        wz = cz - lx * sin_y + lz * cos_y
        spec: Dict[str, Any] = {
            "kind": "box",
            "id": f"{prefix}_{suffix}",
            "position": [r3(wx), r3(y0 + ly), r3(wz)],
            "size": [r3(sx), r3(sy), r3(sz)],
            "rotationY": r3(ry),
            "uv": uv,
        }
        if hidden_faces:
            spec["hiddenFaces"] = hidden_faces
        meshes.append(spec)

    seat_thick = 0.055
    seat_bot = seat_h - seat_thick * 0.5
    seat_top = seat_h + seat_thick * 0.5
    base_top = 0.0275
    arm_bot = seat_h + 0.166
    local_box(0.0, seat_h, 0.0, width, seat_thick, depth, fabric_uv, "seat")
    local_box(0.0, (seat_h + back_h) * 0.5, -depth * 0.50 - 0.025, width * 0.94, back_h - seat_h, 0.044, fabric_uv, "back")
    for side, sname in ((-1.0, "L"), (1.0, "R")):
        ox = side * (width * 0.48)
        local_box(ox, 0.015, 0.0, 0.025, 0.025, depth * 0.96, chrome_uv, f"base{sname}", hidden_faces=["ny"])
        post_h = seat_bot - base_top
        local_box(ox, base_top + post_h * 0.5, depth * 0.42, 0.025, post_h, 0.025, chrome_uv, f"post{sname}", hidden_faces=["py", "ny"])
        local_box(ox, seat_h + 0.18, -0.02, 0.04, 0.028, depth * 0.78, fabric_uv, f"arm{sname}")
        armp_h = arm_bot - seat_top
        local_box(ox, seat_top + armp_h * 0.5, depth * 0.34, 0.024, armp_h, 0.024, chrome_uv, f"armp{sname}", hidden_faces=["py", "ny"])
    tie_w = max(0.05, width * 0.96 - 0.025)
    local_box(0.0, 0.015, -depth * 0.46, tie_w, 0.025, 0.025, chrome_uv, "tie", hidden_faces=["px", "nx", "ny"])


def add_laptop(
    meshes: List[Dict[str, Any]],
    cx: float,
    y_table: float,
    cz: float,
    *,
    facing: str,
    screen_uv: List[float],
    kbd_uv: List[float],
    bezel_uv: List[float],
    width: float = 0.36,
    depth: float = 0.24,
    screen_h: float = 0.23,
    prefix: str = "laptop",
) -> None:
    rot_map = {"+z": 0.0, "-z": math.pi, "+x": math.pi * 0.5, "-x": -math.pi * 0.5}
    ry = rot_map[facing]
    cos_y, sin_y = math.cos(ry), math.sin(ry)

    def to_world(lx: float, ly: float, lz: float) -> Tuple[float, float, float]:
        return (cx + lx * cos_y + lz * sin_y, y_table + ly, cz - lx * sin_y + lz * cos_y)

    bx, by, bz = to_world(0.0, 0.01, 0.0)
    meshes.append(
        {
            "kind": "box",
            "id": f"{prefix}_base",
            "position": [r3(bx), r3(by), r3(bz)],
            "size": [r3(width), 0.018, r3(depth)],
            "rotationY": r3(ry),
            "uv": bezel_uv,
            "faceUvs": {"py": kbd_uv, "ny": None},
        }
    )
    # Sit tilted lid cleanly above base top (y >= 0.0195) so side faces never overlap base sides
    lid_y = 0.0195 + (screen_h * 0.5) * math.cos(0.22) + 0.006 * math.sin(0.22)
    sx, sy, sz = to_world(0.0, lid_y, -depth * 0.48 - 0.026)
    meshes.append(
        {
            "kind": "box",
            "id": f"{prefix}_lid",
            "position": [r3(sx), r3(sy), r3(sz)],
            "size": [r3(width), r3(screen_h), 0.012],
            "rotation": [-0.22, r3(ry), 0.0],
            "uv": bezel_uv,
            "faceUvs": {"pz": screen_uv},
        }
    )


def add_desktop_pc(
    meshes: List[Dict[str, Any]],
    cx: float,
    y_table: float,
    cz: float,
    *,
    facing: str,
    screen_uv: List[float],
    kbd_uv: List[float],
    bezel_uv: List[float],
    mon_w: float = 0.54,
    mon_h: float = 0.33,
    prefix: str = "pc",
) -> None:
    rot_map = {"+z": 0.0, "-z": math.pi, "+x": math.pi * 0.5, "-x": -math.pi * 0.5}
    ry = rot_map[facing]
    cos_y, sin_y = math.cos(ry), math.sin(ry)

    def to_world(lx: float, ly: float, lz: float) -> Tuple[float, float, float]:
        return (cx + lx * cos_y + lz * sin_y, y_table + ly, cz - lx * sin_y + lz * cos_y)

    p = to_world(0.0, 0.01, -0.09)
    meshes.append(
        {"kind": "box", "id": f"{prefix}_standbase", "position": [r3(p[0]), r3(p[1]), r3(p[2])], "size": [0.22, 0.018, 0.16], "rotationY": r3(ry), "uv": bezel_uv, "hiddenFaces": ["ny"]}
    )
    p = to_world(0.0, 0.12, -0.12)
    meshes.append(
        {"kind": "box", "id": f"{prefix}_neck", "position": [r3(p[0]), r3(p[1]), r3(p[2])], "size": [0.055, 0.22, 0.035], "rotationY": r3(ry), "uv": bezel_uv}
    )
    p = to_world(0.0, 0.14 + mon_h * 0.5, -0.09)
    meshes.append(
        {"kind": "box", "id": f"{prefix}_screen", "position": [r3(p[0]), r3(p[1]), r3(p[2])], "size": [r3(mon_w), r3(mon_h), 0.028], "rotationY": r3(ry), "uv": bezel_uv, "faceUvs": {"pz": screen_uv}}
    )
    p = to_world(0.0, 0.012, 0.14)
    meshes.append(
        {"kind": "box", "id": f"{prefix}_kbd", "position": [r3(p[0]), r3(p[1]), r3(p[2])], "size": [0.42, 0.02, 0.15], "rotationY": r3(ry), "uv": bezel_uv, "faceUvs": {"py": kbd_uv, "ny": None}}
    )


def add_3d_turned_baluster(
    meshes: List[Dict[str, Any]],
    bx: float,
    y_bot: float,
    bz: float,
    height: float,
    wood_uv: List[float],
    prefix: str,
    *,
    scale_r: float = 1.0,
) -> None:
    """Real 3D turned mahogany stair baluster (square plinth + tapered shaft + urn bulge — matching Floor 2!)."""
    plinth_h = 0.15
    phw = 0.028 * scale_r
    meshes.append(
        box_mesh(
            bx - phw, y_bot, bz - phw, bx + phw, y_bot + plinth_h, bz + phw,
            uv=wood_uv, hidden_faces=["ny"], id_name=f"{prefix}_plinth",
        )
    )
    shaft_h = max(0.20, height - plinth_h)
    meshes.append(
        cyl_mesh(bx, y_bot + plinth_h + shaft_h * 0.5, bz, 0.017 * scale_r, 0.021 * scale_r, shaft_h, uv=wood_uv, segs=8, id_name=f"{prefix}_shaft")
    )
    bulge_y = y_bot + plinth_h + shaft_h * 0.62
    meshes.append(
        cyl_mesh(bx, bulge_y, bz, 0.029 * scale_r, 0.029 * scale_r, 0.11, uv=wood_uv, segs=8, id_name=f"{prefix}_bulge")
    )


def add_3d_newel_post(
    meshes: List[Dict[str, Any]],
    x: float,
    y_base: float,
    z: float,
    wood_uv: List[float],
    prefix: str,
    *,
    scale_r: float = 1.0,
) -> None:
    """Real 3D turned mahogany newel post w/ square pedestal & 3-tier carved round ball finial (matching Floor 2!)."""
    bhw = 0.055 * scale_r
    meshes.append(box_mesh(x - bhw, y_base, z - bhw, x + bhw, y_base + 0.24, z + bhw, uv=wood_uv, hidden_faces=["ny"], id_name=f"{prefix}_base"))
    meshes.append(cyl_mesh(x, y_base + 0.56, z, 0.042 * scale_r, 0.048 * scale_r, 0.64, uv=wood_uv, segs=10, id_name=f"{prefix}_shaft"))
    meshes.append(cyl_mesh(x, y_base + 0.90, z, 0.032 * scale_r, 0.042 * scale_r, 0.06, uv=wood_uv, segs=10, id_name=f"{prefix}_neck"))
    meshes.append(cyl_mesh(x, y_base + 0.955, z, 0.054 * scale_r, 0.034 * scale_r, 0.045, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_b"))
    meshes.append(cyl_mesh(x, y_base + 0.995, z, 0.054 * scale_r, 0.054 * scale_r, 0.038, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_m"))
    meshes.append(cyl_mesh(x, y_base + 1.032, z, 0.022 * scale_r, 0.054 * scale_r, 0.038, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_t"))


# ---------------------------------------------------------------------------
# Clean Hybrid Asset Generator per Room (Real-Photo + Color-Matched Orthographic)
# ---------------------------------------------------------------------------


def build_clean_floor3_assets() -> Dict[str, Dict[str, Any]]:
    """
    Generate all Floor 3 & Stair 3->Rooftop WebP atlases & standalone seamless textures:
    - Real-photo homography for beige marble floor veins, WC orchid floral band, WC wooden plaque
      & VietProDev blue hygiene poster, LaVie 19L label, corridor trellis doormat, snack tin & spray can.
    - Clean orthographic color-matched textures for `#D9DCDA` walls, baseboards, drop ceilings, 6-panel
      mahogany doors, turquoise drawers, charcoal steel cabinets, speckled grey granite, WC wood planks,
      ribbed ceramic wall tiles, IDE/doc screens, RGB keyboards, fan safety grille & skylight polycarbonate.
    """
    dev1 = lh.load_image_bgr(REPO_ROOT / "vietdevpro/tang3/phonghoc3canhcauthang.jpg")
    cor = lh.load_image_bgr(REPO_ROOT / "vietdevpro/tang3/satcauthang2.jpg")
    nhin = lh.load_image_bgr(REPO_ROOT / "vietdevpro/tang3/nhinquanvs3.jpg")
    nvs2 = lh.load_image_bgr(REPO_ROOT / "vietdevpro/tang2/nhavesinh2.jpg")
    nvs2_door = lh.load_image_bgr(REPO_ROOT / "vietdevpro/tang2/nhavesinh2-2.jpg")

    # Realistic Vietnamese matte painted plaster textures (warm pearl alabaster for rooms; cool grey-sage for stairwell & corridor!)
    wall_warm_skirt = synth_wall_plaster_with_baseboard(512, 768, wall_bgr=WALL_WARM_ALABASTER_BGR, seed=11)
    wall_warm_plain = make_realistic_plaster(256, 256, WALL_WARM_ALABASTER_BGR, stipple_amp=2.8, roller_amp=2.2, seed=12)
    wall_cool_skirt = synth_wall_plaster_with_baseboard(512, 768, wall_bgr=WALL_COOL_PLASTER_BGR, seed=14)
    wall_cool_seamless = make_realistic_plaster(512, 512, WALL_COOL_PLASTER_BGR, stipple_amp=3.0, roller_amp=2.4, seed=15)
    wall_cool_plain = make_realistic_plaster(256, 256, WALL_COOL_PLASTER_BGR, stipple_amp=2.8, roller_amp=2.2, seed=16)
    stair_soffit_plaster = make_realistic_plaster(256, 256, STAIR_SOFFIT_BGR, stipple_amp=2.6, roller_amp=2.0, seed=17)
    ceil_plaster_clean = make_realistic_plaster(256, 256, PLASTER_CEIL_BGR, stipple_amp=2.0, roller_amp=1.6, seed=13)
    ceil_grid_bright = synth_ceiling_grid(512, 512)
    floor_beige_tile = make_beige_marble_floor_grid(dev1, size=512, tiles_per_side=2)

    # Shared crisp furniture & hardware swatches
    door_6panel = synth_6panel_mahogany_door(384, 768)
    mahogany_solid = make_woodgrain(192, 384, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=43)
    mahogany_handrail = make_woodgrain(384, 128, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=False, seed=44)
    birch_wood = make_woodgrain(512, 256, BIRCH_DARK_BGR, BIRCH_LIGHT_BGR, vertical=False, seed=45)
    oak_wood = make_woodgrain(512, 320, OAK_DARK_BGR, OAK_LIGHT_BGR, vertical=False, seed=46)
    white_lam = make_smooth_plaster(192, 192, WHITE_LAM_BGR, noise_amp=1.0, seed=47)
    white_alu = make_smooth_plaster(128, 128, WHITE_ALU_BGR, noise_amp=1.0, seed=48)
    silver_metal = make_smooth_plaster(128, 128, CHROME_BGR, noise_amp=1.4, seed=49, grad_y=10.0)
    dark_steel = make_smooth_plaster(128, 128, DARK_STEEL_BGR, noise_amp=1.4, seed=50)
    black_leather = make_smooth_plaster(192, 192, CHAIR_BLACK_BGR, noise_amp=2.4, seed=51)
    grey_locker_door = synth_grey_locker_door(192, 768, seed=61)
    grey_locker_side = make_smooth_plaster(192, 384, GREY_STEEL_BGR, noise_amp=1.8, seed=62, grad_y=4.0)
    turq_drawer = synth_turquoise_drawer_face(384, 160, seed=53)
    turq_side = make_smooth_plaster(192, 384, TURQ_BASE_BGR, noise_amp=1.8, seed=54, grad_y=4.0)
    turq_handle = make_smooth_plaster(96, 48, (112, 108, 12), noise_amp=1.2, seed=55)
    daylight_glass = synth_daylight_window_backing(512, 512)
    switch_bevel = make_smooth_plaster(64, 64, SWITCH_BEVEL_BGR, noise_amp=0.8, seed=56)

    # Razor-sharp orthographic screens & RGB keyboard (ZERO skewed trapezoid photo crops!)
    code_screen = synth_code_ide_screen(384, 256)
    white_screen = synth_white_doc_screen(320, 224)
    rgb_kbd = synth_rgb_keyboard(256, 128)

    # Clean real-photo graphic crops (zero cross-bleeding edges!)
    lavie_wrap = synth_lavie_jug_texture(cor, 512, 384)
    corridor_mat = lh.rectify_quad(cor, [[1134, 1722], [1340, 1708], [1464, 1870], [1229, 1890]], 384, 256)
    granite_clean = make_speckled_granite(512, 512, (96, 98, 92), seed=501)
    granite_riser_clean = make_speckled_granite(256, 128, (86, 88, 84), seed=502)
    granite_tread_clean = make_speckled_granite(256, 128, (108, 110, 104), seed=503)
    brown_mat_clean = make_brown_doormat(384, 192, seed=113)
    # Clean non-bleeding desk prop labels from nhinquanvs3.jpg
    snack_tin = lh.rectify_quad(nhin, [[1274, 1262], [1378, 1262], [1370, 1510], [1276, 1510]], 160, 256)
    spray_can = lh.rectify_quad(nhin, [[1186, 1308], [1252, 1308], [1248, 1666], [1184, 1666]], 96, 256)

    # Crisp straight WC 3 frosted glass w/ circular wooden WC plaque & legible VietProDev rules poster!
    wc3_glass_outer = make_wc3_frosted_glass_outer(nvs2_door, 384, 768)
    wc3_glass_inner = make_smooth_plaster(192, 384, FROSTED_WC3_BGR, noise_amp=1.8, seed=96, grad_y=6.0)

    assets: Dict[str, Dict[str, Any]] = {}

    def _emit_room(
        room_id: str,
        out_dir: Path,
        url_prefix: str,
        atlas_items: Dict[str, np.ndarray],
        standalone_items: Dict[str, np.ndarray],
        cutout_items: Optional[Dict[str, np.ndarray]] = None,
    ) -> Dict[str, Any]:
        out_dir.mkdir(parents=True, exist_ok=True)
        cutout_items = cutout_items or {}
        keep_names = (
            {"atlas.webp"}
            | {f"{k}.webp" for k in standalone_items}
            | {f"{k}.webp" for k in cutout_items}
        )
        for old in out_dir.glob("*.webp"):
            if old.name not in keep_names:
                old.unlink()

        packer = lh.AtlasPacker(max_size=2048, padding=4, quality=86)
        for pid, pimg in atlas_items.items():
            packer.add_patch(pid, pimg)
        atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")

        tex_urls: Dict[str, str] = {}
        for tid, timg in standalone_items.items():
            lh.save_webp(timg, out_dir / f"{tid}.webp", quality=86)
            tex_urls[tid] = f"{url_prefix}/{tid}.webp"

        cut_urls: Dict[str, str] = {}
        for cid, cimg in cutout_items.items():
            lh.save_webp(cimg, out_dir / f"{cid}.webp", quality=88)
            cut_urls[cid] = f"{url_prefix}/{cid}.webp"

        budget = lh.assert_room_budget(out_dir)
        print(
            f"[OK] {room_id:<26} | atlas={atlas_meta['width']}x{atlas_meta['height']} "
            f"| files={budget['fileCount']} | total={budget['totalBytes']/1024:.1f} KB ({budget['totalMB']:.3f} MB)"
        )
        return {
            "atlasUrl": f"{url_prefix}/atlas.webp",
            "atlasMeta": atlas_meta,
            "uvs": atlas_meta["uvs"],
            "textures": tex_urls,
            "cutouts": cut_urls,
            "budget": budget,
        }

    # 1. sanh-sau-kho-mo-t3 (warm pearl alabaster `#DCD9D1` matte plaster + subtle vertical bounce & baseboard!)
    assets["sanh-sau-kho-mo-t3"] = _emit_room(
        "sanh-sau-kho-mo-t3",
        PUBLIC_TOUR / "tang3" / "sanh-sau-kho-mo-t3",
        "/tour/tang3/sanh-sau-kho-mo-t3",
        {
            "daylight_glass": daylight_glass,
            "white_alu": white_alu,
            "silver_metal": silver_metal,
            "wall_grey_clean": wall_warm_plain,
            "switch_white": white_lam,
            "switch_bevel": switch_bevel,
            "dark_steel": dark_steel,
            "desk_wood_oak": oak_wood,
            "kho_grey_door": grey_locker_door,
            "kho_grey_side": grey_locker_side,
            "kho_turq_drawer": turq_drawer,
            "kho_turq_side": turq_side,
            "kho_turq_handle": turq_handle,
            "granite_threshold": cv2.resize(granite_clean, (256, 96), interpolation=cv2.INTER_AREA),
            "brown_doormat": brown_mat_clean,
            "stool_brown": make_smooth_plaster(128, 128, (64, 60, 92), noise_amp=2.2, seed=72),
            "snack_tin_red": snack_tin,
            "spray_can_teal": spray_can,
            "broom_yellow": make_smooth_plaster(64, 128, (35, 185, 205), noise_amp=1.8, seed=73),
            "broom_straw": make_woodgrain(128, 128, (48, 74, 106), (72, 104, 138), vertical=True, seed=74),
        },
        {
            "floor_beige": floor_beige_tile,
            "wall_plaster_skirt": wall_warm_skirt,
            "ceiling_white": ceil_plaster_clean,
        },
    )

    # 2. nha-ve-sinh-t3 (unified 3-band ceramic tile wall + wood-plank floor + crisp straight WC 3 door & 3D fixtures!)
    wc3_wall_3band = make_wc3_wall_3band(nvs2)
    wc3_floor_wood = make_wc_woodstrip_floor(512, 512, strips=12, seed=303)
    assets["nha-ve-sinh-t3"] = _emit_room(
        "nha-ve-sinh-t3",
        PUBLIC_TOUR / "tang3" / "nha-ve-sinh-t3",
        "/tour/tang3/nha-ve-sinh-t3",
        {
            "wc3_glass_outer": wc3_glass_outer,
            "wc3_glass_inner": wc3_glass_inner,
            "wc3_door_frame_white": white_alu,
            "wc3_ceramic_white": make_smooth_plaster(128, 128, PORCELAIN_WHITE_BGR, noise_amp=1.0, seed=82),
            "wc3_ceramic_shadow": make_smooth_plaster(64, 64, PORCELAIN_SHADOW_BGR, noise_amp=1.0, seed=83),
            "wc3_toilet_lid_open": make_toilet_lid_front(256, 320),
            "wc3_mirror_frame": make_smooth_plaster(64, 64, (132, 130, 126), noise_amp=1.4, seed=108, grad_y=12.0),
            "wc3_chrome_metal": silver_metal,
            "wc3_bath_mat": make_wc_shaggy_mat(256, 192, seed=109),
            "wc3_ceiling_light": make_smooth_plaster(256, 64, (250, 250, 248), noise_amp=0.6, seed=84),
        },
        {
            "wc3_floor_wood": wc3_floor_wood,
            "wc3_wall_3band": wc3_wall_3band,
            "wc3_ceiling_plaster": ceil_plaster_clean,
        },
    )

    # 3. hanh-lang-cau-thang-t3 (cool architectural plaster grey-sage `#C9D0CE` + 3D Panasonic switches + 3D LaVie + 3D 6-panel door)
    assets["hanh-lang-cau-thang-t3"] = _emit_room(
        "hanh-lang-cau-thang-t3",
        PUBLIC_TOUR / "tang3" / "hanh-lang-cau-thang-t3",
        "/tour/tang3/hanh-lang-cau-thang-t3",
        {
            "door_6panel_leaf": door_6panel,
            "doorframe_wood_dark": mahogany_solid,
            "silver_metal": silver_metal,
            "wall_neutral_plain": wall_cool_plain,
            "landing_ceiling_clean": ceil_plaster_clean,
            "corridor_column_white": make_realistic_plaster(128, 256, (215, 219, 214), stipple_amp=2.2, roller_amp=1.6, seed=85),
            "white_alu": white_alu,
            "switch_white": white_lam,
            "switch_bevel": switch_bevel,
            "dark_steel": dark_steel,
            "corridor_light_tube": make_smooth_plaster(128, 64, (250, 250, 248), noise_amp=0.6, seed=86),
            "lavie_disp_side": white_lam,
            "lavie_disp_front": synth_lavie_dispenser_front(256, 512),
            "lavie_disp_top": white_lam,
            "lavie_tap_red": make_smooth_plaster(64, 64, (44, 52, 208), noise_amp=1.2, seed=87),
            "lavie_tap_blue": make_smooth_plaster(64, 64, (206, 128, 36), noise_amp=1.2, seed=88),
            "lavie_jug_wrap": lavie_wrap,
            "lavie_jug_top_blue": make_smooth_plaster(128, 128, (186, 146, 86), noise_amp=2.0, seed=89),
            "lavie_cup_blue": make_smooth_plaster(96, 96, (200, 178, 126), noise_amp=1.4, seed=90),
            "blue_bottle_body": make_smooth_plaster(192, 192, (164, 122, 68), noise_amp=3.0, seed=91, grad_y=12.0),
            "corridor_mat": corridor_mat,
        },
        {
            "floor_beige_corridor": floor_beige_tile,
            "wall_corridor_cool": wall_cool_skirt,
            "corridor_ceiling_grid": ceil_grid_bright,
        },
    )

    # 4. phong-hoc-dev-3 (warm pearl alabaster `#DCD9D1` matte plaster + ZERO skewed door/screens/keyboards + 3D wall fan!)
    assets["phong-hoc-dev-3"] = _emit_room(
        "phong-hoc-dev-3",
        PUBLIC_TOUR / "tang3" / "phong-hoc-dev-3",
        "/tour/tang3/phong-hoc-dev-3",
        {
            "door_6panel_leaf": door_6panel,
            "doorframe_wood_dark": mahogany_solid,
            "silver_metal": silver_metal,
            "white_desk_top": white_lam,
            "white_steel_bar": white_alu,
            "tv_screen_dark": dark_steel,
            "birch_desk_top": birch_wood,
            "oak_organizer": oak_wood,
            "black_steel_leg": dark_steel,
            "laptop_code_screen": code_screen,
            "laptop_white_screen": white_screen,
            "laptop_rgb_kbd": rgb_kbd,
            "chair_black_leather": black_leather,
            "chair_chrome_frame": silver_metal,
            "ceiling_tray_white": make_realistic_plaster(192, 192, (216, 222, 224), stipple_amp=2.0, roller_amp=1.5, seed=92),
            "led_downlight": make_led_panel(128, 128, (216, 222, 224)),
            "mousepad_blue": make_smooth_plaster(128, 128, (112, 74, 48), noise_amp=1.8, seed=93),
            "mat_blue_foam": make_smooth_plaster(192, 192, (206, 174, 128), noise_amp=2.2, seed=94),
            "pillow_charcoal": make_smooth_plaster(128, 128, (82, 78, 76), noise_amp=2.6, seed=95),
            "fan_white": make_smooth_plaster(128, 128, (228, 230, 228), noise_amp=1.4, seed=96),
            "switch_white": white_lam,
            "switch_bevel": switch_bevel,
            "magazine_blue": make_smooth_plaster(128, 96, (178, 118, 58), noise_amp=2.6, seed=97),
            "router_led_green": make_smooth_plaster(64, 32, (98, 206, 94), noise_amp=1.0, seed=98),
        },
        {
            "floor_beige_dev3": floor_beige_tile,
            "wall_grey_dev3": wall_warm_skirt,
            "ceiling_plaster_dev3": ceil_plaster_clean,
        },
        {
            "dev3_wall_fan": make_fan_grille_cutout(256),
        },
    )

    # 5. phong-lam-viec-truoc-t3 (status: partial — warm pearl alabaster `#DCD9D1` matte plaster + blueprint 3D furniture)
    assets["phong-lam-viec-truoc-t3"] = _emit_room(
        "phong-lam-viec-truoc-t3",
        PUBLIC_TOUR / "tang3" / "phong-lam-viec-truoc-t3",
        "/tour/tang3/phong-lam-viec-truoc-t3",
        {
            "door_6panel_leaf": door_6panel,
            "cabinet_grey_door": grey_locker_door,
            "cabinet_grey_side": grey_locker_side,
            "desk_birch_top": birch_wood,
            "desk_wood_oak": oak_wood,
            "black_steel": dark_steel,
            "pc_screen_code": code_screen,
            "pc_screen_doc": white_screen,
            "pc_bezel_dark": dark_steel,
            "pc_keyboard": rgb_kbd,
            "chair_black": black_leather,
            "chair_chrome": silver_metal,
            "white_alu": white_alu,
            "daylight_glass": daylight_glass,
            "switch_white": white_lam,
            "switch_bevel": switch_bevel,
        },
        {
            "floor_beige": floor_beige_tile,
            "wall_grey": wall_warm_skirt,
            "ceiling_white": ceil_grid_bright,
        },
    )

    # 6. cauthang-3-st (seamless speckled grey granite + realistic cool grey-sage `#C9D0CE` matte plaster + `#C1C7C4` soffit + 3D mahogany stairs!)
    assets["cauthang-3-st"] = _emit_room(
        "cauthang-3-st",
        PUBLIC_TOUR / "cauthang" / "tang3-st",
        "/tour/cauthang/tang3-st",
        {
            "skylight_polycarb": synth_polycarbonate_skylight(512, 512),
            "skylight_mullion": make_smooth_plaster(128, 128, (98, 108, 104), noise_amp=1.6, seed=99),
            "stair_soffit": stair_soffit_plaster,
            "stair_granite_riser": granite_riser_clean,
            "stair_granite_tread": granite_tread_clean,
            "mahogany_wood": mahogany_solid,
            "mahogany_handrail": mahogany_handrail,
            "sconce_glass": make_smooth_plaster(128, 128, (238, 242, 232), noise_amp=1.4, seed=100),
            "sconce_metal": silver_metal,
            "switch_white": white_lam,
            "switch_bevel": switch_bevel,
            "dark_steel": dark_steel,
        },
        {
            "granite_landing": granite_clean,
            "stair_wall_cool": wall_cool_seamless,
        },
    )

    return assets


# ---------------------------------------------------------------------------
# Room Builders (All 5 Floor 3 Rooms + 2 Floor 3 Staircases)
# ---------------------------------------------------------------------------


def build_sanh_sau_kho_mo(bp_room: Dict[str, Any], assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    tex = assets["textures"]
    y0 = 6.8
    y_ceil = 10.0

    meshes: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # 1. Floor (crisp 60x60cm beige marble tiles + clean speckled granite WC threshold & clean brown doormat, >=9mm above floor!)
    meshes.append(floor_quad(0.0, 0.0, 1.85, 2.2, y0, texture=tex["floor_beige"], tile_size=[1.2, 1.2], id_name="floor_sanh_back"))
    meshes.append(floor_quad(0.0, 2.2, 5.0, 4.3, y0, texture=tex["floor_beige"], tile_size=[1.2, 1.2], id_name="floor_kho_mo"))
    meshes.append(floor_quad(1.73, 1.18, 1.85, 2.00, y0 + 0.009, uv=uvs["granite_threshold"], id_name="wc3_granite_threshold_out"))
    meshes.append(floor_quad(1.28, 1.24, 1.70, 1.94, y0 + 0.010, uv=uvs["brown_doormat"], id_name="wc3_brown_doormat"))

    # 2. Ceiling (flush Y=10.00 spotless off-white plaster)
    meshes.append(ceiling_quad(0.0, 0.0, 1.85, 2.2, y_ceil, texture=tex["ceiling_white"], tile_size=[1.2, 1.2], id_name="ceil_sanh_back"))
    meshes.append(ceiling_quad(0.0, 2.2, 5.0, 4.3, y_ceil, texture=tex["ceiling_white"], tile_size=[1.2, 1.2], id_name="ceil_kho_mo"))

    # 3. Walls (unified smooth warm alabaster plaster + crisp beige marble baseboard)
    meshes.append(
        wall_mesh(
            0.0, 0.0, 1.85, 0.0, y0, y_ceil,
            texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right",
            openings=[{"startDist": 0.22, "endDist": 1.62, "bottomOffset": 0.95, "topOffset": 2.75}],
            id_name="wall_back_z0",
        )
    )
    # 3D Back Barred Double Casement Window (cleanly butted frame pieces — zero corner coplanar overlap!)
    meshes.append(vquad(0.18, -0.075, 1.66, -0.075, 7.71, 9.59, uv=uvs["daylight_glass"], id_name="window_back_glass"))
    meshes.append(floor_quad(0.20, -0.08, 1.64, 0.01, 7.75, uv=uvs["wall_grey_clean"], id_name="win_sill"))
    meshes.append(ceiling_quad(0.20, -0.08, 1.64, 0.01, 9.55, uv=uvs["wall_grey_clean"], id_name="win_head"))
    meshes.append(vquad(0.22, 0.01, 0.22, -0.08, 7.75, 9.55, uv=uvs["wall_grey_clean"], id_name="win_jamb_l"))
    meshes.append(vquad(1.62, -0.08, 1.62, 0.01, 7.75, 9.55, uv=uvs["wall_grey_clean"], id_name="win_jamb_r"))
    meshes.append(box_mesh(0.22, 7.75, -0.06, 1.62, 7.80, -0.01, uv=uvs["white_alu"], hidden_faces=["ny"], id_name="win_frame_bot"))
    meshes.append(box_mesh(0.22, 9.50, -0.06, 1.62, 9.55, -0.01, uv=uvs["white_alu"], hidden_faces=["py"], id_name="win_frame_top"))
    meshes.append(box_mesh(0.22, 7.80, -0.06, 0.27, 9.50, -0.01, uv=uvs["white_alu"], hidden_faces=["nx", "py", "ny"], id_name="win_frame_l"))
    meshes.append(box_mesh(1.57, 7.80, -0.06, 1.62, 9.50, -0.01, uv=uvs["white_alu"], hidden_faces=["px", "py", "ny"], id_name="win_frame_r"))
    meshes.append(box_mesh(0.90, 7.80, -0.056, 0.94, 9.14, -0.014, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name="win_mullion_v_lo"))
    meshes.append(box_mesh(0.90, 9.19, -0.056, 0.94, 9.50, -0.014, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name="win_mullion_v_hi"))
    meshes.append(box_mesh(0.27, 9.14, -0.056, 1.57, 9.19, -0.014, uv=uvs["white_alu"], hidden_faces=["nx", "px"], id_name="win_transom_h"))
    # Inner casement sash stiles matching nhinquanvs3.jpg
    meshes.append(box_mesh(0.28, 7.81, -0.052, 0.32, 9.13, -0.032, uv=uvs["white_alu"], id_name="win_sash_l1"))
    meshes.append(box_mesh(0.85, 7.81, -0.052, 0.89, 9.13, -0.032, uv=uvs["white_alu"], id_name="win_sash_l2"))
    meshes.append(box_mesh(0.95, 7.81, -0.052, 0.99, 9.13, -0.032, uv=uvs["white_alu"], id_name="win_sash_r1"))
    meshes.append(box_mesh(1.52, 7.81, -0.052, 1.56, 9.13, -0.032, uv=uvs["white_alu"], id_name="win_sash_r2"))
    # 9 real 3D horizontal silver-white security bars across the back window
    for bi in range(9):
        by = 7.90 + bi * 0.175
        meshes.append(
            box_mesh(0.27, by, -0.018, 1.57, by + 0.018, -0.002, uv=uvs["silver_metal"], id_name=f"win_bar_{bi}")
        )

    meshes.append(wall_mesh(0.0, 4.3, 0.0, 0.0, y0, y_ceil, texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right", id_name="wall_west_x0"))
    meshes.append(wall_mesh(5.0, 2.2, 5.0, 4.3, y0, y_ceil, texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right", id_name="wall_east_kho"))
    meshes.append(wall_mesh(5.0, 4.3, 1.25, 4.3, y0, y_ceil, texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right", id_name="wall_stair_div_north"))
    meshes.append(box_mesh(1.25, y0, 4.22, 1.38, y_ceil, 4.342, uv=uvs["wall_grey_clean"], hidden_faces=["py", "ny"], id_name="pillar_stair_neutral"))

    # Outer faces of WC 3 enclosure + REAL 3D PROTRUDING PANASONIC LIGHT SWITCH + OUTLET on center pillar!
    meshes.append(
        wall_mesh(
            1.85, 0.0, 1.85, 2.2, y0, y_ceil,
            texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right",
            openings=[{"startDist": 1.18, "endDist": 2.0, "bottomOffset": 0.0, "topOffset": 2.05}],
            id_name="wall_wc3_outer_west",
        )
    )
    meshes.append(wall_mesh(1.85, 2.2, 5.0, 2.2, y0, y_ceil, texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], facing="right", id_name="wall_wc3_outer_south"))
    # Dividing wall end pillar facing -X into Sảnh sau (`X=1.835, Z=2.00..2.28`) w/ crisp baseboard & real 3D Panasonic switch!
    meshes.append(box_mesh(1.835, y0, 2.00, 1.92, y_ceil, 2.28, texture=tex["wall_plaster_skirt"], tile_size=[1.4, 3.2], hidden_faces=["py", "ny", "px"], id_name="wc3_switch_pillar_box"))
    add_wall_switch_3d(
        meshes, 1.835, 8.15, 2.14, facing="-x",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["dark_steel"],
        with_outlet=True, prefix="wc3_panasonic_sw",
    )

    # 4. Furniture & True-3D Props
    # (a) Light golden-oak desk (`ban-go-sang-t3`, cleanly butted legs — zero overlap w/ west panel!)
    meshes.append(box_mesh(1.22, 7.51, 2.40, 1.97, 7.55, 3.82, uv=uvs["desk_wood_oak"], id_name="ban_go_sang_top"))
    meshes.append(box_mesh(1.23, y0, 2.42, 1.27, 7.51, 3.80, uv=uvs["desk_wood_oak"], hidden_faces=["py", "ny"], id_name="ban_go_sang_west_panel"))
    meshes.append(box_mesh(1.27, y0, 2.42, 1.95, 7.51, 2.46, uv=uvs["desk_wood_oak"], hidden_faces=["py", "ny", "nx"], id_name="ban_go_sang_north_leg"))
    meshes.append(box_mesh(1.27, y0, 3.76, 1.95, 7.51, 3.80, uv=uvs["desk_wood_oak"], hidden_faces=["py", "ny", "nx"], id_name="ban_go_sang_south_leg"))
    meshes.append(cyl_mesh(1.56, 7.66, 2.95, 0.055, 0.055, 0.22, uv=uvs["snack_tin_red"], id_name="prop_snack_tin"))
    meshes.append(cyl_mesh(1.42, 7.65, 3.12, 0.030, 0.030, 0.20, uv=uvs["spray_can_teal"], id_name="prop_spray_can"))

    # (b) Low round dark-plum stool in corner
    meshes.append(cyl_mesh(1.56, y0 + 0.13, 0.36, 0.16, 0.14, 0.26, uv=uvs["stool_brown"], id_name="prop_round_stool"))

    # (c) REAL 3D Grey Double-Door Metal Storage Cabinet (`tu-xam-t3`) w/ 3D doors, vertical handles & feet!
    add_3d_steel_cabinet(
        meshes, 2.48, y0, 2.24, 3.32, 8.65, 2.80,
        side_uv=uvs["kho_grey_side"], door_uv=uvs["kho_grey_door"],
        handle_uv=uvs["silver_metal"], foot_uv=uvs["dark_steel"],
        prefix="tu_xam_t3",
    )

    # (d) REAL 3D Turquoise 4-Drawer Slatted Plastic Cabinet (`tu-nhua-xanh-t3`) w/ 4 protruding 3D drawers & pulls!
    add_3d_turquoise_cabinet(
        meshes, 4.26, y0, 2.78, 4.96, 8.15, 3.56,
        side_uv=uvs["kho_turq_side"], drawer_uv=uvs["kho_turq_drawer"],
        handle_uv=uvs["kho_turq_handle"],
        prefix="tu_nhua_xanh_t3",
    )

    # (e) REAL 3D Yellow-handle straw broom leaning in back-left corner
    meshes.append(
        cyl_mesh(0.20, y0 + 0.60, 0.12, 0.016, 0.018, 0.96, uv=uvs["broom_yellow"], rotation=[0.08, 0.0, 0.14], segs=8, id_name="choi_vang_handle")
    )
    meshes.append(
        cyl_mesh(0.27, y0 + 0.13, 0.15, 0.04, 0.16, 0.26, uv=uvs["broom_straw"], rotation=[0.05, 0.0, 0.12], segs=10, id_name="choi_vang_brush")
    )

    colliders.extend(
        [
            aabb(-0.15, -0.15, 5.15, 0.02, id_name="col_sanh_back"),
            aabb(-0.15, 0.0, 0.02, 4.30, id_name="col_sanh_west"),
            aabb(4.98, 2.20, 5.15, 4.30, id_name="col_kho_east"),
            aabb(1.25, 4.22, 5.05, 4.36, id_name="col_stair_div_north"),
            aabb(1.80, 0.0, 1.92, 1.18, id_name="col_wc3_w_north"),
            aabb(1.80, 2.00, 1.92, 2.26, id_name="col_wc3_w_south"),
            aabb(1.85, 2.14, 5.00, 2.26, id_name="col_wc3_south"),
            aabb(1.22, 2.40, 1.97, 3.82, y0=y0, y1=7.65, id_name="col_ban_go_sang"),
            aabb(2.48, 2.24, 3.32, 2.80, y0=y0, y1=8.70, id_name="col_tu_xam"),
            aabb(4.26, 2.78, 4.96, 3.56, y0=y0, y1=8.20, id_name="col_tu_nhua"),
        ]
    )

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", []),
        "spawn": bp_room["spawn"],
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": [],
        "colliders": colliders,
    }


def build_nha_ve_sinh_t3(bp_room: Dict[str, Any], assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    tex = assets["textures"]
    y0 = 6.8
    y_ceil = 9.6

    meshes: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # 1. Clean wood-plank ceramic floor + shaggy teal bath mat (9mm above floor) + off-white ceiling + LED batten
    meshes.append(floor_quad(1.85, 0.0, 5.0, 2.2, y0, texture=tex["wc3_floor_wood"], tile_size=[1.2, 1.2], id_name="wc3_floor"))
    meshes.append(floor_quad(1.96, 0.92, 2.40, 1.34, y0 + 0.009, uv=uvs["wc3_bath_mat"], id_name="wc3_bath_mat"))
    meshes.append(ceiling_quad(1.85, 0.0, 5.0, 2.2, y_ceil, texture=tex["wc3_ceiling_plaster"], tile_size=[1.2, 1.2], id_name="wc3_ceiling"))
    meshes.append(box_mesh(3.70, y_ceil - 0.05, 0.98, 4.70, y_ceil, 1.08, uv=uvs["wc3_ceiling_light"], hidden_faces=["py"], id_name="wc3_led_strip"))

    # 2. Unified straight 3-band ceramic tile walls (upper cream-beige + real straight orchid band + lower cocoa-brown!)
    wall_tex = tex["wc3_wall_3band"]
    wall_tile = [1.5, 2.8]
    meshes.append(wall_mesh(1.85, 0.0, 5.0, 0.0, y0, y_ceil, texture=wall_tex, tile_size=wall_tile, facing="right", id_name="wc_north"))
    meshes.append(wall_mesh(5.0, 0.0, 5.0, 2.2, y0, y_ceil, texture=wall_tex, tile_size=wall_tile, facing="right", id_name="wc_east"))
    meshes.append(wall_mesh(5.0, 2.2, 1.85, 2.2, y0, y_ceil, texture=wall_tex, tile_size=wall_tile, facing="right", id_name="wc_south"))
    meshes.append(
        wall_mesh(
            1.85, 2.2, 1.85, 0.0, y0, y_ceil,
            texture=wall_tex, tile_size=wall_tile, facing="right",
            openings=[{"startDist": 0.20, "endDist": 1.02, "bottomOffset": 0.0, "topOffset": 2.05}],
            id_name="wc_west",
        )
    )
    meshes.append(box_mesh(3.72, y0, 0.0, 4.14, y_ceil, 0.40, texture=wall_tex, tile_size=wall_tile, hidden_faces=["py", "ny", "nz"], id_name="hkt_wc3"))

    # 3. True 3D White-Aluminum Frosted-Glass WC 3 Door + Crisp Straight VietProDev Poster & Circular Wooden Plaque + 3D Lever Handles!
    add_3d_wc_door(
        meshes, 1.86, y0 + 0.01, 2.00,
        width=0.78, height=2.03, rot_y=0.42,
        glass_outer_uv=uvs["wc3_glass_outer"], glass_inner_uv=uvs["wc3_glass_inner"],
        frame_uv=uvs["wc3_door_frame_white"], handle_uv=uvs["wc3_door_frame_white"],
        prefix="wc3_door_open",
    )
    meshes.append(box_mesh(1.82, y0, 1.15, 1.90, y0 + 2.02, 1.20, uv=uvs["wc3_door_frame_white"], hidden_faces=["py", "ny"], id_name="wc3_jamb_n"))
    meshes.append(box_mesh(1.82, y0, 1.98, 1.90, y0 + 2.02, 2.03, uv=uvs["wc3_door_frame_white"], hidden_faces=["py", "ny"], id_name="wc3_jamb_s"))
    meshes.append(box_mesh(1.82, y0 + 2.02, 1.15, 1.90, y0 + 2.08, 2.03, uv=uvs["wc3_door_frame_white"], id_name="wc3_lintel"))

    # 4. Rich True-3D Sanitary Fixtures along North & East Walls (matching Floor 2 WC 2 craftsmanship!)
    # (a) Sculpted 3D White Porcelain Lavabo Basin + Rim + Bowl Well (8mm lift) + Underbowl + Chrome P-Trap + Chrome Faucet + Mirror
    meshes.append(box_mesh(2.12, 7.46, 0.04, 2.64, 7.58, 0.48, uv=uvs["wc3_ceramic_white"], hidden_faces=["nz"], id_name="lavabo_basin"))
    meshes.append(box_mesh(2.12, 7.58, 0.04, 2.64, 7.62, 0.14, uv=uvs["wc3_ceramic_white"], hidden_faces=["nz", "ny"], id_name="lavabo_rim_b"))
    meshes.append(box_mesh(2.12, 7.58, 0.42, 2.64, 7.62, 0.48, uv=uvs["wc3_ceramic_white"], hidden_faces=["ny"], id_name="lavabo_rim_f"))
    meshes.append(box_mesh(2.12, 7.58, 0.14, 2.18, 7.62, 0.42, uv=uvs["wc3_ceramic_white"], hidden_faces=["ny"], id_name="lavabo_rim_l"))
    meshes.append(box_mesh(2.58, 7.58, 0.14, 2.64, 7.62, 0.42, uv=uvs["wc3_ceramic_white"], hidden_faces=["ny"], id_name="lavabo_rim_r"))
    meshes.append(floor_quad(2.18, 0.14, 2.58, 0.42, 7.589, uv=uvs["wc3_ceramic_shadow"], id_name="lavabo_well"))
    meshes.append(cyl_mesh(2.38, 7.36, 0.24, 0.13, 0.075, 0.22, uv=uvs["wc3_ceramic_white"], id_name="lavabo_underbowl"))
    meshes.append(cyl_mesh(2.38, 7.11, 0.18, 0.026, 0.026, 0.40, uv=uvs["wc3_chrome_metal"], id_name="lavabo_trap_v"))
    meshes.append(box_mesh(2.355, 7.12, 0.02, 2.405, 7.16, 0.19, uv=uvs["wc3_chrome_metal"], id_name="lavabo_trap_wall"))
    meshes.append(cyl_mesh(2.38, 7.69, 0.10, 0.016, 0.020, 0.14, uv=uvs["wc3_chrome_metal"], segs=10, id_name="lavabo_faucet_stem"))
    meshes.append(box_mesh(2.365, 7.72, 0.10, 2.395, 7.745, 0.21, uv=uvs["wc3_chrome_metal"], id_name="lavabo_faucet_spout"))
    # Clean 3D thin perimeter frame around real-time lavabo mirror (clean butt joints, zero coplanar z-fighting!)
    # Outer frame: X=[2.12..2.64] (0.52m, matching lavabo), Y=[7.90..8.68] (0.78m), bar width=22mm, depth=26mm proud of Z=0
    # Inner opening: X=[2.142..2.618] (0.476m), Y=[7.922..8.658] (0.736m); Reflector sits at Z=0.015 (tucked 2mm behind inner lip)
    meshes.append(box_mesh(2.12, 7.90, 0.0, 2.64, 7.922, 0.026, uv=uvs["wc3_mirror_frame"], hidden_faces=["nz"], id_name="wc3_mirror_frame_bot"))
    meshes.append(box_mesh(2.12, 8.658, 0.0, 2.64, 8.68, 0.026, uv=uvs["wc3_mirror_frame"], hidden_faces=["nz"], id_name="wc3_mirror_frame_top"))
    meshes.append(box_mesh(2.12, 7.922, 0.0, 2.142, 8.658, 0.026, uv=uvs["wc3_mirror_frame"], hidden_faces=["nz", "py", "ny"], id_name="wc3_mirror_frame_l"))
    meshes.append(box_mesh(2.618, 7.922, 0.0, 2.64, 8.658, 0.026, uv=uvs["wc3_mirror_frame"], hidden_faces=["nz", "py", "ny"], id_name="wc3_mirror_frame_r"))
    mirrors: List[Dict[str, Any]] = [
        {
            "id": "wc3-lavabo-mirror",
            "position": [2.38, 8.29, 0.015],
            "width": 0.48,
            "height": 0.74,
            "rotationY": 0,
            "shape": "rect",
            "tint": "#dce4e7",
            "textureSize": 512,
        }
    ]

    # (b) 3D Chrome Hand Bidet Sprayer + Hose + Wall Valve between lavabo & toilet
    meshes.append(box_mesh(2.83, 7.42, 0.01, 2.88, 7.49, 0.06, uv=uvs["wc3_chrome_metal"], id_name="toilet_bidet_brk"))
    meshes.append(cyl_mesh(2.855, 7.51, 0.072, 0.014, 0.010, 0.13, uv=uvs["wc3_chrome_metal"], segs=8, id_name="toilet_bidet_head"))
    meshes.append(cyl_mesh(2.86, 7.16, 0.055, 0.008, 0.008, 0.54, uv=uvs["wc3_chrome_metal"], segs=8, id_name="toilet_bidet_hose"))
    meshes.append(box_mesh(2.83, 6.90, 0.01, 2.90, 6.94, 0.07, uv=uvs["wc3_chrome_metal"], id_name="toilet_bidet_valve"))

    # (c) Solid 3D White One-Piece Porcelain Toilet (tank + chrome flush button + sculpted bowl + recessed well + raised lid!)
    meshes.append(box_mesh(3.01, 7.18, 0.04, 3.43, 7.58, 0.24, uv=uvs["wc3_ceramic_white"], hidden_faces=["nz", "ny"], id_name="toilet_tank"))
    meshes.append(box_mesh(3.18, 7.58, 0.11, 3.26, 7.598, 0.17, uv=uvs["wc3_chrome_metal"], hidden_faces=["ny"], id_name="toilet_flush_btn"))
    meshes.append(box_mesh(3.05, y0, 0.06, 3.39, 7.16, 0.60, uv=uvs["wc3_ceramic_white"], hidden_faces=["nz", "ny"], id_name="toilet_base"))
    meshes.append(box_mesh(3.03, 7.16, 0.22, 3.41, 7.23, 0.70, uv=uvs["wc3_ceramic_white"], hidden_faces=["nz"], id_name="toilet_rim"))
    meshes.append(floor_quad(3.09, 0.29, 3.35, 0.62, 7.239, uv=uvs["wc3_ceramic_shadow"], id_name="toilet_well"))
    meshes.append(
        box_mesh(
            3.06, 7.23, 0.23, 3.38, 7.61, 0.275,
            uv=uvs["wc3_ceramic_white"],
            face_uvs={"pz": uvs["wc3_toilet_lid_open"], "ny": None},
            id_name="toilet_lid_up",
        )
    )

    # (d) 3D Chrome Shower Mixer + Vertical Riser + Shower Arm + Overhead Showerhead + Chrome Towel Bar on East Wall!
    meshes.append(box_mesh(4.90, 7.72, 0.52, 5.00, 7.79, 0.68, uv=uvs["wc3_chrome_metal"], hidden_faces=["px"], id_name="wc3_shower_mixer"))
    meshes.append(cyl_mesh(4.94, 8.32, 0.60, 0.012, 0.012, 1.14, uv=uvs["wc3_chrome_metal"], segs=8, id_name="wc3_shower_riser"))
    meshes.append(box_mesh(4.82, 8.87, 0.58, 4.96, 8.90, 0.62, uv=uvs["wc3_chrome_metal"], id_name="wc3_shower_arm"))
    meshes.append(cyl_mesh(4.82, 8.84, 0.60, 0.045, 0.068, 0.04, uv=uvs["wc3_chrome_metal"], segs=12, id_name="wc3_shower_head"))
    meshes.append(cyl_mesh(4.92, 8.20, 1.28, 0.014, 0.014, 0.62, uv=uvs["wc3_chrome_metal"], rotation=[math.pi * 0.5, 0.0, 0.0], id_name="wc3_towel_bar"))
    meshes.append(box_mesh(4.92, 8.18, 0.96, 5.00, 8.22, 1.00, uv=uvs["wc3_chrome_metal"], hidden_faces=["px"], id_name="wc3_towel_brk_n"))
    meshes.append(box_mesh(4.92, 8.18, 1.56, 5.00, 8.22, 1.60, uv=uvs["wc3_chrome_metal"], hidden_faces=["px"], id_name="wc3_towel_brk_s"))

    colliders.extend(
        [
            aabb(1.85, -0.15, 5.15, 0.02, id_name="col_wc3_north"),
            aabb(4.98, 0.0, 5.15, 2.25, id_name="col_wc3_east"),
            aabb(1.85, 2.18, 5.05, 2.30, id_name="col_wc3_south_in"),
            aabb(2.10, 0.04, 2.66, 0.50, y0=y0, y1=7.80, id_name="col_lavabo_wc3"),
            aabb(2.97, 0.04, 3.47, 0.72, y0=y0, y1=7.70, id_name="col_bon_cau_wc3"),
            aabb(3.72, 0.0, 4.14, 0.40, y0=y0, y1=y_ceil, id_name="col_hkt_wc3"),
        ]
    )

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", []),
        "spawn": bp_room["spawn"],
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": [],
        "mirrors": mirrors,
        "colliders": colliders,
    }


def build_hanh_lang_t3(bp_room: Dict[str, Any], assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    tex = assets["textures"]
    y0 = 6.8

    meshes: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # 1. Floor (crisp 60x60cm beige marble tiles) & clean straight corridor trellis doormat (9mm lift)
    meshes.append(floor_quad(0.0, 4.3, 1.25, 11.4, y0, texture=tex["floor_beige_corridor"], tile_size=[1.2, 1.2], id_name="corridor_floor"))
    meshes.append(floor_quad(0.50, 8.15, 0.86, 8.60, y0 + 0.009, uv=uvs["corridor_mat"], id_name="tham_cay_nuoc_t3"))

    # 2. Bright orthographic drop-grid ceiling (Z=7.1..11.4 at Y=9.65) + flush landing ceiling (Z=4.30..7.10 at Y=10.00, zero overlap w/ ceil_kho_mo!)
    meshes.append(
        ceiling_quad(0.0, 7.1, 1.25, 11.4, 9.65, texture=tex["corridor_ceiling_grid"], tile_size=[1.2, 1.2], id_name="corridor_drop_ceiling")
    )
    meshes.append(ceiling_quad(0.0, 4.30, 1.25, 7.10, 10.00, uv=uvs["landing_ceiling_clean"], id_name="landing_ceiling"))
    meshes.append(box_mesh(0.02, 9.52, 8.80, 0.09, 9.58, 9.95, uv=uvs["corridor_light_tube"], id_name="corridor_fluorescent_bar"))

    # 3. Realistic cool grey-sage corridor walls (8mm inward from X=0 so zero coplanar overlap w/ Floor 2 landing wall top Y=6.83!)
    meshes.append(
        wall_mesh(0.008, 11.4, 0.008, 4.3, y0, 10.00, texture=tex["wall_corridor_cool"], tile_size=[1.4, 3.2], facing="right", id_name="corridor_wall_west")
    )
    meshes.append(box_mesh(0.008, y0, 8.10, 0.09, 9.65, 8.56, uv=uvs["corridor_column_white"], hidden_faces=["nx", "py", "ny"], id_name="corridor_column_lavie"))
    meshes.append(
        wall_mesh(
            1.25, 7.1, 1.25, 11.4, y0, 9.65,
            texture=tex["wall_corridor_cool"], tile_size=[1.4, 2.85], facing="right",
            openings=[
                {"startDist": 0.16, "endDist": 1.02, "bottomOffset": 0.0, "topOffset": 2.10},
                {"startDist": 2.00, "endDist": 3.35, "bottomOffset": 1.00, "topOffset": 2.20},
            ],
            id_name="corridor_wall_east",
        )
    )
    meshes.append(box_mesh(1.23, y0, 7.035, 1.36, 10.01, 7.24, uv=uvs["wall_neutral_plain"], hidden_faces=["py", "ny", "nz"], id_name="corridor_stair_corner_return"))
    meshes.append(vquad(0.008, 7.10, 1.25, 7.10, 9.64, 10.01, uv=uvs["landing_ceiling_clean"], double_side=True, id_name="corridor_landing_ceil_fascia"))

    # REAL 3D Protruding Panasonic Light Switches & Power Outlet in Corridor!
    add_wall_switch_3d(
        meshes, 0.09, 8.05, 8.42, facing="+x",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["dark_steel"],
        with_outlet=True, prefix="cor_lavie_outlet",
    )
    add_wall_switch_3d(
        meshes, 1.242, 8.15, 8.30, facing="-x",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["dark_steel"],
        with_outlet=False, switch_count=2, prefix="cor_dev3_sw",
    )
    add_wall_switch_3d(
        meshes, 0.010, 8.15, 11.08, facing="+x",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["dark_steel"],
        with_outlet=False, prefix="cor_front_sw",
    )

    # Dark mahogany doorframe around Dev 3 doorway (cleanly butted jambs & lintel — zero corner overlap!)
    meshes.append(box_mesh(1.19, y0, 7.22, 1.31, 8.88, 7.28, uv=uvs["doorframe_wood_dark"], hidden_faces=["py", "ny"], id_name="dev3_jamb_n"))
    meshes.append(box_mesh(1.19, y0, 8.10, 1.31, 8.88, 8.16, uv=uvs["doorframe_wood_dark"], hidden_faces=["py", "ny"], id_name="dev3_jamb_s"))
    meshes.append(box_mesh(1.19, 8.88, 7.22, 1.31, 8.96, 8.16, uv=uvs["doorframe_wood_dark"], id_name="dev3_lintel"))

    # Crisp 3D white aluminum interior corridor window + crystal-clear glass (cleanly butted — zero corner overlap!)
    meshes.append(box_mesh(1.20, 7.77, 9.08, 1.30, 7.82, 10.47, uv=uvs["white_alu"], id_name="cwin_sill"))
    meshes.append(box_mesh(1.20, 8.98, 9.08, 1.30, 9.03, 10.47, uv=uvs["white_alu"], id_name="cwin_head"))
    meshes.append(box_mesh(1.20, 7.82, 9.08, 1.30, 8.98, 9.13, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name="cwin_left"))
    meshes.append(box_mesh(1.20, 7.82, 10.42, 1.30, 8.98, 10.47, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name="cwin_right"))
    meshes.append(box_mesh(1.22, 7.82, 9.75, 1.28, 8.98, 9.79, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name="cwin_mullion"))
    meshes.append(
        vquad(1.245, 9.13, 1.245, 10.42, 7.82, 8.98, color="#dcebf2", double_side=True, transparent=True, opacity=0.16, id_name="cwin_clear_glass")
    )

    # South far-end wall Z=11.40 + straight 6-panel mahogany door w/ real 3D brushed-chrome lever handles!
    meshes.append(
        wall_mesh(
            1.25, 11.4, 0.008, 11.4, y0, 9.65,
            texture=tex["wall_corridor_cool"], tile_size=[1.4, 2.85], facing="right",
            openings=[{"startDist": 0.17, "endDist": 1.07, "bottomOffset": 0.0, "topOffset": 2.10}],
            id_name="corridor_end_wall_z114",
        )
    )
    meshes.append(box_mesh(0.14, y0, 11.34, 0.20, 8.88, 11.46, uv=uvs["doorframe_wood_dark"], hidden_faces=["py", "ny"], id_name="front_door_jamb_w"))
    meshes.append(box_mesh(1.06, y0, 11.34, 1.12, 8.88, 11.46, uv=uvs["doorframe_wood_dark"], hidden_faces=["py", "ny"], id_name="front_door_jamb_e"))
    meshes.append(box_mesh(0.14, 8.88, 11.34, 1.12, 8.96, 11.46, uv=uvs["doorframe_wood_dark"], id_name="front_door_lintel"))
    add_3d_door_with_handle(
        meshes, 0.20, y0, 11.43,
        width=0.84, height=2.08, thickness=0.042, rot_y=-math.radians(68.0),
        leaf_uv=uvs["door_6panel_leaf"], edge_uv=uvs["doorframe_wood_dark"], handle_uv=uvs["silver_metal"],
        prefix="front_room_6panel_door",
    )

    # 4. Rich 3D LaVie Water Dispenser + Protruding 3D Red/Blue Taps + 3D Chrome Drip Tray + 3D LaVie Jug + 2 Spare 3D Bottles!
    meshes.append(
        box_mesh(
            0.09, y0, 8.16, 0.45, 7.72, 8.54,
            uv=uvs["lavie_disp_side"],
            face_uvs={"px": uvs["lavie_disp_front"], "py": uvs["lavie_disp_top"], "ny": None},
            id_name="cay_nuoc_lavie_body",
        )
    )
    # Real 3D protruding white collar ring under bottle + protruding hot (red) & cold (blue) taps + protruding chrome drip tray!
    meshes.append(cyl_mesh(0.27, 7.735, 8.36, 0.146, 0.156, 0.032, uv=uvs["lavie_disp_top"], segs=16, id_name="lavie_top_collar"))
    meshes.append(box_mesh(0.45, 7.51, 8.27, 0.485, 7.58, 8.315, uv=uvs["lavie_tap_red"], hidden_faces=["nx"], id_name="lavie_tap_hot_3d"))
    meshes.append(box_mesh(0.45, 7.51, 8.395, 0.485, 7.58, 8.44, uv=uvs["lavie_tap_blue"], hidden_faces=["nx"], id_name="lavie_tap_cold_3d"))
    meshes.append(box_mesh(0.45, 7.34, 8.22, 0.515, 7.372, 8.48, uv=uvs["silver_metal"], hidden_faces=["nx"], id_name="lavie_drip_tray_3d"))
    # 3D 20L LaVie water jug (lower taper + labeled cylinder + upper shoulder) + pale-blue cup
    meshes.append(cyl_mesh(0.27, 7.765, 8.36, 0.142, 0.118, 0.045, uv=uvs["lavie_jug_top_blue"], segs=18, id_name="lavie_jug_3d_base"))
    meshes.append(cyl_mesh(0.27, 7.95, 8.36, 0.142, 0.142, 0.34, uv=uvs["lavie_jug_wrap"], segs=18, id_name="lavie_jug_3d_body"))
    meshes.append(cyl_mesh(0.27, 8.145, 8.36, 0.105, 0.142, 0.055, uv=uvs["lavie_jug_top_blue"], segs=16, id_name="lavie_jug_3d_top"))
    meshes.append(cyl_mesh(0.40, 7.775, 8.23, 0.036, 0.028, 0.11, uv=uvs["lavie_cup_blue"], segs=12, id_name="lavie_blue_cup"))
    # 2 spare 3D 20L blue water jugs on corridor floor
    for bi, bz in enumerate((8.88, 9.24)):
        meshes.append(cyl_mesh(0.24, y0 + 0.18, bz, 0.14, 0.14, 0.36, uv=uvs["blue_bottle_body"], segs=16, id_name=f"spare_jug_{bi}_body"))
        meshes.append(cyl_mesh(0.24, y0 + 0.40, bz, 0.036, 0.14, 0.085, uv=uvs["lavie_jug_top_blue"], segs=14, id_name=f"spare_jug_{bi}_shoulder"))
        meshes.append(cyl_mesh(0.24, y0 + 0.465, bz, 0.032, 0.032, 0.05, uv=uvs["lavie_jug_top_blue"], segs=10, id_name=f"spare_jug_{bi}_cap"))

    colliders.extend(
        [
            aabb(-0.15, 4.30, 0.02, 11.40, id_name="col_corridor_west"),
            aabb(1.22, 7.06, 1.34, 7.26, id_name="col_corridor_e_n"),
            aabb(1.22, 8.12, 1.34, 11.40, id_name="col_corridor_e_s"),
            aabb(0.0, 11.34, 0.18, 11.46, id_name="col_corridor_end_w"),
            aabb(1.08, 11.34, 1.28, 11.46, id_name="col_corridor_end_e"),
            aabb(0.05, 8.14, 0.48, 8.56, y0=y0, y1=8.18, id_name="col_lavie_dispenser"),
            aabb(0.08, 8.75, 0.40, 9.35, y0=y0, y1=7.38, id_name="col_lavie_bottles"),
        ]
    )

    corridor_spawn = {"x": 0.62, "y": 6.8, "z": 6.18, "yaw": 3.1416, "pitch": -0.04, "fov": 65}
    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", []),
        "spawn": corridor_spawn,
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": [],
        "colliders": colliders,
    }


def build_phong_hoc_dev3(bp_room: Dict[str, Any], assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    tex = assets["textures"]
    cuts = assets["cutouts"]
    y0 = 6.8
    y_ceil = 10.0

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # 1. Floor (crisp 60x60cm beige marble tiles) & recessed tray ceiling + glowing circular LED downlights
    meshes.append(floor_quad(1.25, 7.1, 5.0, 11.4, y0, texture=tex["floor_beige_dev3"], tile_size=[1.2, 1.2], id_name="dev3_floor"))
    meshes.append(ceiling_quad(1.25, 7.1, 5.0, 11.4, y_ceil, texture=tex["ceiling_plaster_dev3"], tile_size=[1.2, 1.2], id_name="dev3_ceiling"))
    meshes.append(box_mesh(4.35, 9.86, 7.1, 5.0, y_ceil, 11.4, uv=uvs["ceiling_tray_white"], hidden_faces=["py", "px", "pz"], id_name="dev3_tray_e"))
    meshes.append(box_mesh(1.25, 9.86, 10.75, 4.35, y_ceil, 11.4, uv=uvs["ceiling_tray_white"], hidden_faces=["py", "pz", "px"], id_name="dev3_tray_s"))
    for idx, lz in enumerate((8.60, 10.60)):
        meshes.append(ceiling_quad(4.53, lz - 0.12, 4.77, lz + 0.12, 9.852, uv=uvs["led_downlight"], id_name=f"dev3_led_{idx}"))

    # 2. Warm pearl alabaster walls + REAL 3D Panasonic light switch (South wall) & power outlet (East wall)!
    meshes.append(wall_mesh(1.25, 7.1, 5.0, 7.1, y0, y_ceil, texture=tex["wall_grey_dev3"], tile_size=[1.4, 3.2], facing="right", id_name="dev3_wall_north"))
    meshes.append(wall_mesh(5.0, 7.1, 5.0, 11.4, y0, y_ceil, texture=tex["wall_grey_dev3"], tile_size=[1.4, 3.2], facing="right", id_name="dev3_wall_east"))
    meshes.append(wall_mesh(5.0, 11.4, 1.25, 11.4, y0, y_ceil, texture=tex["wall_grey_dev3"], tile_size=[1.4, 3.2], facing="right", id_name="dev3_wall_south"))
    add_wall_switch_3d(
        meshes, 4.55, 8.15, 11.392, facing="-z",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["black_steel_leg"],
        with_outlet=False, switch_count=2, prefix="dev3_south_sw",
    )
    add_wall_switch_3d(
        meshes, 4.992, 8.05, 8.02, facing="-x",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["black_steel_leg"],
        with_outlet=True, prefix="dev3_wifi_outlet",
    )
    meshes.append(
        wall_mesh(
            1.25, 11.4, 1.25, 7.1, y0, y_ceil,
            texture=tex["wall_grey_dev3"], tile_size=[1.4, 3.2], facing="right",
            openings=[
                {"startDist": 0.95, "endDist": 2.30, "bottomOffset": 1.00, "topOffset": 2.20},
                {"startDist": 3.28, "endDist": 4.14, "bottomOffset": 0.0, "topOffset": 2.10},
            ],
            id_name="dev3_wall_west",
        )
    )
    # RAZOR-STRAIGHT 3D 6-panel mahogany door leaf + REAL 3D brushed-chrome lever handles (fixes media_1796802280698_c9e0e171.png!)
    add_3d_door_with_handle(
        meshes, 1.30, y0 + 0.01, 7.195,
        width=0.82, height=2.08, thickness=0.042, rot_y=0.0,
        leaf_uv=uvs["door_6panel_leaf"], edge_uv=uvs["doorframe_wood_dark"], handle_uv=uvs["silver_metal"],
        prefix="dev3_door_open",
    )
    meshes.append(box_mesh(4.65, y0, 7.10, 5.0, y_ceil, 7.51, texture=tex["wall_grey_dev3"], tile_size=[1.4, 3.2], hidden_faces=["py", "ny", "px", "nz"], id_name="hkt_dev3"))

    # 3. White monitor desk + sideways black TV + REAL 3D wooden organizer, blue magazine & curved phone stand!
    add_open_frame_desk(meshes, 2.25, y0, 7.22, 3.55, 7.55, 7.84, top_uv=uvs["white_desk_top"], leg_uv=uvs["white_steel_bar"], end_bar_axis="z", prefix="ban_man_hinh")
    meshes.append(box_mesh(2.84, 7.55, 7.46, 3.06, 7.575, 7.72, uv=uvs["tv_screen_dark"], hidden_faces=["ny"], id_name="tv_stand_base"))
    meshes.append(box_mesh(2.92, 7.575, 7.56, 2.98, 7.63, 7.62, uv=uvs["tv_screen_dark"], hidden_faces=["py", "ny"], id_name="tv_stand_neck"))
    meshes.append(box_mesh(2.66, 7.63, 7.56, 3.24, 8.12, 7.63, uv=uvs["tv_screen_dark"], id_name="tv_panel_sideways"))
    meshes.append(box_mesh(2.34, 7.55, 7.28, 2.66, 7.69, 7.48, uv=uvs["oak_organizer"], hidden_faces=["ny"], id_name="org_wood_box"))
    meshes.append(box_mesh(2.38, 7.69, 7.31, 2.62, 7.71, 7.46, uv=uvs["magazine_blue"], hidden_faces=["ny"], id_name="org_magazine"))
    meshes.append(box_mesh(2.44, 7.71, 7.34, 2.52, 7.85, 7.40, uv=uvs["oak_organizer"], id_name="org_phone_stand"))
    meshes.append(box_mesh(2.42, 7.83, 7.33, 2.54, 7.92, 7.36, uv=uvs["tv_screen_dark"], rotation=[0.4, 0.0, 0.0], id_name="org_phone"))

    # 4. T-shaped Dev Desk Cluster + 4 crisp orthographic laptops + 4 cantilever chairs
    add_open_frame_desk(meshes, 4.22, y0, 7.85, 4.94, 7.55, 9.90, top_uv=uvs["birch_desk_top"], leg_uv=uvs["black_steel_leg"], end_bar_axis="x", prefix="ban_dev_east")
    add_open_frame_desk(
        meshes, 2.45, y0, 8.55, 4.22, 7.55, 9.37,
        top_uv=uvs["birch_desk_top"], leg_uv=uvs["black_steel_leg"], end_bar_axis="z",
        lower_shelf_uv=uvs["birch_desk_top"], lower_shelf_x_range=(2.50, 3.35), lower_shelf_z_range=(8.60, 9.32),
        prefix="ban_dev_peninsula",
    )
    add_laptop(meshes, 3.05, 7.55, 8.84, facing="-z", screen_uv=uvs["laptop_code_screen"], kbd_uv=uvs["laptop_rgb_kbd"], bezel_uv=uvs["tv_screen_dark"], prefix="laptop_dev1")
    add_laptop(meshes, 3.68, 7.55, 8.84, facing="-z", screen_uv=uvs["laptop_white_screen"], kbd_uv=uvs["laptop_rgb_kbd"], bezel_uv=uvs["tv_screen_dark"], prefix="laptop_dev2")
    add_laptop(meshes, 3.35, 7.55, 9.14, facing="+z", screen_uv=uvs["laptop_code_screen"], kbd_uv=uvs["laptop_rgb_kbd"], bezel_uv=uvs["tv_screen_dark"], prefix="laptop_dev3")
    add_laptop(meshes, 4.58, 7.55, 8.65, facing="-x", screen_uv=uvs["laptop_white_screen"], kbd_uv=uvs["laptop_rgb_kbd"], bezel_uv=uvs["tv_screen_dark"], prefix="laptop_dev4")
    meshes.append(box_mesh(2.60, 7.55, 8.95, 2.90, 7.559, 9.20, uv=uvs["mousepad_blue"], hidden_faces=["ny"], id_name="dev3_mousepad"))
    meshes.append(cyl_mesh(2.68, 7.60, 9.24, 0.042, 0.042, 0.10, uv=uvs["tv_screen_dark"], id_name="dev3_speaker"))

    add_cantilever_chair(meshes, 2.90, y0, 8.22, facing="+z", fabric_uv=uvs["chair_black_leather"], chrome_uv=uvs["chair_chrome_frame"], prefix="chair_dev1")
    add_cantilever_chair(meshes, 3.60, y0, 8.22, facing="+z", fabric_uv=uvs["chair_black_leather"], chrome_uv=uvs["chair_chrome_frame"], prefix="chair_dev2")
    add_cantilever_chair(meshes, 3.05, y0, 9.68, facing="-z", fabric_uv=uvs["chair_black_leather"], chrome_uv=uvs["chair_chrome_frame"], prefix="chair_dev3")
    add_cantilever_chair(meshes, 3.85, y0, 9.68, facing="-z", fabric_uv=uvs["chair_black_leather"], chrome_uv=uvs["chair_chrome_frame"], prefix="chair_dev4")

    # Sleeping-mat desk + REAL 3D rolled light-blue foam mat & dark pillow
    add_open_frame_desk(meshes, 3.10, y0, 10.68, 4.92, 7.55, 11.30, top_uv=uvs["birch_desk_top"], leg_uv=uvs["black_steel_leg"], end_bar_axis="z", prefix="ban_tham_nghi")
    meshes.append(box_mesh(3.45, 7.55, 10.80, 4.15, 7.575, 11.18, uv=uvs["mat_blue_foam"], hidden_faces=["ny"], id_name="sleeping_mat_flat"))
    meshes.append(cyl_mesh(4.25, 7.63, 10.99, 0.075, 0.075, 0.42, uv=uvs["mat_blue_foam"], rotation=[math.pi * 0.5, 0.0, 0.0], segs=12, id_name="sleeping_mat_roll"))
    meshes.append(box_mesh(4.32, 7.55, 10.82, 4.74, 7.68, 11.16, uv=uvs["pillow_charcoal"], hidden_faces=["ny"], id_name="sleeping_pillow"))

    # REAL 3D White 4-Antenna Wi-Fi Router on East desk (body + status LED 8mm proud + 4 vertical paddle antennas!)
    meshes.append(box_mesh(4.62, 7.55, 7.94, 4.86, 7.592, 8.10, uv=uvs["white_desk_top"], hidden_faces=["ny"], id_name="wifi_router_body"))
    meshes.append(box_mesh(4.611, 7.565, 7.98, 4.620, 7.578, 8.06, uv=uvs["router_led_green"], hidden_faces=["px"], id_name="wifi_router_leds"))
    for ai, ax in enumerate((4.65, 4.71, 4.77, 4.83)):
        meshes.append(cyl_mesh(ax, 7.685, 7.96, 0.008, 0.011, 0.195, uv=uvs["white_desk_top"], segs=8, id_name=f"wifi_ant_{ai}"))

    # REAL 3D Wall-Mounted Electric Fan on East wall X=5.0 (3D bracket + 3D motor + crisp transparent circular grille & 3 blades!)
    meshes.append(box_mesh(4.94, 8.83, 8.89, 5.00, 9.03, 9.01, uv=uvs["fan_white"], hidden_faces=["px"], id_name="fan_wall_bracket"))
    meshes.append(cyl_mesh(4.86, 8.95, 8.95, 0.052, 0.060, 0.15, uv=uvs["fan_white"], rotation=[0.0, 0.0, math.pi * 0.5], segs=10, id_name="fan_motor"))
    cutouts.append(
        {
            "id": "dev3_wall_fan_grille",
            "texture": cuts["dev3_wall_fan"],
            "corners": [
                [4.77, 9.18, 9.18],
                [4.77, 9.18, 8.72],
                [4.77, 8.72, 8.72],
                [4.77, 8.72, 9.18],
            ],
            "alphaTest": 0.3,
            "transparent": True,
            "doubleSide": True,
        }
    )

    colliders.extend(
        [
            aabb(1.25, 7.04, 5.05, 7.14, id_name="col_dev3_north"),
            aabb(4.96, 7.10, 5.15, 11.45, id_name="col_dev3_east"),
            aabb(1.25, 11.36, 5.05, 11.46, id_name="col_dev3_south"),
            aabb(4.65, 7.10, 5.00, 7.51, id_name="col_hkt_dev3"),
            aabb(2.25, 7.22, 3.55, 7.84, y0=y0, y1=8.10, id_name="col_ban_man_hinh"),
            aabb(4.22, 7.85, 4.94, 9.90, y0=y0, y1=7.85, id_name="col_ban_dev_east"),
            aabb(2.45, 8.55, 4.22, 9.37, y0=y0, y1=7.85, id_name="col_ban_dev_nhom"),
            aabb(3.10, 10.68, 4.92, 11.30, y0=y0, y1=7.90, id_name="col_ban_tham_nghi"),
        ]
    )

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", []),
        "spawn": bp_room["spawn"],
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }


def build_phong_lam_viec_truoc_t3(bp_room: Dict[str, Any], assets: Dict[str, Any]) -> Dict[str, Any]:
    """
    Phòng làm việc trước Tầng 3 (`status: "partial"`).
    Exact `mat-bang-tang-3.svg` blueprint layout using clean orthographic Floor 3 textures & 3D furniture.
    """
    uvs = assets["uvs"]
    tex = assets["textures"]
    y0 = 6.8
    y_ceil = 10.0

    meshes: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # 1. Floor (crisp 60x60cm beige marble) & bright drop-grid ceiling
    meshes.append(floor_quad(0.0, 11.4, 5.0, 15.6, y0, texture=tex["floor_beige"], tile_size=[1.2, 1.2], id_name="front3_floor"))
    meshes.append(ceiling_quad(0.0, 11.4, 5.0, 15.6, y_ceil, texture=tex["ceiling_white"], tile_size=[1.2, 1.2], id_name="front3_ceiling"))

    # 2. Four clean `#D9DCDA` plaster walls + 3D multi-bay front facade glass window (ZERO sky leak!)
    meshes.append(
        wall_mesh(
            0.0, 11.4, 5.0, 11.4, y0, y_ceil,
            texture=tex["wall_grey"], tile_size=[1.4, 3.2], facing="right",
            openings=[{"startDist": 0.18, "endDist": 1.08, "bottomOffset": 0.0, "topOffset": 2.10}],
            id_name="front3_wall_north",
        )
    )
    add_wall_switch_3d(
        meshes, 1.18, 8.15, 11.408, facing="+z",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["black_steel"],
        with_outlet=False, switch_count=2, prefix="front3_entry_sw",
    )
    meshes.append(wall_mesh(0.0, 15.6, 0.0, 11.4, y0, y_ceil, texture=tex["wall_grey"], tile_size=[1.4, 3.2], facing="right", id_name="front3_wall_west"))
    meshes.append(wall_mesh(5.0, 11.4, 5.0, 15.6, y0, y_ceil, texture=tex["wall_grey"], tile_size=[1.4, 3.2], facing="right", id_name="front3_wall_east"))
    meshes.append(
        wall_mesh(
            5.0, 15.6, 0.0, 15.6, y0, y_ceil,
            texture=tex["wall_grey"], tile_size=[1.4, 3.2], facing="right",
            openings=[{"startDist": 0.55, "endDist": 4.45, "bottomOffset": 0.80, "topOffset": 2.80}],
            id_name="front3_wall_south",
        )
    )
    meshes.append(vquad(4.51, 15.672, 0.49, 15.672, 7.54, 9.66, uv=uvs["daylight_glass"], id_name="front3_window_glass"))
    meshes.append(floor_quad(0.53, 15.59, 4.47, 15.67, 7.60, uv=uvs["desk_birch_top"], id_name="front3_win_sill"))
    meshes.append(ceiling_quad(0.53, 15.59, 4.47, 15.67, 9.60, uv=uvs["white_alu"], id_name="front3_win_head"))
    meshes.append(vquad(0.55, 15.67, 0.55, 15.59, 7.60, 9.60, uv=uvs["white_alu"], id_name="front3_win_jamb_w"))
    meshes.append(vquad(4.45, 15.59, 4.45, 15.67, 7.60, 9.60, uv=uvs["white_alu"], id_name="front3_win_jamb_e"))
    # Cleanly butted aluminum window frame & mullions (zero corner coplanar overlap!)
    meshes.append(box_mesh(0.55, 7.60, 15.61, 4.45, 7.65, 15.66, uv=uvs["white_alu"], hidden_faces=["ny"], id_name="front3_wframe_bot"))
    meshes.append(box_mesh(0.55, 9.55, 15.61, 4.45, 9.60, 15.66, uv=uvs["white_alu"], hidden_faces=["py"], id_name="front3_wframe_top"))
    meshes.append(box_mesh(0.595, 9.15, 15.616, 4.405, 9.19, 15.654, uv=uvs["white_alu"], id_name="front3_wtransom"))
    for mx in (0.55, 1.52, 2.50, 3.48, 4.405):
        meshes.append(box_mesh(mx, 7.65, 15.61, mx + 0.045, 9.55, 15.66, uv=uvs["white_alu"], hidden_faces=["py", "ny"], id_name=f"front3_wmull_{int(mx*100)}"))

    # 3. Exact blueprint furniture (upgraded 3D double-door steel cabinets + crisp orthographic workstations!)
    add_3d_steel_cabinet(
        meshes, 1.24, y0, 11.46, 1.86, 8.00, 11.80,
        side_uv=uvs["cabinet_grey_side"], door_uv=uvs["cabinet_grey_door"],
        handle_uv=uvs["chair_chrome"], top_uv=uvs["desk_wood_oak"], foot_uv=uvs["black_steel"],
        prefix="tu_ke_1",
    )
    add_3d_steel_cabinet(
        meshes, 1.98, y0, 11.46, 2.52, 8.00, 11.80,
        side_uv=uvs["cabinet_grey_side"], door_uv=uvs["cabinet_grey_door"],
        handle_uv=uvs["chair_chrome"], top_uv=uvs["desk_wood_oak"], foot_uv=uvs["black_steel"],
        prefix="tu_ke_2",
    )

    add_open_frame_desk(meshes, 0.10, y0, 12.35, 0.74, 7.55, 15.52, top_uv=uvs["desk_birch_top"], leg_uv=uvs["black_steel"], end_bar_axis="x", prefix="ban_trai_dai")
    add_desktop_pc(meshes, 0.42, 7.55, 12.84, facing="+x", screen_uv=uvs["pc_screen_code"], kbd_uv=uvs["pc_keyboard"], bezel_uv=uvs["pc_bezel_dark"], mon_w=0.56, mon_h=0.34, prefix="pc_trai_1")
    meshes.append(box_mesh(0.18, 7.55, 13.28, 0.58, 7.79, 13.52, uv=uvs["cabinet_grey_side"], hidden_faces=["ny"], id_name="box_trai_small"))
    meshes.append(box_mesh(0.26, 7.58, 13.70, 0.36, 8.06, 14.46, uv=uvs["pc_bezel_dark"], face_uvs={"px": uvs["pc_screen_doc"]}, id_name="vertical_display_trai"))
    meshes.append(box_mesh(0.24, 7.55, 13.94, 0.40, 7.58, 14.22, uv=uvs["pc_bezel_dark"], hidden_faces=["ny"], id_name="vertical_display_stand"))
    add_desktop_pc(meshes, 0.42, 7.55, 15.06, facing="+x", screen_uv=uvs["pc_screen_doc"], kbd_uv=uvs["pc_keyboard"], bezel_uv=uvs["pc_bezel_dark"], mon_w=0.58, mon_h=0.35, prefix="pc_trai_2")

    add_open_frame_desk(meshes, 2.68, y0, 11.74, 3.92, 7.55, 15.38, top_uv=uvs["desk_birch_top"], leg_uv=uvs["black_steel"], end_bar_axis="x", prefix="ban_dao_giua")
    meshes.append(box_mesh(3.29, 7.550, 11.78, 3.31, 7.559, 15.34, uv=uvs["black_steel"], hidden_faces=["ny"], id_name="ban_dao_center_seam"))
    add_desktop_pc(meshes, 2.98, 7.55, 12.44, facing="-x", screen_uv=uvs["pc_screen_code"], kbd_uv=uvs["pc_keyboard"], bezel_uv=uvs["pc_bezel_dark"], mon_w=0.62, mon_h=0.36, prefix="pc_dao_1")
    add_desktop_pc(meshes, 3.62, 7.55, 12.52, facing="+x", screen_uv=uvs["pc_screen_doc"], kbd_uv=uvs["pc_keyboard"], bezel_uv=uvs["pc_bezel_dark"], mon_w=0.60, mon_h=0.36, prefix="pc_dao_2")
    add_desktop_pc(meshes, 2.98, 7.55, 14.56, facing="-x", screen_uv=uvs["pc_screen_code"], kbd_uv=uvs["pc_keyboard"], bezel_uv=uvs["pc_bezel_dark"], mon_w=0.68, mon_h=0.38, prefix="pc_dao_3")

    add_cantilever_chair(meshes, 2.30, y0, 12.44, facing="+x", fabric_uv=uvs["chair_black"], chrome_uv=uvs["chair_chrome"], width=0.76, depth=0.42, prefix="ghe_trai_1")
    add_cantilever_chair(meshes, 2.28, y0, 14.54, facing="+x", fabric_uv=uvs["chair_black"], chrome_uv=uvs["chair_chrome"], width=0.80, depth=0.44, prefix="ghe_trai_2")
    add_cantilever_chair(meshes, 4.29, y0, 12.48, facing="-x", fabric_uv=uvs["chair_black"], chrome_uv=uvs["chair_chrome"], width=0.74, depth=0.42, prefix="ghe_phai_1")
    add_cantilever_chair(meshes, 4.30, y0, 13.66, facing="-x", fabric_uv=uvs["chair_black"], chrome_uv=uvs["chair_chrome"], width=0.82, depth=0.42, prefix="ghe_phai_2")

    colliders.extend(
        [
            aabb(-0.15, 11.40, 0.02, 15.70, id_name="col_front3_west"),
            aabb(4.98, 11.40, 5.15, 15.70, id_name="col_front3_east"),
            aabb(-0.15, 15.58, 5.15, 15.75, id_name="col_front3_south"),
            aabb(1.08, 11.34, 5.05, 11.46, id_name="col_front3_north_e"),
            aabb(1.24, 11.46, 2.52, 11.82, y0=y0, y1=8.05, id_name="col_tu_ke"),
            aabb(0.10, 12.35, 0.74, 15.52, y0=y0, y1=8.10, id_name="col_ban_trai_dai"),
            aabb(2.68, 11.74, 3.92, 15.38, y0=y0, y1=8.10, id_name="col_ban_dao_giua"),
            aabb(2.08, 12.00, 2.52, 12.88, y0=y0, y1=7.75, id_name="col_ghe_t1"),
            aabb(2.04, 14.08, 2.52, 15.00, y0=y0, y1=7.75, id_name="col_ghe_t2"),
            aabb(4.08, 12.06, 4.50, 12.90, y0=y0, y1=7.75, id_name="col_ghe_p1"),
            aabb(4.08, 13.18, 4.50, 14.14, y0=y0, y1=7.75, id_name="col_ghe_p2"),
        ]
    )

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": "partial",
        "statusNote": bp_room.get(
            "statusNote",
            "Chưa có ảnh chụp nội thất — dựng bố cục đúng bản vẽ sơ đồ và dùng chất liệu thật từ Tầng 3.",
        ),
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", []),
        "spawn": bp_room["spawn"],
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": [],
        "colliders": colliders,
    }


def build_floor3_stairs(bp_stairs: List[Dict[str, Any]], assets: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Build `cauthang-3-2-down` & `cauthang-3-st` matching Floor 2 (`#72`) seamlessly:
    - Clean seamless speckled grey granite steps & landings (ZERO diamond artifact, ZERO blurred bands!)
    - Clean smooth `#D9DCDA` neutral plaster stairwell walls (ZERO cyan tint, ZERO mottling!)
    - REAL 3D turned mahogany balusters on EVERY step (10 on Flight 2 down + 10 on Flight 1 up + 5 rooftop safety + 2 landing guard = 27 balusters!),
      5 carved 3-tier ball-finial mahogany newel posts, and smooth continuous 3D mahogany handrails!
    - REAL 3D steel skylight mullion grid beneath luminous translucent cyan polycarbonate roof
    - REAL 3D far-wall horizontal concrete beam ledge & decorative glass wall sconce lamp
    - Watertight lower stairwell shaft below Floor 3 (zero sky leaks, zero Flight 2->3 headroom obstructions!)
    """
    uvs = assets["uvs"]
    tex = assets["textures"]

    bp_down = next(s for s in bp_stairs if s["id"] == "cauthang-3-2-down")
    bp_up = next(s for s in bp_stairs if s["id"] == "cauthang-3-st")

    risers = 10
    x_start, x_end = 1.25, 4.00
    step_dx = (x_end - x_start) / risers
    step_dy = 1.70 / risers
    rail_h = 0.810  # Handrail top (y_base+0.844) clears every Floor 3 & Floor 2 newel shaft cap (>= 10-36mm!)
    x_newel_w, x_newel_e = 1.28, 3.98
    z_rail_f2, z_rail_f1 = 5.47, 5.93

    # ---- 1. cauthang-3-2-down ----
    # All descending duplicate meshes below Y=6.80 are nested 12-24mm strictly inside Floor 2's `cauthang-2-3`
    # envelope (and lower stairwell shaft walls offset 15-20mm clear of Floor 2's walls) -> 0% sky leak when F3 is
    # loaded alone AND 0 coplanar z-fighting pairs when Floor 2 & Floor 3 co-mount during stair transitions!
    down_meshes: List[Dict[str, Any]] = []
    # Match Floor 2's `st23-f2-handrail` slope centerline (7.70 -> 6.00) while shrinking section >=12mm inside on all sides
    y_down_top = 7.70
    y_down_mid = 6.00
    dx_n = x_newel_e - x_newel_w
    dy_down = y_down_mid - y_down_top
    ang_down = math.atan2(dy_down, dx_n)

    for i in range(risers):
        # Exact butt-joint steps shifted -14mm in X (end cheeks inset 22mm -> 12mm clear of Floor 2's soffit ends too!)
        # & -14mm in Y, Z=[4.324..5.486]: 0.0mm intra-step cheek overlap AND >=10-24mm clear of ALL Floor 2 steps & soffit!
        ix0 = (x_start + 0.022) if i == 0 else (x_start + i * step_dx - 0.014)
        ix1 = (x_end - 0.022) if i == risers - 1 else (x_start + (i + 1) * step_dx - 0.014)
        sy_top = 6.80 - i * step_dy - 0.014
        sy_bot = sy_top - step_dy - 0.068
        down_meshes.append(
            box_mesh(
                ix0, sy_bot, 4.324, ix1, sy_top, 5.486,
                uv=uvs["stair_granite_riser"], face_uvs={"py": uvs["stair_granite_tread"], "ny": None},
                id_name=f"st32_f2_step{i}",
            )
        )
        # Concentric nested 3D turned mahogany baluster (scale_r=0.60 -> >=6.8-11.6mm strictly inside Floor 2's baluster!)
        bx = x_start + (i + 0.5) * step_dx
        t_x = (bx - x_newel_w) / dx_n
        y_rail_at_bx = y_down_top + t_x * dy_down
        add_3d_turned_baluster(
            down_meshes, bx, sy_top, z_rail_f2, y_rail_at_bx - 0.015 - sy_top, uvs["mahogany_wood"], f"st32_bal3d_{i}", scale_r=0.60
        )

    # Smooth sloped matte concrete soffit strictly parallel & nested >=25mm inside Floor 2's `st23-f2-soffit` on ALL 6 faces!
    down_meshes.append(
        {
            "kind": "ramp",
            "id": "st32_f2_soffit",
            "minX": 1.284,
            "maxX": 3.966,
            "minZ": 4.336,
            "maxZ": 5.462,
            "yStart": 5.030,
            "yEnd": 6.700,
            "axis": "x",
            "direction": -1,
            "thickness": 0.190,
            "uv": uvs["stair_soffit"],
        }
    )
    down_meshes.append(box_mesh(4.016, 4.918, 4.324, 4.970, 5.086, 7.030, texture=tex["granite_landing"], tile_size=[0.6, 0.6], id_name="st32_mid_landing"))

    # Nested smooth 3D mahogany descending handrail (0.044 x 0.050 -> >=12-14mm strictly inside Floor 2's 0.068 x 0.078!)
    down_meshes.append(
        {
            "kind": "box",
            "id": "st32_handrail_f2",
            "position": [r3((x_newel_w + x_newel_e) * 0.5), r3((y_down_top + y_down_mid) * 0.5), z_rail_f2],
            "size": [3.14, 0.044, 0.050],
            "rotation": [0.0, 0.0, r3(ang_down)],
            "uv": uvs["mahogany_handrail"],
        }
    )
    add_3d_newel_post(down_meshes, x_newel_w, 6.774, z_rail_f2, uvs["mahogany_wood"], "st32_newel_top", scale_r=0.68)
    add_3d_newel_post(down_meshes, x_newel_e, 5.080, z_rail_f2, uvs["mahogany_wood"], "st32_newel_mid", scale_r=0.68)
    add_3d_newel_post(down_meshes, x_newel_e, 5.080, z_rail_f1, uvs["mahogany_wood"], "st32_newel_mid2", scale_r=0.68)
    # Nested mid-landing U-turn return handrail strictly >=10-22mm clear of Floor 2's `st23-mid-guardrail` & newel neck caps
    down_meshes.append(
        box_mesh(3.954, 5.990, 5.486, 4.006, 6.018, 5.914, uv=uvs["mahogany_handrail"], id_name="st32_mid_guardrail")
    )
    add_3d_turned_baluster(down_meshes, x_newel_e, 5.086, (z_rail_f2 + z_rail_f1) * 0.5, 5.995 - 5.086, uvs["mahogany_wood"], "st32_mid_bal_c", scale_r=0.60)
    # Floor 3 landing guard handrail (unique to Floor 3 — full size bridging Z=5.47..5.93 at X=1.28 + 2 full 3D balusters!)
    y_void_rail = 6.80 + rail_h
    down_meshes.append(
        box_mesh(x_newel_w - 0.039, y_void_rail - 0.034, z_rail_f2, x_newel_w + 0.039, y_void_rail + 0.034, z_rail_f1, uv=uvs["mahogany_handrail"], id_name="st32_void_top_rail")
    )
    add_3d_turned_baluster(down_meshes, x_newel_w, 6.80, 5.62, rail_h, uvs["mahogany_wood"], "st32_land_bal0")
    add_3d_turned_baluster(down_meshes, x_newel_w, 6.80, 5.78, rail_h, uvs["mahogany_wood"], "st32_land_bal1")

    # Watertight lower stairwell shaft enclosure offset >=15-20mm clear of Floor 2's stairwell & shaft walls (0% sky leak, 0% z-fight!)
    down_meshes.extend(
        [
            floor_quad(-0.050, 4.26, 5.045, 7.148, 3.350, texture=tex["granite_landing"], tile_size=[0.6, 0.6], id_name="st32_shaft_bottom_cap"),
            wall_mesh(-0.050, 4.26, 5.045, 4.26, 3.350, 5.14, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_north"),
            wall_mesh(-0.050, 4.26, 1.26, 4.26, 5.14, 6.80, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_north_west"),
            wall_mesh(5.045, 4.26, 5.045, 7.148, 3.350, 5.14, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_east"),
            wall_mesh(5.045, 7.148, 1.25, 7.148, 3.350, 6.82, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_south"),
            wall_mesh(1.25, 7.148, -0.050, 7.148, 6.58, 6.81, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_south_header"),
            wall_mesh(1.216, 7.148, 1.216, 5.50, 6.58, 6.81, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_landing_slab_edge_void"),
            wall_mesh(-0.050, 7.148, -0.050, 4.26, 3.350, 6.82, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st32_shaft_wall_west"),
        ]
    )

    stair_down = {
        **bp_down,
        "atlas": assets["atlasUrl"],
        "meshes": down_meshes,
        "cutouts": [],
        "colliders": [
            aabb(1.22, 5.52, 4.00, 5.88, y0=4.80, y1=12.10, id_name="col_stairwell_void"),
            aabb(4.98, 4.30, 5.15, 7.10, y0=4.80, y1=12.10, id_name="col_stairwell_east"),
            aabb(1.25, 4.22, 5.05, 4.32, y0=4.80, y1=12.10, id_name="col_stairwell_north"),
            aabb(1.25, 7.08, 5.05, 7.18, y0=4.80, y1=12.10, id_name="col_stairwell_south"),
        ],
    }

    # ---- 2. cauthang-3-st (Full Walkable U-Turn Staircase: Floor 3 Y=6.80 -> Mid Y=8.50 -> Rooftop Y=10.20!) ----
    up_meshes: List[Dict[str, Any]] = []
    y_sky = 12.10                    # Locked #139 contract: >= 1.84m headroom above Y=10.20, 40mm below exterior roof
    y_up_bot = 6.80 + rail_h         # 7.610 at X=1.28 (meets st3st_newel_bot & st32_void_top_rail!)
    y_up_mid = 8.50 + rail_h         # 9.310 at X=3.98 (meets st3st_newel_mid & U-turn mid-guardrail!)
    y_up_top = 10.20 + rail_h        # 11.010 at X=1.315 (meets st3st_newel_f2_top inside doorway!)
    dy_up = y_up_mid - y_up_bot
    len_up = math.hypot(dx_n, dy_up)
    ang_up = math.atan2(dy_up, dx_n)

    # Flight 1 (Y=6.80 -> 8.50, X=1.25 -> 4.00, Z=5.90..7.02): smooth sloped soffit + 10 granite steps + skirting + balusters
    up_meshes.append(
        {
            "kind": "ramp",
            "id": "st3st_flight1_soffit",
            "minX": 1.260,
            "maxX": 3.990,
            "minZ": 5.920,
            "maxZ": 7.005,
            "yStart": 6.75,
            "yEnd": 8.45,
            "axis": "x",
            "direction": 1,
            "thickness": 0.24,
            "uv": uvs["stair_soffit"],
        }
    )
    for i in range(risers):
        # Exact butt joints in X (0.0mm overlap between adjacent step cheeks!)
        sx0 = x_start + i * step_dx
        sx1 = x_start + (i + 1) * step_dx
        sy_top = 6.80 + (i + 1) * step_dy
        sy_bot = 6.80 + i * step_dy - 0.055
        up_meshes.append(
            box_mesh(
                sx0, sy_bot, 5.90, sx1, sy_top, 7.02,
                uv=uvs["stair_granite_riser"], face_uvs={"py": uvs["stair_granite_tread"], "ny": None},
                id_name=f"st3st_step{i}",
            )
        )
        up_meshes.append(
            box_mesh(sx0, sy_top, 6.985, sx1, sy_top + 0.11, 7.02, uv=uvs["stair_granite_riser"], hidden_faces=["pz", "ny"], id_name=f"st3st_skirt{i}")
        )
        # Exact baluster height into sloped handrail underside (0mm gap / 0mm poke-through!)
        bx = (sx0 + sx1) * 0.5
        t_x = (bx - x_newel_w) / dx_n
        y_rail_at_bx = y_up_bot + t_x * dy_up
        add_3d_turned_baluster(up_meshes, bx, sy_top, z_rail_f1, y_rail_at_bx - sy_top, uvs["mahogany_wood"], f"st3st_bal3d_{i}")

    # Mid-landing (Y=8.50, X=4.00..5.00, Z=4.30..7.02) + East, South & North granite skirting
    up_meshes.append(box_mesh(4.00, 8.32, 4.30, 5.00, 8.50, 7.02, texture=tex["granite_landing"], tile_size=[0.6, 0.6], hidden_faces=["px", "nz", "pz"], id_name="st3st_mid_landing"))
    up_meshes.append(box_mesh(4.96, 8.50, 4.30, 5.00, 8.61, 7.02, uv=uvs["stair_granite_riser"], hidden_faces=["px", "nz", "pz", "ny"], id_name="st3st_mid_skirt_e"))
    up_meshes.append(box_mesh(4.00, 8.50, 6.985, 4.96, 8.61, 7.02, uv=uvs["stair_granite_riser"], hidden_faces=["px", "pz", "ny"], id_name="st3st_mid_skirt_s"))
    up_meshes.append(box_mesh(4.00, 8.50, 4.30, 4.96, 8.61, 4.335, uv=uvs["stair_granite_riser"], hidden_faces=["px", "nx", "nz", "ny"], id_name="st3st_mid_skirt_n"))

    # Flight 2 (Y=8.50 -> 10.20, X=4.00 -> 1.25, Z=4.30..5.50): walkable ascent to Rooftop matching Photos 1 & 2!
    x_f2_top = 1.315                 # Keeps top newel plinth [1.260..1.370] cleanly inside X=1.25!
    dx_f2 = x_newel_e - x_f2_top
    dy_f2 = y_up_mid - y_up_top
    len_f2 = math.hypot(dx_f2, dy_f2)
    ang_f2 = math.atan2(dy_f2, dx_f2)

    up_meshes.append(
        {
            "kind": "ramp",
            "id": "st3st_flight2_soffit",
            "minX": 1.260,
            "maxX": 3.990,
            "minZ": 4.315,
            "maxZ": 5.480,
            "yStart": 8.45,
            "yEnd": 10.15,
            "axis": "x",
            "direction": -1,
            "thickness": 0.24,
            "uv": uvs["stair_soffit"],
        }
    )
    for i in range(risers):
        sx1 = x_end - i * step_dx
        sx0 = x_end - (i + 1) * step_dx
        sy_top = 8.50 + (i + 1) * step_dy
        sy_bot = 8.50 if i == 0 else (10.00 if i == risers - 1 else (8.50 + i * step_dy - 0.055))
        f2_face_uvs: Dict[str, Optional[List[float]]] = {
            "py": uvs["stair_granite_tread"],
            "ny": None,
            "nz": None,
            "nx": None,  # Hidden inside next step / rooftop slab -> 0.0mm coplanar cheek overlap!
        }
        up_meshes.append(
            box_mesh(
                sx0, sy_bot, 4.30, sx1, sy_top, 5.50,
                uv=uvs["stair_granite_riser"], face_uvs=f2_face_uvs,
                id_name=f"st3st_f2_step{i}",
            )
        )
        up_meshes.append(
            box_mesh(
                sx0, sy_top, 4.30, sx1, sy_top + 0.11, 4.335,
                uv=uvs["stair_granite_riser"], hidden_faces=["nz", "ny"],
                id_name=f"st3st_f2_skirt{i}",
            )
        )
        # 10 real 3D turned mahogany balusters along +Z void edge (top step nudged to X=1.44 so 42mm clear of top newel plinth!)
        bx = 1.44 if i == risers - 1 else (sx0 + sx1) * 0.5
        t_x = max(0.0, min(1.0, (bx - x_f2_top) / dx_f2))
        y_rail_at_bx = y_up_top + t_x * dy_f2
        add_3d_turned_baluster(up_meshes, bx, sy_top, z_rail_f2, y_rail_at_bx - sy_top, uvs["mahogany_wood"], f"st3st_f2_bal3d_{i}")

    # Continuous smooth 3D mahogany handrails (Flight 1 + Mid-Landing U-turn return + Flight 2) & 4 carved newel posts!
    up_meshes.append(
        {
            "kind": "box",
            "id": "st3st_handrail_slope",
            "position": [r3((x_newel_w + x_newel_e) * 0.5), r3((y_up_bot + y_up_mid) * 0.5), z_rail_f1],
            "size": [r3(len_up), 0.068, 0.078],
            "rotation": [0.0, 0.0, r3(ang_up)],
            "uv": uvs["mahogany_handrail"],
        }
    )
    up_meshes.append(
        {
            "kind": "box",
            "id": "st3st_f2_handrail",
            "position": [r3((x_f2_top + x_newel_e) * 0.5), r3((y_up_top + y_up_mid) * 0.5), z_rail_f2],
            "size": [r3(len_f2), 0.068, 0.078],
            "rotation": [0.0, 0.0, r3(ang_f2)],
            "uv": uvs["mahogany_handrail"],
        }
    )
    add_3d_newel_post(up_meshes, x_newel_w, 6.80, z_rail_f1, uvs["mahogany_wood"], "st3st_newel_bot")
    add_3d_newel_post(up_meshes, x_newel_e, 8.50, z_rail_f1, uvs["mahogany_wood"], "st3st_newel_mid")
    add_3d_newel_post(up_meshes, x_newel_e, 8.50, z_rail_f2, uvs["mahogany_wood"], "st3st_newel_mid_f2")
    add_3d_newel_post(up_meshes, x_f2_top, 10.20, z_rail_f2, uvs["mahogany_wood"], "st3st_newel_f2_top")
    up_meshes.append(
        box_mesh(x_newel_e - 0.039, y_up_mid - 0.034, z_rail_f2, x_newel_e + 0.039, y_up_mid + 0.034, z_rail_f1, uv=uvs["mahogany_handrail"], id_name="st3st_mid_guardrail")
    )
    add_3d_turned_baluster(up_meshes, x_newel_e, 8.50, (z_rail_f2 + z_rail_f1) * 0.5, rail_h, uvs["mahogany_wood"], "st3st_mid_bal_c")

    # Unified realistic cool grey-sage stairwell interior walls (8mm exterior corner/top lap -> 100% airtight NE/SE corners & skylight seam, >=22mm clear of san-thuong!)
    y_wall_top = y_sky + 0.008
    up_meshes.append(wall_mesh(5.0, 4.30, 5.0, 7.02, 5.10, y_wall_top, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st3st_wall_east"))
    up_meshes.append(box_mesh(4.86, 10.00, 4.30, 5.00, 10.22, 7.02, uv=uvs["stair_soffit"], hidden_faces=["px", "nz", "pz"], id_name="st3st_east_beam_ledge"))
    up_meshes.append(box_mesh(4.92, 10.92, 4.82, 5.00, 11.06, 4.92, uv=uvs["sconce_metal"], hidden_faces=["px"], id_name="st3st_sconce_base"))
    up_meshes.append(cyl_mesh(4.87, 11.10, 4.87, 0.045, 0.068, 0.14, uv=uvs["sconce_glass"], segs=10, id_name="st3st_sconce_shade"))

    up_meshes.append(wall_mesh(5.008, 7.02, 1.242, 7.02, 6.80, y_wall_top, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st3st_wall_south_upper"))
    up_meshes.append(wall_mesh(1.25, 4.30, 5.008, 4.30, 5.10, y_wall_top, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st3st_wall_north"))
    # West penthouse interior wall (solid beside doorway Z=5.50..7.02; doorway Z=4.30..5.50 open Y=10.20..12.00 + lintel Y=12.00..12.10!)
    up_meshes.append(wall_mesh(1.25, 7.028, 1.25, 5.50, 10.00, y_wall_top, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st3st_wall_west_penthouse"))
    up_meshes.append(wall_mesh(1.25, 5.50, 1.25, 4.292, 12.00, y_wall_top, texture=tex["stair_wall_cool"], tile_size=[1.6, 2.0], facing="right", id_name="st3st_door_lintel"))

    # Small white wall light switch on North wall near top of Flight 2 (matching Photo 2!)
    add_wall_switch_3d(
        up_meshes, 1.78, 11.15, 4.30, facing="+z",
        white_uv=uvs["switch_white"], bevel_uv=uvs["switch_bevel"], dark_uv=uvs["dark_steel"],
        with_outlet=False, switch_count=1, prefix="st3st_top_sw",
    )

    # Full-width Glowing Translucent Cyan X-Lite Polycarbonate Skylight Roof (Y=12.10) + 3D Dark Steel Rafter Grid (Photos 1 & 2!)
    up_meshes.append(ceiling_quad(1.23, 4.28, 5.02, 7.04, y_sky, uv=uvs["skylight_polycarb"], id_name="st3st_skylight"))
    for mx in (1.55, 1.95, 2.35, 2.75, 3.15, 3.55, 3.95, 4.35, 4.75):
        up_meshes.append(box_mesh(mx - 0.022, y_sky - 0.056, 4.30, mx + 0.022, y_sky, 7.02, uv=uvs["skylight_mullion"], hidden_faces=["py", "nz", "pz"], id_name=f"sky_bar_x_{int(mx*100)}"))
    for mz in (4.85, 5.45, 6.05, 6.60):
        up_meshes.append(box_mesh(1.25, y_sky - 0.044, mz - 0.024, 5.00, y_sky, mz + 0.024, uv=uvs["skylight_mullion"], hidden_faces=["py", "nx", "px"], id_name=f"sky_bar_z_{int(mz*100)}"))

    stair_up_base = {k: v for k, v in bp_up.items() if k != "note"}
    stair_up = {
        **stair_up_base,
        "displayName": "Cầu thang Tầng 3 → Sân Thượng",
        "targetFloorId": "san-thuong",
        "skylightRoofY": y_sky,
        "ramps": [
            {
                "id": "cauthang-3-st-flight1",
                "minX": 1.25,
                "maxX": 4.0,
                "minZ": 5.9,
                "maxZ": 7.1,
                "yStart": 6.8,
                "yEnd": 8.5,
                "axis": "x",
                "direction": 1,
                "sourceFloorId": "tang3",
                "targetFloorId": "san-thuong",
            },
            {
                "id": "cauthang-3-st-mid",
                "minX": 4.0,
                "maxX": 5.0,
                "minZ": 4.3,
                "maxZ": 7.1,
                "yStart": 8.5,
                "yEnd": 8.5,
                "axis": "x",
                "direction": 1,
                "sourceFloorId": "tang3",
                "targetFloorId": "san-thuong",
            },
            {
                "id": "cauthang-3-st-flight2",
                "minX": 1.25,
                "maxX": 4.0,
                "minZ": 4.3,
                "maxZ": 5.5,
                "yStart": 8.5,
                "yEnd": 10.2,
                "axis": "x",
                "direction": -1,
                "sourceFloorId": "tang3",
                "targetFloorId": "san-thuong",
            },
        ],
        "atlas": assets["atlasUrl"],
        "meshes": up_meshes,
        "cutouts": [],
        "colliders": [
            aabb(1.13, 5.50, 1.27, 7.12, y0=10.00, y1=12.10, id_name="col_st3st_west_penthouse"),
        ],
    }

    return [stair_down, stair_up]


# ---------------------------------------------------------------------------
# Main orchestrator
# ---------------------------------------------------------------------------


def build_floor3() -> Dict[str, Any]:
    bp = json.loads(BLUEPRINT_PATH.read_text(encoding="utf-8"))
    bp_floor3 = next(fl for fl in bp["floors"] if fl["id"] == "tang3")
    bp_rooms = {rm["id"]: rm for rm in bp_floor3["rooms"]}

    assets_by_id = build_clean_floor3_assets()

    rooms = [
        build_sanh_sau_kho_mo(bp_rooms["sanh-sau-kho-mo-t3"], assets_by_id["sanh-sau-kho-mo-t3"]),
        build_nha_ve_sinh_t3(bp_rooms["nha-ve-sinh-t3"], assets_by_id["nha-ve-sinh-t3"]),
        build_hanh_lang_t3(bp_rooms["hanh-lang-cau-thang-t3"], assets_by_id["hanh-lang-cau-thang-t3"]),
        build_phong_hoc_dev3(bp_rooms["phong-hoc-dev-3"], assets_by_id["phong-hoc-dev-3"]),
        build_phong_lam_viec_truoc_t3(bp_rooms["phong-lam-viec-truoc-t3"], assets_by_id["phong-lam-viec-truoc-t3"]),
    ]

    stairs = build_floor3_stairs(bp_floor3["stairs"], assets_by_id["cauthang-3-st"])

    floor3_spec: Dict[str, Any] = {
        "id": bp_floor3["id"],
        "folderName": bp_floor3["folderName"],
        "displayName": bp_floor3["displayName"],
        "elevationY": bp_floor3["elevationY"],
        "ceilingHeight": bp_floor3["ceilingHeight"],
        "slabThickness": bp_floor3.get("slabThickness", 0.2),
        "spawn": rooms[2]["spawn"],
        "rooms": rooms,
        "stairs": stairs,
        "colliders": [],
    }

    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)
    out_manifest = MANIFESTS_DIR / "floor-3.json"
    out_manifest.write_text(
        json.dumps(floor3_spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"\nWrote Floor 3 manifest fragment -> {out_manifest}")
    return floor3_spec


if __name__ == "__main__":
    build_floor3()

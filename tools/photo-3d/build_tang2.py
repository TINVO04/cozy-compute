#!/usr/bin/env python3
"""
Floor 2 & Staircase 2->3 Photo-3D Asset Builder for Cozy Compute `/tour`.

Hybrid Real-Photo + Clean Orthographic Color-Matched 3D Pipeline:
- Executes saved 4-corner OpenCV homography JSON specs (`tools/photo-3d/rooms/tang2/*.json`
  and `tools/photo-3d/rooms/cauthang/cauthang-2-3.json`) to preserve crisp front-on iconic
  photo graphics (WC 2 blue VietProDev hygiene poster, wooden round WC plaque, orchid floral
  ceramic tile band, floral mirror border, green floral doormat, real marble veins).
- Cleanly synthesizes straight, orthographic, real-photo-palette-matched textures (zero skew,
  zero oblique lens warp, zero mottled JPEG clouds) + true 3D geometry for all doors, turned
  mahogany staircase balusters/handrails/newel posts, protruding 3D CB breaker box & switches,
  3D Panasonic AC, 3D barred windows, 3D WC fixtures, 3D wall fan, and classroom desks/chairs.
- Outputs all WebP assets (<= 2048px, < 8 MB/room) into `apps/web/public/tour/tang2/**` and
  `apps/web/public/tour/cauthang/tang2-3/**`, and emits `tools/photo-3d/manifests/floor-2.json`.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import lib_homography as lh  # noqa: E402

PUBLIC_TOUR_DIR = REPO_ROOT / "apps" / "web" / "public" / "tour"
ROOMS_DIR = TOOLS_DIR / "rooms"
MANIFEST_OUT = TOOLS_DIR / "manifests" / "floor-2.json"
BLUEPRINT_PATH = TOOLS_DIR / "blueprint_spec.json"

F2_Y = 3.4
F2_CEIL = 6.6
F3_Y = 6.8
MID_Y = 5.1
WC2_CEIL = 6.1

# Exact palette anchors sampled from real vietdevpro/tang2 & cauthang photos (BGR order for OpenCV)
PLASTER_WARM_BGR = (209, 217, 220)       # Natural warm pearl-alabaster (#DCD9D1) for living/classroom spaces
PLASTER_COOL_BGR = (206, 208, 201)       # Authentic cool pearl plaster grey-sage (#C9D0CE) for stairwell & corridor
CEIL_WARM_BGR = (219, 226, 229)          # Soft warm matte alabaster ceiling (#E5E2DB) for living/classroom
CEIL_COOL_BGR = (218, 220, 214)          # Authentic cool matte plaster ceiling (#D6DCDA) for corridor
SOFFIT_COOL_BGR = (203, 206, 199)        # Matte concrete stair soffit plaster (#C7CECB) cleanly separating from walls
PLASTER_WALL_BGR = PLASTER_COOL_BGR      # Default architectural wall plaster anchor
PLASTER_CEIL_BGR = CEIL_WARM_BGR         # Default ceiling anchor
MINT_TEAL_BGR = (162, 170, 108)          # Classroom 2 iconic mint-teal ceiling & cove (#6CAAA2)
MAHOGANY_DARK_BGR = (22, 38, 86)         # Rich reddish-dark mahogany wood (#562616)
MAHOGANY_LIGHT_BGR = (34, 58, 120)       # Mahogany grain highlight (#783A22)
WHITE_MELAMINE_BGR = (242, 244, 243)     # Spotless glossy white classroom table top (#F3F4F2)
WHITE_ALUM_BGR = (236, 238, 237)         # Crisp white aluminum frame & door rails (#EDE EED)
DARK_ALUM_BGR = (46, 42, 39)             # Matte charcoal-black aluminum door frame (#272A2E)
CHROME_BGR = (212, 207, 201)             # Brushed stainless chrome (#C9CFD4)
PORCELAIN_WHITE_BGR = (245, 246, 245)    # Gleaming white sanitary porcelain (#F5F6F5)
CHAIR_BLACK_BGR = (38, 35, 33)           # Matte charcoal-black mesh/leather chair (#212326)
AC_IVORY_BGR = (217, 229, 236)           # Panasonic warm ivory casing (#ECE5D9)
FROSTED_GLASS_BGR = (218, 226, 221)      # Clean pale frosted glass (#DDE2DA)
SHOWER_GLASS_BGR = (214, 218, 198)       # Translucent pale aqua tempered glass


def _r(v: float) -> float:
    return round(float(v), 4)


# ---------------------------------------------------------------------------
# Clean Orthographic Real-Palette Texture Generators (Zero Skew / Zero Blotch)
# ---------------------------------------------------------------------------


def _blur_wrap(arr: np.ndarray, ksize: int, sigma: float) -> np.ndarray:
    """Periodic toroidal Gaussian blur (100% seamless tiling across borders)."""
    pad = max(2, ksize // 2 + 2)
    padded = np.pad(arr, ((pad, pad), (pad, pad)), mode="wrap")
    blurred = cv2.GaussianBlur(padded, (ksize, ksize), sigma)
    return blurred[pad:-pad, pad:-pad]


def make_smooth_plaster(
    w: int, h: int, base_bgr: Tuple[int, int, int], noise_amp: float = 2.2, seed: int = 11
) -> np.ndarray:
    """Clean, uniform matte architectural surface with toroidal micro-grain (zero blotches)."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    grain = rng.normal(0.0, noise_amp, (h, w)).astype(np.float32)
    grain = _blur_wrap(grain, 3, 0.6)
    return np.clip(img + grain[:, :, None], 0, 255).astype(np.uint8)


def make_realistic_plaster(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int],
    *,
    vertical_shading: bool = True,
    warm_bounce: bool = False,
    grain_amp: float = 2.8,
    seed: int = 11,
) -> np.ndarray:
    """
    Realistic Vietnamese matte roller-painted interior plaster texture (seamless in X,
    toroidal in Y when vertical_shading=False).
    - Authentic ultra-fine matte emulsion roller micro-grain (+-2.5..3.5 RGB stucco speckle)
    - Strictly zero low-frequency blotches (high-pass filtered roller nap)
    - Optional subtle vertical bounce-light gradient + delicate cornice & baseboard contact shadow
      (image row y=0 -> wall top / cornice, row y=h-1 -> wall bottom / baseboard or wainscot cap).
    """
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)

    # Layer 1: fine mineral chalk dust (1px matte finish)
    fine_dust = rng.normal(0.0, grain_amp * 0.42, (h, w)).astype(np.float32)

    # Layer 2: matte paint roller-nap stipple (2-3px isotropic stucco grain, toroidal wrap)
    stipple = rng.normal(0.0, grain_amp * 0.92, (h, w)).astype(np.float32)
    stipple = _blur_wrap(stipple, 3, 0.72)

    # Layer 3: strictly high-pass subtle roller micro-relief (4-6px, zero low-frequency clouds!)
    half_h, half_w = max(8, h // 2), max(8, w // 2)
    nap_lo = rng.normal(0.0, grain_amp * 0.65, (half_h, half_w)).astype(np.float32)
    nap = cv2.resize(nap_lo, (w, h), interpolation=cv2.INTER_LINEAR)
    nap = nap - _blur_wrap(nap, 15, 3.2)

    # Tiny per-channel mineral variation so grain feels organic rather than monochrome noise
    chroma = rng.normal(0.0, 0.45, (h, w, 3)).astype(np.float32)
    luma_grain = (fine_dust + stipple + nap)[:, :, None]
    img += luma_grain + chroma

    if vertical_shading:
        # t = 0.0 at top (ceiling cornice), t = 1.0 at bottom (baseboard / wainscot cap)
        t = np.linspace(0.0, 1.0, h, dtype=np.float32)

        # Gentle architectural bounce-light profile (harmonizes with FloorBuilder vertex AO):
        # slightly brighter/warmer upper wall, soft lower-wall falloff
        bounce = 1.014 - 0.036 * np.power(t, 1.25)

        # Delicate ceiling cornice contact shadow (top ~4.5% of height)
        cornice_ao = 1.0 - 0.055 * np.exp(-t / 0.016) - 0.028 * np.exp(-t / 0.004)

        # Delicate baseboard / wainscot cap contact shadow (bottom ~4.5% of height)
        base_ao = 1.0 - 0.060 * np.exp(-(1.0 - t) / 0.017) - 0.030 * np.exp(-(1.0 - t) / 0.004)

        v_mult = (bounce * cornice_ao * base_ao)[:, None, None]
        img *= v_mult

        # Ultra-subtle vertical temperature shift (warm upper ceiling bounce -> neutral/cool lower corner)
        if warm_bounce:
            tint_top = np.array([-0.8, 0.4, 1.4], dtype=np.float32)
            tint_bot = np.array([0.5, -0.2, -0.8], dtype=np.float32)
        else:
            tint_top = np.array([-0.3, 0.5, 0.8], dtype=np.float32)
            tint_bot = np.array([0.9, 0.1, -0.7], dtype=np.float32)
        tint = tint_top[None, None, :] * (1.0 - t[:, None, None]) + tint_bot[None, None, :] * t[:, None, None]
        img += tint

    return np.clip(img, 0, 255).astype(np.uint8)


def make_woodgrain(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int] = MAHOGANY_DARK_BGR,
    hi_bgr: Tuple[int, int, int] = MAHOGANY_LIGHT_BGR,
    vertical: bool = True,
    seed: int = 23,
) -> np.ndarray:
    """Straight orthographic mahogany woodgrain texture (zero skew, zero stripes)."""
    rng = np.random.default_rng(seed)
    axis_len = w if vertical else h
    along_len = h if vertical else w
    # Smooth 1D fiber bands along grain direction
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


def make_raised_panel_wood_door(w: int = 384, h: int = 768) -> np.ndarray:
    """Straight orthographic 4-panel mahogany wooden door (zero oblique distortion, zero baked handle)."""
    img = make_woodgrain(w, h, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=31).astype(np.float32)
    # Horizontal top/middle/bottom rails with slightly warmer cross-grain tint
    rails = [(0, int(h * 0.09)), (int(h * 0.56), int(h * 0.65)), (int(h * 0.89), h)]
    horiz = make_woodgrain(w, h, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=False, seed=37).astype(np.float32)
    margin_x = int(w * 0.11)
    for y0, y1 in rails:
        img[y0:y1, margin_x : w - margin_x] = horiz[y0:y1, margin_x : w - margin_x] * 0.96

    # 4 recessed beveled architectural panels (2 tall upper + 2 lower)
    panels = [
        (int(w * 0.14), int(h * 0.11), int(w * 0.46), int(h * 0.54)),
        (int(w * 0.54), int(h * 0.11), int(w * 0.86), int(h * 0.54)),
        (int(w * 0.14), int(h * 0.67), int(w * 0.46), int(h * 0.87)),
        (int(w * 0.54), int(h * 0.67), int(w * 0.86), int(h * 0.87)),
    ]
    for x0, y0, x1, y1 in panels:
        # Outer dark recess groove
        cv2.rectangle(img, (x0, y0), (x1, y1), (12, 22, 52), 4)
        # Beveled highlight (top & left) and shadow (bottom & right)
        cv2.line(img, (x0 + 5, y0 + 5), (x1 - 5, y0 + 5), (48, 76, 142), 3)
        cv2.line(img, (x0 + 5, y0 + 5), (x0 + 5, y1 - 5), (44, 70, 134), 3)
        cv2.line(img, (x0 + 5, y1 - 5), (x1 - 5, y1 - 5), (14, 24, 54), 3)
        cv2.line(img, (x1 - 5, y0 + 5), (x1 - 5, y1 - 5), (14, 24, 54), 3)
        # Inner raised panel face
        inset = 13
        img[y0 + inset : y1 - inset, x0 + inset : x1 - inset] *= 1.08
        cv2.rectangle(img, (x0 + inset, y0 + inset), (x1 - inset, y1 - inset), (20, 34, 74), 2)

    return np.clip(img, 0, 255).astype(np.uint8)


def make_speckled_granite(w: int = 512, h: int = 512, seed: int = 41) -> np.ndarray:
    """Clean seamless dark-grey & white speckled Vietnamese granite matching stair photos."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), (96, 98, 92), dtype=np.float32)
    # Multi-scale crystalline speckles (dark biotite, white feldspar, medium quartz)
    for scale, weight in ((1, 32.0), (2, 24.0), (4, 14.0)):
        sw, sh = max(4, w // scale), max(4, h // scale)
        n = rng.normal(0.0, weight, (sh, sw, 1)).astype(np.float32)
        n = cv2.resize(n, (w, h), interpolation=cv2.INTER_NEAREST if scale == 1 else cv2.INTER_LINEAR)
        base += n[:, :, None]
    # Crisp bright quartz & dark mineral flecks
    flecks_hi = rng.random((h, w)) > 0.87
    flecks_lo = rng.random((h, w)) > 0.85
    base[flecks_hi] += np.array([42, 44, 42], dtype=np.float32)
    base[flecks_lo] -= np.array([38, 38, 36], dtype=np.float32)
    return np.clip(base, 28, 220).astype(np.uint8)


def make_marble_floor_grid(real_marble_tile: np.ndarray, tiles_per_side: int = 2) -> np.ndarray:
    """Enhances real rectified beige marble with crisp straight 60x60cm porcelain grout lines."""
    tile = real_marble_tile.copy()
    h, w = tile.shape[:2]
    grout_col = (146, 154, 162)
    step_x = w // tiles_per_side
    step_y = h // tiles_per_side
    for k in range(tiles_per_side):
        gx = k * step_x
        gy = k * step_y
        cv2.line(tile, (gx, 0), (gx, h - 1), grout_col, 2)
        cv2.line(tile, (0, gy), (w - 1, gy), grout_col, 2)
    return tile


def make_wainscot_with_cap(real_marble_patch: np.ndarray, w: int = 512, h: int = 512) -> np.ndarray:
    """Clean dark grey-brown veined marble wainscoting with crisp straight horizontal cap molding at top."""
    body = cv2.resize(real_marble_patch, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    # Crisp straight 24px horizontal beveled marble cap molding along the top (Y=0..24)
    cap_h = 26
    cap_col = np.array([138, 142, 146], dtype=np.float32)
    for y in range(cap_h):
        shade = 1.12 if y < 6 else (0.98 if y < 18 else 0.78)
        body[y, :, :] = body[y, :, :] * 0.35 + cap_col * shade * 0.65
    cv2.line(body, (0, cap_h), (w - 1, cap_h), (64, 66, 70), 2)
    # Subtle straight vertical marble slab joint in middle
    cv2.line(body, (w // 2, cap_h), (w // 2, h - 1), (78, 80, 84), 1)
    return np.clip(body, 0, 255).astype(np.uint8)


def make_corridor_beige_tiles(w: int = 512, h: int = 512, seed: int = 53) -> np.ndarray:
    """Clean glossy horizontal cream-beige ceramic corridor wall tiles (30x60cm)."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), (192, 200, 206), dtype=np.float32)
    # Soft horizontal travertine stone veins
    vein = rng.normal(0.0, 5.5, (h // 2, w // 4)).astype(np.float32)
    vein = cv2.GaussianBlur(vein, (21, 5), 0)
    vein = cv2.resize(vein, (w, h), interpolation=cv2.INTER_LINEAR)
    img += vein[:, :, None]
    # Crisp horizontal tile rows (4 rows per 1.25m -> ~31cm tall tiles)
    rows = 4
    row_h = h // rows
    for r in range(rows):
        y = r * row_h
        cv2.line(img, (0, y), (w - 1, y), (156, 162, 166), 2)
        cv2.line(img, (0, min(h - 1, y + 2)), (w - 1, min(h - 1, y + 2)), (214, 220, 224), 1)
    # Vertical tile joint
    cv2.line(img, (w // 2, 0), (w // 2, h - 1), (160, 166, 170), 2)
    # Top slim beige cap trim
    img[:14, :] = img[:14, :] * 0.5 + np.array([216, 222, 226], dtype=np.float32) * 0.5
    cv2.line(img, (0, 14), (w - 1, 14), (146, 152, 156), 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_class_molding_panel(w: int = 512, h: int = 768) -> np.ndarray:
    """Razor-sharp orthographic warm pearl-alabaster decorative double-beveled wall molding panel (Classroom 2)."""
    img = make_realistic_plaster(
        w, h, PLASTER_WARM_BGR, vertical_shading=True, warm_bounce=True, grain_amp=2.6, seed=61
    ).astype(np.float32)
    # Outer architectural raised frame
    ox0, oy0, ox1, oy1 = int(w * 0.10), int(h * 0.08), int(w * 0.90), int(h * 0.92)
    # Soft warm-taupe drop shadow outside right & bottom
    cv2.line(img, (ox0 + 4, oy1 + 4), (ox1 + 4, oy1 + 4), (170, 178, 181), 6)
    cv2.line(img, (ox1 + 4, oy0 + 4), (ox1 + 4, oy1 + 4), (170, 178, 181), 6)
    # Bright warm-alabaster outer molding rib
    cv2.rectangle(img, (ox0, oy0), (ox1, oy1), (224, 231, 234), 14)
    cv2.line(img, (ox0 - 7, oy0 - 7), (ox1 + 7, oy0 - 7), (235, 241, 244), 3)
    cv2.line(img, (ox0 - 7, oy0 - 7), (ox0 - 7, oy1 + 7), (233, 239, 242), 3)
    cv2.line(img, (ox0 - 7, oy1 + 7), (ox1 + 7, oy1 + 7), (178, 186, 189), 3)
    cv2.line(img, (ox1 + 7, oy0 - 7), (ox1 + 7, oy1 + 7), (178, 186, 189), 3)
    # Inner stepped groove & second molding frame
    ix0, iy0, ix1, iy1 = ox0 + 26, oy0 + 26, ox1 - 26, oy1 - 26
    cv2.rectangle(img, (ix0, iy0), (ix1, iy1), (186, 194, 197), 4)
    cv2.rectangle(img, (ix0 + 5, iy0 + 5), (ix1 - 5, iy1 - 5), (222, 229, 232), 4)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_navy_curtain_pleats(w: int = 512, h: int = 512, folds: int = 7) -> np.ndarray:
    """Rich deep dark-navy vertical pleated blackout curtain matching Classroom 2 photo."""
    xs = np.linspace(0.0, folds * 2.0 * math.pi, w, dtype=np.float32)
    wave = 0.5 + 0.5 * np.sin(xs)
    # Sharpen crease valleys slightly for realistic heavy blackout fabric drape
    fold_shade = np.power(wave, 0.82)
    # Subtle vertical ambient falloff (slightly brighter near top light)
    ys = np.linspace(1.06, 0.88, h, dtype=np.float32)[:, None]
    shade = fold_shade[None, :] * ys
    dark_bgr = np.array([42, 27, 20], dtype=np.float32)   # Deep navy shadow (#141B2A)
    lit_bgr = np.array([92, 66, 52], dtype=np.float32)    # Navy ridge highlight (#34425C)
    img = dark_bgr * (1.0 - shade[:, :, None]) + lit_bgr * shade[:, :, None]
    rng = np.random.default_rng(71)
    weave = rng.normal(0.0, 2.0, (h, w, 1)).astype(np.float32)
    return np.clip(img + weave, 0, 255).astype(np.uint8)


def make_grey_curtain_pleats(w: int = 256, h: int = 512, folds: int = 5) -> np.ndarray:
    """Clean cool-grey vertical pleated blackout curtain matching Phòng trống photo."""
    xs = np.linspace(0.0, folds * 2.0 * math.pi, w, dtype=np.float32)
    wave = 0.5 + 0.5 * np.sin(xs)
    fold_shade = np.power(wave, 0.85)
    dark_bgr = np.array([96, 92, 88], dtype=np.float32)
    lit_bgr = np.array([162, 158, 153], dtype=np.float32)
    img = dark_bgr * (1.0 - fold_shade[None, :, None]) + lit_bgr * fold_shade[None, :, None]
    # Top grommet eyelet rings along top 36px
    for k in range(folds):
        cx = int((k + 0.5) * w / folds)
        cv2.circle(img, (cx, 22), 9, (195, 198, 202), 3)
        cv2.circle(img, (cx, 22), 5, (72, 74, 78), -1)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_ac_panasonic_front(w: int = 512, h: int = 192) -> np.ndarray:
    """Clean orthographic Panasonic split AC indoor unit front casing."""
    img = np.full((h, w, 3), AC_IVORY_BGR, dtype=np.float32)
    # Soft cylindrical top-to-bottom curvature shading
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    curve = 1.04 - 0.14 * np.power(ys, 1.4)
    img *= curve
    # Crisp horizontal intake/panel groove & lower outlet flap line
    cv2.line(img, (8, int(h * 0.62)), (w - 8, int(h * 0.62)), (158, 166, 172), 3)
    cv2.line(img, (8, int(h * 0.66)), (w - 8, int(h * 0.66)), (236, 242, 246), 2)
    # Recessed lower vent strip
    cv2.rectangle(img, (16, int(h * 0.74)), (w - 16, h - 10), (74, 78, 82), -1)
    for lx in range(28, w - 24, 18):
        cv2.line(img, (lx, int(h * 0.76)), (lx, h - 12), (112, 116, 120), 2)
    cv2.line(img, (16, int(h * 0.85)), (w - 16, int(h * 0.85)), (168, 174, 178), 3)
    # Crisp "Panasonic" logo right-of-center & tiny green/amber status indicator
    cv2.putText(img, "Panasonic", (int(w * 0.56), int(h * 0.48)), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (72, 74, 78), 2, cv2.LINE_AA)
    cv2.circle(img, (int(w * 0.86), int(h * 0.45)), 4, (96, 182, 92), -1)
    cv2.rectangle(img, (2, 2), (w - 3, h - 3), (170, 176, 182), 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_wc_ribbed_tile_band(
    w: int, h: int, base_bgr: Tuple[int, int, int], rows: int, seed: int = 81
) -> np.ndarray:
    """Clean straight horizontal-ribbed ceramic WC wall tiles matching nhavesinh2.jpg."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    # Horizontal ribbed wave pattern (signature of VietProDev WC 2 ceramic tiles)
    ys = np.arange(h, dtype=np.float32)
    ribs = 7.5 * np.sin(ys * 2.0 * math.pi / 16.0) + 3.0 * np.sin(ys * 2.0 * math.pi / 7.0)
    img += ribs[:, None, None]
    # Subtle natural ceramic glaze variation
    glaze = rng.normal(0.0, 2.2, (h // 4, w // 4, 1)).astype(np.float32)
    glaze = cv2.resize(glaze, (w, h), interpolation=cv2.INTER_LINEAR)
    img += glaze[:, :, None]
    # Crisp straight 30x60cm horizontal & vertical grout joints
    grout = tuple(max(40, c - 34) for c in base_bgr)
    row_h = max(16, h // max(1, rows))
    for r in range(rows):
        gy = r * row_h
        cv2.line(img, (0, gy), (w - 1, gy), grout, 2)
    for c in range(2):
        gx = c * (w // 2)
        cv2.line(img, (gx, 0), (gx, h - 1), grout, 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_wc_woodstrip_floor(w: int = 512, h: int = 512, strips: int = 12, seed: int = 91) -> np.ndarray:
    """Clean straight parallel wood-grain ceramic strip floor tiles (oriented along +X)."""
    rng = np.random.default_rng(seed)
    palette = [
        (146, 168, 186),
        (164, 185, 202),
        (134, 155, 174),
        (156, 177, 194),
        (170, 190, 207),
    ]
    img = np.zeros((h, w, 3), dtype=np.float32)
    strip_h = h / float(strips)
    for s in range(strips):
        y0 = int(round(s * strip_h))
        y1 = int(round((s + 1) * strip_h))
        col = np.array(palette[s % len(palette)], dtype=np.float32)
        grain = make_woodgrain(w, max(4, y1 - y0), tuple(int(c * 0.92) for c in col), tuple(min(255, int(c * 1.07)) for c in col), vertical=False, seed=seed + s)
        img[y0:y1, :, :] = grain
        cv2.line(img, (0, y0), (w - 1, y0), (118, 134, 146), 2)
    # Cross tile joint every 60cm (half width)
    cv2.line(img, (w // 2, 0), (w // 2, h - 1), (124, 138, 150), 2)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_wc_drop_ceiling_grid(w: int = 512, h: int = 512) -> np.ndarray:
    """Clean 60x60cm patterned white suspended gypsum drop ceiling grid (WC 2)."""
    img = make_smooth_plaster(w, h, (224, 228, 226), noise_amp=2.5, seed=97).astype(np.float32)
    rng = np.random.default_rng(98)
    # Subtle soft floral/acoustic dimple pattern on white gypsum tiles
    for _ in range(140):
        px = int(rng.integers(12, w - 12))
        py = int(rng.integers(12, h - 12))
        cv2.circle(img, (px, py), int(rng.integers(3, 7)), (212, 216, 214), -1)
    # Crisp 3x3 T-bar metal suspension grid (representing 1.8m x 1.8m = 3x3 60cm tiles)
    step = w // 3
    for i in range(3):
        p = i * step
        cv2.line(img, (p, 0), (p, h - 1), (174, 178, 178), 4)
        cv2.line(img, (0, p), (w - 1, p), (174, 178, 178), 4)
        cv2.line(img, (min(w - 1, p + 2), 0), (min(w - 1, p + 2), h - 1), (242, 244, 244), 1)
        cv2.line(img, (0, min(h - 1, p + 2)), (w - 1, min(h - 1, p + 2)), (242, 244, 244), 1)
    return np.clip(img, 0, 255).astype(np.uint8)


def make_daylight_window_glass(w: int = 256, h: int = 384) -> np.ndarray:
    """Clean bright outdoor daylight sky/haze gradient behind 3D window bars/mullions."""
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    top_bgr = np.array([252, 247, 238], dtype=np.float32)
    mid_bgr = np.array([250, 252, 252], dtype=np.float32)
    bot_bgr = np.array([232, 238, 240], dtype=np.float32)
    img = np.where(ys < 0.55, top_bgr * (1 - ys / 0.55) + mid_bgr * (ys / 0.55), mid_bgr * (1 - (ys - 0.55) / 0.45) + bot_bgr * ((ys - 0.55) / 0.45))
    return np.clip(np.broadcast_to(img, (h, w, 3)), 0, 255).astype(np.uint8)


def make_led_panel(w: int = 128, h: int = 128, bg_bgr: Tuple[int, int, int] = PLASTER_CEIL_BGR) -> np.ndarray:
    """Crisp circular recessed ceiling LED downlight fixture."""
    img = np.full((h, w, 3), bg_bgr, dtype=np.uint8)
    cx, cy = w // 2, h // 2
    r_out = int(min(w, h) * 0.44)
    r_in = int(min(w, h) * 0.36)
    cv2.circle(img, (cx, cy), r_out, (200, 204, 204), -1, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r_out, (162, 166, 166), 2, cv2.LINE_AA)
    cv2.circle(img, (cx, cy), r_in, (254, 254, 252), -1, cv2.LINE_AA)
    return img


def make_drawer_front(w: int = 192, h: int = 256) -> np.ndarray:
    """Clean white 3-drawer rolling teacher desk pedestal front."""
    img = np.full((h, w, 3), WHITE_MELAMINE_BGR, dtype=np.uint8)
    cv2.rectangle(img, (2, 2), (w - 3, h - 3), (195, 198, 198), 2)
    for k in range(3):
        y0 = 10 + k * 78
        y1 = y0 + 70
        cv2.rectangle(img, (10, y0), (w - 10, y1), (206, 210, 210), 2)
        # Sleek brushed chrome horizontal drawer pull
        cv2.rectangle(img, (w // 2 - 26, y0 + 14), (w // 2 + 26, y0 + 21), (150, 156, 160), -1)
    return img


def make_lavabo_pedestal_front(w: int = 192, h: int = 256) -> np.ndarray:
    """Clean gleaming white porcelain pedestal with crisp orthographic BASICS BS 201 sticker."""
    img = np.full((h, w, 3), PORCELAIN_WHITE_BGR, dtype=np.uint8)
    # Subtle vertical porcelain cylinder shading
    xs = np.linspace(-1.0, 1.0, w, dtype=np.float32)
    shade = (1.0 - 0.12 * xs * xs)[None, :, None]
    img = np.clip(img.astype(np.float32) * shade, 0, 255).astype(np.uint8)
    # Crisp rectangular BASICS BS 201 ceramic manufacturer label
    cv2.rectangle(img, (44, 34), (148, 92), (38, 42, 46), -1)
    cv2.rectangle(img, (44, 34), (148, 52), (96, 118, 132), -1)
    cv2.putText(img, "BASICS", (50, 47), cv2.FONT_HERSHEY_SIMPLEX, 0.36, (20, 24, 28), 1, cv2.LINE_AA)
    cv2.putText(img, "BS 201", (105, 47), cv2.FONT_HERSHEY_SIMPLEX, 0.33, (20, 24, 28), 1, cv2.LINE_AA)
    cv2.putText(img, "CERAMIC", (60, 77), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (220, 224, 224), 1, cv2.LINE_AA)
    return img


def make_toilet_lid_front(w: int = 256, h: int = 320) -> np.ndarray:
    """Clean orthographic raised white porcelain toilet seat & lid front face."""
    img = np.full((h, w, 3), PORCELAIN_WHITE_BGR, dtype=np.uint8)
    cx, cy = w // 2, int(h * 0.50)
    # Outer white oval seat contour
    cv2.ellipse(img, (cx, cy), (int(w * 0.43), int(h * 0.44)), 0, 0, 360, (210, 214, 214), 4, cv2.LINE_AA)
    # Recessed inner oval ring shadow
    cv2.ellipse(img, (cx, cy + 4), (int(w * 0.27), int(h * 0.30)), 0, 0, 360, (232, 236, 236), -1, cv2.LINE_AA)
    cv2.ellipse(img, (cx, cy + 4), (int(w * 0.27), int(h * 0.30)), 0, 0, 360, (186, 192, 192), 3, cv2.LINE_AA)
    # Tiny dark inspection sticker at top inner lid (signature detail from nhavesinh2.jpg)
    cv2.rectangle(img, (cx - 16, int(h * 0.24)), (cx + 16, int(h * 0.36)), (42, 46, 50), -1)
    cv2.circle(img, (cx, int(h * 0.29)), 4, (220, 224, 226), -1)
    return img


def make_fan_grille_cutout(size: int = 256) -> np.ndarray:
    """Clean transparent BGRA orthographic circular electric wall fan grille + blades."""
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    cx, cy = size // 2, size // 2
    r_outer = int(size * 0.45)
    # Semi-transparent cool-grey interior blur of spinning/resting plastic blades
    for ang_deg in (20, 140, 260):
        rad = math.radians(ang_deg)
        bx = int(cx + math.cos(rad) * r_outer * 0.48)
        by = int(cy + math.sin(rad) * r_outer * 0.48)
        cv2.ellipse(bgra, (bx, by), (int(r_outer * 0.38), int(r_outer * 0.21)), ang_deg, 0, 360, (185, 194, 192, 215), -1, cv2.LINE_AA)
    # Concentric metal safety cage rings
    for frac, thick in ((1.0, 5), (0.82, 2), (0.64, 2), (0.46, 2), (0.28, 2)):
        cv2.circle(bgra, (cx, cy), int(r_outer * frac), (222, 226, 226, 255), thick, cv2.LINE_AA)
    # Radial spokes
    for k in range(16):
        rad = math.radians(k * 22.5)
        x1 = int(cx + math.cos(rad) * r_outer)
        y1 = int(cy + math.sin(rad) * r_outer)
        cv2.line(bgra, (cx, cy), (x1, y1), (208, 214, 214, 235), 2, cv2.LINE_AA)
    # Center glossy hub cap
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.22), (242, 245, 245, 255), -1, cv2.LINE_AA)
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.22), (168, 174, 174, 255), 2, cv2.LINE_AA)
    cv2.circle(bgra, (cx, cy), int(r_outer * 0.11), (108, 148, 138, 255), -1, cv2.LINE_AA)
    return lh.defringe_rgba(bgra, iterations=4)


# ---------------------------------------------------------------------------
# Geometry Helpers (TourMeshSpec builders)
# ---------------------------------------------------------------------------


def quad_floor(
    x0: float,
    x1: float,
    z0: float,
    z1: float,
    y: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    repeat: Optional[List[float]] = None,
    mid: Optional[str] = None,
    uv_rotation: int = 0,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [
            [_r(x0), _r(y), _r(z0)],
            [_r(x1), _r(y), _r(z0)],
            [_r(x1), _r(y), _r(z1)],
            [_r(x0), _r(y), _r(z1)],
        ],
    }
    if mid:
        m["id"] = mid
    if texture:
        m["texture"] = texture
    if uv:
        m["uv"] = uv
    if tile_size:
        m["tileSize"] = tile_size
    if repeat:
        m["repeat"] = repeat
    if uv_rotation:
        m["uvRotation"] = uv_rotation
    return m


def quad_ceiling(
    x0: float,
    x1: float,
    z0: float,
    z1: float,
    y: float,
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    mid: Optional[str] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [
            [_r(x0), _r(y), _r(z1)],
            [_r(x1), _r(y), _r(z1)],
            [_r(x1), _r(y), _r(z0)],
            [_r(x0), _r(y), _r(z0)],
        ],
    }
    if mid:
        m["id"] = mid
    if texture:
        m["texture"] = texture
    if uv:
        m["uv"] = uv
    if tile_size:
        m["tileSize"] = tile_size
    return m


def wall_spec(
    start: Tuple[float, float],
    end: Tuple[float, float],
    y_min: float,
    y_max: float,
    *,
    facing: str = "left",
    thickness: float = 0.0,
    openings: Optional[List[Dict[str, float]]] = None,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    mid: Optional[str] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "wall",
        "start": [_r(start[0]), _r(start[1])],
        "end": [_r(end[0]), _r(end[1])],
        "yMin": _r(y_min),
        "yMax": _r(y_max),
        "facing": facing,
    }
    if thickness > 0:
        m["thickness"] = _r(thickness)
    if openings:
        m["openings"] = openings
    if texture:
        m["texture"] = texture
    if uv:
        m["uv"] = uv
    if tile_size:
        m["tileSize"] = tile_size
    if mid:
        m["id"] = mid
    return m


def box_bounds(
    bounds: Tuple[float, float, float, float, float, float],
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    face_uvs: Optional[Dict[str, Optional[List[float]]]] = None,
    hidden_faces: Optional[List[str]] = None,
    tile_size: Optional[List[float]] = None,
    rotation_y: Optional[float] = None,
    transparent: bool = False,
    opacity: float = 1.0,
    double_side: bool = False,
    mid: Optional[str] = None,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "box",
        "bounds": [_r(v) for v in bounds],
    }
    if mid:
        m["id"] = mid
    if texture:
        m["texture"] = texture
    if uv:
        m["uv"] = uv
    if face_uvs:
        m["faceUvs"] = face_uvs
    if hidden_faces:
        m["hiddenFaces"] = hidden_faces
    if tile_size:
        m["tileSize"] = tile_size
    if rotation_y is not None:
        m["rotationY"] = _r(rotation_y)
    if transparent:
        m["transparent"] = True
        m["opacity"] = _r(opacity)
    if double_side:
        m["doubleSide"] = True
    return m


def add_door_jamb_frame(
    meshes: List[Dict[str, Any]],
    *,
    axis: str,
    coord: float,
    span_start: float,
    span_end: float,
    y_bot: float,
    y_top: float,
    depth: float,
    frame_w: float,
    uv: List[float],
    prefix: str,
) -> None:
    hd = depth * 0.5
    jamb_top = y_top - frame_w  # Exact butt under lintel -> zero corner Z-fighting
    if axis == "z":
        meshes.append(box_bounds((span_start, y_bot, coord - hd, span_start + frame_w, jamb_top, coord + hd), uv=uv, mid=f"{prefix}-jamb-l"))
        meshes.append(box_bounds((span_end - frame_w, y_bot, coord - hd, span_end, jamb_top, coord + hd), uv=uv, mid=f"{prefix}-jamb-r"))
        meshes.append(box_bounds((span_start, jamb_top, coord - hd, span_end, y_top, coord + hd), uv=uv, mid=f"{prefix}-lintel"))
    else:
        meshes.append(box_bounds((coord - hd, y_bot, span_start, coord + hd, jamb_top, span_start + frame_w), uv=uv, mid=f"{prefix}-jamb-l"))
        meshes.append(box_bounds((coord - hd, y_bot, span_end - frame_w, coord + hd, jamb_top, span_end), uv=uv, mid=f"{prefix}-jamb-r"))
        meshes.append(box_bounds((coord - hd, jamb_top, span_start, coord + hd, y_top, span_end), uv=uv, mid=f"{prefix}-lintel"))


def _clean_stale_webps(out_dir: Path, keep_names: set[str]) -> None:
    if not out_dir.exists():
        return
    for f in out_dir.glob("*.webp"):
        if f.name not in keep_names:
            f.unlink()


# ---------------------------------------------------------------------------
# ROOM 1: Phòng trống Tầng 2 (`phong-trong-tang-2`)
# ---------------------------------------------------------------------------


def build_phong_trong_t2(bp_room: Dict[str, Any]) -> Dict[str, Any]:
    spec_path = ROOMS_DIR / "tang2" / "phong-trong-tang-2.json"
    out_dir = PUBLIC_TOUR_DIR / "tang2" / "phong-trong-tang-2"
    url_prefix = "/tour/tang2/phong-trong-tang-2"
    # Extract real marble floor & wainscoting veins via saved 4-corner homography JSON
    lh.process_room_spec(spec_path, out_dir, url_prefix, REPO_ROOT)

    # Enhance floor marble with crisp 60x60cm porcelain grout lines + clean marble wainscot w/ crisp top cap
    floor_raw = lh.load_image_bgr(out_dir / "floor_marble.webp", use_cache=False)
    lh.save_webp(make_marble_floor_grid(floor_raw, 2), out_dir / "floor_marble.webp", quality=86)

    wainscot_raw = lh.load_image_bgr(out_dir / "wainscot_marble.webp", use_cache=False)
    lh.save_webp(make_wainscot_with_cap(wainscot_raw, 512, 512), out_dir / "wainscot_marble.webp", quality=86)

    # Realistic Vietnamese matte roller-painted warm pearl-alabaster wall plaster (#DCD9D1)
    lh.save_webp(
        make_realistic_plaster(512, 512, PLASTER_WARM_BGR, vertical_shading=True, warm_bounce=True, grain_amp=2.8, seed=101),
        out_dir / "upper_wall.webp",
        quality=86,
    )

    # Pack clean orthographic room atlas
    packer = lh.AtlasPacker(max_size=1536, padding=4, quality=86)
    packer.add_patch("ceiling_plaster", make_realistic_plaster(256, 256, CEIL_WARM_BGR, vertical_shading=False, grain_amp=2.2, seed=102))
    packer.add_patch("window_daylight", make_daylight_window_glass(256, 384))
    packer.add_patch("white_metal", make_smooth_plaster(128, 128, WHITE_ALUM_BGR, 1.2, seed=103))
    packer.add_patch("curtain_grey", make_grey_curtain_pleats(256, 512, folds=5))
    packer.add_patch("ac_front", make_ac_panasonic_front(512, 192))
    packer.add_patch("ac_ivory", make_smooth_plaster(128, 128, AC_IVORY_BGR, 1.0, seed=104))
    packer.add_patch("ac_vent_dark", make_smooth_plaster(128, 64, (64, 68, 72), 1.5, seed=105))
    packer.add_patch("door_dark_alum", make_smooth_plaster(128, 128, DARK_ALUM_BGR, 1.2, seed=106))
    packer.add_patch("door_frosted", make_smooth_plaster(256, 512, FROSTED_GLASS_BGR, 2.0, seed=107))
    packer.add_patch("chrome", make_smooth_plaster(64, 64, CHROME_BGR, 1.0, seed=108))
    atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")
    uvs = atlas_meta["uvs"]

    _clean_stale_webps(out_dir, {"atlas.webp", "floor_marble.webp", "wainscot_marble.webp", "upper_wall.webp"})
    lh.assert_room_budget(out_dir)

    y0 = F2_Y
    y_w = F2_Y + 1.25  # 4.65
    y1 = F2_CEIL       # 6.60

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # Floor & Ceiling
    meshes.append(quad_floor(0.0, 5.0, 0.0, 4.3, y0, texture=f"{url_prefix}/floor_marble.webp", tile_size=[1.2, 1.2], mid="pt-floor"))
    meshes.append(quad_ceiling(0.0, 5.0, 0.0, 4.3, y1, uv=uvs["ceiling_plaster"], mid="pt-ceiling"))

    # Back wall Z=0.0 with window opening X=1.35..2.95, Y=4.35..5.75
    meshes.append(
        wall_spec(
            (0.0, 0.0), (5.0, 0.0), y0, y_w,
            facing="right",
            openings=[{"startDist": 1.35, "endDist": 2.95, "bottomOffset": 0.95, "topOffset": 1.25}],
            texture=f"{url_prefix}/wainscot_marble.webp",
            tile_size=[1.0, 1.25],
            mid="pt-back-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (0.0, 0.0), (5.0, 0.0), y_w, y1,
            facing="right",
            openings=[{"startDist": 1.35, "endDist": 2.95, "bottomOffset": 0.0, "topOffset": 1.10}],
            texture=f"{url_prefix}/upper_wall.webp",
            tile_size=[2.0, 1.95],
            mid="pt-back-upper",
        )
    )

    # True 3D Barred Window on Z=0.0 (crisp daylight glass + 3D white aluminum frame + 6 horizontal security bars!)
    meshes.append(
        {
            "id": "pt-window-glass",
            "kind": "quad",
            "corners": [
                [1.325, 5.775, 0.012],
                [2.975, 5.775, 0.012],
                [2.975, 4.325, 0.012],
                [1.325, 4.325, 0.012],
            ],
            "uv": uvs["window_daylight"],
        }
    )
    # 3D Window outer perimeter frame + center vertical mullion + sill (exact non-overlapping butt joints)
    meshes.append(box_bounds((1.33, 4.33, 0.01, 2.97, 4.38, 0.08), uv=uvs["white_metal"], mid="pt-win-sill"))
    meshes.append(box_bounds((1.33, 5.71, 0.01, 2.97, 5.76, 0.07), uv=uvs["white_metal"], mid="pt-win-head"))
    meshes.append(box_bounds((1.33, 4.38, 0.01, 1.39, 5.71, 0.07), uv=uvs["white_metal"], mid="pt-win-jamb-l"))
    meshes.append(box_bounds((2.91, 4.38, 0.01, 2.97, 5.71, 0.07), uv=uvs["white_metal"], mid="pt-win-jamb-r"))
    meshes.append(box_bounds((2.13, 4.38, 0.015, 2.17, 5.71, 0.058), uv=uvs["white_metal"], mid="pt-win-mullion-c"))
    # 6 real 3D horizontal white security bars spanning the window (14mm clear of mullion front -> zero z-fight)
    for bi in range(6):
        by = 4.54 + bi * 0.20
        meshes.append(box_bounds((1.39, by, 0.026, 2.91, by + 0.018, 0.044), uv=uvs["white_metal"], mid=f"pt-win-bar-{bi}"))

    # 3D White Curtain Rod + brackets + 3D Grey Pleated Curtain gathered on left of window
    meshes.append(
        {
            "id": "pt-curtain-rod",
            "kind": "cylinder",
            "position": [2.10, 5.84, 0.09],
            "radiusTop": 0.015,
            "radiusBottom": 0.015,
            "height": 1.96,
            "radialSegments": 10,
            "rotation": [0.0, 0.0, round(math.pi / 2, 4)],
            "uv": uvs["white_metal"],
        }
    )
    for bx in (1.16, 3.04):
        meshes.append(box_bounds((bx - 0.015, 5.82, 0.01, bx + 0.015, 5.86, 0.10), uv=uvs["white_metal"], mid=f"pt-rod-brk-{int(bx*10)}"))
    # 3D draped pleated grey curtain (5 cylindrical folds matching phongtrongtang2.jpg!)
    for fi in range(5):
        fx = 1.24 + fi * 0.145
        meshes.append(
            {
                "id": f"pt-curtain-fold-{fi}",
                "kind": "cylinder",
                "position": [_r(fx), 5.06, 0.105],
                "radiusTop": 0.068,
                "radiusBottom": 0.074,
                "height": 1.56,
                "radialSegments": 10,
                "uv": uvs["curtain_grey"],
            }
        )

    # True 3D Orthographic Panasonic Split AC Unit above window
    meshes.append(
        box_bounds(
            (1.92, 5.90, 0.01, 2.86, 6.20, 0.24),
            face_uvs={
                "pz": uvs["ac_front"],
                "ny": uvs["ac_vent_dark"],
                "px": uvs["ac_ivory"],
                "nx": uvs["ac_ivory"],
                "py": uvs["ac_ivory"],
                "nz": None,
            },
            mid="pt-ac-panasonic",
        )
    )

    # Side & Front Walls (terminate cleanly at Z=4.24 interior face -> zero overlap w/ stairwell walls)
    meshes.append(wall_spec((0.0, 0.0), (0.0, 4.24), y0, y_w, facing="left", texture=f"{url_prefix}/wainscot_marble.webp", tile_size=[1.0, 1.25], mid="pt-left-wainscot"))
    meshes.append(wall_spec((0.0, 0.0), (0.0, 4.24), y_w, y1, facing="left", texture=f"{url_prefix}/upper_wall.webp", tile_size=[2.0, 1.95], mid="pt-left-upper"))
    meshes.append(wall_spec((5.0, 0.0), (5.0, 4.24), y0, y_w, facing="right", texture=f"{url_prefix}/wainscot_marble.webp", tile_size=[1.0, 1.25], mid="pt-right-wainscot"))
    meshes.append(wall_spec((5.0, 0.0), (5.0, 4.24), y_w, y1, facing="right", texture=f"{url_prefix}/upper_wall.webp", tile_size=[2.0, 1.95], mid="pt-right-upper"))
    meshes.append(
        wall_spec(
            (0.0, 4.24), (5.0, 4.24), y0, y_w,
            facing="left",
            openings=[{"startDist": 0.22, "endDist": 1.08, "bottomOffset": 0.0, "topOffset": 1.25}],
            texture=f"{url_prefix}/wainscot_marble.webp",
            tile_size=[1.0, 1.25],
            mid="pt-front-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (0.0, 4.24), (5.0, 4.24), y_w, y1,
            facing="left",
            openings=[{"startDist": 0.22, "endDist": 1.08, "bottomOffset": 0.0, "topOffset": 0.85}],
            texture=f"{url_prefix}/upper_wall.webp",
            tile_size=[2.0, 1.95],
            mid="pt-front-upper",
        )
    )

    # Crisp 3D Matte-Black Aluminum Doorframe & Open Frosted Glass Door Leaf (non-overlapping joints, clear of jamb)
    add_door_jamb_frame(meshes, axis="z", coord=4.30, span_start=0.22, span_end=1.08, y_bot=y0, y_top=5.50, depth=0.14, frame_w=0.045, uv=uvs["door_dark_alum"], prefix="pt-door")
    door_x = 1.045
    meshes.append(box_bounds((door_x - 0.02, y0, 4.16, door_x + 0.02, 5.45, 4.222), uv=uvs["door_dark_alum"], mid="pt-doorleaf-hinge"))
    meshes.append(box_bounds((door_x - 0.02, y0, 3.40, door_x + 0.02, 5.45, 3.47), uv=uvs["door_dark_alum"], mid="pt-doorleaf-latch"))
    meshes.append(box_bounds((door_x - 0.02, 5.38, 3.47, door_x + 0.02, 5.45, 4.16), uv=uvs["door_dark_alum"], mid="pt-doorleaf-top"))
    meshes.append(box_bounds((door_x - 0.02, y0, 3.47, door_x + 0.02, y0 + 0.07, 4.16), uv=uvs["door_dark_alum"], mid="pt-doorleaf-bot"))
    # Real 3D black lever handle + lock escutcheon on both sides (non-overlapping joints, >= 10mm face separation)
    meshes.append(box_bounds((door_x - 0.028, 4.30, 3.415, door_x + 0.028, 4.49, 3.464), uv=uvs["door_dark_alum"], mid="pt-door-lockplate"))
    meshes.append(box_bounds((door_x - 0.072, 4.42, 3.430, door_x + 0.072, 4.445, 3.452), uv=uvs["door_dark_alum"], mid="pt-door-spindle"))
    meshes.append(box_bounds((door_x - 0.072, 4.42, 3.452, door_x - 0.052, 4.445, 3.55), uv=uvs["door_dark_alum"], mid="pt-door-lever-l"))
    meshes.append(box_bounds((door_x + 0.052, 4.42, 3.452, door_x + 0.072, 4.445, 3.55), uv=uvs["door_dark_alum"], mid="pt-door-lever-r"))
    meshes.append(box_bounds((door_x - 0.008, y0 + 0.07, 3.47, door_x + 0.008, 5.38, 4.16), uv=uvs["door_frosted"], transparent=True, opacity=0.88, mid="pt-doorleaf-glass"))

    # HKT corner plumbing chase (X=4.62..5.00, Z=0.0..0.38)
    meshes.append(box_bounds((4.62, y0, 0.0, 5.0, y_w, 0.38), texture=f"{url_prefix}/wainscot_marble.webp", tile_size=[1.0, 1.25], hidden_faces=["px", "nz", "ny"], mid="pt-hkt-lower"))
    meshes.append(box_bounds((4.62, y_w, 0.0, 5.0, y1, 0.38), texture=f"{url_prefix}/upper_wall.webp", tile_size=[2.0, 1.95], hidden_faces=["px", "nz", "py", "ny"], mid="pt-hkt-upper"))

    colliders.extend([
        {"id": "pt-hkt-col", "minX": 4.62, "maxX": 5.0, "minY": y0, "maxY": y1, "minZ": 0.0, "maxZ": 0.38},
        {"id": "pt-door-leaf-col", "minX": 1.05, "maxX": 1.14, "minY": y0, "maxY": 5.5, "minZ": 3.40, "maxZ": 4.24},
    ])

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", [bp_room["mainPhoto"]]),
        "spawn": bp_room["spawn"],
        "atlas": f"{url_prefix}/atlas.webp",
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }


# ---------------------------------------------------------------------------
# ROOM 2: Sảnh cầu thang & Hành lang Tầng 2 (`hanh-lang-cau-thang-t2`)
# ---------------------------------------------------------------------------


def build_hanh_lang_t2(bp_room: Dict[str, Any]) -> Dict[str, Any]:
    spec_path = ROOMS_DIR / "tang2" / "hanh-lang-cau-thang-t2.json"
    out_dir = PUBLIC_TOUR_DIR / "tang2" / "hanh-lang-cau-thang-t2"
    url_prefix = "/tour/tang2/hanh-lang-cau-thang-t2"
    # Runs 4-corner homography JSON (preserves real green floral stair doormat cutout & beige floor marble)
    res = lh.process_room_spec(spec_path, out_dir, url_prefix, REPO_ROOT)

    # Upgrade floor marble w/ crisp straight 60x60cm grout lines
    floor_raw = lh.load_image_bgr(out_dir / "floor_corridor.webp", use_cache=False)
    lh.save_webp(make_marble_floor_grid(floor_raw, 2), out_dir / "floor_corridor.webp", quality=86)

    # Realistic Vietnamese matte cool pearl grey-sage corridor plaster (#C9D0CE) + glossy beige wall tiles + marble wainscot
    lh.save_webp(
        make_realistic_plaster(512, 512, PLASTER_COOL_BGR, vertical_shading=True, warm_bounce=False, grain_amp=2.9, seed=201),
        out_dir / "corridor_upper_wall.webp",
        quality=86,
    )
    lh.save_webp(make_corridor_beige_tiles(512, 512, seed=202), out_dir / "corridor_rtile.webp", quality=86)

    # Reuse clean dark-veined marble from phong-trong for crisp uniform Floor 2 marble wainscot + straight cap
    pt_wainscot = lh.load_image_bgr(PUBLIC_TOUR_DIR / "tang2" / "phong-trong-tang-2" / "wainscot_marble.webp", use_cache=False)
    lh.save_webp(pt_wainscot, out_dir / "corridor_marble_wainscot.webp", quality=86)

    # Pack clean orthographic corridor atlas (ZERO skewed door crops, ZERO flat blurry CB photo!)
    packer = lh.AtlasPacker(max_size=1536, padding=4, quality=86)
    packer.add_patch("ceiling_corridor", make_realistic_plaster(256, 256, CEIL_COOL_BGR, vertical_shading=False, grain_amp=2.2, seed=203))
    packer.add_patch("wood_door_panel", make_raised_panel_wood_door(384, 768))
    packer.add_patch("wood_door_frame", make_woodgrain(128, 512, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=204))
    packer.add_patch("white_alum", make_smooth_plaster(128, 128, WHITE_ALUM_BGR, 1.2, seed=205))
    packer.add_patch("white_col", make_realistic_plaster(128, 256, (213, 216, 210), vertical_shading=True, warm_bounce=False, grain_amp=2.4, seed=206))
    packer.add_patch("cb_enclosure", make_smooth_plaster(128, 128, (234, 236, 235), 1.0, seed=207))
    packer.add_patch("cb_smoked_cover", make_smooth_plaster(128, 128, (72, 74, 76), 1.5, seed=208))
    packer.add_patch("switch_plate", make_smooth_plaster(128, 128, (242, 244, 244), 0.8, seed=209))
    packer.add_patch("switch_rocker", make_smooth_plaster(64, 64, (226, 229, 230), 0.8, seed=210))
    packer.add_patch("chrome", make_smooth_plaster(64, 64, CHROME_BGR, 1.0, seed=211))
    packer.add_patch("trash_white", make_smooth_plaster(128, 128, (224, 227, 228), 1.4, seed=212))
    packer.add_patch("trash_lid_beige", make_smooth_plaster(128, 128, (186, 194, 198), 1.4, seed=213))
    packer.add_patch("mat_brown_wc", make_smooth_plaster(192, 128, (48, 62, 78), 5.0, seed=214))
    packer.add_patch("marble_cap", make_smooth_plaster(128, 64, (148, 152, 156), 2.5, seed=215))
    atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")
    uvs = atlas_meta["uvs"]
    cuts = res["cutouts"]

    _clean_stale_webps(
        out_dir,
        {
            "atlas.webp",
            "floor_corridor.webp",
            "corridor_rtile.webp",
            "corridor_upper_wall.webp",
            "corridor_marble_wainscot.webp",
            "mat_green_floral.webp",
        },
    )
    lh.assert_room_budget(out_dir)

    y0 = F2_Y
    y_w = F2_Y + 1.25  # 4.65
    y1 = F2_CEIL       # 6.60

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # Floor & Ceiling (exact butt at X=1.25 stairwell threshold -> zero overlap w/ descending steps)
    meshes.append(quad_floor(0.0, 1.25, 4.3, 7.1, y0, texture=f"{url_prefix}/floor_corridor.webp", tile_size=[1.2, 1.2], mid="hl-floor-landing"))
    meshes.append(quad_floor(0.0, 1.35, 7.1, 9.1, y0, texture=f"{url_prefix}/floor_corridor.webp", tile_size=[1.2, 1.2], mid="hl-floor-corridor"))
    meshes.append(quad_ceiling(0.0, 1.25, 4.3, 7.1, y1, uv=uvs["ceiling_corridor"], mid="hl-ceiling-landing"))
    meshes.append(quad_ceiling(0.0, 1.35, 7.1, 9.1, y1, uv=uvs["ceiling_corridor"], mid="hl-ceiling-corridor"))

    # Exterior left wall X=0.0 (capped cleanly at y1=6.60 ceiling -> zero cross-floor overlap w/ Floor 3 slabdrop)
    meshes.append(wall_spec((0.0, 4.3), (0.0, 7.1), y0, y1, facing="left", texture=f"{url_prefix}/corridor_upper_wall.webp", tile_size=[2.0, 3.20], mid="hl-left-landing-wall"))
    meshes.append(wall_spec((0.0, 7.1), (0.0, 9.1), y0, y_w, facing="left", texture=f"{url_prefix}/corridor_rtile.webp", tile_size=[0.95, 1.25], mid="hl-left-corridor-rtile"))
    meshes.append(wall_spec((0.0, 7.1), (0.0, 9.1), y_w, y1, facing="left", texture=f"{url_prefix}/corridor_upper_wall.webp", tile_size=[2.0, 1.95], mid="hl-left-corridor-upper"))

    # Marble-clad structural corner column at X=0.0..0.20, Z=4.36..4.56
    meshes.append(box_bounds((0.0, y0, 4.36, 0.20, y_w, 4.56), texture=f"{url_prefix}/corridor_marble_wainscot.webp", tile_size=[0.5, 1.25], hidden_faces=["nx", "nz", "ny"], mid="hl-col-back-marble"))
    meshes.append(box_bounds((0.0, y_w, 4.36, 0.20, y1, 4.56), texture=f"{url_prefix}/corridor_upper_wall.webp", tile_size=[2.0, 1.95], hidden_faces=["nx", "nz", "py", "ny"], mid="hl-col-back-upper"))

    # Clean white vertical column trim at front-right corner of corridor (X=0.0..0.18, Z=8.90..9.04)
    meshes.append(box_bounds((0.0, y0, 8.90, 0.18, y1, 9.04), uv=uvs["white_col"], hidden_faces=["nx", "pz", "py", "ny"], mid="hl-col-front-white"))

    # --- Real Protruding 3D Electrical CB Breaker Box & Wall Light Switches on X=0.0 (Z=4.85..5.27, Y=4.76..5.08) ---
    # 1. White molded 3D CB breaker box protruding 4.2cm from wall
    meshes.append(box_bounds((0.0, 4.81, 4.85, 0.042, 5.08, 5.04), uv=uvs["cb_enclosure"], hidden_faces=["nx"], mid="hl-cb-housing"))
    # Recessed smoked acrylic cover window on front of CB box
    meshes.append(box_bounds((0.042, 4.86, 4.88, 0.049, 5.03, 5.01), uv=uvs["cb_smoked_cover"], hidden_faces=["nx"], mid="hl-cb-cover"))
    # 3 tiny white breaker toggle switches protruding cleanly 9mm proud of CB cover (zero z-fight)
    for bi in range(3):
        bz = 4.90 + bi * 0.036
        meshes.append(box_bounds((0.049, 4.92, bz, 0.058, 4.97, bz + 0.022), uv=uvs["switch_plate"], hidden_faces=["nx"], mid=f"hl-cb-toggle-{bi}"))
    # 2. Two crisp white Panasonic-style 3D wall light switch plates + protruding 3D rocker buttons
    for si, sz0 in enumerate((5.08, 5.18)):
        meshes.append(box_bounds((0.0, 4.77, sz0, 0.015, 4.90, sz0 + 0.082), uv=uvs["switch_plate"], hidden_faces=["nx"], mid=f"hl-sw-plate-{si}"))
        for ri in range(2):
            ry = 4.795 + ri * 0.044
            meshes.append(box_bounds((0.015, ry, sz0 + 0.018, 0.024, ry + 0.032, sz0 + 0.064), uv=uvs["switch_rocker"], hidden_faces=["nx"], mid=f"hl-sw-rocker-{si}-{ri}"))

    # Corridor-side wall of WC 2 at X=1.29 (opening Z=8.02..8.84)
    meshes.append(
        wall_spec(
            (1.29, 7.1), (1.29, 9.1), y0, y_w,
            facing="right",
            openings=[{"startDist": 0.92, "endDist": 1.74, "bottomOffset": 0.0, "topOffset": 1.25}],
            texture=f"{url_prefix}/corridor_marble_wainscot.webp",
            tile_size=[0.85, 1.25],
            mid="hl-wc-wall-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (1.29, 7.1), (1.29, 9.1), y_w, y1,
            facing="right",
            openings=[{"startDist": 0.92, "endDist": 1.74, "bottomOffset": 0.0, "topOffset": 0.80}],
            texture=f"{url_prefix}/corridor_upper_wall.webp",
            tile_size=[2.0, 1.95],
            mid="hl-wc-wall-upper",
        )
    )

    # Slim marble-clad stair-cheek pilaster at X=1.18..1.31, Z=7.048..7.17 (clear of Floor 1 Z=7.036 wall)
    meshes.append(
        box_bounds(
            (1.18, y0, 7.048, 1.31, y_w, 7.17),
            texture=f"{url_prefix}/corridor_marble_wainscot.webp",
            tile_size=[0.5, 1.25],
            hidden_faces=["px", "ny"],
            mid="hl-stair-pillar-marble",
        )
    )
    meshes.append(box_bounds((1.17, y_w, 7.046, 1.31, y_w + 0.035, 7.18), uv=uvs["marble_cap"], hidden_faces=["px"], mid="hl-stair-pillar-cap"))
    meshes.append(box_bounds((1.18, y_w + 0.035, 7.048, 1.31, y1, 7.17), texture=f"{url_prefix}/corridor_upper_wall.webp", tile_size=[2.0, 1.915], hidden_faces=["px", "py", "ny"], mid="hl-stair-pillar-upper"))

    # Clean 3D Lidded White/Beige Trash Bin in nook behind stair pillar (X=1.12..1.29, Z=7.19..7.43)
    meshes.append(box_bounds((1.13, y0, 7.20, 1.28, y0 + 0.34, 7.42), uv=uvs["trash_white"], hidden_faces=["px", "ny"], mid="hl-trash-body"))
    meshes.append(box_bounds((1.12, y0 + 0.34, 7.19, 1.29, y0 + 0.40, 7.43), uv=uvs["trash_lid_beige"], hidden_faces=["px"], mid="hl-trash-lid"))

    # Crisp White Aluminum WC 2 Doorframe
    add_door_jamb_frame(meshes, axis="x", coord=1.35, span_start=8.02, span_end=8.84, y_bot=y0, y_top=5.45, depth=0.14, frame_w=0.045, uv=uvs["white_alum"], prefix="hl-wcdoor")

    # Back wall Z=4.36 (exact butt at X=1.25 w/ st23-wall-north and Y=6.60 ceiling -> zero overlap!)
    meshes.append(
        wall_spec(
            (0.0, 4.36), (1.25, 4.36), y0, y1,
            facing="right",
            openings=[{"startDist": 0.22, "endDist": 1.08, "bottomOffset": 0.0, "topOffset": 2.10}],
            texture=f"{url_prefix}/corridor_upper_wall.webp",
            tile_size=[2.0, 3.20],
            mid="hl-back-wall",
        )
    )

    # End corridor wall Z=9.04 (Classroom 2 doorway X=0.20..1.12)
    meshes.append(
        wall_spec(
            (0.0, 9.04), (1.35, 9.04), y0, y_w,
            facing="left",
            openings=[{"startDist": 0.20, "endDist": 1.12, "bottomOffset": 0.0, "topOffset": 1.25}],
            texture=f"{url_prefix}/corridor_marble_wainscot.webp",
            tile_size=[0.85, 1.25],
            mid="hl-end-wall-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (0.0, 9.04), (1.35, 9.04), y_w, y1,
            facing="left",
            openings=[{"startDist": 0.20, "endDist": 1.12, "bottomOffset": 0.0, "topOffset": 0.85}],
            texture=f"{url_prefix}/corridor_upper_wall.webp",
            tile_size=[2.0, 1.95],
            mid="hl-end-wall-upper",
        )
    )

    # Crisp 3D Mahogany Doorframe + Clean Orthographic 4-Panel Wood Door + 3D Brushed-Chrome Lever Handle!
    add_door_jamb_frame(meshes, axis="z", coord=9.10, span_start=0.20, span_end=1.12, y_bot=y0, y_top=5.50, depth=0.14, frame_w=0.055, uv=uvs["wood_door_frame"], prefix="hl-classdoor")

    leaf_w = 0.84
    angle_rad = math.radians(68.0)
    dx_l, dz_l = math.cos(angle_rad), math.sin(angle_rad)
    cx_leaf = 0.22 + 0.5 * leaf_w * dx_l
    cz_leaf = 9.14 + 0.5 * leaf_w * dz_l
    meshes.append(
        {
            "id": "hl-classdoor-leaf",
            "kind": "box",
            "position": [_r(cx_leaf), _r(y0 + 1.03), _r(cz_leaf)],
            "size": [_r(leaf_w), 2.06, 0.044],
            "rotationY": _r(-angle_rad),
            "faceUvs": {
                "pz": uvs["wood_door_panel"],
                "nz": uvs["wood_door_panel"],
                "px": uvs["wood_door_frame"],
                "nx": uvs["wood_door_frame"],
                "py": uvs["wood_door_frame"],
                "ny": None,
            },
        }
    )
    # 3D brushed-chrome lever handle & escutcheon plate on both faces of mahogany door (0.09m from latch edge)
    s_hdl = leaf_w - 0.09
    hx_l = 0.22 + s_hdl * dx_l
    hz_l = 9.14 + s_hdl * dz_l
    meshes.append(
        {
            "id": "hl-classdoor-lockplate",
            "kind": "box",
            "position": [_r(hx_l), _r(y0 + 0.98), _r(hz_l)],
            "size": [0.048, 0.17, 0.058],
            "rotationY": _r(-angle_rad),
            "uv": uvs["chrome"],
        }
    )
    meshes.append(
        {
            "id": "hl-classdoor-spindle",
            "kind": "box",
            "position": [_r(hx_l), _r(y0 + 1.02), _r(hz_l)],
            "size": [0.022, 0.022, 0.13],
            "rotationY": _r(-angle_rad),
            "uv": uvs["chrome"],
        }
    )
    # Lever grips extending toward hinge on both sides
    lx_g = 0.22 + (s_hdl - 0.055) * dx_l
    lz_g = 9.14 + (s_hdl - 0.055) * dz_l
    nx_l, nz_l = -dz_l, dx_l
    for side_tag, sgn in (("in", 1.0), ("out", -1.0)):
        meshes.append(
            {
                "id": f"hl-classdoor-lever-{side_tag}",
                "kind": "box",
                "position": [_r(lx_g + sgn * 0.062 * nx_l), _r(y0 + 1.02), _r(lz_g + sgn * 0.062 * nz_l)],
                "size": [0.115, 0.02, 0.018],
                "rotationY": _r(-angle_rad),
                "uv": uvs["chrome"],
            }
        )

    # Dark brown bath mat outside WC 2 door + Real green floral stair doormat at top of Flight 2
    meshes.append(quad_floor(0.48, 0.96, 8.16, 8.56, y0 + 0.006, uv=uvs["mat_brown_wc"], mid="hl-mat-brown"))
    cutouts.append(
        {
            "id": "hl-mat-green-floral",
            "texture": cuts["mat_green_floral"],
            "corners": [
                [0.84, y0 + 0.007, 4.64],
                [1.22, y0 + 0.007, 4.64],
                [1.22, y0 + 0.007, 5.18],
                [0.84, y0 + 0.007, 5.18],
            ],
            "alphaTest": 0.35,
            "transparent": True,
            "doubleSide": True,
        }
    )

    colliders.extend([
        {"id": "hl-pillar-nook-col", "minX": 1.12, "maxX": 1.35, "minY": y0, "maxY": y1, "minZ": 7.03, "maxZ": 7.46},
        {"id": "hl-wall-z430-l", "minX": 0.0, "maxX": 0.22, "minY": y0, "maxY": y1, "minZ": 4.24, "maxZ": 4.36},
        {"id": "hl-wall-z430-r", "minX": 1.08, "maxX": 5.0, "minY": y0, "maxY": y1, "minZ": 4.24, "maxZ": 4.36},
        {"id": "hl-wall-x135-n", "minX": 1.29, "maxX": 1.41, "minY": y0, "maxY": y1, "minZ": 7.10, "maxZ": 8.02},
        {"id": "hl-wall-x135-s", "minX": 1.29, "maxX": 1.41, "minY": y0, "maxY": y1, "minZ": 8.84, "maxZ": 9.10},
        {"id": "hl-wall-z910-l", "minX": 0.0, "maxX": 0.20, "minY": y0, "maxY": y1, "minZ": 9.04, "maxZ": 9.16},
        {"id": "hl-wall-z910-r", "minX": 1.12, "maxX": 5.0, "minY": y0, "maxY": y1, "minZ": 9.04, "maxZ": 9.16},
    ])

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", [bp_room["mainPhoto"]]),
        "spawn": bp_room["spawn"],
        "atlas": f"{url_prefix}/atlas.webp",
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }


# ---------------------------------------------------------------------------
# ROOM 3: Nhà vệ sinh Tầng 2 (`nha-ve-sinh-t2`)
# ---------------------------------------------------------------------------


def build_nha_ve_sinh_t2(bp_room: Dict[str, Any]) -> Dict[str, Any]:
    spec_path = ROOMS_DIR / "tang2" / "nha-ve-sinh-t2.json"
    out_dir = PUBLIC_TOUR_DIR / "tang2" / "nha-ve-sinh-t2"
    url_prefix = "/tour/tang2/nha-ve-sinh-t2"
    # Runs 4-corner homography JSON to extract iconic real front-on WC sign, poster, orchid band, floral border
    res = lh.process_room_spec(spec_path, out_dir, url_prefix, REPO_ROOT)

    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    interior_img = lh.load_image_bgr(REPO_ROOT / spec["sources"]["interior"]["path"])
    doorway_img = lh.load_image_bgr(REPO_ROOT / spec["sources"]["doorway"]["path"])
    doorway_img = lh.normalize_photo_global(doorway_img, gain=1.04, gamma=0.96)
    p_by_id = {p["id"]: p for p in spec["atlasPatches"]}

    # 1. Crisp 3-band WC ceramic wall: orthographic ribbed beige upper + REAL crisp orchid band + orthographic ribbed cocoa-brown lower!
    upper_band = make_wc_ribbed_tile_band(1024, 512, (206, 214, 222), rows=5, seed=301)
    orchid_raw = lh.rectify_quad(interior_img, p_by_id["wc_wall_orchid_band"]["corners"], 512, 114, flatten_lighting=0.14)
    orchid_band = np.concatenate([orchid_raw, cv2.flip(orchid_raw, 1)], axis=1)
    lower_band = make_wc_ribbed_tile_band(1024, 398, (124, 140, 158), rows=4, seed=302)
    wall_3band = np.concatenate([upper_band, orchid_band, lower_band], axis=0)
    cv2.line(wall_3band, (0, 512), (1023, 512), (146, 152, 158), 2)
    cv2.line(wall_3band, (0, 626), (1023, 626), (112, 120, 128), 2)
    lh.save_webp(wall_3band, out_dir / "wc_wall_3band.webp", quality=86)

    # 2. Clean straight wood-grain ceramic strip floor + crisp 60x60 drop ceiling grid
    lh.save_webp(make_wc_woodstrip_floor(512, 512, strips=12, seed=303), out_dir / "wc_floor_woodstrip.webp", quality=86)
    lh.save_webp(make_wc_drop_ceiling_grid(512, 512), out_dir / "wc_ceiling_tiles.webp", quality=85)

    # 3. Real colorful floral glass mirror frame (BGRA WebP with transparent alpha=0 inner opening for live Reflector!)
    half = lh.rectify_quad(interior_img, p_by_id["wc_mirror_floral_half"]["corners"], 192, 512, flatten_lighting=0.12)
    border_r = cv2.resize(half[:, 106:190, :], (54, 512), interpolation=cv2.INTER_AREA)
    border_l = cv2.flip(border_r, 1)
    top_bar = cv2.resize(cv2.rotate(border_r, cv2.ROTATE_90_CLOCKWISE), (384, 44), interpolation=cv2.INTER_AREA)
    mirror_bgra = np.zeros((512, 384, 4), dtype=np.uint8)
    mirror_bgra[:, :54, :3] = border_l
    mirror_bgra[:, :54, 3] = 255
    mirror_bgra[:, -54:, :3] = border_r
    mirror_bgra[:, -54:, 3] = 255
    mirror_bgra[:44, :, :3] = top_bar
    mirror_bgra[:44, :, 3] = 255
    mirror_bgra[-44:, :, :3] = cv2.flip(top_bar, 0)
    mirror_bgra[-44:, :, 3] = 255
    # Crisp beveled silver inner rim framing the live Reflector glass opening (45..467, 55..329 -> alpha=0)
    cv2.rectangle(mirror_bgra, (52, 42), (331, 469), (192, 198, 196, 255), 2)
    cv2.rectangle(mirror_bgra, (54, 44), (329, 467), (148, 154, 152, 255), 1)
    mirror_bgra[45:467, 55:329, :] = 0
    mirror_bgra = lh.defringe_rgba(mirror_bgra, iterations=4)
    lh.save_webp(mirror_bgra, out_dir / "wc_mirror_floral.webp", quality=88)

    # 4. Pack clean WC 2 atlas (keeping REAL crisp VietProDev hygiene poster + clean orthographic materials)
    poster_real = lh.rectify_quad(doorway_img, p_by_id["wc_poster_rules"]["corners"], 384, 512)
    packer = lh.AtlasPacker(max_size=1536, padding=4, quality=86)
    packer.add_patch("wc_poster_rules", poster_real)
    packer.add_patch("wc_door_frosted", make_smooth_plaster(256, 384, FROSTED_GLASS_BGR, 1.8, seed=310))
    packer.add_patch("wc_door_frame_white", make_smooth_plaster(128, 128, WHITE_ALUM_BGR, 1.0, seed=311))
    packer.add_patch("wc_ceramic_white", make_smooth_plaster(128, 128, PORCELAIN_WHITE_BGR, 1.0, seed=312))
    packer.add_patch("wc_ceramic_shadow", make_smooth_plaster(64, 64, (206, 212, 214), 1.0, seed=313))
    packer.add_patch("wc_lavabo_pedestal", make_lavabo_pedestal_front(192, 256))
    packer.add_patch("wc_toilet_lid_open", make_toilet_lid_front(256, 320))
    packer.add_patch("wc_chrome_metal", make_smooth_plaster(128, 64, CHROME_BGR, 1.2, seed=314))
    packer.add_patch("wc_shower_glass", make_smooth_plaster(128, 128, SHOWER_GLASS_BGR, 1.2, seed=315))
    packer.add_patch("wc_ceiling_led", make_led_panel(128, 128, (224, 228, 226)))
    packer.add_patch("bottle_blue", make_smooth_plaster(64, 128, (186, 86, 28), 1.5, seed=316))
    packer.add_patch("cap_red", make_smooth_plaster(64, 64, (44, 52, 206), 1.5, seed=317))
    packer.add_patch("scoop_mint", make_smooth_plaster(64, 64, (192, 212, 112), 1.5, seed=318))
    packer.add_patch("broom_red", make_smooth_plaster(128, 128, (64, 58, 198), 4.0, seed=319))
    packer.add_patch("broom_handle", make_smooth_plaster(64, 128, (162, 166, 170), 1.2, seed=320))
    atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")
    uvs = atlas_meta["uvs"]
    cuts = res["cutouts"]

    _clean_stale_webps(
        out_dir,
        {
            "atlas.webp",
            "wc_wall_3band.webp",
            "wc_floor_woodstrip.webp",
            "wc_ceiling_tiles.webp",
            "wc_mirror_floral.webp",
            "wc_sign_wooden.webp",
        },
    )
    lh.assert_room_budget(out_dir)

    y0 = F2_Y
    y1 = WC2_CEIL  # 6.10

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # Floor & Drop Ceiling + 2 Crisp Round Recessed LED Downlights
    meshes.append(quad_floor(1.35, 5.0, 7.10, 9.10, y0, texture=f"{url_prefix}/wc_floor_woodstrip.webp", tile_size=[1.2, 1.2], mid="wc2-floor"))
    meshes.append(quad_ceiling(1.35, 5.0, 7.10, 9.10, y1, texture=f"{url_prefix}/wc_ceiling_tiles.webp", tile_size=[1.8, 1.8], mid="wc2-ceiling"))
    for idx, lx in enumerate((2.35, 3.85)):
        meshes.append(quad_ceiling(lx - 0.14, lx + 0.14, 8.00, 8.28, y1 - 0.008, uv=uvs["wc_ceiling_led"], mid=f"wc2-led-{idx}"))

    # All 4 interior walls + HKT chase with crisp 3-band ceramic tiles (lower brown + real orchid band + upper beige)
    wall_tex = f"{url_prefix}/wc_wall_3band.webp"
    wall_tile = [1.5, 2.7]
    meshes.append(wall_spec((1.41, 7.16), (5.0, 7.16), y0, y1, facing="right", texture=wall_tex, tile_size=wall_tile, mid="wc2-wall-north"))
    meshes.append(wall_spec((1.41, 9.04), (5.0, 9.04), y0, y1, facing="left", texture=wall_tex, tile_size=wall_tile, mid="wc2-wall-south"))
    meshes.append(wall_spec((5.0, 7.16), (5.0, 9.04), y0, y1, facing="right", texture=wall_tex, tile_size=wall_tile, mid="wc2-wall-east"))
    meshes.append(
        wall_spec(
            (1.41, 7.16), (1.41, 9.04), y0, y1,
            facing="left",
            openings=[{"startDist": 0.86, "endDist": 1.68, "bottomOffset": 0.0, "topOffset": 2.05}],
            texture=wall_tex,
            tile_size=wall_tile,
            mid="wc2-wall-west",
        )
    )
    meshes.append(box_bounds((4.62, y0, 7.16, 5.0, y1, 7.54), texture=wall_tex, tile_size=wall_tile, hidden_faces=["px", "nz", "py", "ny"], mid="wc2-hkt"))

    # --- Ajar White Aluminum Frosted-Glass WC Door (hinged at X=1.41, Z=8.84, swung 18° inward) ---
    door_w, door_h = 0.78, 2.02
    door_ang = math.radians(18.0)
    dx_d, dz_d = math.cos(door_ang), -math.sin(door_ang)
    hx, hz = 1.41, 8.84
    lx, lz = hx + door_w * dx_d, hz + door_w * dz_d
    nx_d, nz_d = -dz_d, -dx_d
    cx_d, cz_d = (hx + lx) * 0.5, (hz + lz) * 0.5
    rot_y_door = math.atan2(-dz_d, dx_d)

    meshes.append({"id": "wc2-door-glass", "kind": "box", "position": [_r(cx_d), _r(y0 + door_h * 0.5), _r(cz_d)], "size": [_r(door_w - 0.10), _r(door_h - 0.10), 0.024], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frosted"]})
    meshes.append({"id": "wc2-door-rail-top", "kind": "box", "position": [_r(cx_d), _r(y0 + door_h - 0.03), _r(cz_d)], "size": [_r(door_w), 0.06, 0.042], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    meshes.append({"id": "wc2-door-rail-bot", "kind": "box", "position": [_r(cx_d), _r(y0 + 0.03), _r(cz_d)], "size": [_r(door_w), 0.06, 0.042], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    meshes.append({"id": "wc2-door-stile-hinge", "kind": "box", "position": [_r(hx + 0.03 * dx_d), _r(y0 + door_h * 0.5), _r(hz + 0.03 * dz_d)], "size": [0.06, _r(door_h), 0.042], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    meshes.append({"id": "wc2-door-stile-latch", "kind": "box", "position": [_r(lx - 0.03 * dx_d), _r(y0 + door_h * 0.5), _r(lz - 0.03 * dz_d)], "size": [0.06, _r(door_h), 0.042], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    # Real 3D white aluminum lever handle + lock plate on WC door
    meshes.append({"id": "wc2-door-lockplate", "kind": "box", "position": [_r(lx - 0.035 * dx_d), _r(y0 + 0.96), _r(lz - 0.035 * dz_d)], "size": [0.038, 0.16, 0.055], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    meshes.append({"id": "wc2-door-handle-spindle", "kind": "box", "position": [_r(lx - 0.035 * dx_d), _r(y0 + 0.99), _r(lz - 0.035 * dz_d)], "size": [0.022, 0.022, 0.12], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})
    meshes.append({"id": "wc2-door-lever-in", "kind": "box", "position": [_r(lx - 0.08 * dx_d + 0.055 * nx_d), _r(y0 + 0.99), _r(lz - 0.08 * dz_d + 0.055 * nz_d)], "size": [0.10, 0.02, 0.018], "rotationY": _r(rot_y_door), "uv": uvs["wc_door_frame_white"]})

    def door_inner_quad(s_right: float, s_left: float, yb: float, yt: float, offset: float = 0.025) -> List[List[float]]:
        p_l = (hx + s_left * dx_d + offset * nx_d, hz + s_left * dz_d + offset * nz_d)
        p_r = (hx + s_right * dx_d + offset * nx_d, hz + s_right * dz_d + offset * nz_d)
        return [[_r(p_l[0]), _r(yt), _r(p_l[1])], [_r(p_r[0]), _r(yt), _r(p_r[1])], [_r(p_r[0]), _r(yb), _r(p_r[1])], [_r(p_l[0]), _r(yb), _r(p_l[1])]]

    # KEEP real crisp wooden WC icon plaque & legible blue VietProDev hygiene poster
    cutouts.append({"id": "wc2-door-sign-wooden", "texture": cuts["wc_sign_wooden"], "corners": door_inner_quad(0.36, 0.58, y0 + 1.46, y0 + 1.68, 0.028), "alphaTest": 0.4, "transparent": True, "doubleSide": True})
    meshes.append({"id": "wc2-door-poster", "kind": "quad", "corners": door_inner_quad(0.32, 0.60, y0 + 1.04, y0 + 1.42, 0.026), "uv": uvs["wc_poster_rules"], "doubleSide": True})

    # --- True 3D Sanitary Fixtures along North Wall (Z=7.16) ---
    # 1. Sculpted 3D White Porcelain Pedestal Lavabo + Chrome Faucet + Glass Shelf + Floral Mirror
    meshes.append(
        box_bounds(
            (1.86, y0, 7.18, 2.10, y0 + 0.64, 7.40),
            face_uvs={"pz": uvs["wc_lavabo_pedestal"], "px": uvs["wc_ceramic_white"], "nx": uvs["wc_ceramic_white"], "nz": None, "py": None, "ny": None},
            mid="wc2-lavabo-pedestal",
        )
    )
    meshes.append(box_bounds((1.72, y0 + 0.64, 7.16, 2.24, y0 + 0.78, 7.60), uv=uvs["wc_ceramic_white"], hidden_faces=["nz"], mid="wc2-lavabo-basin"))
    # Crisp basin rim walls + recessed inner bowl shadow
    meshes.append(box_bounds((1.72, y0 + 0.78, 7.16, 2.24, y0 + 0.82, 7.26), uv=uvs["wc_ceramic_white"], hidden_faces=["nz"], mid="wc2-lavabo-rim-b"))
    meshes.append(box_bounds((1.72, y0 + 0.78, 7.54, 2.24, y0 + 0.82, 7.60), uv=uvs["wc_ceramic_white"], mid="wc2-lavabo-rim-f"))
    meshes.append(box_bounds((1.72, y0 + 0.78, 7.26, 1.78, y0 + 0.82, 7.54), uv=uvs["wc_ceramic_white"], mid="wc2-lavabo-rim-l"))
    meshes.append(box_bounds((2.18, y0 + 0.78, 7.26, 2.24, y0 + 0.82, 7.54), uv=uvs["wc_ceramic_white"], mid="wc2-lavabo-rim-r"))
    meshes.append(quad_floor(1.78, 2.18, 7.26, 7.54, y0 + 0.789, uv=uvs["wc_ceramic_shadow"], mid="wc2-lavabo-well"))
    # Sleek 3D chrome faucet (vertical stem + curved spout + handle)
    meshes.append({"id": "wc2-lavabo-faucet-stem", "kind": "cylinder", "position": [1.98, _r(y0 + 0.88), 7.21], "radiusTop": 0.016, "radiusBottom": 0.020, "height": 0.13, "radialSegments": 10, "uv": uvs["wc_chrome_metal"]})
    meshes.append(box_bounds((1.965, y0 + 0.91, 7.21, 1.995, y0 + 0.935, 7.31), uv=uvs["wc_chrome_metal"], mid="wc2-lavabo-spout"))
    # Clear glass shelf + real-time planar Reflector mirror framed by transparent-center colorful floral border
    meshes.append(box_bounds((1.72, y0 + 0.96, 7.16, 2.24, y0 + 0.98, 7.28), uv=uvs["wc_shower_glass"], transparent=True, opacity=0.55, mid="wc2-mirror-shelf"))
    # Slim 3D brushed-chrome side casing (nz & pz hidden -> zero coplanar overlap w/ wall, Reflector, or floral frame)
    meshes.append(
        box_bounds(
            (1.70, 4.42, 7.160, 2.26, 5.28, 7.183),
            uv=uvs["wc_chrome_metal"],
            hidden_faces=["nz", "pz"],
            mid="wc2-mirror-casing",
        )
    )
    cutouts.append(
        {
            "id": "wc2-mirror-floral-frame",
            "texture": f"{url_prefix}/wc_mirror_floral.webp",
            "corners": [[1.70, 5.28, 7.184], [2.26, 5.28, 7.184], [2.26, 4.42, 7.184], [1.70, 4.42, 7.184]],
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": False,
        }
    )
    mirrors: List[Dict[str, Any]] = [
        {
            "id": "wc2-mirror-reflector",
            "position": [1.98, 4.85, 7.18],
            "width": 0.44,
            "height": 0.75,
            "rotationY": 0.0,
            "shape": "rect",
            "tint": "#dce4e7",
            "textureSize": 512,
            "maxDistance": 9.5,
        }
    ]

    # 2. True 3D Chrome Hand Bidet Sprayer & Hose between lavabo and toilet (zero muddy photo card!)
    meshes.append(box_bounds((2.44, y0 + 0.80, 7.16, 2.49, y0 + 0.87, 7.21), uv=uvs["wc_chrome_metal"], mid="wc2-bidet-bracket"))
    meshes.append({"id": "wc2-bidet-sprayer", "kind": "cylinder", "position": [2.465, _r(y0 + 0.87), 7.215], "radiusTop": 0.014, "radiusBottom": 0.010, "height": 0.14, "radialSegments": 8, "uv": uvs["wc_chrome_metal"]})
    meshes.append({"id": "wc2-bidet-hose-v", "kind": "cylinder", "position": [2.47, _r(y0 + 0.45), 7.205], "radiusTop": 0.008, "radiusBottom": 0.008, "height": 0.72, "radialSegments": 8, "uv": uvs["wc_chrome_metal"]})
    meshes.append(box_bounds((2.44, y0 + 0.08, 7.16, 2.52, y0 + 0.12, 7.22), uv=uvs["wc_chrome_metal"], mid="wc2-bidet-valve"))

    # 3. Solid 3D White One-Piece Porcelain Toilet
    meshes.append(box_bounds((2.70, y0 + 0.36, 7.17, 3.10, y0 + 0.78, 7.36), uv=uvs["wc_ceramic_white"], hidden_faces=["nz", "ny"], mid="wc2-toilet-tank"))
    meshes.append(box_bounds((2.86, y0 + 0.78, 7.23, 2.94, y0 + 0.798, 7.30), uv=uvs["wc_chrome_metal"], hidden_faces=["ny"], mid="wc2-toilet-flush"))
    meshes.append(box_bounds((2.73, y0, 7.18, 3.07, y0 + 0.34, 7.72), uv=uvs["wc_ceramic_white"], hidden_faces=["nz", "ny"], mid="wc2-toilet-base"))
    meshes.append(box_bounds((2.71, y0 + 0.34, 7.35, 3.09, y0 + 0.41, 7.82), uv=uvs["wc_ceramic_white"], hidden_faces=["nz"], mid="wc2-toilet-rim"))
    meshes.append(quad_floor(2.77, 3.03, 7.42, 7.74, y0 + 0.419, uv=uvs["wc_ceramic_shadow"], mid="wc2-toilet-well"))
    meshes.append(
        box_bounds(
            (2.74, y0 + 0.41, 7.36, 3.06, y0 + 0.79, 7.405),
            face_uvs={"pz": uvs["wc_toilet_lid_open"], "nz": uvs["wc_ceramic_white"], "px": uvs["wc_ceramic_white"], "nx": uvs["wc_ceramic_white"], "py": uvs["wc_ceramic_white"], "ny": None},
            mid="wc2-toilet-lid",
        )
    )

    # 4. Crisp 3D Frameless Tempered Glass Shower Enclosure + Chrome Tension Rod & Towel Handle (clear of wall/floor/clamps)
    meshes.append(box_bounds((3.545, y0 + 0.008, 7.168, 3.555, 5.52, 8.172), uv=uvs["wc_shower_glass"], hidden_faces=["nz", "ny"], transparent=True, opacity=0.28, double_side=True, mid="wc2-shower-glass-fixed"))
    # Hinged ajar swing glass door (hinged at X=3.55, Z=9.02, slightly open inward toward +X)
    sd_dx, sd_dz = 3.88 - 3.55, 8.24 - 9.02
    sd_len = math.hypot(sd_dx, sd_dz)
    sd_ang = math.atan2(-sd_dz, sd_dx)
    meshes.append(
        {
            "id": "wc2-shower-glass-door",
            "kind": "box",
            "position": [_r((3.55 + 3.88) * 0.5), _r(y0 + 1.05), _r((9.02 + 8.24) * 0.5)],
            "size": [_r(sd_len), 2.08, 0.01],
            "rotationY": _r(sd_ang),
            "uv": uvs["wc_shower_glass"],
            "transparent": True,
            "opacity": 0.28,
            "doubleSide": True,
        }
    )
    meshes.append({"id": "wc2-shower-top-bar", "kind": "cylinder", "position": [3.55, 5.52, 8.10], "radiusTop": 0.014, "radiusBottom": 0.014, "height": 1.88, "radialSegments": 10, "rotation": [round(math.pi / 2, 4), 0.0, 0.0], "uv": uvs["wc_chrome_metal"]})
    meshes.append(box_bounds((3.52, 5.20, 7.16, 3.58, 5.27, 7.21), uv=uvs["wc_chrome_metal"], mid="wc2-clamp-top"))
    meshes.append(box_bounds((3.52, 3.44, 8.12, 3.58, 3.50, 8.18), uv=uvs["wc_chrome_metal"], mid="wc2-clamp-bot"))
    meshes.append({"id": "wc2-shower-door-handle", "kind": "box", "position": [3.74, _r(y0 + 1.05), 8.56], "size": [0.05, 0.025, 0.36], "rotationY": _r(math.atan2(3.88 - 3.55, 9.02 - 8.24)), "uv": uvs["wc_chrome_metal"]})

    # 5. Real 3D Chrome Corner Shower Rack + Blue Duck Bottle + Mint Scoop + Red Broom (zero cutout halo!)
    # Two chrome corner shelves mounted at X=4.34..4.62, Z=7.17..7.45 (corner of north wall & HKT chase)
    for ti, ty in enumerate((4.58, 4.86)):
        meshes.append(box_bounds((4.36, ty, 7.18, 4.61, ty + 0.018, 7.42), uv=uvs["wc_chrome_metal"], mid=f"wc2-rack-shelf-{ti}"))
        # Guard rail around outer edges (exact non-overlapping corner butt at X=4.375)
        meshes.append(box_bounds((4.375, ty + 0.05, 7.405, 4.61, ty + 0.064, 7.42), uv=uvs["wc_chrome_metal"], mid=f"wc2-rack-railf-{ti}"))
        meshes.append(box_bounds((4.36, ty + 0.05, 7.18, 4.375, ty + 0.064, 7.42), uv=uvs["wc_chrome_metal"], mid=f"wc2-rack-raill-{ti}"))
    for px, pz, tag in ((4.37, 7.19, "a"), (4.60, 7.41, "b"), (4.37, 7.41, "c")):
        meshes.append({"id": f"wc2-rack-post-{tag}", "kind": "cylinder", "position": [px, 4.76, pz], "radiusTop": 0.008, "radiusBottom": 0.008, "height": 0.42, "radialSegments": 8, "uv": uvs["wc_chrome_metal"]})
    # Blue Duck cleaner bottle w/ red cap + mint green plastic water scoop on lower rack shelf
    meshes.append({"id": "wc2-duck-bottle", "kind": "cylinder", "position": [4.54, 4.70, 7.34], "radiusTop": 0.026, "radiusBottom": 0.036, "height": 0.20, "radialSegments": 10, "uv": uvs["bottle_blue"]})
    meshes.append({"id": "wc2-duck-cap", "kind": "cylinder", "position": [4.54, 4.82, 7.34], "radiusTop": 0.014, "radiusBottom": 0.018, "height": 0.04, "radialSegments": 8, "uv": uvs["cap_red"]})
    meshes.append({"id": "wc2-mint-scoop", "kind": "cylinder", "position": [4.44, 4.65, 7.30], "radiusTop": 0.055, "radiusBottom": 0.044, "height": 0.09, "radialSegments": 10, "uv": uvs["scoop_mint"]})
    # Clean 3D red-bristle broom leaning neatly under the corner caddy
    meshes.append(box_bounds((4.38, y0, 7.22, 4.60, y0 + 0.14, 7.30), uv=uvs["broom_red"], mid="wc2-broom-bristles"))
    meshes.append(box_bounds((4.42, y0 + 0.14, 7.23, 4.56, y0 + 0.19, 7.29), uv=uvs["cap_red"], mid="wc2-broom-cap"))
    meshes.append({"id": "wc2-broom-handle", "kind": "cylinder", "position": [4.49, _r(y0 + 0.68), 7.26], "radiusTop": 0.012, "radiusBottom": 0.012, "height": 0.98, "radialSegments": 8, "uv": uvs["broom_handle"]})

    # 6. True 3D Chrome Shower Mixer Faucet + Vertical Riser + Shower Head on Far Wall (X=4.98, Z=8.16)
    meshes.append(box_bounds((4.90, 4.30, 8.08, 5.00, 4.37, 8.24), uv=uvs["wc_chrome_metal"], hidden_faces=["px"], mid="wc2-shower-mixer"))
    meshes.append({"id": "wc2-shower-riser", "kind": "cylinder", "position": [4.95, 4.88, 8.16], "radiusTop": 0.012, "radiusBottom": 0.012, "height": 1.12, "radialSegments": 8, "uv": uvs["wc_chrome_metal"]})
    meshes.append(box_bounds((4.84, 5.42, 8.14, 4.96, 5.45, 8.18), uv=uvs["wc_chrome_metal"], mid="wc2-shower-arm"))
    meshes.append({"id": "wc2-shower-head", "kind": "cylinder", "position": [4.84, 5.39, 8.16], "radiusTop": 0.045, "radiusBottom": 0.068, "height": 0.04, "radialSegments": 12, "uv": uvs["wc_chrome_metal"]})

    colliders.extend([
        {"id": "wc2-lavabo-col", "minX": 1.70, "maxX": 2.26, "minY": y0, "maxY": y0 + 0.90, "minZ": 7.16, "maxZ": 7.64},
        {"id": "wc2-toilet-col", "minX": 2.66, "maxX": 3.14, "minY": y0, "maxY": y0 + 0.85, "minZ": 7.16, "maxZ": 7.86},
        {"id": "wc2-glass-fixed-col", "minX": 3.52, "maxX": 3.58, "minY": y0, "maxY": 5.52, "minZ": 7.16, "maxZ": 8.18},
        {"id": "wc2-hkt-col", "minX": 4.62, "maxX": 5.0, "minY": y0, "maxY": y1, "minZ": 7.16, "maxZ": 7.54},
        {"id": "wc2-door-leaf-col", "minX": 1.41, "maxX": 2.18, "minY": y0, "maxY": 5.45, "minZ": 8.74, "maxZ": 9.04},
    ])

    wc2_spawn = dict(bp_room["spawn"])
    wc2_spawn["x"] = 1.40
    wc2_spawn["z"] = 8.34
    wc2_spawn["yaw"] = -1.68

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", [bp_room["mainPhoto"]]),
        "spawn": wc2_spawn,
        "atlas": f"{url_prefix}/atlas.webp",
        "meshes": meshes,
        "cutouts": cutouts,
        "mirrors": mirrors,
        "colliders": colliders,
    }


# ---------------------------------------------------------------------------
# ROOM 4: Phòng học Tầng 2 (`phong-hoc-tang-2`)
# ---------------------------------------------------------------------------


def add_white_classroom_table(
    meshes: List[Dict[str, Any]],
    x0: float,
    x1: float,
    z0: float,
    z1: float,
    floor_y: float,
    top_uv: List[float],
    leg_uv: List[float],
    prefix: str,
    joined_center_leg: bool = True,
) -> None:
    y_top = floor_y + 0.75
    t_thick = 0.032
    leg_w = 0.036
    meshes.append(box_bounds((x0, y_top - t_thick, z0, x1, y_top, z1), uv=top_uv, mid=f"{prefix}-top"))
    leg_xs = [x0 + 0.04, x1 - 0.04]
    if joined_center_leg and (x1 - x0) > 1.8:
        xm = (x0 + x1) * 0.5
        leg_xs.extend([xm - 0.035, xm + 0.035])
    for i, lx in enumerate(leg_xs):
        meshes.append(box_bounds((lx - leg_w * 0.5, floor_y + 0.03, z0 + 0.03, lx + leg_w * 0.5, y_top - t_thick, z0 + 0.03 + leg_w), uv=leg_uv, mid=f"{prefix}-leg{i}-f"))
        meshes.append(box_bounds((lx - leg_w * 0.5, floor_y + 0.03, z1 - 0.03 - leg_w, lx + leg_w * 0.5, y_top - t_thick, z1 - 0.03), uv=leg_uv, mid=f"{prefix}-leg{i}-b"))
        meshes.append(box_bounds((lx - leg_w * 0.5, floor_y, z0 + 0.03, lx + leg_w * 0.5, floor_y + 0.03, z1 - 0.03), uv=leg_uv, mid=f"{prefix}-leg{i}-bot"))


def add_classroom_chair(
    meshes: List[Dict[str, Any]],
    cx: float,
    cz: float,
    floor_y: float,
    chair_uv: List[float],
    chrome_uv: List[float],
    facing: str,
    prefix: str,
) -> None:
    """Clean low-poly black mesh/leather office chair on sleek chrome cantilever sled frame (zero coplanar joint overlaps)."""
    hw, hd = 0.21, 0.20
    meshes.append(box_bounds((cx - hw, floor_y + 0.42, cz - hd, cx + hw, floor_y + 0.47, cz + hd), uv=chair_uv, mid=f"{prefix}-seat"))
    if facing == "-z":
        meshes.append(box_bounds((cx - hw, floor_y + 0.47, cz + hd - 0.04, cx + hw, floor_y + 0.88, cz + hd), uv=chair_uv, mid=f"{prefix}-back"))
    elif facing == "+z":
        meshes.append(box_bounds((cx - hw, floor_y + 0.47, cz - hd, cx + hw, floor_y + 0.88, cz - hd + 0.04), uv=chair_uv, mid=f"{prefix}-back"))
    else:
        meshes.append(box_bounds((cx - hw, floor_y + 0.47, cz - hd, cx - hw + 0.04, floor_y + 0.88, cz + hd), uv=chair_uv, mid=f"{prefix}-back"))
    # Sleek chrome tubular cantilever sled frame (exact butt joints -> zero Z-fighting)
    meshes.append(box_bounds((cx - hw, floor_y + 0.022, cz - hd + 0.02, cx - hw + 0.022, floor_y + 0.42, cz - hd + 0.044), uv=chrome_uv, mid=f"{prefix}-l1"))
    meshes.append(box_bounds((cx + hw - 0.022, floor_y + 0.022, cz - hd + 0.02, cx + hw, floor_y + 0.42, cz - hd + 0.044), uv=chrome_uv, mid=f"{prefix}-l2"))
    meshes.append(box_bounds((cx - hw, floor_y, cz - hd + 0.02, cx - hw + 0.022, floor_y + 0.022, cz + hd - 0.02), uv=chrome_uv, mid=f"{prefix}-r1"))
    meshes.append(box_bounds((cx + hw - 0.022, floor_y, cz - hd + 0.02, cx + hw, floor_y + 0.022, cz + hd - 0.02), uv=chrome_uv, mid=f"{prefix}-r2"))
    meshes.append(box_bounds((cx - hw + 0.022, floor_y, cz + hd - 0.042, cx + hw - 0.022, floor_y + 0.022, cz + hd - 0.02), uv=chrome_uv, mid=f"{prefix}-rb"))


def build_phong_hoc_t2(bp_room: Dict[str, Any]) -> Dict[str, Any]:
    spec_path = ROOMS_DIR / "tang2" / "phong-hoc-tang-2.json"
    out_dir = PUBLIC_TOUR_DIR / "tang2" / "phong-hoc-tang-2"
    url_prefix = "/tour/tang2/phong-hoc-tang-2"
    # Runs 4-corner homography JSON for floor marble sample
    lh.process_room_spec(spec_path, out_dir, url_prefix, REPO_ROOT)

    # Upgrade floor marble w/ clean 60x60cm porcelain tile grout grid
    floor_raw = lh.load_image_bgr(out_dir / "class_floor_marble.webp", use_cache=False)
    lh.save_webp(make_marble_floor_grid(floor_raw, 2), out_dir / "class_floor_marble.webp", quality=86)

    # Reuse crisp dark grey-brown veined marble wainscoting w/ straight top cap molding
    pt_wainscot = lh.load_image_bgr(PUBLIC_TOUR_DIR / "tang2" / "phong-trong-tang-2" / "wainscot_marble.webp", use_cache=False)
    lh.save_webp(pt_wainscot, out_dir / "class_wainscot.webp", quality=86)

    # Clean orthographic white double-beveled wall molding panels + deep dark navy pleated curtains + crisp fan grille cutout
    lh.save_webp(make_class_molding_panel(512, 768), out_dir / "class_molding_panel.webp", quality=86)
    lh.save_webp(make_navy_curtain_pleats(512, 512, folds=7), out_dir / "class_curtain_navy.webp", quality=86)
    lh.save_webp(make_fan_grille_cutout(256), out_dir / "class_wall_fan.webp", quality=88)

    # Pack clean Classroom 2 atlas (warm pearl-alabaster matte plaster matching real room photos)
    packer = lh.AtlasPacker(max_size=1536, padding=4, quality=86)
    packer.add_patch("class_mint_teal", make_realistic_plaster(256, 256, MINT_TEAL_BGR, vertical_shading=False, grain_amp=2.4, seed=401))
    packer.add_patch("class_mint_led", make_led_panel(192, 192, MINT_TEAL_BGR))
    packer.add_patch("class_ceiling_white", make_realistic_plaster(256, 256, CEIL_WARM_BGR, vertical_shading=False, grain_amp=2.2, seed=402))
    packer.add_patch("class_column_white", make_realistic_plaster(256, 256, PLASTER_WARM_BGR, vertical_shading=True, warm_bounce=True, grain_amp=2.7, seed=403))
    packer.add_patch("class_window_daylight", make_daylight_window_glass(256, 384))
    packer.add_patch("class_desk_white_top", make_smooth_plaster(256, 256, WHITE_MELAMINE_BGR, 1.0, seed=404))
    packer.add_patch("class_desk_leg_white", make_smooth_plaster(128, 128, WHITE_ALUM_BGR, 1.0, seed=405))
    packer.add_patch("class_chair_black", make_smooth_plaster(128, 128, CHAIR_BLACK_BGR, 2.5, seed=406))
    packer.add_patch("class_chrome", make_smooth_plaster(64, 64, CHROME_BGR, 1.0, seed=407))
    packer.add_patch("class_drawer_front", make_drawer_front(192, 256))
    atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")
    uvs = atlas_meta["uvs"]

    _clean_stale_webps(
        out_dir,
        {
            "atlas.webp",
            "class_floor_marble.webp",
            "class_wainscot.webp",
            "class_molding_panel.webp",
            "class_curtain_navy.webp",
            "class_wall_fan.webp",
        },
    )
    lh.assert_room_budget(out_dir)

    y0 = F2_Y
    y_w = F2_Y + 1.15  # 4.55
    y_m = F2_Y + 2.92  # 6.32
    y1 = F2_CEIL       # 6.60

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # Floor
    meshes.append(quad_floor(0.0, 5.0, 9.10, 15.60, y0, texture=f"{url_prefix}/class_floor_marble.webp", tile_size=[1.2, 1.2], mid="cl2-floor"))

    # Iconic Mint-Teal Recessed Drop Ceiling + 2 Crisp Round Recessed White LED Downlights
    meshes.append(quad_ceiling(0.0, 5.0, 9.10, 15.60, y1, uv=uvs["class_ceiling_white"], mid="cl2-ceiling-white-outer"))
    meshes.append(
        box_bounds(
            (1.05, 6.44, 10.10, 3.95, y1, 14.50),
            uv=uvs["class_mint_teal"],
            hidden_faces=["py"],
            mid="cl2-ceiling-mint-island",
        )
    )
    for idx, lz in enumerate((11.45, 13.35)):
        meshes.append(quad_ceiling(2.26, 2.74, lz - 0.24, lz + 0.24, 6.434, uv=uvs["class_mint_led"], mid=f"cl2-mint-led-{idx}"))

    # Mint-teal perimeter ceiling cove
    meshes.append(wall_spec((5.0, 9.16), (5.0, 15.60), y_m, y1, facing="right", uv=uvs["class_mint_teal"], mid="cl2-cove-east"))
    meshes.append(wall_spec((0.0, 9.16), (0.0, 15.60), y_m, y1, facing="left", uv=uvs["class_mint_teal"], mid="cl2-cove-west"))
    meshes.append(wall_spec((0.0, 9.16), (5.0, 9.16), y_m, y1, facing="right", uv=uvs["class_mint_teal"], mid="cl2-cove-north"))
    meshes.append(wall_spec((0.0, 15.60), (5.0, 15.60), y_m, y1, facing="left", uv=uvs["class_mint_teal"], mid="cl2-cove-south"))

    # Long East Wall X=5.0 (6 crisp straight white molding panels + marble wainscot + structural column)
    meshes.append(wall_spec((5.0, 9.16), (5.0, 15.60), y0, y_w, facing="right", texture=f"{url_prefix}/class_wainscot.webp", tile_size=[1.2, 1.15], mid="cl2-east-wainscot"))
    meshes.append(wall_spec((5.0, 9.16), (5.0, 12.10), y_w, y_m, facing="right", texture=f"{url_prefix}/class_molding_panel.webp", tile_size=[0.98, 1.77], mid="cl2-east-molding-1"))
    meshes.append(wall_spec((5.0, 12.34), (5.0, 15.60), y_w, y_m, facing="right", texture=f"{url_prefix}/class_molding_panel.webp", tile_size=[1.087, 1.77], mid="cl2-east-molding-2"))
    meshes.append(box_bounds((4.84, y0, 12.10, 5.0, y_w, 12.34), texture=f"{url_prefix}/class_wainscot.webp", tile_size=[1.2, 1.15], hidden_faces=["px", "py", "ny"], mid="cl2-col-east-lower"))
    meshes.append(box_bounds((4.84, y_w, 12.10, 5.0, y_m, 12.34), uv=uvs["class_column_white"], hidden_faces=["px", "py", "ny"], mid="cl2-col-east-upper"))

    # Real 3D Wall-Mounted Electric Fan on East Wall (X=4.84..5.00, Z=10.75, Y=5.62)
    meshes.append(box_bounds((4.95, 5.52, 10.69, 5.00, 5.70, 10.81), uv=uvs["class_desk_leg_white"], hidden_faces=["px"], mid="cl2-fan-wallmount"))
    meshes.append(
        {
            "id": "cl2-fan-motor",
            "kind": "cylinder",
            "position": [4.89, 5.62, 10.75],
            "radiusTop": 0.052,
            "radiusBottom": 0.058,
            "height": 0.14,
            "radialSegments": 10,
            "rotation": [0.0, 0.0, round(math.pi / 2, 4)],
            "uv": uvs["class_desk_leg_white"],
        }
    )
    cutouts.append(
        {
            "id": "cl2-wall-fan-grille",
            "texture": f"{url_prefix}/class_wall_fan.webp",
            "corners": [
                [4.81, 5.84, 10.97],
                [4.81, 5.84, 10.53],
                [4.81, 5.40, 10.53],
                [4.81, 5.40, 10.97],
            ],
            "alphaTest": 0.3,
            "transparent": True,
            "doubleSide": True,
        }
    )

    # Long West Wall X=0.0 + North Wall Z=9.16
    meshes.append(wall_spec((0.0, 9.16), (0.0, 15.60), y0, y_w, facing="left", texture=f"{url_prefix}/class_wainscot.webp", tile_size=[1.2, 1.15], mid="cl2-west-wainscot"))
    meshes.append(wall_spec((0.0, 9.16), (0.0, 12.10), y_w, y_m, facing="left", texture=f"{url_prefix}/class_molding_panel.webp", tile_size=[0.98, 1.77], mid="cl2-west-molding-1"))
    meshes.append(wall_spec((0.0, 12.34), (0.0, 15.60), y_w, y_m, facing="left", texture=f"{url_prefix}/class_molding_panel.webp", tile_size=[1.087, 1.77], mid="cl2-west-molding-2"))
    meshes.append(box_bounds((0.0, y0, 12.10, 0.16, y_w, 12.34), texture=f"{url_prefix}/class_wainscot.webp", tile_size=[1.2, 1.15], hidden_faces=["nx", "py", "ny"], mid="cl2-col-west-lower"))
    meshes.append(box_bounds((0.0, y_w, 12.10, 0.16, y_m, 12.34), uv=uvs["class_column_white"], hidden_faces=["nx", "py", "ny"], mid="cl2-col-west-upper"))

    meshes.append(
        wall_spec(
            (0.0, 9.16), (5.0, 9.16), y0, y_w,
            facing="right",
            openings=[{"startDist": 0.20, "endDist": 1.12, "bottomOffset": 0.0, "topOffset": 1.15}],
            texture=f"{url_prefix}/class_wainscot.webp",
            tile_size=[1.2, 1.15],
            mid="cl2-north-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (0.0, 9.16), (5.0, 9.16), y_w, y_m,
            facing="right",
            openings=[{"startDist": 0.20, "endDist": 1.12, "bottomOffset": 0.0, "topOffset": 0.95}],
            texture=f"{url_prefix}/class_molding_panel.webp",
            tile_size=[1.0, 1.77],
            mid="cl2-north-molding",
        )
    )

    # Front Facade Wall Z=15.60 (3D white-framed daylight window + rich dark navy pleated curtains)
    meshes.append(
        wall_spec(
            (0.0, 15.60), (5.0, 15.60), y0, y_w,
            facing="left",
            openings=[{"startDist": 3.90, "endDist": 4.78, "bottomOffset": 0.82, "topOffset": 1.15}],
            texture=f"{url_prefix}/class_wainscot.webp",
            tile_size=[1.2, 1.15],
            mid="cl2-south-wainscot",
        )
    )
    meshes.append(
        wall_spec(
            (0.0, 15.60), (5.0, 15.60), y_w, y_m,
            facing="left",
            openings=[{"startDist": 3.90, "endDist": 4.78, "bottomOffset": 0.0, "topOffset": 1.40}],
            uv=uvs["class_column_white"],
            mid="cl2-south-upper",
        )
    )
    # 3D White-framed bright front side window (overlapped 3cm on all sides for zero sky slit)
    meshes.append(
        {
            "id": "cl2-front-window-glass",
            "kind": "quad",
            "corners": [[4.81, 5.98, 15.58], [3.87, 5.98, 15.58], [3.87, 4.19, 15.58], [4.81, 4.19, 15.58]],
            "uv": uvs["class_window_daylight"],
        }
    )
    meshes.append(box_bounds((3.88, 4.20, 15.51, 4.80, 4.26, 15.59), uv=uvs["class_desk_leg_white"], mid="cl2-win-sill"))
    meshes.append(box_bounds((3.88, 5.91, 15.51, 4.80, 5.97, 15.59), uv=uvs["class_desk_leg_white"], mid="cl2-win-head"))
    meshes.append(box_bounds((3.88, 4.26, 15.51, 3.94, 5.91, 15.59), uv=uvs["class_desk_leg_white"], mid="cl2-win-l"))
    meshes.append(box_bounds((4.74, 4.26, 15.51, 4.80, 5.91, 15.59), uv=uvs["class_desk_leg_white"], mid="cl2-win-r"))
    meshes.append(box_bounds((3.94, 5.42, 15.53, 4.74, 5.46, 15.58), uv=uvs["class_desk_leg_white"], mid="cl2-win-transom"))

    # Deep rich dark navy floor-to-ceiling pleated curtains
    meshes.append(
        box_bounds(
            (0.18, y0, 15.44, 3.78, 6.30, 15.56),
            texture=f"{url_prefix}/class_curtain_navy.webp",
            tile_size=[1.2, 2.9],
            hidden_faces=["pz", "ny"],
            mid="cl2-curtain-navy",
        )
    )

    # --- Classroom 2 Furniture (Spotless White Steel-Frame Tables + Chrome-Frame Black Cantilever Chairs) ---
    top_uv = uvs["class_desk_white_top"]
    leg_uv = uvs["class_desk_leg_white"]
    chair_uv = uvs["class_chair_black"]
    chrome_uv = uvs["class_chrome"]

    add_white_classroom_table(meshes, 3.55, 4.95, 9.22, 9.80, y0, top_uv, leg_uv, "cl2-teacher-desk", joined_center_leg=False)
    add_white_classroom_table(meshes, 4.35, 4.95, 9.80, 10.55, y0, top_uv, leg_uv, "cl2-teacher-return", joined_center_leg=False)
    meshes.append(
        box_bounds(
            (4.40, y0, 9.84, 4.86, y0 + 0.64, 10.32),
            face_uvs={"nx": uvs["class_drawer_front"], "pz": uvs["class_desk_white_top"], "nz": uvs["class_desk_white_top"], "px": uvs["class_desk_white_top"], "py": uvs["class_desk_white_top"], "ny": None},
            mid="cl2-teacher-drawer",
        )
    )
    add_classroom_chair(meshes, 4.05, 10.12, y0, chair_uv, chrome_uv, "+x", "cl2-chair-teacher")

    rows_cfg = [
        ("row1", 1.85, 4.95, 10.55, 11.13, [2.40, 3.75, 4.35]),
        ("row2", 1.50, 4.95, 11.72, 12.30, [2.05, 3.55, 4.35]),
        ("row3", 1.50, 4.95, 12.88, 13.46, [2.05, 3.55, 4.35]),
        ("row4", 1.50, 4.95, 14.05, 14.63, [2.05, 3.55, 4.35]),
    ]
    for rname, rx0, rx1, rz0, rz1, chair_xs in rows_cfg:
        add_white_classroom_table(meshes, rx0, rx1, rz0, rz1, y0, top_uv, leg_uv, f"cl2-{rname}")
        for ci, chx in enumerate(chair_xs):
            add_classroom_chair(meshes, chx, rz1 + 0.24, y0, chair_uv, chrome_uv, "-z", f"cl2-{rname}-ch{ci}")

    add_white_classroom_table(meshes, 0.28, 1.16, 14.00, 14.75, y0, top_uv, leg_uv, "cl2-corner-table", joined_center_leg=False)

    colliders.extend([
        {"id": "cl2-teacher-desk-col", "minX": 3.55, "maxX": 4.95, "minY": y0, "maxY": y0 + 0.85, "minZ": 9.22, "maxZ": 10.55},
        {"id": "cl2-row1-col", "minX": 1.85, "maxX": 4.95, "minY": y0, "maxY": y0 + 0.85, "minZ": 10.55, "maxZ": 11.40},
        {"id": "cl2-row2-col", "minX": 1.50, "maxX": 4.95, "minY": y0, "maxY": y0 + 0.85, "minZ": 11.72, "maxZ": 12.56},
        {"id": "cl2-row3-col", "minX": 1.50, "maxX": 4.95, "minY": y0, "maxY": y0 + 0.85, "minZ": 12.88, "maxZ": 13.72},
        {"id": "cl2-row4-col", "minX": 1.50, "maxX": 4.95, "minY": y0, "maxY": y0 + 0.85, "minZ": 14.05, "maxZ": 14.90},
        {"id": "cl2-corner-table-col", "minX": 0.28, "maxX": 1.16, "minY": y0, "maxY": y0 + 0.85, "minZ": 14.00, "maxZ": 14.75},
        {"id": "cl2-curtain-col", "minX": 0.18, "maxX": 3.80, "minY": y0, "maxY": 6.30, "minZ": 15.42, "maxZ": 15.60},
    ])

    return {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "statusNote": bp_room.get("statusNote"),
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room.get("sourcePhotos", [bp_room["mainPhoto"]]),
        "spawn": bp_room["spawn"],
        "atlas": f"{url_prefix}/atlas.webp",
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }


# ---------------------------------------------------------------------------
# STAIRCASE 2 -> 3 & DESCENDING 2 -> 1 (True 3D Turned Balusters & Handrails!)
# ---------------------------------------------------------------------------


def add_3d_turned_baluster(
    meshes: List[Dict[str, Any]],
    x: float,
    y_base: float,
    z: float,
    height: float,
    wood_uv: List[float],
    prefix: str,
    inset: float = 0.0,
) -> None:
    """Real 3D turned mahogany staircase baluster (square plinth + tapered shaft + urn bulge + neck)."""
    # Square plinth base sitting cleanly on step tread
    plinth_h = 0.15
    hp = max(0.014, 0.028 - inset)
    meshes.append(box_bounds((x - hp, y_base, z - hp, x + hp, y_base + plinth_h, z + hp), uv=wood_uv, hidden_faces=["ny"], mid=f"{prefix}-plinth"))
    # Slender shaft from plinth to handrail underside
    shaft_h = max(0.20, height - plinth_h)
    meshes.append(
        {
            "id": f"{prefix}-shaft",
            "kind": "cylinder",
            "position": [_r(x), _r(y_base + plinth_h + shaft_h * 0.5), _r(z)],
            "radiusTop": _r(max(0.010, 0.017 - inset * 0.5)),
            "radiusBottom": _r(max(0.012, 0.021 - inset * 0.5)),
            "height": _r(shaft_h),
            "radialSegments": 8,
            "uv": wood_uv,
        }
    )
    # Decorative turned mahogany urn bulge (matching cauthang1-2.jpg & cauthang3-2.jpg profile)
    bulge_y = y_base + plinth_h + shaft_h * 0.62
    br = max(0.016, 0.029 - inset * 0.6)
    meshes.append(
        {
            "id": f"{prefix}-bulge",
            "kind": "cylinder",
            "position": [_r(x), _r(bulge_y), _r(z)],
            "radiusTop": _r(br),
            "radiusBottom": _r(br),
            "height": 0.11,
            "radialSegments": 8,
            "uv": wood_uv,
        }
    )


def add_3d_newel_post(
    meshes: List[Dict[str, Any]],
    x: float,
    y_base: float,
    z: float,
    wood_uv: List[float],
    prefix: str,
    inset: float = 0.0,
) -> None:
    """Real 3D turned mahogany newel post with square pedestal & round carved ball finial."""
    hb = max(0.030, 0.055 - inset)
    meshes.append(box_bounds((x - hb, y_base, z - hb, x + hb, y_base + 0.24 - inset, z + hb), uv=wood_uv, hidden_faces=["ny"], mid=f"{prefix}-base"))
    meshes.append({"id": f"{prefix}-shaft", "kind": "cylinder", "position": [_r(x), _r(y_base + 0.56), _r(z)], "radiusTop": _r(max(0.028, 0.042 - inset * 0.7)), "radiusBottom": _r(max(0.032, 0.048 - inset * 0.7)), "height": 0.64, "radialSegments": 10, "uv": wood_uv})
    meshes.append({"id": f"{prefix}-neck", "kind": "cylinder", "position": [_r(x), _r(y_base + 0.90), _r(z)], "radiusTop": _r(max(0.022, 0.032 - inset * 0.5)), "radiusBottom": _r(max(0.028, 0.042 - inset * 0.7)), "height": 0.06, "radialSegments": 10, "uv": wood_uv})
    # Carved 3-tier round finial knob
    meshes.append({"id": f"{prefix}-finial-b", "kind": "cylinder", "position": [_r(x), _r(y_base + 0.955), _r(z)], "radiusTop": _r(max(0.038, 0.054 - inset * 0.7)), "radiusBottom": _r(max(0.024, 0.034 - inset * 0.5)), "height": 0.045, "radialSegments": 10, "uv": wood_uv})
    meshes.append({"id": f"{prefix}-finial-m", "kind": "cylinder", "position": [_r(x), _r(y_base + 0.995), _r(z)], "radiusTop": _r(max(0.038, 0.054 - inset * 0.7)), "radiusBottom": _r(max(0.038, 0.054 - inset * 0.7)), "height": 0.038, "radialSegments": 10, "uv": wood_uv})
    meshes.append({"id": f"{prefix}-finial-t", "kind": "cylinder", "position": [_r(x), _r(y_base + 1.032), _r(z)], "radiusTop": _r(max(0.016, 0.022 - inset * 0.4)), "radiusBottom": _r(max(0.038, 0.054 - inset * 0.7)), "height": 0.038, "radialSegments": 10, "uv": wood_uv})


def add_stair_flight_meshes(
    meshes: List[Dict[str, Any]],
    *,
    x_min: float,
    x_max: float,
    z_min: float,
    z_max: float,
    y_start: float,
    y_end: float,
    direction: int,  # +1 ascending +X, -1 ascending -X
    steps: int,
    rail_z: float,
    granite_tex: str,
    uvs: Dict[str, List[float]],
    prefix: str,
    y_offset: float = 0.0,
    soffit_thickness: float = 0.24,
    baluster_inset: float = 0.0,
) -> None:
    """Builds watertight non-overlapping granite steps + cleanly seated sloped plaster soffit + smooth 3D mahogany handrail + 10 3D turned balusters."""
    dx = (x_max - x_min) / float(steps)
    dy = (y_end - y_start) / float(steps)

    # Continuous handrail line between newels at X=1.28 and X=3.98
    newel_x0, newel_x1 = 1.28, 3.98
    run_len = newel_x1 - newel_x0
    rise_len = y_end - y_start
    rail_len = math.hypot(run_len, rise_len)
    slope_ang = math.atan2(rise_len, run_len) * (1.0 if direction == 1 else -1.0)
    rail_mid_x = (newel_x0 + newel_x1) * 0.5
    rail_mid_y = (y_start + y_end) * 0.5 + 0.90 + y_offset
    rail_y_at_x0 = (y_start if direction == 1 else y_end) + 0.90 + y_offset
    rail_y_at_x1 = (y_end if direction == 1 else y_start) + 0.90 + y_offset

    for i in range(steps):
        if direction == 1:
            x0_c = x_min + i * dx
            x1_c = x_min + (i + 1) * dx
        else:
            x1_c = x_max - i * dx
            x0_c = x_max - (i + 1) * dx
        sy_top = y_start + (i + 1) * dy + y_offset
        # Exact butt between consecutive steps in X (zero cheek coplanar Z-fighting!) + 6.8cm solid underside into soffit
        sy_bot = y_start + i * dy + y_offset - 0.068
        meshes.append(
            box_bounds(
                (x0_c, sy_bot, z_min, x1_c, sy_top, z_max),
                texture=granite_tex,
                tile_size=[0.6, 0.6],
                mid=f"{prefix}-step-{i}",
            )
        )
        # Real 3D turned mahogany baluster seated cleanly on every step into handrail underside (0mm gap / 0mm poke!)
        bx = (x0_c + x1_c) * 0.5
        t_x = max(0.0, min(1.0, (bx - newel_x0) / run_len))
        y_rail_at_bx = rail_y_at_x0 + t_x * (rail_y_at_x1 - rail_y_at_x0)
        bal_h = max(0.72, y_rail_at_bx - sy_top)
        add_3d_turned_baluster(meshes, bx, sy_top, rail_z, bal_h, uvs["mahogany_wood"], f"{prefix}-bal-{i}", inset=baluster_inset)

    # Smooth sloped matte plaster soffit cleanly seated 2.2cm INSIDE void-side granite stringer, 8mm inside X ends,
    # and 5.5cm below step inner corners -> ZERO sawtooth sliver, ZERO step-end or cheek Z-fighting!
    if direction == 1:
        # Flight 1: open void on -Z (z_min=5.90), south wall on +Z (z_max=7.10)
        sof_min_z = z_min + 0.022
        sof_max_z = z_max - 0.012
    else:
        # Flight 2: north wall on -Z (z_min=4.30), open void on +Z (z_max=5.50)
        sof_min_z = z_min + 0.012
        sof_max_z = z_max - 0.024

    meshes.append(
        {
            "id": f"{prefix}-soffit",
            "kind": "ramp",
            "minX": _r(x_min + 0.010),
            "maxX": _r(x_max - 0.010),
            "minZ": _r(sof_min_z),
            "maxZ": _r(sof_max_z),
            "yStart": _r(y_start + y_offset - 0.055),
            "yEnd": _r(y_end + y_offset - 0.055),
            "axis": "x",
            "direction": direction,
            "thickness": _r(soffit_thickness),
            "uv": uvs["stair_soffit_white"],
        }
    )

    meshes.append(
        {
            "id": f"{prefix}-handrail",
            "kind": "box",
            "position": [_r(rail_mid_x), _r(rail_mid_y), _r(rail_z)],
            "size": [_r(rail_len), _r(max(0.050, 0.068 - baluster_inset)), _r(max(0.058, 0.078 - baluster_inset))],
            "rotation": [0.0, 0.0, _r(slope_ang)],
            "uv": uvs["mahogany_handrail"],
        }
    )


def build_stairs_t2(bp_stairs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out_dir = PUBLIC_TOUR_DIR / "cauthang" / "tang2-3"
    url_prefix = "/tour/cauthang/tang2-3"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Clean speckled grey granite + realistic matte cool pearl grey-sage stairwell plaster (#C9D0CE, vertical bounce!)
    lh.save_webp(make_speckled_granite(512, 512, seed=501), out_dir / "granite_stair.webp", quality=86)
    lh.save_webp(
        make_realistic_plaster(512, 512, PLASTER_COOL_BGR, vertical_shading=True, warm_bounce=False, grain_amp=2.9, seed=502),
        out_dir / "stair_wall_plaster.webp",
        quality=86,
    )

    # Clean orthographic stairwell atlas (rich mahogany woodgrain + matte concrete soffit + flat slab fascia plaster)
    packer = lh.AtlasPacker(max_size=1024, padding=4, quality=86)
    packer.add_patch("mahogany_wood", make_woodgrain(192, 384, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=503))
    packer.add_patch("mahogany_handrail", make_woodgrain(384, 128, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=False, seed=504))
    packer.add_patch("stair_soffit_white", make_realistic_plaster(256, 256, SOFFIT_COOL_BGR, vertical_shading=False, grain_amp=2.6, seed=505))
    packer.add_patch("stair_wall_flat", make_realistic_plaster(256, 256, PLASTER_COOL_BGR, vertical_shading=False, grain_amp=2.6, seed=506))
    atlas_meta = packer.pack_and_save(out_dir / "atlas.webp")
    uvs = atlas_meta["uvs"]

    _clean_stale_webps(out_dir, {"atlas.webp", "granite_stair.webp", "stair_wall_plaster.webp"})
    lh.assert_room_budget(out_dir)

    granite_url = f"{url_prefix}/granite_stair.webp"
    plaster_url = f"{url_prefix}/stair_wall_plaster.webp"

    bp_down = next(s for s in bp_stairs if s["id"] == "cauthang-2-1-down")
    bp_up = next(s for s in bp_stairs if s["id"] == "cauthang-2-3")

    # --- 1. Staircase 2->3 Ascending (`cauthang-2-3`) ---
    up_meshes: List[Dict[str, Any]] = []
    up_colliders: List[Dict[str, Any]] = []

    add_stair_flight_meshes(
        up_meshes,
        x_min=1.25, x_max=4.00, z_min=5.90, z_max=7.10,
        y_start=F2_Y, y_end=MID_Y, direction=1, steps=10,
        rail_z=5.93, granite_tex=granite_url, uvs=uvs, prefix="st23-f1",
        soffit_thickness=0.24,
    )
    up_meshes.append(box_bounds((4.00, MID_Y - 0.20, 4.30, 5.00, MID_Y, 7.10), texture=granite_url, tile_size=[0.6, 0.6], mid="st23-mid-landing"))
    up_meshes.append(
        box_bounds(
            (4.005, MID_Y - 0.305, 4.31, 4.98, MID_Y - 0.20, 7.055),
            uv=uvs["stair_soffit_white"],
            hidden_faces=["py", "px"],
            mid="st23-mid-landing-soffit",
        )
    )
    add_stair_flight_meshes(
        up_meshes,
        x_min=1.25, x_max=4.00, z_min=4.30, z_max=5.50,
        y_start=MID_Y, y_end=F3_Y, direction=-1, steps=10,
        rail_z=5.47, granite_tex=granite_url, uvs=uvs, prefix="st23-f2",
        soffit_thickness=0.255,
    )

    # Real 3D carved mahogany newel posts at EVERY flight top & bottom + seamless mid-landing & landing U-turn guardrails!
    add_3d_newel_post(up_meshes, 1.28, F2_Y, 5.93, uvs["mahogany_wood"], "st23-newel-f1")
    add_3d_newel_post(up_meshes, 3.98, MID_Y, 5.93, uvs["mahogany_wood"], "st23-newel-mid1")
    add_3d_newel_post(up_meshes, 3.98, MID_Y, 5.47, uvs["mahogany_wood"], "st23-newel-mid2")
    add_3d_newel_post(up_meshes, 1.28, F3_Y - 0.006, 5.47, uvs["mahogany_wood"], "st23-newel-f2-top")
    # Mid-landing short return handrail bridging Z=5.47..5.93 at X=3.98
    up_meshes.append(box_bounds((3.94, MID_Y + 0.87, 5.47, 4.02, MID_Y + 0.94, 5.93), uv=uvs["mahogany_handrail"], mid="st23-mid-guardrail"))
    add_3d_turned_baluster(up_meshes, 3.98, MID_Y, 5.70, 0.87, uvs["mahogany_wood"], "st23-mid-bal-c")
    # Floor 2 landing guard handrail bridging Z=5.47..5.93 at X=1.28 + 2 real 3D balusters
    up_meshes.append(box_bounds((1.24, F2_Y + 0.87, 5.47, 1.32, F2_Y + 0.94, 5.93), uv=uvs["mahogany_handrail"], mid="st23-landing-guardrail"))
    add_3d_turned_baluster(up_meshes, 1.28, F2_Y, 5.62, 0.87, uvs["mahogany_wood"], "st23-land-bal-0")
    add_3d_turned_baluster(up_meshes, 1.28, F2_Y, 5.78, 0.87, uvs["mahogany_wood"], "st23-land-bal-1")

    # Stairwell enclosing walls strictly Y=3.4..6.80 (clean headroom into Floor 3, zero cross-floor wall z-fighting!)
    # st23-wall-south at Z=7.046 (14mm inside Floor 3's Z=7.060 shaft wall; starts at X=1.31 flush w/ hl-stair-pillar)
    up_meshes.append(wall_spec((4.985, 4.30), (4.985, 7.046), F2_Y, F3_Y, facing="right", texture=plaster_url, tile_size=[2.0, 3.40], mid="st23-wall-east"))
    up_meshes.append(wall_spec((1.25, 4.36), (4.985, 4.36), F2_Y, F3_Y, facing="right", texture=plaster_url, tile_size=[2.0, 3.40], mid="st23-wall-north"))
    up_meshes.append(wall_spec((1.31, 7.046), (4.985, 7.046), F2_Y, F3_Y, facing="left", texture=plaster_url, tile_size=[2.0, 3.40], mid="st23-wall-south"))
    # Flush 0.20m Floor 2->3 concrete slab fascia at X=1.236 (14mm clear of Floor 3's X=1.250 void edge!)
    up_meshes.append(wall_spec((1.236, 4.30), (1.236, 7.10), F2_CEIL - 0.02, F3_Y, facing="left", uv=uvs["stair_wall_flat"], mid="st23-ceil-step-fascia"))

    up_colliders.extend([
        {"id": "st23-void-col", "minX": 1.25, "maxX": 4.00, "minY": 1.70, "maxY": 7.40, "minZ": 5.50, "maxZ": 5.90},
        {"id": "st23-south-wall-col", "minX": 1.25, "maxX": 5.00, "minY": F2_Y, "maxY": 7.40, "minZ": 7.04, "maxZ": 7.16},
    ])

    stair_up = dict(bp_up)
    stair_up["atlas"] = f"{url_prefix}/atlas.webp"
    stair_up["meshes"] = up_meshes
    stair_up["cutouts"] = []
    stair_up["colliders"] = up_colliders

    # --- 2. Descending Stair 2->1 (`cauthang-2-1-down`) ---
    # Nested cleanly 14mm inside Floor 1's primary `cauthang-1-2` (every tread, riser, cheek & newel >=12mm clear when Floor 1+2 co-mount!)
    down_meshes: List[Dict[str, Any]] = []
    add_stair_flight_meshes(
        down_meshes,
        x_min=1.236, x_max=3.986, z_min=4.316, z_max=5.484,
        y_start=1.70, y_end=F2_Y, direction=-1, steps=10,
        rail_z=5.47, granite_tex=granite_url, uvs=uvs, prefix="st21-f2",
        y_offset=-0.014,
        soffit_thickness=0.22,
        baluster_inset=0.014,
    )
    down_meshes.append(box_bounds((4.014, 1.52, 4.316, 4.986, 1.684, 7.084), texture=granite_url, tile_size=[0.6, 0.6], mid="st21-mid-landing"))
    add_3d_newel_post(down_meshes, 1.28, F2_Y - 0.014, 5.47, uvs["mahogany_wood"], "st21-newel-top", inset=0.022)
    add_3d_newel_post(down_meshes, 3.98, 1.684, 5.47, uvs["mahogany_wood"], "st21-newel-mid2", inset=0.022)
    add_3d_newel_post(down_meshes, 3.98, 1.684, 5.93, uvs["mahogany_wood"], "st21-newel-mid1", inset=0.022)
    down_meshes.append(box_bounds((3.954, 2.548, 5.486, 4.004, 2.602, 5.914), uv=uvs["mahogany_handrail"], mid="st21-mid-guardrail"))
    add_3d_turned_baluster(down_meshes, 3.98, 1.684, 5.70, 0.864, uvs["mahogany_wood"], "st21-mid-bal-c", inset=0.014)

    # Watertight lower stairwell shaft envelope (Y=-0.03..3.45, offset 14-30mm clear of Floor 1 surfaces -> 0% sky leak, 0 z-fighting!)
    down_meshes.extend([
        quad_floor(-0.03, 5.03, -0.03, 7.13, -0.03, texture=granite_url, tile_size=[0.6, 0.6], mid="st21-shaft-floor-main"),
        quad_floor(-0.03, 1.28, 7.13, 14.83, -0.03, texture=granite_url, tile_size=[0.6, 0.6], mid="st21-shaft-floor-corr"),
        wall_spec((5.03, -0.03), (5.03, 7.13), -0.03, F2_Y + 0.05, facing="right", texture=plaster_url, tile_size=[2.0, 3.48], mid="st21-shaft-wall-east"),
        wall_spec((-0.03, -0.03), (-0.03, 14.83), -0.03, F2_Y + 0.05, facing="left", texture=plaster_url, tile_size=[2.0, 3.48], mid="st21-shaft-wall-west"),
        wall_spec((-0.03, -0.03), (5.03, -0.03), -0.03, F2_Y + 0.05, facing="right", texture=plaster_url, tile_size=[2.0, 3.48], mid="st21-shaft-wall-north"),
        wall_spec((1.25, 7.13), (5.03, 7.13), -0.03, F2_Y + 0.05, facing="left", texture=plaster_url, tile_size=[2.0, 3.48], mid="st21-shaft-wall-south-sied"),
        wall_spec((-0.03, 14.83), (1.26, 14.83), -0.03, F2_Y + 0.05, facing="left", texture=plaster_url, tile_size=[2.0, 3.48], mid="st21-shaft-wall-south-far"),
        quad_ceiling(-0.03, 5.03, -0.03, 4.30, 3.22, uv=uvs["stair_soffit_white"], mid="st21-shaft-ceil-pantry"),
        quad_ceiling(-0.03, 1.28, 4.30, 14.83, 3.22, uv=uvs["stair_soffit_white"], mid="st21-shaft-ceil-landing"),
        wall_spec((1.25, 4.282), (5.03, 4.282), 3.20, F2_Y - 0.012, facing="right", uv=uvs["stair_wall_flat"], mid="st21-slab-fascia-north"),
        wall_spec((1.25, 7.116), (5.03, 7.116), 3.20, F2_Y - 0.012, facing="left", uv=uvs["stair_wall_flat"], mid="st21-slab-fascia-south"),
        wall_spec((1.236, 4.30), (1.236, 7.10), 3.20, F2_Y - 0.012, facing="left", uv=uvs["stair_wall_flat"], mid="st21-slab-fascia-west"),
    ])

    stair_down = dict(bp_down)
    stair_down["atlas"] = f"{url_prefix}/atlas.webp"
    stair_down["meshes"] = down_meshes
    stair_down["cutouts"] = []
    stair_down["colliders"] = []

    return [stair_down, stair_up]


def main() -> int:
    bp = json.loads(BLUEPRINT_PATH.read_text(encoding="utf-8"))
    bp_f2 = next(fl for fl in bp["floors"] if fl["id"] == "tang2")
    rooms_by_id = {r["id"]: r for r in bp_f2["rooms"]}

    rooms = [
        build_phong_trong_t2(rooms_by_id["phong-trong-tang-2"]),
        build_hanh_lang_t2(rooms_by_id["hanh-lang-cau-thang-t2"]),
        build_nha_ve_sinh_t2(rooms_by_id["nha-ve-sinh-t2"]),
        build_phong_hoc_t2(rooms_by_id["phong-hoc-tang-2"]),
    ]
    stairs = build_stairs_t2(bp_f2["stairs"])

    floor_colliders = [
        {"id": "f2-ext-west", "minX": -0.20, "maxX": 0.0, "minY": F2_Y, "maxY": F2_CEIL, "minZ": -0.20, "maxZ": 15.80},
        {"id": "f2-ext-east", "minX": 5.0, "maxX": 5.20, "minY": F2_Y, "maxY": F3_Y + 0.60, "minZ": -0.20, "maxZ": 15.80},
        {"id": "f2-ext-north", "minX": 0.0, "maxX": 5.0, "minY": F2_Y, "maxY": F2_CEIL, "minZ": -0.20, "maxZ": 0.0},
        {"id": "f2-ext-south", "minX": 0.0, "maxX": 5.0, "minY": F2_Y, "maxY": F2_CEIL, "minZ": 15.60, "maxZ": 15.80},
    ]

    floor_manifest: Dict[str, Any] = {
        "id": bp_f2["id"],
        "folderName": bp_f2["folderName"],
        "displayName": bp_f2["displayName"],
        "elevationY": bp_f2["elevationY"],
        "ceilingHeight": bp_f2["ceilingHeight"],
        "slabThickness": bp_f2.get("slabThickness", 0.2),
        "spawn": bp_f2["spawn"],
        "rooms": rooms,
        "stairs": stairs,
        "colliders": floor_colliders,
    }

    MANIFEST_OUT.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_OUT.write_text(
        json.dumps(floor_manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    print(f"Wrote Floor 2 manifest fragment: {MANIFEST_OUT}")
    for sub in ("tang2/phong-trong-tang-2", "tang2/hanh-lang-cau-thang-t2", "tang2/nha-ve-sinh-t2", "tang2/phong-hoc-tang-2", "cauthang/tang2-3"):
        b = lh.assert_room_budget(PUBLIC_TOUR_DIR / sub)
        print(f"  {sub}: {b['fileCount']} WebPs, {b['totalMB']:.3f} MB ({b['totalBytes'] // 1024} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

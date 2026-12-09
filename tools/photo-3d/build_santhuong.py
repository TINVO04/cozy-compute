#!/usr/bin/env python3
"""
Floor 4 Rooftop Terrace (`san-thuong`, `elevationY = 10.20 m`), 360° KDC Phú Gia 2 Biên Hòa
Neighborhood Scenery, and Descending Staircase (`cauthang-st-3-down`) Photo-3D Asset Builder.

Built directly from the 4 real rooftop photos + KDC Phú Gia 2 street facade reference photos:
1. Photo 1 (`media_1796808948574_3dc0e994.jpg`): Flight 2 ascending under cyan X-Lite skylight grid
2. Photo 2 (`media_1796808957113_02fabb4e.jpg`): Mid-landing looking -X up Flight 2 toward closed
   brushed stainless-steel vertical-ribbed rooftop door
3. Photo 3 (`media_1796808965817_c60b20e0.jpg`): Standing NW on rooftop looking SE across white
   stairwell penthouse box, dark glossy smoked-bronze polycarbonate roof, outward-swung stainless
   door, horizontal Sơn Hà water tank on steel stand, dark green shade mesh, red tile roof & trees
4. Photo 4 (`media_1796808997313_7c3be6e6.jpg`): Back rooftop deck looking -Z north: 40x40 grey
   ceramic roof tiles, 2 terracotta plant pots on bricks, mint-green capped back parapet with grey
   & blue PVC pipes, steel pergola trellis frame, dark green shade mesh, and neighboring tanks
5. Facade Ref (`media_1796806917490_8c1f78d0.jpg` & `vietdevpro/matngoaicongty.jpg`): Real 3-story
   KDC Phú Gia 2 neighboring townhouses (cool slate-grey & warm cream facades, glass balconies)

Strictly enforces the locked Floor 3 <-> Rooftop penthouse contract (`#139`, `#142`, `#146`, `#155`):
- ZERO rooftop exterior prop enters the stairwell volume `[1.23..5.02] x [4.28..7.04]` below `Y=12.14`
  (shade cloth, shade poles, and grey feed pipe all stay strictly north of `Z=4.14`!).
- Clear walkable rooftop doorway: `X = 1.13..1.25, Z = 4.35..5.50, Y = 10.20..12.00`
- Granite doorway threshold strictly in reveal `X = 1.13..1.25, Z = 4.35..5.50`
- Penthouse wall tops tuck cleanly `12-15mm` inside the `40mm` sloped roof slab (ZERO sliver gap!)
- Sloped dark glossy polycarbonate roof strictly above `Y = 12.145` (`>= 45mm` above `tang3` `Y = 12.10`)
- Nested descending Flight 2 (`cauthang-st-3-down`) strictly `>= 14-35mm` inside `tang3` Flight 2
  with watertight lower stairwell shaft walls offset `>= 26-60mm` outward (0% sky leak, 0% Z-fighting!)

Outputs:
- `apps/web/public/tour/san-thuong/san-thuong-chinh/**` (WebP <= 2048px, < 6 MB)
- `tools/photo-3d/manifests/floor-4.json`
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
MANIFESTS_DIR = SCRIPT_DIR / "manifests"

# Exact uploaded source photo paths (with repo-local fallback)
UPLOAD_ROOT = Path(
    r"C:\Users\Bao\.gemini\antigravity\brain\3ef8ea4e-f7f3-4bfb-be41-68a758865207\.user_uploaded"
)
PHOTO_FILES = {
    "photo1": "media_1796808948574_3dc0e994.jpg",
    "photo2": "media_1796808957113_02fabb4e.jpg",
    "photo3": "media_1796808965817_c60b20e0.jpg",
    "photo4": "media_1796808997313_7c3be6e6.jpg",
    "facade_real": "media_1796806917490_8c1f78d0.jpg",
}

# Shared Floors 1-3 staircase palette anchors (BGR order)
WALL_COOL_PLASTER_BGR = (206, 208, 201)     # #C9D0CE matching Floors 1-3 stairwell
STAIR_SOFFIT_BGR = (196, 199, 193)          # #C1C7C4 matte concrete soffit
MAHOGANY_DARK_BGR = (24, 39, 82)            # Rich mahogany wood matching Floors 1-3
MAHOGANY_LIGHT_BGR = (42, 64, 118)          # Warm mahogany highlight

# Rooftop exterior palette anchors sampled directly from Photos 3, 4 & KDC Phú Gia 2 facade (BGR)
STUCCO_WHITE_BGR = (234, 239, 236)          # Crisp Vietnamese exterior white stucco (#ECEFEA)
SKIRTING_GREY_BGR = (110, 114, 112)         # Grey ceramic bottom skirting band
PARAPET_CONC_BGR = (138, 142, 138)          # Weathered concrete rooftop parapet
PARAPET_CAP_GREEN_BGR = (164, 196, 156)     # Mint-green waterproof back parapet top cap (Photo 4)
PARAPET_CAP_GREY_BGR = (166, 170, 168)      # Neutral grey concrete parapet cap (Photo 3)
INOX_SHEET_BGR = (160, 165, 163)            # Brushed stainless-steel door sheet (Photo 3)
INOX_FRAME_BGR = (184, 189, 187)            # Brushed stainless square-tube frame/ribs
INOX_CHROME_BGR = (216, 220, 219)           # Polished stainless latch bolt & drain grates
PVC_GREY_BGR = (182, 188, 185)              # Outdoor light-grey PVC drain/conduit pipes
PVC_BLUE_BGR = (208, 134, 48)               # Sky-blue Bình Minh PVC water pipe (BGR)
PERGOLA_STEEL_BGR = (138, 144, 146)         # Galvanized grey box-steel trellis frame
TERRACOTTA_BGR = (56, 86, 180)              # Warm burnt-orange terracotta plant pot (Photo 4)
CLAY_BRICK_BGR = (68, 84, 128)              # Stacked Vietnamese red-brown clay bricks
SOIL_DARK_BGR = (42, 52, 66)                # Moist dark potting soil
RED_RUST_STEEL_BGR = (48, 56, 108)          # Red-brown painted neighbor tank tower steel (Photo 4)


def load_rooftop_photo(key: str) -> Optional[np.ndarray]:
    fname = PHOTO_FILES[key]
    for candidate in (UPLOAD_ROOT / fname, REPO_ROOT / "vietdevpro" / "santhuong" / fname):
        if candidate.is_file():
            return lh.load_image_bgr(candidate)
    return None


# ---------------------------------------------------------------------------
# Toroidal Noise & Core Architectural Texture Synthesizers
# ---------------------------------------------------------------------------


def _blur_wrap(arr: np.ndarray, ksize: int, sigma: float) -> np.ndarray:
    pad = ksize // 2 + 1
    if arr.ndim == 2:
        padded = np.pad(arr, ((pad, pad), (pad, pad)), mode="wrap")
        return cv2.GaussianBlur(padded, (ksize, ksize), sigma)[pad:-pad, pad:-pad]
    padded = np.pad(arr, ((pad, pad), (pad, pad), (0, 0)), mode="wrap")
    return cv2.GaussianBlur(padded, (ksize, ksize), sigma)[pad:-pad, pad:-pad, :]


def _fbm_tileable(h: int, w: int, octaves: List[Tuple[int, int, float]], seed: int) -> np.ndarray:
    """Seamless toroidal multi-octave fractional Brownian motion in [0..1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    w_sum = 0.0
    for gh, gw, amp in octaves:
        n = rng.random((max(2, gh), max(2, gw)), dtype=np.float32)
        # Wrap-pad by 1 cell on all sides before bicubic upsampling for 100% seamless tile edges!
        n_pad = np.pad(n, ((1, 1), (1, 1)), mode="wrap")
        up = cv2.resize(n_pad, (w + 2 * (w // max(2, gw)), h + 2 * (h // max(2, gh))), interpolation=cv2.INTER_CUBIC)
        px = w // max(2, gw)
        py = h // max(2, gh)
        crop = up[py : py + h, px : px + w]
        if crop.shape != (h, w):
            crop = cv2.resize(crop, (w, h), interpolation=cv2.INTER_LINEAR)
        acc += crop * amp
        w_sum += amp
    acc /= max(1e-6, w_sum)
    mn, mx = float(acc.min()), float(acc.max())
    return (acc - mn) / max(1e-5, mx - mn)


def make_plaster(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int],
    *,
    stipple: float = 2.8,
    roller: float = 2.2,
    grad_y: float = 0.0,
    seed: int = 11,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    if abs(grad_y) > 1e-4:
        img += np.linspace(grad_y, -grad_y, h, dtype=np.float32).reshape(h, 1, 1)
    fine = _blur_wrap(rng.normal(0.0, stipple, (h, w)).astype(np.float32), 3, 0.55)[:, :, None]
    sh, sw = max(8, h // 3), max(8, w // 3)
    nap = cv2.resize(
        _blur_wrap(rng.normal(0.0, roller, (sh, sw)).astype(np.float32), 5, 1.1),
        (w, h),
        interpolation=cv2.INTER_LINEAR,
    )[:, :, None]
    return np.clip(img + fine + nap, 0, 255).astype(np.uint8)


def make_woodgrain(
    w: int,
    h: int,
    base_bgr: Tuple[int, int, int] = MAHOGANY_DARK_BGR,
    hi_bgr: Tuple[int, int, int] = MAHOGANY_LIGHT_BGR,
    vertical: bool = True,
    seed: int = 43,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    axis_len = w if vertical else h
    along_len = h if vertical else w
    fibers = cv2.GaussianBlur(rng.normal(0.0, 1.0, (1, axis_len)).astype(np.float32), (15, 1), 3.0)
    fibers = (fibers - fibers.min()) / max(1e-4, fibers.max() - fibers.min())
    fine = cv2.GaussianBlur(rng.normal(0.0, 0.22, (along_len, axis_len)).astype(np.float32), (3, 19), 0)
    t = np.clip(fibers * 0.72 + fine + 0.14, 0.0, 1.0)
    if not vertical:
        t = t.T
    base = np.array(base_bgr, dtype=np.float32).reshape(1, 1, 3)
    hi = np.array(hi_bgr, dtype=np.float32).reshape(1, 1, 3)
    return np.clip(base * (1.0 - t[:, :, None]) + hi * t[:, :, None], 0, 255).astype(np.uint8)


def make_speckled_granite(
    w: int = 512, h: int = 512, base_bgr: Tuple[int, int, int] = (96, 98, 92), seed: int = 501
) -> np.ndarray:
    """Exact Floors 1-3 unified seamless speckled dark-grey & white Vietnamese granite."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), base_bgr, dtype=np.float32)
    for scale, weight in ((1, 32.0), (2, 24.0), (4, 14.0)):
        sw, sh = max(4, w // scale), max(4, h // scale)
        n = rng.normal(0.0, weight, (sh, sw, 1)).astype(np.float32)
        n = cv2.resize(n, (w, h), interpolation=cv2.INTER_NEAREST if scale == 1 else cv2.INTER_LINEAR)
        base += n[:, :, None]
    flecks_hi = rng.random((h, w)) > 0.87
    flecks_lo = rng.random((h, w)) > 0.85
    base[flecks_hi] += np.array([42, 44, 42], dtype=np.float32)
    base[flecks_lo] -= np.array([38, 38, 36], dtype=np.float32)
    return np.clip(base, 28, 224).astype(np.uint8)


def make_roof_tile_40x40(photo4: Optional[np.ndarray], size: int = 512) -> np.ndarray:
    """
    Seamless 2x2 grid of authentic 40x40cm grey outdoor ceramic roof tiles (`tileSize = [0.80, 0.80]`):
    - Rectifies strictly inside a single clean dry ceramic tile from Photo 4 (zero crossed grout lines!)
    - Subtle outdoor rainwater patina, fine ceramic grit, subtle linear anti-slip emboss & crisp mortar grout!
    """
    sub = size // 2
    if photo4 is not None:
        raw_tile = lh.rectify_quad(
            photo4,
            [[228, 902], [340, 906], [332, 996], [214, 992]],
            sub,
            sub,
            flatten_lighting=0.58,
        )
        mean_bgr = raw_tile.mean(axis=(0, 1))
        target_bgr = np.array([154.0, 160.0, 164.0], dtype=np.float32)
        scale = np.clip(target_bgr / np.maximum(mean_bgr, 40.0), 0.78, 1.32)
        base_tile = np.clip(raw_tile.astype(np.float32) * scale.reshape(1, 1, 3), 0, 255).astype(np.uint8)
        base_tile = cv2.bilateralFilter(base_tile, 5, 16, 16)
    else:
        base_tile = make_plaster(sub, sub, (154, 160, 164), stipple=3.8, roller=3.2, seed=401)

    rng = np.random.default_rng(404)
    grid = np.zeros((size, size, 3), dtype=np.uint8)
    rots = [
        base_tile,
        cv2.rotate(base_tile, cv2.ROTATE_90_CLOCKWISE),
        cv2.rotate(base_tile, cv2.ROTATE_180),
        cv2.rotate(base_tile, cv2.ROTATE_90_COUNTERCLOCKWISE),
    ]
    tonal = (1.022, 0.978, 0.990, 1.015)
    idx = 0
    for r in range(2):
        for c in range(2):
            t = rots[idx].astype(np.float32) * tonal[idx]
            speck = rng.normal(0.0, 2.5, (sub, sub, 1)).astype(np.float32)
            yy = np.arange(sub, dtype=np.float32)
            emboss = (1.8 * np.sin(yy * 2.0 * math.pi / 26.0))[:, None, None]
            # Subtle realistic rainwater drying/weathering patina variation near tile borders
            patina = (_fbm_tileable(sub, sub, [(4, 4, 1.0), (8, 8, 0.5)], seed=405 + idx) - 0.5) * 11.0
            t = np.clip(t + speck + emboss + patina[:, :, None], 0, 255).astype(np.uint8)
            cv2.line(t, (2, 2), (sub - 3, 2), (176, 180, 184), 1)
            cv2.line(t, (2, 2), (2, sub - 3), (172, 176, 180), 1)
            grid[r * sub : (r + 1) * sub, c * sub : (c + 1) * sub] = t
            idx += 1

    # Realistic weathered dark-grey outdoor cement grout lines
    grout = (82, 86, 88)
    for g in (0, sub):
        cv2.line(grid, (g, 0), (g, size - 1), grout, 3)
        cv2.line(grid, (0, g), (size - 1, g), grout, 3)
    cv2.line(grid, (size - 1, 0), (size - 1, size - 1), grout, 2)
    cv2.line(grid, (0, size - 1), (size - 1, size - 1), grout, 2)
    return grid


def make_penthouse_stucco_with_skirting(w: int = 512, h: int = 512) -> np.ndarray:
    """
    Authentic Vietnamese exterior painted white stucco penthouse wall matching Photos 3 & 4:
    - Fine outdoor stucco grain + subtle lower-wall tropical rain-wash patina streaks (Photo 3!)
    - Authentic 20cm dark-grey ceramic bottom skirting band with vertical mortar joints & mortar fillet
    """
    img = make_plaster(w, h, STUCCO_WHITE_BGR, stipple=3.4, roller=2.8, grad_y=6.0, seed=411).astype(np.float32)
    skirt_h = int(round(h * 0.115))
    y_top = h - skirt_h

    t = np.linspace(0.0, 1.0, y_top, dtype=np.float32)
    eaves_ao = -13.0 * np.exp(-t / 0.055)
    base_weather = -16.0 * np.exp(-(1.0 - t) / 0.11)
    img[:y_top] += (eaves_ao + base_weather).reshape(y_top, 1, 1)

    # Subtle authentic vertical tropical rain-streak patina along lower 30% above skirting (visible in Photo 3!)
    rng = np.random.default_rng(414)
    streaks = _blur_wrap(rng.normal(0.0, 11.0, (1, w)).astype(np.float32), 7, 1.8)
    lower_mask = np.clip((t - 0.66) / 0.34, 0.0, 1.0) ** 1.6
    # Slight warm cement-beige drip hue
    drip = (np.minimum(streaks, 4.0) * lower_mask.reshape(y_top, 1))[:, :, None]
    img[:y_top] += drip * np.array([1.15, 1.02, 0.90], dtype=np.float32).reshape(1, 1, 3)

    skirt = make_plaster(w, skirt_h, SKIRTING_GREY_BGR, stipple=3.6, roller=2.2, grad_y=5.0, seed=412)
    img[y_top:h] = skirt
    out = np.clip(img, 0, 255).astype(np.uint8)
    cv2.line(out, (0, y_top), (w - 1, y_top), (88, 92, 90), 3)
    cv2.line(out, (0, y_top + 3), (w - 1, y_top + 3), (144, 148, 146), 1)
    for k in range(4):
        gx = int(k * w / 4)
        cv2.line(out, (gx, y_top), (gx, h - 1), (76, 80, 78), 2)
    return out


def make_parapet_concrete(w: int = 512, h: int = 256) -> np.ndarray:
    """Weathered Vietnamese outdoor grey concrete rooftop parapet texture (Photos 3 & 4)."""
    img = make_plaster(w, h, PARAPET_CONC_BGR, stipple=5.2, roller=4.5, grad_y=9.0, seed=421).astype(np.float32)
    rng = np.random.default_rng(422)
    streaks = _blur_wrap(rng.normal(0.0, 10.5, (1, w)).astype(np.float32), 9, 2.2)
    vert_fade = np.linspace(1.0, 0.35, h, dtype=np.float32).reshape(h, 1)
    img += (streaks * vert_fade)[:, :, None]
    t = np.linspace(0.0, 1.0, h, dtype=np.float32)
    img += (-24.0 * np.exp(-(1.0 - t) / 0.11)).reshape(h, 1, 1)
    return np.clip(img, 50, 215).astype(np.uint8)


def make_polycarb_roof_top(w: int = 512, h: int = 512) -> np.ndarray:
    """Dark glossy smoked-bronze twin-wall polycarbonate skylight roof (`mái tôn sáng trà khói`)."""
    img = make_plaster(w, h, (56, 60, 70), stipple=2.0, roller=1.8, seed=431).astype(np.float32)
    yy = np.arange(h, dtype=np.float32)
    img += (4.2 * np.sin(yy * 2.0 * math.pi / 8.0))[:, None, None]

    xx = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    yn = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    sheen_broad = np.exp(-np.power(((xx * 0.72 + yn * 0.35) - 0.52) / 0.36, 2))
    sheen_soft = np.exp(-np.power(((xx * 0.80 + yn * 0.25) - 0.48) / 0.16, 2))
    img += sheen_broad[:, :, None] * np.array([68.0, 62.0, 54.0]).reshape(1, 1, 3)
    img += sheen_soft[:, :, None] * np.array([36.0, 34.0, 32.0]).reshape(1, 1, 3)

    out = np.clip(img, 24, 198).astype(np.uint8)
    cv2.line(out, (0, h // 2), (w - 1, h // 2), (108, 110, 112), 2)
    cv2.line(out, (0, h // 2 + 2), (w - 1, h // 2 + 2), (38, 40, 44), 1)
    return out


def make_polycarb_skylight_cyan(w: int = 512, h: int = 512) -> np.ndarray:
    """Luminous translucent cyan-aqua X-Lite polycarbonate skylight underside with dark steel grid."""
    img = make_plaster(w, h, (220, 212, 72), stipple=2.0, roller=1.6, grad_y=10.0, seed=435).astype(np.float32)
    yy = np.arange(h, dtype=np.float32)
    img += (7.5 * np.sin(yy * 2.0 * math.pi / 12.0))[:, None, None]
    out = np.clip(img, 0, 255).astype(np.uint8)
    bar_col = (86, 98, 52)
    for gx in range(0, w, w // 4):
        cv2.rectangle(out, (gx, 0), (min(w - 1, gx + 10), h - 1), bar_col, -1)
    for gy in range(0, h, h // 3):
        cv2.rectangle(out, (0, gy), (w - 1, min(h - 1, gy + 8)), bar_col, -1)
    return out


def make_brushed_inox(
    w: int = 256,
    h: int = 256,
    base_bgr: Tuple[int, int, int] = INOX_SHEET_BGR,
    vertical: bool = True,
    seed: int = 441,
) -> np.ndarray:
    """Brushed stainless-steel metallic sheen texture for inox door, drain grates & water tank stand."""
    rng = np.random.default_rng(seed)
    img = np.full((h, w, 3), base_bgr, dtype=np.float32)
    if vertical:
        streaks = cv2.GaussianBlur(rng.normal(0.0, 5.5, (1, w)).astype(np.float32), (3, 1), 0.7)
        xx = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
        sheen = 28.0 * np.exp(-np.power((xx - 0.30) / 0.12, 2)) - 15.0 * np.exp(-np.power((xx - 0.72) / 0.16, 2))
        img += streaks[:, :, None] + sheen[:, :, None]
    else:
        streaks = cv2.GaussianBlur(rng.normal(0.0, 5.5, (h, 1)).astype(np.float32), (1, 3), 0.7)
        yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
        sheen = 24.0 * np.exp(-np.power((yy - 0.28) / 0.14, 2)) - 14.0 * np.exp(-np.power((yy - 0.74) / 0.17, 2))
        img += streaks[:, :, None] + sheen[:, :, None]
    img += rng.normal(0.0, 1.8, (h, w, 1)).astype(np.float32)
    return np.clip(img, 40, 248).astype(np.uint8)


def make_drain_grate_inox(size: int = 128) -> np.ndarray:
    """Crisp orthographic stainless-steel rooftop square floor drain grate (`phễu thu sàn inox`)."""
    img = make_brushed_inox(size, size, (196, 200, 198), vertical=False, seed=446)
    cv2.rectangle(img, (2, 2), (size - 3, size - 3), (84, 88, 86), 4)
    cv2.rectangle(img, (12, 12), (size - 13, size - 13), (126, 130, 128), 2)
    # Recessed dark drainage slots
    for k in range(5):
        sy = 24 + k * 19
        cv2.rectangle(img, (22, sy), (size - 22, sy + 9), (42, 46, 48), -1)
        cv2.line(img, (22, sy + 10), (size - 22, sy + 10), (222, 226, 224), 1)
    return img


def make_sonha_tank_body(w: int = 512, h: int = 512) -> np.ndarray:
    """Horizontal Sơn Hà stainless-steel water tank wrap w/ rolling ribs, bright sky sheen & blue SON HA stripe."""
    img = np.full((h, w, 3), (186, 190, 190), dtype=np.float32)
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    sky_refl = 62.0 * np.exp(-np.power((u - 0.50) / 0.15, 2))
    west_hi = 44.0 * np.exp(-np.power((u - 0.68) / 0.065, 2))
    east_hi = 28.0 * np.exp(-np.power((u - 0.30) / 0.08, 2))
    horizon_dark = -54.0 * np.exp(-np.power((u - 0.80) / 0.042, 2)) - 44.0 * np.exp(-np.power((u - 0.20) / 0.05, 2))
    belly_shadow = -58.0 * (np.exp(-np.power(u / 0.14, 2)) + np.exp(-np.power((1.0 - u) / 0.14, 2)))
    img += (sky_refl + west_hi + east_hi + horizon_dark + belly_shadow)[:, :, None]

    sky_tint = np.exp(-np.power((u - 0.52) / 0.22, 2))[:, :, None]
    img += sky_tint * np.array([15.0, 6.0, -4.0], dtype=np.float32).reshape(1, 1, 3)

    ys = np.arange(h, dtype=np.float32)[:, None]
    rib_wave = np.zeros((h, 1), dtype=np.float32)
    for frac in (0.14, 0.24, 0.36, 0.46, 0.56, 0.66, 0.78, 0.88):
        yc = frac * h
        rib_wave += 24.0 * np.exp(-np.power((ys - (yc - 3.5)) / 2.7, 2))
        rib_wave -= 28.0 * np.exp(-np.power((ys - (yc + 3.5)) / 2.7, 2))
    img += rib_wave[:, :, None]
    rng = np.random.default_rng(451)
    img += rng.normal(0.0, 2.2, (h, w, 1)).astype(np.float32)
    out = np.clip(img, 36, 252).astype(np.uint8)

    band_pts = np.array([[276, 26], [438, 66], [428, 152], [268, 108]], dtype=np.int32)
    cv2.fillPoly(out, [band_pts], (182, 102, 28), cv2.LINE_AA)
    cv2.polylines(out, [band_pts], True, (224, 158, 72), 2, cv2.LINE_AA)

    txt_canvas = np.zeros((96, 220, 4), dtype=np.uint8)
    cv2.putText(txt_canvas, "SON HA", (12, 64), cv2.FONT_HERSHEY_DUPLEX, 1.35, (252, 252, 252, 255), 4, cv2.LINE_AA)
    M = cv2.getRotationMatrix2D((110, 48), -14.0, 0.82)
    rot_txt = cv2.warpAffine(txt_canvas, M, (220, 96), flags=cv2.INTER_LINEAR)
    tx0, ty0 = 248, 42
    roi = out[ty0 : ty0 + 96, tx0 : tx0 + 220].astype(np.float32)
    a = rot_txt[:, :, 3:4].astype(np.float32) / 255.0
    out[ty0 : ty0 + 96, tx0 : tx0 + 220] = np.clip(rot_txt[:, :, :3].astype(np.float32) * a + roi * (1.0 - a), 0, 255).astype(np.uint8)
    return out


def make_sonha_tank_cap(size: int = 256) -> np.ndarray:
    img = make_brushed_inox(size, size, (184, 188, 188), vertical=True, seed=452).astype(np.float32)
    cx, cy = size // 2, size // 2
    yy, xx = np.ogrid[:size, :size]
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2).astype(np.float32) / (size * 0.5)
    rings = 16.0 * np.sin(dist * 18.0) * np.clip(1.0 - dist * 0.3, 0.2, 1.0)
    dome = 18.0 * (1.0 - dist * dist) - 18.0 * np.clip(dist - 0.72, 0.0, 1.0) * 2.5
    img += (rings + dome)[:, :, None]
    out = np.clip(img, 42, 246).astype(np.uint8)
    for r_frac in (0.88, 0.64, 0.36):
        cv2.circle(out, (cx, cy), int(size * 0.5 * r_frac), (126, 130, 132), 2, cv2.LINE_AA)
    return out


def make_neighbor_vertical_tank(w: int = 256, h: int = 256) -> np.ndarray:
    img = make_brushed_inox(w, h, (176, 182, 184), vertical=True, seed=456).astype(np.float32)
    ys = np.arange(h, dtype=np.float32)[:, None]
    img += (14.0 * np.sin(ys * 2.0 * math.pi / 16.0))[:, :, None]
    out = np.clip(img, 46, 244).astype(np.uint8)
    cv2.rectangle(out, (0, int(h * 0.14)), (w - 1, int(h * 0.28)), (156, 94, 34), -1)
    cv2.line(out, (0, int(h * 0.14)), (w - 1, int(h * 0.14)), (192, 136, 68), 2)
    return out


def make_shade_mesh_green(w: int = 512, h: int = 512) -> np.ndarray:
    """Knitted dark-forest-green agricultural shade-cloth mesh (`lưới lan xanh đậm`) matching Photos 3 & 4."""
    rng = np.random.default_rng(471)
    bgra = np.zeros((h, w, 4), dtype=np.uint8)
    rgb = np.full((h, w, 3), (40, 62, 28), dtype=np.float32)
    alpha = np.full((h, w), 226.0, dtype=np.float32)

    xs = np.arange(w, dtype=np.float32)[None, :]
    ys = np.arange(h, dtype=np.float32)[:, None]
    weft = np.sin(ys * 2.0 * math.pi / 5.0)
    warp = np.sin(xs * 2.0 * math.pi / 7.0)
    rgb += (weft * 7.0 + warp * 5.0)[:, :, None]
    pores = (weft < -0.45) & (warp < -0.35)
    alpha[pores] = 152.0

    for frac in (0.16, 0.36, 0.56, 0.78, 0.94):
        y0 = int(frac * h)
        rgb[y0 : min(h, y0 + 14), :] += np.array([26.0, 36.0, 22.0], dtype=np.float32)
        alpha[y0 : min(h, y0 + 14), :] = 244.0

    rgb += (8.0 * np.sin(ys * 2.0 * math.pi / 96.0 + xs * 0.015))[:, :, None]
    rgb += rng.normal(0.0, 3.0, (h, w, 3)).astype(np.float32)
    bgra[:, :, :3] = np.clip(rgb, 14, 150).astype(np.uint8)
    bgra[:, :, 3] = np.clip(alpha, 120, 250).astype(np.uint8)
    return bgra


# ---------------------------------------------------------------------------
# Photorealistic Real-Photo-Textured Botanical Foliage (ZERO blobby ellipses!)
# ---------------------------------------------------------------------------


def _build_real_leaf_sprite_bank(photo: Optional[np.ndarray], mode: str = "tree") -> List[np.ndarray]:
    """
    Create crisp pointed botanical leaf sprigs textured with REAL photographic leaf pixels
    sampled from Photo 3 (tropical canopy trees) or Photo 4 (potted citrus bushes)!
    """
    rng = np.random.default_rng(701 if mode == "tree" else 711)
    # Extract a real-photo pure foliage texture tile to fill our botanical leaf masks with real micro-detail!
    tex_src = None
    if photo is not None:
        if mode == "tree":
            # Dense tropical foliage crown interior from Photo 3 (rich emerald green, zero sky/blue haze!)
            patch = photo[55:175, 490:655].copy()
            b, g, r = patch[:, :, 0].astype(np.float32), patch[:, :, 1].astype(np.float32), patch[:, :, 2].astype(np.float32)
            luma = 0.114 * b + 0.587 * g + 0.299 * r
            sky = (luma > 132.0) | (b > g)
            if np.any(~sky):
                med = np.median(patch[~sky], axis=0).astype(np.uint8)
                patch[sky] = med
            # Warm vibrant sunlit Biên Hòa emerald green balance (removes overcast backlit cyan-silver wash!)
            pf = patch.astype(np.float32)
            pf[:, :, 0] *= 0.72  # cut blue haze
            pf[:, :, 1] *= 1.18  # boost rich chlorophyll green
            pf[:, :, 2] *= 0.90  # keep warm olive undertone
            tex_src = cv2.resize(np.clip(pf, 10, 235).astype(np.uint8), (256, 256), interpolation=cv2.INTER_CUBIC)
        else:
            # Dense lush citrus bush foliage from Photo 4 left foreground (strictly filter blue bin bleed!)
            patch = photo[355:500, 12:145].copy()
            b, g, r = patch[:, :, 0].astype(np.float32), patch[:, :, 1].astype(np.float32), patch[:, :, 2].astype(np.float32)
            not_leaf = (g < r + 6) | (b > g - 6) | (g > 180)
            if np.any(~not_leaf):
                med = np.median(patch[~not_leaf], axis=0).astype(np.uint8)
                patch[not_leaf] = med
            tex_src = cv2.resize(patch, (256, 256), interpolation=cv2.INTER_CUBIC)

    if tex_src is None:
        base = (30, 78, 36) if mode == "tree" else (30, 102, 46)
        tex_src = make_plaster(256, 256, base, stipple=8.0, roller=10.0, seed=705)

    # Boost subtle photographic leaf crispness & natural sunlit richness
    hsv = cv2.cvtColor(tex_src, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[:, :, 1] = np.clip(hsv[:, :, 1] * (1.28 if mode == "tree" else 1.16), 0, 255)
    hsv[:, :, 2] = np.clip(hsv[:, :, 2] * 1.05 + 4.0, 0, 255)
    tex_src = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)

    # Build 12 varied natural rosette leaf cluster stamps (NO dangling long vertical stick lines!)
    sprites: List[np.ndarray] = []
    for s_idx in range(12):
        sz = 84
        mask = np.zeros((sz, sz), dtype=np.uint8)
        shade_map = np.full((sz, sz), 1.0, dtype=np.float32)
        cx, cy = sz // 2, sz // 2
        base_rot = rng.uniform(0.0, 2.0 * math.pi)
        n_leaves = 8 if mode == "tree" else 7
        for li in range(n_leaves):
            ang = base_rot + li * (2.0 * math.pi / n_leaves) + rng.uniform(-0.28, 0.28)
            dist = rng.uniform(8.0, 21.0)
            lx = cx + math.cos(ang) * dist
            ly = cy + math.sin(ang) * dist
            leaf_len = rng.uniform(15.0, 23.0)
            leaf_w = leaf_len * rng.uniform(0.38, 0.52)
            ca, sa = math.cos(ang), math.sin(ang)
            nx, ny = -sa, ca
            pts = np.array(
                [
                    [lx - ca * leaf_len * 0.50, ly - sa * leaf_len * 0.50],
                    [lx - ca * leaf_len * 0.14 + nx * leaf_w * 0.56, ly - sa * leaf_len * 0.14 + ny * leaf_w * 0.56],
                    [lx + ca * leaf_len * 0.24 + nx * leaf_w * 0.42, ly + sa * leaf_len * 0.24 + ny * leaf_w * 0.42],
                    [lx + ca * leaf_len * 0.58, ly + sa * leaf_len * 0.58],
                    [lx + ca * leaf_len * 0.24 - nx * leaf_w * 0.42, ly + sa * leaf_len * 0.24 - ny * leaf_w * 0.42],
                    [lx - ca * leaf_len * 0.14 - nx * leaf_w * 0.56, ly - sa * leaf_len * 0.14 - ny * leaf_w * 0.56],
                ],
                dtype=np.int32,
            )
            cv2.fillPoly(mask, [pts], 255, cv2.LINE_AA)
            l_shade = float(rng.uniform(0.78, 1.24))
            cv2.fillPoly(shade_map, [pts], l_shade)
            p_base = (int(lx - ca * leaf_len * 0.38), int(ly - sa * leaf_len * 0.38))
            p_tip = (int(lx + ca * leaf_len * 0.44), int(ly + sa * leaf_len * 0.44))
            cv2.line(shade_map, p_base, p_tip, min(1.38, l_shade + 0.16), 1, cv2.LINE_AA)

        ox = int(rng.integers(0, 256 - sz))
        oy = int(rng.integers(0, 256 - sz))
        crop = tex_src[oy : oy + sz, ox : ox + sz].astype(np.float32) * shade_map[:, :, None]
        bgra = np.dstack([np.clip(crop, 8, 248).astype(np.uint8), mask])
        sprites.append(bgra)
    return sprites


def _stamp_sprig(canvas: np.ndarray, sprig: np.ndarray, cx: int, cy: int, scale: float, shade: float, flip: bool) -> None:
    h, w = canvas.shape[:2]
    sh, sw = sprig.shape[:2]
    nw = max(8, int(round(sw * scale)))
    nh = max(8, int(round(sh * scale)))
    s = cv2.resize(cv2.flip(sprig, 1) if flip else sprig, (nw, nh), interpolation=cv2.INTER_AREA)
    x0 = cx - nw // 2
    y0 = cy - nh // 2
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(w, x0 + nw), min(h, y0 + nh)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    sub = s[dy0 - y0 : dy1 - y0, dx0 - x0 : dx1 - x0]
    m = sub[:, :, 3] > 118
    if not np.any(m):
        return
    rgb = np.clip(sub[:, :, :3].astype(np.float32) * shade, 10, 248).astype(np.uint8)
    canvas[dy0:dy1, dx0:dx1, :3][m] = rgb[m]
    canvas[dy0:dy1, dx0:dx1, 3][m] = 255


def make_pot_bush_foliage_cutout(photo4: Optional[np.ndarray], size: int = 512, seed: int = 481) -> np.ndarray:
    """Photorealistic potted Vietnamese citrus/calamondin shrub cutout textured from real Photo 4 leaves!"""
    rng = np.random.default_rng(seed)
    sprigs = _build_real_leaf_sprite_bank(photo4, mode="bush")
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    cx = size // 2

    # Natural woody branching stems rising from bottom center
    branches = [
        ((cx, size - 2), (cx - 46, int(size * 0.60)), (cx - 122, int(size * 0.28))),
        ((cx, size - 2), (cx + 42, int(size * 0.56)), (cx + 126, int(size * 0.26))),
        ((cx, size - 2), (cx - 8, int(size * 0.44)), (cx + 22, int(size * 0.14))),
        ((cx - 26, int(size * 0.72)), (cx - 102, int(size * 0.55)), (cx - 166, int(size * 0.46))),
        ((cx + 24, int(size * 0.70)), (cx + 104, int(size * 0.52)), (cx + 162, int(size * 0.44))),
    ]
    for p0, p1, p2 in branches:
        cv2.line(bgra, p0, p1, (36, 52, 66, 255), 8, cv2.LINE_AA)
        cv2.line(bgra, p1, p2, (42, 60, 74, 255), 5, cv2.LINE_AA)

    # Stamp layered real-leaf botanical sprigs: deep shadow core -> mid canopy -> sunlit outer shoots!
    for n_stamps, shade_lo, shade_hi, y_off, rad_mul, sc_lo, sc_hi in (
        (65, 0.58, 0.76, 0.04, 0.88, 0.95, 1.35),
        (95, 0.84, 1.08, 0.00, 1.00, 0.82, 1.25),
        (70, 1.10, 1.32, -0.07, 0.96, 0.70, 1.10),
    ):
        for _ in range(n_stamps):
            ang = rng.uniform(0.0, 2.0 * math.pi)
            rad = math.sqrt(rng.uniform(0.0, 1.0)) * rad_mul
            px = int(cx + math.cos(ang) * rad * size * 0.39)
            py = int(size * (0.47 + y_off) + math.sin(ang) * rad * size * 0.36)
            if py > size - 26 or py < 24 or px < 22 or px > size - 22:
                continue
            sp = sprigs[int(rng.integers(0, len(sprigs)))]
            _stamp_sprig(
                bgra, sp, px, py,
                scale=float(rng.uniform(sc_lo, sc_hi)),
                shade=float(rng.uniform(shade_lo, shade_hi)),
                flip=bool(rng.integers(0, 2)),
            )

    # Tiny warm-orange calamondin/tắc fruits peeking through the real citrus leaves (Photo 4!)
    for fx, fy in ((cx - 60, int(size * 0.55)), (cx + 46, int(size * 0.47)), (cx - 16, int(size * 0.37))):
        cv2.circle(bgra, (fx, fy), 6, (28, 128, 224, 255), -1, cv2.LINE_AA)
        cv2.circle(bgra, (fx - 2, fy - 2), 2, (92, 190, 248, 255), -1, cv2.LINE_AA)

    return lh.defringe_rgba(bgra, iterations=8)


def make_pergola_vine_cutout(photo4: Optional[np.ndarray], w: int = 512, h: int = 256, seed: int = 491) -> np.ndarray:
    """Delicate climbing rooftop vine tendrils w/ real-photo-textured leaf sprigs (Photo 4)."""
    rng = np.random.default_rng(seed)
    sprigs = _build_real_leaf_sprite_bank(photo4, mode="bush")
    bgra = np.zeros((h, w, 4), dtype=np.uint8)

    for strand in range(5):
        y_base = int(h * (0.18 + strand * 0.14))
        pts = []
        for k in range(18):
            px = int(k * (w - 1) / 17.0)
            py = int(np.clip(y_base + math.sin(k * 0.72 + strand * 1.4) * 24.0 + rng.uniform(-7, 7), 16, h - 18))
            pts.append((px, py))
        for a, b in zip(pts[:-1], pts[1:]):
            cv2.line(bgra, a, b, (38, 56, 68, 255), 3, cv2.LINE_AA)
            if rng.random() > 0.22:
                mx = int((a[0] + b[0]) * 0.5 + rng.uniform(-10, 10))
                my = int((a[1] + b[1]) * 0.5 + rng.uniform(-8, 12))
                sp = sprigs[int(rng.integers(0, len(sprigs)))]
                _stamp_sprig(
                    bgra, sp, mx, my,
                    scale=float(rng.uniform(0.45, 0.72)),
                    shade=float(rng.uniform(0.82, 1.24)),
                    flip=bool(rng.integers(0, 2)),
                )
    return lh.defringe_rgba(bgra, iterations=8)


def make_trees_horizon_cutout(photo3: Optional[np.ndarray], w: int = 1024, h: int = 512) -> np.ndarray:
    """
    Photorealistic lush Biên Hòa tropical tree canopy skyline (`BGRA`, defringed) built from
    real-photo-sampled tropical leaf sprigs (Photo 3) + woody trunks/branches:
    - ZERO cartoon circles, ZERO rectangular crop lines, ZERO black pinholes!
    - Crisp pointed multi-layered tropical leaf clusters w/ deep shade & sunlit crown highlights!
    """
    rng = np.random.default_rng(497)
    sprigs = _build_real_leaf_sprite_bank(photo3, mode="tree")
    bgra = np.zeros((h, w, 4), dtype=np.uint8)

    # 7 tall overlapping tropical tree silhouettes (irregular organic heights, zero symmetry)
    crowns = [
        (88, 295, 132, 215, 0.86),
        (238, 245, 162, 258, 0.96),
        (412, 282, 148, 224, 0.88),
        (568, 222, 174, 276, 1.02),
        (736, 272, 152, 232, 0.90),
        (895, 244, 158, 258, 0.98),
        (1002, 304, 122, 206, 0.86),
    ]

    # 1. Woody trunks & primary branches (subtle glimpses through lower foliage!)
    for cx, cy, rx, ry, shade in crowns:
        trunk_col = (34, 46, 56, 255)
        cv2.line(bgra, (cx, h - 1), (cx + int(rng.integers(-14, 15)), cy + 12), trunk_col, 14, cv2.LINE_AA)
        cv2.line(bgra, (cx, cy + 80), (cx - int(rx * 0.45), cy - 20), trunk_col, 7, cv2.LINE_AA)
        cv2.line(bgra, (cx, cy + 70), (cx + int(rx * 0.48), cy - 10), trunk_col, 7, cv2.LINE_AA)

    # 2. Dense deep-shadow foliage inner mass + lower horizon base (eliminates sky holes near base)
    for cx, cy, rx, ry, shade in crowns:
        for _ in range(55):
            ang = rng.uniform(0.0, 2.0 * math.pi)
            rad = math.sqrt(rng.uniform(0.0, 1.0)) * 0.92
            px = int(cx + math.cos(ang) * rad * rx)
            py = int(cy + 14 + math.sin(ang) * rad * ry)
            if py < 36 or py >= h or px < 10 or px >= w - 10:
                continue
            sp = sprigs[int(rng.integers(0, len(sprigs)))]
            _stamp_sprig(bgra, sp, px, py, scale=float(rng.uniform(1.15, 1.75)), shade=shade * float(rng.uniform(0.55, 0.72)), flip=bool(rng.integers(0, 2)))

    for _ in range(95):
        px = int(rng.integers(12, w - 12))
        py = int(rng.integers(int(h * 0.68), h - 6))
        sp = sprigs[int(rng.integers(0, len(sprigs)))]
        _stamp_sprig(bgra, sp, px, py, scale=float(rng.uniform(1.30, 1.85)), shade=float(rng.uniform(0.52, 0.72)), flip=bool(rng.integers(0, 2)))

    # 3. Mid-canopy & sunlit crown tip botanical leaf sprigs (crisp real-leaf edges against the sky!)
    for n_per_crown, y_bias, rad_mul, sh_lo, sh_hi, sc_lo, sc_hi in (
        (68, 0.00, 1.00, 0.80, 1.02, 0.88, 1.38),
        (52, -0.10, 0.95, 1.05, 1.28, 0.72, 1.14),
        (28, -0.18, 0.88, 1.24, 1.44, 0.56, 0.92),
    ):
        for cx, cy, rx, ry, shade in crowns:
            for _ in range(n_per_crown):
                ang = rng.uniform(0.0, 2.0 * math.pi)
                rad = math.sqrt(rng.uniform(0.0, 1.0)) * rad_mul
                px = int(cx + math.cos(ang) * rad * rx)
                py = int(cy + y_bias * ry + math.sin(ang) * rad * ry)
                if py < 20 or py >= h - 4 or px < 12 or px >= w - 12:
                    continue
                sp = sprigs[int(rng.integers(0, len(sprigs)))]
                _stamp_sprig(
                    bgra, sp, px, py,
                    scale=float(rng.uniform(sc_lo, sc_hi)),
                    shade=shade * float(rng.uniform(sh_lo, sh_hi)),
                    flip=bool(rng.integers(0, 2)),
                )

    return lh.defringe_rgba(bgra, iterations=8)


def make_street_tree_cutout(photo3: Optional[np.ndarray], size: int = 512, seed: int = 521) -> np.ndarray:
    """Single upright tropical Biên Hòa street tree (brown trunk + lush real-leaf botanical crown) for front road."""
    rng = np.random.default_rng(seed)
    sprigs = _build_real_leaf_sprite_bank(photo3, mode="tree")
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    cx = size // 2

    # Trunk & V-fork branches
    cv2.line(bgra, (cx, size - 1), (cx - 4, int(size * 0.44)), (46, 58, 72, 255), 22, cv2.LINE_AA)
    cv2.line(bgra, (cx - 4, int(size * 0.54)), (cx - 72, int(size * 0.34)), (46, 58, 72, 255), 11, cv2.LINE_AA)
    cv2.line(bgra, (cx - 2, int(size * 0.52)), (cx + 76, int(size * 0.32)), (46, 58, 72, 255), 11, cv2.LINE_AA)

    for n_stamps, sh_lo, sh_hi, y_off, sc_lo, sc_hi in (
        (60, 0.55, 0.74, 0.04, 1.05, 1.45),
        (75, 0.84, 1.06, -0.02, 0.85, 1.25),
        (48, 1.10, 1.34, -0.09, 0.68, 1.05),
    ):
        for _ in range(n_stamps):
            ang = rng.uniform(0.0, 2.0 * math.pi)
            rad = math.sqrt(rng.uniform(0.0, 1.0))
            px = int(cx + math.cos(ang) * rad * size * 0.41)
            py = int(size * (0.35 + y_off) + math.sin(ang) * rad * size * 0.27)
            if py < 18 or py > int(size * 0.68) or px < 18 or px > size - 18:
                continue
            sp = sprigs[int(rng.integers(0, len(sprigs)))]
            _stamp_sprig(bgra, sp, px, py, scale=float(rng.uniform(sc_lo, sc_hi)), shade=float(rng.uniform(sh_lo, sh_hi)), flip=bool(rng.integers(0, 2)))

    return lh.defringe_rgba(bgra, iterations=8)


# ---------------------------------------------------------------------------
# 360° Daytime Sky Dome Panorama & KDC Phú Gia 2 Neighborhood Textures
# ---------------------------------------------------------------------------


def make_sky_panorama_360(w: int = 2048, h: int = 1024) -> np.ndarray:
    """
    Seamless 360° tropical daytime sky + layered afternoon cumulus clouds + distant Biên Hòa
    misty skyline & treeline (`2048 x 1024`, toroidal horizontal wrap -> ZERO seam!).
    Mapped onto cylinder `Y = -8 .. +40 m` (horizon `Y = 10.2 m` sits at `v = (40 - 10.2) / 48 = 0.621`).
    """
    yn = np.linspace(0.0, 1.0, h, dtype=np.float32)  # 0 = top (+40m zenith), 1 = bottom (-8m)
    horiz_v = (40.0 - 10.2) / 48.0  # ~0.621 exact rooftop eye horizon!

    img = np.zeros((h, w, 3), dtype=np.float32)

    # 1. Realistic Vietnamese daytime sky gradient (deep azure zenith -> luminous cyan-blue -> warm sunlit horizon haze)
    zenith_bgr = np.array([214.0, 152.0, 82.0], dtype=np.float32)   # #5298D6 tropical azure
    midsky_bgr = np.array([232.0, 192.0, 132.0], dtype=np.float32)  # #84C0E8 bright daytime blue
    horiz_bgr = np.array([242.0, 236.0, 224.0], dtype=np.float32)   # #E0ECF2 warm sunlit mist
    ground_bgr = np.array([154.0, 166.0, 162.0], dtype=np.float32)  # misty urban-green below horizon

    for row in range(h):
        v = float(yn[row])
        if v <= horiz_v:
            t = v / horiz_v  # 0 at top, 1 at horizon
            if t < 0.55:
                k = (t / 0.55) ** 0.9
                col = zenith_bgr * (1.0 - k) + midsky_bgr * k
            else:
                k = ((t - 0.55) / 0.45) ** 1.35
                col = midsky_bgr * (1.0 - k) + horiz_bgr * k
        else:
            k = min(1.0, (v - horiz_v) / max(0.05, 1.0 - horiz_v))
            k_s = k ** 0.55
            col = horiz_bgr * (1.0 - k_s) + ground_bgr * k_s
        img[row, :, :] = col

    # Soft warm solar glow in the SE-S sky (around u = 0.35) for natural outdoor lighting direction!
    xx = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    du = np.minimum(np.abs(xx - 0.35), 1.0 - np.abs(xx - 0.35))
    dv = (yn[:, None] - (horiz_v - 0.14))
    sun_glow = np.exp(-(du * du / 0.045 + dv * dv / 0.025))
    img += sun_glow[:, :, None] * np.array([14.0, 24.0, 32.0], dtype=np.float32).reshape(1, 1, 3)

    # 2. Multi-octave seamless toroidal tropical afternoon cumulus clouds (rich billowing sky!)
    cloud_n = _fbm_tileable(
        h, w,
        [(3, 6, 1.0), (6, 12, 0.72), (12, 24, 0.42), (24, 48, 0.22), (48, 96, 0.10)],
        seed=801,
    )
    v_2d = yn[:, None]
    alt_env = np.exp(-np.power((v_2d - 0.36) / 0.21, 2)) * np.clip((horiz_v - v_2d) / 0.06, 0.0, 1.0)
    alt_low = np.exp(-np.power((v_2d - 0.53) / 0.065, 2)) * 0.78
    density = np.clip((cloud_n - 0.39) * 2.70, 0.0, 1.0) * np.maximum(alt_env, alt_low)
    density = np.power(density, 0.76)

    cloud_shifted = np.roll(cloud_n, 16, axis=0)
    top_lit = np.clip((cloud_n - cloud_shifted) * 4.0 + 0.56, 0.0, 1.0)
    cloud_hi = np.array([252.0, 253.0, 255.0], dtype=np.float32).reshape(1, 1, 3)
    cloud_lo = np.array([204.0, 198.0, 194.0], dtype=np.float32).reshape(1, 1, 3)
    cloud_col = cloud_lo * (1.0 - top_lit[:, :, None]) + cloud_hi * top_lit[:, :, None]
    img = img * (1.0 - density[:, :, None] * 0.94) + cloud_col * (density[:, :, None] * 0.94)

    # 3. Distant atmospheric-perspectived Biên Hòa skyline & smooth misty valley (ZERO confetti blocks!)
    out = np.clip(img, 0, 255).astype(np.uint8)
    horiz_px = int(round(horiz_v * h))

    rng = np.random.default_rng(805)
    # Layer A: Soft misty distant Biên Hòa mid-rise city silhouette dissolving into pale horizon haze
    far_city_col = (212, 210, 206)
    for _ in range(95):
        bx = int(rng.integers(0, w))
        bw = int(rng.integers(10, 32))
        bh = int(rng.integers(10, 34))
        cv2.rectangle(out, (bx, horiz_px - bh), (min(w - 1, bx + bw), horiz_px + 18), far_city_col, -1)

    # Layer B: Rolling distant misty tropical hills/treeline along the 360° horizon
    xs_idx = np.arange(w, dtype=np.float32)
    ridge1 = (
        18.0
        + 9.0 * np.sin(xs_idx * 2.0 * math.pi / w * 7.0)
        + 6.0 * np.cos(xs_idx * 2.0 * math.pi / w * 19.0 + 1.2)
        + 4.0 * np.sin(xs_idx * 2.0 * math.pi / w * 43.0)
    )
    pts1 = np.array([[int(x), horiz_px - int(ridge1[int(x)])] for x in range(w)] + [[w - 1, horiz_px + 80], [0, horiz_px + 80]], dtype=np.int32)
    cv2.fillPoly(out, [pts1], (156, 174, 152))

    # Layer C: Closer rich misty green tree canopy band + smooth natural organic foliage/urban haze below horizon
    ridge2 = (
        9.0
        + 6.0 * np.sin(xs_idx * 2.0 * math.pi / w * 13.0 + 2.4)
        + 5.0 * np.cos(xs_idx * 2.0 * math.pi / w * 31.0)
        + 3.0 * np.sin(xs_idx * 2.0 * math.pi / w * 67.0)
    )
    pts2 = np.array([[int(x), horiz_px - int(ridge2[int(x)]) + 5] for x in range(w)] + [[w - 1, h - 1], [0, h - 1]], dtype=np.int32)
    cv2.fillPoly(out, [pts2], (118, 144, 118))

    # Smooth organic misty tree-canopy & distant neighborhood texture below horizon (no boxy rectangles!)
    out_f = out.astype(np.float32)
    val_noise = _fbm_tileable(h, w, [(8, 16, 1.0), (16, 32, 0.55), (32, 64, 0.30)], seed=807)
    below_mask = np.clip((yn[:, None] - horiz_v) / 0.04, 0.0, 1.0)
    depth_fade = np.clip((yn[:, None] - horiz_v) / max(0.05, 1.0 - horiz_v), 0.0, 1.0)
    # Gently deepen from misty pale green at horizon to grounded warm forest-urban green at bottom
    out_f += below_mask[:, :, None] * (val_noise[:, :, None] - 0.5) * 26.0
    out_f -= depth_fade[:, :, None] * np.array([22.0, 16.0, 20.0], dtype=np.float32).reshape(1, 1, 3)

    # Gentle atmospheric horizon mist glow right at horizon line
    mist = np.exp(-np.power((yn[:, None] - horiz_v) / 0.048, 2)) * 0.48
    out_f = out_f * (1.0 - mist[:, :, None]) + horiz_bgr.reshape(1, 1, 3) * mist[:, :, None]
    return np.clip(out_f, 0, 255).astype(np.uint8)


def make_sky_zenith(size: int = 512) -> np.ndarray:
    """Overhead tropical sky zenith cap matching the top edge of `sky_panorama_360.webp` seamlessly."""
    yy, xx = np.ogrid[:size, :size]
    cx, cy = size * 0.5, size * 0.5
    dist = np.clip(np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size * 0.5), 0.0, 1.0).astype(np.float32)
    top_col = np.array([204.0, 142.0, 72.0], dtype=np.float32).reshape(1, 1, 3)
    edge_col = np.array([214.0, 152.0, 82.0], dtype=np.float32).reshape(1, 1, 3)
    img = top_col * (1.0 - dist[:, :, None]) + edge_col * dist[:, :, None]
    # Subtle wispy high cirrus clouds near center (fading to 0 at edges so seam with cylinder is invisible!)
    wisps = _fbm_tileable(size, size, [(4, 4, 1.0), (8, 8, 0.5), (16, 16, 0.25)], seed=809)
    fade = np.clip(1.0 - dist * 1.15, 0.0, 1.0)
    wisp_a = np.clip((wisps - 0.54) * 2.2, 0.0, 1.0) * fade * 0.45
    img = img * (1.0 - wisp_a[:, :, None]) + np.array([248.0, 250.0, 252.0]).reshape(1, 1, 3) * wisp_a[:, :, None]
    return np.clip(img, 0, 255).astype(np.uint8)


def make_street_asphalt(w: int = 512, h: int = 512) -> np.ndarray:
    """Weathered Vietnamese residential asphalt street with crisp dashed white center lane markings."""
    rng = np.random.default_rng(811)
    img = make_plaster(w, h, (88, 90, 92), stipple=9.0, roller=6.0, seed=812).astype(np.float32)
    # Subtle aggregate & tire-wear tracks along X (horizontal)
    yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    tracks = -10.0 * (np.exp(-np.power((yy - 0.28) / 0.07, 2)) + np.exp(-np.power((yy - 0.72) / 0.07, 2)))
    img += tracks[:, :, None]
    out = np.clip(img, 36, 160).astype(np.uint8)
    # Crisp dashed white center line (horizontal along X)
    cv2.rectangle(out, (36, h // 2 - 8), (220, h // 2 + 8), (226, 228, 226), -1)
    cv2.rectangle(out, (292, h // 2 - 8), (476, h // 2 + 8), (226, 228, 226), -1)
    # Subtle faded edge lines near curbs
    cv2.line(out, (0, 24), (w - 1, 24), (174, 176, 174), 4)
    cv2.line(out, (0, h - 24), (w - 1, h - 24), (174, 176, 174), 4)
    return out


def make_townhouse_facade(
    w: int = 384,
    h: int = 640,
    wall_bgr: Tuple[int, int, int] = (176, 166, 158),
    accent_bgr: Tuple[int, int, int] = (128, 120, 114),
    awning_bgr: Tuple[int, int, int] = (124, 92, 62),
    sign_bgr: Optional[Tuple[int, int, int]] = None,
    seed: int = 821,
) -> np.ndarray:
    """
    Crisp orthographic 3-story KDC Phú Gia 2 Vietnamese townhouse facade (modeled directly on
    `media_1796806917490_8c1f78d0.jpg` — recessed balconies, clear glass stainless railings,
    white aluminum multi-pane windows, dark tiled accent bands, ground storefront & retractable awning!).
    """
    img = make_plaster(w, h, wall_bgr, stipple=2.6, roller=2.2, grad_y=6.0, seed=seed)
    # Side vertical party-wall architectural piers
    pier_w = 24
    pier_col = tuple(min(255, int(c + 16)) for c in wall_bgr)
    cv2.rectangle(img, (0, 0), (pier_w, h - 1), pier_col, -1)
    cv2.rectangle(img, (w - pier_w, 0), (w - 1, h - 1), pier_col, -1)
    cv2.line(img, (pier_w, 0), (pier_w, h - 1), accent_bgr, 2)
    cv2.line(img, (w - pier_w, 0), (w - pier_w, h - 1), accent_bgr, 2)

    # Top decorative parapet fascia band
    cv2.rectangle(img, (pier_w, 0), (w - pier_w, 46), accent_bgr, -1)
    for ry in range(8, 44, 8):
        cv2.line(img, (pier_w + 4, ry), (w - pier_w - 4, ry), tuple(max(20, c - 18) for c in accent_bgr), 1)

    # Floors 3 & 2 recessed balconies + white aluminum glass windows + stainless/glass balcony railings
    for fy0, fy1 in ((56, 232), (244, 424)):
        # Deep recessed balcony shadow interior
        cv2.rectangle(img, (pier_w + 8, fy0), (w - pier_w - 8, fy1), tuple(max(30, c - 36) for c in wall_bgr), -1)
        # White aluminum glass sliding doors & side window (left wide bay + right narrow window, just like 8c1f78d0!)
        wx0, wx1 = pier_w + 20, w - pier_w - 116
        wy0, wy1 = fy0 + 26, fy1 - 12
        cv2.rectangle(img, (wx0, wy0), (wx1, wy1), (118, 128, 124), -1)  # cool reflective daylight glass
        cv2.line(img, (wx0 + 8, wy0 + 8), (wx1 - 16, wy1 - 24), (164, 178, 176), 14)  # sky glass glint
        cv2.rectangle(img, (wx0, wy0), (wx1, wy1), (240, 242, 240), 5)
        cv2.line(img, ((wx0 + wx1) // 2, wy0), ((wx0 + wx1) // 2, wy1), (240, 242, 240), 4)
        cv2.line(img, (wx0, wy0 + 36), (wx1, wy0 + 36), (240, 242, 240), 3)
        # Right casement window w/ white security grille bars
        rx0, rx1 = w - pier_w - 98, w - pier_w - 18
        cv2.rectangle(img, (rx0, wy0 + 8), (rx1, wy1 - 26), (110, 122, 118), -1)
        cv2.rectangle(img, (rx0, wy0 + 8), (rx1, wy1 - 26), (240, 242, 240), 4)
        for gy in range(wy0 + 24, wy1 - 28, 18):
            cv2.line(img, (rx0 + 4, gy), (rx1 - 4, gy), (222, 226, 224), 2)
        # Glass & stainless balcony railing across lower 42% of bay
        rail_y = fy1 - 68
        overlay = img[rail_y:fy1, pier_w + 8 : w - pier_w - 8].astype(np.float32)
        glass = np.array([178.0, 184.0, 176.0], dtype=np.float32).reshape(1, 1, 3)
        img[rail_y:fy1, pier_w + 8 : w - pier_w - 8] = np.clip(overlay * 0.55 + glass * 0.45, 0, 255).astype(np.uint8)
        cv2.line(img, (pier_w + 8, rail_y), (w - pier_w - 8, rail_y), (224, 228, 228), 4)
        # Floor slab overhang ledge
        cv2.rectangle(img, (pier_w, fy1 - 10), (w - pier_w, fy1 + 8), pier_col, -1)
        cv2.line(img, (pier_w, fy1 + 8), (w - pier_w, fy1 + 8), (94, 98, 102), 3)

    # Ground floor (Floor 1): Vietnamese shopfront signboard + corrugated awning + dark rolling shutter/glass entry
    if sign_bgr is not None:
        cv2.rectangle(img, (pier_w + 4, 434), (w - pier_w - 4, 498), sign_bgr, -1)
        cv2.rectangle(img, (pier_w + 4, 434), (w - pier_w - 4, 498), (238, 240, 240), 3)
        cv2.line(img, (pier_w + 38, 466), (w - pier_w - 38, 466), (245, 246, 244), 10)
        cv2.line(img, (pier_w + 68, 484), (w - pier_w - 68, 484), (228, 232, 234), 4)
    # Striped canvas/metal retractable awning
    cv2.rectangle(img, (pier_w, 500), (w - pier_w, 526), awning_bgr, -1)
    for ax in range(pier_w, w - pier_w, 18):
        cv2.line(img, (ax, 500), (ax, 526), tuple(max(18, c - 36) for c in awning_bgr), 4)
    # Ground glass doorway / dark steel rolling gate
    cv2.rectangle(img, (pier_w + 16, 528), (w - pier_w - 16, h - 1), (56, 62, 66), -1)
    cv2.rectangle(img, (pier_w + 48, 536), (w - pier_w - 48, h - 1), (104, 118, 122), -1)
    cv2.rectangle(img, (pier_w + 48, 536), (w - pier_w - 48, h - 1), (220, 224, 224), 4)
    cv2.line(img, (w // 2, 536), (w // 2, h - 1), (220, 224, 224), 3)
    return img


def make_corrugated_metal(
    w: int = 256, h: int = 256, base_bgr: Tuple[int, int, int] = (146, 134, 118), vertical: bool = True, seed: int = 831
) -> np.ndarray:
    """Ribbed corrugated sheet metal (`tôn sóng`) for neighbor roofs, penthouses & warehouse walls."""
    img = make_plaster(w, h, base_bgr, stipple=2.5, roller=2.0, seed=seed).astype(np.float32)
    if vertical:
        xs = np.arange(w, dtype=np.float32)[None, :]
        img += (16.0 * np.sin(xs * 2.0 * math.pi / 16.0))[:, :, None]
    else:
        ys = np.arange(h, dtype=np.float32)[:, None]
        img += (16.0 * np.sin(ys * 2.0 * math.pi / 16.0))[:, :, None]
    return np.clip(img, 24, 244).astype(np.uint8)


def make_red_tile_roof(w: int = 512, h: int = 256) -> np.ndarray:
    """Vietnamese red terracotta wave roof tiles (`mái ngói đỏ`) matching Photo 3 right background."""
    rng = np.random.default_rng(461)
    img = np.full((h, w, 3), (58, 78, 158), dtype=np.float32)
    xs = np.arange(w, dtype=np.float32)[None, :]
    ys = np.arange(h, dtype=np.float32)[:, None]
    wave = 20.0 * np.sin(xs * 2.0 * math.pi / 28.0)
    course = (ys % 32.0) / 32.0
    course_shade = -24.0 * np.exp(-course / 0.14) + 12.0 * (1.0 - course)
    img += (wave + course_shade)[:, :, None]
    var = cv2.resize(rng.normal(0.0, 9.0, (h // 16, w // 16, 3)).astype(np.float32), (w, h))
    return np.clip(img + var, 24, 218).astype(np.uint8)


def make_solar_vacuum_tubes(w: int = 256, h: int = 256) -> np.ndarray:
    """Dark navy-blue glass vacuum tube collector panel for Vietnamese rooftop solar water heaters!"""
    img = np.full((h, w, 3), (88, 52, 34), dtype=np.float32)  # glossy dark solar-collector blue (BGR)
    xs = np.arange(w, dtype=np.float32)[None, :]
    # 16 parallel cylindrical glass vacuum tubes with bright sunlit specular strips!
    phase = (xs % 16.0) / 16.0
    tube_hi = 72.0 * np.exp(-np.power((phase - 0.34) / 0.14, 2))
    tube_gap = -62.0 * np.exp(-np.power((phase - 0.92) / 0.08, 2))
    img += (tube_hi + tube_gap)[:, :, None]
    out = np.clip(img, 14, 224).astype(np.uint8)
    # Brushed aluminum top & bottom manifold headers
    cv2.rectangle(out, (0, 0), (w - 1, 14), (176, 180, 182), -1)
    cv2.rectangle(out, (0, h - 14), (w - 1, h - 1), (168, 172, 174), -1)
    return out


def make_ac_condenser_front(w: int = 192, h: int = 128) -> np.ndarray:
    """White outdoor AC condenser unit front face w/ dark circular fan grille (seen on all Biên Hòa roofs!)."""
    img = make_plaster(w, h, (226, 230, 228), stipple=2.0, roller=1.5, seed=841)
    cv2.rectangle(img, (2, 2), (w - 3, h - 3), (176, 180, 178), 3)
    cx, cy = int(w * 0.36), h // 2
    rad = int(h * 0.39)
    cv2.circle(img, (cx, cy), rad, (42, 44, 46), -1, cv2.LINE_AA)
    for r_f in (1.0, 0.78, 0.56, 0.34):
        cv2.circle(img, (cx, cy), int(rad * r_f), (156, 160, 160), 2, cv2.LINE_AA)
    for k in range(8):
        a = k * math.pi / 4.0
        cv2.line(img, (cx, cy), (int(cx + math.cos(a) * rad), int(cy + math.sin(a) * rad)), (148, 152, 152), 1, cv2.LINE_AA)
    # Right side service louver panel
    cv2.rectangle(img, (int(w * 0.72), 18), (w - 14, h - 18), (206, 210, 208), -1)
    for vy in range(28, h - 22, 10):
        cv2.line(img, (int(w * 0.75), vy), (w - 18, vy), (150, 154, 152), 2)
    return img


# ---------------------------------------------------------------------------
# Geometry Helpers (100% aligned with FloorBuilder.ts & build_tang3.py)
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
    unshaded: bool = False,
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
    if unshaded:
        m["unshaded"] = True
    return m


def quad_mesh(
    corners: List[List[float]],
    *,
    texture: Optional[str] = None,
    uv: Optional[List[float]] = None,
    tile_size: Optional[List[float]] = None,
    id_name: Optional[str] = None,
    double_side: bool = False,
    transparent: bool = False,
    opacity: Optional[float] = None,
    depth_write: Optional[bool] = None,
    render_order: Optional[int] = None,
    unshaded: bool = False,
) -> Dict[str, Any]:
    m: Dict[str, Any] = {
        "kind": "quad",
        "corners": [[r3(c[0]), r3(c[1]), r3(c[2])] for c in corners],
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
    if transparent:
        m["transparent"] = True
    if opacity is not None:
        m["opacity"] = opacity
    if depth_write is not None:
        m["depthWrite"] = depth_write
    if render_order is not None:
        m["renderOrder"] = render_order
    if unshaded:
        m["unshaded"] = True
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
    unshaded: bool = False,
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
    if unshaded:
        m["unshaded"] = True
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
    facing: str = "right",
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
    if id_name:
        m["id"] = id_name
    if texture:
        m["texture"] = texture
    if uv is not None:
        m["uv"] = uv
    if tile_size is not None:
        m["tileSize"] = tile_size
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
    open_ended: bool = False,
    double_side: bool = False,
    unshaded: bool = False,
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
    if open_ended:
        m["openEnded"] = True
    if double_side:
        m["doubleSide"] = True
    if unshaded:
        m["unshaded"] = True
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


def add_3d_turned_baluster(
    meshes: List[Dict[str, Any]],
    bx: float,
    y_bot: float,
    bz: float,
    height: float,
    wood_uv: List[float],
    prefix: str,
    *,
    scale_r: float = 0.60,
) -> None:
    plinth_h = 0.15
    phw = 0.028 * scale_r
    meshes.append(
        box_mesh(bx - phw, y_bot, bz - phw, bx + phw, y_bot + plinth_h, bz + phw, uv=wood_uv, hidden_faces=["ny"], id_name=f"{prefix}_plinth")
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
    scale_r: float = 0.68,
) -> None:
    bhw = 0.055 * scale_r
    meshes.append(box_mesh(x - bhw, y_base, z - bhw, x + bhw, y_base + 0.24, z + bhw, uv=wood_uv, hidden_faces=["ny"], id_name=f"{prefix}_base"))
    meshes.append(cyl_mesh(x, y_base + 0.56, z, 0.042 * scale_r, 0.048 * scale_r, 0.64, uv=wood_uv, segs=10, id_name=f"{prefix}_shaft"))
    meshes.append(cyl_mesh(x, y_base + 0.90, z, 0.032 * scale_r, 0.042 * scale_r, 0.06, uv=wood_uv, segs=10, id_name=f"{prefix}_neck"))
    meshes.append(cyl_mesh(x, y_base + 0.955, z, 0.054 * scale_r, 0.034 * scale_r, 0.045, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_b"))
    meshes.append(cyl_mesh(x, y_base + 0.995, z, 0.054 * scale_r, 0.054 * scale_r, 0.038, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_m"))
    meshes.append(cyl_mesh(x, y_base + 1.032, z, 0.022 * scale_r, 0.054 * scale_r, 0.038, uv=wood_uv, segs=10, id_name=f"{prefix}_fin_t"))


def add_3d_solar_water_heater(
    meshes: List[Dict[str, Any]],
    cx: float,
    y0: float,
    cz: float,
    nb_tex: str,
    nb_uvs: Dict[str, List[float]],
    prefix: str,
) -> None:
    """Authentic Vietnamese rooftop solar water heater (`máy nước nóng NLMT`): steel stand + angled blue glass vacuum tubes + horizontal silver cylinder tank."""
    # Steel A-frame legs (4 posts)
    for lx_s, lx in (("w", cx - 0.72), ("e", cx + 0.72)):
        meshes.append(box_mesh(lx - 0.022, y0, cz - 0.62, lx + 0.022, y0 + 1.02, cz - 0.576, texture=nb_tex, uv=nb_uvs["steel_frame"], hidden_faces=["ny"], id_name=f"{prefix}_leg_{lx_s}n"))
        meshes.append(box_mesh(lx - 0.022, y0, cz + 0.576, lx + 0.022, y0 + 0.34, cz + 0.62, texture=nb_tex, uv=nb_uvs["steel_frame"], hidden_faces=["ny"], id_name=f"{prefix}_leg_{lx_s}s"))
    # Angled dark-blue vacuum tube collector plane facing South (+Z) toward tropical sun!
    meshes.append(
        quad_mesh(
            [
                [cx - 0.78, y0 + 1.00, cz - 0.58],
                [cx + 0.78, y0 + 1.00, cz - 0.58],
                [cx + 0.78, y0 + 0.32, cz + 0.60],
                [cx - 0.78, y0 + 0.32, cz + 0.60],
            ],
            texture=nb_tex,
            uv=nb_uvs["solar_tubes"],
            double_side=True,
            id_name=f"{prefix}_collector",
        )
    )
    # Horizontal insulated brushed-silver water tank cylinder at top
    meshes.append(
        cyl_mesh(
            cx, y0 + 1.18, cz - 0.58, 0.21, 0.21, 1.62,
            texture=nb_tex, uv=nb_uvs["nb_tank_silver"],
            rotation=[0.0, 0.0, math.pi * 0.5], segs=14, id_name=f"{prefix}_tank",
        )
    )


# ---------------------------------------------------------------------------
# Asset Generation (Rooftop Atlas + Dedicated Neighborhood Atlas + 360° Sky)
# ---------------------------------------------------------------------------


def build_rooftop_assets() -> Dict[str, Any]:
    photo3 = load_rooftop_photo("photo3")
    photo4 = load_rooftop_photo("photo4")

    out_dir = PUBLIC_TOUR / "san-thuong" / "san-thuong-chinh"
    out_dir.mkdir(parents=True, exist_ok=True)
    url_prefix = "/tour/san-thuong/san-thuong-chinh"

    # Standalone seamless / panoramic textures
    standalone_items: Dict[str, np.ndarray] = {
        "roof_tile_40x40": make_roof_tile_40x40(photo4, size=512),
        "penthouse_stucco": make_penthouse_stucco_with_skirting(512, 512),
        "parapet_concrete": make_parapet_concrete(512, 256),
        "polycarb_roof_top": make_polycarb_roof_top(512, 512),
        "polycarb_skylight_cyan": make_polycarb_skylight_cyan(512, 512),
        "granite_step": make_speckled_granite(512, 512, (96, 98, 92), seed=501),
        "stair_wall_cool": make_plaster(512, 512, WALL_COOL_PLASTER_BGR, stipple=3.0, roller=2.4, seed=15),
        "shade_mesh_green": make_shade_mesh_green(512, 512),
        "sky_panorama_360": make_sky_panorama_360(2048, 1024),
        "sky_zenith": make_sky_zenith(512),
        "street_asphalt": make_street_asphalt(512, 512),
    }

    # Photorealistic real-leaf botanical cutouts (BGRA, defringed)
    cutout_items: Dict[str, np.ndarray] = {
        "pot_bush_foliage": make_pot_bush_foliage_cutout(photo4, 512, seed=481),
        "pergola_vine": make_pergola_vine_cutout(photo4, 512, 256, seed=491),
        "trees_horizon_bg": make_trees_horizon_cutout(photo3, 1024, 512),
        "street_tree_single": make_street_tree_cutout(photo3, 512, seed=521),
    }

    # Atlas 1: Rooftop own props, inox door, Sơn Hà tank & nested stairs
    atlas_items: Dict[str, np.ndarray] = {
        "inox_door_sheet": make_brushed_inox(256, 384, INOX_SHEET_BGR, vertical=True, seed=441),
        "inox_frame_rail": make_brushed_inox(192, 192, INOX_FRAME_BGR, vertical=True, seed=442),
        "inox_latch_chrome": make_brushed_inox(128, 128, INOX_CHROME_BGR, vertical=False, seed=443),
        "drain_grate_inox": make_drain_grate_inox(128),
        "roof_edge_alu": make_brushed_inox(128, 128, (96, 98, 100), vertical=False, seed=444),
        "stucco_white_plain": make_plaster(256, 256, STUCCO_WHITE_BGR, stipple=3.0, roller=2.2, seed=413),
        "parapet_cap_green": make_plaster(256, 128, PARAPET_CAP_GREEN_BGR, stipple=3.5, roller=2.6, grad_y=4.0, seed=423),
        "parapet_cap_grey": make_plaster(256, 128, PARAPET_CAP_GREY_BGR, stipple=4.0, roller=2.8, grad_y=4.0, seed=424),
        "pvc_grey": make_brushed_inox(128, 128, PVC_GREY_BGR, vertical=False, seed=425),
        "pvc_blue": make_brushed_inox(128, 128, PVC_BLUE_BGR, vertical=False, seed=426),
        "pergola_steel": make_brushed_inox(128, 128, PERGOLA_STEEL_BGR, vertical=True, seed=427),
        "terracotta_pot": make_plaster(256, 192, TERRACOTTA_BGR, stipple=4.5, roller=3.0, grad_y=14.0, seed=428),
        "clay_brick": make_plaster(192, 128, CLAY_BRICK_BGR, stipple=7.0, roller=5.0, seed=429),
        "potting_soil": make_plaster(192, 192, SOIL_DARK_BGR, stipple=9.0, roller=6.0, seed=430),
        "led_bulkhead": make_plaster(128, 128, (242, 248, 250), stipple=1.2, roller=1.0, seed=432),
        "sonha_tank_body": make_sonha_tank_body(512, 512),
        "sonha_tank_cap": make_sonha_tank_cap(256),
        "stair_granite_riser": make_speckled_granite(256, 128, (86, 88, 84), seed=502),
        "stair_granite_tread": make_speckled_granite(256, 128, (108, 110, 104), seed=503),
        "stair_soffit": make_plaster(256, 256, STAIR_SOFFIT_BGR, stipple=2.6, roller=2.0, seed=17),
        "mahogany_wood": make_woodgrain(192, 384, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=True, seed=43),
        "mahogany_handrail": make_woodgrain(384, 128, MAHOGANY_DARK_BGR, MAHOGANY_LIGHT_BGR, vertical=False, seed=44),
    }

    # Atlas 2: Single packed KDC Phú Gia 2 360° Neighborhood Atlas -> 1 DRAW CALL for all surrounding houses!
    nb_items: Dict[str, np.ndarray] = {
        "facade_slate": make_townhouse_facade(384, 640, wall_bgr=(176, 166, 158), accent_bgr=(118, 112, 108), awning_bgr=(82, 74, 68), sign_bgr=(190, 124, 52), seed=821),
        "facade_cream": make_townhouse_facade(384, 640, wall_bgr=(196, 212, 224), accent_bgr=(138, 154, 168), awning_bgr=(72, 108, 72), sign_bgr=(64, 118, 186), seed=822),
        "facade_sage": make_townhouse_facade(384, 640, wall_bgr=(194, 206, 198), accent_bgr=(126, 142, 134), awning_bgr=(136, 86, 62), sign_bgr=(74, 142, 82), seed=823),
        "facade_ochre": make_townhouse_facade(384, 640, wall_bgr=(176, 202, 222), accent_bgr=(112, 134, 156), awning_bgr=(132, 76, 66), sign_bgr=(172, 92, 54), seed=824),
        "red_tile_roof": make_red_tile_roof(512, 256),
        "corrugated_blue": make_corrugated_metal(256, 256, (154, 126, 98), vertical=False, seed=831),
        "corrugated_galv": make_corrugated_metal(256, 256, (164, 168, 168), vertical=False, seed=832),
        "corrugated_cream": make_corrugated_metal(256, 256, (186, 204, 214), vertical=True, seed=833),
        "nb_wall_slate": make_plaster(256, 256, (168, 160, 154), stipple=3.2, roller=2.6, grad_y=6.0, seed=834),
        "nb_wall_cream": make_plaster(256, 256, (194, 210, 220), stipple=3.2, roller=2.6, grad_y=6.0, seed=835),
        "nb_wall_sage": make_plaster(256, 256, (188, 200, 194), stipple=3.2, roller=2.6, grad_y=6.0, seed=836),
        "nb_roof_tile": make_plaster(256, 256, (132, 138, 142), stipple=4.5, roller=3.8, seed=837),
        "nb_tank_vert": make_neighbor_vertical_tank(256, 256),
        "nb_tank_silver": make_brushed_inox(256, 128, (194, 198, 200), vertical=False, seed=838),
        "solar_tubes": make_solar_vacuum_tubes(256, 256),
        "ac_front": make_ac_condenser_front(192, 128),
        "ac_white": make_plaster(128, 128, (226, 230, 228), stipple=1.8, roller=1.4, seed=839),
        "sidewalk_conc": make_plaster(256, 256, (172, 176, 178), stipple=5.0, roller=4.2, seed=840),
        "utility_pole": make_plaster(128, 256, (148, 152, 152), stipple=5.0, roller=3.5, seed=842),
        "power_wire": make_plaster(64, 64, (44, 44, 46), stipple=1.0, roller=0.5, seed=843),
        "steel_frame": make_brushed_inox(128, 128, (124, 128, 130), vertical=True, seed=844),
        "red_steel_tower": make_plaster(128, 128, RED_RUST_STEEL_BGR, stipple=3.5, roller=2.5, seed=845),
        "ground_urban": make_plaster(256, 256, (118, 128, 122), stipple=5.0, roller=4.5, seed=846),
        "crosswalk_white": make_plaster(128, 128, (228, 230, 228), stipple=2.0, roller=1.5, seed=847),
    }

    keep_names = (
        {"atlas.webp", "neighborhood_atlas.webp"}
        | {f"{k}.webp" for k in standalone_items}
        | {f"{k}.webp" for k in cutout_items}
    )
    for old in out_dir.glob("*.webp"):
        if old.name not in keep_names:
            old.unlink()

    packer = lh.AtlasPacker(max_size=2048, padding=4, quality=86)
    for name, img in atlas_items.items():
        packer.add_patch(name, img)
    atlas_info = packer.pack_and_save(out_dir / "atlas.webp")

    nb_packer = lh.AtlasPacker(max_size=2048, padding=4, quality=84)
    for name, img in nb_items.items():
        nb_packer.add_patch(name, img)
    nb_info = nb_packer.pack_and_save(out_dir / "neighborhood_atlas.webp")

    tex_urls: Dict[str, str] = {}
    for name, img in standalone_items.items():
        q = 88 if name in ("shade_mesh_green", "sky_panorama_360") else 85
        lh.save_webp(img, out_dir / f"{name}.webp", quality=q)
        tex_urls[name] = f"{url_prefix}/{name}.webp"

    cut_urls: Dict[str, str] = {}
    for name, img in cutout_items.items():
        lh.save_webp(img, out_dir / f"{name}.webp", quality=86)
        cut_urls[name] = f"{url_prefix}/{name}.webp"

    total_bytes = sum(f.stat().st_size for f in out_dir.glob("*.webp"))
    print(
        f"[san-thuong] atlas={atlas_info['width']}x{atlas_info['height']} ({len(atlas_items)}p), "
        f"nb_atlas={nb_info['width']}x{nb_info['height']} ({len(nb_items)}p), "
        f"{len(standalone_items)} standalone, {len(cutout_items)} cutouts -> {total_bytes / 1024:.1f} KB"
    )
    return {
        "atlasUrl": f"{url_prefix}/atlas.webp",
        "uvs": atlas_info["uvs"],
        "nbAtlasUrl": f"{url_prefix}/neighborhood_atlas.webp",
        "nbUvs": nb_info["uvs"],
        "textures": tex_urls,
        "cutouts": cut_urls,
    }


# ---------------------------------------------------------------------------
# 3D Animated Brushed Stainless-Steel Vertical-Ribbed Rooftop Door (Photos 2 & 3)
# ---------------------------------------------------------------------------


def build_rooftop_inox_door(assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    px0, py0, pz0 = 1.125, 10.205, 5.475
    rest_angle = math.radians(105.0)
    wide_angle = math.radians(170.0)
    ca = math.cos(rest_angle)
    sa = math.sin(rest_angle)

    leaf_w = 1.02
    leaf_h = 1.75
    fw = 0.044
    ft = 0.036
    sheet_t = 0.010

    meshes: List[Dict[str, Any]] = []

    def lbox(
        lx: float, ly: float, lz: float, sx: float, sy: float, sz: float,
        uv: List[float], sfx: str, hidden_faces: Optional[List[str]] = None,
    ) -> None:
        wx = px0 + lx * ca + lz * sa
        wz = pz0 - lx * sa + lz * ca
        spec: Dict[str, Any] = {
            "kind": "box",
            "id": f"inox_door_{sfx}",
            "position": [r3(wx), r3(py0 + ly), r3(wz)],
            "size": [r3(sx), r3(sy), r3(sz)],
            "rotationY": r3(rest_angle),
            "uv": uv,
        }
        if hidden_faces:
            spec["hiddenFaces"] = hidden_faces
        meshes.append(spec)

    lbox(0.0, leaf_h * 0.5, -fw * 0.5, ft, leaf_h, fw, uvs["inox_frame_rail"], "stile_hinge")
    lbox(0.0, leaf_h * 0.5, -(leaf_w - fw * 0.5), ft, leaf_h, fw, uvs["inox_frame_rail"], "stile_latch")
    inner_w = leaf_w - 2.0 * fw
    lbox(0.0, leaf_h - fw * 0.5, -leaf_w * 0.5, ft, fw, inner_w, uvs["inox_frame_rail"], "rail_top", hidden_faces=["pz", "nz"])
    lbox(0.0, fw * 0.5, -leaf_w * 0.5, ft, fw, inner_w, uvs["inox_frame_rail"], "rail_bot", hidden_faces=["pz", "nz"])

    inner_h = leaf_h - 2.0 * fw
    sheet_x = -0.008
    lbox(sheet_x, leaf_h * 0.5, -leaf_w * 0.5, sheet_t, inner_h, inner_w, uvs["inox_door_sheet"], "sheet", hidden_faces=["py", "ny", "pz", "nz"])

    mid_y = leaf_h * 0.46
    mid_h = 0.036
    rib_depth = 0.021
    rib_x = sheet_x + sheet_t * 0.5 + rib_depth * 0.5
    lbox(rib_x, mid_y, -leaf_w * 0.5, rib_depth, mid_h, inner_w, uvs["inox_frame_rail"], "mid_brace", hidden_faces=["nx", "pz", "nz"])

    upper_y0, upper_y1 = mid_y + mid_h * 0.5, leaf_h - fw
    lower_y0, lower_y1 = fw, mid_y - mid_h * 0.5
    for ri in range(1, 4):
        rz = -(fw + inner_w * (ri / 4.0))
        lbox(rib_x, (upper_y0 + upper_y1) * 0.5, rz, rib_depth, upper_y1 - upper_y0, 0.030, uvs["inox_frame_rail"], f"vrib_hi_{ri}", hidden_faces=["nx", "py", "ny"])
        lbox(rib_x, (lower_y0 + lower_y1) * 0.5, rz, rib_depth, lower_y1 - lower_y0, 0.030, uvs["inox_frame_rail"], f"vrib_lo_{ri}", hidden_faces=["nx", "py", "ny"])

    latch_z = -(leaf_w - 0.115)
    latch_x = rib_x + rib_depth * 0.5 + 0.006
    lbox(latch_x, mid_y + 0.002, latch_z, 0.012, 0.044, 0.135, uvs["inox_latch_chrome"], "latch_plate", hidden_faces=["nx"])
    lbox(latch_x + 0.012, mid_y + 0.002, latch_z - 0.010, 0.012, 0.014, 0.140, uvs["inox_latch_chrome"], "latch_bolt")
    lbox(latch_x + 0.014, mid_y - 0.022, latch_z + 0.018, 0.016, 0.034, 0.014, uvs["inox_latch_chrome"], "latch_knob")

    for hi, hy in enumerate((0.28, leaf_h - 0.28)):
        lbox(ft * 0.5 + 0.006, hy, -0.008, 0.014, 0.072, 0.014, uvs["inox_latch_chrome"], f"hinge_{hi}")

    return {
        "id": "rooftop-inox-door",
        "pivot": [r3(px0), r3(py0), r3(pz0)],
        "closedAngle": r3(rest_angle),
        "openAngle": r3(wide_angle),
        "triggerCenter": [0.52, 10.20, 6.25],
        "triggerRadius": 1.15,
        "speedRadPerSec": 3.8,
        "atlas": assets["atlasUrl"],
        "localSpace": False,
        "meshes": meshes,
        "cutouts": [],
    }


# ---------------------------------------------------------------------------
# 360° Realistic KDC Phú Gia 2 Biên Hòa Neighborhood Builder
# ---------------------------------------------------------------------------


def append_360_phugia2_neighborhood(
    meshes: List[Dict[str, Any]],
    cutouts: List[Dict[str, Any]],
    assets: Dict[str, Any],
) -> None:
    """
    Populate realistic 360° KDC Phú Gia 2, Trảng Dài, Biên Hòa neighborhood & sky dome:
    - 52m-radius panoramic sky cylinder (`sky_panorama_360.webp`) + zenith cap + urban ground plane
    - West & East adjoining 3-story KDC Phú Gia 2 townhouse rows w/ rooftop penthouses, solar heaters,
      AC condensers, water tanks & red terracotta pitched roof (matching Photo 3 & 8c1f78d0!)
    - South residential asphalt street, curbs, sidewalks, crosswalk, utility poles, power wires,
      tropical street trees, and full row of 6 opposite 3-story townhouses across the street!
    - North rear neighbor courtyard, cream corrugated warehouse, 3 vertical stainless tanks on towers
      (matching Photo 4!), rear townhouse row & lush tropical Biên Hòa tree skyline!
    """
    nb_tex = assets["nbAtlasUrl"]
    nb = assets["nbUvs"]
    tex = assets["textures"]
    cuts = assets["cutouts"]

    # ---- A. 360° Tropical Daytime Sky Dome Panorama (radius 52m, Y=-8..+40m, 36 segs!) + Zenith Cap + Ground ----
    meshes.append(
        cyl_mesh(
            2.50, 16.0, 7.80, 52.0, 52.0, 48.0,
            texture=tex["sky_panorama_360"], segs=36, open_ended=True, double_side=True, unshaded=True,
            id_name="sky_dome_panorama_360",
        )
    )
    meshes.append(
        cyl_mesh(
            2.50, 39.8, 7.80, 53.0, 53.0, 0.05,
            texture=tex["sky_zenith"], segs=36, double_side=True, unshaded=True,
            id_name="sky_dome_zenith_cap",
        )
    )
    meshes.append(
        floor_quad(
            -50.0, -45.0, 55.0, 60.0, -0.18,
            texture=nb_tex, uv=nb["ground_urban"], unshaded=True, id_name="urban_ground_base",
        )
    )

    # ---- B. West Adjoining 3-Story KDC Phú Gia 2 Townhouse Row (`X = -15.6 .. -0.18, Z = 0..15.6`) ----
    west_houses = [
        ("nb_w1", -5.18, -0.18, 10.12, "facade_slate", "nb_wall_slate", "corrugated_blue", True),
        ("nb_w2", -10.30, -5.28, 10.28, "facade_cream", "nb_wall_cream", "corrugated_galv", False),
        ("nb_w3", -15.40, -10.40, 9.95, "facade_sage", "nb_wall_sage", "corrugated_blue", False),
    ]
    for hid, hx0, hx1, hy_top, f_key, w_key, roof_key, detailed in west_houses:
        # 3-story house main block (facade facing +Z front street!)
        meshes.append(
            box_mesh(
                hx0, -0.10, 0.0, hx1, hy_top, 15.60,
                texture=nb_tex, uv=nb[w_key],
                face_uvs={"pz": nb[f_key], "py": nb["nb_roof_tile"], "ny": None},
                id_name=f"{hid}_body",
            )
        )
        # Perimeter rooftop parapets on neighbor roof
        meshes.append(box_mesh(hx0, hy_top, 15.42, hx1, hy_top + 0.85, 15.60, texture=nb_tex, uv=nb[w_key], hidden_faces=["ny"], id_name=f"{hid}_parap_s"))
        meshes.append(box_mesh(hx0, hy_top, 0.0, hx1, hy_top + 0.72, 0.16, texture=nb_tex, uv=nb[w_key], hidden_faces=["ny"], id_name=f"{hid}_parap_n"))
        # Neighbor stairwell penthouse (`tum thang`) + corrugated roof
        px0, px1 = hx0 + 1.15, hx1 - 0.55
        meshes.append(box_mesh(px0, hy_top, 4.40, px1, hy_top + 1.92, 7.20, texture=nb_tex, uv=nb[w_key], hidden_faces=["ny", "py"], id_name=f"{hid}_tum"))
        meshes.append(box_mesh(px0 - 0.15, hy_top + 1.92, 4.22, px1 + 0.15, hy_top + 2.02, 7.38, texture=nb_tex, uv=nb[roof_key], id_name=f"{hid}_tum_roof"))
        # Neighbor rooftop vertical water tank
        tx, tz = hx0 + 0.95, 2.35
        meshes.append(cyl_mesh(tx, hy_top + 1.45, tz, 0.44, 0.44, 1.35, texture=nb_tex, uv=nb["nb_tank_vert"], segs=14, id_name=f"{hid}_tank"))
        meshes.append(box_mesh(tx - 0.34, hy_top, tz - 0.34, tx + 0.34, hy_top + 0.78, tz + 0.34, texture=nb_tex, uv=nb["steel_frame"], hidden_faces=["ny", "py"], id_name=f"{hid}_tank_stand"))

        if detailed:
            # Immediate West neighbor (`nb_w1`): Solar water heater + 2 AC condenser units + rooftop planter!
            add_3d_solar_water_heater(meshes, -2.55, hy_top, 2.30, nb_tex, nb, f"{hid}_solar")
            # 2 White AC outdoor condenser units mounted on penthouse south face
            for ai, ax in enumerate((-2.85, -1.65)):
                meshes.append(
                    box_mesh(
                        ax - 0.36, hy_top + 0.35, 7.22, ax + 0.36, hy_top + 0.88, 7.52,
                        texture=nb_tex, uv=nb["ac_white"], face_uvs={"pz": nb["ac_front"]},
                        id_name=f"{hid}_ac_{ai}",
                    )
                )

    # ---- C. East Adjoining 3-Story KDC Phú Gia 2 Townhouse Row (`X = 5.18 .. 20.6, Z = 0..15.6`) ----
    # Immediate East neighbor (`nb_e1`): matches BOTH `8c1f78d0` cool slate-grey townhouse AND Photo 3's iconic red terracotta pitched roof!
    meshes.append(
        box_mesh(
            5.18, -0.10, 0.0, 10.18, 10.05, 15.60,
            texture=nb_tex, uv=nb["nb_wall_slate"],
            face_uvs={"pz": nb["facade_slate"], "py": nb["nb_roof_tile"], "ny": None},
            id_name="nb_e1_body",
        )
    )
    meshes.append(box_mesh(5.18, 10.05, 15.42, 10.18, 10.90, 15.60, texture=nb_tex, uv=nb["nb_wall_slate"], hidden_faces=["ny"], id_name="nb_e1_parap_s"))
    meshes.append(box_mesh(5.18, 10.05, 0.0, 10.18, 10.76, 0.16, texture=nb_tex, uv=nb["nb_wall_slate"], hidden_faces=["ny"], id_name="nb_e1_parap_n"))
    # East neighbor stairwell penthouse + AC condenser + solar water heater
    meshes.append(box_mesh(6.15, 10.05, 4.45, 9.45, 11.98, 7.15, texture=nb_tex, uv=nb["nb_wall_cream"], hidden_faces=["ny", "py"], id_name="nb_e1_tum"))
    meshes.append(box_mesh(6.00, 11.98, 4.30, 9.60, 12.08, 7.30, texture=nb_tex, uv=nb["corrugated_galv"], id_name="nb_e1_tum_roof"))
    add_3d_solar_water_heater(meshes, 7.35, 10.05, 2.20, nb_tex, nb, "nb_e1_solar")
    meshes.append(
        box_mesh(
            6.35, 10.45, 7.18, 7.08, 10.98, 7.48,
            texture=nb_tex, uv=nb["ac_white"], face_uvs={"pz": nb["ac_front"]},
            id_name="nb_e1_ac",
        )
    )
    # Iconic Red Terracotta Pitched Roof (`mái ngói đỏ`) visible over East/SE parapet (Photo 3 right background!)
    meshes.append(
        quad_mesh(
            [[8.45, 12.35, 7.40], [8.45, 12.35, 15.20], [5.45, 10.45, 15.20], [5.45, 10.45, 7.40]],
            texture=nb_tex, uv=nb["red_tile_roof"], double_side=True, id_name="nb_e1_red_roof_w",
        )
    )
    meshes.append(
        quad_mesh(
            [[8.45, 12.35, 15.20], [8.45, 12.35, 7.40], [11.20, 10.55, 7.40], [11.20, 10.55, 15.20]],
            texture=nb_tex, uv=nb["red_tile_roof"], double_side=True, id_name="nb_e1_red_roof_e",
        )
    )
    # House E2 & E3 continuing East row
    for hid, hx0, hx1, hy_top, f_key, w_key, roof_key in (
        ("nb_e2", 10.30, 15.40, 10.35, "facade_ochre", "nb_wall_cream", "red_tile_roof"),
        ("nb_e3", 15.50, 20.60, 10.10, "facade_cream", "nb_wall_sage", "corrugated_blue"),
    ):
        meshes.append(
            box_mesh(
                hx0, -0.10, 0.0, hx1, hy_top, 15.60,
                texture=nb_tex, uv=nb[w_key],
                face_uvs={"pz": nb[f_key], "py": nb["nb_roof_tile"], "ny": None},
                id_name=f"{hid}_body",
            )
        )
        meshes.append(box_mesh(hx0 + 1.0, hy_top, 4.4, hx1 - 0.8, hy_top + 1.95, 7.4, texture=nb_tex, uv=nb[w_key], hidden_faces=["ny", "py"], id_name=f"{hid}_tum"))
        meshes.append(box_mesh(hx0 + 0.85, hy_top + 1.95, 4.25, hx1 - 0.65, hy_top + 2.06, 7.55, texture=nb_tex, uv=nb[roof_key], id_name=f"{hid}_tum_roof"))
        meshes.append(cyl_mesh(hx0 + 3.6, hy_top + 1.45, 2.6, 0.44, 0.44, 1.30, texture=nb_tex, uv=nb["nb_tank_vert"], segs=14, id_name=f"{hid}_tank"))

    # ---- D. South Front Street, Sidewalks, Utility Poles, Power Lines & 6 Opposite Townhouses (`Z = 15.6..41.0`) ----
    # Near sidewalk (Z=15.75..19.10), curb, asphalt road (Z=19.25..26.75), far sidewalk (Z=26.90..30.20)
    meshes.append(box_mesh(-28.0, -0.12, 15.75, 33.0, 0.10, 19.15, texture=nb_tex, uv=nb["sidewalk_conc"], hidden_faces=["ny"], id_name="street_sidewalk_near"))
    meshes.append(floor_quad(-28.0, 19.15, 33.0, 26.85, 0.00, texture=tex["street_asphalt"], tile_size=[6.0, 7.7], id_name="street_asphalt_road"))
    meshes.append(box_mesh(-28.0, -0.12, 26.85, 33.0, 0.10, 30.20, texture=nb_tex, uv=nb["sidewalk_conc"], hidden_faces=["ny"], id_name="street_sidewalk_far"))
    # Crisp zebra crosswalk bars down on the road
    for ci in range(6):
        cz0 = 19.85 + ci * 1.08
        meshes.append(floor_quad(1.4, cz0, 3.8, cz0 + 0.56, 0.015, texture=nb_tex, uv=nb["crosswalk_white"], id_name=f"street_crosswalk_{ci}"))

    # Vietnamese concrete utility poles & overhead power lines along the front street (`Z = 18.85`)
    for pi, px in enumerate((-10.5, 5.6, 18.5)):
        meshes.append(cyl_mesh(px, 4.90, 18.85, 0.11, 0.17, 9.80, texture=nb_tex, uv=nb["utility_pole"], segs=10, id_name=f"street_pole_{pi}"))
        meshes.append(box_mesh(px - 0.65, 9.15, 18.78, px + 0.65, 9.25, 18.92, texture=nb_tex, uv=nb["steel_frame"], id_name=f"street_pole_arm_{pi}"))
    for wi, wy in enumerate((8.65, 9.10)):
        meshes.append(box_mesh(-22.0, wy, 18.82, 26.0, wy + 0.025, 18.85, texture=nb_tex, uv=nb["power_wire"], id_name=f"street_power_wire_{wi}"))

    # Lush tropical street trees lining BOTH sides of the front KDC Phú Gia 2 street!
    street_trees = [
        (-13.5, 18.4, 4.8, 7.4),
        (-3.2, 18.4, 4.6, 7.0),
        (9.4, 18.4, 5.0, 7.8),
        (16.2, 18.4, 4.6, 7.2),
        (-7.5, 27.6, 5.2, 8.2),
        (3.4, 27.6, 5.4, 8.5),
        (14.0, 27.6, 5.0, 7.8),
    ]
    for ti, (tx, tz, tw, th) in enumerate(street_trees):
        for ai, rot_deg in enumerate((15, 105)):
            cutouts.append(
                {
                    "id": f"street_tree_{ti}_{ai}",
                    "texture": cuts["street_tree_single"],
                    "position": [r3(tx), 0.10, r3(tz)],
                    "width": r3(tw),
                    "height": r3(th),
                    "rotationY": r3(math.radians(rot_deg)),
                    "alphaTest": 0.42,
                    "transparent": True,
                    "doubleSide": True,
                }
            )

    # Full Row of 6 Opposite 3-Story Vietnamese Townhouses across the road (`Z = 30.20 .. 41.20`)!
    opp_houses = [
        ("opp_1", -15.5, -10.3, 10.40, "facade_cream", "nb_wall_cream", "red_tile_roof"),
        ("opp_2", -10.2, -5.0, 10.15, "facade_slate", "nb_wall_slate", "corrugated_blue"),
        ("opp_3", -4.9, 0.3, 10.65, "facade_ochre", "nb_wall_cream", "red_tile_roof"),
        ("opp_4", 0.4, 5.6, 10.25, "facade_sage", "nb_wall_sage", "corrugated_galv"),
        ("opp_5", 5.7, 10.9, 10.50, "facade_slate", "nb_wall_slate", "corrugated_blue"),
        ("opp_6", 11.0, 16.2, 10.10, "facade_cream", "nb_wall_cream", "red_tile_roof"),
    ]
    for hid, hx0, hx1, hy_top, f_key, w_key, roof_key in opp_houses:
        # Facade faces -Z (toward our rooftop!)
        meshes.append(
            box_mesh(
                hx0, -0.10, 30.20, hx1, hy_top, 41.20,
                texture=nb_tex, uv=nb[w_key],
                face_uvs={"nz": nb[f_key], "py": nb["nb_roof_tile"], "ny": None},
                id_name=f"{hid}_body",
            )
        )
        # Opposite house stairwell penthouse + water tank + solar heater
        meshes.append(box_mesh(hx0 + 0.9, hy_top, 33.8, hx1 - 0.9, hy_top + 1.85, 36.8, texture=nb_tex, uv=nb[w_key], hidden_faces=["ny", "py"], id_name=f"{hid}_tum"))
        meshes.append(box_mesh(hx0 + 0.75, hy_top + 1.85, 33.6, hx1 - 0.75, hy_top + 1.96, 37.0, texture=nb_tex, uv=nb[roof_key], id_name=f"{hid}_tum_roof"))
        meshes.append(cyl_mesh((hx0 + hx1) * 0.5 + 1.1, hy_top + 1.35, 38.4, 0.42, 0.42, 1.25, texture=nb_tex, uv=nb["nb_tank_vert"], segs=12, id_name=f"{hid}_tank"))

    # ---- E. North Rear Neighbor Courtyard, 3 Vertical Water Tanks & Back Townhouse Row (`Z = -22 .. -0.15`, Photo 4!) ----
    # Immediate lower rear terrace deck (seen directly over back green-capped parapet in Photo 4!)
    meshes.append(
        floor_quad(-5.5, -7.2, 9.8, -0.20, 9.78, texture=nb_tex, uv=nb["nb_roof_tile"], id_name="neighbor_back_roof_deck")
    )
    # West-North corrugated cream industrial/shed wall & roof (matching Photo 4 upper-left!)
    meshes.append(
        box_mesh(
            -9.5, -0.10, -7.4, -0.55, 12.25, -0.45,
            texture=nb_tex, uv=nb["corrugated_cream"],
            face_uvs={"py": nb["corrugated_galv"], "ny": None},
            id_name="neighbor_west_shed",
        )
    )
    # 3 Iconic Vertical Corrugated Stainless Water Tanks on Steel Towers (matching Photo 4 skyline!)
    nb_tanks = [
        ("nb_tank_center", 2.35, -3.55, 0.56, 1.85, 11.45, "red_steel_tower"),  # Central tank on red-brown frame (Photo 4!)
        ("nb_tank_nw", -1.15, -5.60, 0.42, 1.28, 12.15, "steel_frame"),         # Upper-left tank (Photo 4!)
        ("nb_tank_ne", 4.45, -5.80, 0.40, 1.22, 11.95, "steel_frame"),          # Upper-right tank (Photo 4!)
    ]
    for tid, tx, tz, tr, th, ty_bot, leg_key in nb_tanks:
        meshes.append(cyl_mesh(tx, ty_bot + th * 0.5, tz, tr, tr, th, texture=nb_tex, uv=nb["nb_tank_vert"], segs=16, id_name=f"{tid}_body"))
        meshes.append(cyl_mesh(tx, ty_bot + th + 0.05, tz, tr * 0.78, tr, 0.10, texture=nb_tex, uv=nb["nb_tank_silver"], segs=14, id_name=f"{tid}_cap"))
        for li, (ox, oz) in enumerate(((-tr * 0.72, -tr * 0.72), (tr * 0.72, -tr * 0.72), (-tr * 0.72, tr * 0.72), (tr * 0.72, tr * 0.72))):
            meshes.append(
                box_mesh(tx + ox - 0.028, 9.78, tz + oz - 0.028, tx + ox + 0.028, ty_bot, tz + oz + 0.028, texture=nb_tex, uv=nb[leg_key], hidden_faces=["ny", "py"], id_name=f"{tid}_leg{li}")
            )
    # Neighbor rear AC condenser & solar heater visible beyond back parapet (Photo 4!)
    add_3d_solar_water_heater(meshes, 3.95, 9.78, -2.55, nb_tex, nb, "nb_back_solar")
    meshes.append(
        box_mesh(2.05, 9.78, -2.10, 2.75, 10.30, -1.78, texture=nb_tex, uv=nb["ac_white"], face_uvs={"pz": nb["ac_front"]}, id_name="nb_back_ac")
    )

    # Rear Row of Vietnamese Townhouses further North (`Z = -19.5 .. -8.5`)
    for hid, hx0, hx1, hy_top, w_key, roof_key in (
        ("rear_1", -13.5, -6.0, 10.6, "nb_wall_cream", "corrugated_blue"),
        ("rear_2", -5.5, 2.0, 10.1, "nb_wall_slate", "red_tile_roof"),
        ("rear_3", 2.4, 10.2, 10.4, "nb_wall_sage", "corrugated_galv"),
        ("rear_4", 10.6, 18.5, 10.8, "nb_wall_cream", "red_tile_roof"),
    ):
        meshes.append(
            box_mesh(hx0, -0.10, -19.5, hx1, hy_top, -8.5, texture=nb_tex, uv=nb[w_key], face_uvs={"py": nb[roof_key], "ny": None}, id_name=f"{hid}_body")
        )

    # ---- F. Lush Real-Leaf Biên Hòa Tropical Tree Canopies framing East, North, South & West Horizons! ----
    horizon_trees = [
        ("trees_east_near", [[11.6, 17.6, -2.0], [11.6, 17.6, 16.5], [11.6, 9.2, 16.5], [11.6, 9.2, -2.0]]),
        ("trees_east_far", [[22.5, 19.2, -16.0], [22.5, 19.2, 26.0], [22.5, 9.0, 26.0], [22.5, 9.0, -16.0]]),
        ("trees_west_far", [[-18.5, 18.8, 26.0], [-18.5, 18.8, -16.0], [-18.5, 9.0, -16.0], [-18.5, 9.0, 26.0]]),
        ("trees_north_far", [[20.0, 18.4, -22.0], [-16.0, 18.4, -22.0], [-16.0, 9.2, -22.0], [20.0, 9.2, -22.0]]),
        ("trees_south_far", [[-18.0, 18.8, 44.5], [22.0, 18.8, 44.5], [22.0, 9.0, 44.5], [-18.0, 9.0, 44.5]]),
    ]
    for tid, t_corners in horizon_trees:
        cutouts.append(
            {
                "id": tid,
                "texture": cuts["trees_horizon_bg"],
                "corners": t_corners,
                "alphaTest": 0.42,
                "transparent": True,
                "doubleSide": True,
            }
        )


# ---------------------------------------------------------------------------
# Main Walkable Rooftop Terrace (`san-thuong-chinh`)
# ---------------------------------------------------------------------------


def build_san_thuong_room(assets: Dict[str, Any]) -> Dict[str, Any]:
    uvs = assets["uvs"]
    tex = assets["textures"]
    cuts = assets["cutouts"]

    y0 = 10.20
    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []
    colliders: List[Dict[str, Any]] = []

    # ---- 1. Walkable 40x40cm Grey Ceramic Tiled Rooftop Floor (3 exact non-overlapping quads!) ----
    meshes.append(floor_quad(0.00, 0.00, 5.00, 4.16, y0, texture=tex["roof_tile_40x40"], tile_size=[0.80, 0.80], id_name="roof_floor_back"))
    meshes.append(floor_quad(0.00, 4.16, 1.13, 7.16, y0, texture=tex["roof_tile_40x40"], tile_size=[0.80, 0.80], id_name="roof_floor_west"))
    meshes.append(floor_quad(0.00, 7.16, 5.00, 15.60, y0, texture=tex["roof_tile_40x40"], tile_size=[0.80, 0.80], id_name="roof_floor_front"))

    # Stainless-steel rooftop floor drain grates (`phễu thu sàn inox`) at NW back & SE front corners!
    meshes.append(box_mesh(0.14, 10.200, 0.18, 0.30, 10.207, 0.34, uv=uvs["drain_grate_inox"], hidden_faces=["ny"], id_name="roof_drain_nw"))
    meshes.append(box_mesh(4.68, 10.200, 15.24, 4.84, 10.207, 15.40, uv=uvs["drain_grate_inox"], hidden_faces=["ny"], id_name="roof_drain_se"))

    # Granite doorway threshold strictly in reveal X=1.13..1.25, Z=4.35..5.50 (0 overlap w/ Floor 3 top step!)
    meshes.append(
        box_mesh(
            1.13, 10.14, 4.35, 1.25, 10.203, 5.50,
            texture=tex["granite_step"], tile_size=[0.60, 0.60],
            hidden_faces=["ny", "px"], id_name="door_granite_threshold",
        )
    )

    # ---- 2. Stairwell Penthouse Box (`tum cầu thang`, strictly matching #139/#142 + ZERO top sliver gap!) ----
    x_eave_w, x_eave_e = 0.88, 5.30
    z_eave_n, z_eave_s = 3.92, 7.40
    y_bot_w, y_bot_e = 12.145, 12.315
    y_top_w, y_top_e = 12.185, 12.355

    def roof_bot_y(x: float) -> float:
        return y_bot_w + ((x - x_eave_w) / (x_eave_e - x_eave_w)) * (y_bot_e - y_bot_w)

    def roof_top_y(x: float) -> float:
        return y_top_w + ((x - x_eave_w) / (x_eave_e - x_eave_w)) * (y_top_e - y_top_w)

    y_wall_base_top = 12.14
    # Tuck wall/gable tops 14mm INSIDE the 40mm sloped roof slab (`y_bot + 0.014`, still 26mm below `y_top`) -> 0 sliver gap!
    y_wall_w_tuck = roof_bot_y(1.13) + 0.014
    y_wall_e_tuck = roof_bot_y(5.14) + 0.014

    meshes.append(
        box_mesh(1.13, y0, 4.16, 5.14, y_wall_base_top, 4.28, texture=tex["penthouse_stucco"], tile_size=[1.60, 1.94], hidden_faces=["ny", "py"], id_name="pent_wall_north")
    )
    meshes.append(
        box_mesh(1.13, y0, 7.04, 5.14, y_wall_base_top, 7.16, texture=tex["penthouse_stucco"], tile_size=[1.60, 1.94], hidden_faces=["ny", "py"], id_name="pent_wall_south")
    )
    meshes.append(
        quad_mesh([[5.14, y_wall_e_tuck, 4.16], [1.13, y_wall_w_tuck, 4.16], [1.13, y_wall_base_top, 4.16], [5.14, y_wall_base_top, 4.16]], uv=uvs["stucco_white_plain"], id_name="pent_gable_north_out")
    )
    meshes.append(
        quad_mesh([[1.13, y_wall_w_tuck, 4.28], [5.14, y_wall_e_tuck, 4.28], [5.14, y_wall_base_top, 4.28], [1.13, y_wall_base_top, 4.28]], uv=uvs["stucco_white_plain"], id_name="pent_gable_north_in")
    )
    meshes.append(
        quad_mesh([[1.13, y_wall_w_tuck, 7.16], [5.14, y_wall_e_tuck, 7.16], [5.14, y_wall_base_top, 7.16], [1.13, y_wall_base_top, 7.16]], uv=uvs["stucco_white_plain"], id_name="pent_gable_south_out")
    )
    meshes.append(
        quad_mesh([[5.14, y_wall_e_tuck, 7.04], [1.13, y_wall_w_tuck, 7.04], [1.13, y_wall_base_top, 7.04], [5.14, y_wall_base_top, 7.04]], uv=uvs["stucco_white_plain"], id_name="pent_gable_south_in")
    )
    meshes.append(
        box_mesh(5.02, y0, 4.28, 5.14, y_wall_e_tuck, 7.04, texture=tex["penthouse_stucco"], tile_size=[1.60, 2.11], hidden_faces=["ny", "py", "nz", "pz"], id_name="pent_wall_east")
    )
    meshes.append(
        box_mesh(1.13, y0, 4.28, 1.23, y_wall_w_tuck, 4.35, texture=tex["penthouse_stucco"], tile_size=[1.60, 1.96], hidden_faces=["ny", "py", "nz"], id_name="pent_wall_west_n_return")
    )
    meshes.append(
        box_mesh(1.13, y0, 5.50, 1.23, y_wall_w_tuck, 7.04, texture=tex["penthouse_stucco"], tile_size=[1.60, 1.96], hidden_faces=["ny", "py", "pz"], id_name="pent_wall_west_south")
    )
    meshes.append(
        box_mesh(1.13, 12.00, 4.35, 1.23, y_wall_w_tuck, 5.50, uv=uvs["stucco_white_plain"], hidden_faces=["py", "nz", "pz"], id_name="pent_door_lintel")
    )

    # Outdoor waterproof LED bulkhead wall lamp + grey PVC conduit on South penthouse exterior wall (Z=7.16)!
    meshes.append(box_mesh(2.05, 11.45, 7.16, 2.28, 11.58, 7.23, uv=uvs["roof_edge_alu"], hidden_faces=["nz"], id_name="pent_bulkhead_base"))
    meshes.append(box_mesh(2.07, 11.47, 7.23, 2.26, 11.56, 7.27, uv=uvs["led_bulkhead"], hidden_faces=["nz"], unshaded=True, id_name="pent_bulkhead_led"))
    meshes.append(cyl_mesh(2.165, 11.84, 7.18, 0.011, 0.011, 0.56, uv=uvs["pvc_grey"], segs=8, id_name="pent_bulkhead_conduit"))

    # Crisp 3D brushed stainless-steel doorway frame casing
    meshes.append(box_mesh(1.122, 10.203, 4.35, 1.235, 11.97, 4.382, uv=uvs["inox_frame_rail"], hidden_faces=["ny", "py", "nz"], id_name="door_frame_jamb_n"))
    meshes.append(box_mesh(1.122, 10.203, 5.468, 1.235, 11.97, 5.50, uv=uvs["inox_frame_rail"], hidden_faces=["ny", "py", "pz"], id_name="door_frame_jamb_s"))
    meshes.append(box_mesh(1.122, 11.97, 4.35, 1.235, 12.00, 5.50, uv=uvs["inox_frame_rail"], hidden_faces=["py"], id_name="door_frame_head"))

    # ---- 3. Sloped Dark Glossy Smoked-Bronze Polycarbonate Roof (`Y >= 12.145`, >= 45mm above tang3 Y=12.10!) ----
    meshes.append(quad_mesh([[x_eave_w, y_top_w, z_eave_n], [x_eave_e, y_top_e, z_eave_n], [x_eave_e, y_top_e, z_eave_s], [x_eave_w, y_top_w, z_eave_s]], texture=tex["polycarb_roof_top"], tile_size=[2.20, 1.75], id_name="pent_roof_polycarb_top"))
    meshes.append(quad_mesh([[x_eave_w, y_bot_w, z_eave_s], [x_eave_e, y_bot_e, z_eave_s], [x_eave_e, y_bot_e, z_eave_n], [x_eave_w, y_bot_w, z_eave_n]], texture=tex["polycarb_skylight_cyan"], tile_size=[1.60, 1.40], unshaded=True, id_name="pent_roof_skylight_bot"))
    meshes.append(quad_mesh([[x_eave_w, y_top_w, z_eave_n], [x_eave_w, y_top_w, z_eave_s], [x_eave_w, y_bot_w, z_eave_s], [x_eave_w, y_bot_w, z_eave_n]], uv=uvs["roof_edge_alu"], id_name="pent_roof_edge_w"))
    meshes.append(quad_mesh([[x_eave_e, y_top_e, z_eave_s], [x_eave_e, y_top_e, z_eave_n], [x_eave_e, y_bot_e, z_eave_n], [x_eave_e, y_bot_e, z_eave_s]], uv=uvs["roof_edge_alu"], id_name="pent_roof_edge_e"))
    meshes.append(quad_mesh([[x_eave_e, y_top_e, z_eave_n], [x_eave_w, y_top_w, z_eave_n], [x_eave_w, y_bot_w, z_eave_n], [x_eave_e, y_bot_e, z_eave_n]], uv=uvs["roof_edge_alu"], id_name="pent_roof_edge_n"))
    meshes.append(quad_mesh([[x_eave_w, y_top_w, z_eave_s], [x_eave_e, y_top_e, z_eave_s], [x_eave_e, y_bot_e, z_eave_s], [x_eave_w, y_bot_w, z_eave_s]], uv=uvs["roof_edge_alu"], id_name="pent_roof_edge_s"))

    slope_ang = math.atan2(y_top_e - y_top_w, x_eave_e - x_eave_w)
    roof_len = math.hypot(x_eave_e - x_eave_w, y_top_e - y_top_w)
    for si, sz in enumerate((5.08, 6.24)):
        meshes.append(
            {
                "kind": "box",
                "id": f"pent_roof_joiner_{si}",
                "position": [r3((x_eave_w + x_eave_e) * 0.5), r3((y_top_w + y_top_e) * 0.5 + 0.008), r3(sz)],
                "size": [r3(roof_len - 0.04), 0.014, 0.036],
                "rotation": [0.0, 0.0, r3(slope_ang)],
                "hiddenFaces": ["ny"],
                "uv": uvs["inox_frame_rail"],
            }
        )

    # ---- 4. Perimeter Rooftop Concrete Parapet Walls ----
    meshes.append(box_mesh(-0.15, 10.00, -0.15, 5.15, 10.78, 0.00, texture=tex["parapet_concrete"], tile_size=[1.60, 0.80], hidden_faces=["py", "ny"], id_name="parapet_north_body"))
    meshes.append(box_mesh(-0.16, 10.78, -0.16, 5.16, 10.85, 0.02, uv=uvs["parapet_cap_green"], hidden_faces=["ny"], id_name="parapet_north_cap_green"))
    meshes.append(box_mesh(-0.15, 10.00, 0.00, 0.00, 10.95, 15.60, texture=tex["parapet_concrete"], tile_size=[1.60, 0.95], hidden_faces=["py", "ny", "nz", "pz"], id_name="parapet_west_body"))
    meshes.append(box_mesh(-0.16, 10.95, 0.02, 0.01, 11.01, 15.58, uv=uvs["parapet_cap_grey"], hidden_faces=["ny", "nz", "pz"], id_name="parapet_west_cap"))
    meshes.append(box_mesh(5.00, 10.00, 0.00, 5.15, 10.95, 4.16, texture=tex["parapet_concrete"], tile_size=[1.60, 0.95], hidden_faces=["py", "ny", "nz", "pz"], id_name="parapet_east_back_body"))
    meshes.append(box_mesh(4.99, 10.95, 0.02, 5.16, 11.01, 4.15, uv=uvs["parapet_cap_grey"], hidden_faces=["ny"], id_name="parapet_east_back_cap"))
    meshes.append(box_mesh(5.00, 10.00, 7.16, 5.15, 10.95, 15.60, texture=tex["parapet_concrete"], tile_size=[1.60, 0.95], hidden_faces=["py", "ny", "nz", "pz"], id_name="parapet_east_front_body"))
    meshes.append(box_mesh(4.99, 10.95, 7.17, 5.16, 11.01, 15.58, uv=uvs["parapet_cap_grey"], hidden_faces=["ny", "pz"], id_name="parapet_east_front_cap"))
    meshes.append(box_mesh(-0.15, 10.00, 15.60, 5.15, 10.95, 15.75, texture=tex["parapet_concrete"], tile_size=[1.60, 0.95], hidden_faces=["py", "ny"], id_name="parapet_south_body"))
    meshes.append(box_mesh(-0.16, 10.95, 15.58, 5.16, 11.01, 15.76, uv=uvs["parapet_cap_grey"], hidden_faces=["ny"], id_name="parapet_south_cap"))

    # ---- 5. Back Parapet Horizontal Grey & Blue PVC Pipes (Photo 4) ----
    meshes.append(cyl_mesh(2.55, 10.42, 0.065, 0.026, 0.026, 4.46, uv=uvs["pvc_grey"], rotation=[0.0, 0.0, math.pi * 0.5], segs=10, id_name="pipe_grey_upper"))
    meshes.append(cyl_mesh(2.55, 10.33, 0.065, 0.024, 0.024, 4.46, uv=uvs["pvc_grey"], rotation=[0.0, 0.0, math.pi * 0.5], segs=10, id_name="pipe_grey_lower"))
    meshes.append(cyl_mesh(2.49, 10.245, 0.052, 0.017, 0.017, 4.70, uv=uvs["pvc_blue"], rotation=[0.0, 0.0, math.pi * 0.5], segs=10, id_name="pipe_blue_water"))
    meshes.append(cyl_mesh(4.80, 10.56, 0.075, 0.028, 0.028, 0.50, uv=uvs["pvc_grey"], segs=10, id_name="pipe_grey_riser_e"))
    meshes.append(cyl_mesh(4.86, 10.52, 0.055, 0.018, 0.018, 0.58, uv=uvs["pvc_blue"], segs=10, id_name="pipe_blue_riser_e"))

    # ---- 6. Two Terracotta Plant Pots on Stacked Bricks along West Back Parapet (Photo 4) ----
    pot_specs = [
        ("pot_1", 0.56, 2.02, 0.16, 0.255, 0.26, 0.80, 0.88),
        ("pot_2", 0.60, 1.24, 0.15, 0.235, 0.24, 0.74, 0.80),
    ]
    for pid, px, pz, r_bot, r_top, pot_h, bush_w, bush_h in pot_specs:
        brick_h = 0.075
        meshes.append(box_mesh(px - 0.14, y0, pz - 0.11, px - 0.02, y0 + brick_h, pz + 0.11, uv=uvs["clay_brick"], hidden_faces=["ny"], id_name=f"{pid}_brickL"))
        meshes.append(box_mesh(px + 0.02, y0, pz - 0.11, px + 0.14, y0 + brick_h, pz + 0.11, uv=uvs["clay_brick"], hidden_faces=["ny"], id_name=f"{pid}_brickR"))
        y_pot_bot = y0 + brick_h
        y_pot_top = y_pot_bot + pot_h
        meshes.append(cyl_mesh(px, y_pot_bot + pot_h * 0.5, pz, r_top, r_bot, pot_h, uv=uvs["terracotta_pot"], segs=14, id_name=f"{pid}_body"))
        meshes.append(cyl_mesh(px, y_pot_top - 0.015, pz, r_top + 0.022, r_top + 0.018, 0.036, uv=uvs["terracotta_pot"], segs=14, id_name=f"{pid}_rim"))
        meshes.append(cyl_mesh(px, y_pot_top - 0.010, pz, r_top - 0.015, r_top - 0.015, 0.012, uv=uvs["potting_soil"], segs=12, id_name=f"{pid}_soil"))
        for ai, ang_deg in enumerate((15, 75, 135)):
            cutouts.append(
                {
                    "id": f"{pid}_bush_{ai}",
                    "texture": cuts["pot_bush_foliage"],
                    "position": [r3(px), r3(y_pot_top - 0.02), r3(pz)],
                    "width": r3(bush_w),
                    "height": r3(bush_h),
                    "rotationY": r3(math.radians(ang_deg)),
                    "alphaTest": 0.42,
                    "transparent": True,
                    "doubleSide": True,
                }
            )

    # ---- 7. 3D Galvanized Steel Pergola Trellis Frame (`giàn khung sắt`, Z=0.05..2.20, Photo 4) ----
    ps = 0.044
    y_perg_top = 12.60
    for ptag, ppx, ppz, py_start in (("nw", 0.04, 0.05, y0), ("ne", 4.80, 0.05, y0), ("sw", 0.04, 2.16, y0), ("se", 4.80, 2.16, y0), ("mn1", 1.64, 0.05, 10.85), ("mn2", 3.22, 0.05, 10.85)):
        meshes.append(box_mesh(ppx, py_start, ppz, ppx + ps, y_perg_top, ppz + ps, uv=uvs["pergola_steel"], hidden_faces=["ny", "py"], id_name=f"perg_post_{ptag}"))
    for btag, bpz in (("n", 0.05), ("s", 2.16)):
        meshes.append(box_mesh(0.04, y_perg_top, bpz, 4.80 + ps, y_perg_top + ps, bpz + ps, uv=uvs["pergola_steel"], id_name=f"perg_beam_{btag}"))
    for ri, rx in enumerate((0.04, 1.23, 2.42, 3.61, 4.80)):
        meshes.append(box_mesh(rx, y_perg_top, 0.05 + ps, rx + ps, y_perg_top + ps, 2.16, uv=uvs["pergola_steel"], hidden_faces=["nz", "pz"], id_name=f"perg_rafter_{ri}"))
    for dtag, dx_c, dir_s in (("w", 0.34, 1.0), ("e", 4.54, -1.0)):
        meshes.append({"kind": "box", "id": f"perg_brace_{dtag}", "position": [r3(dx_c), r3(y_perg_top - 0.30), 0.072], "size": [0.028, 0.76, 0.028], "rotation": [0.0, 0.0, r3(dir_s * math.radians(42.0))], "uv": uvs["pergola_steel"]})
    cutouts.extend(
        [
            {"id": "pergola_vine_north", "texture": cuts["pergola_vine"], "corners": [[0.10, 12.68, 0.14], [3.90, 12.68, 0.14], [3.90, 11.78, 0.14], [0.10, 11.78, 0.14]], "alphaTest": 0.4, "transparent": True, "doubleSide": True},
            {"id": "pergola_vine_south", "texture": cuts["pergola_vine"], "corners": [[0.10, 12.66, 2.12], [3.50, 12.66, 2.12], [3.50, 11.96, 2.12], [0.10, 11.96, 2.12]], "alphaTest": 0.4, "transparent": True, "doubleSide": True},
            {"id": "pergola_vine_west_side", "texture": cuts["pergola_vine"], "corners": [[0.14, 12.55, 0.12], [0.14, 12.55, 2.12], [0.14, 11.20, 2.12], [0.14, 11.20, 0.12]], "alphaTest": 0.4, "transparent": True, "doubleSide": True},
        ]
    )

    # ---- 8. Dark Green Knitted Shade-Cloth Screen (STRICTLY Z <= 4.12 -> ZERO stairwell NE corner bleed!) ----
    meshes.append(
        quad_mesh(
            [[4.88, 13.50, 4.12], [4.88, 13.50, 0.10], [4.88, 10.22, 0.10], [4.88, 10.22, 4.12]],
            texture=tex["shade_mesh_green"],
            tile_size=[1.25, 1.25],
            double_side=True,
            transparent=True,
            opacity=0.92,
            depth_write=False,
            render_order=2,
            id_name="shade_mesh_east_screen",
        )
    )
    for si, sz in enumerate((0.10, 2.12, 4.10)):
        meshes.append(box_mesh(4.91, y0, sz - 0.018, 4.946, 13.48, sz + 0.018, uv=uvs["pergola_steel"], hidden_faces=["ny", "py"], id_name=f"shade_pole_{si}"))
    meshes.append(box_mesh(4.91, 13.48, 0.082, 4.946, 13.516, 4.118, uv=uvs["pergola_steel"], hidden_faces=["ny"], id_name="shade_top_bar"))

    # ---- 9. 3D Horizontal Sơn Hà Stainless-Steel Water Tank on Steel Stand (Photo 3 Centerpiece!) ----
    tank_cx, tank_cy, tank_cz = 4.48, 13.28, 5.16
    tank_r, tank_len = 0.41, 1.26
    leg_y0 = roof_top_y(4.06) + 0.004
    leg_y1 = 13.10
    tube = 0.032
    for lx_tag, lxx in (("w", 4.06), ("e", 4.88)):
        for lz_tag, lzz in (("n", 4.54), ("m", 5.16), ("s", 5.78)):
            y_base = roof_top_y(lxx) + 0.004
            meshes.append(box_mesh(lxx - tube * 0.5, y_base, lzz - tube * 0.5, lxx + tube * 0.5, leg_y1, lzz + tube * 0.5, uv=uvs["inox_frame_rail"], hidden_faces=["ny"], id_name=f"tank_leg_{lx_tag}_{lz_tag}"))
        for rtag, ry in (("hi", leg_y1 - 0.04), ("lo", 12.56)):
            for stag, sz0, sz1 in (("nm", 4.54 + tube * 0.5, 5.16 - tube * 0.5), ("ms", 5.16 + tube * 0.5, 5.78 - tube * 0.5)):
                meshes.append(box_mesh(lxx - tube * 0.42, ry, sz0, lxx + tube * 0.42, ry + 0.028, sz1, uv=uvs["inox_frame_rail"], hidden_faces=["nz", "pz"], id_name=f"tank_rail_{lx_tag}_{rtag}_{stag}"))
    for cz_tag, lzz in (("n", 4.54), ("m", 5.16), ("s", 5.78)):
        meshes.append(box_mesh(4.08, 12.84, lzz - 0.015, 4.86, 12.872, lzz + 0.015, uv=uvs["inox_frame_rail"], hidden_faces=["nx", "px"], id_name=f"tank_cross_{cz_tag}"))
    for li, lx in enumerate((4.06, 4.30)):
        meshes.append(box_mesh(lx - 0.014, leg_y0, 4.44, lx + 0.014, 13.68, 4.468, uv=uvs["inox_frame_rail"], hidden_faces=["ny"], id_name=f"tank_ladder_stile_{li}"))
    for ri, ry in enumerate((12.58, 12.86, 13.14, 13.42)):
        meshes.append(box_mesh(4.075, ry, 4.444, 4.285, ry + 0.022, 4.464, uv=uvs["inox_frame_rail"], hidden_faces=["nx", "px"], id_name=f"tank_ladder_rung_{ri}"))

    meshes.append(cyl_mesh(tank_cx, tank_cy, tank_cz, tank_r, tank_r, tank_len, uv=uvs["sonha_tank_body"], rotation=[math.pi * 0.5, 0.0, 0.0], segs=20, open_ended=True, id_name="sonha_tank_cylinder"))
    meshes.append(cyl_mesh(tank_cx, tank_cy, tank_cz + tank_len * 0.5 + 0.032, tank_r * 0.86, tank_r, 0.064, uv=uvs["sonha_tank_cap"], rotation=[math.pi * 0.5, 0.0, 0.0], segs=20, id_name="sonha_tank_cap_south"))
    meshes.append(cyl_mesh(tank_cx, tank_cy, tank_cz - tank_len * 0.5 - 0.032, tank_r, tank_r * 0.86, 0.064, uv=uvs["sonha_tank_cap"], rotation=[math.pi * 0.5, 0.0, 0.0], segs=20, id_name="sonha_tank_cap_north"))
    meshes.append(cyl_mesh(tank_cx, tank_cy + tank_r + 0.025, tank_cz, 0.145, 0.165, 0.055, uv=uvs["sonha_tank_cap"], segs=14, id_name="sonha_tank_lid"))
    meshes.append(cyl_mesh(tank_cx - 0.06, 13.78, tank_cz - 0.18, 0.018, 0.018, 0.72, uv=uvs["pvc_blue"], rotation=[0.0, 0.0, 0.14], segs=8, id_name="sonha_vent_pipe_blue"))

    # Grey PVC feed pipe strictly OUTSIDE penthouse North wall (`Z = 4.08 < 4.16` -> ZERO bleed into stairwell!)
    meshes.append(cyl_mesh(4.78, 11.25, 4.08, 0.024, 0.024, 2.08, uv=uvs["pvc_grey"], segs=8, id_name="sonha_feed_pipe_grey"))
    meshes.append(cyl_mesh(4.78, 12.64, 4.46, 0.022, 0.022, 0.52, uv=uvs["pvc_grey"], segs=8, id_name="sonha_feed_pipe_upper"))
    meshes.append(cyl_mesh(4.78, 12.39, 4.27, 0.022, 0.022, 0.42, uv=uvs["pvc_grey"], rotation=[math.pi * 0.5, 0.0, 0.0], segs=8, id_name="sonha_feed_pipe_horiz"))

    # ---- 10. 360° Realistic KDC Phú Gia 2 Biên Hòa Neighborhood & Sky Panorama ----
    append_360_phugia2_neighborhood(meshes, cutouts, assets)

    # ---- 11. Solid Rooftop AABB Colliders (minY=10.20 -> ZERO interference with Floor 3 below!) ----
    colliders.extend(
        [
            aabb(-0.25, -0.20, 0.04, 15.80, y0=10.20, y1=14.60, id_name="col_parapet_west"),
            aabb(4.96, -0.20, 5.25, 15.80, y0=10.20, y1=14.60, id_name="col_parapet_east"),
            aabb(-0.25, -0.25, 5.25, 0.06, y0=10.20, y1=14.60, id_name="col_parapet_north"),
            aabb(-0.25, 15.54, 5.25, 15.85, y0=10.20, y1=14.60, id_name="col_parapet_south"),
            aabb(1.12, 4.14, 5.16, 4.28, y0=10.20, y1=13.50, id_name="col_pent_north"),
            aabb(1.12, 7.04, 5.16, 7.18, y0=10.20, y1=13.50, id_name="col_pent_south"),
            aabb(4.98, 4.14, 5.18, 7.18, y0=10.20, y1=13.50, id_name="col_pent_east"),
            aabb(1.12, 5.52, 1.25, 7.18, y0=10.20, y1=13.50, id_name="col_pent_west_s"),
            aabb(0.28, 0.96, 0.90, 2.34, y0=10.20, y1=11.30, id_name="col_back_plant_pots"),
            aabb(4.82, 0.06, 5.00, 4.14, y0=10.20, y1=13.50, id_name="col_shade_cloth_east"),
        ]
    )

    spawn = {"x": 0.55, "y": 10.2, "z": 3.10, "yaw": -2.55, "pitch": -0.10, "fov": 68}
    return {
        "id": "san-thuong-chinh",
        "folderName": "san-thuong",
        "displayName": "Sân Thượng",
        "bounds": {"minX": 0.0, "maxX": 5.0, "minZ": 0.0, "maxZ": 15.6, "floorY": 10.2, "ceilingY": 14.7},
        "status": "done",
        "mainPhoto": "vietdevpro/santhuong/santhuong-nw-se.jpg",
        "sourcePhotos": [
            "vietdevpro/santhuong/flight2-skylight.jpg",
            "vietdevpro/santhuong/flight2-door.jpg",
            "vietdevpro/santhuong/santhuong-nw-se.jpg",
            "vietdevpro/santhuong/santhuong-back-north.jpg",
        ],
        "spawn": spawn,
        "atlas": assets["atlasUrl"],
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }


# ---------------------------------------------------------------------------
# Descending Staircase `cauthang-st-3-down` (Nested >=14-35mm inside tang3 Flight 2!)
# ---------------------------------------------------------------------------


def build_rooftop_stairs(assets: Dict[str, Any]) -> List[Dict[str, Any]]:
    uvs = assets["uvs"]
    tex = assets["textures"]

    risers = 10
    x_start, x_end = 1.25, 4.00
    step_dx = (x_end - x_start) / risers
    step_dy = 1.70 / risers
    x_f2_top = 1.315
    x_newel_e = 3.98
    z_rail_f2 = 5.47
    z_rail_f1 = 5.93
    rail_h = 0.810
    y_up_top = 10.20 + rail_h
    y_up_mid = 8.50 + rail_h
    dx_f2 = x_newel_e - x_f2_top
    dy_f2 = y_up_mid - y_up_top
    len_f2 = math.hypot(dx_f2, dy_f2)
    ang_f2 = math.atan2(dy_f2, dx_f2)

    down_meshes: List[Dict[str, Any]] = []

    for i in range(risers):
        ix0 = (x_start + 0.022) if i == 0 else (x_start + i * step_dx - 0.014)
        ix1 = (x_end - 0.022) if i == risers - 1 else (x_start + (i + 1) * step_dx - 0.014)
        sy_top = 10.20 - i * step_dy - 0.014
        sy_bot = 10.016 if i == 0 else (8.516 if i == risers - 1 else (sy_top - step_dy - 0.052))
        down_meshes.append(
            box_mesh(
                ix0, sy_bot, 4.324, ix1, sy_top, 5.468,
                uv=uvs["stair_granite_riser"],
                face_uvs={"py": uvs["stair_granite_tread"], "ny": None, "nx": None},
                id_name=f"st43_f2_step{i}",
            )
        )
        bx = 1.44 if i == 0 else (x_start + (i + 0.5) * step_dx)
        t_x = max(0.0, min(1.0, (bx - x_f2_top) / dx_f2))
        y_rail_at_bx = y_up_top + t_x * dy_f2
        add_3d_turned_baluster(down_meshes, bx, sy_top, z_rail_f2, y_rail_at_bx - 0.016 - sy_top, uvs["mahogany_wood"], f"st43_bal3d_{i}", scale_r=0.60)

    down_meshes.append(
        {
            "kind": "ramp",
            "id": "st43_f2_soffit",
            "minX": 1.290,
            "maxX": 3.960,
            "minZ": 4.340,
            "maxZ": 5.456,
            "yStart": 8.444,
            "yEnd": 10.106,
            "axis": "x",
            "direction": -1,
            "thickness": 0.180,
            "uv": uvs["stair_soffit"],
        }
    )
    down_meshes.append(box_mesh(4.018, 8.338, 4.324, 4.970, 8.486, 6.996, texture=tex["granite_step"], tile_size=[0.60, 0.60], id_name="st43_mid_landing"))
    down_meshes.append(
        {
            "kind": "box",
            "id": "st43_f2_handrail",
            "position": [r3((x_f2_top + x_newel_e) * 0.5), r3((y_up_top + y_up_mid) * 0.5), z_rail_f2],
            "size": [r3(len_f2 - 0.06), 0.042, 0.048],
            "rotation": [0.0, 0.0, r3(ang_f2)],
            "uv": uvs["mahogany_handrail"],
        }
    )
    add_3d_newel_post(down_meshes, x_f2_top, 10.178, z_rail_f2, uvs["mahogany_wood"], "st43_newel_top", scale_r=0.68)
    add_3d_newel_post(down_meshes, x_newel_e, 8.478, z_rail_f2, uvs["mahogany_wood"], "st43_newel_mid_f2", scale_r=0.68)
    add_3d_newel_post(down_meshes, x_newel_e, 8.478, z_rail_f1, uvs["mahogany_wood"], "st43_newel_mid_f1", scale_r=0.68)
    down_meshes.append(box_mesh(3.956, 9.292, 5.488, 4.004, 9.328, 5.912, uv=uvs["mahogany_handrail"], id_name="st43_mid_guardrail"))
    add_3d_turned_baluster(down_meshes, x_newel_e, 8.486, (z_rail_f2 + z_rail_f1) * 0.5, 9.292 - 8.486, uvs["mahogany_wood"], "st43_mid_bal_c", scale_r=0.60)

    # Airtight lower stairwell shaft walls (`Y=6.75..10.22`, >=26-60mm clear outside `tang3` interior walls, seamlessly tucked behind penthouse walls!)
    down_meshes.extend(
        [
            floor_quad(1.19, 4.27, 5.03, 7.05, 6.75, texture=tex["granite_step"], tile_size=[0.60, 0.60], id_name="st43_shaft_bottom_cap"),
            wall_mesh(1.19, 4.27, 5.03, 4.27, 6.75, 10.22, texture=tex["stair_wall_cool"], tile_size=[1.60, 2.00], facing="right", id_name="st43_shaft_wall_north"),
            wall_mesh(5.03, 4.27, 5.03, 7.05, 6.75, 10.22, texture=tex["stair_wall_cool"], tile_size=[1.60, 2.00], facing="right", id_name="st43_shaft_wall_east"),
            wall_mesh(5.03, 7.05, 1.19, 7.05, 6.75, 10.22, texture=tex["stair_wall_cool"], tile_size=[1.60, 2.00], facing="right", id_name="st43_shaft_wall_south"),
            wall_mesh(1.19, 7.05, 1.19, 5.50, 6.75, 10.22, texture=tex["stair_wall_cool"], tile_size=[1.60, 2.00], facing="right", id_name="st43_shaft_wall_west_s"),
            wall_mesh(1.19, 5.50, 1.19, 4.27, 6.75, 10.01, texture=tex["stair_wall_cool"], tile_size=[1.60, 2.00], facing="right", id_name="st43_shaft_wall_west_lower"),
        ]
    )

    return [
        {
            "id": "cauthang-st-3-down",
            "folderName": "cauthang",
            "displayName": "Cầu thang xuống Tầng 3",
            "minX": 1.25,
            "maxX": 4.0,
            "minZ": 4.3,
            "maxZ": 5.5,
            "yStart": 8.5,
            "yEnd": 10.2,
            "axis": "x",
            "direction": -1,
            "sourceFloorId": "san-thuong",
            "targetFloorId": "tang3",
            "ramps": [
                {"id": "cauthang-st-3-flight2-down", "minX": 1.25, "maxX": 4.0, "minZ": 4.3, "maxZ": 5.5, "yStart": 8.5, "yEnd": 10.2, "axis": "x", "direction": -1, "sourceFloorId": "san-thuong", "targetFloorId": "tang3"},
                {"id": "cauthang-st-3-mid-down", "minX": 4.0, "maxX": 5.0, "minZ": 4.3, "maxZ": 7.1, "yStart": 8.5, "yEnd": 8.5, "axis": "x", "direction": 1, "sourceFloorId": "san-thuong", "targetFloorId": "tang3"},
                {"id": "cauthang-st-3-flight1-down", "minX": 1.25, "maxX": 4.0, "minZ": 5.9, "maxZ": 7.1, "yStart": 6.8, "yEnd": 8.5, "axis": "x", "direction": 1, "sourceFloorId": "san-thuong", "targetFloorId": "tang3"},
            ],
            "atlas": assets["atlasUrl"],
            "meshes": down_meshes,
            "cutouts": [],
            "colliders": [
                aabb(1.24, 5.52, 3.98, 5.88, y0=6.80, y1=12.00, id_name="col_st4_void"),
                aabb(4.98, 4.30, 5.15, 7.10, y0=6.80, y1=12.10, id_name="col_st4_east"),
                aabb(1.25, 4.20, 5.05, 4.30, y0=6.80, y1=12.10, id_name="col_st4_north"),
                aabb(1.25, 7.04, 5.05, 7.16, y0=6.80, y1=12.10, id_name="col_st4_south"),
            ],
        }
    ]


def assert_zero_stairwell_intrusion(rooftop_room: Dict[str, Any]) -> None:
    """Guardrail assertion: verify NO rooftop exterior mesh ever pokes inside Floor 3's stairwell box [1.24..5.01] x [4.29..7.03] x [6.80..12.12]!"""
    allowed_ids = {"door_granite_threshold", "pent_roof_skylight_bot", "pent_roof_polycarb_top"}
    intruders: List[str] = []
    for m in rooftop_room["meshes"]:
        mid = m.get("id", "?")
        if mid in allowed_ids or mid.startswith("sky_dome") or mid.startswith("urban_ground"):
            continue
        xs: List[float] = []
        ys: List[float] = []
        zs: List[float] = []
        if m["kind"] == "quad":
            for c in m["corners"]:
                xs.append(c[0]); ys.append(c[1]); zs.append(c[2])
        elif m["kind"] == "box":
            if "bounds" in m:
                x0, y0, z0, x1, y1, z1 = m["bounds"]
                xs, ys, zs = [x0, x1], [y0, y1], [z0, z1]
            else:
                cx, cy, cz = m["position"]; sx, sy, sz = m["size"]
                xs, ys, zs = [cx - sx * 0.5, cx + sx * 0.5], [cy - sy * 0.5, cy + sy * 0.5], [cz - sz * 0.5, cz + sz * 0.5]
        elif m["kind"] == "cylinder":
            cx, cy, cz = m["position"]
            r = max(m["radiusTop"], m.get("radiusBottom", m["radiusTop"]))
            h = m["height"]
            rot = m.get("rotation") or [0.0, 0.0, 0.0]
            if abs(rot[0]) > 0.5:
                xs, ys, zs = [cx - r, cx + r], [cy - r, cy + r], [cz - h * 0.5, cz + h * 0.5]
            elif abs(rot[2]) > 0.5:
                xs, ys, zs = [cx - h * 0.5, cx + h * 0.5], [cy - r, cy + r], [cz - r, cz + r]
            else:
                xs, ys, zs = [cx - r, cx + r], [cy - h * 0.5, cy + h * 0.5], [cz - r, cz + r]
        if not xs:
            continue
        if max(xs) > 1.245 and min(xs) < 5.005 and max(zs) > 4.295 and min(zs) < 7.025 and max(ys) > 6.80 and min(ys) < 12.12:
            intruders.append(f"{mid}: X=[{min(xs):.3f}..{max(xs):.3f}], Y=[{min(ys):.3f}..{max(ys):.3f}], Z=[{min(zs):.3f}..{max(zs):.3f}]")
    if intruders:
        raise RuntimeError("Rooftop exterior meshes intrude into Floor 3 stairwell volume:\n  " + "\n  ".join(intruders))
    print("[guard] Stairwell intrusion check PASS: 0 rooftop exterior props enter [1.245..5.005] x [4.295..7.025] x [6.80..12.12]")


def build_floor4() -> Dict[str, Any]:
    assets = build_rooftop_assets()
    rooftop_room = build_san_thuong_room(assets)
    assert_zero_stairwell_intrusion(rooftop_room)
    stairs = build_rooftop_stairs(assets)
    inox_door = build_rooftop_inox_door(assets)

    floor4_spec: Dict[str, Any] = {
        "id": "san-thuong",
        "folderName": "san-thuong",
        "displayName": "Sân Thượng",
        "elevationY": 10.2,
        "ceilingHeight": 4.5,
        "slabThickness": 0.2,
        "skyColor": "#9EC8E4",
        "spawn": rooftop_room["spawn"],
        "rooms": [rooftop_room],
        "stairs": stairs,
        "colliders": [],
        "animatedDoors": [inox_door],
    }

    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)
    out_manifest = MANIFESTS_DIR / "floor-4.json"
    out_manifest.write_text(json.dumps(floor4_spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote Floor 4 manifest fragment -> {out_manifest}")
    return floor4_spec


if __name__ == "__main__":
    build_floor4()

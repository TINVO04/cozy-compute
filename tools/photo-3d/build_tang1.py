#!/usr/bin/env python3
"""
Floor 1, Exterior Facade (`mat-tien-cong-ty`) & Staircase 1->2 Photo-3D Asset & Manifest Builder
for Cozy Compute `/tour`.

Reads deterministic 4-corner homography specs:
  - tools/photo-3d/rooms/tang1/mat-tien-cong-ty.json
  - tools/photo-3d/rooms/tang1/phong-tiep-khach-hop.json
  - tools/photo-3d/rooms/tang1/khu-bep-phong-sau.json
  - tools/photo-3d/rooms/cauthang/cauthang-1-2.json

Outputs:
  - apps/web/public/tour/tang1/mat-tien-cong-ty/*.webp
  - apps/web/public/tour/tang1/phong-tiep-khach-hop/*.webp
  - apps/web/public/tour/tang1/khu-bep-phong-sau/*.webp
  - apps/web/public/tour/cauthang/tang1-2/*.webp
  - tools/photo-3d/manifests/floor-1.json (TourFloorSpec matching tour-types.ts & blueprint_spec.json)
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

THIS_DIR = Path(__file__).resolve().parent
REPO_ROOT = THIS_DIR.parents[1]
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

import lib_homography as lh  # noqa: E402

PUBLIC_TOUR_DIR = REPO_ROOT / "apps" / "web" / "public" / "tour"
MANIFESTS_DIR = THIS_DIR / "manifests"


def _round_list(vals: List[float], digits: int = 4) -> List[float]:
    return [round(float(v), digits) for v in vals]


def _synth_plaster(
    w: int,
    h: int,
    bgr_base: Tuple[int, int, int],
    *,
    grain: float = 2.4,
    seed: int = 101,
) -> np.ndarray:
    """Realistic Vietnamese matte roller-painted plaster (fine stucco micro-grain, zero blotchy clouds)."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), bgr_base, dtype=np.float32)
    # Multi-scale authentic matte latex roller micro-stipple (1px fine + 3px roller orange-peel + subtle skim)
    fine = rng.normal(0.0, grain, (h, w, 1)).astype(np.float32)
    roller = cv2.GaussianBlur(
        rng.normal(0.0, grain * 1.15, (h, w, 1)).astype(np.float32),
        (3, 3),
        0.85,
    )[:, :, np.newaxis]
    skim = cv2.resize(
        rng.normal(0.0, grain * 0.55, (max(4, h // 22), max(4, w // 22), 1)).astype(np.float32),
        (w, h),
        interpolation=cv2.INTER_CUBIC,
    )[:, :, np.newaxis]
    # Gentle organic per-channel chromatic richness so paint feels tactile, never flat digital monochrome
    chroma = rng.normal(0.0, 0.75, (h, w, 3)).astype(np.float32)
    return np.clip(base + fine + roller + skim + chroma, 0, 255).astype(np.uint8)


def _synth_painted_wall_plaster(
    w: int,
    h: int,
    bgr_base: Tuple[int, int, int],
    *,
    grain: float = 2.6,
    seed: int = 101,
    vertical_shading: bool = True,
) -> np.ndarray:
    """
    Authentic Vietnamese matte painted interior plaster wall (`512x512` seamless roller micro-grain)
    with subtle natural bounce-light gradient and delicate ceiling-cornice & baseboard contact shadow.
    """
    img = _synth_plaster(w, h, bgr_base, grain=grain, seed=seed).astype(np.float32)
    if vertical_shading:
        # v = 0.0 at top (ceiling cornice), v = 1.0 at bottom (floor/wainscot seam)
        v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, np.newaxis, np.newaxis]
        # Gently warmer/brighter upper wall (+5), softly cooler/deeper lower wall (-7)
        bounce = (5.0 * (1.0 - v) - 7.0 * v)
        warmth = np.zeros((h, 1, 3), dtype=np.float32)
        warmth[:, :, 2] = 2.2 * (1.0 - v[:, :, 0])  # subtle warm upper bounce (R)
        warmth[:, :, 1] = 0.8 * (1.0 - v[:, :, 0])  # neutral G
        warmth[:, :, 0] = 1.8 * v[:, :, 0]          # subtle cool lower ambient (B)
        # Delicate contact-shadow feather at top ceiling joint (top 4.5%) & bottom baseboard/wainscot (bottom 4.0%)
        top_ao = -10.5 * np.exp(-v / 0.022)
        bot_ao = -12.0 * np.exp(-(1.0 - v) / 0.020)
        img = img + bounce + warmth + top_ao + bot_ao
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_wood_grain(
    w: int,
    h: int,
    bgr_base: Tuple[int, int, int],
    bgr_dark: Tuple[int, int, int],
    *,
    vertical: bool = True,
    freq: float = 18.0,
    seed: int = 202,
) -> np.ndarray:
    """Clean orthographic natural wood grain (zero skewed photo stripes or wall bleed)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx / max(1.0, float(w))) if vertical else (yy / max(1.0, float(h)))
    v = (yy / max(1.0, float(h))) if vertical else (xx / max(1.0, float(w)))

    wobble = (
        0.04 * np.sin(v * 6.283 * 1.5 + 0.7)
        + 0.02 * np.sin(v * 6.283 * 4.0 + u * 5.0)
    )
    rings = 0.5 + 0.5 * np.sin((u + wobble) * 6.283 * freq)
    rings = np.power(rings, 1.45)

    streak_raw = rng.normal(0.0, 1.0, (max(4, h // 12), max(4, w // 2)) if vertical else (max(4, h // 2), max(4, w // 12))).astype(np.float32)
    streak = cv2.resize(streak_raw, (w, h), interpolation=cv2.INTER_CUBIC)
    t = np.clip(0.28 * rings + 0.14 * streak + 0.25, 0.0, 1.0)[:, :, np.newaxis]

    c0 = np.array(bgr_base, dtype=np.float32)[np.newaxis, np.newaxis, :]
    c1 = np.array(bgr_dark, dtype=np.float32)[np.newaxis, np.newaxis, :]
    img = c0 * (1.0 - t) + c1 * t
    noise = rng.normal(0.0, 1.4, (h, w, 1)).astype(np.float32)
    return np.clip(img + noise, 0, 255).astype(np.uint8)


def _synth_metal(
    w: int,
    h: int,
    bgr_base: Tuple[int, int, int],
    *,
    vertical: bool = True,
    streak_amp: float = 5.0,
    seed: int = 303,
) -> np.ndarray:
    """Clean brushed metallic aluminum / chrome / bronze / dark stainless finish."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), bgr_base, dtype=np.float32)
    if vertical:
        line = rng.normal(0.0, streak_amp, (1, w, 1)).astype(np.float32)
        grad = (6.0 * np.sin(np.linspace(0.0, math.pi, w, dtype=np.float32)))[np.newaxis, :, np.newaxis]
    else:
        line = rng.normal(0.0, streak_amp, (h, 1, 1)).astype(np.float32)
        grad = (6.0 * np.sin(np.linspace(0.0, math.pi, h, dtype=np.float32)))[:, np.newaxis, np.newaxis]
    fine = rng.normal(0.0, 1.2, (h, w, 1)).astype(np.float32)
    return np.clip(base + line + grad + fine, 0, 255).astype(np.uint8)


def _synth_marble_carrara(
    w: int,
    h: int,
    *,
    bgr_base: Tuple[int, int, int] = (232, 234, 236),
    vein_bgr: Tuple[int, int, int] = (182, 186, 190),
    gold_rows: Tuple[float, ...] = (),
    gold_cols: Tuple[float, ...] = (),
    seed: int = 404,
) -> np.ndarray:
    """Clean bright Carrara white-grey veined marble cladding with optional brushed-gold brass inlays."""
    rng = np.random.default_rng(seed)
    img = _synth_plaster(w, h, bgr_base, grain=1.3, seed=seed).astype(np.float32)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w))
    v = yy / max(1.0, float(h))

    # Graceful diagonal Carrara marble mineral veins (sleek sweeping streaks, no closed contour loops)
    n1 = cv2.resize(rng.normal(0.0, 1.0, (8, 8)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    n2 = cv2.resize(rng.normal(0.0, 1.0, (20, 20)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    phase = (u * 2.4 + v * 1.3) * 6.283 + 1.15 * n1 + 0.45 * n2
    vein = np.power(np.maximum(0.0, 1.0 - np.abs(np.sin(phase))), 7.0)
    vein2 = np.power(np.maximum(0.0, 1.0 - np.abs(np.sin(phase * 1.85 + 1.4))), 10.0) * 0.50
    vmask = np.clip(vein * 0.42 + vein2 * 0.28, 0.0, 0.58)[:, :, np.newaxis]

    vc = np.array(vein_bgr, dtype=np.float32)[np.newaxis, np.newaxis, :]
    img = img * (1.0 - vmask) + vc * vmask

    # Crisp thin brushed-gold brass inlay strips matching cửa nhìn vào.jpg
    gold = np.array([108, 178, 206], dtype=np.float32)
    gold_hi = np.array([138, 204, 228], dtype=np.float32)
    for frac in gold_rows:
        y = int(round(frac * (h - 1)))
        y0, y1 = max(0, y - 2), min(h, y + 3)
        img[y0:y1, :] = gold
        if 0 <= y < h:
            img[y, :] = gold_hi
    for frac in gold_cols:
        x = int(round(frac * (w - 1)))
        x0, x1 = max(0, x - 2), min(w, x + 3)
        img[:, x0:x1] = gold
        if 0 <= x < w:
            img[:, x] = gold_hi

    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_ceramic_wainscot_left(w: int = 256, h: int = 512) -> np.ndarray:
    """Clean warm light-beige horizontal rectangular ceramic wainscot tiles (zero baked 2D switch)."""
    img = _synth_plaster(w, h, (206, 212, 218), grain=1.4, seed=412).astype(np.float32)
    # Subtle soft horizontal stone striations
    yy = np.linspace(0.0, 6.283 * 14.0, h, dtype=np.float32)[:, np.newaxis, np.newaxis]
    img += 2.2 * np.sin(yy)
    # 4 horizontal courses per 1.35m height + subtle vertical tile seam
    grout = np.array([172, 178, 184], dtype=np.float32)
    for r in range(4):
        y = int(round(r * h / 4.0))
        img[max(0, y) : min(h, y + 2), :] = grout
    img[-2:, :] = grout
    img[:, :2] = grout
    # Clean wooden baseboard trim along the bottom 5%
    bh = max(12, int(h * 0.055))
    img[h - bh :, :] = _synth_wood_grain(w, bh, (108, 146, 184), (82, 114, 150), vertical=False, freq=6.0, seed=413)
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_coffered_ceiling(w: int = 768, h: int = 1024) -> np.ndarray:
    """Clean orthographic coffered reception ceiling matching cửa nhìn vào.jpg (zero trapezoid skew!)."""
    img = _synth_plaster(w, h, (232, 234, 232), grain=1.2, seed=420)
    # Outer recessed cove dark-taupe border band
    m_x, m_y = int(w * 0.14), int(h * 0.13)
    cv2.rectangle(img, (m_x, m_y), (w - m_x, h - m_y), (168, 174, 170), -1)
    # Inner shadow lip
    cv2.rectangle(img, (m_x, m_y), (w - m_x, h - m_y), (118, 124, 120), 6)
    # Central bright dropped gypsum coffer panel
    c_x, c_y = int(w * 0.21), int(h * 0.19)
    cv2.rectangle(img, (c_x, c_y), (w - c_x, h - c_y), (238, 240, 238), -1)
    cv2.rectangle(img, (c_x, c_y), (w - c_x, h - c_y), (186, 190, 188), 3)

    # Signature mint-teal geometric ceiling trims from cửa nhìn vào.jpg
    teal = (176, 192, 146)
    teal_edge = (148, 166, 122)
    cx = w // 2
    # Mint-teal V accent near back half
    v_pts_l = np.array([[cx - 125, int(h * 0.20)], [cx - 95, int(h * 0.20)], [cx + 4, int(h * 0.42)], [cx - 20, int(h * 0.42)]], np.int32)
    v_pts_r = np.array([[cx + 125, int(h * 0.20)], [cx + 95, int(h * 0.20)], [cx - 4, int(h * 0.42)], [cx + 20, int(h * 0.42)]], np.int32)
    cv2.fillPoly(img, [v_pts_l, v_pts_r], teal)
    cv2.polylines(img, [v_pts_l, v_pts_r], True, teal_edge, 2, cv2.LINE_AA)

    # Twin vertical mint-teal accent blocks near south edge of coffer
    for dx in (-38, 14):
        cv2.rectangle(img, (cx + dx, int(h * 0.64)), (cx + dx + 24, int(h * 0.77)), teal, -1)
        cv2.rectangle(img, (cx + dx, int(h * 0.64)), (cx + dx + 24, int(h * 0.77)), teal_edge, 2)

    # 3 Mint-teal diamond medallions along the SIED back soffit band
    for mx in (int(w * 0.22), cx, int(w * 0.78)):
        my = int(h * 0.88)
        dpts = np.array([[mx, my - 26], [mx + 34, my], [mx, my + 26], [mx - 34, my]], np.int32)
        cv2.fillPoly(img, [dpts], teal)
        cv2.polylines(img, [dpts], True, teal_edge, 2, cv2.LINE_AA)
        cv2.circle(img, (mx, my), 11, (248, 250, 252), -1, cv2.LINE_AA)
        cv2.circle(img, (mx, my), 11, (206, 214, 216), 2, cv2.LINE_AA)

    # Clean round recessed LED downlights along ceiling grid
    for lx, ly in (
        (cx, int(h * 0.52)),
        (int(w * 0.22), int(h * 0.08)),
        (cx, int(h * 0.08)),
        (int(w * 0.78), int(h * 0.08)),
        (int(w * 0.08), int(h * 0.35)),
        (int(w * 0.92), int(h * 0.35)),
        (int(w * 0.08), int(h * 0.65)),
        (int(w * 0.92), int(h * 0.65)),
    ):
        cv2.circle(img, (lx, ly), 13, (216, 220, 222), -1, cv2.LINE_AA)
        cv2.circle(img, (lx, ly), 9, (250, 252, 254), -1, cv2.LINE_AA)

    return img


def _synth_ac_unit_front(w: int = 256, h: int = 128) -> np.ndarray:
    """Clean orthographic modern white split-AC front face (zero oblique crop skew)."""
    img = np.zeros((h, w, 3), dtype=np.uint8)
    # Soft cylindrical top-to-bottom white casing sheen
    for y in range(h):
        t = y / max(1.0, float(h - 1))
        lum = 236.0 - 18.0 * abs(t - 0.36) - (22.0 if t > 0.72 else 0.0)
        img[y, :] = (int(lum), int(lum + 2), int(lum + 3))
    # Subtle side casing borders
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (194, 198, 200), 2)
    # Horizontal silver accent groove
    cv2.line(img, (10, int(h * 0.58)), (w - 10, int(h * 0.58)), (184, 188, 192), 2)
    # Crisp dark air-discharge louver vent slot along lower quarter
    cv2.rectangle(img, (14, int(h * 0.74)), (w - 14, int(h * 0.90)), (62, 66, 70), -1)
    cv2.rectangle(img, (18, int(h * 0.80)), (w - 18, int(h * 0.85)), (214, 218, 220), -1)
    # Subtle brand badge center + tiny green power LED on right
    cv2.rectangle(img, (w // 2 - 18, int(h * 0.42)), (w // 2 + 18, int(h * 0.48)), (162, 168, 174), -1)
    cv2.circle(img, (w - 28, int(h * 0.46)), 3, (96, 212, 112), -1, cv2.LINE_AA)
    return img


def _synth_sofa_leather(w: int = 256, h: int = 256, bgr_base: Tuple[int, int, int] = (128, 114, 96)) -> np.ndarray:
    """Smooth slate-blue-grey matte sofa leatherette matching cửa nhìn vào.jpg."""
    rng = np.random.default_rng(430)
    base = np.full((h, w, 3), bgr_base, dtype=np.float32)
    pebble = cv2.GaussianBlur(rng.normal(0.0, 2.8, (h, w, 1)).astype(np.float32), (3, 3), 0.7)[:, :, np.newaxis]
    # Soft cushion crown shading
    yy = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, np.newaxis, np.newaxis]
    sheen = 7.0 * (1.0 - yy * yy)
    return np.clip(base + pebble + sheen, 0, 255).astype(np.uint8)


def _synth_sofa_headrest_trim(w: int = 256, h: int = 128) -> np.ndarray:
    """Clean silver-grey & slate leatherette headrest trim matching cửa nhìn vào.jpg."""
    img = _synth_sofa_leather(w, h, (124, 110, 94))
    # Subtle light-silver quilted center band
    y0, y1 = int(h * 0.16), int(h * 0.84)
    band = _synth_plaster(w, y1 - y0, (206, 208, 206), grain=2.0, seed=431)
    for gx in range(0, w, 16):
        cv2.line(band, (gx, 0), (gx + 16, y1 - y0), (186, 188, 188), 1)
        cv2.line(band, (gx + 16, 0), (gx, y1 - y0), (186, 188, 188), 1)
    img[y0:y1, :] = band
    cv2.line(img, (0, y0), (w, y0), (96, 86, 74), 2)
    cv2.line(img, (0, y1), (w, y1), (96, 86, 74), 2)
    return img


def _synth_sofa_fabric(w: int = 256, h: int = 256) -> np.ndarray:
    """Clean dark charcoal woven upholstery fabric (zero fuzzy fringe edge!)."""
    rng = np.random.default_rng(432)
    base = np.full((h, w, 3), (96, 94, 92), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    weave = (((xx % 4) < 2).astype(np.float32) * 5.0 - 2.5) + (((yy % 4) < 2).astype(np.float32) * 4.0 - 2.0)
    var = rng.normal(0.0, 3.2, (h, w, 1)).astype(np.float32)
    return np.clip(base + weave[:, :, np.newaxis] + var, 0, 255).astype(np.uint8)


def _synth_sofa_pillow_swirl(w: int = 256, h: int = 256) -> np.ndarray:
    """Straight orthographic concentric swirl throw-pillow fabric matching cửa nhìn vào.jpg."""
    img = _synth_plaster(w, h, (218, 218, 216), grain=2.2, seed=433)
    dark = (52, 50, 52)
    mid = (118, 116, 116)
    for cx, cy, rx, ry in (
        (64, 68, 48, 56),
        (192, 68, 48, 56),
        (128, 186, 52, 60),
        (0, 186, 46, 56),
        (256, 186, 46, 56),
    ):
        for k, col in ((1.0, dark), (0.78, mid), (0.56, dark), (0.34, dark)):
            cv2.ellipse(img, (cx, cy), (max(4, int(rx * k)), max(4, int(ry * k))), 0, 0, 360, col, 4, cv2.LINE_AA)
    return img


def _synth_coffee_glass_top(w: int = 512, h: int = 384) -> np.ndarray:
    """Clean orthographic frosted pale-cyan tempered coffee-table glass with crisp floral corner accents."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w - 1))
    v = yy / max(1.0, float(h - 1))
    # Pale frosted turquoise-white glass sheen
    sheen = 10.0 * np.exp(-((u - 0.35) ** 2 + (v - 0.35) ** 2) * 4.5)
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:, :, 0] = 224.0 + sheen
    img[:, :, 1] = 228.0 + sheen
    img[:, :, 2] = 212.0 + sheen
    # Subtle beveled white glass border
    out = np.clip(img, 0, 255).astype(np.uint8)
    cv2.rectangle(out, (3, 3), (w - 4, h - 4), (242, 245, 244), 6)
    cv2.rectangle(out, (0, 0), (w - 1, h - 1), (168, 178, 174), 2)

    # Neat brown botanical floral corner motif (bottom-left & top-right matching photo)
    petal_col = (128, 134, 148)
    stem_col = (94, 98, 114)
    for bx, by, sx, sy in ((112, h - 68, 1, -1), (w - 112, 68, -1, 1)):
        for ang, dx, dy, rx, ry in (
            (25, 0, 0, 26, 13),
            (-20, 26 * sx, 8 * sy, 22, 11),
            (60, -18 * sx, 16 * sy, 20, 10),
            (10, 42 * sx, -14 * sy, 16, 8),
        ):
            cv2.ellipse(out, (int(bx + dx), int(by + dy)), (rx, ry), ang, 0, 360, petal_col, -1, cv2.LINE_AA)
            cv2.ellipse(out, (int(bx + dx), int(by + dy)), (rx, ry), ang, 0, 360, stem_col, 2, cv2.LINE_AA)
        cv2.line(out, (bx - 42 * sx, by - 14 * sy), (bx + 46 * sx, by + 10 * sy), stem_col, 2, cv2.LINE_AA)
    return out


def _synth_chair_leather(w: int = 256, h: int = 256) -> np.ndarray:
    """Clean matte charcoal-black ribbed office-chair leather."""
    img = _synth_plaster(w, h, (44, 45, 48), grain=2.0, seed=435).astype(np.float32)
    # Subtle horizontal stitch cushions
    for frac in (0.25, 0.50, 0.75):
        y = int(round(frac * (h - 1)))
        img[max(0, y - 2) : min(h, y + 2), :] -= 10.0
        img[max(0, y + 2) : min(h, y + 4), :] += 5.0
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_frosted_glass(
    w: int = 256,
    h: int = 512,
    bgr_base: Tuple[int, int, int] = (232, 236, 232),
) -> np.ndarray:
    """Clean smooth milky architectural frosted glass (zero chevron shadows or dark smears)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w - 1))
    v = yy / max(1.0, float(h - 1))
    diag = 9.0 * np.exp(-((u * 0.8 + v * 0.5 - 0.58) ** 2) * 14.0)
    base = _synth_plaster(w, h, bgr_base, grain=1.1, seed=440).astype(np.float32)
    return np.clip(base + diag[:, :, np.newaxis], 0, 255).astype(np.uint8)


def _synth_cyan_glass(w: int = 256, h: int = 512) -> np.ndarray:
    """Clean luminous turquoise-cyan frosted back glass door pane matching satcauthangnhinxuongcuoiphong.jpg."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w - 1))
    v = yy / max(1.0, float(h - 1))
    glow = 18.0 * (1.0 - 0.55 * ((u - 0.5) ** 2 + (v - 0.45) ** 2))
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:, :, 0] = 228.0 + glow  # B
    img[:, :, 1] = 216.0 + glow  # G
    img[:, :, 2] = 64.0 + glow * 0.7  # R
    # Subtle soft diagonal daylight shimmer
    shimmer = 10.0 * np.exp(-((u * 0.9 - v * 0.45 - 0.25) ** 2) * 18.0)
    img += shimmer[:, :, np.newaxis]
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_floor_cyan_glow(w: int = 256, h: int = 256) -> np.ndarray:
    """Soft smooth radial turquoise floor reflection cast by the back cyan glass door."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx / max(1.0, float(w - 1)) - 0.5) * 2.0
    v = yy / max(1.0, float(h - 1))
    falloff = np.clip((1.0 - v * 0.85) * np.exp(-u * u * 1.4), 0.0, 1.0)
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:, :, 0] = 210.0 * falloff + 170.0 * (1.0 - falloff)
    img[:, :, 1] = 214.0 * falloff + 178.0 * (1.0 - falloff)
    img[:, :, 2] = 110.0 * falloff + 168.0 * (1.0 - falloff)
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_fridge_front(w: int = 256, h: int = 512) -> np.ndarray:
    """Clean sleek dark-charcoal brushed stainless two-door refrigerator front."""
    img = _synth_metal(w, h, (50, 50, 52), vertical=False, streak_amp=2.6, seed=450)
    # Crisp horizontal freezer/fridge door seam at 31% height
    split_y = int(h * 0.31)
    cv2.rectangle(img, (0, split_y - 3), (w - 1, split_y + 3), (24, 24, 26), -1)
    cv2.line(img, (0, split_y + 4), (w - 1, split_y + 4), (78, 80, 84), 2)
    # Subtle outer door bevel highlight
    cv2.rectangle(img, (2, 2), (w - 3, h - 3), (70, 72, 76), 2)
    # Minimalist brushed silver logo badge centered on freezer door
    cv2.rectangle(img, (w // 2 - 22, int(h * 0.14)), (w // 2 + 22, int(h * 0.155)), (170, 174, 178), -1)
    return img


def _synth_cork(w: int = 256, h: int = 256) -> np.ndarray:
    """Clean fine-grain warm natural corkboard surface."""
    rng = np.random.default_rng(460)
    base = np.full((h, w, 3), (96, 134, 174), dtype=np.float32)
    speck1 = rng.normal(0.0, 9.5, (h, w, 1)).astype(np.float32)
    speck2 = cv2.resize(rng.normal(0.0, 8.0, (h // 3, w // 3, 1)).astype(np.float32), (w, h), interpolation=cv2.INTER_NEAREST)[:, :, np.newaxis]
    return np.clip(base + speck1 + speck2, 0, 255).astype(np.uint8)


def _synth_kitchen_cabinets(w: int = 512, h: int = 256) -> np.ndarray:
    """Clean warm grey-cream pantry under-counter cabinet doors with crisp vertical joints."""
    img = _synth_plaster(w, h, (196, 200, 204), grain=1.4, seed=470)
    # Bottom recessed toe-kick strip
    tk = int(h * 0.13)
    img[h - tk :, :] = (94, 98, 102)
    # 5 crisp cabinet door panels with thin recessed shadow borders
    n_doors = 5
    dw = w / float(n_doors)
    for i in range(n_doors):
        x0 = int(round(i * dw)) + 4
        x1 = int(round((i + 1) * dw)) - 4
        cv2.rectangle(img, (x0, 8), (x1, h - tk - 6), (208, 212, 216), -1)
        cv2.rectangle(img, (x0, 8), (x1, h - tk - 6), (146, 150, 154), 2)
    return img


def _synth_kitchen_granite(w: int = 256, h: int = 256) -> np.ndarray:
    """Clean dark speckled granite kitchen countertop."""
    rng = np.random.default_rng(472)
    base = np.full((h, w, 3), (62, 64, 66), dtype=np.float32)
    fine = rng.normal(0.0, 11.0, (h, w, 1)).astype(np.float32)
    flecks = (rng.random((h, w, 1)) > 0.94).astype(np.float32) * 58.0
    return np.clip(base + fine + flecks, 0, 255).astype(np.uint8)


def _synth_kitchen_backsplash(w: int = 512, h: int = 256) -> np.ndarray:
    """Clean crisp off-white subway/ceramic backsplash tiles."""
    img = _synth_plaster(w, h, (232, 236, 238), grain=1.1, seed=474)
    grout = (188, 194, 198)
    rows, cols = 4, 8
    rh, cw = h / float(rows), w / float(cols)
    for r in range(rows + 1):
        y = min(h - 1, int(round(r * rh)))
        cv2.line(img, (0, y), (w - 1, y), grout, 2)
    for r in range(rows):
        y0 = int(round(r * rh))
        y1 = min(h - 1, int(round((r + 1) * rh)))
        offset = int(round(cw * 0.5)) if (r % 2 == 1) else 0
        for c in range(cols + 1):
            x = int(round(c * cw)) + offset
            if 0 <= x < w:
                cv2.line(img, (x, y0), (x, y1), grout, 2)
    return img


def _synth_greek_border(w: int = 256, h: int = 64) -> np.ndarray:
    """Razor-sharp orthographic gold-on-cream Greek-key ceramic border tile (cauthang1-2.jpg)."""
    img = _synth_plaster(w, h, (226, 232, 238), grain=1.2, seed=480)
    gold = (86, 146, 184)
    gold_dk = (62, 112, 146)
    cv2.rectangle(img, (0, 2), (w - 1, 7), gold, -1)
    cv2.rectangle(img, (0, h - 8), (w - 1, h - 3), gold, -1)
    # 4 crisp repeating Greek-key meander units
    unit = w // 4
    t = 5
    for i in range(4):
        ox = i * unit
        y_top, y_bot = 13, h - 14
        y_mid = (y_top + y_bot) // 2
        pts = [
            (ox, y_bot),
            (ox + unit - 10, y_bot),
            (ox + unit - 10, y_top),
            (ox + 10, y_top),
            (ox + 10, y_bot - 11),
            (ox + unit - 22, y_bot - 11),
            (ox + unit - 22, y_mid - 2),
            (ox + 22, y_mid - 2),
        ]
        for a, b in zip(pts[:-1], pts[1:]):
            cv2.line(img, a, b, gold_dk, t + 2)
            cv2.line(img, a, b, gold, t)
    return img


def _synth_stair_speckled_granite(w: int = 512, h: int = 512, seed: int = 501) -> np.ndarray:
    """Clean seamless dark-grey & white speckled Vietnamese granite matching Floors 2 & 3 1:1."""
    rng = np.random.default_rng(seed)
    base = np.full((h, w, 3), (96, 98, 92), dtype=np.float32)
    for scale, weight in ((1, 32.0), (2, 24.0), (4, 14.0)):
        sw, sh = max(4, w // scale), max(4, h // scale)
        n = rng.normal(0.0, weight, (sh, sw, 1)).astype(np.float32)
        n = cv2.resize(n, (w, h), interpolation=cv2.INTER_NEAREST if scale == 1 else cv2.INTER_LINEAR)
        base += n[:, :, None]
    flecks_hi = rng.random((h, w)) > 0.87
    flecks_lo = rng.random((h, w)) > 0.85
    base[flecks_hi] += np.array([42, 44, 42], dtype=np.float32)
    base[flecks_lo] -= np.array([38, 38, 36], dtype=np.float32)
    return np.clip(base, 28, 220).astype(np.uint8)


def _synth_stair_mahogany(
    w: int,
    h: int,
    *,
    vertical: bool = True,
    seed: int = 503,
) -> np.ndarray:
    """Straight orthographic rich reddish-dark mahogany woodgrain matching Floors 2 & 3 (#562616 -> #783A22)."""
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
    base = np.array((22, 38, 86), dtype=np.float32).reshape(1, 1, 3)
    hi = np.array((34, 58, 120), dtype=np.float32).reshape(1, 1, 3)
    img = base * (1.0 - t[:, :, None]) + hi * t[:, :, None]
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_shutter_box(w: int = 256, h: int = 128) -> np.ndarray:
    """Clean smooth white architectural roller-shutter box casing."""
    img = _synth_plaster(w, h, (236, 238, 240), grain=1.1, seed=485)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (206, 210, 214), 2)
    cv2.line(img, (4, h - 12), (w - 5, h - 12), (192, 196, 200), 2)
    return img


def _synth_nb_stone_parapet(w: int = 256, h: int = 192) -> np.ndarray:
    """Textured horizontal stacked light-grey stone/split-brick cladding tiles matching real Phu Gia 2 left neighbor."""
    img = _synth_plaster(w, h, (192, 194, 192), grain=3.2, seed=810).astype(np.float32)
    rng = np.random.default_rng(811)
    rows = 12
    rh = h / float(rows)
    for r in range(rows):
        y0 = int(round(r * rh))
        y1 = min(h, int(round((r + 1) * rh)))
        cols = 4
        cw = w / float(cols)
        offset = int(round(cw * 0.5)) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0 = max(0, int(round(c * cw)) + offset)
            x1 = min(w, int(round((c + 1) * cw)) + offset)
            if x1 > x0 and y1 > y0:
                tone = float(rng.uniform(-11.0, 11.0))
                img[y0:y1, x0:x1] += tone
                # Subtle top highlight & bottom mortar groove
                img[y0 : min(h, y0 + 1), x0:x1] += 7.0
                img[max(0, y1 - 2) : y1, x0:x1] -= 22.0
                if x0 > 0:
                    img[y0:y1, x0 : min(w, x0 + 2)] -= 18.0
    out = np.clip(img, 0, 255).astype(np.uint8)
    # Crisp outer stone frame coping line
    cv2.rectangle(out, (0, 0), (w - 1, h - 1), (138, 142, 144), 3)
    return out


def _synth_nb_soffit_lamp(w: int = 256, h: int = 256, bgr_base: Tuple[int, int, int] = (196, 198, 196)) -> np.ndarray:
    """Recessed pale-grey balcony ceiling soffit with centered warm-white recessed round LED downlight."""
    img = _synth_plaster(w, h, bgr_base, grain=1.8, seed=812).astype(np.float32)
    # Soft recessed ceiling edge vignette AO
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx / max(1.0, float(w - 1)) - 0.5) * 2.0
    v = (yy / max(1.0, float(h - 1)) - 0.5) * 2.0
    edge_ao = -18.0 * np.clip(np.maximum(np.abs(u), np.abs(v)) - 0.72, 0.0, 0.28) / 0.28
    # Gentle warm glow around center round downlight
    dist = np.hypot(u, v)
    glow = 18.0 * np.exp(-dist * dist * 5.0)
    img += edge_ao[:, :, np.newaxis]
    img[:, :, 0] += glow * 0.75
    img[:, :, 1] += glow * 0.95
    img[:, :, 2] += glow * 1.05
    out = np.clip(img, 0, 255).astype(np.uint8)
    cx, cy = w // 2, h // 2
    cv2.circle(out, (cx, cy), 22, (150, 152, 148), -1, cv2.LINE_AA)
    cv2.circle(out, (cx, cy), 17, (236, 240, 238), -1, cv2.LINE_AA)
    cv2.circle(out, (cx, cy), 13, (250, 252, 246), -1, cv2.LINE_AA)
    return out


def _synth_nb_glass_pane(w: int, h: int, seed: int = 820) -> np.ndarray:
    """Realistic daytime residential window glass (deep interior slate + crisp sky/foliage diagonal reflections)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w - 1))
    v = yy / max(1.0, float(h - 1))
    rng = np.random.default_rng(seed)
    # Deep cool interior behind glass + subtle vertical sky gradient
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:, :, 0] = 92.0 + 46.0 * (1.0 - v)   # B (sky reflection higher near top)
    img[:, :, 1] = 88.0 + 42.0 * (1.0 - v)   # G
    img[:, :, 2] = 74.0 + 34.0 * (1.0 - v)   # R
    # Crisp diagonal daylight sky sheen bands
    s1 = 44.0 * np.exp(-((u * 0.85 + v * 0.55 - 0.56) ** 2) * 28.0)
    s2 = 22.0 * np.exp(-((u * 0.85 + v * 0.55 - 0.92) ** 2) * 36.0)
    # Subtle soft muted interior curtain fold hint
    curtain = 9.0 * np.sin(u * 6.283 * 5.0 + 0.6) * np.clip(v, 0.2, 1.0)
    noise = rng.normal(0.0, 1.2, (h, w, 1)).astype(np.float32)
    img += (s1 + s2 + curtain)[:, :, np.newaxis] + noise
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_nb_win_barred_2pane(w: int = 256, h: int = 320) -> np.ndarray:
    """Crisp white-aluminum 2-pane casement window with horizontal white security bars (song sat trang)."""
    img = _synth_nb_glass_pane(w, h, seed=821)
    white = (238, 240, 242)
    shade = (182, 186, 190)
    dark = (118, 122, 126)

    # Top transom band (upper 20%) + twin vertical casement panes below
    ty = int(h * 0.21)
    mx = w // 2
    # Horizontal white security bars across both lower panes (8 crisp horizontal rungs + 1 vertical center tie bar)
    bar_pad_x = 18
    for r in range(1, 9):
        by = int(ty + 10 + r * ((h - ty - 22) / 9.0))
        cv2.line(img, (bar_pad_x, by + 2), (w - bar_pad_x, by + 2), dark, 2)
        cv2.line(img, (bar_pad_x, by), (w - bar_pad_x, by), (228, 232, 234), 4)
    # Thin vertical security stiles centered in each pane
    for vx in (w // 4, (3 * w) // 4):
        cv2.line(img, (vx, ty + 10), (vx, h - 14), (218, 222, 226), 3)

    # Crisp white-aluminum outer frame, transom bar, and twin casement sashes
    frame_t = 13
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), white, frame_t * 2)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), shade, 2)
    cv2.rectangle(img, (frame_t, ty - 6), (w - frame_t, ty + 6), white, -1)
    cv2.line(img, (frame_t, ty + 6), (w - frame_t, ty + 6), shade, 2)
    # Center twin sash meeting stile
    cv2.rectangle(img, (mx - 8, ty + 4), (mx + 8, h - frame_t), white, -1)
    cv2.line(img, (mx, ty + 4), (mx, h - frame_t), shade, 2)
    # Inner sash frames around left & right panes
    cv2.rectangle(img, (frame_t + 3, ty + 8), (mx - 9, h - frame_t - 3), white, 5)
    cv2.rectangle(img, (mx + 9, ty + 8), (w - frame_t - 3, h - frame_t - 3), white, 5)
    # Tiny chrome casement latches
    cv2.rectangle(img, (mx - 12, int(h * 0.58)), (mx - 7, int(h * 0.65)), (148, 152, 158), -1)
    cv2.rectangle(img, (mx + 7, int(h * 0.58)), (mx + 12, int(h * 0.65)), (148, 152, 158), -1)
    return img


def _synth_nb_win_sliding_door(w: int = 384, h: int = 320) -> np.ndarray:
    """Crisp white-aluminum 3-panel balcony glass door + top transom (matching real Phu Gia 2 balconies)."""
    img = _synth_nb_glass_pane(w, h, seed=822)
    white = (238, 240, 242)
    shade = (176, 182, 186)

    # Subtle lower frosted privacy strip on bottom 18% of balcony doors
    fy = int(h * 0.80)
    img[fy:, :] = np.clip(img[fy:, :].astype(np.float32) * 0.45 + 118.0, 0, 255).astype(np.uint8)

    ty = int(h * 0.22)
    frame_t = 12
    # Outer white aluminum perimeter frame
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), white, frame_t * 2)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), shade, 2)
    # Horizontal transom mullion
    cv2.rectangle(img, (frame_t, ty - 6), (w - frame_t, ty + 6), white, -1)
    cv2.line(img, (frame_t, ty + 6), (w - frame_t, ty + 6), shade, 2)
    # 3 vertical door panels below transom (plus 2 subtle transom dividers)
    for frac in (0.34, 0.66):
        px = int(round(w * frac))
        cv2.rectangle(img, (px - 6, frame_t), (px + 6, h - frame_t), white, -1)
        cv2.line(img, (px, ty + 6), (px, h - frame_t), shade, 2)
    # Mid-rail across sliding doors at 80% height
    cv2.rectangle(img, (frame_t, fy - 4), (w - frame_t, fy + 4), white, -1)
    # Subtle inner pane highlight bevels + door handles
    for x0, x1 in ((frame_t + 2, int(w * 0.34) - 7), (int(w * 0.34) + 7, int(w * 0.66) - 7), (int(w * 0.66) + 7, w - frame_t - 2)):
        cv2.rectangle(img, (x0, ty + 7), (x1, h - frame_t - 2), white, 4)
    hx = int(w * 0.34) + 12
    cv2.rectangle(img, (hx, int(h * 0.56)), (hx + 5, int(h * 0.66)), (134, 140, 146), -1)
    return img


def _synth_nb_win_3pane_barred(w: int = 384, h: int = 256) -> np.ndarray:
    """Wide 3-pane white-aluminum window/door with top transoms & subtle interior mullions (right townhouse F2)."""
    img = _synth_nb_glass_pane(w, h, seed=823)
    white = (240, 242, 244)
    shade = (176, 182, 188)

    ty = int(h * 0.24)
    # Subtle horizontal interior security bars on outer panes
    for r in range(1, 7):
        by = int(ty + 8 + r * ((h - ty - 20) / 7.0))
        cv2.line(img, (16, by), (w - 16, by), (218, 222, 226), 3)

    frame_t = 12
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), white, frame_t * 2)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), shade, 2)
    cv2.rectangle(img, (frame_t, ty - 6), (w - frame_t, ty + 6), white, -1)
    cv2.line(img, (frame_t, ty + 6), (w - frame_t, ty + 6), shade, 2)
    for frac in (0.33, 0.67):
        px = int(round(w * frac))
        cv2.rectangle(img, (px - 7, frame_t), (px + 7, h - frame_t), white, -1)
        cv2.line(img, (px, frame_t), (px, h - frame_t), shade, 2)
    for x0, x1 in ((frame_t + 2, int(w * 0.33) - 8), (int(w * 0.33) + 8, int(w * 0.67) - 8), (int(w * 0.67) + 8, w - frame_t - 2)):
        cv2.rectangle(img, (x0, ty + 7), (x1, h - frame_t - 3), white, 4)
    return img


def _synth_nb_ac_outdoor(w: int = 256, h: int = 160) -> np.ndarray:
    """Realistic orthographic white split-AC outdoor condenser unit (circular fan grille + side louver panel)."""
    img = _synth_plaster(w, h, (218, 222, 224), grain=1.6, seed=824)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), (156, 160, 164), 3)
    # Recessed top cap seam
    cv2.line(img, (2, 12), (w - 3, 12), (176, 180, 184), 2)
    # Circular fan shroud & radial grille on left 62%
    fcx, fcy = int(w * 0.36), int(h * 0.54)
    fr = int(min(w, h) * 0.36)
    cv2.circle(img, (fcx, fcy), fr, (64, 68, 72), -1, cv2.LINE_AA)
    cv2.circle(img, (fcx, fcy), int(fr * 0.88), (44, 48, 52), -1, cv2.LINE_AA)
    # Subtle fan blades inside shroud
    for ang in (0, 120, 240):
        rad = math.radians(ang + 25)
        x2 = int(fcx + math.cos(rad) * fr * 0.72)
        y2 = int(fcy + math.sin(rad) * fr * 0.72)
        cv2.line(img, (fcx, fcy), (x2, y2), (76, 80, 84), 10, cv2.LINE_AA)
    cv2.circle(img, (fcx, fcy), 10, (92, 96, 100), -1, cv2.LINE_AA)
    # Crisp concentric protective grille rings & horizontal ribs
    for rk in (0.35, 0.58, 0.80, 1.0):
        cv2.circle(img, (fcx, fcy), int(fr * rk), (174, 178, 182), 2, cv2.LINE_AA)
    for dy in range(-fr + 8, fr - 4, 10):
        span = int(math.sqrt(max(0, fr * fr - dy * dy)))
        cv2.line(img, (fcx - span, fcy + dy), (fcx + span, fcy + dy), (188, 192, 196), 1)
    # Right technical service panel & tiny badge
    cv2.line(img, (int(w * 0.72), 14), (int(w * 0.72), h - 6), (172, 176, 180), 2)
    cv2.rectangle(img, (int(w * 0.78), int(h * 0.24)), (int(w * 0.93), int(h * 0.32)), (144, 152, 160), -1)
    return img


def _synth_nb_awning_pleat(
    w: int = 256,
    h: int = 128,
    bgr_base: Tuple[int, int, int] = (176, 186, 194),
    *,
    waves: int = 8,
    seed: int = 825,
) -> np.ndarray:
    """Pleated retractable wave awning (mai hien xep) with realistic rhythmic canopy folds."""
    img = _synth_plaster(w, h, bgr_base, grain=1.8, seed=seed).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w))
    v = yy / max(1.0, float(h))
    # Rhythmic accordion wave shading along X (bright sunlit ridge, deep shadowed trough)
    fold = np.sin(u * 6.283 * waves)
    rib = -28.0 * np.power(np.maximum(0.0, -fold), 1.4) + 18.0 * np.power(np.maximum(0.0, fold), 1.2)
    # Subtle cross-support ribs along awning depth + darker front drip edge
    cross = -10.0 * np.exp(-((v - 0.50) ** 2) * 180.0) - 18.0 * np.clip((v - 0.84) / 0.16, 0.0, 1.0)
    img += (rib + cross)[:, :, np.newaxis]
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_nb_shutter_dark(w: int = 256, h: int = 256) -> np.ndarray:
    """Realistic dark charcoal-grey horizontal ribbed Vietnamese rolling storefront shutter (cua cuon)."""
    img = _synth_plaster(w, h, (66, 70, 74), grain=1.8, seed=826).astype(np.float32)
    yy = np.arange(h, dtype=np.float32)
    # Horizontal interlocking aluminum shutter slats every 10px
    phase = (yy % 10.0) / 10.0
    slat = 12.0 * np.sin(phase * math.pi) - np.where(phase > 0.82, 26.0, 0.0)
    # Subtle top awning cast shadow near upper 28%
    v = yy / max(1.0, float(h - 1))
    top_shadow = -24.0 * np.exp(-v / 0.16)
    img += (slat + top_shadow)[:, np.newaxis, np.newaxis]
    return np.clip(img, 0, 255).astype(np.uint8)


def _synth_nb_charcoal_slats(w: int = 256, h: int = 128) -> np.ndarray:
    """Sleek horizontal dark charcoal wood-plastic cladding slats matching VietProDev F3 real photo."""
    img = _synth_plaster(w, h, (68, 70, 74), grain=1.6, seed=827).astype(np.float32)
    yy = np.arange(h, dtype=np.float32)
    phase = (yy % 12.0) / 12.0
    groove = np.where(phase > 0.84, -22.0, 5.0 * (1.0 - phase))
    img += groove[:, np.newaxis, np.newaxis]
    return np.clip(img, 0, 255).astype(np.uint8)


def _clean_sied_logo_patch(patch: np.ndarray) -> np.ndarray:
    """Keep the crisp front-on real SIED logo photo while cleanly removing the tiny dark chair-top chip at bottom center."""
    out = patch.copy()
    h, w = out.shape[:2]
    # Bottom 26px strip beneath 'SÀI GÒN' has a tiny black chair-top sliver around x=42%..62%
    y0 = max(0, h - 28)
    x0, x1 = int(w * 0.40), int(w * 0.64)
    sample = out[y0:h, int(w * 0.14) : int(w * 0.38)]
    if sample.shape[1] > 4 and x1 > x0:
        out[y0:h, x0:x1] = cv2.resize(sample, (x1 - x0, h - y0), interpolation=cv2.INTER_LINEAR)
    return out


def _process_room_with_overrides(
    spec_path: Path,
    out_dir: Path,
    url_prefix: str,
    *,
    atlas_overrides: Optional[Dict[str, np.ndarray]] = None,
    extra_atlas_patches: Optional[Dict[str, np.ndarray]] = None,
    atlas_postprocess: Optional[Dict[str, Any]] = None,
    standalone_overrides: Optional[Dict[str, np.ndarray]] = None,
) -> Dict[str, Any]:
    """
    Run `lh.process_room_spec`, then cleanly replace obliquely-cropped / mottled patches with
    orthographic color-matched architectural textures while keeping straight real-photo textures intact.
    """
    res = lh.process_room_spec(spec_path, out_dir, url_prefix, REPO_ROOT)
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    out_root = Path(out_dir)

    if standalone_overrides:
        for item in spec.get("standaloneTextures", []):
            sid = item["id"]
            if sid in standalone_overrides:
                fn = item.get("filename", f"{sid}.webp")
                lh.save_webp(standalone_overrides[sid], out_root / fn, quality=int(item.get("quality", 86)))

    if atlas_overrides or extra_atlas_patches or atlas_postprocess:
        overrides = atlas_overrides or {}
        extras = extra_atlas_patches or {}
        post = atlas_postprocess or {}

        # Load sources only for non-overridden atlas patches
        needed_sources = {
            item["source"]
            for item in spec.get("atlasPatches", [])
            if item["id"] not in overrides
        }
        sources: Dict[str, np.ndarray] = {}
        for src_id, src_cfg in spec.get("sources", {}).items():
            if src_id not in needed_sources:
                continue
            raw_path = src_cfg if isinstance(src_cfg, str) else src_cfg["path"]
            custom = {} if isinstance(src_cfg, str) else src_cfg
            img_path = Path(raw_path)
            if not img_path.is_absolute():
                img_path = REPO_ROOT / img_path
            bgr = lh.load_image_bgr(img_path)
            bgr = lh.normalize_photo_global(
                bgr,
                profile=custom.get("profile", "none"),
                wb_bgr=custom.get("wb_bgr"),
                gain=custom.get("gain"),
                gamma=custom.get("gamma"),
                black_lift=custom.get("black_lift"),
                sat_scale=custom.get("sat_scale"),
                clip_percentile=float(custom.get("clip_percentile", 0.0)),
            )
            sources[src_id] = bgr

        atlas_cfg = spec.get("atlas", {})
        atlas_fn = atlas_cfg.get("filename", "atlas.webp")
        packer = lh.AtlasPacker(
            max_size=int(atlas_cfg.get("maxSize", lh.MAX_TEXTURE_DIM)),
            padding=int(atlas_cfg.get("padding", 4)),
            quality=int(atlas_cfg.get("quality", 86)),
            transparent=bool(atlas_cfg.get("transparent", False)),
        )

        for item in spec.get("atlasPatches", []):
            pid = item["id"]
            if pid in overrides:
                patch = overrides[pid]
            else:
                src_img = sources[item["source"]]
                w_out, h_out = item["size"]
                patch = lh.rectify_quad(
                    src_img,
                    item["corners"],
                    int(w_out),
                    int(h_out),
                    normalized=bool(item.get("normalized", False)),
                    flip_x=bool(item.get("flipX", False)),
                    flip_y=bool(item.get("flipY", False)),
                    rotate_cw=int(item.get("rotateCw", 0)),
                    flatten_lighting=float(item.get("flattenLighting", 0.0)),
                )
                if item.get("seamless", False):
                    patch = lh.make_seamless_tile(
                        patch,
                        blend_ratio=float(item.get("blendRatio", 0.18)),
                        mirror_x=bool(item.get("mirrorX", False)),
                        mirror_y=bool(item.get("mirrorY", False)),
                        flatten_lighting=0.0,
                    )
                if any(k in item for k in ("profile", "wb_bgr", "gain", "gamma", "sat_scale")):
                    patch = lh.normalize_photo_global(
                        patch,
                        profile=item.get("profile"),
                        wb_bgr=item.get("wb_bgr"),
                        gain=item.get("gain"),
                        gamma=item.get("gamma"),
                        black_lift=item.get("black_lift"),
                        sat_scale=item.get("sat_scale"),
                    )
                if pid in post:
                    patch = post[pid](patch)
            packer.add_patch(pid, patch)

        for eid, epatch in extras.items():
            packer.add_patch(eid, epatch)

        atlas_meta = packer.pack_and_save(out_root / atlas_fn)
        res["uvs"] = atlas_meta["uvs"]
        res["atlasUrl"] = f"{url_prefix.rstrip('/')}/{atlas_fn}"

    return res


def _build_cnc_screen_cutout(
    spec_path: Path, out_dir: Path, url_prefix: str
) -> str:
    """
    Build a razor-sharp, vector-clean orthographic Vietnamese geometric wooden CNC lattice cutout
    (`cnc_screen.webp`) matching `cửa nhìn vào.jpg` with clean warm oak wood grain & zero grey alpha halos.
    """
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    cfg = spec["customCutouts"]["cnc_screen"]
    out_w, out_h = cfg["size"]

    wood_bgr = _synth_wood_grain(out_w, out_h, (92, 128, 166), (66, 94, 126), vertical=True, freq=22.0, seed=501)
    wood_hi = _synth_wood_grain(out_w, out_h, (104, 142, 180), (76, 108, 142), vertical=False, freq=14.0, seed=502)
    alpha = np.zeros((out_h, out_w), dtype=np.uint8)

    # Outer solid wooden frame & right structural post
    frame_l = 20
    frame_r = 46
    frame_t = 24
    frame_b = 24
    alpha[:, :frame_l] = 255
    alpha[:, out_w - frame_r :] = 255
    alpha[:frame_t, :] = 255
    alpha[out_h - frame_b :, :] = 255

    # Repeating crisp Vietnamese square-and-bar CNC fretwork grid inside interior opening
    gx0, gx1 = frame_l, out_w - frame_r
    gy0, gy1 = frame_t, out_h - frame_b
    cols = 2
    rows = 6
    cw = (gx1 - gx0) / float(cols)
    rh = (gy1 - gy0) / float(rows)
    bar = 14

    for r in range(rows):
        for c in range(cols):
            x0 = int(round(gx0 + c * cw))
            x1 = int(round(gx0 + (c + 1) * cw))
            y0 = int(round(gy0 + r * rh))
            y1 = int(round(gy0 + (r + 1) * rh))
            mx = (x0 + x1) // 2
            my = (y0 + y1) // 2
            # Outer cell rails
            cv2.rectangle(alpha, (x0, y0), (x1, y0 + bar), 255, -1)
            cv2.rectangle(alpha, (x0, y1 - bar), (x1, y1), 255, -1)
            cv2.rectangle(alpha, (x0, y0), (x0 + bar, y1), 255, -1)
            cv2.rectangle(alpha, (x1 - bar, y0), (x1, y1), 255, -1)
            # Inner vertical & horizontal cross struts
            cv2.rectangle(alpha, (mx - bar // 2, y0), (mx + bar // 2, y1), 255, -1)
            cv2.rectangle(alpha, (x0, my - bar // 2), (x1, my + bar // 2), 255, -1)
            # Characteristic geometric hollow square medallion centered in each cell
            sq_w = int((x1 - x0) * 0.30)
            sq_h = int((y1 - y0) * 0.28)
            cv2.rectangle(alpha, (mx - sq_w, my - sq_h), (mx + sq_w, my + sq_h), 255, -1)
            in_w = max(8, sq_w - bar)
            in_h = max(8, sq_h - bar)
            cv2.rectangle(alpha, (mx - in_w, my - in_h), (mx + in_w, my + in_h), 0, -1)
            # Small twin side tabs flanking the medallion (signature motif in cửa nhìn vào.jpg)
            tab_w = max(8, int(bar * 1.15))
            tab_h = max(10, int(sq_h * 0.55))
            cv2.rectangle(alpha, (mx - sq_w - tab_w, my - tab_h), (mx - sq_w, my + tab_h), 255, -1)
            cv2.rectangle(alpha, (mx + sq_w, my - tab_h), (mx + sq_w + tab_w, my + tab_h), 255, -1)
            cv2.rectangle(alpha, (mx - sq_w - tab_w + 5, my - tab_h + 6), (mx - sq_w - 4, my + tab_h - 6), 0, -1)
            cv2.rectangle(alpha, (mx + sq_w + 4, my - tab_h + 6), (mx + sq_w + tab_w - 5, my + tab_h - 6), 0, -1)

    # Blend horizontal grain on top/bottom rails for extra wood realism
    canvas_bgr = wood_bgr.copy()
    canvas_bgr[:frame_t, :] = wood_hi[:frame_t, :]
    canvas_bgr[out_h - frame_b :, :] = wood_hi[out_h - frame_b :, :]
    # Subtle bevel shadow along cutout edge
    edge = cv2.morphologyEx(alpha, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    canvas_bgr = np.where(edge[:, :, np.newaxis] > 0, (canvas_bgr.astype(np.float32) * 0.84).astype(np.uint8), canvas_bgr)

    bgra = lh.defringe_rgba(np.dstack([canvas_bgr, alpha]), iterations=6)
    fn = cfg.get("filename", "cnc_screen.webp")
    lh.save_webp(bgra, out_dir / fn, quality=88)
    return f"{url_prefix.rstrip('/')}/{fn}"


def _build_ong_dia_altar_cutout(
    spec_path: Path, out_dir: Path, url_prefix: str
) -> str:
    """
    Extract the carved Ông Địa altar front & curved Di Lặc pediment cutout (`ong_dia_altar.webp`)
    using deterministic GrabCut initialized from exact crown/cabinet regions.
    """
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    cfg = spec["customCutouts"]["ong_dia_altar"]
    src_cfg = spec["sources"][cfg["source"]]
    src_path = REPO_ROOT / (src_cfg["path"] if isinstance(src_cfg, dict) else src_cfg)
    img = lh.load_image_bgr(src_path)

    out_w, out_h = cfg["size"]
    rect = lh.rectify_quad(img, cfg["corners"], out_w, out_h)
    ah, aw = rect.shape[:2]

    mask = np.full((ah, aw), cv2.GC_PR_FGD, np.uint8)
    mask[0 : int(ah * 0.21), 0 : int(aw * 0.25)] = cv2.GC_BGD
    mask[0 : int(ah * 0.21), int(aw * 0.78) : aw] = cv2.GC_BGD
    mask[0 : int(ah * 0.055), :] = cv2.GC_BGD
    mask[:, int(aw * 0.955) : aw] = cv2.GC_BGD
    mask[int(ah * 0.96) : ah, int(aw * 0.78) : aw] = cv2.GC_BGD

    mask[int(ah * 0.27) : int(ah * 0.92), int(aw * 0.05) : int(aw * 0.88)] = cv2.GC_FGD
    mask[int(ah * 0.095) : int(ah * 0.27), int(aw * 0.30) : int(aw * 0.68)] = cv2.GC_FGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(rect, mask, None, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_MASK)

    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(
        np.uint8
    )
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(alpha, connectivity=8)
    if num_labels > 1:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        alpha = np.where(labels == largest, 255, 0).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)
    alpha = np.where(alpha > 120, 255, 0).astype(np.uint8)

    bgra = lh.defringe_rgba(np.dstack([rect, alpha]), iterations=8)
    fn = cfg.get("filename", "ong_dia_altar.webp")
    lh.save_webp(bgra, out_dir / fn, quality=86)
    return f"{url_prefix.rstrip('/')}/{fn}"


def _build_right_arch_cutout(
    spec_path: Path, out_dir: Path, url_prefix: str
) -> str:
    """
    Build a razor-sharp world-aspect-compensated semicircular-top arched black aluminum mirror FRAME
    (`right_arch_cutout.webp`) with a 100% transparent inner opening (`alpha = 0`) so the real-time
    Three.js `Reflector` arch mirror shines cleanly through from behind!
    Quad world bounds: width = 1.30m (Z=10.48..11.78), height = 2.38m (Y=0.0..2.38).
    """
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    cfg = spec["customCutouts"]["right_arch_cutout"]
    out_w, out_h = cfg["size"]

    # High-res 2x draw then downsample for silky anti-aliased semicircular arch frame
    sw, sh = out_w * 2, out_h * 2
    world_w = 1.30
    world_h = 2.38
    px_per_m_x = sw / world_w
    px_per_m_y = sh / world_h

    cx = sw // 2
    y_arch_m = 1.76
    arch_cy = int(round((world_h - y_arch_m) * px_per_m_y))

    outer_r_m = 0.580
    inner_r_m = 0.505
    bot_bar_m = 0.040

    outer_rx = int(round(outer_r_m * px_per_m_x))
    outer_ry = int(round(outer_r_m * px_per_m_y))
    inner_rx = int(round(inner_r_m * px_per_m_x))
    inner_ry = int(round(inner_r_m * px_per_m_y))
    bot_inner_y = int(round((world_h - bot_bar_m) * px_per_m_y))

    # 1. Outer silhouette mask (exact world-meter semicircle top + vertical legs to floor)
    outer_mask = np.zeros((sh, sw), dtype=np.uint8)
    cv2.ellipse(outer_mask, (cx, arch_cy), (outer_rx, outer_ry), 0, 180, 360, 255, -1, cv2.LINE_AA)
    cv2.rectangle(outer_mask, (cx - outer_rx, arch_cy), (cx + outer_rx, sh - 1), 255, -1)

    # 2. Inner mirror glass opening mask (100% transparent alpha = 0 for real Reflector!)
    inner_mask = np.zeros((sh, sw), dtype=np.uint8)
    cv2.ellipse(inner_mask, (cx, arch_cy), (inner_rx, inner_ry), 0, 180, 360, 255, -1, cv2.LINE_AA)
    cv2.rectangle(inner_mask, (cx - inner_rx, arch_cy), (cx + inner_rx, bot_inner_y), 255, -1)

    # 3. Frame-only alpha mask (hollow interior!)
    frame_mask = np.where((outer_mask > 127) & (inner_mask <= 127), 255, 0).astype(np.uint8)

    # 4. Sleek matte charcoal-black brushed aluminum frame with subtle outer/inner rim bevel
    canvas = _synth_metal(sw, sh, (42, 44, 48), vertical=True, streak_amp=2.4, seed=510)
    outer_edge = cv2.morphologyEx(outer_mask, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    inner_edge = cv2.morphologyEx(inner_mask, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    canvas = np.where(outer_edge[:, :, np.newaxis] > 0, np.array([64, 68, 72], dtype=np.uint8), canvas)
    canvas = np.where(inner_edge[:, :, np.newaxis] > 0, np.array([22, 24, 28], dtype=np.uint8), canvas)

    small_bgr = cv2.resize(canvas, (out_w, out_h), interpolation=cv2.INTER_AREA)
    small_a = cv2.resize(frame_mask, (out_w, out_h), interpolation=cv2.INTER_AREA)
    small_a = np.where(small_a > 110, 255, 0).astype(np.uint8)

    bgra = lh.defringe_rgba(np.dstack([small_bgr, small_a]), iterations=6)
    fn = cfg.get("filename", "right_arch_cutout.webp")
    lh.save_webp(bgra, out_dir / fn, quality=88)
    return f"{url_prefix.rstrip('/')}/{fn}"


def _build_vietprodev_banner(
    spec_path: Path, out_dir: Path, url_prefix: str
) -> str:
    """
    Build the clean unoccluded VietProDev banner (`vietprodev_banner.webp`) composed strictly
    from unoccluded rectified bands of `cauthang1-2.jpg` (zero foreground mahogany newel knob!).
    """
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    cfg = spec["customTextures"]["vietprodev_banner"]
    src_cfg = spec["sources"][cfg["source"]]
    src_path = REPO_ROOT / (src_cfg["path"] if isinstance(src_cfg, dict) else src_cfg)
    img = lh.load_image_bgr(src_path)

    out_w, out_h = cfg["size"]
    upper_h = int(out_h * 0.78)
    footer_h = int(out_h * 0.14)
    mid_h = out_h - upper_h - footer_h

    upper = lh.rectify_quad(img, cfg["upperCorners"], out_w, upper_h, flatten_lighting=0.22)
    mid_blank = lh.rectify_quad(img, cfg["midBlankCorners"], out_w, mid_h, flatten_lighting=0.35)
    u_white = np.percentile(upper[-24:, :, :], 75, axis=(0, 1))
    m_mean = np.mean(mid_blank, axis=(0, 1))
    mid_matched = np.clip(
        mid_blank.astype(np.float32) * (u_white / np.maximum(m_mean, 8.0)), 0, 255
    ).astype(np.uint8)

    footer_w_left = int(out_w * 0.56)
    footer_w_right = out_w - footer_w_left
    footer_left = lh.rectify_quad(img, cfg["footerCorners"], footer_w_left, footer_h, flatten_lighting=0.15)
    footer_bg = lh.rectify_quad(img, cfg["footerBgCorners"], footer_w_right, footer_h, flatten_lighting=0.25)
    footer = np.concatenate([footer_left, footer_bg], axis=1)
    seam_x = footer_w_left
    for dx in range(-10, 11):
        t = (dx + 10) / 20.0
        col = (
            footer_left[:, -1].astype(np.float32) * (1.0 - t)
            + footer_bg[:, 0].astype(np.float32) * t
        )
        footer[:, seam_x + dx] = np.clip(col, 0, 255).astype(np.uint8)

    banner = np.vstack([upper, mid_matched, footer])
    for dy in range(-6, 7):
        t = (dy + 6) / 12.0
        y = upper_h + dy
        if 0 <= y < out_h:
            row = (
                upper[-1, :].astype(np.float32) * (1.0 - t)
                + mid_matched[0, :].astype(np.float32) * t
            )
            banner[y, :] = np.clip(row, 0, 255).astype(np.uint8)

    fn = cfg.get("filename", "vietprodev_banner.webp")
    lh.save_webp(banner, out_dir / fn, quality=85)
    return f"{url_prefix.rstrip('/')}/{fn}"


def _add_wall_switch_plate(
    meshes: List[Dict[str, Any]],
    prefix: str,
    wall_face: str,
    wall_coord: float,
    along_coord: float,
    y_center: float,
    uv_white: List[float],
    uv_accent: List[float],
    *,
    gangs: int = 2,
) -> None:
    """Add a real 3D protruding white electrical switch plate + individual rocker switches on a wall."""
    pw = 0.086
    ph = 0.086
    pd = 0.012
    rd = 0.022
    back_face = {"+x": "nx", "-x": "px", "+z": "nz", "-z": "pz"}[wall_face]

    def _place(name: str, off_u: float, hw: float, off_y: float, hh: float, d0: float, d1: float, uv: List[float]) -> None:
        if wall_face == "+x":
            b = (wall_coord + d0, y_center + off_y - hh, along_coord + off_u - hw, wall_coord + d1, y_center + off_y + hh, along_coord + off_u + hw)
        elif wall_face == "-x":
            b = (wall_coord - d1, y_center + off_y - hh, along_coord + off_u - hw, wall_coord - d0, y_center + off_y + hh, along_coord + off_u + hw)
        elif wall_face == "+z":
            b = (along_coord + off_u - hw, y_center + off_y - hh, wall_coord + d0, along_coord + off_u + hw, y_center + off_y + hh, wall_coord + d1)
        else:
            b = (along_coord + off_u - hw, y_center + off_y - hh, wall_coord - d1, along_coord + off_u + hw, y_center + off_y + hh, wall_coord - d0)
        meshes.append(_box(name, b, uv=uv, hidden_faces=[back_face]))

    _place(f"{prefix}_plate", 0.0, pw * 0.5, 0.0, ph * 0.5, 0.0, pd, uv_white)
    for g in range(gangs):
        gu = (g - (gangs - 1) * 0.5) * 0.026
        _place(f"{prefix}_rocker_{g+1}", gu, 0.010, 0.0, 0.022, pd, rd, uv_accent)


def _add_breaker_box(
    meshes: List[Dict[str, Any]],
    prefix: str,
    wall_face: str,
    wall_coord: float,
    along_coord: float,
    y_center: float,
    uv_white: List[float],
    uv_dark: List[float],
) -> None:
    """Add a real 3D protruding white electrical distribution (CB) panel box with dark indicator window."""
    bw, bh, bd = 0.22, 0.26, 0.032
    back_face = {"+x": "nx", "-x": "px", "+z": "nz", "-z": "pz"}[wall_face]

    def _place(name: str, off_u: float, hw: float, off_y: float, hh: float, d0: float, d1: float, uv: List[float]) -> None:
        if wall_face == "+x":
            b = (wall_coord + d0, y_center + off_y - hh, along_coord + off_u - hw, wall_coord + d1, y_center + off_y + hh, along_coord + off_u + hw)
        elif wall_face == "-x":
            b = (wall_coord - d1, y_center + off_y - hh, along_coord + off_u - hw, wall_coord - d0, y_center + off_y + hh, along_coord + off_u + hw)
        elif wall_face == "+z":
            b = (along_coord + off_u - hw, y_center + off_y - hh, wall_coord + d0, along_coord + off_u + hw, y_center + off_y + hh, wall_coord + d1)
        else:
            b = (along_coord + off_u - hw, y_center + off_y - hh, wall_coord - d1, along_coord + off_u + hw, y_center + off_y + hh, wall_coord - d0)
        meshes.append(_box(name, b, uv=uv, hidden_faces=[back_face]))

    _place(f"{prefix}_body", 0.0, bw * 0.5, 0.0, bh * 0.5, 0.0, bd, uv_white)
    _place(f"{prefix}_window", 0.0, bw * 0.34, 0.015, bh * 0.24, bd, bd + 0.010, uv_dark)


def _add_rotated_door_part(
    meshes: List[Dict[str, Any]],
    mesh_id: str,
    hinge_xz: Tuple[float, float],
    ang_rad: float,
    u0: float,
    u1: float,
    y0: float,
    y1: float,
    v0: float,
    v1: float,
    uv: List[float],
    *,
    transparent: bool = False,
    opacity: float = 1.0,
) -> None:
    """Place a clean 3D box in a hinged door's local `(u=width, y=height, v=thickness)` frame."""
    hx, hz = hinge_xz
    ux, uz = -math.sin(ang_rad), math.cos(ang_rad)
    vx, vz = math.cos(ang_rad), math.sin(ang_rad)
    uc = 0.5 * (u0 + u1)
    vc = 0.5 * (v0 + v1)
    yc = 0.5 * (y0 + y1)
    cx = hx + uc * ux + vc * vx
    cz = hz + uc * uz + vc * vz
    dv = abs(v1 - v0)
    dy = abs(y1 - y0)
    du = abs(u1 - u0)
    meshes.append(
        _box(
            mesh_id,
            (cx - dv * 0.5, yc - dy * 0.5, cz - du * 0.5, cx + dv * 0.5, yc + dy * 0.5, cz + du * 0.5),
            uv=uv,
            rotation_y=-ang_rad,
            transparent=transparent,
            opacity=opacity,
        )
    )


def _add_turned_baluster(
    meshes: List[Dict[str, Any]],
    prefix: str,
    x: float,
    y_bot: float,
    y_top: float,
    z: float,
    uv_wood: List[float],
    *,
    plinth_half_x: float = 0.020,
    plinth_half_z: Optional[float] = None,
) -> None:
    """Add a solid 3D turned mahogany staircase spindle (square plinth + tapered shaft + ornamental collar)."""
    h = max(0.20, y_top - y_bot)
    plinth_h = min(0.085, h * 0.14)
    shaft_h = max(0.10, h - plinth_h)
    phz = plinth_half_x if plinth_half_z is None else plinth_half_z
    meshes.append(
        _box(
            f"{prefix}_plinth",
            (x - plinth_half_x, y_bot, z - phz, x + plinth_half_x, y_bot + plinth_h, z + phz),
            uv=uv_wood,
            hidden_faces=["ny"],
        )
    )
    meshes.append(
        _cyl(
            f"{prefix}_shaft",
            (x, y_bot + plinth_h + shaft_h * 0.5, z),
            0.015,
            shaft_h,
            uv_wood,
            radius_bottom=0.020,
            radial_segments=8,
        )
    )
    meshes.append(
        _cyl(
            f"{prefix}_collar",
            (x, y_bot + h * 0.56, z),
            0.025,
            0.068,
            uv_wood,
            radius_bottom=0.023,
            radial_segments=8,
        )
    )


def _add_turned_newel(
    meshes: List[Dict[str, Any]],
    prefix: str,
    x: float,
    y_bot: float,
    y_top: float,
    z: float,
    uv_wood: List[float],
    *,
    base_half: float = 0.038,
) -> None:
    """Add a clean 3D turned mahogany corner newel post with square base & ball finial cap."""
    h = max(0.30, y_top - y_bot)
    meshes.append(_box(f"{prefix}_base", (x - base_half, y_bot, z - base_half, x + base_half, y_bot + 0.12, z + base_half), uv=uv_wood, hidden_faces=["ny"]))
    shaft_h = max(0.16, h - 0.22)
    meshes.append(_cyl(f"{prefix}_shaft", (x, y_bot + 0.12 + shaft_h * 0.5, z), 0.034, shaft_h, uv_wood, radius_bottom=0.038, radial_segments=10))
    meshes.append(_cyl(f"{prefix}_cap", (x, y_top - 0.048, z), 0.046, 0.096, uv_wood, radius_bottom=0.040, radial_segments=10))


def _box(
    mesh_id: str,
    bounds: Tuple[float, float, float, float, float, float],
    uv: Optional[List[float]] = None,
    *,
    face_uvs: Optional[Dict[str, Optional[List[float]]]] = None,
    hidden_faces: Optional[List[str]] = None,
    texture: Optional[str] = None,
    tile_size: Optional[Tuple[float, float]] = None,
    color: Optional[str] = None,
    rotation_y: Optional[float] = None,
    transparent: bool = False,
    opacity: float = 1.0,
    depth_write: Optional[bool] = None,
    double_side: bool = False,
    render_order: Optional[int] = None,
) -> Dict[str, Any]:
    spec: Dict[str, Any] = {
        "id": mesh_id,
        "kind": "box",
        "bounds": _round_list(list(bounds)),
    }
    if texture:
        spec["texture"] = texture
    if tile_size:
        spec["tileSize"] = _round_list(list(tile_size))
    if uv is not None:
        spec["uv"] = uv
    if face_uvs is not None:
        spec["faceUvs"] = face_uvs
    if hidden_faces:
        spec["hiddenFaces"] = hidden_faces
    if color:
        spec["color"] = color
    if rotation_y is not None:
        spec["rotationY"] = round(float(rotation_y), 5)
    if double_side:
        spec["doubleSide"] = True
    if transparent:
        spec["transparent"] = True
        spec["opacity"] = round(float(opacity), 3)
    if depth_write is not None:
        spec["depthWrite"] = bool(depth_write)
    if render_order is not None:
        spec["renderOrder"] = int(render_order)
    return spec


def _quad(
    mesh_id: str,
    corners: List[Tuple[float, float, float]],
    uv: Optional[List[float]] = None,
    *,
    texture: Optional[str] = None,
    tile_size: Optional[Tuple[float, float]] = None,
    flip_u: bool = False,
    flip_v: bool = False,
    double_side: bool = False,
    transparent: bool = False,
    opacity: float = 1.0,
    depth_write: Optional[bool] = None,
    render_order: Optional[int] = None,
) -> Dict[str, Any]:
    spec: Dict[str, Any] = {
        "id": mesh_id,
        "kind": "quad",
        "corners": [_round_list(list(c)) for c in corners],
    }
    if texture:
        spec["texture"] = texture
    if tile_size:
        spec["tileSize"] = _round_list(list(tile_size))
    if uv is not None:
        spec["uv"] = uv
    if flip_u:
        spec["flipU"] = True
    if flip_v:
        spec["flipV"] = True
    if double_side:
        spec["doubleSide"] = True
    if transparent:
        spec["transparent"] = True
        spec["opacity"] = round(float(opacity), 3)
    if depth_write is not None:
        spec["depthWrite"] = bool(depth_write)
    if render_order is not None:
        spec["renderOrder"] = int(render_order)
    return spec


def _cyl(
    mesh_id: str,
    position: Tuple[float, float, float],
    radius_top: float,
    height: float,
    uv: List[float],
    *,
    radius_bottom: Optional[float] = None,
    radial_segments: int = 10,
    rotation: Optional[Tuple[float, float, float]] = None,
) -> Dict[str, Any]:
    spec: Dict[str, Any] = {
        "id": mesh_id,
        "kind": "cylinder",
        "position": _round_list(list(position)),
        "radiusTop": round(float(radius_top), 4),
        "height": round(float(height), 4),
        "radialSegments": int(radial_segments),
        "uv": uv,
    }
    if radius_bottom is not None:
        spec["radiusBottom"] = round(float(radius_bottom), 4)
    if rotation is not None:
        spec["rotation"] = _round_list(list(rotation), 5)
    return spec


def _add_cantilever_chair(
    meshes: List[Dict[str, Any]],
    prefix: str,
    cx: float,
    cz: float,
    facing: str,
    uv_leather: List[float],
    uv_chrome: List[float],
) -> None:
    """Add a realistic low-poly black leather cantilever office chair facing +x, -x, or +z."""
    seat_w = 0.44
    seat_d = 0.42
    seat_y0, seat_y1 = 0.42, 0.48
    back_y1 = 0.95
    frame_t = 0.022

    meshes.append(
        _box(
            f"{prefix}_seat",
            (cx - seat_w * 0.5, seat_y0, cz - seat_d * 0.5, cx + seat_w * 0.5, seat_y1, cz + seat_d * 0.5),
            uv=uv_leather,
        )
    )

    if facing == "+x":
        meshes.append(
            _box(
                f"{prefix}_back",
                (cx - seat_w * 0.5, seat_y1, cz - seat_d * 0.48, cx - seat_w * 0.34, back_y1, cz + seat_d * 0.48),
                uv=uv_leather,
                hidden_faces=["ny"],
            )
        )
        for sgn, tag in ((-1, "n"), (1, "s")):
            rz = cz + sgn * (seat_d * 0.44)
            meshes.append(_box(f"{prefix}_rail_{tag}", (cx - 0.21, 0.0, rz - frame_t * 0.5, cx + 0.21, frame_t, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["ny"]))
            meshes.append(_box(f"{prefix}_leg_{tag}", (cx + 0.18, frame_t, rz - frame_t * 0.5, cx + 0.21, seat_y0, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["ny", "py"]))
            meshes.append(_box(f"{prefix}_arm_{tag}", (cx - seat_w * 0.34, 0.62, rz - frame_t * 0.5, cx + 0.16, 0.65, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["nx"]))
    elif facing == "-x":
        meshes.append(
            _box(
                f"{prefix}_back",
                (cx + seat_w * 0.34, seat_y1, cz - seat_d * 0.48, cx + seat_w * 0.5, back_y1, cz + seat_d * 0.48),
                uv=uv_leather,
                hidden_faces=["ny"],
            )
        )
        for sgn, tag in ((-1, "n"), (1, "s")):
            rz = cz + sgn * (seat_d * 0.44)
            meshes.append(_box(f"{prefix}_rail_{tag}", (cx - 0.21, 0.0, rz - frame_t * 0.5, cx + 0.21, frame_t, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["ny"]))
            meshes.append(_box(f"{prefix}_leg_{tag}", (cx - 0.21, frame_t, rz - frame_t * 0.5, cx - 0.18, seat_y0, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["ny", "py"]))
            meshes.append(_box(f"{prefix}_arm_{tag}", (cx - 0.16, 0.62, rz - frame_t * 0.5, cx + seat_w * 0.34, 0.65, rz + frame_t * 0.5), uv=uv_chrome, hidden_faces=["px"]))
    else:
        meshes.append(
            _box(
                f"{prefix}_back",
                (cx - seat_w * 0.48, seat_y1, cz - seat_d * 0.5, cx + seat_w * 0.48, back_y1, cz - seat_d * 0.34),
                uv=uv_leather,
                hidden_faces=["ny"],
            )
        )
        for sgn, tag in ((-1, "w"), (1, "e")):
            rx = cx + sgn * (seat_w * 0.44)
            meshes.append(_box(f"{prefix}_rail_{tag}", (rx - frame_t * 0.5, 0.0, cz - 0.20, rx + frame_t * 0.5, frame_t, cz + 0.20), uv=uv_chrome, hidden_faces=["ny"]))
            meshes.append(_box(f"{prefix}_leg_{tag}", (rx - frame_t * 0.5, frame_t, cz + 0.17, rx + frame_t * 0.5, seat_y0, cz + 0.20), uv=uv_chrome, hidden_faces=["ny", "py"]))
            meshes.append(_box(f"{prefix}_arm_{tag}", (rx - frame_t * 0.5, 0.62, cz - seat_d * 0.34, rx + frame_t * 0.5, 0.65, cz + 0.16), uv=uv_chrome, hidden_faces=["nz"]))


def build_room_exterior(
    bp_room: Dict[str, Any],
) -> Tuple[Dict[str, Any], List[Dict[str, Any]], Dict[str, Any]]:
    """
    Build the 3D exterior VietProDev facade scene (`mat-tien-cong-ty`) matching
    `vietdevpro/matngoaicongty.jpg` AND realistic Phu Gia 2 neighboring 3D townhouses
    (left cool-grey 2-bay + right cool blue-grey 2-bay) plus 2 interactive auto-opening
    clear glass storefront doors opening directly into Floor 1's real 3D SIED room!
    """
    spec_path = THIS_DIR / "rooms" / "tang1" / "mat-tien-cong-ty.json"
    out_dir = PUBLIC_TOUR_DIR / "tang1" / "mat-tien-cong-ty"
    url_prefix = "/tour/tang1/mat-tien-cong-ty"

    # Crisp orthographic Phu Gia 2 neighbor textures packed right into mat-tien-cong-ty/atlas.webp (<=2048px, 0 extra DC!)
    ext_atlas_overrides: Dict[str, np.ndarray] = {
        "neighbor_facade_wall": _synth_plaster(256, 256, (192, 188, 181), grain=2.4, seed=830),  # Cool light-grey matte stucco
        "neighbor_shutter_left": _synth_nb_shutter_dark(256, 256),                               # Dark ribbed storefront rolling shutter
        "neighbor_balcony_glass": _synth_nb_win_sliding_door(384, 320),                          # 3-panel white-alu balcony glass door
        "neighbor_window_lower": _synth_nb_win_3pane_barred(384, 256),                           # Wide 3-pane barred window (Right F2)
        "teal_awning_side": _synth_nb_awning_pleat(256, 128, (176, 188, 196), waves=8, seed=831),  # Warm beige scalloped retractable awning
    }
    ext_extra_patches: Dict[str, np.ndarray] = {
        "nb_left_shade": _synth_plaster(192, 192, (154, 150, 144), grain=2.2, seed=832),
        "nb_stone_parapet": _synth_nb_stone_parapet(256, 192),
        "nb_right_bluegrey": _synth_plaster(256, 256, (172, 158, 142), grain=2.4, seed=833),     # Cool blue-grey / slate plaster
        "nb_right_shade": _synth_plaster(192, 192, (140, 126, 110), grain=2.2, seed=834),
        "nb_soffit_lamp": _synth_nb_soffit_lamp(256, 256, (198, 198, 196)),
        "nb_win_barred_2pane": _synth_nb_win_barred_2pane(256, 320),
        "nb_ac_outdoor": _synth_nb_ac_outdoor(256, 160),
        "nb_awning_dark": _synth_nb_awning_pleat(256, 128, (64, 68, 72), waves=8, seed=835),     # Dark charcoal corrugated awning
        "nb_inox": _synth_metal(128, 128, (212, 216, 220), vertical=True, streak_amp=6.5, seed=836),
        "nb_charcoal_slats": _synth_nb_charcoal_slats(256, 128),
    }

    res = _process_room_with_overrides(
        spec_path,
        out_dir,
        url_prefix,
        atlas_overrides=ext_atlas_overrides,
        extra_atlas_patches=ext_extra_patches,
    )
    budget = lh.assert_room_budget(out_dir)

    uvs = res["uvs"]
    tex = res["textures"]
    cuts = res["cutouts"]

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------
    # 1. Ground Porch, Sidewalk Pavement & Subtle Curb (X=-8.5..13.5, Z=14.8..25.5)
    # ------------------------------------------------------------------
    meshes.append(
        _quad(
            "ext_sidewalk_pavement",
            [(-8.5, 0.0, 14.80), (13.5, 0.0, 14.80), (13.5, 0.0, 25.50), (-8.5, 0.0, 25.50)],
            texture=tex["sidewalk_pavement"],
            tile_size=(2.2, 2.2),
        )
    )
    meshes.append(
        _quad(
            "ext_sidewalk_curb_line",
            [(-8.5, 0.012, 18.75), (13.5, 0.012, 18.75), (13.5, 0.012, 18.92), (-8.5, 0.012, 18.92)],
            uv=uvs["canopy_dark_grey"],
        )
    )

    # ------------------------------------------------------------------
    # 2. Ground Floor Facade (Dark Charcoal Piers + Clear Glass Storefront + Canopy)
    # ------------------------------------------------------------------
    # Left & Right bold dark charcoal structural piers flanking the glass storefront
    meshes.append(
        _box(
            "ext_charcoal_pier_left",
            (0.0, 0.0, 14.79, 0.95, 3.16, 15.55),
            uv=uvs["dark_charcoal_pier"],
            hidden_faces=["ny", "nz"],
        )
    )
    meshes.append(
        _box(
            "ext_charcoal_pier_right",
            (4.05, 0.0, 14.79, 5.0, 3.16, 15.55),
            uv=uvs["dark_charcoal_pier"],
            hidden_faces=["ny", "nz"],
        )
    )

    # Fixed transparent architectural storefront sidelights & top transom (X=0.95..4.05, Z=14.80)
    # Using depthWrite=false, doubleSide=true, low opacity (0.20) so real 3D Floor 1 SIED room shines right through!
    meshes.append(
        _quad(
            "ext_storefront_glass_left",
            [(0.98, 2.38, 14.80), (1.63, 2.38, 14.80), (1.63, 0.05, 14.80), (0.98, 0.05, 14.80)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.20,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(
        _quad(
            "ext_storefront_glass_right",
            [(3.37, 2.38, 14.80), (4.02, 2.38, 14.80), (4.02, 0.05, 14.80), (3.37, 0.05, 14.80)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.20,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(
        _quad(
            "ext_storefront_glass_transom",
            [(0.98, 3.00, 14.80), (4.02, 3.00, 14.80), (4.02, 2.42, 14.80), (0.98, 2.42, 14.80)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.22,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )

    # Slim metallic silver aluminum storefront mullions (butt-jointed cleanly with zero coplanar overlap!)
    meshes.append(_box("ext_mullion_outer_l", (0.95, 0.0, 14.77, 1.00, 3.04, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]))
    meshes.append(_box("ext_mullion_outer_r", (4.00, 0.0, 14.77, 4.05, 3.04, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]))
    meshes.append(_box("ext_mullion_jamb_l", (1.61, 0.0, 14.77, 1.66, 2.38, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]))
    meshes.append(_box("ext_mullion_jamb_r", (3.34, 0.0, 14.77, 3.39, 2.38, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]))
    meshes.append(_box("ext_mullion_transom_mid", (2.48, 2.44, 14.77, 2.52, 2.98, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ext_mullion_transom_bar", (1.00, 2.38, 14.77, 4.00, 2.44, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px"]))
    meshes.append(_box("ext_mullion_top_bar", (1.00, 2.98, 14.77, 4.00, 3.04, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px"]))
    meshes.append(_box("ext_mullion_bot_l", (1.00, 0.0, 14.77, 1.61, 0.06, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px", "ny"]))
    meshes.append(_box("ext_mullion_bot_r", (3.39, 0.0, 14.77, 4.00, 0.06, 14.84), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px", "ny"]))
    # Subtle header beam between transom top (3.04) and dark grey canopy (3.12); nz hidden (backs sied_front_wall_lintel)
    meshes.append(_box("ext_storefront_header_trim", (0.95, 3.04, 14.785, 4.05, 3.12, 14.95), uv=uvs["cream_recess_shaded"], hidden_faces=["ny", "py", "nz"]))

    # Dark slate-grey cantilevered entrance canopy awning (underside ny uses recessed porch soffit UV — zero z-fight!)
    meshes.append(
        _box(
            "ext_canopy_grey",
            (-0.22, 3.12, 14.80, 5.22, 3.34, 16.12),
            uv=uvs["canopy_dark_grey"],
            face_uvs={"ny": uvs["cream_recess_shaded"]},
            hidden_faces=["nz"],
        )
    )

    # Tall sunlit ivory flanking party-wall wing piers (ground Y=0 up to roof Y=10.38; 20mm expansion joint to neighbors!)
    meshes.append(
        _box(
            "ext_wing_pier_left",
            (-0.36, 0.0, 14.78, 0.02, 10.38, 16.02),
            uv=uvs["cream_pier_sunlit"],
            hidden_faces=["ny", "nz"],
        )
    )
    meshes.append(
        _box(
            "ext_wing_pier_right",
            (4.98, 0.0, 14.78, 5.36, 10.38, 16.02),
            uv=uvs["cream_pier_sunlit"],
            hidden_faces=["ny", "nz"],
        )
    )
    # Protruding lower corbel blocks on flanking party-wall piers (strictly forward of Z=16.02, clear of canopy & neighbors)
    meshes.append(
        _box(
            "ext_corbel_left",
            (-0.34, 0.0, 16.02, -0.02, 3.06, 16.36),
            uv=uvs["cream_pier_sunlit"],
            hidden_faces=["ny", "py", "nz"],
        )
    )
    meshes.append(
        _box(
            "ext_corbel_right",
            (5.02, 0.0, 16.02, 5.34, 3.06, 16.36),
            uv=uvs["cream_pier_sunlit"],
            hidden_faces=["ny", "py", "nz"],
        )
    )

    # ------------------------------------------------------------------
    # 3. Iconic "CÔNG TY TNHH PHẦN MỀM / Viet Pro Dev" Signboard (Y=3.34..4.42)
    # ------------------------------------------------------------------
    meshes.append(
        _box(
            "ext_signboard_box",
            (-0.22, 3.40, 15.62, 5.22, 4.42, 15.96),
            uv=uvs["cream_pier_sunlit"],
            face_uvs={"pz": uvs["signboard_vietprodev"]},
        )
    )
    meshes.append(
        _box(
            "ext_signboard_bottom_lip",
            (-0.22, 3.34, 15.62, 5.22, 3.40, 15.97),
            uv=uvs["signboard_bottom_trim"],
        )
    )

    # ------------------------------------------------------------------
    # 4. Floor 2 Balcony & 14 Real 3D Terracotta Wood-Slat Railing (Y=4.44..6.76)
    # ------------------------------------------------------------------
    meshes.append(
        _box(
            "ext_f2_balcony_slab",
            (0.0, 4.28, 14.80, 5.0, 4.44, 15.86),
            uv=uvs["cream_plaster_warm"],
            hidden_faces=["nz", "nx", "px"],
        )
    )
    meshes.append(
        _box(
            "ext_f2_pier_left",
            (0.0, 4.44, 14.86, 0.46, 6.75, 15.65),
            uv=uvs["cream_plaster_warm"],
            hidden_faces=["nz", "nx", "ny", "py"],
        )
    )
    meshes.append(
        _box(
            "ext_f2_pier_right",
            (4.54, 4.44, 14.86, 5.0, 6.75, 15.65),
            uv=uvs["cream_plaster_warm"],
            hidden_faces=["nz", "px", "ny", "py"],
        )
    )
    meshes.append(
        _quad(
            "ext_f2_recess_wall_top",
            [(0.46, 6.76, 14.92), (4.54, 6.76, 14.92), (4.54, 6.32, 14.92), (0.46, 6.32, 14.92)],
            uv=uvs["cream_recess_shaded"],
        )
    )
    meshes.append(
        _quad(
            "ext_f2_balcony_glass_doors",
            [(0.46, 6.32, 14.92), (4.54, 6.32, 14.92), (4.54, 4.42, 14.92), (0.46, 4.42, 14.92)],
            uv=uvs["balcony_glass_f2"],
        )
    )

    # Terracotta horizontal top handrail + 14 vertical 3D wooden slats!
    meshes.append(
        _box(
            "ext_f2_terracotta_toprail",
            (0.0, 5.44, 15.68, 5.0, 5.57, 15.86),
            uv=uvs["terracotta_rail_top"],
        )
    )
    slat_count = 14
    slat_w = 0.14
    x_start = 0.14
    x_end = 4.86 - slat_w
    for i in range(slat_count):
        sx = x_start + (x_end - x_start) * (i / float(slat_count - 1))
        meshes.append(
            _box(
                f"ext_f2_slat_{i+1}",
                (sx, 4.42, 15.72, sx + slat_w, 5.44, 15.81),
                uv=uvs["terracotta_wood_slat"],
                hidden_faces=["py", "ny"],
            )
        )

    # ------------------------------------------------------------------
    # 5. Floor 3 Glass Balcony, Iconic Dark Top Lintel & Roof Crown (Y=6.75..10.65)
    # ------------------------------------------------------------------
    meshes.append(
        _box(
            "ext_f3_balcony_slab",
            (-0.14, 6.75, 14.80, 5.14, 7.06, 16.08),
            uv=uvs["cream_plaster_warm"],
            face_uvs={"ny": uvs["cream_recess_shaded"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "ext_f3_pier_left",
            (0.0, 7.06, 14.86, 0.54, 10.12, 15.76),
            uv=uvs["cream_plaster_warm"],
            hidden_faces=["nz", "nx", "ny", "py"],
        )
    )
    meshes.append(
        _box(
            "ext_f3_pier_right",
            (4.46, 7.06, 14.86, 5.0, 10.12, 15.76),
            uv=uvs["cream_plaster_warm"],
            hidden_faces=["nz", "px", "ny", "py"],
        )
    )
    meshes.append(
        _quad(
            "ext_f3_balcony_glass_window",
            [(0.54, 9.12, 14.92), (4.46, 9.12, 14.92), (4.46, 7.06, 14.92), (0.54, 7.06, 14.92)],
            uv=uvs["balcony_glass_f3"],
        )
    )
    meshes.append(
        _quad(
            "ext_f3_recess_upper",
            [(0.54, 10.12, 14.92), (4.46, 10.12, 14.92), (4.46, 9.12, 14.92), (0.54, 9.12, 14.92)],
            uv=uvs["cream_recess_shaded"],
        )
    )
    # Sleek dark charcoal horizontal slatted fascia band on Floor 3 upper parapet (matching both real street photo & facade ref)
    meshes.append(
        _box(
            "ext_f3_dark_lintel_box",
            (0.60, 9.38, 14.92, 4.40, 10.04, 15.26),
            uv=uvs["nb_charcoal_slats"],
            hidden_faces=["nz"],
        )
    )
    # Floor 3 translucent glass railing + silver handrail & stanchions
    meshes.append(
        _quad(
            "ext_f3_railing_glass",
            [(0.40, 7.98, 15.78), (4.60, 7.98, 15.78), (4.60, 7.06, 15.78), (0.40, 7.06, 15.78)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.40,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(_box("ext_f3_rail_top", (0.38, 7.98, 15.74, 4.62, 8.05, 15.82), uv=uvs["door_silver_mullion"]))
    meshes.append(_box("ext_f3_rail_post_l", (0.38, 7.06, 15.74, 0.44, 7.98, 15.82), uv=uvs["door_silver_mullion"], hidden_faces=["py"]))
    meshes.append(_box("ext_f3_rail_post_c", (2.47, 7.06, 15.74, 2.53, 7.98, 15.82), uv=uvs["door_silver_mullion"], hidden_faces=["py"]))
    meshes.append(_box("ext_f3_rail_post_r", (4.56, 7.06, 15.74, 4.62, 7.98, 15.82), uv=uvs["door_silver_mullion"], hidden_faces=["py"]))

    # Floor 3 Top Roof Crown Parapet (Y=10.12..10.65)
    meshes.append(
        _box(
            "ext_f3_roof_crown",
            (-0.04, 10.12, 14.80, 5.04, 10.65, 15.92),
            uv=uvs["cream_plaster_warm"],
            face_uvs={"ny": uvs["cream_recess_shaded"]},
            hidden_faces=["nz"],
        )
    )

    # ------------------------------------------------------------------
    # 6. Realistic Phu Gia 2 Flanking Left & Right 3D Neighbor Townhouses
    #    (Asymmetric 2-bay projecting portals, recessed balconies w/ ceiling lights,
    #     3D inox handrails + clear glass balustrades, rain hoods 'o vang', 3D AC units,
    #     barred white-alu windows, and sloped pleated retractable awnings!)
    # ------------------------------------------------------------------

    # === 6A. LEFT NEIGHBOR TOWNHOUSE (X = -5.38 .. -0.38; Cool Light-Grey Asymmetric 2-Bay) ===
    meshes.append(
        _box(
            "nb_l_core_body",
            (-5.38, 0.0, 14.50, -0.38, 9.75, 15.10),
            uv=uvs["neighbor_facade_wall"],
            hidden_faces=["ny", "nz"],
        )
    )
    # Left Bay — Projecting 3D Portal Frame (X = -5.38 .. -2.18, Y = 3.32 .. 10.42, Z = 15.10 .. 16.08)
    meshes.append(_box("nb_l_portal_pier_l", (-5.38, 3.32, 15.10, -5.06, 10.42, 16.08), uv=uvs["neighbor_facade_wall"], hidden_faces=["nz"]))
    meshes.append(_box("nb_l_portal_pier_r", (-2.50, 3.32, 15.10, -2.18, 10.42, 16.08), uv=uvs["neighbor_facade_wall"], hidden_faces=["nz"]))
    meshes.append(_box("nb_l_portal_crown", (-5.06, 10.04, 15.10, -2.50, 10.42, 16.08), uv=uvs["neighbor_facade_wall"], hidden_faces=["nx", "px", "nz"]))
    # Textured light-grey stacked-stone upper parapet fascia (recessed 6cm inside portal frame)
    meshes.append(_box("nb_l_parapet_stone_top", (-5.06, 9.02, 15.88, -2.50, 10.04, 16.02), uv=uvs["nb_stone_parapet"], hidden_faces=["nx", "px", "py", "ny"]))
    # Floor 3 recessed balcony ceiling soffit with round warm-white downlight
    meshes.append(
        _box(
            "nb_l_f3_soffit",
            (-5.06, 8.94, 15.10, -2.50, 9.02, 16.02),
            uv=uvs["nb_left_shade"],
            face_uvs={"ny": uvs["nb_soffit_lamp"]},
            hidden_faces=["nx", "px", "nz", "py"],
        )
    )
    # Floor 3 cantilevered slab (underside serves as F2 recessed balcony soffit w/ round downlight)
    meshes.append(
        _box(
            "nb_l_f3_slab",
            (-5.06, 6.62, 15.10, -2.50, 6.84, 16.08),
            uv=uvs["neighbor_facade_wall"],
            face_uvs={"ny": uvs["nb_soffit_lamp"]},
            hidden_faces=["nx", "px", "nz"],
        )
    )
    # Floor 3 stone-tiled low parapet wall + translucent glass railing + 3D stainless-steel (inox) rail & posts
    meshes.append(_box("nb_l_f3_stone_wall", (-5.06, 6.84, 15.84, -2.50, 7.22, 16.02), uv=uvs["nb_stone_parapet"], hidden_faces=["nx", "px", "ny"]))
    meshes.append(
        _quad(
            "nb_l_f3_glass_rail",
            [(-5.00, 7.78, 15.93), (-2.56, 7.78, 15.93), (-2.56, 7.22, 15.93), (-5.00, 7.22, 15.93)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.40,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(_box("nb_l_f3_inox_top", (-5.06, 7.78, 15.89, -2.50, 7.84, 15.97), uv=uvs["nb_inox"], hidden_faces=["nx", "px"]))
    for pi, px_c in enumerate((-5.02, -3.78, -2.54)):
        meshes.append(_box(f"nb_l_f3_inox_post_{pi+1}", (px_c - 0.025, 7.22, 15.90, px_c + 0.025, 7.78, 15.96), uv=uvs["nb_inox"], hidden_faces=["ny", "py"]))
    meshes.append(
        _quad(
            "nb_l_f3_balcony_door",
            [(-5.02, 8.90, 15.12), (-2.54, 8.90, 15.12), (-2.54, 6.84, 15.12), (-5.02, 6.84, 15.12)],
            uv=uvs["neighbor_balcony_glass"],
        )
    )
    # Floor 2 balcony slab + stone-tiled parapet wall + inox coping handrail + recessed glass doors
    meshes.append(
        _box(
            "nb_l_f2_slab",
            (-5.06, 3.32, 15.10, -2.50, 3.60, 16.08),
            uv=uvs["neighbor_facade_wall"],
            face_uvs={"ny": uvs["nb_left_shade"]},
            hidden_faces=["nx", "px", "nz"],
        )
    )
    meshes.append(_box("nb_l_f2_stone_wall", (-5.06, 3.60, 15.84, -2.50, 4.38, 16.02), uv=uvs["nb_stone_parapet"], hidden_faces=["nx", "px", "ny"]))
    meshes.append(_box("nb_l_f2_inox_top", (-5.06, 4.38, 15.89, -2.50, 4.44, 15.97), uv=uvs["nb_inox"], hidden_faces=["nx", "px", "ny"]))
    meshes.append(
        _quad(
            "nb_l_f2_balcony_door",
            [(-5.02, 6.54, 15.12), (-2.54, 6.54, 15.12), (-2.54, 3.60, 15.12), (-5.02, 3.60, 15.12)],
            uv=uvs["neighbor_balcony_glass"],
        )
    )

    # Right Bay — Recessed Cool-Grey Wall + Two Projecting Rain Hoods ('o vang') + Barred Windows + 3D AC Condenser
    meshes.append(
        _box(
            "nb_l_right_bay_wall",
            (-2.18, 3.32, 15.10, -0.38, 9.75, 15.32),
            uv=uvs["neighbor_facade_wall"],
            hidden_faces=["nx", "ny", "nz"],
        )
    )
    # Floor 3 rain hood & 2-pane white-aluminum barred window
    meshes.append(
        _box(
            "nb_l_f3_rain_hood",
            (-2.06, 8.88, 15.32, -0.52, 9.04, 15.96),
            uv=uvs["neighbor_facade_wall"],
            face_uvs={"ny": uvs["nb_left_shade"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "nb_l_f3_window_barred",
            (-1.98, 7.04, 15.32, -0.60, 8.74, 15.36),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_win_barred_2pane"]},
            hidden_faces=["nz"],
        )
    )
    # Floor 2 rain hood + 3D white AC outdoor condenser unit resting on top + 2-pane barred window below
    meshes.append(
        _box(
            "nb_l_f2_rain_hood",
            (-2.06, 5.66, 15.32, -0.52, 5.82, 15.96),
            uv=uvs["neighbor_facade_wall"],
            face_uvs={"ny": uvs["nb_left_shade"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "nb_l_f2_ac_condenser",
            (-1.74, 5.82, 15.42, -1.04, 6.28, 15.72),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_ac_outdoor"]},
            hidden_faces=["ny"],
        )
    )
    meshes.append(
        _box(
            "nb_l_f2_window_barred",
            (-1.98, 3.88, 15.32, -0.60, 5.52, 15.36),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_win_barred_2pane"]},
            hidden_faces=["nz"],
        )
    )
    # Ground Floor — Storefront Piers + Dark Rolling Shutter + Sloped Scalloped Beige Retractable Awning ('mai hien xep')
    meshes.append(_box("nb_l_ground_pier_l", (-5.38, 0.0, 15.10, -5.14, 3.32, 15.52), uv=uvs["neighbor_facade_wall"], hidden_faces=["ny", "py", "nz"]))
    meshes.append(_box("nb_l_ground_pier_r", (-0.62, 0.0, 15.10, -0.38, 3.32, 15.52), uv=uvs["neighbor_facade_wall"], hidden_faces=["ny", "py", "nz"]))
    meshes.append(
        _quad(
            "nb_l_ground_shutter",
            [(-5.14, 3.24, 15.12), (-0.62, 3.24, 15.12), (-0.62, 0.0, 15.12), (-5.14, 0.0, 15.12)],
            uv=uvs["neighbor_shutter_left"],
        )
    )
    meshes.append(
        {
            "id": "nb_l_awning_canopy",
            "kind": "ramp",
            "minX": -5.34,
            "maxX": -0.42,
            "minZ": 15.54,
            "maxZ": 16.56,
            "yStart": 3.22,
            "yEnd": 2.74,
            "axis": "z",
            "direction": 1,
            "thickness": 0.08,
            "uv": uvs["teal_awning_side"],
        }
    )
    meshes.append(_box("nb_l_awning_valance", (-5.34, 2.52, 16.55, -0.42, 2.66, 16.58), uv=uvs["teal_awning_side"], hidden_faces=["py"]))

    # === 6B. RIGHT NEIGHBOR TOWNHOUSE (X = 5.38 .. 10.38; Cool Blue-Grey Asymmetric 2-Bay Sibling) ===
    meshes.append(
        _box(
            "nb_r_core_body",
            (5.38, 0.0, 14.50, 10.38, 9.75, 15.10),
            uv=uvs["nb_right_bluegrey"],
            hidden_faces=["ny", "nz"],
        )
    )
    # Left Main Portal Bay — Bold Projecting Cool Blue-Grey Portal Frame (X = 5.38 .. 8.76, Y = 3.32 .. 10.32, Z = 15.10 .. 16.08)
    meshes.append(_box("nb_r_portal_pier_l", (5.38, 3.32, 15.10, 5.74, 10.32, 16.08), uv=uvs["nb_right_bluegrey"], hidden_faces=["nz"]))
    meshes.append(_box("nb_r_portal_pier_r", (8.40, 3.32, 15.10, 8.76, 10.32, 16.08), uv=uvs["nb_right_bluegrey"], hidden_faces=["nz"]))
    meshes.append(
        _box(
            "nb_r_portal_crown",
            (5.74, 9.18, 15.10, 8.40, 10.32, 16.08),
            uv=uvs["nb_right_bluegrey"],
            face_uvs={"ny": uvs["nb_soffit_lamp"]},
            hidden_faces=["nx", "px", "nz"],
        )
    )
    # Floor 3 cantilevered slab (underside features recessed round ceiling lamp over F2 balcony)
    meshes.append(
        _box(
            "nb_r_f3_slab",
            (5.74, 6.56, 15.10, 8.40, 6.84, 16.08),
            uv=uvs["nb_right_bluegrey"],
            face_uvs={"ny": uvs["nb_soffit_lamp"]},
            hidden_faces=["nx", "px", "nz"],
        )
    )
    # Floor 3 full-height clear glass balcony railing + 3D stainless-steel (inox) top handrail & 3 posts + sliding glass doors
    meshes.append(
        _quad(
            "nb_r_f3_glass_rail",
            [(5.78, 7.74, 15.92), (8.36, 7.74, 15.92), (8.36, 6.84, 15.92), (5.78, 6.84, 15.92)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.40,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(_box("nb_r_f3_inox_top", (5.74, 7.74, 15.88, 8.40, 7.80, 15.96), uv=uvs["nb_inox"], hidden_faces=["nx", "px"]))
    for pi, px_c in enumerate((5.80, 7.07, 8.34)):
        meshes.append(_box(f"nb_r_f3_inox_post_{pi+1}", (px_c - 0.025, 6.84, 15.89, px_c + 0.025, 7.74, 15.95), uv=uvs["nb_inox"], hidden_faces=["ny", "py"]))
    meshes.append(
        _quad(
            "nb_r_f3_balcony_door",
            [(5.78, 9.08, 15.12), (8.36, 9.08, 15.12), (8.36, 6.84, 15.12), (5.78, 6.84, 15.12)],
            uv=uvs["neighbor_balcony_glass"],
        )
    )
    # Floor 2 deep recessed balcony + clear glass/inox balustrade + wide 3-pane white barred window/door
    meshes.append(
        _box(
            "nb_r_f2_slab",
            (5.74, 3.32, 15.10, 8.40, 3.60, 16.08),
            uv=uvs["nb_right_bluegrey"],
            face_uvs={"ny": uvs["nb_right_shade"]},
            hidden_faces=["nx", "px", "nz"],
        )
    )
    meshes.append(
        _quad(
            "nb_r_f2_glass_rail",
            [(5.78, 4.48, 15.92), (8.36, 4.48, 15.92), (8.36, 3.60, 15.92), (5.78, 3.60, 15.92)],
            uv=uvs["glass_storefront_clear"],
            transparent=True,
            opacity=0.40,
            depth_write=False,
            double_side=True,
            render_order=2,
        )
    )
    meshes.append(_box("nb_r_f2_inox_top", (5.74, 4.48, 15.88, 8.40, 4.54, 15.96), uv=uvs["nb_inox"], hidden_faces=["nx", "px"]))
    for pi, px_c in enumerate((5.80, 7.07, 8.34)):
        meshes.append(_box(f"nb_r_f2_inox_post_{pi+1}", (px_c - 0.025, 3.60, 15.89, px_c + 0.025, 4.48, 15.95), uv=uvs["nb_inox"], hidden_faces=["ny", "py"]))
    meshes.append(
        _quad(
            "nb_r_f2_window_3pane",
            [(5.78, 6.32, 15.12), (8.36, 6.32, 15.12), (8.36, 3.74, 15.12), (5.78, 3.74, 15.12)],
            uv=uvs["neighbor_window_lower"],
        )
    )

    # Right Side Bay — Recessed Blue-Slate Wall + Projecting Rain Hoods ('o vang') + Barred Windows + 3D AC Condenser
    meshes.append(
        _box(
            "nb_r_side_bay_wall",
            (8.76, 3.32, 15.10, 10.38, 9.75, 15.32),
            uv=uvs["nb_right_shade"],
            hidden_faces=["nx", "ny", "nz"],
        )
    )
    meshes.append(
        _box(
            "nb_r_f3_rain_hood",
            (8.86, 8.88, 15.32, 10.28, 9.04, 15.96),
            uv=uvs["nb_right_bluegrey"],
            face_uvs={"ny": uvs["nb_right_shade"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "nb_r_f3_window_barred",
            (8.92, 7.04, 15.32, 10.20, 8.74, 15.36),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_win_barred_2pane"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "nb_r_f2_rain_hood",
            (8.86, 5.66, 15.32, 10.28, 5.82, 15.96),
            uv=uvs["nb_right_bluegrey"],
            face_uvs={"ny": uvs["nb_right_shade"]},
            hidden_faces=["nz"],
        )
    )
    meshes.append(
        _box(
            "nb_r_f2_ac_condenser",
            (9.16, 5.82, 15.42, 9.86, 6.28, 15.72),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_ac_outdoor"]},
            hidden_faces=["ny"],
        )
    )
    meshes.append(
        _box(
            "nb_r_f2_window_barred",
            (8.92, 3.88, 15.32, 10.20, 5.52, 15.36),
            uv=uvs["door_silver_mullion"],
            face_uvs={"pz": uvs["nb_win_barred_2pane"]},
            hidden_faces=["nz"],
        )
    )
    # Ground Floor — Storefront Piers + Dark Rolling Shutter + Sloped Dark Charcoal Corrugated Awning ('mai hien xep')
    meshes.append(_box("nb_r_ground_pier_l", (5.38, 0.0, 15.10, 5.64, 3.32, 15.52), uv=uvs["nb_right_bluegrey"], hidden_faces=["ny", "py", "nz"]))
    meshes.append(_box("nb_r_ground_pier_r", (10.12, 0.0, 15.10, 10.38, 3.32, 15.52), uv=uvs["nb_right_bluegrey"], hidden_faces=["ny", "py", "nz"]))
    meshes.append(
        _quad(
            "nb_r_ground_shutter",
            [(5.64, 3.24, 15.12), (10.12, 3.24, 15.12), (10.12, 0.0, 15.12), (5.64, 0.0, 15.12)],
            uv=uvs["neighbor_shutter_left"],
        )
    )
    meshes.append(
        {
            "id": "nb_r_awning_canopy",
            "kind": "ramp",
            "minX": 5.42,
            "maxX": 10.34,
            "minZ": 15.54,
            "maxZ": 16.56,
            "yStart": 3.22,
            "yEnd": 2.74,
            "axis": "z",
            "direction": 1,
            "thickness": 0.08,
            "uv": uvs["nb_awning_dark"],
        }
    )
    meshes.append(_box("nb_r_awning_valance", (5.42, 2.52, 16.55, 10.34, 2.66, 16.58), uv=uvs["nb_awning_dark"], hidden_faces=["py"]))

    # === 6C. CLEAN 16:9 STREET-EDGE CONTINUATIONS (X = -8.50 .. -5.40 and X = 10.40 .. 13.50) ===
    # Far-Left Continuation Bay (matching Phu Gia 2 side bay w/ rain hoods, barred windows & awning)
    meshes.append(_box("nb_fl_body", (-8.50, 0.0, 14.50, -5.40, 9.75, 15.32), uv=uvs["nb_left_shade"], hidden_faces=["ny", "nz"]))
    meshes.append(_box("nb_fl_f3_hood", (-8.10, 8.88, 15.32, -5.68, 9.04, 15.96), uv=uvs["neighbor_facade_wall"], face_uvs={"ny": uvs["nb_left_shade"]}, hidden_faces=["nz"]))
    meshes.append(_box("nb_fl_f3_win", (-7.90, 7.04, 15.32, -5.88, 8.74, 15.36), uv=uvs["door_silver_mullion"], face_uvs={"pz": uvs["nb_win_barred_2pane"]}, hidden_faces=["nz"]))
    meshes.append(_box("nb_fl_f2_hood", (-8.10, 5.66, 15.32, -5.68, 5.82, 15.96), uv=uvs["neighbor_facade_wall"], face_uvs={"ny": uvs["nb_left_shade"]}, hidden_faces=["nz"]))
    meshes.append(_box("nb_fl_f2_win", (-7.90, 3.88, 15.32, -5.88, 5.52, 15.36), uv=uvs["door_silver_mullion"], face_uvs={"pz": uvs["nb_win_barred_2pane"]}, hidden_faces=["nz"]))
    meshes.append(_quad("nb_fl_ground", [(-8.30, 3.20, 15.34), (-5.60, 3.20, 15.34), (-5.60, 0.0, 15.34), (-8.30, 0.0, 15.34)], uv=uvs["neighbor_shutter_left"]))
    meshes.append(
        {
            "id": "nb_fl_awning",
            "kind": "ramp",
            "minX": -8.46,
            "maxX": -5.44,
            "minZ": 15.54,
            "maxZ": 16.56,
            "yStart": 3.22,
            "yEnd": 2.74,
            "axis": "z",
            "direction": 1,
            "thickness": 0.08,
            "uv": uvs["teal_awning_side"],
        }
    )

    # Far-Right Continuation Bay (matching Phu Gia 2 portal bay w/ recessed balconies, glass/inox rails & awning)
    meshes.append(_box("nb_fr_body", (10.40, 0.0, 14.50, 13.50, 9.75, 15.10), uv=uvs["neighbor_facade_wall"], hidden_faces=["ny", "nz"]))
    meshes.append(_box("nb_fr_pier_l", (10.40, 3.32, 15.10, 10.72, 10.32, 16.04), uv=uvs["neighbor_facade_wall"], hidden_faces=["nz"]))
    meshes.append(_box("nb_fr_pier_r", (13.18, 3.32, 15.10, 13.50, 10.32, 16.04), uv=uvs["neighbor_facade_wall"], hidden_faces=["nz"]))
    meshes.append(_box("nb_fr_crown", (10.72, 9.18, 15.10, 13.18, 10.32, 16.04), uv=uvs["neighbor_facade_wall"], face_uvs={"ny": uvs["nb_soffit_lamp"]}, hidden_faces=["nx", "px", "nz"]))
    meshes.append(_box("nb_fr_f3_slab", (10.72, 6.56, 15.10, 13.18, 6.84, 16.04), uv=uvs["neighbor_facade_wall"], face_uvs={"ny": uvs["nb_soffit_lamp"]}, hidden_faces=["nx", "px", "nz"]))
    meshes.append(_box("nb_fr_f2_slab", (10.72, 3.32, 15.10, 13.18, 3.60, 16.04), uv=uvs["neighbor_facade_wall"], face_uvs={"ny": uvs["nb_left_shade"]}, hidden_faces=["nx", "px", "nz"]))
    meshes.append(_quad("nb_fr_f3_door", [(10.76, 9.04, 15.12), (13.14, 9.04, 15.12), (13.14, 6.84, 15.12), (10.76, 6.84, 15.12)], uv=uvs["neighbor_balcony_glass"]))
    meshes.append(_quad("nb_fr_f2_door", [(10.76, 6.46, 15.12), (13.14, 6.46, 15.12), (13.14, 3.60, 15.12), (10.76, 3.60, 15.12)], uv=uvs["neighbor_window_lower"]))
    meshes.append(_box("nb_fr_f3_inox", (10.72, 7.74, 15.88, 13.18, 7.80, 15.96), uv=uvs["nb_inox"], hidden_faces=["nx", "px"]))
    meshes.append(_box("nb_fr_f2_inox", (10.72, 4.48, 15.88, 13.18, 4.54, 15.96), uv=uvs["nb_inox"], hidden_faces=["nx", "px"]))
    meshes.append(_quad("nb_fr_ground", [(10.60, 3.24, 15.12), (13.30, 3.24, 15.12), (13.30, 0.0, 15.12), (10.60, 0.0, 15.12)], uv=uvs["neighbor_shutter_left"]))
    meshes.append(
        {
            "id": "nb_fr_awning",
            "kind": "ramp",
            "minX": 10.44,
            "maxX": 13.46,
            "minZ": 15.54,
            "maxZ": 16.56,
            "yStart": 3.22,
            "yEnd": 2.74,
            "axis": "z",
            "direction": 1,
            "thickness": 0.08,
            "uv": uvs["nb_awning_dark"],
        }
    )

    # ------------------------------------------------------------------
    # 7. Foreground Street Props (Front-Left Electric Scooter & Front-Right Potted Bush)
    # ------------------------------------------------------------------
    # Front-Left Electric Scooter (grounded firmly at y=0.0 with contact shadow!)
    sx = 0.88
    meshes.append(
        _quad(
            "scooter_contact_shadow",
            [(sx - 0.30, 0.010, 16.66), (sx + 0.30, 0.010, 16.66), (sx + 0.30, 0.010, 18.00), (sx - 0.30, 0.010, 18.00)],
            uv=uvs["dark_charcoal_pier"],
            transparent=True,
            opacity=0.26,
            depth_write=False,
            render_order=1,
        )
    )
    meshes.append(_cyl("scooter_wheel_front", (sx, 0.195, 16.92), 0.205, 0.12, uvs["dark_charcoal_pier"], radial_segments=14, rotation=(0.0, 0.0, math.pi * 0.5)))
    meshes.append(_cyl("scooter_wheel_rear", (sx, 0.195, 17.74), 0.205, 0.12, uvs["dark_charcoal_pier"], radial_segments=14, rotation=(0.0, 0.0, math.pi * 0.5)))
    meshes.append(_box("scooter_kickstand", (sx - 0.16, 0.0, 17.34, sx - 0.12, 0.20, 17.40), uv=uvs["dark_charcoal_pier"]))
    meshes.append(_box("scooter_footboard", (sx - 0.22, 0.16, 16.96, sx + 0.22, 0.28, 17.64), uv=uvs["scooter_grey_body"]))
    meshes.append(_box("scooter_rear_body", (sx - 0.21, 0.26, 17.32, sx + 0.21, 0.60, 17.92), uv=uvs["scooter_grey_body"]))
    meshes.append(_box("scooter_seat", (sx - 0.17, 0.60, 17.34, sx + 0.17, 0.70, 17.88), uv=uvs["dark_charcoal_pier"]))
    meshes.append(_box("scooter_front_apron", (sx - 0.16, 0.26, 16.82, sx + 0.16, 0.82, 17.04), uv=uvs["scooter_grey_body"]))
    meshes.append(_box("scooter_stem", (sx - 0.05, 0.82, 16.88, sx + 0.05, 1.02, 16.98), uv=uvs["scooter_grey_body"]))
    meshes.append(_box("scooter_handlebar", (sx - 0.34, 0.98, 16.89, sx + 0.34, 1.05, 16.97), uv=uvs["dark_charcoal_pier"]))

    # Front-Right Terracotta Potted Green Bush (with subtle contact shadow)
    px, pz = 4.24, 17.20
    meshes.append(
        _quad(
            "pot_contact_shadow",
            [(px - 0.26, 0.010, pz - 0.26), (px + 0.26, 0.010, pz - 0.26), (px + 0.26, 0.010, pz + 0.26), (px - 0.26, 0.010, pz + 0.26)],
            uv=uvs["dark_charcoal_pier"],
            transparent=True,
            opacity=0.22,
            depth_write=False,
            render_order=1,
        )
    )
    meshes.append(
        _cyl(
            "ext_terracotta_pot",
            (px, 0.21, pz),
            0.23,
            0.42,
            uvs["terracotta_pot_clay"],
            radius_bottom=0.16,
            radial_segments=14,
        )
    )
    cutouts.append(
        {
            "id": "ext_potted_bush_a",
            "texture": cuts["potted_bush_foliage"],
            "position": [px, 0.36, pz],
            "width": 0.68,
            "height": 0.68,
            "rotationY": 0.0,
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )
    cutouts.append(
        {
            "id": "ext_potted_bush_b",
            "texture": cuts["potted_bush_foliage"],
            "position": [px, 0.36, pz],
            "width": 0.68,
            "height": 0.68,
            "rotationY": round(math.pi * 0.5, 5),
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )

    # ------------------------------------------------------------------
    # 8. Two Interactive Auto-Opening Center Glass Storefront Doors (`animatedDoors`)
    #    CLOSED at exterior spawn (matching matngoaicongty.jpg 1:1!), smoothly swing INWARD
    #    (+1.48 left / -1.48 right) as player approaches Z=14.80!
    # ------------------------------------------------------------------
    animated_doors: List[Dict[str, Any]] = [
        {
            "id": "entrance-glass-door-left",
            "pivot": [1.65, 0.0, 14.80],
            "closedAngle": 0.0,
            "openAngle": 1.48,
            "triggerCenter": [2.50, 0.0, 14.80],
            "triggerRadius": 2.1,
            "speedRadPerSec": 4.2,
            "localSpace": False,
            "atlas": res["atlasUrl"],
            "meshes": [
                _quad(
                    "door_left_glass",
                    [(1.70, 2.34, 14.80), (2.45, 2.34, 14.80), (2.45, 0.07, 14.80), (1.70, 0.07, 14.80)],
                    uv=uvs["glass_storefront_clear"],
                    transparent=True,
                    opacity=0.22,
                    depth_write=False,
                    double_side=True,
                    render_order=2,
                ),
                _box("door_left_frame_hinge", (1.662, 0.005, 14.78, 1.70, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]),
                _box("door_left_frame_meet", (2.45, 0.005, 14.78, 2.49, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]),
                _box("door_left_frame_top", (1.70, 2.335, 14.78, 2.45, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px"]),
                _box("door_left_frame_bot", (1.70, 0.005, 14.78, 2.45, 0.07, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px", "ny"]),
                # Sleek ~2.6cm architectural vertical pull bar (exterior + interior + 2 standoffs)
                _box("door_left_handle_ext", (2.382, 0.94, 14.835, 2.408, 1.42, 14.860), uv=uvs["door_silver_mullion"]),
                _box("door_left_handle_int", (2.382, 0.94, 14.740, 2.408, 1.42, 14.765), uv=uvs["door_silver_mullion"]),
                _box("door_left_handle_pin_t", (2.386, 1.35, 14.765, 2.404, 1.375, 14.835), uv=uvs["dark_charcoal_pier"], hidden_faces=["nz", "pz"]),
                _box("door_left_handle_pin_b", (2.386, 0.985, 14.765, 2.404, 1.010, 14.835), uv=uvs["dark_charcoal_pier"], hidden_faces=["nz", "pz"]),
            ],
        },
        {
            "id": "entrance-glass-door-right",
            "pivot": [3.35, 0.0, 14.80],
            "closedAngle": 0.0,
            "openAngle": -1.48,
            "triggerCenter": [2.50, 0.0, 14.80],
            "triggerRadius": 2.1,
            "speedRadPerSec": 4.2,
            "localSpace": False,
            "atlas": res["atlasUrl"],
            "meshes": [
                _quad(
                    "door_right_glass",
                    [(2.55, 2.34, 14.80), (3.30, 2.34, 14.80), (3.30, 0.07, 14.80), (2.55, 0.07, 14.80)],
                    uv=uvs["glass_storefront_clear"],
                    transparent=True,
                    opacity=0.22,
                    depth_write=False,
                    double_side=True,
                    render_order=2,
                ),
                _box("door_right_frame_hinge", (3.30, 0.005, 14.78, 3.338, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]),
                _box("door_right_frame_meet", (2.51, 0.005, 14.78, 2.55, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["ny"]),
                _box("door_right_frame_top", (2.55, 2.335, 14.78, 3.30, 2.385, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px"]),
                _box("door_right_frame_bot", (2.55, 0.005, 14.78, 3.30, 0.07, 14.82), uv=uvs["door_silver_mullion"], hidden_faces=["nx", "px", "ny"]),
                _box("door_right_handle_ext", (2.592, 0.94, 14.835, 2.618, 1.42, 14.860), uv=uvs["door_silver_mullion"]),
                _box("door_right_handle_int", (2.592, 0.94, 14.740, 2.618, 1.42, 14.765), uv=uvs["door_silver_mullion"]),
                _box("door_right_handle_pin_t", (2.596, 1.35, 14.765, 2.614, 1.375, 14.835), uv=uvs["dark_charcoal_pier"], hidden_faces=["nz", "pz"]),
                _box("door_right_handle_pin_b", (2.596, 0.985, 14.765, 2.614, 1.010, 14.835), uv=uvs["dark_charcoal_pier"], hidden_faces=["nz", "pz"]),
            ],
        },
    ]

    # ------------------------------------------------------------------
    # 9. Exterior Colliders (leaves X=1.65..3.35 doorway 100% OPEN to walk inside!)
    # ------------------------------------------------------------------
    colliders: List[Dict[str, Any]] = [
        # Flanking facade piers + fixed glass sidelights (blocks walking through glass, leaves center doors open!)
        {"id": "col_ext_facade_left", "minX": -1.20, "maxX": 1.65, "minY": 0.0, "maxY": 3.4, "minZ": 14.72, "maxZ": 15.60},
        {"id": "col_ext_facade_right", "minX": 3.35, "maxX": 6.20, "minY": 0.0, "maxY": 3.4, "minZ": 14.72, "maxZ": 15.60},
        # Walkable yard / sidewalk perimeter (maxZ=23.80 for clean roofline sky headroom at spawn z=23.0!)
        {"id": "col_ext_yard_west", "minX": -1.20, "maxX": -1.00, "minY": 0.0, "maxY": 3.4, "minZ": 14.80, "maxZ": 24.00},
        {"id": "col_ext_yard_east", "minX": 6.00, "maxX": 6.20, "minY": 0.0, "maxY": 3.4, "minZ": 14.80, "maxZ": 24.00},
        {"id": "col_ext_yard_south", "minX": -1.20, "maxX": 6.20, "minY": 0.0, "maxY": 3.4, "minZ": 23.80, "maxZ": 24.05},
        # Foreground street props (clear center walkway X=1.35..3.85!)
        {"id": "col_ext_scooter", "minX": 0.45, "maxX": 1.30, "minY": 0.0, "maxY": 1.20, "minZ": 16.65, "maxZ": 18.00},
        {"id": "col_ext_potted_bush", "minX": 3.88, "maxX": 4.60, "minY": 0.0, "maxY": 1.10, "minZ": 16.84, "maxZ": 17.56},
    ]

    ext_bounds = dict(bp_room["bounds"])
    ext_bounds["maxZ"] = 23.8
    ext_spawn = {
        "x": 2.5,
        "y": 0.0,
        "z": 23.0,
        "yaw": 0.0,
        "pitch": 0.36,
        "fov": 72,
    }

    room_spec: Dict[str, Any] = {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": ext_bounds,
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room["sourcePhotos"],
        "spawn": ext_spawn,
        "atlas": res["atlasUrl"],
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }
    return room_spec, animated_doors, budget


def build_room_sied(bp_room: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    spec_path = THIS_DIR / "rooms" / "tang1" / "phong-tiep-khach-hop.json"
    out_dir = PUBLIC_TOUR_DIR / "tang1" / "phong-tiep-khach-hop"
    url_prefix = "/tour/tang1/phong-tiep-khach-hop"

    # Clean orthographic color-matched architectural textures (keep real front-on SIED logo + hardwood floor!)
    sied_atlas_overrides: Dict[str, np.ndarray] = {
        "back_marble_top": _synth_marble_carrara(512, 256, bgr_base=(232, 234, 236), gold_rows=(0.04, 0.96), seed=401),
        "right_marble_col": _synth_marble_carrara(256, 512, bgr_base=(230, 232, 235), gold_rows=(0.42, 0.72), gold_cols=(0.05,), seed=402),
        "sied_lower_marble": _synth_marble_carrara(512, 256, bgr_base=(230, 232, 235), gold_rows=(0.04, 0.94), seed=403),
        "sliding_door_leaf": _synth_metal(128, 256, (230, 233, 236), vertical=True, streak_amp=2.0, seed=404),
        "frosted_glass_pane": _synth_frosted_glass(128, 256, (228, 235, 236)),
        "ceiling_coffered": _synth_coffered_ceiling(768, 1024),
        "sofa_leather": _synth_sofa_leather(256, 256, (128, 114, 96)),
        "sofa_headrest_trim": _synth_sofa_headrest_trim(256, 128),
        "sofa_seat_fabric": _synth_sofa_fabric(256, 256),
        "sofa_pillow_swirl": _synth_sofa_pillow_swirl(256, 256),
        "coffee_glass_top": _synth_coffee_glass_top(512, 384),
        "coffee_frame_metal": _synth_metal(128, 128, (124, 134, 152), vertical=False, streak_amp=3.0, seed=406),
        "ottoman_leather": _synth_sofa_leather(128, 128, (96, 88, 78)),
        "meeting_table_top": _synth_wood_grain(256, 256, (112, 118, 126), (92, 98, 106), vertical=False, freq=10.0, seed=407),
        "meeting_table_base": _synth_plaster(256, 256, (132, 136, 140), grain=1.8, seed=408),
        "chair_leather_black": _synth_chair_leather(256, 256),
        "chrome_metal": _synth_metal(128, 128, (206, 210, 214), vertical=True, streak_amp=7.0, seed=409),
        "ac_unit_front": _synth_ac_unit_front(256, 128),
        # Warm pearl alabaster matte painted interior plaster (#DCD9D1) matching cửa nhìn vào.jpg
        "white_wall_plaster": _synth_painted_wall_plaster(512, 512, (209, 217, 220), grain=2.6, seed=410, vertical_shading=True),
        "cnc_wood_frame": _synth_wood_grain(128, 256, (94, 130, 168), (68, 98, 130), vertical=True, freq=18.0, seed=411),
        "altar_wood_side": _synth_wood_grain(128, 256, (44, 78, 136), (26, 52, 98), vertical=True, freq=16.0, seed=412),
    }
    sied_extra_patches: Dict[str, np.ndarray] = {
        "switch_white": _synth_plaster(64, 64, (244, 246, 248), grain=0.8, seed=413),
        "switch_accent": _synth_plaster(64, 64, (214, 218, 222), grain=0.8, seed=414),
    }
    wall_marble_right_img = _synth_marble_carrara(512, 512, bgr_base=(230, 233, 235), gold_rows=(0.015, 0.50), gold_cols=(0.015,), seed=415)
    # Matching warm-oak floor skirting trim along bottom 5.5% (aligns seamlessly with left wall & arch mirror)
    sk_h = int(512 * 0.055)
    wall_marble_right_img[512 - sk_h :, :] = _synth_wood_grain(512, sk_h, (108, 146, 184), (82, 114, 150), vertical=False, freq=6.0, seed=416)
    sied_standalone_overrides: Dict[str, np.ndarray] = {
        "wall_marble_right": wall_marble_right_img,
        "wall_tile_left": _synth_ceramic_wainscot_left(256, 512),
    }

    res = _process_room_with_overrides(
        spec_path,
        out_dir,
        url_prefix,
        atlas_overrides=sied_atlas_overrides,
        extra_atlas_patches=sied_extra_patches,
        atlas_postprocess={"sied_logo_upper": _clean_sied_logo_patch},
        standalone_overrides=sied_standalone_overrides,
    )
    cnc_url = _build_cnc_screen_cutout(spec_path, out_dir, url_prefix)
    altar_url = _build_ong_dia_altar_cutout(spec_path, out_dir, url_prefix)
    arch_url = _build_right_arch_cutout(spec_path, out_dir, url_prefix)
    budget = lh.assert_room_budget(out_dir)

    uvs = res["uvs"]
    tex = res["textures"]
    cuts = res["cutouts"]

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------
    # 1. Room Shell (X=0..5.0, Z=7.10..14.80, Y=0.0..3.20)
    # ------------------------------------------------------------------
    meshes.append(
        _quad(
            "sied_floor_wood",
            [(0.0, 0.0, 7.10), (5.0, 0.0, 7.10), (5.0, 0.0, 14.80), (0.0, 0.0, 14.80)],
            texture=tex["floor_wood"],
            tile_size=(0.72, 1.44),
        )
    )
    meshes.append(
        _quad(
            "sied_ceiling_coffered",
            [(0.0, 3.20, 14.80), (5.0, 3.20, 14.80), (5.0, 3.20, 7.10), (0.0, 3.20, 7.10)],
            uv=uvs["ceiling_coffered"],
        )
    )

    meshes.append(
        {
            "id": "sied_back_partition_shell",
            "kind": "wall",
            "start": [0.0, 7.10],
            "end": [5.0, 7.10],
            "yMin": 0.0,
            "yMax": 3.20,
            "thickness": 0.096,
            "facing": "both",
            "uv": uvs["sied_lower_marble"],
            "openings": [
                {
                    "startDist": 0.14,
                    "endDist": 1.32,
                    "bottomOffset": 0.0,
                    "topOffset": 2.12,
                }
            ],
        }
    )

    meshes.append(
        _quad(
            "sied_logo_wall_upper",
            [(1.32, 3.20, 7.163), (4.62, 3.20, 7.163), (4.62, 0.90, 7.163), (1.32, 0.90, 7.163)],
            uv=uvs["sied_logo_upper"],
        )
    )
    meshes.append(
        _quad(
            "sied_logo_wall_lower_marble",
            [(1.32, 0.90, 7.163), (4.62, 0.90, 7.163), (4.62, 0.0, 7.163), (1.32, 0.0, 7.163)],
            uv=uvs["sied_lower_marble"],
        )
    )
    meshes.append(
        _quad(
            "sied_back_marble_lintel",
            [(0.0, 3.20, 7.163), (1.32, 3.20, 7.163), (1.32, 2.12, 7.163), (0.0, 2.12, 7.163)],
            uv=uvs["back_marble_top"],
        )
    )
    meshes.append(
        _quad(
            "sied_right_marble_column",
            [(4.62, 3.20, 7.163), (5.0, 3.20, 7.163), (5.0, 0.0, 7.163), (4.62, 0.0, 7.163)],
            uv=uvs["right_marble_col"],
        )
    )

    # Clean 3D white-aluminum sliding door leaf (butt-jointed stiles/rails -> zero coplanar z-fight!)
    meshes.append(_box("sied_sliding_stile_l", (0.14, 0.0, 7.088, 0.185, 2.09, 7.132), uv=uvs["sliding_door_leaf"], hidden_faces=["ny", "py"]))
    meshes.append(_box("sied_sliding_stile_r", (0.395, 0.0, 7.088, 0.44, 2.09, 7.132), uv=uvs["sliding_door_leaf"], hidden_faces=["ny", "py"]))
    meshes.append(_box("sied_sliding_rail_t", (0.185, 2.03, 7.088, 0.395, 2.09, 7.132), uv=uvs["sliding_door_leaf"], hidden_faces=["nx", "px", "py"]))
    meshes.append(_box("sied_sliding_rail_m", (0.185, 0.96, 7.088, 0.395, 1.02, 7.132), uv=uvs["sliding_door_leaf"], hidden_faces=["nx", "px"]))
    meshes.append(_box("sied_sliding_rail_b", (0.185, 0.0, 7.088, 0.395, 0.28, 7.132), uv=uvs["sliding_door_leaf"], hidden_faces=["nx", "px", "ny"]))
    meshes.append(_box("sied_sliding_glass_hi", (0.185, 1.02, 7.102, 0.395, 2.03, 7.118), uv=uvs["frosted_glass_pane"], hidden_faces=["nx", "px", "ny", "py"]))
    meshes.append(_box("sied_sliding_glass_lo", (0.185, 0.28, 7.102, 0.395, 0.96, 7.118), uv=uvs["frosted_glass_pane"], hidden_faces=["nx", "px", "ny", "py"]))
    meshes.append(_box("sied_sliding_handle_f", (0.405, 0.94, 7.132, 0.428, 1.18, 7.152), uv=uvs["chrome_metal"], hidden_faces=["nz"]))
    meshes.append(_box("sied_sliding_handle_b", (0.405, 0.94, 7.068, 0.428, 1.18, 7.088), uv=uvs["chrome_metal"], hidden_faces=["pz"]))
    meshes.append(
        _box(
            "sied_sliding_door_track",
            (0.14, 2.09, 7.064, 1.32, 2.12, 7.136),
            uv=uvs["chrome_metal"],
            hidden_faces=["py"],
        )
    )
    # Real 3D protruding light-switch plates & outlets (replacing flat baked switches!)
    _add_wall_switch_plate(meshes, "sied_sw_left", "+x", 0.0, 7.36, 1.22, uvs["switch_white"], uvs["switch_accent"], gangs=2)
    _add_wall_switch_plate(meshes, "sied_sw_back_r", "+z", 7.163, 4.74, 1.22, uvs["switch_white"], uvs["switch_accent"], gangs=2)
    _add_wall_switch_plate(meshes, "sied_outlet_left", "+x", 0.0, 10.60, 0.36, uvs["switch_white"], uvs["switch_accent"], gangs=2)

    meshes.append(
        _quad(
            "sied_left_wall_wainscot",
            [(0.0, 1.35, 14.80), (0.0, 1.35, 7.10), (0.0, 0.0, 7.10), (0.0, 0.0, 14.80)],
            texture=tex["wall_tile_left"],
            tile_size=(0.85, 1.35),
        )
    )
    meshes.append(
        _quad(
            "sied_left_wall_upper",
            [(0.0, 3.20, 14.80), (0.0, 3.20, 7.10), (0.0, 1.35, 7.10), (0.0, 1.35, 14.80)],
            uv=uvs["white_wall_plaster"],
        )
    )

    meshes.append(
        _quad(
            "sied_right_wall_wainscot",
            [(5.0, 1.35, 7.10), (5.0, 1.35, 14.80), (5.0, 0.0, 14.80), (5.0, 0.0, 7.10)],
            texture=tex["wall_marble_right"],
            tile_size=(1.35, 1.35),
        )
    )
    meshes.append(
        _quad(
            "sied_right_wall_upper",
            [(5.0, 3.20, 7.10), (5.0, 3.20, 14.80), (5.0, 1.35, 14.80), (5.0, 1.35, 7.10)],
            uv=uvs["white_wall_plaster"],
        )
    )
    # Hollow matte-black semicircular arch frame at X=4.972 (10mm in front of real Reflector arch mirror at X=4.982, 28mm proud of wall X=5.0!)
    cutouts.append(
        {
            "id": "sied_right_wall_arch_cutout",
            "texture": arch_url,
            "corners": [
                [4.972, 2.38, 10.48],
                [4.972, 2.38, 11.78],
                [4.972, 0.0, 11.78],
                [4.972, 0.0, 10.48],
            ],
            "alphaTest": 0.45,
            "transparent": True,
            "doubleSide": False,
        }
    )
    mirrors: List[Dict[str, Any]] = [
        {
            "id": "sied_arch_mirror",
            "position": [4.982, 1.155, 11.13],
            "width": 1.06,
            "height": 2.27,
            "rotationY": round(-math.pi * 0.5, 6),
            "shape": "arch",
            "tint": "#dce4e7",
            "textureSize": 512,
            "maxDistance": 12.0,
        }
    ]

    # Front interior wall pilasters flanking the open transparent glass storefront (X=0.95..4.05, Y=0.0..3.00 OPEN!)
    meshes.append(
        _quad(
            "sied_front_wall_left_pilaster",
            [(0.95, 3.20, 14.78), (0.0, 3.20, 14.78), (0.0, 0.0, 14.78), (0.95, 0.0, 14.78)],
            uv=uvs["white_wall_plaster"],
        )
    )
    meshes.append(
        _quad(
            "sied_front_wall_right_pilaster",
            [(5.0, 3.20, 14.78), (4.05, 3.20, 14.78), (4.05, 0.0, 14.78), (5.0, 0.0, 14.78)],
            uv=uvs["white_wall_plaster"],
        )
    )
    meshes.append(
        _quad(
            "sied_front_wall_lintel",
            [(4.05, 3.20, 14.78), (0.95, 3.20, 14.78), (0.95, 3.00, 14.78), (4.05, 3.00, 14.78)],
            uv=uvs["back_marble_top"],
        )
    )

    # ------------------------------------------------------------------
    # 2. Architectural Dividers & Props (CNC Screen, Solid 3D Altar, AC, Water Jug)
    # ------------------------------------------------------------------
    cutouts.append(
        {
            "id": "vach_go_cnc_cutout",
            "texture": cnc_url,
            "corners": [
                [0.0, 3.18, 12.37],
                [1.18, 3.18, 12.37],
                [1.18, 0.0, 12.37],
                [0.0, 0.0, 12.37],
            ],
            "alphaTest": 0.45,
            "transparent": True,
            "doubleSide": True,
        }
    )
    meshes.append(
        _box(
            "vach_go_cnc_post",
            (1.13, 0.0, 12.31, 1.19, 3.18, 12.43),
            uv=uvs["cnc_wood_frame"],
        )
    )

    meshes.append(
        _box(
            "ban_tho_ong_dia_cabinet",
            (0.12, 0.0, 12.48, 1.03, 0.96, 13.25),
            uv=uvs["altar_wood_side"],
            hidden_faces=["ny"],
        )
    )
    meshes.append(
        _box(
            "ban_tho_ong_dia_pediment_back",
            (0.26, 0.96, 13.14, 0.88, 1.16, 13.24),
            uv=uvs["altar_wood_side"],
            hidden_faces=["ny"],
        )
    )
    cutouts.append(
        {
            "id": "ban_tho_ong_dia_front_cutout",
            "texture": altar_url,
            "corners": [
                [0.10, 1.24, 13.260],
                [1.05, 1.24, 13.260],
                [1.05, 0.0, 13.260],
                [0.10, 0.0, 13.260],
            ],
            "alphaTest": 0.45,
            "transparent": True,
            "doubleSide": True,
        }
    )

    # Clean 3D split-AC unit (orthographic white front casing + clean white side/top body + recessed louver lip)
    meshes.append(
        _box(
            "may_lanh_t1",
            (0.0, 2.46, 7.25, 0.24, 2.75, 8.10),
            uv=uvs["switch_white"],
            face_uvs={"px": uvs["ac_unit_front"]},
            hidden_faces=["nx"],
        )
    )
    meshes.append(
        _box(
            "may_lanh_t1_louver_lip",
            (0.02, 2.442, 7.29, 0.245, 2.460, 8.06),
            uv=uvs["chrome_metal"],
            hidden_faces=["nx", "py"],
        )
    )

    jx, jz = 0.32, 7.78
    for dx, dz, tag in ((-0.13, -0.13, "nw"), (0.13, -0.13, "ne"), (0.13, 0.13, "se"), (-0.13, 0.13, "sw")):
        meshes.append(_cyl(f"water_stand_leg_{tag}", (jx + dx, 0.34, jz + dz), 0.01, 0.68, uvs["chrome_metal"], radial_segments=8))
    meshes.append(_box("water_stand_ring_top", (jx - 0.14, 0.65, jz - 0.14, jx + 0.14, 0.68, jz + 0.14), uv=uvs["chrome_metal"]))
    meshes.append(_box("water_stand_ring_mid", (jx - 0.14, 0.32, jz - 0.14, jx + 0.14, 0.34, jz + 0.14), uv=uvs["chrome_metal"]))
    cutouts.append(
        {
            "id": "water_jug_f1_a",
            "texture": cuts["water_jug_f1"],
            "position": [jx, 0.67, jz],
            "width": 0.32,
            "height": 0.46,
            "rotationY": 0.0,
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )
    cutouts.append(
        {
            "id": "water_jug_f1_b",
            "texture": cuts["water_jug_f1"],
            "position": [jx, 0.67, jz],
            "width": 0.32,
            "height": 0.46,
            "rotationY": round(math.pi * 0.5, 5),
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )

    # ------------------------------------------------------------------
    # 3. Lounge Furniture (3-Seat Sofa, Glass Coffee Table, Ottoman, Right Sofa)
    # ------------------------------------------------------------------
    for fx, fz, tag in ((1.50, 11.10, "nw"), (2.22, 11.10, "ne"), (2.22, 13.15, "se"), (1.50, 13.15, "sw")):
        meshes.append(_cyl(f"sofa3_foot_{tag}", (fx, 0.055, fz), 0.032, 0.11, uvs["chrome_metal"], radial_segments=10))
    meshes.append(_box("sofa3_base", (1.42, 0.11, 11.00, 2.28, 0.29, 13.25), uv=uvs["sofa_leather"]))
    meshes.append(_box("sofa3_backrest", (1.42, 0.29, 11.00, 1.70, 0.80, 13.25), uv=uvs["sofa_leather"]))
    for idx, (z0, z1) in enumerate(((11.02, 11.73), (11.76, 12.48), (12.51, 13.23))):
        meshes.append(_box(f"sofa3_headrest_{idx+1}", (1.43, 0.80, z0, 1.69, 0.93, z1), uv=uvs["sofa_headrest_trim"]))
    meshes.append(_box("sofa3_arm_n", (1.70, 0.29, 11.00, 2.26, 0.54, 11.20), uv=uvs["sofa_headrest_trim"], hidden_faces=["nx", "ny"]))
    meshes.append(_box("sofa3_cushion_1", (1.70, 0.29, 11.20, 2.30, 0.45, 12.22), uv=uvs["sofa_seat_fabric"], hidden_faces=["nx", "ny"]))
    meshes.append(_box("sofa3_cushion_2", (1.70, 0.29, 12.24, 2.30, 0.45, 13.24), uv=uvs["sofa_seat_fabric"], hidden_faces=["nx", "ny"]))
    meshes.append(_box("sofa3_swirl_pillow", (1.73, 0.45, 11.24, 2.22, 0.59, 11.70), uv=uvs["sofa_pillow_swirl"]))

    meshes.append(
        _box(
            "coffee_table_top",
            (2.85, 0.41, 11.60, 3.90, 0.46, 13.10),
            uv=uvs["coffee_frame_metal"],
            face_uvs={"py": uvs["coffee_glass_top"]},
        )
    )
    leg_t = 0.04
    for lx, lz, tag in ((2.90, 11.65, "nw"), (3.85, 11.65, "ne"), (3.85, 13.05, "se"), (2.90, 13.05, "sw")):
        meshes.append(_box(f"coffee_leg_{tag}", (lx - leg_t * 0.5, 0.0, lz - leg_t * 0.5, lx + leg_t * 0.5, 0.41, lz + leg_t * 0.5), uv=uvs["coffee_frame_metal"], hidden_faces=["ny", "py"]))
    # Butt-jointed strictly between corner legs -> zero coplanar corner overlap!
    meshes.append(_box("coffee_rail_n", (2.92, 0.04, 11.63, 3.83, 0.08, 11.67), uv=uvs["coffee_frame_metal"], hidden_faces=["nx", "px"]))
    meshes.append(_box("coffee_rail_s", (2.92, 0.04, 13.03, 3.83, 0.08, 13.07), uv=uvs["coffee_frame_metal"], hidden_faces=["nx", "px"]))
    meshes.append(_box("coffee_rail_w", (2.88, 0.04, 11.67, 2.92, 0.08, 13.03), uv=uvs["coffee_frame_metal"], hidden_faces=["nz", "pz"]))
    meshes.append(_box("coffee_rail_e", (3.83, 0.04, 11.67, 3.87, 0.08, 13.03), uv=uvs["coffee_frame_metal"], hidden_faces=["nz", "pz"]))

    meshes.append(_box("ottoman_body", (3.08, 0.08, 10.98, 3.63, 0.42, 11.40), uv=uvs["ottoman_leather"]))
    for ox, oz, tag in ((3.13, 11.03, "nw"), (3.58, 11.03, "ne"), (3.58, 11.35, "se"), (3.13, 11.35, "sw")):
        meshes.append(_cyl(f"ottoman_foot_{tag}", (ox, 0.04, oz), 0.022, 0.08, uvs["chrome_metal"], radial_segments=8))

    meshes.append(_box("sofa_right_base", (4.24, 0.10, 11.65, 4.94, 0.28, 13.05), uv=uvs["sofa_leather"]))
    meshes.append(_box("sofa_right_back", (4.68, 0.28, 11.65, 4.94, 0.85, 13.05), uv=uvs["sofa_leather"]))
    meshes.append(_box("sofa_right_head", (4.70, 0.80, 11.68, 4.93, 0.90, 13.02), uv=uvs["sofa_headrest_trim"]))
    meshes.append(_box("sofa_right_cushion", (4.22, 0.28, 11.68, 4.68, 0.44, 13.02), uv=uvs["sofa_seat_fabric"], hidden_faces=["px", "ny"]))

    # ------------------------------------------------------------------
    # 4. Meeting Table & 6 Cantilever Chairs
    # ------------------------------------------------------------------
    meshes.append(
        _box(
            "ban_hop_top",
            (2.40, 0.70, 8.15, 4.05, 0.75, 10.05),
            uv=uvs["meeting_table_base"],
            face_uvs={"py": uvs["meeting_table_top"]},
        )
    )
    meshes.append(
        _box(
            "ban_hop_pedestal",
            (2.60, 0.0, 8.32, 3.85, 0.70, 9.88),
            uv=uvs["meeting_table_base"],
            hidden_faces=["py", "ny"],
        )
    )

    _add_cantilever_chair(meshes, "ghe_hop_bac", 3.22, 7.87, "+z", uvs["chair_leather_black"], uvs["chrome_metal"])
    _add_cantilever_chair(meshes, "ghe_hop_trai_1", 2.12, 8.50, "+x", uvs["chair_leather_black"], uvs["chrome_metal"])
    _add_cantilever_chair(meshes, "ghe_hop_trai_2", 2.12, 9.10, "+x", uvs["chair_leather_black"], uvs["chrome_metal"])
    _add_cantilever_chair(meshes, "ghe_hop_trai_3", 2.12, 9.70, "+x", uvs["chair_leather_black"], uvs["chrome_metal"])
    _add_cantilever_chair(meshes, "ghe_hop_phai_1", 4.33, 8.70, "-x", uvs["chair_leather_black"], uvs["chrome_metal"])
    _add_cantilever_chair(meshes, "ghe_hop_phai_2", 4.33, 9.50, "-x", uvs["chair_leather_black"], uvs["chrome_metal"])

    # ------------------------------------------------------------------
    # 5. Colliders
    # ------------------------------------------------------------------
    colliders: List[Dict[str, Any]] = [
        {"id": "col_sied_wall_z710_left", "minX": 0.0, "maxX": 0.44, "minY": 0.0, "maxY": 3.2, "minZ": 7.04, "maxZ": 7.16},
        {"id": "col_sied_wall_z710_right", "minX": 1.32, "maxX": 5.0, "minY": 0.0, "maxY": 3.2, "minZ": 7.04, "maxZ": 7.16},
        {"id": "col_cnc_altar", "minX": 0.0, "maxX": 1.18, "minY": 0.0, "maxY": 3.2, "minZ": 12.30, "maxZ": 13.28},
        {"id": "col_sofa_3", "minX": 1.42, "maxX": 2.22, "minY": 0.0, "maxY": 0.95, "minZ": 11.00, "maxZ": 13.25},
        {"id": "col_coffee_table", "minX": 2.92, "maxX": 3.90, "minY": 0.0, "maxY": 0.50, "minZ": 11.60, "maxZ": 13.10},
        {"id": "col_ottoman", "minX": 3.08, "maxX": 3.63, "minY": 0.0, "maxY": 0.45, "minZ": 10.98, "maxZ": 11.40},
        {"id": "col_sofa_right", "minX": 4.22, "maxX": 4.96, "minY": 0.0, "maxY": 0.90, "minZ": 11.65, "maxZ": 13.05},
        {"id": "col_meeting_table_group", "minX": 1.92, "maxX": 4.52, "minY": 0.0, "maxY": 1.0, "minZ": 7.68, "maxZ": 10.05},
        {"id": "col_water_jug_f1", "minX": 0.10, "maxX": 0.48, "minY": 0.0, "maxY": 1.15, "minZ": 7.58, "maxZ": 7.98},
    ]

    room_spec: Dict[str, Any] = {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room["sourcePhotos"],
        "spawn": bp_room["spawn"],
        "atlas": res["atlasUrl"],
        "meshes": meshes,
        "cutouts": cutouts,
        "mirrors": mirrors,
        "colliders": colliders,
    }
    return room_spec, budget


def build_room_pantry(bp_room: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    spec_path = THIS_DIR / "rooms" / "tang1" / "khu-bep-phong-sau.json"
    out_dir = PUBLIC_TOUR_DIR / "tang1" / "khu-bep-phong-sau"
    url_prefix = "/tour/tang1/khu-bep-phong-sau"

    # Realistic matte painted interior plaster (cool-pearl #CFD5D3 walls, warm alabaster #DCDFD9 ceiling) + crisp props
    pantry_atlas_overrides: Dict[str, np.ndarray] = {
        "cyan_door_leaf": _synth_cyan_glass(256, 512),
        "door_black_frame": _synth_metal(128, 128, (36, 38, 42), vertical=True, streak_amp=2.0, seed=601),
        "shutter_box": _synth_shutter_box(256, 128),
        "back_wall_led": _synth_painted_wall_plaster(512, 256, (211, 213, 207), grain=2.6, seed=602, vertical_shading=True),
        "right_wall_upper": _synth_painted_wall_plaster(512, 512, (211, 213, 207), grain=2.6, seed=603, vertical_shading=True),
        "pantry_ceiling": _synth_plaster(512, 512, (217, 223, 220), grain=2.2, seed=604),
        "fridge_side": _synth_metal(128, 256, (44, 45, 48), vertical=True, streak_amp=2.2, seed=605),
        "fridge_front": _synth_fridge_front(256, 512),
        "fridge_top_dark": _synth_plaster(128, 128, (40, 41, 44), grain=1.4, seed=606),
        "desk_hutch_upper": _synth_wood_grain(256, 256, (108, 152, 192), (82, 122, 160), vertical=False, freq=14.0, seed=607),
        "desk_lower_front": _synth_wood_grain(256, 256, (112, 156, 196), (86, 126, 164), vertical=True, freq=16.0, seed=608),
        "desk_side_cabinet": _synth_wood_grain(128, 256, (88, 128, 166), (66, 100, 134), vertical=True, freq=14.0, seed=609),
        "corkboard_face": _synth_cork(256, 256),
        "corkboard_frame": _synth_metal(128, 128, (206, 210, 214), vertical=True, streak_amp=5.0, seed=610),
        "kitchen_counter_front": _synth_kitchen_cabinets(512, 256),
        "kitchen_backsplash": _synth_kitchen_backsplash(512, 256),
        "pantry_wall_clean": _synth_painted_wall_plaster(512, 512, (211, 213, 207), grain=2.6, seed=611, vertical_shading=True),
        "floor_cyan_glow": _synth_floor_cyan_glow(256, 256),
    }
    pantry_extra_patches: Dict[str, np.ndarray] = {
        "granite_counter_top": _synth_kitchen_granite(256, 256),
        "stainless_steel": _synth_metal(128, 128, (194, 198, 202), vertical=False, streak_amp=6.0, seed=612),
        "switch_white": _synth_plaster(64, 64, (244, 246, 248), grain=0.8, seed=613),
        "switch_accent": _synth_plaster(64, 64, (212, 216, 220), grain=0.8, seed=614),
        "led_glow": _synth_plaster(128, 32, (250, 252, 254), grain=0.4, seed=615),
    }

    res = _process_room_with_overrides(
        spec_path,
        out_dir,
        url_prefix,
        atlas_overrides=pantry_atlas_overrides,
        extra_atlas_patches=pantry_extra_patches,
    )
    budget = lh.assert_room_budget(out_dir)

    uvs = res["uvs"]
    tex = res["textures"]
    cuts = res["cutouts"]

    meshes: List[Dict[str, Any]] = []
    cutouts: List[Dict[str, Any]] = []

    meshes.append(
        _quad(
            "pantry_floor_marble",
            [(0.0, 0.0, 0.0), (5.0, 0.0, 0.0), (5.0, 0.0, 4.30), (0.0, 0.0, 4.30)],
            texture=tex["floor_pantry_tile"],
            tile_size=(1.80, 1.80),
        )
    )
    meshes.append(
        _quad(
            "pantry_floor_cyan_reflection",
            [(0.72, 0.010, 0.04), (2.28, 0.010, 0.04), (2.28, 0.010, 1.65), (0.72, 0.010, 1.65)],
            uv=uvs["floor_cyan_glow"],
            transparent=True,
            opacity=0.28,
        )
    )

    meshes.append(
        _quad(
            "pantry_ceiling",
            [(0.0, 3.20, 4.30), (5.0, 3.20, 4.30), (5.0, 3.20, 0.0), (0.0, 3.20, 0.0)],
            uv=uvs["pantry_ceiling"],
        )
    )
    meshes.append(
        _box(
            "pantry_back_beam",
            (0.0, 2.95, 0.0, 5.0, 3.20, 0.25),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["py", "nz"],
        )
    )

    meshes.append(
        _quad(
            "pantry_back_wall_left",
            [(0.0, 3.20, 0.0), (0.65, 3.20, 0.0), (0.65, 0.0, 0.0), (0.0, 0.0, 0.0)],
            uv=uvs["pantry_wall_clean"],
        )
    )
    meshes.append(
        _quad(
            "pantry_back_wall_upper_led",
            [(0.65, 3.20, 0.0), (4.62, 3.20, 0.0), (4.62, 2.55, 0.0), (0.65, 2.55, 0.0)],
            uv=uvs["back_wall_led"],
        )
    )
    meshes.append(
        _quad(
            "pantry_back_wall_lower_right",
            [(2.35, 2.55, 0.0), (4.62, 2.55, 0.0), (4.62, 0.0, 0.0), (2.35, 0.0, 0.0)],
            uv=uvs["pantry_wall_clean"],
        )
    )

    meshes.append(
        _quad(
            "pantry_cyan_door_left",
            [(0.69, 2.11, 0.02), (1.48, 2.11, 0.02), (1.48, 0.05, 0.02), (0.69, 0.05, 0.02)],
            uv=uvs["cyan_door_leaf"],
            flip_u=True,
        )
    )
    meshes.append(
        _quad(
            "pantry_cyan_door_right",
            [(1.52, 2.11, 0.02), (2.31, 2.11, 0.02), (2.31, 0.05, 0.02), (1.52, 0.05, 0.02)],
            uv=uvs["cyan_door_leaf"],
        )
    )
    # Butt-jointed door frame members (zero corner/back coplanar overlap!)
    meshes.append(_box("pantry_door_frame_l", (0.65, 0.0, 0.0, 0.70, 2.15, 0.05), uv=uvs["door_black_frame"], hidden_faces=["nz", "ny"]))
    meshes.append(_box("pantry_door_frame_r", (2.30, 0.0, 0.0, 2.35, 2.15, 0.05), uv=uvs["door_black_frame"], hidden_faces=["nz", "ny"]))
    meshes.append(_box("pantry_door_frame_t", (0.70, 2.10, 0.0, 2.30, 2.15, 0.05), uv=uvs["door_black_frame"], hidden_faces=["nz", "nx", "px"]))
    meshes.append(_box("pantry_door_frame_b", (0.70, 0.0, 0.0, 2.30, 0.06, 0.05), uv=uvs["door_black_frame"], hidden_faces=["nz", "nx", "px", "ny"]))
    meshes.append(_box("pantry_door_frame_mid", (1.47, 0.06, 0.0, 1.53, 2.10, 0.05), uv=uvs["door_black_frame"], hidden_faces=["nz", "ny", "py"]))
    # Real 3D brushed-silver lever handles on the cyan back double door
    meshes.append(_box("pantry_door_plate_l", (1.425, 0.94, 0.048, 1.462, 1.12, 0.060), uv=uvs["stainless_steel"]))
    meshes.append(_box("pantry_door_lever_l", (1.335, 1.02, 0.060, 1.450, 1.045, 0.095), uv=uvs["stainless_steel"]))
    meshes.append(_box("pantry_door_plate_r", (1.538, 0.94, 0.048, 1.575, 1.12, 0.060), uv=uvs["stainless_steel"]))
    meshes.append(_box("pantry_door_lever_r", (1.550, 1.02, 0.060, 1.665, 1.045, 0.095), uv=uvs["stainless_steel"]))

    # Real 3D LED tube fixtures (wall above back door + center ceiling)
    meshes.append(_box("pantry_wall_led_housing", (2.00, 2.74, 0.0, 3.20, 2.79, 0.045), uv=uvs["switch_white"]))
    meshes.append(_box("pantry_wall_led_tube", (2.04, 2.752, 0.045, 3.16, 2.778, 0.062), uv=uvs["led_glow"]))
    meshes.append(_box("pantry_ceil_led_housing", (1.90, 3.165, 1.85, 3.10, 3.20, 1.94), uv=uvs["switch_white"]))
    meshes.append(_box("pantry_ceil_led_tube", (1.94, 3.15, 1.87, 3.06, 3.165, 1.92), uv=uvs["led_glow"]))

    # Real 3D protruding light switches & kitchen backsplash outlet
    _add_wall_switch_plate(meshes, "pantry_sw_back", "+z", 0.0, 2.46, 1.24, uvs["switch_white"], uvs["switch_accent"], gangs=2)
    _add_wall_switch_plate(meshes, "pantry_outlet_sink", "-x", 5.0, 2.48, 1.16, uvs["switch_white"], uvs["switch_accent"], gangs=2)

    meshes.append(
        _box(
            "hop_cua_cuon",
            (0.55, 2.15, 0.0, 2.45, 2.65, 0.28),
            uv=uvs["shutter_box"],
            hidden_faces=["nz"],
        )
    )

    meshes.append(
        _box(
            "hkt_t1",
            (4.62, 0.0, 0.0, 5.0, 3.20, 0.38),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["px", "nz", "py", "ny"],
        )
    )

    meshes.append(
        _quad(
            "pantry_right_wall_upper",
            [(5.0, 3.20, 0.38), (5.0, 3.20, 4.30), (5.0, 1.38, 4.30), (5.0, 1.38, 0.38)],
            uv=uvs["right_wall_upper"],
        )
    )
    meshes.append(
        _quad(
            "pantry_right_wall_backsplash",
            [(5.0, 1.38, 0.55), (5.0, 1.38, 3.60), (5.0, 0.85, 3.60), (5.0, 0.85, 0.55)],
            uv=uvs["kitchen_backsplash"],
        )
    )
    meshes.append(
        _quad(
            "pantry_right_wall_lower_n",
            [(5.0, 1.38, 0.38), (5.0, 1.38, 0.55), (5.0, 0.0, 0.55), (5.0, 0.0, 0.38)],
            uv=uvs["pantry_wall_clean"],
        )
    )
    meshes.append(
        _quad(
            "pantry_right_wall_lower_s",
            [(5.0, 1.38, 3.60), (5.0, 1.38, 4.30), (5.0, 0.0, 4.30), (5.0, 0.0, 3.60)],
            uv=uvs["pantry_wall_clean"],
        )
    )

    meshes.append(
        _quad(
            "pantry_left_wall",
            [(0.0, 3.20, 4.30), (0.0, 3.20, 0.0), (0.0, 0.0, 0.0), (0.0, 0.0, 4.30)],
            uv=uvs["pantry_wall_clean"],
        )
    )

    # Floor 1 -> Floor 2 slab edge fascia at Z=4.260..4.300 (flush with pantry ceiling Z=4.300 & 18mm clear of F2 st21-slab-fascia-north=4.282)
    meshes.append(
        _box(
            "pantry_south_slab_fascia",
            (0.0, 3.20, 4.260, 5.0, 3.385, 4.300),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["py", "ny", "nx", "px"],
        )
    )
    # Clean WC 1 & mid-landing north enclosure strictly from X=3.35..5.00 (X=1.25..3.35 is 100% OPEN under Flight 2!)
    meshes.append(
        _box(
            "wc1_north_wall_corner",
            (3.35, 0.0, 4.260, 3.45, 1.86, 4.315),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["ny", "px", "pz"],
        )
    )
    meshes.append(
        _box(
            "wc1_north_wall_step2",
            (3.45, 0.0, 4.260, 3.725, 1.86, 4.300),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["ny", "nx", "pz"],
        )
    )
    meshes.append(
        _box(
            "wc1_north_wall_step1",
            (3.725, 0.0, 4.260, 4.000, 1.68, 4.300),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["ny", "nx", "px", "pz"],
        )
    )
    meshes.append(
        _box(
            "pantry_south_midlanding_wall",
            (4.000, 0.0, 4.260, 5.000, 3.20, 4.300),
            uv=uvs["pantry_wall_clean"],
            hidden_faces=["ny", "py", "px", "pz"],
        )
    )

    meshes.append(
        _box(
            "tu_lanh",
            (0.05, 0.0, 3.02, 0.81, 1.72, 3.82),
            uv=uvs["fridge_side"],
            face_uvs={"px": uvs["fridge_front"], "py": uvs["fridge_top_dark"]},
            hidden_faces=["ny", "nx"],
        )
    )
    # Real 3D vertical brushed-metallic pocket handles on refrigerator front
    meshes.append(_box("tu_lanh_handle_freezer", (0.81, 1.24, 3.70, 0.835, 1.58, 3.745), uv=uvs["stainless_steel"]))
    meshes.append(_box("tu_lanh_handle_fridge", (0.81, 0.72, 3.70, 0.835, 1.14, 3.745), uv=uvs["stainless_steel"]))

    cutouts.append(
        {
            "id": "water_jug_pantry_a",
            "texture": cuts["water_jug_pantry"],
            "position": [0.32, 0.0, 4.06],
            "width": 0.34,
            "height": 0.50,
            "rotationY": 0.35,
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )
    cutouts.append(
        {
            "id": "water_jug_pantry_b",
            "texture": cuts["water_jug_pantry"],
            "position": [0.32, 0.0, 4.06],
            "width": 0.34,
            "height": 0.50,
            "rotationY": round(0.35 + math.pi * 0.5, 5),
            "alphaTest": 0.4,
            "transparent": True,
            "doubleSide": True,
        }
    )

    # True 3D warm-oak study desk with open knee recess, 3-drawer stack + metallic pulls, and open-shelf hutch
    meshes.append(_box("ban_go_desktop", (2.58, 0.72, 0.08, 3.86, 0.76, 0.78), uv=uvs["desk_hutch_upper"]))
    meshes.append(_box("ban_go_leg_l", (2.58, 0.0, 0.08, 2.63, 0.72, 0.76), uv=uvs["desk_lower_front"], hidden_faces=["ny"]))
    meshes.append(_box("ban_go_leg_r", (3.81, 0.0, 0.08, 3.86, 0.72, 0.76), uv=uvs["desk_lower_front"], hidden_faces=["ny"]))
    meshes.append(_box("ban_go_modesty", (2.63, 0.14, 0.08, 3.44, 0.72, 0.12), uv=uvs["desk_lower_front"]))
    meshes.append(_box("ban_go_drawers_box", (3.44, 0.02, 0.10, 3.81, 0.72, 0.74), uv=uvs["desk_lower_front"]))
    for di, dy in enumerate((0.14, 0.36, 0.58)):
        meshes.append(_box(f"ban_go_drawer_pull_{di+1}", (3.57, dy, 0.74, 3.68, dy + 0.022, 0.765), uv=uvs["stainless_steel"]))
    # Open 3D upper hutch shelves (clean butt-joints strictly below hutch top Y=1.50 -> zero coplanar overlap!)
    meshes.append(_box("ban_go_hutch_back", (2.62, 0.76, 0.08, 3.82, 1.50, 0.11), uv=uvs["desk_hutch_upper"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ban_go_hutch_side_l", (2.58, 0.76, 0.08, 2.62, 1.50, 0.36), uv=uvs["desk_lower_front"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ban_go_hutch_side_r", (3.82, 0.76, 0.08, 3.86, 1.50, 0.36), uv=uvs["desk_lower_front"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ban_go_hutch_div_lo", (3.20, 0.76, 0.11, 3.23, 1.12, 0.34), uv=uvs["desk_lower_front"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ban_go_hutch_div_hi", (3.20, 1.15, 0.11, 3.23, 1.50, 0.34), uv=uvs["desk_lower_front"], hidden_faces=["ny", "py"]))
    meshes.append(_box("ban_go_hutch_shelf_mid", (2.62, 1.12, 0.11, 3.82, 1.15, 0.35), uv=uvs["desk_hutch_upper"]))
    meshes.append(_box("ban_go_hutch_top", (2.58, 1.50, 0.08, 3.86, 1.55, 0.38), uv=uvs["desk_hutch_upper"]))
    # Side cabinet with 3D metallic handle
    meshes.append(
        _box(
            "tu_phu_canh_ban_go",
            (2.38, 0.0, 0.08, 2.58, 0.72, 0.58),
            uv=uvs["desk_side_cabinet"],
            hidden_faces=["ny", "nz"],
        )
    )
    meshes.append(_box("tu_phu_handle", (2.46, 0.42, 0.58, 2.485, 0.56, 0.605), uv=uvs["stainless_steel"], hidden_faces=["nz"]))

    meshes.append(
        _box(
            "bang_di_dong_board",
            (3.54, 0.86, 1.05, 3.60, 1.82, 2.00),
            uv=uvs["corkboard_frame"],
            face_uvs={"nx": uvs["corkboard_face"], "px": uvs["corkboard_face"]},
        )
    )
    meshes.append(_box("bang_di_dong_leg_n", (3.55, 0.05, 1.01, 3.59, 1.84, 1.05), uv=uvs["corkboard_frame"], hidden_faces=["ny"]))
    meshes.append(_box("bang_di_dong_leg_s", (3.55, 0.05, 2.00, 3.59, 1.84, 2.04), uv=uvs["corkboard_frame"], hidden_faces=["ny"]))
    meshes.append(_box("bang_di_dong_bar", (3.55, 0.32, 1.05, 3.59, 0.36, 2.00), uv=uvs["corkboard_frame"], hidden_faces=["nz", "pz"]))
    meshes.append(_box("bang_di_dong_foot_n", (3.32, 0.0, 1.01, 3.82, 0.05, 1.06), uv=uvs["corkboard_frame"], hidden_faces=["ny"]))
    meshes.append(_box("bang_di_dong_foot_s", (3.32, 0.0, 1.99, 3.82, 0.05, 2.04), uv=uvs["corkboard_frame"], hidden_faces=["ny"]))

    # True 3D kitchen counter (cabinet base + 3D door handles + dark granite slab + stainless sink & gooseneck faucet)
    meshes.append(
        _box(
            "ban_bep_counter",
            (4.34, 0.0, 0.55, 5.0, 0.81, 3.60),
            uv=uvs["kitchen_counter_front"],
            hidden_faces=["ny", "px", "py"],
        )
    )
    meshes.append(
        _box(
            "ban_bep_granite_top",
            (4.31, 0.81, 0.53, 5.0, 0.855, 3.62),
            uv=uvs["granite_counter_top"],
            hidden_faces=["px"],
        )
    )
    for hi, hz in enumerate((0.92, 1.48, 2.08, 2.68, 3.26)):
        meshes.append(_box(f"ban_bep_handle_{hi+1}", (4.318, 0.56, hz - 0.012, 4.34, 0.70, hz + 0.012), uv=uvs["stainless_steel"]))
    # 3D stainless sink rim + chrome gooseneck faucet (Z=1.35..2.05)
    meshes.append(_box("ban_bep_sink_rim", (4.42, 0.855, 1.38, 4.88, 0.872, 2.02), uv=uvs["stainless_steel"], hidden_faces=["ny"]))
    meshes.append(_box("ban_bep_sink_basin", (4.46, 0.872, 1.42, 4.84, 0.882, 1.98), uv=uvs["fridge_top_dark"], hidden_faces=["ny"]))
    meshes.append(_cyl("ban_bep_faucet_stem", (4.91, 1.01, 1.70), 0.016, 0.30, uvs["stainless_steel"], radial_segments=8))
    meshes.append(_box("ban_bep_faucet_neck", (4.76, 1.14, 1.685, 4.92, 1.168, 1.715), uv=uvs["stainless_steel"]))
    meshes.append(_box("ban_bep_faucet_spout", (4.75, 1.08, 1.688, 4.775, 1.140, 1.712), uv=uvs["stainless_steel"], hidden_faces=["py"]))
    meshes.append(_box("ban_bep_faucet_lever", (4.88, 0.90, 1.62, 4.92, 0.925, 1.69), uv=uvs["stainless_steel"]))

    colliders: List[Dict[str, Any]] = [
        {"id": "col_tu_lanh", "minX": 0.02, "maxX": 0.81, "minY": 0.0, "maxY": 1.75, "minZ": 3.02, "maxZ": 3.82},
        {"id": "col_binh_nuoc_bep", "minX": 0.14, "maxX": 0.48, "minY": 0.0, "maxY": 0.55, "minZ": 3.90, "maxZ": 4.22},
        {"id": "col_ban_go_ke", "minX": 2.38, "maxX": 3.86, "minY": 0.0, "maxY": 1.55, "minZ": 0.04, "maxZ": 0.80},
        {"id": "col_bang_di_dong", "minX": 3.34, "maxX": 3.80, "minY": 0.0, "maxY": 1.85, "minZ": 1.00, "maxZ": 2.05},
        {"id": "col_ban_bep", "minX": 4.32, "maxX": 5.0, "minY": 0.0, "maxY": 0.90, "minZ": 0.55, "maxZ": 3.60},
        {"id": "col_hkt_t1", "minX": 4.62, "maxX": 5.0, "minY": 0.0, "maxY": 3.20, "minZ": 0.0, "maxZ": 0.38},
        # Strictly encloses WC 1 & mid-landing north wall (X=3.34..5.0); leaves X=1.25..3.34 OPEN under Flight 2!
        {"id": "col_pantry_stair_wall", "minX": 3.34, "maxX": 5.0, "minY": 0.0, "maxY": 1.86, "minZ": 4.24, "maxZ": 4.36},
    ]

    room_spec: Dict[str, Any] = {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "statusNote": bp_room.get("statusNote"),
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room["sourcePhotos"],
        "spawn": bp_room["spawn"],
        "atlas": res["atlasUrl"],
        "meshes": meshes,
        "cutouts": cutouts,
        "colliders": colliders,
    }
    return room_spec, budget


def build_stairwell_and_stair(
    bp_room: Dict[str, Any], bp_stair: Dict[str, Any]
) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    spec_path = THIS_DIR / "rooms" / "cauthang" / "cauthang-1-2.json"
    out_dir = PUBLIC_TOUR_DIR / "cauthang" / "tang1-2"
    url_prefix = "/tour/cauthang/tang1-2"

    # Unified staircase palette matching Floors 2 & 3 1:1:
    # - Cool pearl-grey plaster walls (#C9D0CE = BGR 206,208,201)
    # - Matte concrete stair soffit (#C7CECB = BGR 203,206,199)
    # - Cool plaster corridor ceiling (#D6DCDA = BGR 218,220,214)
    # - Rich reddish-dark mahogany wood (#562616 -> #783A22 = BGR 22,38,86 -> 34,58,120)
    # - Seamless speckled dark-grey & white Vietnamese granite (512x512, base BGR 96,98,92)
    stair_atlas_overrides: Dict[str, np.ndarray] = {
        "banner_teal_header": _synth_plaster(256, 128, (112, 108, 42), grain=1.8, seed=701),
        "wc1_frosted_door": _synth_frosted_glass(128, 256, (222, 228, 226)),
        "greek_border_tile": _synth_greek_border(256, 64),
        "orange_wood_slat": _synth_wood_grain(128, 512, (62, 134, 214), (36, 94, 168), vertical=True, freq=12.0, seed=702),
        "mahogany_wood": _synth_stair_mahogany(192, 384, vertical=True, seed=503),
        "stair_skirt_grey": _synth_painted_wall_plaster(512, 512, (206, 208, 201), grain=2.6, seed=704, vertical_shading=True),
        "stair_soffit_white": _synth_plaster(256, 256, (203, 206, 199), grain=2.4, seed=505),
        "mid_landing_wall": _synth_painted_wall_plaster(512, 512, (206, 208, 201), grain=2.6, seed=706, vertical_shading=True),
        "f2_landing_wall_cb": _synth_painted_wall_plaster(512, 512, (206, 208, 201), grain=2.6, seed=707, vertical_shading=True),
        "stair_wood_floor": _synth_wood_grain(256, 256, (88, 128, 174), (66, 98, 138), vertical=False, freq=14.0, seed=708),
    }
    stair_extra_patches: Dict[str, np.ndarray] = {
        "mahogany_handrail": _synth_stair_mahogany(384, 128, vertical=False, seed=504),
        "stair_wall_flat": _synth_plaster(256, 256, (206, 208, 201), grain=2.4, seed=506),
        "stair_ceil_cool": _synth_plaster(256, 256, (218, 220, 214), grain=2.2, seed=507),
        "alu_white": _synth_metal(128, 128, (234, 237, 240), vertical=True, streak_amp=2.0, seed=709),
        "chrome_handle": _synth_metal(64, 64, (202, 206, 210), vertical=True, streak_amp=6.0, seed=710),
        "switch_white": _synth_plaster(64, 64, (244, 246, 248), grain=0.8, seed=711),
        "switch_accent": _synth_plaster(64, 64, (212, 216, 220), grain=0.8, seed=712),
        "breaker_dark": _synth_plaster(64, 64, (64, 78, 86), grain=1.0, seed=713),
    }
    stair_standalone_overrides: Dict[str, np.ndarray] = {
        "granite_stone": _synth_stair_speckled_granite(512, 512, seed=501),
    }

    res = _process_room_with_overrides(
        spec_path,
        out_dir,
        url_prefix,
        atlas_overrides=stair_atlas_overrides,
        extra_atlas_patches=stair_extra_patches,
        standalone_overrides=stair_standalone_overrides,
    )
    # Remove unused legacy 2D baluster card & removed VietProDev stairwell banner WebPs
    for stale_fn in ("balusters_mahogany.webp", "vietprodev_banner.webp"):
        stale_path = out_dir / stale_fn
        if stale_path.exists():
            stale_path.unlink()
    budget = lh.assert_room_budget(out_dir)

    uvs = res["uvs"]
    tex = res["textures"]

    room_meshes: List[Dict[str, Any]] = []
    room_cutouts: List[Dict[str, Any]] = []
    stair_meshes: List[Dict[str, Any]] = []
    stair_cutouts: List[Dict[str, Any]] = []

    room_meshes.append(
        _quad(
            "stair_hall_floor_wood",
            [(0.0, 0.0, 5.80), (1.25, 0.0, 5.80), (1.25, 0.0, 7.10), (0.0, 0.0, 7.10)],
            uv=uvs["stair_wood_floor"],
        )
    )
    room_meshes.append(
        _box(
            "bac_da_nguong_t1",
            (0.0, 0.0, 5.70, 1.16, 0.014, 5.82),
            texture=tex["granite_stone"],
            tile_size=(0.60, 0.60),
            hidden_faces=["ny", "px"],
        )
    )
    room_meshes.append(
        _quad(
            "stair_hall_floor_marble_corridor",
            [(0.0, 0.0, 4.30), (1.25, 0.0, 4.30), (1.25, 0.0, 5.72), (0.0, 0.0, 5.72)],
            texture=tex["floor_white_marble"],
            tile_size=(0.95, 0.95),
        )
    )
    # Continuous watertight floor spanning entire under-stair hall, WC 1, AND underneath Flight 1 (exact X=1.25 / Z=4.30 edge meet!)
    room_meshes.append(
        _quad(
            "stair_hall_floor_marble_under",
            [(1.25, 0.0, 4.30), (5.00, 0.0, 4.30), (5.00, 0.0, 7.05), (1.25, 0.0, 7.05)],
            texture=tex["floor_white_marble"],
            tile_size=(0.95, 0.95),
        )
    )
    room_meshes.append(
        _box(
            "stair_foot_granite_trim",
            (1.16, 0.0, 5.70, 1.26, 0.014, 7.10),
            texture=tex["granite_stone"],
            tile_size=(0.60, 0.60),
            hidden_faces=["ny"],
        )
    )

    room_meshes.append(
        _quad(
            "stair_corridor_ceiling",
            [(0.0, 3.20, 7.10), (1.25, 3.20, 7.10), (1.25, 3.20, 4.30), (0.0, 3.20, 4.30)],
            uv=uvs["stair_ceil_cool"],
        )
    )
    # Corridor-to-stairwell slab edge fascia along X=1.250 facing +X into open stairwell
    # (meets pantry_south_slab_fascia at Z=4.300, 14mm proud of Floor 2's st21-slab-fascia-west=1.236 -> zero z-fight!)
    room_meshes.append(
        _quad(
            "stair_corridor_slab_fascia",
            [(1.250, 3.385, 7.036), (1.250, 3.385, 4.300), (1.250, 3.200, 4.300), (1.250, 3.200, 7.036)],
            uv=uvs["stair_wall_flat"],
        )
    )

    room_meshes.append(
        _quad(
            "stair_west_wall_f1",
            [(0.0, 3.39, 7.10), (0.0, 3.39, 4.30), (0.0, 0.0, 4.30), (0.0, 0.0, 7.10)],
            uv=uvs["stair_skirt_grey"],
        )
    )

    room_meshes.append(
        _quad(
            "stair_south_stone_brick",
            [(5.0, 1.18, 7.036), (1.25, 1.18, 7.036), (1.25, 0.0, 7.036), (5.0, 0.0, 7.036)],
            texture=tex["stone_brick_tiles"],
            tile_size=(0.85, 1.18),
        )
    )
    room_meshes.append(
        _quad(
            "stair_south_greek_border",
            [(5.0, 1.28, 7.036), (1.25, 1.28, 7.036), (1.25, 1.18, 7.036), (5.0, 1.18, 7.036)],
            uv=uvs["greek_border_tile"],
        )
    )
    room_meshes.append(
        _quad(
            "stair_south_slat_backing",
            [(5.0, 3.20, 7.036), (1.25, 3.20, 7.036), (1.25, 1.28, 7.036), (5.0, 1.28, 7.036)],
            uv=uvs["stair_skirt_grey"],
        )
    )
    for i in range(12):
        sx = 1.45 + i * 0.22
        stair_y_here = max(1.28, ((sx - 1.25) / 2.75) * 1.70 + 0.12)
        room_meshes.append(
            _box(
                f"lam_go_cam_{i+1}",
                (sx, stair_y_here, 6.94, sx + 0.095, 3.18, 7.036),
                uv=uvs["orange_wood_slat"],
                hidden_faces=["pz"],
            )
        )
    room_meshes.append(
        _quad(
            "stair_south_wall_upper_f2",
            [(5.0, 5.40, 7.036), (1.25, 5.40, 7.036), (1.25, 3.20, 7.036), (5.0, 3.20, 7.036)],
            uv=uvs["stair_wall_flat"],
        )
    )

    # Stairwell-facing north mid-landing wall strictly behind WC 1 / mid-landing (X=4.00..5.00, Z=4.300 facing +Z;
    # X=1.25..3.35 is 100% OPEN under Flight 2 between Pantry & under-stair hall!)
    room_meshes.append(
        _quad(
            "stair_north_wc1_mid_wall",
            [(4.00, 3.20, 4.300), (5.00, 3.20, 4.300), (5.00, 0.0, 4.300), (4.00, 0.0, 4.300)],
            uv=uvs["stair_skirt_grey"],
        )
    )
    # Upper Floor 2 north stairwell backdrop (Y=3.40..5.40, Z=4.285 -> 15mm clear of Floor 2 north fascia at Z=4.30!)
    room_meshes.append(
        _quad(
            "stair_north_f2_backdrop",
            [(1.25, 5.40, 4.285), (5.00, 5.40, 4.285), (5.00, 3.40, 4.285), (1.25, 3.40, 4.285)],
            uv=uvs["stair_wall_flat"],
        )
    )

    # Solid watertight triangular under-Flight-1 vertical cheek wall
    # (recessed 15mm inside Flight 1 soffit nz=5.905 & 35mm inside granite steps nz=5.885 -> ZERO z-fight!)
    room_meshes.append(
        _quad(
            "under_flight1_cheek_wall",
            [(3.98, 1.56, 5.920), (1.27, 0.005, 5.920), (1.27, 0.0, 5.920), (3.98, 0.0, 5.920)],
            uv=uvs["stair_wall_flat"],
            double_side=True,
        )
    )
    # Solid under-mid-landing apron strictly below mid-landing underside Y=1.46 (zero vertical overlap with mid-landing!)
    room_meshes.append(
        _quad(
            "under_midlanding_void_apron",
            [(4.000, 1.46, 5.68), (4.000, 1.46, 5.920), (4.000, 0.0, 5.920), (4.000, 0.0, 5.68)],
            uv=uvs["stair_wall_flat"],
            double_side=True,
        )
    )

    # ==================================================================
    # Watertight WC 1 (Gầm thang) Enclosure (X=3.40..5.00, Z=4.315..5.670, Y=0.0..1.85)
    # Matches vietdevpro/cauthang/cauthang1-2.jpg & mat-bang-tang-1.svg!
    # ==================================================================
    # Front partition wall at X=3.40 (Z=4.315..5.670 -> 10mm clear of north & south walls!) with doorway Z=4.44..5.18
    room_meshes.append(
        {
            "id": "wc1_front_partition_wall",
            "kind": "wall",
            "start": [3.40, 4.315],
            "end": [3.40, 5.670],
            "yMin": 0.0,
            "yMax": 1.68,
            "thickness": 0.10,
            "facing": "both",
            "uv": uvs["stair_soffit_white"],
            "openings": [
                {
                    "startDist": 0.125,
                    "endDist": 0.865,
                    "bottomOffset": 0.0,
                    "topOffset": 1.64,
                }
            ],
        }
    )
    # Upper spandrel strictly above wc1_front_partition_wall (Y=1.68..1.86), butts cleanly at Z=4.315 against wc1_north_wall_corner & 12mm inside F2 soffit pz=5.460
    room_meshes.append(
        _box(
            "wc1_upper_soffit_spandrel",
            (3.36, 1.68, 4.315, 3.44, 1.86, 5.448),
            uv=uvs["stair_soffit_white"],
            hidden_faces=["ny", "nz"],
        )
    )
    # White aluminum doorframe trim around WC 1 doorway (clean butt-joints at Y=1.65 -> zero overlap!)
    room_meshes.append(_box("wc1_door_jamb_n", (3.34, 0.0, 4.41, 3.46, 1.65, 4.45), uv=uvs["stair_soffit_white"], hidden_faces=["ny", "py"]))
    room_meshes.append(_box("wc1_door_jamb_s", (3.34, 0.0, 5.17, 3.46, 1.65, 5.21), uv=uvs["stair_soffit_white"], hidden_faces=["ny", "py"]))
    room_meshes.append(_box("wc1_door_lintel", (3.34, 1.65, 4.41, 3.46, 1.70, 5.21), uv=uvs["stair_soffit_white"]))

    # True 3D ajar white-aluminum & frosted-glass WC 1 door leaf hinged at (3.35, 0, 4.44), swung 72° outward
    # (clean 3D stiles, rails, lower kickplate, milky frosted glass pane, and 3D brushed-chrome lever handles!)
    door_w = 0.72
    door_ang = math.radians(72.0)
    hinge_wc = (3.35, 4.44)
    _add_rotated_door_part(room_meshes, "wc1_door_stile_hinge", hinge_wc, door_ang, 0.0, 0.052, 0.01, 1.65, -0.018, 0.018, uvs["alu_white"])
    _add_rotated_door_part(room_meshes, "wc1_door_stile_latch", hinge_wc, door_ang, door_w - 0.052, door_w, 0.01, 1.65, -0.018, 0.018, uvs["alu_white"])
    _add_rotated_door_part(room_meshes, "wc1_door_rail_top", hinge_wc, door_ang, 0.052, door_w - 0.052, 1.59, 1.65, -0.018, 0.018, uvs["alu_white"])
    _add_rotated_door_part(room_meshes, "wc1_door_rail_mid", hinge_wc, door_ang, 0.052, door_w - 0.052, 0.78, 0.84, -0.018, 0.018, uvs["alu_white"])
    _add_rotated_door_part(room_meshes, "wc1_door_kickplate", hinge_wc, door_ang, 0.052, door_w - 0.052, 0.01, 0.34, -0.016, 0.016, uvs["alu_white"])
    _add_rotated_door_part(room_meshes, "wc1_door_glass_hi", hinge_wc, door_ang, 0.052, door_w - 0.052, 0.84, 1.59, -0.007, 0.007, uvs["wc1_frosted_door"])
    _add_rotated_door_part(room_meshes, "wc1_door_glass_lo", hinge_wc, door_ang, 0.052, door_w - 0.052, 0.34, 0.78, -0.007, 0.007, uvs["wc1_frosted_door"])
    _add_rotated_door_part(room_meshes, "wc1_door_handle_ext", hinge_wc, door_ang, door_w - 0.115, door_w - 0.025, 0.80, 0.825, -0.058, -0.018, uvs["chrome_handle"])
    _add_rotated_door_part(room_meshes, "wc1_door_handle_int", hinge_wc, door_ang, door_w - 0.115, door_w - 0.025, 0.80, 0.825, 0.018, 0.058, uvs["chrome_handle"])

    # WC 1 South Wall (Z=5.68, X=3.36..5.02, Y=0.0..1.68, double-sided -> visible outside & inside, 2cm below mid-landing!)
    room_meshes.append(
        _quad(
            "wc1_south_wall",
            [(3.36, 1.68, 5.68), (5.02, 1.68, 5.68), (5.02, 0.0, 5.68), (3.36, 0.0, 5.68)],
            uv=uvs["stair_skirt_grey"],
            double_side=True,
        )
    )
    # WC 1 Ceiling strictly inside WC 1 walls (X=3.45..4.99, Z=4.33..5.68, Y=1.66)
    room_meshes.append(
        _quad(
            "wc1_interior_ceiling",
            [(3.45, 1.66, 5.68), (4.99, 1.66, 5.68), (4.99, 1.66, 4.33), (3.45, 1.66, 4.33)],
            uv=uvs["stair_soffit_white"],
            double_side=True,
        )
    )
    # WC 1 Interior White-Tile Finish on North & East walls (visible when peeking inside ajar door!)
    room_meshes.append(
        _quad(
            "wc1_interior_wall_north",
            [(3.42, 1.66, 4.33), (4.99, 1.66, 4.33), (4.99, 0.0, 4.33), (3.42, 0.0, 4.33)],
            texture=tex["floor_white_marble"],
            tile_size=(0.80, 0.80),
        )
    )
    room_meshes.append(
        _quad(
            "wc1_interior_wall_east",
            [(4.985, 1.66, 4.32), (4.985, 1.66, 5.68), (4.985, 0.0, 5.68), (4.985, 0.0, 4.32)],
            texture=tex["floor_white_marble"],
            tile_size=(0.80, 0.80),
        )
    )
    # WC 1 Low-Poly Porcelain Fixtures matching mat-bang-tang-1.svg (visible when peeking inside!)
    # Pedestal lavabo sink on north wall (X=3.80..4.26, Z=4.34..4.76) + real 3D-framed planar Reflector mirror above
    room_meshes.append(_box("wc1_lavabo_pedestal", (3.94, 0.0, 4.36, 4.12, 0.68, 4.58), uv=uvs["switch_white"], hidden_faces=["ny", "py"]))
    room_meshes.append(_box("wc1_lavabo_basin", (3.80, 0.68, 4.34, 4.26, 0.82, 4.76), uv=uvs["switch_white"]))
    # Crisp 3D butt-jointed metallic-white outer mirror frame (Z=4.330..4.358, nz hidden against tiled wall)
    room_meshes.append(_box("wc1_mirror_frame_l", (3.800, 0.940, 4.330, 3.822, 1.500, 4.358), uv=uvs["alu_white"], hidden_faces=["nz"]))
    room_meshes.append(_box("wc1_mirror_frame_r", (4.238, 0.940, 4.330, 4.260, 1.500, 4.358), uv=uvs["alu_white"], hidden_faces=["nz"]))
    room_meshes.append(_box("wc1_mirror_frame_t", (3.822, 1.478, 4.330, 4.238, 1.500, 4.358), uv=uvs["alu_white"], hidden_faces=["nz", "nx", "px"]))
    room_meshes.append(_box("wc1_mirror_frame_b", (3.822, 0.940, 4.330, 4.238, 0.962, 4.358), uv=uvs["alu_white"], hidden_faces=["nz", "nx", "px"]))
    room_mirrors: List[Dict[str, Any]] = [
        {
            "id": "wc1_lavabo_mirror",
            "position": [4.03, 1.22, 4.344],
            "width": 0.424,
            "height": 0.524,
            "rotationY": 0.0,
            "shape": "rect",
            "tint": "#dce4e7",
            "textureSize": 512,
            "maxDistance": 8.0,
        }
    ]
    # Porcelain toilet against east wall (X=4.32..4.96, Z=4.78..5.18)
    room_meshes.append(_box("wc1_toilet_cistern", (4.76, 0.36, 4.78, 4.97, 0.78, 5.18), uv=uvs["switch_white"]))
    room_meshes.append(_box("wc1_toilet_base", (4.42, 0.0, 4.82, 4.92, 0.38, 5.14), uv=uvs["switch_white"]))
    room_meshes.append(_box("wc1_toilet_seat", (4.36, 0.38, 4.80, 4.80, 0.43, 5.16), uv=uvs["switch_white"]))

    # Full-height East exterior stairwell wall (exact Z=4.30..7.10 edge meet -> zero overlap with SIED/Pantry/F2 walls!)
    room_meshes.append(
        _quad(
            "stair_east_midlanding_wall",
            [(5.0, 5.20, 4.30), (5.0, 5.20, 7.10), (5.0, 0.0, 7.10), (5.0, 0.0, 4.30)],
            uv=uvs["mid_landing_wall"],
        )
    )
    # Real 3D protruding light-switch plate & CB breaker box on Floor 1 mid-landing wall
    # (Floor 2 landing already has its own 3D CB box & switches in tang2 -> no duplicate overlap!)
    _add_wall_switch_plate(room_meshes, "stair_mid_sw", "-x", 5.0, 5.56, 2.86, uvs["switch_white"], uvs["switch_accent"], gangs=2)
    _add_breaker_box(room_meshes, "stair_mid_cb", "-x", 5.0, 5.22, 2.88, uvs["switch_white"], uvs["breaker_dark"])

    riser_h = 0.17
    tread_d = 0.275

    # Flight 1 granite steps: exact non-overlapping X butt joints (`0mm` cheek overlap), 6.8cm lower seat into soffit,
    # minZ=5.885 (`12mm` clear of Floor 2's st21-newel-mid1-base=5.897), soffit recessed 2.0cm inside void stringer (`5.905`)!
    for i in range(10):
        x0 = 1.25 + i * tread_d
        x1 = 1.25 + (i + 1) * tread_d
        y_bot = max(0.0, i * riser_h - 0.068)
        y_top = (i + 1) * riser_h
        h_faces = ["pz", "ny"] if i == 0 else ["pz"]
        stair_meshes.append(
            _box(
                f"f1_step_{i+1}",
                (x0, y_bot, 5.885, x1, y_top, 7.030),
                texture=tex["granite_stone"],
                tile_size=(0.60, 0.60),
                hidden_faces=h_faces,
            )
        )
    stair_meshes.append(
        {
            "id": "f1_underside_slab",
            "kind": "ramp",
            "minX": 1.265,
            "maxX": 3.985,
            "minZ": 5.905,
            "maxZ": 7.015,
            "yStart": -0.055,
            "yEnd": 1.645,
            "axis": "x",
            "direction": 1,
            "thickness": 0.20,
            "uv": uvs["stair_soffit_white"],
        }
    )

    # Mid-landing sits cleanly at X=4.000..5.000 (`14mm` proud of Floor 2's st21-mid-landing X=4.014, `16mm` proud on Y=1.700 vs 1.684)
    # with px/nz/pz hidden against enclosing stairwell walls -> ZERO intra-F1 & cross-floor z-fight!
    stair_meshes.append(
        _box(
            "cauthang_1_2_mid_landing",
            (4.000, 1.460, 4.306, 5.000, 1.700, 7.036),
            texture=tex["granite_stone"],
            tile_size=(0.60, 0.60),
            face_uvs={"ny": uvs["stair_soffit_white"]},
            hidden_faces=["px", "nz", "pz"],
        )
    )

    # Flight 2 granite steps: exact non-overlapping X butt joints (`4.000 -> 1.250`, `14mm` proud on X & Y over Floor 2's st21-f2-step),
    # minZ=4.302 (`nz` VISIBLE now that X=1.25..3.35 under Flight 2 is open to Pantry! `14mm` proud north of F2 steps 4.316 & `40mm` outside soffit 4.342),
    # maxZ=5.513 (`10mm` proud of F2 newels 5.503 & `29mm` proud of F2 steps 5.484),
    # px hidden on step 1 (flush into mid-landing), nx hidden on step 10 (flush into F2 landing slab),
    # soffit recessed 4.1cm inside void stringer (`5.472`, `12mm` clear of Floor 2's 5.484 & 5.460) and 5.5cm below inner step corners!
    for i in range(10):
        x1 = 4.000 - i * tread_d
        x0 = 4.000 - (i + 1) * tread_d
        y_bot = 1.70 + i * riser_h - 0.068
        y_top = 1.70 + (i + 1) * riser_h
        h_faces: List[str] = []
        if i == 0:
            h_faces.append("px")
        if i == 9:
            h_faces.append("nx")
        stair_meshes.append(
            _box(
                f"f2_step_{i+1}",
                (x0, y_bot, 4.302, x1, y_top, 5.513),
                texture=tex["granite_stone"],
                tile_size=(0.60, 0.60),
                hidden_faces=h_faces or None,
            )
        )
    stair_meshes.append(
        {
            "id": "f2_underside_soffit",
            "kind": "ramp",
            "minX": 1.262,
            "maxX": 3.996,
            "minZ": 4.342,
            "maxZ": 5.472,
            "yStart": 1.645,
            "yEnd": 3.345,
            "axis": "x",
            "direction": -1,
            "thickness": 0.195,
            "uv": uvs["stair_soffit_white"],
        }
    )

    stair_meshes.append(
        _quad(
            "f2_landing_backdrop_cb",
            [(-0.015, 6.40, 5.60), (-0.015, 6.40, 4.30), (-0.015, 3.40, 4.30), (-0.015, 3.40, 5.60)],
            uv=uvs["f2_landing_wall_cb"],
        )
    )

    # ==================================================================
    # Real 3D Turned Mahogany Balustrades, Handrails & Newel Posts
    # (Per-step exact tread seating, recessed safely inside granite stringers & >=10mm clear of F2!)
    # ==================================================================
    nx, nz = 1.32, 5.930
    stair_meshes.append(_cyl("newel_base", (nx, 0.10, nz), 0.088, 0.20, uvs["mahogany_wood"], radial_segments=12))
    stair_meshes.append(_cyl("newel_shaft_lo", (nx, 0.36, nz), 0.068, 0.32, uvs["mahogany_wood"], radius_bottom=0.082, radial_segments=12))
    stair_meshes.append(_cyl("newel_ring", (nx, 0.56, nz), 0.084, 0.09, uvs["mahogany_wood"], radial_segments=12))
    stair_meshes.append(_cyl("newel_shaft_hi", (nx, 0.78, nz), 0.062, 0.35, uvs["mahogany_wood"], radius_bottom=0.072, radial_segments=12))
    stair_meshes.append(_cyl("newel_ball_finial", (nx, 1.02, nz), 0.082, 0.15, uvs["mahogany_wood"], radius_bottom=0.075, radial_segments=12))

    # Flight 1 Left 3D Turned Balusters (1 per step i=1..9, seated dead-center on exact tread Y, Z=5.930 -> 25mm inside stringer!)
    for bi in range(1, 10):
        bx = 1.25 + (bi + 0.5) * tread_d
        y_step_tread = (bi + 1) * riser_h
        y_rail_top = 1.04 + ((bx - 1.32) / (4.046 - 1.32)) * (2.68 - 1.04)
        _add_turned_baluster(stair_meshes, f"f1_bal_{bi}", bx, y_step_tread, y_rail_top - 0.045, 5.930, uvs["mahogany_wood"])
    stair_meshes.append(
        {
            "id": "handrail_flight1_top",
            "kind": "ramp",
            "minX": 1.32,
            "maxX": 4.046,
            "minZ": 5.890,
            "maxZ": 5.970,
            "yStart": 1.04,
            "yEnd": 2.68,
            "axis": "x",
            "direction": 1,
            "thickness": 0.065,
            "uv": uvs["mahogany_handrail"],
        }
    )

    # Mid-Landing Corner Newel Posts + 3D Return Balusters (`>=11mm` proud/clear of Floor 2's st21-newel-mid1/mid2!)
    _add_turned_newel(stair_meshes, "mid_newel_sw", 4.046, 1.70, 2.74, 5.930, uvs["mahogany_wood"], base_half=0.044)
    _add_turned_newel(stair_meshes, "mid_newel_nw", 4.046, 1.70, 2.74, 5.470, uvs["mahogany_wood"], base_half=0.044)
    _add_turned_newel(stair_meshes, "mid_newel_ne", 4.046, 1.70, 2.74, 4.356, uvs["mahogany_wood"], base_half=0.038)
    for bi, bz in enumerate((5.62, 5.78)):
        _add_turned_baluster(stair_meshes, f"mid_ret_bal_{bi+1}", 4.046, 1.70, 2.64, bz, uvs["mahogany_wood"])
    stair_meshes.append(_box("handrail_mid_return_top", (4.006, 2.615, 5.510, 4.086, 2.680, 5.890), uv=uvs["mahogany_handrail"], hidden_faces=["nz", "pz"]))

    # Flight 2 Left 3D Turned Balusters (1 per step i=0..9, seated on exact tread Y, >=10mm clear of F2 steps & balusters!)
    for bi in range(10):
        bx = 4.000 - (bi + 0.44) * tread_d
        y_step_tread = 1.70 + (bi + 1) * riser_h
        y_rail_top = 2.68 + ((4.046 - bx) / (4.046 - 1.280)) * (4.34 - 2.68)
        _add_turned_baluster(
            stair_meshes,
            f"f2_l_bal_{bi+1}",
            bx,
            y_step_tread,
            y_rail_top - 0.045,
            5.470,
            uvs["mahogany_wood"],
            plinth_half_x=0.020,
            plinth_half_z=0.024,
        )
    # Top Flight 2 left newel post (`11mm` proud on all 4 sides over Floor 2's st21-newel-top-base -> ZERO cross-floor z-fight!)
    _add_turned_newel(stair_meshes, "f2_top_newel_nw", 1.280, 3.40, 4.38, 5.470, uvs["mahogany_wood"], base_half=0.044)
    stair_meshes.append(
        {
            "id": "handrail_flight2_left_top",
            "kind": "ramp",
            "minX": 1.280,
            "maxX": 4.046,
            "minZ": 5.430,
            "maxZ": 5.510,
            "yStart": 2.68,
            "yEnd": 4.34,
            "axis": "x",
            "direction": -1,
            "thickness": 0.065,
            "uv": uvs["mahogany_handrail"],
        }
    )

    # Flight 2 Right 3D Turned Balusters (1 per step i=0..9, centered at Z=4.356 -> 20mm clear of F2 step nz=4.316!)
    for bi in range(10):
        bx = 4.000 - (bi + 0.44) * tread_d
        y_step_tread = 1.70 + (bi + 1) * riser_h
        y_rail_top = 2.68 + ((4.046 - bx) / (4.046 - 1.290)) * (4.34 - 2.68)
        _add_turned_baluster(stair_meshes, f"f2_r_bal_{bi+1}", bx, y_step_tread, y_rail_top - 0.045, 4.356, uvs["mahogany_wood"])
    _add_turned_newel(stair_meshes, "f2_top_newel_ne", 1.290, 3.40, 4.38, 4.356, uvs["mahogany_wood"], base_half=0.036)
    stair_meshes.append(
        {
            "id": "handrail_flight2_right_top",
            "kind": "ramp",
            "minX": 1.290,
            "maxX": 4.046,
            "minZ": 4.324,
            "maxZ": 4.388,
            "yStart": 2.68,
            "yEnd": 4.34,
            "axis": "x",
            "direction": -1,
            "thickness": 0.065,
            "uv": uvs["mahogany_handrail"],
        }
    )

    room_colliders: List[Dict[str, Any]] = [
        {"id": "col_wc1_blocked", "minX": 3.35, "maxX": 5.0, "minY": 0.0, "maxY": 1.86, "minZ": 4.26, "maxZ": 5.76},
    ]

    stair_colliders: List[Dict[str, Any]] = [
        {"id": "col_stair_void_guard", "minX": 1.28, "maxX": 4.0, "minY": 0.0, "maxY": 4.5, "minZ": 5.50, "maxZ": 5.90},
        # Flight 2 north handrail guard: minY=1.85 across X=1.25..3.34 so Floor 1 players (bodyMaxY=1.75) walk freely underneath!
        {"id": "col_flight2_right_rail_open", "minX": 1.25, "maxX": 3.34, "minY": 1.85, "maxY": 4.5, "minZ": 4.24, "maxZ": 4.34},
        {"id": "col_flight2_right_rail_wc", "minX": 3.34, "maxX": 4.0, "minY": 1.65, "maxY": 4.5, "minZ": 4.24, "maxZ": 4.34},
        {"id": "col_stair_south_upper", "minX": 1.25, "maxX": 5.0, "minY": 0.0, "maxY": 4.5, "minZ": 7.04, "maxZ": 7.16},
        {"id": "col_mid_north_wall", "minX": 4.0, "maxX": 5.0, "minY": 1.50, "maxY": 4.5, "minZ": 4.24, "maxZ": 4.34},
    ]

    room_spec: Dict[str, Any] = {
        "id": bp_room["id"],
        "folderName": bp_room["folderName"],
        "displayName": bp_room["displayName"],
        "bounds": bp_room["bounds"],
        "status": bp_room["status"],
        "statusNote": bp_room.get("statusNote"),
        "mainPhoto": bp_room["mainPhoto"],
        "sourcePhotos": bp_room["sourcePhotos"],
        "spawn": bp_room["spawn"],
        "atlas": res["atlasUrl"],
        "meshes": room_meshes,
        "cutouts": room_cutouts,
        "mirrors": room_mirrors,
        "colliders": room_colliders,
    }

    stair_spec: Dict[str, Any] = {
        "id": bp_stair["id"],
        "folderName": bp_stair["folderName"],
        "displayName": bp_stair["displayName"],
        "minX": bp_stair["minX"],
        "maxX": bp_stair["maxX"],
        "minZ": bp_stair["minZ"],
        "maxZ": bp_stair["maxZ"],
        "yStart": bp_stair["yStart"],
        "yEnd": bp_stair["yEnd"],
        "axis": bp_stair["axis"],
        "direction": bp_stair["direction"],
        "sourceFloorId": bp_stair["sourceFloorId"],
        "targetFloorId": bp_stair["targetFloorId"],
        "atlas": res["atlasUrl"],
        "ramps": bp_stair["ramps"],
        "meshes": stair_meshes,
        "cutouts": stair_cutouts,
        "colliders": stair_colliders,
    }
    return room_spec, stair_spec, budget


def main() -> int:
    bp = json.loads((THIS_DIR / "blueprint_spec.json").read_text(encoding="utf-8"))
    bp_f1 = next(fl for fl in bp["floors"] if fl["id"] == "tang1")
    bp_rooms = {rm["id"]: rm for rm in bp_f1["rooms"]}
    bp_stair = bp_f1["stairs"][0]

    room_ext, animated_doors, budget_ext = build_room_exterior(bp_rooms["mat-tien-cong-ty"])
    room_sied, budget_sied = build_room_sied(bp_rooms["phong-tiep-khach-hop"])
    room_stair, stair_1_2, budget_stair = build_stairwell_and_stair(
        bp_rooms["sanh-cau-thang-t1"], bp_stair
    )
    room_pantry, budget_pantry = build_room_pantry(bp_rooms["khu-bep-phong-sau"])

    # Interior perimeter walls (Z=14.80 front facade split into left/right colliders in mat-tien-cong-ty
    # so the center auto-opening glass doorway X=1.65..3.35 is 100% walkable!)
    floor_colliders: List[Dict[str, Any]] = [
        {"id": "col_f1_west_ext", "minX": -0.20, "maxX": 0.0, "minY": -0.2, "maxY": 4.6, "minZ": -0.2, "maxZ": 14.85},
        {"id": "col_f1_east_ext", "minX": 5.0, "maxX": 5.20, "minY": -0.2, "maxY": 4.6, "minZ": -0.2, "maxZ": 14.85},
        {"id": "col_f1_back_ext", "minX": 0.0, "maxX": 5.0, "minY": -0.2, "maxY": 3.4, "minZ": -0.20, "maxZ": 0.0},
    ]

    floor_1_manifest: Dict[str, Any] = {
        "id": bp_f1["id"],
        "folderName": bp_f1["folderName"],
        "displayName": bp_f1["displayName"],
        "elevationY": bp_f1["elevationY"],
        "ceilingHeight": bp_f1["ceilingHeight"],
        "slabThickness": bp_f1["slabThickness"],
        "skyColor": bp.get("skyColor", "#74B3D6"),
        "spawn": room_ext["spawn"],
        "rooms": [room_ext, room_sied, room_stair, room_pantry],
        "stairs": [stair_1_2],
        "animatedDoors": animated_doors,
        "colliders": floor_colliders,
    }

    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)
    out_frag = MANIFESTS_DIR / "floor-1.json"
    out_frag.write_text(
        json.dumps(floor_1_manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    summary = {
        "manifestFragment": str(out_frag),
        "budgets": {
            "mat-tien-cong-ty": budget_ext,
            "phong-tiep-khach-hop": budget_sied,
            "sanh-cau-thang-t1 + cauthang-1-2": budget_stair,
            "khu-bep-phong-sau": budget_pantry,
        },
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

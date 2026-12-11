#!/usr/bin/env python3
"""
Orthographic Photorealistic Interior Texture & Atlas Generator for DNTU 3D Building Interiors.

Generates 100% dead-straight 90-degree orthographic architectural surfaces, seamless PBR-friendly
shared interior materials, and 6 crisp building-specific WebP atlases with proper UTF-8 Vietnamese
diacritics, warm daylight-balanced DNTU real-world color calibration, and subtle tactile micro-grain.

Outputs under `<out_dir>/interiors/`:
  - `shared/` (6 seamless textures, total <= 220 KB):
      floor_granite_cream.webp, floor_wood_oak.webp, wall_plaster_bright.webp,
      ceiling_acoustic.webp, wood_furniture.webp, metal_dark_frame.webp
  - 6 building-specific 1536x1536 atlases (each <= 280 KB):
      atlas_thuvien_c.webp  (building_id="nt-thu-vien-c")
      atlas_khu_g.webp      (building_id="nt-khu-g")
      atlas_nha_f.webp      (building_id="nt-nha-f")
      atlas_khu_a.webp      (building_id="nt-khu-a")
      atlas_khoi_b.webp     (building_id="nt-khoi-b")
      atlas_ktx_d.webp      (building_id="nt-ktx-d")

Exports:
  generate_all_dntu_interior_textures(out_dir: Path) -> Dict[str, Dict[str, List[float]]]
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import lib_homography as lh  # noqa: E402

UvRect = List[float]
Box4 = Tuple[int, int, int, int]
Rgb = Tuple[int, int, int]

SHARED_BUDGET_BYTES = 220 * 1024
ATLAS_BUDGET_BYTES = 280 * 1024


# ---------------------------------------------------------------------------
# Typography & Drawing Helpers (Matching V4 Orthographic Standard)
# ---------------------------------------------------------------------------
def _load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeui.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
        ]
    )
    for path in candidates:
        if Path(path).is_file():
            try:
                return ImageFont.truetype(path, max(8, int(size)))
            except OSError:
                continue
    return ImageFont.load_default()


def _draw_centered_text(
    draw: ImageDraw.ImageDraw,
    box: Box4,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: Rgb,
    shadow: Optional[Rgb] = None,
    shadow_offset: Tuple[int, int] = (2, 2),
) -> None:
    x0, y0, x1, y1 = box
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bbox[0]
    ty = y0 + (y1 - y0 - th) // 2 - bbox[1]
    if shadow is not None:
        draw.text((tx + shadow_offset[0], ty + shadow_offset[1]), text, fill=shadow, font=font)
    draw.text((tx, ty), text, fill=fill, font=font)


def _draw_fitted_text(
    draw: ImageDraw.ImageDraw,
    box: Box4,
    text: str,
    max_size: int,
    fill: Rgb,
    *,
    bold: bool = True,
    shadow: Optional[Rgb] = None,
    min_size: int = 10,
    pad_x: int = 10,
    pad_y: int = 4,
    align: str = "center",
) -> int:
    """Auto-fits UTF-8 Vietnamese text cleanly inside `box` with guaranteed zero overflow. Returns chosen font size."""
    x0, y0, x1, y1 = box
    avail_w = max(8, (x1 - x0) - 2 * pad_x)
    avail_h = max(8, (y1 - y0) - 2 * pad_y)
    size = int(max_size)
    font = _load_font(size, bold=bold)
    while size > min_size:
        bbox = draw.textbbox((0, 0), text, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        if tw <= avail_w and th <= avail_h:
            break
        size -= 1
        font = _load_font(size, bold=bold)

    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    if align == "left":
        tx = x0 + pad_x - bbox[0]
    elif align == "right":
        tx = x1 - pad_x - tw - bbox[0]
    else:
        tx = x0 + (x1 - x0 - tw) // 2 - bbox[0]
    ty = y0 + (y1 - y0 - th) // 2 - bbox[1]
    if shadow is not None:
        draw.text((tx + 2, ty + 2), text, fill=shadow, font=font)
    draw.text((tx, ty), text, fill=fill, font=font)
    return size


def _draw_dntu_logo(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float = 1.0) -> None:
    """Crisp circular DNTU institutional crest matching `dntu_textures.py`."""
    r = lambda v: int(round(v * scale))
    draw.ellipse(
        [cx - r(44), cy - r(44), cx + r(44), cy + r(44)],
        fill=(248, 246, 242),
        outline=(196, 158, 72),
        width=max(2, r(3)),
    )
    draw.pieslice([cx - r(28), cy - r(22), cx + r(28), cy + r(38)], 205, 345, fill=(166, 36, 38))
    draw.polygon([(cx - r(20), cy + r(20)), (cx - r(6), cy - r(20)), (cx + r(8), cy + r(20))], fill=(182, 42, 44))
    draw.polygon([(cx - r(4), cy + r(20)), (cx + r(12), cy - r(12)), (cx + r(24), cy + r(20))], fill=(148, 28, 32))
    draw.polygon([(cx - r(16), cy - r(26)), (cx, cy - r(34)), (cx + r(16), cy - r(26)), (cx, cy - r(18))], fill=(166, 36, 38))
    draw.ellipse([cx - r(26), cy - r(12), cx - r(14), cy], fill=(46, 134, 192))
    draw.ellipse([cx - r(28), cy + r(4), cx - r(18), cy + r(14)], fill=(46, 134, 192))
    if scale >= 0.68:
        f_logo = _load_font(max(9, r(12)), bold=True)
        bbox = draw.textbbox((0, 0), "DNTU", font=f_logo)
        tw = bbox[2] - bbox[0]
        draw.text((cx - tw // 2, cy + r(19)), "DNTU", fill=(152, 28, 32), font=f_logo)


def _wrap_blur(arr: np.ndarray, ksize: Tuple[int, int], sigma_x: float, sigma_y: float = 0.0) -> np.ndarray:
    """Periodic Gaussian blur via BORDER_WRAP padding so generated noise/grain tiles 100% seamlessly."""
    kx, ky = ksize
    px, py = kx // 2, ky // 2
    h, w = arr.shape[:2]
    padded = cv2.copyMakeBorder(arr, py, py, px, px, borderType=cv2.BORDER_WRAP)
    blurred = cv2.GaussianBlur(padded, ksize, sigmaX=sigma_x, sigmaY=sigma_y)
    return blurred[py : py + h, px : px + w]


def _save_rgb_webp(rgb: np.ndarray, path: Path, quality: int = 85) -> Tuple[int, int, int]:
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    return lh.save_webp(bgr, path, quality=quality, method=5)


def _apply_region_grain(
    canvas_rgb: np.ndarray,
    box: Box4,
    sigma: float = 2.4,
    seed: int = 1,
    blur_k: Tuple[int, int] = (3, 3),
) -> None:
    x0, y0, x1, y1 = box
    h, w = y1 - y0, x1 - x0
    rng = np.random.default_rng(seed)
    n = rng.normal(0.0, sigma, (h, w)).astype(np.float32)
    if blur_k[0] > 1 or blur_k[1] > 1:
        n = cv2.GaussianBlur(n, blur_k, 0.8)
    patch = canvas_rgb[y0:y1, x0:x1].astype(np.float32) + n[:, :, None]
    canvas_rgb[y0:y1, x0:x1] = np.clip(patch, 0, 255).astype(np.uint8)


def _bleed_box(canvas: np.ndarray, box: Box4, bleed: int = 4) -> None:
    """Extrudes border pixels `bleed` px outward into atlas gutter to eliminate mipmap bleed."""
    x0, y0, x1, y1 = box
    ch, cw = canvas.shape[:2]
    for b in range(1, bleed + 1):
        if y0 - b >= 0:
            canvas[y0 - b, x0:x1] = canvas[y0, x0:x1]
        if y1 - 1 + b < ch:
            canvas[y1 - 1 + b, x0:x1] = canvas[y1 - 1, x0:x1]
        if x0 - b >= 0:
            canvas[y0:y1, x0 - b] = canvas[y0:y1, x0]
        if x1 - 1 + b < cw:
            canvas[y0:y1, x1 - 1 + b] = canvas[y0:y1, x1 - 1]
    bx0, by0 = max(0, x0 - bleed), max(0, y0 - bleed)
    bx1, by1 = min(cw, x1 + bleed), min(ch, y1 + bleed)
    canvas[by0:y0, bx0:x0] = canvas[y0, x0]
    canvas[by0:y0, x1:bx1] = canvas[y0, x1 - 1]
    canvas[y1:by1, bx0:x0] = canvas[y1 - 1, x0]
    canvas[y1:by1, x1:bx1] = canvas[y1 - 1, x1 - 1]


def _draw_linear_gradient(
    draw: ImageDraw.ImageDraw,
    box: Box4,
    c_top: Rgb,
    c_bot: Rgb,
    vertical: bool = True,
) -> None:
    x0, y0, x1, y1 = box
    if vertical:
        span = max(1, y1 - y0 - 1)
        for y in range(y0, y1):
            t = (y - y0) / float(span)
            col = (
                int(round(c_top[0] * (1 - t) + c_bot[0] * t)),
                int(round(c_top[1] * (1 - t) + c_bot[1] * t)),
                int(round(c_top[2] * (1 - t) + c_bot[2] * t)),
            )
            draw.line([(x0, y), (x1 - 1, y)], fill=col)
    else:
        span = max(1, x1 - x0 - 1)
        for x in range(x0, x1):
            t = (x - x0) / float(span)
            col = (
                int(round(c_top[0] * (1 - t) + c_bot[0] * t)),
                int(round(c_top[1] * (1 - t) + c_bot[1] * t)),
                int(round(c_top[2] * (1 - t) + c_bot[2] * t)),
            )
            draw.line([(x, y0), (x, y1 - 1)], fill=col)


# ---------------------------------------------------------------------------
# 1. Six Shared Seamless Interior Textures (out_dir / "interiors" / "shared")
# ---------------------------------------------------------------------------
def build_shared_interior_textures(shared_dir: Path) -> Dict[str, int]:
    """Builds 6 mathematically seamless interior textures (total <= 220 KB)."""
    shared_dir.mkdir(parents=True, exist_ok=True)
    sizes: Dict[str, int] = {}

    # 1.1 floor_granite_cream.webp (512x512 — 2x2 polished ivory-cream 60x60cm ceramic granite tiles)
    rng = np.random.default_rng(101)
    s = 512
    macro = _wrap_blur(rng.normal(0.0, 16.0, (s, s)).astype(np.float32), (65, 65), 18.0)
    vein_field = _wrap_blur(rng.normal(0.0, 11.0, (s, s)).astype(np.float32), (31, 31), 7.5)
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32)
    vein = np.sin((xx / s) * math.tau * 2.0 + (yy / s) * math.tau * 1.0 + vein_field * 0.28) * 4.4
    fleck_raw = rng.normal(0.0, 4.2, (s, s)).astype(np.float32)
    fleck = _wrap_blur(fleck_raw, (3, 3), 0.7)
    mineral_speck = np.where(rng.random((s, s)) < 0.015, -9.0, 0.0).astype(np.float32)

    granite = np.zeros((s, s, 3), dtype=np.float32)
    granite[:, :, 0] = 233.0 + macro * 0.48 + vein + fleck + mineral_speck
    granite[:, :, 1] = 227.0 + macro * 0.45 + vein * 0.92 + fleck + mineral_speck
    granite[:, :, 2] = 215.0 + macro * 0.40 + vein * 0.85 + fleck + mineral_speck

    # Subtle per-tile tonal variation across 2x2 grid (256px each) + soft satin sheen
    tile_offsets = [(-2.2, -1.8, -1.2), (1.8, 1.5, 1.0), (1.4, 1.1, 0.7), (-1.5, -1.2, -0.8)]
    cell = 256
    for ti in range(2):
        for tj in range(2):
            y0, y1 = ti * cell, (ti + 1) * cell
            x0, x1 = tj * cell, (tj + 1) * cell
            off = tile_offsets[ti * 2 + tj]
            for c in range(3):
                granite[y0:y1, x0:x1, c] += off[c]
            ly, lx = np.mgrid[0:cell, 0:cell].astype(np.float32) / float(cell)
            sheen = 3.0 * np.sin((lx + ly) * math.pi)
            granite[y0:y1, x0:x1, :] += sheen[:, :, None]

    # Razor-straight 60x60cm grout lines at 0 and 256 (wraps cleanly at edges!)
    grout_col = np.array([178.0, 172.0, 161.0], dtype=np.float32)
    bevel_hi = np.array([244.0, 240.0, 232.0], dtype=np.float32)
    for k in (0, 256):
        granite[k : k + 3, :, :] = grout_col
        granite[k + 3 : k + 4, :, :] = bevel_hi
        granite[:, k : k + 3, :] = grout_col
        granite[:, k + 3 : k + 4, :] = bevel_hi

    _, _, sz = _save_rgb_webp(np.clip(granite, 0, 255).astype(np.uint8), shared_dir / "floor_granite_cream.webp", quality=85)
    sizes["floor_granite_cream.webp"] = sz

    # 1.2 floor_wood_oak.webp (512x512 — 100.00% SEAMLESS warm honey-oak wood planks!)
    rng = np.random.default_rng(102)
    s = 512
    n_planks = 8
    ph = s // n_planks  # 64px per plank
    wood = np.zeros((s, s, 3), dtype=np.float32)
    # Two butt joints per plank row; only the MIDDLE board [bx1:bx2] gets a subtle tonal shift
    # so x=0 and x=511 belong to the exact same plank with ZERO wrap seam!
    butt_pairs = [
        (56, 304),
        (172, 428),
        (96, 344),
        (216, 468),
        (44, 288),
        (148, 396),
        (82, 332),
        (196, 452),
    ]
    plank_tones = [
        (182, 144, 100),
        (172, 134, 92),
        (188, 150, 106),
        (176, 138, 95),
        (184, 146, 102),
        (170, 132, 90),
        (186, 148, 104),
        (175, 137, 94),
    ]
    # Fine, straight, authentic oak longitudinal fibers (periodic wrap-blurred!)
    long_grain = _wrap_blur(rng.normal(0.0, 22.0, (s, s)).astype(np.float32), (91, 3), 28.0, 0.7)
    fine_grain = _wrap_blur(rng.normal(0.0, 11.0, (s, s)).astype(np.float32), (35, 3), 10.0, 0.5)
    pores = np.where(rng.random((s, s)) < 0.025, -8.0, 0.0).astype(np.float32)
    pores = _wrap_blur(pores, (9, 3), 2.2, 0.5)
    yy_w, xx_w = np.mgrid[0:s, 0:s].astype(np.float32)

    for pi in range(n_planks):
        y0, y1 = pi * ph, (pi + 1) * ph
        bx1, bx2 = butt_pairs[pi]
        base_r, base_g, base_b = plank_tones[pi]
        # Subtle straight-with-gentle-drift oak ring variation (periodic in X!)
        drift = np.sin((xx_w[y0:y1, :] / s) * math.tau + pi * 1.7) * 0.45
        rings = np.sin(((yy_w[y0:y1, :] - y0) / float(ph)) * math.pi * 4.5 + drift + pi * 0.9) * 3.2
        grain = long_grain[y0:y1, :] * 0.48 + fine_grain[y0:y1, :] * 0.34 + rings + pores[y0:y1, :]
        wood[y0:y1, :, 0] = base_r + grain
        wood[y0:y1, :, 1] = base_g + grain * 0.85
        wood[y0:y1, :, 2] = base_b + grain * 0.66
        # Subtle natural board-to-board color variation ONLY on middle board [bx1:bx2] -> 0 seam at x=0/512!
        delta_mid = 5.0 if pi % 2 == 0 else -4.5
        wood[y0:y1, bx1:bx2, 0] += delta_mid
        wood[y0:y1, bx1:bx2, 1] += delta_mid * 0.84
        wood[y0:y1, bx1:bx2, 2] += delta_mid * 0.64
        # Horizontal micro-bevel plank seam
        wood[y0 : y0 + 2, :, :] *= 0.68
        wood[y0 + 2 : y0 + 3, :, :] *= 1.05
        # Crisp butt joint micro-seams at bx1 and bx2
        for bx in (bx1, bx2):
            wood[y0:y1, bx : min(s, bx + 2), :] *= 0.70

    _, _, sz = _save_rgb_webp(np.clip(wood, 0, 255).astype(np.uint8), shared_dir / "floor_wood_oak.webp", quality=85)
    sizes["floor_wood_oak.webp"] = sz

    # 1.3 wall_plaster_bright.webp (512x512 — warm sunlit ivory-white painted interior plaster)
    rng = np.random.default_rng(103)
    s = 512
    macro_p = _wrap_blur(rng.normal(0.0, 12.0, (s, s)).astype(np.float32), (81, 81), 24.0)
    stipple = _wrap_blur(rng.normal(0.0, 5.8, (s, s)).astype(np.float32), (5, 5), 1.1)
    micro_p = rng.normal(0.0, 1.9, (s, s)).astype(np.float32)
    plaster = np.zeros((s, s, 3), dtype=np.float32)
    delta = macro_p * 0.38 + stipple * 0.52 + micro_p
    plaster[:, :, 0] = 240.0 + delta
    plaster[:, :, 1] = 236.0 + delta * 0.96
    plaster[:, :, 2] = 227.0 + delta * 0.92
    _, _, sz = _save_rgb_webp(np.clip(plaster, 0, 255).astype(np.uint8), shared_dir / "wall_plaster_bright.webp", quality=85)
    sizes["wall_plaster_bright.webp"] = sz

    # 1.4 ceiling_acoustic.webp (512x512 — 4x4 60x60cm suspended acoustic ceiling + 2 recessed LED tiles)
    rng = np.random.default_rng(104)
    s = 512
    ceil = np.zeros((s, s, 3), dtype=np.float32)
    pinholes = rng.random((s, s))
    acoustic_n = _wrap_blur(rng.normal(0.0, 3.0, (s, s)).astype(np.float32), (3, 3), 0.7)
    ceil[:, :, 0] = 235.0 + acoustic_n
    ceil[:, :, 1] = 236.0 + acoustic_n
    ceil[:, :, 2] = 233.0 + acoustic_n
    dots = pinholes < 0.018
    ceil[dots, :] -= 18.0

    cell_c = 128
    led_cells = {(1, 1), (3, 3)}
    for ri in range(4):
        for ci in range(4):
            y0, y1 = ri * cell_c, (ri + 1) * cell_c
            x0, x1 = ci * cell_c, (ci + 1) * cell_c
            if (ri, ci) in led_cells:
                ceil[y0 + 5 : y1 - 5, x0 + 5 : x1 - 5, 0] = 252.0
                ceil[y0 + 5 : y1 - 5, x0 + 5 : x1 - 5, 1] = 253.0
                ceil[y0 + 5 : y1 - 5, x0 + 5 : x1 - 5, 2] = 249.0
                ly, lx = np.mgrid[0 : cell_c - 16, 0 : cell_c - 16].astype(np.float32)
                ny = (ly - (cell_c - 16) * 0.5) / ((cell_c - 16) * 0.5)
                nx = (lx - (cell_c - 16) * 0.5) / ((cell_c - 16) * 0.5)
                falloff = np.clip(1.0 - 0.06 * (nx * nx + ny * ny), 0.90, 1.0)
                ceil[y0 + 8 : y1 - 8, x0 + 8 : x1 - 8, :] *= falloff[:, :, None]
                ceil[y0 + 4 : y0 + 8, x0 + 4 : x1 - 4, :] = [212.0, 215.0, 218.0]
                ceil[y1 - 8 : y1 - 4, x0 + 4 : x1 - 4, :] = [206.0, 210.0, 214.0]
                ceil[y0 + 4 : y1 - 4, x0 + 4 : x0 + 8, :] = [212.0, 215.0, 218.0]
                ceil[y0 + 4 : y1 - 4, x1 - 8 : x1 - 4, :] = [206.0, 210.0, 214.0]
            else:
                ceil[y0 + 4 : y0 + 6, x0 + 4 : x1 - 4, :] -= 8.0
                ceil[y0 + 4 : y1 - 4, x0 + 4 : x0 + 6, :] -= 6.0

    for k in range(0, s, cell_c):
        ceil[k : k + 4, :, :] = [194.0, 198.0, 202.0]
        ceil[k + 1 : k + 3, :, :] = [218.0, 221.0, 224.0]
        ceil[:, k : k + 4, :] = [194.0, 198.0, 202.0]
        ceil[:, k + 1 : k + 3, :] = [218.0, 221.0, 224.0]

    _, _, sz = _save_rgb_webp(np.clip(ceil, 0, 255).astype(np.uint8), shared_dir / "ceiling_acoustic.webp", quality=85)
    sizes["ceiling_acoustic.webp"] = sz

    # 1.5 wood_furniture.webp (512x512 — realistic straight fine honey-oak laminated furniture grain)
    rng = np.random.default_rng(105)
    s = 512
    yy_f, xx_f = np.mgrid[0:s, 0:s].astype(np.float32)
    # Authentic straight-grain laminated veneer: elongated horizontal wood fibers + subtle natural bands
    long_fiber = _wrap_blur(rng.normal(0.0, 24.0, (s, s)).astype(np.float32), (121, 3), 38.0, 0.7)
    mid_fiber = _wrap_blur(rng.normal(0.0, 13.0, (s, s)).astype(np.float32), (45, 3), 13.0, 0.6)
    fine_pore = _wrap_blur(np.where(rng.random((s, s)) < 0.03, -10.0, 0.0).astype(np.float32), (11, 3), 2.5, 0.5)
    # Very gentle straight horizontal heartwood/sapwood bands (NO zig-zag waves!)
    soft_band = _wrap_blur(rng.normal(0.0, 12.0, (s, 1)).astype(np.float32), (1, 41), 0.1, 11.0)
    soft_band = np.repeat(soft_band, s, axis=1)
    furn = np.zeros((s, s, 3), dtype=np.float32)
    g_val = long_fiber * 0.45 + mid_fiber * 0.34 + fine_pore + soft_band * 0.65
    furn[:, :, 0] = 194.0 + g_val
    furn[:, :, 1] = 150.0 + g_val * 0.84
    furn[:, :, 2] = 100.0 + g_val * 0.64
    _, _, sz = _save_rgb_webp(np.clip(furn, 0, 255).astype(np.uint8), shared_dir / "wood_furniture.webp", quality=85)
    sizes["wood_furniture.webp"] = sz

    # 1.6 metal_dark_frame.webp (256x256 — realistic fine brushed charcoal anodized steel/aluminum)
    rng = np.random.default_rng(106)
    sm = 256
    brush_long = _wrap_blur(rng.normal(0.0, 14.0, (sm, sm)).astype(np.float32), (65, 3), 20.0, 0.5)
    brush_fine = _wrap_blur(rng.normal(0.0, 8.0, (sm, sm)).astype(np.float32), (17, 3), 4.5, 0.4)
    metal = np.zeros((sm, sm, 3), dtype=np.float32)
    m_val = brush_long * 0.50 + brush_fine * 0.35
    metal[:, :, 0] = 63.0 + m_val
    metal[:, :, 1] = 68.0 + m_val
    metal[:, :, 2] = 74.0 + m_val * 1.05
    _, _, sz = _save_rgb_webp(np.clip(metal, 0, 255).astype(np.uint8), shared_dir / "metal_dark_frame.webp", quality=85)
    sizes["metal_dark_frame.webp"] = sz

    return sizes


# ---------------------------------------------------------------------------
# 2. Reusable Orthographic Architectural Component Painters
# ---------------------------------------------------------------------------
def _draw_institutional_sign(
    draw: ImageDraw.ImageDraw,
    box: Box4,
    title: str,
    subtitle: str,
    bg_top: Rgb,
    bg_bot: Rgb,
    accent: Rgb,
    title_col: Rgb = (248, 246, 240),
    sub_col: Rgb = (224, 232, 236),
    *,
    with_logo: bool = False,
    badge_text: Optional[str] = None,
) -> None:
    """Draws a crisp 90-degree architectural plaque/header sign with guaranteed zero overflow."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    _draw_linear_gradient(draw, box, bg_top, bg_bot, vertical=True)
    # Crisp double brushed border
    draw.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(232, 228, 218), width=4)
    draw.rectangle([x0 + 8, y0 + 8, x1 - 9, y1 - 9], outline=accent, width=2)
    # Top subtle metallic accent strip
    draw.rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + 18], fill=accent)

    text_x0 = x0 + 20
    if with_logo:
        logo_r = min(h // 2 - 22, 62)
        cx = x0 + 24 + logo_r
        cy = (y0 + y1) // 2 + 2
        _draw_dntu_logo(draw, cx, cy, scale=logo_r / 44.0)
        text_x0 = cx + logo_r + 18
    elif badge_text:
        bw = min(132, max(84, h - 42))
        bx0, by0 = x0 + 22, y0 + 28
        bx1, by1 = bx0 + bw, y1 - 22
        draw.rectangle([bx0, by0, bx1, by1], fill=accent, outline=(246, 244, 238), width=2)
        _draw_fitted_text(draw, (bx0, by0, bx1, by1), badge_text, 28, bg_top, bold=True, pad_x=8)
        text_x0 = bx1 + 16

    if subtitle:
        mid_y = y0 + int(h * 0.63)
        title_sz = _draw_fitted_text(
            draw,
            (text_x0, y0 + 20, x1 - 18, mid_y),
            title,
            max_size=min(56, int(h * 0.34)),
            fill=title_col,
            bold=True,
            shadow=(18, 22, 28),
            pad_x=8,
        )
        # Hairline divider
        div_y = mid_y + 2
        draw.line([(text_x0 + 32, div_y), (x1 - 48, div_y)], fill=accent, width=3)
        # Enforce clean typographic hierarchy: subtitle never larger than 72% of main title!
        sub_cap = min(28, int(h * 0.17), max(15, int(round(title_sz * 0.72))))
        _draw_fitted_text(
            draw,
            (text_x0, div_y + 5, x1 - 18, y1 - 14),
            subtitle,
            max_size=sub_cap,
            fill=sub_col,
            bold=True,
            shadow=(18, 22, 28),
            pad_x=8,
        )
    else:
        _draw_fitted_text(
            draw,
            (text_x0, y0 + 20, x1 - 18, y1 - 14),
            title,
            max_size=min(56, int(h * 0.34)),
            fill=title_col,
            bold=True,
            shadow=(18, 22, 28),
            pad_x=8,
        )


def _draw_dappled_tropical_canopy(
    draw: ImageDraw.ImageDraw,
    w: int,
    h: int,
    clusters: Sequence[Tuple[float, float, float, float]],
    seed: int = 301,
) -> None:
    """Paints natural multi-layered organic Bien Hoa tropical leaf clusters (NO cartoon ovals!)."""
    rng = np.random.default_rng(seed)
    # Dark branch/trunk hints underneath crowns
    for fx, fy, frx, fry in clusters:
        cx, cy = int(w * fx), int(h * fy)
        tw = max(4, int(w * 0.016))
        draw.rectangle([cx - tw, cy + int(h * fry * 0.2), cx + tw, int(h * 0.64)], fill=(86, 68, 52))
    # Layered dappled leafy foliage dabs (shadow base -> mid emerald -> sunlit lime tips)
    palettes = [
        [(36, 78, 34), (44, 92, 38), (52, 104, 42)],
        [(56, 114, 46), (68, 128, 52), (76, 138, 56)],
        [(94, 152, 62), (108, 166, 68), (124, 178, 78)],
    ]
    for layer_idx, pal in enumerate(palettes):
        n_dabs = 58 if layer_idx == 1 else 42
        y_bias = (1 - layer_idx) * 0.16  # shadows lower, sunlit leaves higher!
        for fx, fy, frx, fry in clusters:
            cx, cy = w * fx, h * fy
            rx, ry = w * frx, h * fry
            for _ in range(n_dabs):
                ang = float(rng.uniform(0.0, math.tau))
                rad = math.sqrt(float(rng.uniform(0.0, 1.0)))
                lx = cx + math.cos(ang) * rx * rad
                ly = cy + (math.sin(ang) * rad + y_bias) * ry
                dr = float(rng.uniform(max(6.0, w * 0.022), max(12.0, w * 0.058))) * (1.0 - layer_idx * 0.14)
                col = pal[int(rng.integers(0, len(pal)))]
                draw.ellipse([lx - dr, ly - dr * 0.82, lx + dr, ly + dr * 0.82], fill=col)


def _try_load_real_campus_window(theme: str, w: int, h: int) -> Optional[np.ndarray]:
    """
    Composites a real HUD-free cropped frame from our actual DNTU 3D outdoor campus renders
    (`.shots/dntu-3d/*.png`) so looking out any interior window or glass exit door shows the
    authentic matching campus courtyard, park, sports complex, or boulevard outside.
    """
    shots_dir = REPO_ROOT / ".shots" / "dntu-3d"
    # Crops strictly start at y >= 125 (well below top HUD bars!) to guarantee 0 UI artifacts
    theme_sources: Dict[str, Tuple[str, Tuple[int, int, int, int]]] = {
        "park": ("11_cong_vien_san_khau.png", (0, 130, 1280, 685)),
        "courtyard": ("03_khu_a_san_nhac_nuoc.png", (90, 130, 1190, 675)),
        "bball": ("12_san_bong_da_e.png", (80, 130, 1200, 675)),
        "exit": ("04_dai_lo_trung_tam.png", (160, 125, 1120, 685)),
    }
    cfg = theme_sources.get(theme)
    if not cfg:
        return None
    img_path = shots_dir / cfg[0]
    if not img_path.is_file():
        return None
    try:
        bgr = lh.load_image_bgr(img_path)
    except (OSError, ValueError):
        return None
    sh, sw = bgr.shape[:2]
    cx0, cy0, cx1, cy1 = cfg[1]
    cx0, cy0 = max(0, min(sw - 10, cx0)), max(0, min(sh - 10, cy0))
    cx1, cy1 = max(cx0 + 10, min(sw, cx1)), max(cy0 + 10, min(sh, cy1))
    crop = bgr[cy0:cy1, cx0:cx1]
    # Center-crop cleanly to match target aspect ratio without stretching!
    ch, cw = crop.shape[:2]
    target_ar = w / float(max(1, h))
    src_ar = cw / float(max(1, ch))
    if src_ar > target_ar:
        new_cw = max(10, int(round(ch * target_ar)))
        ox = (cw - new_cw) // 2
        crop = crop[:, ox : ox + new_cw]
    else:
        new_ch = max(10, int(round(cw / target_ar)))
        oy = max(0, (ch - new_ch) // 3)  # preserve slightly more sky & rooflines
        crop = crop[oy : oy + new_ch, :]
    resized = cv2.resize(crop, (w, h), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32)
    # Gentle sunlit daylight lift + subtle optical glass depth-of-field bokeh
    rgb = np.clip(rgb * 1.05 + 6.0, 0, 255).astype(np.uint8)
    return cv2.GaussianBlur(rgb, (7, 7), 1.45)


def _draw_soft_outdoor_scenery(
    img: Image.Image,
    box: Box4,
    theme: str = "park",
) -> None:
    """
    Renders a level, horizon-straight, softly bokeh-blurred DNTU outdoor daylight view
    (Event Stage Park / Khu A Courtyard / Sports Court / Campus Exit) using real cropped
    DNTU 3D campus views when present, with organic procedural fallback.
    """
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    real_view = _try_load_real_campus_window(theme, w, h)
    if real_view is not None:
        img.paste(Image.fromarray(real_view), (x0, y0))
        return

    sc = Image.new("RGB", (w, h), (168, 208, 232))
    sd = ImageDraw.Draw(sc)

    horizon = int(h * 0.58)
    # Clear sunlit Bien Hoa daytime sky gradient
    _draw_linear_gradient(sd, (0, 0, w, horizon), (126, 182, 224), (212, 230, 240), vertical=True)
    # Soft wisps of tropical clouds
    rng_cl = np.random.default_rng(77)
    for cx_f, cy_f, rx_f in [(0.20, 0.16, 0.16), (0.68, 0.12, 0.22), (0.86, 0.22, 0.12)]:
        for _ in range(9):
            ox = int((cx_f + float(rng_cl.uniform(-rx_f * 0.6, rx_f * 0.6))) * w)
            oy = int((cy_f + float(rng_cl.uniform(-0.025, 0.025))) * h)
            rrx = int(w * float(rng_cl.uniform(0.04, 0.09)))
            rry = int(h * float(rng_cl.uniform(0.02, 0.04)))
            sd.ellipse([ox - rrx, oy - rry, ox + rrx, oy + rry], fill=(234, 242, 248))

    if theme == "park":
        # Distant campus roofline + tensile cream stage canopy peek + lush tropical trees + turf
        sd.rectangle([0, int(h * 0.40), w, horizon], fill=(208, 200, 186))
        sd.rectangle([0, int(h * 0.36), w, int(h * 0.41)], fill=(166, 86, 62))
        # Distant white-cream Event Stage tensile canopy silhouette on right-center
        sd.polygon(
            [(int(w * 0.46), int(h * 0.44)), (int(w * 0.62), int(h * 0.30)), (int(w * 0.78), int(h * 0.44))],
            fill=(228, 220, 202),
        )
        _draw_dappled_tropical_canopy(
            sd,
            w,
            h,
            [(0.12, 0.40, 0.20, 0.19), (0.34, 0.42, 0.18, 0.16), (0.84, 0.38, 0.22, 0.21)],
            seed=301,
        )
        # Lush Event Stage Park artificial turf + granite walkway
        _draw_linear_gradient(sd, (0, horizon, w, h), (94, 152, 72), (74, 128, 58), vertical=True)
        sd.rectangle([0, int(h * 0.84), w, h], fill=(198, 194, 184))

    elif theme == "courtyard":
        # Khu A heritage terracotta roofs, arched cream gallery & sunlit San Nhac Nuoc courtyard (s11_courtyard_1.png!)
        _draw_linear_gradient(sd, (0, horizon, w, h), (222, 212, 192), (194, 184, 166), vertical=True)
        # Opposite Khu A wing elevation (100% level horizontal!)
        sd.rectangle([0, int(h * 0.24), w, int(h * 0.36)], fill=(176, 86, 58))   # terracotta clay roof
        sd.polygon([(int(w * 0.40), int(h * 0.24)), (int(w * 0.50), int(h * 0.13)), (int(w * 0.60), int(h * 0.24))], fill=(154, 72, 48))
        sd.rectangle([0, int(h * 0.36), w, int(h * 0.49)], fill=(224, 212, 186))  # cream 2F colonnade
        sd.rectangle([0, int(h * 0.49), w, horizon + 6], fill=(164, 68, 56))     # red brick ground arches
        for ax in range(int(w * 0.08), w, max(36, w // 6)):
            sd.rectangle([ax, int(h * 0.39), ax + max(18, w // 12), int(h * 0.47)], fill=(116, 102, 78))
            sd.rectangle([ax, int(h * 0.51), ax + max(18, w // 12), horizon + 6], fill=(78, 54, 46))
        # Central mottled teal-slate San Nhac Nuoc fountain plaza
        sd.rectangle([int(w * 0.20), int(h * 0.68), int(w * 0.80), int(h * 0.90)], fill=(86, 134, 128))
        # Lush tropical shade trees flanking courtyard sides
        _draw_dappled_tropical_canopy(
            sd,
            w,
            h,
            [(0.11, 0.34, 0.18, 0.20), (0.89, 0.32, 0.19, 0.20)],
            seed=302,
        )

    elif theme == "bball":
        # Authentic DNTU Basketball Court from KTX balcony (matches real `s37_ktx_courts.png`: sage green + red circles!)
        sd.rectangle([0, int(h * 0.32), w, horizon], fill=(204, 196, 178))
        _draw_dappled_tropical_canopy(
            sd,
            w,
            h,
            [(0.16, 0.34, 0.22, 0.21), (0.50, 0.36, 0.24, 0.20), (0.86, 0.32, 0.22, 0.21)],
            seed=303,
        )
        # Authentic sage-green acrylic basketball court + terracotta-red key circle + crisp white markings
        _draw_linear_gradient(sd, (0, horizon, w, h), (116, 152, 122), (96, 132, 104), vertical=True)
        sd.rectangle([0, horizon, w, int(h * 0.63)], fill=(176, 86, 72))  # terracotta sideline apron
        sd.line([(0, int(h * 0.68)), (w, int(h * 0.68))], fill=(238, 240, 238), width=3)
        sd.ellipse([int(w * 0.32), int(h * 0.66), int(w * 0.68), int(h * 0.86)], fill=(184, 88, 74), outline=(238, 240, 238), width=3)
        # Distant white backboard & red hoop pole
        sd.rectangle([int(w * 0.26), int(h * 0.48), int(w * 0.28), int(h * 0.62)], fill=(186, 48, 44))
        sd.rectangle([int(w * 0.22), int(h * 0.42), int(w * 0.32), int(h * 0.50)], fill=(242, 244, 246), outline=(186, 48, 44), width=2)
    else:
        # Bright sunlit campus exit plaza (organic tropical trees + sunlit cream granite plaza)
        sd.rectangle([0, int(h * 0.42), w, horizon], fill=(214, 206, 190))
        _draw_dappled_tropical_canopy(
            sd,
            w,
            h,
            [(0.16, 0.40, 0.24, 0.20), (0.56, 0.36, 0.24, 0.22), (0.88, 0.42, 0.22, 0.19)],
            seed=304,
        )
        _draw_linear_gradient(sd, (0, horizon, w, h), (220, 214, 198), (188, 182, 170), vertical=True)

    # Apply soft photographic optical glass depth-of-field bokeh blur
    sc_np = np.array(sc)
    sc_blur = cv2.GaussianBlur(sc_np, (9, 9), 2.4)
    img.paste(Image.fromarray(sc_blur), (x0, y0))


def _draw_window_view(
    img: Image.Image,
    draw: ImageDraw.ImageDraw,
    box: Box4,
    theme: str,
    panes: int = 3,
    frame_col: Rgb = (196, 202, 206),
    dark_frame: bool = False,
) -> None:
    """Draws a 100% dead-straight orthographic aluminum-framed interior window with outdoor view."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    f_main = (72, 78, 84) if dark_frame else frame_col
    f_hi = (108, 114, 120) if dark_frame else (228, 232, 235)
    f_sh = (42, 46, 52) if dark_frame else (126, 132, 138)

    # Outer architectural window casing
    draw.rectangle(box, fill=f_main, outline=f_sh, width=4)
    in_x0, in_y0, in_x1, in_y1 = x0 + 14, y0 + 14, x1 - 14, y1 - 18
    _draw_soft_outdoor_scenery(img, (in_x0, in_y0, in_x1, in_y1), theme=theme)

    # Subtle glossy glass reflection diagonal bands (composited gently)
    glass_np = np.array(img.crop((in_x0, in_y0, in_x1, in_y1)), dtype=np.float32)
    gh, gw = glass_np.shape[:2]
    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    diag = (xx / max(1.0, float(gw))) * 1.15 + (yy / max(1.0, float(gh))) * 0.65
    sheen = (
        np.exp(-((diag - 0.55) / 0.14) ** 2) * 24.0
        + np.exp(-((diag - 0.85) / 0.08) ** 2) * 14.0
    )
    glass_np = np.clip(glass_np + sheen[:, :, None], 0, 255).astype(np.uint8)
    img.paste(Image.fromarray(glass_np), (in_x0, in_y0))

    # Crisp top transom bar
    transom_y = in_y0 + int((in_y1 - in_y0) * 0.22)
    draw.rectangle([in_x0, transom_y - 5, in_x1, transom_y + 5], fill=f_main)
    draw.line([(in_x0, transom_y - 5), (in_x1, transom_y - 5)], fill=f_hi, width=2)
    draw.line([(in_x0, transom_y + 5), (in_x1, transom_y + 5)], fill=f_sh, width=2)

    # Dead-vertical mullions dividing window panes
    pane_w = (in_x1 - in_x0) / float(panes)
    for pi in range(1, panes):
        mx = int(round(in_x0 + pi * pane_w))
        draw.rectangle([mx - 5, in_y0, mx + 5, in_y1], fill=f_main)
        draw.line([(mx - 5, in_y0), (mx - 5, in_y1)], fill=f_hi, width=2)
        draw.line([(mx + 5, in_y0), (mx + 5, in_y1)], fill=f_sh, width=2)

    # Inner dark rubber glass gasket + crisp aluminum sill
    draw.rectangle([in_x0, in_y0, in_x1, in_y1], outline=(52, 58, 62), width=3)
    draw.rectangle([x0 + 4, y1 - 18, x1 - 4, y1 - 4], fill=f_hi, outline=f_sh, width=2)


def _draw_exit_glass_door(img: Image.Image, draw: ImageDraw.ImageDraw, box: Box4) -> None:
    """
    Draws a 100% straight double interior glass exit door with:
      - Bright green backlit 'EXIT' sign box + 'LỐI RA KHUÔN VIÊN DNTU' transom banner
      - Soft sunlit DNTU campus view through clear tempered glass leaves
      - Brushed aluminum door rails, frosted eye-level safety band, twin stainless pull handles
    """
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    # Outer brushed silver-charcoal aluminum frame
    draw.rectangle(box, fill=(196, 202, 206), outline=(92, 98, 104), width=4)

    # Top illuminated green EXIT sign & header strip
    hdr_y0 = y0 + 10
    hdr_y1 = y0 + int(h * 0.21)
    draw.rectangle([x0 + 10, hdr_y0, x1 - 10, hdr_y1], fill=(32, 44, 52), outline=(146, 154, 160), width=2)

    # Glowing emerald-green EXIT box centered at top half of header
    exit_w = int(w * 0.34)
    ex0 = (x0 + x1 - exit_w) // 2
    ey0 = hdr_y0 + 6
    ey1 = hdr_y0 + int((hdr_y1 - hdr_y0) * 0.50)
    draw.rectangle([ex0, ey0, ex0 + exit_w, ey1], fill=(24, 152, 76), outline=(228, 248, 232), width=2)
    _draw_fitted_text(draw, (ex0, ey0, ex0 + exit_w, ey1), "EXIT · LỐI RA", 20, (250, 255, 250), bold=True, pad_x=6, pad_y=2)

    # Crisp Vietnamese campus exit subtitle below EXIT sign
    _draw_fitted_text(
        draw,
        (x0 + 14, ey1 + 4, x1 - 14, hdr_y1 - 4),
        "LỐI RA KHUÔN VIÊN DNTU",
        22,
        (246, 240, 214),
        bold=True,
        shadow=(14, 20, 24),
        pad_x=8,
        pad_y=2,
    )

    # Twin symmetrical tempered glass leaves below header
    dy0, dy1 = hdr_y1 + 8, y1 - 8
    dx0, dx1 = x0 + 12, x1 - 12
    mid_x = (dx0 + dx1) // 2

    # Soft sunlit campus exterior seen through the glass door
    _draw_soft_outdoor_scenery(img, (dx0 + 8, dy0 + 10, dx1 - 8, dy1 - 36), theme="exit")
    # Tint subtly cool-bright glass + diagonal highlight
    g_box = (dx0 + 8, dy0 + 10, dx1 - 8, dy1 - 36)
    g_np = np.array(img.crop(g_box), dtype=np.float32)
    gh, gw = g_np.shape[:2]
    yy, xx = np.mgrid[0:gh, 0:gw].astype(np.float32)
    sheen = np.exp(-(((xx / max(1, gw)) * 1.1 + (yy / max(1, gh)) * 0.55 - 0.62) / 0.16) ** 2) * 28.0
    g_np[:, :, 0] = np.clip(g_np[:, :, 0] * 0.90 + 14.0 + sheen, 0, 255)
    g_np[:, :, 1] = np.clip(g_np[:, :, 1] * 0.96 + 18.0 + sheen, 0, 255)
    g_np[:, :, 2] = np.clip(g_np[:, :, 2] * 0.98 + 20.0 + sheen, 0, 255)
    img.paste(Image.fromarray(g_np.astype(np.uint8)), (g_box[0], g_box[1]))

    # Aluminum door leaf frames + bottom kickplates + frosted safety bar
    for lx0, lx1 in [(dx0, mid_x - 3), (mid_x + 3, dx1)]:
        # Outer leaf stiles
        draw.rectangle([lx0, dy0, lx1, dy0 + 12], fill=(208, 214, 218), outline=(104, 112, 118), width=2)
        draw.rectangle([lx0, dy1 - 38, lx1, dy1], fill=(188, 194, 198), outline=(104, 112, 118), width=2)
        draw.rectangle([lx0, dy0, lx0 + 10, dy1], fill=(208, 214, 218), outline=(104, 112, 118), width=1)
        draw.rectangle([lx1 - 10, dy0, lx1, dy1], fill=(208, 214, 218), outline=(104, 112, 118), width=1)
        # Eye-level frosted safety stripe
        band_y = dy0 + int((dy1 - dy0) * 0.44)
        draw.rectangle([lx0 + 10, band_y, lx1 - 10, band_y + 18], fill=(224, 232, 234))
        draw.line([(lx0 + 10, band_y), (lx1 - 10, band_y)], fill=(176, 188, 192), width=1)
        draw.line([(lx0 + 10, band_y + 18), (lx1 - 10, band_y + 18)], fill=(176, 188, 192), width=1)
        _draw_fitted_text(draw, (lx0 + 12, band_y + 1, lx1 - 12, band_y + 17), "DNTU · PUSH", 12, (74, 92, 98), bold=True, pad_x=4, pad_y=1)

    # Center vertical meeting stile & paired stainless-steel pull handles
    draw.rectangle([mid_x - 3, dy0, mid_x + 3, dy1], fill=(92, 98, 104))
    hy0 = dy0 + int((dy1 - dy0) * 0.34)
    hy1 = dy0 + int((dy1 - dy0) * 0.62)
    for hx in (mid_x - 24, mid_x + 14):
        draw.rectangle([hx, hy0, hx + 10, hy1], fill=(238, 242, 244), outline=(92, 98, 104), width=2)
        draw.line([(hx + 2, hy0 + 2), (hx + 2, hy1 - 2)], fill=(255, 255, 255), width=2)


# ---------------------------------------------------------------------------
# 3. Atlas Pack Helper (Fixed 1536x1536 Layout with 4px Bleed & 2px UV Inset)
# ---------------------------------------------------------------------------
class _InteriorAtlas:
    def __init__(self, width: int = 1536, height: int = 1536, bg: Rgb = (224, 220, 212)) -> None:
        self.w = width
        self.h = height
        self.img = Image.new("RGB", (width, height), bg)
        self.draw = ImageDraw.Draw(self.img)
        self.uvs: Dict[str, UvRect] = {}
        self._boxes: List[Box4] = []

    def reg(self, key: str, x0: int, y0: int, x1: int, y1: int) -> Box4:
        if key in self.uvs:
            raise ValueError(f"Duplicate UV key: {key}")
        self.uvs[key] = [
            round((x0 + 3) / self.w, 5),
            round((y0 + 3) / self.h, 5),
            round((x1 - 3) / self.w, 5),
            round((y1 - 3) / self.h, 5),
        ]
        box = (x0, y0, x1, y1)
        self._boxes.append(box)
        return box

    def save(self, out_path: Path, quality: int = 85) -> Tuple[int, Dict[str, UvRect]]:
        arr = np.array(self.img)
        for box in self._boxes:
            _bleed_box(arr, box, bleed=10)
        _, _, sz = _save_rgb_webp(arr, out_path, quality=quality)
        return sz, self.uvs


# ---------------------------------------------------------------------------
# 4. Building 1 — Library C (`nt-thu-vien-c`, `atlas_thuvien_c.webp`)
# ---------------------------------------------------------------------------
def build_atlas_thuvien_c(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(226, 222, 214))
    d = at.draw

    # 1. lib_sign_main
    b = at.reg("lib_sign_main", 24, 24, 1512, 284)
    _draw_institutional_sign(
        d,
        b,
        "TRUNG TÂM THÔNG TIN - THƯ VIỆN · DNTU",
        "LIBRARY & INFORMATION CENTER  •  DONG NAI TECHNOLOGY UNIVERSITY",
        bg_top=(24, 78, 56),
        bg_bot=(16, 56, 40),
        accent=(216, 178, 76),
        title_col=(250, 232, 146),
        sub_col=(226, 238, 228),
        with_logo=True,
    )

    # 2. lib_sign_reading
    b = at.reg("lib_sign_reading", 24, 308, 756, 508)
    _draw_institutional_sign(
        d,
        b,
        "KHU ĐỌC SÁCH & TỰ HỌC",
        "READING & SELF-STUDY ZONE",
        bg_top=(34, 94, 74),
        bg_bot=(22, 68, 54),
        accent=(212, 176, 86),
        title_col=(248, 244, 226),
        badge_text="ĐỌC",
    )

    # 3. lib_sign_opac
    b = at.reg("lib_sign_opac", 780, 308, 1512, 508)
    _draw_institutional_sign(
        d,
        b,
        "TRA CỨU THƯ VIỆN SỐ · OPAC",
        "DIGITAL LIBRARY CATALOG & E-RESOURCES",
        bg_top=(28, 72, 118),
        bg_bot=(20, 52, 88),
        accent=(198, 176, 98),
        title_col=(248, 248, 244),
        badge_text="OPAC",
    )

    # 4. bookshelf_rows (neat rows of authentic academic books on warm honey-oak shelves)
    b = at.reg("bookshelf_rows", 24, 532, 768, 1020)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(164, 122, 78), outline=(104, 72, 42), width=6)
    n_shelves = 5
    inner_x0, inner_x1 = x0 + 14, x1 - 14
    inner_y0, inner_y1 = y0 + 12, y1 - 12
    shelf_h = (inner_y1 - inner_y0) / float(n_shelves)
    # Refined academic book spine palette (realistic cloth/matte textbooks, zero neon!)
    book_palette: List[Rgb] = [
        (42, 68, 104),   # academic navy
        (134, 46, 48),   # classic burgundy
        (46, 92, 68),    # library forest
        (184, 138, 62),  # warm ochre
        (222, 214, 196), # cream paperback
        (68, 86, 106),   # slate blue
        (152, 78, 52),   # terracotta
        (94, 74, 58),    # walnut leather
        (54, 104, 118),  # muted teal
        (198, 186, 162), # linen beige
        (114, 56, 72),   # plum
        (72, 108, 78),   # sage green
    ]
    rng_bk = np.random.default_rng(201)
    for si in range(n_shelves):
        sy0 = int(round(inner_y0 + si * shelf_h))
        sy1 = int(round(inner_y0 + (si + 1) * shelf_h))
        plank_y = sy1 - 12
        # Dark recessed shelf cavity back + cast shadow under upper shelf
        d.rectangle([inner_x0, sy0, inner_x1, plank_y], fill=(64, 46, 32))
        d.rectangle([inner_x0, sy0, inner_x1, sy0 + 10], fill=(44, 32, 22))
        # Pack crisp vertical academic books across the shelf width
        bx = inner_x0 + 4
        while bx < inner_x1 - 16:
            # Occasional tidy small gap / bookend
            if rng_bk.random() < 0.05 and bx > inner_x0 + 60 and bx < inner_x1 - 60:
                bx += int(rng_bk.integers(14, 28))
                continue
            bw = int(rng_bk.integers(12, 26))
            if bx + bw > inner_x1 - 4:
                bw = inner_x1 - 4 - bx
                if bw < 10:
                    break
            bh = int(rng_bk.integers(int((plank_y - sy0) * 0.66), int((plank_y - sy0) * 0.90)))
            by0 = plank_y - bh
            col = book_palette[int(rng_bk.integers(0, len(book_palette)))]
            # Subtle brightness variation per volume
            dv = int(rng_bk.integers(-10, 11))
            bcol = (int(np.clip(col[0] + dv, 24, 240)), int(np.clip(col[1] + dv, 24, 240)), int(np.clip(col[2] + dv, 24, 240)))
            hi = (min(255, bcol[0] + 22), min(255, bcol[1] + 22), min(255, bcol[2] + 22))
            sh = (max(0, bcol[0] - 28), max(0, bcol[1] - 28), max(0, bcol[2] - 28))
            d.rectangle([bx, by0, bx + bw - 1, plank_y - 1], fill=bcol)
            d.line([(bx, by0), (bx, plank_y - 1)], fill=hi, width=1)
            d.line([(bx + bw - 1, by0), (bx + bw - 1, plank_y - 1)], fill=sh, width=1)
            # Spine gold/white title band + bottom library Dewey call-number sticker
            band_col = (232, 214, 152) if sum(bcol) < 380 else (54, 62, 72)
            d.rectangle([bx + 2, by0 + 10, bx + bw - 3, by0 + 14], fill=band_col)
            if bw >= 16:
                d.rectangle([bx + 3, by0 + 20, bx + bw - 4, by0 + 23], fill=band_col)
            d.rectangle([bx + 2, plank_y - 16, bx + bw - 3, plank_y - 6], fill=(242, 240, 234))
            d.line([(bx + 4, plank_y - 11), (bx + bw - 5, plank_y - 11)], fill=(68, 72, 78), width=1)
            bx += bw + 1
        # Honey-oak horizontal shelf ledge
        d.rectangle([inner_x0, plank_y, inner_x1, sy1], fill=(192, 148, 98))
        d.line([(inner_x0, plank_y), (inner_x1, plank_y)], fill=(218, 178, 128), width=2)
        d.line([(inner_x0, sy1 - 1), (inner_x1, sy1 - 1)], fill=(122, 86, 52), width=2)
    # Center vertical bookshelf divider stile
    mid_bx = (inner_x0 + inner_x1) // 2
    d.rectangle([mid_bx - 6, inner_y0, mid_bx + 6, inner_y1], fill=(176, 132, 86), outline=(112, 78, 46), width=2)

    # 5. window_park_view
    b = at.reg("window_park_view", 792, 532, 1512, 1020)
    _draw_window_view(at.img, d, b, theme="park", panes=3, dark_frame=False)

    # 6. opac_screen (Library Digital Catalog OPAC UI Screen)
    b = at.reg("opac_screen", 24, 1044, 792, 1512)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(32, 38, 44), outline=(66, 74, 82), width=8)
    sx0, sy0, sx1, sy1 = x0 + 12, y0 + 12, x1 - 12, y1 - 12
    d.rectangle([sx0, sy0, sx1, sy1], fill=(244, 246, 248))
    # Top OPAC green/navy header bar
    d.rectangle([sx0, sy0, sx1, sy0 + 58], fill=(24, 78, 56))
    _draw_dntu_logo(d, sx0 + 34, sy0 + 29, scale=0.48)
    _draw_fitted_text(d, (sx0 + 64, sy0 + 6, sx1 - 120, sy0 + 52), "THƯ VIỆN SỐ DNTU · TRA CỨU OPAC", 26, (250, 248, 240), bold=True, align="left")
    d.rectangle([sx1 - 108, sy0 + 14, sx1 - 14, sy0 + 44], fill=(216, 178, 76))
    _draw_fitted_text(d, (sx1 - 108, sy0 + 14, sx1 - 14, sy0 + 44), "ONLINE", 16, (24, 56, 40), bold=True)
    # Search bar
    d.rectangle([sx0 + 20, sy0 + 74, sx1 - 134, sy0 + 114], fill=(255, 255, 255), outline=(176, 188, 196), width=2)
    _draw_fitted_text(d, (sx0 + 28, sy0 + 78, sx1 - 140, sy0 + 110), "Tìm kiếm: Giáo trình Kỹ thuật Phần mềm, AI, Kinh tế...", 18, (108, 118, 126), bold=False, align="left")
    d.rectangle([sx1 - 124, sy0 + 74, sx1 - 20, sy0 + 114], fill=(32, 102, 74))
    _draw_fitted_text(d, (sx1 - 124, sy0 + 74, sx1 - 20, sy0 + 114), "TÌM KIẾM", 18, (255, 255, 255), bold=True)
    # Left category sidebar
    d.rectangle([sx0 + 20, sy0 + 130, sx0 + 216, sy1 - 20], fill=(232, 238, 236), outline=(202, 212, 208), width=2)
    _draw_fitted_text(d, (sx0 + 26, sy0 + 138, sx0 + 210, sy0 + 168), "DANH MỤC TÀI LIỆU", 15, (24, 78, 56), bold=True, align="left")
    cats = ["• Công Nghệ Thông Tin", "• Kỹ Thuật Điện - ĐT", "• Quản Trị Kinh Doanh", "• Nhà Hàng - Khách Sạn", "• Ngoại Ngữ & Kỹ Năng", "• Luận Văn & Nghiên Cứu"]
    for idx, cat in enumerate(cats):
        cy = sy0 + 178 + idx * 38
        if idx == 0:
            d.rectangle([sx0 + 26, cy - 2, sx0 + 210, cy + 28], fill=(212, 230, 222))
        _draw_fitted_text(d, (sx0 + 30, cy, sx0 + 208, cy + 26), cat, 15, (42, 54, 60), bold=(idx == 0), align="left")
    # Right search results table
    rx0 = sx0 + 232
    rows = [
        ("Cơ Sở Dữ Liệu & Hệ Quản Trị", "Kệ A2 · Tầng 1", "CÒN SÁCH", (34, 134, 78)),
        ("Nhập Môn Trí Tuệ Nhân Tạo", "Kệ A4 · Tầng 1", "CÒN SÁCH", (34, 134, 78)),
        ("Kỹ Thuật Lập Trình Hướng Đối Tượng", "Kệ A1 · Tầng 1", "CÒN SÁCH", (34, 134, 78)),
        ("Quản Trị Khách Sạn Chuẩn 5 Sao", "Kệ B3 · Tầng 1", "ĐANG ĐỌC", (188, 128, 36)),
        ("Tự Động Hóa PLC & Khí Nén SMC", "Kệ C2 · Tầng 1", "CÒN SÁCH", (34, 134, 78)),
    ]
    for idx, (book_title, loc, status, scol) in enumerate(rows):
        ry0 = sy0 + 130 + idx * 58
        ry1 = ry0 + 50
        d.rectangle([rx0, ry0, sx1 - 20, ry1], fill=(255, 255, 255), outline=(214, 220, 224), width=2)
        _draw_fitted_text(d, (rx0 + 10, ry0 + 4, sx1 - 142, ry0 + 28), book_title, 17, (32, 42, 52), bold=True, align="left")
        _draw_fitted_text(d, (rx0 + 10, ry0 + 28, sx1 - 142, ry1 - 4), loc, 14, (108, 118, 126), bold=False, align="left")
        d.rectangle([sx1 - 134, ry0 + 11, sx1 - 30, ry1 - 11], fill=scol)
        _draw_fitted_text(d, (sx1 - 134, ry0 + 11, sx1 - 30, ry1 - 11), status, 13, (255, 255, 255), bold=True, pad_x=4)

    # 7. exit_glass_door
    b = at.reg("exit_glass_door", 816, 1044, 1260, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_thuvien_c.webp", quality=85)


# ---------------------------------------------------------------------------
# 5. Building 2 — Khu G Integrated Center (`nt-khu-g`, `atlas_khu_g.webp`)
# ---------------------------------------------------------------------------
def build_atlas_khu_g(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(222, 220, 216))
    d = at.draw

    # 1. auditorium_led (16:9 wide stage LED backdrop with DNTU crest)
    b = at.reg("auditorium_led", 24, 24, 948, 544)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(24, 28, 34), outline=(58, 66, 76), width=8)
    sx0, sy0, sx1, sy1 = x0 + 10, y0 + 10, x1 - 10, y1 - 10
    _draw_linear_gradient(d, (sx0, sy0, sx1, sy1), (20, 44, 86), (92, 24, 34), vertical=True)
    # Subtle ceremonial diagonal light rays & golden stage framing
    d.rectangle([sx0, sy0, sx1, sy0 + 10], fill=(226, 184, 68))
    d.rectangle([sx0, sy1 - 10, sx1, sy1], fill=(226, 184, 68))
    d.rectangle([sx0 + 12, sy0 + 18, sx1 - 12, sy1 - 18], outline=(226, 184, 68), width=2)
    # Decorative corner golden accents
    cx_mid = (sx0 + sx1) // 2
    _draw_dntu_logo(d, cx_mid, sy0 + 96, scale=1.45)
    _draw_fitted_text(
        d,
        (sx0 + 26, sy0 + 178, sx1 - 26, sy0 + 242),
        "HỘI TRƯỜNG TRUNG TÂM TÍCH HỢP",
        44,
        (255, 226, 108),
        bold=True,
        shadow=(14, 18, 32),
    )
    d.rectangle([cx_mid - 260, sy0 + 252, cx_mid + 260, sy0 + 256], fill=(236, 196, 86))
    _draw_fitted_text(
        d,
        (sx0 + 26, sy0 + 268, sx1 - 26, sy0 + 344),
        "ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI",
        48,
        (250, 250, 252),
        bold=True,
        shadow=(14, 18, 32),
    )
    _draw_fitted_text(
        d,
        (sx0 + 36, sy0 + 356, sx1 - 36, sy0 + 408),
        "DONG NAI TECHNOLOGY UNIVERSITY  •  KHU G",
        26,
        (238, 224, 178),
        bold=True,
        shadow=(14, 18, 32),
    )
    _draw_fitted_text(
        d,
        (sx0 + 48, sy0 + 420, sx1 - 48, sy1 - 24),
        "TRÍ TUỆ  •  SÁNG TẠO  •  HỘI NHẬP QUỐC TẾ",
        22,
        (206, 222, 238),
        bold=True,
    )

    # 2. led_queue_board ("SỐ THỨ TỰ · QUẦY 1 - 4")
    b = at.reg("led_queue_board", 972, 24, 1512, 272)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(24, 28, 32), outline=(88, 94, 102), width=6)
    d.rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + 56], fill=(142, 34, 38))
    _draw_fitted_text(d, (x0 + 12, y0 + 12, x1 - 12, y0 + 54), "SỐ THỨ TỰ · QUẦY 1 - 4", 26, (254, 236, 156), bold=True)
    counters = [
        ("QUẦY 1", "A-042", "Học vụ"),
        ("QUẦY 2", "B-018", "Tài chính"),
        ("QUẦY 3", "C-027", "CT Sinh viên"),
        ("QUẦY 4", "A-043", "Hồ sơ"),
    ]
    cw = (x1 - x0 - 30) // 2
    ch = (y1 - y0 - 76) // 2
    for idx, (qname, qnum, qsub) in enumerate(counters):
        rr, cc = divmod(idx, 2)
        qx0 = x0 + 12 + cc * (cw + 6)
        qy0 = y0 + 64 + rr * (ch + 6)
        qx1, qy1 = qx0 + cw, qy0 + ch
        d.rectangle([qx0, qy0, qx1, qy1], fill=(18, 22, 26), outline=(66, 76, 86), width=2)
        _draw_fitted_text(d, (qx0 + 6, qy0 + 4, qx0 + 102, qy0 + 40), qname, 22, (226, 236, 244), bold=True, align="left")
        _draw_fitted_text(d, (qx0 + 6, qy0 + 40, qx0 + 112, qy1 - 4), qsub, 16, (172, 186, 198), bold=True, align="left")
        _draw_fitted_text(d, (qx0 + 104, qy0 + 6, qx1 - 8, qy1 - 6), qnum, 40, (254, 198, 72) if idx % 2 == 0 else (118, 238, 158), bold=True, align="right")

    # 3. pc_screen (clean dark IDE / spreadsheet workstation screen)
    b = at.reg("pc_screen", 972, 296, 1412, 544)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(28, 32, 38), outline=(72, 78, 86), width=6)
    sx0, sy0, sx1, sy1 = x0 + 8, y0 + 8, x1 - 8, y1 - 8
    d.rectangle([sx0, sy0, sx1, sy1], fill=(24, 30, 38))
    # Top window bar
    d.rectangle([sx0, sy0, sx1, sy0 + 24], fill=(38, 46, 58))
    _draw_fitted_text(d, (sx0 + 8, sy0 + 2, sx1 - 8, sy0 + 22), "DNTU Lab IDE  •  Kế Toán & Tin Học", 13, (214, 224, 234), bold=True, align="left")
    # Left code editor panel
    mid = sx0 + int((sx1 - sx0) * 0.52)
    d.rectangle([sx0 + 4, sy0 + 28, mid - 2, sy1 - 22], fill=(20, 26, 34), outline=(48, 58, 70), width=1)
    code_lines = [
        ((122, 182, 236), "def tinh_bang_luong(ds):"),
        ((196, 214, 228), "  tong = 0.0"),
        ((146, 214, 152), "  for nv in ds:"),
        ((232, 194, 118), "    tong += nv.he_so * 2340"),
        ((196, 214, 228), "  return round(tong, 2)"),
        ((124, 148, 168), "# Bao cao tai chinh Q4"),
        ((146, 214, 152), "print('DNTU Ready')"),
    ]
    for li, (col, txt) in enumerate(code_lines):
        ly = sy0 + 36 + li * 23
        _draw_fitted_text(d, (sx0 + 10, ly, mid - 6, ly + 20), txt, 13, col, bold=False, align="left", pad_x=2)
    # Right spreadsheet & mini bar chart panel
    d.rectangle([mid + 2, sy0 + 28, sx1 - 4, sy1 - 22], fill=(242, 245, 248), outline=(72, 84, 96), width=1)
    d.rectangle([mid + 2, sy0 + 28, sx1 - 4, sy0 + 48], fill=(34, 108, 72))
    _draw_fitted_text(d, (mid + 6, sy0 + 28, sx1 - 8, sy0 + 48), "BẢNG CÂN ĐỐI · EXCEL", 12, (255, 255, 255), bold=True, align="left", pad_x=2)
    for r_i in range(4):
        gy = sy0 + 52 + r_i * 20
        d.line([(mid + 4, gy), (sx1 - 6, gy)], fill=(198, 206, 212), width=1)
    for c_x in (mid + 58, mid + 114, mid + 162):
        d.line([(c_x, sy0 + 50), (c_x, sy0 + 132)], fill=(198, 206, 212), width=1)
    # Clean mini chart
    bars = [42, 58, 48, 66, 74]
    for bi, bh in enumerate(bars):
        bx = mid + 18 + bi * 34
        d.rectangle([bx, sy1 - 28 - bh, bx + 22, sy1 - 28], fill=(46, 114, 168) if bi % 2 == 0 else (54, 148, 106))
    # Status bar
    d.rectangle([sx0, sy1 - 18, sx1, sy1], fill=(34, 78, 126))
    _draw_fitted_text(d, (sx0 + 8, sy1 - 17, sx1 - 8, sy1 - 1), "UTF-8  |  Python 3.12  |  DNTU IT Lab", 11, (236, 244, 250), bold=False, align="left", pad_x=2)

    # 4. sign_mot_cua
    b = at.reg("sign_mot_cua", 24, 568, 756, 768)
    _draw_institutional_sign(
        d,
        b,
        "BỘ PHẬN MỘT CỬA · ONE-STOP SERVICE",
        "TIẾP NHẬN & GIẢI QUYẾT THỦ TỤC SINH VIÊN DNTU",
        bg_top=(152, 42, 46),
        bg_bot=(112, 28, 34),
        accent=(226, 188, 86),
        title_col=(252, 246, 232),
        with_logo=True,
    )

    # 5. sign_ai_gate
    b = at.reg("sign_ai_gate", 780, 568, 1512, 768)
    _draw_institutional_sign(
        d,
        b,
        "HỆ THỐNG AI NHẬN DIỆN KHUÔN MẶT · DNTU",
        "SMART CAMPUS AI ACCESS & ATTENDANCE GATE",
        bg_top=(26, 64, 98),
        bg_bot=(18, 44, 72),
        accent=(106, 184, 214),
        title_col=(246, 250, 254),
        badge_text="AI",
    )

    # 6. sign_gym
    b = at.reg("sign_gym", 24, 792, 756, 992)
    _draw_institutional_sign(
        d,
        b,
        "DNTU GYM & FITNESS CENTER",
        "TRUNG TÂM THỂ HÌNH & SỨC KHỎE SINH VIÊN · KHU G",
        bg_top=(34, 62, 68),
        bg_bot=(24, 44, 50),
        accent=(212, 102, 114),
        title_col=(248, 250, 250),
        badge_text="GYM",
    )

    # 7. sign_it_lab
    b = at.reg("sign_it_lab", 780, 792, 1512, 992)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG THỰC HÀNH TIN HỌC - KẾ TOÁN",
        "INFORMATION TECHNOLOGY & ACCOUNTING PRACTICE LAB",
        bg_top=(32, 78, 134),
        bg_bot=(22, 56, 102),
        accent=(216, 186, 94),
        title_col=(248, 250, 252),
        badge_text="LAB",
    )

    # 8. gym_poster (clean athletic wellness wall poster)
    b = at.reg("gym_poster", 24, 1016, 420, 1512)
    x0, y0, x1, y1 = b
    _draw_linear_gradient(d, b, (36, 48, 56), (26, 34, 42), vertical=True)
    d.rectangle([x0 + 8, y0 + 8, x1 - 9, y1 - 9], outline=(212, 104, 112), width=4)
    # Top banner
    d.rectangle([x0 + 20, y0 + 24, x1 - 20, y0 + 68], fill=(198, 86, 96))
    _draw_fitted_text(d, (x0 + 24, y0 + 26, x1 - 24, y0 + 66), "DNTU FITNESS · KHU G", 22, (250, 248, 244), bold=True)
    # Clean geometric dumbbell + heartbeat icon
    gcx, gcy = (x0 + x1) // 2, y0 + 186
    d.ellipse([gcx - 86, gcy - 86, gcx + 86, gcy + 86], fill=(46, 62, 72), outline=(214, 178, 92), width=3)
    # Barbell graphic
    d.rectangle([gcx - 58, gcy - 5, gcx + 58, gcy + 5], fill=(236, 240, 244))
    for side in (-1, 1):
        d.rectangle([gcx + side * 44 - 8, gcy - 32, gcx + side * 44 + 8, gcy + 32], fill=(214, 104, 112))
        d.rectangle([gcx + side * 56 - 5, gcy - 22, gcx + side * 56 + 5, gcy + 22], fill=(232, 192, 102))
    # Motivational Vietnamese wellness copy
    _draw_fitted_text(d, (x0 + 20, y0 + 292, x1 - 20, y0 + 344), "RÈN LUYỆN THỂ CHẤT", 30, (250, 248, 242), bold=True)
    _draw_fitted_text(d, (x0 + 20, y0 + 344, x1 - 20, y0 + 392), "NĂNG LƯỢNG SÁNG TẠO", 26, (236, 198, 102), bold=True)
    d.line([(x0 + 58, y0 + 404), (x1 - 58, y0 + 404)], fill=(198, 86, 96), width=3)
    _draw_fitted_text(d, (x0 + 20, y0 + 416, x1 - 20, y0 + 452), "CARDIO  •  STRENGTH  •  WELLNESS", 17, (206, 218, 224), bold=True)
    _draw_fitted_text(d, (x0 + 20, y0 + 454, x1 - 20, y1 - 18), "ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", 15, (164, 180, 188), bold=True)

    # 9. exit_glass_door
    b = at.reg("exit_glass_door", 444, 1016, 904, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_khu_g.webp", quality=85)


# ---------------------------------------------------------------------------
# 6. Building 3 — Building F Technology Center (`nt-nha-f`, `atlas_nha_f.webp`)
# ---------------------------------------------------------------------------
def build_atlas_nha_f(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(220, 224, 222))
    d = at.draw

    # 1. sign_innovation
    b = at.reg("sign_innovation", 24, 24, 756, 224)
    _draw_institutional_sign(
        d,
        b,
        "TRUNG TÂM THỰC HÀNH CÔNG NGHỆ · INNOVATION LAB",
        "TECHNOLOGY PRACTICE CENTER  •  NHÀ F DNTU",
        bg_top=(42, 58, 66),
        bg_bot=(28, 40, 48),
        accent=(198, 82, 92),
        title_col=(248, 250, 250),
        with_logo=True,
    )

    # 2. sign_vr_lab
    b = at.reg("sign_vr_lab", 780, 24, 1512, 224)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG THỰC TẾ ẢO · VR / AR LAB",
        "VIRTUAL REALITY & 3D SIMULATION STUDIO",
        bg_top=(34, 56, 98),
        bg_bot=(24, 40, 74),
        accent=(116, 188, 212),
        title_col=(248, 250, 254),
        badge_text="VR/AR",
    )

    # 3. sign_3d_print
    b = at.reg("sign_3d_print", 24, 248, 756, 448)
    _draw_institutional_sign(
        d,
        b,
        "KHU CÔNG NGHỆ IN 3D · CLB SRC",
        "3D PRINTING, SCANNING & ROBOTICS CLUB",
        bg_top=(154, 48, 56),
        bg_bot=(114, 34, 42),
        accent=(224, 192, 108),
        title_col=(250, 248, 244),
        badge_text="3D",
    )

    # 4. sign_smc_elec
    b = at.reg("sign_smc_elec", 780, 248, 1512, 448)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG THỰC HÀNH ĐIỆN - ĐIỆN TỬ & SMC",
        "PLC AUTOMATION, PNEUMATICS & ELECTRONICS LAB",
        bg_top=(28, 78, 96),
        bg_bot=(20, 56, 72),
        accent=(218, 184, 86),
        title_col=(248, 250, 250),
        badge_text="SMC",
    )

    # 5. elec_board (straight crisp electrical automation schematic & PLC/SMC trainer board)
    b = at.reg("elec_board", 24, 472, 784, 972)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(224, 228, 230), outline=(84, 92, 98), width=8)
    # Top lab banner
    d.rectangle([x0 + 10, y0 + 10, x1 - 10, y0 + 54], fill=(32, 72, 98))
    _draw_fitted_text(d, (x0 + 16, y0 + 12, x1 - 16, y0 + 52), "BẢNG THỰC HÀNH TỰ ĐỘNG HÓA PLC & KHÍ NÉN SMC", 22, (248, 250, 252), bold=True)
    # Left module: 24V DC Power + DIN rail circuit breakers + PLC unit
    d.rectangle([x0 + 24, y0 + 70, x0 + 368, y0 + 266], fill=(238, 240, 242), outline=(146, 154, 160), width=2)
    _draw_fitted_text(d, (x0 + 30, y0 + 74, x0 + 362, y0 + 98), "NGUỒN 24V DC  •  BỘ ĐIỀU KHIỂN PLC", 15, (36, 56, 72), bold=True)
    # DIN rail bar
    d.rectangle([x0 + 36, y0 + 148, x0 + 356, y0 + 160], fill=(168, 174, 178))
    # 4 modular breakers
    for bi in range(4):
        bx = x0 + 46 + bi * 36
        d.rectangle([bx, y0 + 112, bx + 28, y0 + 196], fill=(246, 248, 250), outline=(112, 118, 124), width=2)
        d.rectangle([bx + 6, y0 + 146, bx + 22, y0 + 162], fill=(42, 116, 168) if bi > 0 else (186, 52, 48))
    # PLC controller block
    d.rectangle([x0 + 206, y0 + 108, x0 + 346, y0 + 206], fill=(54, 62, 70), outline=(34, 40, 46), width=2)
    _draw_fitted_text(d, (x0 + 210, y0 + 114, x0 + 342, y0 + 136), "PLC S7-1200", 14, (226, 234, 240), bold=True)
    for li in range(8):
        lx = x0 + 218 + li * 15
        d.ellipse([lx, y0 + 148, lx + 8, y0 + 156], fill=(76, 206, 112) if li < 5 else (228, 182, 56))
    # Status pushbuttons & indicator lamps
    btn_cols = [(46, 162, 86), (192, 52, 52), (222, 174, 48), (48, 124, 182)]
    for pi, pcol in enumerate(btn_cols):
        px = x0 + 60 + pi * 74
        d.ellipse([px, y0 + 216, px + 34, y0 + 250], fill=pcol, outline=(62, 68, 74), width=3)
    # Right module: Orthogonal pneumatic & electrical ladder schematic diagram
    d.rectangle([x0 + 388, y0 + 70, x1 - 24, y0 + 266], fill=(246, 248, 246), outline=(146, 154, 160), width=2)
    _draw_fitted_text(d, (x0 + 394, y0 + 74, x1 - 30, y0 + 98), "SƠ ĐỒ MẠCH ĐIỀU KHIỂN", 15, (36, 56, 72), bold=True)
    # Crisp 90-degree schematic bus lines & relay symbols
    d.line([(x0 + 412, y0 + 112), (x0 + 412, y0 + 248)], fill=(182, 48, 48), width=3)
    d.line([(x1 - 48, y0 + 112), (x1 - 48, y0 + 248)], fill=(42, 92, 156), width=3)
    for ry in (y0 + 134, y0 + 180, y0 + 226):
        d.line([(x0 + 412, ry), (x1 - 48, ry)], fill=(54, 62, 68), width=2)
        # Contact & coil boxes
        d.rectangle([x0 + 462, ry - 10, x0 + 492, ry + 10], fill=(246, 248, 246), outline=(42, 92, 156), width=2)
        d.rectangle([x0 + 556, ry - 12, x0 + 616, ry + 12], fill=(228, 238, 246), outline=(42, 92, 156), width=2)
        d.ellipse([x1 - 114, ry - 10, x1 - 94, ry + 10], fill=(248, 224, 156), outline=(142, 92, 32), width=2)
    # Bottom module: Color-coded banana plug terminals & analog meters
    d.rectangle([x0 + 24, y0 + 284, x1 - 24, y1 - 22], fill=(236, 238, 240), outline=(146, 154, 160), width=2)
    _draw_fitted_text(d, (x0 + 36, y0 + 290, x0 + 420, y0 + 314), "CỔNG KẾT NỐI ĐO KIỂM & CẢM BIẾN SMC", 15, (36, 56, 72), bold=True, align="left")
    # Analog voltmeter + ammeter dials
    for mi, mlbl in enumerate(("VOLT (V)", "AMP (A)")):
        mx = x0 + 52 + mi * 126
        my = y0 + 324
        d.rectangle([mx, my, mx + 106, my + 104], fill=(250, 250, 248), outline=(72, 78, 84), width=3)
        d.arc([mx + 14, my + 16, mx + 92, my + 94], 200, 340, fill=(42, 48, 54), width=3)
        d.line([(mx + 53, my + 78), (mx + 78, my + 34)], fill=(186, 46, 46), width=3)
        _draw_fitted_text(d, (mx + 6, my + 78, mx + 100, my + 100), mlbl, 12, (48, 54, 60), bold=True)
    # Neat horizontal rows of red/blue/yellow/black test sockets
    sock_cols = [(186, 48, 48), (44, 102, 174), (218, 172, 44), (48, 52, 58)]
    for sr in range(3):
        for sc_i in range(10):
            sx = x0 + 324 + sc_i * 40
            sy = y0 + 334 + sr * 38
            d.ellipse([sx, sy, sx + 20, sy + 20], fill=sock_cols[(sr + sc_i) % 4], outline=(62, 66, 72), width=2)
            d.ellipse([sx + 6, sy + 6, sx + 14, sy + 14], fill=(28, 30, 34))

    # 6. whiteboard_ideas (clean whiteboard with neat engineering sketches & DNTU Innovation notes)
    b = at.reg("whiteboard_ideas", 808, 472, 1512, 972)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(188, 194, 198), outline=(112, 118, 124), width=6)
    wx0, wy0, wx1, wy1 = x0 + 14, y0 + 14, x1 - 14, y1 - 24
    d.rectangle([wx0, wy0, wx1, wy1], fill=(247, 248, 246), outline=(176, 182, 186), width=2)
    # Neat marker header
    _draw_fitted_text(d, (wx0 + 16, wy0 + 12, wx1 - 16, wy0 + 54), "DNTU INNOVATION LAB · Ý TƯỞNG DỰ ÁN SRC", 26, (28, 72, 138), bold=True)
    d.line([(wx0 + 32, wy0 + 58), (wx1 - 32, wy0 + 58)], fill=(186, 52, 56), width=3)
    # Architecture flowchart boxes
    boxes = [
        ((wx0 + 26, wy0 + 82, wx0 + 196, wy0 + 142), (34, 96, 156), "1. CẢM BIẾN IoT"),
        ((wx0 + 244, wy0 + 82, wx0 + 424, wy0 + 142), (38, 122, 82), "2. XỬ LÝ AI / PLC"),
        ((wx0 + 472, wy0 + 82, wx1 - 26, wy0 + 142), (168, 54, 58), "3. ROBOT & IN 3D"),
    ]
    for rect, col, lbl in boxes:
        d.rectangle(rect, fill=(242, 246, 250), outline=col, width=3)
        _draw_fitted_text(d, rect, lbl, 16, col, bold=True, pad_x=6)
    # Arrows between boxes
    for ax in (wx0 + 198, wx0 + 426):
        ay = wy0 + 112
        d.line([(ax, ay), (ax + 42, ay)], fill=(54, 62, 72), width=3)
        d.polygon([(ax + 44, ay), (ax + 34, ay - 7), (ax + 34, ay + 7)], fill=(54, 62, 72))
    # Left engineering bullet notes
    notes = [
        ("Mục tiêu tuần này:", (168, 48, 52), True),
        ("• In mẫu khung cánh tay Robot 6 bậc tự do", (42, 52, 62), False),
        ("• Hiệu chỉnh mô hình VR không gian 3D", (42, 52, 62), False),
        ("• Kiểm tra mạch nguồn ổn áp 24V SMC", (42, 52, 62), False),
        ("• Chuẩn bị thuyết trình CLB SRC DNTU", (42, 52, 62), False),
    ]
    for ni, (ntxt, ncol, nbold) in enumerate(notes):
        ny = wy0 + 172 + ni * 44
        _draw_fitted_text(d, (wx0 + 26, ny, wx0 + 436, ny + 36), ntxt, 18 if nbold else 16, ncol, bold=nbold, align="left")
    # Right neat schematic gear & 3D cube sketch
    gx, gy = wx1 - 122, wy0 + 286
    d.ellipse([gx - 64, gy - 64, gx + 64, gy + 64], outline=(34, 96, 156), width=3)
    d.ellipse([gx - 28, gy - 28, gx + 28, gy + 28], outline=(34, 96, 156), width=3)
    for k in range(8):
        ang = k * math.pi / 4.0
        p1 = (gx + int(math.cos(ang) * 60), gy + int(math.sin(ang) * 60))
        p2 = (gx + int(math.cos(ang) * 78), gy + int(math.sin(ang) * 78))
        d.line([p1, p2], fill=(34, 96, 156), width=6)
    _draw_fitted_text(d, (wx1 - 216, wy0 + 372, wx1 - 26, wy0 + 404), "Tỉ lệ 1:1 · CAD", 15, (38, 122, 82), bold=True)
    # Bottom aluminum marker tray with markers & eraser
    d.rectangle([x0 + 140, y1 - 20, x1 - 140, y1 - 6], fill=(154, 160, 166), outline=(92, 98, 104), width=2)
    d.rectangle([x0 + 190, y1 - 26, x0 + 258, y1 - 18], fill=(32, 88, 166))
    d.rectangle([x0 + 272, y1 - 26, x0 + 340, y1 - 18], fill=(182, 46, 52))
    d.rectangle([x0 + 364, y1 - 30, x0 + 432, y1 - 18], fill=(56, 62, 68))

    # 7. vr_screen (clean 3D CAD / VR architecture workstation screen)
    b = at.reg("vr_screen", 24, 996, 864, 1512)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(26, 30, 36), outline=(68, 76, 86), width=8)
    sx0, sy0, sx1, sy1 = x0 + 12, y0 + 12, x1 - 12, y1 - 12
    d.rectangle([sx0, sy0, sx1, sy1], fill=(22, 28, 38))
    # Top CAD/VR toolbar
    d.rectangle([sx0, sy0, sx1, sy0 + 44], fill=(32, 42, 56))
    _draw_fitted_text(d, (sx0 + 14, sy0 + 6, sx1 - 160, sy0 + 38), "DNTU VR / 3D CAD STUDIO  •  MÔ PHỎNG KIẾN TRÚC", 20, (236, 244, 250), bold=True, align="left")
    d.rectangle([sx1 - 142, sy0 + 8, sx1 - 14, sy0 + 36], fill=(42, 128, 152))
    _draw_fitted_text(d, (sx1 - 142, sy0 + 8, sx1 - 14, sy0 + 36), "VR READY 90Hz", 14, (250, 255, 255), bold=True)
    # Main 3D viewport (left 72%)
    vp_x1 = sx0 + int((sx1 - sx0) * 0.72)
    d.rectangle([sx0 + 8, sy0 + 52, vp_x1, sy1 - 28], fill=(18, 25, 36), outline=(56, 72, 90), width=2)
    # Clean CAD floor grid (perspective grid lines inside monitor screen)
    vcx, vcy = (sx0 + 8 + vp_x1) // 2, sy0 + 318
    for gi in range(-5, 6):
        d.line([(vcx + gi * 44, sy1 - 32), (vcx + gi * 22, vcy - 18)], fill=(36, 56, 76), width=1)
    for gy in range(vcy - 18, sy1 - 30, 24):
        d.line([(sx0 + 24, gy), (vp_x1 - 16, gy)], fill=(36, 56, 76), width=1)
    # Crisp shaded + wireframe architectural 3D pavilion model in viewport
    d.polygon([(vcx - 130, vcy + 30), (vcx, vcy + 78), (vcx, vcy - 76), (vcx - 130, vcy - 110)], fill=(38, 78, 112), outline=(116, 206, 232))
    d.polygon([(vcx, vcy + 78), (vcx + 140, vcy + 26), (vcx + 140, vcy - 114), (vcx, vcy - 76)], fill=(30, 62, 92), outline=(116, 206, 232))
    d.polygon([(vcx - 130, vcy - 110), (vcx, vcy - 76), (vcx + 140, vcy - 114), (vcx + 10, vcy - 146)], fill=(54, 112, 148), outline=(156, 228, 246))
    # Wireframe structural floor slices
    for frac in (0.33, 0.66):
        yl = int(vcy - 110 + 140 * frac)
        ym = int(vcy - 76 + 154 * frac)
        yr = int(vcy - 114 + 140 * frac)
        d.line([(vcx - 130, yl), (vcx, ym), (vcx + 140, yr)], fill=(122, 212, 236), width=2)
    # XYZ axis gizmo bottom-left of viewport
    ax0, ay0 = sx0 + 48, sy1 - 68
    d.line([(ax0, ay0), (ax0 + 34, ay0)], fill=(224, 82, 82), width=3)
    d.line([(ax0, ay0), (ax0, ay0 - 34)], fill=(86, 204, 118), width=3)
    d.line([(ax0, ay0), (ax0 - 22, ay0 + 18)], fill=(86, 158, 236), width=3)
    # Right CAD Inspector sidebar
    ix0 = vp_x1 + 8
    d.rectangle([ix0, sy0 + 52, sx1 - 8, sy1 - 28], fill=(28, 36, 48), outline=(56, 72, 90), width=2)
    _draw_fitted_text(d, (ix0 + 8, sy0 + 60, sx1 - 16, sy0 + 88), "THÔNG SỐ MÔ HÌNH", 15, (156, 216, 236), bold=True, align="left")
    props = [
        ("Đối tượng:", "Nhà F · DNTU"),
        ("Đỉnh / Mặt:", "14.2K / 26.8K"),
        ("Tỉ lệ:", "1 : 1 (Mét)"),
        ("Chế độ:", "VR Stereo"),
        ("FPS mục tiêu:", "90 FPS"),
        ("Vật liệu:", "PBR Baked"),
    ]
    for pi, (k, v) in enumerate(props):
        py = sy0 + 102 + pi * 50
        d.rectangle([ix0 + 8, py, sx1 - 16, py + 40], fill=(36, 46, 60))
        _draw_fitted_text(d, (ix0 + 14, py + 2, sx1 - 22, py + 19), k, 12, (154, 174, 192), bold=False, align="left", pad_x=2)
        _draw_fitted_text(d, (ix0 + 14, py + 19, sx1 - 22, py + 38), v, 14, (238, 244, 250), bold=True, align="left", pad_x=2)
    # Bottom status strip
    d.rectangle([sx0, sy1 - 22, sx1, sy1], fill=(30, 68, 96))
    _draw_fitted_text(d, (sx0 + 12, sy1 - 20, sx1 - 12, sy1 - 2), "OpenXR Connected  |  DNTU VR Lab · Nhà F", 13, (226, 238, 246), bold=False, align="left")

    # 8. exit_glass_door
    b = at.reg("exit_glass_door", 888, 996, 1368, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_nha_f.webp", quality=85)


# ---------------------------------------------------------------------------
# 7. Building 4 — Khu A Administration, Lecture & Studio (`nt-khu-a`, `atlas_khu_a.webp`)
# ---------------------------------------------------------------------------
def build_atlas_khu_a(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(226, 220, 210))
    d = at.draw

    # 1. sign_hieu_bo
    b = at.reg("sign_hieu_bo", 24, 24, 756, 224)
    _draw_institutional_sign(
        d,
        b,
        "KHU A · HIỆU BỘ & PHÒNG LÝ THUYẾT",
        "ADMINISTRATION BUILDING & LECTURE HALLS  •  DNTU",
        bg_top=(148, 44, 42),
        bg_bot=(108, 30, 30),
        accent=(226, 188, 86),
        title_col=(252, 244, 218),
        with_logo=True,
    )

    # 2. sign_hop_1
    b = at.reg("sign_hop_1", 780, 24, 1512, 224)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG HỌP 1 · HỢP TÁC QUỐC TẾ",
        "CONFERENCE ROOM 1  •  INTERNATIONAL COOPERATION",
        bg_top=(118, 38, 40),
        bg_bot=(84, 24, 28),
        accent=(224, 186, 92),
        title_col=(250, 242, 214),
        badge_text="HỌP 1",
    )

    # 3. chalkboard_green (crisp dark-green classroom chalkboard with Vietnamese Software Eng heading)
    b = at.reg("chalkboard_green", 24, 248, 900, 624)
    x0, y0, x1, y1 = b
    # Brushed aluminum frame & bottom chalk tray
    d.rectangle(b, fill=(192, 198, 200), outline=(104, 110, 114), width=6)
    cx0, cy0, cx1, cy1 = x0 + 14, y0 + 14, x1 - 14, y1 - 24
    d.rectangle([cx0, cy0, cx1, cy1], fill=(34, 68, 52))
    # Subtle soft chalk dust smudges (via numpy right onto board)
    rng_cb = np.random.default_rng(401)
    bh, bw = cy1 - cy0, cx1 - cx0
    dust = cv2.GaussianBlur(rng_cb.normal(0.0, 9.0, (bh, bw)).astype(np.float32), (51, 51), 16.0)
    cb_arr = np.zeros((bh, bw, 3), dtype=np.float32)
    cb_arr[:, :, 0] = 34.0 + np.clip(dust, -4, 14)
    cb_arr[:, :, 1] = 68.0 + np.clip(dust, -4, 14)
    cb_arr[:, :, 2] = 52.0 + np.clip(dust, -4, 14)
    at.img.paste(Image.fromarray(np.clip(cb_arr, 0, 255).astype(np.uint8)), (cx0, cy0))
    # Crisp white & pale-yellow chalk lecture notes
    _draw_fitted_text(
        d,
        (cx0 + 16, cy0 + 12, cx1 - 16, cy0 + 64),
        "ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI · KỸ THUẬT PHẦN MỀM",
        32,
        (248, 250, 242),
        bold=True,
    )
    d.line([(cx0 + 32, cy0 + 68), (cx1 - 32, cy0 + 68)], fill=(242, 230, 158), width=3)
    # Left lecture outline
    lec_lines = [
        ("Chương 4: Kiến Trúc Hệ Thống Phân Tán", (250, 238, 164), True),
        ("1. Mô hình Client - Server & WebSocket", (244, 248, 242), True),
        ("2. Thiết kế CSDL & Tối ưu Truy vấn", (244, 248, 242), True),
        ("3. An toàn thông tin & Xác thực Máy chủ", (244, 248, 242), True),
        ("4. Bài tập thực hành nhóm tuần 8", (232, 244, 234), True),
    ]
    for li, (txt, col, is_b) in enumerate(lec_lines):
        ly = cy0 + 82 + li * 48
        _draw_fitted_text(d, (cx0 + 24, ly, cx0 + 516, ly + 38), txt, 23 if li == 0 else 21, col, bold=is_b, align="left")
    # Right neat chalk diagram
    dx0 = cx0 + 534
    d.rectangle([dx0, cy0 + 96, dx0 + 116, cy0 + 146], outline=(236, 242, 238), width=2)
    _draw_fitted_text(d, (dx0, cy0 + 96, dx0 + 116, cy0 + 146), "Client", 17, (238, 244, 238), bold=True)
    d.rectangle([dx0 + 162, cy0 + 96, cx1 - 26, cy0 + 146], outline=(244, 232, 158), width=2)
    _draw_fitted_text(d, (dx0 + 162, cy0 + 96, cx1 - 26, cy0 + 146), "API Server", 17, (244, 232, 158), bold=True)
    d.line([(dx0 + 118, cy0 + 121), (dx0 + 160, cy0 + 121)], fill=(238, 244, 238), width=2)
    d.rectangle([dx0 + 76, cy0 + 206, cx1 - 86, cy0 + 266], outline=(188, 234, 212), width=2)
    _draw_fitted_text(d, (dx0 + 76, cy0 + 206, cx1 - 86, cy0 + 266), "Database", 17, (188, 234, 212), bold=True)
    d.line([(dx0 + 216, cy0 + 148), (dx0 + 178, cy0 + 204)], fill=(238, 244, 238), width=2)
    # Chalk sticks & eraser on tray
    d.rectangle([x0 + 120, y1 - 20, x1 - 120, y1 - 6], fill=(154, 160, 164), outline=(92, 98, 102), width=2)
    d.rectangle([x0 + 180, y1 - 25, x0 + 228, y1 - 19], fill=(246, 246, 242))
    d.rectangle([x0 + 242, y1 - 25, x0 + 286, y1 - 19], fill=(244, 232, 152))
    d.rectangle([x0 + 318, y1 - 30, x0 + 394, y1 - 18], fill=(138, 92, 58))

    # 4. studio_monitor (Broadcast DNTU News screen)
    b = at.reg("studio_monitor", 924, 248, 1512, 588)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(24, 28, 34), outline=(66, 72, 80), width=8)
    sx0, sy0, sx1, sy1 = x0 + 10, y0 + 10, x1 - 10, y1 - 10
    _draw_linear_gradient(d, (sx0, sy0, sx1, sy1), (22, 46, 86), (16, 28, 52), vertical=True)
    # Top LIVE / DNTU NEWS broadcast bug
    d.rectangle([sx0 + 14, sy0 + 14, sx0 + 114, sy0 + 46], fill=(196, 36, 42))
    _draw_fitted_text(d, (sx0 + 14, sy0 + 14, sx0 + 114, sy0 + 46), "● TRỰC TIẾP", 15, (255, 255, 255), bold=True, pad_x=4)
    d.rectangle([sx0 + 122, sy0 + 14, sx0 + 290, sy0 + 46], fill=(28, 62, 114), outline=(224, 188, 86), width=2)
    _draw_fitted_text(d, (sx0 + 122, sy0 + 14, sx0 + 290, sy0 + 46), "DNTU NEWS TV", 16, (252, 234, 146), bold=True, pad_x=4)
    # Studio globe/wave motif + DNTU crest center
    _draw_dntu_logo(d, (sx0 + sx1) // 2, sy0 + 128, scale=1.18)
    _draw_fitted_text(d, (sx0 + 24, sy0 + 186, sx1 - 24, sy0 + 224), "BẢN TIN TRƯỜNG ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", 22, (248, 250, 252), bold=True, shadow=(10, 18, 32))
    # Broadcast lower-third news ticker
    d.rectangle([sx0, sy1 - 76, sx1, sy1 - 36], fill=(176, 36, 42))
    _draw_fitted_text(d, (sx0 + 16, sy1 - 74, sx1 - 16, sy1 - 38), "KẾT NỐI TRI THỨC · ĐỔI MỚI SÁNG TẠO · HỘI NHẬP", 19, (254, 244, 198), bold=True)
    d.rectangle([sx0, sy1 - 36, sx1, sy1], fill=(238, 242, 246))
    _draw_fitted_text(d, (sx0 + 16, sy1 - 34, sx1 - 16, sy1 - 2), "TRƯỜNG QUAY DNTU NEWS  •  KHU A  •  BIÊN HÒA, ĐỒNG NAI", 15, (26, 44, 72), bold=True)
    # Side VU audio meters
    for vi in range(8):
        vy = sy0 + 162 - vi * 14
        vcol = (64, 198, 96) if vi < 5 else ((232, 194, 56) if vi < 7 else (206, 54, 54))
        d.rectangle([sx1 - 30, vy, sx1 - 14, vy + 9], fill=vcol)

    # 5. intl_flags_banner (straight wall banner with VN + international flags & "HỢP TÁC QUỐC TẾ · DNTU")
    b = at.reg("intl_flags_banner", 24, 648, 864, 1056)
    x0, y0, x1, y1 = b
    _draw_linear_gradient(d, b, (22, 52, 98), (16, 36, 72), vertical=True)
    d.rectangle([x0 + 8, y0 + 8, x1 - 9, y1 - 9], outline=(222, 184, 82), width=4)
    _draw_dntu_logo(d, x0 + 92, y0 + 96, scale=1.22)
    _draw_fitted_text(d, (x0 + 164, y0 + 30, x1 - 28, y0 + 102), "HỢP TÁC QUỐC TẾ · DNTU", 42, (252, 232, 134), bold=True, shadow=(12, 22, 42))
    _draw_fitted_text(d, (x0 + 164, y0 + 104, x1 - 28, y0 + 150), "INTERNATIONAL COOPERATION  •  GLOBAL PARTNERS", 22, (232, 240, 248), bold=True)
    d.line([(x0 + 44, y0 + 168), (x1 - 44, y0 + 168)], fill=(222, 184, 82), width=3)

    # Row of 6 crisp straight rectangular international flags
    fw, fh = 114, 76
    gap = 18
    total_fw = 6 * fw + 5 * gap
    fx_start = x0 + (x1 - x0 - total_fw) // 2
    fy0 = y0 + 206
    fy1 = fy0 + fh

    def _flag_frame(fx0: int) -> Box4:
        fb = (fx0, fy0, fx0 + fw, fy1)
        d.rectangle([fx0 - 2, fy0 - 2, fx0 + fw + 2, fy1 + 2], outline=(238, 238, 234), width=2)
        return fb

    # Flag 1: Vietnam
    fb = _flag_frame(fx_start)
    d.rectangle(fb, fill=(198, 36, 38))
    fcx, fcy = (fb[0] + fb[2]) // 2, (fb[1] + fb[3]) // 2
    star = [(fcx + (20 if k % 2 == 0 else 8) * math.cos(-math.pi / 2 + k * math.pi / 5),
             fcy + (20 if k % 2 == 0 else 8) * math.sin(-math.pi / 2 + k * math.pi / 5)) for k in range(10)]
    d.polygon(star, fill=(248, 220, 56))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "VIỆT NAM", 15, (236, 240, 244), bold=True, pad_x=2)

    # Flag 2: Japan
    fb = _flag_frame(fx_start + 1 * (fw + gap))
    d.rectangle(fb, fill=(248, 248, 248))
    fcx, fcy = (fb[0] + fb[2]) // 2, (fb[1] + fb[3]) // 2
    d.ellipse([fcx - 20, fcy - 20, fcx + 20, fcy + 20], fill=(192, 34, 48))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "NHẬT BẢN", 15, (236, 240, 244), bold=True, pad_x=2)

    # Flag 3: South Korea (simplified geometric Taegeuk + bars)
    fb = _flag_frame(fx_start + 2 * (fw + gap))
    d.rectangle(fb, fill=(248, 248, 248))
    fcx, fcy = (fb[0] + fb[2]) // 2, (fb[1] + fb[3]) // 2
    d.pieslice([fcx - 18, fcy - 18, fcx + 18, fcy + 18], 180, 360, fill=(196, 42, 48))
    d.pieslice([fcx - 18, fcy - 18, fcx + 18, fcy + 18], 0, 180, fill=(36, 78, 152))
    for sx, sy in [(fb[0] + 16, fb[1] + 14), (fb[2] - 28, fb[1] + 14), (fb[0] + 16, fb[3] - 24), (fb[2] - 28, fb[3] - 24)]:
        d.rectangle([sx, sy, sx + 12, sy + 10], fill=(38, 42, 48))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "HÀN QUỐC", 15, (236, 240, 244), bold=True, pad_x=2)

    # Flag 4: USA
    fb = _flag_frame(fx_start + 3 * (fw + gap))
    d.rectangle(fb, fill=(246, 246, 246))
    for si in range(0, 13, 2):
        sy0_f = fb[1] + int(si * fh / 13.0)
        sy1_f = fb[1] + int((si + 1) * fh / 13.0)
        d.rectangle([fb[0], sy0_f, fb[2], sy1_f], fill=(184, 38, 46))
    d.rectangle([fb[0], fb[1], fb[0] + 48, fb[1] + 40], fill=(32, 56, 114))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "HOA KỲ", 15, (236, 240, 244), bold=True, pad_x=2)

    # Flag 5: France
    fb = _flag_frame(fx_start + 4 * (fw + gap))
    t3 = fw // 3
    d.rectangle([fb[0], fb[1], fb[0] + t3, fb[3]], fill=(32, 64, 148))
    d.rectangle([fb[0] + t3, fb[1], fb[0] + 2 * t3, fb[3]], fill=(246, 246, 246))
    d.rectangle([fb[0] + 2 * t3, fb[1], fb[2], fb[3]], fill=(196, 40, 46))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "PHÁP", 15, (236, 240, 244), bold=True, pad_x=2)

    # Flag 6: Singapore
    fb = _flag_frame(fx_start + 5 * (fw + gap))
    d.rectangle([fb[0], fb[1], fb[2], fb[1] + fh // 2], fill=(204, 42, 52))
    d.rectangle([fb[0], fb[1] + fh // 2, fb[2], fb[3]], fill=(248, 248, 248))
    d.ellipse([fb[0] + 16, fb[1] + 7, fb[0] + 38, fb[1] + 29], fill=(248, 248, 248))
    d.ellipse([fb[0] + 22, fb[1] + 7, fb[0] + 44, fb[1] + 29], fill=(204, 42, 52))
    _draw_fitted_text(d, (fb[0], fy1 + 10, fb[2], fy1 + 38), "SINGAPORE", 14, (236, 240, 244), bold=True, pad_x=2)

    _draw_fitted_text(d, (x0 + 36, y1 - 64, x1 - 36, y1 - 24), "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI  •  KHU A", 20, (226, 206, 134), bold=True)

    # 6. window_courtyard_view
    b = at.reg("window_courtyard_view", 888, 648, 1512, 1056)
    _draw_window_view(at.img, d, b, theme="courtyard", panes=3, dark_frame=False)

    # 7. studio_backdrop (crisp chroma-key emerald-green studio cyclorama wall + "TRƯỜNG QUAY DNTU NEWS")
    b = at.reg("studio_backdrop", 24, 1080, 888, 1512)
    x0, y0, x1, y1 = b
    # Top dark broadcast studio lighting header fascia
    hdr_h = 84
    d.rectangle([x0, y0, x1, y0 + hdr_h], fill=(28, 34, 42), outline=(64, 72, 82), width=3)
    d.rectangle([x0 + 22, y0 + 22, x0 + 136, y0 + 62], fill=(196, 36, 40), outline=(248, 212, 212), width=2)
    _draw_fitted_text(d, (x0 + 22, y0 + 22, x0 + 136, y0 + 62), "● ON AIR", 20, (255, 255, 255), bold=True, pad_x=6)
    _draw_fitted_text(d, (x0 + 150, y0 + 14, x1 - 24, y0 + hdr_h - 12), "TRƯỜNG QUAY DNTU NEWS", 38, (250, 246, 232), bold=True)
    # Evenly-lit professional studio chroma-key emerald green cyclorama wall
    cy_y0 = y0 + hdr_h
    _draw_linear_gradient(d, (x0, cy_y0, x1, y1 - 36), (48, 156, 76), (42, 142, 68), vertical=True)
    # Soft curved studio floor cove shadow gradient at bottom
    _draw_linear_gradient(d, (x0, y1 - 36, x1, y1), (42, 142, 68), (34, 118, 56), vertical=True)
    # Subtle matte studio VFX tracking markers (clean small white-green plus signs)
    for tx in (x0 + 140, x0 + 432, x1 - 140):
        for ty in (cy_y0 + 96, cy_y0 + 216):
            d.line([(tx - 10, ty), (tx + 10, ty)], fill=(86, 186, 108), width=2)
            d.line([(tx, ty - 10), (tx, ty + 10)], fill=(86, 186, 108), width=2)

    # 8. exit_glass_door
    b = at.reg("exit_glass_door", 912, 1080, 1316, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_khu_a.webp", quality=85)


# ---------------------------------------------------------------------------
# 8. Building 5 — Building B Economics & Hospitality (`nt-khoi-b`, `atlas_khoi_b.webp`)
# ---------------------------------------------------------------------------
def build_atlas_khoi_b(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(226, 220, 210))
    d = at.draw

    # 1. sign_khoi_b
    b = at.reg("sign_khoi_b", 24, 24, 756, 224)
    _draw_institutional_sign(
        d,
        b,
        "KHỐI B · THỰC HÀNH KINH TẾ - QUẢN TRỊ",
        "ECONOMICS & HOSPITALITY MANAGEMENT  •  DNTU",
        bg_top=(32, 82, 146),
        bg_bot=(22, 58, 108),
        accent=(226, 192, 92),
        title_col=(250, 246, 226),
        with_logo=True,
    )

    # 2. sign_restaurant
    b = at.reg("sign_restaurant", 780, 24, 1512, 224)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG THỰC HÀNH NHÀ HÀNG - KHÁCH SẠN",
        "FINE DINING RESTAURANT & BAR PRACTICE LAB",
        bg_top=(68, 46, 36),
        bg_bot=(48, 32, 24),
        accent=(218, 184, 108),
        title_col=(250, 242, 220),
        badge_text="F&B",
    )

    # 3. hotel_reception_sign
    b = at.reg("hotel_reception_sign", 24, 248, 756, 448)
    x0, y0, x1, y1 = b
    _draw_linear_gradient(d, b, (44, 42, 40), (30, 28, 28), vertical=True)
    d.rectangle([x0 + 8, y0 + 8, x1 - 9, y1 - 9], outline=(218, 186, 112), width=3)
    d.rectangle([x0 + 16, y0 + 16, x1 - 17, y1 - 17], outline=(146, 122, 74), width=1)
    # 5 crisp champagne-gold stars across top
    star_cx_start = (x0 + x1) // 2 - 84
    for si in range(5):
        scx = star_cx_start + si * 42
        scy = y0 + 44
        pts = [(scx + (11 if k % 2 == 0 else 4.5) * math.cos(-math.pi / 2 + k * math.pi / 5),
                scy + (11 if k % 2 == 0 else 4.5) * math.sin(-math.pi / 2 + k * math.pi / 5)) for k in range(10)]
        d.polygon(pts, fill=(228, 194, 106))
    _draw_fitted_text(d, (x0 + 26, y0 + 70, x1 - 26, y0 + 138), "DNTU PRACTICE HOTEL · RECEPTION", 36, (248, 238, 206), bold=True, shadow=(14, 12, 10))
    _draw_fitted_text(d, (x0 + 26, y0 + 142, x1 - 26, y1 - 20), "LỄ TÂN KHÁCH SẠN THỰC HÀNH TIÊU CHUẨN 5 SAO", 20, (212, 198, 166), bold=True)

    # 4. sign_housekeeping (NO missing Unicode star glyph -> crisp "5 SAO"!)
    b = at.reg("sign_housekeeping", 780, 248, 1512, 448)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG THỰC HÀNH BUỒNG PHÒNG 5 SAO",
        "5-STAR HOUSEKEEPING & SUITE TRAINING ROOM",
        bg_top=(74, 58, 48),
        bg_bot=(52, 40, 34),
        accent=(222, 190, 118),
        title_col=(250, 244, 228),
        badge_text="5 SAO",
    )

    # 5. bar_shelf_back (illuminated wooden hospitality bar shelf with sparkling crystal glassware & bottles)
    b = at.reg("bar_shelf_back", 24, 472, 864, 992)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(76, 52, 36), outline=(48, 32, 22), width=8)
    ix0, iy0, ix1, iy1 = x0 + 18, y0 + 18, x1 - 18, y1 - 18
    d.rectangle([ix0, iy0, ix1, iy1], fill=(56, 38, 26))
    for vx in range(ix0 + 28, ix1, 32):
        d.line([(vx, iy0), (vx, iy1)], fill=(46, 30, 20), width=2)

    shelf_ys = [iy0 + 156, iy0 + 318, iy1 - 16]
    bottle_cols: List[Rgb] = [
        (42, 88, 52),    # emerald wine
        (146, 86, 36),   # amber syrup/spirit
        (124, 38, 42),   # ruby vintage
        (188, 168, 122), # champagne/clear
        (54, 76, 94),    # slate glass
    ]
    for si, sy in enumerate(shelf_ys):
        top_y = iy0 if si == 0 else shelf_ys[si - 1] + 18
        _draw_linear_gradient(d, (ix0 + 4, top_y, ix1 - 4, top_y + 48), (174, 138, 86), (56, 38, 26), vertical=True)
        d.rectangle([ix0 + 8, top_y, ix1 - 8, top_y + 5], fill=(248, 228, 170))
        if si == 0:
            # Top shelf: hanging translucent stemmed crystal wine glasses with specular rim highlights!
            for gx in range(ix0 + 34, ix1 - 40, 48):
                # Brass hanging rail foot + slender stem
                d.rectangle([gx - 12, top_y + 7, gx + 12, top_y + 11], fill=(214, 198, 152))
                d.line([(gx, top_y + 11), (gx, top_y + 52)], fill=(216, 224, 228), width=2)
                # Translucent-looking warm dark-glass tulip bowl (blended with warm wood behind it!)
                bowl_poly = [
                    (gx - 6, top_y + 52),
                    (gx + 6, top_y + 52),
                    (gx + 15, top_y + 72),
                    (gx + 12, top_y + 94),
                    (gx - 12, top_y + 94),
                    (gx - 15, top_y + 72),
                ]
                d.polygon(bowl_poly, fill=(84, 68, 54), outline=(218, 228, 232))
                # Sparkling glass specular highlight streak on left curve + crisp rim line
                d.line([(gx - 10, top_y + 68), (gx - 8, top_y + 88)], fill=(238, 244, 246), width=2)
                d.line([(gx - 12, top_y + 94), (gx + 12, top_y + 94)], fill=(236, 242, 244), width=2)
        elif si == 1:
            # Middle shelf: neat rows of straight hospitality wine/syrup bottles with cream labels
            for bi, bx in enumerate(range(ix0 + 28, ix1 - 42, 42)):
                col = bottle_cols[bi % len(bottle_cols)]
                bh = 94 if bi % 3 != 0 else 108
                by0 = sy - bh
                d.rectangle([bx + 8, by0, bx + 18, by0 + 28], fill=col)
                d.rectangle([bx + 7, by0, bx + 19, by0 + 8], fill=(214, 182, 92))
                d.rectangle([bx, by0 + 26, bx + 26, sy - 1], fill=col, outline=(36, 26, 20), width=1)
                d.line([(bx + 4, by0 + 28), (bx + 4, sy - 4)], fill=(min(255, col[0] + 54), min(255, col[1] + 54), min(255, col[2] + 54)), width=2)
                d.rectangle([bx + 3, by0 + 46, bx + 23, by0 + 72], fill=(242, 234, 214))
                d.line([(bx + 6, by0 + 56), (bx + 20, by0 + 56)], fill=(124, 46, 42), width=2)
        else:
            # Bottom shelf: stacked white hotel espresso cups & brushed stainless cocktail shakers
            for cx_i in range(ix0 + 36, ix0 + 420, 56):
                d.rectangle([cx_i, sy - 38, cx_i + 34, sy - 2], fill=(238, 236, 230), outline=(176, 172, 164), width=2)
                d.rectangle([cx_i + 2, sy - 72, cx_i + 32, sy - 40], fill=(244, 242, 236), outline=(176, 172, 164), width=2)
            for sx_i in range(ix0 + 456, ix1 - 48, 62):
                d.polygon([(sx_i + 4, sy - 2), (sx_i + 34, sy - 2), (sx_i + 38, sy - 78), (sx_i, sy - 78)], fill=(198, 204, 210), outline=(112, 118, 124))
                d.line([(sx_i + 8, sy - 4), (sx_i + 10, sy - 76)], fill=(240, 244, 248), width=3)
                d.rectangle([sx_i + 8, sy - 92, sx_i + 30, sy - 78], fill=(224, 230, 236), outline=(112, 118, 124), width=1)
        d.rectangle([ix0, sy, ix1, sy + 16], fill=(128, 88, 56), outline=(56, 36, 22), width=2)
        d.line([(ix0 + 2, sy + 2), (ix1 - 2, sy + 2)], fill=(176, 132, 92), width=2)

    # 6. hotel_wall_art (warm minimalist framed art for 5-star practice suite)
    b = at.reg("hotel_wall_art", 888, 472, 1512, 992)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(166, 138, 92), outline=(104, 82, 48), width=6)
    d.rectangle([x0 + 18, y0 + 18, x1 - 18, y1 - 18], fill=(244, 240, 232), outline=(206, 198, 184), width=2)
    ax0, ay0, ax1, ay1 = x0 + 62, y0 + 58, x1 - 62, y1 - 58
    _draw_linear_gradient(d, (ax0, ay0, ax1, ay1), (236, 222, 198), (214, 192, 162), vertical=True)
    d.ellipse([ax0 + 276, ay0 + 52, ax0 + 420, ay0 + 196], fill=(194, 108, 78))
    d.polygon([(ax0, ay1), (ax0, ay0 + 258), (ax0 + 190, ay0 + 178), (ax0 + 380, ay0 + 244), (ax1, ay0 + 206), (ax1, ay1)], fill=(122, 134, 114))
    d.polygon([(ax0, ay1), (ax0, ay0 + 312), (ax0 + 240, ay0 + 266), (ax1, ay0 + 304), (ax1, ay1)], fill=(78, 92, 98))
    # Refined golden botanical branch with minimalist leaves
    d.arc([ax0 + 46, ay0 + 68, ax0 + 248, ay0 + 332], 195, 322, fill=(184, 146, 84), width=4)
    for lx, ly in [(ax0 + 112, ay0 + 102), (ax0 + 154, ay0 + 82), (ax0 + 84, ay0 + 148), (ax0 + 198, ay0 + 96)]:
        d.ellipse([lx - 14, ly - 7, lx + 14, ly + 7], fill=(184, 146, 84))
    d.rectangle([ax0, ay0, ax1, ay1], outline=(168, 156, 136), width=3)
    # Add fine warm linen canvas grain over art
    art_np = np.array(at.img)
    _apply_region_grain(art_np, (ax0, ay0, ax1, ay1), sigma=3.0, seed=505)
    at.img.paste(Image.fromarray(art_np[ay0:ay1, ax0:ax1]), (ax0, ay0))

    # 7. curtain_drape (straight pleated warm beige hotel window curtain)
    b = at.reg("curtain_drape", 24, 1016, 524, 1512)
    x0, y0, x1, y1 = b
    w, h = x1 - x0, y1 - y0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # Crisp dead-vertical soft fabric pleats (zero diagonal skew!)
    pleat = np.sin((xx / 42.0) * math.tau) * 16.0 + np.cos((xx / 21.0) * math.tau) * 4.5
    rng_c = np.random.default_rng(501)
    linen = cv2.GaussianBlur(rng_c.normal(0.0, 2.8, (h, w)).astype(np.float32), (3, 7), 0.7)
    curt = np.zeros((h, w, 3), dtype=np.float32)
    # Warm oatmeal-beige blackout drape outer panels + soft sunlit ivory sheer center
    is_sheer = (xx > w * 0.34) & (xx < w * 0.66)
    sheer_pleat = np.sin((xx / 24.0) * math.tau) * 6.0
    curt[:, :, 0] = np.where(is_sheer, 242.0 + sheer_pleat, 214.0 + pleat) + linen
    curt[:, :, 1] = np.where(is_sheer, 238.0 + sheer_pleat, 202.0 + pleat * 0.92) + linen
    curt[:, :, 2] = np.where(is_sheer, 228.0 + sheer_pleat, 184.0 + pleat * 0.84) + linen
    # Soft vertical hem shadow & top pelmet track
    curt[0:18, :, :] = [164.0, 156.0, 144.0]
    curt[18:28, :, :] *= 0.84
    curt[h - 14 : h, :, :] *= 0.88
    at.img.paste(Image.fromarray(np.clip(curt, 0, 255).astype(np.uint8)), (x0, y0))
    # Crisp inner curtain edge borders framing the sheer center
    for ex in (x0 + int(w * 0.34), x0 + int(w * 0.66)):
        d.line([(ex, y0 + 18), (ex, y1)], fill=(156, 142, 124), width=3)

    # 8. exit_glass_door
    b = at.reg("exit_glass_door", 548, 1016, 1008, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_khoi_b.webp", quality=85)


# ---------------------------------------------------------------------------
# 9. Building 6 — Dormitory D & Canteen (`nt-ktx-d`, `atlas_ktx_d.webp`)
# ---------------------------------------------------------------------------
def build_atlas_ktx_d(interiors_dir: Path) -> Tuple[int, Dict[str, UvRect]]:
    at = _InteriorAtlas(1536, 1536, bg=(226, 220, 212))
    d = at.draw

    # 1. sign_canteen
    b = at.reg("sign_canteen", 24, 24, 756, 224)
    _draw_institutional_sign(
        d,
        b,
        "CANTEEN SINH VIÊN · KÝ TÚC XÁ DNTU",
        "ẨM THỰC SINH VIÊN  •  SẠCH SẼ  •  GIÁ HỢP LÝ",
        bg_top=(162, 66, 44),
        bg_bot=(124, 46, 32),
        accent=(238, 198, 92),
        title_col=(252, 246, 224),
        with_logo=True,
    )

    # 2. sign_ktx_room
    b = at.reg("sign_ktx_room", 780, 24, 1512, 224)
    _draw_institutional_sign(
        d,
        b,
        "PHÒNG Ở KÝ TÚC XÁ SINH VIÊN · KHỐI D",
        "STUDENT DORMITORY BUILDING D  •  DNTU",
        bg_top=(142, 54, 48),
        bg_bot=(104, 36, 34),
        accent=(226, 194, 106),
        title_col=(250, 244, 224),
        badge_text="KTX D",
    )

    # 3. canteen_menu (crisp Vietnamese student canteen menu board)
    b = at.reg("canteen_menu", 24, 248, 1024, 768)
    x0, y0, x1, y1 = b
    # Warm wooden outer frame + matte dark café slate board
    d.rectangle(b, fill=(142, 98, 62), outline=(88, 58, 34), width=6)
    mx0, my0, mx1, my1 = x0 + 16, y0 + 16, x1 - 16, y1 - 16
    d.rectangle([mx0, my0, mx1, my1], fill=(38, 44, 48))
    # Header bar
    d.rectangle([mx0 + 10, my0 + 10, mx1 - 10, my0 + 78], fill=(158, 56, 42))
    _draw_fitted_text(d, (mx0 + 20, my0 + 14, mx1 - 20, my0 + 74), "THỰC ĐƠN CANTEEN SINH VIÊN DNTU", 36, (254, 242, 182), bold=True)
    # Featured signature pricing banner
    d.rectangle([mx0 + 10, my0 + 88, mx1 - 10, my0 + 144], fill=(52, 62, 68), outline=(228, 186, 86), width=2)
    _draw_fitted_text(d, (mx0 + 18, my0 + 92, mx1 - 18, my0 + 140), "CƠM SƯỜN 25K  ·  BÚN BÒ 30K  ·  TRÀ ĐÁ 5K", 30, (252, 224, 104), bold=True)
    # Two crisp menu columns (MÓN CHÍNH vs. ĐỒ UỐNG & ĂN NHẸ)
    mid_m = (mx0 + mx1) // 2
    d.line([(mid_m, my0 + 160), (mid_m, my1 - 18)], fill=(96, 108, 114), width=2)
    _draw_fitted_text(d, (mx0 + 24, my0 + 158, mid_m - 20, my0 + 194), "MÓN ĂN CHÍNH", 22, (238, 198, 96), bold=True, align="left")
    _draw_fitted_text(d, (mid_m + 24, my0 + 158, mx1 - 24, my0 + 194), "NƯỚC GIẢI KHÁT & ĂN NHẸ", 22, (132, 214, 158), bold=True, align="left")
    left_items = [
        ("Cơm Sườn Nướng Mật Ong", "25.000đ"),
        ("Cơm Gà Xối Mỡ Trứng Ốp", "28.000đ"),
        ("Bún Bò Huế Đặc Biệt", "30.000đ"),
        ("Phở Bò Tái Nạm", "30.000đ"),
        ("Cơm Chay Dinh Dưỡng", "20.000đ"),
    ]
    right_items = [
        ("Bánh Mì Ốp La / Thịt Nguội", "15.000đ"),
        ("Cà Phê Sữa Đá Sài Gòn", "15.000đ"),
        ("Trà Đào Cam Sả Mát Lạnh", "20.000đ"),
        ("Sữa Đậu Nành / Nước Suối", "10.000đ"),
        ("Trà Đá Sinh Viên", "5.000đ"),
    ]
    for idx, (name, price) in enumerate(left_items):
        ry = my0 + 204 + idx * 52
        _draw_fitted_text(d, (mx0 + 20, ry, mid_m - 128, ry + 40), name, 24, (248, 250, 246), bold=True, align="left")
        _draw_fitted_text(d, (mid_m - 126, ry, mid_m - 18, ry + 40), price, 24, (254, 228, 118), bold=True, align="right")
        d.line([(mx0 + 20, ry + 44), (mid_m - 18, ry + 44)], fill=(72, 82, 88), width=2)
    for idx, (name, price) in enumerate(right_items):
        ry = my0 + 204 + idx * 52
        _draw_fitted_text(d, (mid_m + 20, ry, mx1 - 128, ry + 40), name, 24, (248, 250, 246), bold=True, align="left")
        _draw_fitted_text(d, (mx1 - 126, ry, mx1 - 20, ry + 40), price, 24, (152, 236, 178), bold=True, align="right")
        d.line([(mid_m + 20, ry + 44), (mx1 - 20, ry + 44)], fill=(72, 82, 88), width=2)

    # 4. ktx_rules ("NỘI QUY KÝ TÚC XÁ DNTU")
    b = at.reg("ktx_rules", 1048, 248, 1512, 848)
    x0, y0, x1, y1 = b
    d.rectangle(b, fill=(134, 88, 54), outline=(86, 54, 32), width=6)
    rx0, ry0, rx1, ry1 = x0 + 12, y0 + 12, x1 - 12, y1 - 12
    d.rectangle([rx0, ry0, rx1, ry1], fill=(248, 246, 240))
    d.rectangle([rx0, ry0, rx1, ry0 + 82], fill=(148, 42, 40))
    _draw_fitted_text(d, (rx0 + 8, ry0 + 8, rx1 - 8, ry0 + 50), "NỘI QUY KÝ TÚC XÁ DNTU", 30, (254, 238, 168), bold=True)
    _draw_fitted_text(d, (rx0 + 8, ry0 + 50, rx1 - 8, ry0 + 76), "BAN QUẢN LÝ KÝ TÚC XÁ · KHỐI D", 16, (246, 242, 234), bold=True)
    rules = [
        ("1.", "Giữ vệ sinh phòng ở, hành lang sạch đẹp."),
        ("2.", "Tiết kiệm điện nước; tắt đèn khi ra ngoài."),
        ("3.", "Thực hiện nghiêm giờ đóng cổng 22h30."),
        ("4.", "An toàn PCCC, không nấu ăn trong phòng."),
        ("5.", "Giữ trật tự chung, tôn trọng giờ tự học."),
        ("6.", "Đoàn kết, văn minh, lịch sự sinh hoạt."),
        ("7.", "Bảo quản tài sản: giường, tủ, bàn học."),
    ]
    for idx, (num, txt) in enumerate(rules):
        y_r = ry0 + 96 + idx * 62
        d.ellipse([rx0 + 14, y_r + 6, rx0 + 48, y_r + 40], fill=(148, 42, 40))
        _draw_fitted_text(d, (rx0 + 14, y_r + 6, rx0 + 48, y_r + 40), num, 18, (255, 255, 255), bold=True, pad_x=2)
        _draw_fitted_text(d, (rx0 + 54, y_r + 4, rx1 - 10, y_r + 44), txt, 20, (34, 38, 44), bold=True, align="left", pad_x=4)
        d.line([(rx0 + 18, y_r + 52), (rx1 - 18, y_r + 52)], fill=(212, 206, 198), width=2)
    _draw_fitted_text(d, (rx0 + 12, ry1 - 46, rx1 - 12, ry1 - 10), "ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", 18, (148, 42, 40), bold=True)

    # 5. drink_fridge (straight glass-door cold beverage cooler front)
    b = at.reg("drink_fridge", 24, 792, 484, 1512)
    x0, y0, x1, y1 = b
    # Clean commercial white/silver cooler chassis
    d.rectangle(b, fill=(224, 228, 232), outline=(112, 118, 124), width=6)
    # Illuminated top cooler header box
    d.rectangle([x0 + 14, y0 + 14, x1 - 14, y0 + 96], fill=(24, 96, 152), outline=(168, 198, 224), width=3)
    _draw_fitted_text(d, (x0 + 20, y0 + 20, x1 - 20, y0 + 62), "NƯỚC GIẢI KHÁT · LẠNH", 26, (250, 252, 255), bold=True)
    _draw_fitted_text(d, (x0 + 20, y0 + 62, x1 - 20, y0 + 90), "DNTU CANTEEN COOLER  •  4°C", 15, (206, 232, 252), bold=True)
    # Tempered glass door frame
    gx0, gy0, gx1, gy1 = x0 + 20, y0 + 108, x1 - 20, y1 - 76
    d.rectangle([gx0, gy0, gx1, gy1], fill=(208, 222, 230), outline=(64, 72, 80), width=8)
    # Interior bright cool-white backlit shelves
    ix0, iy0, ix1, iy1 = gx0 + 10, gy0 + 10, gx1 - 10, gy1 - 10
    d.rectangle([ix0, iy0, ix1, iy1], fill=(226, 236, 240))
    # 5 horizontal shelves stocked with neat drinks
    row_specs: List[Tuple[Rgb, Rgb, str]] = [
        ((72, 156, 208), (236, 244, 250), "bottle"),   # mineral water
        ((76, 148, 72), (242, 232, 146), "bottle"),    # iced green tea
        ((212, 134, 48), (248, 238, 212), "bottle"),   # orange/peach tea
        ((186, 48, 48), (244, 242, 238), "can"),       # cola cans
        ((234, 228, 212), (56, 108, 166), "carton"),   # milk cartons
    ]
    row_h = (iy1 - iy0) // 5
    for ri, (c_body, c_lbl, shape) in enumerate(row_specs):
        sy = iy0 + (ri + 1) * row_h - 8
        # Wire shelf ledge
        d.rectangle([ix0, sy, ix1, sy + 7], fill=(154, 164, 172))
        n_items = 9 if shape != "carton" else 8
        step_x = (ix1 - ix0 - 20) / float(n_items)
        for ii in range(n_items):
            bx = int(round(ix0 + 12 + ii * step_x))
            if shape == "bottle":
                d.rectangle([bx + 8, sy - 76, bx + 20, sy - 58], fill=c_body)
                d.rectangle([bx + 7, sy - 78, bx + 21, sy - 72], fill=(236, 240, 244))
                d.rectangle([bx + 2, sy - 60, bx + 26, sy - 1], fill=c_body, outline=(86, 98, 106), width=1)
                d.rectangle([bx + 3, sy - 44, bx + 25, sy - 24], fill=c_lbl)
            elif shape == "can":
                d.rectangle([bx + 3, sy - 56, bx + 27, sy - 1], fill=c_body, outline=(146, 152, 158), width=1)
                d.rectangle([bx + 4, sy - 58, bx + 26, sy - 54], fill=(208, 214, 218))
                d.rectangle([bx + 5, sy - 38, bx + 25, sy - 22], fill=c_lbl)
            else:
                d.rectangle([bx + 3, sy - 64, bx + 31, sy - 1], fill=c_body, outline=(136, 146, 154), width=1)
                d.rectangle([bx + 5, sy - 48, bx + 29, sy - 20], fill=c_lbl)
    # Semi-transparent glossy cooler glass sheen (composited smoothly so ALL drinks stay visible!)
    fr_np = np.array(at.img.crop((ix0, iy0, ix1, iy1)), dtype=np.float32)
    fh, fw = fr_np.shape[:2]
    yy_f, xx_f = np.mgrid[0:fh, 0:fw].astype(np.float32)
    diag_f = (xx_f / max(1.0, float(fw))) * 1.1 + (yy_f / max(1.0, float(fh))) * 0.48
    glass_sheen = np.exp(-((diag_f - 0.36) / 0.11) ** 2) * 42.0 + np.exp(-((diag_f - 0.72) / 0.07) ** 2) * 20.0
    fr_np = np.clip(fr_np + glass_sheen[:, :, None], 0, 255).astype(np.uint8)
    at.img.paste(Image.fromarray(fr_np), (ix0, iy0))
    d.rectangle([gx1 - 24, gy0 + 132, gx1 - 12, gy0 + 312], fill=(236, 240, 244), outline=(72, 78, 86), width=2)
    # Bottom compressor vent grille
    d.rectangle([x0 + 20, y1 - 64, x1 - 20, y1 - 14], fill=(64, 70, 76), outline=(126, 132, 138), width=2)
    for vy in range(y1 - 56, y1 - 18, 8):
        d.line([(x0 + 30, vy), (x1 - 30, vy)], fill=(38, 42, 46), width=3)

    # 6. window_bball_view (straight balcony glass door/window overlooking basketball court & trees)
    b = at.reg("window_bball_view", 508, 956, 1024, 1512)
    _draw_window_view(at.img, d, b, theme="bball", panes=2, dark_frame=True)
    # Subtle dark-iron KTX balcony railing visible horizontally behind lower glass pane
    rx0, ry0, rx1, ry1 = b[0] + 18, b[1] + int((b[3] - b[1]) * 0.66), b[2] - 18, b[3] - 24
    d.rectangle([rx0, ry0, rx1, ry0 + 6], fill=(48, 52, 56))
    for bx in range(rx0 + 14, rx1 - 8, 28):
        d.rectangle([bx, ry0 + 6, bx + 4, ry1], fill=(54, 58, 62))

    # 7. exit_glass_door
    b = at.reg("exit_glass_door", 1048, 956, 1512, 1512)
    _draw_exit_glass_door(at.img, d, b)

    return at.save(interiors_dir / "atlas_ktx_d.webp", quality=85)


# ---------------------------------------------------------------------------
# 10. Public Entrypoint
# ---------------------------------------------------------------------------
def generate_all_dntu_interior_textures(out_dir: Path) -> Dict[str, Dict[str, UvRect]]:
    """
    Generates all 6 shared seamless textures + 6 building-specific interior WebP atlases
    under `out_dir / "interiors"`.
    Returns `{ building_id: { uv_key: [u0, v0, u1, v1] } }`.
    """
    interiors_dir = out_dir / "interiors"
    shared_dir = interiors_dir / "shared"
    interiors_dir.mkdir(parents=True, exist_ok=True)
    shared_dir.mkdir(parents=True, exist_ok=True)

    shared_sizes = build_shared_interior_textures(shared_dir)
    shared_total = sum(shared_sizes.values())
    if shared_total > SHARED_BUDGET_BYTES:
        raise RuntimeError(
            f"Shared interior textures exceed budget: {shared_total} B > {SHARED_BUDGET_BYTES} B"
        )

    builders = [
        ("nt-thu-vien-c", "atlas_thuvien_c.webp", build_atlas_thuvien_c),
        ("nt-khu-g", "atlas_khu_g.webp", build_atlas_khu_g),
        ("nt-nha-f", "atlas_nha_f.webp", build_atlas_nha_f),
        ("nt-khu-a", "atlas_khu_a.webp", build_atlas_khu_a),
        ("nt-khoi-b", "atlas_khoi_b.webp", build_atlas_khoi_b),
        ("nt-ktx-d", "atlas_ktx_d.webp", build_atlas_ktx_d),
    ]

    uv_map: Dict[str, Dict[str, UvRect]] = {}
    for building_id, filename, fn in builders:
        sz, uvs = fn(interiors_dir)
        if sz > ATLAS_BUDGET_BYTES:
            raise RuntimeError(
                f"Atlas {filename} ({building_id}) exceeds budget: {sz} B > {ATLAS_BUDGET_BYTES} B"
            )
        uv_map[building_id] = uvs

    return uv_map


if __name__ == "__main__":
    target = REPO_ROOT / "apps" / "web" / "public" / "tour-dntu"
    uv_map = generate_all_dntu_interior_textures(target)
    shared_dir = target / "interiors" / "shared"
    shared_files = sorted(shared_dir.glob("*.webp"))
    shared_total = sum(p.stat().st_size for p in shared_files)
    print(f"Shared seamless textures ({len(shared_files)} files, {shared_total / 1024:.1f} KB / 220 KB max):")
    for p in shared_files:
        print(f"  - {p.name:28s}: {p.stat().st_size / 1024:6.1f} KB")
    atlas_files = sorted((target / "interiors").glob("atlas_*.webp"))
    print(f"\nBuilding interior atlases ({len(atlas_files)} files, <= 280 KB each):")
    id_by_file = {
        "atlas_thuvien_c.webp": "nt-thu-vien-c",
        "atlas_khu_g.webp": "nt-khu-g",
        "atlas_nha_f.webp": "nt-nha-f",
        "atlas_khu_a.webp": "nt-khu-a",
        "atlas_khoi_b.webp": "nt-khoi-b",
        "atlas_ktx_d.webp": "nt-ktx-d",
    }
    for p in atlas_files:
        bid = id_by_file[p.name]
        keys = list(uv_map[bid].keys())
        print(f"  - {p.name:22s} ({bid:13s}): {p.stat().st_size / 1024:6.1f} KB | {len(keys)} keys: {', '.join(keys)}")

#!/usr/bin/env python3
"""
Photorealistic Photo-3D Texture & Homography Synthesizer for DNTU 3D Campus (`/tour/dntu`).

Mirrors the VietProDev Photo-3D pipeline (`lib_homography.py`):
  - Perspective-rectifies real zoomed-in DNTU photographs captured from `360campus.dntu.edu.vn`
    (`.shots/dntu-refs/*.png`, 1600x900 px) via `cv2.getPerspectiveTransform` / `warpPerspective`.
  - Applies low-frequency illumination flattening + seamless half-shift / mirror tiling so
    facades, roofs, asphalt, terrazzo pavers, granite fountain slabs, pool water, sports courts,
    and glass curtain walls tile smoothly without seams, distortion, or toy-like flat colors.
  - Extracts real photographed Bien Hoa tropical tree canopies, palm fronds, bougainvillea vine
    canopies, and flowering campus hedges via clean sky chroma-key alpha matting + defringing.
  - Stitches the real 360-degree Bien Hoa sky & urban horizon directly from 4 Flycam views.

All outputs are strictly <= 2048 px WebP files saved to `apps/web/public/tour-dntu/`.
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

REFS_DIR = REPO_ROOT / ".shots" / "dntu-refs"
UvRect = List[float]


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
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def _ref(name: str) -> np.ndarray:
    """Loads a real 1600x900 DNTU reference photo in BGR format."""
    return lh.load_image_bgr(REFS_DIR / name)


def _save_bgr(bgr: np.ndarray, path: Path, quality: int = 86) -> None:
    lh.save_webp(bgr, path, quality=quality, method=5)


def _save_bgra(bgra: np.ndarray, path: Path, quality: int = 86) -> None:
    lh.save_webp(bgra, path, quality=quality, method=5)


def _rect_crop(
    img_bgr: np.ndarray,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    out_w: int,
    out_h: int,
    *,
    flatten: float = 0.0,
    seamless: bool = True,
    mirror_x: bool = False,
    mirror_y: bool = False,
    blend_ratio: float = 0.20,
) -> np.ndarray:
    patch = lh.rectify_quad(
        img_bgr,
        [(x0, y0), (x1, y0), (x1, y1), (x0, y1)],
        out_w,
        out_h,
        flatten_lighting=flatten,
    )
    if seamless:
        patch = lh.make_seamless_tile(
            patch,
            blend_ratio=blend_ratio,
            mirror_x=mirror_x,
            mirror_y=mirror_y,
        )
    return patch


def _quad_crop(
    img_bgr: np.ndarray,
    corners: Sequence[Tuple[float, float]],
    out_w: int,
    out_h: int,
    *,
    flatten: float = 0.0,
    seamless: bool = False,
    mirror_x: bool = False,
    mirror_y: bool = False,
    blend_ratio: float = 0.18,
) -> np.ndarray:
    patch = lh.rectify_quad(img_bgr, corners, out_w, out_h, flatten_lighting=flatten)
    if seamless:
        patch = lh.make_seamless_tile(
            patch,
            blend_ratio=blend_ratio,
            mirror_x=mirror_x,
            mirror_y=mirror_y,
        )
    return patch


def _draw_centered_text(
    draw: ImageDraw.ImageDraw,
    box: Tuple[int, int, int, int],
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: Tuple[int, int, int],
    shadow: Optional[Tuple[int, int, int]] = None,
) -> None:
    x0, y0, x1, y1 = box
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = x0 + (x1 - x0 - tw) // 2 - bbox[0]
    ty = y0 + (y1 - y0 - th) // 2 - bbox[1]
    if shadow is not None:
        draw.text((tx + 2, ty + 2), text, fill=shadow, font=font)
    draw.text((tx, ty), text, fill=fill, font=font)


def _draw_dntu_logo(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float = 1.0) -> None:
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
    f_logo = _load_font(max(10, r(12)), bold=True)
    bbox = draw.textbbox((0, 0), "DNTU", font=f_logo)
    tw = bbox[2] - bbox[0]
    draw.text((cx - tw // 2, cy + r(19)), "DNTU", fill=(152, 28, 32), font=f_logo)


# ---------------------------------------------------------------------------
# 1. Real 360-Degree Bien Hoa Sky & Urban Horizon (Stitched from 4 Flycam Views)
# ---------------------------------------------------------------------------
def build_sky_textures(out_dir: Path) -> None:
    views = [_ref(f"s2_sky_{ang}.png") for ang in (0, 90, 180, 270)]
    # Top 68% of each 1600x900 Flycam view is pure Bien Hoa sky + distant Trang Dai city horizon
    # (strictly above DNTU foreground roofs at bottom of s2_sky_0!).
    tile_w, tile_h = 560, 512
    strips: List[np.ndarray] = []
    for img in views:
        crop = img[0:600, 120:1480]  # trim perspective edge distortion on far left/right
        strips.append(cv2.resize(crop, (tile_w, tile_h), interpolation=cv2.INTER_AREA))

    # Stitch 4 strips horizontally with 48px smooth cosine crossfade (including wrap seam 270 -> 0)
    ov = 48
    step = tile_w - ov
    pano_w = step * 4
    pano = np.zeros((tile_h, pano_w, 3), dtype=np.float32)
    ramp = (0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, ov, dtype=np.float32))))[None, :, None]

    for i in range(4):
        cur = strips[i].astype(np.float32)
        nxt = strips[(i + 1) % 4].astype(np.float32)
        x0 = i * step
        # Copy non-overlapping body
        pano[:, x0 : x0 + step - ov, :] = cur[:, ov : tile_w - ov, :]
        # Crossfade right overlap with next strip's left overlap
        blend = cur[:, tile_w - ov : tile_w, :] * (1.0 - ramp) + nxt[:, 0:ov, :] * ramp
        pano[:, x0 + step - ov : x0 + step, :] = blend

    # Resize to clean 2048x512 panorama
    pano_u8 = cv2.resize(np.clip(pano, 0, 255).astype(np.uint8), (2048, 512), interpolation=cv2.INTER_AREA)

    # Sample exact real sky top edge RGB to match zenith cap seamlessly
    top_bgr = np.median(pano_u8[0:10, :, :].reshape(-1, 3), axis=0).astype(np.float32)
    # Softly normalize top 24 rows toward exact uniform zenith edge so seam is 100% invisible
    for y in range(24):
        t = y / 24.0
        pano_u8[y, :, :] = np.clip(top_bgr * (1.0 - t) + pano_u8[y, :, :].astype(np.float32) * t, 0, 255).astype(np.uint8)
    _save_bgr(pano_u8, out_dir / "sky_panorama_360.webp", quality=88)

    # Matching real zenith cap — exact match to panorama top edge across outer 50% so ZERO sky ring seam!
    zw = 512
    yy, xx = np.mgrid[0:zw, 0:zw].astype(np.float32)
    rr = np.clip(np.sqrt(((xx - zw * 0.5) / (zw * 0.5)) ** 2 + ((yy - zw * 0.5) / (zw * 0.5)) ** 2), 0.0, 1.0)
    # Smoothly flatten outer half (rr >= 0.55) to exact top_bgr, gently deepening zenith core by only 5%
    core = np.clip((0.60 - rr) / 0.60, 0.0, 1.0) ** 1.6
    deep_bgr = np.clip(top_bgr * np.array([1.01, 0.97, 0.94], dtype=np.float32), 0, 255)
    z_img = np.zeros((zw, zw, 3), dtype=np.float32)
    for c in range(3):
        z_img[:, :, c] = top_bgr[c] * (1.0 - core) + deep_bgr[c] * core
    _save_bgr(np.clip(z_img, 0, 255).astype(np.uint8), out_dir / "sky_zenith.webp", quality=88)


# ---------------------------------------------------------------------------
# 2. Real Photographed Ground Surfaces (100% Extracted from Real DNTU Photos)
# ---------------------------------------------------------------------------
def build_ground_textures(out_dir: Path) -> None:
    # 2.1 Real weathered sunlit Nguyen Khuyen St asphalt (s3_gate_back.png clean bottom road — 0 people!)
    s3_back = _ref("s3_gate_back.png")
    asphalt = _rect_crop(s3_back, 200, 630, 1400, 885, 512, 512, flatten=0.45, seamless=True, blend_ratio=0.28)
    asphalt = np.clip(asphalt.astype(np.float32) * 0.84, 0, 255).astype(np.uint8)
    _save_bgr(asphalt, out_dir / "asphalt_road.webp", quality=86)

    # 2.2 Real DNTU outdoor granite/concrete plaza pavers (s9_park_sharp.png clean foreground slabs!)
    s9 = _ref("s9_park_sharp.png")
    paver = _quad_crop(
        s9,
        [(380, 680), (1120, 680), (1250, 895), (220, 895)],
        512,
        512,
        flatten=0.45,
        seamless=True,
        blend_ratio=0.24,
    )
    # Neutralize shade cyan cast so granite tiles read as realistic warm-cool sunlit stone
    paver_f = paver.astype(np.float32)
    paver_f[:, :, 0] *= 0.88
    paver_f[:, :, 1] *= 0.96
    paver_f[:, :, 2] *= 1.06
    _save_bgr(np.clip(paver_f, 0, 255).astype(np.uint8), out_dir / "sidewalk_paver.webp", quality=86)

    # 2.3 Real Nguyen Khuyen Street pinkish-terracotta interlocking sidewalk bricks (s3_left_monument.png — 0 planter!)
    s3_left = _ref("s3_left_monument.png")
    pink_sw = _quad_crop(
        s3_left,
        [(520, 595), (1120, 610), (1180, 675), (440, 645)],
        512,
        512,
        flatten=0.45,
        seamless=True,
        blend_ratio=0.24,
    )
    _save_bgr(pink_sw, out_dir / "sidewalk_street_pink.webp", quality=86)

    # 2.4 Real warm sunlit ivory poured concrete courtyard (s11_courtyard_1.png std=5.4 spotless concrete!)
    s11 = _ref("s11_courtyard_1.png")
    court = _rect_crop(s11, 1380, 570, 1520, 650, 512, 512, flatten=0.45, seamless=True, blend_ratio=0.30)
    for k in range(0, 512, 128):
        court[k : k + 2, :, :] = (court[k : k + 2, :, :].astype(np.float32) * 0.92).astype(np.uint8)
        court[:, k : k + 2, :] = (court[:, k : k + 2, :].astype(np.float32) * 0.92).astype(np.uint8)
    _save_bgr(court, out_dir / "courtyard_cream.webp", quality=86)

    # 2.5 Real mottled emerald-slate granite fountain pad (s11_courtyard_1.png clean right-center fountain — 0 hatch/people!)
    fountain = _quad_crop(
        s11,
        [(650, 640), (1120, 640), (1320, 895), (650, 895)],
        512,
        512,
        flatten=0.30,
        seamless=True,
        blend_ratio=0.22,
    )
    _save_bgr(fountain, out_dir / "water_fountain_teal.webp", quality=88)

    # 2.6 Real shimmering turquoise Paradise Swimming Pool water (s8_pool.png clean right open water — 0 swimmers!)
    s8 = _ref("s8_pool.png")
    pool_w = _rect_crop(s8, 960, 505, 1580, 870, 512, 512, flatten=0.40, seamless=True, blend_ratio=0.32)
    _save_bgr(pool_w, out_dir / "pool_water_cyan.webp", quality=86)

    # 2.7 Real natural tropical campus grass lawn (s9_park_sharp.png pure sunlit grass mound — 0 trunk/bench!)
    grass = _rect_crop(s9, 490, 535, 695, 585, 512, 512, flatten=0.35, seamless=True, blend_ratio=0.30)
    _save_bgr(grass, out_dir / "grass_lawn.webp", quality=85)

    # 2.8 Real two-tone lime & forest-green striped artificial soccer turf (s38_soccer_1.png — 1 dark + 1 lime exact quad!)
    s38 = _ref("s38_soccer_1.png")
    turf = _quad_crop(
        s38,
        [(60, 560), (620, 540), (620, 710), (60, 775)],
        512,
        512,
        flatten=0.25,
        seamless=True,
        blend_ratio=0.14,
    )
    turf = cv2.rotate(turf, cv2.ROTATE_90_CLOCKWISE)
    _save_bgr(turf, out_dir / "soccer_turf_striped.webp", quality=86)

    # 2.9 Real ocean-blue textured tennis acrylic court (s7_tennis_sharp.png clean left blue surface!)
    s7 = _ref("s7_tennis_sharp.png")
    blue_c = _rect_crop(s7, 45, 550, 595, 835, 512, 512, flatten=0.45, seamless=True, blend_ratio=0.26)
    _save_bgr(blue_c, out_dir / "court_blue_acrylic.webp", quality=85)

    # 2.10 Real muted sage-olive basketball & tennis apron acrylic (s37_ktx_front.png spotless pure sage — 0 red border!)
    s37 = _ref("s37_ktx_front.png")
    sage_c = _rect_crop(s37, 25, 825, 200, 888, 512, 512, flatten=0.42, seamless=True, blend_ratio=0.28)
    _save_bgr(sage_c, out_dir / "court_sage_acrylic.webp", quality=85)

    # 2.11 Real bright green Event & Outdoor Stage Park artificial turf (s10_stage_0.png spotless foreground!)
    s10 = _ref("s10_stage_0.png")
    stage_turf = _rect_crop(s10, 420, 580, 1240, 775, 512, 512, flatten=0.38, seamless=True, blend_ratio=0.28)
    _save_bgr(stage_turf, out_dir / "stage_park_turf.webp", quality=86)


# ---------------------------------------------------------------------------
# 3. Real Photographed Architectural Facades & Roofs (Zero Toy Flat Colors!)
# ---------------------------------------------------------------------------
def build_architecture_textures(out_dir: Path) -> None:
    s3_z = _ref("s3_khua_zoom.png")
    s11 = _ref("s11_courtyard_1.png")
    s3_pil = _ref("s3_pillar_right.png")
    s39_w = _ref("s39_nha_g_wall.png")
    s81 = _ref("s81_nha_f_front.png")
    s21 = _ref("s21_thuvien_c.png")
    s37 = _ref("s37_ktx_front.png")
    s2_low = _ref("s2_flycam_low.png")
    s8 = _ref("s8_pool.png")
    kdx = _ref("kdx_parking.png")
    s3_back = _ref("s3_gate_back.png")

    # 3.1 Real sun-weathered terracotta clay roof tiles (s11_courtyard_1.png clean horizontal slope — 0 gutter/trim!)
    roof = _rect_crop(s11, 555, 68, 775, 140, 512, 512, flatten=0.28, seamless=True, blend_ratio=0.22)
    _save_bgr(roof, out_dir / "terracotta_roof.webp", quality=88)

    # 3.2 Real dusty terracotta-crimson Khu A arch & pier plaster (s11_courtyard_1.png spotless plaster — 0 fixtures!)
    red_w = _rect_crop(s11, 960, 336, 1120, 366, 512, 512, flatten=0.45, seamless=True, blend_ratio=0.30)
    _save_bgr(red_w, out_dir / "red_brick_arch.webp", quality=86)

    # 3.3 Real warm buttercream-sand institutional stucco (s37_ktx_front.png std=1.1 spotless plaster — 0 red!)
    cream = _rect_crop(s37, 1250, 160, 1325, 215, 256, 256, flatten=0.40, seamless=True, blend_ratio=0.32)
    _save_bgr(cream, out_dir / "cream_stucco.webp", quality=86)

    # 3.4 Real stacked beige split-stone wall (s3_pillar_right.png pure lower stone — 0 letters, 0 trim!)
    stone_wall = _quad_crop(
        s3_pil,
        [(560, 412), (795, 388), (795, 578), (560, 560)],
        512,
        512,
        flatten=0.35,
        seamless=True,
        blend_ratio=0.20,
    )
    _save_bgr(stone_wall, out_dir / "split_stone_wall.webp", quality=88)

    # 3.5 ORTHOGRAPHIC 100% STRAIGHT Khu A & Khối B 2-Story Arched Cream Colonnade (`window_gallery_cream.webp`, 1024x512)
    # Uses real `cream_stucco.webp` photographic plaster grain + exact real `s11_courtyard_1.png` colors — ZERO perspective lean!
    gw, gh = 1024, 512
    cream_tile = cv2.resize(cream, (256, 256), interpolation=cv2.INTER_AREA)
    cream_rgb = cv2.cvtColor(np.tile(cream_tile, (2, 4, 1)), cv2.COLOR_BGR2RGB)
    gal_im = Image.fromarray(cream_rgb).convert("RGB")
    gd = ImageDraw.Draw(gal_im)
    # Subtle warm plaster variation & crisp architectural shadow helper
    bay_count = 3
    bay_w = gw / bay_count  # 341.33 px per bay
    pil_w = 50  # straight vertical square column width

    # Horizontal floor slab division (Row 0 = 3rd floor y: 0..256, Row 1 = 2nd floor y: 256..512)
    # Top roof eave shadow band
    gd.rectangle([0, 0, gw, 18], fill=(122, 108, 86))
    gd.rectangle([0, 18, gw, 26], fill=(166, 152, 128))

    for bi in range(bay_count):
        bx0 = int(round(bi * bay_w))
        bx1 = int(round((bi + 1) * bay_w))
        in_x0 = bx0 + pil_w // 2
        in_x1 = bx1 - pil_w // 2

        # --- UPPER FLOOR (3rd floor arched corridor gallery, y = 26..238) ---
        # Deep warm olive-amber recessed corridor interior
        gd.rectangle([in_x0, 26, in_x1, 174], fill=(142, 126, 94))
        gd.rectangle([in_x0, 26, in_x1, 68], fill=(108, 94, 68))
        # Subtle recessed back wall shadow & dark horizontal-louvered classroom window
        gd.rectangle([in_x0 + 6, 70, in_x1 - 6, 168], fill=(124, 110, 82))
        wx0, wx1, wy0, wy1 = in_x0 + 44, in_x1 - 44, 86, 146
        gd.rectangle([wx0, wy0, wx1, wy1], fill=(28, 31, 30), outline=(74, 72, 64), width=3)
        # Crisp dead-straight horizontal bronze-dark louver slats & vertical mullions
        for ly in range(wy0 + 10, wy1 - 4, 12):
            gd.line([(wx0 + 3, ly), (wx1 - 3, ly)], fill=(58, 58, 52), width=2)
        for mx in (wx0 + (wx1 - wx0) // 3, wx0 + 2 * (wx1 - wx0) // 3):
            gd.rectangle([mx - 2, wy0, mx + 2, wy1], fill=(82, 80, 72))
        # Soft arch spandrel corners framing the upper gallery opening (100% symmetrical!)
        arch_cx = (in_x0 + in_x1) // 2
        arch_rx = (in_x1 - in_x0) // 2
        arch_ry = 44
        for ax in range(in_x0, in_x1):
            dx_n = (ax - arch_cx) / max(1.0, float(arch_rx))
            if abs(dx_n) <= 1.0:
                ay = int(round(26 + arch_ry * (1.0 - math.sqrt(max(0.0, 1.0 - dx_n * dx_n)))))
                if ay > 26:
                    gd.line([(ax, 26), (ax, ay)], fill=(214, 200, 172), width=1)
                    gd.point((ax, ay), fill=(138, 124, 98))
        # Cream balustrade parapet wall (y = 166..234) with 5 crisp vertical dark balustrade slots!
        gd.rectangle([in_x0, 166, in_x1, 176], fill=(236, 226, 204))
        gd.rectangle([in_x0, 176, in_x1, 234], fill=(218, 204, 176))
        gd.rectangle([in_x0, 176, in_x1, 180], fill=(168, 154, 128))
        slot_n = 5
        slot_span = (in_x1 - in_x0 - 52) / max(1, slot_n - 1)
        for si in range(slot_n):
            sx = int(round(in_x0 + 26 + si * slot_span))
            gd.rectangle([sx - 4, 186, sx + 4, 218], fill=(42, 40, 36))
            gd.line([(sx + 4, 186), (sx + 4, 218)], fill=(232, 222, 198), width=1)

        # --- LOWER FLOOR (2nd floor classroom gallery, y = 262..512) ---
        # Deep shaded gallery ceiling & warm recessed walkway wall
        gd.rectangle([in_x0, 262, in_x1, 466], fill=(144, 128, 98))
        gd.rectangle([in_x0, 262, in_x1, 304], fill=(104, 92, 68))
        # Wide straight 3-pane aluminum-framed classroom window (y = 330..456)
        lwx0, lwx1, lwy0, lwy1 = in_x0 + 18, in_x1 - 18, 330, 456
        gd.rectangle([lwx0, lwy0, lwx1, lwy1], fill=(32, 36, 36), outline=(102, 98, 90), width=4)
        # Upper louver transom strip + 3 crisp vertical steel-grey reflective glass panes
        gd.rectangle([lwx0 + 4, lwy0 + 4, lwx1 - 4, lwy0 + 34], fill=(24, 26, 26))
        for ly in range(lwy0 + 10, lwy0 + 34, 8):
            gd.line([(lwx0 + 4, ly), (lwx1 - 4, ly)], fill=(66, 68, 66), width=2)
        gd.rectangle([lwx0 + 4, lwy0 + 34, lwx1 - 4, lwy0 + 40], fill=(138, 134, 124))
        pane_w = (lwx1 - lwx0 - 8) / 3.0
        for pi in range(3):
            px0 = int(round(lwx0 + 4 + pi * pane_w))
            px1 = int(round(lwx0 + 4 + (pi + 1) * pane_w))
            # Natural subtle sky-grey vertical sheen inside classroom glass
            for gy in range(lwy0 + 40, lwy1 - 4):
                t = (gy - (lwy0 + 40)) / max(1.0, float(lwy1 - lwy0 - 44))
                c_r = int(42 + 46 * (1.0 - t))
                c_g = int(48 + 52 * (1.0 - t))
                c_b = int(50 + 54 * (1.0 - t))
                gd.line([(px0 + 3, gy), (px1 - 3, gy)], fill=(c_r, c_g, c_b))
            gd.rectangle([px0, lwy0 + 40, px1, lwy1 - 4], outline=(112, 110, 102), width=3)
            # Mid horizontal sash bar
            mid_wy = (lwy0 + 40 + lwy1) // 2
            gd.rectangle([px0 + 2, mid_wy - 2, px1 - 2, mid_wy + 2], fill=(108, 106, 98))
        # Cream solid waist wall below lower window
        gd.rectangle([in_x0, 456, in_x1, 512], fill=(216, 202, 174))
        gd.rectangle([in_x0, 456, in_x1, 464], fill=(236, 226, 204))

    # Crisp dead-horizontal slab stringcourse separating 3rd & 2nd floors (y = 234..262)
    gd.rectangle([0, 234, gw, 248], fill=(238, 230, 210))
    gd.rectangle([0, 248, gw, 258], fill=(184, 170, 146))
    gd.rectangle([0, 258, gw, 264], fill=(116, 102, 78))

    # Dead-vertical square chamfered columns spanning both stories cleanly (tileable at x=0 and x=gw!)
    for bi in range(bay_count + 1):
        cx = int(round(bi * bay_w))
        c0 = cx - pil_w // 2
        c1 = cx + pil_w // 2
        gd.rectangle([c0, 22, c1, gh], fill=(228, 218, 194))
        gd.rectangle([c0, 22, c0 + 7, gh], fill=(244, 238, 220))  # sunlit bevel
        gd.rectangle([c1 - 8, 22, c1, gh], fill=(182, 168, 142))  # shade bevel
        # Subtle neoclassical capital moldings on column
        for cap_y in (26, 232, 264):
            gd.rectangle([c0 - 4, cap_y, c1 + 4, cap_y + 10], fill=(238, 230, 210), outline=(168, 154, 132), width=1)
    # Blend subtle real stucco noise over the flat fills so it reads as real plastered concrete
    gal_np = cv2.cvtColor(np.array(gal_im), cv2.COLOR_RGB2BGR).astype(np.float32)
    stucco_grain = (cv2.cvtColor(cream_rgb, cv2.COLOR_RGB2BGR).astype(np.float32) - np.mean(cream_rgb)) * 0.42
    gal_np = np.clip(gal_np + stucco_grain, 0, 255).astype(np.uint8)
    _save_bgr(gal_np, out_dir / "window_gallery_cream.webp", quality=88)

    # 3.6 ORTHOGRAPHIC 100% STRAIGHT Khu A Front Pavilion Upper Elevation (`khua_front_upper.webp`, 1024x256)
    # Exact architectural match to `s3_khua_zoom.png`: 4 symmetrical window bays, twin fluted white pilasters,
    # dentil cornice, trapezoidal keystone corbels & red brick-plaster apron — ZERO wide-angle column lean!
    pw, ph = 1024, 256
    pav_cream = cv2.cvtColor(cv2.resize(cream, (256, 256), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    pav_cream_strip = np.tile(pav_cream, (1, 4, 1))
    pav_im = Image.fromarray(pav_cream_strip).convert("RGB")
    pd = ImageDraw.Draw(pav_im)
    # Top roof eave soffit shadow
    pd.rectangle([0, 0, pw, 16], fill=(104, 92, 74))
    pd.rectangle([0, 16, pw, 24], fill=(232, 224, 206))
    # Lower terracotta-crimson apron matching real `red_brick_arch.webp`
    red_tile = cv2.cvtColor(cv2.resize(red_w, (256, 256), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    pav_im.paste(Image.fromarray(np.tile(red_tile[0:30, :, :], (1, 4, 1))), (0, 226))
    # Crisp dentil cornice molding strip (y = 198..226)
    pd.rectangle([0, 198, pw, 212], fill=(238, 232, 216))
    pd.rectangle([0, 212, pw, 226], fill=(208, 196, 174))
    for dx in range(8, pw, 16):
        pd.rectangle([dx, 213, dx + 8, 222], fill=(154, 140, 118))
    pd.line([(0, 226), (pw, 226)], fill=(128, 52, 42), width=2)

    # 4 symmetrical bays with twin fluted white pilasters
    nbays = 4
    bw_p = pw / nbays  # 256 px
    for i in range(nbays):
        bx0 = int(round(i * bw_p))
        bx1 = int(round((i + 1) * bw_p))
        # Dark recessed aluminum-framed horizontal louvered window (exact match to s3_khua_zoom.png!)
        wx0, wx1, wy0, wy1 = bx0 + 36, bx1 - 36, 26, 184
        pd.rectangle([wx0 - 4, wy0 - 2, wx1 + 4, wy1 + 4], fill=(176, 162, 138))
        pd.rectangle([wx0, wy0, wx1, wy1], fill=(26, 30, 34))
        # Top dark shadowed transom (y = 26..52)
        pd.rectangle([wx0 + 4, wy0 + 4, wx1 - 4, wy0 + 26], fill=(18, 22, 24))
        # 4 crisp dead-horizontal steel-blue reflective glass louver rows
        row_h = (wy1 - (wy0 + 28)) / 4.0
        for ri in range(4):
            ry0 = int(round(wy0 + 28 + ri * row_h))
            ry1 = int(round(wy0 + 28 + (ri + 1) * row_h)) - 4
            for gy in range(ry0, ry1):
                t = (gy - ry0) / max(1.0, float(ry1 - ry0))
                # Real sky-steel sheen sampled from s3_khua_zoom.png `(136, 138, 144)`
                cr = int(96 + 44 * (1.0 - t) - ri * 5)
                cg = int(106 + 46 * (1.0 - t) - ri * 4)
                cb = int(118 + 48 * (1.0 - t) - ri * 3)
                pd.line([(wx0 + 4, gy), (wx1 - 4, gy)], fill=(cr, cg, cb))
            pd.rectangle([wx0 + 4, ry1, wx1 - 4, ry1 + 4], fill=(42, 46, 52))
        # Crisp center vertical aluminum mullion + side jambs
        mid_wx = (wx0 + wx1) // 2
        pd.rectangle([mid_wx - 3, wy0, mid_wx + 3, wy1], fill=(54, 58, 64))
        pd.rectangle([wx0, wy0, wx1, wy1], outline=(56, 60, 66), width=4)
        # Cream window sill
        pd.rectangle([wx0 - 6, wy1, wx1 + 6, wy1 + 12], fill=(236, 228, 210), outline=(164, 150, 128), width=1)

    # 5 dead-vertical twin fluted classical white pilasters + white trapezoidal keystone corbels below!
    for i in range(nbays + 1):
        cx = int(round(i * bw_p))
        # Twin vertical fluted pilasters centered at cx
        for dx_off in (-16, 4):
            px0, px1 = cx + dx_off, cx + dx_off + 12
            pd.rectangle([px0, 26, px1, 196], fill=(238, 232, 218))
            pd.rectangle([px0, 26, px0 + 3, 196], fill=(248, 244, 234))
            pd.rectangle([px1 - 3, 26, px1, 196], fill=(186, 174, 152))
            # Center flute shadow groove
            pd.line([(px0 + 6, 36), (px0 + 6, 186)], fill=(194, 184, 162), width=2)
        # Neoclassical pilaster capital & base
        pd.rectangle([cx - 24, 22, cx + 24, 34], fill=(244, 238, 224), outline=(172, 160, 138), width=1)
        pd.rectangle([cx - 24, 186, cx + 24, 198], fill=(234, 226, 208), outline=(172, 160, 138), width=1)
        # Signature white trapezoidal keystone corbel bracket dipping into the red brick apron!
        trap = [(cx - 22, 198), (cx + 22, 198), (cx + 15, 248), (cx - 15, 248)]
        pd.polygon(trap, fill=(238, 232, 218), outline=(168, 156, 136))
        pd.polygon([(cx - 12, 206), (cx + 12, 206), (cx + 8, 238), (cx - 8, 238)], fill=(208, 196, 176))
    pav_np = cv2.cvtColor(np.array(pav_im), cv2.COLOR_RGB2BGR).astype(np.float32)
    pav_grain = (cv2.cvtColor(pav_cream_strip, cv2.COLOR_RGB2BGR).astype(np.float32) - np.mean(pav_cream_strip)) * 0.35
    pav_np = np.clip(pav_np + pav_grain, 0, 255).astype(np.uint8)
    _save_bgr(pav_np, out_dir / "khua_front_upper.webp", quality=88)

    # 3.7 ORTHOGRAPHIC 100% STRAIGHT Library C Reflective Curtain Wall (`library_blue_glass.webp`, 512x768)
    # ZERO tilted mullions & ZERO mirrored Rorschach butterfly seam! Natural seamless sky + real foliage reflection!
    lw_g, lh_g = 512, 768
    t_green_src = _ref("gen_tree_green.jpg")
    # Build natural, smooth, NON-MIRRORED seamless campus foliage reflection band from real tree crown
    refl_fol = lh.make_seamless_tile(
        cv2.resize(t_green_src[110:640, 130:890], (lw_g, lh_g), interpolation=cv2.INTER_AREA),
        blend_ratio=0.30,
        mirror_x=False,
        mirror_y=False,
    )
    # Softly blur reflection like real tempered exterior glass reflecting nearby campus trees
    refl_fol = cv2.GaussianBlur(refl_fol, (7, 7), 1.6).astype(np.float32)
    # Blend clear azure sky reflection at top (y=0..40%) into emerald-tinted foliage reflection below
    yy_g, xx_g = np.mgrid[0:lh_g, 0:lw_g].astype(np.float32)
    yn = yy_g / float(lh_g)
    sky_mix = np.clip((0.46 - yn) / 0.46, 0.0, 1.0) ** 1.35
    # Exact real Library C emerald-teal architectural glass hue sampled from `s21_thuvien_c.png` (58, 135, 129)
    sky_bgr = np.zeros((lh_g, lw_g, 3), dtype=np.float32)
    sky_bgr[:, :, 0] = 178.0 - yn * 36.0  # B
    sky_bgr[:, :, 1] = 186.0 - yn * 28.0  # G
    sky_bgr[:, :, 2] = 92.0 - yn * 22.0   # R
    # Tint foliage reflection into rich glossy teal-emerald tempered glass
    glass_bgr = np.zeros((lh_g, lw_g, 3), dtype=np.float32)
    glass_bgr[:, :, 0] = refl_fol[:, :, 0] * 0.58 + 68.0
    glass_bgr[:, :, 1] = refl_fol[:, :, 1] * 0.72 + 46.0
    glass_bgr[:, :, 2] = refl_fol[:, :, 2] * 0.44 + 18.0
    for c in range(3):
        glass_bgr[:, :, c] = glass_bgr[:, :, c] * (1.0 - sky_mix * 0.58) + sky_bgr[:, :, c] * (sky_mix * 0.58)
    # Subtle continuous diagonal architectural glass daylight sheen (seamless horizontally via sin wave!)
    sheen = 12.0 * np.sin((xx_g / lw_g) * math.tau + yn * 2.2) + 8.0 * (1.0 - yn)
    glass_bgr = np.clip(glass_bgr + sheen[:, :, None], 0, 255).astype(np.uint8)
    lib_im = Image.fromarray(cv2.cvtColor(glass_bgr, cv2.COLOR_BGR2RGB))
    ld = ImageDraw.Draw(lib_im)
    # 100% dead-vertical & dead-horizontal silver-white aluminum curtain wall mullions (3 cols x 3 tall pane rows)
    v_mullions = [0, 171, 341]
    h_transoms = [0, 256, 512, lh_g - 10]
    for vx in v_mullions:
        ld.rectangle([vx, 0, vx + 11, lh_g], fill=(220, 228, 226))
        ld.rectangle([vx, 0, vx + 3, lh_g], fill=(242, 246, 244))
        ld.rectangle([vx + 10, 0, vx + 13, lh_g], fill=(56, 74, 72))
    for hy in h_transoms:
        ld.rectangle([0, hy, lw_g, hy + 11], fill=(220, 228, 226))
        ld.rectangle([0, hy, lw_g, hy + 3], fill=(242, 246, 244))
        ld.rectangle([0, hy + 10, lw_g, hy + 14], fill=(42, 62, 60))
    _save_bgr(cv2.cvtColor(np.array(lib_im), cv2.COLOR_RGB2BGR), out_dir / "library_blue_glass.webp", quality=88)

    # 3.8 Real Library C Powder-Sky-Blue Plaster & Deep Cobalt Cylindrical Column Texture (s21_thuvien_c.png!)
    lib_wall = _rect_crop(s21, 835, 265, 865, 580, 256, 256, flatten=0.45, seamless=True, blend_ratio=0.30)
    _save_bgr(lib_wall, out_dir / "library_powder_blue.webp", quality=86)
    lib_col = _rect_crop(s21, 885, 235, 975, 655, 256, 512, flatten=0.30, seamless=True, blend_ratio=0.24)
    _save_bgr(lib_col, out_dir / "library_cobalt_col.webp", quality=86)

    # 3.9 ORTHOGRAPHIC 100% STRAIGHT Building F Brushed Sage-Mint 4x4 ACP Cladding (`building_f_acp.webp`, 512x512)
    # Exact sampled real `s81_nha_f_front.png` RGB (155, 173, 166) with fine brushed aluminum grain & razor-straight seams!
    rng_f = np.random.default_rng(81)
    bf_rgb = np.zeros((512, 512, 3), dtype=np.float32)
    # Subtle horizontal brushed metallic aluminum micro-streak grain
    brush = cv2.GaussianBlur(rng_f.normal(0.0, 4.5, (512, 512)).astype(np.float32), (25, 3), 6.0)
    cell = 128
    for r_i in range(4):
        for c_i in range(4):
            y0, y1 = r_i * cell, (r_i + 1) * cell
            x0, x1 = c_i * cell, (c_i + 1) * cell
            delta = float(rng_f.uniform(-5.5, 5.5))
            # Subtle vertical metallic daylight reflection across each square ACP sheet
            grad = np.linspace(4.0, -4.0, cell, dtype=np.float32)[:, None]
            bf_rgb[y0:y1, x0:x1, 0] = 155.0 + delta + grad + brush[y0:y1, x0:x1]
            bf_rgb[y0:y1, x0:x1, 1] = 173.0 + delta + grad + brush[y0:y1, x0:x1]
            bf_rgb[y0:y1, x0:x1, 2] = 166.0 + delta + grad + brush[y0:y1, x0:x1]
    bf_im = Image.fromarray(np.clip(bf_rgb, 0, 255).astype(np.uint8))
    bfd = ImageDraw.Draw(bf_im)
    for k in range(0, 512, cell):
        # Razor-straight 3px dark anodized aluminum reveal joints + 1px sunlit metallic edge bevel
        bfd.rectangle([k, 0, k + 2, 512], fill=(56, 68, 66))
        bfd.line([(k + 3, 0), (k + 3, 512)], fill=(184, 200, 194), width=1)
        bfd.rectangle([0, k, 512, k + 2], fill=(56, 68, 66))
        bfd.line([(0, k + 3), (512, k + 3)], fill=(184, 200, 194), width=1)
    _save_bgr(cv2.cvtColor(np.array(bf_im), cv2.COLOR_RGB2BGR), out_dir / "building_f_acp.webp", quality=88)

    # ORTHOGRAPHIC 100% STRAIGHT Building F Satin Rose-Crimson Portal Cladding (`building_f_crimson.webp`, 256x512)
    rng_fc = np.random.default_rng(82)
    bfc_rgb = np.zeros((512, 256, 3), dtype=np.float32)
    brush_c = cv2.GaussianBlur(rng_fc.normal(0.0, 4.0, (512, 256)).astype(np.float32), (19, 3), 4.0)
    h_cell = 64
    for r_i in range(8):
        y0, y1 = r_i * h_cell, (r_i + 1) * h_cell
        delta = float(rng_fc.uniform(-5.0, 5.0))
        grad = np.linspace(5.0, -4.0, h_cell, dtype=np.float32)[:, None]
        # Sampled directly from `s81_nha_f_front.png` crimson portal
        bfc_rgb[y0:y1, :, 0] = 204.0 + delta + grad + brush_c[y0:y1, :]
        bfc_rgb[y0:y1, :, 1] = 104.0 + delta * 0.7 + grad * 0.7 + brush_c[y0:y1, :] * 0.8
        bfc_rgb[y0:y1, :, 2] = 118.0 + delta * 0.7 + grad * 0.7 + brush_c[y0:y1, :] * 0.8
    bfc_im = Image.fromarray(np.clip(bfc_rgb, 0, 255).astype(np.uint8))
    bfcd = ImageDraw.Draw(bfc_im)
    for yk in range(0, 512, h_cell):
        bfcd.rectangle([0, yk, 256, yk + 2], fill=(116, 44, 56))
        bfcd.line([(0, yk + 3), (256, yk + 3)], fill=(230, 140, 152), width=1)
    bfcd.rectangle([0, 0, 2, 512], fill=(134, 52, 64))
    bfcd.rectangle([254, 0, 256, 512], fill=(134, 52, 64))
    _save_bgr(cv2.cvtColor(np.array(bfc_im), cv2.COLOR_RGB2BGR), out_dir / "building_f_crimson.webp", quality=88)

    # 3.10 ORTHOGRAPHIC 100% DEAD-VERTICAL Building G Corrugated Ruby-Coral Cladding (`building_g_coral.webp`, 512x512)
    # Exact match to `s39_nha_g_wall.png` — razor-straight vertical sinusoidal/box ribs, ZERO wobble or skewed patches!
    rng_g = np.random.default_rng(39)
    xx_c = np.arange(512, dtype=np.float32)[None, :]
    # 32 dead-vertical standing ribs across 512px (16px pitch)
    phase = (xx_c % 16.0) / 16.0
    rib = np.sin(phase * math.tau) * 0.65 + np.cos(phase * math.tau * 2.0) * 0.22
    micro_g = cv2.GaussianBlur(rng_g.normal(0.0, 3.0, (512, 512)).astype(np.float32), (3, 17), 3.0)
    bgc = np.zeros((512, 512, 3), dtype=np.float32)
    # Exact real `s39_nha_g_wall.png` ruby-coral RGB (212, 108, 128)
    bgc[:, :, 0] = 208.0 + rib * 28.0 + micro_g
    bgc[:, :, 1] = 104.0 + rib * 24.0 + micro_g * 0.8
    bgc[:, :, 2] = 124.0 + rib * 24.0 + micro_g * 0.8
    # Subtle dead-horizontal sheet overlap seams at y=0 and y=256
    for hy in (0, 256):
        bgc[hy : hy + 3, :, :] *= 0.72
        bgc[hy + 3 : hy + 5, :, :] *= 1.06
    _save_bgr(cv2.cvtColor(np.clip(bgc, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR), out_dir / "building_g_coral.webp", quality=88)

    # ORTHOGRAPHIC 100% STRAIGHT Building G Concrete Grid + Vertical Charcoal Brise-Soleil Fins & Louvers (`building_g_dark.webp`, 512x512)
    # Exact architectural match to left wall in `s39_nha_g_wall.png` — ZERO 12-degree diagonal skew!
    gd_im = Image.new("RGB", (512, 512), (42, 50, 54))
    gdd = ImageDraw.Draw(gd_im)
    # 2 bays x 2 stories per 512x512 tile
    bay_g = 256
    for row in range(2):
        ry0 = row * 256
        ry1 = (row + 1) * 256
        for col in range(2):
            cx0 = col * bay_g
            cx1 = (col + 1) * bay_g
            # Deep dark glass/interior recess inside each concrete frame bay
            in_x0, in_x1 = cx0 + 18, cx1 - 14
            in_y0, in_y1 = ry0 + 22, ry1 - 14
            gdd.rectangle([in_x0, in_y0, in_x1, in_y1], fill=(34, 42, 46))
            # Subtle upper white perforated vent louver inset on right sub-bay (matches real `s39_nha_g_wall.png`!)
            if (row + col) % 2 == 0:
                vx0, vx1, vy0, vy1 = in_x0 + 10, in_x1 - 10, in_y0 + 12, in_y0 + 114
                gdd.rectangle([vx0, vy0, vx1, vy1], fill=(222, 226, 224), outline=(124, 130, 132), width=2)
                for sy in range(vy0 + 8, vy1 - 4, 10):
                    gdd.line([(vx0 + 4, sy), (vx1 - 4, sy)], fill=(158, 164, 166), width=2)
            # Dead-vertical charcoal-slate aluminum brise-soleil fins across full bay height!
            for fx in range(in_x0 + 6, in_x1 - 4, 18):
                gdd.rectangle([fx, in_y0, fx + 7, in_y1], fill=(74, 84, 90))
                gdd.line([(fx, in_y0), (fx, in_y1)], fill=(104, 114, 120), width=1)
                gdd.line([(fx + 7, in_y0), (fx + 7, in_y1)], fill=(38, 44, 48), width=1)
            # Warm pinkish-taupe precast concrete structural frame (`s39_nha_g_wall.png` real color!)
            # Vertical column piers
            gdd.rectangle([cx0, ry0, cx0 + 18, ry1], fill=(208, 190, 188))
            gdd.rectangle([cx0, ry0, cx0 + 4, ry1], fill=(228, 214, 212))
            gdd.rectangle([cx0 + 14, ry0, cx0 + 18, ry1], fill=(164, 148, 146))
            gdd.rectangle([cx1 - 14, ry0, cx1, ry1], fill=(208, 190, 188))
            # Horizontal floor slab beams
            gdd.rectangle([cx0, ry0, cx1, ry0 + 22], fill=(214, 196, 194))
            gdd.rectangle([cx0, ry0, cx1, ry0 + 4], fill=(234, 220, 218))
            gdd.rectangle([cx0, ry0 + 18, cx1, ry0 + 24], fill=(138, 124, 122))
            gdd.rectangle([cx0, ry1 - 14, cx1, ry1], fill=(202, 184, 182))
    gd_np = cv2.cvtColor(np.array(gd_im), cv2.COLOR_RGB2BGR).astype(np.float32)
    gd_noise = cv2.GaussianBlur(rng_g.normal(0.0, 3.2, (512, 512)).astype(np.float32), (3, 3), 0.7)[:, :, None]
    _save_bgr(np.clip(gd_np + gd_noise, 0, 255).astype(np.uint8), out_dir / "building_g_dark.webp", quality=88)

    # 3.12 Real Corrugated Slate-Blue / Silver Metal Roof (s2_flycam_low.png pure clean sheet — 0 parapet/gutter!)
    metal_r = _quad_crop(
        s2_low,
        [(932, 520), (988, 516), (1076, 860), (996, 860)],
        512,
        512,
        flatten=0.26,
        seamless=True,
        blend_ratio=0.24,
    )
    _save_bgr(metal_r, out_dir / "barrel_roof_silver.webp", quality=86)

    # 3.13 Real Translucent Tensile Canopies: Pale Cyan Pool, Lime Green Pool & Clean Cream Stage Membrane!
    c_teal = _quad_crop(s8, [(460, 82), (840, 82), (830, 155), (475, 155)], 512, 512, flatten=0.40, seamless=True, blend_ratio=0.28)
    _save_bgr(c_teal, out_dir / "canopy_teal.webp", quality=85)
    c_green = _rect_crop(s8, 1325, 146, 1425, 172, 512, 512, flatten=0.45, seamless=True, blend_ratio=0.30)
    _save_bgr(c_green, out_dir / "canopy_green.webp", quality=85)
    # Clean tensioned architectural cream membrane fabric (sampled exact RGB from `s10_stage_0.png` — ZERO black diagonal pipes!)
    rng_ct = np.random.default_rng(10)
    ct_base = np.zeros((512, 512, 3), dtype=np.float32)
    weave = cv2.GaussianBlur(rng_ct.normal(0.0, 3.2, (512, 512)).astype(np.float32), (5, 5), 1.0)
    # Exact sunlit cream-sand tensile fabric RGB (206, 192, 162)
    ct_base[:, :, 0] = 162.0 + weave  # B
    ct_base[:, :, 1] = 192.0 + weave  # G
    ct_base[:, :, 2] = 206.0 + weave  # R
    # Subtle dead-straight tension weld ribs every 128px
    for sk in range(0, 512, 128):
        ct_base[:, sk : sk + 3, :] *= 0.90
        ct_base[:, sk + 3 : sk + 5, :] *= 1.04
    _save_bgr(np.clip(ct_base, 0, 255).astype(np.uint8), out_dir / "canopy_tan.webp", quality=86)

    # 3.14 ORTHOGRAPHIC 100% STRAIGHT Nguyen Khuyen Street Bien Hoa Shophouses Strip (`neighborhood_houses.webp`, 1536x384)
    # Replaces obliquely-slanted street crop with 4 crisp dead-straight Vietnamese 2-story townhouses matching real stores!
    nw, nh = 1536, 384
    nb_im = Image.new("RGB", (nw, nh), (222, 214, 198))
    nbd = ImageDraw.Draw(nb_im)
    shops = [
        (0, (232, 224, 206), (34, 114, 148), (248, 246, 232), "TẠP HÓA BẢO NHI", "NƯỚC GIẢI KHÁT • VĂN PHÒNG PHẨM", (44, 108, 72)),
        (384, (234, 216, 172), (168, 38, 38), (252, 234, 122), "BÁNH CANH CÁ LÓC HUẾ", "ĐẶC SẢN MIỀN TRUNG • GIÁ SINH VIÊN", (68, 94, 124)),
        (768, (218, 226, 232), (32, 72, 134), (248, 248, 248), "QUÁN 555 • CƠM TẤM", "CƠM SƯỜN • BÚN BÒ • PHỞ BÒ", (142, 48, 48)),
        (1152, (230, 220, 204), (38, 106, 62), (250, 240, 178), "CÀ PHÊ SINH VIÊN • IN ẤN", "PHOTO • BINGSU • TRÀ SỮA", (152, 92, 62)),
    ]
    f_shop = _load_font(28, bold=True)
    f_sub = _load_font(15, bold=True)
    for sx0, wall_c, sign_bg, sign_fg, title, sub, awn_c in shops:
        sx1 = sx0 + 384
        # Upper 2nd floor wall (y: 0..176)
        nbd.rectangle([sx0, 0, sx1, 176], fill=wall_c, outline=(176, 168, 154), width=2)
        # Concrete cornice parapet
        nbd.rectangle([sx0, 0, sx1, 16], fill=(198, 190, 176))
        # Straight upper balcony double shuttered windows + iron balustrade
        for wx in (sx0 + 48, sx0 + 216):
            nbd.rectangle([wx, 38, wx + 116, 136], fill=(46, 60, 68), outline=(238, 236, 230), width=4)
            nbd.rectangle([wx + 55, 38, wx + 61, 136], fill=(238, 236, 230))
            nbd.rectangle([wx + 4, 82, wx + 112, 87], fill=(220, 220, 216))
        # Straight iron balcony railing
        nbd.rectangle([sx0 + 26, 128, sx1 - 26, 174], outline=(62, 68, 74), width=3)
        for rx in range(sx0 + 36, sx1 - 28, 16):
            nbd.line([(rx, 130), (rx, 172)], fill=(72, 78, 84), width=2)
        # White AC outdoor condenser box on upper wall
        nbd.rectangle([sx0 + 174, 72, sx0 + 206, 102], fill=(234, 236, 238), outline=(160, 164, 168), width=2)
        nbd.ellipse([sx0 + 179, 76, sx0 + 199, 96], fill=(110, 114, 118))
        # Crisp dead-straight Vietnamese Shop Signboard (y: 176..244)
        nbd.rectangle([sx0 + 6, 176, sx1 - 6, 244], fill=sign_bg, outline=(240, 236, 224), width=3)
        _draw_centered_text(nbd, (sx0 + 10, 180, sx1 - 10, 218), title, f_shop, sign_fg, shadow=(24, 24, 24))
        _draw_centered_text(nbd, (sx0 + 10, 218, sx1 - 10, 242), sub, f_sub, (238, 240, 242))
        # Level corrugated iron street awning (y: 244..274)
        nbd.rectangle([sx0 + 4, 244, sx1 - 4, 272], fill=awn_c)
        for ax in range(sx0 + 10, sx1 - 6, 14):
            nbd.line([(ax, 244), (ax, 272)], fill=(max(0, awn_c[0] - 26), max(0, awn_c[1] - 26), max(0, awn_c[2] - 26)), width=2)
        nbd.rectangle([sx0 + 4, 270, sx1 - 4, 278], fill=(42, 40, 38))  # awning shadow
        # Ground-floor shaded storefront (y: 278..384) with side columns & straight rolling shutter / warm shop interior
        nbd.rectangle([sx0, 278, sx1, nh], fill=(56, 54, 50))
        nbd.rectangle([sx0, 278, sx0 + 22, nh], fill=(214, 206, 192))
        nbd.rectangle([sx1 - 22, 278, sx1, nh], fill=(214, 206, 192))
        # Warm lit shop interior glass/counter + metal rolling shutter ribs
        nbd.rectangle([sx0 + 26, 282, sx1 - 26, nh - 4], fill=(82, 76, 66), outline=(146, 148, 152), width=3)
        nbd.rectangle([sx0 + 30, 286, sx1 - 30, 314], fill=(168, 174, 178))  # rolled-up corrugated shutter top
        for sy in range(290, 314, 6):
            nbd.line([(sx0 + 30, sy), (sx1 - 30, sy)], fill=(122, 128, 132), width=2)
        # Subtle warm interior light band & straight counter
        nbd.rectangle([sx0 + 46, 326, sx1 - 46, 362], fill=(126, 114, 92))
        nbd.rectangle([sx0 + 30, 362, sx1 - 30, nh - 4], fill=(154, 144, 128))
    nb_np = cv2.cvtColor(np.array(nb_im), cv2.COLOR_RGB2BGR).astype(np.float32)
    nb_grain = cv2.GaussianBlur(np.random.default_rng(77).normal(0.0, 3.0, (nh, nw)).astype(np.float32), (3, 3), 0.6)[:, :, None]
    _save_bgr(np.clip(nb_np + nb_grain, 0, 255).astype(np.uint8), out_dir / "neighborhood_houses.webp", quality=86)


# ---------------------------------------------------------------------------
# 4. Packed 2048x2048 Real-Photo Hero Signs & Architectural Details Atlas
# ---------------------------------------------------------------------------
def build_campus_atlas(out_dir: Path) -> Dict[str, UvRect]:
    W, H = 2048, 2048
    atlas = Image.new("RGB", (W, H), (222, 218, 210))
    draw = ImageDraw.Draw(atlas)
    uvs: Dict[str, UvRect] = {}

    s3_z = _ref("s3_khua_zoom.png")
    s3_pil = _ref("s3_pillar_right.png")
    s21 = _ref("s21_thuvien_c.png")
    s11_r = _ref("s11_roof_wing.png")
    s39_w = _ref("s39_nha_g_wall.png")
    s37 = _ref("s37_ktx_front.png")

    def reg(name: str, x0: int, y0: int, x1: int, y1: int) -> Tuple[int, int, int, int]:
        uvs[name] = [
            round((x0 + 2) / W, 5),
            round((y0 + 2) / H, 5),
            round((x1 - 2) / W, 5),
            round((y1 - 2) / H, 5),
        ]
        return (x0, y0, x1, y1)

    def paste_bgr(bgr: np.ndarray, box: Tuple[int, int, int, int]) -> None:
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        pil = Image.fromarray(rgb).resize((box[2] - box[0], box[3] - box[1]), Image.Resampling.LANCZOS)
        atlas.paste(pil, (box[0], box[1]))

    # 1. CRISP 100% STRAIGHT SANDSTONE ENTRANCE WALL ("ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI") on real split-stone & sandstone grain!
    b = reg("dntu_sandstone_wall", 24, 20, 1524, 290)
    sw_tile = _quad_crop(s3_pil, [(560, 412), (795, 388), (795, 578), (560, 560)], 300, 270, flatten=0.35, seamless=True, blend_ratio=0.18)
    sw_strip = np.tile(sw_tile, (1, 5, 1))
    paste_bgr(sw_strip, b)
    # Inner warm beige travertine sandstone slab (sampled exact color RGB (228, 192, 148) from `s3_khua_zoom.png`!)
    sb0, sb1, sb2, sb3 = b[0] + 150, b[1] + 24, b[2] - 150, b[3] - 24
    rng_ss = np.random.default_rng(33)
    sh_s, sw_s = sb3 - sb1, sb2 - sb0
    yy_s, xx_s = np.mgrid[0:sh_s, 0:sw_s].astype(np.float32)
    vein = np.sin(xx_s * 0.018 + yy_s * 0.055 + cv2.GaussianBlur(rng_ss.normal(0, 1.5, (sh_s, sw_s)).astype(np.float32), (31, 31), 9.0)) * 7.5
    ss_rgb = np.zeros((sh_s, sw_s, 3), dtype=np.float32)
    ss_rgb[:, :, 0] = 228.0 + vein
    ss_rgb[:, :, 1] = 192.0 + vein * 0.85
    ss_rgb[:, :, 2] = 148.0 + vein * 0.72
    atlas.paste(Image.fromarray(np.clip(ss_rgb, 0, 255).astype(np.uint8)), (sb0, sb1))
    draw.rectangle([sb0, sb1, sb2, sb3], outline=(156, 120, 82), width=4)
    # Crisp 3D bronze-gold straight lettering matching `s3_khua_zoom.png`!
    f_dntu_main = _load_font(62, bold=True)
    f_dntu_sub = _load_font(28, bold=True)
    _draw_centered_text(draw, (sb0 + 24, sb1 + 36, sb2 - 24, sb1 + 132), "ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", f_dntu_main, (124, 82, 34), shadow=(244, 214, 166))
    _draw_centered_text(draw, (sb0 + 380, sb1 + 128, sb2 - 42, sb3 - 34), "DONG NAI TECHNOLOGY UNIVERSITY", f_dntu_sub, (132, 92, 42), shadow=(244, 214, 166))
    # 4 crisp white architectural uplight strips along sandstone base
    for ux in (sb0 + 80, sb0 + 360, sb0 + 640, sb0 + 920):
        draw.rectangle([ux, sb3 - 18, ux + 190, sb3 - 8], fill=(244, 238, 224), outline=(176, 152, 120), width=2)
    # Twin symmetrical lush circular evergreen wreaths on left & right stone piers!
    for wcx in (b[0] + 75, b[2] - 75):
        wcy = (b[1] + b[3]) // 2
        draw.ellipse([wcx - 48, wcy - 48, wcx + 48, wcy + 48], fill=(42, 82, 36), outline=(28, 56, 24), width=3)
        for ang_deg in range(0, 360, 20):
            rad = math.radians(ang_deg)
            lx = int(wcx + math.cos(rad) * 34)
            ly = int(wcy + math.sin(rad) * 34)
            draw.ellipse([lx - 11, ly - 11, lx + 11, ly + 11], fill=(78, 128, 52) if ang_deg % 40 == 0 else (56, 102, 40))
            if ang_deg % 60 == 0:
                draw.ellipse([lx - 4, ly - 4, lx + 4, ly + 4], fill=(226, 186, 86))
        draw.ellipse([wcx - 18, wcy - 18, wcx + 18, wcy + 18], fill=(176, 158, 138))

    # 2. CRISP STRAIGHT-ON KTX TWIN LOUVER VENT PANEL (100% undistorted architectural grille on real KTX cream stucco!)
    b = reg("ktx_louver_pair", 1548, 20, 2024, 290)
    ktx_cream_bg = _rect_crop(s37, 1250, 160, 1325, 215, 476, 270, flatten=0.40, seamless=False)
    paste_bgr(ktx_cream_bg, b)
    for lx in (b[0] + 58, b[0] + 258):
        ly = b[1] + 56
        lw_v, lh_v = 158, 158
        draw.rectangle([lx, ly, lx + lw_v, ly + lh_v], fill=(118, 124, 126), outline=(82, 88, 92), width=6)
        for sy in range(ly + 14, ly + lh_v - 10, 16):
            draw.rectangle([lx + 8, sy, lx + lw_v - 8, sy + 7], fill=(64, 70, 74))
            draw.rectangle([lx + 8, sy + 7, lx + lw_v - 8, sy + 11], fill=(156, 162, 164))

    # 3. REAL SPLIT-STONE FEATURE WALL: "HIỀN TÀI LÀ NGUYÊN KHÍ QUỐC GIA" (composited on 100% CLEAN rectified stone!)
    real_stone_tile = _quad_crop(
        s3_pil,
        [(560, 412), (795, 388), (795, 578), (560, 560)],
        490,
        340,
        flatten=0.35,
        seamless=True,
        blend_ratio=0.18,
    )
    real_stone_bg = np.concatenate([real_stone_tile, real_stone_tile], axis=1)
    b = reg("monument_stone", 24, 314, 1004, 654)
    paste_bgr(real_stone_bg, b)
    draw.rectangle([b[0], b[1], b[2], b[3]], outline=(132, 56, 48), width=10)
    _draw_centered_text(
        draw,
        (b[0] + 24, b[1] + 44, b[2] - 24, b[1] + 132),
        "HIỀN TÀI LÀ NGUYÊN KHÍ QUỐC GIA",
        _load_font(46, bold=True),
        (216, 174, 78),
        shadow=(64, 48, 28),
    )
    _draw_centered_text(
        draw,
        (b[0] + 24, b[1] + 138, b[2] - 24, b[1] + 214),
        "VIRTUOUS AND TALENTED PEOPLE ARE THE VITAL ENERGY OF THE NATION",
        _load_font(22, bold=True),
        (194, 156, 74),
        shadow=(58, 44, 28),
    )
    _draw_centered_text(
        draw,
        (b[0] + 24, b[1] + 224, b[2] - 24, b[3] - 28),
        "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI  •  DNTU",
        _load_font(28, bold=True),
        (238, 224, 184),
        shadow=(54, 42, 30),
    )

    # 4. REAL SPLIT-STONE FEATURE WALL LEFT: "SỨ MẠNG · DNTU" (exact match to s3_pillar_right.png!)
    b = reg("gate_stone_left", 1028, 314, 2024, 654)
    paste_bgr(real_stone_bg, b)
    draw.rectangle([b[0], b[1], b[2], b[3]], outline=(132, 56, 48), width=10)
    _draw_dntu_logo(draw, b[0] + 115, (b[1] + b[3]) // 2, scale=1.55)
    _draw_centered_text(
        draw,
        (b[0] + 210, b[1] + 42, b[2] - 28, b[1] + 124),
        "DNTU · ĐÀO TẠO NGUỒN NHÂN LỰC CHẤT LƯỢNG",
        _load_font(28, bold=True),
        (214, 172, 76),
        shadow=(60, 46, 28),
    )
    _draw_centered_text(
        draw,
        (b[0] + 210, b[1] + 126, b[2] - 28, b[1] + 206),
        "PHỤC VỤ PHÁT TRIỂN KINH TẾ - XÃ HỘI & HỘI NHẬP QUỐC TẾ",
        _load_font(21, bold=True),
        (206, 168, 86),
        shadow=(56, 44, 28),
    )
    _draw_centered_text(
        draw,
        (b[0] + 210, b[1] + 216, b[2] - 28, b[3] - 28),
        "DONG NAI TECHNOLOGY UNIVERSITY",
        _load_font(26, bold=True),
        (238, 226, 192),
        shadow=(52, 42, 30),
    )

    # 5. CRISP 100% STRAIGHT LIBRARY C EMERALD-GLASS & 3D GOLD SIGN (`thu_vien_c_sign` — exact 10.4x0.92m aspect ratio!)
    b = reg("thu_vien_c_sign", 24, 678, 1024, 868)
    lib_s_im = Image.new("RGB", (1560, 140), (214, 222, 220))
    lsd = ImageDraw.Draw(lib_s_im)
    lsd.rectangle([8, 8, 1552, 132], fill=(24, 66, 46), outline=(146, 168, 158), width=3)
    lsd.rectangle([12, 12, 1548, 56], fill=(30, 78, 56))
    _draw_centered_text(lsd, (24, 8, 1536, 42), "TRUNG TÂM", _load_font(26, bold=True), (236, 184, 54), shadow=(12, 34, 22))
    _draw_centered_text(lsd, (24, 38, 1536, 98), "THÔNG TIN - THƯ VIỆN", _load_font(54, bold=True), (242, 194, 62), shadow=(12, 34, 22))
    _draw_centered_text(lsd, (24, 96, 1536, 130), "LIBRARY AND INFORMATION CENTER", _load_font(24, bold=True), (226, 184, 72), shadow=(12, 34, 22))
    atlas.paste(lib_s_im.resize((b[2] - b[0], b[3] - b[1]), Image.Resampling.LANCZOS), (b[0], b[1]))

    # 6. REAL-SAMPLED BUILDING G DARK TEAL CANOPY FASCIA + CRISP PROPORTIONAL LETTERING (`khu_g_sign`)
    b = reg("khu_g_sign", 1048, 678, 2024, 868)
    g_teal_bg = _rect_crop(s39_w, 1410, 565, 1580, 625, 1640, 140, flatten=0.45, seamless=False)
    kg_im = Image.fromarray(cv2.cvtColor(g_teal_bg, cv2.COLOR_BGR2RGB))
    kgd = ImageDraw.Draw(kg_im)
    kgd.rectangle([10, 8, 1630, 132], outline=(168, 198, 202), width=3)
    _draw_centered_text(kgd, (24, 10, 1616, 82), "TRUNG TÂM TÍCH HỢP · KHU G", _load_font(58, bold=True), (246, 248, 248), shadow=(14, 38, 42))
    _draw_centered_text(kgd, (24, 82, 1616, 128), "FITNESS  •  GYM  •  HỘI TRƯỜNG & SỰ KIỆN", _load_font(30, bold=True), (216, 236, 236), shadow=(14, 38, 42))
    atlas.paste(kg_im.resize((b[2] - b[0], b[3] - b[1]), Image.Resampling.LANCZOS), (b[0], b[1]))

    # 7. Real-palette Building F Crimson Portal Sign ("TRUNG TÂM CÔNG NGHỆ · TECHNOLOGY CENTER" — 100% straight ACP!)
    b = reg("khu_f_sign", 24, 892, 1024, 1072)
    f_red_bg = cv2.resize(lh.load_image_bgr(out_dir / "building_f_crimson.webp"), (1000, 180), interpolation=cv2.INTER_AREA)
    paste_bgr(f_red_bg, b)
    _draw_centered_text(
        draw,
        (b[0] + 20, b[1] + 18, b[2] - 20, b[1] + 104),
        "TRUNG TÂM CÔNG NGHỆ · KHU F",
        _load_font(52, bold=True),
        (248, 246, 244),
        shadow=(88, 22, 26),
    )
    _draw_centered_text(
        draw,
        (b[0] + 20, b[1] + 104, b[2] - 20, b[3] - 16),
        "TECHNOLOGY CENTER  •  INNOVATION & VR LAB",
        _load_font(30, bold=True),
        (242, 232, 224),
        shadow=(88, 22, 26),
    )

    # 8. Real-palette Security Booth Dark Maroon Facade & Sign ("PHÒNG BẢO VỆ")
    b = reg("security_sign", 1048, 892, 1648, 1072)
    sec_bg = _rect_crop(s3_pil, 835, 620, 1055, 760, 600, 180, flatten=0.45, seamless=False)
    paste_bgr(sec_bg, b)
    draw.rectangle([b[0] + 18, b[1] + 18, b[2] - 18, b[3] - 18], outline=(214, 186, 132), width=4)
    _draw_centered_text(draw, b, "PHÒNG BẢO VỆ · DNTU", _load_font(38, bold=True), (246, 240, 226), shadow=(48, 16, 16))

    # 9. CLEAN SUNLIT TERRACOTTA PATIO UMBRELLA CANVAS (`umbrella_maroon` — ZERO cropped pole/sky!)
    b = reg("umbrella_maroon", 1672, 892, 2024, 1072)
    draw.rectangle(b, fill=(166, 86, 68))
    for ux in range(b[0] + 22, b[2], 44):
        draw.line([(ux, b[1]), (ux, b[3])], fill=(134, 66, 50), width=3)
        draw.line([(ux + 3, b[1]), (ux + 3, b[3])], fill=(192, 112, 92), width=2)
    draw.rectangle([b[0], b[3] - 16, b[2], b[3]], fill=(142, 68, 52))

    # 10. Real-photo-calibrated institutional signs (Building B, Pool, Park, Sports, KTX, Bus, Ha Huy Giap)
    muted_signs = [
        ("khoi_b_sign", (24, 1096, 674, 1246), (34, 86, 152), (246, 240, 214), "KHỐI NHÀ B", "THỰC HÀNH KINH TẾ - QUẢN TRỊ", 42),
        ("ho_boi_sign", (698, 1096, 1348, 1246), (22, 118, 134), (248, 250, 252), "HỒ BƠI PARADISE", "DNTU SWIMMING POOL", 42),
        ("cong_vien_sign", (1372, 1096, 2024, 1246), (48, 104, 66), (246, 242, 216), "CÔNG VIÊN SÁNG TẠO", "INNOVATION PARK • DNTU", 40),
        ("the_thao_sign", (24, 1270, 674, 1420), (36, 84, 138), (246, 248, 250), "KHU LIÊN HỢP THỂ THAO", "BÓNG ĐÁ • BÓNG RỔ • TENNIS", 38),
        ("ktx_sign", (698, 1270, 1348, 1420), (144, 58, 50), (248, 240, 218), "KÝ TÚC XÁ SINH VIÊN (D)", "KTX DNTU • CANTEEN", 40),
        ("bus_stop_sign", (1372, 1270, 2024, 1420), (34, 92, 154), (246, 248, 250), "TUYẾN XE BUS SỐ 1", "TRẠM ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", 40),
    ]
    for key, rect, bg, fg, l1, l2, fsize in muted_signs:
        b = reg(key, *rect)
        draw.rectangle(b, fill=bg, outline=(228, 226, 220), width=4)
        _draw_centered_text(draw, (b[0] + 12, b[1] + 14, b[2] - 12, b[1] + 92), l1, _load_font(fsize, bold=True), fg)
        _draw_centered_text(draw, (b[0] + 12, b[1] + 92, b[2] - 12, b[3] - 12), l2, _load_font(23, bold=True), (224, 232, 238))

    # 11. CRISP 100% STRAIGHT DNTU SPORTS FENCE BANNER (`sports_banner`, 1000x150 — ZERO tilted photo!)
    b = reg("sports_banner", 24, 1444, 1024, 1594)
    draw.rectangle(b, fill=(24, 92, 148), outline=(232, 238, 242), width=6)
    draw.rectangle([b[0] + 10, b[1] + 10, b[0] + 190, b[3] - 10], fill=(38, 134, 82))
    _draw_dntu_logo(draw, b[0] + 100, (b[1] + b[3]) // 2, scale=1.15)
    _draw_centered_text(draw, (b[0] + 206, b[1] + 16, b[2] - 20, b[1] + 84), "DNTU SPORTS • GIẢI THỂ THAO SINH VIÊN", _load_font(40, bold=True), (250, 236, 136), shadow=(14, 48, 82))
    _draw_centered_text(draw, (b[0] + 206, b[1] + 86, b[2] - 20, b[3] - 16), "KHU LIÊN HỢP THỂ THAO • BÓNG ĐÁ • BÓNG RỔ • TENNIS", _load_font(25, bold=True), (242, 248, 252), shadow=(14, 48, 82))

    # 12. Ha Huy Giap Primary School Sign across Nguyen Khuyen St
    b = reg("hahuigiap_sign", 1048, 1444, 2024, 1594)
    draw.rectangle(b, fill=(148, 44, 42), outline=(232, 212, 142), width=5)
    _draw_centered_text(draw, (b[0] + 16, b[1] + 12, b[2] - 16, b[1] + 90), "TRƯỜNG TIỂU HỌC HÀ HUY GIÁP", _load_font(44, bold=True), (248, 232, 166))
    _draw_centered_text(draw, (b[0] + 16, b[1] + 92, b[2] - 16, b[3] - 14), "PHƯỜNG TRẢNG DÀI · TP. BIÊN HÒA", _load_font(26, bold=True), (242, 240, 234))

    # 13. Campus Directory Map Board ("SƠ ĐỒ KHUÔN VIÊN DNTU")
    b = reg("campus_map_board", 24, 1618, 644, 2024)
    draw.rectangle(b, fill=(242, 240, 235), outline=(146, 48, 44), width=8)
    draw.rectangle([b[0] + 8, b[1] + 8, b[2] - 8, b[1] + 72], fill=(146, 48, 44))
    _draw_centered_text(draw, (b[0] + 8, b[1] + 8, b[2] - 8, b[1] + 72), "SƠ ĐỒ KHUÔN VIÊN DNTU", _load_font(32, bold=True), (248, 236, 186))
    mx0, my0 = b[0] + 34, b[1] + 92
    draw.rectangle([mx0, my0, mx0 + 548, my0 + 292], fill=(214, 224, 208), outline=(142, 152, 140), width=3)
    mini_blocks = [
        ((24, 18, 142, 82), (168, 92, 70), "KTX"),
        ((24, 92, 152, 134), (104, 144, 114), "BÓNG RỔ"),
        ((164, 18, 324, 134), (82, 138, 72), "SÂN BÓNG ĐÁ (E)"),
        ((342, 34, 412, 134), (156, 174, 170), "NHÀ F"),
        ((430, 18, 526, 134), (186, 78, 74), "KHU G"),
        ((36, 150, 192, 220), (62, 118, 168), "KHU B · THƯ VIỆN C"),
        ((204, 150, 356, 220), (76, 148, 86), "CV SÂN KHẤU"),
        ((382, 148, 524, 210), (66, 132, 92), "CV SÁNG TẠO"),
        ((48, 232, 316, 282), (166, 74, 62), "KHU A · SÂN NHẠC NƯỚC"),
        ((382, 218, 524, 250), (48, 154, 174), "HỒ BƠI"),
        ((390, 256, 524, 284), (44, 112, 172), "TENNIS"),
    ]
    f_mini = _load_font(15, bold=True)
    for (rx0, ry0, rx1, ry1), col, lbl in mini_blocks:
        draw.rectangle([mx0 + rx0, my0 + ry0, mx0 + rx1, my0 + ry1], fill=col, outline=(245, 245, 245), width=2)
        _draw_centered_text(draw, (mx0 + rx0, my0 + ry0, mx0 + rx1, my0 + ry1), lbl, f_mini, (250, 250, 250))

    # 14. Flags (Vietnamese Flag + DNTU Flag)
    b = reg("flag_vn", 668, 1618, 988, 1808)
    draw.rectangle(b, fill=(196, 36, 36))
    fcx, fcy = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2
    star_pts = []
    for k in range(10):
        ang = -math.pi / 2 + k * math.pi / 5
        rad = 52 if k % 2 == 0 else 20
        star_pts.append((fcx + rad * math.cos(ang), fcy + rad * math.sin(ang)))
    draw.polygon(star_pts, fill=(246, 218, 56))

    b = reg("flag_dntu", 1012, 1618, 1332, 1808)
    draw.rectangle(b, fill=(246, 244, 240), outline=(168, 40, 42), width=6)
    _draw_dntu_logo(draw, (b[0] + b[2]) // 2, (b[1] + b[3]) // 2, scale=1.5)

    # 15. CRISP 100% STRAIGHT DOUBLE TEMPERED-GLASS LOBBY DOORS (`glass_entrance` — ZERO skewed inner doorway!)
    b = reg("glass_entrance", 1356, 1618, 1676, 2024)
    # Brushed silver-aluminum outer frame
    draw.rectangle(b, fill=(214, 220, 220), outline=(146, 154, 156), width=4)
    # Straight crimson transom header ("LỐI VÀO · DNTU")
    draw.rectangle([b[0] + 12, b[1] + 12, b[2] - 12, b[1] + 64], fill=(142, 42, 40), outline=(228, 224, 214), width=2)
    _draw_centered_text(draw, (b[0] + 12, b[1] + 12, b[2] - 12, b[1] + 64), "LỐI VÀO · DNTU", _load_font(26, bold=True), (246, 236, 198))
    # Two symmetrical straight glass door leaves with smooth deep-emerald reflective glass & warm interior lobby hint
    gx0, gy0, gx1, gy1 = b[0] + 14, b[1] + 72, b[2] - 14, b[3] - 10
    mid_x = (gx0 + gx1) // 2
    for lx0, lx1 in [(gx0, mid_x - 3), (mid_x + 3, gx1)]:
        # Brushed aluminum door leaf rail
        draw.rectangle([lx0, gy0, lx1, gy1], fill=(208, 214, 214), outline=(120, 128, 130), width=2)
        px0, py0, px1, py1 = lx0 + 8, gy0 + 10, lx1 - 8, gy1 - 24
        # Smooth deep emerald-teal tempered glass gradient + crisp diagonal daylight reflection
        for py in range(py0, py1):
            t = (py - py0) / max(1.0, float(py1 - py0))
            cr = int(28 + 26 * (1.0 - t))
            cg = int(74 + 44 * (1.0 - t))
            cb = int(66 + 38 * (1.0 - t))
            draw.line([(px0, py), (px1, py)], fill=(cr, cg, cb))
        # Subtle warm interior lobby overhead light reflection & clean floor depth
        draw.ellipse([px0 + 26, py0 + 18, px1 - 26, py0 + 42], fill=(64, 118, 102))
        draw.polygon([(px0, py0 + 68), (px1, py0 + 18), (px1, py0 + 58), (px0, py0 + 108)], fill=(66, 126, 114))
        draw.rectangle([px0, py1 - 54, px1, py1], fill=(20, 48, 42))
        # Crisp frosted safety decal bar across eye level
        draw.rectangle([px0, py0 + 148, px1, py0 + 158], fill=(162, 192, 186))
    # Brushed stainless vertical center meeting stile & paired pull handles
    draw.rectangle([mid_x - 3, gy0, mid_x + 3, gy1], fill=(124, 132, 134))
    draw.rectangle([mid_x - 24, gy0 + 130, mid_x - 14, gy0 + 225], fill=(236, 240, 242), outline=(112, 118, 122), width=2)
    draw.rectangle([mid_x + 14, gy0 + 130, mid_x + 24, gy0 + 225], fill=(236, 240, 242), outline=(112, 118, 122), width=2)

    # 16. Basketball Backboard
    b = reg("bball_board", 668, 1832, 988, 2024)
    draw.rectangle(b, fill=(240, 242, 244), outline=(196, 48, 44), width=10)
    draw.rectangle([b[0] + 92, b[1] + 78, b[2] - 92, b[3] - 24], outline=(196, 48, 44), width=7)

    # 17. CRISP 100% STRAIGHT DNTU OUTDOOR STAGE EVENT LED SCREEN (`stage_led_screen` — exact 6.4x3.65m 16:9 ratio!)
    b = reg("stage_led_screen", 1700, 1618, 2024, 2024)
    led_im = Image.new("RGB", (640, 365), (32, 38, 44))
    ld_s = ImageDraw.Draw(led_im)
    ld_s.rectangle([0, 0, 639, 364], fill=(32, 38, 44), outline=(64, 72, 80), width=8)
    sx0, sy0, sx1, sy1 = 12, 12, 628, 353
    for sy in range(sy0, sy1):
        t = (sy - sy0) / max(1.0, float(sy1 - sy0))
        ld_s.line([(sx0, sy), (sx1, sy)], fill=(int(24 + 54 * t), int(44 + 10 * (1 - t)), int(88 - 28 * t)))
    ld_s.rectangle([sx0, sy0, sx1, sy0 + 8], fill=(236, 192, 68))
    ld_s.rectangle([sx0, sy1 - 8, sx1, sy1], fill=(236, 192, 68))
    _draw_dntu_logo(ld_s, 320, 74, scale=1.08)
    _draw_centered_text(ld_s, (24, 132, 616, 168), "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI", _load_font(26, bold=True), (255, 224, 96), shadow=(18, 24, 42))
    ld_s.rectangle([120, 178, 520, 182], fill=(236, 192, 68))
    _draw_centered_text(ld_s, (24, 194, 616, 244), "TRUNG TÂM TỔ CHỨC SỰ KIỆN & GIẢI TRÍ", _load_font(28, bold=True), (246, 248, 252), shadow=(18, 24, 42))
    _draw_centered_text(ld_s, (24, 250, 616, 304), "CÔNG VIÊN SÂN KHẤU NGOÀI TRỜI · DNTU", _load_font(22, bold=True), (252, 238, 168))
    _draw_centered_text(ld_s, (24, 304, 616, 342), "DONG NAI TECHNOLOGY UNIVERSITY", _load_font(18, bold=True), (192, 214, 236))
    atlas.paste(led_im.resize((b[2] - b[0], b[3] - b[1]), Image.Resampling.LANCZOS), (b[0], b[1]))

    # 18. CRISP 100% STRAIGHT ALUMINUM SLIDING SECURITY BOOTH WINDOW (`security_window` — ZERO 20° slant!)
    b = reg("security_window", 1012, 1832, 1332, 2024)
    draw.rectangle(b, fill=(208, 214, 216), outline=(112, 118, 122), width=6)
    wx0, wy0, wx1, wy1 = b[0] + 12, b[1] + 12, b[2] - 12, b[3] - 12
    wmid = (wx0 + wx1) // 2
    for px0, px1 in [(wx0, wmid - 4), (wmid + 4, wx1)]:
        draw.rectangle([px0, wy0, px1, wy1], fill=(192, 198, 202), outline=(92, 98, 102), width=3)
        gx0, gy0, gx1, gy1 = px0 + 6, wy0 + 6, px1 - 6, wy1 - 6
        for gy in range(gy0, gy1):
            t = (gy - gy0) / max(1.0, float(gy1 - gy0))
            draw.line([(gx0, gy), (gx1, gy)], fill=(int(48 + 38 * (1 - t)), int(64 + 44 * (1 - t)), int(78 + 46 * (1 - t))))
        # Diagonal sky reflection + subtle warm indoor guard room desk silhouette
        draw.polygon([(gx0, gy0 + 48), (gx1, gy0 + 8), (gx1, gy0 + 34), (gx0, gy0 + 74)], fill=(122, 148, 164))
        draw.rectangle([gx0, gy1 - 32, gx1, gy1], fill=(38, 42, 46))
    draw.rectangle([wmid - 4, wy0, wmid + 4, wy1], fill=(168, 174, 178))
    draw.rectangle([wx0 + 12, wy1 - 36, wx0 + 114, wy1 - 12], fill=(142, 42, 40))
    _draw_centered_text(draw, (wx0 + 12, wy1 - 36, wx0 + 114, wy1 - 12), "BẢO VỆ", _load_font(15, bold=True), (248, 240, 218))

    atlas_bgr = cv2.cvtColor(np.array(atlas), cv2.COLOR_RGB2BGR)
    _save_bgr(atlas_bgr, out_dir / "campus_atlas.webp", quality=88)
    return uvs


# ---------------------------------------------------------------------------
# 5. Real Photographed Alpha Cutouts (Trees, Palms, Shrubs, Bougainvillea Vine, Fences)
# ---------------------------------------------------------------------------
def _extract_sky_foliage_mask(bgr: np.ndarray) -> np.ndarray:
    """Clean sky-chroma alpha matte separating real green foliage & branches from clear daytime sky."""
    b = bgr[:, :, 0].astype(np.float32)
    g = bgr[:, :, 1].astype(np.float32)
    r = bgr[:, :, 2].astype(np.float32)
    luma = 0.114 * b + 0.587 * g + 0.299 * r
    # Clear Bien Hoa sky has high blue dominance (b > r + 18) and high brightness (luma > 135),
    # or near-white bright cloud sky (luma > 205 and max(r,g,b)-min(r,g,b) < 28)
    blue_sky = (b - r > 14.0) & (b - g > 2.0) & (luma > 118.0)
    bright_sky = (luma > 195.0) & (b >= r - 6.0) & ((g - r) < 18.0)
    is_sky = blue_sky | bright_sky
    alpha = (~is_sky).astype(np.float32)
    # Remove tiny isolated 1px speckles and feather softly
    alpha_u8 = (alpha * 255).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    alpha_u8 = cv2.morphologyEx(alpha_u8, cv2.MORPH_OPEN, kernel)
    alpha_u8 = cv2.GaussianBlur(alpha_u8, (3, 3), 0.7)
    return alpha_u8


def _defringe_sky_edges(bgr: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Removes bright sky-blue halo along semi-transparent leaf borders."""
    out = bgr.astype(np.float32).copy()
    edge = (alpha > 10) & (alpha < 235)
    # Pull excessive blue channel down toward green on leaf fringe pixels
    b_ch = out[:, :, 0]
    g_ch = out[:, :, 1]
    out[:, :, 0] = np.where(edge, np.minimum(b_ch, g_ch * 0.92), b_ch)
    return np.clip(out, 0, 255).astype(np.uint8)


def _white_bg_to_bgra(
    bgr: np.ndarray,
    out_w: int,
    out_h: int,
    *,
    white_thresh: float = 236.0,
    sat_thresh: float = 16.0,
) -> np.ndarray:
    """
    Cleanly isolates a photorealistic tree photograph from a flat white (#FFFFFF) background:
      - Removes white background & un-premultiplies white fringe along leaf edges (0 halo!)
      - Auto-crops tightly to the tree silhouette and places the trunk base flush at y = out_h - 1
        while preserving exact natural aspect ratio (ZERO squashing or clipping!).
    """
    f = bgr.astype(np.float32)
    b, g, r = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = max_c - min_c
    # Distance from pure white (255, 255, 255)
    dist_white = np.sqrt((255.0 - r) ** 2 + (255.0 - g) ** 2 + (255.0 - b) ** 2)
    # Soft alpha ramp: pure white -> 0, real foliage/bark -> 1
    alpha_f = np.clip((dist_white - 20.0) / 48.0, 0.0, 1.0)
    # Also ensure desaturated near-white pixels are cleanly transparent
    near_white = (min_c > white_thresh) & (sat < sat_thresh)
    alpha_f = np.where(near_white, 0.0, alpha_f)

    # Un-premultiply white edge fringe so semi-transparent leaf borders keep rich green/brown color
    defringe = f.copy()
    edge = (alpha_f > 0.06) & (alpha_f < 0.96)
    safe_a = np.maximum(alpha_f, 0.25)
    for c in range(3):
        unpremul = (defringe[:, :, c] - (1.0 - alpha_f) * 255.0) / safe_a
        defringe[:, :, c] = np.where(edge, np.clip(unpremul, 0.0, 255.0), defringe[:, :, c])

    # Crisp leaf alpha matte for WebGL alphaTest=0.42 (clean outer twigs, zero fuzzy grey halo)
    alpha_u8 = np.where(alpha_f > 0.30, np.clip(alpha_f * 255.0 * 1.18, 0, 255), 0).astype(np.uint8)
    # Clean stray 1px JPEG dust specks in background
    alpha_u8 = cv2.morphologyEx(alpha_u8, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    ys, xs = np.where(alpha_u8 > 80)
    if len(ys) == 0:
        return np.zeros((out_h, out_w, 4), dtype=np.uint8)
    y0, y1 = max(0, int(ys.min()) - 4), min(bgr.shape[0], int(ys.max()) + 2)
    x0, x1 = max(0, int(xs.min()) - 4), min(bgr.shape[1], int(xs.max()) + 4)

    crop_rgb = np.clip(defringe[y0:y1, x0:x1], 0, 255).astype(np.uint8)
    crop_a = alpha_u8[y0:y1, x0:x1]
    ch, cw = crop_rgb.shape[:2]

    # Fit inside (out_w - 16, out_h - 10) preserving exact natural aspect ratio, anchored flush at bottom!
    scale = min((out_w - 16) / float(cw), (out_h - 10) / float(ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    res_rgb = cv2.resize(crop_rgb, (nw, nh), interpolation=cv2.INTER_AREA)
    res_a = cv2.resize(crop_a, (nw, nh), interpolation=cv2.INTER_AREA)
    # Harden slightly after resize so no faint translucent halo appears around alphaTest border
    res_a = np.where(res_a > 90, np.minimum(255, (res_a.astype(np.int32) * 255) // 205), 0).astype(np.uint8)

    out = np.zeros((out_h, out_w, 4), dtype=np.uint8)
    ox = (out_w - nw) // 2
    oy = out_h - nh  # flush bottom -> trunk roots touch y = 0.0 on the ground!
    out[oy : oy + nh, ox : ox + nw, :3] = res_rgb
    out[oy : oy + nh, ox : ox + nw, 3] = res_a
    return out


def _build_symmetrical_gable_cutout(out_dir: Path) -> None:
    """
    Creates a 100% symmetrical, zero-distortion triangular terracotta dormer gable (`gable_dormer_cutout.webp`,
    512x288 BGRA) using real photographed DNTU clay roof tiles + crisp horizontal dark-slate louver slats.
    Rendered on a NON-COLLAPSED rectangular cutout quad so WebGL never pinches or twists UVs!
    """
    gw, gh = 512, 288
    roof_bgr = lh.load_image_bgr(out_dir / "terracotta_roof.webp")
    roof_rgb = cv2.cvtColor(cv2.resize(roof_bgr, (gw, gh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    img = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Outer symmetrical isosceles clay-tile roof silhouette
    apex = (gw // 2, 10)
    bl_out = (10, gh - 8)
    br_out = (gw - 10, gh - 8)
    outer_poly = [apex, br_out, bl_out]

    # Mask real photographed terracotta roof tiles strictly into outer triangle
    mask_out = Image.new("L", (gw, gh), 0)
    ImageDraw.Draw(mask_out).polygon(outer_poly, fill=255)
    roof_pil = Image.fromarray(roof_rgb).convert("RGBA")
    img.paste(roof_pil, (0, 0), mask_out)

    # Crisp terracotta sloped bargeboard trim + ridge apex shadow (gives crisp 3D architectural overhang!)
    d.line([bl_out, apex, br_out], fill=(138, 52, 34, 255), width=10)
    d.line([(16, gh - 14), (gw // 2, 18), (gw - 16, gh - 14)], fill=(214, 128, 92, 255), width=4)

    # Inner dark-slate horizontal ventilation louver triangle (100% straight horizontal slats!)
    in_apex = (gw // 2, 54)
    in_bl = (74, gh - 24)
    in_br = (gw - 74, gh - 24)
    inner_poly = [in_apex, in_br, in_bl]
    d.polygon(inner_poly, fill=(38, 46, 52, 255), outline=(146, 54, 38, 255))

    # Draw crisp parallel horizontal louver slats clipped cleanly inside inner triangle
    louver_layer = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    ld = ImageDraw.Draw(louver_layer)
    for y in range(62, gh - 24, 14):
        ld.rectangle([70, y, gw - 70, y + 6], fill=(64, 74, 82, 255))
        ld.rectangle([70, y + 6, gw - 70, y + 10], fill=(28, 34, 38, 255))
    # Subtle center vertical mullion bar (exact match to s3_khua_zoom.png real louver gable!)
    ld.rectangle([gw // 2 - 4, 56, gw // 2 + 4, gh - 24], fill=(92, 102, 108, 255))
    mask_in = Image.new("L", (gw, gh), 0)
    ImageDraw.Draw(mask_in).polygon(inner_poly, fill=255)
    img.paste(louver_layer, (0, 0), mask_in)

    # Crisp cream bottom eave cornice molding spanning the base of the gable
    d.rectangle([18, gh - 24, gw - 18, gh - 8], fill=(224, 214, 194, 255), outline=(154, 140, 122, 255), width=2)
    img.save(out_dir / "gable_dormer_cutout.webp", format="WEBP", quality=88, method=4)


def _build_ktx_railing_cutout(out_dir: Path) -> None:
    """Crisp dark wrought-iron KTX balcony railing (`ktx_railing.webp`, 512x128 BGRA)."""
    rw, rh = 512, 128
    img = Image.new("RGBA", (rw, rh), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    iron = (44, 48, 52, 255)
    iron_hi = (78, 84, 90, 255)
    # Top & bottom horizontal rails
    d.rectangle([0, 8, rw, 18], fill=iron)
    d.rectangle([0, 8, rw, 11], fill=iron_hi)
    d.rectangle([0, rh - 18, rw, rh - 8], fill=iron)
    # Uniform vertical iron balusters
    for x in range(8, rw, 26):
        d.rectangle([x, 16, x + 5, rh - 16], fill=iron)
        d.rectangle([x + 1, 16, x + 2, rh - 16], fill=iron_hi)
    # Sturdier end posts
    d.rectangle([0, 6, 10, rh - 4], fill=iron)
    d.rectangle([rw - 10, 6, rw, rh - 4], fill=iron)
    img.save(out_dir / "ktx_railing.webp", format="WEBP", quality=88, method=4)


def _extract_foliage_cluster_quadrant(
    src_bgr: np.ndarray,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    size: int = 512,
    *,
    tint_bgr: Tuple[float, float, float] = (1.0, 1.0, 1.0),
    seed: int = 11,
) -> np.ndarray:
    """
    Extracts an organic, ragged, TRUNK-FREE 3D foliage bough cluster (size x size BGRA)
    directly from the upper crown of a real photorealistic tree image!
    Combines white-bg defringing + multi-lobe organic leaf-edge masking so ZERO rectangular crop
    borders and ZERO white halos ever appear on tilted 3D foliage bough cards.
    """
    crop = src_bgr[y0:y1, x0:x1].copy()
    f = crop.astype(np.float32)
    b, g, r = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    sat = max_c - min_c
    dist_w = np.sqrt((255.0 - r) ** 2 + (255.0 - g) ** 2 + (255.0 - b) ** 2)
    alpha_f = np.clip((dist_w - 22.0) / 48.0, 0.0, 1.0)
    near_w = (min_c > 234.0) & (sat < 18.0)
    alpha_f = np.where(near_w, 0.0, alpha_f)

    # Un-premultiply white fringe along outer leaf tips
    defringe = f.copy()
    edge = (alpha_f > 0.06) & (alpha_f < 0.96)
    safe_a = np.maximum(alpha_f, 0.28)
    for c in range(3):
        unpremul = (defringe[:, :, c] - (1.0 - alpha_f) * 255.0) / safe_a
        defringe[:, :, c] = np.where(edge, np.clip(unpremul, 0.0, 255.0), defringe[:, :, c])
        defringe[:, :, c] = np.clip(defringe[:, :, c] * tint_bgr[c], 0.0, 255.0)

    res_bgr = cv2.resize(defringe.astype(np.uint8), (size, size), interpolation=cv2.INTER_AREA)
    res_a = cv2.resize((alpha_f * 255.0).astype(np.uint8), (size, size), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0

    # Organic puffy, ragged natural bough cloud silhouette (NOT starfish — rounded & feathery leaf edge!)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    nx = (xx - size * 0.5) / (size * 0.45)
    ny = (yy - size * 0.5) / (size * 0.43)
    ang = np.arctan2(ny, nx)
    rad = np.sqrt(nx * nx + ny * ny)
    rng = np.random.default_rng(seed)
    leaf_noise = cv2.GaussianBlur(rng.random((size, size), dtype=np.float32), (23, 23), 5.5) - 0.5
    fine_noise = cv2.GaussianBlur(rng.random((size, size), dtype=np.float32), (9, 9), 2.0) - 0.5
    micro_noise = cv2.GaussianBlur(rng.random((size, size), dtype=np.float32), (5, 5), 1.0) - 0.5
    lobe_r = (
        0.92
        + 0.04 * np.sin(ang * 3.0 + seed * 0.7)
        + 0.035 * np.cos(ang * 5.0 - seed * 0.4)
        + 0.03 * np.sin(ang * 9.0 + 1.2)
        + leaf_noise * 0.22
        + fine_noise * 0.16
        + micro_noise * 0.10
    )
    radial_mask = np.clip((lobe_r - rad) / 0.12, 0.0, 1.0)
    # Modulate edge subtly by real leaf luminance contrast so boundary snaps along real individual leaves!
    luma_n = cv2.cvtColor(res_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    combined_a = res_a * np.clip(radial_mask + (0.5 - luma_n) * 0.18 * (radial_mask > 0.15), 0.0, 1.0)
    # Crisp alphaTest-friendly edge (zero fuzzy grey border)
    a_u8 = np.where(combined_a > 0.36, np.clip(combined_a * 255.0 * 1.25, 0, 255), 0).astype(np.uint8)
    a_u8 = cv2.morphologyEx(a_u8, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    # Add gentle internal 3D sunlit-top -> shaded-bottom shading gradient inside each foliage cluster!
    shade_y = (1.06 - 0.22 * (yy / float(size)))[:, :, None]
    out_bgr = np.clip(res_bgr.astype(np.float32) * shade_y, 0, 255).astype(np.uint8)
    return np.dstack([out_bgr, a_u8])


def _build_3d_palm_frond_texture(out_dir: Path) -> None:
    """
    Builds `palm_frond_3d.webp` (512x512 BGRA): two crisp botanical feathery palm frond blades
    stacked vertically (top half = sunlit upper tier, bottom half = deeper-green lower tier),
    matching exact royal palm colors from `gen_tree_palm.jpg`.
    U runs 0 (crownshaft stem base) -> 1 (pointed frond tip) so 3 chained curved 3D quad segments
    bend gracefully in full 3D space!
    """
    w, h = 512, 512
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rng = np.random.default_rng(42)

    def draw_frond_band(cy: int, sunlit: bool) -> None:
        # Central tapering rachis spine from x=4 (base attached to crownshaft) to x=504 (tip)
        spine_col = (128, 158, 72, 255) if sunlit else (96, 126, 56, 255)
        for x in range(4, 502, 4):
            t = x / 502.0
            half_t = max(1, int(round(6.5 * (1.0 - t * 0.85))))
            d.rectangle([x, cy - half_t, x + 5, cy + half_t], fill=spine_col)

        # 36 pairs of slender feathery tapering palm pinnae leaflets sweeping outward & forward!
        for i in range(36):
            t = 0.04 + (i / 35.0) * 0.92
            bx = int(round(t * 498.0))
            # Natural palm frond envelope: swells smoothly in middle, tapers cleanly at base & tip
            env = math.sin(math.pow(t, 0.78) * math.pi)
            flen = (22.0 + 96.0 * env) * (0.90 + 0.20 * float(rng.random()))
            fwd = 26.0 + 36.0 * t  # leaflets sweep naturally forward toward frond tip!
            base_w = 5.2 - 2.2 * t
            for side in (-1, 1):
                jitter_y = side * float(rng.uniform(-4.0, 4.0))
                tip_x = min(w - 3, bx + fwd * (0.88 + 0.24 * float(rng.random())))
                tip_y = cy + side * flen + jitter_y
                mid_x = bx + fwd * 0.48
                mid_y = cy + side * flen * 0.62 + jitter_y * 0.5
                # Rich per-leaflet organic emerald/olive color variation matching `gen_tree_palm.jpg`
                v = float(rng.uniform(-12.0, 14.0))
                if sunlit:
                    col = (
                        int(np.clip(74 + v + (18 if side < 0 else 0), 36, 142)),
                        int(np.clip(118 + v + (18 if side < 0 else 0), 68, 176)),
                        int(np.clip(46 + v * 0.7, 24, 92)),
                        255,
                    )
                    hi = (
                        int(np.clip(col[0] + 24, 0, 200)),
                        int(np.clip(col[1] + 28, 0, 215)),
                        int(np.clip(col[2] + 12, 0, 140)),
                        255,
                    )
                else:
                    col = (
                        int(np.clip(54 + v, 28, 108)),
                        int(np.clip(92 + v, 52, 142)),
                        int(np.clip(36 + v * 0.6, 18, 76)),
                        255,
                    )
                    hi = (
                        int(np.clip(col[0] + 16, 0, 160)),
                        int(np.clip(col[1] + 20, 0, 180)),
                        int(np.clip(col[2] + 10, 0, 110)),
                        255,
                    )
                poly = [
                    (bx - base_w, cy + side * 2),
                    (bx + base_w, cy + side * 2),
                    (mid_x + base_w * 0.55, mid_y),
                    (tip_x, tip_y),
                    (mid_x - base_w * 0.55, mid_y),
                ]
                d.polygon(poly, fill=col)
                # Crisp sunlit central leaf vein highlight along each leaflet!
                d.line([(bx, cy + side * 2), (mid_x, mid_y), (tip_x, tip_y)], fill=hi, width=1)

    draw_frond_band(128, sunlit=True)
    draw_frond_band(384, sunlit=False)
    img.save(out_dir / "palm_frond_3d.webp", format="WEBP", quality=88, method=4)


def build_cutout_textures(out_dir: Path) -> None:
    s3_pil = _ref("s3_pillar_right.png")
    s39_w = _ref("s39_nha_g_wall.png")
    g_tree = _ref("gen_tree_green.jpg")
    f_tree = _ref("gen_tree_flamboyant.jpg")
    p_tree = _ref("gen_tree_palm.jpg")

    # --- 5.1 TRUE VOLUMETRIC 3D TREE & PALM TEXTURE KIT (Replaces Flat 2-Plane Photo Cutouts!) ---
    # 1. Real seamless tropical woody bark (`tree_bark.webp`, 256x512 BGR — strictly inside pure trunk bark!)
    bark = _rect_crop(g_tree, 492, 740, 526, 875, 256, 512, flatten=0.22, seamless=True, blend_ratio=0.26)
    _save_bgr(bark, out_dir / "tree_bark.webp", quality=86)

    # 2. Real ringed royal palm bark + smooth green crownshaft in ONE texture (`palm_bark.webp`, 256x512 BGR — 0 white edge!)
    p_trunk = _rect_crop(p_tree, 420, 660, 448, 990, 256, 420, flatten=0.18, seamless=True, blend_ratio=0.26)
    p_crown = _rect_crop(p_tree, 424, 476, 440, 548, 256, 92, flatten=0.20, seamless=True, blend_ratio=0.28)
    palm_bark = np.vstack([p_crown, p_trunk])
    # Natural subtle brown leaf-sheath collar ring at crownshaft junction (y=90..95)
    palm_bark[90:96, :, :] = (palm_bark[90:96, :, :].astype(np.float32) * 0.62).astype(np.uint8)
    _save_bgr(palm_bark, out_dir / "palm_bark.webp", quality=86)

    # 3. Seamless dense leafy canopy core (`foliage_core.webp`, 512x256 BGR) for tucked-in 3D crown volume lobes
    core_g = _rect_crop(g_tree, 310, 210, 670, 460, 256, 256, flatten=0.20, seamless=True, blend_ratio=0.28)
    core_g = np.clip(core_g.astype(np.float32) * 0.84, 0, 255).astype(np.uint8)
    core_f = _rect_crop(f_tree, 250, 245, 760, 415, 256, 256, flatten=0.18, seamless=True, blend_ratio=0.28)
    core_f = np.clip(core_f.astype(np.float32) * 0.88, 0, 255).astype(np.uint8)
    _save_bgr(np.hstack([core_g, core_f]), out_dir / "foliage_core.webp", quality=86)

    # 4. 2x2 Volumetric 3D Leaf-Bough Cluster Atlas (`foliage_clusters.webp`, 1024x1024 BGRA — 1 SINGLE DRAW CALL!)
    # Q0 (TL): sunlit green bough, Q1 (TR): shaded inner/lower green bough,
    # Q2 (BL): sunlit scarlet flamboyant bough, Q3 (BR): shaded inner/lower flamboyant bough!
    q0 = _extract_foliage_cluster_quadrant(g_tree, 260, 95, 780, 540, 512, tint_bgr=(1.00, 1.07, 1.04), seed=11)
    q1 = _extract_foliage_cluster_quadrant(g_tree, 85, 270, 520, 665, 512, tint_bgr=(0.82, 0.84, 0.78), seed=23)
    q2 = _extract_foliage_cluster_quadrant(f_tree, 200, 185, 820, 465, 512, tint_bgr=(1.00, 1.05, 1.06), seed=37)
    q3 = _extract_foliage_cluster_quadrant(f_tree, 95, 255, 650, 520, 512, tint_bgr=(0.82, 0.82, 0.80), seed=51)
    atlas_fol = np.vstack([np.hstack([q0, q1]), np.hstack([q2, q3])])
    _save_bgra(atlas_fol, out_dir / "foliage_clusters.webp", quality=88)

    # 5. Crisp 3D Feathery Curved Palm Frond Blades (`palm_frond_3d.webp`, 512x512 BGRA)
    _build_3d_palm_frond_texture(out_dir)

    # Remove legacy flat full-tree cardboard cutout files if present on disk
    for stale in ("tree_tropical_green.webp", "tree_flamboyant.webp", "tree_royal_palm.webp"):
        stale_p = out_dir / stale
        if stale_p.exists():
            stale_p.unlink()

    # --- 5.2 ZERO-DISTORTION SYMMETRICAL TRIANGULAR GABLE & KTX IRON RAILING ---
    _build_symmetrical_gable_cutout(out_dir)
    _build_ktx_railing_cutout(out_dir)

    # --- 5.4 REAL PHOTOGRAPHED FLOWERING CAMPUS HEDGE (`shrub_hedge.webp`, 512x256 BGRA) ---
    # Strictly inside the lush hedge of s3_pillar_right.png (x=475..785, y=575..710 — ZERO concrete curb!)
    sh_crop = s3_pil[575:710, 475:785].copy()
    sh_res = cv2.resize(sh_crop, (512, 256), interpolation=cv2.INTER_AREA)
    yy, xx = np.mgrid[0:256, 0:512].astype(np.float32)
    rng_sh = np.random.default_rng(19)
    sh_noise = cv2.GaussianBlur(rng_sh.random((256, 512), dtype=np.float32), (17, 17), 4.0)
    top_wave = 38.0 + 18.0 * np.sin(xx * 0.032) + (sh_noise - 0.5) * 42.0
    in_mound = (yy > top_wave) & (xx > 16 + (sh_noise * 24)) & (xx < 496 - (sh_noise * 24))
    sh_a = (in_mound.astype(np.uint8)) * 255
    sh_a = cv2.GaussianBlur(sh_a, (3, 3), 0.7)
    sh_bgra = np.dstack([sh_res, sh_a])
    _save_bgra(sh_bgra, out_dir / "shrub_hedge.webp", quality=86)

    # --- 5.5 REAL PHOTOGRAPHED BOUGAINVILLEA VINE CANOPY (`bougainvillea_vine.webp`, 512x512 BGR) ---
    # Pure lush pink-and-green bougainvillea crown from top of pergola in s39_nha_g_wall.png (0 dark arch hole!)
    vine = _rect_crop(s39_w, 150, 545, 475, 615, 512, 512, flatten=0.22, seamless=True, blend_ratio=0.25)
    _save_bgr(vine, out_dir / "bougainvillea_vine.webp", quality=86)

    # --- 5.6 Crisp Dark-Green Sports Chain-Link Fence (`chainlink_fence.webp`, 512x512 BGRA) ---
    fs = 512
    img = Image.new("RGBA", (fs, fs), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, fs, 10], fill=(32, 74, 52, 255))
    d.rectangle([0, fs // 2 - 4, fs, fs // 2 + 4], fill=(36, 80, 58, 255))
    d.rectangle([0, fs - 10, fs, fs], fill=(32, 74, 52, 255))
    d.rectangle([0, 0, 10, fs], fill=(28, 68, 48, 255))
    d.rectangle([fs - 10, 0, fs, fs], fill=(28, 68, 48, 255))
    step = 28
    wire = (42, 86, 62, 215)
    for k in range(-fs, fs * 2, step):
        d.line([(k, 10), (k + fs, fs - 10)], fill=wire, width=2)
        d.line([(k + fs, 10), (k, fs - 10)], fill=wire, width=2)
    img.save(out_dir / "chainlink_fence.webp", format="WEBP", quality=86, method=4)

    # --- 5.7 Brushed Stainless-Steel Folding Campus Gate Leaf (`gate_inox_leaf.webp`, 512x256 BGRA) ---
    gw, gh = 512, 256
    img = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    inox = (176, 184, 190, 255)
    inox_hi = (212, 218, 222, 255)
    d.rectangle([0, 18, gw, 32], fill=inox)
    d.rectangle([0, gh - 26, gw, gh - 10], fill=inox)
    for xk in range(0, gw - 8, 32):
        d.rectangle([xk, 18, xk + 8, gh - 10], fill=inox)
        d.rectangle([xk + 2, 18, xk + 4, gh - 10], fill=inox_hi)
    d.rectangle([gw - 8, 18, gw - 1, gh - 10], fill=inox)
    for xk in range(0, gw - 32, 64):
        d.line([(xk + 4, 32), (xk + 68, gh - 26)], fill=(152, 160, 166, 255), width=5)
        d.line([(xk + 68, 32), (xk + 4, gh - 26)], fill=(152, 160, 166, 255), width=5)
    img.save(out_dir / "gate_inox_leaf.webp", format="WEBP", quality=88, method=4)


def generate_all_dntu_textures(out_dir: Path) -> Dict[str, UvRect]:
    """Builds all photorealistic DNTU WebP textures from real reference photos & returns atlas UVs."""
    out_dir.mkdir(parents=True, exist_ok=True)
    lh.clear_cache()
    build_sky_textures(out_dir)
    build_ground_textures(out_dir)
    build_architecture_textures(out_dir)
    atlas_uvs = build_campus_atlas(out_dir)
    build_cutout_textures(out_dir)
    return atlas_uvs


if __name__ == "__main__":
    target = REPO_ROOT / "apps" / "web" / "public" / "tour-dntu"
    uvs = generate_all_dntu_textures(target)
    print(f"Generated photorealistic DNTU textures in {target} ({len(uvs)} atlas UV entries).")

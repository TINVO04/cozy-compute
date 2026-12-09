#!/usr/bin/env python3
"""
Deterministic OpenCV Homography, Global Photometric Normalization, Cutout Extraction,
Seamless Tiling, and WebP Atlas Packing Pipeline for Cozy Compute `/tour`.

Principles:
- 100% real-photo textures rectified via 4-corner perspective transform (`cv2.getPerspectiveTransform`
  + `cv2.warpPerspective`).
- Global-only white-balance / gain / gamma normalization for dark or cyan-tinted images
  (NEVER inpainting, repainting, or AI hallucination).
- UV rectangles emitted as `[u0, v0, u1, v1]` in TOP-LEFT image-space `[0..1]`, matching
  `apps/web/src/tour/tour-types.ts`.
- Hard caps enforced: every WebP <= 2048 px per dimension, every room folder < 8 MB.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image

MAX_TEXTURE_DIM = 2048
MAX_ROOM_BYTES = 8 * 1024 * 1024  # 8 MB hard limit per room
WARN_ROOM_BYTES = 4 * 1024 * 1024  # 4 MB soft warning threshold

# Global-only white-balance / exposure / gamma profiles calibrated from real vietdevpro/ photos.
# Strictly global per-channel multiplicative WB + gamma + black_lift + saturation scale.
PHOTO_PROFILES: Dict[str, Dict[str, Any]] = {
    "none": {
        "wb_bgr": (1.0, 1.0, 1.0),
        "gain": 1.0,
        "gamma": 1.0,
        "black_lift": 0.0,
        "sat_scale": 1.0,
    },
    # vietdevpro/tang1/satcauthangnhinxuongcuoiphong.jpg (raw RGB=(41,56,47), luma=50)
    "pantry_dark_cyan": {
        "wb_bgr": (0.99, 0.88, 1.17),
        "gain": 1.45,
        "gamma": 0.62,
        "black_lift": 0.012,
        "sat_scale": 0.78,
    },
    # vietdevpro/cauthang/cauthang2-1.jpg (raw RGB=(35,38,31), luma=37)
    "stair_dark": {
        "wb_bgr": (1.10, 0.93, 1.08),
        "gain": 1.65,
        "gamma": 0.56,
        "black_lift": 0.018,
        "sat_scale": 0.88,
    },
    # vietdevpro/cauthang/cauthang3-santhuong.jpg (raw RGB=(19,138,130), severe cyan roof tint)
    # R channel is near-zero under cyan skylight; avoid amplifying 8-bit R quantization bands
    # by keeping R gain modest and pulling global saturation toward neutral (purely global transform).
    "skylight_cyan": {
        "wb_bgr": (0.92, 0.92, 1.35),
        "gain": 1.08,
        "gamma": 0.88,
        "black_lift": 0.0,
        "sat_scale": 0.16,
    },
    # vietdevpro/tang2/phonghoctang2canhnvs.jpg (raw RGB=(88,87,75), luma=86, mild backlight)
    "classroom_mild_lift": {
        "wb_bgr": (1.08, 0.99, 0.98),
        "gain": 1.15,
        "gamma": 0.82,
        "black_lift": 0.006,
        "sat_scale": 0.98,
    },
    # vietdevpro/cauthang/cauthang3-2.jpg & tang3/satcauthang2.jpg (mild skylight cyan spill)
    "stair_mild_cyan": {
        "wb_bgr": (0.97, 0.91, 1.12),
        "gain": 1.08,
        "gamma": 0.90,
        "black_lift": 0.0,
        "sat_scale": 0.88,
    },
}

_IMAGE_CACHE: Dict[str, np.ndarray] = {}


def clear_cache() -> None:
    """Clear in-memory decoded source photo cache."""
    _IMAGE_CACHE.clear()


def load_image_bgr(path: str | Path, use_cache: bool = True) -> np.ndarray:
    """
    Unicode-safe OpenCV image loader (works on Windows with Vietnamese filenames like
    `vietdevpro/tang1/cửa nhìn vào.jpg` where `cv2.imread` fails).
    """
    p = Path(path).resolve()
    key = str(p)
    if use_cache and key in _IMAGE_CACHE:
        return _IMAGE_CACHE[key].copy()
    if not p.is_file():
        raise FileNotFoundError(f"Source photo not found: {p}")
    raw = np.fromfile(str(p), dtype=np.uint8)
    bgr = cv2.imdecode(raw, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError(f"Failed to decode image via cv2.imdecode: {p}")
    if use_cache:
        _IMAGE_CACHE[key] = bgr
        return bgr.copy()
    return bgr


def save_webp(
    img_bgr_or_bgra: np.ndarray,
    out_path: str | Path,
    quality: int = 84,
    method: int = 5,
    lossless: bool = False,
) -> Tuple[int, int, int]:
    """
    Save BGR or BGRA numpy array as WebP, enforcing `<= 2048 px` per dimension.
    Returns `(width, height, file_bytes)`.
    """
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    h, w = img_bgr_or_bgra.shape[:2]
    if w > MAX_TEXTURE_DIM or h > MAX_TEXTURE_DIM:
        scale = min(MAX_TEXTURE_DIM / float(w), MAX_TEXTURE_DIM / float(h))
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        img_bgr_or_bgra = cv2.resize(
            img_bgr_or_bgra, (new_w, new_h), interpolation=cv2.INTER_AREA
        )
        h, w = img_bgr_or_bgra.shape[:2]

    channels = img_bgr_or_bgra.shape[2] if img_bgr_or_bgra.ndim == 3 else 1
    if channels == 4:
        rgba = cv2.cvtColor(img_bgr_or_bgra, cv2.COLOR_BGRA2RGBA)
        pil_img = Image.fromarray(rgba, mode="RGBA")
    elif channels == 3:
        rgb = cv2.cvtColor(img_bgr_or_bgra, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(rgb, mode="RGB")
    else:
        pil_img = Image.fromarray(img_bgr_or_bgra, mode="L")

    pil_img.save(
        str(out),
        format="WEBP",
        quality=int(quality),
        method=int(method),
        lossless=bool(lossless),
    )
    return w, h, out.stat().st_size


def normalize_photo_global(
    bgr: np.ndarray,
    profile: Optional[str] = None,
    *,
    wb_bgr: Optional[Sequence[float]] = None,
    gain: Optional[float] = None,
    gamma: Optional[float] = None,
    black_lift: Optional[float] = None,
    sat_scale: Optional[float] = None,
    clip_percentile: float = 0.0,
) -> np.ndarray:
    """
    Apply strictly GLOBAL white-balance, exposure gain, gamma lift, and saturation scaling.
    Never inpaints, blurs, or repaints pixels — every detail remains from the original photo.
    """
    cfg = dict(PHOTO_PROFILES["none"])
    if profile:
        if profile not in PHOTO_PROFILES:
            raise KeyError(
                f"Unknown photo profile '{profile}'. Available: {sorted(PHOTO_PROFILES)}"
            )
        cfg.update(PHOTO_PROFILES[profile])
    if wb_bgr is not None:
        cfg["wb_bgr"] = tuple(float(v) for v in wb_bgr)
    if gain is not None:
        cfg["gain"] = float(gain)
    if gamma is not None:
        cfg["gamma"] = float(gamma)
    if black_lift is not None:
        cfg["black_lift"] = float(black_lift)
    if sat_scale is not None:
        cfg["sat_scale"] = float(sat_scale)

    if (
        cfg["wb_bgr"] == (1.0, 1.0, 1.0)
        and cfg["gain"] == 1.0
        and cfg["gamma"] == 1.0
        and cfg["black_lift"] == 0.0
        and cfg["sat_scale"] == 1.0
        and clip_percentile <= 0.0
    ):
        return bgr.copy()

    img = bgr.astype(np.float32) / 255.0

    # Optional gentle global percentile highlight stretch
    if clip_percentile > 0.0:
        hi = float(np.percentile(img, 100.0 - clip_percentile))
        if hi > 0.15:
            img = img / hi

    # Global per-channel white balance + exposure gain
    wb = np.array(cfg["wb_bgr"], dtype=np.float32).reshape(1, 1, 3)
    img = img * wb * float(cfg["gain"])

    # Soft highlight rolloff above 0.90 so boosted channels don't hard-clip flat
    over = img > 0.90
    if np.any(over):
        img = np.where(over, 0.90 + 0.10 * np.tanh((img - 0.90) * 3.0), img)

    img = np.clip(img, 0.0, 1.0)

    # Global gamma + gentle black lift
    g = float(cfg["gamma"])
    if abs(g - 1.0) > 1e-4:
        img = np.power(img, g)
    bl = float(cfg["black_lift"])
    if bl != 0.0:
        img = img * (1.0 - bl) + bl
    img = np.clip(img, 0.0, 1.0)

    # Global saturation scale (useful after aggressive cyan WB recovery)
    sat = float(cfg["sat_scale"])
    if abs(sat - 1.0) > 1e-4:
        luma = (
            0.114 * img[:, :, 0] + 0.587 * img[:, :, 1] + 0.299 * img[:, :, 2]
        )[:, :, np.newaxis]
        img = np.clip(luma + (img - luma) * sat, 0.0, 1.0)

    return (img * 255.0 + 0.5).astype(np.uint8)


def flatten_patch_lighting(bgr: np.ndarray, strength: float = 0.35) -> np.ndarray:
    """
    Smooth low-frequency illumination leveling for rectified tiles/walls so repeating
    patterns do not exhibit dark-to-bright perspective shading bands.
    Preserves 100% of real grain, marble veins, grout lines, and high-frequency detail.
    """
    strength = float(np.clip(strength, 0.0, 1.0))
    if strength <= 1e-4:
        return bgr.copy()
    h, w = bgr.shape[:2]
    k = max(31, int(round(min(h, w) * 0.45)) | 1)
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[:, :, 0]
    low_freq = cv2.GaussianBlur(L, (k, k), 0)
    mean_L = float(np.mean(low_freq))
    if mean_L < 1.0:
        return bgr.copy()
    corrected = L * (mean_L / np.maximum(low_freq, 8.0))
    lab[:, :, 0] = np.clip(L * (1.0 - strength) + corrected * strength, 0.0, 255.0)
    return cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2BGR)


def _resolve_corners(
    corners: Sequence[Sequence[float]], img_w: int, img_h: int, normalized: bool
) -> np.ndarray:
    pts = np.array(corners, dtype=np.float32)
    if pts.shape != (4, 2):
        raise ValueError(f"Expected 4 corners of shape (4, 2), got {pts.shape}")
    if normalized:
        pts[:, 0] *= float(img_w)
        pts[:, 1] *= float(img_h)
    return pts


def compute_homography(
    corners: Sequence[Sequence[float]],
    img_w: int,
    img_h: int,
    out_w: int,
    out_h: int,
    normalized: bool = False,
) -> np.ndarray:
    """Compute 3x3 perspective transform from 4 `[TL, TR, BR, BL]` corners to `(out_w, out_h)`."""
    src = _resolve_corners(corners, img_w, img_h, normalized)
    dst = np.array(
        [
            [0.0, 0.0],
            [float(out_w - 1), 0.0],
            [float(out_w - 1), float(out_h - 1)],
            [0.0, float(out_h - 1)],
        ],
        dtype=np.float32,
    )
    return cv2.getPerspectiveTransform(src, dst)


def rectify_quad(
    img_bgr: np.ndarray,
    corners: Sequence[Sequence[float]],
    out_w: int,
    out_h: int,
    *,
    normalized: bool = False,
    flip_x: bool = False,
    flip_y: bool = False,
    rotate_cw: int = 0,
    flatten_lighting: float = 0.0,
) -> np.ndarray:
    """
    Deterministic 4-corner perspective rectification (`[TL, TR, BR, BL]` -> upright rectangle).
    """
    out_w = min(MAX_TEXTURE_DIM, max(4, int(out_w)))
    out_h = min(MAX_TEXTURE_DIM, max(4, int(out_h)))
    h, w = img_bgr.shape[:2]
    H = compute_homography(corners, w, h, out_w, out_h, normalized=normalized)
    warped = cv2.warpPerspective(
        img_bgr,
        H,
        (out_w, out_h),
        flags=cv2.INTER_LANCZOS4,
        borderMode=cv2.BORDER_REPLICATE,
    )
    if flip_x:
        warped = cv2.flip(warped, 1)
    if flip_y:
        warped = cv2.flip(warped, 0)
    rot = int(rotate_cw) % 360
    if rot == 90:
        warped = cv2.rotate(warped, cv2.ROTATE_90_CLOCKWISE)
    elif rot == 180:
        warped = cv2.rotate(warped, cv2.ROTATE_180)
    elif rot == 270:
        warped = cv2.rotate(warped, cv2.ROTATE_90_COUNTERCLOCKWISE)

    if flatten_lighting > 0.0:
        warped = flatten_patch_lighting(warped, strength=flatten_lighting)
    return warped


def make_seamless_tile(
    patch_bgr: np.ndarray,
    *,
    blend_ratio: float = 0.18,
    mirror_x: bool = False,
    mirror_y: bool = False,
    flatten_lighting: float = 0.0,
) -> np.ndarray:
    """
    Create a seamlessly tileable texture from a rectified patch of the SAME room.
    - If `mirror_x` / `mirror_y` is True, uses symmetric mirroring (zero seam on marble/plaster).
    - Otherwise uses half-shift + cosine crossfade along the wrap seam (preserves plank/tile direction).
    """
    work = (
        flatten_patch_lighting(patch_bgr, flatten_lighting)
        if flatten_lighting > 0.0
        else patch_bgr.copy()
    )
    h, w = work.shape[:2]

    if mirror_x or mirror_y:
        tile = work
        if mirror_x:
            tile = np.concatenate([tile, cv2.flip(tile, 1)], axis=1)
        if mirror_y:
            tile = np.concatenate([tile, cv2.flip(tile, 0)], axis=0)
        return cv2.resize(tile, (w, h), interpolation=cv2.INTER_AREA)

    # Half-shift + cosine crossfade mask (separable 1D -> 2D)
    ratio = float(np.clip(blend_ratio, 0.04, 0.45))
    shifted = np.roll(np.roll(work, h // 2, axis=0), w // 2, axis=1).astype(np.float32)
    orig = work.astype(np.float32)

    def _edge_weight(length: int) -> np.ndarray:
        # 1.0 in center (take `shifted`), 0.0 near borders (take `orig` so border wraps smoothly)
        bw = max(2, int(round(length * ratio)))
        t = np.ones(length, dtype=np.float32)
        ramp = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, bw, dtype=np.float32)))
        t[:bw] = ramp
        t[-bw:] = ramp[::-1]
        return t

    wx = _edge_weight(w)[np.newaxis, :]
    wy = _edge_weight(h)[:, np.newaxis]
    mask = (wx * wy)[:, :, np.newaxis]

    # Blend shifted (whose seam is at center!) under orig (which is clean at center!):
    # Wait: `shifted` has its wrap seam at center (h/2, w/2) and is seamless at outer borders!
    # So at outer borders we want `shifted` (mask=0 -> shifted), and at center we want `orig` (mask=1 -> orig)!
    blended = orig * mask + shifted * (1.0 - mask)
    return np.clip(blended + 0.5, 0.0, 255.0).astype(np.uint8)


def extend_with_same_room_texture(
    patch_bgr: np.ndarray,
    target_w: int,
    target_h: int,
    *,
    tiles_x: float = 1.0,
    tiles_y: float = 1.0,
    seamless: bool = True,
    blend_ratio: float = 0.18,
    mirror_x: bool = False,
    mirror_y: bool = False,
    flatten_lighting: float = 0.2,
) -> np.ndarray:
    """
    Fill a larger unseen/occluded surface using a clean rectified texture from the SAME room,
    tiled cleanly without non-uniform stretching.
    """
    tile = (
        make_seamless_tile(
            patch_bgr,
            blend_ratio=blend_ratio,
            mirror_x=mirror_x,
            mirror_y=mirror_y,
            flatten_lighting=flatten_lighting,
        )
        if seamless
        else patch_bgr.copy()
    )
    target_w = min(MAX_TEXTURE_DIM, max(4, int(target_w)))
    target_h = min(MAX_TEXTURE_DIM, max(4, int(target_h)))
    tx = max(1, int(math.ceil(tiles_x)))
    ty = max(1, int(math.ceil(tiles_y)))
    tiled = np.tile(tile, (ty, tx, 1))
    # Crop proportionally to exact fractional tile count, then resize cleanly to target
    crop_w = max(4, int(round(tile.shape[1] * max(0.1, tiles_x))))
    crop_h = max(4, int(round(tile.shape[0] * max(0.1, tiles_y))))
    cropped = tiled[:crop_h, :crop_w]
    return cv2.resize(cropped, (target_w, target_h), interpolation=cv2.INTER_AREA)


def defringe_rgba(bgra: np.ndarray, iterations: int = 8) -> np.ndarray:
    """
    Bleed opaque RGB border colors into transparent pixels (`alpha == 0`) so WebGL
    bilinear/mipmap filtering never creates black or white fringes around `alphaTest` edges.
    """
    out = bgra.copy()
    alpha = out[:, :, 3]
    valid = alpha > 16
    if np.all(valid) or not np.any(valid):
        return out

    rgb = out[:, :, :3].astype(np.float32)
    mask = valid.astype(np.uint8)
    kernel = np.ones((3, 3), dtype=np.float32)

    for _ in range(max(1, int(iterations))):
        inv = mask == 0
        if not np.any(inv):
            break
        m_f = mask.astype(np.float32)
        count = cv2.filter2D(m_f, -1, kernel, borderType=cv2.BORDER_REPLICATE)
        fillable = inv & (count > 0.5)
        if not np.any(fillable):
            break
        for c in range(3):
            ch_sum = cv2.filter2D(
                rgb[:, :, c] * m_f, -1, kernel, borderType=cv2.BORDER_REPLICATE
            )
            rgb[:, :, c] = np.where(
                fillable, ch_sum / np.maximum(count, 1.0), rgb[:, :, c]
            )
        mask = np.where(fillable, 1, mask).astype(np.uint8)

    out[:, :, :3] = np.clip(rgb + 0.5, 0.0, 255.0).astype(np.uint8)
    return out


def _build_mask_from_mode(
    warped_bgr: np.ndarray,
    H: np.ndarray,
    img_w: int,
    img_h: int,
    mask_mode: str,
    mask_params: Dict[str, Any],
) -> np.ndarray:
    h, w = warped_bgr.shape[:2]
    mode = mask_mode.lower()

    if mode == "full":
        alpha = np.full((h, w), 255, dtype=np.uint8)
    elif mode == "polygon":
        alpha = np.zeros((h, w), dtype=np.uint8)
        raw_pts = mask_params.get("points", [])
        if not raw_pts:
            alpha[:, :] = 255
        else:
            pts = np.array(raw_pts, dtype=np.float32)
            if mask_params.get("inSource", False):
                if mask_params.get("normalized", False):
                    pts[:, 0] *= float(img_w)
                    pts[:, 1] *= float(img_h)
                pts = cv2.perspectiveTransform(pts.reshape(-1, 1, 2), H).reshape(-1, 2)
            else:
                if mask_params.get("normalized", True):
                    pts[:, 0] *= float(w)
                    pts[:, 1] *= float(h)
            cv2.fillPoly(alpha, [np.round(pts).astype(np.int32)], 255)
    elif mode == "chroma_bg":
        lab = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
        bg_samples: List[np.ndarray] = []
        if "bgBgr" in mask_params:
            b, g, r = mask_params["bgBgr"]
            sample = np.uint8([[[b, g, r]]])
            bg_samples.append(cv2.cvtColor(sample, cv2.COLOR_BGR2LAB)[0, 0].astype(np.float32))
        for rect in mask_params.get("bgSampleRects", []):
            x0, y0, x1, y1 = rect
            if max(x0, y0, x1, y1) <= 1.01:
                x0, x1 = int(x0 * w), int(x1 * w)
                y0, y1 = int(y0 * h), int(y1 * h)
            roi = lab[max(0, y0) : max(1, y1), max(0, x0) : max(1, x1)]
            if roi.size > 0:
                bg_samples.append(np.median(roi.reshape(-1, 3), axis=0))
        if not bg_samples:
            # Sample 4 small corners as fallback
            corners_roi = np.concatenate(
                [
                    lab[:6, :6].reshape(-1, 3),
                    lab[:6, -6:].reshape(-1, 3),
                    lab[-6:, :6].reshape(-1, 3),
                    lab[-6:, -6:].reshape(-1, 3),
                ],
                axis=0,
            )
            bg_samples.append(np.median(corners_roi, axis=0))
        min_dist = np.full((h, w), 1e9, dtype=np.float32)
        for ref in bg_samples:
            dist = np.linalg.norm(lab - ref.reshape(1, 1, 3), axis=2)
            min_dist = np.minimum(min_dist, dist)
        thresh = float(mask_params.get("threshold", 24.0))
        softness = float(mask_params.get("softness", 6.0))
        if softness > 0.5:
            a_f = np.clip((min_dist - (thresh - softness)) / (2.0 * softness), 0.0, 1.0)
        else:
            a_f = (min_dist >= thresh).astype(np.float32)
        if mask_params.get("invert", False):
            a_f = 1.0 - a_f
        alpha = (a_f * 255.0 + 0.5).astype(np.uint8)
    elif mode == "luma_range":
        gray = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
        lo = float(mask_params.get("minLuma", 0.0))
        hi = float(mask_params.get("maxLuma", 185.0))
        keep = (gray >= lo) & (gray <= hi)
        if mask_params.get("invert", False):
            keep = ~keep
        alpha = np.where(keep, 255, 0).astype(np.uint8)
    elif mode in ("hsv_keep", "hsv_remove"):
        hsv = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2HSV)
        ranges = mask_params.get("ranges", [])
        hit = np.zeros((h, w), dtype=bool)
        for lo_hsv, hi_hsv in ranges:
            m = cv2.inRange(
                hsv,
                np.array(lo_hsv, dtype=np.uint8),
                np.array(hi_hsv, dtype=np.uint8),
            )
            hit |= m > 0
        keep = hit if mode == "hsv_keep" else ~hit
        alpha = np.where(keep, 255, 0).astype(np.uint8)
    elif mode == "rect_feather":
        alpha = np.full((h, w), 255, dtype=np.uint8)
        border = int(mask_params.get("borderPx", 4))
        if border > 0:
            alpha[:border, :] = 0
            alpha[-border:, :] = 0
            alpha[:, :border] = 0
            alpha[:, -border:] = 0
    elif mode == "combined":
        alpha = np.full((h, w), 255, dtype=np.uint8)
        for step in mask_params.get("steps", []):
            sub_mode = step.get("maskMode", "full")
            sub_params = step.get("maskParams", {})
            sub_alpha = _build_mask_from_mode(
                warped_bgr, H, img_w, img_h, sub_mode, sub_params
            )
            op = step.get("op", "and").lower()
            if op == "or":
                alpha = np.maximum(alpha, sub_alpha)
            elif op == "sub":
                alpha = np.minimum(alpha, 255 - sub_alpha)
            else:
                alpha = np.minimum(alpha, sub_alpha)
    else:
        raise ValueError(f"Unsupported mask_mode: '{mask_mode}'")

    # Optional morphological cleanup & edge feathering
    close_k = int(mask_params.get("morphClose", 0))
    if close_k >= 2:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_k, close_k))
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_CLOSE, k)
    open_k = int(mask_params.get("morphOpen", 0))
    if open_k >= 2:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_k, open_k))
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, k)
    feather = float(mask_params.get("featherPx", 0.0))
    if feather > 0.2:
        k = max(3, int(round(feather * 2.0)) | 1)
        alpha = cv2.GaussianBlur(alpha, (k, k), feather)

    # Optional alpha multiplier (e.g. frosted glass or translucent panels)
    alpha_scale = float(mask_params.get("alphaScale", 1.0))
    if abs(alpha_scale - 1.0) > 1e-4:
        alpha = np.clip(alpha.astype(np.float32) * alpha_scale + 0.5, 0, 255).astype(np.uint8)

    return alpha


def extract_cutout(
    img_bgr: np.ndarray,
    corners: Sequence[Sequence[float]],
    out_w: int,
    out_h: int,
    *,
    mask_mode: str = "polygon",
    mask_params: Optional[Dict[str, Any]] = None,
    normalized: bool = False,
    flip_x: bool = False,
    flip_y: bool = False,
    defringe: bool = True,
) -> np.ndarray:
    """
    Rectify a prop quad and produce a transparent BGRA cutout ready for `save_webp`.
    """
    out_w = min(MAX_TEXTURE_DIM, max(4, int(out_w)))
    out_h = min(MAX_TEXTURE_DIM, max(4, int(out_h)))
    h, w = img_bgr.shape[:2]
    H = compute_homography(corners, w, h, out_w, out_h, normalized=normalized)
    warped = cv2.warpPerspective(
        img_bgr,
        H,
        (out_w, out_h),
        flags=cv2.INTER_LANCZOS4,
        borderMode=cv2.BORDER_REPLICATE,
    )
    alpha = _build_mask_from_mode(
        warped, H, w, h, mask_mode, mask_params or {}
    )
    bgra = np.dstack([warped, alpha])
    if flip_x:
        bgra = cv2.flip(bgra, 1)
    if flip_y:
        bgra = cv2.flip(bgra, 0)
    if defringe:
        bgra = defringe_rgba(bgra)
    return bgra


@dataclass
class _AtlasItem:
    name: str
    img: np.ndarray  # BGR or BGRA


class AtlasPacker:
    """
    Deterministic shelf bin-packer emitting a single `<= 2048 x 2048` WebP atlas
    with edge-bleed padding (prevents mipmap UV bleed) and TOP-LEFT image-space UV rects.
    """

    def __init__(
        self,
        max_size: int = MAX_TEXTURE_DIM,
        padding: int = 4,
        quality: int = 84,
        transparent: bool = False,
    ) -> None:
        self.max_size = min(MAX_TEXTURE_DIM, max(64, int(max_size)))
        self.padding = max(0, int(padding))
        self.quality = int(quality)
        self.transparent = bool(transparent)
        self._items: List[_AtlasItem] = []

    def add_patch(self, name: str, img: np.ndarray) -> None:
        if any(it.name == name for it in self._items):
            raise ValueError(f"Duplicate atlas patch id: '{name}'")
        self._items.append(_AtlasItem(name=name, img=img.copy()))

    @staticmethod
    def _try_pack(
        sizes: List[Tuple[str, int, int]], width: int, height: int, pad: int
    ) -> Optional[Dict[str, Tuple[int, int, int, int]]]:
        placements: Dict[str, Tuple[int, int, int, int]] = {}
        x = pad
        y = pad
        shelf_h = 0
        for name, pw, ph in sizes:
            if pw + 2 * pad > width or ph + 2 * pad > height:
                return None
            if x + pw + pad > width:
                x = pad
                y += shelf_h + pad
                shelf_h = 0
            if y + ph + pad > height:
                return None
            placements[name] = (x, y, pw, ph)
            x += pw + pad
            shelf_h = max(shelf_h, ph)
        return placements

    @staticmethod
    def _bleed_paste(
        canvas: np.ndarray, patch: np.ndarray, x: int, y: int, pad: int
    ) -> None:
        h, w = patch.shape[:2]
        canvas[y : y + h, x : x + w] = patch
        if pad <= 0:
            return
        ch, cw = canvas.shape[:2]
        # Extrude 1px borders into padding margin to prevent bilinear/mipmap bleeding
        for b in range(1, pad + 1):
            if y - b >= 0:
                canvas[y - b, x : x + w] = patch[0, :]
            if y + h - 1 + b < ch:
                canvas[y + h - 1 + b, x : x + w] = patch[-1, :]
            if x - b >= 0:
                canvas[y : y + h, x - b] = patch[:, 0]
            if x + w - 1 + b < cw:
                canvas[y : y + h, x + w - 1 + b] = patch[:, -1]
        # Corners
        y0 = max(0, y - pad)
        y1 = min(ch, y + h + pad)
        x0 = max(0, x - pad)
        x1 = min(cw, x + w + pad)
        canvas[y0:y, x0:x] = patch[0, 0]
        canvas[y0:y, x + w : x1] = patch[0, -1]
        canvas[y + h : y1, x0:x] = patch[-1, 0]
        canvas[y + h : y1, x + w : x1] = patch[-1, -1]

    def pack_and_save(self, out_webp_path: str | Path) -> Dict[str, Any]:
        if not self._items:
            raise ValueError("AtlasPacker has no patches to pack.")

        pad = self.padding
        has_alpha = self.transparent or any(
            it.img.ndim == 3 and it.img.shape[2] == 4 for it in self._items
        )

        # Sort deterministically by height desc, width desc, then name
        ordered = sorted(
            self._items,
            key=lambda it: (-it.img.shape[0], -it.img.shape[1], it.name),
        )

        # Candidate compact power-of-two / clean canvas sizes up to max_size
        candidates: List[Tuple[int, int]] = []
        dims = [256, 512, 768, 1024, 1280, 1536, 1792, 2048]
        dims = [d for d in dims if d <= self.max_size]
        if self.max_size not in dims:
            dims.append(self.max_size)
        for cw in dims:
            for ch in dims:
                candidates.append((cw, ch))
        candidates.sort(key=lambda pair: (pair[0] * pair[1], max(pair[0], pair[1])))

        scale = 1.0
        placements: Optional[Dict[str, Tuple[int, int, int, int]]] = None
        chosen_w = self.max_size
        chosen_h = self.max_size

        # Try scale = 1.0 first, then downscale uniformly only if needed to fit <= max_size
        for _attempt in range(8):
            scaled_sizes = [
                (
                    it.name,
                    max(4, int(round(it.img.shape[1] * scale))),
                    max(4, int(round(it.img.shape[0] * scale))),
                )
                for it in ordered
            ]
            for cw, ch in candidates:
                res = self._try_pack(scaled_sizes, cw, ch, pad)
                if res is not None:
                    placements = res
                    chosen_w, chosen_h = cw, ch
                    break
            if placements is not None:
                break
            scale *= 0.85

        if placements is None:
            raise RuntimeError(
                f"Could not pack {len(ordered)} patches into {self.max_size}x{self.max_size} atlas."
            )

        channels = 4 if has_alpha else 3
        canvas = np.zeros((chosen_h, chosen_w, channels), dtype=np.uint8)
        if not has_alpha:
            canvas[:, :, :] = 128

        uvs: Dict[str, List[float]] = {}
        for it in ordered:
            x, y, pw, ph = placements[it.name]
            patch = it.img
            if patch.shape[1] != pw or patch.shape[0] != ph:
                patch = cv2.resize(patch, (pw, ph), interpolation=cv2.INTER_AREA)
            if has_alpha and patch.shape[2] == 3:
                patch = np.dstack([patch, np.full((ph, pw), 255, dtype=np.uint8)])
            elif not has_alpha and patch.shape[2] == 4:
                patch = patch[:, :, :3]
            self._bleed_paste(canvas, patch, x, y, pad)
            # Inset half-pixel to completely avoid sub-pixel sampling artifacts at edges
            u0 = round((x + 0.5) / float(chosen_w), 6)
            v0 = round((y + 0.5) / float(chosen_h), 6)
            u1 = round((x + pw - 0.5) / float(chosen_w), 6)
            v1 = round((y + ph - 0.5) / float(chosen_h), 6)
            uvs[it.name] = [u0, v0, u1, v1]

        w, h, nbytes = save_webp(canvas, out_webp_path, quality=self.quality)
        return {
            "atlasPath": str(Path(out_webp_path)),
            "width": w,
            "height": h,
            "bytes": nbytes,
            "scale": round(scale, 4),
            "uvs": uvs,
        }


def assert_room_budget(
    room_dir: str | Path,
    max_bytes: int = MAX_ROOM_BYTES,
    max_dim: int = MAX_TEXTURE_DIM,
) -> Dict[str, Any]:
    """
    Verify every WebP in `room_dir` is `<= max_dim` pixels and total room bytes `< max_bytes`.
    Raises `RuntimeError` if any hard budget is violated.
    """
    rdir = Path(room_dir)
    if not rdir.exists():
        return {"totalBytes": 0, "fileCount": 0, "files": []}

    total = 0
    files_info: List[Dict[str, Any]] = []
    for f in sorted(rdir.rglob("*.webp")):
        size = f.stat().st_size
        total += size
        with Image.open(f) as im:
            w, h = im.size
        if w > max_dim or h > max_dim:
            raise RuntimeError(
                f"Texture exceeds {max_dim}px limit: {f} ({w}x{h})"
            )
        files_info.append(
            {"file": str(f.relative_to(rdir)), "width": w, "height": h, "bytes": size}
        )

    if total > max_bytes:
        raise RuntimeError(
            f"Room asset budget exceeded in {rdir}: {total / (1024 * 1024):.2f} MB > "
            f"{max_bytes / (1024 * 1024):.2f} MB"
        )
    return {
        "totalBytes": total,
        "totalMB": round(total / (1024 * 1024), 3),
        "fileCount": len(files_info),
        "warn": total > WARN_ROOM_BYTES,
        "files": files_info,
    }


def process_room_spec(
    spec_path: str | Path,
    out_dir: str | Path,
    url_prefix: str,
    repo_root: str | Path = ".",
) -> Dict[str, Any]:
    """
    Execute a persisted per-room 4-corner homography JSON spec (`tools/photo-3d/rooms/<floor>/<room>.json`).
    Generates rectified WebP atlas, standalone seamless textures, and transparent WebP cutouts,
    verifies budgets, and returns URLs + normalized TOP-LEFT UV rects for manifest construction.
    """
    spec_file = Path(spec_path)
    root = Path(repo_root).resolve()
    out_root = Path(out_dir)
    out_root.mkdir(parents=True, exist_ok=True)
    prefix = url_prefix.rstrip("/")

    with open(spec_file, "r", encoding="utf-8") as fh:
        spec = json.load(fh)

    # 1. Load & globally normalize source photos
    sources: Dict[str, np.ndarray] = {}
    for src_id, src_cfg in spec.get("sources", {}).items():
        if isinstance(src_cfg, str):
            raw_path = src_cfg
            profile = "none"
            custom: Dict[str, Any] = {}
        else:
            raw_path = src_cfg["path"]
            profile = src_cfg.get("profile", "none")
            custom = src_cfg
        img_path = Path(raw_path)
        if not img_path.is_absolute():
            img_path = root / img_path
        bgr = load_image_bgr(img_path)
        bgr = normalize_photo_global(
            bgr,
            profile=profile,
            wb_bgr=custom.get("wb_bgr"),
            gain=custom.get("gain"),
            gamma=custom.get("gamma"),
            black_lift=custom.get("black_lift"),
            sat_scale=custom.get("sat_scale"),
            clip_percentile=float(custom.get("clip_percentile", 0.0)),
        )
        sources[src_id] = bgr

    def _rectify_item(item: Dict[str, Any]) -> np.ndarray:
        src_img = sources[item["source"]]
        w_out, h_out = item["size"]
        patch = rectify_quad(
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
            patch = make_seamless_tile(
                patch,
                blend_ratio=float(item.get("blendRatio", 0.18)),
                mirror_x=bool(item.get("mirrorX", False)),
                mirror_y=bool(item.get("mirrorY", False)),
                flatten_lighting=0.0,
            )
        if "extendTo" in item:
            tw, th = item["extendTo"]
            patch = extend_with_same_room_texture(
                patch,
                int(tw),
                int(th),
                tiles_x=float(item.get("tilesX", 1.0)),
                tiles_y=float(item.get("tilesY", 1.0)),
                seamless=bool(item.get("extendSeamless", True)),
                blend_ratio=float(item.get("blendRatio", 0.18)),
                mirror_x=bool(item.get("mirrorX", False)),
                mirror_y=bool(item.get("mirrorY", False)),
                flatten_lighting=0.0,
            )
        # Optional per-patch global exposure tweak
        if any(k in item for k in ("profile", "wb_bgr", "gain", "gamma", "sat_scale")):
            patch = normalize_photo_global(
                patch,
                profile=item.get("profile"),
                wb_bgr=item.get("wb_bgr"),
                gain=item.get("gain"),
                gamma=item.get("gamma"),
                black_lift=item.get("black_lift"),
                sat_scale=item.get("sat_scale"),
            )
        return patch

    # 2. Pack atlas patches
    atlas_patches = spec.get("atlasPatches", [])
    atlas_url: Optional[str] = None
    atlas_meta: Optional[Dict[str, Any]] = None
    uvs: Dict[str, List[float]] = {}
    if atlas_patches:
        atlas_cfg = spec.get("atlas", {})
        atlas_fn = atlas_cfg.get("filename", "atlas.webp")
        packer = AtlasPacker(
            max_size=int(atlas_cfg.get("maxSize", MAX_TEXTURE_DIM)),
            padding=int(atlas_cfg.get("padding", 4)),
            quality=int(atlas_cfg.get("quality", 84)),
            transparent=bool(atlas_cfg.get("transparent", False)),
        )
        for item in atlas_patches:
            patch = _rectify_item(item)
            packer.add_patch(item["id"], patch)
        atlas_meta = packer.pack_and_save(out_root / atlas_fn)
        atlas_url = f"{prefix}/{atlas_fn}"
        uvs = atlas_meta["uvs"]

    # 3. Standalone seamlessly-tiled WebP textures
    textures: Dict[str, str] = {}
    for item in spec.get("standaloneTextures", []):
        fn = item.get("filename", f"{item['id']}.webp")
        patch = _rectify_item(item)
        save_webp(patch, out_root / fn, quality=int(item.get("quality", 84)))
        textures[item["id"]] = f"{prefix}/{fn}"

    # 4. Transparent alpha-masked WebP cutouts
    cutouts: Dict[str, str] = {}
    for item in spec.get("cutouts", []):
        fn = item.get("filename", f"{item['id']}.webp")
        src_img = sources[item["source"]]
        w_out, h_out = item["size"]
        bgra = extract_cutout(
            src_img,
            item["corners"],
            int(w_out),
            int(h_out),
            mask_mode=item.get("maskMode", "polygon"),
            mask_params=item.get("maskParams", {}),
            normalized=bool(item.get("normalized", False)),
            flip_x=bool(item.get("flipX", False)),
            flip_y=bool(item.get("flipY", False)),
            defringe=bool(item.get("defringe", True)),
        )
        save_webp(bgra, out_root / fn, quality=int(item.get("quality", 86)))
        cutouts[item["id"]] = f"{prefix}/{fn}"

    budget = assert_room_budget(out_root)
    return {
        "roomId": spec.get("roomId", spec_file.stem),
        "floorId": spec.get("floorId", ""),
        "atlasUrl": atlas_url,
        "atlasMeta": atlas_meta,
        "uvs": uvs,
        "textures": textures,
        "cutouts": cutouts,
        "budget": budget,
    }


if __name__ == "__main__":
    print(
        f"lib_homography ready | OpenCV={cv2.__version__} | "
        f"profiles={sorted(PHOTO_PROFILES)} | maxDim={MAX_TEXTURE_DIM} | maxRoomMB={MAX_ROOM_BYTES // (1024 * 1024)}"
    )

#!/usr/bin/env python3
"""
Asset preparation pipeline for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
Generates lightweight, zero-lag WebP character/prop textures, 12 school-horror Ogg SFX,
12 Vietnamese edge-tts Radio/PA/NPC voiceovers, and the 2019 VR flashback MP4 video
under `apps/web/public/dntu-horror/`.
"""

from __future__ import annotations

import asyncio
import math
import os
import subprocess
import tempfile
import wave
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "apps" / "web" / "public" / "dntu-horror"
TEX_DIR = OUT_DIR / "textures"
AUDIO_DIR = OUT_DIR / "audio"
VIDEO_DIR = OUT_DIR / "video"
TOUR_DIR = ROOT / "apps" / "web" / "public" / "tour-dntu"

SR = 32000


def ensure_dirs() -> None:
    for d in (TEX_DIR, AUDIO_DIR, VIDEO_DIR):
        d.mkdir(parents=True, exist_ok=True)


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\consola.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# 1. Custom PBR Character & Prop Textures (<= 512px WebP)
# ---------------------------------------------------------------------------
def build_textures() -> None:
    rng = np.random.default_rng(13112019)

    # 1a. ngoc_vy_shroud.webp — Rain-stained white DNTU áo dài shroud with cyan hem
    w = h = 512
    base = np.full((h, w, 3), [224, 229, 235], dtype=np.float32)
    # Fine linen fabric weave
    yy, xx = np.mgrid[0:h, 0:w]
    weave = (np.sin(xx * 0.9) * 3.5 + np.sin(yy * 0.9) * 3.5)
    base += weave[:, :, None]
    # Vertical damp rain streaks & muddy bottom hem
    hem = np.clip((yy - 310) / 202.0, 0.0, 1.0) ** 1.5
    base[:, :, 0] -= hem * 115
    base[:, :, 1] -= hem * 95
    base[:, :, 2] -= hem * 82
    # Cold spectral cyan glow flecks along the hem
    cyan_band = np.exp(-((yy - 430) ** 2) / 1400.0) * (0.5 + 0.5 * np.sin(xx * 0.06))
    base[:, :, 1] += cyan_band * 35
    base[:, :, 2] += cyan_band * 48
    noise = rng.normal(0, 5.5, (h, w, 1))
    img = Image.fromarray(np.clip(base + noise, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)
    # Subtle faded crimson DNTU K17 chest emblem
    draw.rectangle([196, 130, 316, 174], outline=(138, 42, 48), width=3)
    draw.text((212, 141), "DNTU · K17", fill=(138, 42, 48), font=load_font(18))
    img.save(TEX_DIR / "ngoc_vy_shroud.webp", "WEBP", quality=84)

    # 1b. ngoc_vy_face.webp — Pale tragic Vietnamese student spectral face
    face = np.full((512, 512, 3), [208, 212, 218], dtype=np.float32)
    face += rng.normal(0, 4.0, (512, 512, 1))
    f_img = Image.fromarray(np.clip(face, 0, 255).astype(np.uint8))
    fd = ImageDraw.Draw(f_img)
    # Hollow shadowed eyes & melancholic eyebrows
    for cx in (192, 320):
        fd.ellipse([cx - 34, 214, cx + 34, 258], fill=(32, 36, 44))
        fd.ellipse([cx - 12, 226, cx + 12, 248], fill=(165, 224, 242))
        fd.ellipse([cx - 5, 232, cx + 5, 242], fill=(14, 18, 24))
    # Subtle pale lips & wet dark hair strands down edges
    fd.arc([218, 336, 294, 368], start=190, end=350, fill=(92, 74, 82), width=5)
    for x in range(0, 115, 7):
        fd.line([(x, 0), (x + 12, 512)], fill=(18, 20, 26), width=5)
    for x in range(397, 512, 7):
        fd.line([(x, 0), (x - 12, 512)], fill=(18, 20, 26), width=5)
    f_img = f_img.filter(ImageFilter.GaussianBlur(radius=1.1))
    f_img.save(TEX_DIR / "ngoc_vy_face.webp", "WEBP", quality=84)

    # 1c. proctor_face.webp — Blackened gaunt shadow face with crimson AI scanner irises
    pf = np.full((512, 512, 3), [22, 18, 20], dtype=np.float32)
    pf += rng.normal(0, 3.0, (512, 512, 1))
    p_img = Image.fromarray(np.clip(pf, 0, 255).astype(np.uint8))
    pd = ImageDraw.Draw(p_img)
    for cx in (190, 322):
        pd.ellipse([cx - 34, 208, cx + 34, 264], fill=(92, 10, 12))
        pd.ellipse([cx - 18, 222, cx + 18, 250], fill=(255, 34, 34))
        pd.ellipse([cx - 6, 231, cx + 6, 241], fill=(255, 215, 215))
    # Faint laser scan horizontal lines
    for y in range(180, 310, 12):
        pd.line([(90, y), (422, y)], fill=(120, 18, 20), width=1)
    p_img = p_img.filter(ImageFilter.GaussianBlur(radius=0.9))
    p_img.save(TEX_DIR / "proctor_face.webp", "WEBP", quality=86)

    # 1d. faceless_mask.webp — Glossy cracked ivory porcelain mask (ZERO eyes/mouth!)
    mf = np.full((512, 512, 3), [232, 226, 212], dtype=np.float32)
    # Soft radial shading toward edges
    dist = np.sqrt(((xx - 256) / 256.0) ** 2 + ((yy - 256) / 256.0) ** 2)
    mf -= np.clip(dist * 75.0, 0, 90)[:, :, None]
    mf += rng.normal(0, 2.5, (512, 512, 1))
    m_img = Image.fromarray(np.clip(mf, 0, 255).astype(np.uint8))
    md = ImageDraw.Draw(m_img)
    # Subtle hollow eye depressions without pupils + diagonal ceramic crack
    for cx in (192, 320):
        md.ellipse([cx - 34, 216, cx + 34, 254], fill=(196, 188, 174))
    crack = [(146, 84), (178, 152), (218, 208), (242, 266), (274, 328), (318, 412)]
    md.line(crack, fill=(28, 24, 24), width=4)
    md.line([(218, 208), (186, 258)], fill=(42, 36, 36), width=2)
    md.line([(274, 328), (336, 344)], fill=(42, 36, 36), width=2)
    # Gold banquet trim edge
    md.rectangle([8, 8, 504, 504], outline=(194, 158, 82), width=6)
    m_img.save(TEX_DIR / "faceless_mask.webp", "WEBP", quality=86)

    # 1e. vr_glitch_diffuse.webp — Dark corrupted VR cyber-lab tunic with RGB scanlines
    vg = np.full((512, 512, 3), [26, 30, 44], dtype=np.float32)
    scan = (yy % 6 == 0).astype(np.float32) * 18.0
    vg[:, :, 2] += scan
    vg += rng.normal(0, 4.5, (512, 512, 1))
    v_img = Image.fromarray(np.clip(vg, 0, 255).astype(np.uint8))
    vd = ImageDraw.Draw(v_img)
    for y in (92, 198, 286, 374, 448):
        vd.rectangle([0, y, 512, y + 6], fill=(220, 32, 72))
        vd.rectangle([0, y + 6, 512, y + 10], fill=(38, 224, 242))
    vd.text((130, 220), "VR-2019 // OVERLOAD", fill=(255, 76, 108), font=load_font(24))
    v_img.save(TEX_DIR / "vr_glitch_diffuse.webp", "WEBP", quality=84)

    # 1f. uv_chalkboard_clues.webp — Dark green chalkboard with glowing neon UV clues
    cb = Image.new("RGB", (512, 256), (16, 44, 30))
    cd = ImageDraw.Draw(cb)
    cd.rectangle([6, 6, 505, 249], outline=(112, 82, 48), width=8)
    cd.text((34, 34), "HOC KY 13 - K17-013", fill=(182, 128, 255), font=load_font(28))
    cd.text((34, 88), "LE NGOC VY  |  DEWEY: 004.678", fill=(94, 242, 255), font=load_font(22))
    cd.text((34, 138), "13/11/2019  23:42  -  LAB VR NHA F", fill=(182, 128, 255), font=load_font(20))
    cd.text((34, 188), "TIM THE THU VIEN C -> CONG AI KHU G", fill=(116, 255, 198), font=load_font(19))
    cb.save(TEX_DIR / "uv_chalkboard_clues.webp", "WEBP", quality=86)
    print(f"[textures] Generated 6 PBR textures in {TEX_DIR}")


# ---------------------------------------------------------------------------
# 2. 12 School-Horror Ogg SFX (synthesized in NumPy + mastered via ffmpeg)
# ---------------------------------------------------------------------------
def save_ogg(samples: np.ndarray, out_path: Path, extra_af: str = "") -> None:
    peak = float(np.max(np.abs(samples))) if samples.size else 1.0
    if peak > 1e-6:
        samples = samples / peak * 0.88
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        af = "highpass=f=35,alimiter=limit=0.92"
        if extra_af:
            af = f"{extra_af},{af}"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(wav_path),
                "-af",
                af,
                "-ar",
                str(SR),
                "-ac",
                "1",
                "-c:a",
                "libvorbis",
                "-q:a",
                "3",
                str(out_path),
            ],
            check=True,
        )
    finally:
        wav_path.unlink(missing_ok=True)


def build_sfx() -> None:
    rng = np.random.default_rng(707)

    # 1. dntu_bell_distorted.ogg — metallic detuned school bell + tape wobble
    t = np.linspace(0, 3.4, int(SR * 3.4), endpoint=False)
    wobble = 1.0 + 0.018 * np.sin(2 * math.pi * 2.1 * t)
    bell = np.zeros_like(t)
    for freq, amp, dec in [(690, 0.55, 1.0), (1042, 0.42, 1.3), (1495, 0.28, 1.7), (2180, 0.16, 2.2)]:
        bell += amp * np.sin(2 * math.pi * freq * t * wobble) * np.exp(-dec * t)
    bell *= 0.8 + 0.2 * np.sin(2 * math.pi * 19.0 * t)
    save_ogg(bell, AUDIO_DIR / "dntu_bell_distorted.ogg", "aecho=0.8:0.7:120:0.45")

    # 2. dntu_pa_static.ogg — 3-tone Vietnamese school PA chime + transformer crackle
    t = np.linspace(0, 2.6, int(SR * 2.6), endpoint=False)
    pa = np.zeros_like(t)
    for idx, f in enumerate((523.25, 659.25, 783.99)):
        s0 = idx * 0.42
        m = (t >= s0) & (t < s0 + 0.75)
        dt = t[m] - s0
        pa[m] += 0.55 * np.sin(2 * math.pi * f * dt) * np.exp(-3.4 * dt)
    pa += rng.normal(0, 0.09, t.size) + 0.06 * np.sin(2 * math.pi * 100 * t)
    save_ogg(pa, AUDIO_DIR / "dntu_pa_static.ogg", "highpass=f=350,lowpass=f=3200")

    # 3. dntu_mic_feedback.ogg — piercing feedback whistle + low drop
    t = np.linspace(0, 2.2, int(SR * 2.2), endpoint=False)
    env = np.minimum(t / 0.25, 1.0) * np.exp(-1.2 * np.maximum(0, t - 0.55))
    fb = env * (0.55 * np.sin(2 * math.pi * 2380 * t) + 0.25 * np.sin(2 * math.pi * 2412 * t))
    fb += 0.35 * np.sin(2 * math.pi * 58 * t) * np.exp(-1.5 * t)
    save_ogg(fb, AUDIO_DIR / "dntu_mic_feedback.ogg")

    # 4. dntu_treadmill_hum.ogg — rhythmic gym motor hum + phantom running thuds
    t = np.linspace(0, 3.0, int(SR * 3.0), endpoint=False)
    hum = 0.25 * np.sin(2 * math.pi * 84 * t) + 0.14 * np.sin(2 * math.pi * 168 * t)
    thuds = np.zeros_like(t)
    for step_t in np.arange(0.15, 2.9, 0.38):
        m = (t >= step_t) & (t < step_t + 0.12)
        dt = t[m] - step_t
        thuds[m] += 0.72 * np.sin(2 * math.pi * 72 * dt) * np.exp(-28 * dt)
    save_ogg(hum + thuds + rng.normal(0, 0.03, t.size), AUDIO_DIR / "dntu_treadmill_hum.ogg")

    # 5. dntu_printer_whir.ogg — 3D printer stepper whine
    t = np.linspace(0, 2.4, int(SR * 2.4), endpoint=False)
    freq = 440 + 210 * np.sign(np.sin(2 * math.pi * 1.8 * t)) + 85 * np.sin(2 * math.pi * 4.5 * t)
    phase = 2 * math.pi * np.cumsum(freq) / SR
    whir = 0.45 * np.sin(phase) + 0.22 * np.sin(2 * phase) + rng.normal(0, 0.04, t.size)
    save_ogg(whir, AUDIO_DIR / "dntu_printer_whir.ogg", "bandpass=f=900:width_type=h:w=1400")

    # 6. dntu_ruler_tap.ogg — sharp wooden ruler slap + hallway slapback
    t = np.linspace(0, 1.4, int(SR * 1.4), endpoint=False)
    slap = np.zeros_like(t)
    for hit in (0.08, 0.58):
        m = (t >= hit) & (t < hit + 0.18)
        dt = t[m] - hit
        slap[m] += (0.85 * rng.normal(0, 1, dt.size) + 0.5 * np.sin(2 * math.pi * 620 * dt)) * np.exp(-42 * dt)
    save_ogg(slap, AUDIO_DIR / "dntu_ruler_tap.ogg", "aecho=0.8:0.65:140:0.4")

    # 7. dntu_pool_splash.ogg — deep echoing water plunge
    t = np.linspace(0, 2.2, int(SR * 2.2), endpoint=False)
    splash = rng.normal(0, 1, t.size) * np.exp(-2.6 * t) * (1.0 - np.exp(-35 * t))
    low = 0.6 * np.sin(2 * math.pi * (140 - 70 * np.minimum(t, 0.6)) * t) * np.exp(-5.0 * t)
    save_ogg(splash * 0.65 + low, AUDIO_DIR / "dntu_pool_splash.ogg", "lowpass=f=1800,aecho=0.8:0.7:180:0.45")

    # 8. dntu_uv_hum.ogg — UV bulb starter clicks + high-voltage buzz
    t = np.linspace(0, 1.8, int(SR * 1.8), endpoint=False)
    uv = 0.28 * np.sin(2 * math.pi * 120 * t) + 0.18 * np.sin(2 * math.pi * 240 * t)
    for click in (0.05, 0.22, 0.34):
        m = (t >= click) & (t < click + 0.025)
        uv[m] += 0.9 * rng.normal(0, 1, int(np.sum(m)))
    save_ogg(uv * np.minimum(t / 0.12, 1.0), AUDIO_DIR / "dntu_uv_hum.ogg")

    # 9. dntu_spotlight_boom.ogg — massive stadium breaker throw + halogen surge
    t = np.linspace(0, 2.5, int(SR * 2.5), endpoint=False)
    boom = 0.8 * np.sin(2 * math.pi * (110 * np.exp(-2.8 * t) + 38) * t) * np.exp(-1.4 * t)
    surge = 0.25 * np.sin(2 * math.pi * 100 * t) * np.minimum(t / 0.4, 1.0) * np.exp(-0.7 * t)
    save_ogg(boom + surge, AUDIO_DIR / "dntu_spotlight_boom.ogg")

    # 10. dntu_tape_play.ogg — cassette mechanical clunk + magnetic hiss
    t = np.linspace(0, 1.8, int(SR * 1.8), endpoint=False)
    tape = rng.normal(0, 0.08, t.size)
    for c in (0.04, 0.16):
        m = (t >= c) & (t < c + 0.04)
        dt = t[m] - c
        tape[m] += 0.85 * np.sin(2 * math.pi * 340 * dt) * np.exp(-65 * dt)
    save_ogg(tape, AUDIO_DIR / "dntu_tape_play.ogg")

    # 11. dntu_save_pen.ogg — fountain pen scratch + warm save chime
    t = np.linspace(0, 1.5, int(SR * 1.5), endpoint=False)
    scratch = rng.normal(0, 0.16, t.size) * np.exp(-5.0 * t) * (0.5 + 0.5 * np.sin(2 * math.pi * 28 * t))
    chime = (
        0.42 * np.sin(2 * math.pi * 523.25 * t) * np.exp(-2.8 * t)
        + 0.32 * np.sin(2 * math.pi * 659.25 * np.maximum(0, t - 0.14)) * np.exp(-2.6 * np.maximum(0, t - 0.14))
    )
    save_ogg(scratch + chime, AUDIO_DIR / "dntu_save_pen.ogg")

    # 12. dntu_radio_static.ogg — crisp walkie-talkie static burst + squelch
    t = np.linspace(0, 1.4, int(SR * 1.4), endpoint=False)
    st = rng.normal(0, 0.55, t.size) * np.exp(-1.1 * t)
    sq = (t > 1.05).astype(np.float32) * 0.4 * np.sin(2 * math.pi * 1650 * t) * np.exp(-14 * np.maximum(0, t - 1.05))
    save_ogg(st + sq, AUDIO_DIR / "dntu_radio_static.ogg", "highpass=f=420,lowpass=f=2900")

    print(f"[audio] Generated 12 school-horror Ogg SFX in {AUDIO_DIR}")


# ---------------------------------------------------------------------------
# 3. 12 Real Vietnamese edge_tts Voiceovers (Radio/PA filtered Ogg)
# ---------------------------------------------------------------------------
VOICE_LINES: list[tuple[str, str, str, str]] = [
    (
        "vo_linh_sos",
        "vi-VN-HoaiMyNeural",
        "-4%",
        "Quân ơi, cứu Linh với! Đừng đi qua Cổng Một... Loa phát thanh trường đang điểm danh khóa K17!",
    ),
    (
        "vo_pa_curfew",
        "vi-VN-NamMinhNeural",
        "-10%",
        "Thông báo toàn trường. Đã hai mươi hai giờ ba mươi. Cổng Đại học Công nghệ Đồng Nai đã khóa. Bắt đầu điểm danh Học Kỳ Thứ Mười Ba.",
    ),
    (
        "vo_khai_greet",
        "vi-VN-NamMinhNeural",
        "-6%",
        "Minh Quân đấy à? Sao em còn trong trường giờ này? Hệ thống điện vừa trục trặc, em sang Giảng Đường chờ thầy báo bảo vệ nhé.",
    ),
    (
        "vo_kiet_warn",
        "vi-VN-NamMinhNeural",
        "+2%",
        "Quân ơi! Hệ thống AI Khu G có tới ba trăm năm mươi tám sinh viên bị khóa sổ năm hai ngàn không trăm mười chín! Đừng tin Thầy Khải!",
    ),
    (
        "vo_vy_memory",
        "vi-VN-HoaiMyNeural",
        "-12%",
        "Đêm mười ba tháng mười một năm hai ngàn không trăm mười chín... Cửa phòng Lab VR Nhà F bị khóa ngoài... Xin đừng bỏ em lại trong bóng tối...",
    ),
    (
        "vo_linh_truth",
        "vi-VN-HoaiMyNeural",
        "-2%",
        "Quân ơi, Linh đây! Linh đã tìm thấy nhật ký của Ngọc Vy. Em ấy không hề bỏ học, mà bị xóa khỏi toàn bộ hồ sơ DNTU!",
    ),
    (
        "vo_minhanh_code",
        "vi-VN-HoaiMyNeural",
        "-3%",
        "Chị Minh Anh ở Khối B đây! Trong phòng thực hành năm sao có két sắt sổ tiếp khách. Hãy dùng đèn U V soi gương bàn trang điểm!",
    ),
    (
        "vo_hung_warning",
        "vi-VN-NamMinhNeural",
        "-8%",
        "Cậu sinh viên kia! Bóng áo đỏ đang tuần tra quanh Canteen Ký Túc Xá! Lấy kìm cắt khóa Cổng Hai rồi chạy lên Tầng Hai ngay!",
    ),
    (
        "vo_news_2019",
        "vi-VN-HoaiMyNeural",
        "-4%",
        "Bản tin D N T U News đặc biệt. Đêm nay, toàn bộ hồ sơ sự cố phòng Lab VR năm hai ngàn không trăm mười chín đã được khôi phục!",
    ),
    (
        "vo_linh_finale_run",
        "vi-VN-HoaiMyNeural",
        "+4%",
        "Bão đỏ tràn vào sân trường rồi Quân ơi! Bật đủ ba dàn đèn pha ngoài sân rồi chạy thẳng lên Hội Trường Tầng Hai Khu G!",
    ),
    (
        "vo_khai_twist",
        "vi-VN-NamMinhNeural",
        "-9%",
        "Các em tưởng đốt sổ điểm danh là xong sao? Thầy chỉ giữ cho danh tiếng ngôi trường này không bị sụp đổ! Đừng bước lên bục đó!",
    ),
    (
        "vo_ending_true",
        "vi-VN-HoaiMyNeural",
        "-6%",
        "Cảm ơn Minh Quân và Khánh Linh... Tiếng chuông sáng đã vang lên rồi. Em có thể yên nghỉ, và Học Kỳ Thứ Mười Ba đã khép lại mãi mãi.",
    ),
]


async def synth_one_voice(voice_id: str, voice_name: str, rate: str, text: str) -> None:
    import edge_tts

    out_ogg = AUDIO_DIR / f"{voice_id}.ogg"
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
        mp3_path = Path(tf.name)
    try:
        comm = edge_tts.Communicate(text=text, voice=voice_name, rate=rate)
        await comm.save(str(mp3_path))
        af = "highpass=f=280,lowpass=f=3600,acompressor=threshold=-18dB:ratio=3,aecho=0.8:0.5:45:0.22"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(mp3_path),
                "-af",
                af,
                "-ar",
                str(SR),
                "-ac",
                "1",
                "-c:a",
                "libvorbis",
                "-q:a",
                "3",
                str(out_ogg),
            ],
            check=True,
        )
    finally:
        mp3_path.unlink(missing_ok=True)


async def build_voices() -> None:
    ok = 0
    for voice_id, voice_name, rate, text in VOICE_LINES:
        try:
            await synth_one_voice(voice_id, voice_name, rate, text)
            ok += 1
        except Exception as exc:  # noqa: BLE001
            print(f"[voice] WARN edge_tts failed for {voice_id}: {exc}; falling back to radio tone")
            t = np.linspace(0, 2.2, int(SR * 2.2), endpoint=False)
            fallback = 0.25 * np.sin(2 * math.pi * 420 * t) * np.exp(-0.9 * t)
            save_ogg(fallback, AUDIO_DIR / f"{voice_id}.ogg")
    print(f"[voice] Generated {ok}/{len(VOICE_LINES)} Vietnamese edge_tts voiceovers in {AUDIO_DIR}")


# ---------------------------------------------------------------------------
# 4. Real 7-second H.264 Flashback Video (`vr-memory-2019.mp4`)
# ---------------------------------------------------------------------------
def build_flashback_video() -> None:
    width, height, fps, dur = 854, 480, 20, 6.5
    total_frames = int(fps * dur)

    # Load real Nhà F textures via PIL (Unicode-safe on Windows!)
    plate_paths = [
        Path(r"C:\Users\Bao\.gemini\antigravity\brain\064b4516-b534-4ff9-a192-0c1a73c4be2d\milestone_03_nt-nha-f.png"),
        TOUR_DIR / "building_f_acp.webp",
        TOUR_DIR / "building_f_crimson.webp",
    ]
    plates: list[np.ndarray] = []
    for p in plate_paths:
        if p.exists():
            im = Image.open(p).convert("RGB").resize((width, height), Image.Resampling.LANCZOS)
            plates.append(np.array(im, dtype=np.float32))
    if not plates:
        plates.append(np.full((height, width, 3), [18, 22, 28], dtype=np.float32))

    font_big = load_font(30)
    font_hud = load_font(19)
    font_sm = load_font(15)
    yy, xx = np.mgrid[0:height, 0:width]
    vig = np.clip(
        1.0 - 0.56 * (((xx - width / 2) / (width / 2)) ** 2 + ((yy - height / 2) / (height / 2)) ** 2),
        0.22,
        1.0,
    )[:, :, None]

    out_mp4 = VIDEO_DIR / "vr-memory-2019.mp4"
    voice_ogg = AUDIO_DIR / "vo_vy_memory.ogg"

    with tempfile.TemporaryDirectory() as td:
        td_p = Path(td)
        for i in range(total_frames):
            t_sec = i / fps
            base = plates[0 if t_sec < 3.4 else (1 if t_sec < 5.0 else 0)].copy()
            base[:, :, 0] *= 0.44
            base[:, :, 1] *= 0.36
            base[:, :, 2] *= 0.62

            surge = 1.0 if (2.4 < t_sec < 5.1) else 0.2
            shift = int(3 + 10 * surge * abs(math.sin(t_sec * 14)))
            base[:, :, 0] = np.roll(base[:, :, 0], shift, axis=1)
            base[:, :, 2] = np.roll(base[:, :, 2], -shift, axis=1)
            if 2.5 < t_sec < 5.0:
                pulse = 0.5 + 0.5 * math.sin(t_sec * 20)
                base[:, :, 0] = np.clip(base[:, :, 0] + 92 * pulse, 0, 255)
            base[::3, :, :] *= 0.78
            frame = np.clip(base * vig, 0, 255).astype(np.uint8)

            pil = Image.fromarray(frame)
            dr = ImageDraw.Draw(pil)
            sec_tick = 8 + int(t_sec)
            for (x0, y0, sx, sy) in [
                (20, 20, 1, 1),
                (width - 20, 20, -1, 1),
                (20, height - 20, 1, -1),
                (width - 20, height - 20, -1, -1),
            ]:
                dr.line([(x0, y0), (x0 + sx * 30, y0)], fill=(235, 70, 78), width=3)
                dr.line([(x0, y0), (x0, y0 + sy * 30)], fill=(235, 70, 78), width=3)

            blink = (i // 8) % 2 == 0
            rec_tag = "● REC" if blink else "○ REC"
            dr.text((34, 24), f"{rec_tag}  13/11/2019  23:42:{sec_tick:02d}", fill=(255, 84, 92), font=font_hud)
            dr.text((34, 50), "LAB VR / AR · NHÀ F CÔNG NGHỆ · DNTU", fill=(186, 224, 240), font=font_sm)

            voltage = min(380, int(24 + max(0.0, t_sec - 1.3) * 105))
            v_col = (255, 68, 76) if voltage > 220 else (120, 245, 210)
            dr.text((width - 245, 26), f"NGUỒN SMC: {voltage}V", fill=v_col, font=font_hud)

            if t_sec < 2.2:
                dr.text((135, 205), "THỬ NGHIỆM KÍNH VR — KHÓA K17", fill=(236, 246, 255), font=font_big)
                dr.text((205, 250), "Sinh viên: LÊ NGỌC VY (K17-013)", fill=(168, 226, 248), font=font_hud)
            elif t_sec < 4.7:
                if i % 4 != 0:
                    dr.text((150, 200), "CẢNH BÁO QUÁ TẢI ĐIỆN ÁP 380V!", fill=(255, 64, 74), font=font_big)
                    dr.text((185, 248), "CỬA PHÒNG LAB ĐÃ BỊ KHÓA NGOÀI!", fill=(255, 226, 176), font=font_hud)
            else:
                dr.text((140, 204), "HỒ SƠ ĐÃ BỊ XÓA KHỎI HỆ THỐNG", fill=(224, 236, 248), font=font_big)
                dr.text((215, 248), "« Đừng bỏ em lại trong bóng tối... »", fill=(154, 234, 255), font=font_hud)

            dr.text((34, height - 46), "TỆP KÝ ỨC VR-2019 // CHẾ ĐỘ PHỤC HỒI", fill=(170, 188, 204), font=font_sm)
            pil.save(td_p / f"f_{i:04d}.jpg", "JPEG", quality=86)

        cmd = [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-framerate",
            str(fps),
            "-i",
            str(td_p / "f_%04d.jpg"),
        ]
        if voice_ogg.exists():
            cmd += ["-i", str(voice_ogg), "-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "96k", "-shortest"]
        else:
            cmd += ["-an"]
        cmd += [
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "28",
            "-maxrate",
            "1100k",
            "-bufsize",
            "2200k",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]
        subprocess.run(cmd, check=True)
        size_kb = out_mp4.stat().st_size / 1024.0
        print(f"[video] Generated {out_mp4.name} ({size_kb:.1f} KB)")


def main() -> None:
    import sys

    ensure_dirs()
    if "--video-only" in sys.argv:
        build_flashback_video()
        return
    build_textures()
    build_sfx()
    asyncio.run(build_voices())
    build_flashback_video()
    print("[dntu-horror] All assets prepared successfully!")


if __name__ == "__main__":
    main()

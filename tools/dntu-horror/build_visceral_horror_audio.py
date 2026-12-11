#!/usr/bin/env python3
"""
Generates 10 visceral jumpscare/poltergeist Ogg SFX, 6 gut-wrenching Vietnamese
edge_tts horror/twist voiceovers, and 2 transparent horror wall decals
(`blood_handprints_decal.webp`, `wall_plea_graffiti.webp`) for the Grand Overhaul
of "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
"""

from __future__ import annotations

import asyncio
import math
import os
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "apps" / "web" / "public" / "dntu-horror"
AUDIO_DIR = OUT_DIR / "audio"
TEX_DIR = OUT_DIR / "textures"
SR = 32000


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for p in (
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


def save_ogg(samples: np.ndarray, out_path: Path, extra_af: str = "") -> None:
    peak = float(np.max(np.abs(samples))) if samples.size else 1.0
    if peak > 1e-6:
        samples = samples / peak * 0.92
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        af = "highpass=f=28,alimiter=limit=0.95"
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
                "4",
                str(out_path),
            ],
            check=True,
        )
    finally:
        wav_path.unlink(missing_ok=True)


def build_visceral_decals() -> None:
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(1311)

    # 1. blood_handprints_decal.webp — RGBA transparent decal with dark crimson hand smears & drips
    img = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    for hx, hy, scale in [(155, 195, 1.0), (355, 235, 0.92)]:
        # Palm smear
        dr.ellipse(
            [hx - int(48 * scale), hy - int(52 * scale), hx + int(48 * scale), hy + int(56 * scale)],
            fill=(96, 8, 12, 220),
        )
        # 5 frantic dragging fingers + long vertical blood drips
        angles = [-0.62, -0.28, 0.0, 0.28, 0.65]
        lengths = [78, 98, 108, 94, 72]
        for ang, flen in zip(angles, lengths):
            fx = hx + int(math.sin(ang) * flen * scale)
            fy = hy - int(math.cos(ang) * flen * scale)
            dr.line([(hx, hy - 18), (fx, fy)], fill=(112, 10, 14, 215), width=int(16 * scale))
            dr.ellipse([fx - 9, fy - 9, fx + 9, fy + 9], fill=(82, 6, 10, 230))
        # Dragging streaks downward
        for s in range(-36, 40, 14):
            drip_len = int(rng.integers(90, 220))
            dr.line(
                [(hx + s, hy + 28), (hx + s + int(rng.integers(-8, 9)), hy + 28 + drip_len)],
                fill=(78, 5, 8, 190),
                width=int(rng.integers(4, 11)),
            )
    img = img.filter(ImageFilter.GaussianBlur(radius=1.6))
    img.save(TEX_DIR / "blood_handprints_decal.webp", "WEBP", quality=86)

    # 2. wall_plea_graffiti.webp — RGBA transparent frantic Vietnamese scrawled blood/chalk pleas
    g_img = Image.new("RGBA", (768, 384), (0, 0, 0, 0))
    gd = ImageDraw.Draw(g_img)
    f1 = load_font(44)
    f2 = load_font(30)
    f3 = load_font(26)
    # Scratchy distressed lines
    for _ in range(28):
        x0 = int(rng.integers(20, 740))
        y0 = int(rng.integers(20, 350))
        gd.line([(x0, y0), (x0 + int(rng.integers(-45, 45)), y0 + int(rng.integers(25, 95)))], fill=(125, 14, 18, 130), width=3)
    gd.text((38, 36), "QUÂN ƠI MỞ CỬA CHO EM!", fill=(168, 18, 24, 238), font=f1)
    gd.text((52, 118), "ĐỪNG ĐIỂM DANH TÊN TÔI — K17-013", fill=(226, 218, 198, 220), font=f2)
    gd.text((44, 186), "ĐÊM RẰM 13/11/2019 · LỄ THẾ MẠNG", fill=(150, 16, 20, 225), font=f2)
    gd.text((64, 258), "ĐỪNG NHÌN VÀO GƯƠNG SAU 00H00", fill=(210, 42, 48, 215), font=f3)
    g_img = g_img.filter(ImageFilter.GaussianBlur(radius=0.7))
    g_img.save(TEX_DIR / "wall_plea_graffiti.webp", "WEBP", quality=86)
    print("[decals] Generated blood_handprints_decal.webp & wall_plea_graffiti.webp")


def build_visceral_sfx() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(201913)

    # 1. scare_shriek_violent.ogg — terrifying multi-formant ghost shriek + sub-bass impact
    t = np.linspace(0, 1.85, int(SR * 1.85), endpoint=False)
    env = np.minimum(t / 0.015, 1.0) * np.exp(-1.55 * t)
    vib = 28.0 * np.sin(2 * math.pi * 17.0 * t)
    f_glide = 1420 + 620 * np.exp(-3.2 * t) - 240 * t + vib
    ph = 2 * math.pi * np.cumsum(f_glide) / SR
    shriek = (
        0.55 * np.sin(ph)
        + 0.38 * np.sin(1.97 * ph + 0.4)
        + 0.28 * np.sin(3.04 * ph)
        + 0.35 * rng.normal(0, 1, t.size)
    ) * env
    sub_hit = 0.95 * np.sin(2 * math.pi * (125 * np.exp(-9 * t) + 34) * t) * np.exp(-4.2 * t)
    save_ogg(np.tanh((shriek + sub_hit) * 1.8), AUDIO_DIR / "scare_shriek_violent.ogg", "aecho=0.8:0.7:55:0.32")

    # 2. scare_neck_snap.ogg — crisp wet bone crack + low thud
    t = np.linspace(0, 0.95, int(SR * 0.95), endpoint=False)
    snap = np.zeros_like(t)
    for hit, f0, amp in [(0.02, 1850, 1.0), (0.075, 2420, 0.85), (0.14, 920, 0.65)]:
        m = (t >= hit) & (t < hit + 0.09)
        dt = t[m] - hit
        snap[m] += amp * (rng.normal(0, 1, dt.size) * 0.8 + np.sin(2 * math.pi * f0 * dt)) * np.exp(-75 * dt)
    thud = 0.6 * np.sin(2 * math.pi * 64 * t) * np.exp(-12 * t)
    save_ogg(snap + thud, AUDIO_DIR / "scare_neck_snap.ogg")

    # 3. scare_glass_slam.ogg — heavy double palm slam on glass + sharp glass crack
    t = np.linspace(0, 1.4, int(SR * 1.4), endpoint=False)
    slam = 0.95 * np.sin(2 * math.pi * (155 * np.exp(-14 * t) + 48) * t) * np.exp(-6.5 * t)
    crack = np.zeros_like(t)
    for hit in (0.015, 0.06, 0.19):
        m = (t >= hit) & (t < hit + 0.16)
        dt = t[m] - hit
        crack[m] += (0.7 * rng.normal(0, 1, dt.size) + 0.5 * np.sin(2 * math.pi * 3400 * dt)) * np.exp(-38 * dt)
    save_ogg(slam + crack, AUDIO_DIR / "scare_glass_slam.ogg", "aecho=0.8:0.6:85:0.3")

    # 4. scare_fluorescent_pop.ogg — electric arc sizzle + bulb glass pop + dying hum
    t = np.linspace(0, 1.6, int(SR * 1.6), endpoint=False)
    arc = rng.normal(0, 0.65, t.size) * (t < 0.24).astype(np.float32) * (0.5 + 0.5 * np.sin(2 * math.pi * 100 * t))
    pop_m = (t >= 0.22) & (t < 0.42)
    dt = t[pop_m] - 0.22
    arc[pop_m] += (1.1 * rng.normal(0, 1, dt.size) + 0.8 * np.sin(2 * math.pi * 2100 * dt)) * np.exp(-32 * dt)
    hum = 0.28 * np.sin(2 * math.pi * 100 * t) * np.exp(-2.4 * t)
    save_ogg(arc + hum, AUDIO_DIR / "scare_fluorescent_pop.ogg")

    # 5. scare_locker_burst.ogg — violent sheet-metal cabinet slam + metallic ring
    t = np.linspace(0, 1.7, int(SR * 1.7), endpoint=False)
    metal = (
        0.75 * rng.normal(0, 1, t.size) * np.exp(-16 * t)
        + 0.6 * np.sin(2 * math.pi * 312 * t) * np.exp(-3.8 * t)
        + 0.45 * np.sin(2 * math.pi * 784 * t) * np.exp(-4.5 * t)
        + 0.35 * np.sin(2 * math.pi * 1340 * t) * np.exp(-6.0 * t)
    )
    save_ogg(np.tanh(metal * 1.9), AUDIO_DIR / "scare_locker_burst.ogg", "aecho=0.8:0.75:110:0.4")

    # 6. scare_ghost_call_ring.ogg — warped detuned phone ringtone melting into static
    t = np.linspace(0, 2.4, int(SR * 2.4), endpoint=False)
    bend = 1.0 - 0.16 * (t / 2.4) + 0.035 * np.sin(2 * math.pi * 6.5 * t)
    gate = ((np.sin(2 * math.pi * 3.2 * t) > -0.2)).astype(np.float32)
    ring = gate * (
        0.5 * np.sin(2 * math.pi * 880 * t * bend)
        + 0.4 * np.sin(2 * math.pi * 1108.7 * t * bend)
    )
    ring += rng.normal(0, 0.12 * (t / 2.4), t.size)
    save_ogg(ring, AUDIO_DIR / "scare_ghost_call_ring.ogg", "highpass=f=300,lowpass=f=3400")

    # 7. scare_chant_ritual.ogg — hollow wooden temple block (mõ) + low ritual drone
    t = np.linspace(0, 3.2, int(SR * 3.2), endpoint=False)
    drone = 0.28 * np.sin(2 * math.pi * 73.4 * t) + 0.18 * np.sin(2 * math.pi * 110.0 * t)
    knocks = np.zeros_like(t)
    for kt in (0.15, 0.95, 1.75, 2.55):
        m = (t >= kt) & (t < kt + 0.25)
        dt = t[m] - kt
        knocks[m] += (0.85 * np.sin(2 * math.pi * 590 * dt) + 0.4 * np.sin(2 * math.pi * 910 * dt)) * np.exp(-24 * dt)
    save_ogg(drone + knocks, AUDIO_DIR / "scare_chant_ritual.ogg", "aecho=0.8:0.75:190:0.48")

    # 8. scare_sub_drop.ogg — massive horror sub-bass dread drop (95Hz -> 24Hz)
    t = np.linspace(0, 2.6, int(SR * 2.6), endpoint=False)
    f_drop = 24 + 74 * np.exp(-1.4 * t)
    ph = 2 * math.pi * np.cumsum(f_drop) / SR
    sub = 0.92 * np.sin(ph) * np.minimum(t / 0.04, 1.0) * np.exp(-0.65 * t)
    scrape = 0.22 * np.sin(2 * math.pi * 1790 * t + 8 * np.sin(2 * math.pi * 3.5 * t)) * np.exp(-1.8 * t)
    save_ogg(sub + scrape, AUDIO_DIR / "scare_sub_drop.ogg")

    # 9. scare_mirror_sting.ogg — piercing dissonant waterphone / violin horror cluster sting
    t = np.linspace(0, 2.1, int(SR * 2.1), endpoint=False)
    env = np.minimum(t / 0.02, 1.0) * np.exp(-1.35 * t)
    cluster = np.zeros_like(t)
    for f in (1244.5, 1318.5, 1396.9, 1975.5, 2093.0):
        cluster += 0.24 * np.sin(2 * math.pi * f * t + 3 * np.sin(2 * math.pi * 9 * t))
    save_ogg(cluster * env, AUDIO_DIR / "scare_mirror_sting.ogg", "aecho=0.8:0.7:130:0.45")

    # 10. scare_chair_crash.ogg — chaotic poltergeist chairs & metal trays crashing
    t = np.linspace(0, 2.0, int(SR * 2.0), endpoint=False)
    crash = np.zeros_like(t)
    for hit, freq in [(0.02, 190), (0.14, 420), (0.29, 260), (0.48, 680), (0.71, 310)]:
        m = (t >= hit) & (t < hit + 0.35)
        dt = t[m] - hit
        crash[m] += (0.75 * rng.normal(0, 1, dt.size) + 0.65 * np.sin(2 * math.pi * freq * dt)) * np.exp(-14 * dt)
    save_ogg(np.tanh(crash * 1.7), AUDIO_DIR / "scare_chair_crash.ogg", "aecho=0.8:0.7:95:0.35")
    print("[audio] Generated 10 visceral jumpscare & poltergeist Ogg SFX")


TWIST_VOICES: list[tuple[str, str, str, str]] = [
    (
        "vo_vy_door_plea",
        "vi-VN-HoaiMyNeural",
        "+6%",
        "Quân ơi! Mở cửa phòng Lab cho em! Khói nhang làm em không thở được... Sao anh lại cài thanh sắt khóa ngoài vậy Quân ơi?!",
    ),
    (
        "vo_vy_ghost_call",
        "vi-VN-HoaiMyNeural",
        "-14%",
        "Anh quên đêm rằm tháng mười rồi sao Minh Quân? Cuốn sổ điểm danh đỏ... vẫn còn nguyên dấu tay của anh đấy...",
    ),
    (
        "vo_pa_rollcall_k17",
        "vi-VN-NamMinhNeural",
        "-12%",
        "Điểm danh lễ thế mạng Học Kỳ Thứ Mười Ba. Lê Ngọc Vy, mã K17 không một ba: Tử nạn. Trần Minh Quân, trợ giảng khóa cửa: Có mặt!",
    ),
    (
        "vo_linh_sister_reveal",
        "vi-VN-HoaiMyNeural",
        "-4%",
        "Em không phải đàn em tình cờ lạc vào trường đâu anh Quân. Tên thật của em là Lê Khánh Linh... em gái ruột của chị Ngọc Vy!",
    ),
    (
        "vo_ritual_whisper",
        "vi-VN-HoaiMyNeural",
        "-16%",
        "Mười ba nén nhang trầm... bùa chu sa khóa chặt cửa kính... một linh hồn ở lại gánh hạn cho cả khóa...",
    ),
    (
        "vo_khai_cult",
        "vi-VN-NamMinhNeural",
        "-6%",
        "Đừng giả vờ vô tội nữa Minh Quân! Chính tay em đã chốt cửa phòng thực tế ảo đêm đó để đổi lấy tấm bằng tốt nghiệp mà!",
    ),
]


async def synth_twist_voices() -> None:
    import edge_tts

    ok = 0
    for vid, vname, rate, text in TWIST_VOICES:
        out_ogg = AUDIO_DIR / f"{vid}.ogg"
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
            mp3_path = Path(tf.name)
        try:
            comm = edge_tts.Communicate(text=text, voice=vname, rate=rate)
            await comm.save(str(mp3_path))
            af = "highpass=f=240,lowpass=f=3700,acompressor=threshold=-18dB:ratio=3.5,aecho=0.8:0.6:65:0.28"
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
                    "4",
                    str(out_ogg),
                ],
                check=True,
            )
            ok += 1
        except Exception as exc:  # noqa: BLE001
            print(f"[voice] WARN {vid}: {exc}")
        finally:
            mp3_path.unlink(missing_ok=True)
    print(f"[voice] Generated {ok}/{len(TWIST_VOICES)} twist horror voiceovers")


def main() -> None:
    build_visceral_decals()
    build_visceral_sfx()
    asyncio.run(synth_twist_voices())
    print("[dntu-horror] Visceral audio, twist voiceovers & blood decals ready!")


if __name__ == "__main__":
    main()

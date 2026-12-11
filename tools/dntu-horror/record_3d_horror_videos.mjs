#!/usr/bin/env node
/**
 * Records 3 REAL Full-Motion 24 FPS 3D WebGL-Rendered VHS/CCTV Horror Videos
 * directly from the live overhauled 3D DNTU Horror rooms, altars & monsters:
 *   1. `apps/web/public/dntu-horror/video/vr-memory-2019.mp4` (Nhà F VR Lab night 13/11/2019)
 *   2. `apps/web/public/dntu-horror/video/ritual-altar-2019.mp4` (Khối B Midnight Ritual Altar)
 *   3. `apps/web/public/dntu-horror/video/ktx-curfew-cctv.mp4` (KTX Khối D 00:00 Curfew CCTV)
 *
 * Uses live Three.js 3D camera motion, handheld breathing/shake, moving 3D actors,
 * poltergeist red arc flickers, and sudden monster lunges into the lens — ZERO static slideshows!
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const VIDEO_DIR = path.join(REPO_ROOT, 'apps/web/public/dntu-horror/video');
const AUDIO_DIR = path.join(REPO_ROOT, 'apps/web/public/dntu-horror/audio');
const PORT = 4189;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const webReq = createRequire(path.join(REPO_ROOT, 'apps/web/package.json'));
const { chromium } = webReq('@playwright/test');

async function waitForHttp(url, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function startPreviewServer() {
  return spawn(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    [
      '--filter',
      '@cozy/web',
      'exec',
      'vite',
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--strictPort',
    ],
    { cwd: REPO_ROOT, stdio: 'pipe', shell: process.platform === 'win32' },
  );
}

async function waitFrames(page, count = 10) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => {
          i += 1;
          if (i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );
}

async function recordClip(page, spec) {
  const fps = 24;
  const totalFrames = Math.round(spec.durationSec * fps);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `dntu-vid-${spec.name}-`));

  try {
    await spec.setup(page);
    await waitFrames(page, 18);

    for (let i = 0; i < totalFrames; i++) {
      const t = i / fps;
      const u = i / Math.max(1, totalFrames - 1);
      await spec.stepFrame(page, t, u);
      await waitFrames(page, 2);
      const framePath = path.join(tmpDir, `f_${String(i).padStart(4, '0')}.jpg`);
      await page.screenshot({ path: framePath, type: 'jpeg', quality: 86 });
    }

    const outMp4 = path.join(VIDEO_DIR, `${spec.name}.mp4`);
    const voicePath = path.join(AUDIO_DIR, spec.voiceFile);
    const vf = [
      'scale=854:480',
      'eq=contrast=1.22:brightness=0.04:saturation=0.86',
      'chromashift=cbh=3:crh=-3',
      'drawbox=x=16:y=16:w=822:h=448:color=red@0.28:t=2',
      `drawtext=text='${spec.hudTag}':x=30:y=432:fontsize=19:fontcolor=0xff6b75`,
    ].join(',');

    const args = [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      String(fps),
      '-i',
      path.join(tmpDir, 'f_%04d.jpg'),
    ];
    if (fs.existsSync(voicePath)) {
      args.push('-i', voicePath, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '96k', '-shortest');
    } else {
      args.push('-an');
    }
    args.push(
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '27',
      '-maxrate',
      '1400k',
      '-bufsize',
      '2800k',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outMp4,
    );

    execFileSync('ffmpeg', args, { stdio: 'inherit' });
    const kb = (fs.statSync(outMp4).size / 1024).toFixed(1);
    console.log(
      `[video] Recorded real 3D motion clip ${spec.name}.mp4 (${kb} KB, ${totalFrames} frames @ ${fps}fps)`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  const server = startPreviewServer();

  try {
    await waitForHttp(`${BASE_URL}/tour-dntu/manifest.json`);
    const browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=d3d11',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });

    const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
    const page = await context.newPage();

    await page.goto(`${BASE_URL}/horror/dntu?preview=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.dntu-slot-card', { timeout: 15_000 });
    await page.locator('.dntu-slot-card').first().locator('button.dntu-btn-primary').click();
    await page.waitForFunction(() => Boolean(window.__DNTU_HORROR_DEBUG__), { timeout: 25_000 });
    await page.evaluate(() => {
      window.__DNTU_HORROR_DEBUG__.skipCutscene();
      window.__DNTU_HORROR_DEBUG__.setPhoneVmVisible?.(false);
      window.__DNTU_HORROR_DEBUG__.setCamcorderCleanView?.(true);
      window.__DNTU_HORROR_DEBUG__.setScaresEnabled?.(false);
    });

    // Hide HUD chrome during raw camcorder recording so video looks 100% authentic diegetic footage!
    await page.addStyleTag({
      content: `.dntu-hud-layer, .dntu-scare-hud-root, .dntu-cutscene-layer, .dntu-transition-curtain { display: none !important; }`,
    });

    // CLIP 1: vr-memory-2019.mp4 — Nhà F VR Lab 13/11/2019 Camcorder Flashback!
    await recordClip(page, {
      name: 'vr-memory-2019',
      durationSec: 5.5,
      hudTag: '13-11-2019 23\\:42  LAB VR NHA F - K17-013',
      voiceFile: 'vo_vy_door_plea.ogg',
      setup: async (p) => {
        await p.evaluate(async () => {
          const d = window.__DNTU_HORROR_DEBUG__;
          d.skipCutscene();
          await d.setQuest('q11_nha_f_3d_key');
          await d.teleport('nt-nha-f', { x: 5.2, y: 0, z: 20.0, yaw: 0.25, pitch: -0.02 });
          d.setFlashlight(true, false);
        });
      },
      stepFrame: async (p, t, u) => {
        await p.evaluate(
          ({ tSec, prog }) => {
            const d = window.__DNTU_HORROR_DEBUG__;
            const panic = prog > 0.58 ? (prog - 0.58) * 2.4 : 0.15;
            const shakeYaw = Math.sin(tSec * 14) * 0.035 * (1 + panic * 3);
            const shakePitch = Math.cos(tSec * 19) * 0.025 * (1 + panic * 3);
            // Camcorder pans across VR Lab memorial altar & slumped VR chair, then VR puppet lunges!
            const x = 4.6 + Math.sin(tSec * 1.3) * 0.7;
            const z = 19.8 + prog * 3.4;
            d.setPoseDirect?.(x, 0, z, 0.28 + prog * 0.35 + shakeYaw, -0.03 + shakePitch);
            if (prog > 0.56 && prog < 0.63) {
              d.triggerPoltergeistNow?.();
            }
            if (prog > 0.8) {
              d.triggerLungeNow?.('entity_vr_hollow', 1.4);
            }
          },
          { tSec: t, prog: u },
        );
      },
    });

    // CLIP 2: ritual-altar-2019.mp4 — Khối B Midnight Folk Ritual & Porcelain Effigy!
    await recordClip(page, {
      name: 'ritual-altar-2019',
      durationSec: 5.0,
      hudTag: '13-11-2019 23\\:15  NGHI THUC QUAN LAC AM - KHOI B',
      voiceFile: 'vo_ritual_whisper.ogg',
      setup: async (p) => {
        await p.evaluate(async () => {
          const d = window.__DNTU_HORROR_DEBUG__;
          d.skipCutscene();
          await d.setQuest('q13_khoi_b_bar_suite');
          d.setWeather('red_storm');
          await d.teleport('nt-khoi-b', { x: 17.8, y: 0, z: 5.4, yaw: 0.04, pitch: -0.04 });
          d.setCamcorderCleanView?.(true);
          d.setFlashlight(true, false);
        });
      },
      stepFrame: async (p, t, u) => {
        await p.evaluate(
          ({ tSec, prog }) => {
            const d = window.__DNTU_HORROR_DEBUG__;
            const x = 17.8 + Math.sin(tSec * 1.4) * 0.42;
            const z = 5.4 - prog * 2.1;
            const yaw = 0.02 + Math.sin(tSec * 1.8) * 0.16 + Math.sin(tSec * 17) * 0.02;
            const pitch = -0.04 + Math.cos(tSec * 13) * 0.02;
            d.setPoseDirect?.(x, 0, z, yaw, pitch);
            if (prog > 0.45) d.setCursedPortraitNow?.(true);
            if (prog > 0.78) d.triggerLungeNow?.('entity_faceless_guest', 1.4);
          },
          { tSec: t, prog: u },
        );
      },
    });

    // CLIP 3: ktx-curfew-cctv.mp4 — KTX Khối D Tầng 2 00:00 Curfew CCTV!
    await recordClip(page, {
      name: 'ktx-curfew-cctv',
      durationSec: 5.0,
      hudTag: 'CAM-04  KTX KHOI D TANG 2 - 00\\:00 GIOI NGHIEM',
      voiceFile: 'vo_pa_rollcall_k17.ogg',
      setup: async (p) => {
        await p.evaluate(async () => {
          const d = window.__DNTU_HORROR_DEBUG__;
          d.skipCutscene();
          await d.setQuest('q15_ktx_dorm_curfew');
          d.setWeather('red_storm');
          await d.teleport('nt-ktx-d', { x: 9.2, y: 3.6, z: 13.6, yaw: 0.25, pitch: -0.08 });
          d.setCamcorderCleanView?.(true);
          d.setFlashlight(true, false);
        });
      },
      stepFrame: async (p, t, u) => {
        await p.evaluate(
          ({ tSec, prog }) => {
            const d = window.__DNTU_HORROR_DEBUG__;
            // High-mounted security CCTV slow pan across T2 bunk beds + sudden violent static jolt when Red Proctor lunges!
            const pan = 0.25 + Math.sin(tSec * 1.1) * 0.34;
            const jolt = prog > 0.74 ? Math.sin(tSec * 38) * 0.11 : 0;
            d.setPoseDirect?.(9.2, 4.05, 13.6 - prog * 2.0, pan + jolt, -0.1 + jolt * 0.5);
            if (prog > 0.45 && prog < 0.52) d.triggerPoltergeistNow?.();
            if (prog > 0.78) d.triggerLungeNow?.('entity_red_proctor', 1.4);
          },
          { tSec: t, prog: u },
        );
      },
    });

    await browser.close();
    console.log('✅ Recorded all 3 full-motion 3D WebGL horror videos!');
  } finally {
    if (process.platform === 'win32' && server.pid) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
        killer.on('close', resolve);
        killer.on('error', resolve);
      });
    } else {
      server.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error('❌ Video recording failed:', err);
  process.exit(1);
});

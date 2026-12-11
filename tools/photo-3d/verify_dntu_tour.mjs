#!/usr/bin/env node
/**
 * DNTU 3D Outdoor Campus (`/tour/dntu`) — Automated Visual Capture,
 * Continuous Walkthrough, Collision, Gate Animation & Performance Budget Verifier.
 *
 * Usage:
 *   node tools/photo-3d/verify_dntu_tour.mjs [--preview] [--shots-dir .shots/dntu-3d]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps/web');
const PUBLIC_DNTU_DIR = path.join(WEB_DIR, 'public/tour-dntu');
const MANIFEST_PATH = path.join(PUBLIC_DNTU_DIR, 'manifest.json');

const cliArgs = process.argv.slice(2);
function getArg(name, fallback = '') {
  const eq = `--${name}=`;
  const hit = cliArgs.find((a) => a.startsWith(eq));
  if (hit) return hit.slice(eq.length);
  const idx = cliArgs.indexOf(`--${name}`);
  return idx >= 0 && cliArgs[idx + 1] ? cliArgs[idx + 1] : fallback;
}
const hasFlag = (name) => cliArgs.includes(`--${name}`);

const USE_PREVIEW = hasFlag('preview');
const SHOTS_DIR = path.resolve(REPO_ROOT, getArg('shots-dir', '.shots/dntu-3d'));
const PORT = Number(getArg('port', USE_PREVIEW ? '4179' : '5179'));

const MAX_DRAW_CALLS = 100;
const MAX_TRIANGLES = 100_000;

async function waitForHttp(url, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for server at ${url}`);
}

async function startLocalServer() {
  const mode = USE_PREVIEW ? 'preview' : 'dev';
  const viteArgs = [
    '--filter',
    '@cozy/web',
    'exec',
    'vite',
    ...(mode === 'preview' ? ['preview'] : []),
    '--host',
    '127.0.0.1',
    '--port',
    String(PORT),
    '--strictPort',
  ];

  const child = spawn('pnpm', viteArgs, {
    cwd: REPO_ROOT,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let outBuf = '';
  child.stdout.on('data', (c) => {
    outBuf += c.toString();
  });
  child.stderr.on('data', (c) => {
    outBuf += c.toString();
  });

  const baseUrl = `http://127.0.0.1:${PORT}`;
  try {
    await waitForHttp(`${baseUrl}/tour-dntu/manifest.json`, 45_000);
  } catch (err) {
    child.kill();
    throw new Error(`Failed to start Vite (${mode}) at ${baseUrl}: ${err.message}\n${outBuf}`);
  }

  const stop = async () => {
    if (process.platform === 'win32' && child.pid) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        killer.on('close', resolve);
        killer.on('error', resolve);
      });
    } else {
      child.kill('SIGTERM');
    }
  };
  return { baseUrl, stop, mode };
}

async function launchWebglBrowser(chromium) {
  const attempts = [
    {
      label: 'chrome-angle-d3d11',
      options: {
        channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
        headless: true,
        args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'],
      },
    },
    {
      label: 'chrome-angle-swiftshader',
      options: {
        channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
        headless: true,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
      },
    },
  ];

  let lastErr;
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.options);
      const testPage = await browser.newPage();
      const glInfo = await testPage.evaluate(() => {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (!gl) return { ok: false };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        return {
          ok: true,
          version: gl.getParameter(gl.VERSION),
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        };
      });
      await testPage.close();
      if (glInfo.ok) return { browser, backend: attempt.label, glInfo };
      await browser.close();
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Could not launch Chromium WebGL: ${lastErr?.message ?? 'unknown'}`);
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const webReq = createRequire(path.join(WEB_DIR, 'package.json'));
  const { chromium } = webReq('@playwright/test');

  const server = await startLocalServer();
  const { browser, backend, glInfo } = await launchWebglBrowser(chromium);

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    const tourUrl = `${server.baseUrl}/tour/dntu?from=game&room=cong-chinh&debug=1`;
    await page.goto(tourUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__TOUR_DEBUG__), { timeout: 25_000 });
    await page.evaluate(async () => {
      await window.__TOUR_DEBUG__.waitForLoaded();
      window.__TOUR_DEBUG__.renderFrame();
    });
    await page.waitForTimeout(350);

    // 00. Welcome Overlay
    await page.screenshot({ path: path.join(SHOTS_DIR, '00_welcome.png') });
    await page.click('[data-testid="tour-start-btn"]');
    await page.waitForTimeout(250);

    // Measure live FPS over ~1.1s
    await page.waitForTimeout(1100);
    const initialState = await page.evaluate(() => ({
      state: window.__TOUR_DEBUG__.getState(),
      doorsClosed: window.__TOUR_DEBUG__.getDoors(),
    }));

    // 01. Front Gate closed from Nguyen Khuyen St (with live ?debug=1 performance HUD)
    await page.evaluate(() => {
      window.__TOUR_DEBUG__.setPose({ x: 48.0, y: 0.0, z: 198.4, yaw: 0.0, pitch: 0.05, fov: 72 });
    });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(SHOTS_DIR, '01_cong_chinh_closed_debug.png') });

    // Switch to clean player-facing view (no ?debug=1 telemetry box) for crisp magazine screenshots
    await page.goto(`${server.baseUrl}/tour/dntu?from=game&room=cong-chinh`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__TOUR_DEBUG__), { timeout: 25_000 });
    await page.evaluate(async () => {
      await window.__TOUR_DEBUG__.waitForLoaded();
      window.__TOUR_DEBUG__.renderFrame();
    });
    await page.click('[data-testid="tour-start-btn"]');
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      window.__TOUR_DEBUG__.setPose({ x: 48.0, y: 0.0, z: 198.4, yaw: 0.0, pitch: 0.05, fov: 72 });
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(SHOTS_DIR, '01_cong_chinh_closed.png') });

    // Walk forward up to Gate 1 & verify automatic gate opening + walking around real DNTU sandstone wall through Khu A archway into San Nhac Nuoc!
    const walkResult = await page.evaluate(() => {
      const dbg = window.__TOUR_DEBUG__;
      // Walk North from z=198.4 through Gate 1 (z=184.5) into forecourt right before sandstone wall (z~180)
      const stepGate = dbg.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 60 });
      const doorsOpen = dbg.getDoors();
      // Sweep cleanly around left side of the real sandstone DNTU entrance wall (X: 43.1..52.9, Z: 175.9..177.5)
      dbg.stepMove({ right: -1, sprint: true, dt: 1 / 30, steps: 26 });
      dbg.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 32 });
      dbg.stepMove({ right: 1, sprint: true, dt: 1 / 30, steps: 22 });
      // Continue straight North through Khu A red archway into San Nhac Nuoc (z~157)
      const stepCourt = dbg.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 75 });
      return { stepGate, doorsOpen, stepCourt };
    });

    // 02. Inside Open Gate 1 looking straight at real Sandstone Wall ("ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI") + 3 Flagpoles + Khu A!
    await page.evaluate(() => {
      window.__TOUR_DEBUG__.setPose({ x: 48.0, y: 0.0, z: 185.8, yaw: 0.0, pitch: 0.05, fov: 68 });
    });
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(SHOTS_DIR, '02_cong_chinh_open.png') });

    // Capture all scenic viewpoints cleanly (with clean HUD — no debug box clutter for PDF-grade shots!)
    const shots = [
      {
        file: '03_khu_a_san_nhac_nuoc.png',
        pose: { x: 48.0, y: 0.0, z: 160.5, yaw: 0.0, pitch: 0.06, fov: 70 },
      },
      {
        file: '04_dai_lo_trung_tam.png',
        pose: { x: 90.2, y: 0.0, z: 152.0, yaw: 0.0, pitch: 0.05, fov: 70 },
      },
      {
        file: '05_san_tennis_cong2.png',
        pose: { x: 96.8, y: 0.0, z: 168.5, yaw: -1.52, pitch: 0.02, fov: 70 },
      },
      {
        file: '06_ho_boi_paradise.png',
        pose: { x: 103.5, y: 0.0, z: 149.2, yaw: -0.56, pitch: 0.02, fov: 70 },
      },
      {
        file: '07_cong_vien_sang_tao.png',
        pose: { x: 103.5, y: 0.0, z: 88.5, yaw: -1.42, pitch: 0.04, fov: 70 },
      },
      {
        file: '08_nha_f_va_hem_co.png',
        pose: { x: 104.5, y: 0.0, z: 69.5, yaw: 0.18, pitch: 0.16, fov: 70 },
      },
      {
        file: '09_trung_tam_tich_hop_g.png',
        pose: { x: 116.5, y: 0.0, z: 68.0, yaw: -0.34, pitch: 0.16, fov: 70 },
      },
      {
        file: '10_thu_vien_c_khoi_b.png',
        pose: { x: 54.0, y: 0.0, z: 116.4, yaw: 0.14, pitch: 0.08, fov: 70 },
      },
      {
        file: '11_cong_vien_san_khau.png',
        pose: { x: 71.8, y: 0.0, z: 96.5, yaw: 0.04, pitch: 0.05, fov: 72 },
      },
      { file: '12_san_bong_da_e.png', pose: { x: 65.0, y: 0.0, z: 54.0, yaw: 0.0, pitch: 0.02, fov: 72 } },
      {
        file: '13_ky_tuc_xa_bong_ro.png',
        pose: { x: 24.0, y: 0.0, z: 55.5, yaw: 0.0, pitch: 0.13, fov: 70 },
      },
      // High oblique Flycam overview matching 360campus Flycam Tam Cao angle!
      {
        file: '14_aerial_overview.png',
        pose: { x: 145.0, y: 92.0, z: 210.0, yaw: 0.56, pitch: -0.66, fov: 62 },
      },
      {
        file: '15_aerial_topdown.png',
        pose: { x: 68.0, y: 138.0, z: 125.0, yaw: 0.0, pitch: -1.35, fov: 68 },
      },
    ];

    for (const s of shots) {
      await page.evaluate((pose) => {
        window.__TOUR_DEBUG__.setPose(pose);
      }, s.pose);
      await page.waitForTimeout(140);
      await page.screenshot({ path: path.join(SHOTS_DIR, s.file) });
    }

    // Open Zone Picker Drawer via keyboard shortcut `KeyM` (works cleanly even when PointerLock is active!)
    await page.evaluate(() => {
      window.__TOUR_DEBUG__.setPose({ x: 48.0, y: 0.0, z: 160.5, yaw: 0.0, pitch: 0.05, fov: 68 });
    });
    await page.keyboard.press('KeyM');
    await page.waitForSelector('[data-testid="tour-room-drawer"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS_DIR, '16_zone_picker_hud.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Collision test against Khu A South wall (walking straight into solid wall at x=30, z=174.2 -> -Z)
    const collisionTest = await page.evaluate(() => {
      const dbg = window.__TOUR_DEBUG__;
      dbg.setPose({ x: 30.0, y: 0.0, z: 175.0, yaw: 0.0, pitch: 0.0, fov: 68 });
      const res = dbg.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 40 });
      return res;
    });

    const summary = {
      backend,
      glInfo,
      zones: manifest.floors[0].rooms.length,
      telemetry: initialState.state,
      gate1ClosedAngle: initialState.doorsClosed.find((d) => d.id === 'gate1_left_leaf')?.openness ?? -1,
      gate1OpenAfterApproach: walkResult.doorsOpen.find((d) => d.id === 'gate1_left_leaf')?.openness ?? -1,
      walkthrough: {
        afterGate: walkResult.stepGate,
        inSanNhacNuoc: walkResult.stepCourt,
      },
      collisionStopZ: collisionTest.z,
      consoleErrors,
      pageErrors,
      failedRequests,
      pass:
        consoleErrors.length === 0 &&
        pageErrors.length === 0 &&
        failedRequests.length === 0 &&
        initialState.state.drawCalls < MAX_DRAW_CALLS &&
        initialState.state.triangles < MAX_TRIANGLES &&
        walkResult.stepCourt.roomId === 'san-nhac-nuoc' &&
        collisionTest.z >= 173.1,
    };

    fs.writeFileSync(path.join(SHOTS_DIR, 'verify_summary.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.pass) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

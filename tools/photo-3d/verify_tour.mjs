#!/usr/bin/env node
/**
 * Cozy Compute `/tour` 3D Photo-Based Building Tour — Automated Visual QA,
 * Full-Route Walkthrough, Collision & Performance Budget Verifier.
 *
 * Usage:
 *   node tools/photo-3d/verify_tour.mjs [--url http://127.0.0.1:4175] [--preview] [--shots-dir .shots/tour]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps/web');
const PUBLIC_TOUR_DIR = path.join(WEB_DIR, 'public/tour');
const MANIFEST_PATH = path.join(PUBLIC_TOUR_DIR, 'manifest.json');
const BLUEPRINT_PATH = path.join(REPO_ROOT, 'tools/photo-3d/blueprint_spec.json');

const cliArgs = process.argv.slice(2);
function getArg(name, fallback = '') {
  const eq = `--${name}=`;
  const hit = cliArgs.find((a) => a.startsWith(eq));
  if (hit) return hit.slice(eq.length);
  const idx = cliArgs.indexOf(`--${name}`);
  return idx >= 0 && cliArgs[idx + 1] ? cliArgs[idx + 1] : fallback;
}
const hasFlag = (name) => cliArgs.includes(`--${name}`);

const PROVIDED_URL = getArg('url', '');
const USE_PREVIEW = hasFlag('preview');
const SHOTS_DIR = path.resolve(REPO_ROOT, getArg('shots-dir', '.shots/tour'));
const RAW_DIR = path.join(SHOTS_DIR, '_raw');
const PORT = Number(getArg('port', USE_PREVIEW ? '4175' : '5175'));

const MAX_DRAW_CALLS = 100;
const MAX_TRIANGLES = 100_000;
const MAX_TEXTURE_DIM = 2048;
const MAX_ROOM_BYTES = 8 * 1024 * 1024;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function readWebpDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  if (chunk === 'VP8 ') {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff,
    };
  }
  return null;
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function auditAssets(manifest) {
  const issues = [];
  const allTourFiles = walkFiles(PUBLIC_TOUR_DIR);
  const textureAudit = [];
  let totalTextureBytes = 0;

  for (const file of allTourFiles) {
    const rel = path.relative(PUBLIC_TOUR_DIR, file).replaceAll('\\', '/');
    if (rel === 'manifest.json') continue;
    const ext = path.extname(file).toLowerCase();
    const sizeBytes = fs.statSync(file).size;
    if (ext === '.webp') {
      totalTextureBytes += sizeBytes;
      const dims = readWebpDimensions(file);
      if (!dims) {
        issues.push(`Không đọc được kích thước WebP: ${rel}`);
      } else if (dims.width > MAX_TEXTURE_DIM || dims.height > MAX_TEXTURE_DIM) {
        issues.push(`Texture vượt quá 2048px (${dims.width}x${dims.height}): ${rel}`);
      }
      textureAudit.push({
        path: `/tour/${rel}`,
        width: dims?.width ?? 0,
        height: dims?.height ?? 0,
        bytes: sizeBytes,
        kb: Number((sizeBytes / 1024).toFixed(1)),
      });
    } else if (['.png', '.jpg', '.jpeg'].includes(ext)) {
      issues.push(`Texture chưa chuyển sang WebP: ${rel}`);
    }
  }

  const roomBudgets = [];
  for (const floor of manifest.floors) {
    for (const room of floor.rooms) {
      const urls = new Set();
      if (room.atlas) urls.add(room.atlas);
      for (const m of room.meshes ?? []) {
        if (m.texture) urls.add(m.texture);
      }
      for (const c of room.cutouts ?? []) {
        if (c.texture) urls.add(c.texture);
      }
      let roomBytes = 0;
      const missing = [];
      for (const url of urls) {
        const diskPath = path.join(WEB_DIR, 'public', url.replace(/^\/+/, ''));
        if (!fs.existsSync(diskPath)) {
          missing.push(url);
          issues.push(`Thiếu tệp texture ${url} của phòng ${floor.id}/${room.id}`);
        } else {
          roomBytes += fs.statSync(diskPath).size;
        }
      }
      const mb = Number((roomBytes / (1024 * 1024)).toFixed(3));
      if (roomBytes >= MAX_ROOM_BYTES) {
        issues.push(`Phòng ${floor.id}/${room.id} vượt 8 MB (${mb} MB)`);
      }
      roomBudgets.push({
        floorId: floor.id,
        roomId: room.id,
        displayName: room.displayName,
        status: room.status,
        textureCount: urls.size,
        bytes: roomBytes,
        kb: Number((roomBytes / 1024).toFixed(1)),
        mb,
        withinBudget: roomBytes < MAX_ROOM_BYTES && missing.length === 0,
        missing,
      });
    }
  }

  return {
    totalTextureCount: textureAudit.length,
    totalTextureMB: Number((totalTextureBytes / (1024 * 1024)).toFixed(3)),
    maxObservedDim: textureAudit.reduce((acc, t) => Math.max(acc, t.width, t.height), 0),
    allTexturesWebpLe2048: issues.every((i) => !i.includes('2048') && !i.includes('WebP')),
    roomBudgets,
    issues,
  };
}

async function waitForHttp(url, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timeout waiting for server at ${url}`);
}

async function startLocalServer() {
  const mode = USE_PREVIEW ? 'preview' : 'dev';
  const viteArgs =
    mode === 'preview'
      ? [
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
        ]
      : [
          '--filter',
          '@cozy/web',
          'exec',
          'vite',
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
  child.stdout.on('data', (chunk) => {
    outBuf += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    outBuf += chunk.toString();
  });

  const baseUrl = `http://127.0.0.1:${PORT}`;
  try {
    await waitForHttp(`${baseUrl}/tour/manifest.json`, 45_000);
  } catch (err) {
    child.kill();
    throw new Error(`Không khởi động được Vite (${mode}) tại ${baseUrl}: ${err.message}\n${outBuf}`);
  }

  const stop = async () => {
    if (process.platform === 'win32' && child.pid) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
        });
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
    {
      label: 'msedge-angle-d3d11',
      options: {
        channel: 'msedge',
        headless: true,
        args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'],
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
          vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        };
      });
      await testPage.close();
      if (glInfo.ok) {
        return { browser, backend: attempt.label, glInfo };
      }
      await browser.close();
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Không khởi chạy được Chromium WebGL: ${lastErr?.message ?? 'unknown error'}`);
}

function fileToDataUri(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function composeSideBySide(
  composerPage,
  { sourcePhotoPath, renderPngPath, outPath, title, subtitle, metaLine },
) {
  ensureDir(path.dirname(outPath));
  const hasSource = sourcePhotoPath && fs.existsSync(sourcePhotoPath);
  const leftUri = hasSource ? fileToDataUri(sourcePhotoPath) : '';
  const rightUri = fileToDataUri(renderPngPath);

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1640px;
    height: 790px;
    background: #11161f;
    color: #f3f6fb;
    font-family: "Segoe UI", Arial, sans-serif;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .bar {
    height: 58px;
    padding: 0 20px;
    background: #18202c;
    border-bottom: 1px solid #2b374a;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .title { font-size: 18px; font-weight: 700; color: #ffffff; }
  .sub { font-size: 13px; color: #9fb0c8; margin-top: 2px; }
  .meta {
    font-size: 13px;
    font-family: Consolas, monospace;
    color: #7ee787;
    background: #0d131c;
    border: 1px solid #263448;
    padding: 6px 12px;
    border-radius: 6px;
  }
  .grid {
    flex: 1;
    display: grid;
    grid-template-columns: 520px 1fr;
    gap: 12px;
    padding: 12px;
    background: #0d1117;
  }
  .panel {
    position: relative;
    background: #161c26;
    border: 1px solid #2a3444;
    border-radius: 8px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .panel img {
    max-width: 100%;
    max-height: 100%;
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    background: #0b0e14;
  }
  .badge {
    position: absolute;
    top: 10px;
    left: 10px;
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.04em;
    z-index: 2;
  }
  .badge-src { background: rgba(15, 23, 42, 0.88); color: #fbbf24; border: 1px solid rgba(251, 191, 36, 0.5); }
  .badge-3d { background: rgba(15, 23, 42, 0.88); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.5); }
  .missing { color: #94a3b8; font-size: 15px; padding: 24px; text-align: center; }
</style>
</head>
<body>
  <div class="bar">
    <div>
      <div class="title">${escapeHtml(title)}</div>
      <div class="sub">${escapeHtml(subtitle)}</div>
    </div>
    <div class="meta">${escapeHtml(metaLine)}</div>
  </div>
  <div class="grid">
    <div class="panel">
      <span class="badge badge-src">ẢNH THỰC TẾ</span>
      ${hasSource ? `<img src="${leftUri}" alt="Source photo" />` : `<div class="missing">Không có ảnh gốc trực tiếp</div>`}
    </div>
    <div class="panel">
      <span class="badge badge-3d">GÓC NHÌN 3D TOUR</span>
      <img src="${rightUri}" alt="3D render" />
    </div>
  </div>
</body>
</html>`;

  await composerPage.setViewportSize({ width: 1640, height: 790 });
  await composerPage.setContent(html, { waitUntil: 'load' });
  await composerPage.screenshot({ path: outPath });
}

function isPointBlocked(x, y, z, colliders, margin = 0.28) {
  for (const c of colliders) {
    const minY = c.minY ?? -999;
    const maxY = c.maxY ?? 999;
    if (y + 0.1 > maxY || y + 1.5 < minY) continue;
    if (x >= c.minX - margin && x <= c.maxX + margin && z >= c.minZ - margin && z <= c.maxZ + margin) {
      return true;
    }
  }
  return false;
}

function chooseOppositePose(room, floorColliders) {
  const b = room.bounds;
  const sp = room.spawn;
  const allColliders = [...(floorColliders ?? []), ...(room.colliders ?? [])];
  const midX = (b.minX + b.maxX) / 2;
  const midZ = (b.minZ + b.maxZ) / 2;
  const insetX = Math.min(0.6, (b.maxX - b.minX) * 0.22);
  const insetZ = Math.min(0.6, (b.maxZ - b.minZ) * 0.22);
  const oppX = sp.x < midX ? b.maxX - insetX : b.minX + insetX;
  const oppZ = sp.z < midZ ? b.maxZ - insetZ : b.minZ + insetZ;

  const candidates = [
    [oppX, oppZ],
    [midX, oppZ],
    [oppX, midZ],
    [midX, midZ],
    [sp.x < midX ? b.maxX - 0.35 : b.minX + 0.35, sp.z < midZ ? b.maxZ - 0.35 : b.minZ + 0.35],
  ];

  for (const [cx, cz] of candidates) {
    if (Math.hypot(cx - sp.x, cz - sp.z) < 0.75) continue;
    if (!isPointBlocked(cx, b.floorY, cz, allColliders, 0.24)) {
      const yaw = Math.atan2(-(sp.x - cx), -(sp.z - cz));
      return { x: cx, y: b.floorY, z: cz, yaw, pitch: -0.08 };
    }
  }

  return {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: sp.yaw + Math.PI,
    pitch: -0.06,
  };
}

async function sampleFps(page, durationMs = 950) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        function step(now) {
          frames += 1;
          if (now - t0 >= ms) {
            resolve(Math.round((frames * 1000) / Math.max(1, now - t0)));
          } else {
            requestAnimationFrame(step);
          }
        }
        requestAnimationFrame(step);
      }),
    durationMs,
  );
}

async function setHudHidden(page, hidden) {
  await page.evaluate((hide) => {
    let style = document.getElementById('__verify_hide_hud');
    if (hide) {
      if (!style) {
        style = document.createElement('style');
        style.id = '__verify_hide_hud';
        style.textContent =
          '.tour-topbar, .tour-bottom-hint, .tour-debug-panel, .tour-floor-toast, .tour-reticle { visibility: hidden !important; }';
        document.head.appendChild(style);
      }
    } else if (style) {
      style.remove();
    }
  }, hidden);
}

async function walkToWaypoint(
  page,
  targetX,
  targetZ,
  { tolerance = 0.22, maxIterations = 120, sprint = true } = {},
) {
  const startState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
  let lastPos = startState.playerPos;
  let stuckTicks = 0;
  let minY = lastPos.y;
  let maxY = lastPos.y;

  for (let i = 0; i < maxIterations; i++) {
    const dx = targetX - lastPos.x;
    const dz = targetZ - lastPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= tolerance) {
      await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
      const endState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
      return {
        reached: true,
        iterations: i,
        finalDist: Number(dist.toFixed(3)),
        minY: Number(minY.toFixed(3)),
        maxY: Number(maxY.toFixed(3)),
        state: endState,
      };
    }

    const yaw = Math.atan2(-dx, -dz);
    const stepCount = dist > 0.6 ? 4 : 2;
    const res = await page.evaluate(
      ({ lookYaw, steps, run }) => {
        window.__TOUR_DEBUG__.setLook(lookYaw, -0.04);
        return window.__TOUR_DEBUG__.stepMove({ forward: 1, sprint: run, dt: 1 / 30, steps });
      },
      { lookYaw: yaw, steps: stepCount, run: sprint },
    );

    if (i % 4 === 0) {
      await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
    }

    const moved = Math.hypot(res.x - lastPos.x, res.z - lastPos.z) + Math.abs(res.y - lastPos.y);
    minY = Math.min(minY, res.y);
    maxY = Math.max(maxY, res.y);
    lastPos = { x: res.x, y: res.y, z: res.z };

    if (moved < 0.005) {
      stuckTicks += 1;
      if (stuckTicks >= 6) {
        const endState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
        return {
          reached: false,
          stuck: true,
          iterations: i,
          finalDist: Number(Math.hypot(targetX - lastPos.x, targetZ - lastPos.z).toFixed(3)),
          minY: Number(minY.toFixed(3)),
          maxY: Number(maxY.toFixed(3)),
          state: endState,
        };
      }
    } else {
      stuckTicks = 0;
    }
  }

  await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
  const endState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
  return {
    reached: false,
    stuck: false,
    iterations: maxIterations,
    finalDist: Number(Math.hypot(targetX - lastPos.x, targetZ - lastPos.z).toFixed(3)),
    minY: Number(minY.toFixed(3)),
    maxY: Number(maxY.toFixed(3)),
    state: endState,
  };
}

async function main() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Chưa có manifest.json tại ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const blueprint = fs.existsSync(BLUEPRINT_PATH)
    ? JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8'))
    : null;

  ensureDir(SHOTS_DIR);
  ensureDir(RAW_DIR);

  const assetAudit = auditAssets(manifest);

  let serverHandle = null;
  let baseUrl = PROVIDED_URL;
  if (!baseUrl) {
    serverHandle = await startLocalServer();
    baseUrl = serverHandle.baseUrl;
  }

  const webReq = createRequire(path.join(WEB_DIR, 'package.json'));
  const { chromium } = webReq('@playwright/test');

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
    const composeJobs = [];

    let trackErrors = true;
    page.on('console', (msg) => {
      if (trackErrors && msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      if (trackErrors) {
        pageErrors.push(err.message);
      }
    });
    page.on('response', (res) => {
      if (trackErrors && res.status() >= 400 && !res.url().includes('favicon')) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });
    page.on('requestfailed', (req) => {
      const reason = req.failure()?.errorText ?? 'unknown';
      if (
        trackErrors &&
        !req.url().includes('favicon') &&
        !(reason === 'net::ERR_ABORTED' && req.url().endsWith('/tour/manifest.json'))
      ) {
        failedRequests.push(`FAILED ${req.url()} (${reason})`);
      }
    });

    // 1. Load /tour?from=game&room=mat-tien-cong-ty&debug=1 (exact 2D-game VietProDev door URL!)
    const hasExteriorRoom = manifest.floors.some((f) =>
      (f.rooms ?? []).some((r) => r.id === 'mat-tien-cong-ty'),
    );
    const entryUrl = hasExteriorRoom
      ? `${baseUrl}/tour?from=game&room=mat-tien-cong-ty&debug=1`
      : `${baseUrl}/tour?debug=1`;

    await page.goto(entryUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__TOUR_DEBUG__), { timeout: 25_000 });
    await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
    await page.waitForTimeout(450);

    const initialEntryState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
    const initialDoors = await page.evaluate(() =>
      window.__TOUR_DEBUG__.getDoors ? window.__TOUR_DEBUG__.getDoors() : [],
    );
    const backBtnText = (await page.locator('[data-testid="tour-back-btn"]').innerText()).trim();
    const bridgeChecks = {
      entryUrl,
      hasExteriorRoom,
      spawnedInExterior: !hasExteriorRoom || initialEntryState.currentRoomId === 'mat-tien-cong-ty',
      backButtonLabel: backBtnText,
      backButtonFromGamePass: !hasExteriorRoom || backBtnText === 'Quay lại Thị trấn 2D',
      doorCount: initialDoors.length,
      doorsClosedAtSpawn:
        !hasExteriorRoom || (initialDoors.length >= 2 && initialDoors.every((d) => d.openness < 0.08)),
    };

    const welcomeVisible = await page.locator('[data-testid="tour-welcome-overlay"]').isVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ui_welcome.png') });

    await page.locator('[data-testid="tour-start-btn"]').click();
    await page.waitForTimeout(250);
    const welcomeDismissed = !(await page.locator('[data-testid="tour-welcome-overlay"]').isVisible());
    const debugHudVisible = await page.locator('[data-testid="tour-debug-hud"]').isVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ui_debug_hud.png') });

    // Toggle Room Picker with M key and dismiss with Esc
    await page.keyboard.press('KeyM');
    await page.waitForTimeout(200);
    const roomDrawerOpened = await page.locator('[data-testid="tour-room-drawer"]').isVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, 'ui_room_picker.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const roomDrawerClosed = !(await page.locator('[data-testid="tour-room-drawer"]').isVisible());

    // 2. Per-floor & Per-room side-by-side + 2 extra angles + secondary camera poses
    const floorMetrics = {};
    const roomReports = [];
    const secondaryReports = [];

    const bpRoomsById = new Map();
    if (blueprint?.floors) {
      for (const fl of blueprint.floors) {
        for (const rm of fl.rooms ?? []) {
          bpRoomsById.set(`${fl.id}/${rm.id}`, rm);
        }
      }
    }

    await setHudHidden(page, true);

    for (const floor of manifest.floors) {
      const floorShotDir = path.join(SHOTS_DIR, floor.folderName);
      const floorRawDir = path.join(RAW_DIR, floor.folderName);
      ensureDir(floorShotDir);
      ensureDir(floorRawDir);

      let maxDrawCalls = 0;
      let maxTriangles = 0;
      let minFps = Infinity;
      let maxFps = 0;
      let sumFps = 0;
      let fpsSamples = 0;
      let floorTextures = 0;
      let floorGeometries = 0;

      for (const room of floor.rooms) {
        const ok = await page.evaluate(({ fId, rId }) => window.__TOUR_DEBUG__.teleportToRoom(fId, rId), {
          fId: floor.id,
          rId: room.id,
        });
        if (!ok) {
          throw new Error(`Không teleport được tới phòng ${floor.id}/${room.id}`);
        }
        await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
        await page.waitForTimeout(250);
        await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());

        const state = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
        const measuredFps = await sampleFps(page, 900);

        maxDrawCalls = Math.max(maxDrawCalls, state.drawCalls);
        maxTriangles = Math.max(maxTriangles, state.triangles);
        minFps = Math.min(minFps, measuredFps);
        maxFps = Math.max(maxFps, measuredFps);
        sumFps += measuredFps;
        fpsSamples += 1;
        floorTextures = Math.max(floorTextures, state.textures);
        floorGeometries = Math.max(floorGeometries, state.geometries);

        // Capture spawn 3D shot & compose side-by-side [Source Photo | 3D Tour View]
        const rawSpawnPath = path.join(floorRawDir, `${room.id}_spawn_3d.png`);
        const sideBySidePath = path.join(floorShotDir, `${room.id}.png`);
        await page.screenshot({ path: rawSpawnPath });

        const sourcePhotoAbs = room.mainPhoto ? path.join(REPO_ROOT, room.mainPhoto) : '';
        composeJobs.push({
          sourcePhotoPath: sourcePhotoAbs,
          renderPngPath: rawSpawnPath,
          outPath: sideBySidePath,
          title: `${floor.displayName} (${floor.folderName}) — ${room.displayName}`,
          subtitle: `Phòng: ${room.id} | Ảnh gốc: ${room.mainPhoto || 'N/A'} | Trạng thái: ${room.status}`,
          metaLine: `DC:${state.drawCalls} | Tri:${state.triangles.toLocaleString('en-US')} | FPS:${measuredFps} | Pos:(${state.playerPos.x},${state.playerPos.y},${state.playerPos.z})`,
        });

        // Angle 2 & Angle 3 (tailored for exterior facade vs interior rooms)
        const isExterior = room.id === 'mat-tien-cong-ty';
        if (isExterior) {
          await page.evaluate(
            ({ fov }) => {
              window.__TOUR_DEBUG__.setPose({ x: 0.25, y: 0.0, z: 19.2, yaw: -0.45, pitch: 0.16, fov });
              window.__TOUR_DEBUG__.renderFrame();
            },
            { fov: room.spawn.fov ?? 68 },
          );
        } else {
          const angle2Yaw = room.spawn.yaw + 1.4;
          await page.evaluate(
            ({ sp, yaw }) => {
              window.__TOUR_DEBUG__.setPose({
                x: sp.x,
                y: sp.y,
                z: sp.z,
                yaw,
                pitch: -0.07,
                fov: sp.fov ?? 65,
              });
              window.__TOUR_DEBUG__.renderFrame();
            },
            { sp: room.spawn, yaw: angle2Yaw },
          );
        }
        await page.waitForTimeout(120);
        const angle2Path = path.join(floorShotDir, `${room.id}_angle2.png`);
        await page.screenshot({ path: angle2Path });

        if (isExterior) {
          await page.evaluate(
            ({ fov }) => {
              window.__TOUR_DEBUG__.setPose({ x: 4.75, y: 0.0, z: 19.2, yaw: 0.45, pitch: 0.16, fov });
              window.__TOUR_DEBUG__.renderFrame();
            },
            { fov: room.spawn.fov ?? 68 },
          );
        } else {
          const oppPose = chooseOppositePose(room, floor.colliders);
          await page.evaluate(
            ({ pose, fov }) => {
              window.__TOUR_DEBUG__.setPose({
                x: pose.x,
                y: pose.y,
                z: pose.z,
                yaw: pose.yaw,
                pitch: pose.pitch,
                fov,
              });
              window.__TOUR_DEBUG__.renderFrame();
            },
            { pose: oppPose, fov: room.spawn.fov ?? 65 },
          );
        }
        await page.waitForTimeout(120);
        const angle3Path = path.join(floorShotDir, `${room.id}_angle3.png`);
        await page.screenshot({ path: angle3Path });

        // Extra mid-entry open-door shot for exterior facade looking straight into real 3D SIED room
        if (isExterior) {
          await page.evaluate(() => {
            window.__TOUR_DEBUG__.setDoorOverride?.('all', 'auto');
            window.__TOUR_DEBUG__.setPose({ x: 2.5, y: 0.0, z: 16.05, yaw: 0.0, pitch: -0.02, fov: 65 });
          });
          await page.waitForTimeout(650);
          await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());
          await page.screenshot({ path: path.join(floorShotDir, `${room.id}_door_open.png`) });
        }

        roomReports.push({
          floorId: floor.id,
          floorFolder: floor.folderName,
          roomId: room.id,
          displayName: room.displayName,
          status: room.status,
          mainPhoto: room.mainPhoto,
          detectedFloorId: state.currentFloorId,
          detectedRoomId: state.currentRoomId,
          loadedFloors: state.loadedFloors,
          soleFloorLoaded: state.loadedFloors.length === 1 && state.loadedFloors[0] === floor.id,
          drawCalls: state.drawCalls,
          triangles: state.triangles,
          textures: state.textures,
          geometries: state.geometries,
          measuredFps,
          sideBySideShot: path.relative(REPO_ROOT, sideBySidePath).replaceAll('\\', '/'),
          angle2Shot: path.relative(REPO_ROOT, angle2Path).replaceAll('\\', '/'),
          angle3Shot: path.relative(REPO_ROOT, angle3Path).replaceAll('\\', '/'),
        });

        // Secondary reference camera poses from blueprint_spec.json (covers all 16 real photos!)
        const bpRoom = bpRoomsById.get(`${floor.id}/${room.id}`);
        for (const sec of bpRoom?.secondaryCameraPoses ?? []) {
          await page.evaluate(
            ({ pose }) => {
              window.__TOUR_DEBUG__.setPose(pose);
              window.__TOUR_DEBUG__.renderFrame();
            },
            { pose: sec.spawn },
          );
          await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
          await page.waitForTimeout(180);
          await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());

          const secState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
          const secRaw = path.join(floorRawDir, `${sec.id}_3d.png`);
          const secComp = path.join(floorShotDir, `${sec.id}.png`);
          await page.screenshot({ path: secRaw });
          composeJobs.push({
            sourcePhotoPath: path.join(REPO_ROOT, sec.photo),
            renderPngPath: secRaw,
            outPath: secComp,
            title: `${floor.displayName} — Góc ảnh phụ: ${sec.id}`,
            subtitle: `Phòng: ${room.displayName} | Ảnh gốc: ${sec.photo}`,
            metaLine: `DC:${secState.drawCalls} | Tri:${secState.triangles.toLocaleString('en-US')} | Pos:(${secState.playerPos.x},${secState.playerPos.y},${secState.playerPos.z})`,
          });
          secondaryReports.push({
            floorId: floor.id,
            roomId: room.id,
            poseId: sec.id,
            photo: sec.photo,
            shot: path.relative(REPO_ROOT, secComp).replaceAll('\\', '/'),
          });
        }
      }

      floorMetrics[floor.id] = {
        floorId: floor.id,
        displayName: floor.displayName,
        maxDrawCalls,
        maxTriangles,
        drawCallsPass: maxDrawCalls < MAX_DRAW_CALLS,
        trianglesPass: maxTriangles < MAX_TRIANGLES,
        avgFps: Math.round(sumFps / Math.max(1, fpsSamples)),
        minFps: Number.isFinite(minFps) ? minFps : 0,
        maxFps,
        textures: floorTextures,
        geometries: floorGeometries,
      };
    }

    // 3. Floor Disposal & Memory-Leak Check (tang1 -> tang2 -> tang3 -> tang1)
    const disposalTrace = [];
    for (const fId of ['tang1', 'tang2', 'tang3', 'tang1']) {
      await page.evaluate((id) => window.__TOUR_DEBUG__.teleportToFloor(id), fId);
      await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
      await page.waitForTimeout(200);
      const st = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
      disposalTrace.push({
        targetFloor: fId,
        loadedFloors: st.loadedFloors,
        textures: st.textures,
        geometries: st.geometries,
        drawCalls: st.drawCalls,
      });
    }
    const disposalPass =
      disposalTrace.every((t) => t.loadedFloors.length === 1 && t.loadedFloors[0] === t.targetFloor) &&
      disposalTrace[0].textures === disposalTrace[3].textures &&
      disposalTrace[0].geometries === disposalTrace[3].geometries;

    // 4. Collision, Wall-Sliding & Full-Route Interactive Walkthrough (with HUD visible)
    await setHudHidden(page, false);
    await page.evaluate(() => window.__TOUR_DEBUG__.teleportToRoom('tang1', 'phong-tiep-khach-hop'));
    await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
    await page.waitForTimeout(250);

    // 4a. Wall pass-through & smooth sliding collision test against left exterior wall X=0
    await page.evaluate(() => {
      window.__TOUR_DEBUG__.setPose({ x: 0.7, y: 0.0, z: 10.2, yaw: 0.9, pitch: 0 });
    });
    const slideBefore = await page.evaluate(() => window.__TOUR_DEBUG__.getState().playerPos);
    const slideAfter = await page.evaluate(() =>
      window.__TOUR_DEBUG__.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 45 }),
    );
    const wallCollisionCheck = {
      before: slideBefore,
      after: { x: slideAfter.x, y: slideAfter.y, z: slideAfter.z },
      noWallPassThrough: slideAfter.x >= 0.2,
      slidAlongWall: slideBefore.z - slideAfter.z > 0.4,
      noFloorFallThrough: Math.abs(slideAfter.y) < 0.02,
    };

    // 4b. Full 3-floor walkable route starting OUTSIDE at `mat-tien-cong-ty` (NO teleporting!)
    const startRoomId = hasExteriorRoom ? 'mat-tien-cong-ty' : 'phong-tiep-khach-hop';
    await page.evaluate((rid) => {
      window.__TOUR_DEBUG__.setDoorOverride?.('all', 'auto');
      return window.__TOUR_DEBUG__.teleportToRoom('tang1', rid);
    }, startRoomId);
    await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
    await page.waitForTimeout(500);

    const doorsBeforeWalk = await page.evaluate(() =>
      window.__TOUR_DEBUG__.getDoors ? window.__TOUR_DEBUG__.getDoors() : [],
    );

    const exteriorPrefix = hasExteriorRoom
      ? [
          { label: 'ext_approach_facade', x: 2.5, z: 18.0 },
          {
            label: 'ext_trigger_glass_doors',
            x: 2.5,
            z: 15.85,
            waitMs: 550,
            checkDoorsOpen: true,
            shot: 'walkthrough_00_exterior_door_open.png',
          },
          { label: 'ext_enter_sied_through_glass', x: 2.5, z: 14.35 },
        ]
      : [];

    const routePlan = [
      ...exteriorPrefix,
      { label: 'f1_enter_aisle_east_sofa', x: 2.57, z: 13.6 },
      { label: 'f1_past_sofa_and_coffee', x: 2.57, z: 11.2 },
      { label: 'f1_round_meeting_table', x: 1.45, z: 10.45 },
      { label: 'f1_approach_sliding_door', x: 0.92, z: 8.15, shot: 'walkthrough_01_f1_sied.png' },
      { label: 'f1_through_sliding_door', x: 0.88, z: 6.45 },
      { label: 'f1_approach_pantry', x: 0.92, z: 4.25 },
      { label: 'f1_pantry_pass_fridge', x: 1.15, z: 3.55 },
      { label: 'f1_pantry_center', x: 1.6, z: 2.25, shot: 'walkthrough_02_f1_pantry.png' },
      { label: 'f1_pantry_exit', x: 1.12, z: 3.65 },
      { label: 'f1_back_to_stair_hall', x: 0.92, z: 4.45 },
      { label: 'f1_stair_entry', x: 0.88, z: 6.5 },
      { label: 'stair12_flight1_mid', x: 2.7, z: 6.5, shot: 'walkthrough_03_stair12.png' },
      { label: 'stair12_mid_landing', x: 4.48, z: 6.3 },
      { label: 'stair12_turn_flight2', x: 4.48, z: 4.92 },
      { label: 'stair12_top_to_f2', x: 0.68, z: 4.92 },
      { label: 'f2_enter_empty_room', x: 0.63, z: 3.1, shot: 'walkthrough_04_f2_empty.png' },
      { label: 'f2_exit_empty_room', x: 0.63, z: 4.6 },
      { label: 'f2_corridor_mid', x: 0.56, z: 6.8 },
      { label: 'f2_corridor_wc_door', x: 0.66, z: 8.38 },
      { label: 'f2_enter_wc2', x: 2.15, z: 8.38, shot: 'walkthrough_05_f2_wc2.png' },
      { label: 'f2_exit_wc2', x: 0.66, z: 8.38 },
      { label: 'f2_enter_classroom', x: 0.66, z: 9.7 },
      { label: 'f2_classroom_aisle', x: 0.88, z: 12.2, shot: 'walkthrough_06_f2_classroom.png' },
      { label: 'f2_return_corridor_door', x: 0.66, z: 9.25 },
      { label: 'f2_return_past_pillar', x: 0.56, z: 7.25 },
      { label: 'f2_return_stair23', x: 0.72, z: 6.5 },
      { label: 'stair23_flight1_mid', x: 2.7, z: 6.5, shot: 'walkthrough_07_stair23.png' },
      { label: 'stair23_mid_landing', x: 4.48, z: 6.3 },
      { label: 'stair23_turn_flight2', x: 4.48, z: 4.92 },
      { label: 'stair23_top_to_f3', x: 0.68, z: 4.92 },
      { label: 'f3_back_hall', x: 0.68, z: 3.1 },
      { label: 'f3_back_window_hall', x: 0.85, z: 1.59, shot: 'walkthrough_08_f3_back_hall.png' },
      { label: 'f3_enter_wc3', x: 2.25, z: 1.59 },
      { label: 'f3_exit_wc3', x: 0.85, z: 1.62 },
      { label: 'f3_corridor_north', x: 0.68, z: 4.7 },
      { label: 'f3_corridor_dev_door', x: 0.78, z: 7.69, shot: 'walkthrough_09_f3_corridor.png' },
      { label: 'f3_enter_dev3', x: 1.82, z: 7.75 },
      { label: 'f3_dev3_inside', x: 1.85, z: 9.2, shot: 'walkthrough_10_f3_dev3.png' },
      { label: 'f3_exit_dev3', x: 0.82, z: 7.69 },
      { label: 'f3_corridor_past_lavie', x: 0.82, z: 9.8 },
      { label: 'f3_corridor_south', x: 0.66, z: 10.95 },
      { label: 'f3_enter_front_office', x: 0.66, z: 11.95 },
      { label: 'f3_front_office_inside', x: 1.45, z: 13.0, shot: 'walkthrough_11_f3_front_office.png' },
    ];

    const walkthroughLog = [];
    const visitedFloors = new Set();
    const visitedRooms = new Set();
    let anyStuck = false;
    let anyFallThrough = false;
    let doorsAtEntryTrigger = [];

    for (const wp of routePlan) {
      const stepRes = await walkToWaypoint(page, wp.x, wp.z);
      visitedFloors.add(stepRes.state.currentFloorId);
      if (stepRes.state.currentRoomId) visitedRooms.add(stepRes.state.currentRoomId);
      if (!stepRes.reached || stepRes.stuck) anyStuck = true;
      if (stepRes.minY < -0.05) anyFallThrough = true;

      if (wp.waitMs) {
        await page.waitForTimeout(wp.waitMs);
      }
      if (wp.checkDoorsOpen) {
        doorsAtEntryTrigger = await page.evaluate(() =>
          window.__TOUR_DEBUG__.getDoors ? window.__TOUR_DEBUG__.getDoors() : [],
        );
      }

      if (wp.shot) {
        await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());
        await page.waitForTimeout(120);
        await page.screenshot({ path: path.join(SHOTS_DIR, wp.shot) });
      }

      walkthroughLog.push({
        label: wp.label,
        target: [wp.x, wp.z],
        reached: stepRes.reached,
        stuck: Boolean(stepRes.stuck),
        finalDist: stepRes.finalDist,
        pos: stepRes.state.playerPos,
        minY: stepRes.minY,
        maxY: stepRes.maxY,
        floorId: stepRes.state.currentFloorId,
        roomId: stepRes.state.currentRoomId,
        loadedFloors: stepRes.state.loadedFloors,
      });
    }

    // Also test climbing Rooftop skylight stair (cauthang-3-st) safely from Floor 3 corridor
    await page.evaluate(() => window.__TOUR_DEBUG__.teleportToRoom('tang3', 'hanh-lang-cau-thang-t3'));
    await page.evaluate(() => window.__TOUR_DEBUG__.waitForLoaded());
    const rooftopClimb = await walkToWaypoint(page, 4.35, 6.5, { tolerance: 0.35, maxIterations: 90 });
    await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());
    await page.screenshot({ path: path.join(SHOTS_DIR, 'walkthrough_12_f3_rooftop_stair.png') });

    // 4c. Indoor `#74B3D6` sky-leak audit across all 3 floors & stairwells (incl. exact user WC 1 under-stair view!)
    await setHudHidden(page, true);
    const skyAuditChecks = [
      {
        id: 'f1_understair_wc1',
        floor: 'tang1',
        room: 'sanh-cau-thang-t1',
        pose: { x: 1.7, y: 0.0, z: 5.1, yaw: -1.57, pitch: -0.12, fov: 68 },
        shot: 'tang1/sanh-cau-thang-t1_wc1_understair.png',
      },
      {
        id: 'f1_understair_wc1_closeup',
        floor: 'tang1',
        room: 'sanh-cau-thang-t1',
        pose: { x: 2.85, y: 0.0, z: 4.85, yaw: -1.57, pitch: -0.12, fov: 68 },
        shot: 'tang1/sanh-cau-thang-t1_wc1_closeup.png',
      },
      {
        id: 'f1_stair_look_up',
        floor: 'tang1',
        room: 'sanh-cau-thang-t1',
        pose: { x: 1.0, y: 0.0, z: 6.45, yaw: -1.57, pitch: 0.45, fov: 68 },
      },
      {
        id: 'f1_stair_mid_look_down',
        floor: 'tang1',
        room: 'sanh-cau-thang-t1',
        pose: { x: 4.35, y: 1.7, z: 5.7, yaw: 1.57, pitch: -0.35, fov: 68 },
      },
      {
        id: 'f2_stair_look_void',
        floor: 'tang2',
        room: 'hanh-lang-cau-thang-t2',
        pose: { x: 1.05, y: 3.4, z: 5.75, yaw: -1.57, pitch: -0.35, fov: 68 },
        shot: 'tang2/hanh-lang-cau-thang-t2_stair_void.png',
      },
      {
        id: 'f2_corridor_north',
        floor: 'tang2',
        room: 'hanh-lang-cau-thang-t2',
        pose: { x: 0.68, y: 3.4, z: 8.4, yaw: 0.0, pitch: 0.0, fov: 68 },
      },
      {
        id: 'f3_stair_look_void',
        floor: 'tang3',
        room: 'hanh-lang-cau-thang-t3',
        pose: { x: 1.05, y: 6.8, z: 5.75, yaw: -1.57, pitch: -0.35, fov: 68 },
        shot: 'tang3/hanh-lang-cau-thang-t3_stair_void.png',
      },
      {
        id: 'f3_front_office_window',
        floor: 'tang3',
        room: 'phong-lam-viec-truoc-t3',
        pose: { x: 2.5, y: 6.8, z: 12.2, yaw: 3.14, pitch: 0.0, fov: 68 },
        shot: 'tang3/phong-lam-viec-truoc-t3_window.png',
      },
    ];
    const skyLeakResults = [];
    for (const sc of skyAuditChecks) {
      await page.evaluate(
        async ({ f, r, p }) => {
          await window.__TOUR_DEBUG__.teleportToRoom(f, r);
          await window.__TOUR_DEBUG__.waitForLoaded();
          window.__TOUR_DEBUG__.setPose(p);
          await window.__TOUR_DEBUG__.waitForLoaded();
          window.__TOUR_DEBUG__.renderFrame();
        },
        { f: sc.floor, r: sc.room, p: sc.pose },
      );
      await page.waitForTimeout(120);
      const stats = await page.evaluate(() => {
        window.__TOUR_DEBUG__.renderFrame();
        const glCanvas = document.querySelector('canvas.tour-canvas');
        const tmp = document.createElement('canvas');
        tmp.width = 256;
        tmp.height = 144;
        const ctx = tmp.getContext('2d');
        ctx.drawImage(glCanvas, 0, 0, tmp.width, tmp.height);
        const data = ctx.getImageData(0, 0, tmp.width, tmp.height).data;
        let skyPixels = 0;
        const total = tmp.width * tmp.height;
        for (let i = 0; i < data.length; i += 4) {
          if (
            Math.abs(data[i] - 116) <= 3 &&
            Math.abs(data[i + 1] - 179) <= 3 &&
            Math.abs(data[i + 2] - 214) <= 3
          ) {
            skyPixels += 1;
          }
        }
        return { skyPixels, skyPct: Number(((skyPixels * 100) / total).toFixed(3)) };
      });
      if (sc.shot) {
        await page.screenshot({ path: path.join(SHOTS_DIR, sc.shot) });
      }
      skyLeakResults.push({
        id: sc.id,
        floor: sc.floor,
        room: sc.room,
        ...stats,
        pass: stats.skyPct < 0.05,
        shot: sc.shot ? `.shots/tour/${sc.shot}` : null,
      });
    }
    await setHudHidden(page, false);
    const skyLeakAudit = {
      pass: skyLeakResults.every((r) => r.pass),
      results: skyLeakResults,
    };

    // 5. Verify "Quay lại game" button navigates back to `/` cleanly
    // Stop tracking /tour-scoped network errors before leaving `/tour` (home login calls API :8787)
    trackErrors = false;
    await page.locator('[data-testid="tour-back-btn"]').click();
    await page.waitForTimeout(500);
    const returnedUrl = page.url();
    const returnedToHome = new URL(returnedUrl).pathname === '/';

    // 6. Compose all queued side-by-side comparison PNGs in a dedicated context AFTER FPS sampling
    const composeContext = await browser.newContext({ viewport: { width: 1640, height: 790 } });
    const composerPage = await composeContext.newPage();
    try {
      for (const job of composeJobs) {
        await composeSideBySide(composerPage, job);
      }
    } finally {
      await composeContext.close();
    }

    const summary = {
      timestamp: new Date().toISOString(),
      serverUrl: baseUrl,
      serverMode: serverHandle ? serverHandle.mode : 'external',
      machine: {
        platform: `${os.platform()} ${os.release()}`,
        cpu: os.cpus()[0]?.model ?? 'unknown',
        logicalCores: os.cpus().length,
        totalRamGB: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
      },
      webgl: {
        backend,
        ...glInfo,
      },
      uiChecks: {
        welcomeVisible,
        welcomeDismissed,
        debugHudVisible,
        roomDrawerOpened,
        roomDrawerClosed,
        returnedToHome,
        returnedUrl,
        bridgeChecks,
      },
      doorAnimationCheck: {
        doorsBeforeWalk,
        doorsAtEntryTrigger,
        pass:
          !hasExteriorRoom ||
          (doorsBeforeWalk.length >= 2 &&
            doorsBeforeWalk.every((d) => d.openness < 0.08) &&
            doorsAtEntryTrigger.length >= 2 &&
            doorsAtEntryTrigger.every((d) => d.openness >= 0.7)),
      },
      assetAudit,
      floorMetrics,
      disposalCheck: {
        pass: disposalPass,
        trace: disposalTrace,
      },
      wallCollisionCheck,
      walkthrough: {
        allWaypointsReached: !anyStuck,
        zeroFallThrough: !anyFallThrough,
        visitedFloors: Array.from(visitedFloors),
        visitedRooms: Array.from(visitedRooms),
        rooftopStairY: rooftopClimb.state.playerPos.y,
        rooftopStairReached: rooftopClimb.reached && rooftopClimb.state.playerPos.y >= 8.2,
        steps: walkthroughLog,
      },
      roomReports,
      secondaryReports,
      skyLeakAudit,
      runtimeErrors: {
        consoleErrors,
        pageErrors,
        failedRequests,
        zeroErrors: consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0,
      },
    };

    const summaryPath = path.join(SHOTS_DIR, 'verify_summary.json');
    fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

    console.log(`[verify_tour] Summary saved to ${summaryPath}`);
    console.log(
      `[verify_tour] Floors: ${Object.values(floorMetrics)
        .map((f) => `${f.floorId}(DC=${f.maxDrawCalls},Tri=${f.maxTriangles},FPS=${f.avgFps})`)
        .join(' | ')}`,
    );
    console.log(
      `[verify_tour] Walkthrough reached=${summary.walkthrough.allWaypointsReached} floors=${summary.walkthrough.visitedFloors.join(',')} rooms=${summary.walkthrough.visitedRooms.length} disposal=${disposalPass} runtimeErrors=${!summary.runtimeErrors.zeroErrors}`,
    );

    const hardFailures = [];
    if (!summary.runtimeErrors.zeroErrors) hardFailures.push('Runtime/network errors detected');
    if (assetAudit.issues.length > 0) hardFailures.push(`Asset audit issues: ${assetAudit.issues.length}`);
    for (const fl of Object.values(floorMetrics)) {
      if (!fl.drawCallsPass)
        hardFailures.push(`${fl.floorId} draw calls ${fl.maxDrawCalls} >= ${MAX_DRAW_CALLS}`);
      if (!fl.trianglesPass)
        hardFailures.push(`${fl.floorId} triangles ${fl.maxTriangles} >= ${MAX_TRIANGLES}`);
    }
    if (!disposalPass) hardFailures.push('Floor disposal / GPU memory baseline check failed');
    if (
      !wallCollisionCheck.noWallPassThrough ||
      !wallCollisionCheck.slidAlongWall ||
      !wallCollisionCheck.noFloorFallThrough
    ) {
      hardFailures.push('Wall collision / sliding check failed');
    }
    if (!summary.walkthrough.allWaypointsReached || !summary.walkthrough.zeroFallThrough) {
      hardFailures.push('Full-route walkthrough did not reach all waypoints or fell through floor');
    }
    if (
      !welcomeVisible ||
      !welcomeDismissed ||
      !debugHudVisible ||
      !roomDrawerOpened ||
      !roomDrawerClosed ||
      !returnedToHome ||
      !bridgeChecks.spawnedInExterior ||
      !bridgeChecks.backButtonFromGamePass ||
      !bridgeChecks.doorsClosedAtSpawn
    ) {
      hardFailures.push('UI / 2D-to-3D bridge interaction check failed');
    }
    if (!summary.doorAnimationCheck.pass) {
      hardFailures.push('Auto-opening exterior glass door proximity animation check failed');
    }
    if (!skyLeakAudit.pass) {
      const leaking = skyLeakResults.filter((r) => !r.pass).map((r) => `${r.id}(${r.skyPct}%)`);
      hardFailures.push(`Indoor sky-leak detected: ${leaking.join(', ')}`);
    }

    if (hardFailures.length > 0) {
      console.error('[verify_tour] FAILURES:');
      for (const f of hardFailures) console.error(`  - ${f}`);
      process.exitCode = 1;
    } else {
      console.log('[verify_tour] ALL AUTOMATED CHECKS PASSED!');
    }
  } finally {
    await browser.close();
    if (serverHandle) {
      await serverHandle.stop();
    }
  }
}

main().catch((err) => {
  console.error('[verify_tour] FATAL:', err);
  process.exit(1);
});

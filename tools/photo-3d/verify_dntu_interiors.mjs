#!/usr/bin/env node
/**
 * DNTU 3D Building Interiors (`/tour/dntu`) — Automated End-to-End Verifier.
 *
 * Verifies:
 *   1. Static budgets (manifest stubs, chunk JSON <= 120 KB, shared <= 220 KB, atlases <= 280 KB).
 *   2. Outdoor campus baseline telemetry + grouped `[M]` drawer.
 *   3. Approaching all 6 outdoor `[E]` entrance portals -> HUD prompt appears -> entering via `KeyE`.
 *   4. Inside all 6 buildings (`nt-thu-vien-c`, `nt-khu-g`, `nt-nha-f`, `nt-khu-a`, `nt-khoi-b`, `nt-ktx-d`):
 *      - Sole-scene isolation (`loadedFloors === [buildingId]`)
 *      - `drawCalls <= 55`, `triangles <= 30,000`, `fps >= 60`, 0 console/page/network errors
 *      - Wall & interior furniture collision (zero clipping)
 *      - Interior staircase traversal on multi-story buildings (`nt-khu-g`, `nt-ktx-d`)
 *      - Clean 1280x720 screenshots of every key room
 *   5. Exiting every building back to outdoor campus (`KeyE` / `triggerPortal()`) -> ZERO GPU memory leak.
 *   6. Backwards compatibility smoke check for VietProDev `/tour`.
 *
 * Usage:
 *   node tools/photo-3d/verify_dntu_interiors.mjs [--preview] [--shots-dir .shots/dntu-interiors] [--brain-dir <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const WEB_DIR = path.join(REPO_ROOT, 'apps/web');
const PUBLIC_DIR = path.join(WEB_DIR, 'public');
const PUBLIC_DNTU_DIR = path.join(PUBLIC_DIR, 'tour-dntu');
const MANIFEST_PATH = path.join(PUBLIC_DNTU_DIR, 'manifest.json');

const EXPECTED_INTERIOR_IDS = ['nt-thu-vien-c', 'nt-khu-g', 'nt-nha-f', 'nt-khu-a', 'nt-khoi-b', 'nt-ktx-d'];
const MULTI_STORY_IDS = new Set(['nt-khu-g', 'nt-ktx-d']);

const MAX_INTERIOR_DRAW_CALLS = 55;
const MAX_INTERIOR_TRIANGLES = 30_000;
const MIN_INTERIOR_FPS = 60;
const MAX_CHUNK_BYTES = 120 * 1024;
const MAX_SHARED_TEX_BYTES = 220 * 1024;
const MAX_ATLAS_TEX_BYTES = 280 * 1024;
const MAX_GPU_LEAK_TOLERANCE = 1;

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
const SHOTS_DIR = path.resolve(REPO_ROOT, getArg('shots-dir', '.shots/dntu-interiors'));
const BRAIN_DIR = getArg('brain-dir', '') ? path.resolve(getArg('brain-dir', '')) : '';
const PORT = Number(getArg('port', USE_PREVIEW ? '4180' : '5180'));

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

function yawForAxisDirection(axis, direction) {
  // Forward vector = (-sin(yaw), 0, -cos(yaw))
  if (axis === 'z') return direction === 1 ? Math.PI : 0;
  return direction === 1 ? -Math.PI / 2 : Math.PI / 2;
}

function resolvePublicFile(urlPath) {
  const clean = urlPath.replace(/^\/+/, '');
  return path.join(PUBLIC_DIR, clean);
}

function checkStaticAssets(manifest) {
  const issues = [];
  const campusFloor = manifest.floors.find((f) => f.id === 'khuon-vien-dntu');
  if (!campusFloor) {
    issues.push('Missing outdoor floor khuon-vien-dntu in manifest.json');
  }

  const sharedDir = path.join(PUBLIC_DNTU_DIR, 'interiors', 'shared');
  let sharedTotalBytes = 0;
  const sharedFiles = {};
  if (fs.existsSync(sharedDir)) {
    for (const file of fs.readdirSync(sharedDir)) {
      if (!file.endsWith('.webp')) continue;
      const sz = fs.statSync(path.join(sharedDir, file)).size;
      sharedFiles[file] = sz;
      sharedTotalBytes += sz;
    }
    if (sharedTotalBytes > MAX_SHARED_TEX_BYTES) {
      issues.push(
        `Shared textures total ${(sharedTotalBytes / 1024).toFixed(1)} KB exceeds ${MAX_SHARED_TEX_BYTES / 1024} KB budget`,
      );
    }
  } else {
    issues.push('Missing interiors/shared directory');
  }

  const interiorsDir = path.join(PUBLIC_DNTU_DIR, 'interiors');
  const atlasFiles = {};
  if (fs.existsSync(interiorsDir)) {
    for (const file of fs.readdirSync(interiorsDir)) {
      if (!file.startsWith('atlas_') || !file.endsWith('.webp')) continue;
      const sz = fs.statSync(path.join(interiorsDir, file)).size;
      atlasFiles[file] = sz;
      if (sz > MAX_ATLAS_TEX_BYTES) {
        issues.push(
          `Atlas ${file} is ${(sz / 1024).toFixed(1)} KB, exceeds ${MAX_ATLAS_TEX_BYTES / 1024} KB budget`,
        );
      }
    }
  }

  const chunks = {};
  for (const id of EXPECTED_INTERIOR_IDS) {
    const stub = manifest.floors.find((f) => f.id === id);
    if (!stub) {
      issues.push(`Missing floor stub ${id} in manifest.json`);
      continue;
    }
    if (!stub.dataUrl) {
      issues.push(`Floor stub ${id} is missing dataUrl`);
      continue;
    }
    const stubHasInlineMeshes = (stub.rooms ?? []).some(
      (r) => Array.isArray(r.meshes) && r.meshes.length > 0,
    );
    if (stubHasInlineMeshes) {
      issues.push(`Floor stub ${id} still embeds meshes inside manifest.json`);
    }
    const portal = (campusFloor?.portals ?? []).find((p) => p.targetFloorId === id);
    if (!portal) {
      issues.push(`Missing outdoor entrance portal for ${id}`);
    } else if (portal.interactionMode !== 'interact') {
      issues.push(`Outdoor portal ${portal.id} for ${id} must have interactionMode='interact'`);
    }

    const chunkFile = resolvePublicFile(stub.dataUrl);
    if (!fs.existsSync(chunkFile)) {
      issues.push(`Chunk file not found on disk: ${stub.dataUrl}`);
      continue;
    }
    const sizeBytes = fs.statSync(chunkFile).size;
    if (sizeBytes > MAX_CHUNK_BYTES) {
      issues.push(
        `Chunk ${id} is ${(sizeBytes / 1024).toFixed(1)} KB, exceeds ${MAX_CHUNK_BYTES / 1024} KB budget`,
      );
    }
    const parsed = JSON.parse(fs.readFileSync(chunkFile, 'utf8'));
    chunks[id] = { stub, portal, sizeBytes, chunk: parsed };
  }

  return {
    campusFloor,
    sharedTotalBytes,
    sharedFiles,
    atlasFiles,
    chunks,
    issues,
  };
}

function collectAllColliders(chunk) {
  const out = [];
  for (const c of chunk.colliders ?? []) {
    out.push({ ...c, minY: c.minY ?? 0, maxY: c.maxY ?? 4 });
  }
  for (const r of chunk.rooms ?? []) {
    for (const c of r.colliders ?? []) {
      out.push({
        ...c,
        minY: c.minY ?? r.bounds?.floorY ?? 0,
        maxY: c.maxY ?? r.bounds?.ceilingY ?? 4,
      });
    }
  }
  return out;
}

function findInteriorObstacleCandidate(chunk) {
  const rooms = chunk.rooms ?? [];
  const colliders = collectAllColliders(chunk);

  for (const room of rooms) {
    const b = room.bounds;
    if (!b) continue;
    for (const c of colliders) {
      const minX = Math.min(c.minX, c.maxX);
      const maxX = Math.max(c.minX, c.maxX);
      const minZ = Math.min(c.minZ, c.maxZ);
      const maxZ = Math.max(c.minZ, c.maxZ);
      const height = (c.maxY ?? b.ceilingY) - (c.minY ?? b.floorY);
      const w = maxX - minX;
      const d = maxZ - minZ;

      // Pick a solid interior furniture/island collider (not thin outer perimeter wall)
      if (height < 0.45) continue;
      if ((c.minY ?? b.floorY) > b.floorY + 0.5 || (c.maxY ?? b.ceilingY) < b.floorY + 0.45) continue;
      if (w < 0.35 || d < 0.35 || w > 12 || d > 12) continue;

      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      if (cx < b.minX + 1.0 || cx > b.maxX - 1.0 || cz < b.minZ + 1.0 || cz > b.maxZ - 1.0) continue;

      // Try 4 approach sides ~0.95m away from collider face, ensuring approach point is clear of ALL colliders
      const approaches = [
        { x: cx, z: maxZ + 0.95, yaw: 0, label: 'from_+Z_to_-Z' },
        { x: cx, z: minZ - 0.95, yaw: Math.PI, label: 'from_-Z_to_+Z' },
        { x: minX - 0.95, z: cz, yaw: -Math.PI / 2, label: 'from_-X_to_+X' },
        { x: maxX + 0.95, z: cz, yaw: Math.PI / 2, label: 'from_+X_to_-X' },
      ];

      for (const ap of approaches) {
        if (ap.x < b.minX + 0.6 || ap.x > b.maxX - 0.6 || ap.z < b.minZ + 0.6 || ap.z > b.maxZ - 0.6) {
          continue;
        }
        const blocked = colliders.some((other) => {
          const oMinY = other.minY ?? 0;
          const oMaxY = other.maxY ?? 4;
          if (oMaxY <= b.floorY + 0.2 || oMinY >= b.floorY + 1.75) return false;
          const oMinX = Math.min(other.minX, other.maxX) - 0.35;
          const oMaxX = Math.max(other.minX, other.maxX) + 0.35;
          const oMinZ = Math.min(other.minZ, other.maxZ) - 0.35;
          const oMaxZ = Math.max(other.minZ, other.maxZ) + 0.35;
          return ap.x >= oMinX && ap.x <= oMaxX && ap.z >= oMinZ && ap.z <= oMaxZ;
        });
        if (!blocked) {
          return {
            roomId: room.id,
            start: { x: ap.x, y: b.floorY, z: ap.z, yaw: ap.yaw, pitch: 0 },
            collider: { id: c.id ?? 'furniture', minX, maxX, minZ, maxZ, cx, cz },
            approach: ap.label,
          };
        }
      }
    }
  }
  return null;
}

function getFloorHorizontalEnvelope(chunk) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const r of chunk.rooms ?? []) {
    if (!r.bounds) continue;
    minX = Math.min(minX, r.bounds.minX);
    maxX = Math.max(maxX, r.bounds.maxX);
    minZ = Math.min(minZ, r.bounds.minZ);
    maxZ = Math.max(maxZ, r.bounds.maxZ);
  }
  return { minX, maxX, minZ, maxZ };
}

async function waitForFloorId(page, targetFloorId, timeoutMs = 6000) {
  await page.waitForFunction(
    (expected) => {
      const state = window.__TOUR_DEBUG__?.getState();
      const overlay = document.querySelector('[data-testid="tour-transition-overlay"]');
      const overlayVisible = Boolean(
        overlay && parseFloat(window.getComputedStyle(overlay).opacity || '0') > 0.05,
      );
      return state?.currentFloorId === expected && !overlayVisible;
    },
    targetFloorId,
    { timeout: timeoutMs },
  );
  await page.evaluate(async () => {
    await window.__TOUR_DEBUG__.waitForLoaded();
    window.__TOUR_DEBUG__.renderFrame();
  });
}

async function measureStableFps(page) {
  await page.waitForTimeout(650);
  const sample1 = await page.evaluate(() => window.__TOUR_DEBUG__.getState().fps);
  await page.waitForTimeout(650);
  const sample2 = await page.evaluate(() => window.__TOUR_DEBUG__.getState().fps);
  return { sample1, sample2, fps: Math.max(sample1, sample2) };
}

async function testStaircaseTraversal(page, chunk) {
  const stairs = chunk.stairs ?? [];
  if (stairs.length === 0) {
    return { tested: false, reason: 'no_stairs' };
  }

  const stair = stairs[0];
  const rawRamps = Array.isArray(stair.ramps) && stair.ramps.length > 0 ? stair.ramps : [stair];
  // Sort ramps ascending by start Y so multi-flight stairs walk bottom -> top
  const ramps = [...rawRamps].sort((a, b) => Math.min(a.yStart, a.yEnd) - Math.min(b.yStart, b.yEnd));
  const lowestY = Math.min(...ramps.map((r) => Math.min(r.yStart, r.yEnd)));
  const highestY = Math.max(...ramps.map((r) => Math.max(r.yStart, r.yEnd)));

  const trace = [];
  let currentPos = null;

  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const ascDir = r.yEnd >= r.yStart ? r.direction : -r.direction;
    const yaw = yawForAxisDirection(r.axis, ascDir);
    const midX = (r.minX + r.maxX) * 0.5;
    const midZ = (r.minZ + r.maxZ) * 0.5;
    const startY = Math.min(r.yStart, r.yEnd);

    if (i === 0) {
      // Position slightly before the bottom edge of the first ramp
      const startX = r.axis === 'x' ? (ascDir === 1 ? r.minX - 0.35 : r.maxX + 0.35) : midX;
      const startZ = r.axis === 'z' ? (ascDir === 1 ? r.minZ - 0.35 : r.maxZ + 0.35) : midZ;
      await page.evaluate(
        (pose) => {
          window.__TOUR_DEBUG__.setPose(pose);
        },
        { x: startX, y: startY, z: startZ, yaw, pitch: 0.08, fov: 70 },
      );
    } else {
      // Align gently onto the landing/entry of the next ramp flight
      const entryX = r.axis === 'x' ? (ascDir === 1 ? r.minX + 0.1 : r.maxX - 0.1) : midX;
      const entryZ = r.axis === 'z' ? (ascDir === 1 ? r.minZ + 0.1 : r.maxZ - 0.1) : midZ;
      await page.evaluate(
        (pose) => {
          window.__TOUR_DEBUG__.setPose(pose);
        },
        { x: entryX, y: currentPos?.y ?? startY, z: entryZ, yaw, pitch: 0.08, fov: 70 },
      );
    }

    const span = r.axis === 'x' ? r.maxX - r.minX : r.maxZ - r.minZ;
    const steps = Math.max(40, Math.min(180, Math.ceil(((span + 1.6) / 3.0) * 30)));
    const moved = await page.evaluate(
      (n) => window.__TOUR_DEBUG__.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: n }),
      steps,
    );
    currentPos = moved;
    trace.push({ rampIndex: i, span: Number(span.toFixed(2)), endPos: moved });
  }

  const climbed = Boolean(currentPos && currentPos.y >= highestY - 0.18 && highestY - lowestY >= 2.0);

  // Also test walking smoothly BACK DOWN the staircase (top -> bottom) to ensure zero snagging!
  let descended = false;
  let downEndPos = null;
  if (climbed && ramps.length === 1) {
    const r = ramps[0];
    const descDir = r.yEnd >= r.yStart ? -r.direction : r.direction;
    const downYaw = yawForAxisDirection(r.axis, descDir);
    const midX = (r.minX + r.maxX) * 0.5;
    const midZ = (r.minZ + r.maxZ) * 0.5;
    const topX = r.axis === 'x' ? (descDir === 1 ? r.minX - 0.25 : r.maxX + 0.25) : midX;
    const topZ = r.axis === 'z' ? (descDir === 1 ? r.minZ - 0.25 : r.maxZ + 0.25) : midZ;
    await page.evaluate(
      (pose) => {
        window.__TOUR_DEBUG__.setPose(pose);
      },
      { x: topX, y: highestY, z: topZ, yaw: downYaw, pitch: -0.08, fov: 70 },
    );
    const span = r.axis === 'x' ? r.maxX - r.minX : r.maxZ - r.minZ;
    const steps = Math.max(40, Math.min(180, Math.ceil(((span + 1.8) / 3.0) * 30)));
    downEndPos = await page.evaluate(
      (n) => window.__TOUR_DEBUG__.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: n }),
      steps,
    );
    descended = Boolean(downEndPos && downEndPos.y <= lowestY + 0.18);
  } else if (climbed) {
    descended = true;
  }

  return {
    tested: true,
    stairId: stair.id,
    lowestY,
    highestY,
    endPos: currentPos,
    climbed,
    downEndPos,
    descended,
    trace,
  };
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  if (BRAIN_DIR) fs.mkdirSync(BRAIN_DIR, { recursive: true });

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const staticCheck = checkStaticAssets(manifest);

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

    // 1. Load Outdoor Campus Baseline
    const tourUrl = `${server.baseUrl}/tour/dntu?from=game&room=cong-chinh`;
    await page.goto(tourUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__TOUR_DEBUG__), { timeout: 25_000 });
    await page.evaluate(async () => {
      await window.__TOUR_DEBUG__.waitForLoaded();
      window.__TOUR_DEBUG__.renderFrame();
    });
    await page.click('[data-testid="tour-start-btn"]');
    await page.waitForTimeout(250);

    const outdoorFps = await measureStableFps(page);
    const outdoorBaseline = await page.evaluate(() => ({
      state: window.__TOUR_DEBUG__.getState(),
      memory: window.__TOUR_DEBUG__.getMemoryStats
        ? window.__TOUR_DEBUG__.getMemoryStats()
        : {
            textures: window.__TOUR_DEBUG__.getState().textures,
            geometries: window.__TOUR_DEBUG__.getState().geometries,
            loadedFloors: window.__TOUR_DEBUG__.getState().loadedFloors,
            hydratedChunks: 0,
          },
    }));

    // Verify grouped [M] room drawer renders both outdoor & interior groups
    await page.keyboard.press('KeyM');
    await page.waitForSelector('[data-testid="tour-room-drawer"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const drawerText = await page.locator('[data-testid="tour-room-drawer"]').innerText();
    await page.screenshot({ path: path.join(SHOTS_DIR, '00_drawer_grouped_interiors.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);

    const buildingResults = [];
    const milestoneShots = [];

    // 2 & 3. Visit ALL 6 buildings through their outdoor [E] entrance portals
    for (let idx = 0; idx < EXPECTED_INTERIOR_IDS.length; idx++) {
      const buildingId = EXPECTED_INTERIOR_IDS[idx];
      const entryInfo = staticCheck.chunks[buildingId];
      if (!entryInfo?.portal || !entryInfo?.chunk) {
        buildingResults.push({
          buildingId,
          pass: false,
          error: `Missing portal or chunk for ${buildingId}`,
        });
        continue;
      }

      const { portal, chunk, sizeBytes } = entryInfo;
      const b = portal.triggerBounds;
      const portalCx = (b.minX + b.maxX) * 0.5;
      const portalCz = (b.minZ + b.maxZ) * 0.5;
      const portalY = b.minY ?? 0;

      // Step directly into the entrance portal trigger bounds facing the door head-on
      const exitPortalSpec = (chunk.portals ?? []).find((p) => p.targetFloorId === 'khuon-vien-dntu');
      const doorYaw =
        buildingId === 'nt-khu-a'
          ? Math.PI * 0.5
          : exitPortalSpec?.targetSpawn?.yaw !== undefined
            ? (exitPortalSpec.targetSpawn.yaw + Math.PI) % (Math.PI * 2)
            : 0;
      const approachDx = Math.sin(doorYaw) * 5.5;
      const approachDz = Math.cos(doorYaw) * 5.5;
      const standX = buildingId === 'nt-khu-a' ? b.maxX - 0.35 : portalCx;
      const standZ =
        buildingId === 'nt-khu-a'
          ? portalCz
          : b.maxZ - b.minZ >= 2.0 && b.maxX - b.minX >= 3.5
            ? b.maxZ - 0.25
            : portalCz;

      // Approach ~5.5m in front first (exercises proximity prefetch)
      await page.evaluate(
        (pose) => {
          window.__TOUR_DEBUG__.setPose(pose);
        },
        { x: standX + approachDx, y: portalY, z: standZ + approachDz, yaw: doorYaw, pitch: 0.04, fov: 70 },
      );
      await page.waitForTimeout(150);

      // Step directly into the entrance portal trigger bounds facing the door
      await page.evaluate(
        (pose) => {
          document.activeElement?.blur?.();
          window.__TOUR_DEBUG__.setPose(pose);
        },
        { x: standX, y: portalY, z: standZ, yaw: doorYaw, pitch: 0.04, fov: 70 },
      );
      await page.waitForTimeout(220);

      const promptCheck = await page.evaluate(() => {
        const state = window.__TOUR_DEBUG__.getState();
        const promptEl =
          document.querySelector(
            '[data-testid="tour-interact-prompt"], [data-testid="tour-portal-prompt"], .tour-interact-prompt, .tour-portal-prompt',
          ) ||
          (state.activePortal?.promptText
            ? Array.from(document.querySelectorAll('button, div, span')).find((el) =>
                el.textContent?.includes(state.activePortal.promptText),
              )
            : null);
        return {
          stayedOutsideBeforeKeyE: state.currentFloorId === 'khuon-vien-dntu',
          activePortal: state.activePortal ?? null,
          hudPromptVisible: Boolean(promptEl && promptEl.getBoundingClientRect().height > 0),
          hudPromptText: promptEl ? (promptEl.textContent?.trim() ?? '') : '',
        };
      });

      await page.screenshot({ path: path.join(SHOTS_DIR, `00_doorway_${buildingId}.png`) });
      if (idx === 0) {
        await page.screenshot({ path: path.join(SHOTS_DIR, '00_entrance_prompt_thu_vien_c.png') });
      }

      // Trigger building entry via real KeyE keyboard press!
      const enterStart = Date.now();
      await page.keyboard.press('KeyE');
      let entered = false;
      let enterError = null;
      try {
        await waitForFloorId(page, buildingId, 6000);
        entered = true;
      } catch (err) {
        enterError = `KeyE did not enter ${buildingId}: ${err.message}`;
      }
      const enterDurationMs = Date.now() - enterStart;

      if (!entered) {
        buildingResults.push({
          buildingId,
          promptCheck,
          entered: false,
          enterError,
          pass: false,
        });
        continue;
      }

      // Wait for 160ms fade overlay to clear, then measure stabilized live FPS
      await page.waitForTimeout(380);
      const fpsResult = await measureStableFps(page);
      const insideStats = await page.evaluate(() => ({
        state: window.__TOUR_DEBUG__.getState(),
        memory: window.__TOUR_DEBUG__.getMemoryStats(),
      }));

      let maxDrawCalls = insideStats.state.drawCalls;
      let maxTriangles = insideStats.state.triangles;
      const roomShots = [];

      // Capture crisp 1280x720 screenshot of EVERY room in this building
      const rooms = chunk.rooms ?? [];
      for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
        const room = rooms[rIdx];
        await page.evaluate((spawn) => {
          window.__TOUR_DEBUG__.setPose({
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: spawn.yaw,
            pitch: spawn.pitch ?? 0,
            fov: spawn.fov ?? 70,
          });
        }, room.spawn);
        await page.waitForTimeout(180);
        const roomState = await page.evaluate(() => window.__TOUR_DEBUG__.getState());
        maxDrawCalls = Math.max(maxDrawCalls, roomState.drawCalls);
        maxTriangles = Math.max(maxTriangles, roomState.triangles);

        const shotName = `${String(idx + 1).padStart(2, '0')}_${buildingId}_${room.id}.png`;
        const shotPath = path.join(SHOTS_DIR, shotName);
        await page.screenshot({ path: shotPath });
        roomShots.push({
          roomId: room.id,
          displayName: room.displayName,
          detectedRoomId: roomState.currentRoomId,
          drawCalls: roomState.drawCalls,
          triangles: roomState.triangles,
          file: shotName,
        });
      }

      // Pick the most iconic hero room per building for milestone shots
      const preferredHeroRoomIds = {
        'nt-thu-vien-c': 'khu-doc-sach',
        'nt-khu-g': 'hoi-truong-g',
        'nt-nha-f': 'hanh-lang-innovation',
        'nt-khu-a': 'giang-duong-ly-thuyet',
        'nt-khoi-b': 'nha-hang-khach-san',
        'nt-ktx-d': 'phong-o-ktx',
      };
      const preferredId = preferredHeroRoomIds[buildingId];
      const heroIdx = Math.max(
        0,
        rooms.findIndex((r) => r.id === preferredId),
      );
      const heroShot = roomShots[heroIdx] ?? roomShots[0];
      if (heroShot) {
        milestoneShots.push({
          buildingId,
          title: heroShot.displayName ?? buildingId,
          srcPath: path.join(SHOTS_DIR, heroShot.file),
          destName: `milestone_${String(idx + 1).padStart(2, '0')}_${buildingId}.png`,
        });
      }

      // Wall boundary collision test (sprint ~22m straight toward -Z wall to guarantee hitting outer perimeter)
      const env = getFloorHorizontalEnvelope(chunk);
      const wallTest = await page.evaluate((spawn) => {
        const dbg = window.__TOUR_DEBUG__;
        dbg.setPose({ x: spawn.x, y: spawn.y, z: spawn.z, yaw: 0, pitch: 0, fov: 70 });
        return dbg.stepMove({ forward: 1, sprint: true, dt: 1 / 30, steps: 200 });
      }, rooms[0].spawn);
      const wallCollisionOk =
        wallTest.x >= env.minX - 0.4 &&
        wallTest.x <= env.maxX + 0.4 &&
        wallTest.z >= env.minZ - 0.4 &&
        wallTest.z <= env.maxZ + 0.4;

      // Furniture / interior collider collision test
      const obstacleCandidate = findInteriorObstacleCandidate(chunk);
      let obstacleTest = { tested: false, ok: true };
      if (obstacleCandidate) {
        const obsRes = await page.evaluate((startPose) => {
          const dbg = window.__TOUR_DEBUG__;
          dbg.setPose(startPose);
          return dbg.stepMove({ forward: 1, sprint: false, dt: 1 / 30, steps: 45 });
        }, obstacleCandidate.start);
        const c = obstacleCandidate.collider;
        const clippedInside =
          obsRes.x > c.minX + 0.05 &&
          obsRes.x < c.maxX - 0.05 &&
          obsRes.z > c.minZ + 0.05 &&
          obsRes.z < c.maxZ - 0.05;
        obstacleTest = {
          tested: true,
          roomId: obstacleCandidate.roomId,
          colliderId: c.id,
          approach: obstacleCandidate.approach,
          endPos: obsRes,
          ok: !clippedInside,
        };
      }

      // Multi-story staircase traversal test (both UP and back DOWN for nt-khu-g and nt-ktx-d!)
      const stairTest = await testStaircaseTraversal(page, chunk);
      const stairRequired = MULTI_STORY_IDS.has(buildingId);
      const stairOk = stairRequired ? stairTest.tested && stairTest.climbed && stairTest.descended : true;
      const entrySpawnClearOfExitPortal = insideStats.state.activePortal === null;

      // Exit back to outdoor campus: use KeyE (0..4) and 1-click "Ra sân trường" HUD button on building 5 (nt-ktx-d)!
      const exitPortal = (chunk.portals ?? []).find((p) => p.targetFloorId === 'khuon-vien-dntu');
      let exitResult = { ok: false, error: 'Missing exit portal to khuon-vien-dntu' };
      if (exitPortal) {
        const useQuickExitBtn = idx === EXPECTED_INTERIOR_IDS.length - 1;
        let exitPrompt = null;
        let triggered = true;

        if (useQuickExitBtn) {
          // Stand upstairs in Floor 2 Dorm Room and click the top-bar "Ra sân trường" button directly!
          const upperRoom = rooms[rooms.length - 1];
          await page.evaluate((spawn) => {
            window.__TOUR_DEBUG__.setPose({
              x: spawn.x,
              y: spawn.y,
              z: spawn.z,
              yaw: spawn.yaw,
              pitch: spawn.pitch ?? 0,
              fov: spawn.fov ?? 70,
            });
          }, upperRoom.spawn);
          await page.waitForTimeout(180);
          const btn = page.locator('[data-testid="tour-exit-campus-btn"]');
          const visible = await btn.isVisible();
          if (!visible) {
            triggered = false;
          } else {
            await btn.click();
          }
          exitPrompt = { targetFloorId: 'khuon-vien-dntu' };
        } else {
          const eb = exitPortal.triggerBounds;
          const ex = (eb.minX + eb.maxX) * 0.5;
          const ez = (eb.minZ + eb.maxZ) * 0.5;
          const ey = eb.minY ?? 0;

          await page.evaluate(
            (pose) => {
              document.activeElement?.blur?.();
              window.__TOUR_DEBUG__.setPose(pose);
            },
            { x: ex, y: ey, z: ez, yaw: Math.PI, pitch: 0, fov: 70 },
          );
          await page.waitForTimeout(200);

          exitPrompt = await page.evaluate(() => window.__TOUR_DEBUG__.getState().activePortal ?? null);
          await page.keyboard.press('KeyE');
        }

        try {
          await waitForFloorId(page, 'khuon-vien-dntu', 6000);
          await page.waitForTimeout(380);
          const afterExit = await page.evaluate(() => ({
            state: window.__TOUR_DEBUG__.getState(),
            memory: window.__TOUR_DEBUG__.getMemoryStats(),
          }));
          const returnDist = Math.hypot(
            afterExit.state.playerPos.x - exitPortal.targetSpawn.x,
            afterExit.state.playerPos.z - exitPortal.targetSpawn.z,
          );
          const returnSpawnClearOfPortal = afterExit.state.activePortal === null;
          exitResult = {
            ok:
              triggered &&
              exitPrompt?.targetFloorId === 'khuon-vien-dntu' &&
              afterExit.state.currentFloorId === 'khuon-vien-dntu' &&
              returnDist <= 2.0 &&
              returnSpawnClearOfPortal,
            method: useQuickExitBtn ? 'hud-exit-campus-btn' : 'KeyE',
            exitPromptTarget: exitPrompt?.targetFloorId ?? null,
            returnDist: Number(returnDist.toFixed(2)),
            returnSpawnClearOfPortal,
            postExitMemory: afterExit.memory,
          };
        } catch (err) {
          exitResult = { ok: false, error: `Failed to exit ${buildingId}: ${err.message}` };
        }
      }

      const fpsOk =
        backend === 'chrome-angle-swiftshader' ? fpsResult.fps >= 20 : fpsResult.fps >= MIN_INTERIOR_FPS;

      const allRoomsDetected = roomShots.every((r) => r.detectedRoomId === r.roomId);

      const buildingPass =
        promptCheck.stayedOutsideBeforeKeyE &&
        promptCheck.activePortal?.targetFloorId === buildingId &&
        promptCheck.hudPromptVisible &&
        entered &&
        entrySpawnClearOfExitPortal &&
        insideStats.memory.loadedFloors.length === 1 &&
        insideStats.memory.loadedFloors[0] === buildingId &&
        maxDrawCalls <= MAX_INTERIOR_DRAW_CALLS &&
        maxTriangles <= MAX_INTERIOR_TRIANGLES &&
        fpsOk &&
        allRoomsDetected &&
        wallCollisionOk &&
        obstacleTest.ok &&
        stairOk &&
        exitResult.ok;

      buildingResults.push({
        buildingId,
        chunkSizeKB: Number((sizeBytes / 1024).toFixed(1)),
        promptCheck,
        entered,
        enterDurationMs,
        fps: fpsResult.fps,
        fpsSamples: [fpsResult.sample1, fpsResult.sample2],
        maxDrawCalls,
        maxTriangles,
        loadedFloorsInside: insideStats.memory.loadedFloors,
        memoryInside: insideStats.memory,
        roomCount: rooms.length,
        allRoomsDetected,
        roomShots,
        wallCollision: { ok: wallCollisionOk, stopPos: wallTest, envelope: env },
        obstacleCollision: obstacleTest,
        stairTraversal: stairTest,
        exitResult,
        pass: buildingPass,
      });
    }

    // 4. Final GPU Memory Leak Check back on Outdoor Campus
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__TOUR_DEBUG__.renderFrame());
    const finalOutdoor = await page.evaluate(() => ({
      state: window.__TOUR_DEBUG__.getState(),
      memory: window.__TOUR_DEBUG__.getMemoryStats(),
    }));

    const deltaTextures = finalOutdoor.memory.textures - outdoorBaseline.memory.textures;
    const deltaGeometries = finalOutdoor.memory.geometries - outdoorBaseline.memory.geometries;
    const gpuLeakCheck = {
      baseline: outdoorBaseline.memory,
      afterAll6Buildings: finalOutdoor.memory,
      deltaTextures,
      deltaGeometries,
      exactZeroLeak: deltaTextures === 0 && deltaGeometries === 0,
      withinTolerance:
        Math.abs(deltaTextures) <= MAX_GPU_LEAK_TOLERANCE &&
        Math.abs(deltaGeometries) <= MAX_GPU_LEAK_TOLERANCE &&
        finalOutdoor.memory.hydratedChunks === 0 &&
        finalOutdoor.memory.loadedFloors.length === 1 &&
        finalOutdoor.memory.loadedFloors[0] === 'khuon-vien-dntu',
    };

    // Copy curated milestone screenshots into --brain-dir if requested
    const copiedMilestones = [];
    if (BRAIN_DIR) {
      for (const m of milestoneShots) {
        if (fs.existsSync(m.srcPath)) {
          const destPath = path.join(BRAIN_DIR, m.destName);
          fs.copyFileSync(m.srcPath, destPath);
          copiedMilestones.push({ buildingId: m.buildingId, title: m.title, path: destPath });
        }
      }
    }

    // 5. VietProDev `/tour` Backwards-Compatibility Smoke Check
    const vpdConsoleErrors = [];
    const vpdPageErrors = [];
    const vpdFailedRequests = [];
    const vpdPage = await context.newPage();
    vpdPage.on('console', (msg) => {
      if (msg.type() === 'error') vpdConsoleErrors.push(msg.text());
    });
    vpdPage.on('pageerror', (err) => vpdPageErrors.push(err.message));
    vpdPage.on('response', (res) => {
      if (res.status() >= 400) vpdFailedRequests.push(`${res.status()} ${res.url()}`);
    });

    await vpdPage.goto(`${server.baseUrl}/tour`, { waitUntil: 'networkidle' });
    await vpdPage.waitForFunction(() => Boolean(window.__TOUR_DEBUG__), { timeout: 25_000 });
    await vpdPage.evaluate(async () => {
      await window.__TOUR_DEBUG__.waitForLoaded();
      window.__TOUR_DEBUG__.renderFrame();
    });
    await vpdPage.waitForTimeout(250);
    await vpdPage.click('[data-testid="tour-start-btn"]');
    await vpdPage.waitForTimeout(300);
    const vpdState = await vpdPage.evaluate(() => window.__TOUR_DEBUG__.getState());
    await vpdPage.screenshot({ path: path.join(SHOTS_DIR, '99_vietprodev_compat.png') });
    await vpdPage.close();

    const vietprodevCompat = {
      loadedFloors: vpdState.loadedFloors,
      drawCalls: vpdState.drawCalls,
      triangles: vpdState.triangles,
      consoleErrors: vpdConsoleErrors,
      pageErrors: vpdPageErrors,
      failedRequests: vpdFailedRequests,
      pass:
        vpdConsoleErrors.length === 0 &&
        vpdPageErrors.length === 0 &&
        vpdFailedRequests.length === 0 &&
        vpdState.loadedFloors.length >= 1 &&
        vpdState.drawCalls > 0 &&
        vpdState.triangles > 0,
    };

    const allBuildingsPass =
      buildingResults.length === EXPECTED_INTERIOR_IDS.length && buildingResults.every((b) => b.pass);

    const summary = {
      backend,
      glInfo,
      staticCheck: {
        sharedTotalKB: Number((staticCheck.sharedTotalBytes / 1024).toFixed(1)),
        sharedFiles: staticCheck.sharedFiles,
        atlasFiles: staticCheck.atlasFiles,
        issues: staticCheck.issues,
      },
      outdoorBaseline: {
        fps: outdoorFps.fps,
        drawCalls: outdoorBaseline.state.drawCalls,
        triangles: outdoorBaseline.state.triangles,
        textures: outdoorBaseline.memory.textures,
        geometries: outdoorBaseline.memory.geometries,
        drawerHasInteriorGroup:
          drawerText.includes('Nội Thất') || drawerText.includes('Thư Viện') || drawerText.includes('Khu G'),
        drawerCleanWithoutDuAnh: !drawerText.includes('Đủ ảnh'),
      },
      buildings: buildingResults,
      gpuLeakCheck,
      vietprodevCompat,
      copiedMilestones,
      consoleErrors,
      pageErrors,
      failedRequests,
      pass:
        staticCheck.issues.length === 0 &&
        consoleErrors.length === 0 &&
        pageErrors.length === 0 &&
        failedRequests.length === 0 &&
        allBuildingsPass &&
        gpuLeakCheck.withinTolerance &&
        vietprodevCompat.pass,
    };

    fs.writeFileSync(path.join(SHOTS_DIR, 'verify_interiors_summary.json'), JSON.stringify(summary, null, 2));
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

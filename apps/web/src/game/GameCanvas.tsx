import Phaser from 'phaser';
import { ShowroomScene } from './showroom-scene';
import { MartialScene } from './martial-scene';
import { useEffect, useRef } from 'react';
import { useUi } from '../lib/store';
import { followSize, screenDensity, sharpenText, skipPixelCopies } from './view';
import { startWeatherSync } from './weather-sync';
import { CaveScene } from './cave-scene';
import {
  ApartmentScene,
  BidaScene,
  ComGaScene,
  CompanyScene,
  CyberNetScene,
  FarmScene,
  FarmValleyScene,
  OceanScene,
  TownScene,
  UniversityScene,
} from './scenes';

export let game: Phaser.Game | null = null;

const SOFTWARE_WEBGL_RE =
  /(swiftshader|subzero|software|llvmpipe|softpipe|lavapipe|microsoft basic render|warp|mesa offscreen)/i;

/**
 * Detect whether the browser provides a true hardware-accelerated WebGL context.
 * Chromium can still return a WebGL context via ANGLE Vulkan SwiftShader even with
 * `failIfMajorPerformanceCaveat: true`, burning ~40ms/frame (20-26 FPS) on CPU.
 * Falling back to Phaser.CANVAS on software rasterizers yields locked 60 FPS (~1.6ms render).
 */
function hasHardwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl', {
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null) ?? gl.getParameter(gl.RENDERER) ?? '',
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (SOFTWARE_WEBGL_RE.test(renderer)) return false;
    return true;
  } catch {
    return false;
  }
}

export function GameCanvas() {
  useEffect(() => startWeatherSync(), []);
  // Task 49 — the browser context menu must NEVER pop up anywhere on the game page (in-game
  // right-click is the weapon skill / combat special). The listener runs in the capture phase so
  // it wins over any stopPropagation deeper in the tree, and only editable fields (inputs,
  // textareas, selects, contenteditable) keep the native menu for text actions.
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el?.closest('input, textarea, select, [contenteditable]')) e.preventDefault();
    };
    window.addEventListener('contextmenu', onContextMenu, { capture: true });
    return () => window.removeEventListener('contextmenu', onContextMenu, { capture: true });
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  const roomKind = useUi((s) => s.room.kind);

  useEffect(() => {
    if (!ref.current) return;
    sharpenText();
    skipPixelCopies();
    const currentGame = new Phaser.Game({
      type: hasHardwareWebGL() ? Phaser.WEBGL : Phaser.CANVAS,
      parent: ref.current,
      backgroundColor: '#2a2438',
      roundPixels: false,
      render: {
        pixelArt: false,
        antialias: false,
        antialiasGL: false,
        roundPixels: false,
        powerPreference: 'high-performance',
      },
      fps: {
        smoothStep: false,
        deltaHistory: 1,
      },
      scale: {
        mode: Phaser.Scale.NONE,
        width: Math.round(ref.current.clientWidth * screenDensity()) || 1,
        height: Math.round(ref.current.clientHeight * screenDensity()) || 1,
        zoom: 1 / screenDensity(),
      },
      input: { keyboard: true, mouse: { preventDefaultWheel: false } },
      audio: { noAudio: true },
      banner: false,
      scene: [
        TownScene,
        ShowroomScene,
        MartialScene,
        CaveScene,
        ApartmentScene,
        CompanyScene,
        UniversityScene,
        ComGaScene,
        BidaScene,
        CyberNetScene,
        FarmScene,
        FarmValleyScene,
        OceanScene,
      ],
    });
    game = currentGame;
    const stopFollowing = followSize(currentGame, ref.current);
    currentGame.canvas?.setAttribute(
      'aria-label',
      'Thế giới trò chơi. Dùng WASD, phím mũi tên hoặc nhấp chuột phải để di chuyển.',
    );

    // Lightweight 1 Hz FPS / frame-time telemetry ticker (zero Zustand/React updates while showFps is false).
    let lastPerfAt = 0;
    let lastReportAt = 0;
    let frameCount = 0;
    let emaFrameMs = 16.67;

    const onPostStep = () => {
      const now = performance.now();
      if (lastPerfAt > 0) {
        const dt = now - lastPerfAt;
        if (dt > 0 && dt < 250) {
          emaFrameMs = emaFrameMs * 0.9 + dt * 0.1;
        }
      }
      lastPerfAt = now;
      frameCount++;

      if (lastReportAt === 0) {
        lastReportAt = now;
        return;
      }
      const elapsed = now - lastReportAt;
      if (elapsed >= 1000) {
        const ui = useUi.getState();
        if (ui.showFps) {
          const fps = Math.round((frameCount * 1000) / elapsed);
          const frameMs = Math.round(emaFrameMs * 10) / 10;
          ui.setPerfStats(fps, frameMs);
        }
        frameCount = 0;
        lastReportAt = now;
      }
    };
    currentGame.events.on('poststep', onPostStep);

    return () => {
      stopFollowing();
      currentGame.events.off('poststep', onPostStep);
      currentGame.destroy(true);
      if (game === currentGame) game = null;
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('.backdrop') || document.querySelector('.panel')) {
        return;
      }

      e.preventDefault();
      const step = 0.1;
      const dir = e.deltaY < 0 ? 1 : -1;
      useUi.getState().setZoom((z) => z + dir * step);
    };

    el.addEventListener('wheel', onWheel, { passive: false });

    // Touch-only 2-finger pinch-to-zoom (strictly ignored for mouse/pen pointers -> 0 desktop impact)
    const activeTouches = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size === 2) {
        const [a, b] = Array.from(activeTouches.values());
        lastPinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !activeTouches.has(e.pointerId)) return;
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size !== 2) return;
      if (document.querySelector('.backdrop') || document.querySelector('.panel')) return;
      const [a, b] = Array.from(activeTouches.values());
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (lastPinchDist > 0) {
        const delta = (dist - lastPinchDist) * 0.0045;
        if (Math.abs(delta) > 0.008) {
          useUi.getState().setZoom((z) => z + delta);
          lastPinchDist = dist;
        }
      } else {
        lastPinchDist = dist;
      }
    };
    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) lastPinchDist = 0;
    };

    el.addEventListener('pointerdown', onPointerDown, { passive: true });
    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('pointerup', onPointerUpOrCancel, { passive: true });
    el.addEventListener('pointercancel', onPointerUpOrCancel, { passive: true });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUpOrCancel);
      el.removeEventListener('pointercancel', onPointerUpOrCancel);
    };
  }, []);

  useEffect(() => {
    const currentGame = game;
    if (!currentGame) return;
    const switchScene = () => {
      if (!game || game !== currentGame || !game.scene?.isBooted) return;
      const target = roomKind;
      const activeScenes = game.scene.getScenes(true);

      // Pause 2D Phaser completely while in 3D Horror Mode to free CPU & GPU (Section 14.5)
      if (target === 'horror') {
        for (const s of activeScenes) {
          game.scene.stop(s.scene.key);
        }
        game.loop.sleep();
        return;
      }

      if (!game.loop.running) {
        game.loop.wake();
      }

      const isTargetActive = activeScenes.some((s) => s.scene.key === target);
      if (isTargetActive && activeScenes.length === 1) return;

      for (const s of activeScenes) {
        if (s.scene.key !== target) game.scene.stop(s.scene.key);
      }
      if (!isTargetActive) {
        game.scene.start(target);
      }
    };

    // IMPORTANT: Phaser sets `game.isBooted = true` synchronously while `game.scene.isBooted`
    // stays `false` until async TextureManager finishes emitting `'ready'`. Calling `scene.start()`
    // before `scene.isBooted` queues dual `autoStart` scenes (causing Town + stale scene overlap!).
    if (currentGame.scene?.isBooted) {
      if (roomKind !== 'town' || !currentGame.scene.isActive('town')) {
        switchScene();
      }
      return;
    }

    const onReady = () => {
      switchScene();
    };
    currentGame.events.once('ready', onReady);
    return () => {
      currentGame.events.off('ready', onReady);
    };
  }, [roomKind]);

  return <div ref={ref} className="game-canvas" onContextMenu={(e) => e.preventDefault()} />;
}

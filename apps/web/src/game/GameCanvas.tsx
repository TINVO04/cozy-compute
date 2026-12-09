import Phaser from 'phaser';
import { ShowroomScene } from './showroom-scene';
import { MartialScene } from './martial-scene';
import { useEffect, useRef } from 'react';
import { useUi } from '../lib/store';
import { startWeatherSync } from './weather-sync';
import { CaveScene } from './cave-scene';
import {
  ApartmentScene,
  BidaScene,
  ComGaScene,
  CyberNetScene,
  FarmScene,
  FarmValleyScene,
  OceanScene,
  TownScene,
  UniversityScene,
} from './scenes';

export let game: Phaser.Game | null = null;

export function GameCanvas() {
  useEffect(() => startWeatherSync(), []);
  const ref = useRef<HTMLDivElement>(null);
  const roomKind = useUi((s) => s.room.kind);

  useEffect(() => {
    if (!ref.current) return;
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current,
      backgroundColor: '#2a2438',
      pixelArt: true,
      roundPixels: false,
      render: {
        pixelArt: true,
        antialias: false,
        powerPreference: 'high-performance',
      },
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      input: { keyboard: true, mouse: { preventDefaultWheel: false } },
      audio: { noAudio: true },
      banner: false,
      scene: [
        TownScene,
        ShowroomScene,
        MartialScene,
        CaveScene,
        ApartmentScene,
        UniversityScene,
        ComGaScene,
        BidaScene,
        CyberNetScene,
        FarmScene,
        FarmValleyScene,
        OceanScene,
      ],
    });
    game.canvas?.setAttribute(
      'aria-label',
      'Thế giới trò chơi. Dùng WASD, phím mũi tên hoặc nhấp chuột phải để di chuyển.',
    );
    return () => {
      game?.destroy(true);
      game = null;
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
    return () => {
      el.removeEventListener('wheel', onWheel);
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

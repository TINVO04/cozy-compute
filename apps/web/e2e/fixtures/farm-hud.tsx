import Phaser from 'phaser';
import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FarmScene } from '../../src/game/scenes';
import type { Me } from '../../src/lib/api';
import { useDevice } from '../../src/lib/device';
import { useFarmUi } from '../../src/lib/farm-store';
import { qk } from '../../src/lib/queries';
import { useUi } from '../../src/lib/store';
import { FarmHud } from '../../src/screens/panels/FarmHud';
import MobileWorldControls from '../../src/components/mobile/MobileWorldControls';
import { createFarmPreviewSnapshot } from './farm-fixture-snapshot';
import '../../src/styles.css';
import '../../src/styles/mobile.css';

const params = new URLSearchParams(location.search);
const isMobile = params.has('mobile');
const isStarter = params.has('starter');
const showGuidance = params.has('guidance');

const snapshot = createFarmPreviewSnapshot();
if (isStarter) {
  snapshot.farm.level = 1;
  snapshot.farm.xp = 35;
  snapshot.farm.currentLevelXp = 35;
  snapshot.farm.xpToNext = 120;
  snapshot.farm.tutorialStep = 0;
  snapshot.farm.tutorialClaimedSteps = [];
  snapshot.farm.wateringCanCharges = 18;
  snapshot.farm.wateringCanMaxCharges = 24;
  snapshot.farm.tools = { hoe: 1, watering_can: 1, scythe: 1 };
  snapshot.farm.valleyUnlocked = false;
  snapshot.discoveredItems = [];
  snapshot.animals = snapshot.animals.slice(0, 2);
}

const me = {
  id: snapshot.farm.ownerId,
  displayName: 'Nông Dân Biên Hòa',
  role: 'player',
  emailVerified: true,
  title: 'Nông Dân Chăm Chỉ',
  balances: { coin: 1250, fame: 180 },
  appearance: {
    body: 'classic',
    skin: '#f6d5b8',
    hair: 'short',
    hairColor: '#2d2420',
    outfit: 'casual',
    outfitColor: '#3a7a5c',
    vehicle: null,
    boat: null,
    rod: null,
    heldFish: null,
  },
} as unknown as Me;

const qc = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: Number.POSITIVE_INFINITY, refetchOnWindowFocus: false },
  },
});
qc.setQueryData(qk.farm(me.id), snapshot);
qc.setQueryData(qk.me, me);

useUi.setState({
  myUserId: me.id,
  room: { kind: 'farm', label: 'Nông Trại Biên Hòa', ownerId: me.id },
  panel: null,
  activity: null,
  activeDialogue: null,
  openModalCount: 0,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
});
useUi.getState().setWeatherOverride({
  condition: 'clear',
  solarHour: 10,
  windSpeedKmh: 8,
});

useFarmUi.setState({
  activeRoomOwnerId: me.id,
  activeFarmMap: 'farm',
  snapshot,
  activeSlot: 1,
  nearbyTarget: {
    kind: 'plot',
    id: 0,
    poiId: 'farm_plots',
    label: 'Ô đất #1',
    sublabel: 'Ruộng Khởi Đầu',
    actionHint: 'Cuốc đất',
    worldX: 35 * 32,
    worldY: 26 * 32,
    distance: 24,
  },
});

if (showGuidance) {
  useFarmUi.getState().showToolGuidance({
    message: 'Ô #1 chưa được cuốc! Chọn Cuốc [2] xới đất trước khi gieo hạt.',
    suggestedSlot: 1,
    suggestedLabel: 'Đổi sang Cuốc [2]',
  });
}

if (isMobile) {
  useDevice.setState({
    hasTouch: true,
    hasCoarsePointer: true,
    orientation: 'landscape',
    viewportTier: 'phone',
    touchMode: 'on',
    touchControlsActive: true,
    mobileUi: true,
  });
  document.documentElement.dataset.inputMode = 'touch';
  document.documentElement.dataset.mobileUi = '1';
  document.documentElement.dataset.mobileLandscape = '1';
}

(window as unknown as { farmUi: typeof useUi; farmStore: typeof useFarmUi }).farmUi = useUi;
(window as unknown as { farmUi: typeof useUi; farmStore: typeof useFarmUi }).farmStore = useFarmUi;

function FarmHudFixtureApp() {
  const canvasHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canvasHostRef.current) return;
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: canvasHostRef.current,
      pixelArt: true,
      roundPixels: true,
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      audio: { noAudio: true },
      banner: false,
      scene: [FarmScene],
    });
    (window as unknown as { farmPreview: Phaser.Game }).farmPreview = game;
    return () => {
      game.destroy(true);
    };
  }, []);

  return (
    <QueryClientProvider client={qc}>
      <div className="farm-fixture-stage">
        <div ref={canvasHostRef} className="farm-fixture-canvas" />
        <div className="hud-top">
          <div className="hud-top-left">
            <div className="location-chip">
              <span className="dot" aria-hidden="true" />
              <span>Nông Trại Biên Hòa</span>
            </div>
          </div>
        </div>
        <FarmHud me={me} />
        {isMobile ? <MobileWorldControls me={me} /> : null}
      </div>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <FarmHudFixtureApp />
  </React.StrictMode>,
);

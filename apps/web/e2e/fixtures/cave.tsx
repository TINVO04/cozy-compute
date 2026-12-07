import {
  CAVE_BASE_MAX_HP,
  CAVE_HEIGHT,
  CAVE_MAX_FLOOR,
  CAVE_WIDTH,
  caveActiveBoss,
  caveFloor,
  caveFloorChest,
  caveFloorLayout,
  type CaveAccount,
  type CaveBlessingId,
  type CaveEffect,
  type CaveEnemy,
  type CaveSnapshot,
  type MartialEffect,
} from '@cozy/game-data';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { CaveScene } from '../../src/game/cave-scene';
import { useCave } from '../../src/game/cave-state';
import { net } from '../../src/game/net';
import { qk } from '../../src/lib/queries';
import { useUi } from '../../src/lib/store';
import { CaveHud } from '../../src/screens/panels/CaveHud';
import '../../src/styles.css';

export type CaveScenarioName =
  'camp' | 'fungus-combat' | 'lava-combat' | 'boss-18' | 'blessing-modal' | 'forge-modal' | 'map-modal';

interface SentMessage {
  type: string;
  [key: string]: unknown;
}

interface CaveFixtureApi {
  game: Phaser.Game | null;
  sent: SentMessage[];
  clearSent: () => void;
  setReduced: (reduced: boolean) => void;
  showFloor: (floor: number) => void;
  showScenario: (name: CaveScenarioName) => void;
  showEffect: (effect: CaveEffect) => void;
  showMartial: (effect: MartialEffect) => void;
  emitTrade: (result: { ok: boolean; message?: string }) => void;
  openShop: (tab?: 'forge' | 'map') => void;
  closePanel: () => void;
  getState: () => {
    floor: number | null;
    biomeId: string | null;
    bossName: string | null;
    tweenCount: number;
    panel: string | null;
    reducedMotion: boolean;
  };
}

declare global {
  interface Window {
    cavePreview?: Phaser.Game | null;
    caveFixture?: CaveFixtureApi;
  }
}

let mockNowCounter = 10_000;
function nextMockNow(): number {
  mockNowCounter += 10_000;
  return mockNowCounter;
}

const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: Infinity } },
});
qc.setQueryData(qk.me, {
  id: 'cave-fixture-user',
  displayName: 'Thám Hiểm Viên',
  coin: 4250,
  appearance: {
    skin: 1,
    hairStyle: 'short',
    hairColor: 1,
    baseTop: 0,
    sword: 'sword_ancient',
  },
});

// Intercept room message registrations so fixture can emit messages without a live WebSocket room.
const localRoomHandlers = new Map<string, Set<(data: unknown) => void>>();
const origOnRoomMessage = net.onRoomMessage.bind(net);
net.onRoomMessage = <T = unknown,>(type: string, handler: (data: T) => void): (() => void) => {
  if (!localRoomHandlers.has(type)) localRoomHandlers.set(type, new Set());
  const fn = handler as (data: unknown) => void;
  localRoomHandlers.get(type)!.add(fn);
  const offOrig = origOnRoomMessage(type, handler);
  return () => {
    localRoomHandlers.get(type)?.delete(fn);
    offOrig();
  };
};

function emitRoomMessage(type: string, payload: unknown) {
  localRoomHandlers.get(type)?.forEach((fn) => fn(payload));
}

const sentMessages: SentMessage[] = [];
net.send = (type: string, msg: unknown) => {
  sentMessages.push({
    type,
    ...(typeof msg === 'object' && msg !== null ? (msg as Record<string, unknown>) : { value: msg }),
  });
};

const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
useUi.setState({
  muted: true,
  connection: 'online',
  room: { kind: 'cave', label: 'Trạm Cửa Hang Ngọc' },
  panel: null,
  activity: null,
  zoom: 0.5,
  reducedMotion: mediaQuery.matches,
});
mediaQuery.addEventListener('change', (ev) => {
  useUi.setState({ reducedMotion: ev.matches });
});

function baseAccount(overrides?: Partial<CaveAccount>): CaveAccount {
  return {
    weapon: 'ancient',
    resources: {
      stone: 24,
      iron: 16,
      crystal: 11,
      obsidian: 6,
      void_shard: 3,
    },
    coin: 4250,
    potions: 4,
    highestFloor: 17,
    ...overrides,
  };
}

function buildFloorSnapshot(
  floor: number,
  opts?: {
    now?: number;
    hp?: number;
    maxHp?: number;
    account?: Partial<CaveAccount>;
    enemies?: CaveEnemy[];
    cleared?: boolean;
    activeBlessings?: CaveBlessingId[];
    shrineChoices?: CaveBlessingId[] | null;
    comboCount?: number;
    comboMult?: number;
    comboLabel?: string;
    dodgeCdMs?: number;
    potionCdMs?: number;
    energy?: number;
    guardRemainingMs?: number;
    chestUnlocked?: boolean;
    chestOpened?: boolean;
    clearedFloorsToday?: number[];
    prompt?: string;
  },
): { snapshot: CaveSnapshot; prompt: string } {
  const now = opts?.now ?? nextMockNow();
  const safeFloor = Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(floor)));
  const layout = caveFloorLayout(safeFloor);
  const generated = safeFloor > 0 ? caveFloor(safeFloor) : { enemies: [], ores: [] };
  const enemies = opts?.enemies ?? generated.enemies;
  const maxHp = opts?.maxHp ?? CAVE_BASE_MAX_HP;
  const hp = opts?.hp ?? maxHp;
  const cleared = opts?.cleared ?? (safeFloor > 0 && enemies.every((e) => e.hp <= 0));
  const chest =
    safeFloor > 0
      ? caveFloorChest(safeFloor, opts?.chestOpened ?? false, opts?.chestUnlocked ?? cleared)
      : null;

  const snapshot: CaveSnapshot = {
    floor: safeFloor,
    hp,
    maxHp,
    account: baseAccount(opts?.account),
    enemies,
    ores: generated.ores,
    cleared,
    clearedToday: false,
    dailyDateKey: '2026-12-05',
    clearedFloorsToday: opts?.clearedFloorsToday ?? [1, 2, 3, 4, 5, 7, 10],
    biome: layout.biome,
    layout,
    chest,
    shrineChoices: opts?.shrineChoices ?? null,
    activeBlessings: opts?.activeBlessings ?? [],
    combo: {
      count: opts?.comboCount ?? 0,
      multiplier: opts?.comboMult ?? 1,
      label: opts?.comboLabel ?? '',
      expiresAt: opts?.comboCount ? now + 3200 : 0,
    },
    dodgeCooldownUntil: opts?.dodgeCdMs ? now + opts.dodgeCdMs : 0,
    potionCooldownUntil: opts?.potionCdMs ? now + opts.potionCdMs : 0,
    hazards: layout.hazards,
    boss: caveActiveBoss(safeFloor, enemies),
    combat: {
      now,
      learned: ['slash', 'wave', 'spin', 'guard', 'bolt', 'rain', 'step', 'heal'],
      energy: opts?.energy ?? 76,
      cooldowns: {
        guard: now + 2800,
      },
      casting: null,
      guardUntil: opts?.guardRemainingMs ? now + opts.guardRemainingMs : 0,
    },
  };

  const defaultPrompt =
    safeFloor === 0
      ? 'E · Mở Lò Rèn 6 Kiếm & Mua Bình Máu · Chọn Vùng Sinh Thái'
      : cleared
        ? 'E · Mở Rương Kho Báu hoặc bước vào Cổng Tầng Tiếp!'
        : 'F/Space: Đánh · Shift: Lướt Né · H: Bình Máu · 1–8: Võ Công · E: Tương tác';

  return { snapshot, prompt: opts?.prompt ?? defaultPrompt };
}

function getCaveScene(gameInstance: Phaser.Game | null): CaveScene | null {
  if (!gameInstance || !gameInstance.scene.isActive('cave')) return null;
  return gameInstance.scene.getScene('cave') as CaveScene;
}

function applySnapshot(
  gameInstance: Phaser.Game | null,
  snapshot: CaveSnapshot,
  prompt: string,
  panel: 'cave-shop' | null = null,
) {
  useUi.setState({
    connection: 'online',
    panel,
    room: {
      kind: 'cave',
      label: snapshot.floor ? `Hang Ngọc · Tầng ${snapshot.floor}/${CAVE_MAX_FLOOR}` : 'Trạm Cửa Hang Ngọc',
    },
  });
  useCave.getState().setSnapshot(snapshot);
  useCave.getState().setPrompt(prompt);

  const scene = getCaveScene(gameInstance);
  if (scene) {
    scene.drawGround(snapshot.floor);
    scene.cameras.main.centerOn(CAVE_WIDTH / 2, CAVE_HEIGHT / 2);
  }
}

function applyScenario(gameInstance: Phaser.Game | null, name: CaveScenarioName) {
  if (name === 'camp') {
    const { snapshot, prompt } = buildFloorSnapshot(0, {
      hp: 100,
      maxHp: 100,
      account: { weapon: 'ancient', coin: 4250, potions: 4, highestFloor: 15 },
      prompt: 'E · Mở Lò Rèn 6 Kiếm & Mua Bình Máu',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'fungus-combat') {
    const now = nextMockNow();
    const generated = caveFloor(7);
    const enemies: CaveEnemy[] = generated.enemies.map((e, i) => {
      if (i === 0) {
        return {
          ...e,
          hp: Math.round(e.maxHp * 0.62),
          windup: now + 320,
          windupDuration: 720,
          attackKind: 'poison_spray',
          aimAngle: Math.PI,
          statusBurnUntil: now + 2400,
        };
      }
      if (i === 1) {
        return {
          ...e,
          isElite: true,
          name: 'Mãng Xà Nấm Tinh Anh',
          hp: Math.round(e.maxHp * 0.74),
          windup: now + 410,
          windupDuration: 760,
          attackKind: 'radial_burst',
          statusSlowUntil: now + 2500,
        };
      }
      return { ...e, hp: Math.round(e.maxHp * 0.85) };
    });

    const { snapshot, prompt } = buildFloorSnapshot(7, {
      now,
      hp: 84,
      maxHp: 130,
      account: { weapon: 'crystal', coin: 2680, potions: 3, highestFloor: 12 },
      enemies,
      activeBlessings: ['lifesteal', 'swift_dodge', 'quartz_armor'],
      comboCount: 11,
      comboMult: 1.35,
      comboLabel: 'Cuồng Phong!',
      dodgeCdMs: 1400,
      energy: 68,
      guardRemainingMs: 1800,
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'lava-combat') {
    const now = nextMockNow();
    const generated = caveFloor(15);
    const enemies: CaveEnemy[] = generated.enemies.map((e) => {
      if (e.isBoss) {
        return {
          ...e,
          hp: Math.round(e.maxHp * 0.44),
          phase: 2,
          maxPhases: 2,
          enraged: true,
          windup: now + 340,
          windupDuration: 820,
          attackKind: 'meteor',
          targetX: 520,
          targetY: 420,
          statusBurnUntil: now + 3000,
        };
      }
      return {
        ...e,
        hp: Math.round(e.maxHp * 0.65),
        windup: now + 380,
        windupDuration: 700,
        attackKind: 'cone_slam',
        aimAngle: Math.PI * 0.92,
      };
    });

    const { snapshot, prompt } = buildFloorSnapshot(15, {
      now,
      hp: 76,
      maxHp: 130,
      account: { weapon: 'flame', coin: 9420, potions: 5, highestFloor: 16 },
      enemies,
      activeBlessings: ['lifesteal', 'crit_fury', 'quartz_armor'],
      comboCount: 14,
      comboMult: 1.35,
      comboLabel: 'Cuồng Phong!',
      energy: 82,
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'boss-18') {
    const now = nextMockNow();
    const generated = caveFloor(18);
    const enemies: CaveEnemy[] = generated.enemies.map((e) => {
      if (e.isBoss) {
        return {
          ...e,
          x: 780,
          y: 416,
          hp: Math.round(e.maxHp * 0.42),
          phase: 2,
          maxPhases: 3,
          enraged: true,
          windup: now + 360,
          windupDuration: 850,
          attackKind: 'meteor',
          targetX: 490,
          targetY: 416,
          statusSlowUntil: now + 2200,
        };
      }
      return {
        ...e,
        hp: Math.round(e.maxHp * 0.55),
        windup: now + 440,
        windupDuration: 780,
        attackKind: 'laser',
        aimAngle: Math.PI,
      };
    });

    const { snapshot, prompt } = buildFloorSnapshot(18, {
      now,
      hp: 34,
      maxHp: 130,
      account: {
        weapon: 'frost',
        coin: 14850,
        potions: 5,
        highestFloor: 18,
        resources: { stone: 32, iron: 21, crystal: 14, obsidian: 9, void_shard: 6 },
      },
      enemies,
      activeBlessings: ['lifesteal', 'crit_fury', 'quartz_armor'],
      comboCount: 18,
      comboMult: 1.5,
      comboLabel: 'TUYỆT KỸ!',
      energy: 92,
      prompt: 'Né thiên thạch Hư Không [Shift] · Hồi máu [H] · Tung chiêu Võ Đường [1–8]',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'blessing-modal') {
    const generated = caveFloor(9);
    const clearedEnemies = generated.enemies.map((e) => ({ ...e, hp: 0 }));
    const { snapshot, prompt } = buildFloorSnapshot(9, {
      hp: 112,
      maxHp: 130,
      account: { weapon: 'ancient', coin: 5120, potions: 4, highestFloor: 12 },
      enemies: clearedEnemies,
      cleared: true,
      chestUnlocked: true,
      chestOpened: false,
      activeBlessings: ['quartz_armor'],
      shrineChoices: ['lifesteal', 'crit_fury', 'double_miner'],
      prompt: 'E · Nhận Cổ Ngữ Chúc Phúc (Chọn 1 trong 3)',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'forge-modal' || name === 'map-modal') {
    const { snapshot, prompt } = buildFloorSnapshot(0, {
      hp: 100,
      maxHp: 100,
      account: {
        weapon: 'crystal',
        coin: 3600,
        potions: 3,
        highestFloor: 15,
        resources: { stone: 28, iron: 19, crystal: 12, obsidian: 7, void_shard: 4 },
      },
      clearedFloorsToday: [1, 2, 3, 4, 5, 7, 8, 10, 13],
      prompt: 'E · Mở Lò Rèn 6 Kiếm & Mua Bình Máu',
    });
    useCave.getState().setShopTab(name === 'map-modal' ? 'map' : 'forge');
    applySnapshot(gameInstance, snapshot, prompt, 'cave-shop');
    if (name === 'map-modal') {
      // Wait for modal mount then switch tab cleanly via DOM click if CaveShop started on forge tab.
      window.requestAnimationFrame(() => {
        const mapTab = document.getElementById('cave-tab-map');
        if (mapTab instanceof HTMLButtonElement) mapTab.click();
      });
    }
  }
}

function CaveFixtureApp() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const gameInstance = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: hostRef.current,
      backgroundColor: '#0c191d',
      pixelArt: true,
      roundPixels: true,
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      input: { keyboard: true, mouse: { preventDefaultWheel: false } },
      audio: { noAudio: true },
      banner: false,
      scene: [CaveScene],
    });

    const api: CaveFixtureApi = {
      game: gameInstance,
      sent: sentMessages,
      clearSent: () => {
        sentMessages.length = 0;
      },
      setReduced: (reduced) => {
        useUi.setState({ reducedMotion: reduced });
      },
      showFloor: (floor) => {
        const { snapshot, prompt } = buildFloorSnapshot(floor);
        applySnapshot(gameInstance, snapshot, prompt, null);
      },
      showScenario: (name) => {
        applyScenario(gameInstance, name);
      },
      showEffect: (effect) => {
        getCaveScene(gameInstance)?.effect(effect);
      },
      showMartial: (effect) => {
        emitRoomMessage('cave:martial', effect);
      },
      emitTrade: (result) => {
        emitRoomMessage('cave:trade', result);
      },
      openShop: (tab = 'forge') => {
        useCave.getState().setShopTab(tab);
        useUi.getState().setPanel('cave-shop');
        if (tab === 'map') {
          window.requestAnimationFrame(() => {
            const mapTab = document.getElementById('cave-tab-map');
            if (mapTab instanceof HTMLButtonElement) mapTab.click();
          });
        }
      },
      closePanel: () => {
        useUi.getState().setPanel(null);
      },
      getState: () => {
        const snap = useCave.getState().snapshot;
        const scene = getCaveScene(gameInstance);
        return {
          floor: snap?.floor ?? null,
          biomeId: snap?.biome.id ?? null,
          bossName: snap?.boss?.name ?? null,
          tweenCount: scene ? scene.tweens.getTweens().length : 0,
          panel: useUi.getState().panel,
          reducedMotion: useUi.getState().reducedMotion,
        };
      },
    };

    window.cavePreview = gameInstance;
    window.caveFixture = api;

    const initialParam = new URLSearchParams(window.location.search).get(
      'scenario',
    ) as CaveScenarioName | null;
    const readyTimer = window.setInterval(() => {
      if (!gameInstance.scene.isActive('cave')) return;
      window.clearInterval(readyTimer);
      applyScenario(gameInstance, initialParam ?? 'camp');
    }, 40);

    return () => {
      window.clearInterval(readyTimer);
      gameInstance.destroy(true);
      window.cavePreview = null;
      delete window.caveFixture;
    };
  }, []);

  return (
    <div
      className="world"
      style={{
        width: '100vw',
        height: '100dvh',
        position: 'relative',
        overflow: 'hidden',
        background: '#0c191d',
      }}
    >
      <div ref={hostRef} className="game-canvas" style={{ width: '100%', height: '100%' }} />
      <CaveHud />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={qc}>
    <CaveFixtureApp />
  </QueryClientProvider>,
);

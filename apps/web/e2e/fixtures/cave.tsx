import {
  CAVE_BASE_MAX_HP,
  CAVE_HEIGHT,
  CAVE_MAX_FLOOR,
  CAVE_WIDTH,
  caveActiveBoss,
  caveDifficultyTierForFloor,
  caveFloor,
  caveFloorChest,
  caveFloorLayout,
  gemDef,
  gemText,
  type CaveAccount,
  type CaveDifficultyTier,
  type CaveEffect,
  type CaveEnemy,
  type CaveHazard,
  type CaveProjectile,
  type CaveSnapshot,
  type CaveSummary,
  type CaveTripView,
  type MartialEffect,
} from '@cozy/game-data';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { CaveScene } from '../../src/game/cave-scene';
import { openCamp, useCave, type CaveShopTab } from '../../src/game/cave-state';
import { net } from '../../src/game/net';
import type { Me } from '../../src/lib/api';
import { qk } from '../../src/lib/queries';
import { useUi } from '../../src/lib/store';
import { CaveHud } from '../../src/screens/panels/CaveHud';
import { NpcDialogueStage } from '../../src/screens/panels/NpcDialogueStage';
import '../../src/styles.css';

export type CaveScenarioName =
  | 'camp'
  | 'fungus-combat'
  | 'lava-combat'
  | 'boss-18'
  | 'frost-boss-10'
  | 'amber-boss-5'
  | 'gem-modal'
  | 'lift-modal'
  | 'summary'
  | 'forge-modal'
  | 'map-modal';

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
  /** Whatever else the room may say, and a snapshot that differs in only these things. */
  emit: (type: string, data: unknown) => void;
  patch: (over: Partial<CaveSnapshot>) => void;
  snapshot: () => CaveSnapshot | null;
  openShop: (tab?: CaveShopTab) => void;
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
    essence: 12,
    temper: { ancient: 2 },
    ...overrides,
  };
}

/** The expedition a floor of the cave belongs to, half way down the region. */
function buildTrip(floor: number, done: boolean, over?: Partial<CaveTripView>): CaveTripView {
  const boss = floor % 3 === 0;
  return {
    region: Math.ceil(floor / 3),
    room: boss ? 5 : 2,
    kind: boss ? 'boss' : 'hunt',
    ...(boss ? {} : { goal: 'waves' as const }),
    layoutFloor: floor,
    task: { text: done ? 'Chọn một cửa để đi tiếp' : 'Hạ hết quái', done, now: 1, of: 3 },
    doors: done
      ? [
          { id: 'a', kind: 'elite', x: 1130, y: 330 },
          { id: 'b', kind: 'rest', x: 1130, y: 500 },
        ]
      : [],
    gems: [
      { id: 'thirst', level: 2 },
      { id: 'wind', level: 1 },
      { id: 'skin', level: 1 },
    ],
    resonant: [],
    bag: { resources: { stone: 9, iron: 5, crystal: 3, obsidian: 0, void_shard: 0 }, essence: 4 },
    carry: 0,
    things: [],
    tide: null,
    offer: null,
    core: null,
    shield: 0,
    surging: false,
    burstCost: 100,
    ...over,
  };
}

const SUMMARY: CaveSummary = {
  end: 'fall',
  region: 3,
  rooms: 4,
  kept: { resources: { stone: 5, iron: 3, crystal: 2, obsidian: 1, void_shard: 0 }, essence: 3 },
  lost: { resources: { stone: 4, iron: 2, crystal: 1, obsidian: 0, void_shard: 0 }, essence: 2 },
  gems: [
    { id: 'thirst', level: 2 },
    { id: 'skin', level: 1 },
  ],
  best: 486,
};

function buildFloorSnapshot(
  floor: number,
  opts?: {
    now?: number;
    hp?: number;
    maxHp?: number;
    account?: Partial<CaveAccount>;
    enemies?: CaveEnemy[];
    cleared?: boolean;
    trip?: Partial<CaveTripView>;
    comboCount?: number;
    comboMult?: number;
    comboLabel?: string;
    comboStep?: 1 | 2 | 3;
    dodgeCdMs?: number;
    potionCdMs?: number;
    energy?: number;
    guardRemainingMs?: number;
    chestUnlocked?: boolean;
    chestOpened?: boolean;
    haul?: number[];
    hazards?: CaveHazard[];
    projectiles?: CaveProjectile[];
    difficultyTier?: CaveDifficultyTier;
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
    dailyDateKey: '2026-12-05',
    trip: safeFloor > 0 ? buildTrip(safeFloor, cleared, opts?.trip) : null,
    haul: opts?.haul ?? [1, 0.53, 0, 0, 0, 0],
    biome: layout.biome,
    layout,
    chest,
    combo: {
      count: opts?.comboCount ?? 0,
      multiplier: opts?.comboMult ?? 1,
      label: opts?.comboLabel ?? '',
      expiresAt: opts?.comboCount ? now + 3200 : 0,
    },
    ...(safeFloor > 0 ? { comboStep: opts?.comboStep ?? 1 } : {}),
    dodgeCooldownUntil: opts?.dodgeCdMs ? now + opts.dodgeCdMs : 0,
    potionCooldownUntil: opts?.potionCdMs ? now + opts.potionCdMs : 0,
    hazards: opts?.hazards ?? layout.hazards,
    projectiles: opts?.projectiles ?? [],
    difficultyTier: opts?.difficultyTier ?? caveDifficultyTierForFloor(safeFloor),
    boss: caveActiveBoss(safeFloor, enemies),
    combat: {
      now,
      set: ['wave', 'spin', 'guard', 'rain'],
      form: { spin: 'a' },
      haste: 1,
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
      ? 'E · Mở Lò Rèn & Mua Bình Máu · Chọn Vùng Sinh Thái'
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
  panel: 'cave-shop' | 'cave-gate' | null = null,
) {
  useUi.setState({
    connection: 'online',
    room: {
      kind: 'cave',
      label: snapshot.floor ? `Hang Ngọc · Tầng ${snapshot.floor}/${CAVE_MAX_FLOOR}` : 'Trạm Cửa Hang Ngọc',
    },
  });
  if (panel) useUi.getState().setPanel(panel);
  else useUi.setState({ panel: null, activeDialogue: null });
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
      prompt: 'E · Mở Lò Rèn & Mua Bình Máu',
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
      comboCount: 11,
      comboMult: 1.35,
      comboLabel: 'Cuồng Phong!',
      comboStep: 2,
      dodgeCdMs: 1400,
      energy: 68,
      guardRemainingMs: 1800,
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'amber-boss-5') {
    const now = nextMockNow();
    const generated = caveFloor(5);
    const enemies: CaveEnemy[] = generated.enemies.map((e, i) => {
      if (e.isBoss) {
        return {
          ...e,
          bossVariant: 'amber',
          x: 720,
          y: 416,
          hp: Math.round(e.maxHp * 0.56),
          phase: 1,
          maxPhases: 2,
          aiState: 'windup',
          windup: now + 360,
          windupDuration: 1050,
          attackKind: 'dash_strike',
          aimAngle: Math.PI,
          targetX: 470,
          targetY: 416,
          skillLabel: 'Húc Cự Thạch',
        };
      }
      if (i === 1) {
        return {
          ...e,
          hp: Math.round(e.maxHp * 0.72),
          aiState: 'move',
        };
      }
      return { ...e, hp: Math.round(e.maxHp * 0.8) };
    });

    const { snapshot, prompt } = buildFloorSnapshot(5, {
      now,
      hp: 88,
      maxHp: 100,
      account: { weapon: 'iron', coin: 1450, potions: 3, highestFloor: 6 },
      enemies,
      comboCount: 6,
      comboMult: 1.2,
      comboLabel: 'Sắc Bén!',
      comboStep: 1,
      difficultyTier: caveDifficultyTierForFloor(5),
      energy: 78,
      prompt: 'Né đường húc Cự Thạch [Shift] · Phản công khi Boss choáng!',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'frost-boss-10') {
    const now = nextMockNow();
    const generated = caveFloor(10);
    const enemies: CaveEnemy[] = generated.enemies.map((e, i) => {
      if (e.isBoss) {
        return {
          ...e,
          bossVariant: 'frost',
          x: 640,
          y: 408,
          hp: Math.round(e.maxHp * 0.48),
          phase: 2,
          maxPhases: 2,
          enraged: true,
          aiState: 'windup',
          windup: now + 350,
          windupDuration: 920,
          attackKind: 'ring_nova',
          skillLabel: 'Vòng Băng Giá',
        };
      }
      if (i === 1) {
        return {
          ...e,
          isElite: true,
          affix: 'swift',
          name: 'Oán Linh Tuyết Tinh Anh',
          x: 840,
          y: 300,
          hp: Math.round(e.maxHp * 0.7),
          aiState: 'windup',
          windup: now + 420,
          windupDuration: 880,
          attackKind: 'orb_fan',
          aimAngle: Math.PI * 0.9,
        };
      }
      return { ...e, hp: Math.round(e.maxHp * 0.78) };
    });

    const projectiles: CaveProjectile[] = [
      {
        id: 'frost-p1',
        x: 730,
        y: 332,
        vx: -250,
        vy: -55,
        radius: 10,
        damage: 18,
        color: 0x38bdf8,
        kind: 'frost',
        expiresAt: now + 1800,
      },
      {
        id: 'frost-p2',
        x: 716,
        y: 356,
        vx: -260,
        vy: 15,
        radius: 10,
        damage: 18,
        color: 0x38bdf8,
        kind: 'frost',
        expiresAt: now + 1800,
      },
      {
        id: 'frost-p3',
        x: 734,
        y: 384,
        vx: -245,
        vy: 85,
        radius: 10,
        damage: 18,
        color: 0x38bdf8,
        kind: 'frost',
        expiresAt: now + 1800,
      },
    ];

    const { snapshot, prompt } = buildFloorSnapshot(10, {
      now,
      hp: 96,
      maxHp: 130,
      account: { weapon: 'ancient', coin: 6180, potions: 4, highestFloor: 12 },
      enemies,
      projectiles,
      comboCount: 12,
      comboMult: 1.35,
      comboLabel: 'Cuồng Phong!',
      comboStep: 2,
      difficultyTier: caveDifficultyTierForFloor(10),
      energy: 84,
      prompt: 'Bước vào tâm an toàn xanh ngọc hoặc lướt né Vòng Băng Giá [Shift]!',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'lava-combat') {
    const now = nextMockNow();
    const generated = caveFloor(15);
    const enemies: CaveEnemy[] = generated.enemies.map((e, i) => {
      if (e.isBoss) {
        return {
          ...e,
          bossVariant: 'magma',
          x: 660,
          y: 416,
          hp: Math.round(e.maxHp * 0.44),
          phase: 2,
          maxPhases: 2,
          enraged: true,
          aiState: 'windup',
          windup: now + 340,
          windupDuration: 920,
          attackKind: 'ring_nova',
          skillLabel: 'Vòng Lửa Dung Nham',
          statusBurnUntil: now + 3000,
        };
      }
      if (i === 1) {
        return {
          ...e,
          isElite: true,
          affix: 'shielded',
          hp: Math.round(e.maxHp * 0.65),
          aiState: 'windup',
          windup: now + 380,
          windupDuration: 840,
          attackKind: 'dash_strike',
          aimAngle: Math.PI * 0.96,
          targetX: e.x - 190,
          targetY: e.y + 18,
        };
      }
      return {
        ...e,
        hp: Math.round(e.maxHp * 0.7),
        aiState: 'move',
      };
    });

    const layout15 = caveFloorLayout(15);
    const { snapshot, prompt } = buildFloorSnapshot(15, {
      now,
      hp: 76,
      maxHp: 130,
      account: { weapon: 'flame', coin: 9420, potions: 5, highestFloor: 16 },
      enemies,
      hazards: [
        ...layout15.hazards,
        {
          id: 'temp-lava-15',
          kind: 'lava_pool',
          x: 520,
          y: 452,
          radius: 44,
          damagePerTick: 7,
          healPerTick: 0,
          tickMs: 1000,
          label: 'Dung Nham Nóng',
          expiresAt: now + 2600,
        },
      ],
      comboCount: 14,
      comboMult: 1.35,
      comboLabel: 'Cuồng Phong!',
      comboStep: 3,
      difficultyTier: caveDifficultyTierForFloor(15),
      energy: 82,
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'boss-18') {
    const now = nextMockNow();
    const generated = caveFloor(18);
    const enemies: CaveEnemy[] = generated.enemies.map((e, i) => {
      if (e.isBoss) {
        return {
          ...e,
          bossVariant: 'void',
          x: 780,
          y: 416,
          hp: Math.round(e.maxHp * 0.42),
          phase: 2,
          maxPhases: 3,
          enraged: true,
          aiState: 'windup',
          windup: now + 360,
          windupDuration: 920,
          attackKind: 'cross_laser',
          aimAngle: Math.PI / 4,
          skillLabel: 'Chữ Thập Hư Không',
          statusSlowUntil: now + 2200,
        };
      }
      if (i === 1) {
        return {
          ...e,
          isElite: true,
          affix: 'blink',
          hp: Math.round(e.maxHp * 0.58),
          aiState: 'windup',
          windup: now + 440,
          windupDuration: 780,
          attackKind: 'laser',
          aimAngle: Math.PI,
        };
      }
      return {
        ...e,
        hp: Math.round(e.maxHp * 0.62),
        aiState: 'move',
      };
    });

    const voidProjectiles: CaveProjectile[] = [
      {
        id: 'void-p1',
        x: 610,
        y: 348,
        vx: -270,
        vy: -72,
        radius: 10,
        damage: 34,
        color: 0xe879f9,
        kind: 'void',
        expiresAt: now + 1800,
      },
      {
        id: 'void-p2',
        x: 590,
        y: 416,
        vx: -285,
        vy: 0,
        radius: 10,
        damage: 34,
        color: 0xe879f9,
        kind: 'void',
        expiresAt: now + 1800,
      },
      {
        id: 'void-p3',
        x: 612,
        y: 484,
        vx: -270,
        vy: 72,
        radius: 10,
        damage: 34,
        color: 0xe879f9,
        kind: 'void',
        expiresAt: now + 1800,
      },
    ];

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
      projectiles: voidProjectiles,
      comboCount: 18,
      comboMult: 1.5,
      comboLabel: 'TUYỆT KỸ!',
      comboStep: 3,
      difficultyTier: caveDifficultyTierForFloor(18),
      energy: 92,
      prompt: 'Né Chữ Thập Hư Không [Shift] · Hồi máu [H] · Tung chiêu Võ Đường [1–8]',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    return;
  }

  if (name === 'gem-modal' || name === 'lift-modal' || name === 'summary') {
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
      trip: {
        offer:
          name === 'gem-modal'
            ? {
                id: 'gem-1',
                kind: 'gem',
                title: 'Chọn Một Viên Ngọc',
                text: 'Ngọc theo bạn tới hết chuyến đi.',
                options: (['ember', 'oath', 'quake'] as const).map((id) => ({
                  id,
                  title: gemDef(id).name,
                  text: gemText({ id, level: 1 }),
                  gem: { id, level: 1 },
                })),
              }
            : name === 'lift-modal'
              ? {
                  id: 'lift-1',
                  kind: 'lift',
                  title: 'Thang Máy',
                  text: 'Đã qua trọn một vùng.',
                  options: [
                    { id: 'home', title: 'Lên thang máy về', text: 'Cất hết túi, kết thúc chuyến đi.' },
                    { id: 'send', title: 'Gửi túi về rồi đi tiếp', text: 'Phần đã gửi an toàn.' },
                    { id: 'carry', title: 'Mang túi đi tiếp', text: 'Thưởng thêm, nhưng vẫn có thể mất.' },
                  ],
                }
              : null,
      },
      prompt: 'E · Chọn ngọc',
    });
    applySnapshot(gameInstance, snapshot, prompt, null);
    useCave.getState().setSummary(name === 'summary' ? SUMMARY : null);
    return;
  }

  if (name === 'forge-modal' || name === 'map-modal') {
    const { snapshot, prompt } = buildFloorSnapshot(0, {
      hp: 100,
      maxHp: 100,
      account: {
        weapon: 'crystal',
        arms: ['training', 'iron', 'crystal'],
        coin: 3600,
        potions: 3,
        highestFloor: 15,
        resources: { stone: 28, iron: 19, crystal: 12, obsidian: 7, void_shard: 4 },
      },
      prompt: 'E · Mở Lò Rèn & Mua Bình Máu',
    });
    useCave.getState().setShopTab(name === 'map-modal' ? 'map' : 'forge');
    applySnapshot(gameInstance, snapshot, prompt, name === 'map-modal' ? 'cave-gate' : 'cave-shop');
  }
}

function CaveFixtureApp() {
  const hostRef = useRef<HTMLDivElement>(null);
  const talking = useUi((s) => s.activeDialogue);
  const me = qc.getQueryData<Me>(qk.me);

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
      emit: emitRoomMessage,
      snapshot: () => useCave.getState().snapshot,
      patch: (over) => {
        const { snapshot, setSnapshot } = useCave.getState();
        if (snapshot) setSnapshot({ ...snapshot, ...over });
      },
      openShop: (tab = 'forge') => {
        openCamp(tab);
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
      {talking && me ? <NpcDialogueStage me={me} /> : null}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={qc}>
    <CaveFixtureApp />
  </QueryClientProvider>,
);

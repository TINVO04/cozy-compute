/* eslint-disable @typescript-eslint/no-explicit-any */
// Task 67 — swapping the equipped weapon mid-combat must invalidate every derivative combat
// sheet and re-bake on the next step: the OLD weapon never stays glued to the hand.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { lpcBodyY, LPC_COMBAT_FRAME_H, LPC_FRAME_H } from '../art/lpc-avatar';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    Animations: { Events: { ANIMATION_COMPLETE: 'animationcomplete' } },
    Math: { Linear: (a: number, _b: number, t: number) => a + t * 0 },
  },
}));

/** Records the last look each lpc-avatar ensure* call received (the monkey-patch seam). */
const calls = {
  combatAppearances: [] as Array<{ weapon?: string | null } | null>,
  baseKeys: [] as string[],
};

vi.mock('../art/lpc-avatar', async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return {
    ...real,
    ensureAvatarTexture: (_scene: unknown, a: any) => {
      const key = 'av:' + JSON.stringify(a?.lpc ?? {}) + '|base';
      calls.baseKeys.push(key);
      return key;
    },
    ensureLpcCombatTexture: (scene: unknown, a: any, key: string) => {
      calls.combatAppearances.push(a?.lpc ?? null);
      void scene;
      return `${key}#c-mock`;
    },
    ensureLpcFishingTexture: (_s: unknown, _a: any, key: string) => `${key}#f`,
    fishingTextureReady: (scene: any) => scene.rodPainted,
    ensureLpcTrophyTexture: (_s: unknown, _a: any, key: string) => `${key}#h`,
    lpcCombatFramesPerRow: () => 21,
    lpcGenderSquatFrameIndex: () => 0,
    lpcSquatFrameIndex: () => 0,
    lpcFishingRow: () => 0,
    lpcItemAnimations: () => {},
    LPC_COMBAT_FRAME_W: 192,
  };
});

const mockCtx = () => ({
  clearRect: vi.fn(),
  drawImage: vi.fn(),
  getImageData: vi.fn((_x: number, _y: number, _w: number, h: number) => ({
    data: new Uint8ClampedArray(Math.max(4, (h || 1) * 4)),
  })),
  fillStyle: '',
  fillRect: vi.fn(),
  strokeStyle: '',
  lineWidth: 1,
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  arc: vi.fn(),
  ellipse: vi.fn(),
  fill: vi.fn(),
  translate: vi.fn(),
  scale: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  setTransform: vi.fn(),
  resetTransform: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  closePath: vi.fn(),
});
const mockCanvasElement = () => ({
  width: 64,
  height: 80,
  getContext: vi.fn(() => mockCtx()),
  toDataURL: vi.fn(() => 'data:image/png;base64,mock'),
});

if (typeof globalThis.window === 'undefined') (globalThis as any).window = globalThis;
if (typeof globalThis.document === 'undefined') {
  (globalThis as any).document = {
    createElement: (tag: string) => (tag === 'canvas' ? mockCanvasElement() : {}),
  };
}

import { DEFAULT_APPEARANCE, type Appearance } from '@cozy/game-data';
import { Avatar } from './players';
import { useUi } from '../lib/store';

const LONGSWORD = 'weapons/sword/weapon_sword_longsword';
const MACE = 'weapons/blunt/weapon_blunt_mace';

const lookWith = (weapon: string | null) => ({
  ...DEFAULT_APPEARANCE,
  lpc: { ...((DEFAULT_APPEARANCE.lpc ?? {}) as Appearance['lpc']), weapon },
});

describe('Task 67 — weapon swap refreshes the avatar mid-combat', () => {
  let mockScene: any;
  let mockSprite: any;

  const makeAvatar = (weapon: string | null) => {
    const av = new Avatar(mockScene, 'user-A', 'A', lookWith(weapon) as Appearance, 400, 300, true);
    calls.baseKeys.length = 0;
    calls.combatAppearances.length = 0;
    return av;
  };

  beforeEach(() => {
    useUi.setState({ reducedMotion: false, combat: false } as any);
    mockSprite = {
      texture: { key: '' },
      setTexture: vi.fn(function (this: any, k: string) {
        this.texture = { key: k };
        return this;
      }),
      setFrame: vi.fn(function (this: any, f: number) {
        this.frame = f;
        return this;
      }),
      stop: vi.fn(),
      play: vi.fn(function (this: any, key: string) {
        this.anims.currentAnim = { key };
        this.anims.isPlaying = true;
        return this;
      }),
      setVisible: vi.fn().mockReturnThis(),
      setOrigin: vi.fn().mockReturnThis(),
      setAlpha: vi.fn().mockReturnThis(),
      setFlipX: vi.fn().mockReturnThis(),
      setPosition: vi.fn().mockReturnThis(),
      setScale: vi.fn().mockReturnThis(),
      setY: vi.fn(function (this: any, y: number) {
        this.y = y;
        return this;
      }),
      on: vi.fn().mockReturnThis(),
      off: vi.fn().mockReturnThis(),
      setCrop: vi.fn().mockReturnThis(),
      setInteractive: vi.fn().mockReturnThis(),
      setRotation: vi.fn().mockReturnThis(),
      anims: { isPlaying: false, currentAnim: null as any, timeScale: 1 },
      visible: true,
      frame: 0,
      rotation: 0,
      x: 0,
      y: 0,
    };
    const canvases: any = mockCanvasElement();
    // `getImageData` starts reporting FULLY TRANSPARENT (bake not yet painted); tests flip the
    // hook to painted by overriding it on `canvases.getContext()`.
    mockScene = {
      scene: { key: 'town', isActive: vi.fn(() => true) },
      sys: { displayList: {} },
      textures: {
        exists: vi.fn(() => true),
        addCanvas: vi.fn(() => ({ refresh: vi.fn() })),
        get: vi.fn(() => canvases as any),
      },
      anims: {
        exists: vi.fn(() => true),
        create: vi.fn(),
      },
      add: {
        // The avatar asks for its own sheet; baked effects are separate throwaway sprites.
        sprite: vi.fn((_x: number, _y: number, key: string) => {
          if (!key.startsWith('pixelfx:')) return mockSprite;
          const fx: any = {};
          for (const m of ['setOrigin', 'setDepth', 'setFlipX', 'setRotation', 'setTint', 'once', 'play'])
            fx[m] = () => fx;
          return fx;
        }),
        ellipse: vi.fn(() => ({
          setScale: vi.fn().mockReturnThis(),
          setAlpha: vi.fn().mockReturnThis(),
          setVisible: vi.fn().mockReturnThis(),
          scaleX: 1,
          scaleY: 1,
          alpha: 0.25,
        })),
        image: vi.fn(() => ({
          setScale: vi.fn().mockReturnThis(),
          setOrigin: vi.fn().mockReturnThis(),
          setAlpha: vi.fn().mockReturnThis(),
          setFlipX: vi.fn().mockReturnThis(),
          setTexture: vi.fn().mockReturnThis(),
          setVisible: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
          y: 0,
        })),
        container: vi.fn((x: number, y: number) => ({
          x,
          y,
          depth: 300,
          add: vi.fn().mockReturnThis(),
          addAt: vi.fn().mockReturnThis(),
          removeAll: vi.fn().mockReturnThis(),
          setSize: vi.fn().mockReturnThis(),
          setDepth: vi.fn().mockReturnThis(),
          setAlpha: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          setVisible: vi.fn().mockReturnThis(),
          setRotation: vi.fn().mockReturnThis(),
          setY: vi.fn().mockReturnThis(),
          sendToBack: vi.fn().mockReturnThis(),
          bringToTop: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
        })),
        text: vi.fn(() => ({
          setOrigin: vi.fn().mockReturnThis(),
          setY: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          setText: vi.fn().mockReturnThis(),
          setStyle: vi.fn().mockReturnThis(),
          setVisible: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
          text: '',
          style: {},
        })),
        rectangle: vi.fn(() => ({ setVisible: vi.fn().mockReturnThis(), destroy: vi.fn() })),
        graphics: vi.fn(() => {
          const store = new Map<PropertyKey, any>();
          const g: any = new Proxy(
            {},
            {
              get: (_t, prop: PropertyKey) => {
                if (!store.has(prop)) store.set(prop, vi.fn().mockReturnThis());
                return store.get(prop);
              },
            },
          );
          return g;
        }),
      },
      tweens: {
        addCounter: vi.fn(() => ({ on: vi.fn() })),
        add: vi.fn(() => ({ stop: vi.fn(), destroy: vi.fn() })),
      },
      game: { renderer: { maxTextureSize: 8192 } },
      data: {},
      input: { on: vi.fn() },
    };
  });

  it('re-bakes the combat atlas for the NEW weapon the moment the look changes mid-combat', () => {
    const av = makeAvatar(LONGSWORD);
    av.setCombat(true);
    av.updateAnim(true);
    const oldCombatKey = (av as any).combatTexKey;
    expect(oldCombatKey).toContain('longsword');

    (av as any).setAppearance(lookWith(MACE));
    // the stale atlas is invalidated immediately: the key was prewarmed on the NEW look — the
    // old longsword sheet can no longer be drawn — and the pending combo state is wiped.
    expect((av as any).combatTexKey).toContain('weapon_blunt_mace');
    expect((av as any).combatTexKey).not.toContain('longsword');
    expect((av as any).combatTexKey).not.toBe(oldCombatKey);
    expect((av as any).animationState).not.toContain('longsword');
    // the base texture must already be the new look
    expect((av as any).texKey).toContain('weapon_blunt_mace');
  });

  it('updateAnim lazily re-ensures the atlas with the new weapon and gates the sprite on paint', () => {
    const av = makeAvatar(LONGSWORD);
    av.setCombat(true);
    av.updateAnim(true);
    const before = calls.combatAppearances.at(-1)?.weapon;
    expect(before).toBe(LONGSWORD);
    (mockSprite as any).texture = { key: (av as any).texKey };

    // swap mid-stance (mock canvas still transparent => not painted yet)
    (av as any).setAppearance(lookWith(MACE));
    av.updateAnim(true);
    expect(calls.combatAppearances.at(-1)?.weapon).toBe(MACE);
    expect((av as any).combatTexKey).toContain('weapon_blunt_mace');
    // unpainted => the sprite stays off the combat sheet (walk-carry shows the new weapon)
    expect(mockSprite.texture.key).not.toContain('#c-mock');

    // paint lands => the stance switches to the NEW mace sheet
    (av as any).paintedCombatKeys.add((av as any).combatTexKey);
    av.updateAnim(true);
    expect(mockSprite.texture.key).toContain('#c-mock');
    expect(mockSprite.texture.key).toContain('weapon_blunt_mace');
  });

  it('waits for real rod frames, then plays cast, nibble, bite, reel and recovery without restarting', () => {
    const av = makeAvatar(LONGSWORD);
    av.setFacing(1);
    av.setAppearance({ ...av.appearance, isFishing: true });
    expect(mockSprite.texture.key).not.toContain('#f');
    mockScene.rodPainted = true;
    av.updateAnim();
    const current = () => mockSprite.anims.currentAnim.key;
    const complete = () => mockSprite.on.mock.calls.at(-1)[1]({ key: current() });
    expect(current()).toMatch(/:ready1$/);
    av.setFishingPhase('cast');
    expect(current()).toMatch(/:cast1$/);
    const count = mockSprite.play.mock.calls.length;
    av.updateAnim(true);
    expect(mockSprite.play).toHaveBeenCalledTimes(count);
    complete();
    expect(current()).toMatch(/:hold1$/);
    av.setFishingPhase('nibble');
    expect(current()).toMatch(/:nibble1$/);
    complete();
    expect(current()).toMatch(/:hold1$/);
    av.setFishingPhase('bite');
    expect(current()).toMatch(/:bite1$/);
    av.setFishingPhase('reel');
    expect(current()).toMatch(/:reel1$/);
    complete();
    expect(current()).toMatch(/:fight1$/);
    av.setFishingPhase('land');
    expect(current()).toMatch(/:land1$/);
    av.setAppearance({ ...av.appearance, isFishing: false });
    expect(mockSprite.texture.key).not.toContain('#f');
    av.setAppearance({ ...av.appearance, isFishing: true });
    av.setFishingPhase('cast');
    const old = mockSprite.on.mock.calls.at(-1)[1],
      key = current();
    av.setAppearance({ ...av.appearance, isFishing: false });
    old({ key });
    expect(mockSprite.texture.key).not.toContain('#f');
  });

  it('the next SWING after a swap animates with the new weapon sheet', () => {
    const av = makeAvatar(LONGSWORD);
    av.setCombat(true);
    av.updateAnim(true);
    (av as any).setAppearance(lookWith(MACE));
    (av as any).combatTexturePainted = () => true; // bake finished
    const ok = (av as any).attack(1000);
    expect(ok).toBe(true);
    expect(calls.combatAppearances.at(-1)?.weapon).toBe(MACE);
    expect((av as any).combatTexKey).toContain('weapon_blunt_mace');
    expect(mockSprite.anims.currentAnim.key).toContain('weapon_blunt_mace');
  });

  it('Task 67b — riding a boat soft-ignores every combat input (stay seated, no texture swap)', () => {
    const av = makeAvatar(LONGSWORD);
    (av as any).boatSprite = { destroy: vi.fn() }; // seated on the rowboat floor seat
    expect(av.isRiding()).toBe(true);

    // auto-draw is refused: combat never turns on, the sprite never leaves the base sheet
    expect(av.attack(1000)).toBe(false);
    expect((av as any).combat).toBe(false);
    expect(av.weaponSkill(1000)).toBe(false);
    av.setCombat(true);
    expect((av as any).combat).toBe(false);
    expect(av.setCombat(false)).toBeUndefined(); // sheathing stays allowed
    av.setCombat(false);

    // a J press while the stance flag is somehow forced on still must not swing
    (av as any).combat = true;
    expect(av.attack(2000)).toBe(false);
    expect(mockSprite.anims.currentAnim?.key ?? '').not.toContain('#c-mock');
  });

  it('Task 67 — the combat sheet swap keeps the same world-space foot line', () => {
    const av = makeAvatar(LONGSWORD);
    av.setCombat(true);
    av.updateAnim(true);
    const yWalk = (av as any).sprite.y;
    const feet = (y: number, h: number) => y - h / 2 + lpcBodyY(h) + 64;
    (av as any).paintedCombatKeys.add((av as any).combatTexKey);
    av.updateAnim(true);
    expect(mockSprite.texture.key).toContain('#c-mock');
    expect(feet(mockSprite.y, LPC_COMBAT_FRAME_H)).toBe(yWalk + LPC_FRAME_H / 2);
    av.setCombat(false); // sheathe: lift must clear
    av.updateAnim(true);
    expect((av as any).sprite.y).toBe(yWalk);
  });

  it('Task 68x — WASD during combat keeps the WALK frames (combat toggle stays on)', () => {
    const av = makeAvatar(LONGSWORD);
    av.setCombat(true);
    av.updateAnim(true);
    (av as any).paintedCombatKeys.add((av as any).combatTexKey); // stance ready
    av.updateAnim(true);
    expect(mockSprite.texture.key).toContain('#c-mock'); // standing in stance
    // hold a movement key: the walk-carry branch must win over the stance idle, the store stays
    // combat=on, and the walk anim plays on the base (carried) sheet — never frozen mid-swing.
    (av as any).moving = true;
    av.updateAnim(true);
    expect(mockSprite.texture.key).not.toContain('#c');
    expect(mockSprite.anims.currentAnim.key).toContain('walk');
    expect((av as any).combat).toBe(true);
    // a swing still owns the sprite, then walking resumes with walk frames (interleave)
    (av as any).action = { anim: 'slash_oversize', until: 0, hit: 0, speed: 1 };
    av.updateAnim(true);
    expect(mockSprite.texture.key).toContain('#c-mock');
    expect(mockSprite.anims.currentAnim.key).toContain('slash');
    (av as any).action = null;
    av.updateAnim(true);
    expect(mockSprite.texture.key).not.toContain('#c');
    expect(mockSprite.anims.currentAnim.key).toContain('walk');
  });

  it('Task 68x — the slung sword anchors to the body height of ANY container (chibi + HD chibi)', () => {
    const chibiLook = {
      ...DEFAULT_APPEARANCE,
      lpc: null,
      sword: 'sword_training',
      avatarStyle: 'chibi',
    } as unknown as Appearance;
    const av = new Avatar(mockScene, 'user-B', 'B', chibiLook, 420, 320, false);
    const gfx = mockScene.add.graphics.mock.results[0]?.value;
    expect(gfx).toBeTruthy();

    // classic chibi (56px sprite): legacy geometry — hip at (−8, −24), first stroke of the pass
    (av as any).sprite.displayHeight = 56;
    (av as any).lastSwordDir = -1;
    const before0 = gfx.lineBetween.mock.calls.length;
    av.updateSwordFacing();
    const classicLine = gfx.lineBetween.mock.calls[before0]!;
    expect(classicLine[0]).toBeCloseTo(-8, 5);
    expect(classicLine[1]).toBeCloseTo(-24, 5);

    // HD chibi (taller sprite): the scabbard must ride proportionally — hip at −24 × (h/56)
    (av as any).sprite.displayHeight = 112;
    (av as any).lastSwordDir = -1;
    const before = gfx.lineBetween.mock.calls.length;
    av.updateSwordFacing();
    const hdLine = gfx.lineBetween.mock.calls[before];
    expect(hdLine[0]).toBeCloseTo(-16, 5);
    expect(hdLine[1]).toBeCloseTo(-48, 5);
    // stroke widths scale too (3.2 → 6.4 at 2×)
    const widths = gfx.lineStyle.mock.calls.map((c: any[]) => c[0]);
    expect(widths).toContain(6.4);
  });
  it('Task 75 — mouse is stance-scoped: left/right clicks inert outside the X stance', () => {
    // scenes.ts forwards pointerdown → selfAttack/selfWeaponSkill; those refuse outside combat
    // (canStrike) and swing/special inside it. Contract: outside stance the calls are inert.
    const av = makeAvatar(LONGSWORD);
    expect(av.attack(500)).toBe(false); // left-click outside stance: inert
    expect(av.weaponSkill(600)).toBe(false); // right-click outside stance: inert
    expect((av as any).combat).toBe(false);
  });

  describe('Task 74 — X-only combat (no auto-draw from clicks/space)', () => {
    it('J/K do nothing outside the X stance — no swing, no combat flip, no texture swap', () => {
      const av = makeAvatar(LONGSWORD);
      expect((av as any).combat).toBe(false);
      // J / left-click attack outside stance: refused (old auto-draw would draw + swing).
      expect(av.attack(1000)).toBe(false);
      expect((av as any).combat).toBe(false);
      expect(mockSprite.anims.currentAnim?.key ?? '').not.toContain('#c-mock');
      // K / right-click special outside stance: refused too.
      expect(av.weaponSkill(1100)).toBe(false);
      expect((av as any).combat).toBe(false);
    });

    it('inside the X stance J still advances the combo (walk texture swap to combat)', () => {
      const av = makeAvatar(LONGSWORD);
      av.setCombat(true);
      (av as any).combatTexturePainted = () => true;
      expect(av.attack(1000)).toBe(true);
      expect(mockSprite.anims.currentAnim?.key).toContain('#c-mock');
    });
  });
});

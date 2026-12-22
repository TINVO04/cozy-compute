import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE, type Appearance } from '@cozy/game-data';
// Base module first so the avatar<->lpc-avatar<->chibi import cycle unwinds the same way the game
// loads it (mirrors `sitting.test.ts`).
import './avatar';
import {
  COMPACT_CROUCH_SIT_COLUMN,
  LPC_FRAME_H,
  LPC_TEXTURE_BLOCKS,
  LPC_TEXTURE_HEIGHT,
  LPC_TEXTURE_WIDTH,
  POWER_SQUAT_SIT_COLUMN,
  WHEELCHAIR_SIT_COLUMN,
  lpcGenderSquatFrameIndex,
  lpcSquatFrameIndex,
} from './lpc-avatar';
import { RIDER_SHEAR_BAND, ensureRiddenVehicleTexture, riderTorsoLean } from './rider';
import { drawChibiAvatar } from './chibi';

function appearanceFor(body: 'male' | 'female'): Appearance {
  return { ...DEFAULT_APPEARANCE, lpc: { ...DEFAULT_APPEARANCE.lpc!, body } };
}

const sitBlock = () => LPC_TEXTURE_BLOCKS.find((b: { anim: string }) => b.anim === 'sit')!;

describe('LPC gendered squat frames (Task 33 v2)', () => {
  it('pins the knees-apart power squat for male bodies and the modest chair pose for female bodies', () => {
    for (let dir = 0; dir < 4; dir++) {
      const male = lpcGenderSquatFrameIndex('male', dir);
      const female = lpcGenderSquatFrameIndex('female', dir);
      // Males power-squat on the pack's ground column; females keep the compact upright chair cell.
      expect(male).toBe(lpcSquatFrameIndex(dir) - WHEELCHAIR_SIT_COLUMN + POWER_SQUAT_SIT_COLUMN);
      expect(female).toBe(lpcSquatFrameIndex(dir));
      // Every pose stays inside the packed `sit` block, and all four facings stay distinct.
      for (const frame of [male, female]) {
        expect(frame).toBeGreaterThanOrEqual(sitBlock().base);
        expect(frame).toBeLessThan(sitBlock().base + 4 * sitBlock().stride);
      }
    }
    const maleDirs = [0, 1, 2, 3].map((d: number) => lpcGenderSquatFrameIndex('male', d));
    expect(new Set(maleDirs).size).toBe(4);
  });

  it('drops female street crouches onto the compact ground column while males power-squat', () => {
    for (let dir = 0; dir < 4; dir++) {
      expect(lpcGenderSquatFrameIndex('female', dir, true)).toBe(
        lpcSquatFrameIndex(dir) - WHEELCHAIR_SIT_COLUMN + COMPACT_CROUCH_SIT_COLUMN,
      );
      // The male defecation crouch is the same knees-apart power squat as every other squat.
      expect(lpcGenderSquatFrameIndex('male', dir, true)).toBe(lpcGenderSquatFrameIndex('male', dir));
    }
  });
});

describe('chibi squat geometry (Task 33 v2)', () => {
  /** Records arc (hand) calls so the hands' spread can be compared between bodies. */
  function handSpread(a: Appearance): number {
    const arcs: number[] = [];
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn((x: number) => arcs.push(x)),
      roundRect: vi.fn(),
      rect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      clearRect: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      drawImage: vi.fn(),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      clip: vi.fn(),
      arcTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      ellipse: vi.fn(),
      measureText: vi.fn(() => ({ width: 0 })),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    };
    drawChibiAvatar(ctx as unknown as CanvasRenderingContext2D, a, {
      cx: 0,
      cy: 0,
      scale: 1,
      dir: 0,
      pose: 'sit',
    });
    return Math.max(0, ...arcs.map(Math.abs));
  }

  it('spreads the male power squat wider than the female compact squat', () => {
    const maleHands = handSpread(appearanceFor('male'));
    const femaleHands = handSpread(appearanceFor('female'));
    // Male braced hands reach past the female's tucked-in lap hands.
    expect(maleHands).toBeGreaterThan(femaleHands);
    expect(maleHands).toBeGreaterThanOrEqual(18);
  });
});

describe('LPC rider posture per direction (Task 33 v2)', () => {
  type RecordingContext = { drawImage: ReturnType<typeof vi.fn>; fillRect: ReturnType<typeof vi.fn> };
  let contexts: RecordingContext[] = [];
  const mockSrcCanvas = { width: LPC_TEXTURE_WIDTH, height: LPC_TEXTURE_HEIGHT };

  beforeEach(() => {
    contexts = [];
    vi.stubGlobal('document', {
      createElement: () => {
        const ctx: RecordingContext = { drawImage: vi.fn(), fillRect: vi.fn() };
        contexts.push(ctx);
        return { width: 48, height: 64, getContext: () => ctx };
      },
    });
  });

  const mockScene = () =>
    ({
      textures: {
        exists: vi.fn((key: string) => key.startsWith('av:')),
        get: vi.fn(() => ({ getSourceImage: () => mockSrcCanvas })),
        addCanvas: vi.fn(),
      },
    }) as never;

  it('straddles the tank on the pack ground-squat column in front and back views', () => {
    for (const dir of [0, 3]) {
      contexts = [];
      ensureRiddenVehicleTexture(
        mockScene(),
        appearanceFor('male'),
        'motorcycle_bmw_r1250_gs',
        dir as 0 | 3,
        0,
      );
      const composite = contexts.find((ctx) =>
        (ctx.drawImage.mock.calls as unknown[][]).some((args) => args[0] === mockSrcCanvas),
      )!;
      const calls = composite.drawImage.mock.calls as unknown[][];
      const sitCalls = calls.filter((args) => args[0] === mockSrcCanvas);
      // A single full-cell blit of the pack's power-squat column, 100% original sprite.
      expect(sitCalls).toHaveLength(1);
      expect(sitCalls[0]![1]).toBe(sitBlock().x + POWER_SQUAT_SIT_COLUMN * 64);
      expect(sitCalls[0]![2]).toBe(dir * LPC_FRAME_H);
      expect(sitCalls[0]![3]).toBe(64);
      expect(composite.fillRect).not.toHaveBeenCalled();
    }
  });

  it('leans profile riders forward by shearing the same stock sit cell, never painting pixels', () => {
    for (const dir of [1, 2]) {
      contexts = [];
      ensureRiddenVehicleTexture(
        mockScene(),
        appearanceFor('male'),
        'motorcycle_bmw_r1250_gs',
        dir as 1 | 2,
        0,
      );
      const composite = contexts.find((ctx) =>
        (ctx.drawImage.mock.calls as unknown[][]).some((args) => args[0] === mockSrcCanvas),
      )!;
      const calls = composite.drawImage.mock.calls as unknown[][];
      const sitCalls = calls.filter((args) => args[0] === mockSrcCanvas);
      // One per-row shear band plus the vehicle blit; every band re-reads the stock LPC atlas.
      expect(sitCalls.length).toBe(LPC_FRAME_H / RIDER_SHEAR_BAND);
      for (let i = 0; i < sitCalls.length; i++) {
        const args = sitCalls[i]!;
        expect(args[1]).toBe(sitBlock().x + WHEELCHAIR_SIT_COLUMN * 64);
        // Band i re-reads source rows [i * band, i * band + height) of the sit cell, top-down.
        expect(args[2]).toBe(dir * LPC_FRAME_H + i * RIDER_SHEAR_BAND);
        expect(args[3]).toBe(64);
        expect(args[4]).toBe(Math.min(RIDER_SHEAR_BAND, LPC_FRAME_H - i * RIDER_SHEAR_BAND));
      }
      expect(composite.fillRect).not.toHaveBeenCalled();
      // The hips stay planted on the vehicle's saddle while the crown shifts toward the heading.
      const dst = sitCalls.map((args) => Number(args[5]));
      const base = dst[dst.length - 1]!;
      expect(dst[dst.length - 2]!).toBe(base);
      const heading = dir === 1 ? -1 : 1;
      expect(dst[0]! - base).toBe(heading * Math.round(riderTorsoLean('motorcycle_bmw_r1250_gs') * 0.52));
    }
  });
});

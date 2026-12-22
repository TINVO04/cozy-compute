/* eslint-disable @typescript-eslint/no-explicit-any */
import { LPC_TEXTURE_BLOCKS, LPC_TEXTURE_HEIGHT, LPC_TEXTURE_WIDTH } from './lpc-avatar';
import { describe, expect, it, vi } from 'vitest';
import { CANONICAL_VEHICLE_IDS, DEFAULT_APPEARANCE, vehicleById } from '@cozy/game-data';
import {
  riderLayers,
  ridingStyle,
  riddenVehicleCanvas,
  ensureRiddenVehicleTexture,
  RIDER_SHEAR_BAND,
} from './rider';
import { LPC_FRAME_H } from './lpc-avatar';
import type { Dir } from './avatar';

describe('seated rider anatomy', () => {
  const bikes = CANONICAL_VEHICLE_IDS.filter((id) => vehicleById(id)!.kind !== 'car');
  it.each(bikes)('%s keeps boots and bent legs below the saddle in every direction and phase', (id) => {
    for (let d = 0; d < 4; d++) {
      for (let frame = 0; frame < 4; frame++) {
        const { near, hip } = riderLayers(DEFAULT_APPEARANCE, id, d as Dir, frame);
        const boots = near.px.flatMap((color, index) =>
          color === '#e8e3d6' ? [{ x: index % 48, y: Math.floor(index / 48) }] : [],
        );
        expect(boots.length).toBeGreaterThanOrEqual(6);
        expect(boots.every((point) => point.y > hip.y && point.y < 63)).toBe(true);
        if (d === 0 || d === 3) {
          expect(boots.some((point) => point.x < hip.x)).toBe(true);
          expect(boots.some((point) => point.x > hip.x)).toBe(true);
        }
      }
    }
  });
  it('assigns posture by vehicle ergonomics and animates pedalling through four phases', () => {
    expect(ridingStyle('bicycle_sky')).toBe('pedal');
    expect(ridingStyle('motorcycle_coral')).toBe('scooter');
    expect(ridingStyle('motorcycle_harley_fat_boy')).toBe('cruiser');
    expect(ridingStyle('motorcycle_bmw_r1250_gs')).toBe('touring');
    expect(ridingStyle('motorcycle_ducati')).toBe('sport');
    const legs = [0, 1, 2, 3].map((frame) =>
      riderLayers(DEFAULT_APPEARANCE, 'bicycle_sky', 2, frame)
        .near.px.slice(48 * 44)
        .join(),
    );
    expect(new Set(legs).size).toBe(4);
  });
  it('preserves appearance changes instead of baking in a generic rider', () => {
    const first = riderLayers(DEFAULT_APPEARANCE, 'motorcycle_ducati', 2, 0).near.px;
    const second = riderLayers(
      { ...DEFAULT_APPEARANCE, skin: 3, hairColor: 4, top: 'hoodie:#da548a' },
      'motorcycle_ducati',
      2,
      0,
    ).near.px;
    expect(first).not.toEqual(second);
    expect(second).toContain('#da548a');
  });

  it('keeps LPC avatars separate from chibi when riding (MM-11)', () => {
    const lpcAppearance = {
      ...DEFAULT_APPEARANCE,
      lpc: {
        body: 'male' as const,
        head: 'head/heads/human/heads_human_male',
        hair: 'hair/short/hair_plain',
        top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
        topColor: 0,
        pants: 'legs/pants/legs_pants',
        pantsColor: 0,
        shoes: 'feet/shoes/feet_shoes_basic',
        shoesColor: 0,
        hat: null,
        face: null,
      },
    };
    // Should not crash and should produce a canvas without forcing chibi
    const canvas = riddenVehicleCanvas(lpcAppearance, 'bicycle_sky', 0, 0);
    expect(canvas.width).toBe(48);
    expect(canvas.height).toBe(64);
  });

  it('composites LPC sitting frame into ensureRiddenVehicleTexture', () => {
    const lpcAppearance = {
      ...DEFAULT_APPEARANCE,
      lpc: {
        body: 'male' as const,
        head: 'head/heads/human/heads_human_male',
        hair: 'hair/short/hair_plain',
        top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
        topColor: 0,
        pants: 'legs/pants/legs_pants',
        pantsColor: 0,
        shoes: 'feet/shoes/feet_shoes_basic',
        shoesColor: 0,
        hat: null,
        face: null,
      },
    };
    // Give every created canvas its own recording context so the composite canvas can be told
    // apart from the vehicle sprite canvas. A procedural rider overlay would paint `fillRect`
    // blocks onto the composite; the stock composite only blits sprites.
    type RecordingContext = {
      drawImage: ReturnType<typeof vi.fn>;
      fillRect: ReturnType<typeof vi.fn>;
    };
    const contexts: RecordingContext[] = [];
    vi.stubGlobal('document', {
      createElement: () => {
        const ctx: RecordingContext = {
          drawImage: vi.fn(),
          fillRect: vi.fn(),
        };
        contexts.push(ctx);
        return { width: 48, height: 64, getContext: () => ctx };
      },
    });
    const mockSrcCanvas = { width: LPC_TEXTURE_WIDTH, height: LPC_TEXTURE_HEIGHT };
    const mockScene = {
      textures: {
        exists: vi.fn((key: string) => key.startsWith('av:')),
        get: vi.fn(() => ({ getSourceImage: () => mockSrcCanvas })),
        addCanvas: vi.fn(),
      },
    } as any;

    ensureRiddenVehicleTexture(mockScene, lpcAppearance, 'motorcycle_coral', 1, 0);
    expect(mockScene.textures.addCanvas).toHaveBeenCalled();

    // The composite canvas is the one that received the authentic LPC `sit` cell.
    const composite = contexts.find((ctx) =>
      (ctx.drawImage.mock.calls as unknown[][]).some((args) => args[0] === mockSrcCanvas),
    );
    expect(composite).toBeDefined();
    const sitDraw = (composite!.drawImage.mock.calls as unknown[][]).find(
      (args) => args[0] === mockSrcCanvas,
    )!;
    // Drawn from the pack's `sit` block, one native 64px-wide frame.
    expect(sitDraw[1]).toBeGreaterThanOrEqual(LPC_TEXTURE_BLOCKS.find((b) => b.anim === 'sit')!.x);
    expect(sitDraw[3]).toBe(64);
    // Task 33 v2 — the profile rider leans forward by per-row shearing of the SAME stock pack sit
    // cell: one vehicle blit + one 2px shear band per source row (80 / 2 = 40), i.e. 41 blits, all
    // of them with the stock LPC atlas as source — never any procedural pixel paint.
    const calls = composite!.drawImage.mock.calls as unknown[][];
    expect(calls.length).toBe(1 + LPC_FRAME_H / RIDER_SHEAR_BAND);
    // The first call paints the stock vehicle sprite; every shear band re-reads the stock LPC atlas.
    for (const call of calls.slice(1)) expect(call[0]).toBe(mockSrcCanvas);
    // No procedural pixel limbs/boxes painted over the avatar.
    expect(composite!.fillRect).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});

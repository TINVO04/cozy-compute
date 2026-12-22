// Task 73 — legacy appearance normalization: ids the current catalog does not know
// must fall back safely (null) instead of pinning renamed/stuck art in stored looks.
import { describe, expect, it } from 'vitest';
import {
  BESPOKE_SWORD_LPC,
  DEFAULT_LPC,
  LPC_SHOP_BY_ID,
  LPC_SHOP_ITEMS,
  isKnownLpcLayerId,
  normalizedOutLpcLayers,
  sanitizeAppearance,
  sanitizeLpc,
} from './index.js';

describe('Task 73 sanitizeLpc catalog gate', () => {
  it('keeps ids the current shop catalog still sells', () => {
    const look = sanitizeLpc({
      ...DEFAULT_LPC,
      weapon: 'weapons/sword/weapon_sword_longsword',
      tool: 'tools/tool_pickaxe',
    });
    expect(look?.weapon).toBe('weapons/sword/weapon_sword_longsword');
    expect(look?.tool).toBe('tools/tool_pickaxe');
  });

  it('drops regex-valid ids that no longer exist in the catalog (renamed packs)', () => {
    const look = sanitizeLpc({ ...DEFAULT_LPC, weapon: 'weapon/swords/sword_ancient' });
    expect(look?.weapon).toBeNull();
  });

  it('keeps free/basic layers and default heads intact (trang phục của user không bị xoá)', () => {
    const look = sanitizeLpc({
      body: 'male',
      hair: 'hair/short/hair_plain',
      top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
      pants: 'legs/pants/legs_pants',
      shoes: 'feet/shoes/feet_shoes_basic',
      head: 'head/heads/human/heads_human_male',
      skin: 2,
      hairColor: 3,
      topColor: 1,
      pantsColor: 2,
      shoesColor: 1,
    });
    expect(look).toEqual({
      body: 'male',
      head: 'head/heads/human/heads_human_male',
      hair: 'hair/short/hair_plain',
      top: 'torso/shirts/longsleeve/torso_clothes_longsleeve',
      topColor: 1,
      pants: 'legs/pants/legs_pants',
      pantsColor: 2,
      shoes: 'feet/shoes/feet_shoes_basic',
      shoesColor: 1,
      hat: null,
      face: null,
      headwear: null,
      back: null,
      bodyPart: null,
      belt: null,
      faceDetail: null,
      beard: null,
      weapon: null,
      shield: null,
      tool: null,
      combineWings: false,
    });
  });

  it('maps legacy bespoke sword ids forward to the mapped pack weapon id', () => {
    // Leader's example: a stored stale "sword:ancient" (texture renamed since) must
    // resolve to the CURRENT pack katana id, exactly like the inventory read path.
    expect(sanitizeLpc({ ...DEFAULT_LPC, weapon: 'sword:ancient' })?.weapon).toBe(
      BESPOKE_SWORD_LPC.sword_ancient,
    );
    expect(sanitizeLpc({ ...DEFAULT_LPC, weapon: 'sword:iron' })?.weapon).toBe(BESPOKE_SWORD_LPC.sword_iron);
  });

  it('drops the dead legacy "body/body" slot key wherever it appears', () => {
    expect(sanitizeLpc({ ...DEFAULT_LPC, bodyPart: 'body/body' })?.bodyPart).toBeNull();
    expect(normalizedOutLpcLayers({ bodyPart: 'body/body' })).toContain('bodyPart:body/body');
  });

  it('reports every dropped/rewritten layer for the server logs', () => {
    const keptHat = LPC_SHOP_ITEMS.find((i) => i.slot === 'hat')!;
    expect(keptHat).toBeTruthy();
    const dropped = normalizedOutLpcLayers({
      weapon: 'weapon/swords/sword_ancient',
      tool: 'tools/tool_hammer_legacy',
      hair: 'hair/untamed/hair_retired',
      hat: keptHat.id,
    });
    expect(dropped).toEqual(
      expect.arrayContaining([
        'weapon:weapon/swords/sword_ancient',
        'tool:tools/tool_hammer_legacy',
        'hair:hair/untamed/hair_retired',
      ]),
    );
    // An id the catalog still knows is not reported.
    expect(dropped).not.toContain(`hat:${keptHat.id}`);
  });

  it('never drops a mapped pack weapon when read back through sanitizeAppearance', () => {
    const carried = sanitizeAppearance({
      lpc: { body: 'male', weapon: 'weapons/sword/weapon_sword_katana' },
    });
    expect(carried.lpc?.weapon).toBe('weapons/sword/weapon_sword_katana');
  });

  it('shop catalog sanity: every alias target is a real current id', () => {
    for (const mapped of Object.values(BESPOKE_SWORD_LPC)) {
      expect(LPC_SHOP_BY_ID[mapped], mapped).toBeDefined();
    }
  });
});

describe('Task 73 isKnownLpcLayerId', () => {
  it('accepts shop, basic and default-head ids only', () => {
    expect(isKnownLpcLayerId('tool', 'tools/tool_rod')).toBe(true);
    expect(isKnownLpcLayerId('hair', 'hair/short/hair_plain')).toBe(true);
    expect(isKnownLpcLayerId('head', 'head/heads/human/heads_human_female')).toBe(true);
    expect(isKnownLpcLayerId('weapon', 'weapons/does/not/exist')).toBe(false);
  });
});

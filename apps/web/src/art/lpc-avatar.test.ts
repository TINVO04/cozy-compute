/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import {
  backWornOnSheet,
  bespokeFaceAccessory,
  buildLpcEntries,
  chosenHeadCatalogId,
  combinableWingSheets,
  drawEntries,
  frameFit,
  HAT_LIFT_Y,
  headSeatOffset,
  isWheelchairItem,
  lpcCombatFramesPerRow,
  LPC_COMBAT_BLOCKS,
  LPC_COMBAT_FRAMES_PER_ROW,
  LPC_COMBAT_FRAME_H,
  LPC_COMBAT_FRAME_W,
  LPC_COMBAT_TEXTURE_HEIGHT,
  LPC_COMBAT_TEXTURE_WIDTH,
  LPC_COMBAT_TOTAL_SLOTS,
  lpcCombatFrameIndex,
  LPC_STAND_COLUMN,
  LPC_TEXTURE_BLOCKS,
  lpcSheetCandidates,
  lpcVariantFor,
  neutralVariantFor,
  padFrame,
  resolveLayerBase,
  sheetFrameLayout,
  sheetSpecFor,
  sheetTryOrder,
  resolveHeldGearPlan,
  resolveHeldGearSet,
  THUMB_CROP,
  thumbCropFor,
  thumbLayerPlans,
  toolPlaneFullyAnimated,
  toolPlaneStems,
  lpcBodyY,
  lpcCarryFrame,
  WHEELCHAIR_SIT_COLUMN,
  type CatalogItem,
  type HeldGearKind,
  type HeldGearState,
} from './lpc-avatar';
import {
  ANIM_LAYOUT,
  DEFAULT_LPC,
  DEFAULT_LPC_HEADS,
  HAIR_COLORS,
  ATTACK_VARIANT_ANIMS,
  type Appearance,
} from '@cozy/game-data';

// Minimal catalog: fixture ids for the LPC look, real ids for the shop maps in lpc-avatar.
const item = (
  id: string,
  group: string,
  z: number,
  paths: Record<string, string> = { male: `${id}/male/`, female: `${id}/female/` },
): CatalogItem => ({ id, name: id, type: group, group, z, paths, variants: [], animations: [] });

/** Two-plane wing layer: `paths` in front of the body, `paths2` behind it. */
const wing = (id: string, z: number, z2: number): CatalogItem => ({
  ...item(id, 'body', z),
  z2,
  paths2: { male: `${id}/bg/male/`, female: `${id}/bg/female/` },
});

const byId = new Map(
  (
    [
      item('body/body', 'body', 10),
      item('head/fixture', 'head', 125),
      item('hair/fixture', 'hair', 120),
      item('pants/fixture', 'legs', 20),
      item('shoes/fixture', 'feet', 25),
      item('top/fixture', 'torso', 30),
      item('hat/fixture', 'hat', 90),
      item('face/fixture', 'headwear', 130),
      // Real shop-map targets used by TOP_MAP / HAT_MAP / FACE_MAP (from clothing-lpc-map).
      item('torso/shirts/longsleeve/torso_clothes_longsleeve', 'torso', 30),
      item('headwear/hats/caps/hat_cap_leather', 'hat', 90),
      item('headwear/hats/caps/hat_cap_bonnie', 'hat', 130),
      item('headwear/accessories/glasses/facial_glasses_round', 'headwear', 130),
      item('headwear/accessories/glasses/facial_glasses_sunglasses', 'headwear', 115),
      item('headwear/accessories/eyepatch/facial_eyepatch_ambi', 'headwear', 115),
      // Real default faces + a costume head for the body-aware head fallback (M1/M2/M4).
      item(DEFAULT_LPC_HEADS.male, 'head', 100),
      item(DEFAULT_LPC_HEADS.female, 'head', 100),
      item('head/heads/beast/heads_minotaur', 'head', 100),
      // Shorter human face shape whose crown sits lower than the standard head.
      item('head/heads/human/heads_human_male_small', 'head', 100),
      // Neon cat ears: finished two-tone sheet with a front plane (z 130) and a back plane (z 8).
      {
        ...item('head/furry_ears/top/head_ears_cat', 'furry_ears', 130),
        type: 'furry_ears',
        z2: 8,
        paths2: {
          male: 'head/ears/cat/adult/bg/',
          female: 'head/ears/cat/adult/bg/',
        },
      },
      // Pack underlayer items (worn whenever a clothing slot is empty).
      item('legs/shorts/legs_shorts_short', 'legs', 20),
      item('torso/shirts/sleeveless/torso_clothes_sleeveless_tanktop', 'torso', 35, {
        male: 'tanktop/female/',
        female: 'tanktop/female/',
      }),
      // Female-only shop item for the body-path guard, plus its male fallback.
      item('torso/dresses/kimono/dress_kimono', 'torso', 30, { female: 'kimono/female/' }),
      item('torso/shirts/longsleeve/torso_clothes_longsleeve2_buttoned', 'torso', 35),
      // Male-only shop top for the female fallback guard.
      item('torso/shirts/longsleeve/torso_clothes_longsleeve_formal', 'torso', 35, {
        male: 'longsleeve_formal/male/',
      }),
      // Back wings: fg plane in `paths` (z), behind-body plane in `paths2` (z2).
      wing('body/wings/wings_feathered', 105, 5),
      wing('body/wings/wings_bat', 105, 5),
      wing('body/wings/pixie/wings_pixie', 140, 5),
      wing('body/wings/wings_lunar', 105, 5),
      wing('body/wings/dragonfly/wings_dragonfly', 105, 5),
      wing('body/wings/monarch/wings_monarch', 105, 5),
      // Combinable companion layers, composited with their base when `combineWings` is set.
      wing('body/wings/monarch/wings_monarch_dots', 106, 6),
      wing('body/wings/monarch/wings_monarch_edge', 106, 6),
      wing('body/wings/dragonfly/wings_dragonfly_transparent', 105, 5),
      wing('body/wings/pixie/wings_pixie_transparent', 140, 5),
      // Custom-draw apparel worn substitutes.
      item('headwear/accessories/facial_mask_plain', 'headwear', 114),
      item('headwear/neck/charms/neck_charm_star', 'headwear', 81),
      // Gold tiara band — the hair-pin substitute for starlight_pin.
      item('headwear/hats/formal/hat_formal_tiara', 'hat', 130),
      // Magnified prestige crown (seats via `anchorY`, so it must NOT receive the flat hat lift).
      item('headwear/hats/formal/hat_formal_crown', 'hat', 130),
      // Face-expression sheet with the pack's per-head `${head}` token.
      item('head/faces/face_blush', 'head', 101, {
        male: 'head/faces/${head}/blush/',
        female: 'head/faces/${head}/blush/',
      }),
      // Split-out co-wearing layers (Task 21): body cosmetics, waist gear, a face feature and
      // facial hair, each on its own layer so none of them displaces the layer beside it.
      item('body/tails/tail_fixture', 'body', 125),
      item('torso/waist/belt_fixture', 'torso', 24),
      { ...item('head/nose/head_nose_fixture', 'head', 102), type: 'nose', matchBodyColor: true },
      { ...item('hair/beards/beards_fixture', 'hair', 110), type: 'beard', material: 'hair' },
      // Wheelchair: a two-plane body cosmetic with its own two-frame custom animation. `paths` is
      // the chair behind the rider (z -2) and `paths2` the wheels/handles in front (z 140).
      {
        ...item('body/wheelchair', 'body', -2, {
          male: 'body/wheelchair/adult/background/',
          female: 'body/wheelchair/adult/background/',
        }),
        type: 'wheelchair',
        z2: 140,
        paths2: {
          male: 'body/wheelchair/adult/foreground/',
          female: 'body/wheelchair/adult/foreground/',
        },
        animations: ['wheelchair'],
        variants: ['black', 'blue', 'pink', 'tan', 'white'],
      },
      // Held gear (Task 27): weapons and tools each get their own layer so a blade never displaces
      // the shirt and a pickaxe can be carried beside a sword. Both are two-plane pack items.
      { ...item('weapons/sword/weapon_sword_fixture', 'weapons', 140), type: 'weapon' },
      { ...item('tools/tool_pickaxe', 'tools', 25), type: 'weapon' },
      // Off-hand shield (Task 53): pack shields are authored for the left forearm with the
      // battle-board behind the body (z 2) and the arm/strap plane in front (z2 110).
      {
        ...item('weapons/shields/engrailed/shield_fixture', 'weapons', 2),
        type: 'shield',
        z2: 110,
        paths2: { male: 'shield/fixture/fg/male/', female: 'shield/fixture/fg/female/' },
      },
    ] as CatalogItem[]
  ).map((i) => [i.id, i]),
);

const look = {
  ...DEFAULT_LPC,
  body: 'male' as const,
  head: 'head/fixture',
  hair: 'hair/fixture',
  top: 'top/fixture',
  pants: 'pants/fixture',
  shoes: 'shoes/fixture',
  hat: 'hat/fixture',
  face: 'face/fixture',
};

const appearance = (slots: Partial<Appearance> = {}): Appearance => ({
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  baseTop: 0,
  lpc: look,
  ...slots,
});

const ids = (a: Appearance) => buildLpcEntries(a, byId).map((e) => e.item.id);

/**
 * Task 21 split the overloaded pack layers apart: `bodyPart` (body shapes/tails/wounds), `belt`,
 * `faceDetail` (features worn *with* a face shape) and `beard`. They must all co-wear — the whole
 * point of the split is that a belt no longer displaces the shirt and blush no longer displaces
 * the face.
 */
describe('split-out co-wearing LPC layers', () => {
  const coWear = {
    bodyPart: 'body/tails/tail_fixture',
    belt: 'torso/waist/belt_fixture',
    faceDetail: 'head/nose/head_nose_fixture',
    beard: 'hair/beards/beards_fixture',
  };

  it('renders every split layer alongside the head, hair, shirt, hat and face accessory', () => {
    const list = ids(appearance({ lpc: { ...look, ...coWear } }));
    for (const id of [
      ...Object.values(coWear),
      'head/fixture',
      'hair/fixture',
      'top/fixture',
      'hat/fixture',
      'face/fixture',
    ])
      expect(list).toContain(id);
  });

  it('keeps the shirt on when a belt is worn (belt and top are separate layers)', () => {
    const list = ids(appearance({ lpc: { ...look, belt: coWear.belt } }));
    expect(list).toContain(coWear.belt);
    expect(list).toContain('top/fixture');
  });

  it('keeps the face shape under a face feature and a beard', () => {
    const list = ids(appearance({ lpc: { ...look, faceDetail: coWear.faceDetail, beard: coWear.beard } }));
    expect(list).toContain('head/fixture');
    expect(list).toContain(coWear.faceDetail);
    expect(list).toContain(coWear.beard);
  });

  it('dyes a beard like the hair but leaves a body-coloured face feature on its own art', () => {
    const entries = buildLpcEntries(appearance({ lpc: { ...look, ...coWear } }), byId);
    const tint = (id: string) => entries.find((e) => e.item.id === id)?.tint;
    expect(tint(coWear.beard)).toBe(HAIR_COLORS[1]);
    expect(tint(coWear.faceDetail)).toBeUndefined();
    expect(tint(coWear.bodyPart)).toBeUndefined();
  });

  it("keeps every split layer on its own pack z plane (no layer is re-z'd)", () => {
    const entries = buildLpcEntries(appearance({ lpc: { ...look, ...coWear } }), byId);
    const z = (id: string) => entries.find((e) => e.item.id === id)!.z;
    expect(z(coWear.bodyPart)).toBe(125);
    expect(z(coWear.belt)).toBe(24);
    expect(z(coWear.faceDetail)).toBe(102);
    expect(z(coWear.beard)).toBe(110);
  });
});

/**
 * Held gear is a first-class wardrobe layer (Task 27): every weapon family shares the `weapon`
 * layer and the farming implements the `tool` layer, so either can be worn alongside the full
 * outfit and alongside each other.
 */
describe('held gear layers (Task 27)', () => {
  const weapon = 'weapons/sword/weapon_sword_fixture';
  const tool = 'tools/tool_pickaxe';

  it('renders a tool beside the head, hair, shirt and hat, hiding the weapon (Task 63)', () => {
    // Task 63 — the tool owns the main hand: a held pickaxe must never render beside a weapon.
    const both = ids(appearance({ lpc: { ...look, weapon, tool } }));
    for (const id of [tool, 'head/fixture', 'hair/fixture', 'top/fixture', 'hat/fixture'])
      expect(both).toContain(id);
    expect(both).not.toContain(weapon);
    // Without the tool the weapon renders again on its own layer.
    expect(ids(appearance({ lpc: { ...look, weapon } }))).toContain(weapon);
  });

  it("seats each held item on its own pack z plane (no layer is re-z'd)", () => {
    const z = (id: string, lpcLook: Partial<typeof look>) =>
      buildLpcEntries(appearance({ lpc: { ...look, ...lpcLook } }), byId).find((e) => e.item.id === id)!.z;
    expect(z(weapon, { weapon })).toBe(140);
    expect(z(tool, { tool })).toBe(25);
  });

  it('never draws a held item the look does not equip', () => {
    const list = ids(appearance());
    expect(list).not.toContain(weapon);
    expect(list).not.toContain(tool);
  });

  it('falls through every sheet a held item ships so bows/wands never vanish', () => {
    const base = byId.get(weapon)!;
    // Bows declare `walk` but ship `shoot`/`hurt`; wands ship only `slash`.
    expect(
      sheetTryOrder({ ...base, animations: ['walk', 'shoot', 'hurt'] }, ANIM_LAYOUT.walk).map((s) => s.sheet),
    ).toEqual(['walk', 'shoot', 'hurt']);
    expect(sheetTryOrder({ ...base, animations: ['slash'] }, ANIM_LAYOUT.walk).map((s) => s.sheet)).toEqual([
      'walk',
      'slash',
    ]);
    // The declared sheets are deduped against the requested one.
    expect(
      sheetTryOrder({ ...base, animations: ['walk', 'idle'] }, ANIM_LAYOUT.walk).map((s) => s.sheet),
    ).toEqual(['walk', 'idle']);
  });
});

/**
 * Task 53 — the shield is OFF-HAND. The pack's `weapons/shield/` sheets are authored for the
 * left forearm with their own z-ordering, so a shield rides the dedicated `shield` layer while
 * the main-hand `weapon` keeps the right hand. Both must co-wear, and a legacy look that still
 * carries a shield id in `weapon` is routed to the off-hand layer instead of the main hand.
 */
describe('off-hand shield layer (Task 53)', () => {
  const shield = 'weapons/shields/engrailed/shield_fixture';
  const sword = 'weapons/sword/weapon_sword_fixture';

  it('wears the sword in the main hand and the shield on its own off-hand layer', () => {
    const list = ids(appearance({ lpc: { ...look, weapon: sword, shield } }));
    expect(list).toContain(sword);
    expect(list).toContain(shield);
  });

  it('routes a legacy shield id in `weapon` to the off-hand layer (main hand stays free)', () => {
    const entries = buildLpcEntries(appearance({ lpc: { ...look, weapon: shield } }), byId);
    const entry = entries.find((e) => e.item.id === shield);
    expect(entry).toBeDefined();
    // Pack z-order: the board behind the body (2) and the arm/strap plane in front (110).
    expect(entry!.z).toBe(2);
    expect(entries.filter((e) => e.item.id === shield)).toHaveLength(2);
  });

  it('never duplicates the shield when both layers name it', () => {
    const list = ids(appearance({ lpc: { ...look, weapon: shield, shield } }));
    expect(list).toContain(shield);
    expect(list).not.toContain('weapons/sword/weapon_sword_fixture');
  });
});

/**
 * Combinable wings fuse into a single pair: the base sheet is the frame and its companion layers
 * (Monarch dots + edge, Dragonfly/Pixie transparent overlay) are composited on top. The
 * `combineWings` flag is server-sanitised, so it is the only gate here.
 */
describe('combinable wing fusion', () => {
  const monarch = 'body/wings/monarch/wings_monarch';
  const dots = 'body/wings/monarch/wings_monarch_dots';
  const edge = 'body/wings/monarch/wings_monarch_edge';

  it('composites the monarch dots and edge when the set is enabled', () => {
    const list = ids(appearance({ lpc: { ...look, back: monarch, combineWings: true } }));
    expect(list).toContain(monarch);
    expect(list).toContain(dots);
    expect(list).toContain(edge);
  });

  it('renders only the base when fusion is not authorised (server default)', () => {
    const list = ids(appearance({ lpc: { ...look, back: monarch } }));
    expect(list).toContain(monarch);
    expect(list).not.toContain(dots);
    expect(list).not.toContain(edge);
  });

  it('fuses the base when only a companion sheet is equipped (no double draw)', () => {
    const list = ids(appearance({ lpc: { ...look, back: dots, combineWings: true } }));
    expect(list).toContain(monarch);
    expect(list).toContain(dots);
    expect(list).toContain(edge);
    // Each wing contributes one entry per plane (front + behind-body), so a companion must not
    // out-count the base it fuses with.
    expect(list.filter((id) => id === dots)).toHaveLength(list.filter((id) => id === monarch).length);
  });

  it('fuses the dragonfly and pixie transparent overlays', () => {
    expect(
      ids(appearance({ lpc: { ...look, back: 'body/wings/dragonfly/wings_dragonfly', combineWings: true } })),
    ).toContain('body/wings/dragonfly/wings_dragonfly_transparent');
    expect(
      ids(appearance({ lpc: { ...look, back: 'body/wings/pixie/wings_pixie', combineWings: true } })),
    ).toContain('body/wings/pixie/wings_pixie_transparent');
  });

  it('composites base + every companion for all three families, and never without the flag', () => {
    const families = [
      {
        base: 'body/wings/monarch/wings_monarch',
        parts: ['body/wings/monarch/wings_monarch_dots', 'body/wings/monarch/wings_monarch_edge'],
      },
      {
        base: 'body/wings/dragonfly/wings_dragonfly',
        parts: ['body/wings/dragonfly/wings_dragonfly_transparent'],
      },
      {
        base: 'body/wings/pixie/wings_pixie',
        parts: ['body/wings/pixie/wings_pixie_transparent'],
      },
    ] as const;
    for (const { base, parts } of families) {
      const on = ids(appearance({ lpc: { ...look, back: base, combineWings: true } }));
      const off = ids(appearance({ lpc: { ...look, back: base } }));
      expect(on, base).toContain(base);
      for (const part of parts) {
        expect(on, part).toContain(part);
        expect(off, part).not.toContain(part);
      }
    }
  });

  it('resolves the full sheet set from any member id (thumbnail + world share this)', () => {
    expect(combinableWingSheets('body/wings/monarch/wings_monarch')).toEqual([
      'body/wings/monarch/wings_monarch',
      'body/wings/monarch/wings_monarch_dots',
      'body/wings/monarch/wings_monarch_edge',
    ]);
    // A companion id still yields the whole set, base first, so the card can fuse it.
    expect(combinableWingSheets('body/wings/pixie/wings_pixie_transparent')[0]).toBe(
      'body/wings/pixie/wings_pixie',
    );
    expect(combinableWingSheets('torso/backpack/backpack')).toEqual([]);
  });

  it('draws the frame before its overlays so the wing art is never hidden', () => {
    const entries = buildLpcEntries(
      appearance({ lpc: { ...look, back: monarch, combineWings: true } }),
      byId,
    );
    // Both planes: the base's behind-body (min) and front (max) layers must sort at or below the
    // overlay's matching planes, so the frame is painted first and the dots/edge land on top.
    const z = (id: string) => entries.filter((e) => e.item.id === id).map((e) => e.z);
    expect(Math.min(...z(monarch))).toBeLessThanOrEqual(Math.min(...z(dots)));
    expect(Math.max(...z(monarch))).toBeLessThanOrEqual(Math.max(...z(dots)));
    expect(Math.max(...z(monarch))).toBeLessThanOrEqual(Math.max(...z(edge)));
  });
});

describe('buildLpcEntries shop-item precedence', () => {
  it('keeps every LPC layer when no shop item is equipped', () => {
    const list = ids(appearance());
    for (const id of ['top/fixture', 'hat/fixture', 'face/fixture']) expect(list).toContain(id);
  });

  it('suppresses the LPC top while a shop top is equipped', () => {
    const list = ids(appearance({ top: 'hoodie' }));
    expect(list).not.toContain('top/fixture');
    expect(list).toContain('torso/shirts/longsleeve/torso_clothes_longsleeve');
    // The shop top renders at its boosted z (40) above other torso layers.
    const entry = buildLpcEntries(appearance({ top: 'hoodie' }), byId).find(
      (e) => e.item.id === 'torso/shirts/longsleeve/torso_clothes_longsleeve',
    );
    expect(entry?.z).toBe(40);
  });

  it('suppresses the LPC hat and face while shop items are equipped', () => {
    const list = ids(appearance({ hat: 'cap', face: 'glasses' }));
    expect(list).not.toContain('hat/fixture');
    expect(list).toContain('headwear/hats/caps/hat_cap_leather');
    expect(list).not.toContain('face/fixture');
    expect(list).toContain('headwear/accessories/glasses/facial_glasses_round');
  });

  it('restores the LPC layer as soon as the shop item is unequipped', () => {
    expect(ids(appearance({ top: null }))).toContain('top/fixture');
    expect(ids(appearance({ hat: null, face: null }))).toContain('hat/fixture');
    expect(ids(appearance({ hat: null, face: null }))).toContain('face/fixture');
  });

  it('keeps the LPC layer when the shop kind maps to a sprite missing from the catalog', () => {
    // `tee` maps to torso_clothes_tshirt, which is absent from the fixture catalog.
    expect(ids(appearance({ top: 'tee' }))).toContain('top/fixture');
  });

  it('wears the entry gender fallback when the primary sheet has no path for this body', () => {
    const list = ids(appearance({ top: 'kimono' }));
    expect(list).not.toContain('torso/dresses/kimono/dress_kimono');
    expect(list).toContain('torso/shirts/longsleeve/torso_clothes_longsleeve2_buttoned');
    expect(list).not.toContain('top/fixture');
  });
});

describe('buildLpcEntries back slot (hand-drawn, no LPC mapping)', () => {
  const BESPOKE_BACK = [
    'wings_angel',
    'wings_fairy',
    'wings_cyber',
    'wings_demon',
    'sparkle_aura',
    'magic_orb',
  ];

  it('never bakes a bespoke hand-drawn back item into the LPC layer list', () => {
    for (const kind of BESPOKE_BACK) {
      const list = buildLpcEntries(appearance({ back: `${kind}:#ffffff` }), byId).map((e) => e.item.id);
      expect(
        list.filter((id) => id.startsWith('body/wings/')),
        kind,
      ).toHaveLength(0);
    }
  });

  it('omits the back layer from the world texture (the Phaser overlay draws wings)', () => {
    const list = buildLpcEntries(appearance({ back: 'wings_angel:#facc15' }), byId, {
      includeBack: false,
    }).map((e) => e.item.id);
    expect(list).not.toContain('body/wings/wings_feathered');
  });
});

describe('buildLpcEntries bespoke face accessories (hand-drawn, no LPC sheet)', () => {
  const BESPOKE_FACE = ['mustache', 'blush_anime', 'bandage', 'mask_kawaii', 'starlight_pin'];

  it('never bakes the mismatched LPC substitute into the layer list', () => {
    // Every one of these is a different item on the avatar if drawn from the pack sheet.
    for (const kind of BESPOKE_FACE) {
      const list = buildLpcEntries(appearance({ face: `${kind}:#ffffff` }), byId).map((e) => e.item.id);
      expect(list, kind).not.toContain('headwear/accessories/facial_mask_plain');
      expect(list, kind).not.toContain('headwear/hats/formal/hat_formal_tiara');
      expect(list, kind).not.toContain('head/faces/face_blush');
    }
  });

  it('keeps shades and eyepatch on their matching LPC sheets', () => {
    expect(ids(appearance({ face: 'shades:#1c1c28' }))).toContain(
      'headwear/accessories/glasses/facial_glasses_sunglasses',
    );
    expect(ids(appearance({ face: 'eyepatch:#0f172a' }))).toContain(
      'headwear/accessories/eyepatch/facial_eyepatch_ambi',
    );
  });

  it('still puts the eye-level glasses on their real LPC sheet', () => {
    const list = ids(appearance({ face: 'glasses:#2b2320' }));
    expect(list).toContain('headwear/accessories/glasses/facial_glasses_round');
    expect(list).not.toContain('face/fixture');
  });
});

describe('bespokeFaceAccessory (compositor hand-off)', () => {
  it('classifies every hand-drawn face item and leaves glasses on the LPC path', () => {
    const expected: Record<string, number> = {
      blush_anime: 101,
      mustache: 111,
      mask_kawaii: 114,
      bandage: 115,
      starlight_pin: 126,
    };
    for (const [key, z] of Object.entries(expected)) {
      expect(bespokeFaceAccessory(`${key}:#ffffff`), key).toEqual({ key, z });
    }
    expect(bespokeFaceAccessory('glasses:#2b2320')).toBeNull();
    expect(bespokeFaceAccessory('shades:#1c1c28')).toBeNull();
    expect(bespokeFaceAccessory('eyepatch:#0f172a')).toBeNull();
    expect(bespokeFaceAccessory(null)).toBeNull();
    expect(bespokeFaceAccessory('hoodie:#ffffff')).toBeNull();
  });

  it('slots the accessories between the head/expression and the hair/hats', () => {
    // Head 100, expression 101, hair 120, hats 130. Blush rides the skin, the pin sits above the
    // hair, and every accessory stays below a hat.
    expect(bespokeFaceAccessory('blush_anime:#f43f5e')!.z).toBeGreaterThan(100);
    expect(bespokeFaceAccessory('blush_anime:#f43f5e')!.z).toBeLessThan(120);
    expect(bespokeFaceAccessory('starlight_pin:#facc15')!.z).toBeGreaterThan(120);
    expect(bespokeFaceAccessory('starlight_pin:#facc15')!.z).toBeLessThan(130);
  });

  it('reports the rendered head so the small skull-seat shift applies', () => {
    expect(chosenHeadCatalogId(appearance())).toBe('head/fixture');
    expect(chosenHeadCatalogId(appearance({ lpc: { ...look, head: '' } }))).not.toBe('head/fixture');
    expect(chosenHeadCatalogId({ ...appearance(), lpc: null })).toBeNull();
  });
});

describe('resolveLayerBase per-head face expressions', () => {
  const blush = { paths: { male: 'head/faces/${head}/blush/', female: 'head/faces/${head}/blush/' } };

  it('substitutes ${head} with the chosen human head folder', () => {
    expect(resolveLayerBase(blush, 'male', 'male')).toBe('head/faces/male/blush/');
    expect(resolveLayerBase(blush, 'female', 'elderly')).toBe('head/faces/elderly/blush/');
  });

  it('drops a face expression when the costume head has no sheet', () => {
    expect(resolveLayerBase(blush, 'male')).toBeNull();
  });

  it('returns plain body paths unchanged and skips missing bodies', () => {
    expect(resolveLayerBase({ paths: { female: 'torso/x/female/' } }, 'female')).toBe('torso/x/female/');
    expect(resolveLayerBase({ paths: { male: 'torso/x/male/' } }, 'female')).toBeNull();
  });

  it('composites the bespoke accessory instead of a mismatched LPC face sheet', () => {
    const a = appearance({ lpc: { ...look, head: DEFAULT_LPC_HEADS.male }, face: 'blush_anime:#f43f5e' });
    const list = buildLpcEntries(a, byId).map((e) => e.item.id);
    expect(list).not.toContain('head/faces/face_blush');
    expect(bespokeFaceAccessory(a.face)).toEqual({ key: 'blush_anime', z: 101 });
  });
});

describe('buildLpcEntries undyed colour defaults (G4)', () => {
  const NEUTRALS = [
    'white',
    'black',
    'gray',
    'charcoal',
    'slate',
    'dark_gray',
    'brown',
    'leather',
    'walnut',
    'tan',
    'bluegray',
  ];
  const variants = ['blue', 'white', 'black', 'red'];

  it('never defaults an undyed item to the vivid source colour when a neutral ships', () => {
    for (const id of ['hat/a', 'hat/b', 'torso/c', 'headwear/d', 'feet/e', 'weapon/f']) {
      const chosen = neutralVariantFor(id, variants);
      expect(NEUTRALS, id).toContain(chosen);
      expect(chosen, id).not.toBe('blue');
    }
  });

  it('is deterministic per item id (stable across sessions)', () => {
    expect(neutralVariantFor('hat/a', variants)).toBe(neutralVariantFor('hat/a', variants));
    expect(lpcVariantFor({ id: 'hat/a', variants }, undefined)).toBe(neutralVariantFor('hat/a', variants));
  });

  it('spreads ids across every shipped neutral instead of one colour', () => {
    const picked = new Set(
      Array.from({ length: 40 }, (_, i) => neutralVariantFor(`hat/item-${i}`, variants)),
    );
    expect(picked.size).toBeGreaterThan(1);
    for (const name of picked) expect(NEUTRALS).toContain(name);
  });

  it('keeps the first shipped variant when the item has no neutral sheet', () => {
    expect(neutralVariantFor('hat/gold', ['gold', 'silver'])).toBe('gold');
  });

  it('uses the dyed colour as soon as a tint is present, and returns null for single-colour sheets', () => {
    expect(lpcVariantFor({ id: 'hat/a', variants: ['blue', 'red'] }, '#c02020')).toBe('red');
    expect(lpcVariantFor({ id: 'hat/a', variants: [] }, undefined)).toBeNull();
  });

  it('falls back to a neutral when the dye matches no known variant name', () => {
    // Exotic sheets (monarch/dragonfly/pixie…) have no RGB entry, so the dye cannot map.
    expect(lpcVariantFor({ id: 'hat/a', variants: ['monarch', 'dragonfly'] }, '#7c3aed')).toBe('monarch');
    expect(lpcVariantFor({ id: 'hat/a', variants: ['monarch', 'white', 'black'] }, '#7c3aed')).not.toBe(
      'monarch',
    );
  });
});

describe('buildLpcEntries straw hat colour (straw_summer)', () => {
  const BONNIE = 'headwear/hats/caps/hat_cap_bonnie';
  const hatEntry = (hat: string) =>
    buildLpcEntries(appearance({ hat }), byId).find((e) => e.item.id === BONNIE);

  it('forces the straw-yellow variant so the avatar matches the shop card', () => {
    // #f59e0b is nearest to the pack's vivid 'orange' sheet, but the item art is straw yellow.
    expect(hatEntry('straw_summer:#f59e0b')?.variant).toBe('yellow');
  });

  it('leaves other hats to the normal dye/neutral variant logic', () => {
    expect(hatEntry('cap:#333333')?.variant).toBeUndefined();
  });
});

describe('buildLpcEntries body-aware default face (M1/M2)', () => {
  const HEAD_IDS = [DEFAULT_LPC_HEADS.male, DEFAULT_LPC_HEADS.female];
  const withHead = (body: 'male' | 'female', head: string) => appearance({ lpc: { ...look, body, head } });

  it('renders the male default face when no head is picked on a male body', () => {
    const list = ids(withHead('male', ''));
    expect(list).toContain(DEFAULT_LPC_HEADS.male);
    expect(list).not.toContain(DEFAULT_LPC_HEADS.female);
  });

  it('renders the female default face when no head is picked on a female body', () => {
    const list = ids(withHead('female', ''));
    expect(list).toContain(DEFAULT_LPC_HEADS.female);
    expect(list).not.toContain(DEFAULT_LPC_HEADS.male);
  });

  it('never renders a headless body on either body type', () => {
    for (const body of ['male', 'female'] as const) {
      const list = ids(withHead(body, ''));
      const hasHead = list.some((id) => HEAD_IDS.includes(id) || id.startsWith('head/'));
      expect(hasHead, body).toBe(true);
    }
  });

  it('swaps a cross-body default head for the current body default', () => {
    const list = ids(withHead('female', DEFAULT_LPC_HEADS.male));
    expect(list).toContain(DEFAULT_LPC_HEADS.female);
    expect(list).not.toContain(DEFAULT_LPC_HEADS.male);
  });

  it('keeps a costume head instead of replacing it with the default', () => {
    const list = ids(withHead('male', 'head/heads/beast/heads_minotaur'));
    expect(list).toContain('head/heads/beast/heads_minotaur');
    expect(list).not.toContain(DEFAULT_LPC_HEADS.male);
  });
});

describe('buildLpcEntries face accessories co-wear (M4)', () => {
  it('wears a costume head and face glasses at the same time', () => {
    const a = appearance({
      lpc: {
        ...look,
        head: 'head/heads/beast/heads_minotaur',
        face: 'headwear/accessories/glasses/facial_glasses_round',
      },
    });
    const list = ids(a);
    expect(list).toContain('head/heads/beast/heads_minotaur');
    expect(list).toContain('headwear/accessories/glasses/facial_glasses_round');
  });
});

describe('buildLpcEntries pack underlayer', () => {
  it('always wears the pack shorts between the body and every real clothing layer', () => {
    const entries = buildLpcEntries(appearance(), byId);
    const body = entries.find((e) => e.item.id === 'body/body');
    const pants = entries.find((e) => e.item.id === 'pants/fixture');
    const underpants = entries.filter((e) => e.item.id === 'legs/shorts/legs_shorts_short');
    expect(underpants).toHaveLength(1);
    expect(underpants[0]!.z).toBe(14); // above the body (10), below real pants (20+)
    expect(underpants[0]!.z).toBeGreaterThan(body!.z);
    expect(underpants[0]!.z).toBeLessThan(pants!.z);
  });

  it('adds a white tanktop on the female body only, at the underlayer z', () => {
    const male = buildLpcEntries(appearance(), byId);
    expect(male.some((e) => e.item.id === 'torso/shirts/sleeveless/torso_clothes_sleeveless_tanktop')).toBe(
      false,
    );
    const female = buildLpcEntries(appearance({ lpc: { ...look, body: 'female' } }), byId);
    const tanktop = female.find(
      (e) => e.item.id === 'torso/shirts/sleeveless/torso_clothes_sleeveless_tanktop',
    );
    expect(tanktop?.z).toBe(15);
    expect(tanktop?.variant).toBe('white'); // pre-rendered pack colour, no runtime tint
  });
});

describe('wheelchair custom animation & seated posture', () => {
  const chair = () => byId.get('body/wheelchair')!;

  it('recognises the wheelchair item and never falls back to its missing walk sheet', () => {
    expect(isWheelchairItem(chair())).toBe(true);
    expect(isWheelchairItem(byId.get('top/fixture')!)).toBe(false);
    // The pack ships `background/<variant>.png` directly (no `walk/` sub-folder), so the custom
    // spec with an empty sheet stem is what makes the layer resolve instead of silently skip.
    expect(sheetSpecFor(chair(), ANIM_LAYOUT.walk)).toBe(ANIM_LAYOUT.wheelchair);
    expect(ANIM_LAYOUT.wheelchair.sheet).toBe('');
    expect(ANIM_LAYOUT.wheelchair.frameCount).toBe(2);
  });

  it('tries the standard sheet folder and the direct variant file before dropping a layer', () => {
    expect(lpcSheetCandidates('body/wheelchair/adult/background/', '', 'black')).toEqual([
      '/lpc-pack/body/wheelchair/adult/background//black.png',
      '/lpc-pack/body/wheelchair/adult/background/black.png',
    ]);
    expect(lpcSheetCandidates('torso/shirts/longsleeve/', 'walk', 'black')).toEqual([
      '/lpc-pack/torso/shirts/longsleeve/walk/black.png',
      '/lpc-pack/torso/shirts/longsleeve/black.png',
    ]);
  });

  it('composites the chair behind (z -2) and the wheels in front (z 140)', () => {
    const planes = buildLpcEntries(
      appearance({ lpc: { ...look, bodyPart: 'body/wheelchair' } }),
      byId,
    ).filter((e) => e.item.id === 'body/wheelchair');
    expect(planes.map((e) => e.z)).toEqual([-2, 140]);
    expect(planes[0]!.item.paths.male).toBe('body/wheelchair/adult/background/');
    expect(planes[1]!.item.paths.male).toBe('body/wheelchair/adult/foreground/');
  });

  it('seats co-worn layers on the upright sit frame while the chair is worn', () => {
    // Upstream drives the rider with `sit-<dir>,2` — the chair pose, not the ground-kneel frames.
    expect(WHEELCHAIR_SIT_COLUMN).toBe(2);
    expect(sheetSpecFor(byId.get('top/fixture')!, ANIM_LAYOUT.sit)).toBe(ANIM_LAYOUT.sit);
    // A layer that never shipped a sit sheet still degrades to idle/walk rather than disappearing.
    const walkOnly = { ...byId.get('top/fixture')!, animations: ['walk'] };
    expect(sheetSpecFor(walkOnly, ANIM_LAYOUT.sit)).toBe(ANIM_LAYOUT.walk);
  });
});

const CAT_EARS = 'head/furry_ears/top/head_ears_cat';
const SMALL_HEAD = 'head/heads/human/heads_human_male_small';

const catEars = (head: string) =>
  buildLpcEntries(appearance({ hat: 'cat_ears:#ec4899', lpc: { ...look, head } }), byId).filter(
    (e) => e.item.id === CAT_EARS,
  );

describe('cat_ears native colour (matches the shop card)', () => {
  it('skips the runtime dye pass so the finished neon-orange sheet renders as authored', () => {
    const ears = catEars(SMALL_HEAD);
    expect(ears.length).toBeGreaterThan(0);
    // No tint and no forced variant → `drawEntries` loads the sheet's own pixels, exactly what
    // `lpcItemThumb` shows on the card.
    for (const e of ears) {
      expect(e.tint).toBeUndefined();
      expect(e.variant).toBeUndefined();
    }
  });
});

describe('headSeatOffset crown alignment', () => {
  it('reports a positive offset for the shorter human face shapes', () => {
    expect(headSeatOffset(SMALL_HEAD)).toBeGreaterThan(0);
    expect(headSeatOffset('head/heads/human/heads_human_female_small')).toBe(headSeatOffset(SMALL_HEAD));
    expect(headSeatOffset('head/heads/human/heads_human_elderly_small')).toBe(headSeatOffset(SMALL_HEAD));
  });

  it('seats human variants and costume heads by their measured crown height', () => {
    expect(headSeatOffset(DEFAULT_LPC_HEADS.male)).toBe(0);
    expect(headSeatOffset(DEFAULT_LPC_HEADS.female)).toBe(0);
    expect(headSeatOffset('head/heads/human/heads_human_male_gaunt')).toBe(0);
    expect(headSeatOffset('head/heads/human/heads_human_male_plump')).toBe(0);
    expect(headSeatOffset('head/heads/human/heads_human_child')).toBe(8);
    expect(headSeatOffset('head/heads/beast/heads_minotaur')).toBe(-7);
    expect(headSeatOffset('head/heads/beast/heads_boarman')).toBe(4);
    expect(headSeatOffset('head/heads/fantasy/heads_goblin')).toBe(-1);
    expect(headSeatOffset('head/heads/undead/heads_frankenstein')).toBe(-2);
    expect(headSeatOffset(null)).toBe(0);
    expect(headSeatOffset(undefined)).toBe(0);
  });

  it('shifts skull-top layers for small, child, and costume heads', () => {
    const samples = [
      [SMALL_HEAD, 2],
      ['head/heads/human/heads_human_child', 8],
      ['head/heads/beast/heads_minotaur', -7],
    ] as const;
    for (const [head, offset] of samples) {
      const ears = catEars(head);
      expect(ears).toHaveLength(2); // fg (z 130) + bg (z 8)
      for (const e of ears) expect(e.seatOffset).toBe(offset);
    }
  });

  it('does not shift the head, hair or face layers', () => {
    const list = buildLpcEntries(appearance({ lpc: { ...look, head: SMALL_HEAD } }), byId);
    const head = list.find((e) => e.item.id === SMALL_HEAD);
    const hair = list.find((e) => e.item.id === 'hair/fixture');
    const face = list.find((e) => e.item.id === 'face/fixture');
    expect(head?.seatOffset).toBeUndefined();
    expect(hair?.seatOffset).toBeUndefined();
    expect(face?.seatOffset).toBeUndefined();
  });
});

describe('hat lift (brims clear the brow)', () => {
  const CROWN = 'headwear/hats/formal/hat_formal_crown';
  const LEATHER_CAP = 'headwear/hats/caps/hat_cap_leather';

  it('lifts every worn hat-family layer upward', () => {
    const list = buildLpcEntries(appearance({ hat: 'cap:#3e9b7a' }), byId);
    const cap = list.find((e) => e.item.id === LEATHER_CAP);
    expect(cap?.verticalOffset).toBe(-HAT_LIFT_Y);
  });

  it('lifts the free LPC hat when no shop hat is equipped', () => {
    const list = buildLpcEntries(appearance({ hat: null }), byId);
    const hat = list.find((e) => e.item.id === 'hat/fixture');
    expect(hat?.verticalOffset).toBe(-HAT_LIFT_Y);
  });

  it('never lifts the head, hair or face layers', () => {
    const list = buildLpcEntries(appearance(), byId);
    for (const id of ['head/fixture', 'hair/fixture', 'face/fixture']) {
      expect(list.find((e) => e.item.id === id)?.verticalOffset, id).toBeUndefined();
    }
  });

  it('does not lift animal ears (they keep only the skull-seat shift)', () => {
    const ears = catEars(SMALL_HEAD);
    for (const e of ears) {
      expect(e.verticalOffset).toBeUndefined();
      expect(e.seatOffset).toBe(headSeatOffset(SMALL_HEAD));
    }
  });

  it('leaves magnified prestige crowns to their own anchorY pivot (no double lift)', () => {
    const list = buildLpcEntries(appearance({ hat: 'crown:#e6b84a' }), byId);
    const crown = list.find((e) => e.item.id === CROWN);
    expect(crown?.scale).toBeGreaterThan(1);
    expect(crown?.verticalOffset).toBeUndefined();
  });
});

describe('bespoke face accessory compositing', () => {
  /** Composite one frame against a recording 2D context and return the called method names. */
  const runPortrait = async (face: string | null, dir = 0) => {
    const calls: string[] = [];
    const ctx = new Proxy({} as any, {
      get: (_target, prop: string) => {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient')
          return () => ({ addColorStop: () => {} });
        return (..._args: unknown[]) => {
          calls.push(prop);
        };
      },
      set: () => true,
    });
    const accessory = bespokeFaceAccessory(face);
    await drawEntries(
      ctx,
      [],
      ['down', 'left', 'right', 'up'][dir]!,
      LPC_STAND_COLUMN,
      0,
      16,
      'walk',
      true,
      accessory && face ? { sprite: face, z: accessory.z, seat: 0 } : null,
    );
    return calls;
  };

  it('draws the hand-drawn heart blush for a bespoke face item', async () => {
    // No layers are passed, so `drawEntries` has nothing to blit, so every path call below is
    // the bespoke face pass.
    const calls = await runPortrait('blush_anime:#f43f5e');
    expect(calls).toContain('arc');
    expect(calls).toContain('fillRect');
  });

  it('draws nothing on the back view (the accessory faces the camera)', async () => {
    const calls = await runPortrait('blush_anime:#f43f5e', 3);
    expect(calls).not.toContain('arc');
  });

  it('leaves the round glasses to their real LPC sheet (no hand-drawn pass)', async () => {
    const calls = await runPortrait('glasses:#2b2320');
    expect(calls).not.toContain('arc');
  });
});

/**
 * A card frames the item itself (`cellBounds` measures the composited cell), so {@link THUMB_CROP} is
 * only the fallback for a cell that cannot be measured, and it must stay a superset of the real art.
 * These unions were measured over every packed sheet in the shipped pack, back plane included; if a
 * future pack update grows a layer beyond its box the fallback would clip, and this is what catches it.
 */
describe('THUMB_CROP covers every packed layer', () => {
  /** `type` → `[minX, minY, maxX, maxY]` of the south walk frame union (inclusive). */
  const UNIONS: Record<string, [number, number, number, number]> = {
    head: [17, 8, 46, 45],
    hair: [12, 4, 51, 57],
    hat: [11, 0, 51, 48],
    headcover: [22, 18, 43, 28],
    bandana: [21, 14, 42, 40],
    visor: [21, 13, 42, 38],
    accessory: [13, 3, 50, 29],
    hat_accessory: [18, 6, 40, 18],
    ears: [15, 23, 48, 33],
    horns: [19, 14, 44, 31],
    furry_ears: [19, 12, 44, 21],
    fins: [30, 14, 34, 24],
    hairtie: [25, 13, 38, 16],
    facial_eyes: [22, 24, 41, 32],
    facial_mask: [23, 22, 40, 35],
    facial_left: [33, 27, 39, 39],
    facial_right: [24, 27, 30, 39],
    necklace: [22, 31, 41, 40],
    neck: [19, 31, 44, 47],
    earrings: [20, 28, 43, 36],
    clothes: [17, 32, 46, 57],
    jacket: [15, 32, 48, 53],
    sleeves: [17, 32, 46, 44],
    vest: [22, 32, 41, 49],
    dress: [21, 34, 43, 59],
    sash: [22, 40, 42, 55],
    apron: [20, 32, 43, 62],
    armour: [22, 32, 41, 50],
    cape: [20, 33, 43, 58],
    backpack: [16, 18, 46, 49],
    ring: [17, 45, 21, 49],
    gloves: [17, 42, 46, 50],
    legs: [20, 43, 43, 62],
    shoes: [20, 49, 43, 63],
  };

  /** Wardrobe slot used as the crop fallback for types without their own table entry. */
  const SLOT: Record<string, string> = {
    headcover: 'hat',
    bandana: 'hat',
    visor: 'hat',
    accessory: 'hat',
    hat_accessory: 'hat',
    ears: 'headwear',
    horns: 'headwear',
    furry_ears: 'headwear',
    fins: 'headwear',
    hairtie: 'headwear',
    facial_eyes: 'face',
    facial_mask: 'face',
    facial_left: 'face',
    facial_right: 'face',
    necklace: 'face',
    neck: 'face',
    earrings: 'face',
    clothes: 'top',
    jacket: 'top',
    sleeves: 'top',
    vest: 'top',
    dress: 'top',
    sash: 'top',
    apron: 'top',
    armour: 'top',
    cape: 'top',
    backpack: 'top',
    ring: 'top',
    gloves: 'top',
    legs: 'pants',
  };

  it.each(Object.entries(UNIONS))('frames %s without clipping', (type, union) => {
    const box = THUMB_CROP[type] ?? THUMB_CROP[SLOT[type] ?? type];
    expect(box, `no crop for ${type}`).toBeDefined();
    expect(union[0]).toBeGreaterThanOrEqual(box!.x);
    expect(union[1]).toBeGreaterThanOrEqual(box!.y);
    expect(union[2]).toBeLessThanOrEqual(box!.x + box!.w - 1);
    expect(union[3]).toBeLessThanOrEqual(box!.y + box!.h - 1);
  });

  it('keeps every box inside the 64px source cell', () => {
    for (const [key, box] of Object.entries(THUMB_CROP)) {
      expect(box.x, key).toBeGreaterThanOrEqual(0);
      expect(box.y, key).toBeGreaterThanOrEqual(0);
      expect(box.w, key).toBeGreaterThan(0);
      expect(box.h, key).toBeGreaterThan(0);
      expect(box.x + box.w, key).toBeLessThanOrEqual(64);
      expect(box.y + box.h, key).toBeLessThanOrEqual(64);
    }
  });
});

/**
 * Card magnification. A card crops to the item's own alpha bounds plus a pixel of margin, then scales
 * that frame by a whole number so nearest-neighbour keeps the pixel grid square. Item previews used to
 * come from the per-layer union box, which left a plain hat at ~35% of its tile — "too small to tell
 * what it is" — hence the tight frame and these bounds on the scaling maths.
 */
describe('card framing', () => {
  it('pads a measured frame by a pixel without leaving the cell', () => {
    expect(padFrame({ x: 20, y: 30, w: 10, h: 8 })).toEqual({ x: 19, y: 29, w: 12, h: 10 });
    // Clamped at the border: a layer touching the edge must not push the frame off the sheet.
    expect(padFrame({ x: 0, y: 0, w: 64, h: 64 })).toEqual({ x: 0, y: 0, w: 64, h: 64 });
    expect(padFrame({ x: 62, y: 62, w: 2, h: 2 })).toEqual({ x: 61, y: 61, w: 3, h: 3 });
  });

  it('magnifies a frame by whole pixels, filling the tile without overflowing it', () => {
    expect(frameFit({ w: 27, h: 18 })).toBe(4);
    expect(frameFit({ w: 64, h: 64 })).toBe(2);
    expect(frameFit({ w: 128, h: 128 })).toBe(1);
    // Capped so a two-pixel trinket cannot blow up 64x into a blurry block.
    expect(frameFit({ w: 2, h: 2 })).toBe(12);
    const cases: [number, number][] = [
      [27, 18],
      [12, 40],
      [64, 64],
      [2, 3],
      [50, 52],
    ];
    for (const [w, h] of cases) {
      const fit = frameFit({ w, h });
      expect(Math.max(w, h) * fit, `${w}x${h}`).toBeLessThanOrEqual(128);
      // A typical item is ~25px across, so it must cover at least eight tenths of the tile.
      if (w === 27) expect((w * fit) / 128).toBeGreaterThan(0.8);
    }
  });
});

/**
 * Isolated card layers. A shop card is built from the item's own sheets, so three packing quirks used
 * to leave 63 of the 529 LPC shop items as grey squares: layers authored for a single body type,
 * layers whose south frame lives on the `paths2` back plane, and helmet accessories filed under the
 * face tab. These lock the resolution rules that replaced those blanks.
 */
describe('thumbCropFor', () => {
  it('frames helmet accessories on the hat layer even when the shop files them under face', () => {
    // `hat_accessory_*` crests sit on the crown; the face box would slice them off entirely.
    expect(thumbCropFor({ type: 'accessory' }, 'face')).toEqual(THUMB_CROP.hat);
  });

  it('prefers the layer type, then falls back to the wardrobe slot', () => {
    expect(thumbCropFor({ type: 'hair' }, 'hair')).toEqual(THUMB_CROP.hair);
    expect(thumbCropFor({ type: 'legs' }, 'pants')).toEqual(THUMB_CROP.pants);
    expect(thumbCropFor({ type: 'mystery' }, 'shoes')).toEqual(THUMB_CROP.shoes);
    // Back layers (tails, wings) genuinely span the cell, so they keep the full frame.
    expect(thumbCropFor({ type: 'mystery' }, 'back')).toBeUndefined();
  });
});

describe('thumbLayerPlans', () => {
  it('does not mix walk and action planes, even when the front plane is third', () => {
    const i = {
      ...item('tools/tool_axe', 'tool', 9),
      layers: [
        { paths: { male: 'carry/' }, zPos: 140 },
        { paths: { male: 'bg' }, zPos: 9, animation: 'tool_axe' },
        { paths: { male: 'fg' }, zPos: 150, animation: 'tool_axe' },
      ],
    };
    expect(thumbLayerPlans(i, 'male', 'male', true)[0]).toEqual(['carry/']);
    expect(toolPlaneStems(i, 'male')).toEqual(['bg', 'carry/', 'fg']);
    expect(toolPlaneFullyAnimated(i)).toBe(false);
    expect(toolPlaneFullyAnimated({ ...i, layers: i.layers.slice(1) })).toBe(true);
  });
  it('keeps the whole extended cell inside its own frame at a fixed ground line', () => {
    const carry = lpcCarryFrame({ lpc: { ...DEFAULT_LPC, weapon: 'weapons/sword/weapon_sword_katana' } });
    for (const [cell, w, h] of [
      [128, carry.w, carry.h],
      [192, LPC_COMBAT_FRAME_W, LPC_COMBAT_FRAME_H],
    ] as const) {
      const y = lpcBodyY(h),
        margin = (cell - 64) / 2;
      expect(w).toBeGreaterThanOrEqual(cell);
      expect(y - margin - 8).toBeGreaterThanOrEqual(0);
      expect(y + 64 + margin).toBeLessThanOrEqual(h);
      expect(y + 64 - h / 2).toBe(40);
    }
  });
  const skirt: CatalogItem = {
    ...item('legs/skirts/legs_skirt_belle', 'legs', 20),
    paths: { female: 'legs/skirts/belle/thin/' },
    paths2: null,
  };

  it('walks body types until one has the layer packed', () => {
    const plans = thumbLayerPlans(skirt, 'male', 'male', true);
    // A male look has no path for a skirt; the second attempt is the female sheet that exists.
    expect(plans[0]).toEqual([]);
    expect(plans[1]).toEqual(['legs/skirts/belle/thin/']);
    expect(plans.every((bases) => bases.length <= 2)).toBe(true);
  });

  it('composes the back plane before the front plane for the item being shown', () => {
    const tail = wing('body/tails/tail_cat', 125, 5);
    expect(thumbLayerPlans(tail, 'male', 'male', true)[0]).toEqual([
      'body/tails/tail_cat/bg/male/',
      'body/tails/tail_cat/male/',
    ]);
  });

  it('never composes a back plane for context layers', () => {
    // Body/underwear/head contexts must not show their behind-the-body half on a card.
    const tail = wing('body/tails/tail_cat', 125, 5);
    expect(thumbLayerPlans(tail, 'male', 'male', false)[0]).toEqual(['body/tails/tail_cat/male/']);
  });

  it('substitutes the face expression folder for a costume head', () => {
    const blush: CatalogItem = {
      ...item('head/faces/male/blush', 'facial_mask', 130),
      paths: { male: 'head/faces/${head}/blush/' },
      paths2: null,
    };
    // The player wears a boarman head, which has no expression sheet: the body's human face is used.
    expect(thumbLayerPlans(blush, 'male', 'male', true)[0]).toEqual(['head/faces/male/blush/']);
  });
});

describe('backWornOnSheet', () => {
  it('detects a strapped-on pack, whose south frame is empty behind the body', () => {
    expect(backWornOnSheet({ paths: { male: 'backpack/backpack/male/' }, paths2: null })).toBe(true);
    expect(backWornOnSheet({ paths: { male: 'backpack/jetpack_fins/male/' } })).toBe(true);
  });

  it('leaves two-plane packs and front-worn layers on the south frame', () => {
    // A basket pack keeps a real south frame on its back plane, so it must not switch rows.
    expect(
      backWornOnSheet({
        paths: { male: 'backpack/basket/fg/' },
        paths2: { male: 'backpack/basket/bg/' },
      }),
    ).toBe(false);
    expect(backWornOnSheet({ paths: { male: 'torso/cape/cape/male/' }, paths2: null })).toBe(false);
  });
});

describe('combat atlas (Task 28)', () => {
  it('bakes one block per combat animation in layout order', () => {
    expect(LPC_COMBAT_BLOCKS.map((b) => b.anim)).toEqual([
      'combat_idle',
      'slash',
      'backslash',
      'thrust',
      'spellcast',
      'shoot',
      // Task 54 — the oversized swing sheets big weapons actually ship (greatswords, war axes,
      // halberds declare only these, never a 64px `slash`/`thrust`).
      'slash_oversize',
      'thrust_oversize',
    ]);
  });

  it('sizes every combat block from its universal frame count', () => {
    for (const block of LPC_COMBAT_BLOCKS) {
      const spec = ANIM_LAYOUT[block.anim];
      expect(block.stride, block.anim).toBe(spec.order.length);
      expect(block.frameRate, block.anim).toBe(spec.frameRate);
      expect(block.repeat, block.anim).toBe(spec.repeat);
      expect(block.columns, block.anim).toEqual([...spec.order]);
    }
  });

  it('packs blocks edge to edge and keeps the base atlas untouched', () => {
    let x = 0;
    for (const block of LPC_COMBAT_BLOCKS) {
      expect(block.x).toBe(x);
      x += block.stride * LPC_COMBAT_FRAME_W;
    }
    // Task 64 (QA) — the atlas is paginated onto ≤4096px lines (block.x stays a frame-unit layout
    // coordinate only); the texture geometry now derives from the frame-line wrap.
    expect(LPC_COMBAT_TEXTURE_WIDTH).toBe(LPC_COMBAT_FRAMES_PER_ROW * LPC_COMBAT_FRAME_W);
    expect(LPC_COMBAT_TEXTURE_WIDTH).toBeLessThanOrEqual(4096);
    expect(LPC_COMBAT_TEXTURE_HEIGHT).toBe(
      Math.ceil(LPC_COMBAT_TOTAL_SLOTS / LPC_COMBAT_FRAMES_PER_ROW) * LPC_COMBAT_FRAME_H,
    );
    // Task 61 — combat frames hold full oversized weapon cells (blade/hilt/swing arc), with the
    // feet on the frame's bottom edge for the bottom-centre sprite anchor.
    expect(LPC_COMBAT_FRAME_W).toBe(192);
    expect(LPC_COMBAT_FRAME_H).toBeGreaterThan(64 + 64); // body + full swing headroom
    // The walk block carries the whole pack cycle, and its first cell is the standing pose.
    expect(LPC_TEXTURE_BLOCKS[0]!.anim).toBe('walk');
    expect(LPC_TEXTURE_BLOCKS[0]!.columns).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(LPC_TEXTURE_BLOCKS[0]!.cycle).not.toContain(LPC_STAND_COLUMN);
  });

  it('resolves a direction-aware combat frame index', () => {
    const slash = LPC_COMBAT_BLOCKS.find((b) => b.anim === 'slash')!;
    expect(lpcCombatFrameIndex('slash', 0)).toBe(slash.base);
    expect(lpcCombatFrameIndex('slash', 2)).toBe(slash.base + 2 * slash.stride);
    // Unknown animations fall back to frame 0 rather than NaN.
    expect(lpcCombatFrameIndex('walk', 3)).toBe(0);
  });
});

/**
 * Task 54 — oversized weapon sheets. The greatswords/war axes/halberds ship their swings as
 * 192px cells (1152×768 / 1536×768) and the katana/scimitar/spear class ships its walk as 128px
 * cells (1664×512), with the 64px body CENTRED inside each frame (upstream `chargen.js` blits
 * every layer at `(frameSize - 64) / 2`). Reading them with the 64px grid maths cropped the
 * middle of the atlas — the severed/missing blade bug.
 */
describe('oversized weapon sheet geometry (Task 54)', () => {
  it('reads standard 64px sheets at the exact frame-count grid', () => {
    // 576×256 = a 9-frame walk sheet, 384×256 = a 6-frame slash sheet.
    expect(sheetFrameLayout(576, 256, ANIM_LAYOUT.walk)).toMatchObject({
      cell: 64,
      cols: 9,
      rows: 4,
      inset: 0,
    });
    expect(sheetFrameLayout(384, 256, ANIM_LAYOUT.slash)).toMatchObject({ cell: 64, cols: 6, inset: 0 });
    expect(sheetFrameLayout(384, 64, ANIM_LAYOUT.hurt)).toMatchObject({
      cell: 64,
      cols: 6,
      rows: 1,
      inset: 0,
    });
  });

  it('measures 128px walk_128 sheets and centres the 64px body region', () => {
    // Katana/scimitar/longsword_alt walk sheet: 13 columns of 128 (1664×512).
    const layout = sheetFrameLayout(1664, 512, ANIM_LAYOUT.walk_128);
    expect(layout).toMatchObject({ cell: 128, cols: 13, rows: 4, inset: 32 });
    // Base dragon spear sheet ships 8 columns of 128 (1024×512); the frame clamps to it.
    expect(sheetFrameLayout(1024, 512, ANIM_LAYOUT.walk_128)).toMatchObject({
      cell: 128,
      cols: 8,
      inset: 32,
    });
    // The exact-64 branch would misread 1664 as 26 columns — it must never.
    expect(sheetFrameLayout(1664, 512, ANIM_LAYOUT.walk).cell).toBe(128);
  });

  it('graft offset = -(frameSize-64)/2 per sheet, frameCount from ANIM_LAYOUT (Task 72)', () => {
    // slash_oversize: 6col x 192 → offset -64 both axes.
    expect(sheetFrameLayout(1152, 768, ANIM_LAYOUT.slash_oversize)).toMatchObject({
      cell: 192,
      cols: 6,
      rows: 4,
      inset: 64,
    });
    // thrust_oversize: 8col x 192 → offset -64.
    expect(sheetFrameLayout(1536, 768, ANIM_LAYOUT.thrust_oversize)).toMatchObject({
      cell: 192,
      cols: 8,
      inset: 64,
    });
    // slash_128 / rod tools: 13col x 128 (1664x512) → offset -32.
    expect(sheetFrameLayout(1664, 512, ANIM_LAYOUT.slash_128)).toMatchObject({
      cell: 128,
      cols: 13,
      inset: 32,
    });
    // 64px body walk: 1:1 blit at (0,0) — offset 0.
    expect(sheetFrameLayout(576, 256, ANIM_LAYOUT.walk)).toMatchObject({
      cell: 64,
      cols: 9,
      inset: 0,
    });
  });

  it('prefers the oversized swing variant the item actually declares', () => {
    // Longsword: no 64px `slash`, only the oversized pair → attacks ride `slash_oversize`.
    const longsword = {
      animations: ['walk', 'hurt', 'slash_oversize', 'slash_reverse_oversize', 'thrust_oversize'],
    };
    expect(sheetSpecFor(longsword as never, ANIM_LAYOUT.slash).defName).toBe('slash_oversize');
    // Halberd thrusts through its 192px thrust sheet.
    expect(sheetSpecFor(longsword as never, ANIM_LAYOUT.thrust).defName).toBe('thrust_oversize');
    // The katana declares a walk_128 sheet, so a walk request resolves to the 128px spec; its
    // slash request resolves to the declared `slash_128` variant here (combat playback narrows
    // that further via `compatibleSheetFor`, since the pinned pack ships no slash_128 sheet).
    const katana = { animations: ['walk', 'hurt', 'walk_128', 'slash_128'] };
    expect(sheetSpecFor(katana as never, ANIM_LAYOUT.walk).defName).toBe('walk');
    expect(sheetSpecFor(katana as never, ANIM_LAYOUT.slash).defName).toBe('slash_128');
    // ATTACK_VARIANT_ANIMS stays in sync with the pack facts used by `compatibleSheetFor`.
    expect(ATTACK_VARIANT_ANIMS.slash).toContain('slash_oversize');
    expect(ATTACK_VARIANT_ANIMS.thrust).toContain('thrust_oversize');
  });

  it('keeps the combat atlas blocks aligned with the baked oversized animations', () => {
    for (const anim of ['slash_oversize', 'thrust_oversize'] as const) {
      const block = LPC_COMBAT_BLOCKS.find((b) => b.anim === anim);
      expect(block, anim).toBeDefined();
      expect(block!.stride, anim).toBe(ANIM_LAYOUT[anim].order.length);
    }
    // Task 64 (QA) — width budget: every frame line stays ≤4096px (the WebGL1 baseline), and the
    // wrap honours the renderer's maxTextureSize down to the 1024px safety floor.
    expect(LPC_COMBAT_TEXTURE_WIDTH).toBeLessThanOrEqual(4096);
    expect(lpcCombatFramesPerRow(8192)).toBe(Math.floor(4096 / 192));
    expect(lpcCombatFramesPerRow(16384)).toBe(Math.floor(4096 / 192));
    expect(lpcCombatFramesPerRow(4096)).toBe(Math.floor(4096 / 192));
    expect(lpcCombatFramesPerRow(2048)).toBe(Math.floor(2048 / 192));
    expect(lpcCombatFramesPerRow(null)).toBe(lpcCombatFramesPerRow());
    expect(lpcCombatFramesPerRow(64)).toBe(5); // 1024px floor / 192
    expect(lpcCombatFramesPerRow(0)).toBe(5);
  });
});

/** Task 65 rewrite — held-gear resolver fixtures. */
const heldCatalog = new Map<string, CatalogItem>([
  [
    'weapons/sword/weapon_sword_longsword',
    {
      ...item('weapons/sword/weapon_sword_longsword', 'sword', -1),
      animations: ['walk', 'hurt', 'slash_oversize', 'thrust_oversize'],
    },
  ],
  ['tools/tool_hammer', item('tools/tool_hammer', 'tool', 140)],
  // Real catalog shape for the rod: BOTH planes declare the custom animation (plane-driven).
  [
    'tools/fishing_rod',
    (() => {
      const rod = item('tools/fishing_rod', 'tool', 140);
      rod.paths = { custom_animation: 'tool_rod' };
      rod.paths2 = { custom_animation: 'tool_rod', male: 'tools/fishing_rod/fg' };
      return rod;
    })(),
  ],
  ['weapons/shields/shield_kite', item('weapons/shields/shield_kite', 'shield', 9)],
]);

describe('Task 65 rewrite — resolveHeldGearSet (one main hand)', () => {
  const set = (
    look: { tool?: string | null; weapon?: string | null; shield?: string | null },
    sword?: string | null,
  ) => resolveHeldGearSet(look, sword ?? null, heldCatalog);

  it('a field tool hides the weapon and the off-hand shield', () => {
    expect(
      set({
        tool: 'tools/tool_hammer',
        weapon: 'weapons/sword/weapon_sword_longsword',
        shield: 'weapons/shields/shield_kite',
      }),
    ).toEqual({
      weapon: null,
      shield: null,
      tool: 'tools/tool_hammer',
      planeTool: null,
    });
  });

  it('the rod/whip family is plane-driven; folder tools are not', () => {
    expect(set({ tool: 'tools/fishing_rod' }).planeTool).toBe('tools/fishing_rod');
  });

  it('weapon and shield co-wear; a shield id in weapon is routed off-hand', () => {
    const both = set({
      weapon: 'weapons/sword/weapon_sword_longsword',
      shield: 'weapons/shields/shield_kite',
    });
    expect(both.weapon).toBe('weapons/sword/weapon_sword_longsword');
    expect(both.shield).toBe('weapons/shields/shield_kite');
    expect(set({ weapon: 'weapons/shields/shield_kite' })).toEqual({
      weapon: null,
      shield: 'weapons/shields/shield_kite',
      tool: null,
      planeTool: null,
    });
  });

  it('a bespoke shop sword presents as its mapped pack sheet when the packed slot is empty', () => {
    expect(set({ weapon: null }, 'sword_iron').weapon).toBe('weapons/sword/weapon_sword_longsword');
  });
});

describe('Task 65 rewrite — resolveHeldGearPlan (state -> sheet/col/plane)', () => {
  const longsword = heldCatalog.get('weapons/sword/weapon_sword_longsword') as CatalogItem;
  const hammer = heldCatalog.get('tools/tool_hammer') as CatalogItem;
  const plan = (
    o: Partial<{
      kind: HeldGearKind;
      planeDriven: boolean;
      layer: 'fg' | 'bg';
      state: HeldGearState;
      anim: string;
      column: number;
    }> = {},
  ) =>
    resolveHeldGearPlan({
      item: o.kind === 'tool' ? hammer : longsword,
      kind: o.kind ?? 'weapon',
      planeDriven: o.planeDriven ?? false,
      layer: o.layer ?? 'fg',
      state: o.state ?? 'carry',
      anim: (o.anim ?? 'walk') as never,
      column: o.column ?? 1,
    });

  it('weapon guard draws the slash-family guard sheet at frame 0', () => {
    const p = plan({ state: 'guard', anim: 'combat_idle' });
    expect(p.hidden).toBe(false);
    expect(p.frameCol).toBe(0);
    expect([
      'slash',
      'slash_128',
      'slash_oversize',
      'slash_reverse_oversize',
      'thrust',
      'thrust_128',
      'thrust_oversize',
    ]).toContain(p.spec.defName);
  });

  it('weapon swing resolves the attack sheet at the swinging frame (arms & blade agree)', () => {
    const p = plan({ state: 'swing', anim: 'slash_oversize', column: 3 });
    expect(p.hidden).toBe(false);
    expect(p.frameCol).toBe(3);
    expect(p.spec.defName).toBe('slash_oversize');
  });

  it('folder tools ALWAYS carry on the walk sheet (plain grip, no plane sampling)', () => {
    const carry = plan({ kind: 'tool', state: 'carry', anim: 'walk' });
    const swing = plan({ kind: 'tool', state: 'swing', anim: 'slash_oversize', column: 2 });
    expect(carry.spec.defName).toBe('walk');
    expect(swing.spec.defName).toBe('walk');
    expect(swing.frameCol).toBe(2);
  });

  it('plane-driven tools draw the 128px plane pair in every visible state', () => {
    const p = plan({ kind: 'tool', planeDriven: true, state: 'swing', anim: 'slash_oversize' });
    expect(p.plane).toBe(true);
    expect(p.hidden).toBe(false);
  });

  it('the scabbard (bg) layer draws only in carry, never mid swing/guard', () => {
    expect(plan({ layer: 'bg', state: 'carry' }).hidden).toBe(false);
    expect(plan({ layer: 'bg', state: 'swing', anim: 'slash_oversize' }).hidden).toBe(true);
    expect(plan({ layer: 'bg', state: 'guard', anim: 'combat_idle' }).hidden).toBe(true);
  });
});

describe('Task 68 — legacy slots take the same held-gear mutex', () => {
  const longsword = 'weapons/sword/weapon_sword_longsword';

  it('a legacy appearance.sword re-injected as lpc.weapon dies under a held lpc.tool', () => {
    expect(
      resolveHeldGearSet({ tool: 'tools/tool_hammer', weapon: longsword }, 'sword_iron', heldCatalog),
    ).toEqual({ weapon: null, shield: null, tool: 'tools/tool_hammer', planeTool: null });
  });

  it('a legacy appearance.rod blocks the main hand (sword from EITHER source dies)', () => {
    // sword via the legacy slot (server echo) — the exact real-player path from the report
    expect(resolveHeldGearSet({ weapon: longsword }, 'sword_iron', heldCatalog, true)).toEqual({
      weapon: null,
      shield: null,
      tool: null,
      planeTool: null,
    });
    // sword via the packed slot
    expect(resolveHeldGearSet({ weapon: longsword }, null, heldCatalog, true)).toEqual({
      weapon: null,
      shield: null,
      tool: null,
      planeTool: null,
    });
    // AND the shield parked in weapon dies too
    expect(resolveHeldGearSet({}, null, heldCatalog, true)).toEqual({
      weapon: null,
      shield: null,
      tool: null,
      planeTool: null,
    });
  });

  it('buildLpcEntries renders NO sword entry while the legacy rod is held (all sources)', () => {
    const entriesWithLegacySword = buildLpcEntries(
      appearance({ lpc: { ...look, tool: null, weapon: null }, sword: 'sword_iron', rod: 'rod_bamboo' }),
      byId,
    ).map((e) => e.item.id);
    expect(entriesWithLegacySword.some((i) => i.includes('sword'))).toBe(false);
    expect(entriesWithLegacySword.some((i) => i.includes('weapons/'))).toBe(false);
    // a legacy rod must NOT double-draw a pack rod entry either (its overlay draws the rod)
    expect(entriesWithLegacySword.some((i) => i.startsWith('tools/'))).toBe(false);
  });
});

describe('Task 68 final — legacy bespoke sword must NOT vanish in combat', () => {
  const katana: CatalogItem = {
    ...item('weapons/sword/weapon_sword_katana', 'sword', -1),
    paths: { male: 'weapon/sword/katana/walk/' },
    paths2: { male: 'weapon/sword/katana/walk/behind/' },
    animations: ['walk', 'hurt', 'walk_128', 'slash_128'],
  };
  const byIdKat = new Map([...heldCatalog, ['weapons/sword/weapon_sword_katana', katana]]);

  it('legacy appearance.sword (CO KIEM TRAM LONG / sword_ancient) resolves to its mapped pack sheet', () => {
    const set = resolveHeldGearSet({ weapon: null }, 'sword_ancient', byIdKat);
    expect(set.weapon).toBe('weapons/sword/weapon_sword_katana');
  });

  it('Task 72 — polearm (trident) guard/swing ride the shipped thrust_oversize sheet (8col x192)', () => {
    const trident: CatalogItem = {
      ...item('weapons/polearm/weapon_polearm_trident', 'weapon', -1),
      paths: { male: 'weapon/polearm/trident/foreground/walk/' },
      paths2: { male: 'weapon/polearm/trident/foreground/walk/behind/' },
      animations: ['walk_128', 'thrust_oversize'],
    };
    // guard = thrust_oversize frame 0 (pack wielded pose) — NOT the low walk_128 carry.
    const guard = resolveHeldGearPlan({
      item: trident,
      kind: 'weapon',
      state: 'guard',
      anim: 'combat_idle',
      column: 0,
      layer: 'fg',
    });
    expect(guard.hidden).toBe(false);
    expect(guard.spec.defName).toBe('thrust_oversize');
    expect(guard.frameCol).toBe(0);
    // swing maps the generic slash request onto the shipped thrust sheet with 192px geometry.
    const swing = resolveHeldGearPlan({
      item: trident,
      kind: 'weapon',
      state: 'swing',
      anim: 'slash_128',
      column: 3,
      layer: 'fg',
    });
    expect(swing.hidden).toBe(false);
    expect(swing.spec.defName).toBe('thrust_oversize');
    expect(swing.spec.frameSize).toBe(192);
    expect(swing.spec.frameCount).toBe(8);
    // carry still rides the pack walk_128 sheet (13col x128, inset -32) — vac vai pose.
    const carry = resolveHeldGearPlan({
      item: trident,
      kind: 'weapon',
      state: 'carry',
      anim: 'walk',
      column: 1,
      layer: 'fg',
    });
    expect(carry.hidden).toBe(false);
    expect(carry.spec.defName).toBe('walk_128');
  });

  it('Task 72 — bg-only held gear keeps drawing in combat; bg with a fg twin hides outside carry', () => {
    const bgOnly: CatalogItem = {
      ...item('weapons/polearm/weapon_polearm_bgonly', 'weapon', -1),
      paths: {},
      paths2: { male: 'weapon/polearm/trident/background/walk/' },
      animations: ['walk_128', 'thrust_oversize'],
    };
    const bgEntries = buildLpcEntries(
      appearance({ lpc: { ...look, weapon: 'weapons/polearm/weapon_polearm_bgonly' } }),
      new Map([...heldCatalog, [bgOnly.id, bgOnly]]),
    );
    const entry = bgEntries.find((e) => e.held?.layer === 'bg');
    expect(entry).toBeTruthy();
    expect(entry!.held!.hasFg).toBe(false);
    // bg-only: visible in guard/swing too (hands never empty).
    for (const [state, anim] of [
      ['guard', 'combat_idle'],
      ['swing', 'slash_128'],
    ] as const) {
      const plan = resolveHeldGearPlan({
        item: entry!.item,
        kind: 'weapon',
        layer: 'bg',
        hasFg: false,
        state,
        anim,
        column: 1,
      });
      expect(plan.hidden).toBe(false);
    }
    // bg with a fg twin: hidden outside carry (scabbard rule preserved).
    const withTwin = resolveHeldGearPlan({
      item: entry!.item,
      kind: 'weapon',
      layer: 'bg',
      hasFg: true,
      state: 'swing',
      anim: 'slash_128',
      column: 1,
    });
    expect(withTwin.hidden).toBe(true);
  });

  it('Task 76 — graft inset table: 64→0, 128→-32 (katana walk 13col), 192→-64', () => {
    const walk128 = sheetFrameLayout(1664, 512, ANIM_LAYOUT.walk_128);
    expect(walk128).toMatchObject({ cell: 128, cols: 13, inset: 32 });
    // frameSelect on a 13-col sheet: walk columns are 0..8 (cols-1 clamp keeps them in range).
    expect(Math.min(8, walk128.cols - 1)).toBe(8);
    // longsword walk stays a true 64px sheet → 1:1 at (0,0).
    expect(sheetFrameLayout(576, 256, ANIM_LAYOUT.walk)).toMatchObject({ cell: 64, inset: 0 });
    // slash_oversize 192 → inset 64; slash_128 13x128 → inset 32 (combat grafts).
    expect(sheetFrameLayout(1152, 768, ANIM_LAYOUT.slash_oversize)).toMatchObject({
      cell: 192,
      inset: 64,
    });
    expect(sheetFrameLayout(1664, 512, ANIM_LAYOUT.slash_128)).toMatchObject({ cell: 128, inset: 32 });
  });

  it('Task 76 — stale lpc.weapon echo falls back to the mapped legacy sword (never empty hands)', () => {
    // legacy only → mapped katana
    expect(resolveHeldGearSet({ weapon: null }, 'sword_ancient', byIdKat).weapon).not.toBeNull();
    // stale echo + legacy → the mapped legacy sword wins (stale dropped fail-visibly)
    const stale = resolveHeldGearSet({ weapon: 'weapons/sword/weapon_sword_GONE' }, 'sword_ancient', byIdKat);
    expect(stale.weapon).toBe('weapons/sword/weapon_sword_katana');
    // valid lpc.weapon still wins (live preview)
    expect(resolveHeldGearSet({ weapon: 'weapons/sword/weapon_sword_katana' }, null, byIdKat).weapon).toBe(
      'weapons/sword/weapon_sword_katana',
    );
    // staleness does not flip the combat plans: guard + swing still visible with the mapped sheet
    const kat = byIdKat.get('weapons/sword/weapon_sword_katana') as CatalogItem;
    for (const [state, anim] of [
      ['guard', 'combat_idle'],
      ['swing', 'slash_128'],
    ] as const) {
      const plan = resolveHeldGearPlan({ item: kat, kind: 'weapon', state, anim, column: 1, layer: 'fg' });
      expect(plan.hidden).toBe(false);
    }
  });

  it('guard + swing plans are visible (never hidden) for the legacy mapped sword', () => {
    const katana = byIdKat.get('weapons/sword/weapon_sword_katana') as CatalogItem;
    const guard = resolveHeldGearPlan({
      item: katana,
      kind: 'weapon',
      state: 'guard',
      anim: 'combat_idle',
      column: 0,
      layer: 'fg',
    });
    expect(guard.hidden).toBe(false);
    expect(guard.spec.defName).toBe('slash_128');
    const swing = resolveHeldGearPlan({
      item: katana,
      kind: 'weapon',
      state: 'swing',
      anim: 'slash_128',
      column: 2,
      layer: 'fg',
    });
    expect(swing.hidden).toBe(false);
  });
});

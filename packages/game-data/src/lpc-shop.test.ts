import { describe, expect, it } from 'vitest';
import {
  COMBINABLE_LPC_WING_COMPONENTS,
  DEFAULT_LPC,
  DEFAULT_LPC_HEADS,
  LPC_DEFAULT_HEAD_IDS,
  defaultLpcHead,
  gateOwnedLpc,
  sanitizeLpc,
  sanitizeLpcOwned,
} from './appearance.js';
import { isBasicLpc, LPC_BASIC, LPC_SHOP_BY_ID, LPC_SHOP_ITEMS, LPC_SHOP_TABS } from './lpc-shop.js';

describe('LPC shop catalogue', () => {
  it('ships all 622 eligible catalogue items exactly once', () => {
    expect(LPC_SHOP_ITEMS).toHaveLength(622);
    expect(new Set(LPC_SHOP_ITEMS.map((i) => i.id)).size).toBe(622);
  });

  it('prices every item and only uses real slots and rarities', () => {
    const slots = new Set([
      'head',
      'hair',
      'top',
      'pants',
      'shoes',
      'hat',
      'face',
      'headwear',
      'back',
      'bodyPart',
      'belt',
      'faceDetail',
      'beard',
      'weapon',
      'shield',
      'tool',
    ]);
    const rarities = new Set(['common', 'rare', 'epic', 'legendary', 'sovereign']);
    for (const item of LPC_SHOP_ITEMS) {
      expect(item.price).toBeGreaterThan(0);
      expect(slots.has(item.slot)).toBe(true);
      expect(rarities.has(item.rarity)).toBe(true);
    }
  });

  it('imports every weapon and tool while still dropping the two special exceptions', () => {
    const basic = new Set(Object.values(LPC_BASIC).flat());
    const eligibleGroups = new Set([
      'arms',
      'body',
      'feet',
      'hair',
      'head',
      'headwear',
      'legs',
      'torso',
      'weapons',
      'tools',
    ]);
    for (const item of LPC_SHOP_ITEMS) {
      expect(basic.has(item.id), item.id).toBe(false);
      expect(item.id, item.id).not.toBe('legs/pants/legs_pregnantpants');
      expect(item.id, item.id).not.toBe('body/body');
      expect(eligibleGroups.has(item.group), item.id).toBe(true);
    }
    // Task 27: the whole 97-weapon + 8-tool pack is imported; only the pregnant-only pants and the
    // always-drawn free base body stay out.
    expect(LPC_SHOP_ITEMS.filter((i) => i.group === 'weapons')).toHaveLength(97);
    expect(LPC_SHOP_ITEMS.filter((i) => i.group === 'tools')).toHaveLength(8);
    expect(LPC_SHOP_BY_ID['legs/pants/legs_pregnantpants']).toBeUndefined();
    expect(LPC_SHOP_BY_ID['body/body']).toBeUndefined();
  });

  it('never sells item fragments or the free base body', () => {
    // A lone strap/fin/flap/knot renders as a broken avatar part, and `body/body` is the base body
    // every look already draws for free — selling either is a duplicate, not a cosmetic.
    const fragments = new Set(['backpack_straps', 'cargo', 'sash_tie']);
    for (const item of LPC_SHOP_ITEMS) {
      expect(fragments.has(item.group), item.id).toBe(false);
      expect(item.id, item.id).not.toBe('body/body');
      expect(
        /backpack_contents_|backpack_jetpack_fins|backpack_straps|belt_obi_knot_|torso_jacket_frock_/.test(
          item.id,
        ),
        item.id,
      ).toBe(false);
    }
    // The frock-coat partial sprites are excluded outright: a lone collar/lapel/pocket overlay
    // renders as a broken torso, never a standalone top.
    for (const id of [
      'torso/jacket/accessory/torso_jacket_frock_buttons',
      'torso/jacket/accessory/torso_jacket_frock_collar',
      'torso/jacket/accessory/torso_jacket_frock_lace',
      'torso/jacket/accessory/torso_jacket_frock_lapel',
      'torso/jacket/accessory/torso_jacket_pockets',
    ])
      expect(LPC_SHOP_BY_ID[id], id).toBeUndefined();
    // The complete frock coat stays a real top.
    expect(LPC_SHOP_BY_ID['torso/jacket/torso_jacket_frock']).toBeDefined();
  });

  it('moves backpacks, capes and belts off the shirt layer onto their own layers', () => {
    const byId = (id: string) => LPC_SHOP_BY_ID[id]!;
    // Was `top`: a backpack/cape/belt in the top layer replaced the shirt entirely.
    for (const id of [
      'torso/backpack/backpack',
      'torso/backpack/backpack_basket',
      'torso/backpack/backpack_jetpack',
      'torso/backpack/backpack_squarepack',
      'torso/backpack/quiver',
      'torso/cape/cape_solid',
      'torso/cape/cape_tattered',
      'torso/cape/cape_trim',
    ])
      expect(byId(id).slot, id).toBe('back');
    for (const id of ['torso/waist/belt_leather', 'torso/waist/buckles', 'torso/waist/obi/belt_obi'])
      expect(byId(id).slot, id).toBe('belt');
    // Wings stay on the back layer; tails and body shapes are the new `bodyPart` layer.
    expect(byId('body/wings/pixie/wings_pixie').slot).toBe('back');
    expect(byId('body/tails/tail_cat').slot).toBe('bodyPart');
    expect(byId('body/special/body_skeleton').slot).toBe('bodyPart');
    expect(byId('body/wounds/wound_ribs').slot).toBe('bodyPart');
  });

  it('sells face features and facial hair on their own layers, not as accessories or hair', () => {
    for (const id of ['head/faces/face_blush', 'head/nose/head_nose_button', 'head/eyebrows/eyebrows_thin'])
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('faceDetail');
    for (const id of ['hair/beards/beards_beard', 'hair/mustaches/beards_mustache'])
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('beard');
    // Head/face wounds (brain, eyes, mouth) are drawn on the face, not sold as body parts.
    for (const id of [
      'body/wounds/wound_brain',
      'body/wounds/wound_eye_left',
      'body/wounds/wound_eye_right',
      'body/wounds/wound_mouth',
    ]) {
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('faceDetail');
      expect(LPC_SHOP_BY_ID[id]!.tab, id).toBe('face');
    }
    // Limbs/stomach wounds stay on the body layer.
    for (const id of ['body/wounds/wound_ribs', 'body/wounds/wound_arm'])
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('bodyPart');
    // Helmet crests belong to the hat layer, never to the face-accessory layer.
    expect(LPC_SHOP_BY_ID['headwear/helmets/accessories/hat_accessory_crest']?.slot).toBe('hat');
  });

  it('recognises free items and rejects unknown ids', () => {
    const [freeId] = LPC_BASIC.hair ?? [];
    expect(freeId).toBeTruthy();
    expect(isBasicLpc('hair', freeId)).toBe(true);
    expect(isBasicLpc('hair', null)).toBe(true);
    expect(isBasicLpc('hair', 'hair/does/not/exist')).toBe(false);
  });
});

describe('sanitizeLpcOwned', () => {
  it('keeps only ids the shop knows about', () => {
    const [paid] = LPC_SHOP_ITEMS;
    expect(paid).toBeTruthy();
    expect(sanitizeLpcOwned([paid!.id, 'nope/nope', 42, null])).toEqual([paid!.id]);
  });

  it('tolerates non-array input', () => {
    expect(sanitizeLpcOwned(null)).toEqual([]);
    expect(sanitizeLpcOwned('hack')).toEqual([]);
  });
});

describe('gateOwnedLpc', () => {
  const paid = LPC_SHOP_ITEMS.find((i) => i.slot === 'hat')!;

  it('strips a paid layer the player does not own', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hat: paid.id }, []);
    expect(out.hat).toBeNull();
  });

  it('keeps a paid layer the player owns', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hat: paid.id }, [paid.id]);
    expect(out.hat).toBe(paid.id);
  });

  it('always keeps free layers', () => {
    const freeHair = LPC_BASIC.hair![0]!;
    const out = gateOwnedLpc({ ...DEFAULT_LPC, hair: freeHair }, []);
    expect(out.hair).toBe(freeHair);
  });

  it('falls back to a default head when the equipped head is not owned', () => {
    const out = gateOwnedLpc({ ...DEFAULT_LPC, head: 'head/heads/human/heads_human_elf' }, []);
    expect(LPC_SHOP_BY_ID[out.head ?? ''] ?? null).toBeNull();
    expect(out.head).toBe(DEFAULT_LPC.head);
  });

  it('gates paid LPC back layers unless owned and preserves granted wings', () => {
    const wings = LPC_SHOP_ITEMS.find((item) => item.group === 'body' && item.id.includes('wings_'))!;
    expect(wings).toBeTruthy();
    expect(gateOwnedLpc({ ...DEFAULT_LPC, back: wings.id }, []).back).toBeNull();
    expect(gateOwnedLpc({ ...DEFAULT_LPC, back: wings.id }, [wings.id]).back).toBe(wings.id);
  });

  it('authorises wing fusion from the base sheet without owning the companion overlays', () => {
    const [base, parts] = Object.entries(COMBINABLE_LPC_WING_COMPONENTS)[0]!;
    // Owning only the base is enough: the companion dots/edge/transparent layers come with it.
    const granted = gateOwnedLpc({ ...DEFAULT_LPC, back: base, combineWings: true }, [base]);
    expect(granted.back).toBe(base);
    expect(granted.combineWings).toBe(true);
    // Owning a companion without the base does not authorise fusion.
    expect(gateOwnedLpc({ ...DEFAULT_LPC, back: base, combineWings: true }, [...parts]).combineWings).toBe(
      false,
    );
    expect(gateOwnedLpc({ ...DEFAULT_LPC, back: null, combineWings: true }, [base]).combineWings).toBe(false);
    // Fusing from a companion sheet still works once the base is owned.
    expect(
      gateOwnedLpc({ ...DEFAULT_LPC, back: parts[0]!, combineWings: true }, [base, parts[0]!]).combineWings,
    ).toBe(true);
  });

  it('gates every split-out layer (body part, belt, face detail, beard, weapon, shield, tool) like any other paid layer', () => {
    const sample: [keyof typeof DEFAULT_LPC, string][] = [
      ['bodyPart', 'body/tails/tail_cat'],
      ['belt', 'torso/waist/belt_leather'],
      ['faceDetail', 'head/faces/face_blush'],
      ['beard', 'hair/beards/beards_beard'],
      ['weapon', 'weapons/sword/weapon_sword_longsword'],
      ['shield', 'weapons/shields/engrailed/shield_crusader'],
      ['tool', 'tools/tool_pickaxe'],
    ];
    for (const [layer, id] of sample) {
      expect(LPC_SHOP_BY_ID[id], id).toBeDefined();
      expect(sanitizeLpc({ ...DEFAULT_LPC, [layer]: id })?.[layer], id).toBe(id);
      expect(gateOwnedLpc({ ...DEFAULT_LPC, [layer]: id }, [])[layer], id).toBeNull();
      expect(gateOwnedLpc({ ...DEFAULT_LPC, [layer]: id }, [id])[layer], id).toBe(id);
    }
  });

  it('keeps the longest weapon ids equipable despite exceeding the old 80-char id cap', () => {
    // The heater-shield heraldry overlays are up to 89 chars; the id shape must still round-trip
    // through sanitizeLpc or the wardrobe could never wear them.
    const longest =
      'weapons/shields/heater/revised_pattern/shield_heater_revised_pattern_per_chevron_inverted';
    expect(longest.length).toBeGreaterThan(80);
    expect(LPC_SHOP_BY_ID[longest], longest).toBeDefined();
    expect(LPC_SHOP_BY_ID[longest]!.slot, longest).toBe('shield');
    expect(sanitizeLpc({ ...DEFAULT_LPC, shield: longest })?.shield).toBe(longest);
    expect(gateOwnedLpc({ ...DEFAULT_LPC, shield: longest }, [longest]).shield).toBe(longest);
    expect(gateOwnedLpc({ ...DEFAULT_LPC, weapon: longest }, [longest]).weapon).toBe(longest);
    expect(gateOwnedLpc({ ...DEFAULT_LPC, weapon: longest }, []).weapon).toBeNull();
  });

  it('drops unknown or malformed ids on every split-out layer', () => {
    const out = sanitizeLpc({
      ...DEFAULT_LPC,
      bodyPart: 'body/not/real',
      belt: '<script>',
      faceDetail: 42,
      beard: null,
    });
    // Task 73 — the catalog gate drops regex-shaped-but-unknown ids outright (the
    // old behavior round-tripped them and relied on the ownership gate downstream,
    // which let renamed packs pin dead art in a stored profile forever). Malformed
    // and non-string values are still dropped outright.
    expect(out?.bodyPart).toBeNull();
    expect(out?.belt).toBeNull();
    expect(out?.faceDetail).toBeNull();
    expect(out?.beard).toBeNull();
    expect(gateOwnedLpc(out!, [])).toMatchObject({
      bodyPart: null,
      belt: null,
      faceDetail: null,
      beard: null,
    });
  });
});

describe('default LPC face per body (M1/M2)', () => {
  it('exposes a body-aware default head and the two hidden default ids', () => {
    expect(defaultLpcHead('male')).toBe(DEFAULT_LPC_HEADS.male);
    expect(defaultLpcHead('female')).toBe(DEFAULT_LPC_HEADS.female);
    expect(LPC_DEFAULT_HEAD_IDS).toEqual([DEFAULT_LPC_HEADS.male, DEFAULT_LPC_HEADS.female]);
  });

  it('keeps the free basic head list in sync with the two defaults', () => {
    for (const id of LPC_DEFAULT_HEAD_IDS) expect(LPC_BASIC.head).toContain(id);
  });

  it('falls back to the body default when no head is stored', () => {
    expect(sanitizeLpc({ body: 'male' })?.head).toBe(DEFAULT_LPC_HEADS.male);
    expect(sanitizeLpc({ body: 'female' })?.head).toBe(DEFAULT_LPC_HEADS.female);
  });

  it('normalises a cross-body default head to the current body default', () => {
    const out = sanitizeLpc({ body: 'female', head: DEFAULT_LPC_HEADS.male });
    expect(out?.head).toBe(DEFAULT_LPC_HEADS.female);
  });

  it('keeps face-shape and costume heads untouched', () => {
    const shape = 'head/heads/human/heads_human_male_gaunt';
    const costume = 'head/heads/beast/heads_minotaur';
    expect(sanitizeLpc({ body: 'male', head: shape })?.head).toBe(shape);
    expect(sanitizeLpc({ body: 'female', head: costume })?.head).toBe(costume);
  });

  it('gates to the body default when the equipped head is not owned', () => {
    const out = gateOwnedLpc(
      { ...DEFAULT_LPC, body: 'female', head: 'head/heads/human/heads_human_elf' },
      [],
    );
    expect(out.head).toBe(DEFAULT_LPC_HEADS.female);
  });
});

describe('LPC shop standard tabs (BATCH F)', () => {
  // Standard clothing-shop tab each LPC layer slot is sold under. Tops, pants and shoes all
  // collapse into "Trang phục"; face shapes/costume heads and facial accessories share
  // "Phụ kiện mặt"; hair keeps its own "Tóc" tab so it does not swamp the clothing grid.
  const SLOT_TAB: Record<string, string> = {
    head: 'face',
    face: 'face',
    faceDetail: 'face',
    beard: 'face',
    hair: 'hair',
    top: 'top',
    pants: 'top',
    shoes: 'top',
    belt: 'belt',
    hat: 'hat',
    headwear: 'hat',
    back: 'back',
    bodyPart: 'body',
    weapon: 'weapon',
    // The off-hand shield is SOLD under the weapon tab but equips to its own `shield` layer
    // (Task 53), so the slot→tab map keeps it under the same tab as the main hand.
    shield: 'weapon',
    tool: 'tool',
  };

  it('routes all 622 eligible items into a real standard tab', () => {
    expect(LPC_SHOP_ITEMS).toHaveLength(622);
    for (const item of LPC_SHOP_ITEMS) {
      expect(LPC_SHOP_TABS, item.id).toContain(item.tab);
      expect(item.tab, item.id).toBe(SLOT_TAB[item.slot]);
    }
  });

  it('routes skull, animal-ear and helmet attachment cosmetics to the hat tab', () => {
    // Ears/horns/fins are a layer of their own so they co-wear with hats…
    for (const id of [
      'head/appendages/head_horns_curled',
      'head/ears/head_ears_elven',
      'head/furry_ears/top/head_ears_cat',
    ]) {
      expect(LPC_SHOP_BY_ID[id], id).toBeDefined();
      expect(LPC_SHOP_BY_ID[id]!.tab, id).toBe('hat');
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('headwear');
    }
    // …while a helmet crest/horn/plumage decorates the helmet itself (the hat layer), never the
    // face-accessory layer it used to be listed under twice.
    for (const id of [
      'headwear/helmets/accessories/hat_accessory_crest',
      'headwear/helmets/accessories/hat_accessory_horns_upward',
      'headwear/helmets/accessories/hat_accessory_plumage',
    ]) {
      expect(LPC_SHOP_BY_ID[id], id).toBeDefined();
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('hat');
      expect(LPC_SHOP_BY_ID[id]!.tab, id).toBe('hat');
    }
    expect(LPC_SHOP_BY_ID['headwear/accessories/glasses/facial_glasses_round']?.tab).toBe('face');
  });

  it('gives body shapes, tails and wounds their own "Thân" tab', () => {
    expect(LPC_SHOP_TABS).toContain('body');
    expect(LPC_SHOP_TABS).toContain('belt');
    for (const id of [
      'body/special/body_skeleton',
      'body/tails/tail_wolf',
      'body/wounds/wound_ribs',
      'body/wounds/wound_arm',
    ]) {
      expect(LPC_SHOP_BY_ID[id]!.tab, id).toBe('body');
      expect(LPC_SHOP_BY_ID[id]!.slot, id).toBe('bodyPart');
    }
    // Belts own their own tab so belt shopping never nests inside the clothing grid.
    expect(LPC_SHOP_BY_ID['torso/waist/belt_leather']?.tab).toBe('belt');
  });

  it('spreads the catalogue across hats, clothing, hair, face and body tabs', () => {
    const counts = new Map<string, number>();
    for (const item of LPC_SHOP_ITEMS) counts.set(item.tab, (counts.get(item.tab) ?? 0) + 1);
    for (const tab of ['hat', 'top', 'hair', 'face', 'back', 'body', 'belt', 'weapon', 'tool'])
      expect(counts.get(tab), tab).toBeGreaterThan(0);
    expect([...counts.keys()].every((t) => LPC_SHOP_TABS.includes(t as never))).toBe(true);
  });
});

describe('LPC shop pricing tiers (game-numerical-design §2)', () => {
  const BANDS: Record<string, [number, number]> = {
    common: [80, 150],
    rare: [200, 400],
    epic: [600, 1200],
    legendary: [1500, 2500],
    sovereign: [3000, 5000],
  };

  it('prices every item inside its rarity band with no negative prices', () => {
    for (const item of LPC_SHOP_ITEMS) {
      const [lo, hi] = BANDS[item.rarity] ?? [0, 0];
      expect(item.price, item.id).toBeGreaterThanOrEqual(lo);
      expect(item.price, item.id).toBeLessThanOrEqual(hi);
      expect(Number.isSafeInteger(item.price), item.id).toBe(true);
    }
  });

  it('spans multiple rarity tiers instead of one flat price point', () => {
    expect(new Set(LPC_SHOP_ITEMS.map((i) => i.rarity)).size).toBe(5);
    expect(LPC_SHOP_ITEMS.some((i) => i.rarity === 'sovereign')).toBe(true);
    expect(LPC_SHOP_ITEMS.some((i) => i.rarity === 'legendary')).toBe(true);
    expect(LPC_SHOP_ITEMS.some((i) => i.rarity === 'epic')).toBe(true);
    expect(LPC_SHOP_ITEMS.some((i) => i.rarity === 'rare')).toBe(true);
    expect(LPC_SHOP_ITEMS.some((i) => i.rarity === 'common')).toBe(true);
  });

  it('grades each gear family into the tier its role earns (Chí Tôn → Phổ Thông)', () => {
    const rarityOf = (id: string) => LPC_SHOP_BY_ID[id]!.rarity;
    // Chí Tôn: the pack's most ornate endgame showpieces — celestial/imperial headwear, the
    // sovereign robe and the celestial (feathered/lunar) wings.
    for (const id of [
      'headwear/hats/magic/hat_magic_celestial',
      'headwear/hats/formal/hat_formal_tiara',
      'torso/shirts/torso_clothes_robe',
      'body/wings/wings_feathered',
      'body/wings/wings_lunar',
    ])
      expect(rarityOf(id), id).toBe('sovereign');
    // Huyền Thoại: the royal crown and the Viking chieftain helms (wing sets are asserted below).
    for (const id of [
      'headwear/hats/formal/hat_formal_crown',
      'headwear/helmets/helmets/hat_helmet_barbarian_viking',
      'headwear/helmets/helmets/hat_helmet_spangenhelm_viking',
    ])
      expect(rarityOf(id), id).toBe('legendary');
    // Sử Thi: ornate wizard hats, mystical masks, glowing eyes, demon horns, dragon tails,
    // knight-commander plate and every non-celestial wing.
    for (const id of [
      'headwear/hats/magic/hat_magic_wizard',
      'headwear/accessories/facial_mask_plain',
      'head/eyes/eyes_cyclops',
      'head/appendages/head_horns_curled',
      'body/lizard/tail_lizard',
      'body/wings/wings_bat',
      'arms/arms_armour',
    ])
      expect(rarityOf(id), id).toBe('epic');
    // Hiếm: pirate/fancy hats, iron helmets, stylish jackets, cloaks, quivers, boots and jewelry.
    for (const id of [
      'headwear/hats/tricorne/hat_tricorne_captain',
      'headwear/helmets/helmets/hat_helmet_armet',
      'torso/jacket/torso_jacket_frock',
      'torso/cape/cape_solid',
      'torso/backpack/quiver',
      'feet/boots/feet_boots_revised',
      'headwear/accessories/earrings/facial_earrings_moon',
    ])
      expect(rarityOf(id), id).toBe('rare');
    // Phổ Thông: plain shirts, simple pants and socks.
    for (const id of [
      'torso/shirts/shortsleeve/torso_clothes_tshirt_scoop',
      'legs/pants/legs_cuffed',
      'feet/socks/feet_socks_high',
    ])
      expect(rarityOf(id), id).toBe('common');
  });

  it('keeps the full catalogue purchasable through LPC_SHOP_BY_ID', () => {
    expect(LPC_SHOP_ITEMS.length).toBe(622);
    expect(Object.keys(LPC_SHOP_BY_ID).length).toBe(622);
    for (const item of LPC_SHOP_ITEMS) expect(LPC_SHOP_BY_ID[item.id]).toBe(item);
  });

  it('grades every imported weapon family by its role and keeps shields/tools sensible (Task 27)', () => {
    const rarityOf = (id: string) => LPC_SHOP_BY_ID[id]!.rarity;
    // Sovereign: the three endgame showpieces.
    for (const id of [
      'weapons/magic/weapon_magic_diamond',
      'weapons/polearm/weapon_polearm_dragonspear',
      'weapons/sword/weapon_sword_glowsword',
    ])
      expect(rarityOf(id), id).toBe('sovereign');
    // Legendary: crystal/katana/scythe/trident/war-axe/great-bow and the engraved twin shield.
    for (const id of [
      'weapons/magic/weapon_magic_crystal',
      'weapons/sword/weapon_sword_katana',
      'weapons/polearm/weapon_polearm_scythe',
      'weapons/polearm/weapon_polearm_trident',
      'weapons/blunt/weapon_blunt_waraxe',
      'weapons/ranged/bow/weapon_ranged_bow_great',
      'weapons/shields/engrailed/shield_two_engrailed',
    ])
      expect(rarityOf(id), id).toBe('legendary');
    // Epic: true blades, every staff/wand, the recurve bow, the flail and the heavy shields.
    for (const id of [
      'weapons/sword/weapon_sword_longsword',
      'weapons/magic/weapon_magic_wand',
      'weapons/ranged/bow/weapon_ranged_bow_recurve',
      'weapons/blunt/weapon_blunt_flail',
      'weapons/shields/engrailed/shield_crusader',
    ])
      expect(rarityOf(id), id).toBe('epic');
    // Rare: arming swords/rapiers/sabres, spears/halberds, maces, crossbows and plain shields.
    for (const id of [
      'weapons/sword/weapon_sword_rapier',
      'weapons/polearm/weapon_polearm_spear',
      'weapons/blunt/weapon_blunt_mace',
      'weapons/ranged/weapon_ranged_crossbow',
      'weapons/shields/shield_kite',
    ])
      expect(rarityOf(id), id).toBe('rare');
    // Common: daggers, canes, clubs, slingshots/boomerangs/arrows and every cosmetic shield overlay
    // (patterns/paint/trim are composite fragments, never a whole shield).
    for (const id of [
      'weapons/sword/weapon_sword_dagger',
      'weapons/polearm/weapon_polearm_cane',
      'weapons/blunt/weapon_blunt_club',
      'weapons/ranged/weapon_ranged_slingshot',
      'weapons/shields/heater/pattern/shield_heater_pattern_barry',
      'weapons/shields/heater/shield_heater_trim',
    ])
      expect(rarityOf(id), id).toBe('common');
    // Tools are everyday gear: only the fishing rod and the whip reach Hiếm.
    expect(rarityOf('tools/tool_pickaxe')).toBe('common');
    expect(rarityOf('tools/tool_watering_can')).toBe('common');
    expect(rarityOf('tools/tool_rod')).toBe('rare');
    expect(rarityOf('tools/tool_whip')).toBe('rare');
  });

  it('prices every wing at epic or better and combinable wing sets as legendary', () => {
    const wings = LPC_SHOP_ITEMS.filter((i) => i.slot === 'back' && i.id.includes('wings'));
    expect(wings.length).toBeGreaterThan(0);
    for (const wing of wings) expect(['epic', 'legendary', 'sovereign'], wing.id).toContain(wing.rarity);
    for (const [base, parts] of Object.entries(COMBINABLE_LPC_WING_COMPONENTS)) {
      expect(LPC_SHOP_BY_ID[base]?.rarity, base).toBe('legendary');
      for (const part of parts) expect(LPC_SHOP_BY_ID[part]?.rarity, part).toBe('legendary');
    }
    // The celestial pair is the Sovereign wing ceiling, still above the epic floor.
    for (const id of ['body/wings/wings_feathered', 'body/wings/wings_lunar'])
      expect(LPC_SHOP_BY_ID[id]?.rarity, id).toBe('sovereign');
  });

  it('never prices a helmet attachment in the wing tier', () => {
    // `hat_accessory_wings` decorates a helmet: the wing tier must key off the pack type/id, not
    // the word "wings" in the item name.
    const hatWings = LPC_SHOP_BY_ID['headwear/helmets/accessories/hat_accessory_wings'];
    expect(hatWings).toBeDefined();
    expect(['common', 'rare'], hatWings!.id).toContain(hatWings!.rarity);
  });

  it('never sells the free basic set', () => {
    for (const id of Object.values(LPC_BASIC).flat()) {
      expect(LPC_SHOP_BY_ID[id], id).toBeUndefined();
    }
  });
});

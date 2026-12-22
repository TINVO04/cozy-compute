// Generate the LPC shop catalogue (owner: game-data) from the pinned web catalog.
// Keeps a small curated set free in the editor; everything else becomes a shop item.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('apps/web/public/lpc/catalog.json', root), 'utf8'));

// Every eligible LPC pack item gets a wardrobe/shop slot. Group provides the primary mapping;
// headwear subtypes distinguish wearable hats/helmets, facial items, and other head accessories.
// Weapons and tools are held gear and each get their own layer so the whole pack is represented.
// Every slot name is also a key of `LpcLook`, because the shop marks an item "worn" by comparing
// `look[item.slot]` with the item id — a slot that is not a real layer can never light up.
const SLOT_BY_GROUP = {
  arms: 'top',
  feet: 'shoes',
  hair: 'hair',
  head: 'head',
  legs: 'pants',
  torso: 'top',
  weapons: 'weapon',
  tools: 'tool',
};
/**
 * Shields are OFF-HAND gear (Task 53): the pack's `weapons/shield/` sheets are authored for the
 * left forearm with their own per-direction z-ordering, so a shield is equipped to the dedicated
 * `shield` layer and never lumped onto the same hand as the main-hand `weapon`.
 */
const SHIELD_ID = /\/shields\//;
// `head` cosmetic subtypes that are neither a face shape nor a face detail.
const HEAD_DETAIL_TYPES = new Set([
  'expression',
  'expression_crying',
  'eyes',
  'eyebrows',
  'nose',
  'wrinkles',
]);
const HEADWEAR_FACE_TYPES = new Set([
  'charm',
  'earring_left',
  'earring_right',
  'earrings',
  'facial_eyes',
  'facial_left',
  'facial_left_trim',
  'facial_mask',
  'facial_right',
  'facial_right_trim',
  'neck',
  'necklace',
]);
const HEADWEAR_HEAD_TYPES = new Set(['ears', 'ears_inner', 'fins', 'furry_ears', 'furry_ears_skin', 'horns']);
// Worn on the back, not on the torso: a cape/backpack must not occupy the shirt layer (one LPC
// item per layer), so they share the dedicated back layer with wings.
const TORSO_BACK_TYPES = new Set(['backpack', 'cape', 'cape_trim', 'quiver']);
// Waist pieces: a belt/sash is its own layer so belting up never strips the shirt off.
const TORSO_BELT_TYPES = new Set(['belt', 'buckles', 'sash']);
const BEARD_TYPES = new Set(['beard', 'mustache']);
const BODY_WING_TYPES = new Set(['wings', 'wings_dots', 'wings_edge']);
// Head/face wounds (brain, eyes, mouth) are drawn on the face, not on the torso: they belong to
// the `faceDetail` layer so they co-wear with a body shape instead of replacing it.
const HEAD_WOUND_TYPES = new Set(['wound_brain', 'wound_eye_left', 'wound_eye_right', 'wound_mouth']);
const TABS = ['hat', 'top', 'hair', 'face', 'back', 'body', 'belt', 'weapon', 'tool'];
const slotFor = (item) => {
  if (item.group === 'weapons') return SHIELD_ID.test(item.id) ? 'shield' : 'weapon';
  if (item.group === 'body') {
    if (HEAD_WOUND_TYPES.has(item.type)) return 'faceDetail';
    return BODY_WING_TYPES.has(item.type) ? 'back' : 'bodyPart';
  }
  if (item.group === 'torso') {
    if (TORSO_BACK_TYPES.has(item.type)) return 'back';
    if (TORSO_BELT_TYPES.has(item.type)) return 'belt';
    return 'top';
  }
  if (item.group === 'head') {
    if (HEADWEAR_HEAD_TYPES.has(item.type)) return 'headwear';
    return HEAD_DETAIL_TYPES.has(item.type) ? 'faceDetail' : 'head';
  }
  if (BEARD_TYPES.has(item.type)) return 'beard';
  if (item.group === 'headwear') {
    if (item.type === 'accessory') return 'hat';
    if (HEADWEAR_FACE_TYPES.has(item.type)) return 'face';
    if (
      item.type.startsWith('hat') ||
      item.type === 'headcover' ||
      item.type === 'bandana' ||
      item.type === 'visor'
    )
      return 'hat';
    return 'headwear';
  }
  return SLOT_BY_GROUP[item.group] ?? null;
};
const tabFor = (slot) =>
  slot === 'head' || slot === 'face' || slot === 'faceDetail' || slot === 'beard'
    ? 'face'
    : slot === 'hair'
      ? 'hair'
      : slot === 'hat' || slot === 'headwear'
        ? 'hat'
        : slot === 'back'
          ? 'back'
          : slot === 'belt'
            ? 'belt'
            : slot === 'weapon' || slot === 'shield'
              ? 'weapon'
              : slot === 'tool'
                ? 'tool'
                : slot === 'bodyPart'
                  ? 'body'
                  : 'top';
const VALID_SLOTS = new Set([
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
// Internal fragments the pack draws as part of a parent item: a lone strap/fin/flap/knot on the
// avatar is a broken look, never a cosmetic. `body/body` is the always-drawn free base body, so
// selling it would only ever "equip" something the player already wears.
const FRAGMENT_TYPES = new Set(['backpack_straps', 'cargo', 'sash_tie']);
// The frock-coat sprite is split into partial layers (buttons/collar/lace/lapel/pockets). On their
// own they render as a broken torso overlay, so they are never sold as standalone tops.
FRAGMENT_TYPES.add('jacket_collar');
FRAGMENT_TYPES.add('jacket_pockets');
FRAGMENT_TYPES.add('jacket_trim');
const FRAGMENT_IDS = new Set([
  'body/body',
  'torso/jacket/accessory/torso_jacket_frock_buttons',
  'torso/jacket/accessory/torso_jacket_frock_collar',
  'torso/jacket/accessory/torso_jacket_frock_lace',
  'torso/jacket/accessory/torso_jacket_frock_lapel',
  'torso/jacket/accessory/torso_jacket_pockets',
]);

const BASIC = {
  head: ['head/heads/human/heads_human_male', 'head/heads/human/heads_human_female', 'hero/head/head_anime'],
  hair: [
    'hero/hair/hair_tousled',
    'hero/hair/hair_long',
    'hair/short/hair_plain',
    'hair/short/hair_messy',
    'hair/long/hair_long',
    'hair/braids/hair_bangs_bun',
    'hair/braids/hair_ponytail',
    'hair/spiky/hair_spiked',
    'hair/curly/hair_curly_short',
    'hair/bald/hair_buzzcut',
  ],
  top: [
    'torso/shirts/longsleeve/torso_clothes_longsleeve',
    'torso/shirts/shortsleeve/torso_clothes_tshirt',
    'torso/shirts/shortsleeve/torso_clothes_shortsleeve',
    'torso/shirts/sleeveless/torso_clothes_sleeveless',
    'torso/shirts/torso_clothes_tunic',
  ],
  pants: ['legs/pants/legs_pants', 'legs/shorts/legs_shorts', 'legs/skirts/legs_skirt_straight'],
  shoes: [
    'feet/shoes/feet_shoes_basic',
    'feet/shoes/feet_shoes_revised',
    'feet/boots/feet_boots_basic',
    'feet/socks/feet_socks_ankle',
  ],
  hat: [],
  face: [],
};

const ids = new Set(catalog.items.map((i) => i.id));
const missingBasic = Object.entries(BASIC).flatMap(([slot, list]) =>
  list.filter((id) => !ids.has(id)).map((id) => `${slot}:${id}`),
);
if (missingBasic.length) throw new Error(`BASIC ids not in catalog:\n${missingBasic.join('\n')}`);

const basicSet = new Set(Object.values(BASIC).flat());

// Pricing tiers per .agents/skills/game-numerical-design §2 (TTE pacing + exponential bands):
//   common 80–150 (TTE 10–30 phút) → rare 200–400 (≈1–2h) → epic 600–1.200 (vài giờ) →
//   legendary 1.500–2.500 (10–20h mythic trophy) → sovereign 3.000–5.000 (Chí Tôn endgame sink).
// Rarity must always match the price band, and the tier is chosen from the item's role in the
// pack (slot/type) instead of a loose name regex, so a wizard hat, an iron helmet and a plain
// t-shirt never collapse into the same band.
const TIERS = {
  sovereign: { rarity: 'sovereign', base: 3200, step: 200, variantBonus: 400, min: 3000, max: 5000 },
  legendary: { rarity: 'legendary', base: 1750, step: 150, variantBonus: 200, min: 1500, max: 2500 },
  epic: { rarity: 'epic', base: 650, step: 70, variantBonus: 120, min: 600, max: 1200 },
  rare: { rarity: 'rare', base: 230, step: 25, variantBonus: 40, min: 200, max: 400 },
  common: { rarity: 'common', base: 88, step: 8, variantBonus: 20, min: 80, max: 150 },
};
const COMMON_TIER = TIERS.common;
const COMBINABLE_WING_IDS = new Set([
  'body/wings/monarch/wings_monarch',
  'body/wings/monarch/wings_monarch_dots',
  'body/wings/monarch/wings_monarch_edge',
  'body/wings/dragonfly/wings_dragonfly',
  'body/wings/dragonfly/wings_dragonfly_transparent',
  'body/wings/pixie/wings_pixie',
  'body/wings/pixie/wings_pixie_transparent',
]);
const isWing = (item) =>
  item.group === 'wings' || item.type.startsWith('wings') || /wings_/i.test(`${item.id} ${item.name}`);

// The pack has no literal "obsidian dragon armour", so the Supreme tier is keyed off its most
// ornate endgame showpieces: the celestial/imperial headwear, the sovereign robe and the
// celestial (feathered/lunar) wings. Everything else is graded by its pack role below.
const SOVEREIGN_IDS = new Set([
  'headwear/hats/magic/hat_magic_celestial',
  'headwear/hats/magic/hat_magic_celestial_moon',
  'headwear/hats/magic/hat_magic_celestial_moon_trim',
  'headwear/hats/magic/hat_magic_celestial_trim',
  'headwear/hats/formal/hat_formal_tiara',
  'torso/shirts/torso_clothes_robe',
  'body/wings/wings_feathered',
  'body/wings/wings_lunar',
]);
// Mythical gear that is not a wing: the royal gold crown and the two Viking chieftain helms.
const LEGENDARY_IDS = new Set([
  'headwear/hats/formal/hat_formal_crown',
  'headwear/helmets/helmets/hat_helmet_barbarian_viking',
  'headwear/helmets/helmets/hat_helmet_spangenhelm_viking',
]);
// Back-worn slots: backpacks, baskets, quivers and cloaks are adventuring gear.
const BACK_RARE = /backpack|basket|jetpack|squarepack|quiver|cape/;
// Endgame weapon showpieces: the diamond staff, the dragon spear and the glowing runeblade.
const WEAPON_SOVEREIGN_IDS = new Set([
  'weapons/magic/weapon_magic_diamond',
  'weapons/polearm/weapon_polearm_dragonspear',
  'weapons/sword/weapon_sword_glowsword',
]);
// Mythic weapons that are not sovereign: the crystal staff, katana, scythe, trident, war axe,
// great bow and the engraved twin shield.
const WEAPON_LEGENDARY_IDS = new Set([
  'weapons/magic/weapon_magic_crystal',
  'weapons/polearm/weapon_polearm_trident',
  'weapons/polearm/weapon_polearm_scythe',
  'weapons/sword/weapon_sword_katana',
  'weapons/blunt/weapon_blunt_waraxe',
  'weapons/ranged/bow/weapon_ranged_bow_great',
  'weapons/shields/engrailed/shield_two_engrailed',
]);

/**
 * Rarity for a held weapon (97 pack items). Explicit endgame sets win first; the remaining
 * blades/staves/bows/polearms are graded by their pack sub-folder, and the shield overlays
 * (patterns/paint/trim) are cosmetic fragments and therefore Common.
 */
const weaponRarity = (item) => {
  if (WEAPON_SOVEREIGN_IDS.has(item.id)) return 'sovereign';
  if (WEAPON_LEGENDARY_IDS.has(item.id)) return 'legendary';
  const id = item.id;
  if (item.type === 'shield_pattern' || item.type === 'shield_paint' || item.type === 'shield_trim')
    return 'common';
  if (id.startsWith('weapons/magic/')) return 'epic';
  if (id.includes('/sword/')) {
    if (/dagger/.test(id)) return 'common';
    if (/arming|saber|scimitar|rapier/.test(id)) return 'rare';
    return 'epic';
  }
  if (id.includes('/polearm/')) {
    if (/cane/.test(id)) return 'common';
    if (/spear$|halberd/.test(id)) return 'rare';
    return 'epic';
  }
  if (id.includes('/blunt/')) {
    if (/club/.test(id)) return 'common';
    if (/flail/.test(id)) return 'epic';
    return 'rare';
  }
  if (id.includes('/ranged/')) {
    if (/slingshot|boomerang|bow_arrow/.test(id)) return 'common';
    if (/crossbow|bow_normal/.test(id)) return 'rare';
    return 'epic';
  }
  if (id.includes('/shields/')) return /engrailed|crusader|scutum|spartan|plus/.test(id) ? 'epic' : 'rare';
  return 'rare';
};

/**
 * Rarity band for one eligible catalogue item. Wings have a hard floor of Epic, the combinable
 * wing sets are Legendary, and the celestial/imperial showpieces are Sovereign; every other item
 * is graded from the slot + type the pack gives it.
 */
const rarityFor = (item, slot) => {
  if (COMBINABLE_WING_IDS.has(item.id)) return 'legendary';
  if (isWing(item)) return SOVEREIGN_IDS.has(item.id) ? 'sovereign' : 'epic';
  if (SOVEREIGN_IDS.has(item.id)) return 'sovereign';
  if (LEGENDARY_IDS.has(item.id)) return 'legendary';
  const id = item.id.toLowerCase();
  switch (slot) {
    case 'hat':
      // Ornate wizard/celestial hats are epic (celestial already returned above).
      if (/magic|wizard|mage|witch/.test(id)) return 'epic';
      // Pirate headwear, caps/berets and every iron/steel helmet or visor are rare adventuring gear.
      if (
        /helmet|visor|pirate|bicorne|tricorne|captain|admiral|commodore|lieutenant|bandana|cap_|bowler|tophat|cavalier|bonnie|feather|hood|headband|kerchief|hijab/.test(
          id,
        )
      )
        return 'rare';
      return 'common';
    case 'headwear':
      // Horns/fins/ears are worn appendages: horns are epic, the rest rare cosmetics.
      return item.type === 'horns' ? 'epic' : 'rare';
    case 'top':
      // Knight-commander plate, chainmail, pauldrons and bracers are epic armour.
      if (/chainmail|armour|armor|bauldron|shoulders|bracers/.test(id)) return 'epic';
      // Stylish jackets, cloaks, vests, aprons, dresses and cuffs are rare.
      if (/jacket|coat|cloak|vest|overalls|apron|dress|corset|cuffs|wrists|gloves|ring/.test(id))
        return 'rare';
      return 'common';
    case 'pants':
      if (/armour|armor/.test(id)) return 'epic';
      return /leggings|hose/.test(id) ? 'rare' : 'common';
    case 'shoes':
      if (/armour|armor|plate/.test(id)) return 'epic';
      return /boot|hoof/.test(id) ? 'rare' : 'common';
    case 'back':
      return BACK_RARE.test(id) ? 'rare' : 'common';
    case 'belt':
      return /mage|robe|formal|leather/.test(id) ? 'rare' : 'common';
    case 'head':
      // Costume/creature heads are epic; human faces (and their age/size variants) are common.
      return item.type === 'head' && !id.startsWith('head/heads/human/') ? 'epic' : 'common';
    case 'faceDetail':
      // Glowing/cyclops eyes are epic; wrinkles are a rare detail, the rest are common.
      if (item.type === 'eyes') return 'epic';
      return item.type === 'wrinkles' ? 'rare' : 'common';
    case 'face':
      // Mystical masks are epic; earrings, necklaces, charms and neckwear are rare jewelry.
      if (item.type === 'facial_mask') return 'epic';
      if (['earrings', 'earring_left', 'earring_right', 'necklace', 'charm', 'neck'].includes(item.type))
        return 'rare';
      return 'common';
    case 'bodyPart':
      // Undead/special overlays, prostheses and dragon tails are epic; other tails/wounds rare.
      if (/skeleton|zombie|shadow|prosthes|tail_lizard/.test(id)) return 'epic';
      return /tail|wound|wheelchair/.test(id) ? 'rare' : 'common';
    case 'weapon':
      return weaponRarity(item);
    case 'shield':
      // Off-hand shields keep the same grading family as weapons (Task 53).
      return weaponRarity(item);
    case 'tool':
      // Farming tools are everyday labour gear; the fishing rod and the whip are the finer pair.
      return /tool_rod|tool_whip/.test(item.id) ? 'rare' : 'common';
    case 'beard':
    case 'hair':
    default:
      return 'common';
  }
};

// Standard shop tabs every LPC cosmetic is sold under (mirrors ShopPanel FILTERS.clothing).
// Keeping the tab on the item lets the shop fold the whole extended catalogue into its
// normal tabs instead of a dedicated "LPC mở rộng" tab.
const badTabs = TABS.filter(
  (tab) => !['hat', 'top', 'hair', 'face', 'back', 'body', 'belt', 'weapon', 'tool'].includes(tab),
);
if (badTabs.length) throw new Error(`Unknown shop tabs: ${badTabs.join(', ')}`);
const shop = [];
const tierCursor = {};
for (const item of catalog.items) {
  // Exclusions are intentionally explicit and happen before any slot, price, or tab assignment.
  // Only the two true special exceptions are dropped: the pregnant-only pants and the always-drawn
  // free base body. Every weapon and tool is now imported (Task 27).
  if (item.id === 'legs/pants/legs_pregnantpants') continue;
  if (FRAGMENT_TYPES.has(item.type) || FRAGMENT_IDS.has(item.id)) continue;
  // The import scope is every supported non-weapon pack group (weapons/tools are excluded).
  const slot = slotFor(item);
  if (!slot || !VALID_SLOTS.has(slot)) continue;
  if (basicSet.has(item.id)) continue;
  const tier = TIERS[rarityFor(item, slot)] ?? COMMON_TIER;
  const cursor = tierCursor[tier.rarity] ?? 0;
  tierCursor[tier.rarity] = cursor + 1;
  const price = Math.min(
    tier.max,
    Math.max(
      tier.min,
      tier.base + (cursor % 8) * tier.step + (item.variants.length > 20 ? tier.variantBonus : 0),
    ),
  );
  shop.push({
    id: item.id,
    name: item.name,
    slot,
    tab: tabFor(slot),
    group: item.group,
    price,
    rarity: tier.rarity,
  });
}

const lines = [
  '// AUTO-GENERATED by tools/lpc-shop-data.mjs. Do not edit by hand.',
  '// Free items available in the character editor:',
  `export const LPC_BASIC: Record<string, string[]> = ${JSON.stringify(BASIC, null, 2)};`,
  '',
  "export type LpcShopTab = 'hat' | 'top' | 'hair' | 'face' | 'back' | 'body' | 'belt' | 'weapon' | 'tool';",
  '',
  '/** Standard clothing-shop tabs in display order. */',
  "export const LPC_SHOP_TABS: LpcShopTab[] = ['hat', 'top', 'hair', 'face', 'back', 'body', 'belt', 'weapon', 'tool'];",
  '',
  'export interface LpcShopItem {',
  '  id: string;',
  '  name: string;',
  '  /**',
  '   * Equip layer, always a `LpcLook` key. `bodyPart` (body shapes, tails, wounds, prostheses),',
  '   * `belt` (belts/sashes, so a belt never strips the shirt) and `faceDetail`/`beard` (face',
  '   * features worn *with* a face shape, not instead of it) are split out of the `back`, `top`',
  '   * and `head`/`hair` layers so those items can co-wear. `weapon` (main-hand gear: swords, daggers, staves, bows, polearms, axes/blunt) holds its gear in the right hand while `shield` (the off-hand layer, left forearm) and `tool` (farming/mining implements) keep',
  '   * their gear without a wardrobe slot collision.',
  '   */',
  '  slot: string;',
  '  /** Standard clothing-shop tab this cosmetic is listed under. */',
  '  tab: LpcShopTab;',
  '  group: string;',
  '  price: number;',
  "  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'sovereign';",
  '}',
  '',
  `export const LPC_SHOP_ITEMS: LpcShopItem[] = ${JSON.stringify(shop)};`,
  '',
  'export const LPC_SHOP_BY_ID: Record<string, LpcShopItem> = Object.fromEntries(',
  '  LPC_SHOP_ITEMS.map((i) => [i.id, i]),',
  ');',
  '',
  'export function isBasicLpc(slot: string, id: string | null | undefined): boolean {',
  '  if (!id) return true;',
  '  return (LPC_BASIC[slot] ?? []).includes(id);',
  '}',
  '',
].join('\n');
await writeFile(new URL('packages/game-data/src/lpc-shop.ts', root), lines + '\n');
console.log(`shop items ${shop.length}, basic ${basicSet.size}`);
await writeFile(new URL('apps/web/public/lpc/basic.json', root), JSON.stringify(BASIC, null, 2) + '\n');

// Keep generated artefacts Prettier-clean so `pnpm format:check` stays green.
execFileSync(
  'pnpm',
  ['exec', 'prettier', '--write', 'packages/game-data/src/lpc-shop.ts', 'apps/web/public/lpc/basic.json'],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
);

import type { LpcAnimName } from './anim-layout.js';
import { ATTACK_VARIANT_ANIMS, LPC_COMBAT_ANIMS } from './anim-layout.js';
import { SWORDS, normalizeSwordId } from './items.js';

/**
 * Weapon stance & combo model (Task 28). Pure data derived from the pinned LPC pack: the pack art
 * already encodes each family's carry (a sword rides the hip scabbard, a staff stands upright, a
 * shield straps to the forearm), so this module only names those facts and decides which body
 * animation + swing FX each combo step and weapon special uses. Keeping it free of Phaser lets the
 * world renderer, the FX layer and the tests agree on one source of truth.
 */

/** How the pack art carries a weapon while idle/walking. */
export type WeaponCarry =
  | 'hip' // 1H swords & daggers: scabbard on the hip/back
  | 'shoulder' // greatswords, big axes, maces: slung over the shoulder/back
  | 'upright' // magic staves: planted upright, gem at the top
  | 'forward' // spears/polearms: held vertical or two-handed forward
  | 'hand' // bows: carried in the hand, quiver on the back
  | 'forearm' // shields: strapped to the left forearm
  | 'back'; // tools & bare hands

export type WeaponFamily =
  'sword' | 'dagger' | 'greatsword' | 'axe' | 'mace' | 'staff' | 'spear' | 'bow' | 'shield' | 'tool' | 'none';

/** Swing FX flavour emitted by the combat layer for one hit. */
export type SwingFxKind = 'arc' | 'crescent' | 'impact' | 'burst' | 'spin';

export interface WeaponProfile {
  family: WeaponFamily;
  carry: WeaponCarry;
  /** Body animation for combo hit 1 → 2 → 3. */
  combo: readonly [LpcAnimName, LpcAnimName, LpcAnimName];
  /** FX flavour for combo hit 1 → 2 → 3. */
  comboFx: readonly [SwingFxKind, SwingFxKind, SwingFxKind];
  /** Weapon special skill (K / right-click). */
  skill: LpcAnimName;
  skillFx: SwingFxKind;
  /** Two-handed families get a wider, heavier swing arc. */
  twoHanded: boolean;
}

/**
 * Task 60 — bespoke shop swords present through the pack's own sword sheets. Each of the six
 * `SWORDS` items maps to the LPC catalog sword whose silhouette/aura reads closest (arming blade
 * for the wooden trainer, steel longsword for the iron sword, the second longsword etch for the
 * crystal blade, the katana for the dragon-etched ancient sword, a curved saber for the flame
 * sword, and the pack's glowing sword for the frost sovereign blade). The mapped id drives the
 * authentic walk carry, drawn stance and combat swings — the hand-drawn slung-sword overlay is
 * never used for LPC avatars.
 */
export const BESPOKE_SWORD_LPC: Readonly<Record<string, string>> = {
  sword_training: 'weapons/sword/weapon_sword_arming',
  sword_iron: 'weapons/sword/weapon_sword_longsword',
  sword_crystal: 'weapons/sword/weapon_sword_longsword_alt',
  sword_ancient: 'weapons/sword/weapon_sword_katana',
  sword_flame: 'weapons/sword/weapon_sword_saber',
  sword_frost: 'weapons/sword/weapon_sword_glowsword',
};

/**
 * Pack weapon id presenting a bespoke shop sword (id or sprite string like
 * `'sword:iron:#c3dfed'`), or null when the value is not one of the six shop swords.
 */
export function lpcWeaponForSword(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith('sword_') && !raw.startsWith('sword:')) return null;
  return BESPOKE_SWORD_LPC[normalizeSwordId(raw)] ?? null;
}

/**
 * Task 73 — resolves a legacy `appearance.sword` value to the pack weapon id it should present,
 * accepting every historical shape an old client could have stored: a bare sprite token
 * (`'ancient'`), a tinted sprite string (`'sword:iron:#c3dfed'`), a canonical item id
 * (`'sword_ancient'`) or an already-mapped pack id (`'weapons/sword/weapon_sword_katana'`).
 * Returns null when no current sword matches, so callers can clear the stale field instead of
 * pinning renamed art.
 */
export function lpcWeaponForLegacySword(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  // Tinted sprite strings (`'sword:iron:#c3dfed'`) and exact canonical ids resolve directly;
  // an unknown `sword_*` id must NOT alias onto the trainer (the lenient `lpcWeaponForSword`
  // falls back to it), so it drops to the bare-token branch and clears instead.
  const direct = value.startsWith('sword:') || SWORDS[value] ? lpcWeaponForSword(value) : null;
  if (direct) return direct;
  // An already-mapped pack id stays as-is (it is a real catalog weapon).
  if (value.startsWith('weapons/')) return value;
  // A bare legacy token (`'ancient'`, `'iron'`, `'training'`) canonicalizes first — but only
  // when it is a path-free token that names a known sword, so junk like `'nope/dead/id'` or a
  // renamed pack id cannot alias onto a sword by accident.
  if (!value.includes('/')) {
    const canonical = normalizeSwordId(value);
    const token = canonical.slice('sword_'.length);
    if (SWORDS[canonical] && (value === canonical || value === token || value.includes(token))) {
      return BESPOKE_SWORD_LPC[canonical] ?? null;
    }
  }
  return null;
}

/**
 * Task 63 — resolves the ONE main-hand item id from the three weapon sources. Priority: a held
 * field tool owns the main hand (it must never render or swing a weapon beside it), then the
 * packed LPC weapon, then the bespoke shop sword through its mapped pack sheet. Callers share
 * this so the renderer, the HUD stance button and the combat code all agree on what is held.
 */
export function mainHandItemId(
  lpc: { weapon?: string | null; tool?: string | null } | null | undefined,
  sword?: string | null,
): string | null {
  if (lpc?.tool) return lpc.tool;
  // Task 76 — stale-echo guard (mirror of the avatar resolver): an lpc.weapon that is neither a
  // pack-family id nor the mapped echo of the current legacy sword reads with the legacy sword
  // instead, so combat never strikes bare-fisted while a mapped bespoke sword is equipped.
  const weapon = lpc?.weapon ?? null;
  if (weapon && (weaponFamilyFor(weapon) !== 'none' || weapon === lpcWeaponForSword(sword))) return weapon;
  return lpcWeaponForSword(sword) ?? (weapon && weaponFamilyFor(weapon) !== 'none' ? weapon : null) ?? null;
}

const CANONICAL_ATTACK_SHEETS: readonly LpcAnimName[] = ['slash', 'thrust', 'spellcast', 'shoot'];

/**
 * Task 63 per-item audit core — resolves the sheet a weapon actually plays for `anim`, given the
 * animation names the item ships. The combat atlas bakes every {@link LPC_COMBAT_ANIMS} sheet
 * from the body, so the result is always playable (a missing sheet would freeze the weapon on a
 * walk frame mid-combo); heavy weapons resolve to the oversized variant they ship instead.
 */
export function resolveAttackSheet(
  shipped: readonly string[] | null | undefined,
  anim: LpcAnimName,
): LpcAnimName {
  if (!shipped?.length || shipped.includes(anim)) return anim;
  // Preference: the oversized swing variant the weapon actually declares (Task 54), but only
  // when the combat atlas baked a block for it — the pack also declares `_128` variants it never
  // shipped a sheet for.
  for (const variant of ATTACK_VARIANT_ANIMS[anim] ?? [])
    if (shipped.includes(variant) && LPC_COMBAT_ANIMS.includes(variant)) return variant;
  for (const candidate of CANONICAL_ATTACK_SHEETS) if (shipped.includes(candidate)) return candidate;
  // Some items only ship custom planes. Play their matching body block rather
  // than the profile's default (e.g. spellcast with a thrust-only staff).
  for (const candidate of CANONICAL_ATTACK_SHEETS) {
    for (const variant of ATTACK_VARIANT_ANIMS[candidate] ?? []) {
      if (shipped.includes(variant)) return LPC_COMBAT_ANIMS.includes(variant) ? variant : candidate;
    }
  }
  return anim;
}

const SWORD: WeaponProfile = {
  family: 'sword',
  carry: 'hip',
  // Task 47 — most 1H blades in the pack never shipped a `backslash` sheet, so the old
  // backslash finisher froze the weapon on a walk frame. Every blade ships `slash`.
  combo: ['slash', 'slash', 'slash'],
  comboFx: ['arc', 'crescent', 'impact'],
  skill: 'slash',
  skillFx: 'spin',
  twoHanded: false,
};

const DAGGER: WeaponProfile = {
  ...SWORD,
  family: 'dagger',
  skill: 'thrust',
  skillFx: 'impact',
};

const GREATSWORD: WeaponProfile = {
  ...SWORD,
  family: 'greatsword',
  carry: 'shoulder',
  combo: ['slash', 'slash', 'slash'],
  comboFx: ['arc', 'crescent', 'impact'],
  twoHanded: true,
};

const AXE: WeaponProfile = { ...GREATSWORD, family: 'axe' };
const MACE: WeaponProfile = { ...AXE, family: 'mace' };

const STAFF: WeaponProfile = {
  ...SWORD,
  family: 'staff',
  carry: 'upright',
  // Task 47 — staves ship `spellcast` (and bows shoot), never a melee `slash` sheet.
  combo: ['spellcast', 'spellcast', 'spellcast'],
  comboFx: ['burst', 'burst', 'burst'],
  skill: 'spellcast',
  skillFx: 'burst',
};

const SPEAR: WeaponProfile = {
  ...SWORD,
  family: 'spear',
  carry: 'forward',
  // Task 47 — polearms ship `thrust` only; a slashing chain froze the spear.
  combo: ['thrust', 'thrust', 'thrust'],
  comboFx: ['impact', 'impact', 'impact'],
  skill: 'thrust',
  skillFx: 'impact',
  twoHanded: true,
};

const BOW: WeaponProfile = {
  ...SWORD,
  family: 'bow',
  carry: 'hand',
  // Task 47 — bows ship `shoot` and `walk` only, so the whole chain is a shot volley.
  combo: ['shoot', 'shoot', 'shoot'],
  comboFx: ['impact', 'impact', 'impact'],
  skill: 'shoot',
  skillFx: 'impact',
  twoHanded: true,
};

const SHIELD: WeaponProfile = {
  ...SWORD,
  family: 'shield',
  carry: 'forearm',
  skill: 'thrust',
  skillFx: 'impact',
};

const TOOL: WeaponProfile = {
  ...SWORD,
  family: 'tool',
  carry: 'back',
  skill: 'thrust',
  skillFx: 'impact',
};

// Task 49 — bare-handed fist fighting: a jab → jab → hook chain with impact sparks on every
// punch (the guard `combat_idle` pose on the combat atlas already reads as fists raised).
const NONE: WeaponProfile = {
  family: 'none',
  carry: 'back',
  combo: ['thrust', 'thrust', 'slash'],
  comboFx: ['impact', 'impact', 'spin'],
  skill: 'thrust',
  skillFx: 'impact',
  twoHanded: false,
};

/**
 * Classifies an LPC weapon/tool catalog id into its carry/combat family. Ids use the plural
 * `weapons/` folder while on-disk art uses the singular `weapon/`, so matching stays on the catalog
 * id (see `weaponRarity` in `tools/lpc-shop-data.mjs` for the same convention).
 */
export function weaponFamilyFor(id: string | null | undefined): WeaponFamily {
  if (!id) return 'none';
  if (id.startsWith('tools/')) return 'tool';
  if (id.includes('/shields/')) return 'shield';
  if (id.includes('/ranged/bow/')) return 'bow';
  if (id.includes('/magic/')) return 'staff';
  if (id.includes('/polearm/')) return 'spear';
  if (id.includes('/blunt/')) return id.includes('mace') || id.includes('hammer') ? 'mace' : 'axe';
  if (id.includes('/sword/')) return id.includes('dagger') ? 'dagger' : 'sword';
  return 'none';
}

/** Resolves the full combo/skill profile for a weapon id (never throws; unknown ids read as bare). */
export function weaponProfileFor(id: string | null | undefined): WeaponProfile {
  switch (weaponFamilyFor(id)) {
    case 'sword':
      return SWORD;
    case 'dagger':
      return DAGGER;
    case 'greatsword':
      return GREATSWORD;
    case 'axe':
      return AXE;
    case 'mace':
      return MACE;
    case 'staff':
      return STAFF;
    case 'spear':
      return SPEAR;
    case 'bow':
      return BOW;
    case 'shield':
      return SHIELD;
    case 'tool':
      return TOOL;
    default:
      return NONE;
  }
}

/**
 * True when `id` is an off-hand shield (`weapons/shields/…`). Shields never take the main hand:
 * the pack authors them for the left forearm, so the renderer routes them to the `shield` layer
 * (Task 53) while the right hand keeps `weapon`.
 */
export function isShieldId(id: string | null | undefined): boolean {
  return weaponFamilyFor(id) === 'shield';
}

/** The combat stance a family adopts when drawn: a two-hand guard or a one-hand guard. */
export type StanceGrip = 'one-hand' | 'two-hand';

/**
 * Task 45 — the drawn guard: two-handed families (greatswords, axes, polearms, bows, maces) brace
 * the weapon with both hands, everything else keeps a one-hand guard. This is what `X` toggles into
 * and what the combo FX radius follows.
 */
export function stanceGripFor(profile: WeaponProfile): StanceGrip {
  return profile.twoHanded ? 'two-hand' : 'one-hand';
}

/**
 * Task 45 — a swing is only legal while the drawn stance is active *and* a weapon/tool is equipped.
 * Out of stance the weapon rides its sheathed carry on the body, so a stray click (or a click that
 * lands on the world while walking) must never throw a slash.
 */
export function canStrike(combat: boolean, armed: boolean): boolean {
  return combat && armed;
}

/** The 1..3-hit combo cadence: hit 3 lands only if hit 2 follows inside the combo window. */
export const COMBO_WINDOW_MS = 900;

/**
 * Tracks the running combo across keypresses. `push` returns the index of the hit that should play
 * (0, 1, then 2) and loops back to the finisher-free start once the window lapses, so mashing `J`
 * always advances and pausing always resets.
 */
export class ComboChain {
  private step = 0;
  private lastMs = Number.NEGATIVE_INFINITY;

  constructor(private readonly windowMs: number = COMBO_WINDOW_MS) {}

  /** Index of the next hit for a press at `nowMs`. */
  push(nowMs: number): number {
    const linked = nowMs - this.lastMs <= this.windowMs;
    this.step = linked ? this.step % 3 : 0;
    const hit = this.step;
    this.step = (this.step + 1) % 3;
    this.lastMs = nowMs;
    return hit;
  }

  reset() {
    this.step = 0;
    this.lastMs = Number.NEGATIVE_INFINITY;
  }

  /** True when the next press links to the current chain (used to keep the guard stance up). */
  isLinked(nowMs: number): boolean {
    return nowMs - this.lastMs <= this.windowMs;
  }
}

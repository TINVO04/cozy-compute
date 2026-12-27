import { normalizeSwordId, weaponFamily } from './items.js';
import { soulOfWeapon, SOULS, type SoulAct, type SoulGuard, type SoulWeapon } from './souls.js';

/** How every sword is held (`guard`) and what is done with it. The names are the motion clips. */
export const SWORD_GUARDS = [
  'gtre',
  'giro',
  'gcry',
  'ganc',
  'gfla',
  'gfro',
  'gthu',
  'griu',
  'gdao',
  'gkhi',
  'gtru',
  'gcun',
  'ggam',
  'gboo',
  'gxic',
  'gchu',
  'groi',
  'gdua',
] as const;
export type SwordGuard = (typeof SWORD_GUARDS)[number];

const TRE = ['tre1', 'tre2', 'tre3'] as const;
const IRO = ['iro1', 'iro2', 'iro3', 'iro4'] as const;
const CRY = ['cry1', 'cry2', 'cry3', 'cry4', 'cry5'] as const;
const ANC = ['anc1', 'anc2', 'anc3', 'anc4', 'anc5'] as const;
const FLA = ['fla1', 'fla2', 'fla3', 'fla4', 'fla5', 'fla6', 'fla7'] as const;
const FRO = ['fro1', 'fro2', 'fro3', 'fro4', 'fro5', 'fro6', 'fro7', 'fro8'] as const;
// Not swords: spear, axe, twin sabres, sword and shield, staff, bow.
const THU = ['thu1', 'thu2', 'thu3', 'thu4', 'thu5', 'thu6'] as const;
const RIU = ['riu1', 'riu2', 'riu3', 'riu4', 'riu5'] as const;
const DAO = ['dao1', 'dao2', 'dao3', 'dao4', 'dao5', 'dao6'] as const;
const KHI = ['khi1', 'khi2', 'khi3', 'khi4', 'khi5'] as const;
const TRU = ['tru1', 'tru2', 'tru3', 'tru4', 'tru5'] as const;
const CUN = ['cun1', 'cun2', 'cun3', 'cun4', 'cun5'] as const;
const GAM = ['gam1', 'gam2', 'gam3', 'gam4', 'gam5'] as const;
const BOO = ['boo1', 'boo2', 'boo3', 'boo4'] as const;
const XIC = ['xic1', 'xic2', 'xic3', 'xic4'] as const;
const CHU = ['chu1', 'chu2', 'chu3', 'chu4'] as const;
const ROI = ['roi1', 'roi2', 'roi3', 'roi4'] as const;
const DUA = ['dua1', 'dua2', 'dua3', 'dua4', 'dua5'] as const;
export const SWORD_ACTS = [
  ...TRE,
  ...IRO,
  ...CRY,
  ...ANC,
  ...FLA,
  ...FRO,
  ...THU,
  ...RIU,
  ...DAO,
  ...KHI,
  ...TRU,
  ...CUN,
  ...GAM,
  ...BOO,
  ...XIC,
  ...CHU,
  ...ROI,
  ...DUA,
] as const;
export type SwordAct = (typeof SWORD_ACTS)[number];
/** A blow with a weapon, or one of a soul. */
export type FightAct = SwordAct | SoulAct;

export interface SwordStyle {
  /** What the school of this sword is called. */
  name: string;
  guard: SwordGuard | SoulGuard;
  /** Light blows, one after the other. Rarer swords know more of them. */
  chain: readonly FightAct[];
  heavy: FightAct;
  /** The secret technique only the rarest swords teach. */
  secret?: { act: FightAct; name: string };
  /** What a soul can do once to everybody in the hall. */
  grand?: { act: FightAct; name: string };
}

export const SOUL_STYLES: Record<SoulWeapon, SwordStyle> = {
  soul_seraph: {
    name: SOULS.seraph.name,
    guard: 'gser',
    chain: ['ser1', 'ser2', 'ser3'],
    heavy: 'ser4',
    secret: { act: 'ser5', name: SOULS.seraph.ultimate.name },
    grand: { act: 'ser6', name: SOULS.seraph.grand.name },
  },
  soul_bao: {
    name: SOULS.bao.name,
    guard: 'gbao',
    chain: ['bao1', 'bao2', 'bao3'],
    heavy: 'bao4',
    secret: { act: 'bao5', name: SOULS.bao.ultimate.name },
    grand: { act: 'bao6', name: SOULS.bao.grand.name },
  },
  soul_dream: {
    name: SOULS.dream.name,
    guard: 'gdre',
    chain: ['dre1', 'dre2', 'dre3'],
    heavy: 'dre4',
    secret: { act: 'dre5', name: SOULS.dream.ultimate.name },
    grand: { act: 'dre6', name: SOULS.dream.grand.name },
  },
};

export const SWORD_STYLES: Record<string, SwordStyle> = {
  sword_training: { name: 'Nhập Môn Kiếm', guard: 'gtre', chain: ['tre1', 'tre2'], heavy: 'tre3' },
  sword_iron: { name: 'Phong Vân Kiếm', guard: 'giro', chain: ['iro1', 'iro2', 'iro3'], heavy: 'iro4' },
  sword_crystal: {
    name: 'Bạt Kiếm Thuật',
    guard: 'gcry',
    chain: ['cry1', 'cry2', 'cry3', 'cry4'],
    heavy: 'cry5',
  },
  sword_ancient: {
    name: 'Trảm Long Đao Pháp',
    guard: 'ganc',
    chain: ['anc1', 'anc2', 'anc3', 'anc4'],
    heavy: 'anc5',
  },
  sword_flame: {
    name: 'Xích Hỏa Kiếm Pháp',
    guard: 'gfla',
    chain: ['fla1', 'fla2', 'fla3', 'fla4', 'fla5'],
    heavy: 'fla6',
    secret: { act: 'fla7', name: 'Xích Long Phần Thiên' },
  },
  sword_frost: {
    name: 'Hàn Băng Kiếm Pháp',
    guard: 'gfro',
    chain: ['fro1', 'fro2', 'fro3', 'fro4', 'fro5', 'fro6'],
    heavy: 'fro7',
    secret: { act: 'fro8', name: 'Hàn Sương Vạn Kiếm' },
  },
  spear_iron: { name: 'Hộ Thành Thương', guard: 'gthu', chain: ['thu1', 'thu2', 'thu3'], heavy: 'thu5' },
  spear_dragon: {
    name: 'Lôi Long Thương Pháp',
    guard: 'gthu',
    chain: ['thu1', 'thu2', 'thu3', 'thu4'],
    heavy: 'thu5',
    secret: { act: 'thu6', name: 'Lôi Đình Cửu Thiên' },
  },
  axe_mountain: { name: 'Khai Sơn Phủ', guard: 'griu', chain: ['riu1', 'riu2'], heavy: 'riu4' },
  axe_quake: {
    name: 'Địa Chấn Phủ Pháp',
    guard: 'griu',
    chain: ['riu1', 'riu2', 'riu3'],
    heavy: 'riu4',
    secret: { act: 'riu5', name: 'Khai Thiên Phá Thạch' },
  },
  twin_swallow: { name: 'Yến Vĩ Song Đao', guard: 'gdao', chain: ['dao1', 'dao2', 'dao3'], heavy: 'dao5' },
  twin_moon: {
    name: 'Nguyệt Ảnh Đao Pháp',
    guard: 'gdao',
    chain: ['dao1', 'dao2', 'dao3', 'dao4'],
    heavy: 'dao5',
    secret: { act: 'dao6', name: 'Nguyệt Vũ Liên Hoàn' },
  },
  shield_bronze: { name: 'Đông Sơn Kiếm Thuẫn', guard: 'gkhi', chain: ['khi1', 'khi2'], heavy: 'khi4' },
  shield_turtle: {
    name: 'Kim Quy Kiếm Pháp',
    guard: 'gkhi',
    chain: ['khi1', 'khi2', 'khi3'],
    heavy: 'khi4',
    secret: { act: 'khi5', name: 'Kim Quy Hộ Thể' },
  },
  staff_spirit: { name: 'Linh Mộc Thuật', guard: 'gtru', chain: ['tru1', 'tru2'], heavy: 'tru4' },
  staff_star: {
    name: 'Tinh Tú Pháp Quyết',
    guard: 'gtru',
    chain: ['tru1', 'tru2', 'tru3'],
    heavy: 'tru4',
    secret: { act: 'tru5', name: 'Thiên Thạch Tinh Vũ' },
  },
  bow_hunter: { name: 'Tiễn Thuật Thợ Săn', guard: 'gcun', chain: ['cun1', 'cun2'], heavy: 'cun4' },
  bow_light: {
    name: 'Linh Quang Tiễn Pháp',
    guard: 'gcun',
    chain: ['cun1', 'cun2', 'cun3'],
    heavy: 'cun4',
    secret: { act: 'cun5', name: 'Vạn Tiễn Xuyên Vân' },
  },
  dagger_night: {
    name: 'Dạ Ảnh Đoản Đao',
    guard: 'ggam',
    chain: ['gam1', 'gam2', 'gam3'],
    heavy: 'gam4',
    secret: { act: 'gam5', name: 'Ảo Ảnh Vô Tung' },
  },
  boomerang_wind: { name: 'Hồi Phong Thủ', guard: 'gboo', chain: ['boo1', 'boo2'], heavy: 'boo3' },
  flail_spike: { name: 'Lưu Tinh Chùy', guard: 'gxic', chain: ['xic1', 'xic2'], heavy: 'xic3' },
  mace_iron: { name: 'Phá Sơn Chùy', guard: 'gchu', chain: ['chu1', 'chu2'], heavy: 'chu3' },
  whip_serpent: { name: 'Mãng Xà Tiên Pháp', guard: 'groi', chain: ['roi1', 'roi2'], heavy: 'roi3' },
  boomerang_storm: {
    name: 'Phong Luân Thủ',
    guard: 'gboo',
    chain: ['boo1', 'boo2'],
    heavy: 'boo3',
    secret: { act: 'boo4', name: 'Phong Quyển Tàn Vân' },
  },
  flail_meteor: {
    name: 'Lưu Tinh Chùy Pháp',
    guard: 'gxic',
    chain: ['xic1', 'xic2'],
    heavy: 'xic3',
    secret: { act: 'xic4', name: 'Thiên Ngoại Lưu Tinh' },
  },
  mace_thunder: {
    name: 'Lôi Cổ Chùy Pháp',
    guard: 'gchu',
    chain: ['chu1', 'chu2'],
    heavy: 'chu3',
    secret: { act: 'chu4', name: 'Tam Thông Lôi Cổ' },
  },
  whip_jade: {
    name: 'Thanh Xà Tiên Pháp',
    guard: 'groi',
    chain: ['roi1', 'roi2'],
    heavy: 'roi3',
    secret: { act: 'roi4', name: 'Thanh Xà Quyện Vũ' },
  },
  wand_aurora: {
    name: 'Cực Quang Chú',
    guard: 'gdua',
    chain: ['dua1', 'dua2', 'dua3'],
    heavy: 'dua4',
    secret: { act: 'dua5', name: 'Cực Quang Giáng Thế' },
  },
  wand_dawn: { name: 'Tinh Quang Chú', guard: 'gdua', chain: ['dua1', 'dua2', 'dua3'], heavy: 'dua4' },
};

/** What a weapon at the ready does to somebody's pace: heavy ones slow it. Slung over the back none of them counts. */
export function guardPace(sword: string | null | undefined): number {
  if (!sword) return 1;
  const soul = soulOfWeapon(sword);
  if (soul) return soul.pace;
  const family = weaponFamily(sword);
  if (family === 'axe' || family === 'shield' || normalizeSwordId(sword) === 'sword_ancient') return 0.88;
  if (family === 'mace' || family === 'flail') return 0.94;
  // Next to nothing in the hands.
  return family === 'dagger' ? 1.06 : 1;
}

/** Rest between two uses of a secret technique. */
export const SECRET_COOLDOWN_MS = 12_000;

export function swordStyle(sword: string | null | undefined): SwordStyle | null {
  if (!sword) return null;
  const soul = soulOfWeapon(sword);
  if (soul) return SOUL_STYLES[soul.weapon];
  const id = normalizeSwordId(sword);
  return Object.hasOwn(SWORD_STYLES, id) ? SWORD_STYLES[id]! : SWORD_STYLES.sword_training!;
}

const FIST_ACTS = ['jab', 'cross', 'hook', 'smash'] as const;
/** Whether somebody holding `sword`, or nothing, can strike this blow. */
export function canAct(sword: string | null | undefined, act: string): boolean {
  const style = swordStyle(sword);
  if (!style) return (FIST_ACTS as readonly string[]).includes(act);
  return (
    style.heavy === act ||
    style.secret?.act === act ||
    style.grand?.act === act ||
    (style.chain as readonly string[]).includes(act)
  );
}

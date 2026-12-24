import { normalizeSwordId } from './items.js';

/** How every sword is held (`guard`) and what is done with it. The names are the motion clips. */
export const SWORD_GUARDS = ['gtre', 'giro', 'gcry', 'ganc', 'gfla', 'gfro'] as const;
export type SwordGuard = (typeof SWORD_GUARDS)[number];

const TRE = ['tre1', 'tre2', 'tre3'] as const;
const IRO = ['iro1', 'iro2', 'iro3', 'iro4'] as const;
const CRY = ['cry1', 'cry2', 'cry3', 'cry4', 'cry5'] as const;
const ANC = ['anc1', 'anc2', 'anc3', 'anc4', 'anc5'] as const;
const FLA = ['fla1', 'fla2', 'fla3', 'fla4', 'fla5', 'fla6', 'fla7'] as const;
const FRO = ['fro1', 'fro2', 'fro3', 'fro4', 'fro5', 'fro6', 'fro7', 'fro8'] as const;
export const SWORD_ACTS = [...TRE, ...IRO, ...CRY, ...ANC, ...FLA, ...FRO] as const;
export type SwordAct = (typeof SWORD_ACTS)[number];

export interface SwordStyle {
  /** What the school of this sword is called. */
  name: string;
  guard: SwordGuard;
  /** Light blows, one after the other. Rarer swords know more of them. */
  chain: readonly SwordAct[];
  heavy: SwordAct;
  /** The secret technique only the rarest swords teach. */
  secret?: { act: SwordAct; name: string };
}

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
};

/** Rest between two uses of a secret technique. */
export const SECRET_COOLDOWN_MS = 12_000;

export function swordStyle(sword: string | null | undefined): SwordStyle | null {
  if (!sword) return null;
  const id = normalizeSwordId(sword);
  return Object.hasOwn(SWORD_STYLES, id) ? SWORD_STYLES[id]! : SWORD_STYLES.sword_training!;
}

const FIST_ACTS = ['jab', 'cross', 'hook', 'smash'] as const;
/** Whether somebody holding `sword`, or nothing, can strike this blow. */
export function canAct(sword: string | null | undefined, act: string): boolean {
  const style = swordStyle(sword);
  if (!style) return (FIST_ACTS as readonly string[]).includes(act);
  return style.heavy === act || style.secret?.act === act || (style.chain as readonly string[]).includes(act);
}

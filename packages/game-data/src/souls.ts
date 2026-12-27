/**
 * Souls: whoever has found one can become somebody else for a while. A soul brings its own body, its own way of moving, its
 * own blows, and things no weapon can do; what is in the hands meanwhile hardly counts.
 *
 * To every room a soul is one more weapon (`soul_…`) with a school of its own, so blows, shots and pace go the usual way.
 * What sets it apart is told by the numbers of {@link Soul} and by the marks on its blows in `sword-hits.ts`.
 */
export const SOUL_IDS = ['seraph', 'bao', 'dream'] as const;
export type SoulId = (typeof SOUL_IDS)[number];
export const isSoul = (id: unknown): id is SoulId => SOUL_IDS.includes(id as SoulId);

export const SOUL_GUARDS = ['gser', 'gbao', 'gdre'] as const;
export type SoulGuard = (typeof SOUL_GUARDS)[number];
/** Three light ones, the heavy one, the ultimate, the one for the whole hall; and for some a way to leap. */
export const SOUL_ACTS = [
  ...(['ser1', 'ser2', 'ser3', 'ser4', 'ser5', 'ser6'] as const),
  ...(['bao1', 'bao2', 'bao3', 'bao4', 'bao5', 'bao6', 'bao7'] as const),
  ...(['dre1', 'dre2', 'dre3', 'dre4', 'dre5', 'dre6', 'dre7'] as const),
] as const;
export type SoulAct = (typeof SOUL_ACTS)[number];
export const isSoulAct = (act: unknown): act is SoulAct => SOUL_ACTS.includes(act as SoulAct);

export type SoulWeapon = `soul_${SoulId}`;
interface Told {
  name: string;
  text: string;
}
export interface Soul {
  id: SoulId;
  name: string;
  weapon: SoulWeapon;
  color: number;
  /** How it is played, in a line or two. */
  text: string;
  /** What it does by itself. */
  passives: readonly Told[];
  heavy: string;
  ultimate: Told;
  /** For everybody in the hall, once for every change. */
  grand: Told;
  /** What fills up while it fights, and is spent by the heavy blow. Feathers are counted in the foes instead. */
  gauge: { name: string; most: number };
  /** What a blow is worth to somebody whose own weapon is weaker than that, and how much more every blow does. */
  least: number;
  might: number;
  /** Added to the chance of a critical blow. */
  crit: number;
  /** Share of a blow against them that never arrives. */
  armour: number;
  /** Measured by somebody on foot. */
  pace: number;
  /** Mud, ice and thorns on the ground are nothing to whoever does not touch it. */
  flies?: boolean;
  leap: {
    /** Dots and ms, and what is left of the wait for the next one. */
    far: number;
    ms: number;
    wait: number;
    /** Rock on the way is no matter. */
    over?: boolean;
    /** It is acted, not only slid. */
    act?: SoulAct;
    /** What it does to whoever is on the way, as a share of a blow, and how far it throws them. */
    hurts?: number;
    pushes?: number;
    /** It leaves feathers in them. */
    sticks?: number;
    /** Something stays behind that foes run after, until it bursts. */
    lures?: number;
  };
  /** Whoever falls while they are changed gets up as themselves, with this share of their health. */
  saves?: number;
  /** Health a second, for themselves and friends close by. */
  mends?: number;
  /** Once for every change, below this share of health: a share of it comes back, and a shield. */
  eats?: { below: number; heals: number; shield: number };
  /** How much of what the armour holds off goes into the gauge. */
  soaks?: number;
  /** How often a blow goes right through them, and how long whoever struck it sleeps, in ms. */
  slips?: { chance: number; sleep: number };
  /** Every light blow comes again, so many ms later and with this share of its power. */
  echo?: { after: number; share: number };
}
export const SOULS: Record<SoulId, Soul> = {
  seraph: {
    id: 'seraph',
    name: 'Thiên Sứ Sáu Cánh',
    weapon: 'soul_seraph',
    color: 0x9bd7ee,
    text: 'Đánh xa. Lông vũ cắm lại trên quái, bấm K gọi tất cả bay về, xé qua từng con.',
    passives: [
      { name: 'Đôi Cánh Che Chở', text: 'Gục thì trở lại người với 50% máu.' },
      { name: 'Hào Quang', text: 'Mỗi giây hồi 2 máu cho mình và bạn đứng gần.' },
      { name: 'Vô Trọng', text: 'Không vướng bẫy sàn. Lướt bay qua đá.' },
    ],
    heavy: 'Lục Dực Chấn Phong',
    ultimate: {
      name: 'Thánh Quang Luân Vũ',
      text: 'Xoay sáu cánh quét năm vòng quanh mình, rồi phóng ngọn giáo lớn vào con mạnh nhất. Hồi 40 máu cho đội.',
    },
    grand: {
      name: 'Thiên Môn Khai',
      text: 'Cổng trời mở, lông vũ trút khắp phòng và cắm đầy mọi con quái. Bạn đang gục đứng dậy.',
    },
    gauge: { name: 'lông vũ', most: 6 },
    least: 80,
    might: 1.15,
    crit: 0.1,
    armour: 0.35,
    pace: 1.2,
    flies: true,
    leap: { far: 185, ms: 260, wait: 0.55, over: true, sticks: 1 },
    saves: 0.5,
    mends: 2,
  },
  bao: {
    id: 'bao',
    name: 'Võ Sĩ Bánh Bao',
    weapon: 'soul_bao',
    color: 0xf0c483,
    text: 'Chậm mà lì. Đòn đỡ được hóa thành hơi nóng, bấm K xả hết ra. Càng nóng nổ càng to.',
    passives: [
      { name: 'Vỏ Bánh Dẻo', text: 'Bớt 55% sát thương. Phần bớt được biến thành hơi nóng.' },
      {
        name: 'Cắn Một Miếng',
        text: 'Còn dưới 35% máu thì tự ăn mình: hồi 60% máu, thêm 40 giáp. Mỗi lượt một lần.',
      },
    ],
    heavy: 'Xả Hơi Xửng Hấp',
    ultimate: {
      name: 'Bánh Rơi Trúng Đầu',
      text: 'Nhảy lên rồi nằm sấp đè xuống, nảy ba lần. Quái bị đè choáng 1,5 giây.',
    },
    grand: {
      name: 'Bánh Bao Khổng Lồ',
      text: 'Một chiếc bánh to bằng nửa phòng rơi từ trên trời. Mọi con quái trúng đòn và choáng 3 giây.',
    },
    gauge: { name: 'hơi nóng', most: 100 },
    least: 85,
    might: 1.25,
    crit: 0.05,
    armour: 0.55,
    pace: 0.96,
    leap: { far: 175, ms: 420, wait: 0.7, act: 'bao7', hurts: 1.6, pushes: 70 },
    eats: { below: 0.35, heals: 0.6, shield: 40 },
    soaks: 1.6,
  },
  dream: {
    id: 'dream',
    name: 'Đấu Sĩ Giấc Mơ',
    weapon: 'soul_dream',
    color: 0xf2a6d0,
    text: 'Quyền say ngủ, ra đòn liên tục. Mỗi đòn trúng thêm một bóng mơ, bấm K cho tất cả cùng đấm.',
    passives: [
      { name: 'Bóng Mơ', text: 'Đòn thường nào cũng có một cái bóng đánh lặp lại, mạnh bằng nửa.' },
      { name: 'Nửa Tỉnh Nửa Mơ', text: '30% đòn đánh xuyên qua người, kẻ đánh ngủ gật 1,5 giây.' },
    ],
    heavy: 'Lục Mộng Liên Quyền',
    ultimate: {
      name: 'Bách Quyền Trong Mơ',
      text: 'Xoay tít quét chín đòn quanh mình, rồi một cú móc trời giáng vào con mạnh nhất.',
    },
    grand: {
      name: 'Thế Giới Trong Mơ',
      text: 'Cả phòng ngủ 6 giây. Khi giấc mơ vỡ, mỗi con chịu thêm một nửa số máu đã mất trong mơ.',
    },
    gauge: { name: 'bóng mơ', most: 6 },
    least: 80,
    might: 1.15,
    crit: 0.2,
    armour: 0.2,
    pace: 1.25,
    leap: { far: 190, ms: 110, wait: 0.5, over: true, act: 'dre7', lures: 1.4 },
    slips: { chance: 0.3, sleep: 1500 },
    echo: { after: 340, share: 0.5 },
  },
};

export const SOUL_TIME = {
  /** How long somebody stays changed, and how long until they can change again. */
  lasts: 30_000,
  rests: 40_000,
  /** Nobody strikes them, nor do they strike, while they change. */
  rises: 1100,
  /** Every foe they bring down keeps them there for longer, a great one for much longer, but never beyond `lasts`. */
  foe: 1500,
  great: 5000,
} as const;

/** Feathers that stay in whoever they hit, until they are called back. */
export const PLUMES = {
  /** No more than this in one foe; called back all together they cannot but strike home. */
  most: 6,
  /** What each of them does on its way out, as a share of a blow. */
  each: 0.5,
  /** From how far they hear the call, in dots. */
  reach: 560,
  /** Health each brings back with it, and how much at most. */
  heals: 1,
  healsMost: 12,
} as const;

/** How long the hall sleeps, and what it wakes up to: a blow, and a share of what was done to them meanwhile. */
export const DREAM = { ms: 6000, power: 6, share: 0.5 } as const;

export const isSoulWeapon = (id: string | null | undefined): id is SoulWeapon =>
  SOUL_IDS.some((s) => id === SOULS[s].weapon);
export const soulOfWeapon = (id: string | null | undefined): Soul | null =>
  SOUL_IDS.map((s) => SOULS[s]).find((s) => s.weapon === id) ?? null;

/** Every blow, in seconds and as the pictures show it: how long, when the next may follow, when it strikes. */
export const SOUL_BLOWS: Record<SoulAct, { seconds: number; link: number; hits: readonly number[] }> = {
  ser1: { seconds: 0.62, link: 0.4, hits: [0.22] },
  ser2: { seconds: 0.62, link: 0.4, hits: [0.22] },
  ser3: { seconds: 0.84, link: 0.58, hits: [0.34] },
  ser4: { seconds: 1.2, link: 0.9, hits: [0.56] },
  ser5: { seconds: 3.2, link: 2.95, hits: [1.05, 1.35, 1.65, 1.95, 2.25, 2.65] },
  ser6: { seconds: 3, link: 2.75, hits: [1.3, 1.7, 2.1] },
  bao1: { seconds: 0.74, link: 0.5, hits: [0.3] },
  bao2: { seconds: 0.74, link: 0.5, hits: [0.3] },
  bao3: { seconds: 1, link: 0.74, hits: [0.46] },
  bao4: { seconds: 1.3, link: 0.95, hits: [0.52] },
  bao5: { seconds: 2.7, link: 2.35, hits: [1.15, 1.55, 1.9] },
  bao6: { seconds: 2.9, link: 2.6, hits: [1.9] },
  bao7: { seconds: 0.44, link: 0.42, hits: [0.2] },
  dre1: { seconds: 0.42, link: 0.27, hits: [0.16] },
  dre2: { seconds: 0.42, link: 0.27, hits: [0.16] },
  dre3: { seconds: 0.66, link: 0.44, hits: [0.28] },
  dre4: { seconds: 1.15, link: 0.95, hits: [0.18, 0.28, 0.38, 0.48, 0.58, 0.78] },
  dre5: { seconds: 2.6, link: 2.3, hits: [0.3, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5, 1.95] },
  dre6: { seconds: 1.7, link: 1.45, hits: [1.05] },
  dre7: { seconds: 0.3, link: 0.2, hits: [0.1] },
};

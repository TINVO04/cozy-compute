import {
  isStrangeThing,
  isWearPlace,
  themeOf,
  WEAR_PLACES,
  wearItemId,
  wearById,
  weaponFamily,
  WEAPON_FAMILIES,
  type ItemTheme,
  type PersonLook,
  type Rarity,
  type WearPlace,
} from '@cozy/game-data';
import type { ShopItem } from './api';

/** The drawers of the wardrobe, in the order they are shown. */
export const DRAWERS = {
  ao: 'Áo',
  quan: 'Quần & chân váy',
  vay: 'Váy liền',
  giay: 'Giày',
  ...WEAR_PLACES,
  sword: 'Vũ khí',
  rod: 'Cần câu',
} as const;
export type Drawer = keyof typeof DRAWERS;

export interface ClosetItem {
  id: string;
  name: string;
  drawer: Drawer;
  rarity: Rarity;
  sprite: string;
  slot: string | null;
  /** What it costs, or null when it is there already. */
  price: number | null;
  /** Where it has to be bought, when that is not here. */
  only?: string;
  theme: ItemTheme | null;
  /** What it is found by, without accents. */
  words: string;
  /** The garment's own id, for clothes. */
  garment?: string;
}

/** Everything with a place on the body, whether it is chosen in front of the mirror or already on. */
export interface Draft {
  look: PersonLook;
  /** Item ids of accessories. */
  items: string[];
  sword: string | null;
  rod: string | null;
}

/** Small letters without accents, so `mu` finds `Mũ` and `đ` is a `d`. */
export const plain = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

const drawerOf = (i: ShopItem): Drawer | null => {
  if (i.type === 'sword' || i.type === 'rod') return i.type;
  if (i.type !== 'clothing') return null;
  if (i.sprite.startsWith('wear:')) {
    const slots = wearById.get(i.sprite.slice(5))?.slots;
    return !slots ? null : slots.length > 1 ? 'vay' : slots[0]!;
  }
  return isWearPlace(i.slot) ? i.slot : null;
};
const soldAt = (i: ShopItem): string | undefined =>
  i.type === 'sword'
    ? 'Rèn ở lò rèn Hang Ngọc'
    : !i.enabled
      ? 'Phần thưởng, không bán'
      : isStrangeThing(i)
        ? 'Bán ở Tiệm Huyền Huyễn, Hang Ngọc'
        : undefined;

/** The contents of the wardrobe: what is owned and what could be. Garments that were always free come from `free`. */
export function closetOf(
  shop: readonly ShopItem[],
  free: readonly { id: string; name: string; slots: readonly string[] }[],
): ClosetItem[] {
  const list: ClosetItem[] = free.map((w) => ({
    id: wearItemId(w.id),
    name: w.name,
    drawer: w.slots.length > 1 ? 'vay' : (w.slots[0] as Drawer),
    rarity: 'common',
    sprite: `wear:${w.id}`,
    slot: null,
    price: null,
    theme: null,
    words: '',
    garment: w.id,
  }));
  for (const i of shop) {
    const drawer = drawerOf(i);
    if (!drawer) continue;
    const garment = i.sprite.startsWith('wear:') ? i.sprite.slice(5) : undefined;
    list.push({
      id: i.id,
      name: i.name,
      drawer,
      rarity: i.rarity as Rarity,
      sprite: i.sprite,
      slot: i.slot,
      price: i.owned > 0 ? null : i.price,
      only: i.owned > 0 ? undefined : soldAt(i),
      theme: themeOf(i),
      words: '',
      garment,
    });
  }
  for (const i of list)
    i.words = plain(
      [
        i.name,
        DRAWERS[i.drawer],
        i.drawer === 'sword' ? WEAPON_FAMILIES[weaponFamily(i.id)] : '',
        i.theme ? 'giáng sinh noel' : '',
      ].join(' '),
    );
  const order = Object.keys(DRAWERS);
  return list.sort(
    (a, b) => order.indexOf(a.drawer) - order.indexOf(b.drawer) || (a.price ?? 0) - (b.price ?? 0),
  );
}

export type Having = 'all' | 'mine' | 'on' | 'new';
export interface Search {
  text: string;
  drawer: Drawer | 'all';
  having: Having;
  rarity: Rarity | 'all';
  theme: ItemTheme | 'all';
}
export const ALL: Search = { text: '', drawer: 'all', having: 'mine', rarity: 'all', theme: 'all' };

export const isOn = (i: ClosetItem, d: Draft): boolean =>
  i.garment
    ? d.look.wear.includes(i.garment)
    : i.drawer === 'sword'
      ? d.sword === i.id
      : i.drawer === 'rod'
        ? d.rod === i.id
        : d.items.includes(i.id);

/** Everything but the drawer is weighed, so the drawers can tell how much of it they hold. */
export function matches(items: readonly ClosetItem[], s: Search, d: Draft): ClosetItem[] {
  const words = plain(s.text).split(/\s+/).filter(Boolean);
  return items.filter(
    (i) =>
      words.every((w) => i.words.includes(w)) &&
      (s.rarity === 'all' || i.rarity === s.rarity) &&
      (s.theme === 'all' || i.theme === s.theme) &&
      (s.having === 'all' ||
        (s.having === 'on' ? isOn(i, d) : s.having === 'mine' ? i.price === null : i.price !== null)),
  );
}

export const placeOfItem = (i: ClosetItem): WearPlace | null => (isWearPlace(i.slot) ? i.slot : null);

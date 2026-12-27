import {
  dressed,
  PERSON_WEAR,
  personOf,
  isStrangeThing,
  isWearPlace,
  ITEM_THEMES,
  themeOf,
  WEAR_PLACES,
  wearItemId,
  wearById,
  weaponFamily,
  wornInstead,
  WEAPON_FAMILIES,
  type ItemTheme,
  type PersonLook,
  type Rarity,
} from '@cozy/game-data';
import type { Me, ShopItem } from './api';
import {
  chooseWear,
  CLEAR,
  fashionOf,
  PAIRINGS,
  STUDIO_LOOKS,
  studioPieces,
  VARIANTS,
  tryPairing,
  type FashionFilters,
} from './fashion';

/** The drawers of the wardrobe, in the order they are shown. */
export const DRAWERS = {
  ao: 'Áo',
  quan: 'Quần & chân váy',
  vay: 'Bộ liền & váy',
  giay: 'Giày',
  socks: 'Tất & vớ',
  gloves: 'Găng tay',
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
  fashion?: ReturnType<typeof fashionOf>;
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
    theme: themeOf({ id: wearItemId(w.id) }),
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
  for (const i of list) {
    i.fashion = fashionOf(i.garment ?? i.id, i.drawer, i.theme);
    // Match tags as whole words: 'mu' (hat) must not match every 'mùa đông' item.
    i.fashion.words = ' ' + plain(i.fashion.words) + ' ';
    i.words = plain(
      [
        i.name,
        DRAWERS[i.drawer],
        i.drawer === 'sword' ? WEAPON_FAMILIES[weaponFamily(i.id)] : '',
        i.theme ? [ITEM_THEMES[i.theme], i.theme].join(' ') : '',
      ].join(' '),
    );
  }
  const order = Object.keys(DRAWERS);
  return list.sort(
    (a, b) => order.indexOf(a.drawer) - order.indexOf(b.drawer) || (a.price ?? 0) - (b.price ?? 0),
  );
}

export type Having = 'all' | 'mine' | 'on' | 'new';
export interface Search extends FashionFilters {
  text: string;
  drawer: Drawer | 'all';
  having: Having;
  rarity: Rarity | 'all';
  theme: ItemTheme | 'all';
}
export const ALL: Search = { ...CLEAR, text: '', drawer: 'all', having: 'mine', rarity: 'all', theme: 'all' };

export const isOn = (i: ClosetItem, d: Draft): boolean =>
  i.garment
    ? d.look.wear.includes(i.garment)
    : i.drawer === 'sword'
      ? d.sword === i.id
      : i.drawer === 'rod'
        ? d.rod === i.id
        : d.items.includes(i.id);

export function withAccessory(worn: string[], item: ClosetItem, all: readonly ClosetItem[]) {
  if (worn.includes(item.id)) return worn;
  const stay = worn.filter((id) => {
    const other = all.find((o) => o.id === id);
    return !other || !wornInstead(item, other);
  });
  return [...stay, item.id];
}

/** Resolve against the actual catalogue, not the shop seed: some worlds lack the newer props. */
export function suggestions(d: Draft, all: readonly ClosetItem[]) {
  const top = d.look.wear.find((id) => PAIRINGS[id]);
  if (!top) return [];
  const menu = [['Cơ bản', ...PAIRINGS[top]!], ...(VARIANTS[top] ?? [])] as const;
  const catalogue = new Map(all.map((i) => [i.garment ?? i.id, i]));
  const seen = new Set<string>();
  return menu.flatMap(([label, ...ids]) => {
    const pieces = ids.map((id) => catalogue.get(id)).filter((i): i is ClosetItem => !!i && !isOn(i, d));
    const key = pieces
      .map((i) => i.id)
      .sort()
      .join(',');
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ label, pieces }];
  });
}

/** Show a whole look for a matching top or bottom, without adding shoes or missing shop items. */
export function studioLooks(found: readonly ClosetItem[], all: readonly ClosetItem[]) {
  const matches = new Set(found.map((item) => item.garment));
  const catalogue = new Map(all.map((item) => [item.garment, item]));
  return Object.entries(STUDIO_LOOKS).flatMap(([id, label]) => {
    const ids = studioPieces(id);
    if (!ids.some((part) => matches.has(part))) return [];
    const pieces = ids
      .map((part) => catalogue.get(part))
      .filter((item): item is ClosetItem => !!item && item.price === null);
    return pieces.length === ids.length ? [{ id, label, pieces }] : [];
  });
}

export function previewSet(d: Draft, pieces: readonly ClosetItem[], all: readonly ClosetItem[]): Draft {
  const look = tryPairing(
    d.look,
    pieces.flatMap((i) => i.garment ?? []),
  );
  const items = pieces.reduce(
    (current, i) => (i.garment ? current : withAccessory(current, i, all)),
    d.items,
  );
  return { ...d, look, items };
}

/** Everything but the drawer is weighed, so the drawers can tell how much of it they hold. */
export function matches(items: readonly ClosetItem[], s: Search, d: Draft): ClosetItem[] {
  const words = plain(s.text).split(/\s+/).filter(Boolean);
  return items.filter(
    (i) =>
      words.every((w) => i.words.includes(w) || i.fashion?.words.includes(' ' + w + ' ')) &&
      (s.rarity === 'all' || i.rarity === s.rarity) &&
      (s.theme === 'all' || i.theme === s.theme) &&
      (s.category === 'all' || i.fashion?.groups.includes(s.category)) &&
      (s.style === 'all' || i.fashion?.style.includes(s.style)) &&
      (s.season === 'all' || i.fashion?.seasons.has(s.season)) &&
      (s.gender === 'all' || i.fashion?.cut === s.gender || i.fashion?.cut === 'both') &&
      (s.having === 'all' ||
        (s.having === 'on' ? isOn(i, d) : s.having === 'mine' ? i.price === null : i.price !== null)),
  );
}

export const FREE_WEAR = PERSON_WEAR.filter((w) => !w.sold);

/** Include gear from every shop, not just the shelves currently being browsed. */
export function equippedDraft(me: Pick<Me, 'appearance' | 'id'>, shop: readonly ShopItem[]): Draft {
  const on = shop.filter((i) => i.equipped);
  const at = (slot: string) => on.find((i) => i.slot === slot)?.id ?? null;
  return {
    look: personOf(me.appearance.person, me.id),
    items: on.filter((i) => isWearPlace(i.slot)).map((i) => i.id),
    sword: at('sword'),
    rod: at('rod'),
  };
}

/** What the draft becomes when this is picked: put on, with whatever is in its way taken off, or taken off. */
export function pick(d: Draft, i: ClosetItem, all: readonly ClosetItem[]): Draft {
  if (i.garment)
    return { ...d, look: { ...d.look, wear: dressed(d.look.build, chooseWear(d.look.wear, i.garment)) } };
  const on = isOn(i, d);
  if (i.drawer === 'sword') return { ...d, sword: on ? null : i.id };
  if (i.drawer === 'rod') return { ...d, rod: on ? null : i.id };
  if (on) return { ...d, items: d.items.filter((id) => id !== i.id) };
  return { ...d, items: withAccessory(d.items, i, all) };
}

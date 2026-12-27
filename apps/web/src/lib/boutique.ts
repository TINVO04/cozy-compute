import { isStrangeThing, isShownOnPerson, personKey } from '@cozy/game-data';
import { isOn, type ClosetItem, type Draft, type Drawer } from './closet';

export const COUNTERS = {
  clothing: [
    ['all', 'Tất cả'],
    ['wear', 'Trang phục'],
    ['feet', 'Giày & tất'],
    ['head', 'Mũ & cài tóc'],
    ['face', 'Mắt, mặt & tai'],
    ['neck', 'Cổ & hông'],
    ['hands', 'Tay'],
    ['back', 'Đeo lưng'],
    ['noel', 'Giáng sinh'],
  ],
  mystic: [
    ['all', 'Tất cả'],
    ['back', 'Cánh'],
    ['aura', 'Hào quang'],
    ['odd', 'Đồ lạ'],
  ],
} as const;
export type Boutique = keyof typeof COUNTERS;
export type Counter = (typeof COUNTERS)[Boutique][number][0];
const GROUPS: Record<Exclude<Counter, 'all' | 'noel'>, readonly Drawer[]> = {
  wear: ['ao', 'quan', 'vay', 'giay', 'socks', 'gloves'],
  feet: ['giay', 'socks'],
  head: ['hat', 'hair'],
  face: ['face', 'mark', 'mouth', 'ears'],
  neck: ['neck', 'waist'],
  hands: ['wrist', 'handheld', 'gloves'],
  back: ['back'],
  aura: ['aura'],
  odd: ['hat', 'hair', 'face', 'mark', 'mouth', 'ears', 'neck', 'waist'],
};
export function stockFor(all: readonly ClosetItem[], kind: Boutique) {
  return all.filter(
    (i) =>
      i.drawer !== 'rod' &&
      i.drawer !== 'sword' &&
      isShownOnPerson(i.slot) &&
      isStrangeThing(i) === (kind === 'mystic'),
  );
}
export function atCounter(i: ClosetItem, counter: Counter) {
  return counter === 'all' || (counter === 'noel' ? i.theme === 'noel' : GROUPS[counter].includes(i.drawer));
}
export type View = 'full' | 'face' | 'feet' | 'back';
export function viewFor(i: ClosetItem): View {
  if (atCounter(i, 'face') || atCounter(i, 'head') || i.drawer === 'neck') return 'face';
  if (atCounter(i, 'feet')) return 'feet';
  return i.drawer === 'back' || i.drawer === 'waist' ? 'back' : 'full';
}

/** Only owned pieces can be applied. Purchases are always confirmed separately. */
export function fitting(saved: Draft, draft: Draft, all: readonly ClosetItem[]) {
  const changed =
    personKey(saved.look) !== personKey(draft.look) ||
    saved.items.length !== draft.items.length ||
    saved.items.some((id) => !draft.items.includes(id));
  const missing = all.filter((i) => i.price !== null && isOn(i, draft));
  const total = missing.reduce((n, i) => n + (i.price ?? 0), 0);
  return { changed, missing, total, canApply: changed && !missing.length };
}

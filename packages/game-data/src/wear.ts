// Kept on its own, without imports: the shop's list and the person both need it.

/** Where a garment sits; every garment is cut for both bodies. A dress fills both `ao` and `quan`. */
export type PersonSlot = 'ao' | 'quan' | 'giay';
export interface PersonWear {
  id: string;
  name: string;
  slots: readonly PersonSlot[];
  /** What the shop asks for it. Everything else is everybody's from the start. */
  sold?: { price: number; rarity: 'common' | 'rare' | 'epic'; blurb: string };
}
export const PERSON_WEAR: readonly PersonWear[] = [
  { id: 'ao-len-nu', name: 'Áo len nơ xanh', slots: ['ao'] },
  {
    id: 'ao-trang',
    name: 'Áo trắng',
    slots: ['ao'],
    sold: { price: 260, rarity: 'common', blurb: 'Áo trắng gọn gàng, đi với quần hay chân váy đều hợp.' },
  },
  { id: 'chan-vay', name: 'Chân váy', slots: ['quan'] },
  {
    id: 'vay-hong',
    name: 'Váy hồng',
    slots: ['ao', 'quan'],
    sold: { price: 780, rarity: 'rare', blurb: 'Váy liền màu hồng, mặc một món là đủ cả bộ.' },
  },
  {
    id: 'vay-xanh',
    name: 'Váy xanh',
    slots: ['ao', 'quan'],
    sold: { price: 780, rarity: 'rare', blurb: 'Váy xanh có tạp dề trắng và nơ to sau lưng.' },
  },
  { id: 'giay-nau-nu', name: 'Giày nâu', slots: ['giay'] },
  {
    id: 'giay-hong',
    name: 'Giày hồng',
    slots: ['giay'],
    sold: { price: 240, rarity: 'common', blurb: 'Đôi giày hồng nhẹ chân, hợp với váy.' },
  },
  { id: 'ao-hoodie', name: 'Áo hoodie', slots: ['ao'] },
  {
    id: 'ao-len-nam',
    name: 'Áo len cà vạt',
    slots: ['ao'],
    sold: { price: 420, rarity: 'rare', blurb: 'Áo len không tay, sơ mi và cà vạt kiểu học sinh.' },
  },
  { id: 'quan-nam', name: 'Quần dài', slots: ['quan'] },
  { id: 'giay-nau-nam', name: 'Giày da nâu', slots: ['giay'] },
];

/** The name a garment goes by in the shop and in a player's belongings. */
export const wearItemId = (id: string): string => `wear_${id}`;

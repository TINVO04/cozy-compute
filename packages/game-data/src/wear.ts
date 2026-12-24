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
  {
    id: 'dam-ren-tim',
    name: 'Đầm ren tím',
    slots: ['ao', 'quan'],
    sold: { price: 980, rarity: 'epic', blurb: 'Đầm tím viền ren nhiều tầng, mặc một món là đủ cả bộ.' },
  },
  {
    id: 'giay-trang',
    name: 'Giày trắng cổ cao',
    slots: ['giay'],
    sold: { price: 260, rarity: 'common', blurb: 'Đôi giày trắng ôm cổ chân, mặc với gì cũng hợp.' },
  },
  {
    id: 'giay-tim',
    name: 'Giày tím quai chéo',
    slots: ['giay'],
    sold: { price: 340, rarity: 'rare', blurb: 'Giày bóng đế tím, dây quấn chéo quanh cổ chân.' },
  },
  {
    id: 'bot-nau',
    name: 'Bốt nâu buộc dây',
    slots: ['giay'],
    sold: { price: 360, rarity: 'rare', blurb: 'Bốt da nâu cổ thấp, buộc dây phía trước.' },
  },
  {
    id: 'bot-xanh',
    name: 'Bốt xanh viền sáng',
    slots: ['giay'],
    sold: { price: 480, rarity: 'epic', blurb: 'Bốt xanh đậm có đường viền phát sáng.' },
  },
  // Christmas, painted by `tools/anime3d/repaint.py` on cuts from above.
  {
    id: 'ao-noel',
    name: 'Áo choàng ông già Noel',
    slots: ['ao'],
    sold: { price: 640, rarity: 'rare', blurb: 'Nỉ đỏ viền lông trắng, thắt lưng khóa vàng.' },
  },
  {
    id: 'ao-len-noel',
    name: 'Áo len tuần lộc',
    slots: ['ao'],
    sold: {
      price: 460,
      rarity: 'rare',
      blurb: 'Áo len đan hoa tuyết, tuần lộc và cây thông, nơ xanh trước ngực.',
    },
  },
  {
    id: 'chan-vay-noel',
    name: 'Chân váy viền lông',
    slots: ['quan'],
    sold: { price: 320, rarity: 'common', blurb: 'Chân váy xếp ly đỏ, viền lông trắng ở gấu.' },
  },
  {
    id: 'quan-noel',
    name: 'Quần đỏ Giáng sinh',
    slots: ['quan'],
    sold: { price: 340, rarity: 'common', blurb: 'Quần đỏ gấu lông, đi cùng áo choàng là đủ bộ.' },
  },
  {
    id: 'dam-noel',
    name: 'Đầm bánh gừng',
    slots: ['ao', 'quan'],
    sold: { price: 1100, rarity: 'epic', blurb: 'Đầm đỏ tạp dề trắng, viền thêu như bánh gừng.' },
  },
  {
    id: 'giay-noel',
    name: 'Bốt đỏ dây trắng',
    slots: ['giay'],
    sold: { price: 380, rarity: 'rare', blurb: 'Bốt da đỏ, dây trắng, đế chống trượt tuyết.' },
  },
];

/** The name a garment goes by in the shop and in a player's belongings. */
export const wearItemId = (id: string): string => `wear_${id}`;

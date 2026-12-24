import type { Appearance } from './appearance.js';
import type { ItemDefinitionSeed } from './items.js';

/**
 * Where an accessory goes on. Every place holds one thing, and all of them can be filled at once: earrings, scarf, glasses
 * and a cape are worn together. What would sit on the same spot takes the other's place.
 */
export const WEAR_PLACES = {
  hat: 'Đầu',
  hair: 'Cài tóc',
  face: 'Mắt',
  mark: 'Má & mũi',
  mouth: 'Miệng',
  ears: 'Tai',
  neck: 'Cổ',
  back: 'Lưng',
  waist: 'Hông',
  aura: 'Hào quang',
} as const;
export type WearPlace = keyof typeof WEAR_PLACES;
export const isWearPlace = (slot: string | null | undefined): slot is WearPlace =>
  typeof slot === 'string' && Object.hasOwn(WEAR_PLACES, slot);

/** Things that fill more than the place they are fastened to. */
const ALSO_TAKES: Record<string, readonly WearPlace[]> = {
  // A halo floats where a hat would stand.
  hat_halo_angel: ['hat'],
  // The whole lower half of the face.
  mouth_santa_beard: ['neck'],
  mouth_bandana: ['mark'],
  // They lie round the ears.
  neck_headphones: ['ears'],
};
/** Every place an item fills. */
export const placesOf = (item: { id: string; slot?: string | null }): WearPlace[] =>
  isWearPlace(item.slot) ? [item.slot, ...(ALSO_TAKES[item.id] ?? [])] : [];
/** Whether two things cannot be worn together. */
export const wornInstead = (
  a: { id: string; slot?: string | null },
  b: { id: string; slot?: string | null },
): boolean => a.id !== b.id && placesOf(a).some((place) => placesOf(b).includes(place));

/** Accessories as they are worn: the three old places by name, everything else in `extras`, in the order of the places. */
export function accessoryLook(
  worn: readonly { slot: string | null; sprite: string | null }[],
): Pick<Appearance, 'hat' | 'face' | 'back'> & { extras: string[] } {
  const at = (place: WearPlace) => worn.find((i) => i.slot === place)?.sprite ?? null;
  return {
    hat: at('hat'),
    face: at('face'),
    back: at('back'),
    extras: (Object.keys(WEAR_PLACES) as WearPlace[])
      .filter((place) => place !== 'hat' && place !== 'face' && place !== 'back')
      .flatMap((place) => at(place) ?? []),
  };
}

/** Occasions things belong to, for whoever looks for them in a shop or a wardrobe. */
export const ITEM_THEMES = { noel: 'Giáng sinh' } as const;
export type ItemTheme = keyof typeof ITEM_THEMES;
const NOEL: ReadonlySet<string> = new Set([
  'hat_santa',
  'hat_elf',
  'hat_antlers',
  'hair_holly',
  'mark_red_nose',
  'mouth_santa_beard',
  'ears_baubles',
  'neck_scarf_noel',
  'neck_fairy_lights',
  'back_gift_sack',
  'aura_snow',
]);
export const themeOf = (item: { id: string }): ItemTheme | null =>
  NOEL.has(item.id) || item.id.includes('noel') ? 'noel' : null;

type Row = readonly [
  id: string,
  slot: WearPlace,
  sprite: string,
  rarity: ItemDefinitionSeed['rarity'],
  price: number,
  name: string,
  description: string,
];
const ROWS: readonly Row[] = [
  // head
  [
    'hat_fedora',
    'hat',
    'fedora:#4b3a2f',
    'rare',
    460,
    'Mũ Phớt Phóng Viên',
    'Nghiêng vành một chút là có ngay vẻ đang điều tra vụ mất cá.',
  ],
  [
    'hat_tricorne',
    'hat',
    'tricorne:#23283b',
    'epic',
    1100,
    'Mũ Ba Góc Thuyền Trưởng',
    'Viền vàng, lông chim, và lời thề không bao giờ say sóng.',
  ],
  [
    'hat_bunny_ears',
    'hat',
    'bunny_ears:#f4f1ee',
    'rare',
    620,
    'Bờm Tai Thỏ',
    'Một tai đứng, một tai cụp, đáng yêu có chủ đích.',
  ],
  [
    'hat_sport_band',
    'hat',
    'sport_band:#e0483c',
    'common',
    90,
    'Băng Đô Tập Luyện',
    'Giữ mồ hôi khỏi mắt, giữ khí thế trên trán.',
  ],
  // hair
  [
    'hair_bow',
    'hair',
    'hair_bow:#ec4f7c',
    'common',
    160,
    'Nơ Cài Tóc',
    'Nơ lụa to bằng bàn tay, cài lệch mới đúng điệu.',
  ],
  [
    'hair_frangipani',
    'hair',
    'frangipani:#fff7e6',
    'common',
    140,
    'Hoa Sứ Cài Tóc',
    'Hái ở sân đình sáng nay, vẫn còn thơm.',
  ],
  [
    'hair_clips',
    'hair',
    'hair_clips:#38bdf8',
    'common',
    80,
    'Bộ Kẹp Tóc Màu',
    'Ba chiếc kẹp ba màu, mất một chiếc vẫn còn hai.',
  ],
  // eyes, cheeks, mouth
  [
    'face_heart_glasses',
    'face',
    'heart_glasses:#f43f6e',
    'rare',
    420,
    'Kính Trái Tim',
    'Nhìn đời màu hồng theo đúng nghĩa đen.',
  ],
  [
    'face_monocle',
    'face',
    'monocle:#e2b84a',
    'epic',
    760,
    'Kính Một Mắt Quý Ông',
    'Rơi xuống mỗi khi nghe giá cá thu.',
  ],
  [
    'mark_freckles',
    'mark',
    'freckles:#b5633c',
    'common',
    110,
    'Tàn Nhang Nắng Sớm',
    'Nắng sông Đồng Nai ký tặng lên hai má.',
  ],
  [
    'mark_whiskers',
    'mark',
    'whiskers:#3a2f2a',
    'common',
    130,
    'Ria Mèo Vẽ Tay',
    'Ba nét mỗi bên, vẽ xong muốn kêu meo.',
  ],
  [
    'mouth_lollipop',
    'mouth',
    'lollipop:#f43f5e',
    'common',
    60,
    'Kẹo Mút Vị Dâu',
    'Ngậm vào là hết buồn được mười phút.',
  ],
  [
    'mouth_bandana',
    'mouth',
    'bandana:#b3262e',
    'rare',
    360,
    'Khăn Bịt Mặt Lãng Khách',
    'Che nửa mặt, giấu cả một câu chuyện.',
  ],
  // ears
  ['ears_hoops', 'ears', 'hoops:#f2c14e', 'common', 180, 'Khuyên Tròn Vàng', 'Lắc đầu nhẹ là leng keng.'],
  [
    'ears_jade',
    'ears',
    'jade_drops:#34d399',
    'epic',
    980,
    'Khuyên Giọt Ngọc',
    'Ngọc nhặt từ Hang Ngọc, mài thành giọt sương.',
  ],
  [
    'ears_elf',
    'ears',
    'elf_ears:#f6d3b3',
    'epic',
    1450,
    'Tai Tiên Rừng',
    'Đeo vào nghe được cả tiếng lá thì thầm.',
  ],
  // neck
  [
    'neck_scarf',
    'neck',
    'scarf:#c2553d',
    'common',
    240,
    'Khăn Len Đan Tay',
    'Hai vòng quanh cổ, một đuôi bay sau lưng.',
  ],
  [
    'neck_bow_tie',
    'neck',
    'bow_tie:#b91c3c',
    'common',
    170,
    'Nơ Cổ Lịch Lãm',
    'Thắt sẵn rồi, không cần xem hướng dẫn.',
  ],
  ['neck_bell', 'neck', 'bell:#f2c14e', 'rare', 320, 'Chuông Mèo Leng Keng', 'Đi đâu cả phố đều biết.'],
  [
    'neck_headphones',
    'neck',
    'headphones:#334155',
    'rare',
    640,
    'Tai Nghe Đeo Cổ',
    'Đang nghe lo-fi, đừng gọi.',
  ],
  ['neck_pearls', 'neck', 'pearls:#fdf4e3', 'epic', 1300, 'Chuỗi Ngọc Trai', 'Mỗi viên một chuyến ra khơi.'],
  // back
  [
    'back_pack',
    'back',
    'backpack:#2f7d6b',
    'rare',
    560,
    'Ba Lô Phượt',
    'Cuộn chăn, bình nước và nửa ổ bánh mì.',
  ],
  ['back_basket', 'back', 'basket:#c99a4a', 'common', 260, 'Gùi Tre', 'Đi chợ, đi rẫy, đi câu đều vừa.'],
  [
    'back_cape',
    'back',
    'cape:#3f5d8a',
    'epic',
    1400,
    'Áo Choàng Lữ Khách',
    'Gió nổi lên là thành nhân vật chính.',
  ],
  [
    'back_cape_royal',
    'back',
    'royal_cape:#9f1239',
    'legendary',
    5200,
    'Áo Choàng Hoàng Gia',
    'Nhung đỏ viền lông trắng, bước đi có tiếng kèn.',
  ],
  // waist
  [
    'waist_pouch',
    'waist',
    'pouch:#8a5a2b',
    'common',
    150,
    'Túi Da Đeo Hông',
    'Đựng mồi câu, kẹo và chìa khóa nhà.',
  ],
  [
    'waist_tail_cat',
    'waist',
    'cat_tail:#3a2f2a',
    'epic',
    980,
    'Đuôi Mèo Mun',
    'Tự ve vẩy theo tâm trạng, không điều khiển được.',
  ],
  [
    'waist_tail_fox',
    'waist',
    'fox_tail:#f08a3c',
    'legendary',
    2400,
    'Đuôi Hồ Ly',
    'Mềm như mây, to như gối ôm.',
  ],
  // Christmas
  [
    'hat_santa',
    'hat',
    'santa:#d2232a',
    'rare',
    480,
    'Mũ Ông Già Noel',
    'Quả bông trắng luôn rơi về phía có quà.',
  ],
  [
    'hat_elf',
    'hat',
    'elf:#2f8f4e',
    'rare',
    420,
    'Mũ Yêu Tinh Noel',
    'Đồng phục chính thức của xưởng gói quà.',
  ],
  [
    'hat_antlers',
    'hat',
    'antlers:#8a5a34',
    'rare',
    520,
    'Bờm Gạc Tuần Lộc',
    'Hai chiếc lục lạc, một giấy phép kéo xe.',
  ],
  [
    'hair_holly',
    'hair',
    'holly:#d2232a',
    'common',
    180,
    'Nhành Ô Rô Cài Tóc',
    'Ba quả đỏ, hai chiếc lá, đủ thành mùa lễ.',
  ],
  [
    'mark_red_nose',
    'mark',
    'red_nose:#e11d2a',
    'common',
    120,
    'Mũi Đỏ Rudolph',
    'Sáng đến mức dẫn được đường trong sương.',
  ],
  [
    'mouth_santa_beard',
    'mouth',
    'santa_beard:#ffffff',
    'epic',
    850,
    'Bộ Râu Ông Già Noel',
    'Hô hô hô đã bao gồm trong giá.',
  ],
  [
    'ears_baubles',
    'ears',
    'baubles:#d2232a',
    'common',
    160,
    'Khuyên Quả Châu',
    'Mượn tạm hai quả của cây thông.',
  ],
  [
    'neck_scarf_noel',
    'neck',
    'noel_scarf:#d2232a',
    'rare',
    380,
    'Khăn Kẻ Giáng Sinh',
    'Kẻ đỏ trắng như kẹo gậy, ấm hơn kẹo gậy.',
  ],
  [
    'neck_fairy_lights',
    'neck',
    'fairy_lights:#fde047',
    'epic',
    780,
    'Dây Đèn Nháy',
    'Quấn quanh người, pin đủ đến giao thừa.',
  ],
  [
    'back_gift_sack',
    'back',
    'gift_sack:#b3262e',
    'epic',
    1250,
    'Bao Quà Đêm Noel',
    'Nặng trĩu, và có thứ gì đó vừa cựa quậy.',
  ],
  [
    'aura_snow',
    'aura',
    'snowfall:#e0f2fe',
    'legendary',
    4600,
    'Tuyết Rơi Riêng',
    'Một đám mây nhỏ chỉ đổ tuyết xuống mình bạn.',
  ],
];
export const ACCESSORY_SEEDS: ItemDefinitionSeed[] = ROWS.map(
  ([id, slot, sprite, rarity, coinPrice, name, description]) => ({
    id,
    type: 'clothing',
    slot,
    name,
    description,
    rarity,
    coinPrice,
    sprite,
  }),
);

/** Wings, haloes and other things nobody can explain. They are sold in the tent at the Jade Cave, and nowhere else. */
const STRANGE_THINGS: ReadonlySet<string> = new Set([
  'hat_witch_cosmic',
  'hat_halo_angel',
  'face_starlight_pin',
  'ears_elf',
  'waist_tail_cat',
  'waist_tail_fox',
]);
export const isStrangeThing = (item: { id: string; slot?: string | null }): boolean =>
  item.slot === 'aura' || item.id.startsWith('back_wings_') || STRANGE_THINGS.has(item.id);

/** How many outfits fit in a wardrobe. */
export const MAX_OUTFITS = 12;
export interface Outfit {
  slot: number;
  name: string;
  /** Garments of the 3D person. */
  wear: string[];
  /** Accessories, by item. */
  items: string[];
}

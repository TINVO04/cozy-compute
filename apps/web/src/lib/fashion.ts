import { changeWear, dressed, wearById, type ItemTheme, type PersonLook } from '@cozy/game-data';

export const CATEGORIES = {
  studio: 'Bộ phối studio',
  menswear: 'Thời trang nam',
  chic: 'Thời trang nữ',
  swim: 'Bikini & đồ bơi',
  summer: 'Mùa hè',
  winter: 'Mùa đông',
  midseason: 'Xuân & thu',
  formal: 'Lễ phục & vest',
  evening: 'Đầm dạ hội',
  street: 'Đường phố & thường ngày',
  gym: 'Thể thao & gym',
  sleep: 'Đồ ngủ & mặc nhà',
  fantasy: 'Cosplay & kỳ ảo',
  work: 'Đồng phục & nghề nghiệp',
  accessory: 'Phụ kiện & đạo cụ',
  shoes: 'Giày dép',
  socks: 'Tất & vớ',
};
export const STYLES = {
  glam: 'Dự tiệc',
  smart: 'Thanh lịch',
  active: 'Năng động',
  soft: 'Dịu dàng',
  casual: 'Thoải mái',
  bold: 'Cá tính',
  traditional: 'Truyền thống',
  playful: 'Vui nhộn',
};
export const SEASONS = { spring: 'Xuân', summer: 'Hè', fall: 'Thu', winter: 'Đông' };
export const GENDERS = { nu: 'Nữ', nam: 'Nam', both: 'Unisex' };
export type Category = keyof typeof CATEGORIES;
type Style = keyof typeof STYLES;
type Gender = keyof typeof GENDERS;
type Season = keyof typeof SEASONS;
export type FashionFilters = {
  category: Category | 'all';
  style: Style | 'all';
  gender: Gender | 'all';
  season: Season | 'all';
};
export const CLEAR: FashionFilters = { category: 'all', style: 'all', gender: 'all', season: 'all' };
const tags = <T extends string>(values: Record<T, string>) => {
  const groups = (Object.keys(values) as T[]).map((key) => [key, new Set(values[key].split(' '))] as const);
  return (id: string) => groups.filter(([, list]) => list.has(id)).map(([key]) => key);
};
const glam = 'dam-satin dam-nhung dam-duoi-song dam-lua-cheo ao-satin ao-co-do-lua dam-nhun dam-yem';
const lounge = 'ao-day-no ao-day-hoa short-caro short-hoa ao-vien-so short-vien-so ao-tim-nhi short-tim-nhi';
const party = 'dam-no-den dam-canh-hong dam-bac-ha dam-nhi-hong';
const knits =
  'ao-bolero chan-vay-khoi ao-cardigan-kem chan-vay-cacao ao-len-canh-doi quan-cacao ao-tre-vai chan-vay-bo ao-len-mocha ao-khoac-dem quan-ong-suong';
const daytime =
  'ao-yem-lung chan-vay-anh-dao ao-day-cheo short-den ao-caro-eo quan-jean-rong ao-ke-khan chan-vay-nga so-mi-that ao-lua-nga chan-vay-vat';
const studio = [party, lounge, knits, daytime, 'dam-yem dam-tang dam-nhun'].join(' ');
const menswear =
  'ao-bomber-reu quan-cargo ao-polo-bien quan-chino ao-denim quan-jean-den ao-bong-ro short-ro ao-le-phuc quan-le-phuc ao-lanh short-lanh ao-samurai-lam quan-xep-nep ao-dua quan-jogger ao-da-nau ao-ghi-le-len ao-ke-rung ao-ba-lo';
const training = 'ao-bong-ro short-ro ao-ba-lo quan-jogger ao-dua';
const outerwear = 'ao-ke-rung ao-da-nau ao-denim ao-bomber-reu ao-ghi-le-len quan-cargo quan-jean-den';
const silk = 'quan-lua-nga quan-lua-den quan-lua-do';
const categories = tags<Exclude<Category, 'accessory' | 'shoes' | 'socks'>>({
  studio: studio + ' ' + menswear,
  menswear:
    menswear +
    ' ao-len-nam vest-dem quan-tay quan-nam giay-nau-nam quan-boi ao-ba-tuoc da-chien giay-san-dau giay-chay giay-tay giay-luoi bot-da bot-rung giay-van tat-ro tat-tennis tat-den tat-caro gang-mo-to gang-le-phuc neck_tie face_aviator',
  chic:
    glam +
    ' ' +
    studio +
    ' dam-tang dam-tim dam-hoa vay-hong dam-ren-tim cao-got chan-vay-jean ao-len-nu bikini',
  swim: 'bikini bo-boi quan-boi dep-ho',
  summer:
    'tat-mint tat-trang giay-vai hand_drink face_aviator ' +
    'ao-lanh short-lanh ao-polo-bien quan-chino ao-ba-lo ao-bong-ro short-ro ' +
    party +
    ' ' +
    daytime +
    ' ' +
    lounge +
    ' dam-yem dam-tang dam-nhun ao-bien quan-boi bikini bo-boi ao-thun quan-short dam-hoa xang-dan chan-vay-jean',
  winter:
    'tat-than tat-dai-den gang-len bot-rung ' +
    'ao-bomber-reu ao-da-nau ao-ke-rung ao-tuyet ao-van-truot quan-tuyet gang-tay ao-hoodie ao-len-nam ao-len-nu bot-nau bot-xanh',
  midseason:
    'tat-caro tat-goi tat-ren giay-luoi bot-da ' +
    outerwear +
    ' ' +
    knits +
    ' ' +
    'ao-dai ao-tet ao-ba-ba so-mi-caro ao-khoac-bong-chay ao-gi-le chan-vay-caro dam-hoa ao-len-nu ao-tho',
  formal:
    'giay-tay giay-luoi got-dem got-ngoc gang-le-phuc tat-den neck_tie ' +
    'ao-le-phuc quan-le-phuc ao-ghi-le-len quan-chino ' +
    silk +
    ' vest-dem cong-so hoc-duong quan-tay khach-san tiep-vien nha-hang giay-den giay-nau-nam cao-got ao-dai ao-tet',
  evening:
    'got-dem got-ngoc gang-nhung gang-le-phuc tat-ren tat-dai-den neck_pendant wrist_cuff ears_star_drop ' +
    party +
    ' ao-lua-nga chan-vay-vat ' +
    'dam-yem dam-nhun dam-tang dam-dem dam-ren-tim dam-tim dam-satin dam-vang dam-bac vay-hong dam-noel dam-lua-cheo dam-nhung dam-duoi-song',
  street:
    'giay-van giay-vai bot-da bot-rung tat-caro tat-cau-vong tat-den tat-trang tat-than gang-mo-to waist_belt_bag hand_camera hand_drink ' +
    outerwear +
    ' ao-dua quan-jogger ao-lanh short-lanh ao-polo-bien quan-chino ' +
    daytime +
    ' ' +
    knits +
    ' ' +
    'ao-hoodie hoodie-neon hoodie-vit ao-thun ao-khoac-bong-chay quan-jean chan-vay-jean quan-nam quan-short chan-vay ao-co-do so-mi-caro sinh-vien ao-len-nu ao-len-nam ao-trang ao-ba-ba vay-xanh',
  gym:
    training +
    ' bo-gym ao-bong-da ao-vo quan-vo ao-tuyet ao-van-truot quan-tuyet giay-the-thao bo-boi giay-san-dau giay-chay tat-ro tat-tennis face_visor waist_belt_bag',
  sleep: lounge + ' ao-ngu quan-ngu ao-tho hoodie-vit dep-nha tat-mint',
  fantasy:
    'hair_butterfly tat-cau-vong gang-nhung ' +
    'ao-samurai-lam quan-xep-nep dam-phu-thuy dam-thien-than dam-ac-quy ao-ba-tuoc ao-yeu-tinh ao-tho dam-ren-tim vay-xanh',
  work: 'canh-sat hoc-duong sinh-vien nha-hang phuc-vu bep-truong giao-mon tai-xe-xanh di-cho cong-so vest-dem y-te da-chien tiep-vien khach-san cong-trinh quan-tay quan-ran-ri ao-gi-le chan-vay-caro ao-len-nam hat_chef hat_hardhat gang-bep back_courier neck_tie giay-tay bot-rung',
});
const styles = tags<Style>({
  glam:
    glam +
    ' dam-no-den dam-canh-hong ao-lua-nga chan-vay-vat ao-yem-lung chan-vay-anh-dao got-ngoc got-dem tat-ren gang-nhung gang-le-phuc neck_pendant wrist_cuff ears_star_drop hand_rose',
  smart:
    'giay-luoi giay-tay tat-caro tat-than tat-goi tat-den neck_tie gang-le-phuc face_aviator ' +
    'ao-polo-bien quan-chino ao-le-phuc quan-le-phuc ao-ghi-le-len ' +
    'ao-khoac-dem quan-ong-suong so-mi-that ao-cardigan-kem chan-vay-cacao ' +
    'cong-so vest-dem quan-tay giay-den nha-hang tiep-vien khach-san hoc-duong dam-satin dam-bac dam-vang cao-got ao-gi-le wrist_watch hand_bag hand_case',
  active:
    'tat-ro tat-tennis giay-san-dau giay-chay bot-rung face_visor waist_belt_bag dep-ho ' +
    training +
    ' ' +
    'bo-gym ao-bong-da ao-vo quan-vo giay-the-thao ao-bien bo-boi bikini quan-boi giao-mon tai-xe-xanh ao-khoac-bong-chay',
  soft:
    'tat-trang tat-ren tat-mint dep-nha giay-bup-be giay-vai hair_butterfly hand_rose wrist_beads gang-len ' +
    party +
    ' ' +
    knits +
    ' chan-vay-nga ' +
    lounge +
    ' dam-tang dam-yem dam-tim dam-hoa dam-ren-tim dam-thien-than vay-hong vay-xanh chan-vay ao-len-nu giay-hong ao-tho',
  casual:
    'tat-caro tat-trang tat-den dep-nha dep-ho giay-vai giay-van hat_bucket hand_drink hand_camera ' +
    outerwear +
    ' ao-lanh short-lanh ' +
    daytime +
    ' ' +
    'ao-ngu quan-ngu ao-thun ao-hoodie quan-jean quan-short so-mi-caro sinh-vien chan-vay-jean xang-dan',
  bold: 'ao-samurai-lam quan-xep-nep ao-da-nau ao-dua ao-bomber-reu ao-day-cheo short-den ao-bolero chan-vay-khoi ao-caro-eo quan-jean-rong dam-phu-thuy dam-ac-quy ao-ba-tuoc dam-dem hoodie-neon da-chien quan-ran-ri dam-satin tat-dai-den tat-tim giay-van bot-da gang-mo-to face_visor',
  traditional: silk + ' ao-tet ao-dai ao-ba-ba hat_non_la_bienhoa hand_lantern',
  playful: 'ao-tho ao-yeu-tinh hoodie-vit ao-ngu tat-cau-vong tat-tim hair_butterfly hand_drink',
});
const gender = tags<'nu' | 'nam'>({
  nu:
    studio +
    ' ao-satin ao-co-do-lua chan-vay chan-vay-jean chan-vay-caro ao-len-nu phuc-vu bikini giay-hong giay-nau-nu cao-got vay-hong vay-xanh ao-dai ao-tet tiep-vien hand_bag',
  nam: menswear + ' vest-dem quan-tay quan-nam ao-len-nam giay-nau-nam ao-ba-tuoc quan-boi da-chien',
});
const seasonOf: Record<ItemTheme, Season> = {
  noel: 'winter',
  snow: 'winter',
  beach: 'summer',
  halloween: 'fall',
  tet: 'spring',
  valentine: 'spring',
  easter: 'spring',
  newyear: 'winter',
};
const keywords: Record<string, string> = {
  'tai-xe-xanh': 'grab delivery giao hang',
  'giao-mon': 'food delivery giao hang',
  'di-cho': 'shopper',
  'phuc-vu': 'waitress nha hang',
  'y-te': 'bac si dieu duong medical',
  'da-chien': 'quan doi military',
  'cong-trinh': 'xay dung construction',
  'hoc-duong': 'hoc sinh school',
  'sinh-vien': 'student',
  'canh-sat': 'police',
  'bep-truong': 'chef dau bep',
  'cong-so': 'office',
  'vest-dem': 'business suit',
  'tiep-vien': 'airline',
  'khach-san': 'hotel',
  'ao-ba-tuoc': 'vampire',
  'ao-yeu-tinh': 'elf',
  'ao-noel': 'santa ong gia',
  'ao-van-truot': 'snowboard',
  'ao-tuyet': 'ski',
  'giay-the-thao': 'sneakers',
  'giay-san-dau': 'sneaker sneakers basketball',
  'giay-chay': 'sneaker sneakers running',
  'giay-van': 'sneaker sneakers skate',
  'giay-vai': 'sneaker sneakers canvas',
  'giay-luoi': 'loafer loafers',
  'giay-bup-be': 'mary jane',
  'dep-ho': 'slides',
  'dep-nha': 'slippers',
  'tat-dai-den': 'stockings thigh high',
  'tat-ren': 'stockings thigh high',
  'tat-tim': 'stockings thigh high',
  'tat-goi': 'knee high',
  'tat-tennis': 'the thao',
  'tat-ro': 'the thao',
  hand_camera: 'camera',
  face_aviator: 'aviator kinh ram',
  back_courier: 'balo delivery shipper',
  waist_belt_bag: 'tui deo hong',
  bikini: 'swimwear',
};
/** Styling suggestions, not restrictions: changing a filter never changes the body. */
export function fashionOf(id: string, drawer: string, theme: ItemTheme | null) {
  const groups: Category[] = categories(id);
  if (drawer === 'giay') groups.push('shoes');
  else if (drawer === 'socks') groups.push('socks', 'accessory');
  else if (!['ao', 'quan', 'vay', 'sword', 'rod'].includes(drawer)) groups.push('accessory');
  if (theme === 'noel') groups.push('winter', 'fantasy');
  if (theme === 'snow') groups.push('winter', 'gym');
  if (theme === 'beach') groups.push('summer');
  if (theme === 'halloween' || theme === 'easter') groups.push('fantasy');
  const seasons = new Set<Season>();
  if (theme) seasons.add(seasonOf[theme]);
  if (groups.includes('midseason')) {
    seasons.add('spring');
    seasons.add('fall');
  }
  if (groups.includes('summer')) seasons.add('summer');
  if (groups.includes('winter')) seasons.add('winter');
  if (!seasons.size) for (const s of Object.keys(SEASONS) as Season[]) seasons.add(s);
  const style = styles(id);
  if (!style.length)
    style.push(
      theme === 'snow' ? 'active' : theme ? 'playful' : groups.includes('work') ? 'smart' : 'casual',
    );
  const cut: Gender = id.startsWith('dam-') ? 'nu' : (gender(id)[0] ?? 'both');
  const words = [
    drawer === 'socks' ? 'socks sock' : drawer === 'gloves' ? 'gloves bao tay' : '',
    id.startsWith('bot-') ? 'boots boot' : '',
    id.startsWith('got-') ? 'heels' : '',
    keywords[id],
    STUDIO_LOOKS[id],
    ...groups.map((k) => CATEGORIES[k]),
    ...style.map((k) => STYLES[k]),
  ].join(' ');
  return { groups, style, cut, seasons, words };
}

/** Accessory slots, hair, face, dyes and anything not listed in a recipe are untouched. */
export const PAIRINGS: Record<string, readonly string[]> = {
  'ao-bomber-reu': ['quan-cargo'],
  'ao-polo-bien': ['quan-chino'],
  'ao-denim': ['quan-jean-den'],
  'ao-bong-ro': ['short-ro'],
  'ao-le-phuc': ['quan-le-phuc'],
  'ao-lanh': ['short-lanh'],
  'ao-samurai-lam': ['quan-xep-nep'],
  'ao-dua': ['quan-jogger'],
  'ao-da-nau': ['quan-jean-den'],
  'ao-ghi-le-len': ['quan-chino'],
  'ao-ke-rung': ['quan-cargo'],
  'ao-ba-lo': ['quan-jogger'],
  'ao-vien-so': ['short-vien-so'],
  'dam-no-den': ['giay-nau-nu'],
  'ao-yem-lung': ['chan-vay-anh-dao'],
  'dam-canh-hong': ['cao-got'],
  'ao-bolero': ['chan-vay-khoi'],
  'dam-nhi-hong': ['xang-dan'],
  'dam-bac-ha': ['xang-dan'],
  'ao-tim-nhi': ['short-tim-nhi'],
  'ao-day-cheo': ['short-den'],
  'ao-caro-eo': ['quan-jean-rong'],
  'ao-ke-khan': ['chan-vay-nga'],
  'ao-cardigan-kem': ['chan-vay-cacao'],
  'ao-len-canh-doi': ['quan-cacao'],
  'ao-tre-vai': ['chan-vay-bo'],
  'ao-len-mocha': ['quan-cacao'],
  'ao-khoac-dem': ['quan-ong-suong'],
  'so-mi-that': ['short-den'],
  'ao-lua-nga': ['chan-vay-vat'],
  'ao-day-no': ['short-caro'],
  'ao-day-hoa': ['short-hoa'],
  'dam-yem': ['giay-nau-nu'],
  'dam-nhun': ['cao-got'],
  'dam-tang': ['xang-dan'],
  'canh-sat': ['quan-tay', 'giay-den'],
  'hoc-duong': ['chan-vay-caro', 'giay-nau-nu'],
  'sinh-vien': ['quan-jean', 'giay-the-thao'],
  'nha-hang': ['quan-tay', 'giay-den'],
  'phuc-vu': ['cao-got'],
  'bep-truong': ['quan-tay', 'giay-den'],
  'giao-mon': ['quan-jean', 'giay-the-thao'],
  'tai-xe-xanh': ['quan-tay', 'giay-the-thao'],
  'di-cho': ['quan-jean', 'giay-the-thao'],
  'cong-so': ['quan-tay', 'giay-nau-nam'],
  'vest-dem': ['quan-tay', 'giay-den'],
  'y-te': ['quan-vo', 'giay-trang'],
  'da-chien': ['quan-ran-ri', 'bot-nau'],
  'tiep-vien': ['chan-vay', 'cao-got'],
  'khach-san': ['quan-tay', 'giay-den'],
  'cong-trinh': ['quan-jean', 'bot-nau'],
  'ao-ngu': ['quan-ngu'],
  'ao-bien': ['quan-boi', 'xang-dan'],
  'ao-tuyet': ['quan-tuyet', 'bot-xanh', 'gang-tay'],
  'ao-van-truot': ['quan-tuyet', 'bot-nau', 'gang-tay'],
  'ao-yeu-tinh': ['quan-noel', 'giay-noel'],
  'ao-noel': ['quan-noel', 'giay-noel'],
  'ao-tho': ['chan-vay', 'giay-hong'],
  'ao-ba-tuoc': ['quan-tay', 'bot-nau'],
  'ao-tet': ['quan-lua-nga', 'cao-got'],
  'ao-dai': ['quan-lua-nga', 'giay-nau-nu'],
  'ao-ba-ba': ['quan-lua-den', 'xang-dan'],
  'ao-satin': ['quan-lua-den', 'cao-got'],
  'ao-co-do-lua': ['chan-vay', 'cao-got'],
  'ao-hoodie': ['quan-jean', 'giay-nau-nam'],
  'ao-len-nu': ['chan-vay', 'giay-nau-nu'],
  'ao-len-nam': ['quan-tay', 'giay-nau-nam'],
  'ao-trang': ['quan-tay', 'giay-nau-nu'],
  'ao-thun': ['quan-jean', 'giay-nau-nam'],
  'ao-vo': ['quan-vo'],
  'ao-co-do': ['quan-jean', 'giay-the-thao'],
  'ao-bong-da': ['quan-short', 'giay-the-thao'],
  'ao-khoac-bong-chay': ['quan-jean', 'giay-the-thao'],
  'ao-gi-le': ['quan-tay', 'giay-den'],
  'ao-len-noel': ['chan-vay-noel', 'giay-noel'],
  'so-mi-caro': ['quan-jean', 'bot-nau'],
  'hoodie-vit': ['quan-short', 'xang-dan'],
  'hoodie-neon': ['quan-jean', 'bot-xanh'],
  'vay-hong': ['giay-hong'],
  'vay-xanh': ['giay-nau-nu'],
  'dam-phu-thuy': ['bot-nau', 'gang-tay'],
  'dam-thien-than': ['giay-trang'],
  'dam-ac-quy': ['cao-got', 'gang-tay'],
  'dam-noel': ['giay-noel'],
  'dam-satin': ['cao-got'],
  'dam-lua-cheo': ['cao-got'],
  'dam-nhung': ['giay-nau-nu', 'gang-tay'],
  'dam-duoi-song': ['xang-dan'],
  'dam-ren-tim': ['giay-tim'],
  'dam-hoa': ['xang-dan'],
  'dam-dem': ['cao-got'],
  bikini: ['xang-dan'],
  'bo-boi': ['xang-dan'],
  'dam-vang': ['cao-got'],
  'dam-bac': ['giay-tim'],
  'dam-tim': ['cao-got'],
  'bo-gym': ['giay-the-thao'],
};
/** Free looks shown together on the studio shelf. The actual pieces come from PAIRINGS. */
export const STUDIO_LOOKS: Record<string, string> = {
  'ao-bomber-reu': 'Phi công',
  'ao-polo-bien': 'Câu lạc bộ',
  'ao-denim': 'Denim đêm',
  'ao-bong-ro': 'Sân bóng',
  'ao-le-phuc': 'Dạ tiệc trắng',
  'ao-lanh': 'Bờ biển',
  'ao-samurai-lam': 'Lam chàm',
  'ao-dua': 'Đường đua',
  'ao-da-nau': 'Tay lái',
  'ao-ghi-le-len': 'Thư viện',
  'ao-ke-rung': 'Cắm trại',
  'ao-ba-lo': 'Tập luyện',
  'ao-vien-so': 'Lụa trắng',
  'dam-no-den': 'Nơ đen',
  'ao-yem-lung': 'Anh đào',
  'dam-canh-hong': 'Cánh hồng',
  'ao-bolero': 'Khói bạc',
  'dam-nhi-hong': 'Hoa hồng nhí',
  'dam-bac-ha': 'Bạc hà',
  'ao-tim-nhi': 'Tim nhỏ',
  'ao-day-cheo': 'Dây chéo',
  'ao-caro-eo': 'Denim',
  'ao-ke-khan': 'Sọc đỏ',
  'ao-cardigan-kem': 'Kem · Cacao',
  'ao-len-canh-doi': 'Sữa · Cacao',
  'ao-tre-vai': 'Xanh khói',
  'ao-len-mocha': 'Mocha',
  'ao-khoac-dem': 'Phố đêm',
  'so-mi-that': 'Nút thắt',
  'ao-lua-nga': 'Ngà · Đen',
  'ao-day-no': 'Nơ đỏ · Caro',
  'ao-day-hoa': 'Hoa nhí',
  'dam-yem': 'Satin xanh',
  'dam-nhun': 'Champagne',
  'dam-tang': 'Kem hai tầng',
};

/** The thumbnail and the selection use exactly the same pieces, leaving footwear alone. */
export function studioPieces(id: string) {
  return [id, ...PAIRINGS[id]!.filter((part) => wearById.get(part)?.slots.includes('quan'))];
}

/** Alternatives to the simple garment pairing. Extra slots only change on explicit preview. */
type Variant = readonly [label: string, ...pieces: string[]];
export const VARIANTS: Record<string, readonly Variant[]> = {
  'ao-bomber-reu': [['Cuối tuần', 'quan-chino', 'giay-nau-nam']],
  'ao-polo-bien': [
    ['Bến du thuyền', 'short-lanh', 'xang-dan'],
    ['Cuối hè', 'short-lanh', 'tat-trang', 'giay-luoi', 'face_aviator'],
  ],
  'ao-denim': [
    ['Phố chiều', 'quan-chino', 'giay-nau-nam'],
    ['Sân trượt ván', 'short-lanh', 'tat-cau-vong', 'giay-van', 'hand_drink'],
  ],
  'ao-bong-ro': [
    ['Khởi động', 'quan-jogger', 'giay-the-thao'],
    ['Vào sân', 'short-ro', 'tat-ro', 'giay-san-dau'],
  ],
  'ao-le-phuc': [
    ['Tiệc tối', 'quan-jean-den', 'giay-den'],
    ['Thảm đỏ', 'quan-le-phuc', 'giay-tay', 'gang-le-phuc', 'wrist_cuff'],
  ],
  'ao-lanh': [
    ['Nắng sớm', 'quan-chino', 'giay-nau-nam'],
    ['Dạo bến', 'short-lanh', 'giay-vai', 'hat_bucket', 'hand_camera'],
  ],
  'ao-samurai-lam': [['Dạ hành', 'quan-le-phuc', 'giay-den']],
  'ao-dua': [['Dạo phố', 'quan-jean-den', 'giay-the-thao']],
  'ao-da-nau': [
    ['Đường dài', 'quan-cargo', 'bot-nau'],
    ['Tay đua', 'quan-jean-den', 'tat-den', 'bot-da', 'gang-mo-to'],
  ],
  'ao-ghi-le-len': [
    ['Giảng đường', 'quan-le-phuc', 'giay-nau-nam'],
    ['Cổ điển', 'quan-chino', 'tat-caro', 'giay-tay', 'neck_tie'],
  ],
  'ao-ke-rung': [
    ['Ngoại ô', 'quan-jean-den', 'bot-nau'],
    ['Lên núi', 'quan-cargo', 'bot-rung', 'gang-len'],
  ],
  'ao-ba-lo': [
    ['Bóng rổ', 'short-ro', 'giay-the-thao'],
    ['Chạy sáng', 'short-ro', 'tat-tennis', 'giay-chay', 'face_visor', 'waist_belt_bag'],
  ],
  'ao-vien-so': [['Nắng mai', 'chan-vay-bo']],
  'dam-no-den': [
    ['Vườn trà', 'xang-dan', 'hat_straw_summer'],
    ['Viền ren', 'tat-ren', 'got-ngoc', 'hair_butterfly'],
  ],
  'ao-yem-lung': [['Quần đen', 'quan-ong-suong']],
  'dam-canh-hong': [['Nơ hồng', 'giay-hong', 'hair_bow']],
  'ao-bolero': [
    ['Sắc đen', 'quan-ong-suong'],
    ['Phố nhạc', 'chan-vay-khoi', 'tat-dai-den', 'bot-da'],
  ],
  'dam-nhi-hong': [['Dạo biển', 'xang-dan', 'hair_frangipani']],
  'dam-bac-ha': [['Ánh ngọc', 'giay-nau-nu', 'ears_jade']],
  'ao-tim-nhi': [['Hồng nhạt', 'short-vien-so']],
  'ao-day-cheo': [['Dạo phố', 'quan-jean-rong']],
  'ao-caro-eo': [['Cacao', 'chan-vay-cacao']],
  'ao-ke-khan': [
    ['Cherry', 'chan-vay-anh-dao'],
    ['Thủy thủ', 'chan-vay-nga', 'tat-than', 'giay-vai'],
  ],
  'ao-cardigan-kem': [
    ['Ngày thu', 'quan-cacao'],
    ['Cà phê', 'chan-vay-cacao', 'tat-goi', 'giay-bup-be', 'hand_drink'],
  ],
  'ao-len-canh-doi': [['Nhẹ nhàng', 'chan-vay-nga']],
  'ao-tre-vai': [['Denim', 'quan-jean-rong']],
  'ao-len-mocha': [['Cùng tông', 'chan-vay-cacao']],
  'ao-khoac-dem': [['Đêm nhạc', 'chan-vay-khoi']],
  'so-mi-that': [['Phố hè', 'quan-jean-rong']],
  'ao-lua-nga': [['Tông sáng', 'chan-vay-bo']],
  'ao-day-no': [['Dạo hè', 'quan-jean', 'xang-dan', 'hair_bow']],
  'ao-day-hoa': [
    ['Tông mận', 'quan-lua-den', 'giay-nau-nu', 'ears_hoops'],
    ['Ở nhà', 'short-hoa', 'tat-mint', 'dep-nha'],
  ],
  'dam-tang': [['Dã ngoại', 'xang-dan', 'hat_straw_summer', 'back_basket']],
  'dam-yem': [['Ánh trăng', 'giay-tim', 'ears_jade']],
  'dam-nhun': [['Champagne', 'cao-got', 'neck_pearls', 'hand_bag']],
  'ao-dai': [
    ['Ngọc bích', 'quan-lua-den', 'cao-got', 'ears_jade'],
    ['Du xuân', 'quan-lua-do', 'giay-nau-nu', 'hat_non_la_bienhoa'],
  ],
  'ao-tet': [
    ['Rước đèn', 'quan-lua-nga', 'got-ngoc', 'hand_lantern'],
    ['Đỏ son', 'quan-lua-do', 'cao-got', 'ears_jade'],
    ['Đón Tết', 'quan-lua-den', 'giay-nau-nu', 'hat_non_la_bienhoa'],
  ],
  'ao-ba-ba': [['Miệt vườn', 'quan-lua-nga', 'xang-dan', 'hat_non_la_bienhoa', 'back_basket']],
  bikini: [
    ['Nắng hè', 'xang-dan', 'hat_straw_summer', 'face_shades'],
    ['Hồ bơi', 'xang-dan', 'waist_float', 'hand_ball'],
  ],
  'bo-boi': [
    ['Ven hồ', 'dep-ho', 'wrist_beads'],
    ['Phao vịt', 'xang-dan', 'waist_duck'],
    ['Tiệc biển', 'xang-dan', 'hair_frangipani', 'face_shades'],
  ],
  'ao-bien': [
    ['Bóng chuyền', 'quan-boi', 'xang-dan', 'hand_ball'],
    ['Dạo biển', 'quan-short', 'giay-trang', 'hat_straw_summer'],
  ],
  'ao-satin': [
    ['Hẹn tối', 'chan-vay', 'cao-got', 'hand_bag'],
    ['Sắc ngà', 'quan-lua-nga', 'giay-nau-nu', 'neck_pearls'],
  ],
  'ao-co-do-lua': [
    ['Dạ tiệc', 'quan-lua-den', 'cao-got', 'ears_hoops'],
    ['Phố thu', 'quan-jean', 'giay-nau-nu', 'hand_bag'],
  ],
  'dam-lua-cheo': [['Dạ vũ', 'cao-got', 'neck_pearls', 'hand_bag']],
  'dam-nhung': [
    ['Ánh bạc', 'giay-tim', 'ears_hoops', 'hand_party'],
    ['Dạ khúc', 'got-dem', 'gang-nhung', 'neck_pendant'],
  ],
  'dam-duoi-song': [['Ngọc biển', 'giay-nau-nu', 'hair_frangipani', 'ears_jade']],
  'dam-satin': [['Rượu vang', 'cao-got', 'gang-tay', 'neck_pearls']],
  'dam-ren-tim': [['Hoa tím', 'giay-tim', 'hair_bow']],
  'dam-hoa': [['Dã ngoại', 'xang-dan', 'hat_straw_summer', 'back_basket']],
  'dam-dem': [['Thiên hà', 'giay-tim', 'hat_crown']],
  'dam-tim': [
    ['Valentine', 'cao-got', 'face_heart_glasses', 'hand_bag'],
    ['Hồng nhung', 'giay-bup-be', 'hand_rose'],
  ],
  'dam-vang': [
    ['Giao thừa', 'cao-got', 'hat_crown', 'hand_party'],
    ['Ánh sao', 'got-ngoc', 'ears_star_drop', 'wrist_cuff'],
  ],
  'dam-bac': [['Đếm ngược', 'cao-got', 'ears_hoops', 'hand_party']],
  'dam-noel': [
    ['Tuần lộc', 'giay-noel', 'hat_antlers', 'hand_cane'],
    ['Kẹo sọc', 'tat-noel', 'bot-tuyet', 'gang-len'],
  ],
  'ao-noel': [['Phát quà', 'quan-noel', 'giay-noel', 'hat_santa', 'back_gift_sack']],
  'ao-len-noel': [['Đêm tuyết', 'quan-noel', 'giay-noel', 'hat_antlers', 'neck_scarf_noel']],
  'ao-yeu-tinh': [['Xưởng kẹo', 'chan-vay-noel', 'giay-noel', 'hat_elf', 'hand_cane']],
  'ao-tho': [['Phục sinh', 'quan-jean', 'giay-nau-nu', 'hat_bunny_ears', 'hand_egg']],
  'ao-ngu': [['Tối thư giãn', 'quan-ngu', 'xang-dan', 'neck_headphones']],
  'dam-phu-thuy': [
    ['Phép thuật', 'bot-xanh', 'hat_witch_cosmic', 'back_cape'],
    ['Tím khói', 'tat-tim', 'bot-da', 'hat_witch_cosmic'],
  ],
  'dam-thien-than': [['Thiên đường', 'giay-trang', 'hat_halo_angel', 'back_wings_angel']],
  'dam-ac-quy': [['Hắc ám', 'cao-got', 'back_wings_demon']],
  'ao-ba-tuoc': [['Lâu đài', 'quan-lua-den', 'giay-den', 'back_cape_royal']],
  'ao-tuyet': [
    ['Đổ dốc', 'quan-tuyet', 'gang-tay', 'bot-xanh', 'face_ski', 'back_skis'],
    ['Đỉnh núi', 'quan-tuyet', 'tat-tuyet', 'bot-tuyet', 'gang-bang', 'face_ski'],
  ],
  'ao-van-truot': [['Lướt tuyết', 'quan-tuyet', 'gang-tay', 'bot-nau', 'face_ski', 'back_board']],
  'bo-gym': [['Chạy bộ', 'giay-the-thao', 'hat_sport_band', 'wrist_watch']],
  'vest-dem': [['Thương gia', 'quan-tay', 'giay-nau-nam', 'wrist_watch', 'hand_case']],
  'cong-so': [['Gặp khách', 'chan-vay', 'cao-got', 'hand_bag']],
  'tiep-vien': [['Chuyến bay', 'quan-tay', 'giay-den', 'hand_case']],
  'khach-san': [['Đón khách', 'chan-vay', 'cao-got', 'wrist_watch']],
  'bep-truong': [
    ['Bếp chính', 'quan-tay', 'giay-den', 'hat_chef'],
    ['Bếp bánh', 'quan-tay', 'giay-luoi', 'gang-bep', 'hat_chef'],
  ],
  'phuc-vu': [['Cà phê', 'giay-nau-nu', 'hair_bow']],
  'canh-sat': [['Tuần tra', 'quan-tay', 'bot-nau', 'face_shades']],
  'da-chien': [['Hành quân', 'quan-ran-ri', 'bot-nau', 'back_pack']],
  'di-cho': [['Chợ sớm', 'quan-nam', 'xang-dan', 'back_basket']],
  'giao-mon': [['Giao nhanh', 'quan-tay', 'giay-nau-nam', 'back_pack']],
  'tai-xe-xanh': [
    ['Ca ngày', 'quan-jean', 'giay-nau-nam', 'back_pack', 'face_shades'],
    ['Ca tối', 'quan-jogger', 'giay-chay', 'gang-mo-to', 'back_courier'],
  ],
  'y-te': [['Trực viện', 'quan-lua-nga', 'giay-nau-nu', 'wrist_watch']],
  'cong-trinh': [
    ['Thi công', 'quan-nam', 'bot-nau', 'gang-tay'],
    ['Công trường', 'quan-cargo', 'bot-rung', 'hat_hardhat'],
  ],
  'nha-hang': [['Tiệc tối', 'quan-tay', 'giay-nau-nam', 'neck_bow_tie']],
  'hoc-duong': [['Đến trường', 'quan-tay', 'giay-nau-nam', 'back_pack']],
  'sinh-vien': [['Giảng đường', 'quan-nam', 'giay-nau-nu', 'back_pack']],
  'ao-thun': [['Cuối tuần', 'chan-vay-jean', 'xang-dan', 'face_shades']],
  'ao-hoodie': [['Dạo phố', 'quan-nam', 'giay-the-thao', 'neck_headphones']],
  'ao-len-nu': [['Trời se lạnh', 'quan-jean', 'bot-nau', 'neck_scarf']],
};

/** Only a deliberate new selection supplies the trousers. Do not rewrite saved outfits. */
export function chooseWear(worn: readonly string[], id: string) {
  const next = changeWear(worn, id);
  if (
    (id === 'ao-dai' || id === 'ao-tet') &&
    next.includes(id) &&
    !next.some((w) => w.startsWith('quan-') && w !== 'quan-short' && w !== 'quan-boi')
  )
    return changeWear(next, 'quan-lua-nga');
  return next;
}
export function tryPairing(look: PersonLook, ids: readonly string[]) {
  const wear = ids.reduce((prev, id) => (prev.includes(id) ? prev : chooseWear(prev, id)), look.wear);
  return { ...look, wear: dressed(look.build, wear) };
}

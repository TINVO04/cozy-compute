import type { Panel } from '../lib/store';

export type NpcMood = 'neutral' | 'happy' | 'excited' | 'thinking' | 'sleepy';

export type NpcShopPanelId =
  | 'shop-rods'
  | 'shop-fashion'
  | 'shop-furniture'
  | 'shop-vehicles'
  | 'farm-shop'
  | 'farm-market'
  | 'cave-shop'
  | 'shop-mystic';

export type NpcQuickActionTarget =
  | { type: 'panel'; panel: Exclude<Panel, null> }
  | { type: 'venue-activity'; venue: 'comga' | 'cybernet' | 'university' }
  | { type: 'martial-menu' };

export interface NpcQuickAction {
  id: string;
  label: string;
  icon?: string;
  variant?: 'primary' | 'reward' | 'secondary';
  action: NpcQuickActionTarget;
}

export type NpcHairStyle =
  'short' | 'parted' | 'spiky' | 'bob' | 'long' | 'bun' | 'ponytail' | 'bald_side' | 'slick';

export type NpcHatStyle =
  'none' | 'conical' | 'chef' | 'cap' | 'headband' | 'beret' | 'straw' | 'crown' | 'helmet' | 'topknot';

export type NpcSceneBg =
  | 'river'
  | 'boutique'
  | 'studio'
  | 'showroom'
  | 'farm'
  | 'harbor'
  | 'forge'
  | 'mystic'
  | 'dojo'
  | 'kitchen'
  | 'cyber'
  | 'bida'
  | 'campus'
  | 'office'
  | 'street';

export type NpcPortraitProp =
  | 'none'
  | 'rod'
  | 'tape'
  | 'blueprint'
  | 'tie_pin'
  | 'khan_ran'
  | 'lotus'
  | 'tea'
  | 'wrench'
  | 'gold_brocade'
  | 'forge_sparks'
  | 'crystal_ball'
  | 'sword_hilt'
  | 'ladle'
  | 'cue_chalk'
  | 'lanyard'
  | 'coffee_mug'
  | 'banh_mi'
  | 'flowers'
  | 'corn'
  | 'ice_cream'
  | 'fruit'
  | 'watering_can'
  | 'sickle'
  | 'honey_jar'
  | 'milk_pail';

export interface NpcPortraitSpec {
  skin: string;
  hairColor: string;
  hairStyle: NpcHairStyle;
  shirtColor: string;
  accentColor: string;
  bgColor: string;
  sceneBg: NpcSceneBg;
  prop?: NpcPortraitProp;
  hat?: NpcHatStyle;
  glasses?: boolean;
  headset?: boolean;
  beard?: boolean;
  apronColor?: string;
  scarfColor?: string;
  archetype?: 'human' | 'robot' | 'scarecrow';
}

export interface NpcShopReactions {
  open?: string;
  hover?: string;
  buySuccess?: string;
  sellSuccess?: string;
  equipSuccess?: string;
  cantAfford?: string;
  error?: string;
}

export interface NpcDefinition {
  id: string;
  name: string;
  role: string;
  location: string;
  portraitImage?: string;
  canvasAppearance: NpcPortraitSpec;
  defaultMood?: NpcMood;
  greetings: string[][];
  shopPanel?: NpcShopPanelId;
  shopReactions?: NpcShopReactions;
  quickActions?: NpcQuickAction[];
}

export const SHOP_PANEL_DEFAULT_NPC: Record<NpcShopPanelId, string> = {
  'shop-rods': 'bac_ba_ngu_cu',
  'shop-fashion': 'chu_tiem_threadbare',
  'shop-furniture': 'chu_tiem_sofa',
  'shop-vehicles': 'minh_quan_showroom',
  'farm-shop': 'bac_sau_nong_trai',
  'farm-market': 'boat_huong_hoa',
  'cave-shop': 'tho_ren_hang_ngoc',
  'shop-mystic': 'ba_dong_huyen_huyen',
};

export function isNpcShopPanel(panel: Panel): panel is NpcShopPanelId {
  return (
    panel === 'shop-rods' ||
    panel === 'shop-fashion' ||
    panel === 'shop-furniture' ||
    panel === 'shop-vehicles' ||
    panel === 'farm-shop' ||
    panel === 'farm-market' ||
    panel === 'cave-shop' ||
    panel === 'shop-mystic'
  );
}

export const NPC_REGISTRY: Record<string, NpcDefinition> = {
  // ============================================================================
  // A. 10 SHOPKEEPER NPCS (Bottom Dialogue + Large Right Portrait + Left Shop)
  // ============================================================================
  bac_ba_ngu_cu: {
    id: 'bac_ba_ngu_cu',
    name: 'Bác Ba',
    role: 'Chủ Tiệm Ngư Cụ Sông Đồng Nai',
    location: 'Tiệm Ngư Cụ Bác Ba · Bến Tàu',
    canvasAppearance: {
      skin: '#e6b892',
      hairColor: '#cbd5e1',
      hairStyle: 'short',
      shirtColor: '#2b5876',
      accentColor: '#f59e0b',
      bgColor: '#cde6f5',
      sceneBg: 'river',
      prop: 'rod',
      hat: 'straw',
      beard: true,
      scarfColor: '#92400e',
    },
    greetings: [
      [
        'Chào con! Nước sông Đồng Nai hôm nay êm lắm, cá lớn đang tụ ngoài rạn san hô đấy.',
        'Cần câu xịn sẽ kéo được bóng cá 5–6 sao, còn sắm thêm thuyền thì con tự do ra khơi săn Cá Thần luôn!',
      ],
    ],
    shopPanel: 'shop-rods',
    shopReactions: {
      open: 'Xem cần câu và thuyền bên trái nhé! Chọn món nào ưng ý thì cứ bấm mua, bác kiểm kỹ từng mối buộc rồi.',
      buySuccess: 'Chà, món này hợp tay con lắm đây! Mang ra Cầu Hóa An thử cần ngay đi con!',
      equipSuccess: 'Trang bị gọn gàng rồi! Chúc con hôm nay giật được mẻ cá khổng lồ nhé!',
      cantAfford:
        'Ví Xu hơi thiếu một chút rồi con ơi. Ra bến câu thêm vài con cá lớn hoặc giao đơn hàng là đủ ngay!',
      error: 'Khoan đã con, hình như có trục trặc nhỏ ở quầy thu ngân. Thử lại giúp bác nhé!',
    },
  },

  chu_tiem_threadbare: {
    id: 'chu_tiem_threadbare',
    name: 'Chị Ly',
    role: 'Nhà Thiết Kế · Tiệm Threadbare',
    location: 'Tiệm Thời Trang Threadbare · Phố Bắc',
    canvasAppearance: {
      skin: '#fbe0cb',
      hairColor: '#581c87',
      hairStyle: 'bob',
      shirtColor: '#ec4899',
      accentColor: '#fde047',
      bgColor: '#f7dff0',
      sceneBg: 'boutique',
      prop: 'tape',
      hat: 'beret',
      scarfColor: '#f472b6',
    },
    greetings: [
      [
        'Hello cưng! Tiệm Threadbare mới về thêm áo váy, giày bốt, mũ với kính đó!',
        'Cưng cứ lướt xem danh sách bên trái, thích món nào bấm trái tim để lưu vào Danh sách thích nha.',
      ],
    ],
    shopPanel: 'shop-fashion',
    shopReactions: {
      open: 'Cưng cứ chọn tóc, quần áo rồi thử thêm phụ kiện nhé. Kéo để xoay người, ưng cả bộ thì bấm Áp dụng nha!',
      buySuccess: 'Quá xuất sắc! Món này lên dáng cưng chắc chắn nổi bật nhất Quảng Trường Biên Hòa luôn!',
      cantAfford:
        'Món này hơi vượt ngân sách xíu rồi nè~ Làm thêm vài ca pha cà phê hay phụ bếp Cơm Gà là đủ liền!',
      error: 'Ủa khoan, máy quẹt thẻ tiệm chị đang chập chờn xíu, cưng bấm lại giúp chị nha!',
    },
  },

  chu_tiem_sofa: {
    id: 'chu_tiem_sofa',
    name: 'Anh Khoa',
    role: 'Kiến Trúc Sư · Nội Thất Sofa So Good',
    location: 'Nội Thất Sofa So Good · Phố Đông Bắc',
    canvasAppearance: {
      skin: '#f2caa8',
      hairColor: '#292524',
      hairStyle: 'parted',
      shirtColor: '#0f766e',
      accentColor: '#fcd34d',
      bgColor: '#d9ece2',
      sceneBg: 'studio',
      prop: 'blueprint',
      glasses: true,
    },
    greetings: [
      [
        'Chào bạn! Không gian căn hộ ấm cúng bắt đầu từ những món nội thất có gu đấy.',
        'Bên mình có đủ từ bộ sưu tập Góc Gen Z, capybara chill cho tới bàn ghế gỗ sồi Biên Hòa.',
      ],
    ],
    shopPanel: 'shop-furniture',
    shopReactions: {
      open: 'Cứ xem thoải mái bên trái nhé! Mua xong bạn về Khu Căn Hộ, bật chế độ Trang Trí là đặt được ngay.',
      buySuccess: 'Lựa chọn tinh tế lắm! Đặt món này vào góc phòng là chuẩn vibe cozy hết nấc!',
      cantAfford: 'Món này cần thêm chút Xu nữa bạn nhé. Gom thêm từ nông trại hoặc câu cá rồi ghé lại anh!',
      error: 'Kho hàng vừa báo lỗi nhẹ, bạn thử xác nhận lại đơn hàng nhé!',
    },
  },

  minh_quan_showroom: {
    id: 'minh_quan_showroom',
    name: 'Minh Quân',
    role: 'Tư Vấn Viên · Gara Bạc Hà',
    location: 'Showroom Mint Motors · Gara Bạc Hà',
    canvasAppearance: {
      skin: '#eec9a3',
      hairColor: '#1f1917',
      hairStyle: 'slick',
      shirtColor: '#1a293b',
      accentColor: '#c0392b',
      bgColor: '#d6effa',
      sceneBg: 'showroom',
      prop: 'tie_pin',
    },
    greetings: [
      [
        'Chào mừng anh/chị đến với Gara Bạc Hà Mint Motors! Em là Minh Quân, rất hân hạnh được tư vấn.',
        'Từ xe đạp dạo phố, tay ga cổ điển tới siêu xe thể thao đều có đủ. Chọn xong ra sân nhấn phím V để lái ngay nhé!',
      ],
    ],
    shopPanel: 'shop-vehicles',
    shopReactions: {
      open: 'Anh/chị có thể xoay xe 360° bên trái để ngắm từng đường nét! Nhớ tuân thủ đèn giao thông kẻo bị phạt 80 Xu nhé.',
      buySuccess:
        'Chúc mừng chủ nhân mới! Xe đã sẵn sàng trong gara — ra sân gara nhấn phím V để lăn bánh ngay thôi!',
      equipSuccess: 'Đã đổi chìa khóa xe sang chiếc bạn chọn! Lên đường thật phong cách nhé!',
      cantAfford:
        'Mẫu xe này hơi vượt tầm tài chính hiện tại một chút ạ. Mình cân nhắc mẫu vừa túi tiền hoặc cày thêm Xu nhé!',
      error: 'Hệ thống đăng kiểm gara vừa báo lỗi nhỏ, anh/chị thao tác lại giúp em nhé!',
    },
  },

  bac_sau_nong_trai: {
    id: 'bac_sau_nong_trai',
    name: 'Bác Sáu',
    role: 'Chủ Tiệm Nông Nghiệp Biên Hòa',
    location: 'Tiệm Nông Nghiệp Bác Sáu · Nông Trại',
    canvasAppearance: {
      skin: '#dfa97c',
      hairColor: '#94a3b8',
      hairStyle: 'short',
      shirtColor: '#8d5524',
      accentColor: '#4ade80',
      bgColor: '#fbe9b8',
      sceneBg: 'farm',
      prop: 'khan_ran',
      hat: 'conical',
      beard: true,
    },
    greetings: [
      [
        'Chào cháu! Hôm nay đất tơi nắng đẹp, gieo hạt hay thả thêm con giống đều rất hời đấy!',
        'Bác có đủ hạt giống, cây ăn trái, phân bón, lại còn thu mua nông sản giá cao theo cấp Nông Trại nữa.',
      ],
    ],
    shopPanel: 'farm-shop',
    shopReactions: {
      open: 'Cháu cần mua hạt giống, vật tư hay bán nông sản trong Kho Silo thì chọn tab bên trái nhé!',
      buySuccess:
        'Hạt giống loại tuyển đó cháu! Nhớ tưới nước đều đặn để thu được nông sản phẩm chất Vàng nhé!',
      sellSuccess: 'Nông sản tươi ngon quá trời! Tiền Xu bác đã chuyển thẳng vào ví cho cháu rồi đó!',
      cantAfford:
        'Ví Xu chưa đủ rồi cháu ơi! Thu hoạch thêm một lứa rau hoặc giao hợp đồng chợ là có lời ngay!',
      error: 'Sổ sách tiệm bác hơi trục trặc xíu, cháu bấm lại giúp bác nha!',
    },
  },

  boat_huong_hoa: {
    id: 'boat_huong_hoa',
    name: 'Cô Lan Sông Đồng Nai',
    role: 'Thương Lái · Ghe Hoa Thơm',
    location: 'Cảng Chợ Nổi · Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#f4cba7',
      hairColor: '#291c15',
      hairStyle: 'bun',
      shirtColor: '#db2777',
      accentColor: '#fbcfe8',
      bgColor: '#fbe4ef',
      sceneBg: 'harbor',
      prop: 'lotus',
      hat: 'conical',
      scarfColor: '#be185d',
    },
    greetings: [
      [
        'Thuyền hoa của cô mới cập bến Thung Lũng! Hôm nay cô thu mua Hoa Nhài, Oải Hương và trà hoa giá đột biến +40% đến +65% luôn đó!',
      ],
    ],
    shopPanel: 'farm-market',
    shopReactions: {
      open: 'Con có hoa thơm hay tinh dầu trong Kho Silo thì bán cho ghe cô liền kẻo hết giờ tàu rời bến nha!',
      sellSuccess: 'Hoa thơm ngát cả bến sông luôn! Cô trả giá hậu hĩnh xứng công con chăm sóc nè!',
      buySuccess: 'Gói hạt giống hoa quý này trồng bên Thung Lũng Hoa hợp thổ nhưỡng lắm đó con!',
      cantAfford:
        'Con chưa đủ Xu để lấy lô vật tư này rồi, bán bớt nông sản đang tăng giá ngay bên tab Giao Thương thử xem!',
    },
  },

  boat_nong_san: {
    id: 'boat_nong_san',
    name: 'Chú Tư Bến Cát',
    role: 'Thương Lái · Ghe Đặc Sản Bến Cát',
    location: 'Cảng Chợ Nổi · Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#d9a173',
      hairColor: '#1e293b',
      hairStyle: 'short',
      shirtColor: '#059669',
      accentColor: '#fde68a',
      bgColor: '#d9f6e8',
      sceneBg: 'harbor',
      prop: 'tea',
      hat: 'cap',
      scarfColor: '#047857',
    },
    greetings: [
      [
        'Ghe Bến Cát chào người anh em! Chú chuyên gom Trà Oolong, Cà Phê Robusta, Bưởi Tân Triều và hàng thủ công đi khắp miền Nam.',
      ],
    ],
    shopPanel: 'farm-market',
    shopReactions: {
      open: 'Đồ đặc sản Đồng Nai trên ghe chú hôm nay tăng giá mạnh lắm! Bấm bán hoặc chốt chuyến hàng lớn đi con!',
      sellSuccess: 'Tuyệt vời! Hàng chuẩn vị Đồng Nai thế này thương lái thành phố chuộng lắm!',
      buySuccess: 'Cầm chắc mấy giống trà cà phê này về trồng đi, thu hoạch xong nhớ ghé ghe chú nhé!',
      cantAfford: 'Khoan đã, ví Xu hơi hụt một chút rồi con! Bán vài mẻ hàng đột biến lấy vốn đã nha.',
    },
  },

  boat_co_khi: {
    id: 'boat_co_khi',
    name: 'Bác Hai Tàu Sắt',
    role: 'Thương Lái · Ghe Cơ Khí & Trợ Lý',
    location: 'Cảng Chợ Nổi · Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#cfa07a',
      hairColor: '#64748b',
      hairStyle: 'short',
      shirtColor: '#0284c7',
      accentColor: '#f59e0b',
      bgColor: '#d6ecfc',
      sceneBg: 'harbor',
      prop: 'wrench',
      hat: 'helmet',
      beard: true,
    },
    greetings: [
      [
        'Khà khà! Cần phụ tùng nâng cấp Máy Cày, Nhiên liệu sinh học hay Phiếu Hợp Đồng Trợ Lý thì gặp đúng ghe bác rồi!',
      ],
    ],
    shopPanel: 'farm-market',
    shopReactions: {
      open: 'Tàu sắt bác vừa chở đầy Linh Kiện Máy Cày và Chip Bù Nhìn AI, lại thu mua thêm lúa bắp thủy sản nữa!',
      sellSuccess: 'Hàng nông sản chắc tay lắm! Bác gom đủ chuyến xuôi dòng rồi, tiền trao tận tay nhé!',
      buySuccess: 'Đồ cơ khí chuẩn hãng! Về nâng cấp máy cày hoặc thuê thêm trợ lý cho nhàn tay nha!',
      cantAfford:
        'Món phụ tùng này hơi đắt xíu, thiếu Xu rồi cháu ơi. Giao thêm chuyến hàng lương thực là đủ liền!',
    },
  },

  boat_hoang_gia: {
    id: 'boat_hoang_gia',
    name: 'Thương Nhân Hải Đăng',
    role: 'Chủ Tàu · Thuyền Buôn Hoàng Gia',
    location: 'Cảng Chợ Nổi · Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#f3d2b3',
      hairColor: '#451a03',
      hairStyle: 'slick',
      shirtColor: '#7c2d12',
      accentColor: '#fbbf24',
      bgColor: '#fbe9b8',
      sceneBg: 'harbor',
      prop: 'gold_brocade',
      hat: 'crown',
      scarfColor: '#b45309',
    },
    greetings: [
      [
        'Kính chào chủ trang trại! Thuyền Buôn Hoàng Gia chỉ cập bến tìm những tuyệt phẩm thủ công tinh túy nhất với mức thưởng lên đến +65%!',
      ],
    ],
    shopPanel: 'farm-market',
    shopReactions: {
      open: 'Nếu trong kho có Nước Hoa Hồng, Trà Sen Hoàng Kim hay Mật Ong Hoàng Gia, ta sẵn sàng trả giá cao nhất bến!',
      sellSuccess: 'Thượng phẩm thật sự! Danh tiếng trang trại của bạn sẽ vang xa khắp thương cảng!',
      buySuccess: 'Chúc mừng giao dịch thuận lợi! Hãy dùng vật tư quý này để vươn tầm trang trại nhé.',
      cantAfford: 'Ngân khố hiện chưa đủ cho vật tư hoàng gia này rồi. Hãy xuất vài lô đặc sản trước nhé!',
    },
  },

  tho_ren_hang_ngoc: {
    id: 'tho_ren_hang_ngoc',
    name: 'Lão Thợ Rèn Bửu Long',
    role: 'Nghệ Nhân Lò Rèn Hang Ngọc',
    location: 'Trạm Cửa Hang Ngọc',
    canvasAppearance: {
      skin: '#d49b6e',
      hairColor: '#4d3b2e',
      hairStyle: 'short',
      shirtColor: '#332936',
      accentColor: '#f97316',
      bgColor: '#3b2420',
      sceneBg: 'forge',
      prop: 'forge_sparks',
      apronColor: '#7a4638',
      beard: true,
    },
    greetings: [
      [
        'Hừm! Muốn xuống sâu Hang Ngọc đấu Boss thì kiếm gỗ cùn không chịu nổi đâu. Thương, rìu, song đao, khiên, trượng, cung… lão rèn đủ cả.',
        'Quặng mang lên thì bán cho lão, hoặc để dành tôi luyện vũ khí. Trong hang gục là rơi mất nửa túi, biết dừng đúng lúc mới là thợ săn giỏi!',
      ],
    ],
    shopPanel: 'cave-shop',
    shopReactions: {
      open: 'Bếp lửa đang đỏ rực! Chọn một món bên trái, lão chỉ cho cách làm nó mạnh thêm.',
      buySuccess: 'Keng! Vũ khí và bình máu đã trao tay — xuống hang nhớ giữ nhịp né đòn nhé!',
      sellSuccess: 'Quặng sáng bóng chất lượng lắm! Lão thu hết, Xu đã bỏ gọn vào túi ngươi rồi.',
      equipSuccess: 'Món này hợp tay lắm! Vung một nhát là quái hang phải dè chừng!',
      cantAfford:
        'Chưa đủ Coin hoặc thiếu quặng rồi chiến binh trẻ! Vào tầng đầu đào thêm quặng mang ra đây.',
      error: 'Lửa lò rèn vừa chao nhẹ, thử thao tác lại xem sao nhé!',
    },
  },

  ba_dong_huyen_huyen: {
    id: 'ba_dong_huyen_huyen',
    name: 'Bà Đồng Mộng Điệp',
    role: 'Chủ Tiệm Huyền Huyễn',
    location: 'Trạm Cửa Hang Ngọc',
    canvasAppearance: {
      skin: '#e6b795',
      hairColor: '#cfc6e8',
      hairStyle: 'long',
      shirtColor: '#4b2a6b',
      accentColor: '#c084fc',
      bgColor: '#2b1b45',
      sceneBg: 'mystic',
      prop: 'crystal_ball',
      scarfColor: '#7e3fa8',
    },
    greetings: [
      [
        'Ngươi nghe thấy tiếng tinh thể gọi nên mới tìm tới đây, đúng không?',
        'Trong lều này toàn đồ lạ: cánh, hào quang, những thứ người ngoài phố không bán đâu.',
      ],
    ],
    shopPanel: 'shop-mystic',
    shopReactions: {
      open: 'Bấm vào hình là thấy ngay bóng mình khoác món đó. Ưng thì mang về, đừng hỏi ta lấy nó từ đâu.',
      buySuccess: 'Nó chọn ngươi rồi đấy. Mang theo cẩn thận nhé.',
      equipSuccess: 'Hợp lắm. Cả hang vừa sáng thêm một chút.',
      cantAfford: 'Chưa đủ Xu rồi. Xuống hang đào ít quặng, nó vẫn nằm đây chờ ngươi.',
      error: 'Quả cầu mờ mất rồi, thử lại lần nữa xem.',
    },
  },

  // ============================================================================
  // B. 10 ACTION / HELPER NPCS (Dialogue + Quick Action / Venue Minigame)
  // ============================================================================
  vo_su_thanh_son: {
    id: 'vo_su_thanh_son',
    name: 'Võ Sư Thanh Sơn',
    role: 'Chưởng Môn · Võ Đường Bửu Long',
    location: 'Đại Hội Võ Thuật · Võ Đường Bửu Long',
    canvasAppearance: {
      skin: '#e7bc90',
      hairColor: '#dce7d2',
      hairStyle: 'bun',
      shirtColor: '#46817e',
      accentColor: '#cfb37b',
      bgColor: '#d7e6e1',
      sceneBg: 'dojo',
      prop: 'sword_hilt',
      hat: 'topknot',
      beard: true,
    },
    greetings: [
      [
        'Khí thế khá lắm, hậu bối! Võ Đường Bửu Long truyền dạy bảy thức kiếm cho bất kỳ ai có lòng. Mỗi người chỉ mang theo bốn thức, chọn cho khéo.',
        'Chọn xong thì thử kiếm với Mộc Nhân, hoặc mời bằng hữu lên đài tỷ thí 1v1!',
      ],
    ],
    quickActions: [
      {
        id: 'open_martial',
        label: 'Chọn Chiêu & Tỷ Thí',
        icon: '⚔️',
        variant: 'reward',
        action: { type: 'martial-menu' },
      },
    ],
  },

  anh_sau_chu_quan: {
    id: 'anh_sau_chu_quan',
    name: 'Anh Sáu',
    role: 'Chủ Quán · Bếp Trưởng Cơm Gà 68',
    location: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    canvasAppearance: {
      skin: '#eec49c',
      hairColor: '#1f1612',
      hairStyle: 'short',
      shirtColor: '#f8fafc',
      accentColor: '#dc2626',
      bgColor: '#fce9bf',
      sceneBg: 'kitchen',
      prop: 'ladle',
      hat: 'chef',
      apronColor: '#dc2626',
    },
    greetings: [
      [
        'Cơm gà xối mỡ 68 Biên Hòa xin chào! Đùi gà góc tư da giòn rụm, thịt mềm mọng nước, xối mỡ nóng hổi 180°C ăn kèm cơm đỏ nghệ thơm phức nha em ơi!',
        'Trưa nay quán đông khách quá, em rảnh thì vào phụ anh xối mỡ kiếm thêm Xu và Danh tiếng nhé!',
      ],
    ],
    quickActions: [
      {
        id: 'comga_fryer',
        label: 'Vào Bếp Xối Mỡ Da Giòn',
        icon: '🍗',
        variant: 'reward',
        action: { type: 'venue-activity', venue: 'comga' },
      },
      {
        id: 'open_kitchen',
        label: 'Mở Bếp Nông Sản',
        icon: '🍳',
        variant: 'secondary',
        action: { type: 'panel', panel: 'kitchen' },
      },
    ],
  },

  kien_quan_ly: {
    id: 'kien_quan_ly',
    name: 'Kiên Quản Lý',
    role: 'Chủ & Quản Trị Cyber HNT',
    location: 'Cyber Game HNT Trảng Dài',
    canvasAppearance: {
      skin: '#f2ccb0',
      hairColor: '#0f172a',
      hairStyle: 'spiky',
      shirtColor: '#0284c7',
      accentColor: '#38bdf8',
      bgColor: '#162238',
      sceneBg: 'cyber',
      prop: 'none',
      headset: true,
    },
    greetings: [
      [
        'Chào mừng người anh em tới Cyber Game HNT Trảng Dài! Máy cấu hình Core i7, RTX 4070, màn 280Hz combat bao mượt.',
        'Nạp 50k tặng 20k, muốn ngồi máy VIP hay luyện phản xạ Esports thì chọn ngay bên dưới nhé!',
      ],
    ],
    quickActions: [
      {
        id: 'cyber_esports',
        label: 'Đấu Trường Phản Xạ 280Hz',
        icon: '🎯',
        variant: 'reward',
        action: { type: 'venue-activity', venue: 'cybernet' },
      },
      {
        id: 'cyber_pc',
        label: 'Mở Máy Trạm VIP',
        icon: '💻',
        variant: 'secondary',
        action: { type: 'panel', panel: 'cybernet' },
      },
    ],
  },

  tuan_quan_ly: {
    id: 'tuan_quan_ly',
    name: 'Anh Tuấn',
    role: 'Chủ & Quản Lý CLB Bida H2S',
    location: 'CLB Bida H2S Trảng Dài Biên Hòa',
    canvasAppearance: {
      skin: '#e9be98',
      hairColor: '#0f172a',
      hairStyle: 'parted',
      shirtColor: '#047857',
      accentColor: '#10b981',
      bgColor: '#c8eee0',
      sceneBg: 'bida',
      prop: 'cue_chalk',
    },
    greetings: [
      [
        'Chào mừng bạn đến với CLB Bida H2S Trảng Dài Biên Hòa! Toàn bộ bàn thi đấu chuẩn tournament quốc tế, băng cao su Đài Loan và vải nỉ Min cao cấp.',
        'Bạn có thể mở sảnh Bida Arena để tạo phòng đấu 1v1 với bạn bè hoặc luyện tập solo nhé!',
      ],
    ],
    quickActions: [
      {
        id: 'open_bida',
        label: 'Mở Sảnh Bida Arena',
        icon: '🎱',
        variant: 'reward',
        action: { type: 'panel', panel: 'bida' },
      },
    ],
  },

  thay_tan: {
    id: 'thay_tan',
    name: 'Thầy Tân',
    role: 'Giảng Viên DNTU',
    location: 'Đại Học Công Nghệ Đồng Nai (DNTU)',
    canvasAppearance: {
      skin: '#ecc29b',
      hairColor: '#1c1917',
      hairStyle: 'parted',
      shirtColor: '#1e3a8a',
      accentColor: '#fbbf24',
      bgColor: '#fae8c3',
      sceneBg: 'campus',
      prop: 'lanyard',
      glasses: true,
    },
    greetings: [
      [
        'Các em ơi các em lớn rồi mà! Cố gắng học tập, nghiên cứu và rèn luyện thật tốt tại DNTU nhé!',
        'Nếu em muốn thử sức với vòng Vấn Đáp Học Bổng Sinh Viên DNTU thì bấm vào nút bên dưới tham gia ngay!',
      ],
    ],
    quickActions: [
      {
        id: 'dntu_scholar',
        label: 'Vấn Đáp Học Bổng DNTU',
        icon: '🎓',
        variant: 'reward',
        action: { type: 'venue-activity', venue: 'university' },
      },
    ],
  },

  helper_waterer: {
    id: 'helper_waterer',
    name: 'Bé Út Tưới Tiêu',
    role: 'Trợ Lý Thủy Lợi Nông Trại',
    location: 'Nông Trại & Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#f5ccb0',
      hairColor: '#3f2718',
      hairStyle: 'ponytail',
      shirtColor: '#0284c7',
      accentColor: '#7dd3fc',
      bgColor: '#d7eefc',
      sceneBg: 'farm',
      prop: 'watering_can',
      hat: 'straw',
    },
    greetings: [
      [
        'Chào anh/chị chủ! Em đang đi kiểm tra từng luống đất — hễ thấy đất khô là em tưới ẩm liền để cây lớn nhanh gấp 1.5 lần đó ạ!',
      ],
    ],
    quickActions: [
      {
        id: 'manage_helpers_waterer',
        label: 'Quản Lý Đội Trợ Lý',
        icon: '💧',
        variant: 'primary',
        action: { type: 'panel', panel: 'farm-helpers' },
      },
    ],
  },

  helper_harvester: {
    id: 'helper_harvester',
    name: 'Anh Tư Thu Hoạch',
    role: 'Trợ Lý Mùa Vàng',
    location: 'Nông Trại & Thung Lũng Hoa',
    canvasAppearance: {
      skin: '#dfa77a',
      hairColor: '#292524',
      hairStyle: 'short',
      shirtColor: '#d97706',
      accentColor: '#fef08a',
      bgColor: '#fbe9b8',
      sceneBg: 'farm',
      prop: 'sickle',
      hat: 'conical',
    },
    greetings: [
      [
        'Mùa màng bội thu quá chủ trại ơi! Tôi hái nông sản chín rồi cất ngay ngắn vào Kho Silo, không để sót một trái nào đâu!',
      ],
    ],
    quickActions: [
      {
        id: 'manage_helpers_harvester',
        label: 'Quản Lý Đội Trợ Lý',
        icon: '🌾',
        variant: 'primary',
        action: { type: 'panel', panel: 'farm-helpers' },
      },
    ],
  },

  helper_rancher: {
    id: 'helper_rancher',
    name: 'Chú Năm Chăn Nuôi',
    role: 'Trợ Lý Trang Trại Vật Nuôi',
    location: 'Khu Chuồng Trại Nông Trang',
    canvasAppearance: {
      skin: '#d99e70',
      hairColor: '#6b7280',
      hairStyle: 'short',
      shirtColor: '#65a30d',
      accentColor: '#fde68a',
      bgColor: '#e4f5c8',
      sceneBg: 'farm',
      prop: 'milk_pail',
      hat: 'straw',
      beard: true,
    },
    greetings: [
      [
        'Mấy bé gà, bò, heo, dê hôm nay ngoan lắm! Chú vừa cho ăn no nê, vuốt ve sạch sẽ và gom hết trứng sữa vào Silo rồi.',
      ],
    ],
    quickActions: [
      {
        id: 'manage_helpers_rancher',
        label: 'Quản Lý Đội Trợ Lý',
        icon: '🐄',
        variant: 'primary',
        action: { type: 'panel', panel: 'farm-helpers' },
      },
    ],
  },

  helper_botanist: {
    id: 'helper_botanist',
    name: 'Cô Bảy Vườn Quả & Ong',
    role: 'Nghệ Nhân Vườn Cây & Mật Ong',
    location: 'Vườn Cây Ăn Trái & Trại Ong',
    canvasAppearance: {
      skin: '#efc29e',
      hairColor: '#451a03',
      hairStyle: 'bun',
      shirtColor: '#ea580c',
      accentColor: '#fde047',
      bgColor: '#fde7cd',
      sceneBg: 'farm',
      prop: 'honey_jar',
      hat: 'conical',
    },
    greetings: [
      [
        'Vườn bưởi sầu riêng thơm lừng, đàn ong lấy mật cũng chăm chỉ lắm cháu ơi! Cô giữ nguyên từng giọt Mật Ong Hoàng Gia cho trang trại mình đó.',
      ],
    ],
    quickActions: [
      {
        id: 'manage_helpers_botanist',
        label: 'Quản Lý Đội Trợ Lý',
        icon: '🍯',
        variant: 'primary',
        action: { type: 'panel', panel: 'farm-helpers' },
      },
    ],
  },

  ai_scarecrow: {
    id: 'ai_scarecrow',
    name: 'Bù Nhìn Trợ Lý AI',
    role: 'Trạm Điều Phối Thông Minh',
    location: 'Thung Lũng Hoa · Nông Trại 3.0',
    canvasAppearance: {
      skin: '#e5b567',
      hairColor: '#b45309',
      hairStyle: 'spiky',
      shirtColor: '#0ea5e9',
      accentColor: '#facc15',
      bgColor: '#d7eefc',
      sceneBg: 'farm',
      prop: 'none',
      hat: 'straw',
      archetype: 'scarecrow',
    },
    greetings: [
      [
        'Bíp~ Cảm biến mặt trời đang hoạt động tối ưu! Tôi giúp tưới, thu hoạch cây quý và cộng thêm % Phẩm Chất nông sản cho toàn trang trại.',
      ],
    ],
    quickActions: [
      {
        id: 'manage_helpers_scarecrow',
        label: 'Mở Trạm Bù Nhìn & Trợ Lý',
        icon: '🤖',
        variant: 'primary',
        action: { type: 'panel', panel: 'farm-helpers' },
      },
    ],
  },

  // ============================================================================
  // C. 6 STREET VENDORS IN TOWN (Keep server-authoritative talk text!)
  // ============================================================================
  vendor_0: {
    id: 'vendor_0',
    name: 'Cô Lan · Bánh mì',
    role: 'Xe Bánh Mì Nóng Giòn Biên Hòa',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#f2c8a2',
      hairColor: '#291c15',
      hairStyle: 'bun',
      shirtColor: '#c2410c',
      accentColor: '#fde68a',
      bgColor: '#fde7cd',
      sceneBg: 'street',
      prop: 'banh_mi',
      hat: 'conical',
      apronColor: '#fef3c7',
    },
    greetings: [['Cô đạp một vòng phố là bánh vừa thơm tới!']],
  },

  vendor_1: {
    id: 'vendor_1',
    name: 'Chú Tư · Cà phê',
    role: 'Xe Cà Phê Phin Dạo',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#d9a173',
      hairColor: '#334155',
      hairStyle: 'short',
      shirtColor: '#78350f',
      accentColor: '#f59e0b',
      bgColor: '#fbe9b8',
      sceneBg: 'street',
      prop: 'coffee_mug',
      hat: 'cap',
      scarfColor: '#92400e',
    },
    greetings: [['Chú vừa pha xong một mẻ cà phê phin thơm lừng đây!']],
  },

  vendor_2: {
    id: 'vendor_2',
    name: 'Dì Sáu · Trái cây',
    role: 'Xe Ổi Xoài Ngọt Biên Hòa',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#e6b892',
      hairColor: '#475569',
      hairStyle: 'bun',
      shirtColor: '#15803d',
      accentColor: '#bef264',
      bgColor: '#d7f4e0',
      sceneBg: 'street',
      prop: 'fruit',
      hat: 'conical',
    },
    greetings: [['Trái cây hôm nay dì lựa từ sớm đó con!']],
  },

  vendor_3: {
    id: 'vendor_3',
    name: 'Anh Bình · Kem',
    role: 'Xe Kem Chuông Leng Keng',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#f3cca8',
      hairColor: '#1e293b',
      hairStyle: 'spiky',
      shirtColor: '#0284c7',
      accentColor: '#f472b6',
      bgColor: '#d7eefc',
      sceneBg: 'street',
      prop: 'ice_cream',
      hat: 'cap',
    },
    greetings: [['Chuông xe leng keng là biết anh tới rồi!']],
  },

  vendor_4: {
    id: 'vendor_4',
    name: 'Cô Hạnh · Hoa',
    role: 'Xe Hoa Tươi Đồng Nai',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#f6d1b2',
      hairColor: '#3f2718',
      hairStyle: 'long',
      shirtColor: '#be185d',
      accentColor: '#fde047',
      bgColor: '#fbe4ef',
      sceneBg: 'street',
      prop: 'flowers',
      hat: 'conical',
    },
    greetings: [['Xe cô chở cúc vàng với vài bó hoa hồng tươi rực rỡ!']],
  },

  vendor_5: {
    id: 'vendor_5',
    name: 'Bác Năm · Bắp',
    role: 'Xe Bắp Luộc Nóng Hổi',
    location: 'Đường Phố Thị Trấn Biên Hòa',
    canvasAppearance: {
      skin: '#d99e70',
      hairColor: '#94a3b8',
      hairStyle: 'short',
      shirtColor: '#a16207',
      accentColor: '#fef08a',
      bgColor: '#fcf1bc',
      sceneBg: 'street',
      prop: 'corn',
      hat: 'straw',
      beard: true,
    },
    greetings: [['Bắp mới luộc còn thơm lắm con ơi!']],
  },

  // ============================================================================
  // D. 4 VIETPRODEV OFFICE NPCS
  // ============================================================================
  hai: {
    id: 'hai',
    name: 'Mr. Hải',
    role: 'Tech Lead / Mentor · VietProDev',
    location: 'Văn Phòng Công Nghệ VietProDev',
    defaultMood: 'sleepy',
    canvasAppearance: {
      skin: '#f8d0b0',
      hairColor: '#2b231d',
      hairStyle: 'parted',
      shirtColor: '#1e3a8a',
      accentColor: '#93c5fd',
      bgColor: '#dce5f0',
      sceneBg: 'office',
      prop: 'coffee_mug',
      glasses: true,
    },
    greetings: [['Các bạn nhớ viết test case kỹ nhé... bug production là sếp gõ đầu... khò khò... zzz...']],
  },

  tuan: {
    id: 'tuan',
    name: 'Hoàng Tuấn',
    role: 'Frontend Dev · VietProDev',
    location: 'Văn Phòng Công Nghệ VietProDev',
    defaultMood: 'sleepy',
    canvasAppearance: {
      skin: '#f8d0b0',
      hairColor: '#7c2d12',
      hairStyle: 'spiky',
      shirtColor: '#ec4899',
      accentColor: '#fbcfe8',
      bgColor: '#f7dfec',
      sceneBg: 'office',
      prop: 'lanyard',
    },
    greetings: [['Responsive trên mobile sao lại lệch 1px thế này... CSS flexbox ơi là flexbox... zzz...']],
  },

  nguyetque: {
    id: 'nguyetque',
    name: 'Nguyệt Quế',
    role: 'Backend Dev · VietProDev',
    location: 'Văn Phòng Công Nghệ VietProDev',
    defaultMood: 'sleepy',
    canvasAppearance: {
      skin: '#f8d0b0',
      hairColor: '#1e293b',
      hairStyle: 'long',
      shirtColor: '#10b981',
      accentColor: '#a7f3d0',
      bgColor: '#d1f2e3',
      sceneBg: 'office',
      prop: 'coffee_mug',
      glasses: true,
    },
    greetings: [['Viết xong 50 endpoint API rồi... mai mới deploy lên AWS... buồn ngủ quá... zzz...']],
  },

  lanh: {
    id: 'lanh',
    name: 'Phượng Lành',
    role: 'Intern Tester / QC · VietProDev',
    location: 'Văn Phòng Công Nghệ VietProDev',
    defaultMood: 'sleepy',
    canvasAppearance: {
      skin: '#f8d0b0',
      hairColor: '#b45309',
      hairStyle: 'bob',
      shirtColor: '#f59e0b',
      accentColor: '#fef08a',
      bgColor: '#fbe9b8',
      sceneBg: 'office',
      prop: 'lanyard',
    },
    greetings: [['Tìm ra 99 bugs rồi... dev cứ bảo "nó chạy tốt trên máy của anh"... zzz...']],
  },

  // ============================================================================
  // E. 5 DNTU CAMPUS NPCS
  // ============================================================================
  sv_minh_khang: {
    id: 'sv_minh_khang',
    name: 'Minh Khang',
    role: 'Thủ Khoa CNTT K22',
    location: 'Đại Học Công Nghệ Đồng Nai (DNTU)',
    canvasAppearance: {
      skin: '#f3cca8',
      hairColor: '#292524',
      hairStyle: 'spiky',
      shirtColor: '#dc2626',
      accentColor: '#fee2e2',
      bgColor: '#fae0e0',
      sceneBg: 'campus',
      prop: 'lanyard',
      glasses: true,
    },
    greetings: [
      [
        'Phòng máy Khu B và Trung tâm Tích hợp Khu G trang bị cấu hình khủng để chạy model AI, Cloud và IoT. Đồ án của tụi mình đang kết nối trực tiếp với server doanh nghiệp!',
      ],
    ],
  },

  sv_thuy_duong: {
    id: 'sv_thuy_duong',
    name: 'Thùy Dương',
    role: 'Sinh Viên Truyền Thông',
    location: 'Đại Học Công Nghệ Đồng Nai (DNTU)',
    canvasAppearance: {
      skin: '#fae0cb',
      hairColor: '#78350f',
      hairStyle: 'long',
      shirtColor: '#ea580c',
      accentColor: '#fed7aa',
      bgColor: '#fde7cd',
      sceneBg: 'campus',
      prop: 'lanyard',
    },
    greetings: [
      [
        'Khuôn viên DNTU xanh mướt, góc nào check-in cũng đẹp! Bọn mình chuẩn bị quay số mới cho kênh DNTU Media tại Trường Quay Khu A đấy!',
      ],
    ],
  },

  robot_dntu: {
    id: 'robot_dntu',
    name: 'DNTU-Bot v4.0',
    role: 'Robot Trợ Lý AI',
    location: 'Đại Học Công Nghệ Đồng Nai (DNTU)',
    canvasAppearance: {
      skin: '#e2e8f0',
      hairColor: '#38bdf8',
      hairStyle: 'short',
      shirtColor: '#0284c7',
      accentColor: '#38bdf8',
      bgColor: '#d7eefc',
      sceneBg: 'campus',
      prop: 'none',
      archetype: 'robot',
    },
    greetings: [
      [
        'Bíp bíp! Chào mừng bạn đến với 360 Campus DNTU! Thư viện có hơn 50,000 đầu sách, hệ thống thể thao đa năng và 25 ngành đào tạo đạt chuẩn kiểm định quốc gia!',
      ],
    ],
  },

  bao_ve_dntu: {
    id: 'bao_ve_dntu',
    name: 'Bác Bảo Vệ Năm',
    role: 'Bảo Vệ Cổng Chính DNTU',
    location: 'Cổng Chính Đại Học DNTU',
    canvasAppearance: {
      skin: '#dfa77a',
      hairColor: '#334155',
      hairStyle: 'short',
      shirtColor: '#0284c7',
      accentColor: '#fbbf24',
      bgColor: '#d7eefc',
      sceneBg: 'campus',
      prop: 'lanyard',
      hat: 'cap',
    },
    greetings: [
      [
        'Chào mừng các bạn sinh viên và phụ huynh đến với Đại học Công nghệ Đồng Nai! Nhớ đeo thẻ sinh viên và giữ gìn khuôn viên xanh sạch đẹp nhé!',
      ],
    ],
  },

  hlv_the_thao: {
    id: 'hlv_the_thao',
    name: 'HLV Tuấn Anh',
    role: 'HLV Thể Thao DNTU',
    location: 'Khu Thể Thao DNTU',
    canvasAppearance: {
      skin: '#e5b890',
      hairColor: '#1c1917',
      hairStyle: 'short',
      shirtColor: '#16a34a',
      accentColor: '#bbf7d0',
      bgColor: '#d8f4df',
      sceneBg: 'campus',
      prop: 'none',
      hat: 'headband',
    },
    greetings: [
      [
        'Sân bóng đá cỏ nhân tạo và sân bóng rổ DNTU vừa được nâng cấp chuẩn thi đấu sinh viên toàn quốc. Vào làm vài đường bóng đi bạn ơi!',
      ],
    ],
  },

  // ============================================================================
  // F. 4 CƠM GÀ 68 NPCS
  // ============================================================================
  chi_lan_bep_pho: {
    id: 'chi_lan_bep_pho',
    name: 'Chị Lan',
    role: 'Bếp Phó · Quầy Cơm',
    location: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    canvasAppearance: {
      skin: '#f4cba7',
      hairColor: '#291c15',
      hairStyle: 'bun',
      shirtColor: '#fef08a',
      accentColor: '#0f766e',
      bgColor: '#fcf1bc',
      sceneBg: 'kitchen',
      prop: 'ladle',
      apronColor: '#0f766e',
    },
    greetings: [
      [
        'Cơm đỏ nghệ vừa đảo tơi hạt, canh cải ngọt gừng tươi còn bốc khói nghi ngút! Em ghé quầy lấy thêm nước mắm tỏi ớt pha chuẩn vị Biên Hòa nhé!',
      ],
    ],
  },

  chu_ba_shipper: {
    id: 'chu_ba_shipper',
    name: 'Chú Ba Shipper',
    role: 'Giao Hàng Biên Hòa',
    location: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    canvasAppearance: {
      skin: '#dfa77a',
      hairColor: '#292524',
      hairStyle: 'short',
      shirtColor: '#16a34a',
      accentColor: '#dcfce7',
      bgColor: '#d8f4df',
      sceneBg: 'kitchen',
      prop: 'none',
      hat: 'helmet',
    },
    greetings: [
      [
        'Quán 68 trưa nào cũng nổ đơn ầm ầm! Chú đang chờ lấy 5 phần đùi góc tư da giòn giao gấp qua tiệm net Cyber HNT với ký túc xá DNTU nè!',
      ],
    ],
  },

  be_vy_sinh_vien: {
    id: 'be_vy_sinh_vien',
    name: 'Bé Vy',
    role: 'Sinh Viên DNTU',
    location: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    canvasAppearance: {
      skin: '#fbe0cb',
      hairColor: '#6b3416',
      hairStyle: 'ponytail',
      shirtColor: '#f59e0b',
      accentColor: '#fef3c7',
      bgColor: '#fbe9b8',
      sceneBg: 'kitchen',
      prop: 'lanyard',
    },
    greetings: [
      [
        'Tụi em tan học bên DNTU là kéo nhau qua quán 68 liền! Da gà giòn tan rộp rộp chấm xì dầu hành phi với đồ chua giòn ngọt ngon đỉnh chóp!',
      ],
    ],
  },

  ong_tu_khach_quen: {
    id: 'ong_tu_khach_quen',
    name: 'Ông Tư',
    role: 'Khách Quen Biên Hòa',
    location: 'Cơm Gà Xối Mỡ 68 Biên Hòa',
    canvasAppearance: {
      skin: '#e0b38d',
      hairColor: '#9ca3af',
      hairStyle: 'short',
      shirtColor: '#ece5d8',
      accentColor: '#b45309',
      bgColor: '#f2e8d9',
      sceneBg: 'kitchen',
      prop: 'tea',
      beard: true,
    },
    greetings: [
      [
        'Tôi ăn cơm gà nhà Anh Sáu từ hồi quán còn góc phố cũ. Chiều nắng Biên Hòa làm dĩa đùi góc tư, nhấp ly trà đá mát rượi là nhất đời!',
      ],
    ],
  },

  // ============================================================================
  // G. 2 BIDA H2S NPCS
  // ============================================================================
  minh_long_co_thu: {
    id: 'minh_long_co_thu',
    name: 'Minh Long',
    role: 'Cơ Thủ Hạng A Biên Hòa',
    location: 'CLB Bida H2S Trảng Dài Biên Hòa',
    canvasAppearance: {
      skin: '#eec49c',
      hairColor: '#334155',
      hairStyle: 'slick',
      shirtColor: '#ea580c',
      accentColor: '#fed7aa',
      bgColor: '#fde5cc',
      sceneBg: 'bida',
      prop: 'cue_chalk',
    },
    greetings: [
      [
        'Cơ Predator carbon của tôi đã mài sẵn đầu tẩy Kamui rồi! Ai muốn solo 8-Ball hay Carom 3 Băng thì tạo phòng vào so tài kiếm Xu giao lưu nào!',
      ],
    ],
  },

  huy_trong_tai: {
    id: 'huy_trong_tai',
    name: 'Trọng Tài Huy',
    role: 'Trọng Tài & Hướng Dẫn',
    location: 'CLB Bida H2S Trảng Dài Biên Hòa',
    canvasAppearance: {
      skin: '#f1c9a5',
      hairColor: '#1e293b',
      hairStyle: 'parted',
      shirtColor: '#0284c7',
      accentColor: '#bae6fd',
      bgColor: '#d7eefc',
      sceneBg: 'bida',
      prop: 'tie_pin',
      glasses: true,
    },
    greetings: [
      [
        'Luật thi đấu chuẩn: Ăn bi hợp lệ được đánh tiếp, bi cái vào lỗ (scratch) sẽ bị phạt nhường lượt! Hãy chọn bàn bida, nhấn E hoặc bấm nút Bida Arena để vào trận!',
      ],
    ],
  },

  // ============================================================================
  // H. 2 CYBERNET HNT NPCS
  // ============================================================================
  duy_ganh_team: {
    id: 'duy_ganh_team',
    name: 'Duy Gánh Team',
    role: 'Cao Thủ Thách Đấu LMHT',
    location: 'Cyber Game HNT Trảng Dài',
    canvasAppearance: {
      skin: '#f2ccb0',
      hairColor: '#475569',
      hairStyle: 'spiky',
      shirtColor: '#ef4444',
      accentColor: '#fecaca',
      bgColor: '#1f293d',
      sceneBg: 'cyber',
      prop: 'none',
      headset: true,
    },
    greetings: [
      [
        'Gank bot lẹ anh em ơi, penta kill đến nơi rồi! Máy ở Cyber HNT FPS 300 combat mượt không tụt một khung hình nào, leo rank sướng tay vãi!',
      ],
    ],
  },

  bao_staff: {
    id: 'bao_staff',
    name: 'Bảo Staff',
    role: 'Phục Vụ Nước & Mì Gói',
    location: 'Cyber Game HNT Trảng Dài',
    canvasAppearance: {
      skin: '#f3cca8',
      hairColor: '#1e293b',
      hairStyle: 'short',
      shirtColor: '#10b981',
      accentColor: '#a7f3d0',
      bgColor: '#152236',
      sceneBg: 'cyber',
      prop: 'coffee_mug',
      apronColor: '#065f46',
    },
    greetings: [
      [
        'Mì tôm xào bò 2 trứng ốp la và chai Sting dâu ướp lạnh của máy VIP 08 có liền đây ạ! Chúc các cơ thủ combat thắng trận nhé!',
      ],
    ],
  },

  // ============================================================================
  // I. 2 MARTIAL HALL DISCIPLES
  // ============================================================================
  martial_disciple_left: {
    id: 'martial_disciple_left',
    name: 'Đệ Tử Minh Triết',
    role: 'Môn Sinh Võ Đường Bửu Long',
    location: 'Đại Hội Võ Thuật · Võ Đường Bửu Long',
    canvasAppearance: {
      skin: '#e7bc90',
      hairColor: '#343a43',
      hairStyle: 'bun',
      shirtColor: '#46817e',
      accentColor: '#cfb37b',
      bgColor: '#d7e6e1',
      sceneBg: 'dojo',
      prop: 'sword_hilt',
      hat: 'topknot',
    },
    greetings: [
      [
        'Sư phụ Thanh Sơn nói: "Luyện kiếm cốt ở tĩnh tâm, ra chiêu dứt khoát nhưng chớ ham thắng thua."',
        'Bạn thử đứng trước Mộc Nhân bấm phím 1–4 để luyện combo thử xem, mượt tay lắm đó!',
      ],
    ],
  },

  martial_disciple_right: {
    id: 'martial_disciple_right',
    name: 'Đệ Tử Gia Bảo',
    role: 'Môn Sinh Võ Đường Bửu Long',
    location: 'Đại Hội Võ Thuật · Võ Đường Bửu Long',
    canvasAppearance: {
      skin: '#e7bc90',
      hairColor: '#343a43',
      hairStyle: 'bun',
      shirtColor: '#578e84',
      accentColor: '#cfb37b',
      bgColor: '#d7e6e1',
      sceneBg: 'dojo',
      prop: 'sword_hilt',
      hat: 'topknot',
    },
    greetings: [
      [
        'Nếu muốn tìm thêm Thần Kiếm mạnh hơn để tỷ thí, hãy ghé Trạm Cửa Hang Ngọc gặp Lão Thợ Rèn Bửu Long nhé!',
      ],
    ],
  },
};

export const ALL_NPCS: readonly NpcDefinition[] = Object.values(NPC_REGISTRY);

export function getNpcDefinition(id: string | null | undefined): NpcDefinition | null {
  if (!id) return null;
  return NPC_REGISTRY[id] ?? null;
}

export function getShopNpcForPanel(panel: NpcShopPanelId, activeBoatId?: string | null): NpcDefinition {
  if (panel === 'farm-market' && activeBoatId && NPC_REGISTRY[activeBoatId]) {
    return NPC_REGISTRY[activeBoatId]!;
  }
  const npcId = SHOP_PANEL_DEFAULT_NPC[panel];
  return NPC_REGISTRY[npcId]!;
}

const VENDOR_NAME_MAP: Array<[string, string]> = [
  ['Cô Lan', 'vendor_0'],
  ['Chú Tư', 'vendor_1'],
  ['Dì Sáu', 'vendor_2'],
  ['Anh Bình', 'vendor_3'],
  ['Cô Hạnh', 'vendor_4'],
  ['Bác Năm', 'vendor_5'],
];

export function findStreetVendorNpcIdByName(name: string): string {
  const found = VENDOR_NAME_MAP.find(([prefix]) => name.includes(prefix));
  return found ? found[1] : 'vendor_0';
}

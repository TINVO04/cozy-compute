import type { ValAgentId } from '@cozy/game-data';
import { useUi } from '../../../../lib/store';

export interface ValRadioLine {
  id: number;
  speaker: string;
  agent?: ValAgentId;
  isAnnouncer?: boolean;
  text: string;
  accent: string;
  expiresAt: number;
}

export type ValAgentVoiceTrigger =
  'lock_in' | 'round_start' | 'C' | 'Q' | 'E' | 'X' | 'kill' | 'ace' | 'clutch' | 'plant' | 'defuse';

export type ValAnnouncerVoiceTrigger =
  | 'buy_phase'
  | 'combat_start'
  | 'spike_planted'
  | 'last_player'
  | 'spike_defused'
  | 'flawless'
  | 'clutch'
  | 'ace'
  | 'round_win'
  | 'round_lose'
  | 'halftime'
  | 'victory'
  | 'defeat';

export interface ValVoiceSpeakOptions {
  priority?: boolean;
  enemy?: boolean;
  customText?: string;
}

interface VoiceProfile {
  speaker: string;
  pitch: number;
  rate: number;
  accent: string;
  preferFemale: boolean;
}

const AGENT_PROFILES: Record<ValAgentId, VoiceProfile> = {
  jett: {
    speaker: 'JETT',
    pitch: 1.25,
    rate: 1.16,
    accent: '#38bdf8',
    preferFemale: true,
  },
  phoenix: {
    speaker: 'PHOENIX',
    pitch: 1.02,
    rate: 1.12,
    accent: '#fb923c',
    preferFemale: false,
  },
  omen: {
    speaker: 'OMEN',
    pitch: 0.62,
    rate: 0.88,
    accent: '#a855f7',
    preferFemale: false,
  },
  sova: {
    speaker: 'SOVA',
    pitch: 0.86,
    rate: 0.96,
    accent: '#60a5fa',
    preferFemale: false,
  },
  sage: {
    speaker: 'SAGE',
    pitch: 1.14,
    rate: 0.98,
    accent: '#34d399',
    preferFemale: true,
  },
  reyna: {
    speaker: 'REYNA',
    pitch: 1.06,
    rate: 1.04,
    accent: '#c084fc',
    preferFemale: true,
  },
  brimstone: {
    speaker: 'BRIMSTONE',
    pitch: 0.74,
    rate: 0.96,
    accent: '#f97316',
    preferFemale: false,
  },
  chamber: {
    speaker: 'CHAMBER',
    pitch: 0.9,
    rate: 1.02,
    accent: '#eab308',
    preferFemale: false,
  },
};

const ANNOUNCER_PROFILE: VoiceProfile = {
  speaker: 'PROTOCOL',
  pitch: 0.92,
  rate: 1.05,
  accent: '#ff4655',
  preferFemale: false,
};

const AGENT_LINES: Record<ValAgentId, Record<ValAgentVoiceTrigger, readonly string[]>> = {
  jett: {
    lock_in: ['Cứ để tôi lo! Gió đã đổi chiều rồi!', 'Đứng sau lưng tôi, xem tốc độ thực sự là thế nào!'],
    round_start: [
      'Nhanh gọn thôi nào! Đừng để chúng kịp thở!',
      'Chuẩn bị chưa? Tôi mở đường trước đây!',
      'Vào vị trí nào, vòng này là của chúng ta!',
    ],
    C: ['Che tầm nhìn lại!', 'Bão mây phủ kín!', 'Khói lên rồi đây!'],
    Q: ['Lên cao nào!', 'Lướt gió lên!', 'Lấy độ cao đây!'],
    E: ['Vút qua nào!', 'Lướt gió!', 'Không bắt kịp tôi đâu!'],
    X: ['Xem đây! Bão Phi Tiêu!', 'Coi chừng này! Bão Phi Tiêu xuất kích!'],
    kill: ['Hạ một tên!', 'Quá chậm chạp!', 'Chính xác tuyệt đối!', 'Một mạng gọn gàng!'],
    ace: ['Quét sạch cả năm tên! Không ai theo kịp cơn gió này!', 'ACE! Quá dễ dàng cho tôi!'],
    clutch: ['Một chọi tất cả? Đúng sở trường rồi!', 'Đừng lo, tôi xử lý gọn cả vòng này!'],
    plant: ['Đang đặt Spike, giữ góc cho tôi!', 'Spike đang vào vị trí!'],
    defuse: ['Tôi đang gỡ Spike, yểm trợ đi!', 'Để tôi ngắt kíp nổ ngay đây!'],
  },
  phoenix: {
    lock_in: ['Ngồi yên mà xem siêu sao tỏa sáng nhé!', 'Nóng máy rồi đây! Chuẩn bị bùng cháy nào!'],
    round_start: [
      'Nhớ giữ nhịp nhé cả đội, tôi dẫn đầu đây!',
      'Ai cần máy sưởi nào? Ra trận thôi!',
      'Nhìn kỹ mà học hỏi nhé, vòng này cực cháy!',
    ],
    C: ['Dựng tường lửa lên!', 'Bức tường rực cháy!', 'Chặn góc bằng lửa đây!'],
    Q: ['Coi chừng mắt đấy!', 'Chớp lửa uốn góc đây!', 'Nhắm mắt lại nào!'],
    E: ['Nóng bỏng tay đấy!', 'Ném cầu dung nham!', 'Tránh ra kẻo bỏng!'],
    X: ['Trò đùa kết thúc rồi! Xông lên!', 'Bật chế độ bất tử! Xông thẳng vào!'],
    kill: ['Cháy khét lẹt luôn!', 'Hạ đẹp một tên!', 'Quá đỉnh đúng không?', 'Gục ngay lập tức!'],
    ace: ['Năm mạng trọn vẹn! Ai cản nổi ngọn lửa này đây!', 'ACE! Đưa cúp cho tôi đi!'],
    clutch: ['Áp lực càng cao tôi bắn càng cháy!', 'Bình tĩnh xem màn lật kèo kinh điển nhé!'],
    plant: ['Đang cắm Spike, giữ cánh cho tôi!', 'Đặt Spike nóng hổi đây!'],
    defuse: ['Đang gỡ Spike, đừng để chúng áp sát!', 'Gỡ kíp cực nhanh đây!'],
  },
  omen: {
    lock_in: [
      'Bóng tối đã gọi tên... Chúng không thể trốn thoát.',
      'Hãy lắng nghe nỗi sợ lan tỏa trong im lặng.',
    ],
    round_start: [
      'Đi trong bóng tối... tấn công lúc chúng ngờ vực nhất.',
      'Tâm trí chúng sẽ sớm hỗn loạn thôi.',
      'Khói sẽ che lấp mọi dấu vết của chúng ta.',
    ],
    C: ['Bước vào bóng tối...', 'Bóng đêm che lối...', 'Ẩn mình vào hư không...'],
    Q: ['Cướp lấy tầm nhìn của chúng!', 'Chìm vào cơn ác mộng đi!', 'Ám ảnh cận thị!'],
    E: ['Che mắt chúng lại!', 'Màn đêm buông xuống...', 'Phủ khói rỗng!'],
    X: ['Rải rác ra! Bóng tối ở khắp nơi!', 'Từ bóng đêm... ta đang đến gần!'],
    kill: ['Tan biến đi...', 'Một linh hồn nữa gục ngã.', 'Im lặng mãi mãi.', 'Quá dễ đoán.'],
    ace: ['Không còn một ai sống sót trong bóng tối.', 'ACE... Màn đêm nuốt trọn tất cả.'],
    clutch: ['Chỉ còn ta... và nỗi khiếp sợ của chúng.', 'Sự cô độc là vũ khí mạnh nhất.'],
    plant: ['Đang đặt Spike trong màn khói...', 'Spike sắp kích hoạt.'],
    defuse: ['Đang tắt ngọn lửa Spike...', 'Gỡ Spike, giữ im lặng và canh góc.'],
  },
  sova: {
    lock_in: ['Dù chúng ẩn nấp ở đâu, tôi cũng sẽ tìm ra!', 'Cung đã giương sẵn. Săn mồi thôi!'],
    round_start: [
      'Giữ bình tĩnh và tin vào trinh sát của tôi.',
      'Tập trung, thông tin chính là chìa khóa chiến thắng.',
      'Tôi sẽ soi sáng mọi góc khuất cho cả đội.',
    ],
    C: ['Phóng xung trinh sát!', 'Mắt cú đang quét phía trước!', 'Do thám khu vực!'],
    Q: ['Tên sốc điện xuất kích!', 'Bắn tên điện!', 'Giật tung góc nấp!'],
    E: ['Quét khu vực phía trước!', 'Phóng tên trinh sát!', 'Soi vị trí kẻ địch!'],
    X: ['Không nơi nào trốn thoát!', 'Cơn thịnh nộ của thợ săn!'],
    kill: ['Mục tiêu bị tiêu diệt.', 'Bắn chuẩn xác.', 'Một tên đã ngã xuống.', 'Săn gọn mục tiêu.'],
    ace: ['Cả năm mục tiêu đã bị hạ gục. Cuộc đi săn hoàn hảo!', 'ACE! Không một sai sót!'],
    clutch: ['Hít sâu, giữ tâm chuẩn. Tôi làm được!', 'Thợ săn không bao giờ chùn bước!'],
    plant: ['Đang đặt Spike, lập hàng phòng thủ!', 'Spike đang được triển khai.'],
    defuse: ['Đang gỡ Spike, che chắn cho tôi!', 'Gỡ kíp nổ ngay bây giờ.'],
  },
  sage: {
    lock_in: [
      'Tôi vừa là lá chắn, vừa là thanh kiếm của các bạn.',
      'Cân bằng sẽ được giữ vững. Hãy tin ở tôi.',
    ],
    round_start: [
      'Giữ đội hình chặt chẽ, tôi sẽ bảo vệ mọi người.',
      'Đừng vội vàng, kiên nhẫn sẽ mang lại chiến thắng.',
      'Chúng ta vững vàng như núi đá.',
    ],
    C: ['Dựng tường băng!', 'Tường băng phòng tuyến sẵn sàng!', 'Khóa chặt lối đi!'],
    Q: ['Làm chậm bước tiến của chúng!', 'Cầu băng đóng khu vực!', 'Khóa chân kẻ địch!'],
    E: ['Hồi phục sinh lực!', 'Chữa lành vết thương ngay đây!', 'Cầu hồi máu sẵn sàng!'],
    X: ['Nhiệm vụ của ngươi chưa kết thúc!', 'Trở lại chiến trường ngay đi!'],
    kill: ['Trật tự đã được lập lại.', 'Kẻ địch đã gục.', 'Một mối đe dọa đã bị xóa bỏ.', 'Chính xác.'],
    ace: ['Cả năm kẻ địch đã bị khuất phục. Tuyệt đối vững chắc!', 'ACE! Chiến thắng toàn diện!'],
    clutch: ['Giữ tâm tĩnh lặng, tôi sẽ kết thúc vòng này.', 'Vững vàng đến giây cuối cùng!'],
    plant: ['Đang đặt Spike, bảo vệ vòng ngoài!', 'Spike đang vào vị trí an toàn.'],
    defuse: ['Đang gỡ Spike, giữ chặt phòng tuyến!', 'Tôi đang vô hiệu hóa Spike.'],
  },
  reyna: {
    lock_in: [
      'Họ sẽ sợ hãi trước khi kịp nhìn thấy tôi.',
      'Những linh hồn yếu đuối kia... tất cả sẽ là của tôi.',
    ],
    round_start: [
      'Đừng cản đường tôi, cuộc săn hôm nay rất đẫm máu đấy.',
      'Hãy để chúng run rẩy trong bóng tối đi.',
      'Một vòng đấu mới, thêm nhiều linh hồn để thu hoạch.',
    ],
    C: ['Tước đoạt tầm nhìn!', 'Nhìn vào mắt hư không đi!', 'Ánh nhìn che lấp tất cả!'],
    Q: ['Hấp thụ linh hồn!', 'Sức mạnh đang tràn về!', 'Linh hồn ngươi là của tôi!'],
    E: ['Không chạm tới đâu!', 'Tan biến khỏi tầm ngắm!', 'Bất diệt trước mọi đòn đánh!'],
    X: ['Cuộc săn bắt đầu! Chúng sẽ phải cúi đầu!', 'Nữ Hoàng thức tỉnh! Không kẻ nào thoát nổi!'],
    kill: ['Quá dễ dàng.', 'Thêm một linh hồn nữa.', 'Thật yếu đuối.', 'Chẳng đáng bận tâm.'],
    ace: ['Cả năm linh hồn đều quỳ rạp dưới chân Nữ Hoàng!', 'ACE! Quá dễ dàng cho tôi!'],
    clutch: ['Chỉ cần mình tôi là đủ kết liễu tất cả.', 'Càng đông càng thú vị... bước ra đây nào!'],
    plant: ['Đang đặt Spike, giữ góc cho tôi.', 'Spike đã vào vị trí, chờ chúng mò tới.'],
    defuse: ['Đang gỡ Spike, đừng để ai làm phiền.', 'Để tôi dập tắt ngòi nổ này.'],
  },
  brimstone: {
    lock_in: ['Cứ để lão tướng chỉ huy trận này.', 'Mọi vệ tinh đã khóa mục tiêu. Lên đường thôi!'],
    round_start: [
      'Nghe lệnh đây cả đội, đánh chắc từng góc một!',
      'Giữ kỷ luật chiến thuật, thắng lợi nằm trong tay ta.',
      'Khói và hỏa lực đã sẵn sàng, tiến lên nào!',
    ],
    C: ['Thả trạm kích thích!', 'Tăng tốc hỏa lực tại đây!', 'Vào vùng kích thích nào cả đội!'],
    Q: ['Đạn cháy vào vị trí!', 'Đốt sạch góc nấp của chúng!', 'Lựu đạn cháy xuất kích!'],
    E: ['Khói không phủ đang rơi xuống!', 'Gọi khói quỹ đạo che góc!', 'Màn khói chiến thuật vào vị trí!'],
    X: ['Mở bầu trời ra! Không kích quỹ đạo!', 'Chuẩn bị hứng chịu cơn mưa lửa từ bầu trời!'],
    kill: ['Mục tiêu đã bị hạ.', 'Gọn gàng chuẩn chỉ.', 'Kinh nghiệm lên tiếng.', 'Một tên rời trận.'],
    ace: ['Năm mục tiêu bị xóa sổ! Bài học chiến thuật hoàn hảo!', 'ACE! Đừng bao giờ coi thường lão tướng!'],
    clutch: [
      'Bình tĩnh như thép, tôi sẽ đưa vòng này về nhà!',
      'Chưa kết thúc đâu, lão tướng vẫn còn đứng đây!',
    ],
    plant: ['Đang đặt Spike, lập vòng vây bảo vệ!', 'Spike sắp kích hoạt, giữ chắc chốt!'],
    defuse: ['Tôi đang gỡ Spike, yểm trợ toàn lực!', 'Đang ngắt kíp nổ, giữ chặt góc nhìn!'],
  },
  chamber: {
    lock_in: ['Trang bị hoàn hảo, mục tiêu rõ ràng.', 'Phong cách và độ chuẩn xác — đó mới là nghệ thuật.'],
    round_start: [
      'Đừng vội vàng, những cú bắn hoàn mỹ cần sự điềm tĩnh.',
      'Mọi góc bắn đã được tính toán kỹ lưỡng.',
      'Hãy thưởng thức màn trình diễn đẳng cấp nào.',
    ],
    C: ['Đặt bẫy cảnh giới.', 'Cảm biến đã khóa chặt hậu phương.', 'Không ai lẻn qua nổi mắt tôi đâu.'],
    Q: ['Đích thân tôi xử lý.', 'Vũ khí tinh xảo cho kẻ xứng tầm.', 'Súng lục vàng sẵn sàng khai hỏa.'],
    E: ['Tôi đi trước nhé!', 'Hẹn gặp ở vị trí an toàn!', 'Tạm biệt quý vị!'],
    X: ['Các người thích chơi đúng không? Chơi thôi!', 'Chiêm ngưỡng Tuyệt Tác của tôi đi!'],
    kill: ['Tuyệt tác!', 'Một phát bắn thanh lịch.', 'Hoàn mỹ không tì vết.', 'Đẳng cấp khác biệt.'],
    ace: ['Năm phát súng, năm kiệt tác! Khán giả vỗ tay nào!', 'ACE! Thật sự là một tuyệt tác!'],
    clutch: [
      'Một mình đối đầu tất cả? Thật hợp gu của tôi.',
      'Đừng lo, tôi luôn giữ lá bài tẩy cho phút chót.',
    ],
    plant: ['Đang đặt Spike, giữ sân khấu thật gọn gàng nhé.', 'Spike đang vào vị trí chuẩn xác.'],
    defuse: ['Đang gỡ Spike, cho tôi vài giây tỏa sáng.', 'Vô hiệu hóa gọn ghẽ ngay đây.'],
  },
};

const ENEMY_ULT_LINES: Record<ValAgentId, readonly string[]> = {
  jett: ['Tránh đường ra! Bão Phi Tiêu!', 'Coi chừng! Phi tiêu bão gió đang bay tới!'],
  phoenix: ['Trò đùa kết thúc rồi! Không còn đường thoát!', 'Hỏa thần tái sinh! Cẩn thận góc đẩy!'],
  omen: ['Rải rác ra! Bóng tối đang săn lùng các ngươi!', 'Hắn đã biến mất vào bóng đêm!'],
  sova: ['Không nơi nào trốn thoát! Tia Thợ Săn!', 'Cảnh báo! Cơn Thịnh Nộ Thợ Săn xuyên tường!'],
  sage: [
    'Ngươi sẽ không chết hôm nay! Địch vừa hồi sinh!',
    'Cảnh báo! Sage đối phương đã Hồi Sinh đồng đội!',
  ],
  reyna: ['Cuộc săn bắt đầu! Reyna địch đã hóa Nữ Hoàng!', 'Cảnh báo! Nữ Hoàng Reyna đang cuồng nộ!'],
  brimstone: [
    'Mở bầu trời ra! Tránh khỏi vùng Không Kích Quỹ Đạo!',
    'Cảnh báo! Laser quỹ đạo của Brimstone đang giáng xuống!',
  ],
  chamber: [
    'Các người thích chơi đúng không? Chơi thôi! Cẩn thận bắn tỉa Chamber!',
    'Cảnh báo! Chamber đối phương đã rút súng Tuyệt Tác!',
  ],
};

const ANNOUNCER_LINES: Record<ValAnnouncerVoiceTrigger, readonly string[]> = {
  buy_phase: [
    'Giai đoạn mua trang bị. Chuẩn bị vũ khí và kỹ năng!',
    'Cửa hàng đã mở. Hãy phối hợp kinh tế cùng đồng đội!',
  ],
  combat_start: ['Rào chắn đã hạ! Giao tranh bắt đầu!', 'Tất cả rào chắn mở khóa! Xuất kích!'],
  spike_planted: ['Cảnh báo! Spike đã được đặt!', 'Spike đã kích hoạt! 45 giây đếm ngược bắt đầu!'],
  last_player: [
    'Chỉ còn một đặc vụ cuối cùng sống sót!',
    'Đặc vụ cuối cùng trên sân — toàn bộ hy vọng đặt lên vai bạn!',
  ],
  spike_defused: ['Spike đã được gỡ bỏ thành công!', 'Ngòi nổ đã vô hiệu hóa! Phe Phòng Thủ chiến thắng!'],
  flawless: ['HOÀN HẢO! Không một đặc vụ nào bị hạ gục!', 'FLAWLESS! Chiến thắng áp đảo không tổn thất!'],
  clutch: ['CLUTCH! Pha xử lý lật kèo nghẹt thở!', 'ĐỈNH CAO CLUTCH! Giành lại vòng đấu từ thế hiểm nghèo!'],
  ace: ['ACE! Quét sạch toàn bộ năm đặc vụ đối phương!', 'SIÊU PHẨM ACE! Một mình hạ gục cả đội hình địch!'],
  round_win: ['Vòng đấu thuộc về đội của bạn!', 'Chiến thắng vòng đấu! Tiếp tục giữ đà!'],
  round_lose: ['Đối phương giành chiến thắng vòng này.', 'Vòng đấu thất bại. Chỉnh lại đội hình!'],
  halftime: [
    'ĐỔI BÊN! Bước sang hiệp hai — đổi vai Tấn Công và Phòng Thủ!',
    'Nửa trận đã qua! Đổi phe và làm mới kinh tế!',
  ],
  victory: [
    'CHIẾN THẮNG CHUNG CUỘC! Giao thức Biên Hòa hoàn thành xuất sắc!',
    'VICTORY! Đội hình của bạn đã chinh phục Ascent!',
  ],
  defeat: [
    'THẤT BẠI CHUNG CUỘC! Hẹn phục thù ở trận tiếp theo!',
    'DEFEAT! Tổng kết chiến thuật và trở lại mạnh mẽ hơn!',
  ],
};

const HIGH_PRIORITY_AGENT_TRIGGERS = new Set<ValAgentVoiceTrigger>(['X', 'ace', 'lock_in']);

const HIGH_PRIORITY_ANNOUNCER_TRIGGERS = new Set<ValAnnouncerVoiceTrigger>([
  'spike_planted',
  'spike_defused',
  'ace',
  'clutch',
  'flawless',
  'halftime',
  'victory',
  'defeat',
]);

const SUBTITLE_TTL_MS = 3800;
const MAX_SUBTITLE_LINES = 3;
const LOW_PRIORITY_DEBOUNCE_MS = 650;

class ValorantVoiceEngine {
  private enabled = true;
  private nextId = 1;
  private lines: ValRadioLine[] = [];
  private listeners = new Set<(lines: ValRadioLine[]) => void>();
  private variantCursor = new Map<string, number>();
  private lastLowPriorityAt = 0;
  private cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesBound = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.cancelSpeech();
    }
  }

  public subscribe(listener: (lines: ValRadioLine[]) => void): () => void {
    this.listeners.add(listener);
    this.pruneExpired(false);
    listener([...this.lines]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public speakAgent(
    agent: ValAgentId,
    trigger: ValAgentVoiceTrigger,
    optionsOrEnemy?: boolean | ValVoiceSpeakOptions,
  ): void {
    const options: ValVoiceSpeakOptions | undefined =
      typeof optionsOrEnemy === 'boolean' ? { enemy: optionsOrEnemy } : optionsOrEnemy;
    const isEnemy = Boolean(options?.enemy);
    const profile = AGENT_PROFILES[agent];
    const isPriority = options?.priority ?? (HIGH_PRIORITY_AGENT_TRIGGERS.has(trigger) || isEnemy);
    const now = Date.now();

    if (!isPriority && now - this.lastLowPriorityAt < LOW_PRIORITY_DEBOUNCE_MS) {
      return;
    }

    const pool = isEnemy && trigger === 'X' ? ENEMY_ULT_LINES[agent] : AGENT_LINES[agent][trigger];
    const text =
      options?.customText ?? this.pickVariant(`agent:${agent}:${trigger}:${isEnemy ? 'e' : 'a'}`, pool);
    if (!text) return;

    if (!isPriority) {
      this.lastLowPriorityAt = now;
    }

    this.pushRadioLine({
      speaker: isEnemy ? `${profile.speaker} · ĐỊCH` : profile.speaker,
      agent,
      isAnnouncer: false,
      text,
      accent: isEnemy ? '#ff4655' : profile.accent,
      now,
    });

    this.speakTts(text, profile, isPriority);
  }

  public speakAnnouncer(trigger: ValAnnouncerVoiceTrigger, options?: ValVoiceSpeakOptions): void {
    const isPriority = options?.priority ?? HIGH_PRIORITY_ANNOUNCER_TRIGGERS.has(trigger);
    const now = Date.now();

    if (!isPriority && now - this.lastLowPriorityAt < LOW_PRIORITY_DEBOUNCE_MS) {
      return;
    }

    const pool = ANNOUNCER_LINES[trigger];
    const text = options?.customText ?? this.pickVariant(`announcer:${trigger}`, pool);
    if (!text) return;

    if (!isPriority) {
      this.lastLowPriorityAt = now;
    }

    this.pushRadioLine({
      speaker: ANNOUNCER_PROFILE.speaker,
      isAnnouncer: true,
      text,
      accent: ANNOUNCER_PROFILE.accent,
      now,
    });

    this.speakTts(text, ANNOUNCER_PROFILE, isPriority);
  }

  public clear(): void {
    this.lines = [];
    this.lastLowPriorityAt = 0;
    if (this.cleanupTimer !== null) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.cancelSpeech();
    this.notify();
  }

  private pickVariant(key: string, pool: readonly string[]): string {
    if (pool.length === 0) return '';
    if (pool.length === 1) return pool[0] ?? '';
    const idx = this.variantCursor.get(key) ?? 0;
    this.variantCursor.set(key, (idx + 1) % pool.length);
    return pool[idx % pool.length] ?? pool[0] ?? '';
  }

  private pushRadioLine(entry: {
    speaker: string;
    agent?: ValAgentId;
    isAnnouncer: boolean;
    text: string;
    accent: string;
    now: number;
  }): void {
    const active = this.lines.filter((line) => line.expiresAt > entry.now);
    const nextLine: ValRadioLine = {
      id: this.nextId++,
      speaker: entry.speaker,
      agent: entry.agent,
      isAnnouncer: entry.isAnnouncer,
      text: entry.text,
      accent: entry.accent,
      expiresAt: entry.now + SUBTITLE_TTL_MS,
    };

    this.lines = [...active, nextLine].slice(-MAX_SUBTITLE_LINES);
    this.scheduleCleanup();
    this.notify();
  }

  private scheduleCleanup(): void {
    if (this.cleanupTimer !== null) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.lines.length === 0) return;

    const now = Date.now();
    const earliestExpiry = Math.min(...this.lines.map((line) => line.expiresAt));
    const delay = Math.max(80, earliestExpiry - now + 40);

    this.cleanupTimer = setTimeout(() => {
      this.cleanupTimer = null;
      this.pruneExpired(true);
    }, delay);
  }

  private pruneExpired(shouldNotify: boolean): void {
    const now = Date.now();
    const next = this.lines.filter((line) => line.expiresAt > now);
    if (next.length !== this.lines.length) {
      this.lines = next;
      if (shouldNotify) {
        this.notify();
      }
    }
    if (this.lines.length > 0) {
      this.scheduleCleanup();
    }
  }

  private notify(): void {
    const snapshot = [...this.lines];
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private isAudioMuted(): boolean {
    if (!this.enabled) return true;
    try {
      return useUi.getState().muted;
    } catch {
      return false;
    }
  }

  private getSpeechApi(): SpeechSynthesis | null {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return null;
    }
    return window.speechSynthesis;
  }

  private cancelSpeech(): void {
    const synth = this.getSpeechApi();
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      // Ignore browser TTS cancel errors
    }
  }

  private loadVoices(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
    try {
      if (!this.voicesBound && typeof synth.addEventListener === 'function') {
        this.voicesBound = true;
        synth.addEventListener('voiceschanged', () => {
          try {
            this.cachedVoices = synth.getVoices();
          } catch {
            // Ignore
          }
        });
      }
      const list = synth.getVoices();
      if (list.length > 0) {
        this.cachedVoices = list;
      }
      return this.cachedVoices;
    } catch {
      return [];
    }
  }

  private selectVoice(synth: SpeechSynthesis, preferFemale: boolean): SpeechSynthesisVoice | null {
    const voices = this.loadVoices(synth);
    if (voices.length === 0) return null;

    const viVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('vi'));
    if (viVoices.length > 0) {
      const genderHint = preferFemale ? /hoaimy|linh|mai|an\b|female|nữ/i : /namminh|minh|nam|male/i;
      const gendered = viVoices.find((v) => genderHint.test(v.name));
      if (gendered) return gendered;

      const natural = viVoices.find((v) => /natural|neural|google|online/i.test(v.name));
      return natural ?? viVoices[0] ?? null;
    }

    return voices.find((v) => v.default) ?? voices[0] ?? null;
  }

  private speakTts(text: string, profile: VoiceProfile, priority: boolean): void {
    if (this.isAudioMuted()) return;
    const synth = this.getSpeechApi();
    if (!synth) return;

    try {
      if (priority) {
        synth.cancel();
      } else if (synth.speaking && synth.pending) {
        // Avoid queueing stale low-priority backlog
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.pitch = profile.pitch;
      utter.rate = profile.rate;
      utter.volume = priority ? 0.92 : 0.78;

      const voice = this.selectVoice(synth, profile.preferFemale);
      if (voice) {
        utter.voice = voice;
        if (voice.lang) {
          utter.lang = voice.lang;
        }
      }

      synth.speak(utter);
    } catch {
      // Headless / unsupported browsers must never throw
    }
  }
}

export const valVoice = new ValorantVoiceEngine();

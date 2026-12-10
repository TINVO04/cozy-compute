import {
  BatteryCharging,
  Compass,
  FileText,
  Flashlight,
  KeyRound,
  MessageSquare,
  PhoneCall,
  Radio,
  RotateCcw,
  Settings,
  Signal,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  HORROR_CONFIG,
  HORROR_QUICK_CHATS,
  HORROR_STORY_LETTERS,
  type HorrorNotebookEntry,
  type HorrorQuickChatKind,
  type HorrorSnapshot,
} from '@cozy/game-data';

export type HorrorPhoneTab = 'messages' | 'notes' | 'radar' | 'tools';

export interface HorrorPhoneMessage {
  id: string;
  sender: string;
  role: string;
  timeLabel: string;
  body: string;
  tone: 'system' | 'sms' | 'call' | 'danger' | 'radio';
  accentHex?: string;
}

const FLOOR_LABELS: Record<number, string> = {
  1: 'Tầng 1 · Sảnh SIED & Pantry',
  2: 'Tầng 2 · Quản lý & Phòng học',
  3: 'Tầng 3 · Phòng Máy Chủ',
  4: 'Sân Thượng · Nhà Hàng Xóm',
};

const CAT_LABELS: Record<HorrorNotebookEntry['category'], string> = {
  email: 'Email nội bộ',
  clue: 'Manh mối mật mã',
  badge: 'Thẻ nhân viên',
  note: 'Lá thư & Ghi chú',
};

/**
 * Derives the live unified Phone Inbox (SMS, Uncle Ba calls, shift orders, Co-op radio pings)
 * strictly from authoritative `HorrorSnapshot` state — zero duplicated client state!
 */
export function buildHorrorPhoneMessages(snapshot: HorrorSnapshot | null): HorrorPhoneMessage[] {
  const list: HorrorPhoneMessage[] = [];
  if (!snapshot) return list;

  // 1. Live or logged Uncle Ba Exorcist Call (highest urgency on top!)
  if (snapshot.progress.uncleCallActive || snapshot.progress.sealDescentActive) {
    list.push({
      id: 'call_uncle_ba',
      sender: 'Chú Ba — Thầy Bùa',
      role: snapshot.progress.uncleCallActive ? '● ĐANG GỌI · SÓNG SÂN THƯỢNG' : 'CUỘC GỌI ĐẾN · VỪA NGHE',
      timeLabel: '02:23',
      body: '“Alô cháu à! Lá Bùa Cổ cháu cầm vừa phát khí rồi — ấn phong cũ ở NHÀ VỆ SINH TẦNG 2 đã vỡ! Muốn thoát ngay hãy nhảy sang nhà hàng xóm; còn muốn trừ tà vĩnh viễn hãy quay ngược xuống WC Tầng 2 dán bùa vào gương! Cẩn thận — nó biết cháu mang bùa nên đang CUỒNG NỘ truy lùng gắt gao!”',
      tone: 'call',
    });
  }

  // 2. Floor 2 Doppelgänger Plot Twist chilling system alert
  const doppelStage = snapshot.doppelganger?.stage;
  if (doppelStage === 'TWIST_REVEAL' || doppelStage === 'RESOLVED') {
    list.push({
      id: 'sms_doppel_twist_log',
      sender: 'Hệ thống Nội bộ VietProDev',
      role: 'CẢNH BÁO BẢO MẬT · TỰ ĐỘNG',
      timeLabel: '02:18',
      body: '⚠ Không tìm thấy lịch tăng ca của “Hoàng Tuấn” trong đêm nay. Tin nhắn gửi lúc 02:16 phát ra từ trạm phát nội bộ ở Phòng học Tầng 2 — không có thiết bị nào đăng nhập.',
      tone: 'danger',
    });
  }

  // 3. Floor 2 Doppelgänger Incoming SMS from Anh Hoàng Tuấn
  if (
    doppelStage === 'SMS_RECEIVED' ||
    doppelStage === 'CUTSCENE' ||
    doppelStage === 'INVESTIGATING' ||
    doppelStage === 'TWIST_REVEAL' ||
    doppelStage === 'RESOLVED'
  ) {
    list.push({
      id: 'sms_hoang_tuan_f2',
      sender: `${HORROR_CONFIG.doppelganger.employeeName} (${HORROR_CONFIG.doppelganger.employeeRole})`,
      role: 'TIN NHẮN NỘI BỘ · TẦNG 2',
      timeLabel: '02:16',
      body: `“${HORROR_CONFIG.doppelganger.smsText}”`,
      tone: 'sms',
    });
  }

  // 4. Co-op Live Radio Messages integrated straight into the phone inbox
  if (snapshot.pings && snapshot.pings.length > 0) {
    for (const ping of [...snapshot.pings].reverse()) {
      list.push({
        id: `radio_${ping.id}`,
        sender: ping.fromName,
        role: `BỘ ĐÀM TỔ ĐỘI · T${ping.floor}`,
        timeLabel: 'Vừa xong',
        body: ping.text,
        tone: 'radio',
        accentHex: ping.colorHex,
      });
    }
  }

  // 5. Initial Night-Shift Order SMS (always present from run start!)
  list.push({
    id: 'sms_shift_order',
    sender: 'Quản lý Trực Ca · VietProDev',
    role: 'LỆNH TRỰC CA ĐÊM · 02:14',
    timeLabel: '02:14',
    body: 'Hệ thống Server Tầng 3 vừa sập sự cố SEV-1. Bạn cầm theo điện thoại (bấm [F] bật đèn pin camera, [R] sạc pin dự phòng) lên Phòng cuối Tầng 3 xử lý giúp công ty nhé. Nhớ khóa chốt cửa [Q] nếu nghe tiếng động lạ!',
    tone: 'system',
  });

  return list;
}

export function PhoneOverlay({
  snapshot,
  entries,
  messages,
  activeTab,
  onTabChange,
  onToggleFlashlight,
  onReloadBattery,
  onAckUncleCall,
  onSendQuickChat,
  onUnstuck,
  onOpenSettings,
  onClose,
}: {
  snapshot: HorrorSnapshot | null;
  entries: HorrorNotebookEntry[];
  messages: HorrorPhoneMessage[];
  activeTab: HorrorPhoneTab;
  onTabChange: (tab: HorrorPhoneTab) => void;
  onToggleFlashlight: () => void;
  onReloadBattery: () => void;
  onAckUncleCall: () => void;
  onSendQuickChat: (kind: HorrorQuickChatKind) => void;
  onUnstuck: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  if (!snapshot) return null;

  const isCoop = Boolean(snapshot.lobby?.isCoop);
  const batteryPct = Math.round((snapshot.player.batteryRatio ?? 0) * 100);
  const flashlightOn = Boolean(snapshot.player.hasFlashlight && snapshot.player.flashlightOn);
  const uncleCallActive = Boolean(snapshot.progress.uncleCallActive);
  const lettersFound = snapshot.progress.lettersFound ?? 0;
  const lettersTotal = snapshot.progress.lettersTotal ?? HORROR_STORY_LETTERS.length;
  const cursedDown = snapshot.progress.cursedServersDown?.length ?? 0;
  const cursedTotal = snapshot.progress.cursedServersTotal ?? 3;
  const surgeState = snapshot.floor === 3 ? (snapshot.progress.redSurgeState ?? 'NONE') : 'NONE';
  const compass = snapshot.compass;
  const signalJammed =
    surgeState === 'ACTIVE' ||
    Boolean(snapshot.progress.sealDescentActive) ||
    compass?.state === 'INTERFERENCE';

  // Live relative needle rotation for integrated Radar/Compass app
  let needleDeg = 0;
  if (compass) {
    if (compass.state === 'INTERFERENCE') {
      needleDeg = (Date.now() * 0.6) % 360;
    } else if (compass.targetRoomId) {
      const worldAngle = Math.atan2(
        -(compass.targetX - snapshot.player.x),
        -(compass.targetZ - snapshot.player.z),
      );
      needleDeg = ((snapshot.player.yaw - worldAngle) * 180) / Math.PI;
    }
  }
  const compassSec = compass ? (compass.countdownMs / 1000).toFixed(1) : '0.0';

  return (
    <div
      className="horror-phone-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Điện thoại VietProDev"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`horror-phone-device ${uncleCallActive ? 'horror-phone-device--ringing' : ''}`}>
        {/* Physical titanium side buttons */}
        <span className="horror-phone-hw-btn horror-phone-hw-btn--vol-up" aria-hidden="true" />
        <span className="horror-phone-hw-btn horror-phone-hw-btn--vol-dn" aria-hidden="true" />
        <span className="horror-phone-hw-btn horror-phone-hw-btn--power" aria-hidden="true" />

        <div className="horror-phone-screen">
          {/* Dynamic Island & Status Bar */}
          <div className="horror-phone-statusbar">
            <span className="horror-phone-clock">02:14</span>
            <div className="horror-phone-island" aria-hidden="true">
              <span className="horror-phone-cam-lens" />
            </div>
            <span className="horror-phone-status-right">
              {signalJammed ? (
                <WifiOff size={13} color="#f87171" aria-label="Nhiễu sóng" />
              ) : (
                <Signal size={13} color="#7dd3fc" aria-label="Sóng 5G" />
              )}
              <span style={{ color: batteryPct < 20 ? '#f87171' : '#e2e8f0', fontWeight: 700 }}>
                {batteryPct}%
              </span>
            </span>
          </div>

          {/* Persistent Top Control Bar (Phone Flashlight + Power Bank + Close) */}
          <div className="horror-phone-quickbar">
            <button
              type="button"
              className={`horror-phone-chip ${flashlightOn ? 'horror-phone-chip--on' : ''}`}
              onClick={onToggleFlashlight}
              title="Bật/tắt đèn pin camera điện thoại [F]"
            >
              <Flashlight size={14} aria-hidden="true" />
              <span>{flashlightOn ? 'Đèn ĐT: BẬT' : 'Đèn ĐT: TẮT'}</span>
              <kbd>F</kbd>
            </button>

            <button
              type="button"
              className="horror-phone-chip"
              onClick={onReloadBattery}
              disabled={snapshot.player.spareBatteries <= 0}
              title="Sạc pin dự phòng [R]"
            >
              <BatteryCharging
                size={14}
                color={snapshot.player.spareBatteries > 0 ? '#fde047' : '#64748b'}
                aria-hidden="true"
              />
              <span>Pin ×{snapshot.player.spareBatteries}</span>
            </button>

            <button
              type="button"
              className="horror-phone-close"
              onClick={onClose}
              aria-label="Cất điện thoại"
              title="Cất điện thoại [P / Tab / Esc]"
            >
              <X size={15} />
            </button>
          </div>

          {/* Live Floor & Objective Sub-strip */}
          <div className="horror-phone-locbar">
            <span>{FLOOR_LABELS[snapshot.floor] ?? `Tầng ${snapshot.floor}`}</span>
            <span style={{ color: '#94a3b8' }}>Thế giới vẫn chuyển động</span>
          </div>

          {/* Scrollable Active App Viewport */}
          <div className="horror-phone-body">
            {activeTab === 'messages' ? (
              <div className="horror-phone-stack">
                {uncleCallActive ? (
                  <div className="horror-phone-call-card">
                    <div className="horror-phone-call-head">
                      <span className="horror-phone-call-avatar">
                        <PhoneCall size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="horror-phone-call-name">Chú Ba — Thầy Bùa</div>
                        <div className="horror-phone-call-sub">● ĐANG GỌI · SÓNG SÂN THƯỢNG</div>
                      </div>
                    </div>
                    <p className="horror-phone-call-text">
                      “Alô cháu à! <strong>Lá Bùa Cổ</strong> đã phát khí — hãy quay ngược xuống{' '}
                      <strong>WC Tầng 2</strong> dán bùa lên gương để trừ tà vĩnh viễn, hoặc{' '}
                      <strong>nhảy sang nhà hàng xóm</strong> để thoát thân ngay!”
                    </p>
                    <button
                      type="button"
                      className="horror-btn horror-btn--cyan"
                      style={{ width: '100%', padding: '7px 12px', fontSize: '0.78rem' }}
                      onClick={() => {
                        onAckUncleCall();
                        onClose();
                      }}
                    >
                      Đã rõ · Cất máy chạy tiếp!
                    </button>
                  </div>
                ) : null}

                {isCoop ? (
                  <div className="horror-phone-card">
                    <div className="horror-phone-card-title">
                      <Radio size={13} color="#38bdf8" aria-hidden="true" /> Bộ đàm nhanh tổ đội
                    </div>
                    <div className="horror-phone-radio-grid">
                      {HORROR_QUICK_CHATS.map((qc) => (
                        <button
                          key={qc.kind}
                          type="button"
                          className="horror-phone-radio-btn"
                          onClick={() => onSendQuickChat(qc.kind)}
                        >
                          <span>{qc.icon}</span>
                          <span>{qc.labelVi}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {messages
                  .filter((m) => !(uncleCallActive && m.id === 'call_uncle_ba'))
                  .map((m) => (
                    <article
                      key={m.id}
                      className={`horror-phone-msg horror-phone-msg--${m.tone}`}
                      style={m.accentHex ? { borderLeftColor: m.accentHex } : undefined}
                    >
                      <div className="horror-phone-msg-head">
                        <span className="horror-phone-msg-sender">{m.sender}</span>
                        <span className="horror-phone-msg-time">{m.timeLabel}</span>
                      </div>
                      <div className="horror-phone-msg-role">{m.role}</div>
                      <div className="horror-phone-msg-body">{m.body}</div>
                    </article>
                  ))}
              </div>
            ) : null}

            {activeTab === 'notes' ? (
              <div className="horror-phone-stack">
                <div className="horror-phone-card">
                  <div className="horror-phone-card-title">🎯 Nhiệm vụ hiện tại</div>
                  <div style={{ fontSize: '0.82rem', color: '#e2e8f0', lineHeight: 1.48 }}>
                    {snapshot.progress.objectiveVi}
                  </div>
                  <div className="horror-phone-meta-row">
                    <span>
                      📜 Lá thư cốt truyện:{' '}
                      <strong>
                        {lettersFound}/{lettersTotal}
                      </strong>
                    </span>
                    <span>
                      📂 Tài liệu đã lưu: <strong>{entries.length}</strong>
                    </span>
                  </div>
                </div>

                {entries.length === 0 ? (
                  <div className="horror-phone-empty">
                    Chưa thu thập tài liệu nào. Hãy đọc màn hình máy tính, đồng hồ, lịch bàn, nhật ký máy chủ
                    và các lá thư rơi rải rác trong tòa nhà.
                  </div>
                ) : (
                  entries.map((entry) => (
                    <article key={entry.id} className="horror-phone-note">
                      <div className="horror-phone-note-cat">{CAT_LABELS[entry.category]}</div>
                      <div className="horror-phone-note-title">{entry.title}</div>
                      <div className="horror-phone-note-body">{entry.body}</div>
                    </article>
                  ))
                )}
              </div>
            ) : null}

            {activeTab === 'radar' ? (
              <div className="horror-phone-stack">
                <div className="horror-phone-radar-card">
                  <div className="horror-phone-card-title">
                    <Compass size={14} color="#fbbf24" aria-hidden="true" /> Cảm biến La bàn &amp; Quỷ Mắt Đỏ
                  </div>
                  {snapshot.player.hasCompass || snapshot.floor === 3 ? (
                    <div className="horror-phone-radar-body">
                      <div className="horror-compass-dial" style={{ width: 64, height: 64 }}>
                        <span className="horror-compass-n">N</span>
                        <div
                          className="horror-compass-needle"
                          style={{
                            height: 44,
                            transform: `translate(-50%, -50%) rotate(${needleDeg}deg)`,
                          }}
                        />
                        <div className="horror-compass-center" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#fde68a' }}>
                          {compass?.state === 'INTERFERENCE'
                            ? 'NHIỄU TỪ TRƯỜNG'
                            : compass?.state === 'WARNING'
                              ? `QUỶ HIỆN SAU ${compassSec}s!`
                              : compass?.state === 'POUNDING'
                                ? `ĐANG ĐẬP CỬA (${compassSec}s)`
                                : compass?.state === 'HUNTING'
                                  ? 'QUỶ ĐANG LÙNG SỤC!'
                                  : 'ĐANG QUÉT · YÊN ẮNG'}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#cbd5e1', marginTop: 4 }}>
                          {compass?.targetRoomLabel
                            ? `Khu vực cảnh báo: ${compass.targetRoomLabel}`
                            : snapshot.floor < 3
                              ? 'La bàn đồng nằm trên bàn gỗ lớn ở Tầng 3.'
                              : 'Giữ chốt cửa [Q] ngay khi đồng hồ đếm ngược 5 giây.'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="horror-phone-empty" style={{ padding: '10px 0' }}>
                      Chưa kết nối La bàn đồng (tìm trên bàn gỗ Tầng 3 để cảnh báo vị trí Quỷ trước 5 giây).
                    </div>
                  )}
                </div>

                <div className="horror-phone-card">
                  <div className="horror-phone-card-title">
                    <Zap size={14} color="#f87171" aria-hidden="true" /> Trạng thái Tòa nhà
                  </div>
                  <div className="horror-phone-stat-list">
                    <div className="horror-phone-stat-row">
                      <span>Cầu dao điện Tầng 1</span>
                      <strong style={{ color: snapshot.progress.breakerOn ? '#4ade80' : '#f87171' }}>
                        {snapshot.progress.breakerOn ? 'ĐÃ BẬT' : 'MẤT ĐIỆN'}
                      </strong>
                    </div>
                    <div className="horror-phone-stat-row">
                      <span>Máy chủ bị ám Tầng 3</span>
                      <strong style={{ color: cursedDown >= cursedTotal ? '#4ade80' : '#fbbf24' }}>
                        {cursedDown}/{cursedTotal} đã ngắt
                      </strong>
                    </div>
                    <div className="horror-phone-stat-row">
                      <span>Cửa lên Sân Thượng</span>
                      <strong style={{ color: snapshot.progress.rooftopUnlocked ? '#4ade80' : '#94a3b8' }}>
                        {snapshot.progress.rooftopUnlocked ? 'ĐÃ MỞ KHÓA' : 'ĐANG KHÓA'}
                      </strong>
                    </div>
                  </div>
                </div>

                {isCoop && snapshot.teammates.length > 0 ? (
                  <div className="horror-phone-card">
                    <div className="horror-phone-card-title">👥 Vị trí Tổ đội</div>
                    <div className="horror-phone-stat-list">
                      {snapshot.teammates.map((m) => (
                        <div key={m.sessionId} className="horror-phone-stat-row">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className="horror-squad-dot" style={{ background: m.colorHex }} />
                            {m.displayName}
                          </span>
                          <strong>
                            {m.playerState === 'DOWNED'
                              ? '🆘 Gục ngã'
                              : m.escaped
                                ? '✓ Đã thoát'
                                : `Tầng ${m.floor}`}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeTab === 'tools' ? (
              <div className="horror-phone-stack">
                <div className="horror-phone-card">
                  <div className="horror-phone-card-title">
                    <Flashlight size={14} color="#38bdf8" aria-hidden="true" /> Đèn Pin Camera Điện Thoại
                  </div>
                  <div className="horror-phone-battery-row">
                    <span style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                      Pin điện thoại:{' '}
                      <strong style={{ color: batteryPct < 20 ? '#f87171' : '#7dd3fc' }}>
                        {batteryPct}%
                      </strong>
                    </span>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      Pin dự phòng: ×{snapshot.player.spareBatteries}
                    </span>
                  </div>
                  <div className="horror-bar" style={{ height: 7, margin: '8px 0 12px' }}>
                    <div
                      className={`horror-bar-fill ${batteryPct < 20 ? 'horror-bar-fill--low' : ''}`}
                      style={{ width: `${batteryPct}%` }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className={`horror-btn ${flashlightOn ? 'horror-btn--cyan' : ''}`}
                      style={{ padding: '8px 10px', fontSize: '0.78rem' }}
                      onClick={onToggleFlashlight}
                    >
                      <Flashlight size={14} /> {flashlightOn ? 'Tắt đèn [F]' : 'Bật đèn [F]'}
                    </button>
                    <button
                      type="button"
                      className="horror-btn"
                      style={{ padding: '8px 10px', fontSize: '0.78rem' }}
                      onClick={onReloadBattery}
                      disabled={snapshot.player.spareBatteries <= 0}
                    >
                      <BatteryCharging size={14} /> Sạc pin [R]
                    </button>
                  </div>
                </div>

                <div className="horror-phone-card">
                  <div className="horror-phone-card-title">🎒 Vật phẩm đang mang</div>
                  <div className="horror-phone-inv-grid">
                    <div className="horror-phone-inv-item horror-phone-inv-item--owned">
                      <Smartphone size={15} color="#38bdf8" />
                      <span>Điện thoại ({batteryPct}%)</span>
                    </div>
                    <div
                      className={`horror-phone-inv-item ${snapshot.player.hasFloor2Key || snapshot.player.hasStairKey ? 'horror-phone-inv-item--owned' : ''}`}
                    >
                      <KeyRound
                        size={15}
                        color={
                          snapshot.player.hasFloor2Key
                            ? '#38bdf8'
                            : snapshot.player.hasStairKey
                              ? '#fbbf24'
                              : '#475569'
                        }
                      />
                      <span>
                        {snapshot.player.hasFloor2Key
                          ? 'Chìa Tầng 3'
                          : snapshot.player.hasStairKey
                            ? 'Chìa Tầng 2'
                            : 'Chưa có chìa'}
                      </span>
                    </div>
                    <div
                      className={`horror-phone-inv-item ${snapshot.player.hasCompass ? 'horror-phone-inv-item--owned' : ''}`}
                    >
                      <Compass size={15} color={snapshot.player.hasCompass ? '#fcd34d' : '#475569'} />
                      <span>{snapshot.player.hasCompass ? 'La bàn đồng' : 'Chưa có la bàn'}</span>
                    </div>
                    <div
                      className={`horror-phone-inv-item ${snapshot.player.hasTalisman ? 'horror-phone-inv-item--owned' : ''}`}
                    >
                      <Sparkles size={15} color={snapshot.player.hasTalisman ? '#fde047' : '#475569'} />
                      <span>{snapshot.player.hasTalisman ? 'Lá Bùa Cổ' : 'Chưa có bùa'}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    className="horror-btn"
                    style={{ padding: '8px 10px', fontSize: '0.76rem' }}
                    onClick={() => {
                      onUnstuck();
                      onClose();
                    }}
                  >
                    <RotateCcw size={13} /> Gỡ kẹt vị trí
                  </button>
                  <button
                    type="button"
                    className="horror-btn"
                    style={{ padding: '8px 10px', fontSize: '0.76rem' }}
                    onClick={onOpenSettings}
                  >
                    <Settings size={13} /> Cài đặt [Esc]
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Smartphone Bottom App Dock (4 Core Tabs) */}
          <nav className="horror-phone-dock" aria-label="Ứng dụng điện thoại">
            <button
              type="button"
              className={`horror-phone-tab ${activeTab === 'messages' ? 'horror-phone-tab--active' : ''}`}
              onClick={() => onTabChange('messages')}
            >
              <MessageSquare size={17} aria-hidden="true" />
              <span>Tin nhắn</span>
              {messages.length > 0 ? <em className="horror-phone-tab-badge">{messages.length}</em> : null}
            </button>
            <button
              type="button"
              className={`horror-phone-tab ${activeTab === 'notes' ? 'horror-phone-tab--active' : ''}`}
              onClick={() => onTabChange('notes')}
            >
              <FileText size={17} aria-hidden="true" />
              <span>Hồ sơ</span>
              {entries.length > 0 ? <em className="horror-phone-tab-badge">{entries.length}</em> : null}
            </button>
            <button
              type="button"
              className={`horror-phone-tab ${activeTab === 'radar' ? 'horror-phone-tab--active' : ''}`}
              onClick={() => onTabChange('radar')}
            >
              <Compass size={17} aria-hidden="true" />
              <span>La bàn</span>
            </button>
            <button
              type="button"
              className={`horror-phone-tab ${activeTab === 'tools' ? 'horror-phone-tab--active' : ''}`}
              onClick={() => onTabChange('tools')}
            >
              <Smartphone size={17} aria-hidden="true" />
              <span>Tiện ích</span>
            </button>
          </nav>

          {/* Bottom gesture bar */}
          <div className="horror-phone-homebar" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

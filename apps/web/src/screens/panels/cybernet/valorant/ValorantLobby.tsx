import {
  VAL_AGENT_IDS,
  type ValAgentId,
  type ValGameMode,
  type ValLobbySummary,
  type ValMatchSnapshot,
  type ValTeam,
} from '@cozy/game-data';
import {
  ArrowLeftRight,
  Crosshair,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Swords,
  Target,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { AgentPortraitSvg } from './icons';

export interface ValorantLobbyProps {
  playerName: string;
  myId: string;
  onlineAvailable: boolean;
  lobbies: ValLobbySummary[];
  activeSnapshot: ValMatchSnapshot | null;
  onStartSolo: (mode: ValGameMode) => void;
  onCreateOnlineLobby: (mode: ValGameMode) => void;
  onJoinOnlineLobby: (matchId: string, preferredTeam?: ValTeam) => void;
  onRefreshLobbies: () => void;
  onSwitchTeam: (team: ValTeam) => void;
  onStartSelect: () => void;
  onLeaveLobby: () => void;
}

interface ModeCardMeta {
  mode: ValGameMode;
  title: string;
  badge: string;
  badgeClass?: 'is-teal' | 'is-gold';
  summary: string;
  footerLeft: string;
  footerRight: string;
}

const MODE_CARDS: readonly ModeCardMeta[] = [
  {
    mode: 'swiftplay_5v5',
    title: 'Đấu Thường 5v5 (Swiftplay)',
    badge: '5v5 SPIKE',
    summary:
      'Tấn công / Phòng thủ, Đặt & Gỡ Spike trên bản đồ Ascent. Tự động điền Bot chiến thuật, thắng trước 5 vòng, đổi bên sau Vòng 4.',
    footerLeft: 'Chạm 5 thắng',
    footerRight: 'Đổi bên Vòng 4',
  },
  {
    mode: 'duel_1v1',
    title: 'Đấu 1v1 Tactical (PvP / Bot Pro)',
    badge: '1v1 DUEL',
    badgeClass: 'is-teal',
    summary:
      'Đối đầu tay đôi căng thẳng tại Khu A + Đường Giữa Mid. Chọn Đặc Vụ, quản lý kinh tế 18 vũ khí, đặt và gỡ Spike.',
    footerLeft: 'Site A + Mid',
    footerRight: 'PvP hoặc Bot Pro',
  },
  {
    mode: 'coop_bots',
    title: 'Chơi Chung Co-op vs 5 Bot',
    badge: 'CO-OP TEAM',
    badgeClass: 'is-teal',
    summary:
      'Cả nhóm bạn trong CyberNet HNT cùng 1 đội hình phối hợp Khói Omen, Flash Phoenix, Tên Trinh Sát Sova đánh bại 5 Bot!',
    footerLeft: 'Tối đa 5 người',
    footerRight: 'Cùng Phe Tấn Công',
  },
  {
    mode: 'range',
    title: 'Phòng Tập The Range',
    badge: '9,000 CREDS',
    badgeClass: 'is-gold',
    summary:
      '9,000 Creds miễn phí không giới hạn! Tự do thử đủ 18 vũ khí chuẩn VALORANT (Vandal, Phantom, Operator, Marshal, Odin...) và 32 kỹ năng của 8 Đặc Vụ.',
    footerLeft: 'Đạn vô hạn',
    footerRight: '5 Bia Di Chuyển',
  },
];

function getModeLabel(mode: ValGameMode): string {
  switch (mode) {
    case 'swiftplay_5v5':
      return '5v5 Swiftplay';
    case 'duel_1v1':
      return '1v1 Tactical';
    case 'coop_bots':
      return 'Co-op vs 5 Bot';
    case 'range':
      return 'The Range';
  }
}

function getPreviewAgent(slotIdx: number, assigned: ValAgentId | null): ValAgentId {
  if (assigned) return assigned;
  return VAL_AGENT_IDS[slotIdx % VAL_AGENT_IDS.length] ?? 'jett';
}

export function ValorantLobby({
  playerName,
  myId,
  onlineAvailable,
  lobbies,
  activeSnapshot,
  onStartSolo,
  onCreateOnlineLobby,
  onJoinOnlineLobby,
  onRefreshLobbies,
  onSwitchTeam,
  onStartSelect,
  onLeaveLobby,
}: ValorantLobbyProps) {
  const [selectedMode, setSelectedMode] = useState<ValGameMode>('swiftplay_5v5');

  // Pre-game Multiplayer Lobby Room View
  if (activeSnapshot && activeSnapshot.phase === 'lobby') {
    const me = activeSnapshot.participants.find((p) => p.id === myId) ?? null;
    const isHost = activeSnapshot.hostId === myId;
    const teamCap = activeSnapshot.mode === 'duel_1v1' ? 1 : 5;
    const canSwitchTeam = activeSnapshot.mode === 'swiftplay_5v5' || activeSnapshot.mode === 'duel_1v1';
    const attackers = activeSnapshot.participants.filter((p) => p.team === 'attack');
    const defenders = activeSnapshot.participants.filter((p) => p.team === 'defense');
    const otherTeam: ValTeam = me?.team === 'attack' ? 'defense' : 'attack';

    return (
      <div className="val-lobby-screen" role="region" aria-label="Phòng Chờ VALORANT CyberNet">
        <div className="val-lobby-header">
          <div className="val-brand-lockup">
            <div className="val-brand-mark">V</div>
            <div>
              <div className="val-brand-kicker">PHÒNG CHỜ ONLINE · {getModeLabel(activeSnapshot.mode)}</div>
              <h3 className="val-brand-title">PHÒNG CỦA {activeSnapshot.hostName} · ASCENT</h3>
            </div>
          </div>

          <div className="val-header-meta">
            {canSwitchTeam && me ? (
              <button type="button" className="val-btn is-teal is-sm" onClick={() => onSwitchTeam(otherTeam)}>
                <ArrowLeftRight size={13} /> Đổi Sang {otherTeam === 'attack' ? 'Tấn Công' : 'Phòng Thủ'}
              </button>
            ) : null}
            <button type="button" className="val-btn is-ghost is-sm" onClick={onLeaveLobby}>
              <LogOut size={13} /> Rời Phòng
            </button>
          </div>
        </div>

        <div className="val-pregame-grid">
          <div className="val-team-box is-attack">
            <div className="val-team-box-head">
              <span style={{ color: '#ff4655', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Swords size={14} /> PHE TẤN CÔNG (ATTACK)
              </span>
              <span className="val-mono" style={{ color: '#9eb0ab' }}>
                {attackers.length} / {teamCap}
              </span>
            </div>
            {Array.from({ length: teamCap }).map((_, idx) => {
              const member = attackers[idx];
              if (!member) {
                return (
                  <div key={idx} className="val-roster-slot is-empty">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span className="val-roster-empty-badge">?</span>Ô trống #{idx + 1}
                    </span>
                    <span style={{ fontSize: 10 }}>Tự động điền Bot</span>
                  </div>
                );
              }
              return (
                <div key={member.id} className={`val-roster-slot ${member.id === myId ? 'is-me' : ''}`}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AgentPortraitSvg agent={getPreviewAgent(idx, member.agent)} size={24} />
                    <span>
                      {member.name}
                      {member.id === activeSnapshot.hostId ? ' ★' : ''}
                    </span>
                  </span>
                  <span style={{ fontSize: 10, color: '#00f5d4' }}>
                    {member.id === myId ? 'BẠN' : 'NGƯỜI CHƠI'}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="val-team-box is-defense">
            <div className="val-team-box-head">
              <span style={{ color: '#00f5d4', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Shield size={14} /> PHE PHÒNG THỦ (DEFENSE)
              </span>
              <span className="val-mono" style={{ color: '#9eb0ab' }}>
                {defenders.length} / {teamCap}
              </span>
            </div>
            {Array.from({ length: teamCap }).map((_, idx) => {
              const member = defenders[idx];
              if (!member) {
                return (
                  <div key={idx} className="val-roster-slot is-empty">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span className="val-roster-empty-badge">?</span>
                      {activeSnapshot.mode === 'coop_bots'
                        ? `Đội Bot Phòng Thủ #${idx + 1}`
                        : `Ô trống #${idx + 1}`}
                    </span>
                    <span style={{ fontSize: 10 }}>Bot Chiến Thuật</span>
                  </div>
                );
              }
              return (
                <div key={member.id} className={`val-roster-slot ${member.id === myId ? 'is-me' : ''}`}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AgentPortraitSvg agent={getPreviewAgent(idx, member.agent)} size={24} />
                    <span>
                      {member.name}
                      {member.id === activeSnapshot.hostId ? ' ★' : ''}
                    </span>
                  </span>
                  <span style={{ fontSize: 10, color: '#00f5d4' }}>
                    {member.id === myId ? 'BẠN' : 'NGƯỜI CHƠI'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="val-solo-launch-bar">
          <div className="val-solo-launch-copy">
            <strong>
              {isHost
                ? 'Chủ phòng sẵn sàng khai trận?'
                : `Đang chờ chủ phòng ${activeSnapshot.hostName} bắt đầu…`}
            </strong>
            <span>
              Bạn bè ngồi máy khác trong CyberNet HNT có thể thấy và bấm Vào Phòng ngay trong danh sách.
            </span>
          </div>
          {isHost ? (
            <button type="button" className="val-btn is-crimson" onClick={onStartSelect}>
              <Play size={14} /> Bắt Đầu Chọn Đặc Vụ
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  // Main Tactical Lobby & Room Browser
  const selectedMeta = MODE_CARDS.find((m) => m.mode === selectedMode) ?? MODE_CARDS[0]!;
  const canCreateOnline = onlineAvailable && selectedMode !== 'range';

  return (
    <div className="val-lobby-screen" role="region" aria-label="Sảnh Chính VALORANT Protocol 3D">
      {/* Top VALORANT Header */}
      <div className="val-lobby-header">
        <div className="val-brand-lockup">
          <div className="val-brand-mark">V</div>
          <div>
            <div className="val-brand-kicker">CYBER GAME HNT · ASCENT BIÊN HÒA</div>
            <h3 className="val-brand-title">VALORANT PROTOCOL 3D</h3>
          </div>
        </div>

        <div className="val-header-meta">
          <div className="val-lobby-agent-preview" aria-hidden="true">
            {VAL_AGENT_IDS.map((ag) => (
              <AgentPortraitSvg key={ag} agent={ag} size={24} />
            ))}
          </div>
          <div className="val-net-pill" style={{ color: '#ece8e1' }}>
            <Crosshair size={13} color="#ff4655" />
            <span>{playerName}</span>
          </div>
          <div className={`val-net-pill ${onlineAvailable ? 'is-online' : 'is-offline'}`}>
            <span className="val-net-dot" />
            {onlineAvailable ? (
              <>
                <Wifi size={12} /> LAN CYBERNET ONLINE
              </>
            ) : (
              <>
                <WifiOff size={12} /> CHẾ ĐỘ OFFLINE / CHƠI NGAY
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="val-lobby-grid">
        {/* Left: 4 Mode Cards + Solo Launch + Keybinds */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div className="val-section-label">
            CHỌN CHẾ ĐỘ CHIẾN ĐẤU <span>4 CHẾ ĐỘ</span>
          </div>

          <div className="val-mode-grid">
            {MODE_CARDS.map((card) => {
              const selected = selectedMode === card.mode;
              return (
                <button
                  key={card.mode}
                  type="button"
                  className={`val-mode-card ${selected ? 'is-selected' : ''}`}
                  onClick={() => setSelectedMode(card.mode)}
                >
                  <div className="val-mode-top">
                    <span className={`val-mode-badge ${card.badgeClass ?? ''}`}>{card.badge}</span>
                    {selected ? (
                      <span style={{ fontSize: 9.5, fontWeight: 900, color: '#ff4655' }}>ĐÃ CHỌN</span>
                    ) : null}
                  </div>
                  <h4>{card.title}</h4>
                  <p>{card.summary}</p>
                  <div className="val-mode-meta">
                    <span>{card.footerLeft}</span>
                    <span style={{ color: '#00f5d4' }}>{card.footerRight}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Primary Launch Bar */}
          <div className="val-solo-launch-bar">
            <div className="val-solo-launch-copy">
              <strong>{selectedMeta.title}</strong>
              <span>8 Đặc Vụ 3D · 32 Kỹ Năng · 18 Vũ Khí Chuẩn Riot · Đặt &amp; Gỡ Spike</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="val-btn is-crimson" onClick={() => onStartSolo(selectedMode)}>
                <Play size={14} /> Chơi Ngay Solo
              </button>
              {canCreateOnline ? (
                <button
                  type="button"
                  className="val-btn is-teal"
                  onClick={() => onCreateOnlineLobby(selectedMode)}
                >
                  <Plus size={14} /> Tạo Phòng Online
                </button>
              ) : null}
            </div>
          </div>

          {/* Tactical Controls Reference Strip */}
          <div className="val-controls-strip">
            <span className="val-key-chip">
              <kbd>WASD</kbd> Di chuyển
            </span>
            <span className="val-key-chip">
              <kbd>Shift</kbd> Đi êm
            </span>
            <span className="val-key-chip">
              <kbd>Ctrl</kbd> Ngồi
            </span>
            <span className="val-key-chip">
              <kbd>B</kbd> Kho vũ khí
            </span>
            <span className="val-key-chip">
              <kbd>C/Q/E/X</kbd> Kỹ năng
            </span>
            <span className="val-key-chip">
              <kbd>4 / F</kbd> Đặt/Gỡ Spike
            </span>
            <span className="val-key-chip">
              <kbd>Tab</kbd> Bảng điểm
            </span>
          </div>
        </div>

        {/* Right: Online CyberNet Room Browser OR Offline Instant Launch */}
        <div className="val-rooms-panel">
          <div className="val-section-label" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#ece8e1' }}>
              <Users size={13} color="#00f5d4" /> PHÒNG ONLINE CYBERNET HNT
            </span>
            {onlineAvailable ? (
              <button
                type="button"
                className="val-tool-btn"
                onClick={onRefreshLobbies}
                title="Làm mới danh sách phòng"
              >
                <RefreshCw size={11} /> Làm mới
              </button>
            ) : (
              <span>OFFLINE</span>
            )}
          </div>

          {onlineAvailable ? (
            <>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="val-btn is-crimson is-sm"
                  style={{ flex: 1 }}
                  onClick={() => onCreateOnlineLobby('duel_1v1')}
                >
                  <Plus size={12} /> Tạo Phòng 1v1
                </button>
                <button
                  type="button"
                  className="val-btn is-teal is-sm"
                  style={{ flex: 1 }}
                  onClick={() => onCreateOnlineLobby('coop_bots')}
                >
                  <Plus size={12} /> Tạo Co-op 5 Bot
                </button>
              </div>

              <div className="val-rooms-list">
                {lobbies.length === 0 ? (
                  <div className="val-empty-rooms">
                    <Target size={26} color="#768079" />
                    <strong style={{ color: '#ece8e1' }}>Chưa có phòng online nào đang mở</strong>
                    <span>
                      Bấm <strong>+ Tạo Phòng 1v1</strong> hoặc <strong>Co-op</strong> để rủ bạn ngồi máy kế
                      bên vào bắn chung ngay!
                    </span>
                  </div>
                ) : (
                  lobbies.map((room) => {
                    const joinable =
                      (room.phase === 'lobby' || room.phase === 'agent_select') &&
                      room.humanCount < room.maxHumans;
                    return (
                      <div key={room.matchId} className="val-room-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="val-mode-badge is-teal">{getModeLabel(room.mode)}</span>
                            <span className="val-room-title">{room.hostName}</span>
                          </div>
                          <div className="val-room-sub val-mono">
                            Người chơi: {room.humanCount}/{room.maxHumans} ·{' '}
                            {room.phase === 'lobby'
                              ? 'Đang chờ'
                              : room.phase === 'agent_select'
                                ? 'Đang chọn Đặc Vụ'
                                : `Vòng ${room.roundNumber} (${room.scoreAttack}-${room.scoreDefense})`}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="val-btn is-crimson is-sm"
                          disabled={!joinable}
                          onClick={() => onJoinOnlineLobby(room.matchId)}
                        >
                          {joinable ? 'Vào Phòng' : 'Đang Đấu'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1 }}>
              <div className="val-empty-rooms" style={{ flex: 'none', padding: '12px 10px' }}>
                <strong style={{ color: '#f5c542' }}>Chế độ Offline / Chơi Ngay</strong>
                <span>Máy chủ phòng net đang chạy cục bộ 60Hz — vào chiến ngay không cần chờ ghép trận!</span>
              </div>

              <button
                type="button"
                className="val-btn is-crimson"
                onClick={() => onStartSolo('swiftplay_5v5')}
              >
                <Swords size={14} /> Vào Trận 5v5 Ngay
              </button>
              <button type="button" className="val-btn is-teal" onClick={() => onStartSolo('duel_1v1')}>
                <Crosshair size={14} /> Đấu 1v1 Bot Pro
              </button>
              <button type="button" className="val-btn is-ghost" onClick={() => onStartSolo('range')}>
                <Target size={14} /> Phòng Tập 3D
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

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

const modes = [
  {
    mode: 'competitive_5v5',
    title: 'Thi đấu 5v5',
    badge: 'Chạm 13',
    summary:
      'Đổi bên sau vòng 12. Mỗi vòng có 30 giây mua đồ. Hòa 12–12, vòng tiếp theo quyết định trận đấu.',
  },
  {
    mode: 'swiftplay_5v5',
    title: 'Đấu nhanh 5v5',
    badge: 'Chạm 5',
    summary: 'Đổi bên sau vòng 4. Mỗi vòng có 15 giây mua đồ. Bot sẽ lấp các vị trí trống.',
  },
  {
    mode: 'duel_1v1',
    title: 'Đấu tay đôi',
    badge: '1v1',
    summary: 'Tranh khu A và Mid. Lối sang B đóng suốt trận. Thắng 5 vòng để kết thúc.',
  },
  {
    mode: 'coop_bots',
    title: 'Đồng đội',
    badge: 'vs 5 bot',
    summary: 'Rủ tối đa bốn người bạn cùng đội. Phối hợp chiếm mục tiêu và giữ khu vực sau khi đặt.',
  },
  {
    mode: 'range',
    title: 'Phòng tập 3D',
    badge: 'Tự do',
    summary: 'Thử kỹ năng với năm bia di chuyển. Bấm B để đổi trang bị bất cứ lúc nào.',
  },
] as const;
function getModeLabel(mode: ValGameMode) {
  return modes.find((m) => m.mode === mode)?.title;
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
  const [selectedMode, setSelectedMode] = useState<ValGameMode>('competitive_5v5');
  const [rooms, setRooms] = useState(false);

  // Pre-game Multiplayer Lobby Room View
  if (activeSnapshot && activeSnapshot.phase === 'lobby') {
    const me = activeSnapshot.participants.find((p) => p.id === myId) ?? null;
    const isHost = activeSnapshot.hostId === myId;
    const teamCap = activeSnapshot.mode === 'duel_1v1' ? 1 : 5;
    const canSwitchTeam =
      activeSnapshot.mode === 'competitive_5v5' ||
      activeSnapshot.mode === 'swiftplay_5v5' ||
      activeSnapshot.mode === 'duel_1v1';
    const attackers = activeSnapshot.participants.filter((p) => p.team === 'attack');
    const defenders = activeSnapshot.participants.filter((p) => p.team === 'defense');
    const otherTeam: ValTeam = me?.team === 'attack' ? 'defense' : 'attack';

    return (
      <div className="val-lobby-screen" role="region" aria-label="Phòng chờ CyberNet FPS CyberNet">
        <div className="val-lobby-header">
          <div className="val-brand-lockup">
            <div className="val-brand-mark">BG</div>
            <div>
              <div className="val-brand-kicker">PHÒNG CHỜ ONLINE · {getModeLabel(activeSnapshot.mode)}</div>
              <h3 className="val-brand-title">PHÒNG CỦA {activeSnapshot.hostName} · CYBERNET FPS</h3>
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

  const chosen = modes.find((m) => m.mode === selectedMode)!;
  return (
    <div className="harbor-lobby" role="region" aria-label="Sảnh chính CyberNet FPS">
      <header>
        <span>
          <Crosshair size={21} /> CYBERNET <b>/</b> BIÊN HÒA
        </span>
        <span>
          {onlineAvailable ? <Wifi size={16} /> : <WifiOff size={16} />}
          {playerName}
        </span>
      </header>
      <div className="harbor-layout">
        <section className="harbor-queue">
          <small>CHỌN CHẾ ĐỘ</small>
          {modes.map(({ mode, title, badge }) => (
            <button
              type="button"
              key={mode}
              aria-pressed={mode === selectedMode}
              autoFocus={mode === selectedMode}
              onClick={() => {
                setSelectedMode(mode);
                setRooms(false);
              }}
            >
              {title}
              <span>{badge}</span>
            </button>
          ))}
          <p>{chosen.summary}</p>
          <button type="button" className="harbor-start" onClick={() => onStartSolo(selectedMode)}>
            <Play size={17} fill="currentColor" /> {selectedMode === 'range' ? 'Vào tập' : 'Chơi với bot'}
          </button>
          {onlineAvailable && (
            <div className="harbor-online">
              {selectedMode !== 'range' && (
                <button
                  type="button"
                  className="val-btn is-teal"
                  onClick={() => onCreateOnlineLobby(selectedMode)}
                >
                  Tạo phòng
                </button>
              )}
              <button
                type="button"
                className="val-btn"
                aria-expanded={rooms}
                onClick={() => {
                  if (!rooms) onRefreshLobbies();
                  setRooms(!rooms);
                }}
              >
                {rooms ? 'Đóng' : 'Tìm phòng'} ({lobbies.length})
              </button>
            </div>
          )}
        </section>
        {onlineAvailable && rooms ? (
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
            ) : null}
          </div>
        ) : (
          <div className="harbor-title">
            <small>ĐẤU TRƯỜNG / 01</small>
            <h2>CYBERNET FPS</h2>
            <span>{selectedMode === 'duel_1v1' ? 'Site A  /  Mid' : 'Site A  /  Mid  /  Site B'}</span>
          </div>
        )}
      </div>
      <footer>
        <span>
          <kbd>WASD</kbd> Di chuyển
        </span>
        <span>
          <kbd>B</kbd> Mua đồ
        </span>
        <span>
          <kbd>4 / F</kbd> Đặt hoặc gỡ
        </span>
        <span>
          <kbd>M</kbd> Bản đồ
        </span>
        <span>
          <kbd>Tab</kbd> Điểm
        </span>
      </footer>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Headphones,
  Play,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  HorrorLeaderboardEntry,
  HorrorOpenLobbyInfo,
  HorrorSnapshot,
  HorrorVisualPreset,
} from '@cozy/game-data';
import { api } from '../../lib/api';

function formatMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function BriefingOverlay({
  isPreview,
  displayName,
  snapshot,
  visualPreset,
  onVisualPresetChange,
  reducedFlashing,
  onReducedFlashingChange,
  onToggleReady,
  onSwitchMode,
  onBegin,
  onExit,
}: {
  isPreview: boolean;
  displayName: string;
  snapshot: HorrorSnapshot | null;
  visualPreset: HorrorVisualPreset;
  onVisualPresetChange: (p: HorrorVisualPreset) => void;
  reducedFlashing: boolean;
  onReducedFlashingChange: (v: boolean) => void;
  onToggleReady: (ready: boolean) => void;
  onSwitchMode: (opts: { mode?: 'solo' | 'coop'; lobbyCode?: string; useParty?: boolean }) => void;
  onBegin: () => void;
  onExit: () => void;
}) {
  const isCoopRoom = Boolean(snapshot?.lobby.isCoop);
  const isHost = !snapshot || snapshot.mySessionId === snapshot.lobby.hostSessionId;
  const lobbyCode = snapshot?.lobby.lobbyCode ?? null;
  const playerCount = snapshot?.lobby.playerCount ?? 1;
  const maxPlayers = snapshot?.lobby.maxPlayers ?? 4;

  const [rightTab, setRightTab] = useState<'coop' | 'leaderboard'>(isCoopRoom ? 'coop' : 'coop');
  const [period, setPeriod] = useState<'weekly' | 'all'>('weekly');
  const [entries, setEntries] = useState<HorrorLeaderboardEntry[]>([]);
  const [loadingLb, setLoadingLb] = useState(false);

  const [openLobbies, setOpenLobbies] = useState<HorrorOpenLobbyInfo[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [hasParty, setHasParty] = useState(false);

  useEffect(() => {
    if (isCoopRoom) setRightTab('coop');
  }, [isCoopRoom]);

  useEffect(() => {
    if (isPreview) return;
    let alive = true;
    setLoadingLb(true);
    void api<{ entries: HorrorLeaderboardEntry[] }>(`/horror/leaderboard?period=${period}&limit=6`)
      .then((res) => {
        if (alive) setEntries(res.entries ?? []);
      })
      .catch(() => {
        if (alive) setEntries([]);
      })
      .finally(() => {
        if (alive) setLoadingLb(false);
      });
    return () => {
      alive = false;
    };
  }, [period, isPreview]);

  const refreshLobbies = () => {
    if (isPreview) return;
    void api<{ lobbies: HorrorOpenLobbyInfo[] }>('/horror/lobbies')
      .then((res) => setOpenLobbies(res.lobbies ?? []))
      .catch(() => setOpenLobbies([]));
    void api<{ id: string | null }>('/api/party')
      .then((res) => setHasParty(Boolean(res?.id)))
      .catch(() => setHasParty(false));
  };

  useEffect(() => {
    refreshLobbies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPreview, isCoopRoom]);

  const handleCopyCode = () => {
    if (!lobbyCode) return;
    void navigator.clipboard?.writeText(lobbyCode).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  // Build full 4-slot roster when inside a Co-op room
  const roster = isCoopRoom
    ? [
        {
          sessionId: snapshot?.mySessionId ?? 'me',
          displayName: `${displayName} (Bạn)`,
          colorHex: '#38bdf8',
          isHost,
          ready: Boolean(snapshot?.player.ready),
        },
        ...(snapshot?.teammates ?? []).map((t) => ({
          sessionId: t.sessionId,
          displayName: t.displayName,
          colorHex: t.colorHex,
          isHost: t.isHost,
          ready: t.ready,
        })),
      ]
    : [];

  return (
    <div className="horror-backdrop" role="dialog" aria-modal="true" aria-labelledby="horror-briefing-title">
      <div className="horror-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span className="horror-eyebrow">
            <ShieldAlert size={14} aria-hidden="true" />
            VietProDev Biên Hòa · 02:14 SA ·{' '}
            {isCoopRoom ? `Tổ Đội Co-op (${playerCount}/${maxPlayers})` : 'Sự Cố SEV-1'}
          </span>
          {!isPreview ? (
            <div className="horror-seg">
              <button
                type="button"
                className={!isCoopRoom ? 'active' : ''}
                onClick={() => {
                  if (isCoopRoom) onSwitchMode({ mode: 'solo' });
                }}
              >
                Chơi Đơn (1P)
              </button>
              <button
                type="button"
                className={isCoopRoom ? 'active' : ''}
                onClick={() => {
                  if (!isCoopRoom) onSwitchMode({ mode: 'coop' });
                }}
              >
                Co-op (1–4P)
              </button>
            </div>
          ) : null}
        </div>

        <h1 id="horror-briefing-title" className="horror-title">
          VietProDev — Ca Đêm {isCoopRoom ? '· Tổ Đội Co-op' : ''}
        </h1>
        <p className="horror-lead">
          {isCoopRoom
            ? 'Tối nay cả đội (1–4 người) phải lên Phòng cuối Tầng 3 sửa Server bị sập. Mới vào bạn chỉ có sẵn Điện thoại (kèm đèn pin camera & hộp thư) — tự nhặt từng món đồ, đọc lá thư bí ẩn và tiến lên Sân Thượng: nhảy qua nhà hàng xóm cầu cứu, HOẶC tìm Lá Bùa Cổ nghe cuộc gọi Chú Ba Thầy Bùa quay ngược xuống WC Tầng 2 phong ấn Quỷ Mắt Đỏ!'
            : 'Tối nay bạn phải lên Phòng cuối Tầng 3 sửa Server bị sập, nhưng từng tin nhắn và lá thư của Quỷ Mắt Đỏ dần phơi bày bí mật đen tối của công ty. Mới vào bạn có sẵn Điện thoại (đèn pin camera, tin nhắn, hồ sơ & la bàn) — sinh tồn đến Sân Thượng nhảy qua nhà hàng xóm cầu cứu, HOẶC tìm Lá Bùa Cổ nghe cuộc gọi Chú Ba quay ngược xuống WC Tầng 2 phong ấn nó vĩnh viễn!'}
        </p>

        <div className="horror-warning-box" role="note">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <AlertTriangle size={15} aria-hidden="true" />
            Cảnh báo nội dung kinh dị tâm lý
          </div>
          <div>
            Có các khoảnh khắc giật mình, bóng tối và đèn huỳnh quang nhấp nháy.{' '}
            <span style={{ color: '#bae6fd' }}>
              <Headphones size={13} style={{ verticalAlign: '-2px' }} /> Khuyên dùng tai nghe để nghe hướng
              bước chân 3D.
            </span>
          </div>
        </div>

        <div className="horror-grid-2">
          <div className="horror-section">
            <h3>Tùy chọn hiển thị &amp; An toàn</h3>
            <div className="horror-toggle-row">
              <div>
                <div style={{ fontWeight: 600 }}>Phong cách hình ảnh</div>
                <div style={{ fontSize: '0.73rem', color: '#94a3b8' }}>Đổi trực tiếp được khi đang chơi</div>
              </div>
              <div className="horror-seg">
                <button
                  type="button"
                  className={visualPreset === 'realistic' ? 'active' : ''}
                  onClick={() => onVisualPresetChange('realistic')}
                >
                  Hiện thực tối
                </button>
                <button
                  type="button"
                  className={visualPreset === 'ps1' ? 'active' : ''}
                  onClick={() => onVisualPresetChange('ps1')}
                >
                  PS1 Retro
                </button>
              </div>
            </div>

            <div className="horror-toggle-row">
              <div>
                <div style={{ fontWeight: 600 }}>Giảm chớp nháy (Safe Mode)</div>
                <div style={{ fontSize: '0.73rem', color: '#94a3b8' }}>Thay chớp sáng bằng tối dịu</div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={reducedFlashing}
                  onChange={(e) => onReducedFlashingChange(e.target.checked)}
                />
                <span>{reducedFlashing ? 'Bật' : 'Tắt'}</span>
              </label>
            </div>

            <div style={{ marginTop: 8, fontSize: '0.74rem', color: '#94a3b8', lineHeight: 1.5 }}>
              <strong>Điều khiển:</strong> WASD · Shift chạy · C cúi · <strong>F đèn pin điện thoại</strong> ·
              R sạc pin · <strong>P / Tab cầm điện thoại lên</strong> (Tin nhắn, Hồ sơ, La bàn) · E mở cửa /
              tương tác · <strong>Q chốt khóa cửa</strong> · 1–4 bộ đàm · Esc menu.
            </div>
          </div>

          <div className="horror-section">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <div className="horror-seg">
                <button
                  type="button"
                  className={rightTab === 'coop' ? 'active' : ''}
                  onClick={() => setRightTab('coop')}
                >
                  <Users size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                  Co-op 1–4P
                </button>
                <button
                  type="button"
                  className={rightTab === 'leaderboard' ? 'active' : ''}
                  onClick={() => setRightTab('leaderboard')}
                >
                  <Trophy size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                  Kỷ lục
                </button>
              </div>

              {rightTab === 'leaderboard' ? (
                <div className="horror-seg">
                  <button
                    type="button"
                    className={period === 'weekly' ? 'active' : ''}
                    onClick={() => setPeriod('weekly')}
                  >
                    Tuần
                  </button>
                  <button
                    type="button"
                    className={period === 'all' ? 'active' : ''}
                    onClick={() => setPeriod('all')}
                  >
                    Mọi lúc
                  </button>
                </div>
              ) : !isPreview ? (
                <button
                  type="button"
                  className="horror-btn"
                  style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                  onClick={refreshLobbies}
                  title="Làm mới danh sách phòng Co-op"
                >
                  <RefreshCw size={12} />
                </button>
              ) : null}
            </div>

            {rightTab === 'coop' ? (
              isCoopRoom ? (
                <div>
                  {lobbyCode ? (
                    <div className="horror-lobby-code-box">
                      <div>
                        <div style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase' }}>
                          Mã phòng Co-op (gửi cho bạn bè)
                        </div>
                        <div className="horror-lobby-code">{lobbyCode}</div>
                      </div>
                      <button
                        type="button"
                        className="horror-btn"
                        style={{
                          padding: '6px 11px',
                          fontSize: '0.76rem',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                        onClick={handleCopyCode}
                      >
                        {copied ? <Check size={14} color="#4ade80" /> : <Copy size={14} />}
                        {copied ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>
                  ) : null}

                  <div className="horror-squad-list">
                    {roster.map((m) => (
                      <div key={m.sessionId} className="horror-squad-slot">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span className="horror-squad-dot" style={{ background: m.colorHex }} />
                          <span
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {m.displayName}
                          </span>
                          {m.isHost ? <Crown size={13} color="#fbbf24" /> : null}
                        </span>
                        <span className={`horror-ready-pill ${m.ready ? '' : 'horror-ready-pill--wait'}`}>
                          {m.ready ? 'Sẵn sàng' : 'Đang chờ'}
                        </span>
                      </div>
                    ))}
                    {Array.from({ length: Math.max(0, maxPlayers - roster.length) }).map((_, idx) => (
                      <div key={`empty-${idx}`} className="horror-squad-slot horror-squad-slot--empty">
                        <span>Trống — Đang chờ đồng đội vào bằng mã {lobbyCode ?? '...'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="horror-btn horror-btn--cyan"
                      style={{ flex: 1, padding: '7px 10px', fontSize: '0.8rem' }}
                      disabled={isPreview}
                      onClick={() => onSwitchMode({ mode: 'coop' })}
                    >
                      <Users size={14} /> Tạo Phòng Co-op (4P)
                    </button>
                    {hasParty ? (
                      <button
                        type="button"
                        className="horror-btn"
                        style={{ padding: '7px 10px', fontSize: '0.8rem' }}
                        onClick={() => onSwitchMode({ useParty: true })}
                      >
                        Vào theo Tổ đội
                      </button>
                    ) : null}
                  </div>

                  <form
                    className="horror-code-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = joinCode.trim().toUpperCase();
                      if (clean.length >= 4 && !isPreview) {
                        onSwitchMode({ mode: 'coop', lobbyCode: clean });
                      }
                    }}
                  >
                    <input
                      type="text"
                      className="horror-code-input"
                      placeholder="NHẬP MÃ PHÒNG..."
                      maxLength={8}
                      value={joinCode}
                      disabled={isPreview}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    />
                    <button
                      type="submit"
                      className="horror-btn"
                      style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                      disabled={isPreview || joinCode.trim().length < 4}
                    >
                      Vào
                    </button>
                  </form>

                  {openLobbies.length > 0 ? (
                    <div className="horror-lb-list" style={{ maxHeight: 86 }}>
                      {openLobbies.map((lb) => (
                        <div
                          key={lb.roomKey}
                          className="horror-lb-row"
                          style={{ gridTemplateColumns: '1fr auto auto' }}
                        >
                          <span
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                          >
                            {lb.hostName} ({lb.lobbyCode})
                          </span>
                          <span style={{ fontSize: '0.74rem', color: '#7dd3fc' }}>
                            {lb.playerCount}/{lb.maxPlayers}
                          </span>
                          <button
                            type="button"
                            className="horror-btn"
                            style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                            onClick={() => onSwitchMode({ mode: 'coop', lobbyCode: lb.lobbyCode })}
                          >
                            Tham gia
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      Tạo phòng mới để nhận mã 6 ký tự mời tối đa 3 người bạn cùng thoát khỏi tòa nhà (+100 Xu
                      Đồng đội!).
                    </div>
                  )}
                </div>
              )
            ) : loadingLb ? (
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', padding: '12px 0' }}>
                Đang tải kỷ lục...
              </div>
            ) : entries.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', padding: '12px 0' }}>
                Chưa có ai thoát khỏi Ca Đêm trong bảng này. Hãy là người đầu tiên!
              </div>
            ) : (
              <div className="horror-lb-list">
                {entries.map((row) => (
                  <div key={`${row.userId}-${row.rank}`} className="horror-lb-row">
                    <span className="horror-lb-rank">#{row.rank}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {row.displayName}
                      {row.partySize && row.partySize > 1 ? ` (${row.partySize}P)` : ''}
                    </span>
                    <span className="horror-lb-time">{formatMs(row.clearMs)}</span>
                    <span className="horror-lb-catches">{row.caughtCount} bắt</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="horror-btn-row">
          <button type="button" className="horror-btn" onClick={onExit}>
            Quay về thị trấn
          </button>

          {isCoopRoom && !isHost ? (
            <button
              type="button"
              className={`horror-btn ${snapshot?.player.ready ? 'horror-btn--cyan' : 'horror-btn--primary'}`}
              onClick={() => onToggleReady(!snapshot?.player.ready)}
            >
              <Check size={16} aria-hidden="true" />
              {snapshot?.player.ready ? 'Đã Sẵn Sàng (Chờ đội trưởng...)' : 'Bấm Sẵn Sàng'}
            </button>
          ) : (
            <button type="button" className="horror-btn horror-btn--primary" onClick={onBegin}>
              <Play size={16} aria-hidden="true" />
              {isCoopRoom ? `Bắt đầu Ca Đêm (${playerCount}/${maxPlayers} người)` : 'Bắt đầu Ca Đêm'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

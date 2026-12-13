import { VAL_AGENTS, type ValMatchSnapshot, type ValParticipantState, type ValTeam } from '@cozy/game-data';
import { Award, LogOut, RotateCcw, Skull, X } from 'lucide-react';
import { AgentPortraitSvg, WeaponSilhouetteSvg } from './icons';

export interface ValorantScoreboardProps {
  snapshot: ValMatchSnapshot;
  myId: string;
  mode: 'tab' | 'match_end';
  onRematch?: () => void;
  onReturnLobby?: () => void;
  onClose?: () => void;
}

function sortRoster(list: ValParticipantState[]): ValParticipantState[] {
  return [...list].sort((a, b) => {
    if (b.kills !== a.kills) return b.kills - a.kills;
    if (b.damageDealt !== a.damageDealt) return b.damageDealt - a.damageDealt;
    return a.deaths - b.deaths;
  });
}

function getHsRate(p: ValParticipantState): number {
  if (p.kills <= 0) return 0;
  return Math.round((p.headshots / p.kills) * 100);
}

function TeamTable({
  team,
  players,
  myId,
  showLiveStatus,
}: {
  team: ValTeam;
  players: ValParticipantState[];
  myId: string;
  showLiveStatus: boolean;
}) {
  const isAtk = team === 'attack';
  return (
    <div>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 900,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: isAtk ? '#ff4655' : '#00f5d4',
          marginBottom: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>{isAtk ? 'PHE TẤN CÔNG (ATTACK)' : 'PHE PHÒNG THỦ (DEFENSE)'}</span>
        <span>{players.length} ĐẶC VỤ</span>
      </div>

      <table className="val-sb-table">
        <thead>
          <tr>
            <th>Đặc Vụ &amp; Tên</th>
            <th>Chiêu Cuối</th>
            <th>K / D / A</th>
            <th>HS</th>
            <th>Trang Bị</th>
            <th>Creds</th>
            {showLiveStatus ? <th>Trạng Thái</th> : <th>Sát Thương</th>}
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const agent = p.agent ?? 'jett';
            const spec = VAL_AGENTS[agent];
            const ultReady = p.ultPoints >= p.ultMax;
            const equippedWeapon = p.primary ?? p.secondary;
            return (
              <tr
                key={p.id}
                className={`val-sb-row ${p.id === myId ? 'is-me' : ''} ${!p.alive && showLiveStatus ? 'is-dead' : ''}`}
              >
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AgentPortraitSvg agent={agent} size={26} />
                    <div>
                      <div style={{ fontWeight: 900, color: p.id === myId ? '#f5c542' : '#ffffff' }}>
                        {p.name}
                        {p.id === myId ? ' (BẠN)' : ''}
                      </div>
                      <div style={{ fontSize: 9.5, color: spec.palette.accent }}>{spec.name}</div>
                    </div>
                  </div>
                </td>
                <td className="val-mono">
                  {ultReady ? (
                    <span
                      style={{
                        color: '#0f1923',
                        background: '#f5c542',
                        padding: '1px 6px',
                        fontSize: 9.5,
                        fontWeight: 900,
                      }}
                    >
                      SẴN SÀNG
                    </span>
                  ) : (
                    <span style={{ color: '#9eb0ab' }}>
                      {p.ultPoints}/{p.ultMax}
                    </span>
                  )}
                </td>
                <td className="val-mono" style={{ fontWeight: 900, color: '#ffffff' }}>
                  {p.kills} / {p.deaths} / {p.assists}
                </td>
                <td className="val-mono" style={{ color: '#f5c542' }}>
                  {p.headshots} ({getHsRate(p)}%)
                </td>
                <td>
                  <WeaponSilhouetteSvg
                    weapon={equippedWeapon}
                    width={46}
                    height={16}
                    color={p.alive ? '#ece8e1' : '#64748b'}
                  />
                </td>
                <td className="val-mono" style={{ color: '#00f5d4' }}>
                  ¤ {p.creds.toLocaleString('en-US')}
                </td>
                {showLiveStatus ? (
                  <td style={{ fontSize: 10, fontWeight: 800 }}>
                    {p.alive ? (
                      <span style={{ color: '#00f5d4' }}>CÒN SỐNG</span>
                    ) : (
                      <span
                        style={{ color: '#ff4655', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                      >
                        <Skull size={11} /> GỤC
                      </span>
                    )}
                  </td>
                ) : (
                  <td className="val-mono">{p.damageDealt}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ValorantScoreboard({
  snapshot,
  myId,
  mode,
  onRematch,
  onReturnLobby,
  onClose,
}: ValorantScoreboardProps) {
  const me = snapshot.participants.find((p) => p.id === myId) ?? null;
  const attackers = sortRoster(snapshot.participants.filter((p) => p.team === 'attack'));
  const defenders = sortRoster(snapshot.participants.filter((p) => p.team === 'defense'));

  const isMatchEnd = mode === 'match_end';
  const didIWin = isMatchEnd && me !== null && snapshot.matchWinner === me.team;

  const allSorted = sortRoster(snapshot.participants);
  const mvp = allSorted[0] ?? null;

  return (
    <div
      className="val-scoreboard-overlay"
      role="dialog"
      aria-label={isMatchEnd ? 'Tổng kết trận đấu CyberNet FPS' : 'Bảng điểm trận đấu CyberNet FPS'}
      onClick={(e) => {
        if (!isMatchEnd && e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="val-scoreboard-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="val-sb-header">
          <div>
            <div className="val-brand-kicker">CYBERNET FPS BIÊN HÒA · VÒNG {snapshot.roundNumber}</div>
            <h3
              className="val-brand-title"
              style={{
                fontSize: isMatchEnd ? 24 : 18,
                color: isMatchEnd ? (didIWin ? '#00f5d4' : '#ff4655') : '#ece8e1',
              }}
            >
              {isMatchEnd
                ? didIWin
                  ? 'CHIẾN THẮNG (VICTORY)'
                  : 'THẤT BẠI (DEFEAT)'
                : 'BẢNG ĐIỂM CHIẾN THUẬT [TAB]'}
            </h3>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              className="val-mono"
              style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 22, fontWeight: 900 }}
            >
              <span style={{ color: '#ff4655' }}>{snapshot.scoreAttack}</span>
              <span style={{ color: '#768079', fontSize: 14 }}>—</span>
              <span style={{ color: '#00f5d4' }}>{snapshot.scoreDefense}</span>
            </div>
            {!isMatchEnd && onClose ? (
              <button type="button" className="val-btn is-ghost is-sm" onClick={onClose}>
                <X size={13} /> Đóng
              </button>
            ) : null}
          </div>
        </div>

        {/* MVP Callout on Match End */}
        {isMatchEnd && mvp ? (
          <div className="val-mvp-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <AgentPortraitSvg agent={mvp.agent ?? 'jett'} size={52} />
              <div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 10,
                    fontWeight: 900,
                    letterSpacing: '0.14em',
                    color: '#f5c542',
                    textTransform: 'uppercase',
                  }}
                >
                  <Award size={13} /> MATCH MVP · XUẤT SẮC NHẤT TRẬN
                </div>
                <div style={{ fontSize: 16, fontWeight: 900, color: '#ffffff' }}>
                  {mvp.name} · {VAL_AGENTS[mvp.agent ?? 'jett'].name}
                </div>
                <div className="val-mono" style={{ fontSize: 11, color: '#cbd5d0' }}>
                  K/D/A: {mvp.kills}/{mvp.deaths}/{mvp.assists} · HS: {getHsRate(mvp)}% · Sát thương:{' '}
                  {mvp.damageDealt}
                </div>
              </div>
            </div>

            {me ? (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: '#9eb0ab', letterSpacing: '0.1em' }}>
                  THÀNH TÍCH CỦA BẠN
                </div>
                <div className="val-mono" style={{ fontSize: 14, fontWeight: 900, color: '#00f5d4' }}>
                  {me.kills}H / {me.deaths}C / {me.assists}HT · HS {getHsRate(me)}%
                </div>
                <div className="val-mono" style={{ fontSize: 11, color: '#ece8e1' }}>
                  Tổng sát thương: {me.damageDealt}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Attack & Defense Roster Tables */}
        <TeamTable team="attack" players={attackers} myId={myId} showLiveStatus={!isMatchEnd} />
        <TeamTable team="defense" players={defenders} myId={myId} showLiveStatus={!isMatchEnd} />

        {/* Match End Actions */}
        {isMatchEnd ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
            {onReturnLobby ? (
              <button type="button" className="val-btn is-ghost" onClick={onReturnLobby}>
                <LogOut size={14} /> Về Sảnh Chính
              </button>
            ) : null}
            {onRematch ? (
              <button type="button" className="val-btn is-crimson" onClick={onRematch}>
                <RotateCcw size={14} /> Đấu Lại (Rematch)
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

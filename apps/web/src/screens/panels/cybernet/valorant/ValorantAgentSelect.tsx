import {
  VAL_AGENTS,
  VAL_AGENT_IDS,
  type ValAbilitySlot,
  type ValAgentId,
  type ValMatchSnapshot,
} from '@cozy/game-data';
import { Check, Lock, LogOut } from 'lucide-react';
import { useState } from 'react';

export interface ValorantAgentSelectProps {
  snapshot: ValMatchSnapshot;
  myId: string;
  onPickAgent: (agent: ValAgentId) => void;
  onLockAgent: () => void;
  onLeave: () => void;
}

const SLOTS: readonly ValAbilitySlot[] = ['C', 'Q', 'E', 'X'];

export function AgentEmblemSvg({ agent, size = 76 }: { agent: ValAgentId; size?: number }) {
  const spec = VAL_AGENTS[agent];
  const { accent, secondary, hood } = spec.palette;

  if (agent === 'jett') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
        <polygon points="40,6 70,22 70,58 40,74 10,58 10,22" fill={hood} stroke={accent} strokeWidth="2.5" />
        <path d="M18 52 C28 34, 48 30, 64 20 C52 38, 38 46, 20 58 Z" fill={secondary} opacity="0.92" />
        <polygon points="48,16 58,28 36,62 28,54" fill={accent} />
        <polygon points="24,26 42,32 30,44" fill="#ffffff" opacity="0.85" />
      </svg>
    );
  }
  if (agent === 'phoenix') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
        <polygon points="40,6 70,22 70,58 40,74 10,58 10,22" fill={hood} stroke={accent} strokeWidth="2.5" />
        <path
          d="M40 14 C52 24, 62 36, 54 54 C50 62, 44 66, 40 66 C30 66, 20 55, 24 41 C27 32, 34 24, 40 14 Z"
          fill={accent}
        />
        <path d="M40 28 C47 36, 50 46, 45 56 C42 60, 38 60, 35 55 C31 48, 34 38, 40 28 Z" fill={secondary} />
      </svg>
    );
  }
  if (agent === 'omen') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
        <polygon
          points="40,6 70,22 70,58 40,74 10,58 10,22"
          fill="#13112b"
          stroke={accent}
          strokeWidth="2.5"
        />
        <path d="M20 60 L26 26 L40 15 L54 26 L60 60 Z" fill={hood} stroke={accent} strokeWidth="1.5" />
        <rect x="29" y="34" width="4" height="16" rx="2" fill={secondary} />
        <rect x="38" y="30" width="4" height="22" rx="2" fill="#ffffff" />
        <rect x="47" y="34" width="4" height="16" rx="2" fill={secondary} />
      </svg>
    );
  }
  if (agent === 'sova') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
        <polygon points="40,6 70,22 70,58 40,74 10,58 10,22" fill={hood} stroke={accent} strokeWidth="2.5" />
        <path
          d="M22 58 Q18 28 48 18"
          fill="none"
          stroke={secondary}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <line x1="20" y1="60" x2="60" y2="20" stroke="#93c5fd" strokeWidth="3" />
        <polygon points="62,18 50,21 59,30" fill="#38bdf8" />
        <circle cx="40" cy="40" r="8" fill="none" stroke={accent} strokeWidth="2" />
      </svg>
    );
  }
  // Sage
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <polygon points="40,6 70,22 70,58 40,74 10,58 10,22" fill={hood} stroke={accent} strokeWidth="2.5" />
      <circle cx="40" cy="40" r="18" fill={accent} opacity="0.26" stroke={accent} strokeWidth="2.5" />
      <polygon points="40,18 54,40 40,62 26,40" fill={secondary} stroke={accent} strokeWidth="2" />
      <circle cx="40" cy="40" r="6" fill="#ffffff" />
    </svg>
  );
}

export function ValorantAgentSelect({
  snapshot,
  myId,
  onPickAgent,
  onLockAgent,
  onLeave,
}: ValorantAgentSelectProps) {
  const me = snapshot.participants.find((p) => p.id === myId) ?? null;
  const [previewAgent, setPreviewAgent] = useState<ValAgentId>(me?.agent ?? 'jett');

  const activeAgent: ValAgentId = me?.agent ?? previewAgent;
  const spec = VAL_AGENTS[activeAgent];
  const myTeam = me?.team ?? 'attack';
  const allies = snapshot.participants.filter((p) => p.team === myTeam);
  const remainSec = Math.max(0, Math.ceil((snapshot.phaseEndsAt - snapshot.now) / 1000));

  const isTakenByAlly = (agentId: ValAgentId) => allies.some((a) => a.id !== myId && a.agent === agentId);

  const handleSelect = (agentId: ValAgentId) => {
    if (me?.agentLocked) return;
    if (isTakenByAlly(agentId)) return;
    setPreviewAgent(agentId);
    onPickAgent(agentId);
  };

  const handleLock = () => {
    if (!me || me.agentLocked) return;
    if (!me.agent) {
      onPickAgent(activeAgent);
    }
    onLockAgent();
  };

  return (
    <div className="val-select-screen" role="region" aria-label="Chọn Đặc Vụ VALORANT">
      {/* Header with Countdown & Team Identity */}
      <div className="val-select-top">
        <div>
          <div className="val-brand-kicker">ASCENT · BIÊN HÒA PROTOCOL</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
            <h3 className="val-brand-title" style={{ fontSize: 17 }}>
              CHỌN ĐẶC VỤ CHIẾN ĐẤU
            </h3>
            <span
              className={`val-mode-badge ${myTeam === 'defense' ? 'is-teal' : ''}`}
              style={{ fontSize: 10 }}
            >
              {myTeam === 'attack' ? 'PHE TẤN CÔNG' : 'PHE PHÒNG THỦ'}
            </span>
          </div>
        </div>

        <div className="val-select-timer">
          <span className="val-select-timer-lbl">THỜI GIAN KHÓA</span>
          <span className="val-select-timer-num val-mono">00:{remainSec.toString().padStart(2, '0')}</span>
        </div>

        <button type="button" className="val-btn is-ghost is-sm" onClick={onLeave}>
          <LogOut size={13} /> Về Sảnh
        </button>
      </div>

      {/* Main Layout: Left Team Roster + Right Agent Showcase & 5 Cards */}
      <div className="val-select-main">
        <div className="val-select-roster">
          <div className="val-section-label">
            ĐỘI HÌNH CỦA BẠN <span>{allies.length}</span>
          </div>
          {allies.map((ally) => {
            const allySpec = ally.agent ? VAL_AGENTS[ally.agent] : null;
            return (
              <div
                key={ally.id}
                className={`val-select-ally ${ally.agentLocked ? 'is-locked' : ''} ${ally.id === myId ? 'is-me' : ''}`}
              >
                <div style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  {ally.agent ? (
                    <AgentEmblemSvg agent={ally.agent} size={32} />
                  ) : (
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        border: '1px dashed rgba(236,232,225,0.28)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 11,
                        color: '#768079',
                      }}
                    >
                      ?
                    </span>
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 900,
                      color: ally.id === myId ? '#f5c542' : '#ffffff',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {ally.name}
                  </div>
                  <div style={{ fontSize: 10, color: ally.agentLocked ? '#00f5d4' : '#9eb0ab' }}>
                    {allySpec ? `${allySpec.name} · ${allySpec.roleVi}` : 'Đang chọn Đặc Vụ…'}
                  </div>
                </div>
                {ally.agentLocked ? <Check size={14} color="#00f5d4" /> : null}
              </div>
            );
          })}
          <div style={{ marginTop: 'auto', fontSize: 10, color: '#768079', lineHeight: 1.4 }}>
            Các vị trí còn trống sẽ tự động được lấp bằng Bot chiến thuật chuẩn vai trò sau khi khóa.
          </div>
        </div>

        <div className="val-select-detail">
          {/* Selected Agent Showcase */}
          <div className="val-agent-hero-card">
            <div className="val-agent-portrait-box" style={{ borderColor: spec.palette.accent }}>
              <AgentEmblemSvg agent={spec.id} size={114} />
              <span
                style={{
                  position: 'absolute',
                  bottom: 6,
                  left: 6,
                  right: 6,
                  textAlign: 'center',
                  fontSize: 9.5,
                  fontWeight: 900,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  padding: '2px 4px',
                  background: 'rgba(15,25,35,0.9)',
                  color: spec.palette.accent,
                  border: `1px solid ${spec.palette.accent}`,
                }}
              >
                {spec.role} · {spec.roleVi}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div
                style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}
              >
                <h4
                  style={{
                    margin: 0,
                    fontSize: 24,
                    fontWeight: 900,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    color: '#ffffff',
                  }}
                >
                  {spec.name}
                </h4>
                <span className="val-mono" style={{ fontSize: 10.5, color: '#f5c542', fontWeight: 800 }}>
                  CHIÊU CUỐI: {spec.ultCost} ĐIỂM
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: '#cbd5d0', marginTop: 2 }}>{spec.tagline}</div>

              <div className="val-ability-preview-grid">
                {SLOTS.map((slot) => {
                  const ab = spec.abilities[slot];
                  return (
                    <div key={slot} className="val-ability-preview-item">
                      <div className="val-ability-preview-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <span
                            className="val-ability-key-tag"
                            style={{ background: slot === 'X' ? '#b45309' : spec.palette.accent }}
                          >
                            {slot}
                          </span>
                          {ab.viName}
                        </span>
                        <span className="val-mono" style={{ fontSize: 9.5, color: '#00f5d4' }}>
                          {slot === 'X'
                            ? `${spec.ultCost} ĐIỂM`
                            : ab.cost === 0
                              ? 'MIỄN PHÍ'
                              : `¤ ${ab.cost}`}
                        </span>
                      </div>
                      <p>{ab.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5 Agent Cards */}
          <div className="val-agent-cards-row">
            {VAL_AGENT_IDS.map((agentId) => {
              const card = VAL_AGENTS[agentId];
              const picked = activeAgent === agentId;
              const taken = isTakenByAlly(agentId);
              return (
                <button
                  key={agentId}
                  type="button"
                  className={`val-agent-card ${picked ? 'is-picked' : ''} ${taken ? 'is-taken' : ''}`}
                  disabled={taken || Boolean(me?.agentLocked)}
                  onClick={() => handleSelect(agentId)}
                >
                  <AgentEmblemSvg agent={agentId} size={50} />
                  <strong
                    style={{
                      fontSize: 12.5,
                      fontWeight: 900,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#ffffff',
                    }}
                  >
                    {card.name}
                  </strong>
                  <span style={{ fontSize: 9.5, color: card.palette.accent, fontWeight: 800 }}>
                    {card.role}
                  </span>
                  <span style={{ fontSize: 9.5, color: '#9eb0ab' }}>
                    {taken ? 'Đã có người chọn' : card.roleVi}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Lock In Action Bar */}
          <div className="val-select-footer">
            <div style={{ fontSize: 11, color: '#9eb0ab' }}>
              Đang chọn: <strong style={{ color: '#ffffff' }}>{spec.name}</strong> ({spec.roleVi}) · Nhấn{' '}
              <strong style={{ color: '#ff4655' }}>KHÓA ĐẶC VỤ</strong> để vào Giai Đoạn Mua Đồ ngay!
            </div>
            <button
              type="button"
              className="val-btn is-crimson val-lockin-btn"
              disabled={Boolean(me?.agentLocked)}
              onClick={handleLock}
            >
              <Lock size={15} />
              {me?.agentLocked ? 'ĐÃ KHÓA · ĐANG VÀO TRẬN...' : 'KHÓA ĐẶC VỤ (LOCK IN)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

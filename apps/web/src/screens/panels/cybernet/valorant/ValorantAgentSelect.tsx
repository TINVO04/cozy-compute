import { VAL_AGENTS, type ValAbilitySlot, type ValAgentId, type ValMatchSnapshot } from '@cozy/game-data';
import { Check, Lock, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { valAudio } from './audio';
import { AbilityIconSvg, AgentPortraitSvg } from './icons';

export interface ValorantAgentSelectProps {
  snapshot: ValMatchSnapshot;
  myId: string;
  onPickAgent: (agent: ValAgentId) => void;
  onLockAgent: () => void;
  onLeave: () => void;
  onPreviewAgent?: (agent: ValAgentId) => void;
}

const SLOTS: readonly ValAbilitySlot[] = ['C', 'Q', 'E', 'X'];

/**
 * CyberNet FPS role-grouped 8-agent dock order:
 * Duelists -> Controllers -> Initiator -> Sentinels.
 */
const DOCK_AGENT_IDS: readonly ValAgentId[] = [
  'jett',
  'phoenix',
  'reyna',
  'omen',
  'brimstone',
  'sova',
  'sage',
  'chamber',
];

export function ValorantAgentSelect({
  snapshot,
  myId,
  onPickAgent,
  onLockAgent,
  onLeave,
  onPreviewAgent,
}: ValorantAgentSelectProps) {
  const me = snapshot.participants.find((p) => p.id === myId) ?? null;
  const [previewAgent, setPreviewAgent] = useState<ValAgentId>(me?.agent ?? 'jett');

  const activeAgent: ValAgentId = me?.agent ?? previewAgent;
  const spec = VAL_AGENTS[activeAgent];
  const myTeam = me?.team ?? 'attack';
  const allies = snapshot.participants.filter((p) => p.team === myTeam);
  const remainSec = Math.max(0, Math.ceil((snapshot.phaseEndsAt - snapshot.now) / 1000));

  useEffect(() => {
    onPreviewAgent?.(activeAgent);
  }, [activeAgent, onPreviewAgent]);

  const isTakenByAlly = (agentId: ValAgentId) => allies.some((a) => a.id !== myId && a.agent === agentId);

  const handleSelect = (agentId: ValAgentId) => {
    if (me?.agentLocked) return;
    if (isTakenByAlly(agentId)) return;
    setPreviewAgent(agentId);
    onPreviewAgent?.(agentId);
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
    <div className="val-select-screen" role="region" aria-label="Chọn Đặc Vụ CyberNet FPS">
      {/* Subtle Giant Kinetic Watermark behind 3D spotlight stage */}
      <div className="val-select-watermark" style={{ color: spec.palette.accent }} aria-hidden="true">
        {spec.name}
      </div>

      {/* Top Header Strip */}
      <div className="val-select-top">
        <div className="val-select-brand">
          <div className="val-brand-kicker">CYBERNET FPS · BIÊN HÒA PROTOCOL</div>
          <div className="val-select-brand-row">
            <h3 className="val-brand-title" style={{ fontSize: 16 }}>
              CHỌN ĐẶC VỤ
            </h3>
            <span
              className={`val-mode-badge ${myTeam === 'defense' ? 'is-teal' : ''}`}
              style={{ fontSize: 9.5 }}
            >
              {myTeam === 'attack' ? 'PHE TẤN CÔNG' : 'PHE PHÒNG THỦ'}
            </span>
          </div>
        </div>

        <div className="val-select-timer">
          <span className="val-select-timer-lbl">KHÓA ĐẶC VỤ</span>
          <span className="val-select-timer-num val-mono">00:{remainSec.toString().padStart(2, '0')}</span>
        </div>

        <button type="button" className="val-btn is-ghost is-sm" onClick={onLeave}>
          <LogOut size={13} /> Về Sảnh
        </button>
      </div>

      {/* Center Stage: Left Translucent Roster | Open 3D Rotating Agent Center | Right Translucent Agent Info */}
      <div className="val-select-stage">
        {/* Left Column: Teammate Lock-In Cards */}
        <div className="val-select-roster">
          <div className="val-section-label" style={{ marginBottom: 4 }}>
            ĐỘI HÌNH <span>{allies.length}</span>
          </div>
          {allies.map((ally) => {
            const allySpec = ally.agent ? VAL_AGENTS[ally.agent] : null;
            return (
              <div
                key={ally.id}
                className={`val-select-ally ${ally.agentLocked ? 'is-locked' : ''} ${ally.id === myId ? 'is-me' : ''}`}
              >
                <div className="val-select-ally-avatar">
                  {ally.agent ? (
                    <AgentPortraitSvg agent={ally.agent} size={36} />
                  ) : (
                    <span className="val-select-ally-unknown">?</span>
                  )}
                </div>
                <div className="val-select-ally-meta">
                  <div className="val-select-ally-name" title={ally.name}>
                    {ally.name}
                  </div>
                  <div className={`val-select-ally-status ${ally.agentLocked ? 'is-locked' : ''}`}>
                    {allySpec
                      ? `${allySpec.name.toUpperCase()} · ${ally.agentLocked ? 'ĐÃ KHÓA' : 'ĐANG CHỌN'}`
                      : 'ĐANG CHỌN…'}
                  </div>
                </div>
                {ally.agentLocked ? <Check size={14} color="#00f5d4" /> : null}
              </div>
            );
          })}
        </div>

        {/* Center Open Window for Live 3D Sculpted Rotating Agent */}
        <div className="val-select-3d-window" aria-hidden="true">
          <div className="val-select-3d-pedestal-tag">
            <span className="val-select-3d-role" style={{ color: spec.palette.accent }}>
              {spec.role} · {spec.roleVi}
            </span>
            <span className="val-select-3d-name">{spec.name}</span>
          </div>
        </div>

        {/* Right Column: Translucent Riot Agent Info & 4 Abilities */}
        <div className="val-select-info-card">
          <div className="val-select-info-head">
            <div>
              <div className="val-select-info-role" style={{ color: spec.palette.accent }}>
                {spec.role} · {spec.roleVi}
              </div>
              <h4 className="val-select-info-name">{spec.name}</h4>
            </div>
            <span className="val-select-ult-tag val-mono">ULT · {spec.ultCost}</span>
          </div>

          <p className="val-select-info-tagline">{spec.tagline}</p>

          <div className="val-select-abilities-list">
            {SLOTS.map((slot) => {
              const ab = spec.abilities[slot];
              const isUlt = slot === 'X';
              return (
                <div key={slot} className={`val-select-ab-row ${isUlt ? 'is-ult' : ''}`}>
                  <div className="val-select-ab-icon">
                    <AbilityIconSvg
                      agent={spec.id}
                      slot={slot}
                      size={20}
                      color={isUlt ? '#f5c542' : spec.palette.accent}
                    />
                  </div>
                  <div className="val-select-ab-copy">
                    <div className="val-select-ab-head">
                      <span className="val-select-ab-title">
                        <span className={`val-ability-key-tag ${isUlt ? 'is-ult' : ''}`}>{slot}</span>
                        {ab.viName}
                      </span>
                      <span className="val-mono val-select-ab-cost">
                        {isUlt ? `${spec.ultCost} ĐIỂM` : ab.cost === 0 ? 'MIỄN PHÍ' : `¤ ${ab.cost}`}
                      </span>
                    </div>
                    <p>{ab.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Center: Authentic Riot Lock-In CTA + Compact 8-Agent Square Portrait Dock */}
      <div className="val-select-bottom-dock">
        <button
          type="button"
          className="val-btn is-crimson val-lockin-btn"
          disabled={Boolean(me?.agentLocked)}
          onClick={handleLock}
        >
          <Lock size={14} />
          {me?.agentLocked ? 'ĐÃ KHÓA · ĐANG VÀO TRẬN...' : 'KHÓA ĐẶC VỤ (LOCK IN)'}
        </button>

        <div className="val-agent-portrait-dock" role="list" aria-label="Danh sách 8 Đặc Vụ">
          {DOCK_AGENT_IDS.map((agentId) => {
            const card = VAL_AGENTS[agentId];
            const picked = activeAgent === agentId;
            const taken = isTakenByAlly(agentId);
            return (
              <button
                key={agentId}
                type="button"
                className={`val-agent-card ${picked ? 'is-picked' : ''} ${taken ? 'is-taken' : ''}`}
                disabled={taken || Boolean(me?.agentLocked)}
                onMouseEnter={() => {
                  if (!taken && !me?.agentLocked) {
                    valAudio.playUi('hover');
                    if (!me?.agent) {
                      setPreviewAgent(agentId);
                      onPreviewAgent?.(agentId);
                    }
                  }
                }}
                onClick={() => handleSelect(agentId)}
                title={`${card.name} — ${card.roleVi}`}
              >
                <div className="val-agent-card-portrait">
                  <AgentPortraitSvg agent={agentId} size={42} />
                </div>
                <span className="val-agent-card-name">{card.name}</span>
                {taken ? (
                  <span className="val-agent-card-taken-tag">ĐÃ CHỌN</span>
                ) : (
                  <span
                    className="val-agent-card-role-bar"
                    style={{ background: card.palette.accent }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

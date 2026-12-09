import {
  ASCENT_DEPTH,
  ASCENT_SITES,
  ASCENT_WIDTH,
  VAL_AGENTS,
  VAL_WEAPONS,
  getActiveMapBoxes,
  getSiteAtPosition,
  type ValAbilitySlot,
  type ValMatchSnapshot,
  type ValParticipantState,
  type ValRoundEndReason,
  type ValWeaponId,
  type ValWeaponSlot,
} from '@cozy/game-data';
import { Crosshair, LogOut, Settings, ShoppingBag, Table, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ValorantMinimap } from './ValorantMinimap';

export type ValCrosshairColor = 'green' | 'cyan' | 'white' | 'crimson';

export interface ValKillFeedItem {
  id: number;
  killerName: string;
  killerTeam: 'attack' | 'defense';
  victimName: string;
  weaponLabel: string;
  headshot: boolean;
}

export interface ValorantHudProps {
  snapshot: ValMatchSnapshot;
  myId: string;
  viewerId: string;
  viewerX: number;
  viewerY: number;
  viewerZ: number;
  viewerYaw: number;
  viewerMakingNoise: boolean;
  pointerLocked: boolean;
  buyMenuOpen: boolean;
  adsZoom: number;
  crosshairSpread: number;
  crosshairColor: ValCrosshairColor;
  sensitivity: number;
  equippedAbility: ValAbilitySlot | null;
  sovaBounces: 0 | 1 | 2;
  sovaChargeRatio: number;
  sovaCharging: boolean;
  sageWallRotated: boolean;
  omenMapMode: 'smoke' | 'ult' | null;
  flashAlpha: number;
  nearsightAlpha: number;
  insideSmoke: 'jett' | 'omen' | null;
  damageFlashAlpha: number;
  hitmarkerState: { alpha: number; headshot: boolean };
  killEmblem: string | null;
  bannerNotice: string | null;
  killFeed: ValKillFeedItem[];
  onToggleBuyMenu: () => void;
  onToggleScoreboard: () => void;
  onReturnLobby: () => void;
  onChangeCrosshairColor: (color: ValCrosshairColor) => void;
  onChangeSensitivity: (sens: number) => void;
  onSwitchWeapon: (slot: ValWeaponSlot) => void;
  onSelectAbility: (slot: ValAbilitySlot) => void;
  onOmenMapSelect: (targetX: number, targetZ: number) => void;
  onCancelOmenMap: () => void;
  onCycleSpectate: () => void;
}

const CROSSHAIR_HEX: Record<ValCrosshairColor, string> = {
  green: '#00ff88',
  cyan: '#00f5d4',
  white: '#ffffff',
  crimson: '#ff4655',
};

function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getReasonVi(reason: ValRoundEndReason | null): string {
  switch (reason) {
    case 'elimination':
      return 'Tiêu diệt toàn bộ đội hình đối phương';
    case 'spike_detonated':
      return 'Spike đã phát nổ hoàn toàn';
    case 'spike_defused':
      return 'Gỡ Spike thành công đúng lúc';
    case 'time_expired':
      return 'Hết thời gian vòng đấu';
    default:
      return '';
  }
}

function getActiveWeaponId(p: ValParticipantState): ValWeaponId {
  if (p.activeSlot === 'melee') return 'knife';
  if (p.activeSlot === 'primary' && p.primary) return p.primary;
  return p.secondary;
}

function OmenTacticalMapOverlay({
  snapshot,
  viewerId,
  mode,
  onSelect,
  onCancel,
}: {
  snapshot: ValMatchSnapshot;
  viewerId: string;
  mode: 'smoke' | 'ult';
  onSelect: (x: number, z: number) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const W = 384;
  const H = 320;
  const sx = W / ASCENT_WIDTH;
  const sz = H / ASCENT_DEPTH;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const viewer = snapshot.participants.find((p) => p.id === viewerId);
    const boxes = getActiveMapBoxes(snapshot.mode, snapshot.phase === 'buy', snapshot.iceWalls);

    ctx.fillStyle = '#0e0b22';
    ctx.fillRect(0, 0, W, H);

    // Playable floor
    ctx.fillStyle = '#1c183c';
    ctx.fillRect(sx, sz, (ASCENT_WIDTH - 2) * sx, (ASCENT_DEPTH - 2) * sz);

    // Sites A & B
    for (const site of ASCENT_SITES) {
      if (snapshot.mode === 'duel_1v1' && site.id === 'B') continue;
      ctx.fillStyle = 'rgba(245, 197, 66, 0.16)';
      ctx.fillRect(site.x1 * sx, site.z1 * sz, (site.x2 - site.x1) * sx, (site.z2 - site.z1) * sz);
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(site.x1 * sx, site.z1 * sz, (site.x2 - site.x1) * sx, (site.z2 - site.z1) * sz);
      ctx.fillStyle = '#f5c542';
      ctx.font = 'bold 16px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`SITE ${site.id}`, site.centerX * sx, site.centerZ * sz);
    }

    // Walls
    for (const box of boxes) {
      if (box.y1 >= 3.2) continue;
      ctx.fillStyle = box.modeScope === '1v1_seal' ? 'rgba(255,70,85,0.45)' : '#0a0818';
      ctx.fillRect(box.x1 * sx, box.z1 * sz, (box.x2 - box.x1) * sx, (box.z2 - box.z1) * sz);
    }

    // Existing smokes
    for (const s of snapshot.smokes) {
      ctx.beginPath();
      ctx.arc(s.x * sx, s.z * sz, s.radius * sx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(139, 92, 246, 0.42)';
      ctx.fill();
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Allies & self
    for (const p of snapshot.participants) {
      if (!p.alive || (viewer && p.team !== viewer.team)) continue;
      ctx.beginPath();
      ctx.arc(p.x * sx, p.z * sz, p.id === viewerId ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = p.id === viewerId ? '#f5c542' : '#00f5d4';
      ctx.fill();
    }

    // Planted Spike
    if (snapshot.spike.status === 'planted' || snapshot.spike.status === 'defusing') {
      ctx.beginPath();
      ctx.arc(snapshot.spike.x * sx, snapshot.spike.z * sz, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4655';
      ctx.fill();
    }
  }, [snapshot, sx, sz, viewerId]);

  return (
    <div className="val-tactical-map-overlay" onClick={onCancel}>
      <div className="val-tactical-map-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.15em', color: '#a78bfa' }}>
              OMEN · BẢN ĐỒ BÓNG TỐI ASCENT
            </div>
            <strong style={{ fontSize: 13.5, textTransform: 'uppercase' }}>
              {mode === 'smoke'
                ? '[E] Màn Đêm Bao Phủ — Chọn vị trí thả cầu khói'
                : '[X] Từ Bóng Đêm — Chọn điểm dịch chuyển toàn bản đồ'}
            </strong>
          </div>
          <button type="button" className="val-btn is-ghost is-sm" onClick={onCancel}>
            <X size={13} /> Hủy [Esc]
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="val-tactical-map-canvas"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const px = Math.max(0, Math.min(W, e.clientX - rect.left));
            const py = Math.max(0, Math.min(H, e.clientY - rect.top));
            const worldX = (px / W) * ASCENT_WIDTH;
            const worldZ = (py / H) * ASCENT_DEPTH;
            onSelect(worldX, worldZ);
          }}
        />
        <div style={{ fontSize: 10.5, color: '#c4b5fd' }}>
          Nhấn Chuột Trái vào bất kỳ vị trí nào trên bản đồ để kích hoạt tức thì!
        </div>
      </div>
    </div>
  );
}

export function ValorantHud({
  snapshot,
  myId,
  viewerId,
  viewerX,
  viewerY,
  viewerZ,
  viewerYaw,
  viewerMakingNoise,
  pointerLocked,
  buyMenuOpen,
  adsZoom,
  crosshairSpread,
  crosshairColor,
  sensitivity,
  equippedAbility,
  sovaBounces,
  sovaChargeRatio,
  sovaCharging,
  sageWallRotated,
  omenMapMode,
  flashAlpha,
  nearsightAlpha,
  insideSmoke,
  damageFlashAlpha,
  hitmarkerState,
  killEmblem,
  bannerNotice,
  killFeed,
  onToggleBuyMenu,
  onToggleScoreboard,
  onReturnLobby,
  onChangeCrosshairColor,
  onChangeSensitivity,
  onSwitchWeapon,
  onSelectAbility,
  onOmenMapSelect,
  onCancelOmenMap,
  onCycleSpectate,
}: ValorantHudProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const me = snapshot.participants.find((p) => p.id === myId) ?? null;
  const viewed = snapshot.participants.find((p) => p.id === viewerId) ?? me;

  if (!me || !viewed) return null;

  const isSpectating = !me.alive && viewerId !== myId;
  const activeWeaponId = getActiveWeaponId(viewed);
  const weaponSpec = VAL_WEAPONS[activeWeaponId];
  const weaponAmmo = viewed.ammo[activeWeaponId] ?? { mag: 0, reserve: 0 };
  const agentSpec = VAL_AGENTS[viewed.agent ?? 'jett'];

  const attackers = snapshot.participants.filter((p) => p.team === 'attack');
  const defenders = snapshot.participants.filter((p) => p.team === 'defense');

  const isPlanted = snapshot.phase === 'planted';
  const remainMs = isPlanted
    ? Math.max(0, snapshot.spike.detonateAt - snapshot.now)
    : Math.max(0, snapshot.phaseEndsAt - snapshot.now);

  const isScopedOperator = activeWeaponId === 'operator' && adsZoom >= 2.0;
  const xhairHex = CROSSHAIR_HEX[crosshairColor];
  const xhairGap = Math.round(4 + Math.min(26, crosshairSpread * 340));

  // Spike context checks for local alive player
  const spike = snapshot.spike;
  const isSpikeCarrier =
    snapshot.mode !== 'range' &&
    me.alive &&
    me.team === 'attack' &&
    (spike.status === 'carried' || spike.status === 'planting') &&
    (spike.carrierId === me.id || spike.planterId === me.id);
  const currentPlantSite =
    isSpikeCarrier && snapshot.phase === 'combat' ? getSiteAtPosition(viewerX, viewerZ, snapshot.mode) : null;
  const canDefuseSpike =
    snapshot.mode !== 'range' &&
    me.alive &&
    me.team === 'defense' &&
    snapshot.phase === 'planted' &&
    (spike.status === 'planted' || spike.status === 'defusing') &&
    Math.hypot(viewerX - spike.x, viewerZ - spike.z) <= 2.45;

  const reloadProgress =
    viewed.reloadingUntil > snapshot.now && weaponSpec.reloadSec > 0
      ? Math.max(0, Math.min(1, 1 - (viewed.reloadingUntil - snapshot.now) / (weaponSpec.reloadSec * 1000)))
      : 0;

  // Phase banner resolution
  let topBannerTitle: string | null = null;
  let topBannerSub: string | null = null;
  let topBannerTeal = false;

  if (snapshot.phase === 'buy') {
    topBannerTitle = `GIAI ĐOẠN MUA ĐỒ [B] · VÒNG ${snapshot.roundNumber}`;
    topBannerSub = 'Nhấn [B] mở Cửa Hàng · Rào năng lượng sẽ hạ khi hết giờ hoặc tất cả sẵn sàng';
    topBannerTeal = true;
  } else if (snapshot.phase === 'halftime') {
    topBannerTitle = 'ĐỔI BÊN HALF-TIME';
    topBannerSub = 'Hoán đổi Phe Tấn Công & Phòng Thủ · Vòng Lục 800 Creds';
    topBannerTeal = true;
  } else if (snapshot.phase === 'round_end') {
    const won = snapshot.lastRoundWinner === me.team;
    topBannerTitle = won ? 'THẮNG VÒNG!' : 'THUA VÒNG!';
    topBannerSub = getReasonVi(snapshot.lastRoundReason);
    topBannerTeal = won;
  } else if (bannerNotice) {
    topBannerTitle = bannerNotice;
    topBannerSub = null;
    topBannerTeal = false;
  }

  // Ability active prompt
  let abilityPrompt: string | null = null;
  if (me.alive) {
    if (me.bladeStormKnives > 0) {
      abilityPrompt = `BÃO PHI TIÊU: ${me.bladeStormKnives}/5 · [Trái] Phi 1 dao (hồi khi hạ) · [Phải] Xả toàn bộ`;
    } else if (me.huntersFuryShots > 0 && snapshot.now <= me.huntersFuryUntil) {
      abilityPrompt = `CƠN THỊNH NỘ THỢ SĂN: ${me.huntersFuryShots}/3 tia xuyên tường · [Chuột Trái] Bắn`;
    } else if (equippedAbility && me.agent === 'phoenix' && equippedAbility === 'Q') {
      abilityPrompt = '[Chuột Trái] Flash Cong Trái · [Chuột Phải] Flash Cong Phải · [Esc] Hủy';
    } else if (equippedAbility && me.agent === 'sage' && equippedAbility === 'C') {
      abilityPrompt = `[Chuột Trái] Dựng Tường Băng · [Chuột Phải] Xoay Tường (${sageWallRotated ? 'Dọc' : 'Ngang'})`;
    } else if (equippedAbility && me.agent === 'sage' && equippedAbility === 'E') {
      abilityPrompt = '[Chuột Trái] Hồi Máu Đồng Đội (+100) · [Chuột Phải] Tự Hồi Máu (+50)';
    } else if (equippedAbility && me.agent === 'omen' && equippedAbility === 'C') {
      abilityPrompt = '[Chuột Trái] Dịch chuyển Bước Chân Bóng Tối (tối đa 15m) · [Esc] Hủy';
    } else if (
      equippedAbility &&
      me.agent === 'sova' &&
      (equippedAbility === 'Q' || equippedAbility === 'E')
    ) {
      abilityPrompt = `[Giữ Chuột Trái] Kéo dây cung · [Chuột Phải] Đổi số lần nảy (${sovaBounces} nảy tường)`;
    } else if (equippedAbility) {
      const ab = VAL_AGENTS[me.agent ?? 'jett'].abilities[equippedAbility];
      abilityPrompt = `[${equippedAbility}] ${ab.viName} · Nhấn [Chuột Trái] để kích hoạt · [Esc] Hủy`;
    }
  }

  return (
    <div className="val-hud-layer">
      {/* Full-Screen Status FX */}
      {insideSmoke ? (
        <div className={`val-fx-smoke ${insideSmoke === 'omen' ? 'is-omen' : 'is-jett'}`} />
      ) : null}
      {nearsightAlpha > 0.01 ? (
        <div className="val-fx-nearsight" style={{ opacity: Math.min(1, nearsightAlpha) }} />
      ) : null}
      {flashAlpha > 0.01 ? (
        <div className="val-fx-flash" style={{ opacity: Math.min(1, flashAlpha) }} />
      ) : null}
      {damageFlashAlpha > 0.01 ? (
        <div className="val-fx-damage" style={{ opacity: Math.min(1, damageFlashAlpha) }} />
      ) : null}

      {/* Operator Dual-Zoom Scope Overlay */}
      {isScopedOperator ? (
        <div className="val-scope-overlay" aria-hidden="true">
          <div className="val-scope-line-h" />
          <div className="val-scope-line-v" />
          <div className="val-scope-ring" />
          <div className="val-scope-dot" />
          <div className="val-scope-zoom-tag val-mono">OPERATOR · {adsZoom >= 4.5 ? '5.0×' : '2.5×'}</div>
        </div>
      ) : null}

      {/* Dynamic VALORANT Crosshair */}
      {!isScopedOperator && !buyMenuOpen && !omenMapMode ? (
        <div className="val-crosshair" aria-hidden="true">
          <span
            className="val-xhair-line"
            style={{ width: 2, height: 7, left: -1, top: -(xhairGap + 7), background: xhairHex }}
          />
          <span
            className="val-xhair-line"
            style={{ width: 2, height: 7, left: -1, top: xhairGap, background: xhairHex }}
          />
          <span
            className="val-xhair-line"
            style={{ height: 2, width: 7, top: -1, left: -(xhairGap + 7), background: xhairHex }}
          />
          <span
            className="val-xhair-line"
            style={{ height: 2, width: 7, top: -1, left: xhairGap, background: xhairHex }}
          />
          <span
            style={{
              position: 'absolute',
              width: 2,
              height: 2,
              left: -1,
              top: -1,
              background: xhairHex,
            }}
          />
        </div>
      ) : null}

      {/* Hitmarker X */}
      {hitmarkerState.alpha > 0.02 ? (
        <svg
          className="val-hitmarker"
          viewBox="0 0 24 24"
          style={{ opacity: hitmarkerState.alpha }}
          aria-hidden="true"
        >
          <g
            stroke={hitmarkerState.headshot ? '#ff4655' : '#ffffff'}
            strokeWidth={hitmarkerState.headshot ? 2.5 : 1.8}
            strokeLinecap="square"
          >
            <line x1="4" y1="4" x2="9" y2="9" />
            <line x1="20" y1="4" x2="15" y2="9" />
            <line x1="4" y1="20" x2="9" y2="15" />
            <line x1="20" y1="20" x2="15" y2="15" />
          </g>
        </svg>
      ) : null}

      {/* Top-Left Tactical Rotating Ascent Minimap */}
      <ValorantMinimap
        snapshot={snapshot}
        viewerId={viewerId}
        viewerX={viewerX}
        viewerY={viewerY}
        viewerZ={viewerZ}
        viewerYaw={viewerYaw}
        viewerMakingNoise={viewerMakingNoise}
      />

      {/* Top-Center Scoreboard Strip + Agent Alive Icons + Clock */}
      <div className="val-top-bar">
        <div className="val-team-strip" aria-label="Đội hình Phe Tấn Công">
          {attackers.map((p) => {
            const ag = VAL_AGENTS[p.agent ?? 'jett'];
            const isAlly = p.team === me.team;
            return (
              <div
                key={p.id}
                className={`val-agent-pip ${isAlly ? 'is-ally' : 'is-enemy'} ${!p.alive ? 'is-dead' : ''}`}
                title={`${p.name} (${ag.name})`}
                style={{ color: ag.palette.accent }}
              >
                {ag.name.slice(0, 1)}
              </div>
            );
          })}
        </div>

        <div className="val-score-core">
          <div className="val-score-num is-atk val-mono" title="Điểm Phe Tấn Công">
            {snapshot.scoreAttack}
          </div>
          <div className="val-clock-box">
            <div className={`val-clock-val val-mono ${isPlanted ? 'is-spike' : ''}`}>
              {snapshot.mode === 'range' ? 'RANGE' : formatClock(remainMs)}
            </div>
            <div className="val-clock-sub">
              {isPlanted
                ? `SPIKE KHU ${snapshot.spike.site ?? 'A'}`
                : snapshot.mode === 'range'
                  ? 'PHÒNG TẬP'
                  : `VÒNG ${snapshot.roundNumber}`}
            </div>
          </div>
          <div className="val-score-num is-def val-mono" title="Điểm Phe Phòng Thủ">
            {snapshot.scoreDefense}
          </div>
        </div>

        <div className="val-team-strip" aria-label="Đội hình Phe Phòng Thủ">
          {defenders.map((p) => {
            const ag = VAL_AGENTS[p.agent ?? 'jett'];
            const isAlly = p.team === me.team;
            return (
              <div
                key={p.id}
                className={`val-agent-pip ${isAlly ? 'is-ally' : 'is-enemy'} ${!p.alive ? 'is-dead' : ''}`}
                title={`${p.name} (${ag.name})`}
                style={{ color: ag.palette.accent }}
              >
                {ag.name.slice(0, 1)}
              </div>
            );
          })}
        </div>
      </div>

      {/* Round Phase Banner */}
      {topBannerTitle ? (
        <div className={`val-phase-banner ${topBannerTeal ? 'is-teal' : ''}`}>
          <div className="val-phase-banner-title">{topBannerTitle}</div>
          {topBannerSub ? <div className="val-phase-banner-sub">{topBannerSub}</div> : null}
        </div>
      ) : null}

      {/* Spectator Bar when Eliminated */}
      {isSpectating ? (
        <button
          type="button"
          className="val-spectator-bar val-hud-interactive"
          onClick={onCycleSpectate}
          style={{ cursor: 'pointer' }}
        >
          <span>
            Đang theo dõi: <strong>{viewed.name}</strong> ({agentSpec.name}) · Nhấn Chuột Trái đổi góc nhìn
          </span>
        </button>
      ) : null}

      {/* Pointer Lock Hint */}
      {!pointerLocked && !buyMenuOpen && !omenMapMode && snapshot.phase !== 'match_end' ? (
        <div className="val-lock-prompt">
          Nhấn chuột vào màn hình để khóa tâm ngắm 3D · <span style={{ color: '#00f5d4' }}>[B] Mua đồ</span> ·{' '}
          <span style={{ color: '#f5c542' }}>[Esc] Nhả chuột</span>
        </div>
      ) : null}

      {/* Top-Right Utility Buttons + Settings Popover + Kill Feed */}
      <div className="val-top-right">
        <div className="val-quick-tools val-hud-interactive" style={{ position: 'relative' }}>
          {(snapshot.phase === 'buy' || snapshot.mode === 'range') && (
            <button type="button" className="val-tool-btn is-accent" onClick={onToggleBuyMenu}>
              <ShoppingBag size={11} /> [B] Cửa Hàng
            </button>
          )}
          <button type="button" className="val-tool-btn" onClick={onToggleScoreboard}>
            <Table size={11} /> [Tab] Bảng Điểm
          </button>
          <button
            type="button"
            className="val-tool-btn"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title="Cài đặt tâm ngắm và độ nhạy chuột"
          >
            <Settings size={11} /> Tâm
          </button>
          <button type="button" className="val-tool-btn" onClick={onReturnLobby}>
            <LogOut size={11} /> Sảnh
          </button>

          {settingsOpen ? (
            <div className="val-settings-pop" onClick={(e) => e.stopPropagation()}>
              <div className="val-settings-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Crosshair size={12} color="#00f5d4" /> Màu tâm ngắm
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['green', 'cyan', 'white', 'crimson'] as const).map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => onChangeCrosshairColor(col)}
                      aria-label={`Chọn màu tâm ${col}`}
                      style={{
                        width: 18,
                        height: 18,
                        background: CROSSHAIR_HEX[col],
                        border: crosshairColor === col ? '2px solid #ffffff' : '1px solid #334155',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="val-settings-row">
                <span>Độ nhạy</span>
                <input
                  type="range"
                  min={0.4}
                  max={2.4}
                  step={0.1}
                  value={sensitivity}
                  onChange={(e) => onChangeSensitivity(Number(e.target.value))}
                  style={{ width: 105 }}
                />
                <span className="val-mono" style={{ width: 28, textAlign: 'right', color: '#00f5d4' }}>
                  {sensitivity.toFixed(1)}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* VALORANT Kill Feed */}
        <div className="val-kill-feed" aria-live="polite">
          {killFeed.map((entry) => {
            const isAllyKill = entry.killerTeam === me.team;
            return (
              <div key={entry.id} className={`val-kill-row ${isAllyKill ? 'is-ally-kill' : ''}`}>
                <span style={{ color: isAllyKill ? '#00f5d4' : '#ff4655' }}>{entry.killerName}</span>
                <span className="val-kill-weapon">{entry.weaponLabel}</span>
                {entry.headshot ? <span className="val-kill-hs">⊕ HS</span> : null}
                <span style={{ color: isAllyKill ? '#ff8f98' : '#00f5d4' }}>{entry.victimName}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Center Action Stack: Kill Emblem, Spike Progress, Sova Charge, Ability & Spike Prompts */}
      <div className="val-center-stack">
        {killEmblem ? <div className="val-kill-emblem">{killEmblem}</div> : null}

        {/* Sova Bow Charge Bar */}
        {me.alive && me.agent === 'sova' && (equippedAbility === 'Q' || equippedAbility === 'E') ? (
          <div className="val-progress-card">
            <div className="val-progress-head">
              <span style={{ color: '#38bdf8' }}>
                {equippedAbility === 'E' ? 'TÊN TRINH SÁT' : 'TÊN SỐC ĐIỆN'} · {sovaBounces} NẢY TƯỜNG
              </span>
              <span className="val-mono" style={{ color: '#f5c542' }}>
                {sovaCharging ? `${Math.round(sovaChargeRatio * 100)}%` : 'SẴN SÀNG'}
              </span>
            </div>
            <div className="val-progress-track">
              <div
                className="val-progress-fill is-teal"
                style={{ width: `${Math.round((sovaCharging ? sovaChargeRatio : 0.35) * 100)}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Spike Planting Progress */}
        {spike.status === 'planting' ? (
          <div className="val-progress-card">
            <div className="val-progress-head">
              <span style={{ color: '#ff4655' }}>ĐANG ĐẶT SPIKE KHU {spike.site ?? 'A'}…</span>
              <span className="val-mono">{Math.round(spike.plantProgress * 100)}%</span>
            </div>
            <div className="val-progress-track">
              <div
                className="val-progress-fill"
                style={{ width: `${Math.min(100, Math.round(spike.plantProgress * 100))}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Spike Defusing Progress with Glowing Cyan 50% Checkpoint */}
        {spike.status === 'defusing' ? (
          <div className="val-progress-card">
            <div className="val-progress-head">
              <span style={{ color: '#00f5d4' }}>
                ĐANG GỠ SPIKE {spike.defuseCheckpoint ? '· ĐÃ QUA MỐC 50%!' : '…'}
              </span>
              <span className="val-mono">{Math.round(spike.defuseProgress * 100)}%</span>
            </div>
            <div className="val-progress-track">
              <div
                className="val-progress-fill is-teal"
                style={{ width: `${Math.min(100, Math.round(spike.defuseProgress * 100))}%` }}
              />
              <div className="val-half-marker" title="Mốc giữ tiến độ 50% (3.5s)" />
            </div>
          </div>
        ) : null}

        {/* Reloading Progress */}
        {reloadProgress > 0 ? (
          <div className="val-progress-card" style={{ width: 190, padding: '5px 10px' }}>
            <div className="val-progress-head" style={{ marginBottom: 3, fontSize: 9.5 }}>
              <span>ĐANG NẠP ĐẠN…</span>
              <span className="val-mono">{Math.round(reloadProgress * 100)}%</span>
            </div>
            <div className="val-progress-track" style={{ height: 5 }}>
              <div
                className="val-progress-fill is-teal"
                style={{ width: `${Math.round(reloadProgress * 100)}%` }}
              />
            </div>
          </div>
        ) : null}

        {/* Contextual Prompts */}
        {abilityPrompt ? <div className="val-context-pill">{abilityPrompt}</div> : null}
        {currentPlantSite && spike.status !== 'planting' ? (
          <div className="val-context-pill is-warn">
            Giữ [4] hoặc [F] để Đặt Spike tại {currentPlantSite.name}
          </div>
        ) : null}
        {canDefuseSpike && spike.status !== 'defusing' ? (
          <div className="val-context-pill">Giữ [4] hoặc [F] để Gỡ Spike</div>
        ) : null}
      </div>

      {/* Bottom Bar: Vitals (Left) · 4 Abilities (Center) · Weapon & Loadout (Right) */}
      <div className="val-bottom-bar">
        {/* Vitals */}
        <div className="val-vitals-box">
          <div className="val-vitals-nums">
            <div className="val-vital-group">
              <span className="val-vital-lbl">GIÁP</span>
              <span className="val-shield-val val-mono">{Math.ceil(viewed.shield)}</span>
            </div>
            <div className="val-vital-group">
              <span className="val-vital-lbl">MÁU</span>
              <span className={`val-hp-val val-mono ${viewed.hp <= 30 ? 'is-low' : ''}`}>
                {Math.ceil(viewed.hp)}
              </span>
            </div>
          </div>
          <div className="val-vital-bars">
            <div className="val-bar-track">
              <div
                className="val-bar-fill-shield"
                style={{ width: `${Math.min(100, (viewed.shield / 50) * 100)}%` }}
              />
            </div>
            <div className="val-bar-track" style={{ height: 7 }}>
              <div
                className={`val-bar-fill-hp ${viewed.hp <= 30 ? 'is-low' : ''}`}
                style={{ width: `${Math.min(100, (viewed.hp / viewed.maxHp) * 100)}%` }}
              />
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 10,
              color: '#9eb0ab',
            }}
          >
            <strong style={{ color: agentSpec.palette.accent, textTransform: 'uppercase' }}>
              {agentSpec.name}
            </strong>
            <span className="val-mono" style={{ color: '#00f5d4', fontWeight: 800 }}>
              ¤ {viewed.creds.toLocaleString('en-US')}
            </span>
          </div>
        </div>

        {/* 4 Ability Slots */}
        <div className="val-abilities-strip val-hud-interactive">
          {(['C', 'Q', 'E', 'X'] as const).map((slot) => {
            const ab = agentSpec.abilities[slot];
            const isUlt = slot === 'X';
            const isEquipped = !isSpectating && equippedAbility === slot;
            const charges = isUlt ? (viewed.ultPoints >= viewed.ultMax ? 1 : 0) : viewed.abilityCharges[slot];
            const cdRemain =
              !isUlt && viewed.abilityCooldownUntil[slot] > snapshot.now
                ? Math.ceil((viewed.abilityCooldownUntil[slot] - snapshot.now) / 1000)
                : 0;
            const ultReady = isUlt && (viewed.ultPoints >= viewed.ultMax || snapshot.mode === 'range');
            const isEmpty = !isUlt && charges <= 0 && snapshot.mode !== 'range';

            return (
              <button
                key={slot}
                type="button"
                className={`val-ab-slot ${isEquipped ? 'is-equipped' : ''} ${ultReady ? 'is-ult-ready' : ''} ${isEmpty ? 'is-empty' : ''}`}
                onClick={() => {
                  if (!isSpectating) onSelectAbility(slot);
                }}
                title={`[${slot}] ${ab.viName}: ${ab.description}`}
              >
                <span className="val-ab-key val-mono">[{slot}]</span>
                <span className="val-ab-name">{ab.viName}</span>
                {isUlt ? (
                  <div
                    className="val-ult-pips"
                    aria-label={`Chiêu cuối ${viewed.ultPoints}/${viewed.ultMax}`}
                  >
                    {Array.from({ length: viewed.ultMax }).map((_, i) => (
                      <span
                        key={i}
                        className={`val-ult-pip ${i < viewed.ultPoints || snapshot.mode === 'range' ? 'is-on' : ''}`}
                      />
                    ))}
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <div className="val-charge-pips" style={{ marginTop: 0 }}>
                      {Array.from({ length: Math.max(1, ab.maxCharges) }).map((_, i) => (
                        <span
                          key={i}
                          className={`val-charge-pip ${i < charges || snapshot.mode === 'range' ? 'is-filled' : ''}`}
                          style={{ width: 10, height: 4 }}
                        />
                      ))}
                    </div>
                    {cdRemain > 0 ? (
                      <span className="val-mono" style={{ fontSize: 9.5, color: '#f5c542' }}>
                        {cdRemain}s
                      </span>
                    ) : null}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Weapon & Ammo Box */}
        <div className="val-weapon-box val-hud-interactive">
          <div className="val-ammo-head">
            <span className="val-weapon-title">{weaponSpec.name}</span>
            <div className="val-ammo-nums val-mono">
              {activeWeaponId === 'knife' ? (
                <span className="val-ammo-mag" style={{ fontSize: 16, color: '#00f5d4' }}>
                  CẬN CHIẾN
                </span>
              ) : (
                <>
                  <span
                    className={`val-ammo-mag ${weaponAmmo.mag <= Math.ceil(weaponSpec.magSize * 0.25) ? 'is-low' : ''}`}
                  >
                    {weaponAmmo.mag}
                  </span>
                  <span className="val-ammo-res">
                    / {snapshot.mode === 'range' ? '∞' : weaponAmmo.reserve}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="val-loadout-strip">
            <button
              type="button"
              className={`val-slot-pill ${viewed.activeSlot === 'primary' ? 'is-active' : ''}`}
              disabled={!viewed.primary || isSpectating}
              onClick={() => onSwitchWeapon('primary')}
            >
              [1] {viewed.primary ? VAL_WEAPONS[viewed.primary].name : 'Trống'}
            </button>
            <button
              type="button"
              className={`val-slot-pill ${viewed.activeSlot === 'secondary' ? 'is-active' : ''}`}
              disabled={isSpectating}
              onClick={() => onSwitchWeapon('secondary')}
            >
              [2] {VAL_WEAPONS[viewed.secondary].name}
            </button>
            <button
              type="button"
              className={`val-slot-pill ${viewed.activeSlot === 'melee' ? 'is-active' : ''}`}
              disabled={isSpectating}
              onClick={() => onSwitchWeapon('melee')}
            >
              [3] Dao
            </button>
            {isSpikeCarrier ? (
              <span className="val-slot-pill is-spike" title="Giữ [4] hoặc [F] trong Khu A/B để đặt Spike">
                [4] SPIKE
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Omen Tactical Smoke / Ult Map Selector */}
      {omenMapMode ? (
        <OmenTacticalMapOverlay
          snapshot={snapshot}
          viewerId={viewerId}
          mode={omenMapMode}
          onSelect={onOmenMapSelect}
          onCancel={onCancelOmenMap}
        />
      ) : null}
    </div>
  );
}

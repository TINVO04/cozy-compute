import {
  ASCENT_DEPTH,
  ASCENT_SITES,
  ASCENT_WIDTH,
  VAL_AGENTS,
  VAL_WEAPONS,
  getActiveMapBoxes,
  getSiteAtPosition,
  type ValAbilitySlot,
  type ValAgentId,
  type ValMatchSnapshot,
  type ValParticipantState,
  type ValRoundEndReason,
  type ValWeaponId,
  type ValWeaponSlot,
} from '@cozy/game-data';
import {
  AlertTriangle,
  Crosshair,
  LogOut,
  RotateCcw,
  Settings,
  ShoppingBag,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ValorantMinimap } from './ValorantMinimap';
import {
  AbilityIconSvg,
  AgentPortraitSvg,
  KillBannerMedallionSvg,
  ShieldCrestSvg,
  SpikeIconSvg,
  WeaponSilhouetteSvg,
} from './icons';
import type { ValRadioLine } from './voice';

export type ValCrosshairColor = 'green' | 'cyan' | 'white' | 'crimson';

export interface ValKillFeedItem {
  id: number;
  killerName: string;
  killerTeam: 'attack' | 'defense';
  killerAgent?: ValAgentId;
  victimName: string;
  weaponId?: ValWeaponId;
  abilitySlot?: ValAbilitySlot;
  weaponLabel: string;
  headshot: boolean;
}

export interface ValKillEmblemState {
  id: number;
  streak: number;
  headshot: boolean;
  label: string;
}

export interface ValorantHudProps {
  snapshot: ValMatchSnapshot;
  myId: string;
  expandedMap: boolean;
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
  brimMapMode: 'smoke' | 'orbital' | null;
  flashAlpha: number;
  nearsightAlpha: number;
  insideSmoke: 'jett' | 'omen' | 'brimstone' | null;
  smokeMembraneAlpha: number;
  omenTpAlpha: number;
  damageFlashAlpha: number;
  hitmarkerState: { alpha: number; headshot: boolean };
  killEmblem: ValKillEmblemState | null;
  bannerNotice: string | null;
  killFeed: ValKillFeedItem[];
  radioLines: ValRadioLine[];
  onToggleBuyMenu: () => void;
  onToggleScoreboard: () => void;
  onReturnLobby: () => void;
  onChangeCrosshairColor: (color: ValCrosshairColor) => void;
  onChangeSensitivity: (sens: number) => void;
  onSwitchWeapon: (slot: ValWeaponSlot) => void;
  onSelectAbility: (slot: ValAbilitySlot) => void;
  onOmenMapSelect: (targetX: number, targetZ: number) => void;
  onCancelOmenMap: () => void;
  onBrimDeploySmokes: (targets: Array<{ x: number; z: number }>) => void;
  onBrimOrbitalSelect: (targetX: number, targetZ: number) => void;
  onCancelBrimMap: () => void;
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

function HeadshotStarSvg() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-label="Headshot" className="val-hs-star">
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="#f5c542" strokeWidth="1.4" />
      <circle cx="8" cy="8" r="2.1" fill="#ff4655" />
      <line x1="8" y1="0.8" x2="8" y2="3.8" stroke="#f5c542" strokeWidth="1.4" />
      <line x1="8" y1="12.2" x2="8" y2="15.2" stroke="#f5c542" strokeWidth="1.4" />
      <line x1="0.8" y1="8" x2="3.8" y2="8" stroke="#f5c542" strokeWidth="1.4" />
      <line x1="12.2" y1="8" x2="15.2" y2="8" stroke="#f5c542" strokeWidth="1.4" />
    </svg>
  );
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

    ctx.fillStyle = '#1c183c';
    ctx.fillRect(sx, sz, (ASCENT_WIDTH - 2) * sx, (ASCENT_DEPTH - 2) * sz);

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

    for (const box of boxes) {
      if (box.y1 >= 3.2) continue;
      ctx.fillStyle = box.modeScope === '1v1_seal' ? 'rgba(255,70,85,0.45)' : '#0a0818';
      ctx.fillRect(box.x1 * sx, box.z1 * sz, (box.x2 - box.x1) * sx, (box.z2 - box.z1) * sz);
    }

    for (const s of snapshot.smokes) {
      ctx.beginPath();
      ctx.arc(s.x * sx, s.z * sz, s.radius * sx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(139, 92, 246, 0.42)';
      ctx.fill();
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    for (const p of snapshot.participants) {
      if (!p.alive || (viewer && p.team !== viewer.team)) continue;
      ctx.beginPath();
      ctx.arc(p.x * sx, p.z * sz, p.id === viewerId ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = p.id === viewerId ? '#f5c542' : '#00f5d4';
      ctx.fill();
    }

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
              MÀN · BẢN ĐỒ BÓNG TỐI CYBERNET FPS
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

function BrimstoneTacticalMapOverlay({
  snapshot,
  viewerId,
  mode,
  maxSmokes,
  onDeploySmokes,
  onOrbitalSelect,
  onCancel,
}: {
  snapshot: ValMatchSnapshot;
  viewerId: string;
  mode: 'smoke' | 'orbital';
  maxSmokes: number;
  onDeploySmokes: (targets: Array<{ x: number; z: number }>) => void;
  onOrbitalSelect: (x: number, z: number) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [markers, setMarkers] = useState<Array<{ x: number; z: number }>>([]);
  const [hoverWorld, setHoverWorld] = useState<{ x: number; z: number } | null>(null);

  const W = 408;
  const H = 340;
  const sx = W / ASCENT_WIDTH;
  const sz = H / ASCENT_DEPTH;
  const isOrbital = mode === 'orbital';

  // Reset markers when switching mode
  useEffect(() => {
    setMarkers([]);
  }, [mode]);

  // Keyboard shortcuts while Đốc Wrist iPad is open: Space confirms smokes, Backspace undoes
  useEffect(() => {
    if (isOrbital) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (markers.length > 0) {
          onDeploySmokes(markers);
        }
      } else if (e.code === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        setMarkers((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOrbital, markers, onDeploySmokes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const viewer = snapshot.participants.find((p) => p.id === viewerId);
    const boxes = getActiveMapBoxes(snapshot.mode, snapshot.phase === 'buy', snapshot.iceWalls);

    // Obsidian-Amber Military Tactical Pad Base
    ctx.fillStyle = isOrbital ? '#170b0d' : '#14110c';
    ctx.fillRect(0, 0, W, H);

    // Tactical grid lines
    ctx.strokeStyle = isOrbital ? 'rgba(255, 70, 85, 0.09)' : 'rgba(245, 158, 11, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 24; gx < W; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 24; gy < H; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // Playable floor
    ctx.fillStyle = isOrbital ? '#241417' : '#211c14';
    ctx.fillRect(sx, sz, (ASCENT_WIDTH - 2) * sx, (ASCENT_DEPTH - 2) * sz);

    // Sites A & B
    for (const site of ASCENT_SITES) {
      if (snapshot.mode === 'duel_1v1' && site.id === 'B') continue;
      ctx.fillStyle = 'rgba(245, 197, 66, 0.16)';
      ctx.fillRect(site.x1 * sx, site.z1 * sz, (site.x2 - site.x1) * sx, (site.z2 - site.z1) * sz);
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(site.x1 * sx, site.z1 * sz, (site.x2 - site.x1) * sx, (site.z2 - site.z1) * sz);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 16px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`SITE ${site.id}`, site.centerX * sx, site.centerZ * sz);
    }

    // Map architecture
    for (const box of boxes) {
      if (box.y1 >= 3.2) continue;
      ctx.fillStyle = box.modeScope === '1v1_seal' ? 'rgba(255, 70, 85, 0.48)' : '#0d0b09';
      ctx.fillRect(box.x1 * sx, box.z1 * sz, (box.x2 - box.x1) * sx, (box.z2 - box.z1) * sz);
    }

    // Active world smokes
    for (const s of snapshot.smokes) {
      ctx.beginPath();
      ctx.arc(s.x * sx, s.z * sz, s.radius * sx, 0, Math.PI * 2);
      ctx.fillStyle =
        s.kind === 'brimstone'
          ? 'rgba(180, 118, 68, 0.42)'
          : s.kind === 'omen'
            ? 'rgba(139, 92, 246, 0.34)'
            : 'rgba(56, 189, 248, 0.32)';
      ctx.fill();
      ctx.strokeStyle = s.kind === 'brimstone' ? '#f59e0b' : s.kind === 'omen' ? '#c4b5fd' : '#7dd3fc';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Active orbital strikes
    for (const st of snapshot.orbitalStrikes) {
      ctx.beginPath();
      ctx.arc(st.x * sx, st.z * sz, st.radius * sx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 70, 85, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#ff4655';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Alive teammates + self
    for (const p of snapshot.participants) {
      if (!p.alive || (viewer && p.team !== viewer.team)) continue;
      ctx.beginPath();
      ctx.arc(p.x * sx, p.z * sz, p.id === viewerId ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = p.id === viewerId ? '#fbbf24' : '#00f5d4';
      ctx.fill();
    }

    // Planted Spike
    if (snapshot.spike.status === 'planted' || snapshot.spike.status === 'defusing') {
      ctx.beginPath();
      ctx.arc(snapshot.spike.x * sx, snapshot.spike.z * sz, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4655';
      ctx.fill();
    }

    // Live cursor targeting reticle (drawn BEFORE numbered markers so #1/#2/#3 badges stay razor-sharp!)
    if (hoverWorld) {
      const hx = hoverWorld.x * sx;
      const hz = hoverWorld.z * sz;
      const rad = (isOrbital ? 5.2 : 4.1) * sx;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hx, hz, rad, 0, Math.PI * 2);
      ctx.fillStyle = isOrbital ? 'rgba(255, 70, 85, 0.22)' : 'rgba(251, 191, 36, 0.16)';
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = isOrbital ? '#ff4655' : '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);

      // Satellite crosshair lines
      ctx.strokeStyle = isOrbital ? 'rgba(255, 130, 140, 0.85)' : 'rgba(254, 240, 138, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hx - 10, hz);
      ctx.lineTo(hx + 10, hz);
      ctx.moveTo(hx, hz - 10);
      ctx.lineTo(hx, hz + 10);
      ctx.stroke();
      ctx.restore();
    }

    // Queued Đốc Sky Smoke Markers (#1, #2, #3)
    if (!isOrbital) {
      markers.forEach((m, idx) => {
        const mx = m.x * sx;
        const mz = m.z * sz;
        const mr = 4.1 * sx;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, mz, mr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.38)';
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(mx, mz, mr * 0.62, 0, Math.PI * 2);
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#14110c';
        ctx.beginPath();
        ctx.arc(mx, mz, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.font = '900 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`#${idx + 1}`, mx, mz + 0.5);
        ctx.restore();
      });
    }
  }, [hoverWorld, isOrbital, markers, snapshot, sx, sz, viewerId]);

  const getWorldPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.max(0, Math.min(W, e.clientX - rect.left));
    const py = Math.max(0, Math.min(H, e.clientY - rect.top));
    const clampedX = Math.max(1.8, Math.min(ASCENT_WIDTH - 1.8, (px / W) * ASCENT_WIDTH));
    const clampedZ = Math.max(1.8, Math.min(ASCENT_DEPTH - 1.8, (py / H) * ASCENT_DEPTH));
    return { x: clampedX, z: clampedZ };
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getWorldPos(e);
    if (isOrbital) {
      onOrbitalSelect(pos.x, pos.z);
      return;
    }
    // Clicking an existing smoke marker removes it; otherwise appends up to maxSmokes
    setMarkers((prev) => {
      const hitIdx = prev.findIndex((m) => Math.hypot(m.x - pos.x, m.z - pos.z) <= 2.4);
      if (hitIdx >= 0) {
        return prev.filter((_, i) => i !== hitIdx);
      }
      if (prev.length >= maxSmokes) {
        return [...prev.slice(1), pos];
      }
      return [...prev, pos];
    });
  };

  return (
    <div className="val-tactical-map-overlay is-brim" onClick={onCancel}>
      <div
        className={`val-tactical-map-card is-brim ${isOrbital ? 'is-orbital' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!isOrbital && markers.length > 0) {
            onDeploySmokes(markers);
          }
        }}
      >
        <div className="val-brim-map-header">
          <div>
            <div className={`val-brim-map-kicker ${isOrbital ? 'is-orbital' : ''}`}>
              {isOrbital
                ? 'ĐỐC · VỆ TINH KHÔNG KÍCH QUỸ ĐẠO'
                : 'ĐỐC · BẢN ĐỒ CỔ TAY CHIẾN THUẬT CYBERNET FPS'}
            </div>
            <strong className="val-brim-map-title">
              {isOrbital
                ? '[X] Không Kích Quỹ Đạo — Click để khai hỏa chùm Laser!'
                : `[E] Khói Không Phủ — Chọn tối đa ${maxSmokes} điểm khói (${markers.length}/${maxSmokes})`}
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
          className={`val-tactical-map-canvas ${isOrbital ? 'is-orbital' : 'is-brim'}`}
          onMouseMove={(e) => setHoverWorld(getWorldPos(e))}
          onMouseLeave={() => setHoverWorld(null)}
          onClick={handleCanvasClick}
        />

        {isOrbital ? (
          <div className="val-brim-map-hint is-orbital">
            Click Chuột Trái vào mục tiêu bất kỳ trên CyberNet FPS để phóng tia laser quỹ đạo hủy diệt (180
            DPS)!
          </div>
        ) : (
          <div className="val-brim-map-actions">
            <div className="val-brim-map-secondary">
              <button
                type="button"
                className="val-btn is-ghost is-sm"
                disabled={markers.length === 0}
                onClick={() => setMarkers((prev) => prev.slice(0, -1))}
              >
                <RotateCcw size={12} /> Hoàn Tác
              </button>
              <button
                type="button"
                className="val-btn is-ghost is-sm"
                disabled={markers.length === 0}
                onClick={() => setMarkers([])}
              >
                <Trash2 size={12} /> Xóa Hết
              </button>
            </div>
            <button
              type="button"
              className="val-btn is-amber val-brim-deploy-btn"
              disabled={markers.length === 0}
              onClick={() => onDeploySmokes(markers)}
            >
              XÁC NHẬN THẢ KHÓI (CHUỘT PHẢI / SPACE)
              {markers.length > 0 ? ` · ${markers.length}` : ''}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function ValorantHud({
  snapshot,
  myId,
  expandedMap,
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
  brimMapMode,
  flashAlpha,
  nearsightAlpha,
  insideSmoke,
  smokeMembraneAlpha,
  omenTpAlpha,
  damageFlashAlpha,
  hitmarkerState,
  killEmblem,
  bannerNotice,
  killFeed,
  radioLines,
  onToggleBuyMenu,
  onToggleScoreboard,
  onReturnLobby,
  onChangeCrosshairColor,
  onChangeSensitivity,
  onSwitchWeapon,
  onSelectAbility,
  onOmenMapSelect,
  onCancelOmenMap,
  onBrimDeploySmokes,
  onBrimOrbitalSelect,
  onCancelBrimMap,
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

  const isMapOverlayOpen = Boolean(omenMapMode || brimMapMode);
  const isSniperScope =
    (viewed.tourDeForceActive || activeWeaponId === 'operator' || activeWeaponId === 'marshal') &&
    adsZoom >= 2.0;
  const isReflexAds = !isSniperScope && adsZoom > 1.05;
  const xhairHex = CROSSHAIR_HEX[crosshairColor];
  const xhairGap = Math.round(4 + Math.min(26, crosshairSpread * 340));

  // Agent status FX & tactical states
  const isEmpressActive = viewed.empressUntil > snapshot.now;
  const empressRemainSec = isEmpressActive ? (viewed.empressUntil - snapshot.now) / 1000 : 0;
  const isDismissActive = viewed.dismissUntil > snapshot.now;
  const dismissRemainSec = isDismissActive ? (viewed.dismissUntil - snapshot.now) / 1000 : 0;
  const isDevourActive = viewed.devourUntil > snapshot.now;
  const isStimActive = viewed.stimBuffUntil > snapshot.now;
  const isRevealed = me.alive && me.revealUntil > snapshot.now;
  const isTailwindReady = me.alive && me.agent === 'jett' && me.tailwindReadyUntil > snapshot.now;
  const tailwindRemainSec = isTailwindReady ? (me.tailwindReadyUntil - snapshot.now) / 1000 : 0;
  const tailwindPct = isTailwindReady ? Math.max(0, Math.min(100, (tailwindRemainSec / 12) * 100)) : 0;

  // Màn [C] Shrouded Step 1.0s channel progress & swirling shadow-pull alpha
  const shroudedStep = viewed.shroudedStep;
  const shroudedPct = shroudedStep
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round(
            ((snapshot.now - shroudedStep.startedAt) /
              Math.max(1, shroudedStep.finishAt - shroudedStep.startedAt)) *
              100,
          ),
        ),
      )
    : 0;
  const effectiveOmenTpAlpha = Math.max(
    omenTpAlpha,
    shroudedStep ? Math.min(1, Math.max(0.18, shroudedPct / 100)) : 0,
  );

  // Màn [X] From The Shadows 2.8s channel progress
  const omenUltTarget = viewed.omenUltTarget;
  const omenUltRemMs = omenUltTarget ? Math.max(0, omenUltTarget.finishAt - snapshot.now) : 0;
  const omenUltPct = omenUltTarget
    ? Math.max(0, Math.min(100, Math.round((1 - omenUltRemMs / 2800) * 100)))
    : 0;

  // Lan active Soul Orb check for quick Q/E prompt
  const hasMySoulOrb =
    me.alive &&
    me.agent === 'reyna' &&
    snapshot.now >= me.dismissUntil &&
    snapshot.soulOrbs.some((o) => o.ownerId === me.id && o.expiresAt > snapshot.now);

  // Kim Rendezvous Anchor distance check (18m max range)
  const chamberAnchorDist =
    me.alive && me.agent === 'chamber' && me.chamberAnchor
      ? Math.hypot(viewerX - me.chamberAnchor.x, viewerZ - me.chamberAnchor.z)
      : null;
  const chamberAnchorInRange = chamberAnchorDist !== null && chamberAnchorDist <= 18.0;

  const brimMaxSmokes = snapshot.mode === 'range' ? 3 : Math.min(3, Math.max(1, me.abilityCharges.E));

  const spike = snapshot.spike;
  const isSpikeCarrier =
    snapshot.mode !== 'range' &&
    me.alive &&
    me.team === 'attack' &&
    (spike.status === 'carried' || spike.status === 'planting') &&
    (spike.carrierId === me.id || spike.planterId === me.id);
  const viewedHasSpike =
    snapshot.mode !== 'range' &&
    viewed.alive &&
    viewed.team === 'attack' &&
    (spike.status === 'carried' || spike.status === 'planting') &&
    (spike.carrierId === viewed.id || spike.planterId === viewed.id);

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
    topBannerSub = me.buyReady
      ? 'Đã sẵn sàng · Đang chờ đồng đội'
      : (me.team === 'attack' ? 'Tấn công' : 'Phòng thủ') + ' · [B] Mua đồ · [Enter] Sẵn sàng · [M] Bản đồ';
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
      abilityPrompt = `BÃO PHI TIÊU: ${me.bladeStormKnives}/5 · [Trái] Phi 1 dao · [Phải] Xả toàn bộ`;
    } else if (me.huntersFuryShots > 0 && snapshot.now <= me.huntersFuryUntil) {
      abilityPrompt = `CƠN THỊNH NỘ THỢ SĂN: ${me.huntersFuryShots}/3 tia xuyên tường · [Chuột Trái] Bắn`;
    } else if (me.tourDeForceActive && me.tourDeForceAmmo > 0) {
      abilityPrompt = `TOUR DE FORCE: ${me.tourDeForceAmmo}/5 · [Trái] Bắn 1 phát hạ · [Phải] Zoom 2.5×/5×`;
    } else if (me.headhunterActive) {
      abilityPrompt = `HEADHUNTER: ${me.headhunterAmmo}/8 · [Trái] Bắn xuyên tường · [Phải] Ngắm 1.5×`;
    } else if (equippedAbility && me.agent === 'phoenix' && equippedAbility === 'Q') {
      abilityPrompt = '[Chuột Trái] Flash Cong Trái · [Chuột Phải] Flash Cong Phải · [Esc] Hủy';
    } else if (equippedAbility && me.agent === 'sage' && equippedAbility === 'C') {
      abilityPrompt = `[Chuột Trái] Dựng Tường Băng · [Chuột Phải] Xoay Tường (${sageWallRotated ? 'Dọc' : 'Ngang'})`;
    } else if (equippedAbility && me.agent === 'sage' && equippedAbility === 'E') {
      abilityPrompt = '[Chuột Trái] Hồi Máu Đồng Đội (+100) · [Chuột Phải] Tự Hồi Máu (+50)';
    } else if (equippedAbility && me.agent === 'omen' && equippedAbility === 'C') {
      abilityPrompt = '[Chuột Trái] Dịch chuyển Bước Chân Bóng Tối (15m · 1.0s) · [Esc] Hủy';
    } else if (equippedAbility && me.agent === 'reyna' && equippedAbility === 'C') {
      abilityPrompt = '[Chuột Trái] Phóng Mắt Hư Không xuyên tường · [Esc] Hủy';
    } else if (equippedAbility && me.agent === 'brimstone' && equippedAbility === 'Q') {
      abilityPrompt = '[Chuột Trái] Bắn Lựu Đạn Cháy nảy tường (7s · 60 DPS) · [Esc] Hủy';
    } else if (
      equippedAbility &&
      me.agent === 'sova' &&
      (equippedAbility === 'Q' || equippedAbility === 'E')
    ) {
      abilityPrompt = `[Giữ Chuột Trái] Kéo dây cung · [Chuột Phải] Đổi nảy tường (${sovaBounces} nảy)`;
    } else if (equippedAbility) {
      const ab = VAL_AGENTS[me.agent ?? 'jett'].abilities[equippedAbility];
      abilityPrompt = `[${equippedAbility}] ${ab.viName} · Nhấn [Chuột Trái] kích hoạt · [Esc] Hủy`;
    }
  }

  const shieldKind = viewed.shield > 25 ? 'heavy' : viewed.shield > 0 ? 'light' : 'none';
  const ultReady =
    viewed.ultPoints >= viewed.ultMax ||
    snapshot.mode === 'range' ||
    (viewed.agent === 'chamber' && viewed.tourDeForceAmmo > 0);
  const ultEquipped =
    !isSpectating &&
    (equippedAbility === 'X' ||
      (viewed.agent === 'chamber' && viewed.tourDeForceActive) ||
      (viewed.agent === 'reyna' && isEmpressActive));
  const visibleRadioLines = radioLines.slice(-3);

  const smokeFlavorClass =
    insideSmoke === 'brimstone' ? 'is-brimstone' : insideSmoke === 'omen' ? 'is-omen' : 'is-jett';

  return (
    <div className="val-hud-layer">
      {/* Full-Screen Status FX: Hollow Smoke Ambient + 100% Opaque Solid/Membrane Smoke Blind */}
      {insideSmoke && insideSmoke !== 'brimstone' ? (
        <div className={`val-fx-smoke ${smokeFlavorClass}`} />
      ) : null}
      {smokeMembraneAlpha > 0.02 ? (
        <div
          className={`val-fx-smoke-membrane ${smokeFlavorClass}`}
          style={{ opacity: Math.min(0.97, smokeMembraneAlpha * 0.97) }}
          aria-hidden="true"
        />
      ) : null}

      {/* Màn [C] Shrouded Step Swirling Dark-Violet Shadow-Pull Vignette */}
      {effectiveOmenTpAlpha > 0.01 ? (
        <div
          className="val-fx-omen-tp"
          style={{
            opacity: Math.min(0.96, effectiveOmenTpAlpha),
            transform: `scale(${(1.24 - Math.min(1, effectiveOmenTpAlpha) * 0.24).toFixed(3)})`,
          }}
          aria-hidden="true"
        >
          <div className="val-fx-omen-tp-swirl" />
        </div>
      ) : null}

      {/* Lan Status Screen Auras: Empress / Dismiss Intangible / Devour Heal */}
      {isEmpressActive ? <div className="val-fx-reyna-empress" aria-hidden="true" /> : null}
      {isDevourActive ? <div className="val-fx-reyna-devour" aria-hidden="true" /> : null}
      {isDismissActive ? <div className="val-fx-reyna-dismiss" aria-hidden="true" /> : null}

      {nearsightAlpha > 0.01 ? (
        <div className="val-fx-nearsight" style={{ opacity: Math.min(1, nearsightAlpha) }} />
      ) : null}
      {flashAlpha > 0.01 ? (
        <div className="val-fx-flash" style={{ opacity: Math.min(1, flashAlpha) }} />
      ) : null}
      {damageFlashAlpha > 0.01 ? (
        <div className="val-fx-damage" style={{ opacity: Math.min(1, damageFlashAlpha) }} />
      ) : null}

      {/* Operator (2.5x / 5.0x), Marshal (3.5x) & Kim Tour De Force (2.5x / 5.0x) Optical Sniper Scope */}
      {isSniperScope ? (
        <div className={`val-scope-overlay ${viewed.tourDeForceActive ? 'is-gold' : ''}`} aria-hidden="true">
          <div className="val-scope-line-h" />
          <div className="val-scope-line-v" />
          <div className="val-scope-ring" />
          <div className="val-scope-dot" />
          <div className="val-scope-zoom-tag val-mono">
            {viewed.tourDeForceActive
              ? `TOUR DE FORCE · ${adsZoom >= 4.5 ? '5.0×' : '2.5×'}`
              : activeWeaponId === 'marshal'
                ? 'MARSHAL · 3.5×'
                : `OPERATOR · ${adsZoom >= 4.5 ? '5.0×' : '2.5×'}`}
          </div>
        </div>
      ) : null}

      {/* Holographic Reflex Sight Overlay when ADS-ing Rifles / SMGs / Heavy / Kim Headhunter */}
      {isReflexAds && !buyMenuOpen && !isMapOverlayOpen ? (
        <div className={`val-ads-reflex ${viewed.headhunterActive ? 'is-gold' : ''}`} aria-hidden="true">
          <div className="val-ads-reflex-ring" />
          <span className="val-ads-reflex-tag val-mono">
            {viewed.headhunterActive ? `HEADHUNTER · ${adsZoom.toFixed(2)}×` : `ADS · ${adsZoom.toFixed(2)}×`}
          </span>
        </div>
      ) : null}

      {/* Dynamic CyberNet FPS Crosshair */}
      {!isSniperScope && !buyMenuOpen && !isMapOverlayOpen ? (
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

      {/* Top-Left Tactical Rotating CyberNet FPS Minimap */}
      <ValorantMinimap
        expanded={expandedMap}
        snapshot={snapshot}
        viewerId={viewerId}
        viewerX={viewerX}
        viewerY={viewerY}
        viewerZ={viewerZ}
        viewerYaw={viewerYaw}
        viewerMakingNoise={viewerMakingNoise}
      />

      {/* Top-Center Authentic Riot Scoreboard Strip + Real Agent Head Portraits */}
      <div className="val-top-bar">
        <div className="val-team-strip" aria-label="Đội hình Phe Tấn Công">
          {attackers.map((p) => {
            const ag = p.agent ?? 'jett';
            const isAlly = p.team === me.team;
            const hasSpike =
              snapshot.mode !== 'range' &&
              p.alive &&
              (spike.status === 'carried' || spike.status === 'planting') &&
              (spike.carrierId === p.id || spike.planterId === p.id);
            return (
              <div
                key={p.id}
                className={`val-agent-portrait-pip ${isAlly ? 'is-ally' : 'is-enemy'} ${!p.alive ? 'is-dead' : ''} ${p.id === viewerId ? 'is-viewed' : ''}`}
                title={`${p.name} (${VAL_AGENTS[ag].name})`}
              >
                <AgentPortraitSvg agent={ag} size={24} />
                {!p.alive ? (
                  <span className="val-portrait-dead-x" aria-hidden="true">
                    ✕
                  </span>
                ) : null}
                {isAlly && hasSpike ? (
                  <span className="val-portrait-spike-dot" title="Đang cầm Spike" />
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="val-score-core">
          <div className="val-score-num is-atk val-mono" title="Điểm Phe Tấn Công">
            {snapshot.scoreAttack}
          </div>
          <div className="val-clock-box">
            {isPlanted ? (
              <div className="val-clock-spike-wrap">
                <SpikeIconSvg size={13} color="#ff4655" />
                <span className="val-clock-val val-mono is-spike">{formatClock(remainMs)}</span>
              </div>
            ) : (
              <div className="val-clock-val val-mono">
                {snapshot.mode === 'range' ? 'RANGE' : formatClock(remainMs)}
              </div>
            )}
            <div className="val-clock-sub">
              {isPlanted
                ? `SPIKE KHU ${snapshot.spike.site ?? 'A'}`
                : snapshot.mode === 'range'
                  ? 'PHÒNG TẬP'
                  : snapshot.mode === 'competitive_5v5'
                    ? `VÒNG ${snapshot.roundNumber}`
                    : `VÒNG ${snapshot.roundNumber}`}
            </div>
          </div>
          <div className="val-score-num is-def val-mono" title="Điểm Phe Phòng Thủ">
            {snapshot.scoreDefense}
          </div>
        </div>

        <div className="val-team-strip" aria-label="Đội hình Phe Phòng Thủ">
          {defenders.map((p) => {
            const ag = p.agent ?? 'jett';
            const isAlly = p.team === me.team;
            return (
              <div
                key={p.id}
                className={`val-agent-portrait-pip ${isAlly ? 'is-ally' : 'is-enemy'} ${!p.alive ? 'is-dead' : ''} ${p.id === viewerId ? 'is-viewed' : ''}`}
                title={`${p.name} (${VAL_AGENTS[ag].name})`}
              >
                <AgentPortraitSvg agent={ag} size={24} />
                {!p.alive ? (
                  <span className="val-portrait-dead-x" aria-hidden="true">
                    ✕
                  </span>
                ) : null}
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
          <AgentPortraitSvg agent={viewed.agent ?? 'jett'} size={20} />
          <span>
            Đang theo dõi: <strong>{viewed.name}</strong> ({agentSpec.name}) · Chuột Trái đổi góc nhìn
          </span>
        </button>
      ) : null}

      {/* Top-Right Compact Toolbar + Settings Popover + Authentic Silhouette Kill Feed */}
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

        {/* Authentic CyberNet FPS Kill Feed with Weapon Silhouettes & Headshot Starburst */}
        <div className="val-kill-feed" aria-live="polite">
          {killFeed.map((entry) => {
            const isAllyKill = entry.killerTeam === me.team;
            const chamberGoldenWeapon =
              entry.killerAgent === 'chamber' && entry.abilitySlot === 'Q'
                ? 'headhunter'
                : entry.killerAgent === 'chamber' && entry.abilitySlot === 'X'
                  ? 'tour_de_force'
                  : null;
            return (
              <div key={entry.id} className={`val-kill-row ${isAllyKill ? 'is-ally-kill' : 'is-enemy-kill'}`}>
                <span className="val-kill-name" style={{ color: isAllyKill ? '#00f5d4' : '#ff6b78' }}>
                  {entry.killerName}
                </span>
                <span className="val-kill-weapon-sil">
                  {chamberGoldenWeapon ? (
                    <WeaponSilhouetteSvg
                      weapon={chamberGoldenWeapon}
                      width={chamberGoldenWeapon === 'tour_de_force' ? 48 : 40}
                      height={16}
                      color="#f5c542"
                    />
                  ) : entry.weaponId ? (
                    <WeaponSilhouetteSvg weapon={entry.weaponId} width={42} height={16} color="#ece8e1" />
                  ) : entry.killerAgent && entry.abilitySlot ? (
                    <AbilityIconSvg
                      agent={entry.killerAgent}
                      slot={entry.abilitySlot}
                      size={15}
                      color="#f5c542"
                    />
                  ) : (
                    <span className="val-kill-weapon">{entry.weaponLabel}</span>
                  )}
                </span>
                {entry.headshot ? <HeadshotStarSvg /> : null}
                <span className="val-kill-name" style={{ color: isAllyKill ? '#ff8f98' : '#00f5d4' }}>
                  {entry.victimName}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Left-Side Radio Comms / Voice Subtitles */}
      {visibleRadioLines.length > 0 ? (
        <div className="val-radio-strip" aria-live="polite">
          {visibleRadioLines.map((line) => (
            <div
              key={line.id}
              className={`val-radio-line ${line.isAnnouncer ? 'is-announcer' : ''}`}
              style={{ borderLeftColor: line.accent }}
            >
              {line.agent ? (
                <AgentPortraitSvg agent={line.agent} size={20} />
              ) : (
                <span className="val-radio-protocol-badge">◆</span>
              )}
              <span className="val-radio-speaker" style={{ color: line.accent }}>
                {line.speaker}:
              </span>
              <span className="val-radio-text">“{line.text}”</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Subtle Bottom-Left Pointer-Lock Hint (NEVER blocks center 3D view!) */}
      {!pointerLocked && !buyMenuOpen && !isMapOverlayOpen && snapshot.phase !== 'match_end' ? (
        <div className="val-lock-hint-bl">
          Click màn hình khóa tâm 3D · <span style={{ color: '#00f5d4' }}>[B] Mua đồ</span> ·{' '}
          <span style={{ color: '#f5c542' }}>[Esc] Nhả chuột</span>
        </div>
      ) : null}

      {/* Top-Center Live Status Alert Strip (Ưng Revealed, Lan Empress/Dismiss/Devour, Stim) */}
      {isRevealed || isEmpressActive || isDismissActive || isDevourActive || isStimActive ? (
        <div className="val-status-alert-strip" aria-live="polite">
          {isRevealed ? (
            <div className="val-status-badge is-revealed">
              <AlertTriangle size={12} /> ⚠ BỊ PHÁT HIỆN (REVEALED)
            </div>
          ) : null}
          {isDismissActive ? (
            <div className="val-status-badge is-dismiss">
              BẤT DIỆT (INTANGIBLE) · <span className="val-mono">{dismissRemainSec.toFixed(1)}s</span>
            </div>
          ) : null}
          {isEmpressActive ? (
            <div className="val-status-badge is-empress">
              NỮ HOÀNG (EMPRESS) · <span className="val-mono">{empressRemainSec.toFixed(1)}s</span>
            </div>
          ) : null}
          {isDevourActive ? <div className="val-status-badge is-devour">HẤP THỤ LINH HỒN</div> : null}
          {isStimActive ? <div className="val-status-badge is-stim">STIM BEACON · +15% TỐC ĐỘ</div> : null}
        </div>
      ) : null}

      {/* Center Action Stack: Winged Kill Banner Medallion, Channel Bars, Spike Progress, Ưng Charge, Prompts */}
      <div className="val-center-stack">
        {killEmblem ? (
          <div key={killEmblem.id} className="val-kill-medallion-wrap">
            <KillBannerMedallionSvg streak={killEmblem.streak} headshot={killEmblem.headshot} size={84} />
            <span className="val-kill-medallion-label">{killEmblem.label}</span>
          </div>
        ) : null}

        {/* Màn [C] Shrouded Step 1.0s Cast Progress Bar */}
        {shroudedStep ? (
          <div className="val-progress-card is-violet">
            <div className="val-progress-head">
              <span style={{ color: '#c4b5fd' }}>ĐANG DỊCH CHUYỂN · BƯỚC CHÂN BÓNG TỐI</span>
              <span className="val-mono" style={{ color: '#e9d5ff' }}>
                {shroudedPct}%
              </span>
            </div>
            <div className="val-progress-track">
              <div className="val-progress-fill is-violet" style={{ width: `${shroudedPct}%` }} />
            </div>
          </div>
        ) : null}

        {/* Màn [X] From The Shadows Cast Progress Bar + Cancel Prompt */}
        {omenUltTarget ? (
          <div className="val-progress-card is-violet">
            <div className="val-progress-head">
              <span style={{ color: '#c4b5fd' }}>TỪ BÓNG ĐÊM · TỤ HÌNH BÓNG</span>
              <span className="val-mono" style={{ color: '#f5c542' }}>
                {(omenUltRemMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="val-progress-track">
              <div className="val-progress-fill is-violet" style={{ width: `${omenUltPct}%` }} />
            </div>
            {me.omenUltTarget ? (
              <div className="val-progress-foot-hint">Nhấn [X] lần nữa để HỦY DỊCH CHUYỂN</div>
            ) : null}
          </div>
        ) : null}

        {/* Gió Tailwind Ready Countdown Bar */}
        {isTailwindReady ? (
          <div className="val-progress-card is-cyan">
            <div className="val-progress-head">
              <span style={{ color: '#38bdf8' }}>THUẬN PHONG SẴN SÀNG · NHẤN [E] LƯỚT</span>
              <span className="val-mono" style={{ color: '#e0f2fe' }}>
                {tailwindRemainSec.toFixed(1)}s
              </span>
            </div>
            <div className="val-progress-track">
              <div className="val-progress-fill is-cyan" style={{ width: `${Math.round(tailwindPct)}%` }} />
            </div>
          </div>
        ) : null}

        {/* Ưng Bow Charge Bar */}
        {me.alive && me.agent === 'sova' && (equippedAbility === 'Q' || equippedAbility === 'E') ? (
          <div className="val-progress-card">
            <div className="val-progress-head">
              <span style={{ color: '#38bdf8' }}>
                {equippedAbility === 'E' ? 'TÊN TRINH SÁT' : 'TÊN SỐC ĐIỆN'} · {sovaBounces} NẢY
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

        {/* Contextual Prompts: Lan Soul Orb, Kim Anchor Range, Ability & Spike Prompts */}
        {hasMySoulOrb ? (
          <div className="val-context-pill is-reyna">[Q] Hấp Thụ · [E] Bất Diệt (Có Cầu Linh Hồn!)</div>
        ) : null}
        {chamberAnchorDist !== null ? (
          <div className={`val-context-pill ${chamberAnchorInRange ? 'is-gold-teal' : 'is-warn'}`}>
            {chamberAnchorInRange
              ? `MỎ NEO RENDEZVOUS: TRONG TẦM [E] DỊCH CHUYỂN (${chamberAnchorDist.toFixed(1)}m)`
              : `NGOÀI TẦM MỎ NEO (${chamberAnchorDist.toFixed(1)}m / 18m)`}
          </div>
        ) : null}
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

      {/* BOTTOM-CENTER UNIFIED ICONIC RIOT CyberNet FPS TACTICAL BAR */}
      <div className="val-tactical-dock val-hud-interactive">
        {/* Left Cluster: Shield Crest + Shield Val | Clean Large HP + Micro-bars */}
        <div className="val-dock-vitals">
          <div className="val-dock-shield">
            <ShieldCrestSvg kind={shieldKind} size={22} />
            <span className="val-dock-shield-num val-mono">{Math.ceil(viewed.shield)}</span>
          </div>
          <div className="val-dock-vsep" />
          <div className="val-dock-hp-wrap">
            <span className={`val-dock-hp-num val-mono ${viewed.hp <= 30 ? 'is-low' : ''}`}>
              {Math.ceil(viewed.hp)}
            </span>
            <div className="val-dock-hp-track">
              <div
                className={`val-dock-hp-fill ${viewed.hp <= 30 ? 'is-low' : ''}`}
                style={{ width: `${Math.min(100, (viewed.hp / viewed.maxHp) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Center Cluster: [C] [Q] [E] Ability Icons + Diamond Charge Pips + Central Angled Hex Ult [X] */}
        <div className="val-dock-abilities">
          {(['C', 'Q', 'E'] as const).map((slot) => {
            const ab = agentSpec.abilities[slot];
            const isChamberQActive = agentSpec.id === 'chamber' && slot === 'Q' && viewed.headhunterActive;
            const isChamberEActive =
              agentSpec.id === 'chamber' && slot === 'E' && viewed.chamberAnchor !== null;
            const isEquipped = !isSpectating && (equippedAbility === slot || isChamberQActive);
            const rawCharges =
              agentSpec.id === 'chamber' && slot === 'Q'
                ? Math.max(viewed.headhunterAmmo, viewed.abilityCharges.Q)
                : viewed.abilityCharges[slot];
            const reynaSharedAvail =
              agentSpec.id === 'reyna' &&
              (slot === 'Q' || slot === 'E') &&
              (viewed.abilityCharges.Q > 0 ||
                viewed.abilityCharges.E > 0 ||
                (slot === 'E' && isEmpressActive));
            const cdRemain =
              viewed.abilityCooldownUntil[slot] > snapshot.now
                ? Math.ceil((viewed.abilityCooldownUntil[slot] - snapshot.now) / 1000)
                : 0;
            const isEmpty =
              rawCharges <= 0 &&
              snapshot.mode !== 'range' &&
              !reynaSharedAvail &&
              !isChamberEActive &&
              !isChamberQActive;
            const pipCount = Math.max(1, Math.min(4, ab.maxCharges));
            const showNumericPips = ab.maxCharges > 4;

            return (
              <button
                key={slot}
                type="button"
                className={`val-dock-ab ${isEquipped ? 'is-equipped' : ''} ${isChamberEActive ? 'is-anchored' : ''} ${isEmpty ? 'is-empty' : ''}`}
                onClick={() => {
                  if (!isSpectating) onSelectAbility(slot);
                }}
                title={`[${slot}] ${ab.viName}: ${ab.description}`}
              >
                <span className="val-dock-ab-key val-mono">{slot}</span>
                <div className="val-dock-ab-icon-box">
                  <AbilityIconSvg
                    agent={agentSpec.id}
                    slot={slot}
                    size={22}
                    color={
                      isEquipped
                        ? isChamberQActive
                          ? '#f5c542'
                          : '#ff4655'
                        : isChamberEActive
                          ? '#00f5d4'
                          : isEmpty
                            ? '#64748b'
                            : '#ece8e1'
                    }
                  />
                  {cdRemain > 0 ? <span className="val-dock-ab-cd val-mono">{cdRemain}</span> : null}
                </div>
                {showNumericPips ? (
                  <span className="val-dock-ab-num val-mono">
                    {snapshot.mode === 'range' ? ab.maxCharges : rawCharges}/{ab.maxCharges}
                  </span>
                ) : (
                  <div className="val-diamond-pips is-compact">
                    {Array.from({ length: pipCount }).map((_, i) => (
                      <span
                        key={i}
                        className={`val-diamond-pip is-xs ${i < rawCharges || snapshot.mode === 'range' || (slot === 'E' && agentSpec.id === 'reyna' && isEmpressActive) ? 'is-filled' : ''}`}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}

          {/* Central Angled Hexagonal Ultimate Core [X] */}
          <button
            type="button"
            className={`val-dock-ult-hex ${ultReady ? 'is-ready' : ''} ${ultEquipped ? 'is-equipped' : ''}`}
            onClick={() => {
              if (!isSpectating) onSelectAbility('X');
            }}
            title={`[X] ${agentSpec.abilities.X.viName} (${viewed.ultPoints}/${viewed.ultMax}): ${agentSpec.abilities.X.description}`}
          >
            <div className="val-ult-hex-shell">
              <AbilityIconSvg
                agent={agentSpec.id}
                slot="X"
                size={22}
                color={ultReady ? '#0f1923' : '#ece8e1'}
              />
            </div>
            <span className="val-dock-ult-key val-mono">X</span>
            <div className="val-dock-ult-pips" aria-label={`Chiêu cuối ${viewed.ultPoints}/${viewed.ultMax}`}>
              {Array.from({ length: viewed.ultMax }).map((_, i) => (
                <span
                  key={i}
                  className={`val-dock-ult-pip ${i < viewed.ultPoints || snapshot.mode === 'range' ? 'is-on' : ''}`}
                />
              ))}
            </div>
          </button>
        </div>

        {/* Right Cluster: Crisp Bold Ammo + Active Weapon / Kim Golden Weapon + Reload Bar */}
        <div
          className={`val-dock-ammo ${viewed.headhunterActive || viewed.tourDeForceActive ? 'is-golden' : ''}`}
        >
          {viewed.tourDeForceActive ? (
            <div className="val-dock-ammo-main val-mono">
              <WeaponSilhouetteSvg weapon="tour_de_force" width={54} height={18} color="#f5c542" />
              <span className="val-dock-ammo-mag is-gold">{viewed.tourDeForceAmmo}</span>
              <span className="val-dock-ammo-sep">/</span>
              <span className="val-dock-ammo-res">5</span>
            </div>
          ) : viewed.headhunterActive ? (
            <div className="val-dock-ammo-main val-mono">
              <WeaponSilhouetteSvg weapon="headhunter" width={40} height={18} color="#f5c542" />
              <span className="val-dock-ammo-mag is-gold">{viewed.headhunterAmmo}</span>
              <span className="val-dock-ammo-sep">/</span>
              <span className="val-dock-ammo-res">8</span>
            </div>
          ) : viewed.bladeStormKnives > 0 ? (
            <div className="val-dock-ammo-main val-mono">
              <span className="val-dock-ammo-mag" style={{ color: '#38bdf8' }}>
                {viewed.bladeStormKnives}
              </span>
              <span className="val-dock-ammo-sep">/</span>
              <span className="val-dock-ammo-res">5</span>
            </div>
          ) : viewed.huntersFuryShots > 0 && snapshot.now <= viewed.huntersFuryUntil ? (
            <div className="val-dock-ammo-main val-mono">
              <span className="val-dock-ammo-mag" style={{ color: '#60a5fa' }}>
                {viewed.huntersFuryShots}
              </span>
              <span className="val-dock-ammo-sep">/</span>
              <span className="val-dock-ammo-res">3</span>
            </div>
          ) : activeWeaponId === 'knife' ? (
            <div className="val-dock-ammo-main">
              <span className="val-dock-ammo-melee val-mono">CẬN CHIẾN</span>
            </div>
          ) : (
            <div className="val-dock-ammo-main val-mono">
              <span
                className={`val-dock-ammo-mag ${weaponAmmo.mag <= Math.ceil(weaponSpec.magSize * 0.25) ? 'is-low' : ''}`}
              >
                {weaponAmmo.mag}
              </span>
              <span className="val-dock-ammo-sep">/</span>
              <span className="val-dock-ammo-res">
                {snapshot.mode === 'range' ? '∞' : weaponAmmo.reserve}
              </span>
            </div>
          )}
          <div className="val-dock-weapon-meta">
            <span
              className={`val-dock-weapon-name ${viewed.headhunterActive || viewed.tourDeForceActive ? 'is-gold' : ''}`}
            >
              {viewed.tourDeForceActive
                ? 'TOUR DE FORCE'
                : viewed.headhunterActive
                  ? 'HEADHUNTER'
                  : viewed.bladeStormKnives > 0
                    ? 'BÃO PHI TIÊU'
                    : viewed.huntersFuryShots > 0 && snapshot.now <= viewed.huntersFuryUntil
                      ? 'CƠN THỊNH NỘ'
                      : weaponSpec.name}
            </span>
            {reloadProgress > 0 ? (
              <div className="val-dock-reload-track" title="Đang nạp đạn">
                <div
                  className="val-dock-reload-fill"
                  style={{ width: `${Math.round(reloadProgress * 100)}%` }}
                />
              </div>
            ) : (
              <span className="val-dock-creds-mini val-mono">¤ {viewed.creds.toLocaleString('en-US')}</span>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT VERTICAL WEAPON SILHOUETTE STACK (1:1 CyberNet FPS) */}
      <div className="val-weapon-stack val-hud-interactive" aria-label="Kho trang bị mang theo">
        {viewed.tourDeForceActive ? (
          <div className="val-weapon-stack-row is-active is-golden" title="Tour De Force (Tuyệt Tác)">
            <WeaponSilhouetteSvg weapon="tour_de_force" width={82} height={24} color="#f5c542" />
            <span className="val-stack-key val-mono">X</span>
          </div>
        ) : null}

        {viewed.headhunterActive ? (
          <div className="val-weapon-stack-row is-active is-golden" title="Headhunter (Súng Lục Vàng)">
            <WeaponSilhouetteSvg weapon="headhunter" width={58} height={22} color="#f5c542" />
            <span className="val-stack-key val-mono">Q</span>
          </div>
        ) : null}

        {viewed.primary ? (
          <button
            type="button"
            className={`val-weapon-stack-row ${!viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'primary' ? 'is-active' : ''}`}
            disabled={isSpectating}
            onClick={() => onSwitchWeapon('primary')}
            title={`[1] ${VAL_WEAPONS[viewed.primary].name}`}
          >
            <WeaponSilhouetteSvg
              weapon={viewed.primary}
              width={78}
              height={24}
              color={
                !viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'primary'
                  ? '#ffffff'
                  : '#9eb0ab'
              }
            />
            <span className="val-stack-key val-mono">1</span>
          </button>
        ) : null}

        <button
          type="button"
          className={`val-weapon-stack-row ${!viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'secondary' ? 'is-active' : ''}`}
          disabled={isSpectating}
          onClick={() => onSwitchWeapon('secondary')}
          title={`[2] ${VAL_WEAPONS[viewed.secondary].name}`}
        >
          <WeaponSilhouetteSvg
            weapon={viewed.secondary}
            width={54}
            height={20}
            color={
              !viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'secondary'
                ? '#ffffff'
                : '#9eb0ab'
            }
          />
          <span className="val-stack-key val-mono">2</span>
        </button>

        <button
          type="button"
          className={`val-weapon-stack-row ${!viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'melee' ? 'is-active' : ''}`}
          disabled={isSpectating}
          onClick={() => onSwitchWeapon('melee')}
          title="[3] Dao Chiến Thuật"
        >
          <WeaponSilhouetteSvg
            weapon="knife"
            width={48}
            height={18}
            color={
              !viewed.headhunterActive && !viewed.tourDeForceActive && viewed.activeSlot === 'melee'
                ? '#ffffff'
                : '#9eb0ab'
            }
          />
          <span className="val-stack-key val-mono">3</span>
        </button>

        {viewedHasSpike ? (
          <div className="val-weapon-stack-row is-spike" title="Giữ [4] hoặc [F] trong Khu A/B để đặt Spike">
            <span className="val-stack-spike-lbl">SPIKE</span>
            <SpikeIconSvg size={18} color="#f5c542" />
            <span className="val-stack-key val-mono">4</span>
          </div>
        ) : null}
      </div>

      {/* Màn Tactical Smoke / Ult Map Selector */}
      {omenMapMode ? (
        <OmenTacticalMapOverlay
          snapshot={snapshot}
          viewerId={viewerId}
          mode={omenMapMode}
          onSelect={onOmenMapSelect}
          onCancel={onCancelOmenMap}
        />
      ) : null}

      {/* Đốc Multi-Smoke Wrist iPad & Orbital Strike Satellite Map */}
      {brimMapMode ? (
        <BrimstoneTacticalMapOverlay
          snapshot={snapshot}
          viewerId={viewerId}
          mode={brimMapMode}
          maxSmokes={brimMaxSmokes}
          onDeploySmokes={onBrimDeploySmokes}
          onOrbitalSelect={onBrimOrbitalSelect}
          onCancel={onCancelBrimMap}
        />
      ) : null}
    </div>
  );
}

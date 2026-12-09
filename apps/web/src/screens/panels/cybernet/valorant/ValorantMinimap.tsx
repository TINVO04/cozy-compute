import {
  ASCENT_DEPTH,
  ASCENT_MAP_RAMPS,
  ASCENT_SITES,
  ASCENT_WIDTH,
  VAL_PLAYER_EYE_CROUCH,
  VAL_PLAYER_EYE_STAND,
  getActiveMapBoxes,
  getSiteAtPosition,
  hasLineOfSight3D,
  type ValMatchSnapshot,
  type ValParticipantState,
} from '@cozy/game-data';
import { useEffect, useRef } from 'react';

export interface ValorantMinimapProps {
  snapshot: ValMatchSnapshot;
  viewerId: string;
  viewerX: number;
  viewerY: number;
  viewerZ: number;
  viewerYaw: number;
  viewerMakingNoise: boolean;
}

const SIZE = 148;
const HALF = SIZE / 2;
const SCALE = 3.25;

function getZoneCallout(x: number, z: number, mode: ValMatchSnapshot['mode']): string {
  const site = getSiteAtPosition(x, z, mode);
  if (site) return site.name;
  if (z >= 31.4) return 'Sảnh Tấn Công';
  if (z <= 8.2) return 'Sảnh Phòng Thủ';
  if (x <= 17.8 && z > 21.8) return 'Cổng A Main';
  if (x >= 30.2 && z > 21.8 && mode !== 'duel_1v1') return 'Cổng B Main';
  if (x >= 18.2 && x <= 29.8) return 'Đường Giữa Mid';
  if (x < 18.2 && z < 11.2) return 'A Heaven';
  return 'Ascent · Biên Hòa';
}

export function ValorantMinimap({
  snapshot,
  viewerId,
  viewerX,
  viewerY,
  viewerZ,
  viewerYaw,
  viewerMakingNoise,
}: ValorantMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const viewer = snapshot.participants.find((p) => p.id === viewerId) ?? null;
    const viewerTeam = viewer?.team ?? 'attack';
    const buyActive = snapshot.phase === 'buy';
    const staticBoxes = getActiveMapBoxes(snapshot.mode, buyActive, []);
    const allBoxes = getActiveMapBoxes(snapshot.mode, buyActive, snapshot.iceWalls);
    const fireWalls = snapshot.fires.filter((f) => f.kind === 'wall_seg');

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#0a121a';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(236, 232, 225, 0.05)';
    ctx.lineWidth = 1;
    for (let g = 24; g < SIZE; g += 24) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, SIZE);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(SIZE, g);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(HALF, HALF);
    ctx.rotate(viewerYaw);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-viewerX, -viewerZ);

    // Map playable floor
    ctx.fillStyle = '#182634';
    ctx.fillRect(0, 0, ASCENT_WIDTH, ASCENT_DEPTH);

    // Ramps
    ctx.fillStyle = '#24384c';
    for (const r of ASCENT_MAP_RAMPS) {
      ctx.fillRect(r.x1, r.z1, r.x2 - r.x1, r.z2 - r.z1);
    }

    // Site A & B zones
    for (const site of ASCENT_SITES) {
      if (snapshot.mode === 'duel_1v1' && site.id === 'B') continue;
      ctx.fillStyle = 'rgba(245, 197, 66, 0.14)';
      ctx.fillRect(site.x1, site.z1, site.x2 - site.x1, site.z2 - site.z1);
      ctx.strokeStyle = 'rgba(245, 197, 66, 0.55)';
      ctx.lineWidth = 0.25;
      ctx.strokeRect(site.x1, site.z1, site.x2 - site.x1, site.z2 - site.z1);
    }

    // Map architecture boxes & buy barriers
    for (const box of staticBoxes) {
      // Skip elevated roof/lintel arches so doorways stay crisp on radar
      if (box.y1 >= 3.2) continue;
      if (box.buyBarrier) {
        ctx.fillStyle = box.buyBarrier === 'attack' ? 'rgba(255, 70, 85, 0.85)' : 'rgba(0, 245, 212, 0.85)';
      } else if (box.modeScope === '1v1_seal') {
        ctx.fillStyle = 'rgba(255, 70, 85, 0.52)';
      } else if (box.walkableTop && box.y2 <= 2.45) {
        ctx.fillStyle = '#2d4053';
      } else {
        ctx.fillStyle = '#0c141d';
      }
      ctx.fillRect(box.x1, box.z1, box.x2 - box.x1, box.z2 - box.z1);
    }

    // Slow zones (icy blue)
    for (const slow of snapshot.slows) {
      ctx.beginPath();
      ctx.arc(slow.x, slow.z, slow.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.lineWidth = 0.2;
      ctx.stroke();
    }

    // Fire zones (Phoenix Blaze / Hot Hands)
    for (const fire of snapshot.fires) {
      ctx.beginPath();
      ctx.arc(fire.x, fire.z, fire.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.44)';
      ctx.fill();
    }

    // Sage Ice Wall segments
    for (const seg of snapshot.iceWalls) {
      if (seg.hp <= 0) continue;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.fillRect(seg.x1, seg.z1, seg.x2 - seg.x1, seg.z2 - seg.z1);
    }

    // Smokes (Omen purple / Jett cyan hollow spheres)
    for (const smoke of snapshot.smokes) {
      ctx.beginPath();
      ctx.arc(smoke.x, smoke.z, smoke.radius, 0, Math.PI * 2);
      ctx.fillStyle = smoke.kind === 'omen' ? 'rgba(139, 92, 246, 0.46)' : 'rgba(56, 189, 248, 0.42)';
      ctx.fill();
      ctx.strokeStyle = smoke.kind === 'omen' ? '#a78bfa' : '#7dd3fc';
      ctx.lineWidth = 0.28;
      ctx.stroke();
    }

    // Sova Recon Bolts
    for (const bolt of snapshot.reconBolts) {
      ctx.beginPath();
      ctx.arc(bolt.x, bolt.z, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
    }

    // Upright Site A/B labels
    for (const site of ASCENT_SITES) {
      if (snapshot.mode === 'duel_1v1' && site.id === 'B') continue;
      ctx.save();
      ctx.translate(site.centerX, site.centerZ);
      ctx.rotate(-viewerYaw);
      ctx.fillStyle = 'rgba(245, 197, 66, 0.9)';
      ctx.font = 'bold 3.2px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(site.id, 0, 0);
      ctx.restore();
    }

    // Spike marker (dropped / planted / defusing)
    const spike = snapshot.spike;
    const showWorldSpike =
      snapshot.mode !== 'range' &&
      (spike.status === 'dropped' || spike.status === 'planted' || spike.status === 'defusing');
    if (showWorldSpike) {
      const blink = Math.floor(snapshot.now / 320) % 2 === 0;
      ctx.save();
      ctx.translate(spike.x, spike.z);
      ctx.fillStyle =
        spike.status === 'planted' || spike.status === 'defusing'
          ? blink
            ? '#ff4655'
            : '#f5c542'
          : '#f5c542';
      ctx.beginPath();
      ctx.moveTo(0, -1.15);
      ctx.lineTo(1.15, 0);
      ctx.lineTo(0, 1.15);
      ctx.lineTo(-1.15, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Alive teammates for shared LOS enemy spotting
    const aliveAllies: ValParticipantState[] = [];
    for (const p of snapshot.participants) {
      if (p.alive && p.team === viewerTeam) aliveAllies.push(p);
    }

    // Teammates (teal directional arrows)
    for (const p of aliveAllies) {
      if (p.id === viewerId) continue;
      ctx.save();
      ctx.translate(p.x, p.z);
      ctx.rotate(-p.yaw);
      ctx.fillStyle = '#00f5d4';
      ctx.beginPath();
      ctx.moveTo(0, -1.15);
      ctx.lineTo(0.85, 0.9);
      ctx.lineTo(0, 0.45);
      ctx.lineTo(-0.85, 0.9);
      ctx.closePath();
      ctx.fill();
      if (spike.status === 'carried' && spike.carrierId === p.id) {
        ctx.fillStyle = '#f5c542';
        ctx.beginPath();
        ctx.arc(1.0, -0.9, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Enemies: ONLY shown when spotted by ally LOS or revealed by Sova Recon!
    for (const enemy of snapshot.participants) {
      if (!enemy.alive || enemy.team === viewerTeam) continue;
      const revealed = snapshot.now < enemy.revealUntil;
      let spotted = revealed;
      if (!spotted) {
        for (const ally of aliveAllies) {
          const ax = ally.id === viewerId ? viewerX : ally.x;
          const ay =
            (ally.id === viewerId ? viewerY : ally.y) +
            (ally.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
          const az = ally.id === viewerId ? viewerZ : ally.z;
          const dist = Math.hypot(enemy.x - ax, enemy.z - az);
          if (dist > 34) continue;
          if (
            hasLineOfSight3D(
              ax,
              ay,
              az,
              enemy.x,
              enemy.y + 1.2,
              enemy.z,
              allBoxes,
              snapshot.smokes,
              fireWalls,
            )
          ) {
            spotted = true;
            break;
          }
        }
      }
      if (!spotted) continue;

      ctx.beginPath();
      ctx.arc(enemy.x, enemy.z, 0.95, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4655';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.25;
      ctx.stroke();

      if (revealed) {
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.z, 1.85, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 197, 66, 0.9)';
        ctx.lineWidth = 0.22;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Viewer field-of-view cone (always facing UP)
    ctx.save();
    ctx.translate(HALF, HALF);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 34, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fillStyle = 'rgba(236, 232, 225, 0.1)';
    ctx.fill();

    // Authentic white footstep sound circle (vanishes when holding Shift / silent!)
    if (viewerMakingNoise) {
      ctx.beginPath();
      ctx.arc(0, 0, 11.5 * SCALE, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(236, 232, 225, 0.58)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Viewer chevron (center)
    ctx.fillStyle = '#f5c542';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4.2, 4.2);
    ctx.lineTo(0, 2.1);
    ctx.lineTo(-4.2, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [snapshot, viewerId, viewerMakingNoise, viewerX, viewerY, viewerYaw, viewerZ]);

  const zoneName = getZoneCallout(viewerX, viewerZ, snapshot.mode);

  return (
    <div className="val-minimap-wrap" aria-label="Bản đồ chiến thuật Ascent">
      <div className="val-minimap-frame">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ display: 'block' }} />
      </div>
      <div className="val-minimap-zone-tag">{zoneName}</div>
    </div>
  );
}

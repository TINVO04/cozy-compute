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
  expanded?: boolean;
  viewerId: string;
  viewerX: number;
  viewerY: number;
  viewerZ: number;
  viewerYaw: number;
  viewerMakingNoise: boolean;
}

const SIZE = 148;
const HALF = SIZE / 2;

function getZoneCallout(x: number, z: number, mode: ValMatchSnapshot['mode']): string {
  const site = getSiteAtPosition(x, z, mode);
  if (site) return site.name;
  if (z >= 31.4) return 'Sảnh Tấn Công';
  if (z <= 8.2) return 'Sảnh Phòng Thủ';
  if (x <= 17.8 && z > 21.8) return 'Ngõ Site A';
  if (x >= 30.2 && z > 21.8 && mode !== 'duel_1v1') return 'Ngõ Site B';
  if (x >= 18.2 && x <= 29.8) return 'Mid';
  if (x < 18.2 && z < 11.2) return 'Gác Site A';
  return 'CyberNet FPS · Biên Hòa';
}

export function ValorantMinimap({
  snapshot,
  expanded = false,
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

    const SCALE = expanded ? SIZE / (ASCENT_WIDTH + 2) : 3.25;
    const rotation = expanded ? 0 : viewerYaw;
    const centerX = expanded ? ASCENT_WIDTH / 2 : viewerX;
    const centerZ = expanded ? ASCENT_DEPTH / 2 : viewerZ;
    const viewer = snapshot.participants.find((p) => p.id === viewerId) ?? null;
    const viewerTeam = viewer?.team ?? 'attack';
    const buyActive = snapshot.phase === 'buy';
    const staticBoxes = getActiveMapBoxes(snapshot.mode, buyActive, []);
    const allBoxes = getActiveMapBoxes(snapshot.mode, buyActive, snapshot.iceWalls);
    const fireWalls = snapshot.fires.filter((f) => f.kind === 'wall_seg');
    const bloomedSmokes = snapshot.smokes.filter((s) => snapshot.now >= s.bloomAt);

    // Alive teammates for shared LOS enemy spotting & tactical visibility
    const aliveAllies: ValParticipantState[] = [];
    for (const p of snapshot.participants) {
      if (p.alive && p.team === viewerTeam) aliveAllies.push(p);
    }

    const canAlliesSeePoint = (tx: number, ty: number, tz: number, maxRange: number): boolean => {
      for (const ally of aliveAllies) {
        const ax = ally.id === viewerId ? viewerX : ally.x;
        const ay =
          (ally.id === viewerId ? viewerY : ally.y) +
          (ally.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
        const az = ally.id === viewerId ? viewerZ : ally.z;
        if (Math.hypot(tx - ax, tz - az) > maxRange) continue;
        if (hasLineOfSight3D(ax, ay, az, tx, ty, tz, allBoxes, bloomedSmokes, fireWalls)) {
          return true;
        }
      }
      return false;
    };

    ctx.setTransform(canvas.width / SIZE, 0, 0, canvas.width / SIZE, 0, 0);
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
    ctx.rotate(rotation);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-centerX, -centerZ);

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

    // Brimstone Stim Beacons (green-gold tactical buff ring)
    for (const beacon of snapshot.stimBeacons) {
      const pulse = 0.5 + 0.5 * Math.sin(snapshot.now * 0.008);
      ctx.save();
      ctx.beginPath();
      ctx.arc(beacon.x, beacon.z, beacon.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.fill();
      ctx.setLineDash([0.9, 0.65]);
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.58 + pulse * 0.34})`;
      ctx.lineWidth = 0.28;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(beacon.x, beacon.z, 0.55, 0, Math.PI * 2);
      ctx.fillStyle = '#4ade80';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.18;
      ctx.stroke();
      ctx.restore();
    }

    // Smokes: Brimstone Solid Smokes (amber-charcoal + sky-drop ring) vs Omen/Jett Hollow Smokes (travelling orb + membrane ring)
    for (const smoke of snapshot.smokes) {
      const isBloomed = snapshot.now >= smoke.bloomAt;
      const travelDur = Math.max(1, smoke.bloomAt - smoke.createdAt);
      const travelT = Math.max(0, Math.min(1, (snapshot.now - smoke.createdAt) / travelDur));

      if (!isBloomed) {
        if (smoke.kind === 'brimstone') {
          // Pulsing orbital drop target ring before bloomAt
          const pulse = 0.5 + 0.5 * Math.sin(snapshot.now * 0.022);
          ctx.save();
          ctx.beginPath();
          ctx.arc(smoke.x, smoke.z, smoke.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(249, 115, 22, ${0.12 + pulse * 0.1})`;
          ctx.fill();
          ctx.setLineDash([1.1, 0.7]);
          ctx.strokeStyle = `rgba(251, 191, 36, ${0.65 + pulse * 0.35})`;
          ctx.lineWidth = 0.32;
          ctx.stroke();
          ctx.setLineDash([]);
          // Converging drop reticle
          ctx.beginPath();
          ctx.arc(smoke.x, smoke.z, Math.max(0.45, smoke.radius * (1 - travelT * 0.82)), 0, Math.PI * 2);
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 0.24;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(smoke.x, smoke.z, 0.48, 0, Math.PI * 2);
          ctx.fillStyle = '#fbbf24';
          ctx.fill();
          ctx.restore();
        } else {
          // Omen / Jett travelling smoke orb + destination preview ring
          const strokeCol = smoke.kind === 'omen' ? 'rgba(167, 139, 250, 0.65)' : 'rgba(125, 211, 252, 0.65)';
          const orbCol = smoke.kind === 'omen' ? '#c4b5fd' : '#7dd3fc';
          ctx.save();
          ctx.beginPath();
          ctx.arc(smoke.x, smoke.z, smoke.radius, 0, Math.PI * 2);
          ctx.setLineDash([0.85, 0.65]);
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 0.22;
          ctx.stroke();
          ctx.setLineDash([]);

          if (smoke.originX !== undefined && smoke.originZ !== undefined) {
            const ox = smoke.originX + (smoke.x - smoke.originX) * travelT;
            const oz = smoke.originZ + (smoke.z - smoke.originZ) * travelT;
            ctx.beginPath();
            ctx.moveTo(smoke.originX, smoke.originZ);
            ctx.lineTo(ox, oz);
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = 0.2;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(ox, oz, 0.75, 0, Math.PI * 2);
            ctx.fillStyle = orbCol;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 0.16;
            ctx.stroke();
          }
          ctx.restore();
        }
        continue;
      }

      if (smoke.kind === 'brimstone' || smoke.style === 'solid') {
        // Brimstone Solid Smoke: warm amber-grey opaque circle
        ctx.beginPath();
        ctx.arc(smoke.x, smoke.z, smoke.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(134, 92, 58, 0.82)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 0.36;
        ctx.stroke();
      } else {
        // Omen / Jett Hollow Smoke: translucent dark core + crisp membrane rim
        ctx.beginPath();
        ctx.arc(smoke.x, smoke.z, smoke.radius, 0, Math.PI * 2);
        ctx.fillStyle = smoke.kind === 'omen' ? 'rgba(91, 33, 182, 0.34)' : 'rgba(56, 189, 248, 0.3)';
        ctx.fill();
        ctx.strokeStyle = smoke.kind === 'omen' ? '#a78bfa' : '#7dd3fc';
        ctx.lineWidth = 0.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(smoke.x, smoke.z, Math.max(0.5, smoke.radius - 0.65), 0, Math.PI * 2);
        ctx.strokeStyle = smoke.kind === 'omen' ? 'rgba(196, 181, 253, 0.35)' : 'rgba(186, 230, 253, 0.35)';
        ctx.lineWidth = 0.16;
        ctx.stroke();
      }
    }

    // Brimstone Orbital Strikes (blinking crimson-amber satellite danger radius!)
    for (const strike of snapshot.orbitalStrikes) {
      const active = snapshot.now >= strike.activeAt;
      const blink = Math.floor(snapshot.now / (active ? 110 : 190)) % 2 === 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(strike.x, strike.z, strike.radius, 0, Math.PI * 2);
      ctx.fillStyle = active
        ? blink
          ? 'rgba(239, 68, 68, 0.64)'
          : 'rgba(249, 115, 22, 0.46)'
        : blink
          ? 'rgba(255, 70, 85, 0.28)'
          : 'rgba(255, 70, 85, 0.12)';
      ctx.fill();
      ctx.strokeStyle = blink ? '#ff4655' : '#fb923c';
      ctx.lineWidth = active ? 0.52 : 0.36;
      ctx.stroke();

      if (!active) {
        const warnDur = Math.max(1, strike.activeAt - strike.createdAt);
        const warnT = Math.max(0, Math.min(1, (snapshot.now - strike.createdAt) / warnDur));
        ctx.beginPath();
        ctx.arc(strike.x, strike.z, Math.max(0.5, strike.radius * (1 - warnT)), 0, Math.PI * 2);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 0.24;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(strike.x, strike.z, 1.35, 0, Math.PI * 2);
        ctx.fillStyle = '#fef08a';
        ctx.fill();
      }
      ctx.restore();
    }

    // Chamber Rendezvous Anchors (gold diamond + faint 18m range circle for viewer Chamber)
    for (const p of snapshot.participants) {
      if (!p.alive || !p.chamberAnchor) continue;
      const anchor = p.chamberAnchor;
      const isAllyAnchor = p.team === viewerTeam;
      if (!isAllyAnchor && !canAlliesSeePoint(anchor.x, anchor.y + 0.4, anchor.z, 26)) {
        continue;
      }
      ctx.save();
      if (p.id === viewerId) {
        ctx.beginPath();
        ctx.arc(anchor.x, anchor.z, 18, 0, Math.PI * 2);
        ctx.setLineDash([1.1, 0.9]);
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.42)';
        ctx.lineWidth = 0.24;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.translate(anchor.x, anchor.z);
      ctx.fillStyle = isAllyAnchor ? '#eab308' : '#ff4655';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.24;
      ctx.beginPath();
      ctx.moveTo(0, -1.05);
      ctx.lineTo(1.05, 0);
      ctx.lineTo(0, 1.05);
      ctx.lineTo(-1.05, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Chamber Trademark Traps (gold sensor dot + subtle detection ring for allies)
    for (const trap of snapshot.chamberTraps) {
      if (trap.hp <= 0) continue;
      const isAllyTrap = trap.team === viewerTeam;
      if (!isAllyTrap && trap.triggeredAt === 0 && !canAlliesSeePoint(trap.x, trap.y + 0.3, trap.z, 12)) {
        continue;
      }
      ctx.save();
      if (isAllyTrap) {
        ctx.beginPath();
        ctx.arc(trap.x, trap.z, 8, 0, Math.PI * 2);
        ctx.strokeStyle = trap.triggeredAt > 0 ? 'rgba(255, 70, 85, 0.55)' : 'rgba(234, 179, 8, 0.2)';
        ctx.lineWidth = 0.2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(trap.x, trap.z, 0.65, 0, Math.PI * 2);
      ctx.fillStyle = trap.triggeredAt > 0 ? '#ff4655' : '#facc15';
      ctx.fill();
      ctx.strokeStyle = '#0f1923';
      ctx.lineWidth = 0.18;
      ctx.stroke();
      ctx.restore();
    }

    // Reyna Leer Eyes (glowing purple eye icon)
    for (const eye of snapshot.leerEyes) {
      if (eye.hp <= 0) continue;
      ctx.save();
      ctx.translate(eye.x, eye.z);
      ctx.rotate(-rotation);
      ctx.beginPath();
      ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.26)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-1.25, 0);
      ctx.quadraticCurveTo(0, -0.95, 1.25, 0);
      ctx.quadraticCurveTo(0, 0.95, -1.25, 0);
      ctx.closePath();
      ctx.fillStyle = '#a855f7';
      ctx.fill();
      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 0.22;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.24, 0.48, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    // Reyna Soul Orbs belonging to viewer Reyna
    for (const orb of snapshot.soulOrbs) {
      if (orb.ownerId !== viewerId || orb.expiresAt <= snapshot.now) continue;
      ctx.save();
      ctx.beginPath();
      ctx.arc(orb.x, orb.z, 0.85, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 121, 249, 0.45)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(orb.x, orb.z, 0.42, 0, Math.PI * 2);
      ctx.fillStyle = '#f0abfc';
      ctx.fill();
      ctx.restore();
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
      ctx.rotate(-rotation);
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
      const spotted = revealed || canAlliesSeePoint(enemy.x, enemy.y + 1.2, enemy.z, 34);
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

    // Keep the large chart north-up, with the arrow pointing along the camera.
    ctx.save();
    ctx.translate(HALF + (viewerX - centerX) * SCALE, HALF + (viewerZ - centerZ) * SCALE);
    ctx.rotate(rotation - viewerYaw);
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
  }, [expanded, snapshot, viewerId, viewerMakingNoise, viewerX, viewerY, viewerYaw, viewerZ]);

  const zoneName = getZoneCallout(viewerX, viewerZ, snapshot.mode);

  if (expanded)
    return (
      <div className="harbor-chart" role="region" aria-label="Toàn cảnh CyberNet FPS">
        <div>
          <strong>CYBERNET FPS</strong> · {zoneName}
        </div>
        <canvas ref={canvasRef} width={888} height={888} />
        <div>
          <b>A</b> Site A · Mid
          {snapshot.mode !== 'duel_1v1' && (
            <>
              {' · '}
              <b>B</b> Site B
            </>
          )}
        </div>
      </div>
    );

  return (
    <div className="val-minimap-wrap" aria-label="Bản đồ chiến thuật CyberNet FPS">
      <div className="val-minimap-frame">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ display: 'block' }} />
      </div>
      <div className="val-minimap-zone-tag">{zoneName}</div>
    </div>
  );
}

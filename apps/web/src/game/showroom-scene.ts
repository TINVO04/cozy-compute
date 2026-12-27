import { viewOf } from './view';
import {
  SHOWROOM,
  SHOWROOM_BLOCKERS,
  SHOWROOM_PEDESTALS,
  VEHICLE_DISPLAYS,
  getPedestalForPosition,
  showroomDisplayAt,
  vehicleById,
} from '@cozy/game-data';
import type { Room } from 'colyseus.js';
import { useUi } from '../lib/store';
import { WorldScene } from './scenes';
import { net } from './net';
import {
  buildShowroomTexture,
  populateShowroomElements,
  type ShowroomDisplayController,
} from './showroom-art';

function parseHexColor(hex: string | undefined, fallback: number): number {
  if (!hex || !hex.startsWith('#')) return fallback;
  const parsed = Number.parseInt(hex.slice(1), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export class ShowroomScene extends WorldScene {
  private exiting = false;
  private nearAdvisor = false;
  private lastAdvisorTipAt = 0;
  private spotlights?: Phaser.GameObjects.Graphics;
  private particles?: Phaser.GameObjects.Graphics;
  private displayController?: ShowroomDisplayController;
  private unsubscribeUi?: () => void;

  constructor() {
    super('showroom');
  }

  protected worldSize() {
    return SHOWROOM;
  }

  protected override fitCamera() {
    const view = viewOf(this);
    // Leave a strip below the room for the dock, clear of the spawn and exit sign.
    const dock = 48;
    const zoom = Math.max(
      0.65,
      Math.min(
        2.5,
        Math.floor(
          Math.min((view.width - 16) / SHOWROOM.width, (view.height - 16 - dock) / SHOWROOM.height) * 20,
        ) / 20,
      ),
    );
    const camera = this.cameras.main;
    camera.setBackgroundColor('#12181b');
    camera.setZoom(zoom * view.density);
    const width = view.width / zoom;
    const height = view.height / zoom;
    const centreY = (SHOWROOM.height + dock / zoom) / 2;
    camera.setBounds(
      Math.min(0, (SHOWROOM.width - width) / 2),
      Math.min(0, centreY - height / 2),
      Math.max(SHOWROOM.width, width),
      Math.max(SHOWROOM.height, height),
    );
    camera.centerOn(SHOWROOM.width / 2, centreY);
  }

  protected blockers() {
    return SHOWROOM_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'showroom';
  }

  protected override onSelfMove(x: number, y: number) {
    const overrides = useUi.getState().showroomPedestalOverrides;
    const vehicleId = showroomDisplayAt(x, y, overrides);
    useUi.getState().setShowroomVehicle(vehicleId);
    const pedestal = getPedestalForPosition(x, y);
    useUi.getState().setShowroomPedestalIndex(pedestal ? pedestal.index : null);

    // Proximity greeting & rotating tips when walking up to Advisor Minh Quân (575, 92)
    const advisorDist = Math.hypot(x - 575, y - 92);
    if (advisorDist <= 72) {
      const now = Date.now();
      if (!this.nearAdvisor && now - this.lastAdvisorTipAt >= 5500) {
        this.lastAdvisorTipAt = now;
        this.displayController?.triggerAdvisorTip();
      }
      this.nearAdvisor = true;
    } else if (advisorDist > 92) {
      this.nearAdvisor = false;
    }

    // Walk through automatic sliding glass doors to seamlessly exit back to town forecourt
    if (!this.exiting && y > 434 && x > 268 && x < 372) {
      this.exiting = true;
      void net.goTown('showroom');
    }
  }

  protected buildWorld() {
    this.exiting = false;
    this.nearAdvisor = false;

    // Generate and cache authentic luxury showroom pixel-art canvas texture
    buildShowroomTexture(this);

    // Populate layered interior props, vehicles, interactive kiosks and advisor NPC
    this.displayController = populateShowroomElements(this);

    // Sync any pre-existing pedestal selections
    const initialOverrides = useUi.getState().showroomPedestalOverrides;
    for (const [idxStr, vehicleId] of Object.entries(initialOverrides)) {
      this.displayController.updatePedestal(Number(idxStr), vehicleId);
    }

    // Subscribe to reactive pedestal cycling from HUD or interactive buttons
    this.unsubscribeUi = useUi.subscribe((state, prevState) => {
      if (state.showroomPedestalOverrides !== prevState.showroomPedestalOverrides) {
        for (const [idxStr, vehicleId] of Object.entries(state.showroomPedestalOverrides)) {
          if (prevState.showroomPedestalOverrides[Number(idxStr)] !== vehicleId) {
            this.displayController?.updatePedestal(Number(idxStr), vehicleId);
          }
        }
      }
    });

    // Dynamic visual overlay layers: atmospheric spotlights and floating light motes
    this.spotlights = this.add.graphics().setDepth(80);
    this.particles = this.add.graphics().setDepth(350);

    let cleaned = false;
    const teardown = () => {
      if (cleaned) return;
      cleaned = true;
      this.unsubscribeUi?.();
      this.unsubscribeUi = undefined;
      this.displayController?.destroy();
      this.displayController = undefined;
      this.spotlights?.destroy();
      this.spotlights = undefined;
      this.particles?.destroy();
      this.particles = undefined;
      useUi.getState().setShowroomVehicle(null);
      useUi.getState().setShowroomPedestalIndex(null);
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
  }

  private lastFxDrawMs = -100;
  private lastStaticKey = '';

  override update(time: number, dt: number) {
    super.update(time, dt);

    const reduced = useUi.getState().reducedMotion;
    const activeVehicle = useUi.getState().showroomVehicle;
    const activePedestal = useUi.getState().showroomPedestalIndex;
    const overrides = useUi.getState().showroomPedestalOverrides;

    // In reducedMotion, skip redundant 60 FPS Graphics clears once static spotlights/motes are drawn.
    if (reduced) {
      const key = `${activeVehicle ?? ''}:${activePedestal ?? ''}:${Object.values(overrides).join(',')}`;
      if (key === this.lastStaticKey) return;
      this.lastStaticKey = key;
    } else {
      this.lastStaticKey = '';
      if (time - this.lastFxDrawMs < 33) return;
      this.lastFxDrawMs = time;
    }

    // 1. Dynamic Overhead Spotlight Beams & Floor Specular Pools
    if (this.spotlights) {
      const g = this.spotlights;
      g.clear();

      for (let i = 0; i < SHOWROOM_PEDESTALS.length; i++) {
        const pedestal = SHOWROOM_PEDESTALS[i]!;
        const display = VEHICLE_DISPLAYS[i] ?? { id: pedestal.vehicles[0]!, x: pedestal.x, y: pedestal.y };
        const currentVehicleId = overrides[pedestal.index] ?? pedestal.vehicles[0];
        const vehicle = vehicleById(currentVehicleId);
        const accentHex = parseHexColor(vehicle?.showroomTheme?.accentColor ?? vehicle?.color, 0x4eedca);
        const isActive = activePedestal === pedestal.index || activeVehicle === currentVehicleId;
        const pulse = reduced ? 0.06 : 0.06 + Math.sin(time / 800 + display.x) * 0.015;
        const beamAlpha = isActive ? 0.14 : pulse;
        const poolAlpha = isActive ? 0.16 : pulse * 0.8;

        // Gentle ceiling gimbal spotlight sway (±6px when !reduced)
        const gimbalSway = reduced ? 0 : Math.sin(time / 1150 + i * 1.45) * 6;
        const topX = display.x;
        // Local light pools: the back row must not be washed out by the front row's beams.
        const topY = display.y - 72;
        const botX = display.x + gimbalSway;
        const botY = display.y - 10;
        const topW = 6;
        const botW = isActive ? 52 : 44;

        // Outer vehicle-accent tinted spotlight wash cone
        g.fillStyle(accentHex, isActive ? 0.08 : beamAlpha * 0.58);
        g.beginPath();
        g.moveTo(topX - (topW + 2), topY);
        g.lineTo(topX + (topW + 2), topY);
        g.lineTo(botX + botW + 7, botY + 4);
        g.lineTo(botX - botW - 7, botY + 4);
        g.closePath();
        g.fillPath();

        // Warm-luxury conical spotlight beam
        g.fillStyle(isActive ? 0xfff3cc : 0xffffff, beamAlpha * 0.65);
        g.beginPath();
        g.moveTo(topX - topW, topY);
        g.lineTo(topX + topW, topY);
        g.lineTo(botX + botW, botY);
        g.lineTo(botX - botW, botY);
        g.closePath();
        g.fillPath();

        // Inner core bright ray
        g.fillStyle(0xffffff, beamAlpha * 0.85);
        g.beginPath();
        g.moveTo(topX - 2, topY);
        g.lineTo(topX + 2, topY);
        g.lineTo(botX + botW * 0.45, botY);
        g.lineTo(botX - botW * 0.45, botY);
        g.closePath();
        g.fillPath();

        // Specular light reflection pool on the turntable floor (tinted outer + warm core)
        g.fillStyle(accentHex, poolAlpha * 0.55);
        g.fillEllipse(botX, display.y + 4, isActive ? 104 : 88, isActive ? 40 : 33);
        g.fillStyle(isActive ? 0xfffae6 : 0xffffff, poolAlpha);
        g.fillEllipse(botX, display.y + 4, isActive ? 88 : 74, isActive ? 32 : 26);

        // Rotating specular light highlight arcs gliding around each turntable ring
        const rx = 54;
        const ry = 24;
        const rot = reduced ? i * 0.9 : time * 0.0014 + i * 1.57;
        const drawEllipticalArc = (
          startAngle: number,
          sweep: number,
          color: number,
          alpha: number,
          width: number,
        ) => {
          const segs = 8;
          g.lineStyle(width, color, alpha);
          g.beginPath();
          for (let s = 0; s <= segs; s++) {
            const a = startAngle + (sweep * s) / segs;
            const px = display.x + Math.cos(a) * rx;
            const py = display.y - 3 + Math.sin(a) * ry;
            if (s === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.strokePath();
        };
        drawEllipticalArc(rot, 0.72, 0xfffbeb, isActive ? 0.85 : 0.48, isActive ? 2 : 1.5);
        drawEllipticalArc(rot + Math.PI, 0.64, accentHex, isActive ? 0.78 : 0.42, 1.5);

        // Active selection illuminated pulsing ring
        if (isActive) {
          const ringPulse = reduced ? 0.85 : 0.7 + Math.sin(time / 250) * 0.25;
          g.lineStyle(2, accentHex, ringPulse);
          g.strokeEllipse(display.x, display.y - 3, rx * 2, ry * 2);
        }
      }
    }

    // 2. Ambient Floating Showroom Dust & Light Motes
    if (this.particles) {
      const p = this.particles;
      p.clear();

      for (let i = 0; i < 20; i++) {
        const seedX = 80 + ((i * 41.7 + (reduced ? 0 : time * 0.007)) % 480);
        const seedY = 44 + ((i * 53.3 + (reduced ? 0 : Math.sin(time / 1800 + i) * 14 + time * 0.003)) % 350);
        const moteAlpha = 0.15 + (i % 4) * 0.08;

        p.fillStyle(0xfff6db, moteAlpha);
        p.fillRect(seedX, seedY, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
      }
    }
  }
}

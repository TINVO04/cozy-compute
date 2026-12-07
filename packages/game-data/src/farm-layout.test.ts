import { describe, expect, it } from 'vitest';
import {
  FARM_BEEHIVE_SLOTS,
  FARM_BLOCKERS,
  FARM_GATE_EXIT,
  FARM_GATE_PORTAL,
  FARM_HEIGHT,
  FARM_ORCHARD_SLOTS,
  FARM_PLOT_TOTAL,
  FARM_POIS,
  FARM_SPAWN,
  FARM_VALLEY_BLOCKERS,
  FARM_VALLEY_BOAT_BERTHS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_PLOT_TOTAL,
  FARM_VALLEY_POIS,
  FARM_VALLEY_PORTAL,
  FARM_VALLEY_PORTAL_EXIT,
  FARM_VALLEY_RETURN_EXIT,
  FARM_VALLEY_RETURN_PORTAL,
  FARM_VALLEY_RETURN_SPAWN,
  FARM_VALLEY_SPAWN,
  FARM_VALLEY_TRACTOR_PAD,
  FARM_VALLEY_WIDTH,
  FARM_VALLEY_ZONES,
  FARM_WIDTH,
  FARM_ZONES,
  TILE,
  farmValleyZoneAt,
  farmZoneAt,
  getFarmPlotRect,
  getFarmValleyPlotRect,
  pointInRect,
} from './map.js';
import { isWalkable, stepMovement } from './movement.js';

describe('expanded 64x44 farm routes & spatial integrity', () => {
  it('keeps all 17 farm zones & POIs (16 Farm 2.0 + East Valley Portal) strictly non-overlapping and inside map bounds', () => {
    expect(FARM_ZONES).toHaveLength(17);
    for (const zone of FARM_ZONES) {
      expect(zone.rect.x).toBeGreaterThanOrEqual(0);
      expect(zone.rect.y).toBeGreaterThanOrEqual(0);
      expect(zone.rect.x + zone.rect.w).toBeLessThanOrEqual(FARM_WIDTH);
      expect(zone.rect.y + zone.rect.h).toBeLessThanOrEqual(FARM_HEIGHT);
    }

    for (let i = 0; i < FARM_ZONES.length; i++) {
      for (let j = i + 1; j < FARM_ZONES.length; j++) {
        const a = FARM_ZONES[i]!;
        const b = FARM_ZONES[j]!;
        const overlaps =
          a.rect.x < b.rect.x + b.rect.w &&
          a.rect.x + a.rect.w > b.rect.x &&
          a.rect.y < b.rect.y + b.rect.h &&
          a.rect.y + a.rect.h > b.rect.y;
        expect(overlaps, `Zone "${a.id}" overlaps "${b.id}"`).toBe(false);
      }
    }
  });

  it('prevents spawn-portal bounce on both West Town Gate and East Valley Portal', () => {
    expect(isWalkable(FARM_SPAWN.x, FARM_SPAWN.y, FARM_BLOCKERS)).toBe(true);
    expect(isWalkable(FARM_GATE_EXIT.x, FARM_GATE_EXIT.y, FARM_BLOCKERS)).toBe(true);
    expect(pointInRect(FARM_SPAWN.x, FARM_SPAWN.y, FARM_GATE_PORTAL)).toBe(false);
    expect(farmZoneAt(FARM_SPAWN.x, FARM_SPAWN.y)).not.toBe('farm_gate');
    expect(pointInRect(FARM_GATE_EXIT.x, FARM_GATE_EXIT.y, FARM_GATE_PORTAL)).toBe(true);
    expect(farmZoneAt(FARM_GATE_EXIT.x, FARM_GATE_EXIT.y)).toBe('farm_gate');

    expect(isWalkable(FARM_VALLEY_RETURN_SPAWN.x, FARM_VALLEY_RETURN_SPAWN.y, FARM_BLOCKERS)).toBe(true);
    expect(isWalkable(FARM_VALLEY_PORTAL_EXIT.x, FARM_VALLEY_PORTAL_EXIT.y, FARM_BLOCKERS)).toBe(true);
    expect(pointInRect(FARM_VALLEY_RETURN_SPAWN.x, FARM_VALLEY_RETURN_SPAWN.y, FARM_VALLEY_PORTAL)).toBe(
      false,
    );
    expect(farmZoneAt(FARM_VALLEY_RETURN_SPAWN.x, FARM_VALLEY_RETURN_SPAWN.y)).not.toBe('farm_valley_portal');
    expect(pointInRect(FARM_VALLEY_PORTAL_EXIT.x, FARM_VALLEY_PORTAL_EXIT.y, FARM_VALLEY_PORTAL)).toBe(true);
    expect(farmZoneAt(FARM_VALLEY_PORTAL_EXIT.x, FARM_VALLEY_PORTAL_EXIT.y)).toBe('farm_valley_portal');
  });

  it('lets an avatar walk from FARM_SPAWN to every building, pier, pen, all 60 plots, orchard trees, and beehives', () => {
    const opts = { blockers: FARM_BLOCKERS, width: FARM_WIDTH, height: FARM_HEIGHT, speed: 32 };
    const start = { x: Math.round(FARM_SPAWN.x / 8) * 8, y: Math.round(FARM_SPAWN.y / 8) * 8 };
    const queue = [start];
    const visited = new Set([`${start.x},${start.y}`]);

    for (let head = 0; head < queue.length; head++) {
      const p = queue[head]!;
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const next = stepMovement(p, { x, y }, 0.25, opts);
        // Only admit full 8px grid steps so collision resolution cannot clip past rail corners.
        if (next.x !== p.x + x * 8 || next.y !== p.y + y * 8) continue;
        const key = `${next.x},${next.y}`;
        if (!visited.has(key)) {
          visited.add(key);
          queue.push(next);
        }
      }
    }

    const snap = (x: number, y: number) => ({ x: Math.round(x / 8) * 8, y: Math.round(y / 8) * 8 });

    const goals: { label: string; pt: { x: number; y: number } }[] = [
      // West Town Portal & East Valley Portal exits + return spawn
      { label: 'farm_gate_exit', pt: snap(FARM_GATE_EXIT.x, FARM_GATE_EXIT.y) },
      { label: 'farm_valley_portal_exit', pt: snap(FARM_VALLEY_PORTAL_EXIT.x, FARM_VALLEY_PORTAL_EXIT.y) },
      { label: 'farm_valley_return_spawn', pt: snap(FARM_VALLEY_RETURN_SPAWN.x, FARM_VALLEY_RETURN_SPAWN.y) },
      // Building fronts
      ...[
        ['homestead_house', FARM_POIS.homestead_house],
        ['order_board', FARM_POIS.order_board],
        ['shipping_bin', FARM_POIS.shipping_bin],
        ['shop_bac_sau', FARM_POIS.shop_bac_sau],
        ['silo_warehouse', FARM_POIS.silo_warehouse],
        ['artisan_mill', FARM_POIS.artisan_mill],
      ].map(([label, p]) => ({
        label: String(label),
        pt: snap(
          (p as typeof FARM_POIS.shop_bac_sau).x + (p as typeof FARM_POIS.shop_bac_sau).w / 2,
          (p as typeof FARM_POIS.shop_bac_sau).y + (p as typeof FARM_POIS.shop_bac_sau).h + 16,
        ),
      })),
      // Lotus Pond Fishing Pier
      { label: 'pond_pier', pt: snap(46.5 * TILE, 8.5 * TILE) },
      // Inside all 4 livestock pens
      ...[
        ['poultry_coop', FARM_POIS.poultry_coop],
        ['goat_pen', FARM_POIS.goat_pen],
        ['pig_pen', FARM_POIS.pig_pen],
        ['cattle_pasture', FARM_POIS.cattle_pasture],
      ].map(([label, p]) => ({
        label: String(label),
        pt: snap(
          (p as typeof FARM_POIS.poultry_coop).x + (p as typeof FARM_POIS.poultry_coop).w / 2,
          (p as typeof FARM_POIS.poultry_coop).y + (p as typeof FARM_POIS.poultry_coop).h - 32,
        ),
      })),
      // All 60 crop plots (outdoor 0..47 + greenhouse 48..59)
      ...Array.from({ length: FARM_PLOT_TOTAL }, (_, i) => {
        const r = getFarmPlotRect(i);
        return { label: `plot_${i}`, pt: snap(r.x + 24, r.y + 24) };
      }),
      // All 6 Orchard Tree slots (24px south of trunk)
      ...FARM_ORCHARD_SLOTS.map((s) => ({
        label: `orchard_${s.slotIndex}`,
        pt: snap(s.x, s.y + 24),
      })),
      // All 4 Beehive slots (24px south of stand)
      ...FARM_BEEHIVE_SLOTS.map((s) => ({
        label: `beehive_${s.slotIndex}`,
        pt: snap(s.x, s.y + 24),
      })),
    ];

    for (const g of goals) {
      expect(visited.has(`${g.pt.x},${g.pt.y}`), `unreachable ${g.label} (${g.pt.x},${g.pt.y})`).toBe(true);
    }
  });
});

describe('Farm 3.0 Flower Valley & Floating Market (56x40) routes & spatial integrity', () => {
  it('keeps all 8 valley zones strictly non-overlapping and inside 56x40 bounds', () => {
    expect(FARM_VALLEY_ZONES).toHaveLength(8);
    for (const zone of FARM_VALLEY_ZONES) {
      expect(zone.rect.x).toBeGreaterThanOrEqual(0);
      expect(zone.rect.y).toBeGreaterThanOrEqual(0);
      expect(zone.rect.x + zone.rect.w).toBeLessThanOrEqual(FARM_VALLEY_WIDTH);
      expect(zone.rect.y + zone.rect.h).toBeLessThanOrEqual(FARM_VALLEY_HEIGHT);
    }

    for (let i = 0; i < FARM_VALLEY_ZONES.length; i++) {
      for (let j = i + 1; j < FARM_VALLEY_ZONES.length; j++) {
        const a = FARM_VALLEY_ZONES[i]!;
        const b = FARM_VALLEY_ZONES[j]!;
        const overlaps =
          a.rect.x < b.rect.x + b.rect.w &&
          a.rect.x + a.rect.w > b.rect.x &&
          a.rect.y < b.rect.y + b.rect.h &&
          a.rect.y + a.rect.h > b.rect.y;
        expect(overlaps, `Valley zone "${a.id}" overlaps "${b.id}"`).toBe(false);
      }
    }
  });

  it('prevents spawn-portal bounce on West Return Portal', () => {
    expect(isWalkable(FARM_VALLEY_SPAWN.x, FARM_VALLEY_SPAWN.y, FARM_VALLEY_BLOCKERS)).toBe(true);
    expect(isWalkable(FARM_VALLEY_RETURN_EXIT.x, FARM_VALLEY_RETURN_EXIT.y, FARM_VALLEY_BLOCKERS)).toBe(true);
    expect(pointInRect(FARM_VALLEY_SPAWN.x, FARM_VALLEY_SPAWN.y, FARM_VALLEY_RETURN_PORTAL)).toBe(false);
    expect(farmValleyZoneAt(FARM_VALLEY_SPAWN.x, FARM_VALLEY_SPAWN.y)).not.toBe('valley_return_portal');
    expect(pointInRect(FARM_VALLEY_RETURN_EXIT.x, FARM_VALLEY_RETURN_EXIT.y, FARM_VALLEY_RETURN_PORTAL)).toBe(
      true,
    );
    expect(farmValleyZoneAt(FARM_VALLEY_RETURN_EXIT.x, FARM_VALLEY_RETURN_EXIT.y)).toBe(
      'valley_return_portal',
    );
  });

  it('lets an avatar walk from FARM_VALLEY_SPAWN to return portal, all 3 buildings, tractor pad, pavilion, 3 boat berths, and all 16 valley plots', () => {
    const opts = {
      blockers: FARM_VALLEY_BLOCKERS,
      width: FARM_VALLEY_WIDTH,
      height: FARM_VALLEY_HEIGHT,
      speed: 32,
    };
    const start = { x: Math.round(FARM_VALLEY_SPAWN.x / 8) * 8, y: Math.round(FARM_VALLEY_SPAWN.y / 8) * 8 };
    const queue = [start];
    const visited = new Set([`${start.x},${start.y}`]);

    for (let head = 0; head < queue.length; head++) {
      const p = queue[head]!;
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const next = stepMovement(p, { x, y }, 0.25, opts);
        if (next.x !== p.x + x * 8 || next.y !== p.y + y * 8) continue;
        const key = `${next.x},${next.y}`;
        if (!visited.has(key)) {
          visited.add(key);
          queue.push(next);
        }
      }
    }

    const snap = (x: number, y: number) => ({ x: Math.round(x / 8) * 8, y: Math.round(y / 8) * 8 });

    const goals: { label: string; pt: { x: number; y: number } }[] = [
      { label: 'valley_return_exit', pt: snap(FARM_VALLEY_RETURN_EXIT.x, FARM_VALLEY_RETURN_EXIT.y) },
      { label: 'tractor_pad', pt: snap(FARM_VALLEY_TRACTOR_PAD.x, FARM_VALLEY_TRACTOR_PAD.y) },
      // Building fronts
      ...[
        ['tractor_depot', FARM_VALLEY_POIS.tractor_depot],
        ['helper_lodge', FARM_VALLEY_POIS.helper_lodge],
        ['scarecrow_hub', FARM_VALLEY_POIS.scarecrow_hub],
      ].map(([label, p]) => ({
        label: String(label),
        pt: snap(
          (p as typeof FARM_VALLEY_POIS.tractor_depot).x + (p as typeof FARM_VALLEY_POIS.tractor_depot).w / 2,
          (p as typeof FARM_VALLEY_POIS.tractor_depot).y +
            (p as typeof FARM_VALLEY_POIS.tractor_depot).h +
            16,
        ),
      })),
      // Walk-under Đình Vọng Hoa center
      {
        label: 'pavilion_center',
        pt: snap(
          FARM_VALLEY_POIS.pavilion.x + FARM_VALLEY_POIS.pavilion.w / 2,
          FARM_VALLEY_POIS.pavilion.y + FARM_VALLEY_POIS.pavilion.h / 2,
        ),
      },
      // All 3 Floating Market Boat Berth interaction anchors
      ...FARM_VALLEY_BOAT_BERTHS.map((b) => ({
        label: `berth_${b.berthIndex}`,
        pt: snap(b.interactPoint.x, b.interactPoint.y),
      })),
      // All 16 Valley Specialty Plots (60..75)
      ...Array.from({ length: FARM_VALLEY_PLOT_TOTAL }, (_, offset) => {
        const plotIdx = FARM_VALLEY_PLOT_START + offset;
        const r = getFarmValleyPlotRect(plotIdx);
        return { label: `valley_plot_${plotIdx}`, pt: snap(r.x + 24, r.y + 24) };
      }),
    ];

    for (const g of goals) {
      expect(visited.has(`${g.pt.x},${g.pt.y}`), `unreachable valley ${g.label} (${g.pt.x},${g.pt.y})`).toBe(
        true,
      );
    }
  });
});

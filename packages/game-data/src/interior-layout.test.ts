import { describe, expect, it } from 'vitest';
import {
  BIDA_BLOCKERS,
  BIDA_COLS,
  BIDA_ROWS,
  BIDA_SPAWN,
  BIDA_TABLES,
  COMGA_BLOCKERS,
  COMGA_COLS,
  COMGA_ROWS,
  COMGA_SPAWN,
  COMGA_TABLES,
  COMPANY_BLOCKERS,
  COMPANY_DESKS,
  COMPANY_SPAWN,
  CYBERNET_BLOCKERS,
  CYBERNET_COLS,
  CYBERNET_DESK_BANKS,
  CYBERNET_ROWS,
  CYBERNET_SPAWN,
  CYBERNET_STATIONS,
  TILE,
  type Rect,
} from './map.js';
import { isWalkable, PLAYER_SPEED, stepMovement } from './movement.js';

function reachable(spawn: { x: number; y: number }, blockers: Rect[], cols = 16, rows = 11) {
  const queue = [spawn];
  const visited = new Set<string>([spawn.x + ',' + spawn.y]);
  const step = TILE / 2;
  for (let i = 0; i < queue.length; i++) {
    for (const input of [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ]) {
      const next = stepMovement(queue[i]!, input, step / PLAYER_SPEED, {
        width: cols * TILE,
        height: rows * TILE,
        blockers,
      });
      if (next.x < step || next.x > (cols - 1) * TILE || next.y < step || next.y > (rows - 1) * TILE)
        continue;
      if (next.x % step || next.y % step) continue;
      const key = next.x + ',' + next.y;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push(next);
    }
  }
  return queue;
}

for (const room of [
  {
    name: 'company',
    blockers: COMPANY_BLOCKERS,
    spawn: COMPANY_SPAWN,
    desks: COMPANY_DESKS,
    interactions: [[144, 90], [448, 115], [58, 115], ...[128, 192, 320, 384].map((x) => [x, 208])],
  },
]) {
  describe(room.name + ' interior layout', () => {
    it('keeps the center aisle, spawn and exit walkable', () => {
      expect(isWalkable(room.spawn.x, room.spawn.y, room.blockers)).toBe(true);
      for (let y = 3 * TILE; y <= 10 * TILE; y += 8) {
        expect(isWalkable(8 * TILE, y, room.blockers), 'center aisle at ' + y).toBe(true);
      }
      const accessible = reachable(room.spawn, room.blockers);
      expect(accessible.some((p) => p.x === 256 && p.y === 96)).toBe(true);
      expect(accessible.some((p) => p.x === 256 && p.y === 320)).toBe(true);
    });

    it('blocks both desk footprints using the shared movement resolver', () => {
      for (const desk of room.desks) {
        expect(isWalkable(desk.x + desk.w / 2, desk.y + desk.h / 2, room.blockers)).toBe(false);
        const start = { x: desk.x + desk.w / 2, y: desk.y + desk.h + 6 };
        expect(stepMovement(start, { x: 0, y: -1 }, 0.05, { blockers: room.blockers })).toEqual(start);
      }
    });

    it('lets keyboard players reach every fixture and NPC interaction', () => {
      const accessible = reachable(room.spawn, room.blockers);
      for (const [x, y] of room.interactions) {
        expect(
          accessible.some((p) => Math.hypot(p.x - x!, p.y - y!) <= 2 * TILE),
          'interaction ' + x + ',' + y,
        ).toBe(true);
      }
    });
  });
}

describe('comga interior layout (18x12 flagship shophouse)', () => {
  it('keeps spawn, main aisles, counter promenade and 4-tile south exit walkable', () => {
    expect(COMGA_COLS).toBe(18);
    expect(COMGA_ROWS).toBe(12);
    expect(isWalkable(COMGA_SPAWN.x, COMGA_SPAWN.y, COMGA_BLOCKERS)).toBe(true);
    // Counter promenade (y = 4*TILE) and mid dining cross-aisle (y = 7*TILE) span wall to wall
    for (let x = 1.5 * TILE; x <= 16.5 * TILE; x += 8) {
      expect(isWalkable(x, 4 * TILE, COMGA_BLOCKERS), 'counter promenade at x=' + x).toBe(true);
      expect(isWalkable(x, 7 * TILE, COMGA_BLOCKERS), 'mid aisle at x=' + x).toBe(true);
    }
    // Both 2.5-tile vertical aisles (x = 6.25*TILE & x = 11.75*TILE) run smoothly from counter to south foyer
    for (let y = 3.5 * TILE; y <= 10.5 * TILE; y += 8) {
      expect(isWalkable(6.25 * TILE, y, COMGA_BLOCKERS), 'left main aisle at y=' + y).toBe(true);
      expect(isWalkable(11.75 * TILE, y, COMGA_BLOCKERS), 'right main aisle at y=' + y).toBe(true);
    }
    // South exit doorway (cols 7..11) is unobstructed all the way through the exit trigger
    for (let x = 7.5 * TILE; x <= 10.5 * TILE; x += 8) {
      expect(isWalkable(x, 11.4 * TILE, COMGA_BLOCKERS), 'south exit at x=' + x).toBe(true);
    }
  });

  it('blocks back kitchen counter, all 4 perimeter walls and all 6 dining tables', () => {
    expect(COMGA_TABLES).toHaveLength(6);
    expect(isWalkable(9 * TILE, 2 * TILE, COMGA_BLOCKERS)).toBe(false);
    expect(isWalkable(0.5 * TILE, 6 * TILE, COMGA_BLOCKERS)).toBe(false);
    expect(isWalkable(17.5 * TILE, 6 * TILE, COMGA_BLOCKERS)).toBe(false);
    expect(isWalkable(3 * TILE, 11.5 * TILE, COMGA_BLOCKERS)).toBe(false);
    expect(isWalkable(15 * TILE, 11.5 * TILE, COMGA_BLOCKERS)).toBe(false);
    for (const table of COMGA_TABLES) {
      expect(isWalkable(table.x + table.w / 2, table.y + table.h / 2, COMGA_BLOCKERS)).toBe(false);
    }
  });

  it('lets keyboard players reach every station and NPC from spawn', () => {
    const startGrid = { x: 9 * TILE, y: 10 * TILE };
    expect(isWalkable(startGrid.x, startGrid.y, COMGA_BLOCKERS)).toBe(true);
    const accessible = reachable(startGrid, COMGA_BLOCKERS, COMGA_COLS, COMGA_ROWS);
    const interactions: [number, number][] = [
      [2.0 * TILE, 3.5 * TILE], // Bếp Xối Mỡ Da Giòn
      [7.3 * TILE, 3.5 * TILE], // Quầy Cơm Nghệ & Bếp Nông Sản
      [16.0 * TILE, 3.5 * TILE], // Bình Trà Đá Miễn Phí
      [9.0 * TILE, 6.45 * TILE], // Bàn Ăn Cơm Gà 68 (Table 2)
      [9.0 * TILE, 7.65 * TILE], // Bàn Ăn Cơm Gà 68 (Table 5)
      [3.65 * TILE, 3.55 * TILE], // Anh Sáu
      [9.0 * TILE, 3.55 * TILE], // Chị Lan
      [14.0 * TILE, 3.55 * TILE], // Chú Ba Shipper
      [3.5 * TILE, 6.55 * TILE], // Bé Vy
      [14.5 * TILE, 9.55 * TILE], // Ông Tư
    ];
    for (const [x, y] of interactions) {
      expect(
        accessible.some((p) => Math.hypot(p.x - x, p.y - y) <= 2 * TILE),
        `comga interaction ${x},${y}`,
      ).toBe(true);
    }
  });
});

describe('cybernet interior layout (20x13 flagship esports cyber cafe)', () => {
  it('decouples cybernet blockers from bida and keeps spawn, >=64px aisles, and 4-tile south exit walkable', () => {
    expect(CYBERNET_COLS).toBe(20);
    expect(CYBERNET_ROWS).toBe(13);
    expect(CYBERNET_BLOCKERS).not.toEqual(BIDA_BLOCKERS);
    expect(isWalkable(CYBERNET_SPAWN.x, CYBERNET_SPAWN.y, CYBERNET_BLOCKERS)).toBe(true);

    // Wide horizontal aisles: counter promenade (y=4*TILE), mid cross-aisle (y=7.25*TILE), south foyer (y=10*TILE)
    for (let x = 1.5 * TILE; x <= 18.5 * TILE; x += 8) {
      expect(isWalkable(x, 4 * TILE, CYBERNET_BLOCKERS), 'counter promenade at x=' + x).toBe(true);
      expect(isWalkable(x, 7.25 * TILE, CYBERNET_BLOCKERS), 'mid cross-aisle at x=' + x).toBe(true);
      expect(isWalkable(x, 10 * TILE, CYBERNET_BLOCKERS), 'south foyer at x=' + x).toBe(true);
    }

    // Wide vertical aisles: west outer (x=2*TILE), central neon runway (x=10*TILE), east outer (x=18*TILE)
    for (let y = 3.5 * TILE; y <= 10.5 * TILE; y += 8) {
      expect(isWalkable(2 * TILE, y, CYBERNET_BLOCKERS), 'west outer aisle at y=' + y).toBe(true);
      expect(isWalkable(10 * TILE, y, CYBERNET_BLOCKERS), 'central neon runway at y=' + y).toBe(true);
      expect(isWalkable(18 * TILE, y, CYBERNET_BLOCKERS), 'east outer aisle at y=' + y).toBe(true);
    }

    // 4-tile south exit doorway (cols 8..12) is unobstructed through the exit probe coordinate
    for (let x = 8.5 * TILE; x <= 11.5 * TILE; x += 8) {
      expect(isWalkable(x, 12.4 * TILE, CYBERNET_BLOCKERS), 'south exit at x=' + x).toBe(true);
    }
  });

  it('blocks back service/stage counter, all 4 perimeter walls, all 10 PC stations, and both corner lounges', () => {
    expect(CYBERNET_DESK_BANKS).toHaveLength(4);
    expect(CYBERNET_STATIONS).toHaveLength(10);
    expect(isWalkable(10 * TILE, 2 * TILE, CYBERNET_BLOCKERS)).toBe(false);
    expect(isWalkable(0.5 * TILE, 6.5 * TILE, CYBERNET_BLOCKERS)).toBe(false);
    expect(isWalkable(19.5 * TILE, 6.5 * TILE, CYBERNET_BLOCKERS)).toBe(false);
    expect(isWalkable(4 * TILE, 12.5 * TILE, CYBERNET_BLOCKERS)).toBe(false);
    expect(isWalkable(16 * TILE, 12.5 * TILE, CYBERNET_BLOCKERS)).toBe(false);
    // Bottom-corner lounge sofas & cyber-palm footprints
    expect(isWalkable(74, 364, CYBERNET_BLOCKERS)).toBe(false);
    expect(isWalkable(566, 364, CYBERNET_BLOCKERS)).toBe(false);

    for (const station of CYBERNET_STATIONS) {
      expect(
        isWalkable(
          station.rect.x + station.rect.w / 2,
          station.rect.y + station.rect.h / 2,
          CYBERNET_BLOCKERS,
        ),
        station.name + ' center blocked',
      ).toBe(false);
      expect(
        isWalkable(station.interactX, station.interactY, CYBERNET_BLOCKERS),
        station.name + ' interact point walkable',
      ).toBe(true);
    }
  });

  it('lets keyboard players reach all 10 PC stations, counter zones, trophy stage, lounges, and 5 NPCs via BFS', () => {
    const startGrid = { x: 10 * TILE, y: 10.5 * TILE };
    expect(isWalkable(startGrid.x, startGrid.y, CYBERNET_BLOCKERS)).toBe(true);
    const accessible = reachable(startGrid, CYBERNET_BLOCKERS, CYBERNET_COLS, CYBERNET_ROWS);
    const interactions: [number, number, string][] = [
      ...CYBERNET_STATIONS.map((s): [number, number, string] => [s.interactX, s.interactY, s.name]),
      [74, 114, 'Quầy Thu Ngân CSM'],
      [320, 114, 'Sân Khấu & Bảng Xếp Hạng HNT'],
      [570, 114, 'Quầy Mì Trứng & Tủ Sting'],
      [118, 360, 'Sofa Nghỉ Ngơi Trái'],
      [522, 360, 'Sofa Nghỉ Ngơi Phải'],
      [114, 116, 'Kiên Quản Lý'],
      [408, 116, 'Hùng Đội Trưởng'],
      [528, 116, 'Bảo Staff'],
      [222, 206, 'Duy Gánh Team'],
      [123, 308, 'Linh Streamer'],
    ];
    for (const [x, y, label] of interactions) {
      expect(
        accessible.some((p) => Math.hypot(p.x - x, p.y - y) <= 2 * TILE),
        `cybernet interaction ${label} (${x},${y})`,
      ).toBe(true);
    }
  });
});

describe('bida interior layout (20x13 flagship championship billiards lounge)', () => {
  it('keeps spawn, grand crimson runway, perimeter aisles, and 4-tile south exit walkable', () => {
    expect(BIDA_COLS).toBe(20);
    expect(BIDA_ROWS).toBe(13);
    expect(isWalkable(BIDA_SPAWN.x, BIDA_SPAWN.y, BIDA_BLOCKERS)).toBe(true);

    // Wide horizontal aisles: counter promenade (y=4*TILE), mid cross-aisle (y=7.5*TILE), south foyer (y=10.5*TILE)
    for (let x = 1.5 * TILE; x <= 18.5 * TILE; x += 8) {
      expect(isWalkable(x, 4 * TILE, BIDA_BLOCKERS), 'counter promenade at x=' + x).toBe(true);
      expect(isWalkable(x, 7.5 * TILE, BIDA_BLOCKERS), 'mid cross-aisle at x=' + x).toBe(true);
      expect(isWalkable(x, 10.5 * TILE, BIDA_BLOCKERS), 'south foyer at x=' + x).toBe(true);
    }

    // Wide vertical aisles: west outer (x=2*TILE), grand central crimson runway (x=10*TILE), east outer (x=18*TILE)
    for (let y = 3.5 * TILE; y <= 10.5 * TILE; y += 8) {
      expect(isWalkable(2 * TILE, y, BIDA_BLOCKERS), 'west outer aisle at y=' + y).toBe(true);
      expect(isWalkable(10 * TILE, y, BIDA_BLOCKERS), 'grand central runway at y=' + y).toBe(true);
      expect(isWalkable(18 * TILE, y, BIDA_BLOCKERS), 'east outer aisle at y=' + y).toBe(true);
    }

    // 4-tile south exit doorway (cols 8..12) is unobstructed through the exit probe coordinate
    for (let x = 8.5 * TILE; x <= 11.5 * TILE; x += 8) {
      expect(isWalkable(x, 12.4 * TILE, BIDA_BLOCKERS), 'south exit at x=' + x).toBe(true);
    }
  });

  it('blocks back 3-zone lounge counter, all 4 mahogany walls, all 4 tournament tables, and both corner sofas', () => {
    expect(BIDA_TABLES).toHaveLength(4);
    expect(isWalkable(10 * TILE, 2 * TILE, BIDA_BLOCKERS)).toBe(false);
    expect(isWalkable(0.5 * TILE, 6.5 * TILE, BIDA_BLOCKERS)).toBe(false);
    expect(isWalkable(19.5 * TILE, 6.5 * TILE, BIDA_BLOCKERS)).toBe(false);
    expect(isWalkable(4 * TILE, 12.5 * TILE, BIDA_BLOCKERS)).toBe(false);
    expect(isWalkable(16 * TILE, 12.5 * TILE, BIDA_BLOCKERS)).toBe(false);
    // Twin bottom-corner spectator lounge sofas & coffee tables
    expect(isWalkable(76, 365, BIDA_BLOCKERS)).toBe(false);
    expect(isWalkable(564, 365, BIDA_BLOCKERS)).toBe(false);

    for (const table of BIDA_TABLES) {
      expect(
        isWalkable(table.rect.x + table.rect.w / 2, table.rect.y + table.rect.h / 2, BIDA_BLOCKERS),
        table.name + ' center blocked',
      ).toBe(false);
      expect(
        isWalkable(table.interactX, table.interactY, BIDA_BLOCKERS),
        table.name + ' interact point walkable',
      ).toBe(true);
    }
  });

  it('lets keyboard players reach all 4 championship tables, bar, trophy scoreboard, cue rack, sofas, and 5 NPCs via BFS', () => {
    const startGrid = { x: 10 * TILE, y: 10.5 * TILE };
    expect(isWalkable(startGrid.x, startGrid.y, BIDA_BLOCKERS)).toBe(true);
    const accessible = reachable(startGrid, BIDA_BLOCKERS, BIDA_COLS, BIDA_ROWS);
    const interactions: [number, number, string][] = [
      ...BIDA_TABLES.map((tbl): [number, number, string] => [tbl.interactX, tbl.interactY, tbl.name]),
      [115, 114, 'Quầy Bar & Cà Phê H2S'],
      [320, 114, 'Bảng Tỉ Số & Tủ Cúp H2S'],
      [525, 114, 'Giá Cơ Carbon Pro & Phấn Lơ'],
      [126, 360, 'Sofa Khán Giả Trái'],
      [514, 360, 'Sofa Khán Giả Phải'],
      [220, 113, 'Anh Tuấn'],
      [420, 113, 'Trọng Tài Huy'],
      [86, 113, 'Lan Pha Chế'],
      [320, 186, 'Minh Long'],
      [564, 359, 'Khang Cổ Vũ'],
    ];
    for (const [x, y, label] of interactions) {
      expect(
        accessible.some((p) => Math.hypot(p.x - x, p.y - y) <= 2 * TILE),
        `bida interaction ${label} (${x},${y})`,
      ).toBe(true);
    }
  });
});

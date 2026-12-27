import { caveArena, caveFloorLayout, guardianLook } from '@cozy/game-data';
import { caveEnemyFrame, resolveCaveEnemySpriteVariant } from './cave-enemies';
import { paintCaveObstacle, paintCaveWorld } from './cave-world';

const views = new Map<number, string>();
/** A look into the hall where a region's guardian waits. Painted once. */
export function regionView(region: number): string {
  const known = views.get(region);
  if (known) return known;
  const floor = caveArena(region);
  const { biome, obstacles } = caveFloorLayout(floor);
  const room = paintCaveWorld(floor);
  const c = room.getContext('2d')!;
  for (const o of [...obstacles].sort((a, b) => a.rect.y + a.rect.h - b.rect.y - b.rect.h)) {
    const up = paintCaveObstacle(o, biome, false);
    if (up)
      c.drawImage(
        up.canvas,
        up.worldX - up.originX * up.canvas.width,
        up.worldY - up.originY * up.canvas.height,
      );
  }
  const out = document.createElement('canvas');
  out.width = 720;
  out.height = 260;
  const o = out.getContext('2d')!;
  o.drawImage(room, 176, 118, 860, 311, 0, 0, 720, 260);
  views.set(region, out.toDataURL('image/webp', 0.85));
  return views.get(region)!;
}

const faces = new Map<number, string>();
/** The guardian of a region, as it stands there. */
export function guardianFace(region: number): string {
  let face = faces.get(region);
  if (!face) {
    const { kind, bossVariant } = guardianLook(region);
    face = caveEnemyFrame(resolveCaveEnemySpriteVariant(kind, bossVariant), 0).toDataURL();
    faces.set(region, face);
  }
  return face;
}

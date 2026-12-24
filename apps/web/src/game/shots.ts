/** What a bow or a staff lets fly. The room decides where it gets to; here it is only drawn. */
import { weaponFamily } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';

interface Look {
  far: number;
  mid: number;
  core: number;
}
const LOOKS: Record<string, Look> = {
  bow_hunter: { far: 0x8b5a2b, mid: 0xd9bea2, core: 0xf8fafc },
  bow_light: { far: 0xf59e0b, mid: 0xfde68a, core: 0xffffff },
  staff_spirit: { far: 0x16a34a, mid: 0x86efac, core: 0xf0fdf4 },
  staff_star: { far: 0x3b82f6, mid: 0x93c5fd, core: 0xffffff },
};
/** From the feet to the hands, and to the middle of whoever is hit. */
const HANDS = 36;
const MIDDLE = 20;
/** How far ahead of the body it leaves. */
const AHEAD = 24;

export interface Shot {
  weapon: string;
  /** Where the feet of the shooter are. */
  x: number;
  y: number;
  angle: number;
  /** Dots a second, and how far it gets. */
  speed: number;
  far: number;
  heavy: boolean;
}

/** Returns what is drawn, so that whoever clears the floor can take it away. */
export function flyShot(
  scene: Phaser.Scene,
  { weapon, x, y, angle, speed, far, heavy }: Shot,
): Phaser.GameObjects.Graphics {
  const look = LOOKS[weapon] ?? LOOKS.bow_hunter!;
  const orb = weaponFamily(weapon) === 'staff';
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const size = heavy ? 1.5 : 1;
  const long = Math.max(60, (far / speed) * 1000);
  const calm = useUi.getState().reducedMotion;
  const g = scene.add.graphics();
  const at = (d: number) => {
    const u = Math.min(1, d / Math.max(60, far));
    return { x: x + c * d, y: y + s * d - HANDS + (HANDS - MIDDLE) * u };
  };
  const line = (from: number, to: number, w: number, tone: number, alpha: number) => {
    const [p, q] = [at(Math.max(AHEAD, from)), at(to)];
    g.lineStyle(w * size, tone, alpha).lineBetween(p.x, p.y, q.x, q.y);
  };
  const draw = (d: number, now: number) => {
    const p = at(d);
    g.clear().setDepth(y + s * d + 20);
    if (orb) {
      if (!calm)
        for (let i = 6; i > 0; i--) {
          const q = at(Math.max(AHEAD, d - i * 6));
          g.fillStyle(look.far, 0.1 + 0.06 * (6 - i)).fillCircle(
            q.x,
            q.y + Math.sin(now / 40 + i) * 1.5,
            (7 - i * 0.8) * size,
          );
        }
      g.fillStyle(look.far, 0.55).fillCircle(p.x, p.y, 8 * size);
      g.fillStyle(look.mid, 0.95).fillCircle(p.x, p.y, 5.5 * size);
      g.fillStyle(look.core, 1).fillCircle(p.x, p.y, 2.8 * size);
      return;
    }
    const bright = weapon === 'bow_light' || heavy;
    if (!calm) line(d - (bright ? 74 : 34), d - 12, bright ? 5 : 2, look.mid, bright ? 0.32 : 0.22);
    if (weapon === 'bow_light' && !calm) line(d - 46, d - 10, 2.4, look.core, 0.6);
    line(d - 24, d, 3.6, 0x2a1c26, 0.9);
    line(d - 23, d - 1, 1.8, look.mid, 1);
    const [a, b] = [Math.cos(angle), Math.sin(angle)];
    g.fillStyle(look.core, 1).fillTriangle(
      p.x + a * 6 * size,
      p.y + b * 6 * size,
      p.x - b * 3.4 * size,
      p.y + a * 3.4 * size,
      p.x + b * 3.4 * size,
      p.y - a * 3.4 * size,
    );
  };
  scene.tweens.addCounter({
    from: AHEAD,
    to: Math.max(AHEAD + 10, far),
    duration: long,
    onUpdate: (tween) => {
      if (g.active) draw(tween.getValue() ?? AHEAD, scene.time.now);
    },
    onComplete: () => {
      if (!g.active) return;
      const p = at(far);
      g.clear();
      if (calm) {
        g.destroy();
        return;
      }
      // A small ring where it ends.
      scene.tweens.addCounter({
        from: 0,
        to: 1,
        duration: 200,
        onUpdate: (tween) => {
          const u = tween.getValue() ?? 1;
          if (!g.active) return;
          g.clear().lineStyle(2.4 * (1 - u) + 0.4, look.mid, 1 - u);
          g.strokeCircle(p.x, p.y, (4 + 13 * u) * size);
        },
        onComplete: () => g.destroy(),
      });
    },
  });
  return g;
}

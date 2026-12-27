/** What a bow or a staff lets fly. The room decides where it gets to; here it is only drawn. */
import { weaponFamily } from '@cozy/game-data';
import type Phaser from 'phaser';
import { useUi } from '../lib/store';
import { drawFeather } from './soul-fx';
import { drawThrown } from './thrown';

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
  wand_dawn: { far: 0xec4899, mid: 0xf9a8d4, core: 0xfff7fb },
  boomerang_wind: { far: 0x0ea5e9, mid: 0xbae6fd, core: 0xffffff },
  wand_aurora: { far: 0x6366f1, mid: 0x7dd3fc, core: 0xe0fff4 },
  boomerang_storm: { far: 0x0d9488, mid: 0x99f6e4, core: 0xffffff },
  soul_seraph: { far: 0x6fb3cf, mid: 0xbfe8f6, core: 0xffffff },
};
/** From the feet to the hands, and to the middle of whoever a bolt hits. */
const HANDS = 36;
const MIDDLE = 20;
const WINGS = 56;
/** How far ahead of the body it leaves. */
const AHEAD = 24;
/** An arrow as long as the one on the string. */
const ARROW = 27;
interface Wood {
  dark: number;
  shaft: number;
  head: number;
  feather: number;
}
const ARROWS: Record<string, Wood> = {
  bow_hunter: { dark: 0x4a2f22, shaft: 0xd9bea2, head: 0xdbe4ee, feather: 0xdc2626 },
  bow_light: { dark: 0xb4690e, shaft: 0xfff1a8, head: 0xffffff, feather: 0xfcd34d },
};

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
  /** How far the string of a bow was pulled, 0 to 1. */
  charge?: number;
  /** How high above the feet it leaves. */
  height?: number;
  /** It turns there and is in the hand again so many ms after it left. */
  back?: number;
}

const orbSize = (heavy: boolean) => (heavy ? 2.1 : 1);

/** A ball of light, `size` 1 for a quick one. The great ones turn, with small stars or leaves of light around. */
function drawOrb(
  g: Phaser.GameObjects.Graphics,
  look: Look,
  at: { x: number; y: number },
  size: number,
  now: number,
) {
  g.fillStyle(look.far, 0.2).fillCircle(at.x, at.y, 12 * size);
  g.fillStyle(look.far, 0.55).fillCircle(at.x, at.y, 8 * size);
  g.fillStyle(look.mid, 0.95).fillCircle(at.x, at.y, 5.5 * size);
  g.fillStyle(look.core, 1).fillCircle(at.x, at.y, 2.8 * size);
  if (size < 1.4) return;
  for (let i = 0; i < 5; i++) {
    const a = now / 170 + (i * Math.PI * 2) / 5;
    const [x, y] = [at.x + Math.cos(a) * 11 * size, at.y + Math.sin(a) * 7 * size];
    g.fillStyle(i % 2 ? look.mid : look.core, 0.95);
    g.fillRect(x - 2.5, y - 0.75, 5, 1.5).fillRect(x - 0.75, y - 2.5, 1.5, 5);
  }
}

/**
 * Light gathers at the head of a staff for `ms`, before a great ball leaves it. `where` says where the head is, and null
 * once the blow was broken off.
 */
export function gatherLight(
  scene: Phaser.Scene,
  weapon: string,
  ms: number,
  where: () => { x: number; y: number; depth: number } | null,
): void {
  const look = LOOKS[weapon] ?? LOOKS.staff_spirit!;
  const g = scene.add.graphics();
  const calm = useUi.getState().reducedMotion;
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: ms,
    onUpdate: (tween) => {
      const at = g.active ? where() : null;
      if (!at) return void (g.active && g.clear());
      const u = tween.getValue() ?? 0;
      const now = scene.time.now;
      g.clear().setDepth(at.depth);
      if (!calm)
        for (let i = 0; i < 12; i++) {
          // Sparks come in from all around, faster the nearer they are.
          const v = (u * 2.2 + i / 12) % 1;
          const a = i * 2.4 + now / 900;
          const d = 34 * (1 - v * v);
          g.fillStyle(i % 3 ? look.mid : look.core, 0.25 + 0.7 * v);
          g.fillRect(at.x + Math.cos(a) * d - 1, at.y + Math.sin(a) * d - 1, 2, 2);
        }
      drawOrb(g, look, at, 0.25 + (orbSize(true) - 0.25) * u * u, now);
    },
    onComplete: () => g.destroy(),
  });
}

/** The end of a lash is faster than sound: a small sharp star where it cracks, gone before it is really seen. */
export function crack(scene: Phaser.Scene, { x, y }: { x: number; y: number }, depth: number): void {
  const g = scene.add.graphics().setDepth(depth).setPosition(x, y);
  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: 130,
    onUpdate: (tween) => {
      if (!g.active) return;
      const u = tween.getValue() ?? 1;
      g.clear();
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + 0.2;
        const [r0, r1] = [3 + 9 * u, (i % 2 ? 9 : 15) * (0.55 + 0.6 * u)];
        const [c, s] = [Math.cos(a), Math.sin(a) * 0.8];
        g.lineStyle(i % 2 ? 1 : 1.8, i % 2 ? 0xff9d2e : 0xffffff, 1 - u * u);
        if (r1 > r0) g.lineBetween(c * r0, s * r0, c * r1, s * r1);
      }
      g.lineStyle(1.2 * (1 - u) + 0.3, 0xffffff, 0.8 * (1 - u)).strokeEllipse(0, 0, 10 + 22 * u, 8 + 17 * u);
    },
    onComplete: () => g.destroy(),
  });
}

/** Something thrown that spins on its way, and the air it stirs. */
function drawSpinning(
  g: Phaser.GameObjects.Graphics,
  weapon: string,
  look: Look,
  at: { x: number; y: number },
  size: number,
  now: number,
  calm: boolean,
) {
  const storm = weapon === 'boomerang_storm';
  // Three arms look the same again after a third of a turn, so it goes slower or nobody sees what it is.
  const turn = calm ? 0 : now / (storm ? 62 : 46);
  const r = (storm ? 18 : 15) * size;
  if (!calm) {
    g.fillStyle(look.mid, 0.14).fillEllipse(at.x, at.y, r * 2.3, r * 1.8);
    g.lineStyle(1.2, look.core, 0.55);
    for (let k = 0; k < (storm ? 3 : 2); k++) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = turn + (k * Math.PI * 2) / (storm ? 3 : 2) - 0.2 - i * 0.12;
        const [x, y] = [at.x + Math.cos(a) * r * 1.12, at.y + Math.sin(a) * r * 0.88];
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.strokePath();
    }
  }
  drawThrown(g, weapon, at, { r, turn });
}

/** Returns what is drawn, so that whoever clears the floor can take it away. */
export function flyShot(
  scene: Phaser.Scene,
  { weapon, x, y, angle, speed, far, heavy, charge = 0, height = HANDS, back }: Shot,
): Phaser.GameObjects.Graphics {
  const look = LOOKS[weapon] ?? LOOKS.bow_hunter!;
  const family = weaponFamily(weapon);
  const orb = family === 'staff' || family === 'wand';
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // It is thrown at the height of the belt, not from the ear.
  if (back !== undefined) height = Math.min(height, 27);
  // Feathers leave a wing, higher up than any hand.
  const feather = weapon === 'soul_seraph';
  if (feather) height = WINGS;
  const size = family === 'wand' ? (heavy ? 0.95 : 0.62) : orb ? orbSize(heavy) : heavy ? 1.5 : 1;
  const out = Math.max(60, (far / speed) * 1000);
  const long = back === undefined ? out : Math.max(out + 60, back);
  const calm = useUi.getState().reducedMotion;
  const g = scene.add.graphics();
  const at = (d: number) => {
    const u = Math.min(1, d / Math.max(60, far));
    // An arrow goes level all the way, so it points exactly where it flies. A bolt sinks to whoever it is meant for.
    return { x: x + c * d, y: y + s * d - height + (orb || feather ? (height - MIDDLE) * u : 0) };
  };
  const draw = (d: number, now: number) => {
    const p = at(d);
    g.clear().setDepth(y + s * d + 20);
    if (back !== undefined) {
      drawSpinning(g, weapon, look, p, heavy ? 1.25 : 1, now, calm);
      return;
    }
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
      drawOrb(g, look, p, size, now);
      return;
    }
    if (feather) {
      const way = Math.atan2(s + (height - MIDDLE) / Math.max(60, far), c);
      const streak = Math.min(d - AHEAD, 46);
      if (!calm && streak > 4)
        for (const [wide, alpha] of [
          [3.4, 0.16],
          [1.4, 0.4],
        ] as const) {
          const q = at(d - streak);
          g.lineStyle(wide, look.mid, alpha).lineBetween(q.x, q.y, p.x, p.y);
        }
      drawFeather(g, p, way, 25);
      return;
    }
    const wood = ARROWS[weapon] ?? ARROWS.bow_hunter!;
    /** A spot on the arrow: `back` from its point, `off` to the side. */
    const on = (back: number, off: number) => ({ x: p.x - c * back - s * off, y: p.y - s * back + c * off });
    const stroke = (b0: number, o0: number, b1: number, o1: number, w: number, tone: number, alpha = 1) => {
      const [q, r] = [on(b0, o0), on(b1, o1)];
      g.lineStyle(w, tone, alpha).lineBetween(q.x, q.y, r.x, r.y);
    };
    // The harder the shot, the longer the air shows where it went.
    const strong = heavy ? 1 : charge;
    const streak = Math.min(d - ARROW - 12, 16 + 60 * strong);
    if (!calm && streak > 4) {
      stroke(ARROW - 4, 0, ARROW + streak, 0, 1 + strong, look.mid, 0.16 + 0.22 * strong);
      if (weapon === 'bow_light') stroke(ARROW - 6, 0, ARROW + streak * 0.6, 0, 1, look.core, 0.5);
    }
    stroke(1, 0, ARROW, 0, 2, wood.dark);
    stroke(1, 0, ARROW - 0.5, 0, 1, wood.shaft);
    for (const side of [-1, 1])
      for (const back of [ARROW - 1, ARROW - 3, ARROW - 5])
        stroke(back - 1.5, 0, back, side * 2, 1, wood.feather);
    for (const [ahead, wide, tone] of [
      [2.2, 2.4, wood.dark],
      [1.2, 1.5, wood.head],
    ] as const) {
      const [tip, l, r] = [on(-ahead, 0), on(2.5 + ahead, wide), on(2.5 + ahead, -wide)];
      g.fillStyle(tone, 1).fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
    }
  };
  const reach = Math.max(AHEAD + 10, far);
  scene.tweens.addCounter({
    from: AHEAD,
    to: back === undefined ? reach : 1 + AHEAD,
    duration: long,
    onUpdate: (tween) => {
      if (!g.active) return;
      if (back === undefined) return void draw(tween.getValue() ?? AHEAD, scene.time.now);
      // Out as fast as the room says, slower round the turn, and home again.
      const ms = (tween.progress ?? 1) * long;
      const u = ms < out ? ms / out : 1 - (ms - out) / (long - out);
      draw(AHEAD + (reach - AHEAD) * Math.sin((u * Math.PI) / 2) ** 0.9, scene.time.now);
    },
    onComplete: () => {
      if (!g.active) return;
      if (back !== undefined) return void g.destroy();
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
        duration: orb && heavy ? 420 : 200,
        onUpdate: (tween) => {
          const u = tween.getValue() ?? 1;
          if (!g.active) return;
          g.clear().lineStyle(2.4 * (1 - u) + 0.4, look.mid, 1 - u);
          g.strokeCircle(p.x, p.y, (4 + 13 * u) * size);
          if (!orb || !heavy) return;
          // A great one bursts.
          g.fillStyle(look.mid, 0.5 * (1 - u)).fillCircle(p.x, p.y, 26 * Math.sqrt(u) + 4);
          for (let i = 0; i < 14; i++) {
            const a = i * 0.449;
            const d = (14 + (i % 4) * 9) * Math.sqrt(u) * 1.4;
            g.fillStyle(i % 2 ? look.core : look.mid, 1 - u);
            g.fillRect(p.x + Math.cos(a) * d - 1.5, p.y + Math.sin(a) * d * 0.7 - 1.5, 3, 3);
          }
        },
        onComplete: () => g.destroy(),
      });
    },
  });
  return g;
}

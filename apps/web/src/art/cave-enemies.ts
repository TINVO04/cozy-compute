import type { CaveBiomeId, CaveEnemy, CaveEnemyKind } from '@cozy/game-data';
import Phaser from 'phaser';
import { PixelGrid } from './pixel';

export const CAVE_ENEMY_KINDS: readonly CaveEnemyKind[] = [
  'slime',
  'bat',
  'scorpion',
  'serpent',
  'golem',
  'colossus',
  'mimic',
  'wraith',
  'hound',
] as const;

const FRAME_LOGICAL_W = 48;
const FRAME_LOGICAL_H = 56;
const FRAME_SCALE = 2;
export const CAVE_ENEMY_FRAME_W = FRAME_LOGICAL_W * FRAME_SCALE; // 96
export const CAVE_ENEMY_FRAME_H = FRAME_LOGICAL_H * FRAME_SCALE; // 112
export const CAVE_ENEMY_FRAME_COUNT = 8;

function getNearestFilterMode(): Phaser.Textures.FilterMode {
  const runtimePhaser = Phaser as unknown as {
    Textures?: { FilterMode?: { NEAREST?: Phaser.Textures.FilterMode } };
  };
  return runtimePhaser?.Textures?.FilterMode?.NEAREST ?? (1 as Phaser.Textures.FilterMode);
}

/**
 * 16-bit Neo-Retro Pixel Art Studio Creature Generator for all 9 Crystal Cave archetypes:
 * 1. slime    — Crystal Slime (bouncing jade-teal jelly dome, floating sapphire nucleus, crystal leaf)
 * 2. bat      — Shadow Cave Bat (flapping translucent amethyst wings, ruby eyes, fangs)
 * 3. scorpion — Amber Crystal Scorpion (articulated chitin legs, snapping pincers, glowing stinger)
 * 4. serpent  — Jade/Elemental Serpent (sinuous coils, flared cobra hood with runic chevron, fangs)
 * 5. golem    — Ancient Basalt Golem (chiseled boulder plates, cyan rune core, shoulder spires)
 * 6. colossus — Void Titan Colossus (levitating cosmic boss, twin detached floating gauntlets, reactor core)
 * 7. mimic    — Predatory Treasure Mimic (hopping gold-banded chest, snapping ivory fangs, lashing tongue)
 * 8. wraith   — Spectral Cave Wraith (floating tattered etheric cloak, hooded void face, soul orb)
 * 9. hound    — Crystal Cave Hound (bounding dark-slate wolf, glowing dorsal crystal ridge, snarling fangs)
 */
export function caveEnemyFrame(kind: CaveEnemyKind, frame: number): HTMLCanvasElement {
  const f = ((frame % CAVE_ENEMY_FRAME_COUNT) + CAVE_ENEMY_FRAME_COUNT) % CAVE_ENEMY_FRAME_COUNT;
  const g = new PixelGrid(FRAME_LOGICAL_W, FRAME_LOGICAL_H);
  const phase = (f * Math.PI) / 4;

  switch (kind) {
    case 'slime': {
      const lift = [0, 0, 1, 4, 6, 4, 1, 0][f]!;
      const rx = [16, 17, 15, 13, 12, 13, 15, 16][f]!;
      const ry = [10, 9, 12, 14, 15, 14, 12, 10][f]!;
      const y = 41 - lift;

      // Ground contact rim & translucent emerald-teal body (warm highlight -> cool shadow ramp)
      g.ellipse(24, y, rx + 1, ry + 1, '#071f1e');
      g.ellipse(24, y, rx, ry, '#0f4c45');
      g.ellipse(23, y - 1, rx - 1, ry - 1, '#1a7a68');
      g.ellipse(22, y - 3, Math.max(4, rx - 3), Math.max(3, ry - 3), '#2db88c');
      g.ellipse(20, y - 5, Math.max(3, rx - 6), Math.max(2, ry - 5), '#5eead4');
      // Crisp specular highlight crescent
      g.ellipse(18, y - Math.max(3, ry - 3), Math.max(2, Math.floor(rx * 0.35)), 2, '#ccfbf1');
      g.set(15, y - Math.max(2, ry - 4), '#ffffff');

      // Floating sapphire crystal core inside translucent body
      const coreBob = Math.round(Math.sin(phase) * 1);
      g.rect(22, y - 2 + coreBob, 5, 7, '#062c38');
      g.rect(23, y - 3 + coreBob, 3, 9, '#0ea5e9');
      g.rect(23, y - 2 + coreBob, 2, 5, '#67e8f9');
      g.set(24, y - 2 + coreBob, '#ffffff');

      // Glossy expressive eyes & rosy cheeks
      for (const ex of [18, 28]) {
        g.rect(ex, y - 2, 3, 4, '#041d1c');
        g.set(ex + 1, y - 2, '#f0fdfa');
        g.set(ex, y + 1, '#134e4a');
      }
      g.rect(15, y + 2, 2, 1, '#34d399');
      g.rect(31, y + 2, 2, 1, '#34d399');

      // Spring-bouncing bioluminescent crystal sprout
      const sway = Math.round(Math.sin(phase) * 1.5);
      g.line(24, y - ry, 24 + sway, y - ry - 5, '#0f766e');
      g.ellipse(21 + sway, y - ry - 4, 4, 2, '#2dd4bf');
      g.ellipse(27 + sway, y - ry - 6, 4, 2, '#99f6e4');
      g.set(27 + sway, y - ry - 7, '#ffffff');
      break;
    }

    case 'bat': {
      const wing = [-9, -5, 1, 8, 10, 6, -1, -7][f]!;
      const y = 28 + Math.round(Math.sin(phase) * 2.5);

      // Stretched articulated amethyst wings
      for (const side of [-1, 1]) {
        const root = 24 + side * 5;
        const tip = 24 + side * 22;
        for (let i = 0; i < 19; i++) {
          const x = root + side * i;
          const top = y - 5 + (wing * i) / 18;
          const scallop = Math.abs(Math.sin((i / 18) * Math.PI * 2.5)) * 4;
          const bottom = y + 9 - scallop + (wing * i) / 42;
          const minY = Math.min(top, bottom);
          const maxY = Math.max(top, bottom);
          g.line(x, minY, x, maxY, '#1e0b3a');
          if (maxY - minY > 2) {
            g.line(x, minY + 1, x, maxY - 1, i % 5 === 0 ? '#3b0764' : '#6b21a8');
            if (i < 12) g.set(x, minY + 2, '#9333ea');
          }
        }
        // Leading wing bone & hooked thumb claw
        g.line(root, y - 5, tip, y - 5 + wing, '#c084fc');
        g.line(root, y - 4, tip - side, y - 4 + wing, '#7e22ce');
        g.line(tip, y - 5 + wing, tip - side * 2, y - 8 + wing, '#f5d0fe');
      }

      // Fuzzy plum-indigo body & chest tuft
      g.ellipse(24, y + 1, 9, 11, '#120829');
      g.ellipse(24, y, 7, 9, '#4c1d95');
      g.ellipse(24, y - 2, 6, 6, '#6d28d9');
      g.ellipse(24, y + 4, 4, 4, '#a855f7');
      g.rect(23, y + 3, 3, 2, '#d8b4fe');

      // Tall alert pointed ears with rose inner lining
      for (const ex of [16, 28]) {
        g.rect(ex, y - 13, 4, 9, '#1e1b4b');
        g.rect(ex + 1, y - 12, 2, 7, '#581c87');
        g.rect(ex + 1, y - 10, 2, 5, '#fb7185');
      }

      // Piercing glowing ruby-amber eyes & twin white fangs
      for (const ex of [19, 27]) {
        g.rect(ex, y - 2, 3, 3, '#090514');
        g.set(ex, y - 1, '#f43f5e');
        g.set(ex + 1, y - 1, '#fde047');
        g.set(ex + 1, y - 2, '#ffffff');
      }
      g.rect(21, y + 4, 7, 2, '#2e1065');
      g.set(22, y + 5, '#ffffff');
      g.set(26, y + 5, '#ffffff');
      // Tiny clawed feet
      g.rect(19, y + 11, 3, 2, '#a855f7');
      g.rect(26, y + 11, 3, 2, '#a855f7');
      break;
    }

    case 'scorpion': {
      const legShift = Math.round(Math.sin(phase) * 2);
      const snap = f % 2 === 0 ? 1 : 0;
      const bodyY = 37;

      // 4 pairs of articulated burnished chitin legs
      for (const side of [-1, 1]) {
        for (let l = 0; l < 4; l++) {
          const lx = 24 + side * (7 + l * 2);
          const ly = bodyY - 2 + l * 3 + (l % 2 === 0 ? legShift : -legShift);
          g.line(lx, ly, lx + side * 6, ly - 3, '#451a03');
          g.line(lx + side * 6, ly - 3, lx + side * 10, ly + 4, '#b45309');
          g.set(lx + side * 6, ly - 3, '#f59e0b');
          g.set(lx + side * 10, ly + 4, '#fde047');
        }
      }

      // Segmented golden-amber carapace
      g.ellipse(24, bodyY, 12, 9, '#1f0e04');
      g.ellipse(24, bodyY - 1, 10, 7, '#78350f');
      g.ellipse(23, bodyY - 2, 8, 5, '#b45309');
      g.ellipse(22, bodyY - 4, 6, 3, '#f59e0b');
      g.line(16, bodyY - 1, 32, bodyY - 1, '#451a03');
      g.line(18, bodyY - 3, 30, bodyY - 3, '#451a03');
      g.rect(21, bodyY - 5, 4, 1, '#fef08a');

      // Dual front snapping pincers
      for (const side of [-1, 1]) {
        const armX = 24 + side * 8;
        g.line(armX, bodyY - 4, armX + side * 6, bodyY - 10, '#78350f');
        g.line(armX, bodyY - 5, armX + side * 6, bodyY - 11, '#d97706');
        g.rect(armX + side * 6 - 3, bodyY - 15, 6, 6, '#451a03');
        g.rect(armX + side * 6 - 2, bodyY - 14, 4, 4, '#f59e0b');
        g.set(armX + side * (6 + snap * 2), bodyY - 13, '#fef08a');
        g.set(armX + side * (6 - snap), bodyY - 15, '#fef08a');
      }

      // Cluster of glowing amber eyes
      g.set(22, bodyY - 6, '#ffffff');
      g.set(26, bodyY - 6, '#ffffff');
      g.set(21, bodyY - 5, '#fde047');
      g.set(27, bodyY - 5, '#fde047');

      // High-arched segmented stinger tail curving menacingly forward
      const sway = Math.round(Math.sin(phase * 1.5) * 2);
      g.rect(22, bodyY + 4, 5, 5, '#451a03');
      g.rect(21 + sway, bodyY + 1, 5, 4, '#78350f');
      g.rect(19 + sway, bodyY - 4, 5, 5, '#b45309');
      g.rect(18 + sway, bodyY - 10, 5, 6, '#d97706');
      g.rect(20 + sway, bodyY - 16, 6, 6, '#f59e0b');
      g.rect(23 + sway, bodyY - 19, 5, 5, '#d97706');
      g.set(21 + sway, bodyY - 15, '#fef08a');
      // Glowing ruby-venom crystal barb
      g.line(27 + sway, bodyY - 18, 32 + sway, bodyY - 13, '#dc2626');
      g.line(28 + sway, bodyY - 17, 32 + sway, bodyY - 14, '#facc15');
      g.set(32 + sway, bodyY - 13, '#ffffff');
      break;
    }

    case 'serpent': {
      const w1 = Math.round(Math.sin(phase) * 3);
      const w2 = Math.round(Math.sin(phase + 1.1) * 3);
      const w3 = Math.round(Math.sin(phase + 2.2) * 2.5);

      // Coiled emerald lower base
      g.ellipse(24 + w3, 45, 16, 6, '#021f19');
      g.ellipse(24 + w3, 44, 14, 4, '#064e3b');
      g.ellipse(24 + w3, 43, 11, 3, '#059669');
      g.rect(20 + w3, 42, 8, 1, '#6ee7b7');

      // Rising sinuous neck & scaled belly plates
      g.ellipse(23 + w2, 36, 10, 6, '#022c22');
      g.ellipse(23 + w2, 35, 8, 5, '#047857');
      g.rect(21 + w2, 33, 4, 4, '#a7f3d0');

      g.ellipse(24 + w1, 26, 9, 6, '#022c22');
      g.ellipse(24 + w1, 25, 7, 5, '#10b981');
      g.rect(22 + w1, 23, 4, 4, '#d1fae5');

      // Flared Jade Cobra Hood with glowing cyan rune chevron
      const hx = 24 + w1;
      const hy = 16;
      g.ellipse(hx, hy, 14, 9, '#021f19');
      g.ellipse(hx, hy - 1, 12, 7, '#065f46');
      g.ellipse(hx, hy - 2, 10, 5, '#10b981');
      g.line(hx - 7, hy - 2, hx, hy + 3, '#38bdf8');
      g.line(hx + 7, hy - 2, hx, hy + 3, '#38bdf8');
      g.set(hx, hy + 2, '#e0f2fe');
      g.set(hx - 6, hy - 2, '#bae6fd');
      g.set(hx + 6, hy - 2, '#bae6fd');

      // Angular crested viper head
      g.ellipse(hx, hy - 5, 8, 5, '#022c22');
      g.ellipse(hx, hy - 6, 7, 4, '#34d399');
      g.rect(hx - 2, hy - 9, 5, 2, '#6ee7b7');

      // Fierce golden slit eyes
      g.rect(hx - 5, hy - 7, 3, 3, '#021f19');
      g.set(hx - 4, hy - 6, '#facc15');
      g.set(hx - 3, hy - 7, '#ffffff');
      g.rect(hx + 3, hy - 7, 3, 3, '#021f19');
      g.set(hx + 4, hy - 6, '#facc15');
      g.set(hx + 4, hy - 7, '#ffffff');

      // Dripping white fangs & flicking forked crimson tongue
      g.set(hx - 2, hy - 2, '#ffffff');
      g.set(hx + 2, hy - 2, '#ffffff');
      if (f % 3 !== 0) {
        g.line(hx, hy - 1, hx, hy + 2, '#f43f5e');
        g.set(hx - 1, hy + 3, '#fb7185');
        g.set(hx + 1, hy + 3, '#fb7185');
      }
      break;
    }

    case 'golem': {
      const step = Math.round(Math.sin(phase) * 2.5);
      const breathe = f % 4 < 2 ? 0 : -1;
      const stone = (x: number, y: number, w: number, h: number) => {
        g.rect(x, y, w, h, '#080c16');
        g.rect(x + 1, y + 1, w - 2, h - 2, '#334155');
        g.rect(x + 2, y + 1, w - 4, 3, '#64748b');
        g.rect(x + 2, y + 1, Math.max(2, w - 8), 1, '#94a3b8');
        g.rect(x + w - 4, y + 4, 3, Math.max(1, h - 5), '#1e293b');
        g.line(x + 2, y + h - 3, x + w - 4, y + h - 3, '#1e293b');
      };

      // Massive stomping feet
      stone(11, 41 + step, 11, 11);
      stone(26, 41 - step, 11, 11);

      // Broad monolithic torso
      stone(10, 18 + breathe, 28, 25);
      // Heavy boulder gauntlets
      stone(3, 22 - step, 10, 19);
      stone(35, 22 + step, 10, 19);
      // Glowing knuckle runes
      g.rect(5, 36 - step, 5, 2, '#22d3ee');
      g.rect(38, 36 + step, 5, 2, '#22d3ee');

      // Carved stone head block
      stone(14, 7 + breathe, 20, 15);

      // Recessed dark visor with twin glowing cyan eyes
      g.rect(16, 14 + breathe, 16, 5, '#090d16');
      g.rect(18, 15 + breathe, 4, 2, '#06b6d4');
      g.rect(26, 15 + breathe, 4, 2, '#06b6d4');
      g.set(19, 15 + breathe, '#ffffff');
      g.set(27, 15 + breathe, '#ffffff');

      // Pulsing ancient rune reactor embedded in chest
      const pulse = f % 4 === 0 ? 1 : 0;
      g.ellipse(24, 31 + breathe, 6 + pulse, 7 + pulse, '#090d16');
      g.ellipse(24, 30 + breathe, 4, 5, '#0891b2');
      g.ellipse(24, 29 + breathe, 2, 3, '#67e8f9');
      g.set(24, 29 + breathe, '#ffffff');

      // Jagged crystal spires growing from shoulders & crown
      for (const [cx, cy] of [
        [10, 17 + breathe],
        [34, 15 + breathe],
        [22, 7 + breathe],
      ]) {
        g.line(cx!, cy!, cx! + 2, cy! - 7, '#0891b2');
        g.line(cx! + 1, cy!, cx! + 2, cy! - 7, '#38bdf8');
        g.line(cx! + 2, cy! - 7, cx! + 4, cy!, '#cffafe');
      }

      // Ancient weathering moss & rune cracks
      g.rect(12, 22 + breathe, 4, 2, '#16a34a');
      g.rect(29, 9 + breathe, 4, 2, '#22c55e');
      g.rect(4, 25 - step, 4, 2, '#15803d');
      break;
    }

    case 'colossus': {
      const hover = Math.round(Math.sin(phase) * 2.5);
      const fistL = Math.round(Math.sin(phase + 1.2) * 3.5);
      const fistR = Math.round(Math.sin(phase - 1.2) * 3.5);

      // Swirling dark-void ground vortex beneath hovering titan
      g.ellipse(24, 51, 18 + Math.abs(hover), 5, '#120526');
      g.ellipse(24, 51, 13, 3, '#4c1d95');
      g.ellipse(24, 51, 7, 1, '#a855f7');

      // Armored obsidian monolith torso with royal pauldrons
      const ty = 21 + hover;
      g.rect(10, ty, 28, 25, '#070312');
      g.rect(11, ty + 1, 26, 23, '#1e1b4b');
      g.rect(13, ty + 2, 22, 20, '#312e81');
      g.rect(14, ty + 2, 20, 2, '#6366f1');
      // Tapered floating lower core spike
      g.rect(17, ty + 24, 14, 3, '#1e1b4b');
      g.rect(20, ty + 26, 8, 2, '#4338ca');

      // Blinding cosmic void-reactor heart
      const corePulse = f % 4 === 0 ? 1 : 0;
      g.ellipse(24, ty + 12, 7 + corePulse, 8 + corePulse, '#020617');
      g.ellipse(24, ty + 11, 6, 7, '#581c87');
      g.ellipse(24, ty + 10, 4, 5, '#9333ea');
      g.ellipse(24, ty + 10, 2, 3, '#e879f9');
      g.set(24, ty + 9, '#ffffff');
      // Radiating chest rune lines
      g.line(14, ty + 12, 17, ty + 12, '#38bdf8');
      g.line(31, ty + 12, 34, ty + 12, '#38bdf8');

      // Horned imperial Void Crown head
      const hy = 8 + hover;
      g.rect(14, hy, 20, 15, '#070312');
      g.rect(15, hy + 1, 18, 13, '#1e1b4b');
      g.rect(16, hy + 2, 16, 10, '#4338ca');
      g.rect(18, hy + 2, 12, 2, '#818cf8');

      // Soaring curved crystal void horns
      g.line(14, hy + 4, 8, hy - 5, '#6366f1');
      g.line(8, hy - 5, 6, hy - 8, '#c084fc');
      g.line(15, hy + 4, 9, hy - 4, '#38bdf8');
      g.line(33, hy + 4, 39, hy - 5, '#6366f1');
      g.line(39, hy - 5, 41, hy - 8, '#c084fc');
      g.line(32, hy + 4, 38, hy - 4, '#38bdf8');
      // Central crown crystal
      g.rect(23, hy - 4, 2, 5, '#e879f9');
      g.set(23, hy - 4, '#ffffff');

      // Glowing dual-slit cosmic visor
      g.rect(17, hy + 7, 14, 4, '#020617');
      g.rect(18, hy + 8, 4, 2, '#22d3ee');
      g.set(19, hy + 8, '#ffffff');
      g.rect(26, hy + 8, 4, 2, '#22d3ee');
      g.set(27, hy + 8, '#ffffff');

      // Twin detached levitating void gauntlets crackling with plasma
      const fLY = ty + 4 + fistL;
      g.rect(1, fLY, 9, 15, '#070312');
      g.rect(2, fLY + 1, 7, 13, '#312e81');
      g.rect(3, fLY + 2, 5, 4, '#818cf8');
      g.rect(2, fLY + 8, 7, 5, '#4c1d95');
      g.rect(3, fLY + 12, 5, 2, '#c084fc');
      // Plasma arc L
      g.set(10, fLY + 5 + (f % 2), '#38bdf8');
      g.set(11, fLY + 7 - (f % 2), '#e879f9');

      const fRY = ty + 4 + fistR;
      g.rect(38, fRY, 9, 15, '#070312');
      g.rect(39, fRY + 1, 7, 13, '#312e81');
      g.rect(40, fRY + 2, 5, 4, '#818cf8');
      g.rect(39, fRY + 8, 7, 5, '#4c1d95');
      g.rect(40, fRY + 12, 5, 2, '#c084fc');
      // Plasma arc R
      g.set(37, fRY + 5 - (f % 2), '#38bdf8');
      g.set(36, fRY + 7 + (f % 2), '#e879f9');
      break;
    }

    case 'mimic': {
      // Predatory hopping & chomping treasure chest!
      const hop = [0, 0, 2, 5, 6, 3, 1, 0][f]!;
      const jawOpen = [1, 2, 5, 8, 9, 6, 3, 1][f]!;
      const baseY = 44 - hop;

      // Base lower wooden box
      g.rect(10, baseY - 12, 28, 13, '#1a0b06');
      g.rect(11, baseY - 11, 26, 11, '#6b3419');
      g.rect(12, baseY - 10, 24, 9, '#924a24');
      // Horizontal plank seams
      g.line(12, baseY - 6, 35, baseY - 6, '#4d220e');
      // Forged gold corner brackets & center lock plate
      g.rect(11, baseY - 11, 4, 11, '#b45309');
      g.rect(12, baseY - 11, 2, 10, '#f59e0b');
      g.rect(33, baseY - 11, 4, 11, '#b45309');
      g.rect(34, baseY - 11, 2, 10, '#f59e0b');
      g.rect(11, baseY - 3, 26, 3, '#d97706');
      g.rect(21, baseY - 10, 6, 6, '#f59e0b');
      g.rect(23, baseY - 8, 2, 3, '#1a0b06'); // keyhole

      // Cavernous dark maw & lashing crimson tongue
      const mawTop = baseY - 12 - jawOpen;
      if (jawOpen > 1) {
        g.rect(11, mawTop, 26, jawOpen + 1, '#1f072e');
        g.rect(13, mawTop + 1, 22, Math.max(1, jawOpen - 1), '#581c87');
        // Razor ivory lower & upper teeth
        for (let tx = 13; tx <= 33; tx += 4) {
          g.rect(tx, baseY - 13, 2, 3, '#f8fafc');
          g.rect(tx + 1, mawTop + 1, 2, 3, '#f8fafc');
        }
        // Lashing pink-crimson tongue when jaws open wide
        if (jawOpen >= 5) {
          const tLen = jawOpen >= 8 ? 8 : 5;
          g.ellipse(25, baseY - 9, 4, 2, '#e11d48');
          g.line(25, baseY - 9, 29 + (f % 2), baseY - 9 + tLen, '#f43f5e');
          g.line(24, baseY - 9, 28 + (f % 2), baseY - 9 + tLen, '#fb7185');
        }
      }

      // Hinged domed treasure lid
      const lidY = mawTop - 10;
      g.rect(9, lidY, 30, 11, '#1a0b06');
      g.rect(10, lidY + 1, 28, 9, '#7c3d1e');
      g.rect(11, lidY + 1, 26, 4, '#b8622e');
      g.rect(12, lidY + 1, 24, 2, '#d98448'); // rounded top highlight
      // Gold lid bands
      g.rect(10, lidY + 1, 4, 9, '#d97706');
      g.rect(11, lidY + 1, 2, 8, '#fef08a');
      g.rect(34, lidY + 1, 4, 9, '#d97706');
      g.rect(35, lidY + 1, 2, 8, '#fef08a');
      g.rect(22, lidY + 1, 4, 9, '#d97706');
      g.rect(23, lidY + 1, 2, 8, '#fde047');

      // Glowing predatory golden eyes peering fiercely under lid!
      g.rect(16, lidY + 6, 4, 3, '#1a0b06');
      g.rect(17, lidY + 7, 2, 2, '#facc15');
      g.set(17, lidY + 7, '#ffffff');
      g.rect(28, lidY + 6, 4, 3, '#1a0b06');
      g.rect(29, lidY + 7, 2, 2, '#facc15');
      g.set(29, lidY + 7, '#ffffff');
      break;
    }

    case 'wraith': {
      // Floating spectral hooded apparition with glowing soul orb
      const bob = Math.round(Math.sin(phase) * 3);
      const sway = Math.round(Math.sin(phase + 1) * 2);
      const y = 26 + bob;

      // Trailing tattered etheric cloak wisps (undulating spectral tails)
      for (let i = -3; i <= 3; i++) {
        const tx = 24 + i * 3 + Math.round(Math.sin(phase + i * 0.9) * 1.5);
        const tailLen = 14 - Math.abs(i) * 2 + (i % 2 === 0 ? 3 : 0);
        g.line(24 + i * 2, y + 6, tx, y + 6 + tailLen, '#1e3a5f');
        g.line(24 + i * 2, y + 6, tx, y + 4 + tailLen, '#0284c7');
        if (Math.abs(i) <= 1) {
          g.line(24 + i * 2, y + 5, tx, y + 2 + tailLen, '#38bdf8');
        }
      }

      // Main draped spectral mantle
      g.ellipse(24, y + 3, 12, 13, '#0b152b');
      g.ellipse(24, y + 2, 10, 11, '#1e3a5f');
      g.ellipse(24, y + 1, 8, 9, '#0369a1');
      g.ellipse(23, y - 1, 6, 6, '#0ea5e9');
      // Ethereal shoulder rim highlights
      g.line(15, y - 2, 18, y - 8, '#7dd3fc');
      g.line(33, y - 2, 30, y - 8, '#7dd3fc');

      // Deep pointed spectral hood
      g.ellipse(24, y - 9, 9, 9, '#091124');
      g.ellipse(24, y - 10, 8, 7, '#1d4ed8');
      g.ellipse(24, y - 12, 6, 4, '#38bdf8');
      g.set(24 + sway, y - 18, '#bae6fd');
      g.line(24, y - 16, 24 + sway, y - 18, '#38bdf8');

      // Hollow pitch-dark face under cowl with piercing twin spectral eyes
      g.ellipse(24, y - 8, 5, 5, '#030712');
      g.rect(20, y - 9, 3, 2, '#67e8f9');
      g.set(21, y - 9, '#ffffff');
      g.rect(26, y - 9, 3, 2, '#67e8f9');
      g.set(27, y - 9, '#ffffff');

      // Raised spectral clawed hand cradling pulsing violet-cyan soul orb
      const orbY = y - 1 + Math.round(Math.cos(phase) * 2);
      g.line(30, y + 2, 36, orbY + 3, '#7dd3fc');
      g.ellipse(37, orbY, 5, 5, '#4c1d95');
      g.ellipse(37, orbY, 3, 3, '#c084fc');
      g.ellipse(37, orbY, 2, 2, '#e0f2fe');
      g.set(37, orbY - 1, '#ffffff');

      // Opposite draped sleeve
      g.line(16, y + 2, 11, y + 6, '#38bdf8');
      g.set(10, y + 7, '#bae6fd');
      break;
    }

    case 'hound': {
      // Predatory low-slung crystalline cave wolf in bounding gallop
      const stride = Math.round(Math.sin(phase) * 4);
      const bounce = Math.round(Math.abs(Math.cos(phase)) * 2);
      const y = 33 - bounce;

      // Whipping crystal-tipped tail
      const tailWag = Math.round(Math.sin(phase * 1.5) * 3);
      g.line(12, y - 1, 5, y - 6 + tailWag, '#1e293b');
      g.line(12, y, 6, y - 5 + tailWag, '#475569');
      g.rect(4, y - 7 + tailWag, 3, 3, '#2dd4bf');
      g.set(4, y - 7 + tailWag, '#ccfbf1');

      // Muscular hindlegs & forelegs in dynamic gallop
      // Back leg far
      g.line(14, y + 4, 10 - stride, y + 12, '#0f172a');
      g.line(10 - stride, y + 12, 12 - stride, y + 15, '#334155');
      // Back leg near
      g.line(16, y + 4, 15 + stride, y + 12, '#1e293b');
      g.line(15 + stride, y + 12, 17 + stride, y + 15, '#64748b');
      // Front leg far
      g.line(29, y + 3, 27 - stride, y + 12, '#0f172a');
      g.line(27 - stride, y + 12, 29 - stride, y + 15, '#334155');
      // Front leg near
      g.line(31, y + 3, 33 + stride, y + 12, '#1e293b');
      g.line(33 + stride, y + 12, 35 + stride, y + 15, '#94a3b8');

      // Sleek armored dark-slate lupine torso
      g.ellipse(23, y + 1, 13, 7, '#090d16');
      g.ellipse(23, y, 11, 6, '#273142');
      g.ellipse(24, y - 1, 9, 4, '#475569');
      g.line(15, y - 4, 30, y - 4, '#94a3b8'); // dorsal rim highlight

      // Glowing crystalline dorsal spines along back!
      for (const [sx, sy, sh] of [
        [16, y - 5, 4],
        [21, y - 6, 5],
        [26, y - 5, 4],
      ]) {
        g.line(sx!, sy!, sx! - 2, sy! - sh!, '#0d9488');
        g.line(sx! + 1, sy!, sx! - 1, sy! - sh!, '#5eead4');
        g.set(sx! - 1, sy! - sh!, '#ffffff');
      }

      // Fierce angular wolf head & pointed ears (facing right by default)
      const hx = 34;
      const hy = y - 5;
      g.ellipse(hx, hy, 7, 6, '#090d16');
      g.ellipse(hx, hy - 1, 6, 5, '#334155');
      g.ellipse(hx + 2, hy, 5, 3, '#475569'); // elongated snout
      g.rect(hx + 5, hy - 1, 3, 2, '#1e293b'); // dark nose
      // Pointed ears
      g.line(hx - 4, hy - 4, hx - 6, hy - 10, '#1e293b');
      g.line(hx - 3, hy - 4, hx - 5, hy - 9, '#64748b');
      g.line(hx - 1, hy - 5, hx - 1, hy - 10, '#1e293b');
      g.line(hx, hy - 5, hx, hy - 9, '#94a3b8');

      // Burning crimson-amber predator eye & snarling white fangs
      g.rect(hx + 1, hy - 3, 3, 2, '#090d16');
      g.set(hx + 2, hy - 3, '#ef4444');
      g.set(hx + 3, hy - 3, '#fef08a');
      g.rect(hx + 3, hy + 2, 5, 2, '#450a0a');
      g.set(hx + 4, hy + 2, '#ffffff');
      g.set(hx + 6, hy + 2, '#ffffff');
      break;
    }
  }

  return g.toCanvas(FRAME_SCALE);
}

/** Paints the royal Boss Crown pixel-art badge (48×32 canvas). */
export function paintBossCrownBadge(): HTMLCanvasElement {
  const g = new PixelGrid(24, 16);
  // Dark royal silhouette
  g.rect(3, 10, 18, 5, '#1f0a14');
  g.line(4, 10, 2, 4, '#1f0a14');
  g.line(20, 10, 22, 4, '#1f0a14');
  // 5 crown points filled in burnished gold
  g.rect(4, 10, 16, 4, '#b45309');
  g.rect(4, 9, 16, 3, '#f59e0b');
  g.rect(5, 9, 14, 1, '#fef08a');
  // Spires
  const spikes: [number, number][] = [
    [4, 4],
    [8, 5],
    [12, 2],
    [16, 5],
    [20, 4],
  ];
  for (const [sx, sy] of spikes) {
    g.line(sx, 9, sx, sy, '#f59e0b');
    g.line(sx - 1, 9, sx, sy + 1, '#d97706');
    g.set(sx, sy, '#fef08a');
  }
  // Royal crimson & amethyst gems set into crown band
  g.rect(11, 10, 2, 2, '#e879f9');
  g.set(11, 10, '#ffffff');
  g.set(7, 11, '#ef4444');
  g.set(16, 11, '#ef4444');
  g.set(12, 2, '#ffffff');
  return g.toCanvas(2);
}

/** Paints the golden Elite Star sigil badge (36×32 canvas). */
export function paintEliteBadge(): HTMLCanvasElement {
  const g = new PixelGrid(18, 16);
  // 4-point radiant amber-gold star with dark border
  g.line(9, 2, 9, 14, '#271406');
  g.line(3, 8, 15, 8, '#271406');
  g.ellipse(9, 8, 4, 4, '#78350f');
  g.line(9, 3, 9, 13, '#f59e0b');
  g.line(4, 8, 14, 8, '#f59e0b');
  g.ellipse(9, 8, 3, 3, '#fbbf24');
  g.line(6, 5, 12, 11, '#d97706');
  g.line(12, 5, 6, 11, '#d97706');
  g.rect(8, 7, 2, 2, '#fef9c3');
  g.set(8, 7, '#ffffff');
  return g.toCanvas(2);
}

/** Lazily registers a single monster 8-frame spritesheet on first encounter (avoids 150ms Floor 0 Camp boot spike). */
export function ensureCaveEnemyKind(scene: Phaser.Scene, kind: CaveEnemyKind): string {
  const key = `cave:enemy:${kind}`;
  if (scene.textures.exists(key)) return key;
  const nearest = getNearestFilterMode();
  const sheet = document.createElement('canvas');
  sheet.width = CAVE_ENEMY_FRAME_W * CAVE_ENEMY_FRAME_COUNT;
  sheet.height = CAVE_ENEMY_FRAME_H;
  const c = sheet.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  for (let i = 0; i < CAVE_ENEMY_FRAME_COUNT; i++) {
    c.drawImage(caveEnemyFrame(kind, i), i * CAVE_ENEMY_FRAME_W, 0);
  }
  const texture = scene.textures.addCanvas(key, sheet);
  if (texture) {
    texture.setFilter(nearest);
    for (let i = 0; i < CAVE_ENEMY_FRAME_COUNT; i++) {
      texture.add(i, 0, i * CAVE_ENEMY_FRAME_W, 0, CAVE_ENEMY_FRAME_W, CAVE_ENEMY_FRAME_H);
    }
  }
  return key;
}

/** Registers lightweight Boss Crown & Elite Star badges once. */
export function ensureCaveEnemyBadges(scene: Phaser.Scene): void {
  const nearest = getNearestFilterMode();
  if (!scene.textures.exists('cave:badge:boss_crown')) {
    const tex = scene.textures.addCanvas('cave:badge:boss_crown', paintBossCrownBadge());
    tex?.setFilter(nearest);
  }
  if (!scene.textures.exists('cave:badge:elite_star')) {
    const tex = scene.textures.addCanvas('cave:badge:elite_star', paintEliteBadge());
    tex?.setFilter(nearest);
  }
}

/** Registers all 9 monster 8-frame spritesheets + Boss/Elite badges cleanly in Phaser textures. */
export function ensureCaveEnemies(scene: Phaser.Scene): void {
  for (const kind of CAVE_ENEMY_KINDS) {
    ensureCaveEnemyKind(scene, kind);
  }
  ensureCaveEnemyBadges(scene);
}

/** Display scale for each monster species, elevated for Elite & Boss encounters. */
export function enemyScaleFor(enemy: Pick<CaveEnemy, 'kind' | 'isBoss' | 'isElite'>): number {
  let base: number;
  switch (enemy.kind) {
    case 'colossus':
      base = 1.6;
      break;
    case 'golem':
      base = 1.2;
      break;
    case 'serpent':
      base = 1.06;
      break;
    case 'wraith':
      base = 1.02;
      break;
    case 'mimic':
      base = 0.94;
      break;
    case 'hound':
      base = 0.96;
      break;
    case 'scorpion':
      base = 0.92;
      break;
    case 'bat':
      base = 0.82;
      break;
    default:
      base = 0.9;
      break;
  }
  if (enemy.isBoss) {
    return enemy.kind === 'colossus' ? 1.82 : base * 1.32;
  }
  if (enemy.isElite) {
    return base * 1.15;
  }
  return base;
}

/** Vertical offset above enemy feet for nameplate & HP bar placement. */
export function enemyHpOffsetY(enemy: Pick<CaveEnemy, 'kind' | 'isBoss' | 'isElite'>): number {
  const scale = enemyScaleFor(enemy);
  const baseH =
    enemy.kind === 'colossus'
      ? 92
      : enemy.kind === 'golem'
        ? 86
        : enemy.kind === 'serpent' || enemy.kind === 'wraith'
          ? 84
          : 74;
  return Math.round(baseH * scale);
}

/** Ground contact shadow size matching species silhouette. */
export function enemyShadowSize(enemy: Pick<CaveEnemy, 'kind' | 'isBoss' | 'isElite'>): {
  w: number;
  h: number;
} {
  const scale = enemyScaleFor(enemy);
  const baseW =
    enemy.kind === 'colossus'
      ? 54
      : enemy.kind === 'golem'
        ? 50
        : enemy.kind === 'hound'
          ? 48
          : enemy.kind === 'bat'
            ? 34
            : 44;
  return {
    w: Math.round(baseW * scale),
    h: Math.round(baseW * 0.28 * scale),
  };
}

/** Subtle biome-native tinting for elemental variants (e.g. Frost Golem T10, Magma Golem T15, Void Hound T18). */
export function enemyBiomeTint(
  enemy: Pick<CaveEnemy, 'kind' | 'isBoss'>,
  biomeId: CaveBiomeId,
): number | null {
  if (biomeId === 'crystal_frost') {
    if (enemy.kind === 'golem') return 0xbae6fd;
    if (enemy.kind === 'hound') return 0x7dd3fc;
    if (enemy.kind === 'serpent') return 0x99f6e4;
    if (enemy.kind === 'mimic') return 0xbae6fd;
  } else if (biomeId === 'ancient_forge') {
    if (enemy.kind === 'golem') return 0xfdba74;
    if (enemy.kind === 'hound') return 0xfb923c;
    if (enemy.kind === 'serpent') return 0xfca5a5;
    if (enemy.kind === 'wraith') return 0xfed7aa;
    if (enemy.kind === 'mimic') return 0xfdba74;
  } else if (biomeId === 'void_sanctum') {
    if (enemy.kind === 'golem') return 0xd8b4fe;
    if (enemy.kind === 'hound') return 0xc4b5fd;
    if (enemy.kind === 'wraith') return 0xe9d5ff;
    if (enemy.kind === 'mimic') return 0xd8b4fe;
  } else if (biomeId === 'glowing_fungus') {
    if (enemy.kind === 'wraith') return 0xbbf7d0;
    if (enemy.kind === 'scorpion') return 0xd9f99d;
    if (enemy.kind === 'golem') return 0x86efac;
  } else if (biomeId === 'amber_mine') {
    if (enemy.kind === 'golem') return 0xfde68a;
    if (enemy.kind === 'hound') return 0xfcd34d;
  }
  return null;
}

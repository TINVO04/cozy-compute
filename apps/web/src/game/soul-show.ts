/** Which soul shows what: how it arrives, leaps and strikes, what goes about with it, and what it does to a whole hall. */
import { facingAngle, SOUL_BLOWS, SOULS, type SoulAct, type SoulId } from '@cozy/game-data';
import type Phaser from 'phaser';
import { sweeps } from '../art/soul-dream';
import type { Cue } from '../lib/sound';
import { BaoAura, baoArrives, baoLeaves, bite, greatBun, rolls, slap, thud, vent } from './soul-fx-bao';
import { blinks, DreamAura, dreamArrives, dreamLeaves, pow } from './soul-fx-dream';
import { heavensGate, seraphArrives, SeraphAura, seraphLeap, seraphLeaves, type Spot } from './soul-fx';

type Where = () => Spot | undefined;
interface Show {
  arrives: (scene: Phaser.Scene, at: Where, own: boolean) => void;
  leaves: (scene: Phaser.Scene, at: Where) => void;
  leap: (scene: Phaser.Scene, from: Spot, to: Spot) => void;
  /** What is heard as it opens up, and when it leaps. */
  cues: { opens: Cue; leap: Cue };
}
export const SOUL_SHOW: Record<SoulId, Show> = {
  seraph: {
    arrives: seraphArrives,
    leaves: seraphLeaves,
    leap: seraphLeap,
    cues: { opens: 'cave_nova', leap: 'cyber_dash' },
  },
  bao: {
    arrives: baoArrives,
    leaves: baoLeaves,
    leap: rolls,
    cues: { opens: 'cave_wrath', leap: 'cave_swing' },
  },
  dream: {
    arrives: dreamArrives,
    leaves: dreamLeaves,
    leap: blinks,
    cues: { opens: 'val_ice_break', leap: 'vanish' },
  },
};
export const seraphSaves = (scene: Phaser.Scene, at: Where): void => seraphLeaves(scene, at, true);
export const baoBites = bite;

export interface Aura {
  /** `share` is how full the gauge is, 0 to 1. */
  update(time: number, at: Spot, moving: boolean, share: number): void;
  destroy(): void;
}
export const soulAura = (scene: Phaser.Scene, id: SoulId): Aura =>
  id === 'bao' ? new BaoAura(scene) : id === 'dream' ? new DreamAura(scene) : new SeraphAura(scene);

/** What the room says of a gauge that was let out. */
export function ventOf(scene: Phaser.Scene, id: SoulId, at: Spot, amount: number): void {
  // Even an empty steamer lets out a good puff.
  if (id === 'bao') vent(scene, at, 0.3 + 0.7 * Math.min(1, amount / SOULS.bao.gauge.most));
}
/** What begins with the one for the whole hall. The sky of the dream stays for longer, and is the scene's to keep. */
export function grandOf(scene: Phaser.Scene, id: SoulId, at: Spot, foes: () => readonly Spot[]): void {
  if (id === 'seraph') heavensGate(scene, at, foes);
  else if (id === 'bao') greatBun(scene, at);
}

/** The moment a blow lands, for those that are neither shots nor feathers. Says what is heard. */
export function soulLands(scene: Phaser.Scene, act: SoulAct, hit: number, at: Spot, dir: number): Cue | null {
  const way = facingAngle(dir);
  const ahead = (far: number, up = 38) => ({
    x: at.x + Math.cos(way) * far,
    y: at.y + Math.sin(way) * far * 0.7 - up,
  });
  switch (act) {
    case 'ser4':
      return 'cave_nova';
    case 'ser5':
      return 'cave_orb';
    case 'ser6':
      return 'cave_nova';
    case 'bao1':
    case 'bao2':
      slap(scene, at, way, act === 'bao1' ? 1 : -1);
      return 'cave_hit';
    case 'bao3':
      thud(scene, ahead(46, 0), 120);
      return 'cave_wrath';
    case 'bao4':
      return 'cave_nova';
    case 'bao5':
      thud(scene, at, 215 - hit * 24);
      return 'cave_wrath';
    case 'bao6':
      return 'cave_boss_roar';
    case 'dre1':
    case 'dre2':
    case 'dre3':
      pow(scene, ahead(48), false);
      return 'cave_hit';
    case 'dre4':
      pow(scene, ahead(52, 34 + ((hit % 3) - 1) * 14), hit === 5);
      return 'cave_hit';
    case 'dre5':
      if (hit === 9) pow(scene, ahead(26, 60), true);
      else {
        const foot = sweeps(SOUL_BLOWS.dre5.hits[hit]!, dir);
        pow(scene, { x: at.x + foot.x * 66, y: at.y - 44 + foot.near * 16 }, false);
      }
      return hit === 9 ? 'cave_wrath' : 'cave_hit';
    default:
      return null;
  }
}

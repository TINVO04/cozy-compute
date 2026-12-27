/**
 * How fast time goes in the game, to look closely at a movement: 1 is as always, 0 stands still. Pictures, tweens, timers and
 * everything drawn from the clock slow down together; the player's own steps do not, since the room counts those.
 */
import type Phaser from 'phaser';

/** Nothing likes to be told that no time at all has gone by. */
const STILL = 1e-4;
const speeds = new WeakMap<Phaser.Game, { rate: number; owed: number }>();

function watch(game: Phaser.Game) {
  const known = speeds.get(game);
  if (known) return known;
  const state = { rate: 1, owed: 0 };
  speeds.set(game, state);
  const { loop } = game;
  const real = loop.callback as (time: number, delta: number) => void;
  let clock = 0;
  let slowed = false;
  const tweens = (rate: number) => {
    for (const scene of game.scene.getScenes(true)) scene.tweens.timeScale = rate;
  };
  loop.callback = (time: number, delta: number) => {
    const stepping = state.owed > 0;
    const rate = stepping ? Math.max(0.25, state.rate) : state.rate;
    if (rate === 1) {
      if (slowed) tweens(1);
      [slowed, clock] = [false, 0];
      return real(time, delta);
    }
    slowed = true;
    const slow = Math.min(delta * Math.max(STILL, rate), stepping ? state.owed : Infinity);
    clock = (clock || time - delta) + slow;
    if (stepping) state.owed = Math.max(0, state.owed - slow);
    tweens(Math.max(STILL, rate));
    real(clock, slow);
  };
  return state;
}

export function setGameSpeed(game: Phaser.Game, rate: number): void {
  Object.assign(watch(game), { rate: Math.max(0, Math.min(1, rate)), owed: 0 });
}
/** Lets a little time go by while it stands still. */
export function stepGame(game: Phaser.Game, ms = 40): void {
  watch(game).owed = ms;
}

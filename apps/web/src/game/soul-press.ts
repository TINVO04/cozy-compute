import { SOUL_TIME, type CaveSnapshot, type SoulId } from '@cozy/game-data';
import { net } from './net';
import { strikeNow } from './scenes';

/** Whom the player has become, as far as the room says. */
export const soulNow = ({ combat }: CaveSnapshot): SoulId | null =>
  combat?.soul && combat.soul.until > combat.now ? combat.soul.id : null;

/** Still on the way into it: the room lets nobody strike before the wings are open. */
export const soulRises = ({ combat }: CaveSnapshot): boolean =>
  Boolean(combat?.soul && combat.soul.until - combat.now > SOUL_TIME.lasts);

/** The V key: into the soul, and once there what it does to the whole hall. */
export function pressSoul(state: CaveSnapshot): void {
  if (!soulNow(state)) net.send('cave:action', { action: 'soul' });
  else if (!state.combat!.soul!.grand && !soulRises(state)) strikeNow('grand');
}

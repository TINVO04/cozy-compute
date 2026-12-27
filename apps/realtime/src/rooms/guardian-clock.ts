import { worldBossTurn, type WorldBossTurn } from '@cozy/game-data';
import { getDeps } from './base.js';

const OVER = 'world:boss:over';

/** The fight that is on, or the next one, by the rule of this server. */
export const guardianTurn = (now: number): WorldBossTurn =>
  worldBossTurn(now, Number(process.env.WORLD_BOSS_EVERY_MIN) || 0);
/** The last evening on which it has fallen; empty when nobody knows of one. */
export const eveningsOver = async (): Promise<string> =>
  (await Promise.resolve(getDeps()?.redis?.get?.(OVER)).catch(() => null)) ?? '';
export const eveningIsOver = (day: string): void =>
  void Promise.resolve(getDeps().redis.set(OVER, day, 'EX', 86_400)).catch(() => undefined);

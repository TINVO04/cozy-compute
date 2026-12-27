import { describe, expect, it } from 'vitest';
import {
  canAct,
  guardPace,
  isSoulWeapon,
  normalizeSwordId,
  PLUMES,
  SOUL_ACTS,
  SOUL_BLOWS,
  SOUL_IDS,
  soulOfWeapon,
  SOULS,
  swordHit,
  swordStyle,
  WEAPON_WEIGHS,
} from './index.js';

describe('the souls', () => {
  it.each(SOUL_IDS)('%s has a school of its own, and every blow of it does something', (id) => {
    const { weapon, pace } = SOULS[id];
    expect(isSoulWeapon(weapon)).toBe(true);
    expect(normalizeSwordId(weapon)).toBe(weapon);
    expect(guardPace(weapon)).toBe(pace);
    const { chain, heavy, secret, grand } = swordStyle(weapon)!;
    for (const [act, kind] of [
      ...chain.map((a) => [a, 'light']),
      [heavy, 'heavy'],
      [secret!.act, 'secret'],
      [grand!.act, 'secret'],
    ]) {
      expect(canAct(weapon, act!)).toBe(true);
      const hit = swordHit(weapon, act!)!;
      expect(hit.kind).toBe(kind);
      // It strikes before the next one may follow, and is over after that.
      expect(Math.max(...hit.lands)).toBeLessThan(hit.pace);
    }
    // Only one of them is for the whole hall.
    expect(swordHit(weapon, grand!.act)).toMatchObject({ grand: true, most: 99 });
    expect(swordHit(weapon, secret!.act)!.grand).toBeUndefined();
    // A sword in the hand is of no use to them, nor are their blows to a sword.
    expect(swordHit(weapon, 'tre1')).toBeNull();
    expect(canAct('sword_flame', chain[0]!)).toBe(false);
  });
  it('take their time as they are drawn', () => {
    for (const act of SOUL_ACTS) {
      const { seconds, link, hits } = SOUL_BLOWS[act];
      expect(link).toBeLessThan(seconds);
      expect(hits.at(-1)).toBeLessThan(link);
    }
  });
  it('are stronger than any weapon, but not by worlds', () => {
    /** Two chains and a heavy blow, against one foe, with all that comes of it. */
    const perSecond = (sword: string) => {
      const { chain, heavy } = swordStyle(sword)!;
      const { echo, gauge, might } = soulOfWeapon(sword) ?? {};
      const hits = [...chain, ...chain, heavy].map((act) => swordHit(sword, act)!);
      let [all, saved] = [0, 0];
      for (const h of hits) {
        const more = h.spends && gauge ? 1 + (h.spends * Math.min(gauge.most, saved)) / gauge.most : 1;
        const again = echo && h.kind === 'light' ? 1 + echo.share : 1;
        all += h.power * h.lands.length * more * again;
        saved += (h.fills ?? 0) + (h.sticks ?? 0);
      }
      if (hits.some((h) => h.recalls)) all += Math.min(PLUMES.most, saved) * PLUMES.each;
      return (1000 * all * (might ?? 1)) / hits.reduce((sum, h) => sum + h.pace, 0);
    };
    const sword = perSecond('sword_flame') / WEAPON_WEIGHS.sword.might;
    for (const id of SOUL_IDS) {
      expect(perSecond(SOULS[id].weapon) / sword).toBeGreaterThan(1.4);
      expect(perSecond(SOULS[id].weapon) / sword).toBeLessThan(2.4);
    }
  });
});

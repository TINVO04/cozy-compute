import { getCaveWeapon, type CaveWeapon } from './cave.js';
import { weaponFamily } from './items.js';
import { BOW_DRAW, drawnShot, isDrawnShot, swordHit, WEAPON_WEIGHS } from './sword-hits.js';
import { guardPace, swordStyle } from './sword-styles.js';

export type WeaponTraitId = 'blow' | 'speed' | 'reach' | 'sweep' | 'shake' | 'legs';
export interface WeaponTrait {
  id: WeaponTraitId;
  name: string;
  /** One to five, beside all other weapons whatever they cost. */
  stars: 1 | 2 | 3 | 4 | 5;
  words: string;
}
const stars = (n: number, steps: readonly [number, number, number, number]): WeaponTrait['stars'] =>
  (1 + steps.filter((s) => n >= s).length) as WeaponTrait['stars'];

/**
 * What a weapon is good at and what it is not, taken from what its blows really do, so that it can never say anything
 * else than what happens.
 */
export function weaponTraits(id: CaveWeapon): WeaponTrait[] {
  const { swordItemId: sword, damage } = getCaveWeapon(id);
  const style = swordStyle(sword)!;
  const light = style.chain.map((act) => {
    const hit = swordHit(sword, act)!;
    if (!isDrawnShot(sword, act)) return hit;
    return { ...drawnShot(hit, 1), pace: BOW_DRAW.full + hit.pace - hit.lands[0]! };
  });
  const heavy = swordHit(sword, style.heavy)!;
  const mean = (of: (h: (typeof light)[number]) => number) =>
    light.reduce((sum, h) => sum + of(h), 0) / light.length;
  const one = mean((h) => h.power * h.lands.length * (h.returns ? 2 : 1));
  const [perSecond, reach] = [1000 / mean((h) => h.pace), mean((h) => h.reach)];
  const sweep = mean((h) => h.most) + heavy.most / 3;
  const { shake } = WEAPON_WEIGHS[weaponFamily(sword)];
  const legs = guardPace(sword);
  return [
    {
      id: 'blow',
      name: 'Sức mỗi đòn',
      stars: stars(one, [0.75, 1.1, 1.5, 2.2]),
      words: `${Math.round(one * damage)} máu`,
    },
    {
      id: 'speed',
      name: 'Nhịp đánh',
      stars: stars(perSecond, [1, 1.8, 2.9, 4.2]),
      words: `${perSecond.toFixed(1)} đòn mỗi giây`,
    },
    {
      id: 'reach',
      name: 'Tầm đánh',
      stars: stars(reach, [92, 110, 180, 300]),
      words: `${Math.round(reach)} bước`,
    },
    {
      id: 'sweep',
      name: 'Quét nhiều quái',
      stars: stars(sweep, [2, 3, 4, 5.5]),
      words: `đòn mạnh trúng ${heavy.most} con`,
    },
    {
      id: 'shake',
      name: 'Phá thế trùm',
      stars: stars(shake, [0.65, 0.85, 1.15, 1.5]),
      words: shake === 1 ? 'như kiếm' : `bằng ${Math.round(shake * 100)}% kiếm`,
    },
    {
      id: 'legs',
      name: 'Bước chân',
      stars: stars(legs, [0.9, 0.95, 1.01, 1.2]),
      words:
        legs === 1
          ? 'bình thường'
          : `${legs > 1 ? 'nhanh' : 'chậm'} hơn ${Math.round(Math.abs(legs - 1) * 100)}%`,
    },
  ];
}

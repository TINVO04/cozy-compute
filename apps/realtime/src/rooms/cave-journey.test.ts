import {
  BAG_ESSENCE_MAX,
  roomPlan,
  bagValue,
  GEM_SLOTS,
  regionHaul,
  TRIP_ROOMS,
  type CaveBag,
} from '@cozy/game-data';
import { describe, expect, it } from 'vitest';
import { Journey } from './cave-journey.js';

const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const begin = (region = 1, seed = 5, taken = new Map<string, number>()) =>
  Journey.begin('trip-1', region, 'fire', taken, dice(seed));
const walk = (j: Journey) => {
  while (true) {
    j.earn(1);
    const [door] = j.doors();
    if (!door) return;
    j.through(door);
  }
};
const worth = (bag: CaveBag) => bagValue(bag);

describe('an expedition', () => {
  it('fills the bag with exactly the haul of its region, and nothing more on the same day', () => {
    const taken = new Map<string, number>();
    const first = begin(2, 3, taken);
    walk(first);
    expect(first.state.room).toBe(TRIP_ROOMS - 1);
    expect(first.state.bag.resources).toEqual(regionHaul(2));
    const again = begin(2, 9, taken);
    walk(again);
    expect(worth(again.state.bag)).toBe(0);
    expect(again.repeated).toBe(true);
    expect(again.essenceHere(true)).toBeGreaterThan(again.essenceHere(false));
  });

  it('goes on later in a room it left half done, without paying the first half twice', () => {
    const taken = new Map<string, number>();
    const a = begin(1, 3, taken);
    a.earn(0.5);
    const b = begin(1, 4, taken);
    walk(b);
    walk(a);
    const sum = regionHaul(1);
    for (const id of Object.keys(sum) as (keyof typeof sum)[])
      expect(a.state.bag.resources[id] + b.state.bag.resources[id]).toBe(sum[id]);
  });

  it('never leads through the same rocks twice running', () => {
    const j = begin(3, 11);
    for (let last = -1; ;) {
      expect(j.state.layoutFloor).not.toBe(last);
      const own = roomPlan(3, j.state.door.kind);
      if (own) expect(j.state.layoutFloor).toBe(own);
      else expect([7, 8, 9]).toContain(j.state.layoutFloor);
      last = j.state.layoutFloor;
      const [door] = j.doors();
      if (!door) break;
      j.through(door);
    }
  });

  it('comes back from paper just as it was, and refuses nonsense', () => {
    const j = begin(4, 8);
    j.earn(1);
    const back = Journey.restore(JSON.stringify(j), new Map(), dice(1))!;
    expect(back.state).toEqual(j.state);
    expect(Journey.restore('{"id":"x"}', new Map(), dice(1))).toBeNull();
    expect(Journey.restore('nope', new Map(), dice(1))).toBeNull();
    expect(Journey.restore(null, new Map(), dice(1))).toBeNull();
  });

  it('never holds more essence than the account takes', () => {
    const j = begin();
    expect(j.addEssence(BAG_ESSENCE_MAX - 5)).toBe(BAG_ESSENCE_MAX - 5);
    expect(j.addEssence(50)).toBe(5);
    expect(j.state.bag.essence).toBe(BAG_ESSENCE_MAX);
  });

  it('sends the bag up or carries it on, the bonus growing only with the risk', () => {
    const j = begin(1, 2);
    walk(j);
    const up = j.descend(false)!;
    expect(up.resources).toEqual(regionHaul(1));
    expect(worth(j.state.bag)).toBe(0);
    expect(j.state).toMatchObject({ region: 2, room: 0, carry: 0, sent: 1 });
    walk(j);
    expect(j.descend(true)).toBeNull();
    expect(j.state.carry).toBe(0.25);
    walk(j);
    const essence = j.state.bag.essence;
    const { kept, lost } = j.finish('home');
    expect(kept.essence - essence).toBe(Math.floor((2028 * 0.25) / 40));
    expect(worth(lost)).toBe(0);
  });

  it('sets gems in, and asks which to give up when all five places are taken', () => {
    const j = begin(1, 6);
    for (let i = 0; j.state.gems.length < GEM_SLOTS && i < 30; i++) {
      j.offerGems('iron');
      const offer = j.offer!;
      expect(j.choose('else', offer.options[0]!.id, 'iron')).toBeNull();
      expect(j.choose(offer.id, 'gem:none', 'iron')).toBeNull();
      expect(j.choose(offer.id, offer.options[0]!.id, 'iron')).not.toBeNull();
      expect(j.offer).toBeNull();
    }
    const had = j.state.gems.map((g) => g.id);
    let fresh;
    do {
      j.offerGems('iron');
      fresh = j.offer!.options.find((o) => !had.includes(o.gem!.id));
    } while (!fresh);
    j.choose(j.offer!.id, fresh.id, 'iron');
    expect(j.offer!.kind).toBe('swap');
    j.choose(j.offer!.id, j.offer!.options[1]!.id, 'iron');
    expect(j.state.gems[1]!.id).toBe(fresh.gem!.id);
    expect(j.state.gems).toHaveLength(GEM_SLOTS);
  });

  it('lets nobody buy what they cannot pay for', () => {
    const j = begin(2, 6);
    j.state.door = { id: 'd', kind: 'trader' };
    j.offerHere('iron');
    const potion = j.offer!.options[0]!;
    expect(potion.barred).toBeTruthy();
    expect(j.choose(j.offer!.id, potion.id, 'iron')).toBeNull();
    j.state.bag.essence = 10;
    j.offerHere('iron');
    expect(j.choose(j.offer!.id, 'potion:4', 'iron')).toMatchObject({ potion: true });
    expect(j.state.bag.essence).toBe(6);
  });

  it('finds the same gem at the trader however often one asks, until it is bought', () => {
    const j = begin(2, 6);
    j.state.door = { id: 'd', kind: 'trader' };
    j.state.bag.essence = 50;
    const gem = () => j.offer!.options.find((o) => o.gem)!.id;
    j.offerHere('iron');
    const first = gem();
    for (let i = 0; i < 6; i++) {
      j.choose(j.offer!.id, 'leave', 'iron');
      j.offerHere('iron');
      expect(gem()).toBe(first);
    }
    j.choose(j.offer!.id, first, 'iron');
    j.offerHere('iron');
    expect(gem()).not.toBe(first);
  });

  it('takes the first gem for whoever has to go before they have chosen', () => {
    const j = begin(2, 6);
    const had = j.state.gems.length;
    j.offerGems('iron');
    const { gem } = j.offer!.options[0]!;
    j.takeFirst('iron');
    expect(j.offer).toBeNull();
    expect(j.state.gems.find((g) => g.id === gem!.id)).toEqual(gem);
    expect(j.state.gems.length).toBeGreaterThanOrEqual(had);
    // What costs something is never chosen for anybody.
    j.state.door = { id: 'd', kind: 'mystery' };
    j.offerHere('iron');
    const before = JSON.stringify(j.state);
    j.takeFirst('iron');
    expect(JSON.stringify(j.state)).toBe(before);
  });

  it('has something to choose in every quiet room, whatever comes up', () => {
    for (let seed = 1; seed < 60; seed++)
      for (const kind of ['rest', 'trader', 'mystery'] as const) {
        const j = begin(3, seed);
        j.state.hp = 80;
        j.state.bag.essence = 50;
        j.state.door = { id: 'd', kind };
        j.offerHere('frost');
        const { id, options } = j.offer!;
        expect(options.length).toBeGreaterThanOrEqual(2);
        for (const o of options) {
          const twin = Journey.restore(JSON.stringify(j), new Map(), dice(seed))!;
          twin.offer = j.offer;
          expect(twin.choose(id, o.id, 'frost')).not.toBeNull();
          expect(twin.state.bag.essence).toBeGreaterThanOrEqual(0);
        }
      }
  });
});

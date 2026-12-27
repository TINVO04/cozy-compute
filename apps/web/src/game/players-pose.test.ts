/* eslint-disable @typescript-eslint/no-explicit-any */
import { DEFAULT_APPEARANCE, starterPerson, type Appearance } from '@cozy/game-data';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./name-tag', () => import('./fake-name-tag'));
vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    Math: { Linear: (a: number, b: number, t: number) => a + (b - a) * t },
  },
}));

vi.mock('../art/person-sheet', () => import('./fake-person-sheets'));

import { useUi } from '../lib/store';
import { BLOWS, studio } from './fake-person-sheets';
import { Avatar, seatedPosture } from './players';

/** A game object that takes any call and remembers what matters. */
const thing = (extra: Record<string, unknown> = {}): any => {
  const own: any = { x: 0, y: 0, visible: true, rotation: 0, scaleX: 1, scaleY: 1, ...extra };
  const self: any = new Proxy(own, {
    get: (t, k) => {
      if (k in t || typeof k === 'symbol' || k === 'then') return t[k];
      return (t[k] = vi.fn(() => self));
    },
  });
  return self;
};

describe('what the body does', () => {
  let scene: any;
  let sprite: any;
  const make = (look: Partial<Appearance> = {}, isSelf = true) =>
    new Avatar(
      scene,
      'resident-1',
      'A',
      { ...DEFAULT_APPEARANCE, person: starterPerson('nu'), ...look },
      400,
      300,
      isSelf,
    );
  /** Clip, thing in hand and facing of the animation on screen. */
  const shown = () => {
    const [, prop, rest] = /#(.*?)#(.*)$/.exec(sprite.anims.currentAnim.key)!;
    const [clip, dir] = rest!.replace(/@\d+/, '').split(':');
    return { clip, prop, dir: Number(dir) };
  };

  beforeEach(() => {
    studio.asked.length = 0;
    studio.ready = true;
    useUi.setState({ reducedMotion: false, combat: false } as any);
    const anims: any = { currentAnim: null, currentFrame: null, timeScale: 1 };
    sprite = thing({ anims, frame: { name: '0' } });
    sprite.play = vi.fn((o: { key: string; startFrame: number }) => {
      anims.currentAnim = { key: o.key };
      anims.currentFrame = { index: o.startFrame + 1 };
      return sprite;
    });
    scene = {
      scene: { key: 'town', isActive: () => true },
      time: { now: 0, delayedCall: vi.fn(() => thing()) },
      textures: { exists: () => true, addCanvas: vi.fn(), get: () => thing() },
      add: new Proxy(
        {},
        {
          get: (_t, kind) => (x: number, y: number, key?: string) =>
            kind === 'sprite' && key === 'person:waiting' ? sprite : thing({ x, y }),
        },
      ),
      anims: { exists: () => true, create: vi.fn() },
      tweens: { add: () => thing(), addCounter: () => thing() },
      events: thing(),
    };
  });

  it('stands, walks when slowed down and runs at full speed, in all four facings', () => {
    const av = make();
    expect(shown()).toEqual({ clip: 'idle', prop: '', dir: 0 });
    av.moving = true;
    for (const dir of [0, 1, 2, 3]) {
      av.dir = dir;
      av.speed = 90;
      av.updateAnim();
      expect(shown()).toMatchObject({ clip: 'walk', dir });
      av.speed = 160;
      av.updateAnim();
      expect(shown()).toMatchObject({ clip: 'run', dir });
    }
  });

  it('turns mid-stride without starting the step over', () => {
    const av = make();
    av.moving = true;
    av.updateAnim();
    sprite.anims.currentFrame = { index: 5 };
    av.dir = 1;
    av.updateAnim();
    expect(sprite.play).toHaveBeenLastCalledWith(expect.objectContaining({ startFrame: 4 }));
  });

  it('only upgrades the local avatar, keeping the step when a closer sheet arrives', () => {
    scene.cameras = { main: { zoom: 1 } };
    const av = make();
    av.moving = true;
    av.speed = 160;
    av.updateAnim();
    sprite.anims.currentFrame = { index: 4 };
    scene.cameras.main.zoom = 10;
    av.updateAnim();
    expect(sprite.play).toHaveBeenLastCalledWith({ key: expect.stringContaining('#run@6:'), startFrame: 3 });
    make({}, false);
    expect(studio.asked.at(-1)).toContain('#idle@2');
  });

  it('keeps the local wand sharp on screen, but preloads small gaits and attacks', () => {
    scene.cameras = { main: { zoom: 10 } };
    const av = make({ sword: 'wand_aurora' });
    av.setCombat(true);
    expect(sprite.anims.currentAnim.key).toContain('#gdua@6:');
    expect(studio.asked.some((key) => key.includes('#gdua_run@2'))).toBe(true);
    expect(studio.asked.some((key) => key.includes('#gdua_run@6'))).toBe(false);
    av.moving = true;
    av.speed = 90;
    av.updateAnim();
    expect(sprite.anims.currentAnim.key).toContain('#gdua_walk@6:');
    av.speed = 165;
    av.updateAnim();
    expect(sprite.anims.currentAnim.key).toContain('#gdua_run@6:');
    const other = make({ sword: 'wand_aurora' }, false);
    other.setCombat(true);
    expect(sprite.anims.currentAnim.key).toContain('#gdua@2:');
  });

  it('sits on a chair, on the ground, squats on the spot and always sits aboard', () => {
    const av = make({ sword: 'sword_iron' });
    av.setSitting(true);
    expect(shown()).toMatchObject({ clip: 'ground', prop: '' });
    av.chair = true;
    av.updateAnim(true);
    expect(shown().clip).toBe('sit');
    av.chair = false;
    av.poopChannel = { since: performance.now(), elapsed: 0, duration: 1500 };
    av.updateAnim(true);
    expect(shown().clip).toBe('squat');
    // The name tag comes down with the head, and goes back up with it.
    const low = av.label.y;
    av.poopChannel = null;
    av.setSitting(false);
    expect(av.label.y).toBeLessThan(low);
    expect(shown()).toMatchObject({ clip: 'idle', prop: 'back:sword_iron' });
    scene.scene.key = 'ocean';
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'row', prop: 'paddle' });
    // An engine wants steering, not paddling.
    av.setAppearance({ ...av.appearance, boat: 'boat_cutter' });
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'steer', prop: '' });
  });

  it('rides a vehicle and drives a tractor seated, hands on the bars', () => {
    const av = make({ sword: 'sword_iron' });
    av.vehicle = 'bicycle_city';
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'ride', prop: '' });
    for (const bicycle of ['bicycle_sky', 'bicycle_martin_student', 'bicycle_noel']) {
      av.vehicle = bicycle;
      av.updateAnim(true);
      expect(shown()).toMatchObject({ clip: 'pedal', prop: '' });
    }
    av.vehicle = 'motorcycle_ducati';
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'ride', prop: '' });
    av.vehicle = '';
    av.isDrivingTractor = true;
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'sit', prop: '' });
  });

  it('strikes only from a raised stance', () => {
    const av = make({ sword: 'sword_iron' });
    expect(av.attack(0)).toBeNull();
    expect(av.weaponSkill(0)).toBeNull();
    expect(shown()).toMatchObject({ clip: 'idle', prop: 'back:sword_iron' });
    av.setCombat(true);
    expect(shown()).toMatchObject({ clip: 'giro', prop: 'hand:sword_iron' });
  });

  it('chains sword blows and falls back to fists with empty hands', () => {
    const armed = make({ sword: 'sword_iron' });
    armed.setCombat(true);
    expect([0, 450, 900].map((t) => armed.attack(t))).toEqual(['iro1', 'iro2', 'iro3']);
    expect(shown()).toMatchObject({ clip: 'iro3', prop: 'hand:sword_iron' });
    expect(armed.weaponSkill(1600)).toBe('iro4');
    const bare = make();
    bare.setCombat(true);
    expect([0, 300, 640].map((t) => bare.attack(t))).toEqual(['jab', 'cross', 'hook']);
    expect(bare.weaponSkill(1300)).toBe('smash');
  });

  it('goes back to the guard after a blow and shows the same blow again from the top', () => {
    const av = make();
    av.setCombat(true);
    av.strike('jab', 0);
    av.strike('jab', 100);
    const jabs = sprite.play.mock.calls.filter(([o]: any) => o.key.includes('#jab@'));
    expect(jabs).toHaveLength(2);
    expect(jabs[1][0].startFrame).toBe(0);
    av.update(16, 5_000);
    expect(shown().clip).toBe('fists');
  });

  it('keeps a press made in the middle of a blow for when that blow is over', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    expect(av.attack(0)).toBe('iro1');
    // The heavy blow starts from the guard, so it waits until the sword is halfway back.
    const { link, seconds } = BLOWS.iro1;
    const free = ((link + seconds) / 2) * 1000;
    expect(av.weaponSkill(free - 200)).toBeNull();
    expect(shown().clip).toBe('iro1');
    expect(av.dueBlow(free - 100, false)).toBeNull();
    expect(av.dueBlow(free + 1, false)).toBe('heavy');
    expect(av.weaponSkill(free + 1)).toBe('iro4');
    expect(av.dueBlow(2500, false)).toBeNull();
    expect(av.dueBlow(2500, true)).toBe('light');
  });

  /** Runs the game at sixty pictures a second and lists when which blow began. */
  const fight = (
    av: Avatar,
    presses: number[],
    until: number,
    held: (t: number) => boolean = () => false,
  ) => {
    const begun: [number, string][] = [];
    const strike = (t: number) => {
      const act = av.attack(t);
      if (act) begun.push([t, act]);
    };
    const waiting = [...presses];
    for (let t = 0; t <= until; t += 16) {
      while (waiting.length && waiting[0]! <= t) strike((waiting.shift(), t));
      if (av.dueBlow(t, held(t))) strike(t);
      av.update(16, t);
    }
    return begun;
  };

  it('strikes at most once more after the last of ten quick presses', () => {
    for (const sword of ['sword_iron', 'sword_ancient', 'sword_frost', 'axe_quake', null]) {
      const av = make({ sword });
      av.setCombat(true);
      const presses = Array.from({ length: 10 }, (_, i) => i * 60);
      const last = presses.at(-1)!;
      const begun = fight(av, presses, 6000);
      expect(begun.filter(([t]) => t > last).length, String(sword)).toBeLessThanOrEqual(1);
      // And that one comes at once, not when the whole chain has run its course.
      expect(begun.at(-1)![0] - last, String(sword)).toBeLessThan(300);
      expect(av.striking).toBe(false);
    }
  });

  it('forgets a press made early in a long blow', () => {
    const { link } = BLOWS.riu1;
    const acts = (presses: number[]) => {
      const av = make({ sword: 'axe_quake' });
      av.setCombat(true);
      return fight(av, presses, 4000).map(([, act]) => act);
    };
    expect(acts([0, 60, 120])).toEqual(['riu1']);
    expect(acts([0, link * 1000 - 150])).toEqual(['riu1', 'riu2']);
  });

  it('goes on while the key is held and stops with the blow it is let go in', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    const begun = fight(av, [0], 6000, (t) => t < 1200);
    expect(begun.length).toBeGreaterThan(3);
    expect(begun.at(-1)![0]).toBeLessThan(1200);
  });

  it('gives way to a step, a leap or a rest as soon as the blow has struck, and forgets the press', () => {
    const lands = BLOWS.iro1.hits[0]! * 1000;
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    av.attack(0);
    av.attack(lands - 40);
    av.walkOff(lands - 20);
    av.moving = true;
    av.update(16, lands - 10);
    expect(shown().clip).toBe('iro1');
    av.update(16, lands + 2);
    expect(shown().clip).toBe('giro_run');
    expect(av.dueBlow(5000, false)).toBeNull();
    for (const stop of ['rest', 'breakOff'] as const) {
      av.moving = false;
      av.attack(10_000);
      av.attack(10_000 + lands - 40);
      av.update(16, 10_000 + lands + 2);
      expect(shown().clip).toBe('iro1');
      av[stop]();
      expect(shown().clip).toBe('giro');
      expect(av.dueBlow(10_000 + lands + 100, false)).toBeNull();
      av.setCombat(false);
      av.setCombat(true);
    }
  });

  it('lets a press that came after the step have its blow', () => {
    const { link, hits } = BLOWS.iro1;
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    av.attack(100);
    av.attack(100 + link * 1000 - 100);
    av.walkOff(50);
    av.update(16, 100 + hits[0]! * 1000 + 4);
    expect(av.striking).toBe(true);
    expect(av.dueBlow(100 + link * 1000 + 1, false)).toBe('light');
  });

  it("shows somebody else's blows without ever queueing them", () => {
    const av = make({ sword: 'sword_iron' }, false);
    av.setCombat(true);
    for (let t = 0; t < 600; t += 60) av.strike('iro1', t);
    for (let t = 600; t < 600 + BLOWS.iro1.seconds * 1000; t += 16) av.update(16, t);
    expect(shown().clip).toBe('giro');
  });

  describe('a drawn bow', () => {
    const { at, seconds, hits, link } = BLOWS.cun1;
    const pulled = at[4]! * seconds * 1000;
    const lands = hits[0]! * 1000;
    const last = () => sprite.play.mock.calls.at(-1)[0].startFrame;
    /** The arrows let fly so far. */
    const shots = () => scene.tweens.addCounter.mock.calls.map(([o]: any) => o);
    const archer = (isSelf = true) => {
      scene.tweens.addCounter = vi.fn(() => thing());
      const av = make({ sword: 'bow_hunter' }, isSelf);
      av.setCombat(true);
      av.dir = 2;
      return av;
    };
    const run = (av: Avatar, from: number, to: number) => {
      for (let t = from; t <= to; t += 10) {
        scene.time.now = t;
        av.update(10, t);
      }
    };

    it('stays drawn while the string is held, and shoots when it is let go', () => {
      const av = archer();
      expect(av.attack(0)).toBe('cun1');
      expect(av.drawing).toBe(true);
      run(av, 0, 3000);
      expect([last(), sprite.anims.timeScale]).toEqual([4, 0]);
      expect(shots()).toHaveLength(0);
      expect(av.dueBlow(3000, true)).toBeNull();
      av.letGo(3000);
      run(av, 3010, 3100);
      expect(shots()).toHaveLength(1);
      expect([last(), sprite.anims.timeScale]).toEqual([5, 1]);
      run(av, 3110, 3100 + seconds * 1000);
      expect(shown().clip).toBe('gcun');
      expect(shots()).toHaveLength(1);
    });

    it('shoots at the pace of any blow when only tapped, and less far', () => {
      const av = archer();
      av.attack(0);
      run(av, 0, 60);
      av.letGo(60);
      run(av, 70, lands - 10);
      expect(shots()).toHaveLength(0);
      run(av, lands, lands + 20);
      const [tap] = shots();
      expect(av.dueBlow(link * 1000 - 10, true)).toBeNull();
      expect(av.dueBlow(link * 1000 + 1, true)).toBe('light');
      const strong = archer();
      strong.attack(10_000);
      run(strong, 10_000, 11_100);
      strong.letGo(11_100);
      run(strong, 11_110, 11_200);
      const [full] = shots();
      expect(full.to).toBeGreaterThan(tap.to * 1.8);
    });

    it('walks with the string held back, stands to pull it and to let it go', () => {
      const av = archer();
      av.attack(100);
      expect(av.planted(110)).toBe(true);
      run(av, 100, 100 + pulled + 50);
      av.walkOff(300);
      expect(av.drawing).toBe(true);
      expect(av.planted(100 + pulled + 50)).toBe(false);
      av.moving = true;
      run(av, 1000, 1500);
      expect(shown().clip).toBe('gcun_draw');
      expect(sprite.anims.timeScale).toBe(1);
      // Turning on the way keeps the string back, and so does stopping.
      av.dir = 1;
      run(av, 1510, 1600);
      expect(shown()).toMatchObject({ clip: 'gcun_draw', dir: 1 });
      av.moving = false;
      run(av, 1610, 1700);
      expect(shown().clip).toBe('cun1');
      expect([last(), sprite.anims.timeScale]).toEqual([4, 0]);
      av.moving = true;
      run(av, 1710, 2000);
      expect(shots()).toHaveLength(0);
      av.letGo(2000);
      expect(av.planted(2005)).toBe(true);
      run(av, 2010, 2100);
      expect(shots()).toHaveLength(1);
      expect(shown().clip).toBe('gcun_run');
    });

    it('lets the shot in a leap fly at once, held or not', () => {
      scene.tweens.addCounter = vi.fn(() => thing());
      const av = make({ sword: 'bow_light' });
      av.setCombat(true);
      av.strike('cun3', 0, true);
      expect(av.drawing).toBe(false);
      const [after, fly] = scene.time.delayedCall.mock.calls.at(-1)!;
      expect(after).toBe(BLOWS.cun3.hits[0]! * 1000);
      fly();
      expect(shots()).toHaveLength(1);
    });

    it('eases the string back at once when told to', () => {
      const av = archer();
      av.attack(100);
      run(av, 100, 100 + pulled + 50);
      av.rest();
      expect(av.drawing).toBe(false);
      run(av, 1000, 2000);
      expect(shots()).toHaveLength(0);
      expect(shown().clip).toBe('gcun');
      // Nothing was struck, so the next draw need not wait.
      expect(av.attack(2001)).not.toBeNull();
    });

    it("holds somebody else's bow until the room says it is let go, as strong as the room says", () => {
      const av = archer(false);
      av.strike('cun1', 0, false, true);
      run(av, 0, 900);
      expect(last()).toBe(4);
      av.letGo(900, 0);
      run(av, 910, 1000);
      const [weak] = shots();
      const other = archer(false);
      // Without a word about the string it is a tap.
      other.strike('cun1', 2000);
      run(other, 2000, 2000 + lands + 20);
      expect(shots()[0].to).toBeCloseTo(weak.to);
    });
  });

  it('goes from blow to blow without passing through the guard, and starts over after a pause', () => {
    const av = make({ sword: 'sword_ancient' });
    av.setCombat(true);
    let now = 0;
    const shownActs: (string | null)[] = [];
    // The key is held: every blow takes over the moment the one before it lets it.
    for (let i = 0; i < 4; i++) {
      expect(av.dueBlow(now, true)).toBe('light');
      shownActs.push(av.attack(now));
      av.update(16, now + 1);
      expect(shown().clip).toBe(shownActs.at(-1));
      now += BLOWS[shownActs.at(-1) as 'anc1'].link * 1000 + 1;
    }
    expect(shownActs).toEqual(['anc1', 'anc2', 'anc3', 'anc4']);
    // After the last one the sword comes home first.
    expect(av.dueBlow(now, true)).toBeNull();
    av.update(16, now + 3000);
    av.attack(now + 3000);
    expect(av.attack(now + 6000)).toBe('anc1');
  });

  it('lets a step cut the way back to the guard short, but never the blow itself', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    av.attack(0);
    av.moving = true;
    const { link, hits } = BLOWS.iro1;
    av.update(16, hits[0]! * 1000 - 20);
    expect(shown().clip).toBe('iro1');
    av.update(16, link * 1000 + 10);
    expect(shown().clip).toBe('giro_run');
    // Stepping off does not make the next blow come any sooner.
    expect(av.attack(link * 1000 - 5)).toBeNull();
    // A press right after still goes on with the chain.
    expect(av.attack(link * 1000 + 80)).toBe('iro2');
  });

  it('counts a blow from when it is first seen, not from when it was asked for', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    studio.ready = false;
    expect(av.attack(0)).toBe('iro1');
    av.update(16, 500);
    expect(av.striking).toBe(true);
    studio.ready = true;
    av.update(16, 600);
    av.update(16, 616);
    expect(shown().clip).toBe('iro1');
    av.update(16, 616 + BLOWS.iro1.link * 1000 - 40);
    expect(av.striking).toBe(true);
    av.update(16, 1_450);
    expect(shown().clip).toBe('giro');
  });

  it('keeps the guard up while walking, sword still in hand', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    av.moving = true;
    av.updateAnim(true);
    expect(shown()).toMatchObject({ clip: 'giro_run', prop: 'hand:sword_iron' });
    av.setAppearance({ ...av.appearance, sword: null });
    expect(shown()).toMatchObject({ clip: 'fists_run', prop: '' });
  });

  it('draws the blows as soon as the stance is raised, so the first one lands without a wait', () => {
    const av = make({ sword: 'sword_iron' }, false);
    studio.asked.length = 0;
    av.setCombat(true);
    for (const act of ['iro1', 'iro2', 'iro3', 'iro4'])
      expect(studio.asked.some((k) => k.includes(`#hand:sword_iron#${act}@2`))).toBe(true);
  });

  it("has the player's own blows drawn before the guard is ever raised, but nobody else's", () => {
    const own = make({ sword: 'sword_iron' });
    const other = make({ sword: 'sword_flame' }, false);
    studio.asked.length = 0;
    own.update(16, 5000);
    other.update(16, 5000);
    for (const clip of ['giro', 'iro1', 'iro2', 'iro3', 'iro4', 'giro_run'])
      expect(studio.asked.some((k) => k.includes(`#hand:sword_iron#${clip}@2`))).toBe(true);
    expect(studio.asked.some((k) => k.includes('#fla1@'))).toBe(false);
    // Another sword is another school, at once.
    own.setAppearance({ ...own.appearance, sword: 'sword_frost' });
    own.update(16, 5100);
    expect(studio.asked.some((k) => k.includes('#hand:sword_frost#fro1@2'))).toBe(true);
  });

  it('keeps every sword to its own school, and the secret technique to the rarest', () => {
    for (const [sword, guard, blows, heavy, secret] of [
      ['sword_training', 'gtre', 2, 'tre3', null],
      ['sword_crystal', 'gcry', 4, 'cry5', null],
      ['sword_ancient', 'ganc', 4, 'anc5', null],
      ['sword_flame', 'gfla', 5, 'fla6', 'fla7'],
      ['sword_frost', 'gfro', 6, 'fro7', 'fro8'],
      ['spear_iron', 'gthu', 3, 'thu5', null],
      ['axe_quake', 'griu', 3, 'riu4', 'riu5'],
      ['twin_moon', 'gdao', 4, 'dao5', 'dao6'],
      ['shield_turtle', 'gkhi', 3, 'khi4', 'khi5'],
      ['staff_star', 'gtru', 3, 'tru4', 'tru5'],
      ['bow_hunter', 'gcun', 2, 'cun4', null],
      ['dagger_night', 'ggam', 3, 'gam4', 'gam5'],
      ['whip_serpent', 'groi', 2, 'roi3', null],
    ] as const) {
      const av = make({ sword });
      av.setCombat(true);
      expect(shown()).toMatchObject({ clip: guard, prop: `hand:${sword}` });
      let now = 0;
      const chain = Array.from({ length: blows + 1 }, () => {
        const act = av.attack(now);
        av.letGo(now);
        now += BLOWS[act as 'tre1'].seconds * 1000;
        return act;
      });
      expect(new Set(chain).size, sword).toBe(blows);
      expect(chain.at(-1)).toBe(chain[0]);
      expect(av.weaponSkill(20_000)).toBe(heavy);
      expect(av.secretBlow(40_000)).toBe(secret);
    }
  });

  it('ignores the stance while riding, sitting in a boat included', () => {
    const av = make({ sword: 'sword_iron' });
    av.boatSprite = thing();
    av.setCombat(true);
    expect(av.combat).toBe(false);
    av.combat = true;
    expect(av.attack(0)).toBeNull();
  });

  it('swaps the sword in hand the moment another one is worn', () => {
    const av = make({ sword: 'sword_iron' });
    av.setCombat(true);
    av.setAppearance({ ...av.appearance, sword: 'sword_flame' });
    expect(shown()).toMatchObject({ clip: 'gfla', prop: 'hand:sword_flame' });
    av.setAppearance({ ...av.appearance, sword: null });
    expect(shown()).toMatchObject({ clip: 'fists', prop: '' });
  });

  it('walks a cast through hold, bite, reel and back without restarting a phase', () => {
    const av = make({ isFishing: true, rod: 'rod_twig' });
    expect(shown()).toMatchObject({ clip: 'fish_ready', prop: 'rod:rod_twig' });
    av.setFishingPhase('cast');
    expect(shown().clip).toBe('fish_cast');
    const plays = sprite.play.mock.calls.length;
    av.setFishingPhase('cast');
    av.updateAnim(true);
    expect(sprite.play).toHaveBeenCalledTimes(plays);
    scene.time.now = 2_000;
    av.update(16, 2_000);
    expect(shown().clip).toBe('fish_hold');
    av.setFishingPhase('bite');
    expect(shown().clip).toBe('fish_bite');
    // Setting the hook plays out even when the winding starts at once.
    av.setFishingPhase('strike');
    av.setFishingPhase('reel');
    expect(shown().clip).toBe('fish_strike');
    scene.time.now = 6_000;
    av.update(16, 6_000);
    expect(shown().clip).toBe('fish_reel');
    av.setFishingPhase('fight');
    expect(shown().clip).toBe('fish_fight');
    av.setFishingPhase('land');
    expect(shown().clip).toBe('fish_land');
    expect(av.finishesCast).toBe(true);
    av.setAppearance({ ...av.appearance, isFishing: false });
    expect(shown()).toMatchObject({ clip: 'idle', prop: 'slung:rod_twig' });
  });

  it('draws the rod back with the power bar and throws from there', () => {
    const av = make({ isFishing: true, rod: 'rod_twig' });
    const last = () => sprite.play.mock.calls.at(-1)[0].startFrame;
    av.setFishingPower(0.6);
    expect(shown().clip).toBe('fish_cast');
    expect([last(), sprite.anims.timeScale]).toEqual([3, 0]);
    av.setFishingPower(1);
    expect(last()).toBe(5);
    av.setFishingPhase('cast');
    expect([last(), sprite.anims.timeScale]).toEqual([5, 1]);
    av.setFishingPhase('ready');
    av.setFishingPhase('cast');
    expect(last()).toBe(0);
  });

  it('lifts a caught fish overhead', () => {
    const av = make({ heldFish: { speciesId: 'fish_carp', sizeCm: 40 } });
    av.updateAnim(true);
    expect(shown().clip).toBe('lift');
    av.moving = true;
    av.updateAnim(true);
    expect(shown().clip).toBe('lift_run');
    av.moving = false;
    // Also from a boat, until the oars are needed again.
    scene.scene.key = 'ocean';
    av.updateAnim(true);
    expect(shown().clip).toBe('lift');
    av.moving = true;
    av.updateAnim(true);
    expect(shown().clip).toBe('row');
  });

  it('carries sword and rod together, and draws only the sword', () => {
    const av = make({ sword: 'sword_iron', rod: 'rod_twig' });
    expect(shown().prop).toBe('back:sword_iron+slung:rod_twig');
    av.setCombat(true);
    expect(shown().prop).toBe('hand:sword_iron+slung:rod_twig');
  });

  it('keeps the last pose, facing the right way, while the next one is being drawn', () => {
    const av = make();
    studio.ready = false;
    av.moving = true;
    av.dir = 2;
    av.updateAnim();
    expect(shown()).toEqual({ clip: 'idle', prop: '', dir: 2 });
    studio.ready = true;
    av.updateAnim();
    expect(shown()).toMatchObject({ clip: 'run', dir: 2 });
  });

  it('wears what another player saved, and a steady stand-in when they saved nothing', () => {
    const av = make({}, false);
    const before = sprite.anims.currentAnim.key;
    av.setAppearance({
      ...av.appearance,
      person: { ...starterPerson('nam'), wear: ['ao-hoodie', 'quan-nam'] },
    });
    expect(sprite.anims.currentAnim.key).not.toBe(before);
    av.setAppearance({ ...av.appearance, person: null });
    const stand = sprite.anims.currentAnim.key;
    make({ person: null }, false);
    expect(sprite.anims.currentAnim.key).toBe(stand);
  });

  it('opens a player’s card when they are clicked, never through a panel lying over them', () => {
    const inspect = vi.fn();
    useUi.setState({ inspect } as any);
    make({}, false);
    const click = sprite.on.mock.calls.find(([name]: string[]) => name === 'pointerdown')[1];
    const canvas = {};
    sprite.scene = { game: { canvas } };
    click({ event: { target: {} } });
    expect(inspect).not.toHaveBeenCalled();
    click({ event: { target: canvas } });
    expect(inspect).toHaveBeenCalledWith('resident-1');
  });

  it('holds still for people who asked for less motion', () => {
    useUi.setState({ reducedMotion: true });
    const av = make();
    expect(sprite.anims.timeScale).toBe(0);
    av.moving = true;
    av.updateAnim();
    expect(sprite.anims.timeScale).toBeGreaterThan(0);
  });
});

describe('seated posture', () => {
  it('sits on Ctrl, always sits aboard, and leaves the saddle to the vehicle', () => {
    const at = (o: Partial<Parameters<typeof seatedPosture>[0]>) =>
      seatedPosture({ sitting: false, driving: false, onboard: false, ...o });
    expect(at({})).toBe(false);
    expect(at({ sitting: true })).toBe(true);
    expect(at({ onboard: true })).toBe(true);
    expect(at({ driving: true, sitting: true, onboard: true })).toBe(false);
  });
});

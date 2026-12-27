/**
 * Being a soul in town, for as long as one likes and at any speed, to look at it closely. Only on this screen and only in a
 * copy for trying things out: the room hears nothing of it, and to everybody else the player stays who they are.
 */
import {
  clearWay,
  DREAM,
  PLUMES,
  SOUL_ARRIVES,
  SOUL_IDS,
  SOULS,
  swordHit,
  swordStyle,
  type Appearance,
  type PersonAct,
  type SoulId,
  type SwordHit,
} from '@cozy/game-data';
import type Phaser from 'phaser';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { setGameSpeed, stepGame } from './game-speed';
import type { PlayerLayer } from './players';
import { greatLance, PlumeMarks, plumesHome } from './soul-fx';
import { blinks, DreamSky, wakes } from './soul-fx-dream';
import { baoBites, grandOf, seraphSaves, SOUL_SHOW, ventOf } from './soul-show';
import { DUMMY_AT, worthOf, type TrainingDummy, type Trial } from './training-dummy';
import { useSoulTrial } from './trial-state';

export type TrialMove = 'light1' | 'light2' | 'light3' | 'heavy' | 'secret' | 'grand';
/** The one in town, while there is one. */
export let soulTrial: SoulTrial | null = null;

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
};

export class SoulTrial implements Trial {
  /** What the player really wears. */
  private real: Appearance | null = null;
  private layer: PlayerLayer | null = null;
  private readonly marks: PlumeMarks;
  private sky: DreamSky | null = null;
  private dream: { until: number; hurt: number } | null = null;
  private wantedAt = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dummy: TrainingDummy,
  ) {
    this.marks = new PlumeMarks(scene);
    window.addEventListener('keydown', this.onKey, true);
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    soulTrial = this;
  }

  attach(layer: PlayerLayer | null): void {
    if (layer === this.layer) return;
    this.layer = layer;
    this.real = null;
    useSoulTrial.setState({ soul: null, waits: null, charge: 0, plumes: 0, walks: null });
    if (!layer) return;
    layer.dressed = (a) => {
      this.real = a;
      return this.looks(a);
    };
  }

  private get self() {
    return this.layer?.self ?? null;
  }
  private get soul() {
    const { soul } = useSoulTrial.getState();
    return soul ? SOULS[soul] : null;
  }
  get echo() {
    return this.soul?.echo ?? null;
  }
  private readonly where = () => this.self?.container;
  private looks(a: Appearance): Appearance {
    const { soul } = this;
    if (!soul) return a;
    return {
      ...a,
      soul: soul.id,
      sword: soul.weapon,
      rod: null,
      hat: null,
      face: null,
      back: null,
      extras: [],
    };
  }

  /** Has all three drawn ahead of time, so that a click is enough. */
  prepare(): void {
    for (const id of SOUL_IDS) this.self?.readySoul(id, 3);
  }

  /** Becomes one of them, there and then. */
  start(id: SoulId): void {
    const { self } = this;
    if (!self || self.isFishing || self.isPooping) return;
    if (self.isRiding())
      return useUi.getState().toast({ kind: 'info', title: 'Hãy xuống xe rồi mới hóa thân' });
    this.wantedAt = this.scene.time.now;
    useSoulTrial.setState({ waits: id });
  }

  private become(id: SoulId): void {
    const { layer, self } = this;
    if (!layer || !self) return;
    this.real ??= self.appearance;
    this.wake(false);
    useSoulTrial.setState({
      soul: id,
      waits: null,
      charge: SOULS[id].leap.sticks ? 0 : SOULS[id].gauge.most / 3,
      plumes: 0,
    });
    useUi.getState().setCombat(true);
    layer.pace = this.real.sword ?? null;
    layer.fight = {
      ready: () => true,
      aim: (towards, blow) => layer.turnsTo?.(blow) ?? towards,
      tell: () => undefined,
      loose: () => undefined,
      pour: () => true,
    };
    self.setAppearance(this.looks(this.real));
    this.arrives();
  }

  /** The show of its coming, as often as one likes. */
  arrives(): void {
    const { soul, scene, self } = this;
    if (!soul || !self) return;
    SOUL_SHOW[soul.id].arrives(scene, this.where, true);
    play('cyber_gold');
    scene.time.delayedCall(780, () => play(SOUL_SHOW[soul.id].cues.opens));
    scene.time.delayedCall(SOUL_ARRIVES.lands[0]!, () => {
      if (this.soul !== soul || this.gap() > SOUL_ARRIVES.reach) return;
      this.dummy.takes(worthOf(soul.weapon, SOUL_ARRIVES).damage, { force: 2.5 });
      if (soul.leap.sticks) this.sticks(SOUL_ARRIVES.sticks!);
    });
  }

  stop(show = true): void {
    const { soul, layer, self } = this;
    useSoulTrial.setState({ soul: null, waits: null, charge: 0, plumes: 0, walks: null });
    if (!soul || !layer) return;
    useUi.getState().setCombat(false);
    layer.fight = null;
    layer.pace = undefined;
    layer.treadmill = null;
    this.wake(false);
    if (self) {
      self.soulShare = 0;
      if (this.real) self.setAppearance(this.real);
    }
    if (!show) return;
    SOUL_SHOW[soul.id].leaves(this.scene, this.where);
    play('vanish');
  }

  strike(move: TrialMove): void {
    const { soul, self } = this;
    const style = soul && swordStyle(soul.weapon);
    if (!style || !self) return;
    const act: PersonAct = move.startsWith('light')
      ? style.chain[Number(move.at(-1)) - 1]!
      : move === 'heavy'
        ? style.heavy
        : style[move as 'secret' | 'grand']!.act;
    useUi.getState().setCombat(true);
    self.setCombat(true);
    const towards = this.layer?.turnsTo?.('grand');
    if (towards !== undefined) self.dir = towards;
    self.strike(act, this.scene.time.now, true);
  }

  /** There, and a moment later back again, for the room knows nothing of it. */
  leap(): void {
    const { soul, self, layer, scene } = this;
    if (!soul || !self || !layer || layer.isSelfScripted()) return;
    const from = { x: self.container.x, y: self.container.y };
    const angle = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][self.dir] ?? 0;
    const far = soul.leap.over
      ? soul.leap.far
      : clearWay(from, angle, soul.leap.far, layer.getWorldConfig().blockers);
    const to = { x: from.x + Math.cos(angle) * far, y: from.y + Math.sin(angle) * far };
    self.breakOff();
    layer.scriptedMove(layer.selfSessionId, from, to, soul.leap.ms);
    const show = SOUL_SHOW[soul.id];
    show.leap(scene, from, to);
    play(show.cues.leap);
    if (soul.leap.act) self.strike(soul.leap.act, scene.time.now);
    // How near it came to the dummy on its way.
    const along = Math.max(
      0,
      Math.min(far, (DUMMY_AT.x - from.x) * Math.cos(angle) + (DUMMY_AT.y - from.y) * Math.sin(angle)),
    );
    const off = Math.hypot(
      from.x + Math.cos(angle) * along - DUMMY_AT.x,
      from.y + Math.sin(angle) * along - DUMMY_AT.y,
    );
    if (off < 62) {
      if (soul.leap.sticks) this.sticks(soul.leap.sticks);
      if (soul.leap.hurts)
        this.dummy.takes(worthOf(soul.weapon, SOUL_ARRIVES).damage * (soul.leap.hurts / SOUL_ARRIVES.power), {
          from,
        });
    }
    scene.time.delayedCall(soul.leap.ms + 1100, () => {
      if (this.layer === layer && layer.self && !layer.isSelfScripted())
        layer.scriptedMove(
          layer.selfSessionId,
          { x: layer.self.container.x, y: layer.self.container.y },
          from,
          180,
        );
    });
  }

  /** What it does by itself, shown on demand. */
  passive(): void {
    const { soul, self, scene } = this;
    if (!soul || !self) return;
    if (soul.saves) {
      seraphSaves(scene, this.where);
      play('cave_counter');
    } else if (soul.eats) {
      baoBites(scene, this.where);
      play('cave_counter');
    } else {
      const at = { x: self.container.x, y: self.container.y };
      blinks(scene, at, { x: at.x + 1, y: at.y });
      play('cyber_dash');
      this.dummy.daze(soul.slips!.sleep);
    }
  }

  /** The gauge full at once, or six feathers in the dummy. */
  fill(): void {
    const { soul } = this;
    if (!soul) return;
    if (soul.leap.sticks) this.sticks(PLUMES.most);
    else useSoulTrial.setState({ charge: soul.gauge.most });
  }

  walk(dir: number | null): void {
    if (this.layer) this.layer.treadmill = dir;
    useSoulTrial.setState({ walks: dir });
  }
  face(dir: number): void {
    if (useSoulTrial.getState().walks !== null) this.walk(dir);
    this.self?.setFacing(dir);
  }
  speed(rate: number): void {
    setGameSpeed(this.scene.game, rate);
    useSoulTrial.setState({ speed: rate });
  }
  step(): void {
    this.speed(0);
    stepGame(this.scene.game);
  }

  // ---- what the dummy tells

  private gap(): number {
    const at = this.self?.container;
    return at ? Math.hypot(at.x - DUMMY_AT.x, at.y - DUMMY_AT.y) : Infinity;
  }
  private sticks(n: number): void {
    useSoulTrial.setState((s) => ({ plumes: Math.min(PLUMES.most, s.plumes + n) }));
  }
  lands(hit: SwordHit, last: boolean, struck: boolean): number {
    const { soul, scene } = this;
    if (!soul) return 1;
    const { charge, plumes } = useSoulTrial.getState();
    const at = this.self!.container;
    if (hit.recalls && last && plumes && this.gap() <= PLUMES.reach) {
      useSoulTrial.setState({ plumes: 0 });
      plumesHome(scene, [{ ...DUMMY_AT, n: plumes }], this.where);
      play('cyber_slash');
      const all = plumes >= PLUMES.most;
      const n =
        worthOf(soul.weapon, { ...hit, kind: 'light', power: PLUMES.each * plumes }).damage / soul.might;
      this.dummy.takes(all ? n * 1.65 : n, { critical: all, color: '#bfe8f6' });
    }
    if (hit.ends && last && struck && soul.id === 'seraph') {
      greatLance(scene, DUMMY_AT, { x: at.x, y: at.y });
      play('cave_wrath');
    }
    if (hit.dreams && last) this.dream = { until: scene.time.now + DREAM.ms, hurt: 0 };
    if (!hit.spends) return 1;
    if (last) {
      ventOf(scene, soul.id, { x: at.x, y: at.y }, charge);
      useSoulTrial.setState({ charge: 0 });
    }
    return 1 + (hit.spends * charge) / soul.gauge.most;
  }
  hurt(hit: SwordHit, damage: number): void {
    const { soul } = this;
    if (!soul) return;
    if (this.dream) this.dream.hurt += damage;
    if (hit.sticks) this.sticks(hit.sticks);
    if (hit.fills)
      useSoulTrial.setState((s) => ({ charge: Math.min(soul.gauge.most, s.charge + hit.fills!) }));
  }
  /** The one for everybody begins with the blow itself. */
  begins(act: PersonAct): void {
    const { soul, scene, self } = this;
    if (!soul || !self || !swordHit(soul.weapon, act)?.grand) return;
    const foes = () => [DUMMY_AT];
    play('cyber_gold');
    if (soul.id !== 'dream')
      return grandOf(scene, soul.id, { x: self.container.x, y: self.container.y }, foes);
    this.sky?.destroy();
    this.sky = new DreamSky(scene, scene.time.now, foes);
  }
  private wake(show = true): void {
    const { dream } = this;
    this.dream = null;
    if (!show || !dream) {
      this.sky?.destroy();
      this.sky = null;
      return;
    }
    this.sky?.destroy();
    this.sky = null;
    wakes(this.scene, [DUMMY_AT]);
    play('val_ice_break');
    const { least } = SOULS.dream;
    this.dummy.takes(least * DREAM.power + dream.hurt * DREAM.share, { force: 3, color: '#f9a8d4' });
  }

  update(time: number): void {
    const { waits, soul, charge, plumes } = useSoulTrial.getState();
    const { self } = this;
    if (waits && self) {
      // The rest is drawn while it arrives.
      if (self.readySoul(waits, 0)[0]!.ready || time - this.wantedAt > 12_000) this.become(waits);
    }
    if (soul && self) {
      self.soulShare = charge / SOULS[soul].gauge.most;
      // Whoever gets on a vehicle or takes out a rod is themselves again.
      if (self.isRiding() || self.isFishing) this.stop(false);
    }
    this.marks.update(soul && plumes ? { dummy: plumes } : {}, () => DUMMY_AT, time);
    if (this.dream && time >= this.dream.until) this.wake();
    if (this.sky && !this.sky.update(time, this.scene.cameras.main.worldView)) {
      this.sky.destroy();
      this.sky = null;
    }
  }

  /** The same keys as down in the cave. */
  private readonly onKey = (event: KeyboardEvent) => {
    const { soul } = this;
    if (!soul || event.repeat || event.ctrlKey || event.metaKey || typing()) return;
    if (useUi.getState().openModalCount > 0 || useUi.getState().panel) return;
    if (event.code === 'KeyF') this.layer?.selfBlow('light');
    else if (event.code === 'KeyV') this.strike('grand');
    else if (event.key === 'Shift') this.leap();
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  destroy(): void {
    this.stop(false);
    this.speed(1);
    window.removeEventListener('keydown', this.onKey, true);
    if (this.layer) this.layer.dressed = null;
    this.marks.destroy();
    this.sky?.destroy();
    if (soulTrial === this) soulTrial = null;
  }
}

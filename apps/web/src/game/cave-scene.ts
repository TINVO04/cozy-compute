import { viewOf } from './view';
import type Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import {
  CAVE_DODGE,
  RUSH_MS,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_INTERACT_RADIUS,
  CAVE_MAX_FLOOR,
  CAVE_MYSTIC,
  CAVE_SHOP,
  CAVE_CAMPFIRE,
  CAVE_MINER,
  DEFAULT_APPEARANCE,
  MINER_TALES,
  PLAIN_FACE,
  CAVE_WIDTH,
  caveFloorLayout,
  unpackCaveSnapshot,
  caveNear,
  type CaveActionMessage,
  type CaveEffect,
  type CaveSnapshot,
  type CaveSnapshotSent,
  type CaveSummary,
  FLAME_MS,
  GOALS,
  LORE_TITLE,
  specialRoom,
  WEEK_TITLE,
  ROOM_KINDS,
  aimAt,
  aimShot,
  getCaveWeapon,
  swordHit,
  weaponFamily,
  drawnShot,
  isDrawnShot,
  swordStyle,
  normalizeSwordId,
  SWORD_ACTS,
  type FightAct,
  isSoulAct,
  SOULS,
  type MartialEffect,
} from '@cozy/game-data';
import { CaveSpace } from './cave-space';
import { Avatar, type Blow, type PlayerLayer } from './players';
import { net } from './net';
import { greatLance, PlumeMarks, plumesHome } from './soul-fx';
import { DreamSky, wakes } from './soul-fx-dream';
import { pressSoul, soulNow, soulRises } from './soul-press';
import { baoBites, grandOf, seraphSaves, SOUL_SHOW, ventOf } from './soul-show';
import { setTune } from '../lib/music';
import { play } from '../lib/sound';
import { openCamp, useCave, type CaveInteractable, type CaveShopTab, skillsAtHand } from './cave-state';
import { newIdempotencyKey } from '../lib/api';
import { useUi } from '../lib/store';
import { getSuppressedMoveKeys, skillSlotOf } from '../lib/skill-keybinds';
import { ensureCaveEnemyTextures } from '../art/cave-enemies';
import { CaveMates } from './cave-mates';
import { RaidMarks } from './raid-marks';
import { CavePresentation } from './cave-presentation';
import { MartialEffects, facingOf } from './martial-effects';
import { COMBAT_PIXEL_FX, preloadPixelFx } from './vfx';

/** From how far a blow still turns to somebody. */
/** How far somebody without a weapon looks for a foe. */
const AIM_REACH = 150;
const isFightAct = (act: string): act is FightAct =>
  isSoulAct(act) || (SWORD_ACTS as readonly string[]).includes(act);
const inHand = (state: CaveSnapshot): string => {
  const soul = soulNow(state);
  return soul ? SOULS[soul].weapon : getCaveWeapon(state.account.weapon).swordItemId;
};

/** The clock of the room, as far as the last word from it tells. */
let ahead = 0;
const caveNow = () => Date.now() + ahead;

const roomOf = ({ floor, trip }: CaveSnapshot): string =>
  trip ? `${floor}:${trip.region}:${trip.room}` : String(floor);

export class CaveScene extends CaveSpace {
  private presentation!: CavePresentation;
  private mates!: CaveMates;
  private raidMarks!: RaidMarks;
  private plumes!: PlumeMarks;
  /** The dream the whole hall is in. */
  private sky: DreamSky | null = null;
  /** Where everybody stands who can be struck. */
  private readonly foesSeen = () =>
    (useCave.getState().snapshot?.enemies ?? []).flatMap((e) =>
      e.hp > 0 && !e.hidden ? (this.presentation?.placeOf(e.id) ?? []) : [],
    );
  /** Whoever was dug out today, by the fire. */
  private miner: { avatar: Avatar; saysAt: number; tale: number } | null = null;
  private martialFx!: MartialEffects;
  private torch: Phaser.GameObjects.Graphics | null = null;
  /** Whose rocks are drawn, and which room of the expedition it is. */
  private cardsAt = 0;
  private soulAskedAt = 0;
  private lastFloor = -1;
  private lastRoom = '';
  /** Space or F is being held. */
  private strikeHeld = false;

  constructor() {
    super('cave');
  }

  protected blockers() {
    const floor = this.lastFloor >= 0 ? this.lastFloor : 0;
    return caveFloorLayout(floor).blockers;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'cave' || room.name === 'guardian';
  }

  protected buildWorld() {
    this.lastFloor = -1;
    this.soulAskedAt = 0;
    this.lastRoom = '';
    useCave.getState().reset();
    this.presentation = new CavePresentation(
      this,
      () => {
        const self = this.layer?.self;
        return self
          ? {
              x: self.container.x,
              y: self.container.y,
              sprite: self.sprite,
              container: self.container,
              bowHeight: self.bowHeight(),
            }
          : null;
      },
      (show) => this.present(show),
    );
    this.presentation.bindPlayerContainer(this.layer?.self?.container ?? null);
    this.mates = new CaveMates(
      this,
      (sid) => (sid ? this.layer?.avatars.get(sid) : this.layer?.self)?.container,
    );

    this.plumes = new PlumeMarks(this);
    this.raidMarks = new RaidMarks(this, (sid) => this.layer?.avatars.get(sid)?.container);

    // Register all 12 16-frame monster/mini-boss spritesheets and warm up all combat & reward pixelfx sheets
    ensureCaveEnemyTextures(this);
    void preloadPixelFx([
      ...COMBAT_PIXEL_FX,
      'collect-burst',
      'chest-open',
      'confetti',
      'firework-burst',
      'sunburst',
    ]);

    this.drawGround(0);

    this.martialFx = new MartialEffects(this, (sid) => this.layer?.avatars.get(sid));
    const offMartial = net.onRoomMessage<MartialEffect>('cave:martial', (effect) => {
      const caster = (effect.sid && this.layer?.avatars.get(effect.sid)) || this.layer?.self;
      const casterContainer = caster?.container;
      this.martialFx.play(effect, casterContainer);
      if (effect.phase === 'dash' && effect.sid && effect.endX !== undefined && effect.endY !== undefined) {
        this.layer?.scriptedMove(
          effect.sid,
          effect,
          { x: effect.endX, y: effect.endY },
          effect.duration ?? 240,
        );
      }
    });

    const offState = net.onRoomMessage<CaveSnapshotSent>('cave:state', (sent) => {
      const state = unpackCaveSnapshot(sent);
      useCave.getState().setSnapshot(state);
      if (state.combat) ahead = state.combat.now - Date.now();
      const layout = state.layout ?? caveFloorLayout(state.floor);
      const room = roomOf(state);
      if (this.lastRoom !== room) {
        this.lastRoom = room;
        this.layer?.clearScripted();
        this.martialFx.clear();
        useCave.getState().setConfirmAction(null);
        // Sword out where there is something to fight, and away again at the camp.
        useUi.getState().setCombat(state.floor > 0);
        this.drawGround(state.trip?.layoutFloor ?? state.floor, state.raid && 'Điện Thủ Hộ');
        this.layer?.setWorldBlockers(layout.blockers);
        useUi.getState().setPanel(null);
        useUi.getState().setRoom({
          kind: 'cave',
          label: state.raid
            ? 'Điện Thủ Hộ'
            : state.floor
              ? `Hang Ngọc · Tầng ${state.floor}`
              : 'Trạm Cửa Hang Ngọc',
        });
        if (!useUi.getState().reducedMotion) {
          this.cameras.main.fadeIn(320, 12, 16, 28);
        }
      } else {
        this.layer?.setWorldBlockers(layout.blockers);
      }
      // Refresh contextual prompt immediately when snapshot changes (e.g. chest unlocks, floor clears)
      const self = this.layer?.self;
      if (self) {
        // What the room counts with is what is seen in the hand.
        const sword = getCaveWeapon(state.account.weapon).swordItemId;
        // Whoever has become somebody else is dressed by the room.
        if (!self.appearance.soul && !soulNow(state) && normalizeSwordId(self.appearance.sword) !== sword)
          self.setAppearance({ ...self.appearance, sword });
        this.updatePromptForPosition(self.container.x, self.container.y, state);
      }
    });

    const offFx = net.onRoomMessage<CaveEffect>('cave:effect', (effect) => {
      const sid = effect.sid ?? this.layer?.selfSessionId;
      const where = () => (sid ? this.layer?.avatars.get(sid)?.container : undefined);
      if (effect.kind === 'soul' || effect.kind === 'soul_end') {
        const own = sid === this.layer?.selfSessionId;
        const show = SOUL_SHOW[effect.soul ?? 'seraph'];
        if (effect.kind === 'soul') {
          show.arrives(this, where, own);
          play('cyber_gold');
          this.time.delayedCall(780, () => play(show.cues.opens));
          if (own && effect.label) this.present({ kind: 'soul', name: effect.label, at: effect });
        } else {
          show.leaves(this, where);
          play('vanish');
        }
        return;
      }
      if (effect.kind === 'plumes') {
        plumesHome(this, effect.plumes ?? [], where);
        play('cyber_slash');
        return;
      }
      if (effect.kind === 'soul_save') {
        seraphSaves(this, where);
        play('cave_counter');
      }
      if (effect.kind === 'soul_eat') {
        baoBites(this, where);
        play('cave_counter');
      }
      if (effect.kind === 'soul_grand') {
        const at = { x: effect.x, y: effect.y };
        if (effect.soul === 'dream') {
          this.sky?.destroy();
          this.sky = new DreamSky(this, this.time.now, this.foesSeen);
        } else grandOf(this, effect.soul ?? 'seraph', at, this.foesSeen);
        const title = SOULS[effect.soul ?? 'seraph'].grand.name;
        if (sid === this.layer?.selfSessionId) this.present({ kind: 'grand', name: title, at });
        play('cyber_gold');
        return;
      }
      if (effect.kind === 'soul_wake') {
        this.sky?.destroy();
        this.sky = null;
        wakes(this, effect.plumes ?? []);
        play('val_ice_break');
        return;
      }
      if (effect.kind === 'soul_vent') {
        ventOf(this, effect.soul ?? 'bao', effect, effect.amount ?? 0);
        return;
      }
      // The lance of the seraph; the sleeper's last blow is its own fist.
      if (effect.ends && effect.soul === 'seraph') {
        greatLance(this, effect.ends, effect);
        play('cave_wrath');
      }
      if (
        effect.kind === 'dodge' &&
        effect.targetX !== undefined &&
        effect.targetY !== undefined &&
        this.layer &&
        sid
      ) {
        const to = { x: effect.targetX, y: effect.targetY };
        this.layer.avatars.get(sid)?.breakOff();
        this.layer.scriptedMove(sid, { x: effect.x, y: effect.y }, to, effect.ms ?? CAVE_DODGE.durationMs);
        if (effect.soul) {
          const show = SOUL_SHOW[effect.soul];
          show.leap(this, effect, to);
          play(show.cues.leap);
          const { act } = SOULS[effect.soul].leap;
          if (act) this.layer.avatars.get(sid)?.strike(act, this.time.now);
          return;
        }
      }
      if (
        effect.kind === 'rush' &&
        effect.targetX !== undefined &&
        effect.targetY !== undefined &&
        this.layer &&
        sid
      )
        this.layer.scriptedMove(
          sid,
          { x: effect.x, y: effect.y },
          { x: effect.targetX, y: effect.targetY },
          RUSH_MS,
        );
      this.effect(effect);
    });
    const offShop = net.onRoomMessage<{ tab?: CaveShopTab; shop?: 'mystic' } | undefined>(
      'cave:shop',
      (payload) => {
        if (payload?.shop === 'mystic') return useUi.getState().setPanel('shop-mystic');
        openCamp(payload?.tab ?? 'forge');
      },
    );
    const offExit = net.onRoomMessage('cave:exit', () => {
      void net.goTown('cave');
    });
    const offConfirmExit = net.onRoomMessage<{ mode?: 'retreat' | 'exit_town' }>(
      'cave:confirm_exit',
      (payload) => {
        useCave.getState().setConfirmAction(payload?.mode === 'exit_town' ? 'exit_town' : 'retreat');
      },
    );
    const offHonour = net.onRoomMessage<{ title: string; item: boolean }>(
      'cave:honour',
      ({ title, item }) => {
        play('cyber_gold');
        useUi.getState().toast({
          kind: 'reward',
          title: `Danh hiệu mới: ${title}`,
          body: item
            ? 'Bức tượng của kẻ vừa ngã xuống đã vào kho đồ, đem về trưng trong căn hộ được rồi.'
            : title === LORE_TITLE.title
              ? 'Sổ Hang Ngọc đã chép kín trang cuối.'
              : title === WEEK_TITLE.title
                ? 'Lần đầu về đích Thử Thách Tuần.'
                : 'Bảng hạng Thử Thách Tuần đã khép lại.',
        });
      },
    );
    const offOffer = net.onRoomMessage('cave:offer', () => useCave.getState().setDismissedOffer(null));
    const offSummary = net.onRoomMessage<CaveSummary>('cave:summary', (summary) =>
      useCave.getState().setSummary(summary),
    );
    // The others go on without them: over to a camp of their own.
    const offCamp = net.onRoomMessage<CaveSummary>('cave:camp', (summary) => {
      useCave.getState().setSummary(summary);
      void net.goCave();
    });
    const offVisit = net.onRoomMessage<{ host: string }>('cave:visit', ({ host }) => void net.goCave(host));

    const sendAction = (msg: CaveActionMessage) => net.send('cave:action', msg);

    const MOVE_DISMISS_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);

    const onKeyDown = (event: KeyboardEvent) => {
      const targetEl = event.target instanceof HTMLElement ? event.target : null;
      const isTextField = Boolean(
        targetEl && (targetEl.matches('input, textarea, select') || targetEl.isContentEditable),
      );

      // Never freeze a player inside an exit confirm dialog during active combat if they press movement keys!
      const caveStore = useCave.getState();
      if (
        !isTextField &&
        caveStore.confirmAction &&
        caveStore.snapshot &&
        caveStore.snapshot.floor > 0 &&
        MOVE_DISMISS_CODES.has(event.code)
      ) {
        caveStore.clearPendingNav();
        return;
      }

      if (
        event.defaultPrevented ||
        event.repeat ||
        useUi.getState().panel ||
        useUi.getState().activity ||
        useUi.getState().activeDialogue ||
        document.querySelector('.backdrop, [role="dialog"]') ||
        isTextField
      ) {
        return;
      }

      const state = caveStore.snapshot;
      const lower = event.key.toLowerCase();
      const binds = useUi.getState().skillKeybinds;

      // The four techniques come first wherever there is something to fight.
      if (state && state.floor > 0) {
        const skill = state.combat?.set[skillSlotOf(event, binds)];
        if (skill) {
          event.preventDefault();
          sendAction({ action: 'cast', skill });
          return;
        }
      }

      // Basic Attack: Space / F (F only when not bound to an active skill, which was handled above)
      if (event.code === 'Space' || lower === 'f') {
        if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        this.strikeHeld = true;
        if (state && state.floor > 0) this.strike('light');
        return;
      }

      // Dodge Roll: Shift (cancels active skill windup on server!)
      if (event.key === 'Shift') {
        if (state && state.floor > 0) {
          event.preventDefault();
          this.layer?.rest();
          const { dx, dy } = this.currentDodgeVector();
          sendAction({ action: 'dodge', dx, dy });
        }
        return;
      }

      if (lower === 'v') {
        if (state && state.floor > 0 && state.combat?.soul) {
          event.preventDefault();
          pressSoul(state);
        }
        return;
      }

      // Health Potion: H
      if (lower === 'h') {
        if (state && state.floor > 0) {
          event.preventDefault();
          sendAction({ action: 'potion', requestId: newIdempotencyKey() });
        }
        return;
      }

      // Interact: E (or fallback G when E is bound to a technique)
      const eIsSkill = Boolean(state && state.floor > 0 && binds.includes('E'));
      if ((!eIsSkill && lower === 'e') || (eIsSkill && lower === 'g')) {
        event.preventDefault();
        sendAction({ action: 'interact' });
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    const letGo = (event: Event) => {
      if (event instanceof KeyboardEvent && event.code !== 'Space' && event.code !== 'KeyF') return;
      this.strikeHeld = false;
    };
    window.addEventListener('keyup', letGo);
    window.addEventListener('blur', letGo);
    const others = this.isStriking;
    this.isStriking = () => {
      const fighting = (useCave.getState().snapshot?.floor ?? 0) > 0 && !this.isWorldInputBlocked(false);
      return this.strikeHeld && fighting ? () => undefined : others();
    };

    let cleaned = false;
    const teardown = () => {
      if (cleaned) return;
      cleaned = true;
      this.clearStructures();
      this.presentation.destroy();
      this.mates.destroy();
      this.raidMarks.destroy();
      this.plumes.destroy();
      this.sky?.destroy();
      this.sky = null;
      this.miner?.avatar.destroy();
      this.miner = null;
      this.torch?.destroy();
      this.torch = null;
      setTune(null);
      offState();
      offFx();
      offMartial();
      offShop();
      offExit();
      offConfirmExit();
      offOffer();
      offHonour();
      offSummary();
      offCamp();
      offVisit();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', letGo);
      window.removeEventListener('blur', letGo);
      useCave.getState().reset();
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
  }

  /** As far as the weapon in hand gets with a blow like this one, and a step more; and whether it is a shot. */
  private reach(swordItemId: string, blow: Blow): { reach: number; flies: boolean } {
    const style = swordStyle(swordItemId);
    const acts = !style
      ? []
      : blow === 'light'
        ? style.chain
        : [blow === 'heavy' ? style.heavy : style.secret?.act];
    // A bow may still be drawn all the way.
    const hits = acts.map((act) => {
      const hit = act ? swordHit(swordItemId, act) : null;
      return hit && isDrawnShot(swordItemId, act!) ? drawnShot(hit, 1) : hit;
    });
    return {
      reach: Math.max(AIM_REACH, ...hits.map((hit) => hit?.reach ?? 0)) + 24,
      flies: hits.some((hit) => hit?.flies),
    };
  }

  /** The camera goes over to a guardian that comes in, and the page says who it is. */
  private present({
    kind,
    name,
    at,
  }: {
    kind: 'enter' | 'fall' | 'soul' | 'grand';
    name: string;
    at: { x: number; y: number };
  }) {
    useCave.setState({ show: { kind, name, id: Date.now() } });
    this.time.delayedCall({ enter: 2700, fall: 3400, soul: 1900, grand: 1700 }[kind], () =>
      useCave.setState({ show: null }),
    );
    const self = this.layer?.self?.container;
    if (kind !== 'enter' || !self || useUi.getState().reducedMotion) return;
    const cam = this.cameras.main;
    const { lerp } = cam;
    const [lx, ly] = [lerp.x, lerp.y];
    cam.stopFollow();
    cam.pan(at.x, at.y - 30, 620, 'Cubic.easeInOut');
    this.time.delayedCall(2150, () => {
      if (!self.active) return;
      cam.pan(self.x, self.y, 520, 'Cubic.easeInOut', true);
      this.time.delayedCall(540, () => self.active && cam.startFollow(self, false, lx, ly));
    });
  }

  /** What a blow with the sword means down here. Every key and button for one ends up in this. */
  private readonly fight: PlayerLayer['fight'] = {
    ready: () => {
      const state = useCave.getState().snapshot;
      // Nothing lands while somebody is still turning into a soul, so nothing is struck either.
      return !state || state.floor === 0 || (state.hp > 0 && !state.combat?.casting && !soulRises(state));
    },
    aim: (towards, blow) => {
      const at = this.layer?.self?.container;
      const state = useCave.getState().snapshot;
      if (!at || !state) return towards;
      const { reach, flies } = this.reach(inHand(state), blow);
      const seen = state.enemies.filter((e) => !e.hidden);
      const foe = flies
        ? aimShot(at, seen, reach, towards, (state.layout ?? caveFloorLayout(state.floor)).blockers)
        : aimAt(at, seen, reach, towards);
      return foe ? facingOf(Math.atan2(foe.y - at.y, foe.x - at.x)) : towards;
    },
    tell: (act, dir, draw) => {
      if (isFightAct(act)) net.send('cave:action', { action: 'attack', act, dir, ...(draw ? { draw } : {}) });
    },
    pour: (knowsSecret) => {
      const state = useCave.getState().snapshot;
      if (!state?.trip) return null;
      // A soul has one ultimate for every change, and it costs nothing more.
      if (soulNow(state)) return !state.combat!.soul!.spent || state.combat!.energy >= state.trip.burstCost;
      // Nothing to pour it into: the player is told so, and keeps it.
      if (!knowsSecret) return null;
      return (state.combat?.energy ?? 0) >= state.trip.burstCost;
    },
    loose: (dir, off) => net.send('cave:action', { action: 'loose', dir, ...(off ? { off } : {}) }),
  };

  protected override onBind() {
    if (this.layer) this.layer.fight = this.fight;
    this.presentation?.bindPlayerContainer(this.layer?.self?.container ?? null);
    const state = useCave.getState().snapshot;
    if (state) {
      this.layer?.setWorldBlockers((state.layout ?? caveFloorLayout(state.floor)).blockers);
    }
    net.send('cave:sync', {});
  }

  private currentDodgeVector(): { dx: number; dy: number } {
    const k = this.keys;
    if (k) {
      const floor = useCave.getState().snapshot?.floor ?? 0;
      const suppressed = getSuppressedMoveKeys(
        useUi.getState().skillKeybinds,
        'cave',
        floor,
        skillsAtHand('cave'),
      );
      const dx =
        (k.right.isDown || (!suppressed.has('D') && k.d.isDown) ? 1 : 0) -
        (k.left.isDown || (!suppressed.has('A') && k.a.isDown) ? 1 : 0);
      const dy =
        (k.down.isDown || (!suppressed.has('S') && k.s.isDown) ? 1 : 0) -
        (k.up.isDown || (!suppressed.has('W') && k.w.isDown) ? 1 : 0);
      if (dx !== 0 || dy !== 0) return { dx, dy };
    }
    // Fall back to avatar's facing direction (0: down, 1: left, 2: right, 3: up)
    const dir = this.layer?.self?.dir ?? 2;
    if (dir === 1) return { dx: -1, dy: 0 };
    if (dir === 2) return { dx: 1, dy: 0 };
    if (dir === 3) return { dx: 0, dy: -1 };
    return { dx: 0, dy: 1 };
  }

  /** Renders ground layer, Y-sorted 2.5D obstacles & props, and in-world landmark signage for Floor 0..18. */
  public drawGround(floor: number, name?: string) {
    const safeFloor = specialRoom(floor) ? floor : Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(floor)));
    this.lastFloor = safeFloor;

    const layout = caveFloorLayout(safeFloor);
    this.layFloor(safeFloor);
    const addLabel = this.sign;

    // Subtle world sign embedded along north cliff masonry (clear of top HUD bar)
    addLabel(
      CAVE_WIDTH / 2,
      66,
      (name ?? (layout.isCamp ? layout.title : layout.biome.name)).toLocaleUpperCase('vi-VN'),
      '#f8ecc9',
      20,
    );

    if (layout.isCamp) {
      addLabel(CAVE_SHOP.x, CAVE_SHOP.y - 36, 'LÒ RÈN & BÌNH MÁU', '#fde68a', 310);
      addLabel(CAVE_MYSTIC.x, CAVE_MYSTIC.y - 36, 'TIỆM HUYỀN HUYỄN', '#e9d5ff', 310);
      addLabel(CAVE_GATE.x, CAVE_GATE.y - 32, 'CỔNG HANG NGỌC', '#99f6e4', 310);
      addLabel(CAVE_EXIT.x + 28, CAVE_EXIT.y + 52, '← THỊ TRẤN', '#e2e8f0', 20);
      addLabel(248, 650, 'SUỐI TINH THỂ', '#5eead4', 20);
    } else {
      addLabel(CAVE_EXIT.x + 14, CAVE_EXIT.y + 54, '← LỐI VỀ', '#cbd5e1', 20);
    }
  }

  protected override onSelfMove(x: number, y: number) {
    const state = useCave.getState().snapshot;
    if (!state) return;
    this.updatePromptForPosition(x, y, state);
  }

  private updatePromptForPosition(x: number, y: number, state: CaveSnapshot) {
    const p = { x, y };
    const layout = state.layout ?? caveFloorLayout(state.floor);
    let prompt: string;
    let near: CaveInteractable | null = null;

    if (!state.floor) {
      prompt = 'Đi tới Lò Rèn, Cổng Hang Ngọc hoặc Suối Tinh Thể';
      if (caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        prompt = 'E · Trở về Thị Trấn (có xác nhận)';
        near = { kind: 'exit', label: 'Về Thị Trấn' };
      } else if (caveNear(p, CAVE_CAMPFIRE, CAVE_INTERACT_RADIUS.fire)) {
        prompt = 'E · Nấu một món mang theo';
        near = { kind: 'fire', label: 'Bếp Lửa' };
      } else if (caveNear(p, CAVE_SHOP, CAVE_INTERACT_RADIUS.shop)) {
        prompt = 'E · Mở lò rèn & bán khoáng sản';
        near = { kind: 'shop', label: 'Lò Rèn & Bình Máu' };
      } else if (caveNear(p, CAVE_MYSTIC, CAVE_INTERACT_RADIUS.mystic)) {
        prompt = 'E · Vào Tiệm Huyền Huyễn';
        near = { kind: 'mystic', label: 'Tiệm Huyền Huyễn' };
      } else if (caveNear(p, CAVE_GATE, CAVE_INTERACT_RADIUS.gate)) {
        prompt = 'E · Chọn vùng để xuống hang';
        near = { kind: 'gate', label: 'Cổng Hang Ngọc' };
      } else if (layout.hazards.some((h) => h.kind === 'healing_spring' && caveNear(p, h, h.radius + 16))) {
        prompt = 'Suối Tinh Thể · Đang hồi phục Máu';
        near = { kind: 'spring', label: 'Suối Tinh Thể' };
      }
    } else {
      const binds = useUi.getState().skillKeybinds;
      const eIsSkill = binds.includes('E');
      const fIsSkill = binds.includes('F');
      const interactKey = eIsSkill ? 'G' : 'E';
      const bow = weaponFamily(inHand(state)) === 'bow';
      const attackHint = `${fIsSkill ? 'Space' : 'F/Space'}: ${bow ? 'Bắn (giữ để kéo căng)' : 'Đánh'}`;
      prompt = `${attackHint} · Shift: Lướt Né · H: Bình Máu · ${binds.join(' ')}: Chiêu · ${interactKey}: Tương tác`;
      const trip = state.trip;
      const door = trip?.doors.find((d) => caveNear(p, d, CAVE_INTERACT_RADIUS.stairs * 0.8));
      const piece =
        trip?.puzzle && !trip.puzzle.solved
          ? trip.things.find((t) => t.kind !== 'plate' && caveNear(p, t, CAVE_INTERACT_RADIUS.piece))
          : undefined;
      const quiet = trip && (trip.kind === 'rest' || trip.kind === 'trader' || trip.kind === 'mystery');
      if (state.chest && !state.chest.opened && caveNear(p, state.chest, CAVE_INTERACT_RADIUS.chest)) {
        prompt = state.chest.unlocked
          ? `${interactKey} · Mở rương`
          : trip?.puzzle
            ? 'Giải được câu đố thì rương mới mở'
            : 'Xong việc trong phòng thì rương mới mở';
        near = { kind: 'chest', label: 'Rương' };
      } else if (piece) {
        const does = {
          rune: 'Chạm vào bia',
          lamp: 'Chạm vào đèn',
          prism: 'Xoay gương',
          bowl: 'Lấy lửa, châm lửa',
        }[piece.kind as 'rune' | 'lamp' | 'prism' | 'bowl'];
        prompt = `${interactKey} · ${does}`;
        near = { kind: 'piece', label: does };
      } else if (quiet && layout.shrinePos && caveNear(p, layout.shrinePos, CAVE_INTERACT_RADIUS.shrine)) {
        const { name } = ROOM_KINDS[trip.kind];
        prompt = `${interactKey} · ${name}`;
        near = { kind: 'shrine', label: name };
      } else if (state.ores.some((o) => o.hp > 0 && caveNear(p, o, CAVE_INTERACT_RADIUS.ore))) {
        prompt = `${interactKey} · Đào mạch quặng, coi chừng đá rơi`;
        near = { kind: 'ore', label: 'Đào quặng' };
      } else if (door) {
        const name = door.id === 'lift' ? 'Thang Máy' : ROOM_KINDS[door.kind].name;
        prompt =
          state.chest?.unlocked && !state.chest.opened
            ? 'Rương trong phòng còn chưa mở'
            : door.id === 'lift'
              ? `${interactKey} · Gọi thang máy`
              : `${interactKey} · Vào ${name}${door.goal ? `: ${GOALS[door.goal].text}` : ''}`;
        near = { kind: 'stairs', label: name };
      } else if (!state.cleared && trip?.things.some((t) => t.kind === 'gate' && caveNear(p, t, 62))) {
        prompt = `${interactKey} · Bước qua khe nứt`;
        near = { kind: 'rift', label: 'Khe Nứt' };
      } else if (state.raid && caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        prompt = `${interactKey} · Về trại, không mất gì`;
        near = { kind: 'exit', label: 'Về trại' };
      } else if (state.cleared && caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        prompt = `${interactKey} · Rút về Trạm Cửa Hang (có xác nhận)`;
        near = { kind: 'exit', label: 'Về Cửa Hang' };
      }
    }

    const caveStore = useCave.getState();
    if (caveStore.prompt !== prompt) caveStore.setPrompt(prompt);
    if (
      caveStore.nearInteractable?.kind !== near?.kind ||
      caveStore.nearInteractable?.label !== near?.label
    ) {
      caveStore.setNearInteractable(near);
    }
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    const state = useCave.getState().snapshot;
    if (!state) return;

    // Ensure floor art & collision blockers stay in sync even when snapshot is injected directly (e.g. visual fixtures)
    const rocks = state.trip?.layoutFloor ?? state.floor;
    if (this.lastFloor !== rocks) {
      this.drawGround(rocks, state.raid && 'Điện Thủ Hộ');
      this.layer?.setWorldBlockers((state.layout ?? caveFloorLayout(state.floor)).blockers);
    }
    this.presentation?.bindPlayerContainer(this.layer?.self?.container ?? null);
    this.presentation?.update(state, time, delta);
    this.mates?.update(state, time, useUi.getState().reducedMotion);
    if (this.sky && !this.sky.update(time, this.cameras.main.worldView)) {
      this.sky.destroy();
      this.sky = null;
    }
    const soulOf = state.combat?.soul;
    if (this.layer?.self)
      this.layer.self.soulShare = soulOf ? soulOf.charge / SOULS[soulOf.id].gauge.most : 0;
    this.plumes?.update(state.combat?.soul?.plumes ?? {}, (id) => this.presentation?.placeOf(id), time);
    this.raidMarks?.update(state, time, caveNow(), useUi.getState().reducedMotion);
    this.showMiner(Boolean(state.today?.miner && !state.floor), time, delta);
    this.showTorch(state, time);
    const { trip } = state;
    const fight = !state.cleared && state.enemies.some((e) => e.hp > 0);
    setTune(
      !trip ? 'camp' : trip.kind === 'boss' && fight ? `boss-${trip.region}` : `region-${trip.region}`,
      fight,
    );
    const soul = state.combat?.soul;
    if (soul && state.floor > 0 && time > this.soulAskedAt) {
      // Asking again keeps the pictures from being forgotten.
      this.soulAskedAt = time + 3000;
      if (!this.layer?.self?.appearance.soul) this.layer?.self?.readySoul(soul.id);
    }
    if (time - this.cardsAt > 120) {
      this.cardsAt = time;
      this.clearSight();
    }
  }

  /** The fire somebody carries from bowl to bowl, smaller and smaller in their hand. */
  private showTorch(state: CaveSnapshot, time: number) {
    const torch = state.trip?.puzzle?.torch;
    const at = torch && this.layer?.avatars.get(torch.sid)?.container;
    if (!torch || !at) {
      this.torch?.destroy();
      this.torch = null;
      return;
    }
    this.torch ??= this.add.graphics();
    const now = state.combat?.now ?? 0;
    const left = Math.max(0, Math.min(1, (torch.until - now) / FLAME_MS.hand));
    const wag = useUi.getState().reducedMotion ? 0 : Math.sin(time / 70) * 2;
    const size = 5 + 11 * left;
    const g = this.torch
      .clear()
      .setPosition(at.x + 15, at.y - 58)
      .setDepth(at.y + 60);
    g.fillStyle(0xfb923c, 0.22).fillCircle(0, 0, size * 2.4);
    for (const [k, tone] of [
      [1, 0xc2410c],
      [0.78, 0xf97316],
      [0.5, 0xfde047],
      [0.24, 0xffffff],
    ] as const) {
      g.fillStyle(tone, 1).fillCircle(0, 2, size * k);
      g.fillTriangle(-size * k, 1, size * k, 1, wag * k, -size * 2.1 * k);
    }
    g.lineStyle(3, 0x0f172a, 0.7).strokeCircle(0, 0, 22);
    g.lineStyle(3, left < 0.35 ? 0xf87171 : 0xfde047, 1)
      .beginPath()
      .arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2)
      .strokePath();
  }

  private showMiner(here: boolean, time: number, delta: number) {
    if (!here) {
      this.miner?.avatar.destroy();
      this.miner = null;
      return;
    }
    if (!this.miner) {
      const look = {
        ...DEFAULT_APPEARANCE,
        person: {
          build: 'nam' as const,
          hair: 'bong-ngan' as const,
          colors: { hair: null, eyes: null, skin: null },
          face: { ...PLAIN_FACE },
          wear: ['ao-hoodie', 'quan-nam', 'giay-nau-nam'],
        },
      };
      const avatar = new Avatar(this, 'cave-miner', 'Thợ mỏ', look, CAVE_MINER.x, CAVE_MINER.y, false);
      avatar.sprite.disableInteractive();
      avatar.setSitting(true);
      avatar.setFacing(1);
      this.miner = { avatar, saysAt: 0, tale: 0 };
    }
    const { miner } = this;
    miner.avatar.update(delta, time);
    const at = this.layer?.self?.container;
    if (at && time > miner.saysAt && Math.hypot(at.x - CAVE_MINER.x, at.y - CAVE_MINER.y) < 110) {
      miner.saysAt = time + 9000;
      miner.avatar.say(MINER_TALES[miner.tale++ % MINER_TALES.length]!);
    }
  }

  /** A card that lies over the traveller, a guardian, or a door to be chosen, can be seen through. */
  private clearSight() {
    const at = this.layer?.self?.container;
    const cards = document.querySelectorAll<HTMLElement>('.cave-status, .cave-top-right');
    if (!at || !cards.length) return;
    const cam = this.cameras.main;
    const page = this.game.canvas.getBoundingClientRect();
    const scale = cam.zoom / viewOf(this).density;
    const state = useCave.getState().snapshot;
    const doors = state?.chest?.opened ? (state.trip?.doors ?? []) : [];
    // How far each reaches to the sides and up from its feet.
    const seen = [
      { x: at.x, y: at.y, side: 26, up: 70 },
      ...(state?.enemies ?? [])
        .filter((e) => e.isBoss && e.hp > 0)
        .map(({ x, y }) => ({ x, y, side: 50, up: 130 })),
      ...doors.map(({ x, y }) => ({ x, y, side: 44, up: 100 })),
    ].map((o) => ({
      left: page.left + (o.x - o.side - cam.worldView.x) * scale,
      right: page.left + (o.x + o.side - cam.worldView.x) * scale,
      top: page.top + (o.y - o.up - cam.worldView.y) * scale,
      bottom: page.top + (o.y - cam.worldView.y) * scale,
    }));
    for (const card of cards) {
      const r = card.getBoundingClientRect();
      card.classList.toggle(
        'is-see-through',
        seen.some((o) => o.right > r.left && o.left < r.right && o.bottom > r.top && o.top < r.bottom),
      );
    }
  }

  /** Triggers visual & audio combat/reward effects (public for socket handler and visual verification fixtures). */
  public effect(e: CaveEffect) {
    const mate = e.sid && e.sid !== this.layer?.selfSessionId ? this.layer?.avatars.get(e.sid) : undefined;
    this.presentation?.effect(e, mate?.sprite);
    useCave.getState().setLastEffect({ kind: e.kind, at: Date.now(), label: e.label });
  }
}

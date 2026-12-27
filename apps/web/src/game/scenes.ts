import { viewOf } from './view';
import {
  APARTMENT_COLS,
  APARTMENT_ROWS,
  BLOCKERS,
  COMGA_BLOCKERS,
  COMGA_COLS,
  COMGA_ROWS,
  COMPANY_BLOCKERS,
  COMPANY_COLS,
  COMPANY_ROWS,
  CYBERNET_BLOCKERS,
  CYBERNET_COLS,
  CYBERNET_ROWS,
  BIDA_BLOCKERS,
  BIDA_COLS,
  BIDA_ROWS,
  DNTU_BLOCKERS,
  DNTU_COLS,
  DNTU_ROWS,
  FISHING_RODS,
  MAP_HEIGHT,
  MAP_WIDTH,
  FARM_BLOCKERS,
  FARM_HEIGHT,
  FARM_WIDTH,
  FARM_VALLEY_BLOCKERS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_WIDTH,
  OCEAN_BLOCKERS,
  OCEAN_HEIGHT,
  OCEAN_WIDTH,
  normalizeBoatId,
  oceanZoneAt,
  t,
  TILE,
  PIER,
  ZONES,
  zoneAt,
  type Appearance,
  type FishArchetype,
  type FishShadowTier,
  type MoveInput,
  type Rect,
  type ShadowTierInfo,
  type ShadowTierOverride,
  type ZoneId,
} from '@cozy/game-data';
import { getStateCallbacks, type Room } from 'colyseus.js';
import Phaser from 'phaser';
import { addLetters, letteredTexture } from '../art/lettering';
import { duckGrid } from '../art/items';
import { paintOceanLandscape } from '../art/ocean-landscape';
import { boatFrame, ensureBoatTexture, preloadBoatTextures } from '../art/boat';
import { api } from '../lib/api';
import { APT_ART_SIDE, APT_ART_TOP } from '../art/apartment';
import { drawRotatedFurniture } from '../art/furniture';
import { COMGA_PEOPLE, drawComGaPerson, paintComGaInterior, type ComGaPerson } from '../art/comga';
import {
  CYBERNET_PEOPLE,
  CYBERNET_STATION_LAYOUT,
  drawCyberNetPerson,
  paintCyberNetInterior,
  type CyberNetPerson,
} from '../art/cybernet';
import {
  BIDA_PEOPLE,
  BIDA_TABLE_LAYOUT,
  drawBidaPerson,
  paintBidaInterior,
  type BidaPerson,
} from '../art/bida';
import {
  drawSleepingEmployee,
  drawZzzBubble,
  paintCompanyOffice,
  SLEEPING_EMPLOYEES,
  type SleepingEmployee,
} from '../art/company';
import {
  DNTU_BUILDINGS,
  DNTU_PEOPLE,
  DNTU_PROPS,
  DNTU_TREES,
  drawDntuPerson,
  drawDntuTree,
  drawScholarLectern,
  paintDntuGround,
  type DntuPerson,
} from '../art/dntu';
import { APT_TILE, paintApartment } from '../art/town';
import { buildDetailedTown } from '../art/town-detail';
import { TownChristmasController } from './town-christmas';
import { SoulTrial } from './soul-trial';
import { TrainingDummy } from './training-dummy';
import { play } from '../lib/sound';
import { useUi } from '../lib/store';
import { useDevice } from '../lib/device';
import { virtualInput } from '../lib/virtual-input';
import {
  cleanupAtmosphere,
  ensureAtmosphereTextures,
  setupTownLighting,
  setupTownParticles,
  updateAtmosphere,
} from './atmosphere';
import { WindSystem } from './wind-system';
import { PrecipitationSystem } from './precipitation-system';
import { calculateBienHoaLighting } from './weather-engine';
import { createTraffic } from './traffic';
import { TownLifeLayer } from './town-life';
import type { TownActor } from '@cozy/game-data';
import { net } from './net';
import { TEST_TOOLS } from '../lib/test-tools';
import { PlayerLayer } from './players';
import { InWorldFishingController, InWorldMythicBossRenderer, type RoomMythicBossSnapshot } from './fishing';
import type { Blow, FishingPhase } from './players';
import { TOWN_RESTROOM, ToiletSystem, restroomBusy } from './toilet';
import { preloadToilet } from '../art/toilet';
import { preloadPixelFx } from './pixel-fx';
import { RiverSurface } from './river-surface';
import { BridgeTraffic } from './bridge-traffic';
import { RiverVesselTraffic } from './river-vessel-traffic';
import { RIVER_BRIDGE } from '@cozy/game-data';
import { boatPose } from './river-motion';
import { FarmWorldController, preloadFarmWorldAssets, type FarmPlotData } from './farm-scene';
import {
  ClickToMoveController,
  directionFromAnalogStick,
  directionFromDelta,
  type Point,
} from './click-to-move';
import { skillsAtHand, useCave } from './cave-state';
import { getSuppressedMoveKeys, isKeyBoundToActiveSkill } from '../lib/skill-keybinds';
import { isCanvasPointerEvent, isRightClickPointer, onPrimaryPointerDown } from './farm-pointer';
import { MoveDestinationMarker } from './move-marker';
import { bindSceneCleanup } from './scene-cleanup';
import { findStreetVendorNpcIdByName } from '../data/npc-registry';

export type { FarmPlotData };
export { bindSceneCleanup };

/** Keyboard input is ignored while typing in React inputs. */
function typing(): boolean {
  const el = document.activeElement;
  return (
    !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
  );
}

export let activeWorldScene: WorldScene | null = null;

function registerActiveWorldScene(scene: WorldScene | null) {
  activeWorldScene = scene;
}

export function setLocalHeldFish(heldFish: { speciesId: string; sizeCm: number } | null) {
  activeWorldScene?.setSelfHeldFish(heldFish);
}

/** The on-screen strike buttons. */
export function strikeNow(blow: Blow): void {
  activeWorldScene?.strike(blow);
}

/**
 * The on-screen button for light blows, which may be held like the key. It is let go wherever the finger comes up, for
 * the button itself may be gone or greyed out by then.
 */
export const strikeButton = {
  onPointerDown(event: { button: number; pointerId: number }): void {
    const scene = activeWorldScene;
    if (!scene || event.button > 0) return;
    scene.strikeButtonHeld = true;
    scene.strike('light');
    const stop = (e: Event) => {
      // Another finger may be busy with the joystick.
      if (e instanceof PointerEvent && e.pointerId !== event.pointerId) return;
      // Only the window itself, not a button in it that loses the focus.
      if (e.type === 'blur' && e.target !== window) return;
      scene.strikeButtonHeld = false;
      for (const kind of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(kind, stop, true);
    };
    for (const kind of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(kind, stop, true);
  },
  /** Pressed with the keyboard, or by whatever helps somebody to press: there is no pointer to hold. */
  onClick(event: { detail: number }): void {
    if (event.detail === 0) strikeNow('light');
  },
};

/** Sends the player walking to a spot, as a right click there would. */
export function walkTo(to: Point): void {
  activeWorldScene?.walkTo(to);
}

export function setLocalAppearance(a: Appearance) {
  activeWorldScene?.setSelfAppearance(a);
}

/**
 * Task 36 — `E` on a pile: wipes exactly that pile. Returns true when something was actually
 * cleaned, so the key handler can swallow the press.
 */
export function cleanNearbyPoop(): boolean {
  return activeWorldScene?.cleanNearbyPoop() ?? false;
}

export abstract class WorldScene extends Phaser.Scene {
  protected layer: PlayerLayer | null = null;
  protected keys!: Record<
    'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd',
    Phaser.Input.Keyboard.Key
  >;
  protected clickToMove = new ClickToMoveController();
  protected moveMarker: MoveDestinationMarker | null = null;
  protected pendingWalkCallback: { x: number; y: number; reachPx: number; run: () => void } | null = null;
  private lastTouchMoveInput: MoveInput = { x: 0, y: 0 };
  private offRoom: (() => void) | null = null;
  private rightHold: {
    active: boolean;
    startedAt: number;
    startScreen: Point;
    screen: Point;
    steering: boolean;
  } = {
    active: false,
    startedAt: 0,
    startScreen: { x: 0, y: 0 },
    screen: { x: 0, y: 0 },
    steering: false,
  };

  preload() {
    preloadPixelFx(this);
  }

  protected getSelfPosition(): { x: number; y: number } | null {
    if (!this.layer) return null;
    if (typeof this.layer.getSelfWorldPosition === 'function') {
      return this.layer.getSelfWorldPosition();
    }
    const c = this.layer.self?.container;
    return c ? { x: c.x, y: c.y } : null;
  }

  protected getLayerWorldConfig(): { width: number; height: number; blockers: Rect[]; speed?: number } {
    if (typeof this.layer?.getWorldConfig === 'function') {
      return this.layer.getWorldConfig();
    }
    return { ...this.worldSize(), blockers: this.blockers() };
  }

  protected isWorldInputBlocked(allowWhileTyping = false): boolean {
    const ui = useUi.getState();
    if (
      ui.openModalCount > 0 ||
      ui.activeDialogue !== null ||
      (!allowWhileTyping && typing()) ||
      ui.panel !== null ||
      ui.activity !== null ||
      ui.editingApartment ||
      // Someone on the toilet stays there until they stand back up.
      restroomBusy() ||
      Boolean(this.layer?.isSelfScripted?.())
    ) {
      return true;
    }
    if (this.scene.key === 'cave') {
      const caveUi = useCave.getState();
      if (caveUi.offerOpen || caveUi.summary || caveUi.confirmAction) return true;
    }
    return this.scene.key === 'martial' && !!document.querySelector('.martial-backdrop');
  }

  /** The on-screen button for light blows is held down. */
  strikeButtonHeld = false;
  /** Null while neither the strike key nor the button is held; otherwise says which side to strike towards. */
  protected isStriking: () => (() => number | undefined) | null = () => null;

  create() {
    registerActiveWorldScene(this);
    // Keep smooth sub-world-pixel scrolling across all worlds (including Farm / Farm Valley)
    // so camera follow never suffers Math.floor(scrollX) judder.
    this.cameras.main.setRoundPixels(false);
    this.cameras.main.setBackgroundColor('#2a2438');
    const kb = this.input.keyboard!;
    kb.disableGlobalCapture();
    this.keys = kb.addKeys(
      { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', w: 'W', a: 'A', s: 'S', d: 'D' },
      false,
    ) as typeof this.keys;
    this.input.mouse?.disableContextMenu();
    this.moveMarker = new MoveDestinationMarker(this);
    // Posture and stance keys. A key the player bound to an unlocked martial skill always wins.
    const { CTRL, X, J, K, L, P } = Phaser.Input.Keyboard.KeyCodes;
    const actionKeys: Array<[number, () => void]> = [
      [CTRL, () => this.layer?.toggleSelfSitting()],
      [X, () => this.layer?.toggleSelfCombat()],
      [J, () => this.strike('light')],
      [K, () => this.strike('heavy')],
      [L, () => this.strike('secret')],
      [P, () => this.squat()],
    ];
    let strikeKey: Phaser.Input.Keyboard.Key | undefined;
    for (const [code, run] of actionKeys) {
      const key = kb.addKey(code, false, false);
      if (code === J) strikeKey = key;
      key.on('down', (_key: unknown, event?: KeyboardEvent) => {
        if (this.isWorldInputBlocked(false)) return;
        const caveFloor = useCave.getState().snapshot?.floor ?? 0;
        const binds = useUi.getState().skillKeybinds;
        if (
          event &&
          isKeyBoundToActiveSkill(
            event.key,
            binds,
            this.scene.key,
            caveFloor,
            event.code,
            skillsAtHand(this.scene.key),
          )
        )
          return;
        run();
      });
    }
    // With the guard up, a left click on open ground strikes towards the mouse, and goes on while it is held.
    // Right click always walks.
    let swinging = false;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over?: unknown[]) => {
      const ring = this.scene.key === 'martial';
      if (!(ring || useUi.getState().combat) || isRightClickPointer(p) || p.wasTouch) return;
      if (!isCanvasPointerEvent(this, p) || (over && over.length > 0)) return;
      if (this.isWorldInputBlocked(false)) return;
      this.strike('light', this.sideOfPointer());
      swinging = true;
    });
    // Letting go counts even where the game itself does not hear of it, or the blows would go on for ever.
    const letGo = (event: Event) => {
      // Only the window itself, not a button in it that loses the focus.
      if (event.type === 'blur' && event.target !== window) return;
      if (event.type === 'keyup') {
        if ((event as KeyboardEvent).code === 'KeyJ' && strikeKey?.isDown) strikeKey.reset();
      } else {
        swinging = false;
        if (event.type === 'blur') strikeKey?.reset();
      }
    };
    const restNow = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !this.isWorldInputBlocked(false)) this.layer?.rest();
    };
    for (const kind of ['keyup', 'pointerup', 'pointercancel', 'blur'])
      window.addEventListener(kind, letGo, true);
    window.addEventListener('keydown', restNow);
    const deafen = () => {
      for (const kind of ['keyup', 'pointerup', 'pointercancel', 'blur'])
        window.removeEventListener(kind, letGo, true);
      window.removeEventListener('keydown', restNow);
    };
    this.events.once('shutdown', deafen);
    this.events.once('destroy', deafen);
    this.strikeButtonHeld = false;
    this.isStriking = () => {
      if (swinging && !this.input.activePointer.leftButtonDown()) swinging = false;
      if (this.isWorldInputBlocked(false)) return null;
      if (swinging) return () => this.sideOfPointer();
      if (this.strikeButtonHeld) return () => undefined;
      const caveFloor = useCave.getState().snapshot?.floor ?? 0;
      const bound = isKeyBoundToActiveSkill(
        'j',
        useUi.getState().skillKeybinds,
        this.scene.key,
        caveFloor,
        undefined,
        skillsAtHand(this.scene.key),
      );
      return strikeKey?.isDown && !bound ? () => undefined : null;
    };
    this.buildWorld();
    this.offRoom = net.onRoom((room) => this.bindRoom(room));
    // Loading can finish after a room snapshot arrives. Attach once the scene
    // becomes active, when PlayerLayer can safely create existing avatars.
    this.events.once(Phaser.Scenes.Events.CREATE, () => {
      if (!this.layer && net.room) this.bindRoom(net.room);
    });

    const onPointerDown = (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
      if (!isCanvasPointerEvent(this, pointer)) return;
      if (useUi.getState().openModalCount === 0 && !document.querySelector('.backdrop')) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement &&
          active !== this.game?.canvas &&
          !active.closest('.modal, .backdrop')
        ) {
          active.blur();
        }
      }
      const evPointerType = (pointer.event as PointerEvent | undefined)?.pointerType;
      const isTouchTapMove =
        !isRightClickPointer(pointer) &&
        evPointerType === 'touch' &&
        useDevice.getState().touchControlsActive &&
        useDevice.getState().tapToMove &&
        !virtualInput.touchControlActive &&
        (!currentlyOver || currentlyOver.length === 0) &&
        this.scene.key !== 'cave' &&
        this.scene.key !== 'martial';
      if (!isRightClickPointer(pointer) && !isTouchTapMove) return;
      if (this.isWorldInputBlocked(true)) return;
      if (typing()) {
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      if (!this.layer) return;
      const selfPos = this.getSelfPosition();
      if (!selfPos) return;

      if (isRightClickPointer(pointer)) {
        this.rightHold = {
          active: true,
          startedAt: performance.now(),
          startScreen: { x: pointer.x, y: pointer.y },
          screen: { x: pointer.x, y: pointer.y },
          steering: false,
        };
      }

      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.pendingWalkCallback = null;
      const res = this.clickToMove.setTarget(selfPos, { x: wp.x, y: wp.y }, this.getLayerWorldConfig());
      if (res.status === 'moving') {
        this.moveMarker?.clearHoldArrow();
        this.moveMarker?.showTarget(res.target, res.rawTarget, res.adjusted, 'click');
        play('click');
      } else if (res.status === 'arrived') {
        this.moveMarker?.clearHoldArrow();
        this.moveMarker?.showBurstOnly(res.target);
        play('click');
      } else {
        this.moveMarker?.clearHoldArrow();
        this.moveMarker?.showBlocked(res.rawTarget);
      }
    };

    const onPointerMove = (pointer: Phaser.Input.Pointer) => {
      if (!this.rightHold.active) return;
      this.rightHold.screen = { x: pointer.x, y: pointer.y };
      if (
        !this.rightHold.steering &&
        Math.hypot(pointer.x - this.rightHold.startScreen.x, pointer.y - this.rightHold.startScreen.y) >=
          12 * viewOf(this).density
      ) {
        this.rightHold.steering = true;
        this.clickToMove.cancel();
        this.moveMarker?.clearTarget();
      }
    };

    const endRightHold = () => {
      if (!this.rightHold.active) return;
      if (this.rightHold.steering) {
        this.moveMarker?.clearHoldArrow();
      }
      this.rightHold.active = false;
      this.rightHold.steering = false;
    };

    const onPointerUp = (pointer: Phaser.Input.Pointer) => {
      if (!this.rightHold.active) return;
      const mouseEvent = pointer.event as { button?: number } | undefined;
      const releasedRight =
        pointer.button === 2 ||
        mouseEvent?.button === 2 ||
        (typeof pointer.rightButtonReleased === 'function' && pointer.rightButtonReleased()) ||
        !pointer.rightButtonDown();
      if (releasedRight) {
        endRightHold();
      }
    };

    const onWindowBlur = () => endRightHold();

    this.input.on('pointerdown', onPointerDown);
    this.input.on('pointermove', onPointerMove);
    this.input.on('pointerup', onPointerUp);
    window.addEventListener('blur', onWindowBlur);

    const onResize = () => this.fitCamera();
    const unsubZoom = useUi.subscribe((state, prevState) => {
      if (state.zoom !== prevState.zoom) {
        this.fitCamera();
      }
    });
    const teardown = () => {
      if (activeWorldScene === this) {
        registerActiveWorldScene(null);
      }
      this.input.off('pointerdown', onPointerDown);
      this.input.off('pointermove', onPointerMove);
      this.input.off('pointerup', onPointerUp);
      window.removeEventListener('blur', onWindowBlur);
      this.scale.off('resize', onResize);
      unsubZoom();
      endRightHold();
      this.clickToMove.cancel();
      this.pendingWalkCallback = null;
      this.moveMarker?.destroy();
      this.moveMarker = null;
      if (this.offRoom) {
        this.offRoom();
        this.offRoom = null;
      }
      this.layer?.destroy();
      this.layer = null;
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
    this.scale.on('resize', onResize);
    this.fitCamera();
  }

  walkTo(to: Point) {
    const at = this.getSelfPosition();
    if (at) this.clickToMove.setTarget(at, to, this.getLayerWorldConfig());
  }

  toggleSitting() {
    this.layer?.toggleSelfSitting();
  }

  setSelfHeldFish(heldFish: { speciesId: string; sizeCm: number } | null) {
    this.layer?.setSelfHeldFish(heldFish);
  }

  setSelfAppearance(a: Appearance) {
    if (this.layer?.self) {
      this.layer.self.setAppearance(this.layer.dressed ? this.layer.dressed(a) : a);
    }
  }

  getFishingSeatOffset(x: number, y: number) {
    let bestAvatar: NonNullable<PlayerLayer['self']> | null = null;
    let bestDist = 20;
    for (const avatar of this.layer?.avatars.values() ?? []) {
      const dist = Math.hypot(avatar.container.x - x, avatar.container.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        bestAvatar = avatar;
      }
    }
    if (bestAvatar) {
      return {
        x: bestAvatar.sprite.x,
        y: bestAvatar.sprite.y - bestAvatar.baseSpriteY,
        containerDepth: Math.round(bestAvatar.container.y),
        boatId:
          this.scene.key === 'ocean' ? (normalizeBoatId(bestAvatar.appearance.boat) ?? 'boat_coracle') : null,
        skinIndex: bestAvatar.appearance.skin,
      };
    }
    return {
      x: 0,
      y: 0,
      containerDepth: Math.round(y),
      boatId: null,
      skinIndex: 1,
    };
  }

  protected abstract buildWorld(): void;
  protected abstract worldSize(): { width: number; height: number };
  protected abstract blockers(): Rect[];
  protected abstract matchesRoom(room: Room): boolean;
  protected onSelfMove(_x: number, _y: number) {}

  protected fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const zoomMultiplier = useUi.getState().zoom;
    const baseZoom = Math.max(1, Math.min(3, Math.round(Math.min(view.width / 520, view.height / 360))));
    const zoom = Math.max(0.5, Math.min(4.0, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = view.width / zoom;
    const vh = view.height / zoom;
    // Center small worlds; clamp large ones.
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
  }

  private bindRoom(room: Room) {
    if (!this.matchesRoom(room)) return;
    if (!this.sys || !this.sys.displayList || !this.scene.isActive()) return;
    this.rightHold.active = false;
    this.rightHold.steering = false;
    this.clickToMove.cancel();
    this.pendingWalkCallback = null;
    this.moveMarker?.clearTarget();
    this.moveMarker?.clearHoldArrow();
    this.layer?.destroy();
    const size = this.worldSize();
    this.layer = new PlayerLayer(this, room, { ...size, blockers: this.blockers() }, (x, y) =>
      this.onSelfMove(x, y),
    );
    this.onBind(room);
  }

  protected onBind(_room: Room) {}

  /**
   * Task 35 — restroom host hooks. Seating is deliberately *local*: the avatar is parked with a
   * scripted glide that suppresses movement reconciliation, and the toilet always glides it back
   * to the tile the visit started from, so the server never sees a teleport.
   */
  restroomSelfSeat(): { sessionId: string; x: number; y: number; driving: boolean } | null {
    const self = this.layer?.self;
    if (!this.layer || !self) return null;
    return {
      sessionId: this.layer.selfSessionId,
      x: self.container.x,
      y: self.container.y,
      driving: this.layer.selfDriving(),
    };
  }

  restroomGlideSelf(from: { x: number; y: number }, to: { x: number; y: number }, ms: number) {
    const snap = this.restroomSelfSeat();
    if (!snap) return;
    this.layer?.scriptedMove(snap.sessionId, from, to, ms);
  }

  restroomSetSeated(seated: boolean) {
    this.layer?.setSelfSitting(seated, true);
  }

  restroomWash() {
    this.layer?.washSelf();
  }

  restroomFaceSelf(dir: number) {
    this.layer?.self?.setFacing(dir);
  }

  restroomPeers() {
    return this.layer?.peersOnChairs() ?? [];
  }

  restroomPlacePeer(sessionId: string, to: { x: number; y: number } | null, ms: number) {
    this.layer?.placePeer(sessionId, to, ms);
  }

  setSelfFishingPhase(phase: FishingPhase) {
    this.layer?.setSelfFishingPhase(phase);
  }

  setSelfFishingPower(power: number) {
    this.layer?.setSelfFishingPower(power);
  }

  /** Forgets the walk under way, and what was to be done at its end. */
  protected endWalk() {
    this.clickToMove.cancel();
    this.pendingWalkCallback = null;
    this.moveMarker?.clearTarget();
  }

  /** Strikes with whatever is in hand; the walk under way ends there. */
  strike(blow: Blow, towards?: number) {
    this.endWalk();
    this.layer?.selfBlow(blow, towards);
  }

  /** The side of the player the mouse is on. */
  private sideOfPointer(): number | undefined {
    const at = this.getSelfPosition();
    if (!at) return undefined;
    const p = this.input.activePointer;
    const to = this.cameras.main.getWorldPoint(p.x, p.y);
    const [dx, dy] = [to.x - at.x, to.y - (at.y - 30)];
    return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
  }

  fishingTip(sessionId?: string) {
    const av = sessionId ? this.layer?.avatars.get(sessionId) : this.layer?.self;
    return av?.fishingTip() ?? null;
  }

  /** `P` and the button on the belly meter. */
  squat(): void {
    this.layer?.toggleSelfPoop();
  }

  /** Task 36 — `E` on a pile: clean exactly that pile; true when something was removed. */
  cleanNearbyPoop(): boolean {
    return this.layer?.tryCleanPoop() ?? false;
  }

  override update(time: number, delta: number) {
    if (!this.layer) return;
    const k = this.keys;
    const blocked = this.isWorldInputBlocked(false);
    const uiState = useUi.getState();
    const caveFloor = useCave.getState().snapshot?.floor ?? 0;
    const suppressed = getSuppressedMoveKeys(
      uiState.skillKeybinds,
      this.scene.key,
      caveFloor,
      skillsAtHand(this.scene.key),
    );
    const moveUp = k.up.isDown || (!suppressed.has('W') && k.w.isDown);
    const moveDown = k.down.isDown || (!suppressed.has('S') && k.s.isDown);
    const moveLeft = k.left.isDown || (!suppressed.has('A') && k.a.isDown);
    const moveRight = k.right.isDown || (!suppressed.has('D') && k.d.isDown);
    const kx = blocked ? 0 : (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
    const ky = blocked ? 0 : (moveDown ? 1 : 0) - (moveUp ? 1 : 0);

    if (this.rightHold.active) {
      if (!this.input.activePointer.rightButtonDown()) {
        this.rightHold.active = false;
        this.rightHold.steering = false;
        this.moveMarker?.clearHoldArrow();
      } else if (!this.rightHold.steering && performance.now() - this.rightHold.startedAt >= 160) {
        this.rightHold.steering = true;
        this.clickToMove.cancel();
        this.moveMarker?.clearTarget();
      }
    }

    let input = { x: 0, y: 0 };
    if (blocked) {
      this.lastTouchMoveInput = { x: 0, y: 0 };
      this.rightHold.active = false;
      this.rightHold.steering = false;
      this.moveMarker?.clearHoldArrow();
      if (this.clickToMove.isActive()) {
        this.clickToMove.cancel();
        this.pendingWalkCallback = null;
        this.moveMarker?.clearTarget();
      }
    } else if (kx !== 0 || ky !== 0) {
      this.lastTouchMoveInput = { x: 0, y: 0 };
      this.rightHold.steering = false;
      this.moveMarker?.clearHoldArrow();
      if (this.clickToMove.isActive()) {
        this.clickToMove.cancel();
        this.pendingWalkCallback = null;
        this.moveMarker?.clearTarget();
      }
      input = { x: kx, y: ky };
    } else if (virtualInput.moveX !== 0 || virtualInput.moveY !== 0) {
      this.rightHold.steering = false;
      this.moveMarker?.clearHoldArrow();
      if (this.clickToMove.isActive()) {
        this.clickToMove.cancel();
        this.pendingWalkCallback = null;
        this.moveMarker?.clearTarget();
      }
      input = directionFromAnalogStick(virtualInput.moveX, virtualInput.moveY, this.lastTouchMoveInput);
      this.lastTouchMoveInput = input;
    } else if (this.rightHold.active && this.rightHold.steering) {
      this.lastTouchMoveInput = { x: 0, y: 0 };
      this.pendingWalkCallback = null;
      const selfPos = this.getSelfPosition();
      if (selfPos) {
        const wp = this.cameras.main.getWorldPoint(this.rightHold.screen.x, this.rightHold.screen.y);
        const dx = wp.x - selfPos.x;
        const dy = wp.y - selfPos.y;
        input = directionFromDelta(dx, dy, 16);
        if (Math.hypot(dx, dy) >= 16) {
          this.moveMarker?.setHoldArrow(selfPos, Math.atan2(dy, dx));
        } else {
          this.moveMarker?.clearHoldArrow();
        }
      }
    } else if (this.clickToMove.isActive()) {
      this.lastTouchMoveInput = { x: 0, y: 0 };
      const selfPos = this.getSelfPosition();
      if (selfPos) {
        const pending = this.pendingWalkCallback;
        if (pending && Math.hypot(selfPos.x - pending.x, selfPos.y - pending.y) <= pending.reachPx) {
          this.clickToMove.cancel();
          this.pendingWalkCallback = null;
          this.moveMarker?.completeArrival({ x: pending.x, y: pending.y });
          pending.run();
        } else {
          const step = this.clickToMove.step(selfPos, delta, this.getLayerWorldConfig().speed);
          input = step.input;
          if (step.status === 'arrived' && step.target) {
            this.moveMarker?.completeArrival(step.target);
            if (pending) {
              this.pendingWalkCallback = null;
              pending.run();
            }
          } else if (step.status === 'cancelled') {
            this.moveMarker?.clearTarget();
            if (pending) {
              this.pendingWalkCallback = null;
              if (
                Math.hypot(selfPos.x - pending.x, selfPos.y - pending.y) <=
                Math.max(pending.reachPx + 48, 160)
              ) {
                pending.run();
              }
            }
          }
        }
      }
    } else {
      this.lastTouchMoveInput = { x: 0, y: 0 };
    }

    this.layer.setInput(input);
    this.layer.blowHeld = this.isStriking();
    this.layer.update(delta, time);
    if (!blocked && kx === 0 && ky === 0 && this.rightHold.active && this.rightHold.steering) {
      const updatedPos = this.getSelfPosition();
      if (updatedPos) {
        const wp = this.cameras.main.getWorldPoint(this.rightHold.screen.x, this.rightHold.screen.y);
        const dx = wp.x - updatedPos.x;
        const dy = wp.y - updatedPos.y;
        if (Math.hypot(dx, dy) >= 16) {
          this.moveMarker?.setHoldArrow(updatedPos, Math.atan2(dy, dx));
        } else {
          this.moveMarker?.clearHoldArrow();
        }
      }
    }
    this.moveMarker?.update(time, delta);
  }
}

export let townFishingController: InWorldFishingController | null = null;
let townSelfPosProvider: (() => { x: number; y: number } | null) | null = null;

const PLAZA_LANTERN_COLORS = [0xfef08a, 0xfbbf24, 0xfdba74, 0xfde68a] as const;
const COMPANY_BLADE_COLORS = [0x34d399, 0x22d3ee, 0xfbbf24, 0x34d399, 0x38bdf8] as const;
const COMPANY_MUG_CENTERS: readonly (readonly [number, number])[] = [
  [147.3, 159],
  [339.3, 159],
];
const DNTU_PETAL_ANCHORS: readonly (readonly [number, number])[] = [
  [27 * TILE, 21.5 * TILE],
  [33 * TILE, 21.5 * TILE],
  [29.5 * TILE, 16.5 * TILE],
  [31.5 * TILE, 18.5 * TILE],
  [26.5 * TILE, 17.0 * TILE],
  [34.0 * TILE, 17.5 * TILE],
  [42 * TILE, 21 * TILE],
  [41 * TILE, 24.5 * TILE],
  [38.5 * TILE, 18.5 * TILE],
  [21 * TILE, 16.5 * TILE],
  [15.5 * TILE, 3 * TILE],
  [21 * TILE, 2.5 * TILE],
  [12.8 * TILE, 13 * TILE],
  [18 * TILE, 27.5 * TILE],
];
const DNTU_PETAL_COLORS = [0xef4444, 0xf43f5e, 0xdc2626, 0xf97316, 0xfca5a5] as const;

function demoEaseOut(u: number): number {
  return 1 - (1 - u) * (1 - u);
}

function demoLerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function isReducedMotionInit(): boolean {
  return (
    useUi.getState().reducedMotion ||
    (typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
}

export function getTownSelfPosition(): { x: number; y: number } {
  return townSelfPosProvider?.() ?? { x: 38 * 32, y: 27 * 32 };
}

export class TownScene extends WorldScene {
  private townLife: TownLifeLayer | null = null;
  private offTownDialogue: (() => void) | null = null;
  private updateTraffic: (() => void) | null = null;
  private ducks = new Map<string, Phaser.GameObjects.Image>();
  private deliveryMarker: Phaser.GameObjects.Container | null = null;
  public fishingController: InWorldFishingController | null = null;
  public remoteFishingControllers = new Map<string, InWorldFishingController>();
  private mythicBossRenderer: InWorldMythicBossRenderer | null = null;
  private exiting = false;
  private dockedBoatContainer: Phaser.GameObjects.Container | null = null;
  private lastBoatModel: string | null = '__init__';
  private lastBarricadeToast = 0;
  private spawnCooldownUntil = 0;
  private windSystem: WindSystem | null = null;
  private precipSystem: PrecipitationSystem | null = null;
  private townActorsBuf: TownActor[] = [];
  private bindUnsubs: Array<() => void> = [];
  private plazaLanternGfx: Phaser.GameObjects.Graphics | null = null;
  private plazaLanterns: Array<{
    x: number;
    y: number;
    bornAt: number;
    duration: number;
    driftX: number;
    riseY: number;
    hue: number;
    phase: number;
  }> = [];
  private plazaRipples: Array<{ x: number; y: number; bornAt: number; duration: number }> = [];
  private lastLanternLaunchAt = 0;
  private hadPlazaLanterns = false;
  private christmasController: TownChristmasController | null = null;
  private dummy: TrainingDummy | null = null;
  private trial: SoulTrial | null = null;

  getChristmasController(): TownChristmasController | null {
    return this.christmasController;
  }

  private spawnPlazaLantern(payload: {
    userId?: string;
    name?: string;
    x?: number;
    y?: number;
    wish?: string;
  }) {
    const now = this.time?.now ?? performance.now();
    const x = typeof payload.x === 'number' && Number.isFinite(payload.x) ? payload.x : 24 * TILE;
    const y = typeof payload.y === 'number' && Number.isFinite(payload.y) ? payload.y : 516;
    if (this.plazaLanterns.length >= 24) this.plazaLanterns.shift();
    this.plazaLanterns.push({
      x,
      y,
      bornAt: now,
      duration: useUi.getState().reducedMotion ? 1600 : 4200,
      driftX: (Math.random() - 0.5) * 28,
      riseY: 82 + Math.random() * 34,
      hue: PLAZA_LANTERN_COLORS[Math.floor(Math.random() * PLAZA_LANTERN_COLORS.length)] ?? 0xfbbf24,
      phase: Math.random() * Math.PI * 2,
    });
    for (let i = 0; i < 2; i++) {
      if (this.plazaRipples.length >= 16) this.plazaRipples.shift();
      this.plazaRipples.push({
        x: 24 * TILE + (Math.random() - 0.5) * 24,
        y: 516 + (Math.random() - 0.5) * 12,
        bornAt: now + i * 220,
        duration: 1300,
      });
    }
  }

  private renderPlazaLanterns(time: number) {
    const g = this.plazaLanternGfx;
    if (!g) return;
    if (this.plazaLanterns.length === 0 && this.plazaRipples.length === 0) {
      if (this.hadPlazaLanterns) {
        g.clear();
        this.hadPlazaLanterns = false;
      }
      return;
    }
    this.hadPlazaLanterns = true;
    g.clear();
    const reduced = useUi.getState().reducedMotion;

    // Expanding crystalline water ripple sparkles in the fountain basin
    for (let i = this.plazaRipples.length - 1; i >= 0; i--) {
      const r = this.plazaRipples[i]!;
      const elapsed = time - r.bornAt;
      if (elapsed < 0) continue;
      if (elapsed >= r.duration) {
        this.plazaRipples.splice(i, 1);
        continue;
      }
      const p = elapsed / r.duration;
      const alpha = (1 - p) * 0.72;
      g.lineStyle(1.2, 0xe0f2fe, alpha);
      g.strokeEllipse(r.x, r.y, 12 + p * 34, 6 + p * 16);
      if (p < 0.5) {
        g.fillStyle(0xffffff, (0.5 - p) * 1.4);
        g.fillRect(Math.round(r.x - 1), Math.round(r.y - 1), 2, 2);
      }
    }

    // Glowing golden floating wish lanterns visible across the whole 20+ player plaza
    for (let i = this.plazaLanterns.length - 1; i >= 0; i--) {
      const l = this.plazaLanterns[i]!;
      const elapsed = time - l.bornAt;
      if (elapsed >= l.duration) {
        this.plazaLanterns.splice(i, 1);
        continue;
      }
      const p = Math.max(0, elapsed / l.duration);
      const fade = p < 0.14 ? p / 0.14 : p > 0.78 ? (1 - p) / 0.22 : 1;
      const sway = reduced ? 0 : Math.sin(time * 0.003 + l.phase) * 7 + l.driftX * p;
      const lx = Math.round(l.x + sway);
      const ly = Math.round(l.y - (reduced ? 18 : p * l.riseY));

      // Outer warm golden radiance halo
      g.fillStyle(0xf59e0b, 0.22 * fade);
      g.fillCircle(lx, ly, 12);
      g.fillStyle(0xfef08a, 0.34 * fade);
      g.fillCircle(lx, ly, 7);
      // Sky lantern paper silhouette
      g.fillStyle(0x9a3412, 0.9 * fade);
      g.fillRoundedRect(lx - 4, ly - 5, 8, 9, 2);
      g.fillStyle(l.hue, 0.95 * fade);
      g.fillRoundedRect(lx - 3, ly - 4, 6, 7, 1);
      // Incandescent lantern flame core
      g.fillStyle(0xffffff, 0.95 * fade);
      g.fillRect(lx - 1, ly, 2, 2);
      // Trailing sparkle dust
      if (!reduced) {
        g.fillStyle(0xfef08a, 0.65 * fade);
        g.fillRect(lx + ((i % 2) * 2 - 1), ly + 6 + (Math.floor(time / 120) % 4), 1, 1);
      }
    }
  }

  override preload() {
    super.preload();
    preloadBoatTextures(this);
    preloadToilet(this);
  }
  /** Task 35 — the town's public restroom (a small house with two stalls). */
  private restroom: ToiletSystem | null = null;

  private notifyBarricade() {
    const now = Date.now();
    if (now - this.lastBarricadeToast < 4000) return;
    this.lastBarricadeToast = now;
    play('pop');
    useUi.getState().toast({
      kind: 'info',
      title: '🚧 Cầu Hóa An (Hướng Bình Dương)',
      body: 'Cầu Hóa An hướng đi Bình Dương đang thi công mở rộng và sẽ thông xe trong bản cập nhật kế tiếp! Hãy bước sang bến thuyền bên hông cầu để lái thuyền ra Sông Đồng Nai.',
    });
  }

  constructor() {
    super('town');
  }

  override create() {
    this.exiting = false;
    this.lastBoatModel = '__init__';
    this.lastBarricadeToast = 0;
    this.hadPlazaLanterns = false;
    this.spawnCooldownUntil = Date.now() + 1200;
    super.create();
  }

  getSelfPos(): { x: number; y: number } | null {
    if (!this.layer?.self) return null;
    return { x: this.layer.self.container.x, y: this.layer.self.container.y };
  }

  setSelfFishing(isFishing: boolean, facingDir?: number) {
    this.layer?.setSelfFishing(isFishing, facingDir);
  }

  override setSelfHeldFish(heldFish: { speciesId: string; sizeCm: number } | null) {
    this.layer?.setSelfHeldFish(heldFish);
  }

  saySelf(text: string) {
    this.layer?.saySelf(text);
  }

  private syncDockedBoat() {
    if (!this.dockedBoatContainer) return;
    if (!this.layer?.self) return;
    const myAppearance = this.layer?.self?.appearance;
    const boatId = myAppearance?.boat ? normalizeBoatId(myAppearance.boat) : null;
    if (boatId === this.lastBoatModel) return;
    this.lastBoatModel = boatId;

    this.dockedBoatContainer.removeAll(true);
    if (!boatId) {
      this.dockedBoatContainer.setVisible(false);
      return;
    }

    this.dockedBoatContainer.setVisible(true);
    const { h, originX, originY, scale } = boatFrame(boatId);
    const hull = this.add
      .image(0, 0, ensureBoatTexture(this, boatId, 1))
      .setOrigin(originX, originY)
      .setScale(scale);
    this.dockedBoatContainer.add(hull);

    const txt = this.add
      .text(0, -h * 0.34, '⛵ Lên Thuyền (E)', {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#38bdf8',
        backgroundColor: 'rgba(15, 23, 42, 0.9)',
        padding: { x: 6, y: 2 },
        resolution: 2,
      })
      .setOrigin(0.5);
    this.dockedBoatContainer.add(txt);
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    const actors = (net.room?.state as { townActors?: { values(): IterableIterator<TownActor> } } | undefined)
      ?.townActors;
    this.townActorsBuf.length = 0;
    if (actors) {
      for (const a of actors.values()) this.townActorsBuf.push(a);
    }
    this.townLife?.update(this.townActorsBuf, time, delta, useUi.getState().weather);
    this.updateTraffic?.();
    this.syncDockedBoat();
    this.fishingController?.update(time, delta);
    this.remoteFishingControllers.forEach((ctrl) => ctrl.update(time, delta));
    const activeBoss = (net.room?.state as { mythicBoss?: RoomMythicBossSnapshot } | undefined)?.mythicBoss;
    this.mythicBossRenderer?.update(activeBoss, time, delta);
    this.windSystem?.update(time, delta);
    this.precipSystem?.update(time, delta);
    this.christmasController?.update(time, delta, useUi.getState().weather);
    this.dummy?.attach(this.layer);
    this.dummy?.update(time);
    this.trial?.attach(this.layer);
    this.trial?.update(time);
    this.renderPlazaLanterns(time);
    updateAtmosphere(this, time, delta);
    const dockBoat =
      this.lastBoatModel &&
      this.dockedBoatContainer?.visible &&
      this.dockedBoatContainer?.list[0] instanceof Phaser.GameObjects.Image
        ? (this.dockedBoatContainer.list[0] as Phaser.GameObjects.Image)
        : undefined;
    if (dockBoat && this.dockedBoatContainer && this.lastBoatModel) {
      const ui = useUi.getState();
      const pose = boatPose(
        time,
        this.dockedBoatContainer.x,
        this.dockedBoatContainer.y,
        this.lastBoatModel,
        1,
        false,
        ui.weather.windSpeedKmh * 0.35,
        ui.reducedMotion,
      );
      dockBoat.setY(pose.heave).setRotation(pose.roll);
    }
  }

  protected worldSize() {
    return { width: MAP_WIDTH, height: MAP_HEIGHT };
  }

  protected blockers() {
    return BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'town';
  }

  protected buildWorld() {
    buildDetailedTown(this);
    this.townLife = new TownLifeLayer(this, () => this.getSelfPos(), {
      keyTaken: () => Boolean(this.layer?.nearestPoop()),
      talk: (id) => net.room?.send('town:talk', { id }),
      pickUpCat: (id) => net.room?.send('town:cat:pickup', { id }),
      putDownCat: (id, pos) => net.room?.send('town:cat:putdown', { id, ...pos }),
    });
    this.add
      .text(1440, 308, 'HANG NGỌC →', {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#fff3c9',
        backgroundColor: '#32423c',
        padding: { x: 8, y: 6 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(1200);
    const offCave = net.onRoomMessage('cave:travel', () => {
      if (useUi.getState().room.kind === 'town') void net.goCave();
    });
    bindSceneCleanup(this, offCave);
    this.updateTraffic = createTraffic(
      this,
      () => (net.room?.state as { serverTime?: number } | undefined)?.serverTime ?? 0,
    );
    if (!this.textures.exists('duck')) this.textures.addCanvas('duck', duckGrid().toCanvas(2));
    // water shimmer (skipped under reducedMotion & graphicsQuality === 'performance')
    if (!isReducedMotionInit()) {
      const shimmer = this.add.graphics().setDepth(-9);
      let tt = 0;
      let shimmerCleared = true;
      this.time.addEvent({
        loop: true,
        delay: 120,
        callback: () => {
          const ui = useUi.getState();
          if (ui.reducedMotion || ui.graphicsQuality === 'performance') {
            if (!shimmerCleared) {
              shimmer.clear();
              shimmerCleared = true;
            }
            return;
          }
          shimmerCleared = false;
          tt++;
          shimmer.clear();
          shimmer.fillStyle(0xd6f1fa, 0.7);
          for (let i = 0; i < 14; i++) {
            const x = 35 * TILE + ((i * 97 + tt * 3) % (13 * TILE));
            const y = 20 * TILE + 10 + ((i * 53) % (11 * TILE));
            if (x > 38 * TILE - 4 && x < 40 * TILE + 4) continue;
            shimmer.fillRect(x, y, 5, 1);
          }
        },
      });
    }

    setupTownLighting(this);
    setupTownParticles(this);

    this.windSystem = new WindSystem(this);
    this.windSystem.init();

    this.precipSystem = new PrecipitationSystem(this);
    this.precipSystem.init();

    this.christmasController = new TownChristmasController(this);
    this.christmasController.update(this.time.now, 16, useUi.getState().weather);
    this.dummy = new TrainingDummy(this);
    if (TEST_TOOLS) this.dummy.trial = this.trial = new SoulTrial(this, this.dummy);

    this.fishingController = new InWorldFishingController(this);
    townFishingController = this.fishingController;
    this.mythicBossRenderer = new InWorldMythicBossRenderer(this);
    if (!useUi.getState().shadowTierConfig) {
      void api<Record<FishShadowTier, ShadowTierInfo>>('/activities/fishing/shadow-tiers')
        .then((cfg) => useUi.getState().setShadowTierConfig(cfg))
        .catch(() => undefined);
    }
    townSelfPosProvider = () => this.getSelfPos();

    // QA-only telemetry: with `?qa-probe=1` in the URL the town scene exposes the local avatar's
    // world position for automated Playwright audits. Not in what players get.
    if (TEST_TOOLS && window.location.search.includes('qa-probe')) {
      (window as unknown as { __cozyQA?: unknown }).__cozyQA = {
        getSelfPos: () => this.getSelfPos(),
        getZone: () => this.lastZone,
        dumpAvatars: () => {
          const layer = this.layer;
          if (!layer) return null;
          return [...layer.avatars.values()].map((av) => ({
            userId: av.userId,
            build: av.person.build,
            clip: String(av.sprite?.anims?.currentAnim?.key ?? '').replace(/^.*#/, ''),
            frame: String(av.sprite?.frame?.name ?? ''),
            isFishing: av.isFishing,
            sitting: av.sitting,
            vehicle: av.vehicle,
            combatOn: av.combat,
            riding: Boolean(av.boatSprite),
            isSelf: av === layer.self,
          }));
        },
        dumpSelf: () => {
          const self = this.layer?.self ?? null;
          if (!self) return null;
          const sprite = self.sprite as Phaser.GameObjects.Sprite;
          const tex = sprite.texture ? this.textures.get(sprite.texture.key) : null;
          const source = tex?.source?.[0] as { width: number; height: number } | undefined;
          const out: Record<string, unknown> = {
            spriteTexture: sprite.texture?.key ?? null,
            frameName: String(sprite.frame?.name ?? ''),
            anim: sprite.anims?.currentAnim?.key ?? null,
            playing: Boolean(sprite.anims?.isPlaying),
            visible: sprite.visible,
            alpha: sprite.alpha,
            x: sprite.x,
            y: sprite.y,
            scale: sprite.scale,
            texSourceW: source?.width ?? null,
            texSourceH: source?.height ?? null,
            frameW: (sprite.frame as unknown as { width: number })?.width ?? null,
            frameH: (sprite.frame as unknown as { height: number })?.height ?? null,
            spriteY: sprite.y,
            spriteOriginX: sprite.originX,
            spriteOriginY: sprite.originY,
            visibleWidth: sprite.displayWidth,
            visibleHeight: sprite.displayHeight,
          };
          // Task 65 probe: enumerate the avatar container's children so pixel-visual bugs from a
          // mis-scaled child object (e.g. a floating tool sprite) can be pinned in QA runs.
          const container = self.container as unknown as {
            list?: Array<Record<string, unknown> & { type: string }>; // Phaser children array
          } | null;
          if (container?.list) {
            out.children = container.list.map((c) => ({
              type: c.type,
              tex: (c as unknown as { texture?: { key: string } }).texture?.key
                ? String((c as unknown as { texture?: { key: string } }).texture?.key).slice(0, 70)
                : null,
              frame: String((c as unknown as { frame?: { name?: string } }).frame?.name ?? ''),
              visible: c.visible as boolean,
              alpha: c.alpha as number,
              scale: (c as unknown as { scaleX?: number }).scaleX ?? null,
              w: (c as unknown as { width?: number }).width ?? null,
              h: (c as unknown as { height?: number }).height ?? null,
              ox: (c as unknown as { originX?: number }).originX ?? null,
              oy:
                c.type === 'Image' || c.type === 'Sprite'
                  ? ((c as unknown as { originY?: number }).originY ?? null)
                  : null,
              x: c.x as number,
              y: c.y as number,
            }));
          }
          return out;
        },
        // Task 65 probe: export a baked avatar canvas so QA can pixel-inspect the atlas frames.
        dumpTexture: (key: string) => {
          const tex = this.textures.get(key);
          const src = tex?.source?.[0] as unknown as
            { image?: HTMLCanvasElement | HTMLImageElement } | undefined;
          const img = src?.image;
          if (!(img instanceof HTMLCanvasElement)) return null;
          return { w: img.width, h: img.height, url: img.toDataURL('image/png') };
        },
        dumpBig: () =>
          this.children.list
            .filter(
              (c) =>
                (c as Phaser.GameObjects.Rectangle).width >= 100 ||
                (c as Phaser.GameObjects.Image).width >= 100,
            )
            .map((c) => ({
              type: c.type,
              name: c.name || null,
              w: (c as unknown as { width: number }).width,
              h: (c as unknown as { height: number }).height,
              x: (c as unknown as { x: number }).x,
              y: (c as unknown as { y: number }).y,
              alpha: (c as unknown as { alpha: number }).alpha,
              visible: (c as unknown as { visible: boolean }).visible,
              tex: (c as unknown as { texture?: { key: string } }).texture?.key ?? null,
              frame: (c as unknown as { frame?: { name: string } }).frame?.name ?? null,
              scale: (c as unknown as { scale: number }).scale,
              fillColor: (c as unknown as { fillColor?: number }).fillColor ?? null,
            })),
      };
    }

    // The public restroom beside the martial hall.
    this.restroom = new ToiletSystem(this, TOWN_RESTROOM);

    // Boat Slip docking visual at east pier edge (t(39, 27))
    const slipX = 40.5 * TILE;
    const slipY = 27.5 * TILE;

    const pontoon = this.add.graphics().setDepth(slipY - 4);
    pontoon.fillStyle(0x1e293b, 0.9).fillRect(39.8 * TILE, 26.5 * TILE, 14, 38);
    pontoon.fillStyle(0x0284c7, 0.95).fillRect(40.0 * TILE, 26.5 * TILE, 10, 36);
    pontoon.fillStyle(0x38bdf8, 1.0).fillRect(40.2 * TILE, 26.5 * TILE, 2, 36);

    // The pier click zone and E-key range stay at their existing coordinates;
    // move the enlarged boat prop out over open water so it clears Cầu Hóa An.
    const dockVisualOffsetX = 3 * TILE;
    const dockedBoatContainer = this.add.container(slipX + 16 + dockVisualOffsetX, slipY).setDepth(slipY);
    this.dockedBoatContainer = dockedBoatContainer;
    this.updateTraffic?.();
    this.syncDockedBoat();

    const dockHit = this.add
      .zone(slipX + 8, slipY, 64, 60)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    const embarkBoat = () => {
      if (this.exiting) return;
      const myAppearance = this.layer?.self?.appearance;
      const boatId = myAppearance?.boat ? normalizeBoatId(myAppearance.boat) : null;
      if (!boatId) {
        play('pop');
        useUi.getState().toast({
          kind: 'info',
          title: '⛵ Cần có thuyền để ra khơi',
          body: 'Hãy ghé Tiệm Ngư Cụ Bác Ba ở phía tây bến tàu để chọn mua và trang bị một chiếc thuyền nhé!',
        });
        useUi.getState().setPanel('shop-rods');
        return;
      }
      play('pop');
      this.exiting = true;
      void net.goOcean();
    };
    onPrimaryPointerDown(dockHit, embarkBoat);
    dockedBoatContainer.setSize(56, 52).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(dockedBoatContainer, embarkBoat);

    // Interactive Cầu Hóa An -> Bình Dương construction barricade
    const barrierX = 39 * TILE;
    const barrierY = PIER.y + PIER.h - 16;
    const barHit = this.add
      .zone(barrierX, barrierY, PIER.w + 16, 36)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(barHit, () => this.notifyBarricade());

    // 20-Player Central Plaza Fountain Wish Lanterns (click fountain or press E nearby!)
    this.plazaLanternGfx = this.add.graphics().setDepth(1850);
    const plazaWishes = [
      'Bình an & may mắn cho Biên Hòa ✨',
      'Gặp thêm nhiều bạn mới vui vẻ 🏮',
      'Hôm nay câu được Cá Thần 🐟✨',
      'Vạn sự hanh thông · Chill mỗi ngày 💛',
    ];
    const launchPlazaLantern = () => {
      const now = Date.now();
      if (now - this.lastLanternLaunchAt < 1200) return;
      this.lastLanternLaunchAt = now;
      play('coin');
      const wish = plazaWishes[Math.floor(Math.random() * plazaWishes.length)]!;
      if (net.isConnected() && net.room?.name === 'town') {
        net.send('town:plaza:lantern', { wish });
      } else {
        this.spawnPlazaLantern({ name: 'Bạn', x: 24 * TILE, y: 516, wish });
      }
      useUi.getState().toast({
        kind: 'reward',
        title: '🏮 Đèn Hoa Đăng Quảng Trường',
        body: `Bạn vừa thả một chiếc đèn ước nguyện: “${wish}”`,
      });
    };
    const fountainHit = this.add
      .zone(24 * TILE, 516, 82, 62)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(fountainHit, launchPlazaLantern);

    const onKey = (event: KeyboardEvent) => {
      const ui = useUi.getState();
      if (
        event.repeat ||
        typing() ||
        ui.panel ||
        ui.activity ||
        ui.activeDialogue ||
        restroomBusy() ||
        document.querySelector('.backdrop')
      )
        return;
      if (event.key.toLowerCase() !== 'e' || this.exiting || !this.layer?.self) return;
      // Task 36: cleaning a pile underfoot wins over boarding/fishing/interacting.
      if (this.cleanNearbyPoop()) return;
      const { x, y } = this.layer.self.container;
      // Task 61 — the pier splits BY FEET, matching the HUD's `[E]` label exactly: only standing
      // on the southern berth half (y >= 26 * TILE) offers the boat; the fishing stretch (y < 26 * TILE)
      // must never hijack E into the tackle shop, even inside the berth's old proximity circle.
      if (y >= 26 * TILE && Math.hypot(x - 39.5 * TILE, y - 27.5 * TILE) <= 3.5 * TILE) {
        embarkBoat();
      } else if (Math.hypot(x - barrierX, y - barrierY) <= 3.0 * TILE) {
        this.notifyBarricade();
      } else if (Math.hypot(x - 24 * TILE, y - 17 * TILE) <= 3.2 * TILE) {
        if (this.christmasController?.isActive()) {
          this.christmasController.celebrateChristmasTree();
        } else {
          launchPlazaLantern();
        }
      }
    };
    window.addEventListener('keydown', onKey);

    this.unsubscribe = useUi.subscribe((s, prev) => {
      if (s.delivery !== prev.delivery) this.drawDeliveryMarker();
    });
    bindSceneCleanup(this, () => {
      this.offTownDialogue?.();
      this.offTownDialogue = null;
      for (const unsub of this.bindUnsubs) unsub();
      this.bindUnsubs = [];
      this.townLife?.destroy();
      this.townLife = null;
      this.updateTraffic = null;
      window.removeEventListener('keydown', onKey);
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.fishingController?.cleanup();
      this.fishingController = null;
      this.remoteFishingControllers.forEach((ctrl) => ctrl.cleanup());
      this.remoteFishingControllers.clear();
      this.mythicBossRenderer?.destroy();
      this.mythicBossRenderer = null;
      if (townFishingController === null || townFishingController.getScene() === this) {
        townFishingController = null;
      }
      townSelfPosProvider = null;
      this.restroom?.destroy();
      this.restroom = null;
      this.windSystem?.cleanup();
      this.windSystem = null;
      this.precipSystem?.cleanup();
      this.precipSystem = null;
      this.christmasController?.destroy();
      this.christmasController = null;
      this.trial?.destroy();
      this.trial = null;
      this.dummy?.destroy();
      this.dummy = null;
      this.plazaLanternGfx?.destroy();
      this.plazaLanternGfx = null;
      this.plazaLanterns = [];
      this.plazaRipples = [];
      this.hadPlazaLanterns = false;
      cleanupAtmosphere();
    });
    this.drawDeliveryMarker();
  }

  private unsubscribe: (() => void) | null = null;

  private drawDeliveryMarker() {
    this.deliveryMarker?.destroy();
    this.deliveryMarker = null;
    const job = useUi.getState().delivery;
    if (!job) return;
    const z = ZONES.find((x) => x.id === job.destination)!;
    const g = this.add.graphics();
    g.lineStyle(2, 0xe0735b, 1).strokeRoundedRect(z.rect.x, z.rect.y, z.rect.w, z.rect.h, 6);
    g.fillStyle(0xe0735b, 0.15).fillRoundedRect(z.rect.x, z.rect.y, z.rect.w, z.rect.h, 6);
    const arrow = this.add
      .text(z.rect.x + z.rect.w / 2, z.rect.y - 4, '▼', { fontSize: '16px', color: '#e0735b', resolution: 2 })
      .setOrigin(0.5, 1);
    this.deliveryMarker = this.add.container(0, 0, [g, arrow]).setDepth(5000);
    if (!useUi.getState().reducedMotion)
      this.tweens.add({ targets: arrow, y: arrow.y - 6, yoyo: true, repeat: -1, duration: 500 });
  }

  protected override onBind(room: Room) {
    this.offTownDialogue?.();
    this.offTownDialogue = room.onMessage('town:dialogue', (reply: { name: string; text: string }) => {
      this.townLife?.dialogue(reply);
      const vendorId = findStreetVendorNpcIdByName(reply.name);
      useUi.getState().openNpcDialogue(vendorId, { pages: [reply.text] });
    });
    for (const unsub of this.bindUnsubs) unsub();
    this.bindUnsubs = [];
    const $ = getStateCallbacks(room);
    if ($) {
      type DuckMap = {
        onAdd: (cb: (d: { x: number; y: number }, k: string) => void, i?: boolean) => void;
        onRemove: (cb: (d: unknown, k: string) => void) => void;
      };
      const root = $(room.state as never) as unknown as {
        listen: (k: string, cb: (v: unknown) => void, immediate?: boolean) => () => void;
      };
      const offEvent = root.listen(
        'event',
        (ev) => {
          this.ducks.forEach((d) => d.destroy());
          this.ducks.clear();
          if (!ev) return;
          const ducks = ($(ev as never) as unknown as { ducks: DuckMap }).ducks;
          ducks.onAdd((d, id) => {
            const img = this.add.image(d.x, d.y, 'duck').setOrigin(0.5, 1).setDepth(d.y);
            if (!useUi.getState().reducedMotion)
              this.tweens.add({
                targets: img,
                y: d.y - 4,
                yoyo: true,
                repeat: -1,
                duration: 600,
                delay: Math.random() * 400,
              });
            this.ducks.set(id, img);
          }, true);
          ducks.onRemove((_d, id) => {
            const img = this.ducks.get(id);
            if (!img) return;
            play('duck');
            const reducedMotion =
              useUi.getState().reducedMotion ||
              (typeof window !== 'undefined' &&
                window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
            if (reducedMotion) {
              img.destroy();
            } else {
              this.tweens.add({
                targets: img,
                alpha: 0,
                y: img.y - 20,
                duration: 250,
                onComplete: () => img.destroy(),
              });
            }
            this.ducks.delete(id);
          });
        },
        true,
      );
      if (typeof offEvent === 'function') this.bindUnsubs.push(offEvent);
    }

    // Sync remote player fishing visuals across all town players
    this.bindUnsubs.push(
      room.onMessage(
        'fishing:remote_cast',
        (msg: {
          sessionId: string;
          selfX: number;
          selfY: number;
          waterX?: number;
          waterY?: number;
          facingDir?: number;
          castPowerRatio?: number;
          shadowTier?: FishShadowTier;
          customShadow?: ShadowTierOverride | null;
          archetype?: FishArchetype;
          fakeoutIndices?: number[];
          biteInMs?: number;
          shadowDelayMs?: number;
          equippedRodId?: string;
          nibbleCount?: number;
          nibbleTimes?: number[];
          nibbleOffsetsMs?: number[];
          nibbleOrbitTurns?: number[];
        }) => {
          if (!msg?.sessionId) return;
          this.remoteFishingControllers.get(msg.sessionId)?.cleanup();
          const ctrl = new InWorldFishingController(this, { sessionId: msg.sessionId });
          this.remoteFishingControllers.set(msg.sessionId, ctrl);

          const equippedRod = FISHING_RODS[msg.equippedRodId ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;
          ctrl.startCast({
            selfX: msg.selfX,
            selfY: msg.selfY,
            waterX: msg.waterX,
            waterY: msg.waterY,
            facingDir: msg.facingDir,
            castPowerRatio: msg.castPowerRatio,
            shadowTier: msg.shadowTier ?? 1,
            customShadow: msg.customShadow ?? null,
            archetype: msg.archetype,
            fakeoutIndices: msg.fakeoutIndices,
            nibbleCount: msg.nibbleCount ?? 5,
            nibbleTimes:
              msg.nibbleOffsetsMs?.map((offsetMs) => Date.now() + offsetMs) ?? msg.nibbleTimes ?? [],
            nibbleOrbitTurns: msg.nibbleOrbitTurns,
            biteInMs: msg.biteInMs ?? 15000,
            shadowDelayMs: msg.shadowDelayMs ?? 8000,
            equippedRod,
          });
          const av = this.layer?.avatars.get(msg.sessionId);
          if (av) {
            if (msg.facingDir !== undefined) av.setFacing(msg.facingDir);
            av.setAppearance({ ...av.appearance, isFishing: true });
            // The one-shot cast plays first, then the avatar holds the waiting pose.
            av.setFishingPhase('cast', true);
          }
        },
      ),
    );

    this.bindUnsubs.push(
      room.onMessage('mythic_fish:announcement', (msg: { kind?: string; text?: string }) => {
        if (!msg?.text) return;
        play(msg.kind === 'caught' ? 'coin' : 'bite');
        useUi.getState().toast({
          kind: msg.kind === 'caught' ? 'reward' : 'info',
          title: msg.kind === 'caught' ? '👑 KỲ TÍCH CÁ THẦN' : '🌊 SỰ KIỆN CÁ THẦN LIVE',
          body: msg.text,
        });
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_nibble', (msg: { sessionId: string; nibbleIndex?: number }) => {
        if (!msg?.sessionId) return;
        this.remoteFishingControllers.get(msg.sessionId)?.triggerRemoteNibble(msg.nibbleIndex ?? 0);
        this.layer?.avatars.get(msg.sessionId)?.setFishingPhase('nibble', true);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_bite', (msg: { sessionId: string }) => {
        if (!msg?.sessionId) return;
        this.remoteFishingControllers.get(msg.sessionId)?.triggerRemoteBite();
        this.layer?.avatars.get(msg.sessionId)?.setFishingPhase('bite', true);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_stop', (msg: { sessionId: string }) => {
        if (!msg?.sessionId) return;
        const ctrl = this.remoteFishingControllers.get(msg.sessionId);
        if (ctrl) {
          ctrl.cleanup();
          this.remoteFishingControllers.delete(msg.sessionId);
        }
        this.layer?.stopAngler(msg.sessionId);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_pose', (msg: { sessionId: string; pose?: string; dir?: number }) => {
        if (!msg?.sessionId) return;
        this.layer?.showAngler(msg.sessionId, msg.pose, msg.dir);
        // A catch or a loss ends the line in the water.
        if (msg.pose !== 'land' && msg.pose !== 'miss') return;
        this.remoteFishingControllers.get(msg.sessionId)?.cleanup();
        this.remoteFishingControllers.delete(msg.sessionId);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage(
        'town:plaza:lantern',
        (msg: { userId?: string; name?: string; x?: number; y?: number; wish?: string }) => {
          if (!msg) return;
          this.spawnPlazaLantern(msg);
        },
      ),
    );
  }

  private lastZone: string | null = null;
  protected override onSelfMove(x: number, y: number) {
    if (
      !this.exiting &&
      Date.now() >= this.spawnCooldownUntil &&
      x > 1378 &&
      x < 1416 &&
      y > 520 &&
      y < 562
    ) {
      this.spawnCooldownUntil = Date.now() + 1500;
      net.goMartial();
    }
    if (!this.exiting && Date.now() >= this.spawnCooldownUntil && x >= 46.5 * TILE && y >= 320 && y <= 384) {
      this.spawnCooldownUntil = Date.now() + 1200;
      net.send('cave:travel', {});
    }
    const zone = zoneAt(x, y);
    if (zone !== this.lastZone) {
      this.lastZone = zone;
      useUi.getState().setZone(zone);
      if (!this.exiting && Date.now() >= this.spawnCooldownUntil && zone === 'farm_gate') {
        const myId = useUi.getState().myUserId;
        if (myId) {
          this.exiting = true;
          play('pop');
          const currentVehicle = this.layer?.self?.vehicle;
          void net.goFarm(myId, 'Trang Trại Cá Nhân', undefined, currentVehicle);
        }
      }
    }
    // Task 61 — the pier splits into two halves: the bridge stretch over water (y < 26 * TILE)
    // is for fishing, while the southern tip (y >= 26 * TILE, right by OCEAN_RETURN_SPAWN) is the
    // boat berth. Published per step so the HUD's `[E]` label and the E-key agree with the feet.
    const pierBerth = zone === 'pier' && y >= 26 * TILE;
    if (useUi.getState().pierBerth !== pierBerth) useUi.getState().setPierBerth(pierBerth);

    if (!this.exiting && x >= 38.5 * TILE && y >= 25.5 * TILE && y <= 30 * TILE) {
      const myAppearance = this.layer?.self?.appearance;
      const boatId = myAppearance?.boat ? normalizeBoatId(myAppearance.boat) : null;
      if (boatId && x >= 39.3 * TILE) {
        this.exiting = true;
        play('pop');
        void net.goOcean();
      }
    }

    if (y >= 28.5 * TILE && x >= 37.5 * TILE && x < 39.3 * TILE) {
      this.notifyBarricade();
    }
  }
}

export interface EditorObject {
  itemId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  sprite: string;
  size: { w: number; h: number };
}

type ApartmentPartyMode = 'none' | 'chill' | 'disco' | 'rooftop';
type ApartmentPartyAction = 'toast' | 'cheer' | 'confetti';

const LIGHT_ITEM_TINTS: Record<string, { tint: number; scale: number; alpha: number }> = {
  furn_lamp: { tint: 0xffd680, scale: 1.35, alpha: 0.24 },
  furn_mushroom: { tint: 0xf9a8d4, scale: 1.25, alpha: 0.24 },
  furn_tv: { tint: 0x93c5fd, scale: 1.3, alpha: 0.18 },
  furn_aquarium: { tint: 0x38bdf8, scale: 1.45, alpha: 0.24 },
  furn_arcade_machine: { tint: 0xc084fc, scale: 1.35, alpha: 0.22 },
  furn_desk: { tint: 0xa5b4fc, scale: 1.2, alpha: 0.16 },
};

export class ApartmentScene extends WorldScene {
  private floor: Phaser.GameObjects.Image | null = null;
  private backdropFrame: Phaser.GameObjects.Graphics | null = null;
  private backdropLabel: Phaser.GameObjects.Text | null = null;
  private furnitureShadows: Phaser.GameObjects.Graphics | null = null;
  private furniture: Phaser.GameObjects.Image[] = [];
  private lightPools: Phaser.GameObjects.Image[] = [];
  private grid: Phaser.GameObjects.Graphics | null = null;
  private ghost: Phaser.GameObjects.Image | null = null;
  private furnitureBlockers: Rect[] = [];
  private roomGlow: Phaser.GameObjects.Image | null = null;
  private placementMarker: Phaser.GameObjects.Graphics | null = null;
  private editorHeight = 230;
  private partyGfx: Phaser.GameObjects.Graphics | null = null;
  private partyMode: ApartmentPartyMode = 'none';
  private partyHearts = 0;
  private partyParticles: Array<{
    kind: ApartmentPartyAction;
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: number;
    size: number;
    bornAt: number;
    duration: number;
    phase: number;
  }> = [];
  private bindUnsubs: Array<() => void> = [];
  private hadPartyGlow = false;
  private lastPartyReducedMode: ApartmentPartyMode | null = null;

  constructor() {
    super('apartment');
  }

  protected worldSize() {
    return { width: APARTMENT_COLS * APT_TILE, height: APARTMENT_ROWS * APT_TILE };
  }

  protected override fitCamera() {
    const view = viewOf(this);
    const cam = this.cameras.main;
    cam.setBackgroundColor('#171923');
    const width = APARTMENT_COLS * APT_TILE + APT_ART_SIDE * 2;
    const height = APARTMENT_ROWS * APT_TILE + APT_ART_TOP + 16;
    const editorSpace = useUi.getState().editingApartment ? this.editorHeight : 0;
    const availableHeight = Math.max(180, view.height - editorSpace - 16);
    const zoom = Math.max(
      1,
      Math.min(3, Math.floor(Math.min((view.width - 48) / width, availableHeight / height))),
    );
    cam.stopFollow();
    cam.setZoom(zoom * view.density);
    const vw = view.width / zoom,
      vh = view.height / zoom;
    // Fixed room view keeps all placement cells visible above the editor toolbar.
    cam.setBounds(
      -APT_ART_SIDE - Math.max(0, (vw - width) / 2),
      -APT_ART_TOP - Math.max(0, (vh - height) / 2) + editorSpace / (2 * zoom),
      Math.max(width, vw),
      Math.max(height, vh),
    );
    cam.centerOn(
      (APARTMENT_COLS * APT_TILE) / 2,
      (APARTMENT_ROWS * APT_TILE - APT_ART_TOP + 16) / 2 + editorSpace / (2 * zoom),
    );
  }

  protected blockers() {
    return [t(0, 0, APARTMENT_COLS, 1), ...this.furnitureBlockers];
  }

  protected matchesRoom(room: Room) {
    return room.name === 'apartment';
  }

  private drawArchitecturalBackdrop() {
    this.backdropFrame?.destroy();
    this.backdropLabel?.destroy();
    const g = this.add.graphics().setDepth(-15);
    this.backdropFrame = g;

    const shellLeft = -APT_ART_SIDE; // -12
    const shellTop = -APT_ART_TOP; // -48
    const shellW = APARTMENT_COLS * APT_TILE + APT_ART_SIDE * 2; // 408
    const shellH = APARTMENT_ROWS * APT_TILE + APT_ART_TOP + 16; // 352

    // Subtle dark-slate blueprint drafting grid surrounding the cutaway shell
    g.lineStyle(1, 0x94a3b8, 0.045);
    for (let x = -480; x <= 880; x += 32) {
      g.lineBetween(x, -300, x, 640);
    }
    for (let y = -300; y <= 640; y += 32) {
      g.lineBetween(-480, y, 880, y);
    }

    // Outer recessed floorplan mat & soft multi-layer cutaway ambient drop shadow (tight vertical fit for 1280x720!)
    g.fillStyle(0x0b0d14, 0.65);
    g.fillRoundedRect(shellLeft - 12, shellTop - 4, shellW + 24, shellH + 8, 6);
    g.fillStyle(0x111521, 0.92);
    g.fillRoundedRect(shellLeft - 7, shellTop - 3, shellW + 14, shellH + 6, 4);
    g.lineStyle(1, 0x64748b, 0.34);
    g.strokeRoundedRect(shellLeft - 7, shellTop - 3, shellW + 14, shellH + 6, 4);

    // Crisp warm brass corner registration ticks fully visible inside every desktop viewport
    g.lineStyle(1.5, 0xd4a654, 0.58);
    const l = shellLeft - 7;
    const r = shellLeft + shellW + 7;
    const topY = shellTop - 3;
    const botY = shellTop + shellH + 3;
    const tick = 11;
    g.lineBetween(l, topY, l + tick, topY);
    g.lineBetween(l, topY, l, topY + tick);
    g.lineBetween(r - tick, topY, r, topY);
    g.lineBetween(r, topY, r, topY + tick);
    g.lineBetween(l, botY, l + tick, botY);
    g.lineBetween(l, botY - tick, l, botY);
    g.lineBetween(r - tick, botY, r, botY);
    g.lineBetween(r, botY - tick, r, botY);

    // Architectural blueprint dimension guide lines in left & right side margins
    g.lineStyle(1, 0x94a3b8, 0.16);
    g.lineBetween(l - 14, topY + 12, l - 14, botY - 12);
    g.lineBetween(l - 18, topY + 12, l - 10, topY + 12);
    g.lineBetween(l - 18, botY - 12, l - 10, botY - 12);
    g.lineBetween(r + 14, topY + 12, r + 14, botY - 12);
    g.lineBetween(r + 10, topY + 12, r + 18, topY + 12);
    g.lineBetween(r + 10, botY - 12, r + 18, botY - 12);

    // Subtle elevation floorplan stamp cleanly positioned in the right blueprint margin (never clipped at 1280x720!)
    this.backdropLabel = this.add
      .text(r + 28, shellTop + shellH / 2, 'BCONS PLAZA\nBIÊN HÒA\n12 × 9M', {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '6.5px',
        fontStyle: 'bold',
        color: '#94a3b8',
        align: 'left',
        lineSpacing: 4,
        resolution: 3,
      })
      .setOrigin(0, 0.5)
      .setAlpha(0.45)
      .setDepth(-14);
  }

  private spawnPartyBurst(action: ApartmentPartyAction) {
    const now = this.time?.now ?? performance.now();
    const roomW = APARTMENT_COLS * APT_TILE;
    const roomH = APARTMENT_ROWS * APT_TILE;
    const reduced = useUi.getState().reducedMotion;
    const count = action === 'confetti' ? 24 : action === 'cheer' ? 14 : 16;
    const palette =
      action === 'toast'
        ? [0xfef08a, 0xfbbf24, 0xfde68a, 0xffffff]
        : action === 'cheer'
          ? [0xf43f5e, 0xfb7185, 0xfda4af, 0xfecdd3]
          : [0xf43f5e, 0x38bdf8, 0xfacc15, 0x4ade80, 0xc084fc, 0xfb923c];

    for (let i = 0; i < count; i++) {
      if (this.partyParticles.length >= 120) this.partyParticles.shift();
      const x =
        action === 'confetti'
          ? 24 + Math.random() * (roomW - 48)
          : roomW / 2 + (Math.random() - 0.5) * (roomW * 0.65);
      const y = action === 'confetti' ? 28 + Math.random() * 44 : roomH * 0.55 + (Math.random() - 0.5) * 90;
      this.partyParticles.push({
        kind: action,
        x,
        y,
        vx: (Math.random() - 0.5) * (action === 'confetti' ? 28 : 18),
        vy: action === 'confetti' ? 38 + Math.random() * 34 : -(28 + Math.random() * 32),
        color: palette[i % palette.length] ?? 0xfef08a,
        size: action === 'cheer' ? 4 : 3,
        bornAt: now,
        duration: reduced ? 1000 : 1700 + Math.random() * 700,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private renderPartyAtmosphere(time: number) {
    const g = this.partyGfx;
    if (!g) return;
    if (this.partyMode === 'none' && this.partyParticles.length === 0) {
      if (this.hadPartyGlow) {
        g.clear();
        this.hadPartyGlow = false;
        this.lastPartyReducedMode = null;
      }
      return;
    }
    const reduced = useUi.getState().reducedMotion;
    if (reduced && this.partyParticles.length === 0 && this.lastPartyReducedMode === this.partyMode) {
      return;
    }
    this.hadPartyGlow = true;
    this.lastPartyReducedMode = reduced && this.partyParticles.length === 0 ? this.partyMode : null;
    g.clear();
    const roomW = APARTMENT_COLS * APT_TILE;
    const roomH = APARTMENT_ROWS * APT_TILE;

    // 1. Synchronized House Party ambient lighting overlay (0 Phaser tweens!)
    if (this.partyMode === 'chill') {
      const pulse = reduced ? 0.08 : 0.065 + 0.025 * Math.sin(time * 0.002);
      g.fillStyle(0xf59e0b, pulse);
      g.fillRect(0, APT_TILE, roomW, roomH - APT_TILE);
      // Warm fairy string-light garland across top wall
      g.lineStyle(1, 0x92400e, 0.5);
      for (let x = 16; x < roomW - 16; x += 28) {
        const sag = Math.sin((x / roomW) * Math.PI * 3) * 4;
        const glow = reduced ? 0.7 : 0.55 + 0.3 * Math.sin(time * 0.003 + x);
        g.fillStyle(0xfef08a, glow * 0.35);
        g.fillCircle(x, 12 + sag, 6);
        g.fillStyle(0xfffbeb, glow);
        g.fillRect(x - 1, Math.round(11 + sag), 2, 2);
      }
    } else if (this.partyMode === 'disco') {
      const t = reduced ? 0 : time * 0.0022;
      g.fillStyle(0x312e81, 0.1);
      g.fillRect(0, APT_TILE, roomW, roomH - APT_TILE);
      const spots: [number, number, number][] = [
        [roomW * 0.32 + Math.cos(t) * 52, roomH * 0.52 + Math.sin(t * 1.3) * 32, 0xf472b6],
        [roomW * 0.68 + Math.sin(t * 1.1) * 52, roomH * 0.56 + Math.cos(t) * 32, 0x38bdf8],
        [roomW * 0.5 + Math.cos(t * 1.5) * 44, roomH * 0.44 + Math.sin(t * 0.9) * 28, 0xfacc15],
      ];
      for (const [sx, sy, col] of spots) {
        g.fillStyle(col, 0.14);
        g.fillCircle(Math.round(sx), Math.round(sy), 42);
        g.fillStyle(col, 0.22);
        g.fillCircle(Math.round(sx), Math.round(sy), 18);
      }
      // Mini shimmering disco ball under window top frame
      g.fillStyle(0xe2e8f0, 0.9);
      g.fillCircle(roomW / 2, 14, 5);
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(roomW / 2 - 2, 12, 2, 2);
    } else if (this.partyMode === 'rooftop') {
      g.fillStyle(0x1e1b4b, 0.11);
      g.fillRect(0, APT_TILE, roomW, roomH - APT_TILE);
      // Warm rooftop sky lanterns & starlight bokeh drifting across corners
      for (let i = 0; i < 10; i++) {
        const bx = 26 + ((i * 41) % (roomW - 52));
        const by = 46 + ((i * 29) % (roomH - 80)) + (reduced ? 0 : Math.sin(time * 0.0018 + i) * 5);
        const a = reduced ? 0.45 : 0.3 + 0.25 * Math.sin(time * 0.0025 + i * 1.4);
        g.fillStyle(i % 2 === 0 ? 0xfbbf24 : 0x7dd3fc, a * 0.45);
        g.fillCircle(Math.round(bx), Math.round(by), 8);
        g.fillStyle(0xfffbeb, a);
        g.fillRect(Math.round(bx) - 1, Math.round(by) - 1, 2, 2);
      }
    }

    // 2. Synchronized 20-player House Party celebration particles (toast / cheer / confetti)
    for (let i = this.partyParticles.length - 1; i >= 0; i--) {
      const p = this.partyParticles[i]!;
      const elapsed = time - p.bornAt;
      if (elapsed >= p.duration) {
        this.partyParticles.splice(i, 1);
        continue;
      }
      const prog = Math.max(0, elapsed / p.duration);
      const sec = reduced ? 0.2 : elapsed / 1000;
      const alpha = prog > 0.72 ? (1 - prog) / 0.28 : 1;
      const px = Math.round(p.x + p.vx * sec + (reduced ? 0 : Math.sin(time * 0.006 + p.phase) * 5));
      const py = Math.round(p.y + p.vy * sec);

      if (p.kind === 'cheer') {
        // Crisp tiny pixel heart
        g.fillStyle(p.color, 0.92 * alpha);
        g.fillRect(px - 2, py - 1, 2, 2);
        g.fillRect(px + 1, py - 1, 2, 2);
        g.fillRect(px - 1, py, 3, 2);
        g.fillRect(px, py + 2, 1, 1);
      } else if (p.kind === 'toast') {
        // Golden sparkling champagne bubbles
        g.fillStyle(p.color, 0.35 * alpha);
        g.fillCircle(px, py, 4);
        g.fillStyle(0xffffff, 0.9 * alpha);
        g.fillRect(px - 1, py - 1, 2, 2);
      } else {
        // Fluttering celebration confetti rectangles
        g.fillStyle(p.color, 0.94 * alpha);
        const w = !reduced && Math.sin(time * 0.012 + p.phase) > 0 ? 3 : 2;
        g.fillRect(px, py, w, 3);
      }
    }
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    this.renderPartyAtmosphere(time);
  }

  protected buildWorld() {
    this.drawArchitecturalBackdrop();
    this.partyGfx = this.add.graphics().setDepth(2100);
    this.renderRoom('cozy', []);
    this.game.events.on('apartment:render', this.onRender, this);
    this.game.events.on('apartment:ghost', this.onGhost, this);
    this.game.events.on('apartment:cursor', this.onCursor, this);
    this.game.events.on('apartment:editor-height', this.onEditorHeight, this);

    const onPartyAction = (ev: Event) => {
      const action = (ev as CustomEvent<{ action?: ApartmentPartyAction }>).detail?.action;
      if (action !== 'toast' && action !== 'cheer' && action !== 'confetti') return;
      if (net.isConnected() && net.room?.name === 'apartment') {
        net.send('apartment:party:action', { action });
      } else {
        if (action === 'cheer') this.partyHearts += 1;
        this.spawnPartyBurst(action);
        window.dispatchEvent(
          new CustomEvent('cozy:apartment-party-state', {
            detail: { partyMode: this.partyMode, hearts: this.partyHearts },
          }),
        );
      }
    };
    const onPartySet = (ev: Event) => {
      const mode = (ev as CustomEvent<{ mode?: ApartmentPartyMode }>).detail?.mode;
      if (mode !== 'none' && mode !== 'chill' && mode !== 'disco' && mode !== 'rooftop') return;
      if (net.isConnected() && net.room?.name === 'apartment') {
        net.send('apartment:party:set', { mode });
      } else {
        this.partyMode = mode;
        window.dispatchEvent(
          new CustomEvent('cozy:apartment-party-state', {
            detail: { partyMode: this.partyMode, hearts: this.partyHearts },
          }),
        );
      }
    };
    window.addEventListener('cozy:apartment-party-action', onPartyAction);
    window.addEventListener('cozy:apartment-party-set', onPartySet);

    this.events.once('shutdown', () => {
      this.game.events.off('apartment:render', this.onRender, this);
      this.game.events.off('apartment:ghost', this.onGhost, this);
      this.game.events.off('apartment:cursor', this.onCursor, this);
      this.game.events.off('apartment:editor-height', this.onEditorHeight, this);
      window.removeEventListener('cozy:apartment-party-action', onPartyAction);
      window.removeEventListener('cozy:apartment-party-set', onPartySet);
      for (const unsub of this.bindUnsubs) unsub();
      this.bindUnsubs = [];
      this.backdropFrame?.destroy();
      this.backdropFrame = null;
      this.backdropLabel?.destroy();
      this.backdropLabel = null;
      this.furnitureShadows?.destroy();
      this.furnitureShadows = null;
      this.lightPools.forEach((p) => p.destroy());
      this.lightPools = [];
      this.partyGfx?.destroy();
      this.partyGfx = null;
      this.partyParticles = [];
      this.partyMode = 'none';
      this.partyHearts = 0;
      this.hadPartyGlow = false;
      this.lastPartyReducedMode = null;
      this.floor = null;
      this.furniture = [];
      this.grid = null;
      this.ghost = null;
      this.roomGlow = null;
      this.placementMarker = null;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!useUi.getState().editingApartment) return;
      const w = this.cameras.main.getWorldPoint(p.x, p.y);
      this.game.events.emit('apartment:hover', {
        x: Math.floor(w.x / APT_TILE),
        y: Math.floor(w.y / APT_TILE),
      });
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!useUi.getState().editingApartment) return;
      const w = this.cameras.main.getWorldPoint(p.x, p.y);
      this.game.events.emit('apartment:click', {
        x: Math.floor(w.x / APT_TILE),
        y: Math.floor(w.y / APT_TILE),
        right: p.rightButtonDown(),
      });
    });
    this.game.events.emit('apartment:ready');
  }

  private onRender = (payload: { themeId: string; objects: EditorObject[]; editing: boolean }) => {
    this.renderRoom(payload.themeId, payload.objects);
    this.grid?.setVisible(payload.editing);
    if (!payload.editing) this.placementMarker?.setVisible(false);
    this.fitCamera();
  };

  private onGhost = (g: null | { obj: EditorObject; valid: boolean }) => {
    this.ghost?.destroy();
    this.ghost = null;
    if (!g) return;
    this.ghost = this.furnitureImage(g.obj).setAlpha(0.65).setDepth(9000);
    this.ghost.setTint(g.valid ? 0xffffff : 0xff7a7a);
  };

  private onEditorHeight = (height: number) => {
    this.editorHeight = height;
    this.fitCamera();
  };

  private onCursor = (p: null | { x: number; y: number }) => {
    this.placementMarker?.clear();
    if (!p || !useUi.getState().editingApartment) return;
    this.placementMarker ??= this.add.graphics().setDepth(9001);
    this.placementMarker.setVisible(true).lineStyle(2, 0xffe3a6, 1);
    this.placementMarker.strokeRect(p.x * APT_TILE + 2, p.y * APT_TILE + 2, APT_TILE - 4, APT_TILE - 4);
  };

  private furnitureImage(o: EditorObject) {
    const rotated = o.rotation === 90 || o.rotation === 270;
    const size = rotated ? { w: o.size.h, h: o.size.w } : o.size;
    const key = `furn:${o.sprite}:${o.size.w}x${o.size.h}:${o.rotation}`;
    if (!this.textures.exists(key))
      this.textures.addCanvas(key, drawRotatedFurniture(o.sprite, o.size, o.rotation).toCanvas(2));
    const img = this.add.image(o.x * APT_TILE, (o.y + size.h) * APT_TILE, key).setOrigin(0, 1);
    return img;
  }

  private renderRoom(themeId: string, objects: EditorObject[]) {
    const key = `apt-floor:${themeId}`;
    if (!this.textures.exists(key)) this.textures.addCanvas(key, paintApartment(themeId));
    this.floor?.destroy();
    this.floor = this.add.image(-APT_ART_SIDE, -APT_ART_TOP, key).setOrigin(0).setDepth(-10);

    // Soft grounded contact shadows beneath every non-rug furniture piece
    this.furnitureShadows?.destroy();
    const shadows = this.add.graphics().setDepth(-6);
    this.furnitureShadows = shadows;

    // Clear previous per-item radial light pools
    this.lightPools.forEach((p) => p.destroy());
    this.lightPools = [];
    ensureAtmosphereTextures(this);

    this.furniture.forEach((f) => f.destroy());
    this.furniture = objects.map((o) => {
      const img = this.furnitureImage(o);
      if (o.itemId === 'furn_aquarium') {
        img.setInteractive({ useHandCursor: true });
        onPrimaryPointerDown(img, () => {
          if (!useUi.getState().editingApartment) useUi.getState().setPanel('aquarium');
        });
      }
      const rotated = o.rotation === 90 || o.rotation === 270;
      const w = rotated ? o.size.h : o.size.w;
      const h = rotated ? o.size.w : o.size.h;
      const isRug = o.itemId.includes('rug');
      img.setDepth(isRug ? -5 : (o.y + h) * APT_TILE - 4);

      if (!isRug) {
        const sx = o.x * APT_TILE;
        const sy = (o.y + h) * APT_TILE;
        const sw = w * APT_TILE;
        shadows.fillStyle(0x14101c, 0.2);
        shadows.fillEllipse(sx + sw / 2, sy - 2, sw * 0.92, Math.max(8, Math.min(16, h * 9)));
        shadows.fillStyle(0x14101c, 0.14);
        shadows.fillRoundedRect(sx + 3, sy - 6, Math.max(8, sw - 6), 6, 3);
      }

      // Dynamic additive radial light pools for lamps, TVs, aquariums, arcades & desks
      const lightCfg =
        LIGHT_ITEM_TINTS[o.itemId] ??
        (o.sprite.startsWith('lamp')
          ? LIGHT_ITEM_TINTS.furn_lamp
          : o.sprite.startsWith('mushroom')
            ? LIGHT_ITEM_TINTS.furn_mushroom
            : o.sprite.startsWith('aquarium')
              ? LIGHT_ITEM_TINTS.furn_aquarium
              : undefined);
      if (lightCfg) {
        const cx = (o.x + w / 2) * APT_TILE;
        const cy = (o.y + h / 2) * APT_TILE;
        const pool = this.add
          .image(cx, cy, 'glow:indoor')
          .setOrigin(0.5)
          .setScale(lightCfg.scale)
          .setTint(lightCfg.tint)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(themeId === 'night' ? lightCfg.alpha * 1.45 : lightCfg.alpha)
          .setDepth(1950);
        this.lightPools.push(pool);
      }

      return img;
    });
    this.furnitureBlockers = objects
      .filter((o) => !o.itemId.includes('rug'))
      .map((o) => {
        const rotated = o.rotation === 90 || o.rotation === 270;
        const w = rotated ? o.size.h : o.size.w;
        const h = rotated ? o.size.w : o.size.h;
        return { x: o.x * APT_TILE + 3, y: o.y * APT_TILE + 6, w: w * APT_TILE - 6, h: h * APT_TILE - 8 };
      });
    this.layer?.setWorldBlockers(this.blockers());
    if (!this.roomGlow) {
      this.roomGlow = this.add
        .image((APARTMENT_COLS * APT_TILE) / 2, (APARTMENT_ROWS * APT_TILE) / 2 + 10, 'glow:indoor')
        .setScale(2.2)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.12)
        .setDepth(2000);
      if (!isReducedMotionInit()) {
        this.tweens.add({
          targets: this.roomGlow,
          alpha: { from: 0.09, to: 0.15 },
          duration: 3200,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    }
    if (!this.grid) {
      this.grid = this.add.graphics().setDepth(8000).setVisible(false);
      this.grid.lineStyle(1, 0xffffff, 0.35);
      for (let x = 0; x <= APARTMENT_COLS; x++)
        this.grid.lineBetween(x * APT_TILE, APT_TILE, x * APT_TILE, APARTMENT_ROWS * APT_TILE);
      for (let y = 1; y <= APARTMENT_ROWS; y++)
        this.grid.lineBetween(0, y * APT_TILE, APARTMENT_COLS * APT_TILE, y * APT_TILE);
    }
  }

  protected override onBind(room: Room) {
    this.fitCamera();
    for (const unsub of this.bindUnsubs) unsub();
    this.bindUnsubs = [];
    this.bindUnsubs.push(room.onMessage('layout', () => this.game.events.emit('apartment:layout-changed')));
    this.bindUnsubs.push(
      room.onMessage(
        'apartment:party:state',
        (msg: {
          partyMode?: ApartmentPartyMode;
          guestCount?: number;
          hearts?: number;
          hostName?: string;
        }) => {
          if (!msg) return;
          if (msg.partyMode) this.partyMode = msg.partyMode;
          if (typeof msg.hearts === 'number') this.partyHearts = msg.hearts;
          window.dispatchEvent(new CustomEvent('cozy:apartment-party-state', { detail: msg }));
        },
      ),
    );
    this.bindUnsubs.push(
      room.onMessage(
        'apartment:party:action',
        (msg: { userId?: string; name?: string; action?: ApartmentPartyAction; hearts?: number }) => {
          if (!msg?.action) return;
          if (typeof msg.hearts === 'number') {
            this.partyHearts = msg.hearts;
            window.dispatchEvent(
              new CustomEvent('cozy:apartment-party-state', {
                detail: { partyMode: this.partyMode, hearts: this.partyHearts },
              }),
            );
          }
          this.spawnPartyBurst(msg.action);
        },
      ),
    );
  }
}

abstract class InteriorScene extends WorldScene {
  protected activeBubble: Phaser.GameObjects.Container | null = null;
  protected exiting = false;
  protected integerZoom = false;
  private interactions: { x: number; y: number; run: () => void; label: string }[] = [];
  private interactionHint: Phaser.GameObjects.Text | null = null;

  protected override fitCamera() {
    const view = viewOf(this);
    super.fitCamera();
    const { width, height } = this.worldSize();
    const baseZoom = this.integerZoom
      ? Math.max(1, Math.min(3, Math.floor(Math.min(view.width / width, view.height / height))))
      : Math.max(
          1,
          Math.min(3, Math.floor(Math.min((view.width - 24) / width, (view.height - 24) / height) * 20) / 20),
        );
    const zoom = Math.max(0.5, Math.min(4, baseZoom * useUi.getState().zoom));
    const vw = view.width / zoom;
    const vh = view.height / zoom;
    this.cameras.main
      .setZoom(zoom * view.density)
      .setBounds(
        Math.min(0, (width - vw) / 2),
        Math.min(0, (height - vh) / 2),
        Math.max(width, vw),
        Math.max(height, vh),
      )
      .centerOn(width / 2, height / 2);
  }

  private nearestInteraction(x: number, y: number) {
    const nearest = this.interactions.reduce<(typeof this.interactions)[number] | undefined>(
      (best, action) =>
        !best || Math.hypot(action.x - x, action.y - y) < Math.hypot(best.x - x, best.y - y) ? action : best,
      undefined,
    );
    return nearest && Math.hypot(nearest.x - x, nearest.y - y) <= 2 * TILE ? nearest : undefined;
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    const ui = useUi.getState();
    const self = this.layer?.self?.container;
    const action =
      self && !this.exiting && !typing() && !ui.panel && !ui.activity && !ui.activeDialogue
        ? this.nearestInteraction(self.x, self.y)
        : undefined;
    this.interactionHint?.setVisible(!!action);
    if (action && self && this.interactionHint) {
      const { width, height } = this.worldSize();
      const nextText = 'E · ' + action.label;
      if (this.interactionHint.text !== nextText) this.interactionHint.setText(nextText);
      this.interactionHint.setPosition(
        Phaser.Math.Clamp(
          self.x,
          this.interactionHint.width / 2 + TILE,
          width - this.interactionHint.width / 2 - TILE,
        ),
        Math.min(self.y + 44, height - TILE - 12),
      );
    }
  }

  override create() {
    this.exiting = false;
    this.activeBubble = null;
    this.interactions = [];
    super.create();
    this.cameras.main.setBackgroundColor('#242c2b');
    this.interactionHint = this.add
      .text(0, 0, '', {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10px',
        color: '#f3f0e4',
        backgroundColor: '#263b34',
        padding: { x: 6, y: 4 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(9000)
      .setVisible(false);
    const onKey = (event: KeyboardEvent) => {
      const ui = useUi.getState();
      if (
        event.repeat ||
        typing() ||
        ui.panel ||
        ui.activity ||
        ui.activeDialogue ||
        document.querySelector('.backdrop')
      )
        return;
      if (event.key === 'Escape') {
        this.activeBubble?.destroy();
        this.activeBubble = null;
      }
      if (event.key.toLowerCase() !== 'e' || this.exiting || !this.layer?.self) return;
      // Task 36: a pile underfoot takes priority over the fixed interior hotspots.
      if (this.cleanNearbyPoop()) return;
      const { x, y } = this.layer.self.container;
      const action = this.nearestInteraction(x, y);
      if (!action) return;
      event.preventDefault();
      (window as Window & { __cozySceneHandledE?: number }).__cozySceneHandledE = performance.now();
      action.run();
    };
    window.addEventListener('keydown', onKey, true);
    bindSceneCleanup(this, () => {
      window.removeEventListener('keydown', onKey, true);
      this.activeBubble?.destroy();
      this.activeBubble = null;
      this.interactions = [];
      this.interactionHint = null;
    });
  }

  protected interactAt(x: number, y: number, label: string, run: () => void) {
    this.interactions.push({ x, y, label, run });
  }

  protected expireBubble(bubble: Phaser.GameObjects.Container) {
    this.time.delayedCall(4500, () => {
      if (this.activeBubble !== bubble) return;
      if (useUi.getState().reducedMotion) {
        bubble.destroy();
        this.activeBubble = null;
        return;
      }
      this.tweens.add({
        targets: bubble,
        alpha: 0,
        duration: 300,
        onComplete: () => {
          bubble.destroy();
          if (this.activeBubble === bubble) this.activeBubble = null;
        },
      });
    });
  }

  protected override onSelfMove(x: number, y: number) {
    if (!this.exiting && y >= 9.8 * TILE && x >= 6.5 * TILE && x <= 9.5 * TILE) {
      this.exiting = true;
      void net.goTown(this.scene.key);
    }
  }

  protected containBubble(bubble: Phaser.GameObjects.Container, text: Phaser.GameObjects.Text) {
    const { width, height } = this.worldSize();
    bubble.setPosition(
      Phaser.Math.Clamp(bubble.x, TILE + text.width / 2, width - TILE - text.width / 2),
      Phaser.Math.Clamp(bubble.y, 72 + text.height / 2, height - TILE - text.height / 2),
    );
  }
}

export class CompanyScene extends InteriorScene {
  protected override integerZoom = true;
  private ambientGfx: Phaser.GameObjects.Graphics | null = null;
  private lastAmbientDrawAt = -Infinity;
  private drewReducedAmbient = false;

  constructor() {
    super('company');
  }

  protected worldSize() {
    return { width: COMPANY_COLS * TILE, height: COMPANY_ROWS * TILE };
  }

  protected blockers() {
    return COMPANY_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'company';
  }

  private spawnPixelBurst(x: number, y: number, colors: readonly number[], count = 8) {
    const reduced = useUi.getState().reducedMotion;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.45 - 0.22);
      const dist = 9 + Math.random() * 13;
      const size = i % 2 === 0 ? 3 : 2;
      const color = colors[i % colors.length] ?? 0x6ee7b7;
      const spark = this.add
        .rectangle(x + (Math.random() * 8 - 4), y + (Math.random() * 6 - 3), size, size, color)
        .setDepth(2100);
      if (reduced) {
        this.time.delayedCall(240, () => spark.destroy());
      } else {
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * dist,
          y: spark.y + Math.sin(angle) * dist - 9,
          alpha: 0,
          scale: 0.4,
          duration: 440 + Math.random() * 200,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    this.renderAmbientEffects(time);
  }

  private renderAmbientEffects(time: number, force = false) {
    const g = this.ambientGfx;
    if (!g) return;
    const ui = useUi.getState();
    const reduced = force ? isReducedMotionInit() : ui.reducedMotion;
    if (reduced) {
      if (this.drewReducedAmbient && !force) return;
      this.drewReducedAmbient = true;
    } else {
      this.drewReducedAmbient = false;
      const cadence = ui.graphicsQuality === 'performance' ? 90 : 50;
      if (!force && time - this.lastAmbientDrawAt < cadence) return;
    }
    this.lastAmbientDrawAt = time;
    g.clear();

    // 1. Live Smoked-Glass Server Rack LEDs with subtle glowing halos across all 5 blades (0 tweens!)
    for (let i = 0; i < 5; i++) {
      const by = 18 + i * 11;
      const tickA = reduced ? true : Math.floor(time / (260 + i * 75) + i * 3) % 3 !== 0;
      const tickB = reduced ? i % 2 === 0 : Math.floor(time / (180 + i * 55) + i * 5) % 2 === 0;
      const tickAlert = !reduced && i === 2 && Math.floor(time / 420) % 2 === 0;
      if (tickA) {
        const colA = COMPANY_BLADE_COLORS[i]!;
        g.fillStyle(colA, 0.22);
        g.fillCircle(43, by + 5, 3.4);
        g.fillStyle(colA, 0.96);
        g.fillRect(42, by + 4, 2, 2);
      }
      if (tickB) {
        const colB = tickAlert ? 0xf43f5e : 0x6ee7b7;
        g.fillStyle(colB, tickAlert ? 0.28 : 0.2);
        g.fillCircle(47, by + 5, 3.1);
        g.fillStyle(colB, 0.94);
        g.fillRect(46, by + 4, 2, 2);
      }
      if (!reduced && (Math.floor(time / (140 + i * 35)) + i) % 4 === 0) {
        g.fillStyle(0x7dd3fc, 0.22);
        g.fillCircle(76.5, by + 4, 3);
        g.fillStyle(0x7dd3fc, 0.85);
        g.fillRect(75, by + 3, 3, 2);
      }
    }

    // 2. Pulsing Cyan SEV-1 DevOps Terminal Glow at (256, 73)
    const sevPulse = reduced ? 0.22 : 0.16 + 0.14 * Math.sin(time * 0.0045);
    g.fillStyle(0x06b6d4, sevPulse * 0.45);
    g.fillRoundedRect(240, 64, 32, 19, 3.5);
    g.fillStyle(0x22d3ee, sevPulse);
    g.fillRoundedRect(243, 66, 26, 15, 2);
    if (reduced || Math.floor(time / 480) % 2 === 0) {
      g.fillStyle(0x67e8f9, 0.96);
      g.fillRect(260, 77, 3, 1);
    }
    const sevAlertAlpha = reduced ? 0.65 : 0.45 + 0.5 * (0.5 + 0.5 * Math.sin(time * 0.007));
    g.fillStyle(0xf43f5e, sevAlertAlpha * 0.35);
    g.fillCircle(262, 71.5, 3);
    g.fillStyle(0xfb7185, sevAlertAlpha);
    g.fillRect(261, 71, 2, 1);

    if (reduced) return;

    // 3. Subtle Live Dual-Monitor Code/Chart Activity aligned to 2× HD workstations
    // 3a. Mr. Hải (Tech Lead) — blinking VS Code IDE cursor & glowing CI/CD check heartbeat
    const haiBlink = Math.floor(time / 420) % 2 === 0;
    const haiCursorX = 117.2 + (Math.floor(time / 1300) % 3) * 1.5;
    g.fillStyle(0x38bdf8, 0.06 + 0.035 * Math.sin(time * 0.0025));
    g.fillRect(106.5, 138, 26, 13.2);
    if (haiBlink) {
      g.fillStyle(0x67e8f9, 0.36);
      g.fillCircle(haiCursorX + 0.6, 149.8, 2.2);
      g.fillStyle(0xe0f2fe, 0.96);
      g.fillRect(haiCursorX, 149.1, 1.4, 1.4);
    }
    const ciIdx = Math.floor(time / 650) % 4;
    g.fillStyle(0x34d399, 0.42);
    g.fillCircle(139, 140.6 + ciIdx * 2.8, 1.9);

    // 3b. Hoàng Tuấn (Frontend Dev) — subtle Figma card shimmer & live mobile mockup accent
    const tuanShimmer = 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(time * 0.0032 + 1.1));
    g.fillStyle(0xfdf2f8, tuanShimmer);
    g.fillRoundedRect(172.8, 140.5, 9.5, 4.2, 0.9);
    if (Math.floor(time / 700) % 2 === 0) {
      g.fillStyle(0x7dd3fc, 0.72);
      g.fillRect(203.4, 144.8, 5.4, 1);
    }

    // 3c. Nguyệt Quế (Backend Dev) — live pulsing Grafana telemetry peak beacon & K8s node heartbeat
    const peakPulse = 0.5 + 0.5 * Math.sin(time * 0.0045);
    g.fillStyle(0x34d399, 0.14 + peakPulse * 0.24);
    g.fillCircle(317.6, 141.4, 2.2 + peakPulse * 1.4);
    g.fillStyle(0xecfdf5, 0.75 + peakPulse * 0.25);
    g.fillCircle(317.6, 141.4, 1.0);
    const k8sNode = Math.floor(time / 520) % 3;
    g.fillStyle(k8sNode === 1 ? 0x6ee7b7 : 0x7dd3fc, 0.85);
    g.fillRect(300.2 + k8sNode * 3.6, 139.7, 2.8, 2.2);
    if (Math.floor(time / 340) % 2 === 0) {
      g.fillStyle(0x6ee7b7, 0.85);
      g.fillRect(330.4, 147.9, 6.2, 1);
    }

    // 3d. Phượng Lành (Intern Tester / QC) — periodic emerald test-pass glow on Kanban Done & spec runner
    const qaPassWave = 0.5 + 0.5 * Math.sin(time * 0.0048 + 2.2);
    if (qaPassWave > 0.56) {
      const qaAlpha = Math.min(1, (qaPassWave - 0.56) * 2.0);
      g.fillStyle(0x34d399, qaAlpha * 0.34);
      g.fillCircle(383.6, 142.2, 4.0);
      g.fillStyle(0xa7f3d0, qaAlpha * 0.85);
      g.fillRoundedRect(381.2, 140.7, 4.8, 3.0, 0.7);
      g.fillRect(394.4, 140.1, 7.4, 1.1);
    }

    // 4. Silky Rising Steam Wisps above the La Marzocco Espresso Bar AND hot desk coffee mugs
    for (let i = 0; i < 6; i++) {
      const cycle = (((time * 0.00052 + i * 0.167) % 1) + 1) % 1;
      const sx = (i % 2 === 0 ? 433.5 : 438.5) + Math.sin(time * 0.0028 + i * 1.9) * 3.2;
      const sy = 25 - cycle * 19;
      const alpha = Math.sin(cycle * Math.PI) * 0.36;
      const radius = 1.3 + cycle * 1.6;
      g.fillStyle(0xfffbeb, alpha * 0.55);
      g.fillCircle(sx, sy, radius * 1.45);
      g.fillStyle(0xffffff, alpha);
      g.fillCircle(sx, sy, radius * 0.78);
    }

    // Hot coffee mug steam wisps on Mr. Hải's desk (x≈147.3, y≈159) & Nguyệt Quế's desk (x≈339.3, y≈159)
    for (let m = 0; m < COMPANY_MUG_CENTERS.length; m++) {
      const [mx, my] = COMPANY_MUG_CENTERS[m]!;
      for (let i = 0; i < 3; i++) {
        const cycle = (((time * 0.00046 + i * 0.333 + m * 0.21) % 1) + 1) % 1;
        const wx = mx + Math.sin(time * 0.0026 + i * 2.1 + m) * 2.1;
        const wy = my - cycle * 11.5;
        const alpha = Math.sin(cycle * Math.PI) * 0.34;
        const radius = 0.9 + cycle * 1.1;
        g.fillStyle(0xfffbeb, alpha);
        g.fillCircle(wx, wy, radius);
      }
    }

    // 5. Warm Golden Sunlight Dust Motes drifting lazily through left & right loft window sunbeams
    for (let i = 0; i < 14; i++) {
      const isRight = i >= 8;
      const phase = (((time * 0.00017 + i * 0.11) % 1) + 1) % 1;
      const baseX = isRight ? 422 + (i - 8) * 8.5 : 36 + i * 9;
      const mx = baseX + Math.sin(time * 0.0013 + i * 2.1) * 5.2;
      const my = 96 + ((i * 19 + phase * 84) % 86);
      const alpha = (0.2 + 0.26 * Math.sin(time * 0.002 + i * 1.3)) * (isRight ? 0.85 : 1);
      const coreR = i % 3 === 0 ? 1.15 : 0.75;
      g.fillStyle(0xfde68a, alpha * 0.38);
      g.fillCircle(mx, my, coreR * 2.1);
      g.fillStyle(0xfffbeb, alpha);
      g.fillCircle(mx, my, coreR);
    }
  }

  protected buildWorld() {
    const reducedMotion = isReducedMotionInit();
    this.lastAmbientDrawAt = -Infinity;
    this.drewReducedAmbient = false;
    const fontFamily = 'Inter Variable, Inter, system-ui, sans-serif';

    // 1. Office background texture (supports both 512×352 and 2× HD 1024×704 cleanly!)
    const officeKey = 'vietprodev:office';
    if (!this.textures.exists(officeKey)) {
      this.textures.addCanvas(officeKey, paintCompanyOffice());
    }
    this.add
      .image(0, 0, officeKey)
      .setOrigin(0)
      .setDisplaySize(COMPANY_COLS * TILE, COMPANY_ROWS * TILE)
      .setDepth(-10);

    // 1b. Ultra-crisp high-DPI direct-scene typography (NOT inside any Container so layout.labels === 4!)
    this.add
      .text(296, 23, 'VietProDev', {
        fontFamily,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#eff7ec',
        stroke: '#0c1a15',
        strokeThickness: 2,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(296, 39, 'CODE · COFFEE · COMMUNITY', {
        fontFamily,
        fontSize: '6.5px',
        fontStyle: 'bold',
        color: '#9ee0be',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(144, 17.5, 'SPRINT', {
        fontFamily,
        fontSize: '6.5px',
        fontStyle: 'bold',
        color: '#1d322b',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(60, 82, 'SERVER', {
        fontFamily,
        fontSize: '6.5px',
        fontStyle: 'bold',
        color: '#d1fae5',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(448, 49, 'COFFEE', {
        fontFamily,
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#f6e2b8',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(256, 96, '</>', {
        fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#6ee7b7',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(256, 104.5, 'SEV-1', {
        fontFamily,
        fontSize: '5.5px',
        fontStyle: 'bold',
        color: '#67e8f9',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(256, 273, 'VietProDev', {
        fontFamily,
        fontSize: '12.5px',
        fontStyle: 'bold',
        color: '#edf5e8',
        stroke: '#12221c',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(256, 288, 'Không gian làm việc chung', {
        fontFamily,
        fontSize: '8px',
        fontStyle: '600',
        color: '#cce3c8',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(256, 335.5, '↓  THỊ TRẤN', {
        fontFamily,
        fontSize: '8.5px',
        fontStyle: 'bold',
        color: '#f7f1e3',
        stroke: '#11201b',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // 2. Sleeping Employees (2× HD 88×96 -> 44×48) with 2× HD floating Zzz animations & dark-forest glass pills
    const zzzKey = 'vietprodev:zzz';
    if (!this.textures.exists(zzzKey)) {
      this.textures.addCanvas(zzzKey, drawZzzBubble());
    }

    for (const emp of SLEEPING_EMPLOYEES) {
      const empTexKey = `emp:${emp.id}`;
      if (!this.textures.exists(empTexKey)) {
        this.textures.addCanvas(empTexKey, drawSleepingEmployee(emp));
      }

      const container = this.add.container(emp.x, emp.y);
      container.setDepth(emp.y + 12);

      // 2× HD Character sprite scaled cleanly to 44×48 world footprint
      const sprite = this.add.image(0, 0, empTexKey).setOrigin(0.5, 0.7).setDisplaySize(44, 48);
      container.add(sprite);

      // 2× HD Floating Zzz bubble (64×64 -> scale 0.28)
      const zzz = this.add.image(19, -15, zzzKey).setOrigin(0.5, 0.5).setScale(0.28);
      container.add(zzz);

      // Gentle snoring / floating animation (disabled under reducedMotion so tweens === 0)
      if (!reducedMotion) {
        const baseScaleY = sprite.scaleY;
        this.tweens.add({
          targets: zzz,
          y: '-=4',
          alpha: { from: 1, to: 0.28 },
          duration: 1800 + Math.random() * 400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });

        this.tweens.add({
          targets: sprite,
          scaleY: baseScaleY * 0.96,
          duration: 1200 + Math.random() * 300,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      // Sleek dark-forest glass pill nameplate with antique-gold 1px rim (EXACTLY 1 Text per Container -> total 4!)
      const badgeText = this.add
        .text(0, 23, emp.name, {
          fontFamily,
          fontSize: '7.5px',
          fontStyle: 'bold',
          color: '#ecfdf5',
          align: 'center',
          padding: { x: 4, y: 1.5 },
          resolution: 3,
        })
        .setOrigin(0.5, 0.5);
      const minX = 34 + badgeText.width / 2;
      const maxX = 478 - badgeText.width / 2;
      const badgeOffsetX = Phaser.Math.Clamp(emp.x, minX, maxX) - emp.x;
      badgeText.setX(badgeOffsetX);

      const bw = Math.ceil(badgeText.width) + 3;
      const bh = Math.ceil(badgeText.height) + 1;
      const badgeBg = this.add.graphics();
      // Soft contact shadow
      badgeBg.fillStyle(0x06100d, 0.58);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2 + 1, 23 - bh / 2 + 1.2, bw, bh, 4);
      // Dark-forest glass fill
      badgeBg.fillStyle(0x0e231c, 0.92);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2, 23 - bh / 2, bw, bh, 4);
      // Subtle frosted glass upper highlight
      badgeBg.fillStyle(0x6ee7b7, 0.13);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2 + 1, 23 - bh / 2 + 0.8, bw - 2, bh * 0.44, 3);
      // Crisp antique-gold 1px border
      badgeBg.lineStyle(1, 0xd4aa5a, 0.94);
      badgeBg.strokeRoundedRect(badgeOffsetX - bw / 2, 23 - bh / 2, bw, bh, 4);
      container.add(badgeBg);
      container.add(badgeText);

      // Interactive on click / tap
      sprite.setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(sprite, () => this.showEmployeeDialogue(emp, container));
      this.interactAt(emp.x, 6.5 * TILE, emp.name, () => this.showEmployeeDialogue(emp, container));
    }

    // 3. Lightweight Live Atmosphere Graphics Overlay (Server LEDs, Espresso Steam, Sunlight Motes)
    this.ambientGfx = this.add.graphics().setDepth(1900);
    this.renderAmbientEffects(0, true);
    bindSceneCleanup(this, () => {
      this.ambientGfx?.destroy();
      this.ambientGfx = null;
      this.lastAmbientDrawAt = -Infinity;
      this.drewReducedAmbient = false;
    });

    // 4. Interactive Whiteboard Zone
    const wbHit = this.add
      .zone(4.5 * TILE, 1.2 * TILE, 70, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(wbHit, () => {
      play('pop');
      this.spawnPixelBurst(4.5 * TILE, 1.15 * TILE, [0xf6cf78, 0x7fd1a8, 0x8ad0e8], 6);
      useUi.getState().toast({
        kind: 'info',
        title: '📋 Sprint Backlog VietProDev',
        body: 'Sprint 99: Fix 1 bug -> sinh ra 5 bug mới. Deadline: Hôm qua. Đang giải quyết bằng 42 ly cà phê!',
      });
    });
    this.interactAt(4.5 * TILE, 2.8 * TILE, 'Sprint backlog', () => wbHit.emit('pointerdown'));

    // 5. Interactive Coffee Machine Zone (with cozy coffee-steam sparkles!)
    const coffeeHit = this.add
      .zone(14 * TILE, 47, 60, 70)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(coffeeHit, () => {
      play('pop');
      this.spawnPixelBurst(14 * TILE - 8, 28, [0xfffbeb, 0xfde68a, 0xd97706, 0xf59e0b], 9);
      useUi.getState().toast({
        kind: 'reward',
        title: '☕ Cà Phê VietProDev Đậm Đặc',
        body: 'Bạn đã nhấp một ngụm cà phê phin đậm đặc. Hồi phục 100% năng lượng lập trình viên!',
      });
    });
    this.interactAt(14 * TILE, 3.6 * TILE, 'Cà phê', () => coffeeHit.emit('pointerdown'));

    // 6. Interactive Server Rack Zone
    const srvHit = this.add.zone(60, 48, 52, 68).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(srvHit, () => {
      play('click');
      this.spawnPixelBurst(60, 46, [0x34d399, 0x22d3ee, 0xfbbf24], 7);
      useUi.getState().toast({
        kind: 'info',
        title: '🖥️ VietProDev Server Rack',
        body: 'CPU: 99.8% | RAM: 63.9/64GB | Kubernetes: 14 Pods CrashLoopBackOff. Đang chờ dev thức dậy!',
      });
    });
    this.interactAt(1.8 * TILE, 3.6 * TILE, 'Server rack', () => srvHit.emit('pointerdown'));

    // 7. Interactive Trạm Trực Chiến SEV-1 Console -> Launches real server-authoritative CompanyBugfixModal!
    const launchSev1Activity = () => {
      play('click');
      this.spawnPixelBurst(8 * TILE, 76, [0x22d3ee, 0x34d399, 0xfbbf24, 0xe0f2fe], 10);
      window.dispatchEvent(new CustomEvent('cozy:open-venue-activity', { detail: { venue: 'company' } }));
    };
    const sev1Hit = this.add
      .zone(8 * TILE, 86, 48, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(sev1Hit, launchSev1Activity);
    this.interactAt(8 * TILE, 3.15 * TILE, 'Sửa lỗi SEV-1', launchSev1Activity);
  }

  private showEmployeeDialogue(emp: SleepingEmployee, container: Phaser.GameObjects.Container) {
    play('pop');
    useUi.getState().toast({ kind: 'info', title: emp.name, body: emp.role + ' — ' + emp.dialogue });
    this.activeBubble?.destroy();

    const bubble = this.add.container(container.x, container.y - 56);
    bubble.setDepth(9999);

    const txt = this.add
      .text(0, 0, `"${emp.dialogue}"`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '11px',
        color: '#ecfdf5',
        backgroundColor: 'rgba(12, 27, 23, 0.96)',
        padding: { x: 8, y: 5 },
        wordWrap: { width: 180 },
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5, 0.5);

    bubble.add(txt);
    this.containBubble(bubble, txt);
    this.activeBubble = bubble;

    this.expireBubble(bubble);
  }
}

export class UniversityScene extends InteriorScene {
  private welcomeShown = false;
  private personContainers = new Map<string, Phaser.GameObjects.Container>();
  private ambientGfx: Phaser.GameObjects.Graphics | null = null;
  private lastAmbientDrawAt = -Infinity;
  private drewReducedAmbient = false;

  constructor() {
    super('university');
  }

  protected worldSize() {
    return { width: DNTU_COLS * TILE, height: DNTU_ROWS * TILE };
  }

  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const zoom = Math.max(0.5, Math.min(4, useUi.getState().zoom));
    this.cameras.main.setZoom(zoom * view.density).setBounds(0, 0, width, height);
    if (!this.layer?.self) this.cameras.main.centerOn(43 * TILE, 18.5 * TILE);
  }

  protected blockers() {
    return DNTU_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'university';
  }

  private spawnPixelBurst(x: number, y: number, colors: readonly number[], count = 10) {
    const reduced = useUi.getState().reducedMotion;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.4 - 0.2);
      const dist = 10 + Math.random() * 16;
      const size = i % 2 === 0 ? 3 : 2;
      const color = colors[i % colors.length] ?? 0xfacc15;
      const spark = this.add
        .rectangle(x + (Math.random() * 8 - 4), y + (Math.random() * 6 - 3), size, size, color)
        .setDepth(2650);
      if (reduced) {
        this.time.delayedCall(260, () => spark.destroy());
      } else {
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * dist,
          y: spark.y + Math.sin(angle) * dist - 12,
          alpha: 0,
          scale: 0.4,
          duration: 480 + Math.random() * 220,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    this.renderCampusAtmosphere(time);
  }

  private renderCampusAtmosphere(time: number, force = false) {
    const g = this.ambientGfx;
    if (!g) return;
    const ui = useUi.getState();
    const reduced = force ? isReducedMotionInit() : ui.reducedMotion;
    if (reduced) {
      if (this.drewReducedAmbient && !force) return;
      this.drewReducedAmbient = true;
    } else {
      this.drewReducedAmbient = false;
      const cadence = ui.graphicsQuality === 'performance' ? 90 : 50;
      if (!force && time - this.lastAmbientDrawAt < cadence) return;
    }
    this.lastAmbientDrawAt = time;
    g.clear();

    // 1. Subtle warm sunlit glow pools around central Khu A DNTU Emblem Courtyard & North Park
    const sunPulse = reduced ? 0.075 : 0.06 + 0.03 * Math.sin(time * 0.0016);
    g.fillStyle(0xfef3c7, sunPulse);
    g.fillEllipse(30 * TILE, 18 * TILE, 160, 128);
    g.fillStyle(0xfde68a, sunPulse * 0.85);
    g.fillEllipse(19 * TILE, 3.8 * TILE, 148, 86);

    // 2. Subtle golden shimmer accent over the Scholar Lectern station (27.0*TILE, 18.4*TILE)
    const glintAlpha = reduced ? 0.22 : 0.14 + 0.16 * Math.sin(time * 0.0042);
    g.fillStyle(0xfef08a, glintAlpha);
    g.fillCircle(27.0 * TILE, 18.2 * TILE, 14);
    if (!reduced) {
      const sy = 18.1 * TILE - ((time * 0.015) % 14);
      const sa = Math.sin((((time * 0.015) % 14) / 14) * Math.PI) * 0.8;
      g.fillStyle(0xfacc15, sa);
      g.fillRect(Math.round(27.0 * TILE - 7 + Math.sin(time * 0.005) * 3), Math.round(sy), 2, 2);
      g.fillRect(Math.round(27.0 * TILE + 6 + Math.cos(time * 0.004) * 3), Math.round(sy + 4), 2, 2);
    }

    // 3. Sparkling Park Fountain water droplets & expanding surface ripples (19*TILE, 4.2*TILE)
    const ftnX = 19 * TILE;
    const ftnBasinY = 4.2 * TILE - 19;
    const ftnTopY = 4.2 * TILE - 44;
    if (!reduced) {
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        const rp = (((time * 0.00075 + rIdx * 0.5) % 1) + 1) % 1;
        g.lineStyle(1, 0xe0f2fe, (1 - rp) * 0.7);
        g.strokeEllipse(ftnX, ftnBasinY, 16 + rp * 26, 6 + rp * 10);
      }
      for (let d = 0; d < 8; d++) {
        const dp = (((time * 0.0014 + d * 0.125) % 1) + 1) % 1;
        const dir = d % 2 === 0 ? 1 : -1;
        const spread = 6 + (d % 4) * 4;
        const dx = ftnX + dir * spread * dp;
        const dy = ftnTopY - Math.sin(dp * Math.PI) * 10 + dp * dp * 25;
        g.fillStyle(d % 3 === 0 ? 0xffffff : 0x7dd3fc, (1 - dp * 0.4) * 0.9);
        g.fillRect(Math.round(dx), Math.round(dy), 2, 2);
      }
    } else {
      g.lineStyle(1, 0xe0f2fe, 0.45);
      g.strokeEllipse(ftnX, ftnBasinY, 28, 10);
    }

    if (reduced) return;

    // 4. Gently drifting red phượng vĩ (flamboyant) petals floating lazily across courtyard & trees!
    for (let i = 0; i < 28; i++) {
      const [ax, ay] = DNTU_PETAL_ANCHORS[i % DNTU_PETAL_ANCHORS.length]!;
      const speed = 0.00014 + (i % 5) * 0.000025;
      const life = (((time * speed + i * 0.193) % 1) + 1) % 1;
      const sway = Math.sin(time * 0.002 + i * 1.7) * 14;
      const px = ax + ((i * 23) % 64) - 32 + sway + life * 26;
      const py = ay - 36 + life * 72;
      const alpha = Math.sin(life * Math.PI) * 0.88;
      const col = DNTU_PETAL_COLORS[i % DNTU_PETAL_COLORS.length]!;
      g.fillStyle(col, alpha);
      const pw = i % 2 === 0 ? 3 : 2;
      const ph = Math.sin(time * 0.006 + i) > 0 ? 2 : 1;
      g.fillRect(Math.round(px), Math.round(py), pw, ph);
    }
  }

  protected buildWorld() {
    const reducedMotion = isReducedMotionInit();
    this.lastAmbientDrawAt = -Infinity;
    this.drewReducedAmbient = false;
    const fontFamily = 'Inter Variable, Inter, system-ui, sans-serif';

    // 1. DNTU Grand Campus Ground Canvas (1536×1024 — Grass, Paved Roads, Mosaic Courtyard, Sports Pitches)
    const groundKey = 'dntu:ground';
    if (!this.textures.exists(groundKey)) {
      this.textures.addCanvas(groundKey, paintDntuGround());
    }
    this.add.image(0, 0, groundKey).setOrigin(0).setDepth(-10);

    // 2. 2.5D Architectural Campus Buildings (EXACTLY 15 'dntu:bldg-*' Images preserved!)
    for (const bldg of DNTU_BUILDINGS) {
      const bldgKey = `dntu:bldg-${bldg.id}`;
      letteredTexture(this, bldgKey, () => bldg.draw());
      const img = this.add.image(bldg.x, bldg.y - bldg.roofHeight, bldgKey).setOrigin(0, 0);
      img.setDepth(bldg.depth ?? bldg.y + bldg.h);
      addLetters(img, bldgKey, 0.5);
    }

    // 3. 2.5D Depth-Sorted Props (Goals, Hoops, Flagpole, Lecture Podium, Fountain, Benches, Lamps)
    for (const prop of DNTU_PROPS) {
      const propKey = `dntu:prop-${prop.id}`;
      letteredTexture(this, propKey, () => prop.draw());
      const img = this.add.image(prop.x, prop.y, propKey).setOrigin(0.5, 1.0);
      img.setDepth(prop.y);
      addLetters(img, propKey, 0.5);
    }

    // 4. 2.5D Depth-Sorted Campus Trees (Red Phượng Vĩ, Royal Palms, Golden Bells, Grand Banyan)
    for (const tree of DNTU_TREES) {
      const treeKey = `dntu:tree-${tree.kind}-${tree.scale}`;
      if (!this.textures.exists(treeKey)) {
        this.textures.addCanvas(treeKey, drawDntuTree(tree.kind, tree.scale));
      }
      const img = this.add.image(tree.x, tree.y, treeKey).setOrigin(0.5, 0.95);
      img.setDepth(tree.y);
    }

    // Shared direct-scene Graphics for gold-rimmed academic plaques (ZERO new Containers!)
    const plaqueGfx = this.add.graphics().setDepth(2595);
    const drawPlaque = (
      cx: number,
      cy: number,
      bw: number,
      bh: number,
      fillHex: number,
      rimHex = 0xf59e0b,
    ) => {
      plaqueGfx.fillStyle(0x090f1d, 0.55);
      plaqueGfx.fillRoundedRect(cx - bw / 2 + 1, cy - bh / 2 + 1.5, bw, bh, 4);
      plaqueGfx.fillStyle(fillHex, 0.94);
      plaqueGfx.fillRoundedRect(cx - bw / 2, cy - bh / 2, bw, bh, 4);
      plaqueGfx.lineStyle(1.1, rimHex, 0.95);
      plaqueGfx.strokeRoundedRect(cx - bw / 2, cy - bh / 2, bw, bh, 4);
      plaqueGfx.fillStyle(0xfef08a, 0.25);
      plaqueGfx.fillRect(cx - bw / 2 + 3, cy - bh / 2 + 1, bw - 6, 1);
    };

    // 5. Interactive Lecturers, Students, and AI Bot (EXACTLY 6 Containers preserved for campus.spec.ts!)
    const badgeConfig: Record<string, { label: string; offsetY: number; minX?: number; fill: number }> = {
      thay_tan: { label: 'Thầy Tân · Giảng viên DNTU', offsetY: -35, fill: 0x5c1118 },
      sv_minh_khang: { label: 'Minh Khang · Thủ Khoa CNTT', offsetY: -28, fill: 0x10213d },
      sv_thuy_duong: { label: 'Thùy Dương · Truyền thông', offsetY: -34, minX: 23.15 * TILE, fill: 0x5c1118 },
      robot_dntu: { label: 'DNTU-Bot · Trợ Lý AI', offsetY: -34, minX: 23.15 * TILE, fill: 0x0f2544 },
      bao_ve_dntu: { label: 'Bác Bảo Vệ Năm · Cổng Chính', offsetY: 22, fill: 0x10213d },
      hlv_the_thao: { label: 'HLV Tuấn Anh · Thể Thao', offsetY: -34, fill: 0x10213d },
    };

    this.personContainers.clear();
    for (const person of DNTU_PEOPLE) {
      const personTexKey = `dntu:${person.id}`;
      if (!this.textures.exists(personTexKey)) {
        this.textures.addCanvas(personTexKey, drawDntuPerson(person));
      }

      const container = this.add.container(person.x, person.y);
      container.setDepth(person.y + 12);
      this.personContainers.set(person.id, container);

      // Character sprite
      const sprite = this.add.image(0, 0, personTexKey).setOrigin(0.5, 0.7);
      container.add(sprite);

      // Subtle breathing / idle motion (disabled under reducedMotion so tweens === 0)
      if (!reducedMotion) {
        this.tweens.add({
          targets: sprite,
          scaleY: 0.96,
          duration: 1200 + Math.random() * 300,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      // Sleek gold-rimmed dark-navy/crimson direct-scene academic plaque (depth 2600, NOT in a Container!)
      const cfg = badgeConfig[person.id] ?? {
        label: `${person.name} · ${person.role}`,
        offsetY: -36,
        fill: 0x10213d,
      };
      const badgeY = person.y + cfg.offsetY;
      const badgeText = this.add
        .text(person.x, badgeY, cfg.label, {
          fontFamily,
          fontSize: '8.5px',
          fontStyle: 'bold',
          color: '#fef08a',
          padding: { x: 6, y: 2 },
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(2600);
      const minX = Math.max(12, cfg.minX ?? 12) + badgeText.width / 2;
      const maxX = DNTU_COLS * TILE - 12 - badgeText.width / 2;
      const clampedX = Phaser.Math.Clamp(person.x, minX, maxX);
      badgeText.setX(clampedX);
      drawPlaque(clampedX, badgeY, Math.ceil(badgeText.width) + 2, Math.ceil(badgeText.height) + 1, cfg.fill);

      // Interactive on click / tap
      sprite.setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(sprite, () => this.showPersonDialogue(person, container, true));
      this.interactAt(person.x, person.y, person.name, () =>
        this.showPersonDialogue(person, container, true),
      );
    }

    // 5b. Dedicated Trạm Đố Vui Học Bổng DNTU (direct-scene prop + gold plaque, NOT a bldg-* or Container!)
    const scholarX = 27.0 * TILE;
    const scholarY = 18.8 * TILE;
    const lecternKey = 'dntu:prop-scholar-lectern';
    if (!this.textures.exists(lecternKey)) {
      this.textures.addCanvas(lecternKey, drawScholarLectern());
    }
    const openScholarQuiz = () => {
      play('coin');
      this.spawnPixelBurst(scholarX, scholarY - 8, [0xfacc15, 0xfef08a, 0xf59e0b, 0xffffff], 11);
      window.dispatchEvent(new CustomEvent('cozy:open-venue-activity', { detail: { venue: 'university' } }));
    };
    const lecternImg = this.add
      .image(scholarX, scholarY + 9, lecternKey)
      .setOrigin(0.5, 1.0)
      .setDepth(scholarY + 9)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(lecternImg, openScholarQuiz);

    const scholarLabelY = scholarY + 18;
    const scholarLabel = this.add
      .text(scholarX, scholarLabelY, '★ Học Bổng DNTU', {
        fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#fef08a',
        padding: { x: 5, y: 1.5 },
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(2600);
    drawPlaque(
      scholarX,
      scholarLabelY,
      Math.ceil(scholarLabel.width) + 2,
      Math.ceil(scholarLabel.height) + 1,
      0x6b121a,
      0xfacc15,
    );
    const scholarHit = this.add
      .zone(scholarX, scholarY, 46, 52)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(scholarHit, openScholarQuiz);
    this.interactAt(scholarX, scholarY, 'Đố vui Học bổng DNTU', openScholarQuiz);

    // 5c. Auto-welcome quote when entering university: Thầy Tân welcomes player!
    const thayTan = DNTU_PEOPLE.find((p) => p.id === 'thay_tan');
    const thayTanContainer = this.personContainers.get('thay_tan');
    if (thayTan && thayTanContainer && !this.welcomeShown) {
      this.time.delayedCall(500, () => {
        if (this.activeBubble || this.exiting) return;
        this.welcomeShown = true;
        this.showPersonDialogue(thayTan, thayTanContainer, false);
      });
    }

    // 6. Ambient soft campus illumination glow + Live Ambient Graphics Overlay (petals, fountain spray, sun dapples)
    ensureAtmosphereTextures(this);
    this.add
      .image((DNTU_COLS * TILE) / 2, (DNTU_ROWS * TILE) / 2, 'glow:indoor')
      .setScale(4.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.16)
      .setDepth(2000);

    this.ambientGfx = this.add.graphics().setDepth(2100);
    this.renderCampusAtmosphere(0, true);
    bindSceneCleanup(this, () => {
      this.ambientGfx?.destroy();
      this.ambientGfx = null;
      this.lastAmbientDrawAt = -Infinity;
      this.drewReducedAmbient = false;
    });

    // 7. Interactive Library & Information Center (Khu C)
    const libraryHit = this.add
      .zone(18.5 * TILE, 11 * TILE, 160, 60)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(libraryHit, () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '📚 Trung Tâm Thông Tin - Thư Viện DNTU',
        body: 'Thư viện số 4 tầng với 50,000+ đầu sách, cơ sở dữ liệu quốc tế IEEE/Scopus và phòng tự học thông minh mở cửa 24/7!',
      });
    });
    this.interactAt(18.5 * TILE, 15.5 * TILE, 'Thư viện DNTU', () => libraryHit.emit('pointerdown'));

    // 8. Interactive Sân Bóng Đá Cỏ Nhân Tạo (Khu E)
    const soccerHit = this.add
      .zone(7.2 * TILE, 16 * TILE, 200, 140)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(soccerHit, () => {
      play('coin');
      useUi.getState().toast({
        kind: 'reward',
        title: '⚽ Sân Bóng Đá Cỏ Nhân Tạo DNTU',
        body: 'Sân bóng đá cỏ nhân tạo trong khu thể thao DNTU, nơi sinh viên tập luyện và tổ chức các giải giao lưu.',
      });
    });
    this.interactAt(7.2 * TILE, 16 * TILE, 'Sân bóng đá', () => soccerHit.emit('pointerdown'));

    // 9. Interactive Sân Bóng Rổ (Khu E)
    const basketballHit = this.add
      .zone(10 * TILE, 24 * TILE, 120, 80)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(basketballHit, () => {
      play('coin');
      useUi.getState().toast({
        kind: 'reward',
        title: '🏀 Sân Bóng Rổ DNTU',
        body: 'Sân bóng rổ trong khu thể thao DNTU, dành cho các buổi tập và hoạt động giao lưu của sinh viên.',
      });
    });
    this.interactAt(10 * TILE, 24 * TILE, 'Sân bóng rổ', () => basketballHit.emit('pointerdown'));

    // 10. Interactive Trường Quay Media Studio (Khu A South Wing)
    const studioHit = this.add
      .zone(31 * TILE, 24.5 * TILE, 120, 50)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(studioHit, () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '🎬 Trường Quay DNTU Media Studio',
        body: 'Hệ thống trường quay hiện đại phục vụ sản xuất truyền hình, podcast, livestream sự kiện và đồ án sáng tạo nội dung của sinh viên!',
      });
    });
    this.interactAt(31 * TILE, 22.5 * TILE, 'Trường quay DNTU', () => studioHit.emit('pointerdown'));

    // 11. Interactive Vườn Khởi Nghiệp & Sáng Tạo (North Park)
    const startupHit = this.add
      .zone(29 * TILE, 3.5 * TILE, 120, 50)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(startupHit, () => {
      play('coin');
      useUi.getState().toast({
        kind: 'reward',
        title: '💡 Vườn Ươm Sáng Tạo Khởi Nghiệp DNTU',
        body: 'Nơi chắp cánh hàng chục dự án startup sinh viên đạt giải thưởng quốc gia và kết nối quỹ đầu tư doanh nghiệp!',
      });
    });
    this.interactAt(29 * TILE, 6.5 * TILE, 'Vườn khởi nghiệp', () => startupHit.emit('pointerdown'));

    // 12. Interactive Ký Túc Xá & Căng Tin (South-West)
    const canteenHit = this.add
      .zone(7 * TILE, 29 * TILE, 140, 50)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(canteenHit, () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '🍱 Căng Tin & Ký Túc Xá Sinh Viên DNTU',
        body: 'Khu ẩm thực sinh viên nhộn nhịp: Cơm gà xối mỡ, bún bò, bánh mì chả lụa và trà đào cam sả thơm ngon giá hạt dẻ!',
      });
    });
    this.interactAt(7 * TILE, 27.5 * TILE, 'Căng tin DNTU', () => canteenHit.emit('pointerdown'));

    // 13. Interactive Smart Operations Center (Khu G) - required by interior-render.spec.ts!
    this.interactAt(8 * TILE, 4.6 * TILE, 'Điều hành thông minh', () => {
      play('click');
      useUi.getState().toast({
        kind: 'info',
        title: '🖥️ Màn Hình Trung Tâm Điều Hành Thông Minh DNTU',
        body: 'Bảng điều khiển giám sát năng lượng mặt trời, hệ thống phòng thực hành IoT và máy chủ trung tâm!',
      });
    });

    // 14. Interactive DNTU Fitness & Gym (Khu G West)
    this.interactAt(4.5 * TILE, 4.6 * TILE, 'Fitness & Gym', () => {
      play('pop');
      useUi.getState().toast({
        kind: 'reward',
        title: '🏋️ DNTU Fitness & Gym Center (Khu G)',
        body: 'Phòng tập thể hình hiện đại chuẩn quốc tế dành riêng cho sinh viên và giảng viên DNTU: dàn máy tập tạ đa năng, máy chạy bộ cardio và huấn luyện viên tận tình!',
      });
    });

    // 15. Interactive Automotive Workshop (Khu F Bay 1)
    this.interactAt(4.5 * TILE, 9.5 * TILE, 'Xưởng ô tô', () => {
      play('coin');
      useUi.getState().toast({
        kind: 'reward',
        title: '🚗 Xưởng Thực Hành Công Nghệ Ô Tô Khu F',
        body: 'Cầu nâng thủy lực 2 trụ đang nâng chiếc xe thể thao để sinh viên thực hành chẩn đoán hệ thống phun xăng điện tử và cân chỉnh góc đặt bánh xe 3D!',
      });
    });

    // 16. Interactive Precision CNC & Mechanical Lab (Khu F Bay 3)
    this.interactAt(9.5 * TILE, 9.5 * TILE, 'Phòng CNC', () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '⚙️ Trung Tâm Gia Công Cơ Khí Chính Xác & CNC Khu F',
        body: 'Máy phay CNC 5 trục và máy tiện vạn năng công nghệ Đức, nơi sinh viên chế tạo các chi tiết cơ khí chính xác cho các cuộc thi sáng tạo robot Robocon!',
      });
    });

    // 17. Interactive Grand Triumphal Archway (Trụ Sở Chính BGH)
    this.interactAt(35 * TILE, 18.5 * TILE, 'Cổng vòm DNTU', () => {
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '🏛️ Cổng Vòm Khải Hoàn · Trụ Sở Chính DNTU',
        body: 'Cổng vòm Neoclassical tráng lệ biểu tượng của Đại học Công nghệ Đồng Nai, kết nối cổng chính vào sân trung tâm và các khoa đào tạo!',
      });
    });
  }

  protected override onSelfMove(x: number, y: number) {
    // 1. Walk out through Gate 1 (Cổng 1) to return to town
    const nearGate1 = x >= 47 * TILE && y >= 16 * TILE && y <= 24 * TILE;
    const nearGate2 = x >= 47 * TILE && y >= 12 * TILE && y <= 15 * TILE;
    if (!this.exiting && (nearGate1 || nearGate2)) {
      this.exiting = true;
      void net.goTown('university');
    }
  }

  private showPersonDialogue(person: DntuPerson, container: Phaser.GameObjects.Container, fromUser = true) {
    play('pop');
    if (fromUser) {
      useUi.getState().openNpcDialogue(person.id);
    }
    this.activeBubble?.destroy();

    const bubble = this.add.container(container.x, container.y - 56);
    bubble.setDepth(9999);

    const txt = this.add
      .text(0, 0, `"${person.dialogue}"`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '11px',
        color: '#f8fafc',
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        padding: { x: 8, y: 5 },
        wordWrap: { width: 200 },
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5, 0.5);

    bubble.add(txt);
    this.containBubble(bubble, txt);
    this.activeBubble = bubble;

    this.expireBubble(bubble);
  }
}

export class ComGaScene extends InteriorScene {
  private welcomeShown = false;
  private personContainers = new Map<string, Phaser.GameObjects.Container>();

  constructor() {
    super('comga');
  }

  protected worldSize() {
    return { width: COMGA_COLS * TILE, height: COMGA_ROWS * TILE };
  }

  protected blockers() {
    return COMGA_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'comga';
  }

  protected override onSelfMove(x: number, y: number) {
    if (!this.exiting && y >= (COMGA_ROWS - 0.8) * TILE && x >= 7 * TILE && x <= 11 * TILE) {
      this.exiting = true;
      void net.goTown('comga');
    }
  }

  private spawnPixelBurst(x: number, y: number, colors: readonly number[], count = 8) {
    const reduced = useUi.getState().reducedMotion;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.45 - 0.22);
      const dist = 10 + Math.random() * 14;
      const size = i % 2 === 0 ? 3 : 2;
      const color = colors[i % colors.length] ?? 0xfef08a;
      const spark = this.add
        .rectangle(x + (Math.random() * 8 - 4), y + (Math.random() * 6 - 3), size, size, color)
        .setDepth(2100);
      if (reduced) {
        this.time.delayedCall(260, () => spark.destroy());
      } else {
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * dist,
          y: spark.y + Math.sin(angle) * dist - 10,
          alpha: 0,
          scale: 0.4,
          duration: 460 + Math.random() * 220,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  protected buildWorld() {
    const reducedMotion = useUi.getState().reducedMotion;

    // 1. Cơm Gà 68 18×12 Indochine interior canvas texture (preserve 'comga:interior' key!)
    const texKey = 'comga:interior';
    if (!this.textures.exists(texKey)) {
      this.textures.addCanvas(texKey, paintComGaInterior());
    }
    this.add.image(0, 0, texKey).setOrigin(0).setDepth(-10);

    // 1b. Ultra-crisp high-DPI Vietnamese signage overlaid cleanly on painted Indochine frames
    const fontFamily = 'Inter Variable, Inter, system-ui, sans-serif';
    this.add
      .text(288, 17, '🍗 CƠM GÀ XỐI MỠ 68 · BIÊN HÒA 🍗', {
        fontFamily,
        fontSize: '10.5px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#450a0a',
        strokeThickness: 2,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(288, 29.5, 'ĐẶC SẢN GIA TRUYỀN · ĐÙI GÓC TƯ · GỎI GÀ XÉ PHAY', {
        fontFamily,
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#fde68a',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(78, 15, 'THỰC ĐƠN 68', {
        fontFamily,
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#fef08a',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(518, 68, 'TRÀ ĐÁ', {
        fontFamily,
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0c4a6e',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(288, 368, '↓ LỐI RA THỊ TRẤN', {
        fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#450a0a',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // 2. Five Living Interactive Biên Hòa NPCs (Anh Sáu, Chị Lan, Chú Ba Shipper, Bé Vy, Ông Tư)
    this.personContainers.clear();
    for (const person of COMGA_PEOPLE) {
      const personTexKey = `comga:${person.id}`;
      if (!this.textures.exists(personTexKey)) {
        this.textures.addCanvas(personTexKey, drawComGaPerson(person));
      }

      const container = this.add.container(person.x, person.y);
      container.setDepth(person.y + 12);
      this.personContainers.set(person.id, container);

      const sprite = this.add.image(0, 0, personTexKey).setOrigin(0.5, 0.7);
      container.add(sprite);

      if (!reducedMotion) {
        this.tweens.add({
          targets: sprite,
          scaleY: 0.96,
          duration: 1200 + Math.random() * 320,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      // Compact gold-rimmed crimson lacquer nameplate tucked cleanly below feet (ZERO overlap on signboard, counters, or plates!)
      const badgeText = this.add
        .text(0, 19, person.name, {
          fontFamily,
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#fef08a',
          padding: { x: 5, y: 1.5 },
          resolution: 3,
        })
        .setOrigin(0.5, 0.5);
      const minX = TILE + 6 + badgeText.width / 2;
      const maxX = COMGA_COLS * TILE - TILE - 6 - badgeText.width / 2;
      const badgeOffsetX = Phaser.Math.Clamp(person.x, minX, maxX) - person.x;
      badgeText.setX(badgeOffsetX);

      const bw = Math.ceil(badgeText.width) + 2;
      const bh = Math.ceil(badgeText.height) + 1;
      const badgeBg = this.add.graphics();
      badgeBg.fillStyle(0x5c1414, 0.92);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      badgeBg.lineStyle(1, 0xf59e0b, 0.9);
      badgeBg.strokeRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      container.add(badgeBg);
      container.add(badgeText);

      sprite.setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(sprite, () => this.showPersonDialogue(person, container, true));
      this.interactAt(person.x, person.y, person.name, () =>
        this.showPersonDialogue(person, container, true),
      );
    }

    // Auto-welcome when entering: Anh Sáu greets player
    const anhSau = COMGA_PEOPLE.find((p) => p.id === 'anh_sau_chu_quan');
    const anhSauContainer = this.personContainers.get('anh_sau_chu_quan');
    if (anhSau && anhSauContainer && !this.welcomeShown) {
      this.time.delayedCall(500, () => {
        if (this.activeBubble || this.exiting) return;
        this.welcomeShown = true;
        this.showPersonDialogue(anhSau, anhSauContainer, false);
      });
    }

    // 3. Live Ambient Atmosphere: 4 Softly Breathing Hanging-Lantern Halos + Rising Kitchen Steam Wisps
    ensureAtmosphereTextures(this);

    const lanternSpots: [number, number][] = [
      [4.7 * TILE, 5.2 * TILE],
      [13.3 * TILE, 5.2 * TILE],
      [4.7 * TILE, 8.2 * TILE],
      [13.3 * TILE, 8.2 * TILE],
    ];
    lanternSpots.forEach(([lx, ly], idx) => {
      const halo = this.add
        .image(lx, ly, 'glow:indoor')
        .setScale(1.45)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.18)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: halo,
          alpha: { from: 0.14, to: 0.24 },
          scale: { from: 1.4, to: 1.54 },
          duration: 2400 + idx * 320,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    });

    // Warm crimson-amber lantern point glows flanking the main signboard
    for (const lx of [130, 446]) {
      const glow = this.add
        .image(lx, 18, 'glow:lantern')
        .setScale(0.55)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.32)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: glow,
          alpha: { from: 0.24, to: 0.4 },
          duration: 1800,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    }

    // Soft rising white/warm culinary steam wisps over Fryer, Rice Wok & Soup Cauldron
    if (!reducedMotion) {
      const steamSources = [
        { x: 2.0 * TILE, y: 2.05 * TILE, tint: 0xfff7ed, delay: 780 }, // Fryer oil steam
        { x: 7.25 * TILE, y: 2.0 * TILE, tint: 0xffffff, delay: 920 }, // Turmeric rice wok
        { x: 10.35 * TILE, y: 2.0 * TILE, tint: 0xf8fafc, delay: 860 }, // Cải ngọt soup cauldron
      ];
      const steamPool: Phaser.GameObjects.Image[] = [];
      const MAX_STEAM = 18;
      for (const src of steamSources) {
        this.time.addEvent({
          delay: src.delay,
          loop: true,
          callback: () => {
            if (!this.sys || !this.sys.displayList || !this.scene.isActive()) return;
            let puff = steamPool.find((img) => !img.active);
            if (!puff) {
              if (steamPool.length >= MAX_STEAM) return;
              puff = this.add.image(src.x, src.y, 'particle:smoke').setOrigin(0.5);
              steamPool.push(puff);
            }
            puff
              .setActive(true)
              .setVisible(true)
              .setTint(src.tint)
              .setPosition(src.x + (Math.random() * 12 - 6), src.y)
              .setScale(0.32)
              .setAlpha(0.45)
              .setDepth(1985);
            const target = puff;
            this.tweens.add({
              targets: target,
              y: src.y - 22 - Math.random() * 10,
              x: target.x + (Math.random() * 10 - 5),
              scale: 0.85,
              alpha: 0,
              duration: 1550 + Math.random() * 350,
              ease: 'Quad.easeOut',
              onComplete: () => {
                target.setActive(false).setVisible(false);
              },
            });
          },
        });
      }
    }

    // 4. Interactive Station 1: Bếp Xối Mỡ Da Giòn -> Opens REAL ComgaFryerModal Minigame!
    const openFryerMinigame = () => {
      play('pop');
      this.spawnPixelBurst(2.0 * TILE, 2.2 * TILE, [0xf59e0b, 0xfef08a, 0xef4444], 7);
      window.dispatchEvent(new CustomEvent('cozy:open-venue-activity', { detail: { venue: 'comga' } }));
    };
    const fryerHit = this.add
      .zone(2.0 * TILE, 2.35 * TILE, 58, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(fryerHit, openFryerMinigame);
    const showcaseHit = this.add
      .zone(5.15 * TILE, 2.15 * TILE, 56, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(showcaseHit, openFryerMinigame);
    this.interactAt(2.0 * TILE, 3.5 * TILE, 'Bếp Xối Mỡ Da Giòn', openFryerMinigame);

    // 5. Interactive Station 2: Quầy Cơm Nghệ & Bếp Nông Sản -> Opens Farm-to-Table Kitchen Panel!
    const openKitchenPanel = () => {
      play('pop');
      useUi.getState().setPanel('kitchen');
    };
    const riceHit = this.add
      .zone(7.25 * TILE, 2.35 * TILE, 64, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(riceHit, openKitchenPanel);
    const soupHit = this.add
      .zone(10.65 * TILE, 2.35 * TILE, 60, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(soupHit, openKitchenPanel);
    this.interactAt(7.3 * TILE, 3.5 * TILE, 'Quầy Cơm Nghệ · Bếp Nông Sản', openKitchenPanel);

    // 6. Interactive Station 3: Bình Trà Đá Miễn Phí -> Cyan/White Sparkle Burst + Refreshing Toast!
    const pourIcedTea = () => {
      play('splash');
      this.spawnPixelBurst(16.15 * TILE, 2.35 * TILE, [0x38bdf8, 0xbae6fd, 0xffffff, 0x0ea5e9], 10);
      useUi.getState().toast({
        kind: 'reward',
        title: '🧊 Bình Trà Đá Miễn Phí 68',
        body: '🧊 Rót ly trà đá chanh miễn phí — mát rượi giữa trưa Biên Hòa!',
      });
    };
    const teaHit = this.add
      .zone(16.15 * TILE, 2.25 * TILE, 50, 46)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(teaHit, pourIcedTea);
    this.interactAt(16.0 * TILE, 3.5 * TILE, 'Bình Trà Đá Miễn Phí', pourIcedTea);

    // 7. Interactive Station 4: Bàn Ăn Cơm Gà 68 (Table 2 & Table 5) -> Golden Sparkles + Cozy Dining Toast!
    const enjoyDiningTable = (tx: number, ty: number) => {
      play('coin');
      this.spawnPixelBurst(tx, ty, [0xfbbf24, 0xfef08a, 0xf97316, 0xffffff], 9);
      useUi.getState().toast({
        kind: 'reward',
        title: '🍗 Bàn Ăn Cơm Gà 68 Biên Hòa',
        body: 'Cùng bạn bè thưởng thức đùi gà góc tư da giòn rụm, cơm đỏ nghệ tơi hạt, canh cải ngọt và đồ chua giòn mát!',
      });
    };
    const table2Hit = this.add
      .zone(9.0 * TILE, 5.5 * TILE, 96, 36)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(table2Hit, () => enjoyDiningTable(9.0 * TILE, 5.4 * TILE));
    this.interactAt(9.0 * TILE, 6.45 * TILE, 'Bàn Ăn Cơm Gà 68', () =>
      enjoyDiningTable(9.0 * TILE, 5.4 * TILE),
    );

    const table5Hit = this.add
      .zone(9.0 * TILE, 8.5 * TILE, 96, 36)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(table5Hit, () => enjoyDiningTable(9.0 * TILE, 8.4 * TILE));
    // Anchor on Table 5 north dining-aisle edge so COMGA_SPAWN (9*TILE, 9.8*TILE) stays clean for quick E fryer launch
    this.interactAt(9.0 * TILE, 7.65 * TILE, 'Bàn Ăn Cơm Gà 68', () =>
      enjoyDiningTable(9.0 * TILE, 8.4 * TILE),
    );

    // 8. Clickable Wall Storytelling Props (Menu Board & Vintage Calendar / Biên Hòa Ceramic Shelf)
    const menuHit = this.add.zone(78, 25, 88, 36).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(menuHit, () => {
      play('click');
      useUi.getState().toast({
        kind: 'info',
        title: '📋 Thực Đơn Cơm Gà Xối Mỡ 68',
        body: 'Đùi Góc Tư Da Giòn 45k · Cánh Gà Mắm Tỏi 38k · Gỏi Gà Xé Phay 55k · Trà Đá Chanh Miễn Phí 0đ!',
      });
    });

    const shelfHit = this.add.zone(497, 25, 88, 36).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(shelfHit, () => {
      play('pop');
      this.spawnPixelBurst(503, 25, [0xfbbf24, 0xfef08a, 0x2dd4bf], 6);
      useUi.getState().toast({
        kind: 'info',
        title: '🐱 Mèo Thần Tài & Gốm Biên Hòa',
        body: 'Bình gốm men trổ đồng truyền thống Biên Hòa bên cạnh chú Mèo Thần Tài vẫy tay cầu chúc quán 68 luôn đắt khách!',
      });
    });
  }

  private showPersonDialogue(person: ComGaPerson, container: Phaser.GameObjects.Container, fromUser = true) {
    play('pop');
    if (fromUser) {
      useUi.getState().openNpcDialogue(person.id);
    }
    this.activeBubble?.destroy();

    const bubble = this.add.container(container.x, container.y - 52);
    bubble.setDepth(9999);

    const txt = this.add
      .text(0, 0, `"${person.dialogue}"`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10.5px',
        color: '#fef08a',
        backgroundColor: 'rgba(115, 22, 22, 0.96)',
        padding: { x: 8, y: 5 },
        wordWrap: { width: 210 },
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5, 0.5);

    bubble.add(txt);
    this.containBubble(bubble, txt);
    this.activeBubble = bubble;

    this.expireBubble(bubble);
  }
}

export class BidaScene extends InteriorScene {
  private static builtWithReducedMotion: boolean | null = null;
  private welcomeShown = false;
  private personContainers = new Map<string, Phaser.GameObjects.Container>();
  private demoGfx: Phaser.GameObjects.Graphics | null = null;
  private demoElapsed = 0;
  private demoDrawAccMs = 0;
  private drewReducedDemo = false;
  private emitSteamFn: (() => void) | null = null;

  constructor(key = 'bida') {
    super(key);
  }

  protected worldSize() {
    return { width: BIDA_COLS * TILE, height: BIDA_ROWS * TILE };
  }

  protected blockers() {
    return BIDA_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'bida';
  }

  override create() {
    super.create();
    this.cameras.main.setBackgroundColor('#120a07');
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    if (!this.demoGfx) return;
    const ui = useUi.getState();
    if (ui.reducedMotion) {
      if (!this.drewReducedDemo) {
        this.drewReducedDemo = true;
        this.renderLiveDemoOverlay(this.demoElapsed);
      }
      return;
    }
    this.drewReducedDemo = false;
    const stepMs = Math.min(delta, 50);
    this.demoElapsed += stepMs * 0.001;
    this.demoDrawAccMs += stepMs;
    const cadence = ui.graphicsQuality === 'performance' ? 90 : 50;
    if (this.demoDrawAccMs >= cadence) {
      this.demoDrawAccMs = 0;
      this.renderLiveDemoOverlay(this.demoElapsed);
    }
  }

  protected override onSelfMove(x: number, y: number) {
    if (!this.exiting && y >= (BIDA_ROWS - 0.8) * TILE && x >= 8 * TILE && x <= 12 * TILE) {
      this.exiting = true;
      void net.goTown('bida');
    }
  }

  private spawnPixelBurst(x: number, y: number, colors: readonly number[], count = 8) {
    const reduced = useUi.getState().reducedMotion;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.45 - 0.22);
      const dist = 10 + Math.random() * 14;
      const size = i % 2 === 0 ? 3 : 2;
      const color = colors[i % colors.length] ?? 0xfacc15;
      const spark = this.add
        .rectangle(x + (Math.random() * 8 - 4), y + (Math.random() * 6 - 3), size, size, color)
        .setDepth(2100);
      if (reduced) {
        this.time.delayedCall(260, () => spark.destroy());
      } else {
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * dist,
          y: spark.y + Math.sin(angle) * dist - 10,
          alpha: 0,
          scale: 0.4,
          duration: 460 + Math.random() * 220,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  /** Renders live miniature demonstration shots, cue-tip glints & overhead LED sheen on 1 Graphics object (zero per-frame allocs). */
  private renderLiveDemoOverlay(t: number) {
    const g = this.demoGfx;
    if (!g) return;
    g.clear();

    const easeOut = demoEaseOut;
    const lerp = demoLerp;

    const drawMiniBall = (bx: number, by: number, color: number, rad: number, striped = false, alpha = 1) => {
      g.fillStyle(0x050a0e, 0.46 * alpha);
      g.fillEllipse(bx + 1, by + 1.5, rad * 2.1, rad * 1.6);
      g.fillStyle(striped ? 0xf8fafc : color, alpha);
      g.fillCircle(bx, by, rad);
      if (striped) {
        g.fillStyle(color, alpha);
        g.fillRect(bx - rad * 0.85, by - 0.9, rad * 1.7, 1.8);
      }
      g.fillStyle(0xffffff, 0.92 * alpha);
      g.fillRect(bx - 1.1, by - 1.2, 1.2, 1.2);
    };

    const drawMiniCue = (bx: number, by: number, angle: number, pullback: number, alpha: number) => {
      const tipDist = 4 + pullback;
      const buttDist = tipDist + 26;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tx = bx - cos * tipDist;
      const ty = by - sin * tipDist;
      const mx = bx - cos * (tipDist + 13);
      const my = by - sin * (tipDist + 13);
      const ex = bx - cos * buttDist;
      const ey = by - sin * buttDist;
      g.lineStyle(2.2, 0x111827, alpha);
      g.lineBetween(mx, my, ex, ey);
      g.lineStyle(1.6, 0xfde68a, alpha);
      g.lineBetween(tx, ty, mx, my);
      g.fillStyle(0x38bdf8, alpha);
      g.fillCircle(tx, ty, 1.3);
      // Crisp Kamui cue-tip glint
      if (pullback < 2.2) {
        g.fillStyle(0xfffbeb, 0.75 * alpha);
        g.fillRect(tx - 1, ty - 1, 2, 2);
      }
    };

    // -----------------------------------------------------------------------
    // 1. TABLE 2 (Carom 3 Băng — felt x: 410..550, y: 160..208): 3-Cushion Bank!
    // -----------------------------------------------------------------------
    {
      const cyc = t % 8.0;
      let wx = 442;
      let wy = 186;
      let yx = 470;
      let yy = 184;
      let rx = 456;
      let ry = 171;
      let ringAlpha = 0;
      let ringR = 0;

      if (cyc < 1.15) {
        // Aim & draw cue smoothly behind White ball
        const pull = cyc < 0.75 ? (cyc / 0.75) * 6 : (1 - (cyc - 0.75) / 0.4) * 6;
        drawMiniCue(wx, wy, -0.07, pull, 0.92);
      } else if (cyc < 1.7) {
        // White approaches Yellow
        const u = (cyc - 1.15) / 0.55;
        wx = lerp(442, 464, u);
        wy = lerp(186, 184, u);
      } else if (cyc < 2.55) {
        // Cushion 1 (Top rail at 482, 163) while Yellow glances to lower-right
        const u = (cyc - 1.7) / 0.85;
        wx = lerp(464, 496, u);
        wy = lerp(184, 163, u);
        yx = lerp(470, 502, easeOut(u));
        yy = lerp(184, 198, easeOut(u));
      } else if (cyc < 3.4) {
        // Cushion 2 (Right rail at 546, 186)
        const u = (cyc - 2.55) / 0.85;
        wx = lerp(496, 546, u);
        wy = lerp(163, 186, u);
        yx = 502;
        yy = 198;
      } else if (cyc < 4.35) {
        // Cushion 3 (Bottom rail at 504, 205)
        const u = (cyc - 3.4) / 0.95;
        wx = lerp(546, 504, u);
        wy = lerp(186, 205, u);
        yx = 502;
        yy = 198;
      } else if (cyc < 5.35) {
        // Glides cleanly into Red ball at (458, 173) -> 3-Cushion Score!
        const u = easeOut((cyc - 4.35) / 1.0);
        wx = lerp(504, 461, u);
        wy = lerp(205, 175, u);
        yx = 502;
        yy = 198;
        if (u > 0.78) {
          const hitU = (u - 0.78) / 0.22;
          rx = lerp(456, 444, easeOut(hitU));
          ry = lerp(171, 166, easeOut(hitU));
          ringAlpha = (1 - hitU) * 0.85;
          ringR = 3 + hitU * 8;
        }
      } else if (cyc < 7.0) {
        wx = 461;
        wy = 175;
        yx = 502;
        yy = 198;
        rx = 444;
        ry = 166;
      } else {
        // Smooth reset glide
        const u = easeOut((cyc - 7.0) / 1.0);
        wx = lerp(461, 442, u);
        wy = lerp(175, 186, u);
        yx = lerp(502, 470, u);
        yy = lerp(198, 184, u);
        rx = lerp(444, 456, u);
        ry = lerp(166, 171, u);
      }

      if (ringAlpha > 0.02) {
        g.lineStyle(1.4, 0xfde047, ringAlpha);
        g.strokeCircle(rx, ry, ringR);
      }
      drawMiniBall(yx, yy, 0xfacc15, 2.9);
      drawMiniBall(rx, ry, 0xef4444, 2.9);
      drawMiniBall(wx, wy, 0xf8fafc, 2.9);
    }

    // -----------------------------------------------------------------------
    // 2. TABLE 3 (VIP Pool & 9-Ball — felt x: 90..230, y: 264..312): Corner Pot!
    // -----------------------------------------------------------------------
    {
      const cyc = (t + 2.3) % 7.2;
      let cx = 128;
      let cy = 294;
      let b9x = 186;
      let b9y = 279;
      let b9Alpha = 1;
      let potRingA = 0;
      let potRingR = 0;

      if (cyc < 1.1) {
        const pull = cyc < 0.72 ? (cyc / 0.72) * 5.5 : (1 - (cyc - 0.72) / 0.38) * 5.5;
        drawMiniCue(cx, cy, -0.25, pull, 0.92);
      } else if (cyc < 1.75) {
        const u = (cyc - 1.1) / 0.65;
        cx = lerp(128, 181, u);
        cy = lerp(294, 281, u);
      } else if (cyc < 2.95) {
        // 9-Ball streaks straight into top-right pocket (228, 266) while White draws gracefully to center!
        const u = (cyc - 1.75) / 1.2;
        const pU = Math.min(1, u * 1.18);
        b9x = lerp(186, 228, pU);
        b9y = lerp(279, 266, pU);
        b9Alpha = pU > 0.82 ? Math.max(0, 1 - (pU - 0.82) / 0.18) : 1;
        if (pU > 0.76) {
          const rU = (pU - 0.76) / 0.24;
          potRingA = (1 - rU) * 0.9;
          potRingR = 3 + rU * 7.5;
        }
        cx = lerp(181, 166, easeOut(u));
        cy = lerp(281, 290, easeOut(u));
      } else if (cyc < 6.0) {
        cx = 166;
        cy = 290;
        b9Alpha = 0;
      } else {
        // Smooth respot shimmer
        const u = easeOut((cyc - 6.0) / 1.2);
        cx = lerp(166, 128, u);
        cy = lerp(290, 294, u);
        b9Alpha = u;
      }

      if (potRingA > 0.02) {
        g.lineStyle(1.4, 0xfde047, potRingA);
        g.strokeCircle(228, 266, potRingR);
      }
      if (b9Alpha > 0.02) {
        drawMiniBall(b9x, b9y, 0xfacc15, 2.6, true, b9Alpha);
      }
      drawMiniBall(cx, cy, 0xf8fafc, 2.65);
    }

    // -----------------------------------------------------------------------
    // 3. TABLE 4 (Chung Kết H2S — felt x: 410..550, y: 264..312): Finals Carom!
    // -----------------------------------------------------------------------
    {
      const cyc = (t + 4.8) % 9.0;
      let wx = 446;
      let wy = 295;
      let rx = 474;
      let ry = 297;
      let yx = 464;
      let yy = 275;
      let finalsRingA = 0;
      let finalsRingR = 0;

      if (cyc < 1.25) {
        const pull = cyc < 0.85 ? (cyc / 0.85) * 6 : (1 - (cyc - 0.85) / 0.4) * 6;
        drawMiniCue(wx, wy, 0.08, pull, 0.94);
      } else if (cyc < 1.8) {
        const u = (cyc - 1.25) / 0.55;
        wx = lerp(446, 469, u);
        wy = lerp(295, 297, u);
      } else if (cyc < 2.6) {
        // Cushion 1 (Bottom rail 496, 309) while Red rolls toward right-bottom
        const u = (cyc - 1.8) / 0.8;
        wx = lerp(469, 496, u);
        wy = lerp(297, 309, u);
        rx = lerp(474, 526, easeOut(u));
        ry = lerp(297, 295, easeOut(u));
      } else if (cyc < 3.55) {
        // Cushion 2 (Right rail 546, 286)
        const u = (cyc - 2.6) / 0.95;
        wx = lerp(496, 546, u);
        wy = lerp(309, 286, u);
        rx = 526;
        ry = 295;
      } else if (cyc < 4.55) {
        // Cushion 3 (Top rail 506, 267)
        const u = (cyc - 3.55) / 1.0;
        wx = lerp(546, 506, u);
        wy = lerp(286, 267, u);
        rx = 526;
        ry = 295;
      } else if (cyc < 5.65) {
        // Glides cleanly to kiss Yellow ball at (464, 275)!
        const u = easeOut((cyc - 4.55) / 1.1);
        wx = lerp(506, 469, u);
        wy = lerp(267, 276, u);
        rx = 526;
        ry = 295;
        if (u > 0.8) {
          const hitU = (u - 0.8) / 0.2;
          yx = lerp(464, 452, easeOut(hitU));
          yy = lerp(275, 279, easeOut(hitU));
          finalsRingA = (1 - hitU) * 0.92;
          finalsRingR = 3 + hitU * 9;
        }
      } else if (cyc < 7.8) {
        wx = 469;
        wy = 276;
        rx = 526;
        ry = 295;
        yx = 452;
        yy = 279;
      } else {
        const u = easeOut((cyc - 7.8) / 1.2);
        wx = lerp(469, 446, u);
        wy = lerp(276, 295, u);
        rx = lerp(526, 474, u);
        ry = lerp(295, 297, u);
        yx = lerp(452, 464, u);
        yy = lerp(279, 275, u);
      }

      if (finalsRingA > 0.02) {
        g.lineStyle(1.6, 0xfef08a, finalsRingA);
        g.strokeCircle(yx, yy, finalsRingR);
      }
      drawMiniBall(rx, ry, 0xef4444, 2.95);
      drawMiniBall(yx, yy, 0xfacc15, 2.95);
      drawMiniBall(wx, wy, 0xf8fafc, 2.95);
    }

    // -----------------------------------------------------------------------
    // 4. Subtle Animated Overhead LED Canopy Sheen & Trophy / Cue-Tip Glints
    // -----------------------------------------------------------------------
    const sheenWave = (Math.sin(t * 1.45) + 1) * 0.5;
    for (let i = 0; i < BIDA_TABLE_LAYOUT.length; i++) {
      const tbl = BIDA_TABLE_LAYOUT[i]!;
      const barW = 102;
      const barX = tbl.rect.x + (tbl.rect.w - barW) / 2;
      const barY = tbl.rect.y - 5;
      const sweepOffset = (t * 22 + i * 29) % (barW - 18);
      g.fillStyle(tbl.id === 'table_4' ? 0xfef08a : 0xffffff, 0.14 + sheenWave * 0.16);
      g.fillRect(barX + sweepOffset, barY, 18, 1.5);
    }

    // Twinkling star glints on the golden Championship Cups in the back glass vaults
    const glintA = 0.25 + 0.65 * Math.abs(Math.sin(t * 2.1));
    const glintB = 0.25 + 0.65 * Math.abs(Math.sin(t * 2.1 + 1.5));
    g.fillStyle(0xffffff, glintA);
    g.fillRect(216, 54, 5, 1);
    g.fillRect(218, 52, 1, 5);
    g.fillStyle(0xffffff, glintB);
    g.fillRect(408, 54, 5, 1);
    g.fillRect(410, 52, 1, 5);
  }

  protected buildWorld() {
    const reducedMotion = isReducedMotionInit();
    this.demoElapsed = 0;
    this.demoDrawAccMs = 0;
    this.drewReducedDemo = false;
    this.demoGfx = null;
    this.emitSteamFn = null;

    // 1. CLB Bida H2S 20×13 Luxury Matchroom / Predator Lounge texture (preserve 'bida:interior' key!)
    const texKey = 'bida:interior';
    if (this.textures.exists(texKey) && BidaScene.builtWithReducedMotion !== reducedMotion) {
      this.textures.remove(texKey);
    }
    if (!this.textures.exists(texKey)) {
      this.textures.addCanvas(texKey, paintBidaInterior({ staticDemoBalls: reducedMotion }));
      BidaScene.builtWithReducedMotion = reducedMotion;
    }
    this.add.image(0, 0, texKey).setOrigin(0).setDepth(-10);

    // 1b. Ultra-crisp high-DPI (resolution: 3) Vietnamese signage overlaid cleanly on gilded frames
    const fontFamily = 'Inter Variable, Inter, system-ui, sans-serif';
    this.add
      .text(320, 17.5, 'CLB BIDA H2S · BIÊN HÒA', {
        fontFamily,
        fontSize: '10.5px',
        fontStyle: 'bold',
        color: '#fde047',
        stroke: '#160c08',
        strokeThickness: 2,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(320, 30.5, 'PRO CHAMPIONSHIP · POOL 8-BALL · 9-BALL & CAROM 3 BĂNG', {
        fontFamily,
        fontSize: '5.5px',
        fontStyle: 'bold',
        color: '#6ee7b7',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Left Back-Wall Craft Bar Plaque
    this.add
      .text(91, 18.5, 'QUẦY BAR H2S', {
        fontFamily,
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#fde047',
        stroke: '#260b10',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(91, 28.5, 'ESPRESSO · COLD BREW', {
        fontFamily,
        fontSize: '4.9px',
        fontStyle: 'bold',
        color: '#fcd34d',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Right Back-Wall Carbon Cue Pro Plaque
    this.add
      .text(549, 18.5, 'CƠ CARBON PRO', {
        fontFamily,
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#67e8f9',
        stroke: '#042f2e',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(549, 28.5, 'PREDATOR · MEZZ · KAMUI', {
        fontFamily,
        fontSize: '4.9px',
        fontStyle: 'bold',
        color: '#fde68a',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Center Live Tournament LED TV Header & Match Readout
    this.add
      .text(320, 54, '🏆 GIẢI ĐẤU H2S OPEN · LIVE TV', {
        fontFamily,
        fontSize: '5.5px',
        fontStyle: 'bold',
        color: '#fde047',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(320, 66, 'MINH LONG  8  -  6  ANH TUẤN', {
        fontFamily,
        fontSize: '5.1px',
        fontStyle: 'bold',
        color: '#6ee7b7',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Crisp South Entrance Mat Signage
    this.add
      .text(320, 400, '↓ LỐI RA THỊ TRẤN', {
        fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#450a0a',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Micro crisp poster titles on the 4 side-wall championship club posters
    for (const [px, py, title, color] of [
      [15, 167, '8-BALL', '#fde047'],
      [15, 291, 'CAROM', '#93c5fd'],
      [625, 167, 'H2S', '#fde047'],
      [625, 291, 'CUE', '#67e8f9'],
    ] as const) {
      this.add
        .text(px, py, title, {
          fontFamily,
          fontSize: '4.4px',
          fontStyle: 'bold',
          color,
          stroke: '#160c08',
          strokeThickness: 1,
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-9);
    }

    // 2. All 4 Interactive Championship Tables + Brass Number Pendants (01..04) & Live Status Badges
    const tableUiMeta: Record<
      string,
      {
        num: string;
        mode: '8ball' | 'carom' | '9ball';
        displayTitle: string;
        statusText: string;
        statusBg: number;
        statusStroke: number;
        statusFg: string;
        labelColor: string;
        burstColors: readonly number[];
        toastBody: string;
      }
    > = {
      table_1: {
        num: '01',
        mode: '8ball',
        displayTitle: 'BÀN 01 · POOL 8-BALL',
        statusText: '● MỞ',
        statusBg: 0x064e3b,
        statusStroke: 0x34d399,
        statusFg: '#a7f3d0',
        labelColor: '#6ee7b7',
        burstColors: [0x10b981, 0xfde047, 0xffffff],
        toastBody: 'Đang vào Bàn 01 · Pool 8-Ball! Chọn đấu 1v1 cùng bạn bè hoặc tập đi chấm ngay.',
      },
      table_2: {
        num: '02',
        mode: 'carom',
        displayTitle: 'BÀN 02 · CAROM 3 BĂNG',
        statusText: '● LIVE',
        statusBg: 0x1e3a8a,
        statusStroke: 0x38bdf8,
        statusFg: '#bae6fd',
        labelColor: '#93c5fd',
        burstColors: [0x38bdf8, 0xfacc15, 0xef4444],
        toastBody: 'Đang vào Bàn 02 · Carom 3 Băng chuẩn UMB! Chinh phục những cú đánh 3 băng nghệ thuật.',
      },
      table_3: {
        num: '03',
        mode: '9ball',
        displayTitle: 'BÀN 03 · VIP 9-BALL',
        statusText: '★ VIP',
        statusBg: 0x581022,
        statusStroke: 0xfb7185,
        statusFg: '#fecdd3',
        labelColor: '#fda4af',
        burstColors: [0xfb7185, 0xfacc15, 0x34d399],
        toastBody: 'Đang vào Bàn 03 · VIP Pool & 9-Ball! Dọn bàn tốc độ từ bi 1 đến bi 9 vàng rực.',
      },
      table_4: {
        num: '04',
        mode: '8ball',
        displayTitle: 'BÀN 04 · CHUNG KẾT',
        statusText: '★ LIVE',
        statusBg: 0x451a03,
        statusStroke: 0xfacc15,
        statusFg: '#fef08a',
        labelColor: '#fde047',
        burstColors: [0xf59e0b, 0xfef08a, 0x3b82f6],
        toastBody:
          'Đang bước lên Sân Khấu Chung Kết Bàn 04 H2S Open! Khẳng định đẳng cấp cơ thủ số 1 Biên Hòa.',
      },
    };

    const pendantGfx = this.add.graphics().setDepth(-8);

    for (const tbl of BIDA_TABLE_LAYOUT) {
      const meta = tableUiMeta[tbl.id] ?? tableUiMeta.table_1!;

      // Overhead Brushed-Brass Table Number Pendant ('01'..'04') mounted cleanly on canopy center
      const px = tbl.x;
      const py = tbl.rect.y - 6.5;
      pendantGfx.fillStyle(0x0b0f17, 0.96);
      pendantGfx.fillRoundedRect(px - 10, py - 4.5, 20, 9, 2.5);
      pendantGfx.lineStyle(1, tbl.id === 'table_4' ? 0xfef08a : 0xd4af37, 0.96);
      pendantGfx.strokeRoundedRect(px - 10, py - 4.5, 20, 9, 2.5);
      this.add
        .text(px, py, meta.num, {
          fontFamily,
          fontSize: '5.8px',
          fontStyle: 'bold',
          color: '#fef08a',
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-8);

      // Crisp Bottom Table Label + Inline Live Match Status Badge (zero overlap with NPCs or sofas!)
      const labelY = tbl.rect.y + tbl.rect.h + 12;
      const centerShiftX = tbl.id === 'table_4' ? tbl.x - 18 : tbl.x - 15;
      const titleText = this.add
        .text(centerShiftX, labelY, meta.displayTitle, {
          fontFamily,
          fontSize: '6.2px',
          fontStyle: 'bold',
          color: meta.labelColor,
          stroke: '#160c08',
          strokeThickness: 2.2,
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-8);

      const badgeX = titleText.x + titleText.width / 2 + 15;
      const statusTxt = this.add
        .text(badgeX, labelY, meta.statusText, {
          fontFamily,
          fontSize: '5px',
          fontStyle: 'bold',
          color: meta.statusFg,
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-8);
      const sw = Math.ceil(statusTxt.width) + 6;
      const sh = 9;
      pendantGfx.fillStyle(meta.statusBg, 0.95);
      pendantGfx.fillRoundedRect(badgeX - sw / 2, labelY - sh / 2, sw, sh, 2.5);
      pendantGfx.lineStyle(0.9, meta.statusStroke, 0.92);
      pendantGfx.strokeRoundedRect(badgeX - sw / 2, labelY - sh / 2, sw, sh, 2.5);

      const openTableArena = () => {
        play('bida_cue_strike');
        this.spawnPixelBurst(tbl.x, tbl.y, meta.burstColors, 8);
        useUi.getState().setBidaIntent({
          tab: 'lobby',
          tableId: tbl.id,
          mode: meta.mode,
        });
        useUi.getState().setPanel('bida');
        useUi.getState().toast({
          kind: 'info',
          title: `🎱 ${tbl.name}`,
          body: meta.toastBody,
        });
      };

      const hitZone = this.add
        .zone(tbl.x, tbl.y, tbl.rect.w, tbl.rect.h)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(hitZone, openTableArena);
      this.interactAt(tbl.interactX, tbl.interactY, tbl.name, openTableArena);
    }

    // 3. Five Outlined Animated Billiards Lounge NPCs with Below-Feet Gold-Rimmed Nameplates
    this.personContainers.clear();
    for (const person of BIDA_PEOPLE) {
      const personTexKey = `bida:${person.id}`;
      if (!this.textures.exists(personTexKey)) {
        this.textures.addCanvas(personTexKey, drawBidaPerson(person));
      }

      const container = this.add.container(person.x, person.y);
      container.setDepth(person.y + 12);
      this.personContainers.set(person.id, container);

      const sprite = this.add.image(0, 0, personTexKey).setOrigin(0.5, 0.7);
      container.add(sprite);

      if (!reducedMotion) {
        this.tweens.add({
          targets: sprite,
          scaleY: 0.96,
          duration: 1200 + Math.random() * 320,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      // Sleek gold-rimmed nameplate tucked cleanly BELOW feet (ZERO overlap or bottom-wall clip!)
      const badgeText = this.add
        .text(0, 19, person.name, {
          fontFamily,
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#fef9c3',
          padding: { x: 5, y: 1.5 },
          resolution: 3,
        })
        .setOrigin(0.5, 0.5);
      const minX = TILE + 6 + badgeText.width / 2;
      const maxX = BIDA_COLS * TILE - TILE - 6 - badgeText.width / 2;
      const badgeOffsetX = Phaser.Math.Clamp(person.x, minX, maxX) - person.x;
      badgeText.setX(badgeOffsetX);

      const bw = Math.ceil(badgeText.width) + 2;
      const bh = Math.ceil(badgeText.height) + 1;
      const badgeBg = this.add.graphics();
      badgeBg.fillStyle(person.badgeBg ?? 0x064e3b, 0.94);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      badgeBg.lineStyle(1, person.badgeAccent ?? 0xf59e0b, 0.92);
      badgeBg.strokeRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      container.add(badgeBg);
      container.add(badgeText);

      sprite.setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(sprite, () => this.showPersonDialogue(person, container, true));
      this.interactAt(person.x, person.y, person.name, () =>
        this.showPersonDialogue(person, container, true),
      );
    }

    // Auto-welcome from Anh Tuấn 500ms after entering (dismissed cleanly on Escape!)
    const tuan = BIDA_PEOPLE.find((p) => p.id === 'tuan_quan_ly');
    const tuanContainer = this.personContainers.get('tuan_quan_ly');
    if (tuan && tuanContainer && !this.welcomeShown) {
      this.time.delayedCall(500, () => {
        if (this.activeBubble || this.exiting) return;
        this.welcomeShown = true;
        this.showPersonDialogue(tuan, tuanContainer, false);
      });
    }

    // 4. Live Animated Miniature Billiard Balls & Canopy Sheen Layer (depth = 420, 100% skipped under reducedMotion!)
    if (!reducedMotion) {
      this.demoGfx = this.add.graphics().setDepth(420);
      this.renderLiveDemoOverlay(0);
    }

    // 5. Live Ambient Warm Club Phaser Atmosphere: 4 Breathing Pendant Light Pools + Rising Espresso Steam!
    ensureAtmosphereTextures(this);

    BIDA_TABLE_LAYOUT.forEach((tbl, idx) => {
      const tint = tbl.id === 'table_4' ? 0xfbbf24 : tbl.kind === 'carom' ? 0x60a5fa : 0x34d399;
      const pool = this.add
        .image(tbl.x, tbl.y, 'glow:indoor')
        .setScale(tbl.id === 'table_4' ? 1.54 : 1.42)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(tbl.id === 'table_4' ? 0.19 : 0.15)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: pool,
          alpha: { from: tbl.id === 'table_4' ? 0.14 : 0.11, to: tbl.id === 'table_4' ? 0.25 : 0.21 },
          scale: { from: 1.38, to: tbl.id === 'table_4' ? 1.6 : 1.5 },
          duration: 2300 + idx * 340,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    });

    // Twin warm brass architectural wall-wash lantern glows flanking the main marquee
    for (const sx of [155, 485]) {
      const lanternGlow = this.add
        .image(sx, 21, 'glow:lantern')
        .setScale(0.46)
        .setTint(0xfbbf24)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.28)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: lanternGlow,
          alpha: { from: 0.2, to: 0.38 },
          duration: 1850,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    }

    // Soft rising espresso steam wisps above the Italian espresso machine (skipped under reducedMotion!)
    if (!reducedMotion) {
      const steamPool: Phaser.GameObjects.Image[] = [];
      const MAX_STEAM = 10;
      const emitEspressoSteam = () => {
        if (!this.sys || !this.sys.displayList || !this.scene.isActive()) return;
        let puff = steamPool.find((img) => !img.active);
        if (!puff) {
          if (steamPool.length >= MAX_STEAM) return;
          puff = this.add.image(56, 47, 'particle:smoke').setOrigin(0.5);
          steamPool.push(puff);
        }
        puff
          .setActive(true)
          .setVisible(true)
          .setTint(0xfffbeb)
          .setPosition(55 + (Math.random() * 12 - 6), 47)
          .setScale(0.26)
          .setAlpha(0.42)
          .setDepth(1985);
        const target = puff;
        this.tweens.add({
          targets: target,
          y: 24 - Math.random() * 8,
          x: target.x + (Math.random() * 8 - 4),
          scale: 0.72,
          alpha: 0,
          duration: 1500 + Math.random() * 340,
          ease: 'Quad.easeOut',
          onComplete: () => {
            target.setActive(false).setVisible(false);
          },
        });
      };
      this.emitSteamFn = emitEspressoSteam;
      this.time.delayedCall(260, emitEspressoSteam);
      this.time.addEvent({
        delay: 780,
        loop: true,
        callback: emitEspressoSteam,
      });
    }

    bindSceneCleanup(this, () => {
      this.demoGfx?.destroy();
      this.demoGfx = null;
      this.emitSteamFn = null;
      this.personContainers.clear();
    });

    // 6. Zero-Dead-End Prop: Bảng Tỉ Số Giải Đấu H2S -> Opens Leaderboard Tab directly!
    const openTournamentStage = () => {
      play('coin');
      this.spawnPixelBurst(320, 66, [0xfacc15, 0xfef08a, 0x10b981, 0xffffff], 10);
      useUi.getState().setBidaIntent({ tab: 'leaderboard' });
      useUi.getState().setPanel('bida');
      useUi.getState().toast({
        kind: 'reward',
        title: '🏆 Bảng Tỉ Số & Xếp Hạng Giải Đấu H2S',
        body: 'Trận tiêu điểm LED TV: Minh Long 8 - 6 Anh Tuấn! Đang mở Bảng Xếp Hạng Cơ Thủ H2S Biên Hòa.',
      });
    };
    const scoreboardHit = this.add
      .zone(320, 66, 226, 44)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(scoreboardHit, openTournamentStage);
    this.interactAt(320, 114, 'Bảng Tỉ Số Giải Đấu H2S', openTournamentStage);

    // 7. Zero-Dead-End Prop: Quầy Bar H2S Craft Lounge -> Cozy sound + coffee steam burst + Barista toast!
    const orderCoffeeBar = () => {
      play('pop');
      this.spawnPixelBurst(115, 68, [0xf59e0b, 0xfef3c7, 0xfbbf24, 0xd97706], 9);
      if (this.emitSteamFn) {
        this.emitSteamFn();
        this.time.delayedCall(140, () => this.emitSteamFn?.());
        this.time.delayedCall(280, () => this.emitSteamFn?.());
      }
      useUi.getState().toast({
        kind: 'reward',
        title: '☕ Quầy Bar H2S · Lan Pha Chế',
        body: '“Một ly Espresso Cà Phê Sữa Đá mát lạnh vừa pha xong — chúc cơ thủ ngắm chuẩn, đi chấm ngọt lịm nhé!”',
      });
    };
    const barHit = this.add.zone(115, 68, 162, 44).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(barHit, orderCoffeeBar);
    const barSignHit = this.add.zone(91, 23, 114, 30).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(barSignHit, orderCoffeeBar);
    this.interactAt(115, 114, 'Quầy Bar H2S', orderCoffeeBar);

    // 8. Zero-Dead-End Prop: Giá Cơ Carbon Pro -> Opens Pro Cue Gallery Tab directly!
    const inspectProCues = () => {
      play('bida_chalk');
      this.spawnPixelBurst(525, 68, [0x38bdf8, 0xbae6fd, 0xfde047, 0xffffff], 10);
      useUi.getState().setBidaIntent({ tab: 'cues' });
      useUi.getState().setPanel('bida');
      useUi.getState().toast({
        kind: 'info',
        title: '🎯 Tủ Cơ Carbon Pro & Phấn Lơ Kamui',
        body: 'Đang mở Bộ Sưu Tập Cơ Pro: Predator Carbon, Maple Classic, Mezz Emerald, Longoni Carom & H2S Gold Master!',
      });
    };
    const cueRackHit = this.add.zone(525, 68, 162, 44).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(cueRackHit, inspectProCues);
    const cueSignHit = this.add.zone(549, 23, 114, 30).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(cueSignHit, inspectProCues);
    this.interactAt(525, 114, 'Giá Cơ Carbon Pro', inspectProCues);

    // 9. Interactive Zones: Twin Bottom-Corner Tufted Burgundy Chesterfield VIP Spectator Sofas
    const cheerFromSofa = (lx: number, ly: number, sideLabel: string) => {
      play('pop');
      this.spawnPixelBurst(lx, ly, [0xfb7185, 0xfde047, 0x34d399], 8);
      useUi.getState().toast({
        kind: 'info',
        title: `🛋️ Khu Sofa Khán Giả VIP (${sideLabel})`,
        body: 'Ngả lưng trên ghế da Chesterfield êm ái, đặt ly cà phê trên bàn cẩm thạch và thưởng thức những đường cơ đỉnh cao!',
      });
    };
    const leftSofaHit = this.add.zone(76, 365, 84, 34).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(leftSofaHit, () => cheerFromSofa(76, 358, 'Cánh Trái'));
    this.interactAt(126, 360, 'Sofa Khán Giả VIP', () => cheerFromSofa(76, 358, 'Cánh Trái'));

    const rightSofaHit = this.add
      .zone(564, 365, 84, 34)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(rightSofaHit, () => cheerFromSofa(564, 358, 'Cánh Phải'));
    this.interactAt(514, 360, 'Sofa Khán Giả VIP', () => cheerFromSofa(564, 358, 'Cánh Phải'));
  }

  private showPersonDialogue(person: BidaPerson, container: Phaser.GameObjects.Container, fromUser = true) {
    play('pop');
    if (fromUser) {
      useUi.getState().openNpcDialogue(person.id);
    }
    this.activeBubble?.destroy();

    const bubble = this.add.container(container.x, container.y - 52);
    bubble.setDepth(9999);

    const txt = this.add
      .text(0, 0, `"${person.dialogue}"`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10.5px',
        color: '#fef9c3',
        backgroundColor: 'rgba(26, 15, 11, 0.96)',
        padding: { x: 8, y: 5 },
        wordWrap: { width: 220 },
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5, 0.5);

    bubble.add(txt);
    this.containBubble(bubble, txt);
    this.activeBubble = bubble;

    this.expireBubble(bubble);
  }
}

export class CyberNetScene extends InteriorScene {
  private welcomeShown = false;
  private personContainers = new Map<string, Phaser.GameObjects.Container>();
  private ambientGfx: Phaser.GameObjects.Graphics | null = null;
  private ambientTimer: Phaser.Time.TimerEvent | null = null;
  private ambientTick = 0;

  constructor() {
    super('cybernet');
  }

  protected worldSize() {
    return { width: CYBERNET_COLS * TILE, height: CYBERNET_ROWS * TILE };
  }

  protected blockers() {
    return CYBERNET_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'cybernet';
  }

  override create() {
    super.create();
    this.cameras.main.setBackgroundColor('#090d18');
  }

  protected override onSelfMove(x: number, y: number) {
    if (!this.exiting && y >= (CYBERNET_ROWS - 0.8) * TILE && x >= 8 * TILE && x <= 12 * TILE) {
      this.exiting = true;
      void net.goTown('cybernet');
    }
  }

  private spawnPixelBurst(x: number, y: number, colors: readonly number[], count = 8) {
    const reduced = useUi.getState().reducedMotion;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.45 - 0.22);
      const dist = 10 + Math.random() * 14;
      const size = i % 2 === 0 ? 3 : 2;
      const color = colors[i % colors.length] ?? 0x22d3ee;
      const spark = this.add
        .rectangle(x + (Math.random() * 8 - 4), y + (Math.random() * 6 - 3), size, size, color)
        .setDepth(2100);
      if (reduced) {
        this.time.delayedCall(260, () => spark.destroy());
      } else {
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * dist,
          y: spark.y + Math.sin(angle) * dist - 10,
          alpha: 0,
          scale: 0.4,
          duration: 460 + Math.random() * 220,
          ease: 'Cubic.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
    }
  }

  protected buildWorld() {
    const reducedMotion = useUi.getState().reducedMotion;

    // 1. CyberNet HNT 20×13 Esports Cyber Cafe interior texture (preserve 'cybernet:interior' key!)
    const key = 'cybernet:interior';
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, paintCyberNetInterior());
    }
    this.add.image(0, 0, key).setOrigin(0).setDepth(-10);

    // 1b. Ultra-crisp high-DPI (resolution: 3) Vietnamese signage overlaid cleanly on painted neon frames
    const fontFamily = 'Inter Variable, Inter, system-ui, sans-serif';
    // Main Neon Esports Marquee
    this.add
      .text(320, 17.5, '⚡ CYBER GAME HNT · TRẢNG DÀI BIÊN HÒA ⚡', {
        fontFamily,
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#38bdf8',
        stroke: '#020617',
        strokeThickness: 2,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(320, 30.5, 'RTX 4070 Ti SUPER · 280Hz FAST IPS · ESPORTS ARENA 5V5', {
        fontFamily,
        fontSize: '5.5px',
        fontStyle: 'bold',
        color: '#f472b6',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Left Back-Wall Gold Promo Board
    this.add
      .text(92, 18.5, 'NẠP 50K TẶNG 20K', {
        fontFamily,
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#fbbf24',
        stroke: '#451a03',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(92, 28.5, 'QUẦY CSM · TẶNG NƯỚC', {
        fontFamily,
        fontSize: '5px',
        fontStyle: 'bold',
        color: '#fef08a',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Right Back-Wall Pantry Neon Board
    this.add
      .text(548, 18.5, 'STING & MÌ TRỨNG', {
        fontFamily,
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#f87171',
        stroke: '#450a0a',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(548, 28.5, 'PHỤC VỤ TẬN MÁY 24/7', {
        fontFamily,
        fontSize: '5px',
        fontStyle: 'bold',
        color: '#67e8f9',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Center Live Esports Ranking Jumbotron Screen
    this.add
      .text(320, 54.5, '🏆 BẢNG XẾP HẠNG HNT', {
        fontFamily,
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#fbbf24',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);
    this.add
      .text(320, 66.5, 'TOP 1 DUY · TOP 2 LINH · TOP 3 HÙNG', {
        fontFamily,
        fontSize: '5px',
        fontStyle: 'bold',
        color: '#e0f2fe',
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Crisp South Entrance Mat Signage
    this.add
      .text(320, 400, '↓ LỐI RA THỊ TRẤN', {
        fontFamily,
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#e0f2fe',
        stroke: '#020617',
        strokeThickness: 1.5,
        resolution: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(-9);

    // Micro crisp poster titles on the 4 side-wall esports posters
    for (const [px, py, title, color] of [
      [15, 171, 'HNT', '#fde047'],
      [15, 295, '280Hz', '#67e8f9'],
      [625, 171, '4070Ti', '#4ade80'],
      [625, 295, '5V5', '#f0abfc'],
    ] as const) {
      this.add
        .text(px, py, title, {
          fontFamily,
          fontSize: '4.5px',
          fontStyle: 'bold',
          color,
          stroke: '#020617',
          strokeThickness: 1,
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-9);
    }

    // 2. All 10 Interactive Gaming PC Stations (VIP 01..04, PRO 01..04, STREAM 01..02)
    for (const st of CYBERNET_STATION_LAYOUT) {
      const tagColor = st.tier === 'stream' ? '#f9a8d4' : st.tier === 'vip' ? '#67e8f9' : '#c4b5fd';
      const burstColors =
        st.tier === 'stream'
          ? [0xf472b6, 0xfbcfe8, 0xa855f7]
          : st.tier === 'vip'
            ? [0x22d3ee, 0xa5f3fc, 0x38bdf8]
            : [0xa855f7, 0x22d3ee, 0xe879f9];

      // Crisp high-DPI station tag cleanly aligned inside zone frame above each monitor bezel
      this.add
        .text(st.x, st.rect.y - 6.5, st.name, {
          fontFamily,
          fontSize: '6px',
          fontStyle: 'bold',
          color: tagColor,
          stroke: '#020617',
          strokeThickness: 1.5,
          resolution: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(-9);

      const openStation = () => {
        if (useUi.getState().panel === 'cybernet') return;
        play('cyber_keyclick');
        this.spawnPixelBurst(st.x, st.rect.y + 12, burstColors, 7);
        useUi.getState().setCyberStation(st.name);
        useUi.getState().setCyberIntent(null);
        useUi.getState().setPanel('cybernet');
        useUi.getState().toast({
          kind: 'info',
          title: `🖥️ Máy Trạm ${st.name}`,
          body: `Đã mở màn hình Windows 11 Esports 280Hz tại trạm ${st.name}!`,
        });
      };

      const hit = this.add
        .rectangle(st.x, st.y, st.rect.w - 2, st.rect.h, 0x22d3ee, 0.001)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(hit, openStation);
      this.interactAt(st.interactX, st.interactY, `Bật máy ${st.name}`, openStation);
    }

    // 3. Five Living Animated Esports NPCs with Below-Feet Sleek Neon Nameplates
    this.personContainers.clear();
    for (const person of CYBERNET_PEOPLE) {
      const tex = `cybernet:${person.id}`;
      if (!this.textures.exists(tex)) {
        this.textures.addCanvas(tex, drawCyberNetPerson(person));
      }

      const container = this.add.container(person.x, person.y);
      container.setDepth(person.y + 12);
      this.personContainers.set(person.id, container);

      const sprite = this.add.image(0, 0, tex).setOrigin(0.5, 0.7);
      container.add(sprite);

      if (!reducedMotion) {
        this.tweens.add({
          targets: sprite,
          scaleY: 0.96,
          duration: 1200 + Math.random() * 320,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      // Compact dark-obsidian neon-rimmed nameplate tucked cleanly BELOW feet (ZERO overlap on monitors/banners/heads!)
      const badgeText = this.add
        .text(0, 19, person.name, {
          fontFamily,
          fontSize: '8px',
          fontStyle: 'bold',
          color: '#f0f9ff',
          padding: { x: 5, y: 1.5 },
          resolution: 3,
        })
        .setOrigin(0.5, 0.5);
      const minX = TILE + 6 + badgeText.width / 2;
      const maxX = CYBERNET_COLS * TILE - TILE - 6 - badgeText.width / 2;
      const badgeOffsetX = Phaser.Math.Clamp(person.x, minX, maxX) - person.x;
      badgeText.setX(badgeOffsetX);

      const bw = Math.ceil(badgeText.width) + 2;
      const bh = Math.ceil(badgeText.height) + 1;
      const badgeBg = this.add.graphics();
      badgeBg.fillStyle(0x091124, 0.94);
      badgeBg.fillRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      badgeBg.lineStyle(1, person.badgeAccent ?? 0x22d3ee, 0.92);
      badgeBg.strokeRoundedRect(badgeOffsetX - bw / 2, 19 - bh / 2, bw, bh, 3);
      container.add(badgeBg);
      container.add(badgeText);

      sprite.setInteractive({ useHandCursor: true });
      onPrimaryPointerDown(sprite, () => this.showPersonDialogue(person, container));
      this.interactAt(person.x, person.y, person.name, () => this.showPersonDialogue(person, container));
    }

    // Auto-welcome from Kiên Quản Lý 500ms after entering (dismissed cleanly on Escape!)
    const kien = CYBERNET_PEOPLE.find((p) => p.id === 'kien_quan_ly');
    const kienContainer = this.personContainers.get('kien_quan_ly');
    if (kien && kienContainer && !this.welcomeShown) {
      this.time.delayedCall(500, () => {
        if (this.activeBubble || this.exiting) return;
        this.welcomeShown = true;
        this.showPersonDialogue(kien, kienContainer);
      });
    }

    // 4. Live Ambient RGB Phaser Atmosphere: Pulsing Cyan/Magenta Halos + Rising Noodle Steam Wisps
    ensureAtmosphereTextures(this);

    const rgbHalos: [number, number, number, number, number][] = [
      [184, 178, 0x22d3ee, 1.45, 0.14], // Left VIP Wing cyan glow
      [456, 178, 0x22d3ee, 1.45, 0.14], // Right VIP Wing cyan glow
      [184, 282, 0xe879f9, 1.45, 0.13], // Left Pro/Stream Wing magenta glow
      [456, 282, 0xe879f9, 1.45, 0.13], // Right Pro/Stream Wing magenta glow
      [320, 74, 0x38bdf8, 1.5, 0.16], // Center Esports Trophy Stage cyan spotlight
    ];
    rgbHalos.forEach(([hx, hy, tint, scale, alpha], idx) => {
      const halo = this.add
        .image(hx, hy, 'glow:indoor')
        .setScale(scale)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(alpha)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: halo,
          alpha: { from: alpha * 0.75, to: alpha * 1.35 },
          scale: { from: scale * 0.96, to: scale * 1.06 },
          duration: 2200 + idx * 340,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    });

    // Twin marquee cyan/magenta spotlight flares flanking the main header
    for (const [sx, tint] of [
      [157, 0x22d3ee],
      [483, 0xe879f9],
    ] as const) {
      const flare = this.add
        .image(sx, 22, 'glow:lantern')
        .setScale(0.45)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.28)
        .setDepth(1990);
      if (!reducedMotion) {
        this.tweens.add({
          targets: flare,
          alpha: { from: 0.2, to: 0.38 },
          duration: 1700,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    }

    // Single lightweight live ambient Graphics layer (monitor gameplay flashes, scrolling stream chat,
    // LIVE dot, runway/fridge/stage RGB shimmer & rising noodle steam — 100% skipped under reducedMotion!)
    if (!reducedMotion) {
      this.ambientTick = 0;
      this.ambientGfx = this.add.graphics().setDepth(-8);
      this.renderCyberAmbientFrame(0);
      this.ambientTimer = this.time.addEvent({
        delay: 140,
        loop: true,
        callback: () => {
          this.ambientTick += 1;
          this.renderCyberAmbientFrame(this.ambientTick);
        },
      });
    }

    bindSceneCleanup(this, () => {
      this.ambientTimer?.remove(false);
      this.ambientTimer = null;
      this.ambientGfx?.destroy();
      this.ambientGfx = null;
      this.personContainers.clear();
    });

    // 5. Interactive Station: Sân Khấu & Bảng Xếp Hạng HNT -> Dispatches REAL CyberEsportsModal!
    const openEsportsArena = () => {
      if (useUi.getState().panel === 'cybernet') return;
      play('coin');
      this.spawnPixelBurst(320, 68, [0x22d3ee, 0xfbbf24, 0xe879f9, 0xffffff], 10);
      window.dispatchEvent(new CustomEvent('cozy:open-venue-activity', { detail: { venue: 'cybernet' } }));
    };
    const stageHit = this.add.zone(320, 68, 224, 46).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(stageHit, openEsportsArena);
    this.interactAt(320, 114, 'Luyện phản xạ Esports HNT', openEsportsArena);

    // 6. Zero-Dead-End Station: Quầy Thu Ngân CSM (Left Counter & Promo Sign -> Opens Specs & Rates App!)
    const triggerCashier = () => {
      if (useUi.getState().panel === 'cybernet') return;
      play('coin');
      this.spawnPixelBurst(114, 72, [0xfbbf24, 0x22d3ee, 0xfef08a], 8);
      useUi.getState().setCyberStation('QUẦY CSM');
      useUi.getState().setCyberIntent({ app: 'specs' });
      useUi.getState().setPanel('cybernet');
      useUi.getState().toast({
        kind: 'info',
        title: '💳 Quầy Thu Ngân & Nạp Giờ CSM',
        body: 'Cyber Game HNT Trảng Dài: Nạp 50k tặng 20k! Đang mở Bảng Cấu Hình & Bảng Giá RTX 4070 Ti SUPER · 280Hz.',
      });
    };
    const cashierHit = this.add.zone(114, 72, 162, 44).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(cashierHit, triggerCashier);
    const promoSignHit = this.add
      .zone(92, 23, 112, 30)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(promoSignHit, triggerCashier);
    this.interactAt(74, 114, 'Quầy Thu Ngân CSM', triggerCashier);

    // 7. Zero-Dead-End Station: Quầy Mì Trứng & Tủ Sting (Right Counter & Pantry Sign -> Opens Food & Drink App!)
    const triggerNoodleBar = () => {
      if (useUi.getState().panel === 'cybernet') return;
      play('cyber_order');
      this.spawnPixelBurst(538, 68, [0xef4444, 0xf59e0b, 0xfef08a, 0x22d3ee], 10);
      useUi.getState().setCyberStation('BẾP NET HNT');
      useUi.getState().setCyberIntent({ app: 'food' });
      useUi.getState().setPanel('cybernet');
      useUi.getState().toast({
        kind: 'reward',
        title: '🍜 Quầy Mì Trứng & Tủ Sting HNT',
        body: 'Đang mở Menu Gọi Món 24/7 — Mì xào bò 2 trứng ốp la lòng đào & Sting dâu ướp lạnh!',
      });
    };
    const pantryHit = this.add.zone(526, 72, 162, 44).setOrigin(0.5).setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(pantryHit, triggerNoodleBar);
    const pantrySignHit = this.add
      .zone(548, 23, 112, 30)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(pantrySignHit, triggerNoodleBar);
    this.interactAt(570, 114, 'Quầy Mì Trứng & Tủ Sting', triggerNoodleBar);

    // 8. Interactive Station: Twin Bottom-Corner Neon Lounge Sofas
    const relaxAtLounge = (lx: number, ly: number, sideLabel: string) => {
      if (useUi.getState().panel === 'cybernet') return;
      play('pop');
      this.spawnPixelBurst(lx, ly, [0x22d3ee, 0xe879f9, 0x34d399], 8);
      useUi.getState().toast({
        kind: 'info',
        title: `🛋️ Góc Sofa Nghỉ Ngơi (${sideLabel})`,
        body: 'Thả lỏng cổ tay, nhấp ngụm Sting mát lạnh và chém gió cùng đồng đội trước khi bấm tìm trận rank tiếp theo!',
      });
    };
    const leftLoungeHit = this.add
      .zone(74, 364, 76, 36)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(leftLoungeHit, () => relaxAtLounge(74, 356, 'Cánh Trái'));
    this.interactAt(118, 360, 'Góc Sofa Nghỉ Ngơi', () => relaxAtLounge(74, 356, 'Cánh Trái'));

    const rightLoungeHit = this.add
      .zone(566, 364, 76, 36)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    onPrimaryPointerDown(rightLoungeHit, () => relaxAtLounge(566, 356, 'Cánh Phải'));
    this.interactAt(522, 360, 'Góc Sofa Nghỉ Ngơi', () => relaxAtLounge(566, 356, 'Cánh Phải'));
  }

  private showPersonDialogue(person: CyberNetPerson, container: Phaser.GameObjects.Container) {
    play('pop');
    useUi.getState().openNpcDialogue(person.id);
    this.activeBubble?.destroy();

    const bubble = this.add.container(container.x, container.y - 52);
    bubble.setDepth(9999);

    const txt = this.add
      .text(0, 0, `"${person.dialogue}"`, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '10.5px',
        color: '#e0f2fe',
        backgroundColor: 'rgba(9, 17, 36, 0.96)',
        padding: { x: 8, y: 5 },
        wordWrap: { width: 216 },
        align: 'center',
        resolution: 2,
      })
      .setOrigin(0.5, 0.5);

    bubble.add(txt);
    this.containBubble(bubble, txt);
    this.activeBubble = bubble;

    this.expireBubble(bubble);
  }

  /** Lightweight 7Hz single-Graphics pass for monitor gameplay flashes, stream chat/LIVE dot, RGB shimmer & noodle steam */
  private renderCyberAmbientFrame(tick: number) {
    const g = this.ambientGfx;
    if (!g || !this.sys || !this.sys.displayList || !this.scene.isActive()) return;
    g.clear();

    const chatPalette = [0xf472b6, 0x22d3ee, 0xfde047, 0x4ade80, 0xe879f9, 0x38bdf8] as const;

    // 1. Live gameplay flashes, scrolling streamer chat & blinking LIVE indicator across all 10 PC monitors
    CYBERNET_STATION_LAYOUT.forEach((st, idx) => {
      const { x, y } = st.rect;
      const phase = (tick + idx * 5) % 16;

      if (st.tier === 'stream') {
        // Gameplay flicker on main stream screen
        g.fillStyle(phase % 2 === 0 ? 0x67e8f9 : 0xfde047, 0.55);
        g.fillRect(x + 10 + (phase % 8), y + 5 + (phase % 3), 3, 2);

        // Blinking crimson LIVE indicator dot in facecam PiP box
        const liveOn = (tick + idx * 2) % 8 < 5;
        g.fillStyle(liveOn ? 0xff2a55 : 0x450a0a, liveOn ? 0.96 : 0.7);
        g.fillRect(x + 23, y + 9, 2, 2);
        if (liveOn) {
          g.fillStyle(0xfda4af, 0.75);
          g.fillRect(x + 23, y + 9, 1, 1);
        }

        // Scrolling colorful viewer chat lines on vertical side chat monitor
        g.fillStyle(0x0c1324, 0.95);
        g.fillRect(x + 34, y + 3, 9, 12);
        const scroll = Math.floor((tick + idx * 3) / 2);
        for (let row = 0; row < 5; row++) {
          const ci = (row + scroll) % chatPalette.length;
          const lineW = 4 + ((row * 3 + scroll) % 4);
          g.fillStyle(chatPalette[ci]!, 0.9);
          g.fillRect(x + 35, y + 4 + row * 2, lineW, 1);
        }
      } else if (st.tier === 'vip') {
        if (idx % 2 === 0) {
          // MOBA spell clash spark + minimap ping
          g.fillStyle(phase % 3 === 0 ? 0xfef08a : 0x67e8f9, 0.72);
          g.fillRect(x + 25 + (phase % 14), y + 6 + (phase % 4), 3, 2);
          g.fillStyle(0x38bdf8, 0.8);
          g.fillRect(x + 48 + (phase % 4), y + 10 + (phase % 3), 1, 1);
        } else {
          // Valorant FPS muzzle spark / crosshair reticle pulse
          if (phase % 5 < 2) {
            g.fillStyle(0xfef08a, 0.8);
            g.fillRect(x + 35, y + 7, 3, 2);
          }
          g.fillStyle(0x22d3ee, 0.6);
          g.fillRect(x + 36, y + 7, 1, 3);
        }
        // Subtle RGB cooling fan highlight on RTX 4070 Ti SUPER glass tower
        const fanColors = [0x67e8f9, 0xd8b4fe, 0xf9a8d4] as const;
        const activeFan = (tick + idx) % 3;
        g.fillStyle(fanColors[activeFan]!, 0.75);
        g.fillRect(x + 78, y + 5 + activeFan * 5, 3, 2);
      } else {
        // PRO 280Hz Fast-IPS combat flash + compact tower RGB fan pulse
        g.fillStyle(phase % 2 === 0 ? 0xfbbf24 : 0x38bdf8, 0.65);
        g.fillRect(x + 11 + (phase % 16), y + 5 + (phase % 5), 3, 2);
        const fanRow = (tick + idx) % 2;
        g.fillStyle(fanRow === 0 ? 0xe9d5ff : 0xa5f3fc, 0.65);
        g.fillRect(x + 45, y + 5 + fanRow * 7, 3, 3);
      }
    });

    // 2. Breathing RGB strip shimmer along central runway rails, active chevron, championship stage & 3-tier fridge
    const pulse = 0.5 + 0.5 * Math.sin(tick * 0.35);
    // Sliding specular pulse glints gliding north up both runway cyan tubes
    for (let i = 0; i < 3; i++) {
      const py = 374 - ((tick * 5 + i * 92) % 268);
      g.fillStyle(0xffffff, 0.55);
      g.fillRect(275, py, 3, 14);
      g.fillRect(362, py, 3, 14);
      g.fillStyle(0x22d3ee, 0.3);
      g.fillRect(273, py - 2, 7, 18);
      g.fillRect(360, py - 2, 7, 18);
    }
    // Sequential glowing wave on central runway chevrons pointing toward Championship Stage
    const chevrons = [362, 334, 306, 126] as const;
    const activeChev = chevrons[Math.floor(tick / 4) % chevrons.length]!;
    g.fillStyle(0xf8fafc, 0.62);
    g.fillRect(317, activeChev, 6, 2);
    g.fillStyle(0x67e8f9, 0.45);
    g.fillRect(313, activeChev + 2, 4, 2);
    g.fillRect(323, activeChev + 2, 4, 2);

    // Championship stage gold trim breathing shimmer + live jumbotron equalizer motion
    g.fillStyle(0xfef08a, 0.14 + pulse * 0.24);
    g.fillRect(205, 79, 230, 2);
    for (let b = 0; b < 18; b++) {
      const bh = 1 + ((tick + b * 3) % 4);
      const bc = b % 3 === 0 ? 0x22d3ee : b % 3 === 1 ? 0xe879f9 : 0xfbbf24;
      g.fillStyle(0x060c1a, 0.92);
      g.fillRect(263 + b * 6, 71, 4, 5);
      g.fillStyle(bc, 0.88);
      g.fillRect(263 + b * 6, 76 - bh, 4, bh);
    }

    // 3-tier beverage fridge chilled LED breathing sheen + induction stove warm ring glow
    g.fillStyle(0xe0f2fe, 0.16 + pulse * 0.3);
    g.fillRect(451, 48, 58, 2);
    g.fillStyle(0xf97316, 0.18 + (1 - pulse) * 0.2);
    g.fillCircle(538, 68, 12);

    // 3. Rising translucent white noodle-steam wisps above induction cooker (538, 62)
    for (let i = 0; i < 4; i++) {
      const progress = (tick * 0.065 + i * 0.25) % 1;
      const sx = 538 + Math.sin(progress * Math.PI * 2 + i * 1.7) * 3.8 + (i - 1.5) * 1.3;
      const sy = 62 - progress * 20;
      const radius = 1.4 + progress * 2.3;
      const alpha = Math.sin(progress * Math.PI) * 0.42;
      g.fillStyle(0xfff7ed, alpha);
      g.fillCircle(sx, sy, radius);
    }
  }
}

export class FarmScene extends WorldScene {
  private farmWorld: FarmWorldController | null = null;

  constructor() {
    super('farm');
  }

  get livestock() {
    return this.farmWorld?.livestock ?? null;
  }

  get livingProps() {
    return this.farmWorld?.livingProps ?? null;
  }

  get precipSystem() {
    return this.farmWorld?.precipSystem ?? null;
  }

  get ambientOverlay() {
    return this.farmWorld?.ambientOverlay ?? null;
  }

  get farmLanternGlows() {
    return this.farmWorld?.farmLanternGlows ?? [];
  }

  get tractorSystem() {
    return this.farmWorld?.tractorSystem ?? null;
  }

  get helperManager() {
    return this.farmWorld?.helperManager ?? null;
  }

  override preload() {
    super.preload();
    preloadFarmWorldAssets(this, 'farm');
  }

  override create() {
    const teardown = () => {
      this.farmWorld?.destroy();
      this.farmWorld = null;
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
    super.create();
  }

  protected worldSize() {
    return { width: FARM_WIDTH, height: FARM_HEIGHT };
  }

  protected blockers() {
    return FARM_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'farm';
  }

  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const zoomMultiplier = useUi.getState().zoom;
    // Calibrated viewing distance across the expanded 64x44 (2048x1408) farmstead.
    const baseZoom = Math.max(
      0.85,
      Math.min(1.5, Math.round(Math.min(view.width / 1024, view.height / 680) * 100) / 100),
    );
    const zoom = Math.max(0.6, Math.min(3.5, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = view.width / zoom;
    const vh = view.height / zoom;
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
    if (!this.layer?.self) cam.centerOn(vw / 2, vh / 2);
  }

  public walkToAndInteract(x: number, y: number, onArrive: () => void, reachPx = 96): void {
    const selfPos = this.getSelfPosition();
    if (!selfPos || Math.hypot(selfPos.x - x, selfPos.y - y) <= reachPx) {
      this.pendingWalkCallback = null;
      onArrive();
      return;
    }
    const res = this.clickToMove.setTarget(selfPos, { x, y }, this.getLayerWorldConfig());
    if (res.status === 'moving') {
      this.pendingWalkCallback = { x, y, reachPx, run: onArrive };
      this.moveMarker?.clearHoldArrow();
      this.moveMarker?.showTarget(res.target, res.rawTarget, res.adjusted, 'click');
    } else {
      this.pendingWalkCallback = null;
      if (Math.hypot(selfPos.x - x, selfPos.y - y) <= Math.max(reachPx + 60, 180)) {
        onArrive();
      } else {
        useUi.getState().toast({
          kind: 'info',
          title: 'Hãy di chuyển lại gần',
          body: 'Tiến lại gần mục tiêu hơn một chút để thao tác!',
        });
      }
    }
  }

  protected override onSelfMove(x: number, y: number) {
    this.farmWorld?.onSelfMove(x, y);
  }

  protected buildWorld() {
    this.farmWorld = new FarmWorldController(
      this,
      () => {
        const s = this.layer?.self;
        return s
          ? { x: s.container.x, y: s.container.y, vehicle: s.vehicle, dir: s.dir, moving: s.moving }
          : null;
      },
      'farm',
      (x, y, onArrive, reachPx) => this.walkToAndInteract(x, y, onArrive, reachPx),
    );
    this.farmWorld.init();
  }

  protected override onBind(room: Room) {
    if (this.layer?.self) {
      this.cameras.main.startFollow(this.layer.self.container, false, 0.16, 0.16);
    }
    this.cameras.main.setRoundPixels(false);
    this.farmWorld?.onBind(room);
  }

  override update(time: number, delta: number) {
    if (this.cameras.main.roundPixels) {
      this.cameras.main.setRoundPixels(false);
    }
    super.update(time, delta);
    this.farmWorld?.update(time, delta);
  }
}

export class FarmValleyScene extends WorldScene {
  private farmWorld: FarmWorldController | null = null;

  constructor() {
    super('farm_valley');
  }

  get livingProps() {
    return this.farmWorld?.livingProps ?? null;
  }

  get tractorSystem() {
    return this.farmWorld?.tractorSystem ?? null;
  }

  get helperManager() {
    return this.farmWorld?.helperManager ?? null;
  }

  get floatingMarket() {
    return this.farmWorld?.floatingMarket ?? null;
  }

  get precipSystem() {
    return this.farmWorld?.precipSystem ?? null;
  }

  get ambientOverlay() {
    return this.farmWorld?.ambientOverlay ?? null;
  }

  get farmLanternGlows() {
    return this.farmWorld?.farmLanternGlows ?? [];
  }

  override preload() {
    super.preload();
    preloadFarmWorldAssets(this, 'farm_valley');
  }

  override create() {
    const teardown = () => {
      this.farmWorld?.destroy();
      this.farmWorld = null;
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
    super.create();
  }

  protected worldSize() {
    return { width: FARM_VALLEY_WIDTH, height: FARM_VALLEY_HEIGHT };
  }

  protected blockers() {
    return FARM_VALLEY_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'farm_valley';
  }

  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const zoomMultiplier = useUi.getState().zoom;
    const baseZoom = Math.max(
      0.85,
      Math.min(1.5, Math.round(Math.min(view.width / 1024, view.height / 680) * 100) / 100),
    );
    const zoom = Math.max(0.6, Math.min(3.5, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = view.width / zoom;
    const vh = view.height / zoom;
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
    if (!this.layer?.self) cam.centerOn(vw / 2, vh / 2);
  }

  public walkToAndInteract(x: number, y: number, onArrive: () => void, reachPx = 96): void {
    const selfPos = this.getSelfPosition();
    if (!selfPos || Math.hypot(selfPos.x - x, selfPos.y - y) <= reachPx) {
      this.pendingWalkCallback = null;
      onArrive();
      return;
    }
    const res = this.clickToMove.setTarget(selfPos, { x, y }, this.getLayerWorldConfig());
    if (res.status === 'moving') {
      this.pendingWalkCallback = { x, y, reachPx, run: onArrive };
      this.moveMarker?.clearHoldArrow();
      this.moveMarker?.showTarget(res.target, res.rawTarget, res.adjusted, 'click');
    } else {
      this.pendingWalkCallback = null;
      if (Math.hypot(selfPos.x - x, selfPos.y - y) <= Math.max(reachPx + 60, 180)) {
        onArrive();
      } else {
        useUi.getState().toast({
          kind: 'info',
          title: 'Hãy di chuyển lại gần',
          body: 'Tiến lại gần mục tiêu hơn một chút để thao tác!',
        });
      }
    }
  }

  protected override onSelfMove(x: number, y: number) {
    this.farmWorld?.onSelfMove(x, y);
  }

  protected buildWorld() {
    this.farmWorld = new FarmWorldController(
      this,
      () => {
        const s = this.layer?.self;
        return s
          ? { x: s.container.x, y: s.container.y, vehicle: s.vehicle, dir: s.dir, moving: s.moving }
          : null;
      },
      'farm_valley',
      (x, y, onArrive, reachPx) => this.walkToAndInteract(x, y, onArrive, reachPx),
    );
    this.farmWorld.init();
  }

  protected override onBind(room: Room) {
    if (this.layer?.self) {
      this.cameras.main.startFollow(this.layer.self.container, false, 0.16, 0.16);
    }
    this.cameras.main.setRoundPixels(false);
    this.farmWorld?.onBind(room);
  }

  override update(time: number, delta: number) {
    if (this.cameras.main.roundPixels) {
      this.cameras.main.setRoundPixels(false);
    }
    super.update(time, delta);
    this.farmWorld?.update(time, delta);
  }
}

export class OceanScene extends WorldScene {
  private riverSurface: RiverSurface | null = null;
  private bridgeTraffic: BridgeTraffic | null = null;
  private bridgeClock = { server: 0, received: 0 };
  private interactions: { x: number; y: number; run: () => void; label: string }[] = [];
  private interactionHint: Phaser.GameObjects.Text | null = null;
  public fishingController: InWorldFishingController | null = null;
  public remoteFishingControllers = new Map<string, InWorldFishingController>();
  private mythicBossRenderer: InWorldMythicBossRenderer | null = null;
  private exiting = false;
  private precipSystem: PrecipitationSystem | null = null;
  private ambientOverlay: Phaser.GameObjects.Rectangle | null = null;
  private riverVessels: RiverVesselTraffic | null = null;
  private bindUnsubs: Array<() => void> = [];

  constructor() {
    super('ocean');
  }

  override preload() {
    super.preload();
    preloadBoatTextures(this);
  }

  override create() {
    this.exiting = false;
    this.lastOceanZone = null;
    this.interactions = [];
    super.create();
    this.cameras.main.setBackgroundColor('#1f4b46');

    this.interactionHint = this.add
      .text(0, 0, '', {
        fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: '600',
        color: '#f8fafc',
        backgroundColor: 'rgba(12, 74, 110, 0.92)',
        padding: { x: 7, y: 3 },
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(9999)
      .setVisible(false);

    const onKey = (event: KeyboardEvent) => {
      const ui = useUi.getState();
      if (
        event.repeat ||
        typing() ||
        ui.panel ||
        ui.activity ||
        ui.activeDialogue ||
        document.querySelector('.backdrop')
      )
        return;
      if (event.key.toLowerCase() !== 'e' || this.exiting || !this.layer?.self) return;
      // Task 36: a pile underfoot takes priority over the fixed sea interactions.
      if (this.cleanNearbyPoop()) return;
      const { x, y } = this.layer.self.container;
      this.nearestInteraction(x, y)?.run();
    };
    window.addEventListener('keydown', onKey);

    bindSceneCleanup(this, () => {
      window.removeEventListener('keydown', onKey);
      for (const unsub of this.bindUnsubs) unsub();
      this.bindUnsubs = [];
      this.riverSurface?.destroy();
      this.riverSurface = null;
      this.bridgeTraffic?.destroy();
      this.bridgeTraffic = null;
      this.fishingController?.cleanup();
      this.remoteFishingControllers.forEach((ctrl) => ctrl.cleanup());
      this.remoteFishingControllers.clear();
      this.mythicBossRenderer?.destroy();
      this.mythicBossRenderer = null;
      if (townFishingController === this.fishingController) {
        townFishingController = null;
      }
      this.fishingController = null;
      townSelfPosProvider = null;
      this.precipSystem?.cleanup();
      this.precipSystem = null;
      this.riverVessels?.destroy();
      this.riverVessels = null;
      this.ambientOverlay?.destroy();
      this.ambientOverlay = null;
      this.interactionHint?.destroy();
      this.interactionHint = null;
      this.interactions = [];
    });
  }

  getSelfPos(): { x: number; y: number } | null {
    if (!this.layer?.self) return null;
    return { x: this.layer.self.container.x, y: this.layer.self.container.y };
  }

  setSelfFishing(isFishing: boolean, facingDir?: number) {
    this.layer?.setSelfFishing(isFishing, facingDir);
  }

  override setSelfHeldFish(heldFish: { speciesId: string; sizeCm: number } | null) {
    this.layer?.setSelfHeldFish(heldFish);
  }

  saySelf(text: string) {
    this.layer?.saySelf(text);
  }

  protected worldSize() {
    return { width: OCEAN_WIDTH, height: OCEAN_HEIGHT };
  }

  protected blockers() {
    return OCEAN_BLOCKERS;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'ocean';
  }

  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const zoomMultiplier = useUi.getState().zoom;
    const baseZoom = Math.max(
      0.75,
      Math.min(1.5, Math.round(Math.min(view.width / 960, view.height / 640) * 10) / 10),
    );
    const zoom = Math.max(0.5, Math.min(3.0, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = view.width / zoom;
    const vh = view.height / zoom;
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
  }

  interactAt(x: number, y: number, label: string, run: () => void) {
    this.interactions.push({ x, y, label, run });
  }

  private nearestInteraction(x: number, y: number) {
    const nearest = this.interactions.reduce<(typeof this.interactions)[number] | undefined>(
      (best, action) =>
        !best || Math.hypot(action.x - x, action.y - y) < Math.hypot(best.x - x, best.y - y) ? action : best,
      undefined,
    );
    return nearest && Math.hypot(nearest.x - x, nearest.y - y) <= 3 * TILE ? nearest : undefined;
  }

  private lastOceanZone: string | null = null;
  protected override onSelfMove(x: number, y: number) {
    // Return channel buoy at southwest (x <= 7 * TILE, y >= 20 * TILE && y <= 25 * TILE)
    if (!this.exiting && x <= 7 * TILE && y >= 20 * TILE && y <= 25 * TILE) {
      this.exiting = true;
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '⚓ Trở Về Bến Biên Hòa',
        body: 'Thuyền đã cập bến cầu tàu Biên Hòa an toàn!',
      });
      void net.goTown('ocean');
      return;
    }

    const oz = oceanZoneAt(x, y);
    if (oz !== this.lastOceanZone) {
      this.lastOceanZone = oz;
      useUi.getState().setZone(oz as ZoneId);
    }
  }

  protected buildWorld() {
    // 1. Procedural Ocean Landscape
    const texKey = 'ocean:landscape';
    if (!this.textures.exists(texKey)) {
      this.textures.addCanvas(texKey, paintOceanLandscape());
    }
    this.add.image(0, 0, texKey).setOrigin(0).setDepth(-10);

    this.riverSurface = new RiverSurface(this);
    // Raised bridge deck occludes boats navigating between its physical piers.
    this.add
      .image(0, 0, texKey)
      .setName('river:bridge-deck')
      .setOrigin(0)
      .setCrop(0, RIVER_BRIDGE.top - 48, OCEAN_WIDTH, RIVER_BRIDGE.bottom - RIVER_BRIDGE.top + 80)
      .setDepth(1100);
    this.bridgeClock = { server: 0, received: 0 };
    this.bridgeTraffic = new BridgeTraffic(this);
    this.riverVessels = new RiverVesselTraffic(this, 'ocean');

    // 3. Return Buoy interaction (x: 140, y: 720)
    const returnTown = () => {
      if (this.exiting) return;
      this.exiting = true;
      play('pop');
      useUi.getState().toast({
        kind: 'info',
        title: '⚓ Trở Về Thị Trấn',
        body: 'Thuyền đã cập bến thị trấn an toàn!',
      });
      void net.goTown('ocean');
    };
    this.interactAt(140, 720, 'Về thị trấn', returnTown);

    // 5. Fishing Controller
    this.fishingController = new InWorldFishingController(this);
    townFishingController = this.fishingController;
    this.mythicBossRenderer = new InWorldMythicBossRenderer(this);
    if (!useUi.getState().shadowTierConfig) {
      void api<Record<FishShadowTier, ShadowTierInfo>>('/activities/fishing/shadow-tiers')
        .then((cfg) => useUi.getState().setShadowTierConfig(cfg))
        .catch(() => undefined);
    }
    townSelfPosProvider = () => this.getSelfPos();

    // 6. Ambient Day/Night 24h lighting filter for Song Dong Nai
    this.ambientOverlay = this.add
      .rectangle(0, 0, OCEAN_WIDTH, OCEAN_HEIGHT, 0x070a24)
      .setName('river:ambient')
      .setOrigin(0)
      .setDepth(2600)
      .setAlpha(0);

    // 7. River rain & lightning system
    this.precipSystem = new PrecipitationSystem(this);
    this.precipSystem.init();
  }

  protected override onBind(room: Room) {
    for (const unsub of this.bindUnsubs) unsub();
    this.bindUnsubs = [];

    this.bindUnsubs.push(
      room.onMessage(
        'fishing:remote_cast',
        (msg: {
          sessionId: string;
          selfX: number;
          selfY: number;
          waterX?: number;
          waterY?: number;
          facingDir?: number;
          castPowerRatio?: number;
          shadowTier?: FishShadowTier;
          customShadow?: ShadowTierOverride | null;
          archetype?: FishArchetype;
          fakeoutIndices?: number[];
          biteInMs?: number;
          shadowDelayMs?: number;
          equippedRodId?: string;
          nibbleCount?: number;
          nibbleTimes?: number[];
          nibbleOffsetsMs?: number[];
          nibbleOrbitTurns?: number[];
        }) => {
          if (!msg?.sessionId) return;
          this.remoteFishingControllers.get(msg.sessionId)?.cleanup();
          const ctrl = new InWorldFishingController(this, { sessionId: msg.sessionId });
          this.remoteFishingControllers.set(msg.sessionId, ctrl);
          const equippedRod = FISHING_RODS[msg.equippedRodId ?? 'rod_twig'] ?? FISHING_RODS['rod_twig']!;
          ctrl.startCast({
            selfX: msg.selfX,
            selfY: msg.selfY,
            waterX: msg.waterX,
            waterY: msg.waterY,
            facingDir: msg.facingDir,
            castPowerRatio: msg.castPowerRatio,
            shadowTier: msg.shadowTier ?? 1,
            customShadow: msg.customShadow ?? null,
            archetype: msg.archetype,
            fakeoutIndices: msg.fakeoutIndices,
            nibbleCount: msg.nibbleCount ?? 5,
            nibbleTimes:
              msg.nibbleOffsetsMs?.map((offsetMs: number) => Date.now() + offsetMs) ?? msg.nibbleTimes ?? [],
            nibbleOrbitTurns: msg.nibbleOrbitTurns,
            biteInMs: msg.biteInMs ?? 15000,
            shadowDelayMs: msg.shadowDelayMs ?? 8000,
            equippedRod,
          });
          const av = this.layer?.avatars.get(msg.sessionId);
          if (av) {
            if (msg.facingDir !== undefined) av.setFacing(msg.facingDir);
            av.setAppearance({ ...av.appearance, isFishing: true });
            // The one-shot cast plays first, then the avatar holds the waiting pose.
            av.setFishingPhase('cast', true);
          }
        },
      ),
    );

    this.bindUnsubs.push(
      room.onMessage('mythic_fish:announcement', (msg: { kind?: string; text?: string }) => {
        if (!msg?.text) return;
        play(msg.kind === 'caught' ? 'coin' : 'bite');
        useUi.getState().toast({
          kind: msg.kind === 'caught' ? 'reward' : 'info',
          title: msg.kind === 'caught' ? '👑 KỲ TÍCH CÁ THẦN' : '🌊 SỰ KIỆN CÁ THẦN LIVE',
          body: msg.text,
        });
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_nibble', (msg: { sessionId: string; nibbleIndex?: number }) => {
        if (!msg?.sessionId) return;
        this.remoteFishingControllers.get(msg.sessionId)?.triggerRemoteNibble(msg.nibbleIndex ?? 0);
        this.layer?.avatars.get(msg.sessionId)?.setFishingPhase('nibble', true);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_bite', (msg: { sessionId: string }) => {
        if (!msg?.sessionId) return;
        this.remoteFishingControllers.get(msg.sessionId)?.triggerRemoteBite();
        this.layer?.avatars.get(msg.sessionId)?.setFishingPhase('bite', true);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_stop', (msg: { sessionId: string }) => {
        if (!msg?.sessionId) return;
        this.remoteFishingControllers.get(msg.sessionId)?.cleanup();
        this.remoteFishingControllers.delete(msg.sessionId);
        this.layer?.stopAngler(msg.sessionId);
      }),
    );

    this.bindUnsubs.push(
      room.onMessage('fishing:remote_pose', (msg: { sessionId: string; pose?: string; dir?: number }) => {
        if (!msg?.sessionId) return;
        this.layer?.showAngler(msg.sessionId, msg.pose, msg.dir);
        // A catch or a loss ends the line in the water.
        if (msg.pose !== 'land' && msg.pose !== 'miss') return;
        this.remoteFishingControllers.get(msg.sessionId)?.cleanup();
        this.remoteFishingControllers.delete(msg.sessionId);
      }),
    );
  }

  override update(time: number, delta: number) {
    super.update(time, delta);
    this.riverSurface?.update(time);
    const server = (net.room?.state as { serverTime?: number } | undefined)?.serverTime ?? 0;
    if (server && server !== this.bridgeClock.server) this.bridgeClock = { server, received: time };
    this.bridgeTraffic?.update(
      server ? server + Math.min(1000, time - this.bridgeClock.received) : Date.now(),
    );
    this.riverVessels?.update(time);
    this.fishingController?.update(time, delta);
    this.remoteFishingControllers.forEach((ctrl) => ctrl.update(time, delta));
    const activeBoss = (net.room?.state as { mythicBoss?: RoomMythicBossSnapshot } | undefined)?.mythicBoss;
    this.mythicBossRenderer?.update(activeBoss, time, delta);
    this.precipSystem?.update(time, delta);

    if (this.ambientOverlay) {
      const weather = useUi.getState().weather;
      const target = calculateBienHoaLighting(weather.solarHour, weather);
      this.ambientOverlay.fillColor = target.color;
      const nextAlpha = Phaser.Math.Linear(this.ambientOverlay.alpha, target.alpha, 0.05);
      const snappedAlpha = Math.abs(nextAlpha - target.alpha) < 0.002 ? target.alpha : nextAlpha;
      this.ambientOverlay.alpha = snappedAlpha;
      const shouldShow = snappedAlpha > 0.004;
      if (this.ambientOverlay.visible !== shouldShow) this.ambientOverlay.setVisible(shouldShow);
    }

    const self = this.layer?.self?.container;
    const action =
      self && !typing() && !useUi.getState().panel ? this.nearestInteraction(self.x, self.y) : undefined;
    this.interactionHint?.setVisible(!!action);
    if (action && self && this.interactionHint) {
      const nextText = 'E · ' + action.label;
      if (this.interactionHint.text !== nextText) this.interactionHint.setText(nextText);
      this.interactionHint.setPosition(self.x, self.y - 42);
    }
  }
}

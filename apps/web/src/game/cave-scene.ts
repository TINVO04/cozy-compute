import { viewOf } from './view';
import type Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import {
  CAVE_DODGE,
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_HEIGHT,
  CAVE_INTERACT_RADIUS,
  CAVE_MAX_FLOOR,
  CAVE_MYSTIC,
  CAVE_SHOP,
  CAVE_STAIRS,
  CAVE_WIDTH,
  MARTIAL_SKILLS,
  caveFloorLayout,
  caveNear,
  type CaveActionMessage,
  type CaveEffect,
  type CaveSnapshot,
  aimAt,
  aimShot,
  getCaveWeapon,
  swordHit,
  swordStyle,
  type CaveWeapon,
  normalizeSwordId,
  SWORD_ACTS,
  type SwordAct,
  type MartialEffect,
} from '@cozy/game-data';
import { WorldScene } from './scenes';
import type { Blow, PlayerLayer } from './players';
import { net } from './net';
import { useCave, type CaveInteractable } from './cave-state';
import { newIdempotencyKey } from '../lib/api';
import { useUi } from '../lib/store';
import { findSkillByKeyboardEvent, getSuppressedMoveKeys } from '../lib/skill-keybinds';
import { ensureCaveEnemyTextures } from '../art/cave-enemies';
import { paintCaveDecorSprite, paintCaveObstacle, paintCaveWorld } from '../art/cave-world';
import { CavePresentation } from './cave-presentation';
import { MartialEffects, facingOf } from './martial-effects';
import { COMBAT_PIXEL_FX, preloadPixelFx } from './vfx';

interface CachedObstacleMeta {
  worldX: number;
  worldY: number;
  originX: number;
  originY: number;
  depth: number;
}

/** From how far a blow still turns to somebody. */
/** How far somebody without a weapon looks for a foe. */
const AIM_REACH = 150;
const isSwordAct = (act: string): act is SwordAct => (SWORD_ACTS as readonly string[]).includes(act);

const OBSTACLE_META_CACHE = new Map<string, CachedObstacleMeta>();
const DECOR_ORIGIN_Y_CACHE = new Map<string, number>();

export class CaveScene extends WorldScene {
  private ground!: Phaser.GameObjects.Container;
  private structures: Phaser.GameObjects.GameObject[] = [];
  private presentation!: CavePresentation;
  private martialFx!: MartialEffects;
  private lastFloor = -1;
  private cachedFloorKeys: string[] = [];
  /** Space or F is being held. */
  private strikeHeld = false;

  constructor() {
    super('cave');
  }

  protected worldSize() {
    return { width: CAVE_WIDTH, height: CAVE_HEIGHT };
  }

  protected blockers() {
    const floor = this.lastFloor >= 0 ? this.lastFloor : 0;
    return caveFloorLayout(floor).blockers;
  }

  protected matchesRoom(room: Room) {
    return room.name === 'cave';
  }

  /**
   * Calibrates Cave combat viewport (~960x600 world px on desktop) so Bosses & Wraiths never
   * cast off-screen, while clamping zoom >= minFillZoom so Floor 0 and combat floors show zero black voids.
   */
  protected override fitCamera() {
    const view = viewOf(this);
    const { width, height } = this.worldSize();
    const cam = this.cameras.main;
    const scaleW = Math.max(1, view.width);
    const scaleH = Math.max(1, view.height);
    const zoomMultiplier = useUi.getState().zoom;
    const minFillZoom = Math.max(scaleW / width, scaleH / height);
    const rawBase = Math.max(0.78, Math.min(1.35, Math.min(scaleW / 980, scaleH / 600)));
    const baseZoom = Math.max(minFillZoom, Math.round(rawBase * 100) / 100);
    const zoom = Math.max(minFillZoom, Math.min(3.0, Math.round(baseZoom * zoomMultiplier * 100) / 100));
    cam.setZoom(zoom * view.density);
    const vw = scaleW / zoom;
    const vh = scaleH / zoom;
    cam.setBounds(
      Math.min(0, (width - vw) / 2),
      Math.min(0, (height - vh) / 2),
      Math.max(width, vw),
      Math.max(height, vh),
    );
    if (!this.layer?.self) {
      cam.centerOn(width / 2, height / 2);
    }
  }

  protected buildWorld() {
    this.lastFloor = -1;
    useCave.getState().reset();
    this.ground = this.add.container(0, 0).setDepth(-20);
    this.presentation = new CavePresentation(this, () => {
      const self = this.layer?.self;
      return self
        ? { x: self.container.x, y: self.container.y, sprite: self.sprite, container: self.container }
        : null;
    });
    this.presentation.bindPlayerContainer(this.layer?.self?.container ?? null);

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
      const skillDef = MARTIAL_SKILLS.find((s) => s.id === effect.skill);
      if (effect.phase === 'windup' && effect.sid && skillDef) {
        this.layer?.scriptedMove(effect.sid, effect, effect, skillDef.windup);
      }
      if (effect.phase === 'dash' && effect.sid && effect.endX !== undefined && effect.endY !== undefined) {
        this.layer?.scriptedMove(
          effect.sid,
          effect,
          { x: effect.endX, y: effect.endY },
          effect.duration ?? 240,
        );
      }
    });

    const offState = net.onRoomMessage<CaveSnapshot>('cave:state', (state) => {
      useCave.getState().setSnapshot(state);
      const layout = state.layout ?? caveFloorLayout(state.floor);
      if (this.lastFloor !== state.floor) {
        this.layer?.clearScripted();
        this.martialFx.clear();
        useCave.getState().setConfirmAction(null);
        // Sword out where there is something to fight, and away again at the camp.
        useUi.getState().setCombat(state.floor > 0);
        this.drawGround(state.floor);
        this.layer?.setWorldBlockers(layout.blockers);
        useUi.getState().setPanel(null);
        useUi.getState().setRoom({
          kind: 'cave',
          label: state.floor ? `Hang Ngọc · Tầng ${state.floor}/${CAVE_MAX_FLOOR}` : 'Trạm Cửa Hang Ngọc',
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
        if (normalizeSwordId(self.appearance.sword) !== sword)
          self.setAppearance({ ...self.appearance, sword });
        this.updatePromptForPosition(self.container.x, self.container.y, state);
      }
    });

    const offFx = net.onRoomMessage<CaveEffect>('cave:effect', (effect) => {
      if (
        effect.kind === 'dodge' &&
        effect.targetX !== undefined &&
        effect.targetY !== undefined &&
        this.layer?.selfSessionId
      ) {
        this.layer.self?.breakOff();
        this.layer.scriptedMove(
          this.layer.selfSessionId,
          { x: effect.x, y: effect.y },
          { x: effect.targetX, y: effect.targetY },
          CAVE_DODGE.durationMs,
        );
      }
      this.effect(effect);
    });
    const offShop = net.onRoomMessage<{ tab?: 'forge' | 'map'; shop?: 'mystic' } | undefined>(
      'cave:shop',
      (payload) => {
        if (payload?.shop === 'mystic') return useUi.getState().setPanel('shop-mystic');
        if (payload?.tab) useCave.getState().setShopTab(payload.tab);
        useUi.getState().setPanel('cave-shop');
      },
    );
    const offExit = net.onRoomMessage('cave:exit', () => {
      void net.goTown('cave');
    });
    const offConfirmExit = net.onRoomMessage<{ mode?: 'retreat' | 'exit_town'; reason?: 'floor18' }>(
      'cave:confirm_exit',
      (payload) => {
        const mode = payload?.mode === 'exit_town' ? 'exit_town' : 'retreat';
        useCave.getState().setConfirmAction(mode, payload?.reason === 'floor18' ? 'floor18' : null);
      },
    );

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

      // All 8 Martial Arts Skills (customizable, default 1-8 / QWERASD) take priority on combat floors (> 0)
      if (state && state.floor > 0) {
        const skill = findSkillByKeyboardEvent(event, binds, MARTIAL_SKILLS.length);
        if (skill) {
          event.preventDefault();
          sendAction({ action: 'cast', skill: skill.id });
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
          const { dx, dy } = this.currentDodgeVector();
          sendAction({ action: 'dodge', dx, dy });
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

      // Interact: E (or fallback G when E is bound to a skill in QWERASD preset)
      const eIsSkill = Boolean(state && state.floor > 0 && MARTIAL_SKILLS.some((s) => binds[s.id] === 'E'));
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
      offState();
      offFx();
      offMartial();
      offShop();
      offExit();
      offConfirmExit();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', letGo);
      window.removeEventListener('blur', letGo);
      useCave.getState().reset();
    };
    this.events.once('shutdown', teardown);
    this.events.once('destroy', teardown);
  }

  /** As far as the weapon in hand gets with a blow like this one, and a step more; and whether it is a shot. */
  private reach(weapon: CaveWeapon, blow: Blow): { reach: number; flies: boolean } {
    const { swordItemId } = getCaveWeapon(weapon);
    const style = swordStyle(swordItemId);
    const acts = !style
      ? []
      : blow === 'light'
        ? style.chain
        : [blow === 'heavy' ? style.heavy : style.secret?.act];
    const hits = acts.map((act) => (act ? swordHit(swordItemId, act) : null));
    return {
      reach: Math.max(AIM_REACH, ...hits.map((hit) => hit?.reach ?? 0)) + 24,
      flies: hits.some((hit) => hit?.flies),
    };
  }

  /** What a blow with the sword means down here. Every key and button for one ends up in this. */
  private readonly fight: PlayerLayer['fight'] = {
    ready: () => {
      const state = useCave.getState().snapshot;
      return !state || state.floor === 0 || (state.hp > 0 && !state.combat?.casting);
    },
    aim: (towards, blow) => {
      const at = this.layer?.self?.container;
      const state = useCave.getState().snapshot;
      if (!at || !state) return towards;
      const { reach, flies } = this.reach(state.account.weapon, blow);
      const foe = flies
        ? aimShot(at, state.enemies, reach, towards, (state.layout ?? caveFloorLayout(state.floor)).blockers)
        : aimAt(at, state.enemies, reach, towards);
      return foe ? facingOf(Math.atan2(foe.y - at.y, foe.x - at.x)) : towards;
    },
    tell: (act, dir) => {
      if (isSwordAct(act)) net.send('cave:action', { action: 'attack', act, dir });
    },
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
      const suppressed = getSuppressedMoveKeys(useUi.getState().skillKeybinds, 'cave', floor);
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

  private clearStructures() {
    for (const obj of this.structures) {
      obj.destroy();
    }
    this.structures = [];
  }

  /** Renders ground layer, Y-sorted 2.5D obstacles & props, and in-world landmark signage for Floor 0..18. */
  public drawGround(floor: number) {
    const safeFloor = Math.max(0, Math.min(CAVE_MAX_FLOOR, Math.floor(floor)));
    this.lastFloor = safeFloor;
    this.ground.removeAll(true);
    this.clearStructures();

    const layout = caveFloorLayout(safeFloor);
    const key = `cave:world:v3:${safeFloor}`;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, paintCaveWorld(safeFloor));
    }
    // LRU cap of 2 cached cave ground textures (prevents ~78MB VRAM growth across 18 floors!)
    const existingIdx = this.cachedFloorKeys.indexOf(key);
    if (existingIdx >= 0) this.cachedFloorKeys.splice(existingIdx, 1);
    this.cachedFloorKeys.push(key);
    while (this.cachedFloorKeys.length > 2) {
      const evictKey = this.cachedFloorKeys.shift();
      if (evictKey && evictKey !== key && this.textures.exists(evictKey)) {
        this.textures.remove(evictKey);
      }
    }
    this.ground.add(this.add.image(0, 0, key).setOrigin(0));

    // Spawn Y-sorted 2.5D upright structures aligned 1:1 with layout.obstacles!
    for (const obs of layout.obstacles) {
      const obsKey = `cave:obs:v1:${safeFloor}:${obs.id}`;
      let meta = OBSTACLE_META_CACHE.get(obsKey);
      if (!this.textures.exists(obsKey) || !meta) {
        const rendered = paintCaveObstacle(obs, layout.biome, layout.isCamp);
        if (!rendered) continue;
        if (!this.textures.exists(obsKey)) {
          this.textures.addCanvas(obsKey, rendered.canvas);
        }
        meta = {
          worldX: rendered.worldX,
          worldY: rendered.worldY,
          originX: rendered.originX,
          originY: rendered.originY,
          depth: rendered.depth,
        };
        OBSTACLE_META_CACHE.set(obsKey, meta);
      }
      const img = this.add
        .image(meta.worldX, meta.worldY, obsKey)
        .setOrigin(meta.originX, meta.originY)
        .setDepth(meta.depth);
      this.structures.push(img);
    }

    // Spawn Y-sorted upright 2.5D camp/mine props (crates, barrels, benches, minecarts)
    for (let i = 0; i < layout.decorProps.length; i++) {
      const prop = layout.decorProps[i]!;
      const propKey = `cave:decor:v1:${prop.kind}`;
      let originY = DECOR_ORIGIN_Y_CACHE.get(propKey);
      if (!this.textures.exists(propKey) || originY === undefined) {
        const rendered = paintCaveDecorSprite(prop);
        if (!rendered) continue;
        if (!this.textures.exists(propKey)) {
          this.textures.addCanvas(propKey, rendered.canvas);
        }
        originY = rendered.originY;
        DECOR_ORIGIN_Y_CACHE.set(propKey, originY);
      }
      const img = this.add.image(prop.x, prop.y, propKey).setOrigin(0.5, originY).setDepth(prop.y);
      this.structures.push(img);
    }

    const addLabel = (x: number, y: number, text: string, color = '#f1e4c2', depth = -5) => {
      const txt = this.add
        .text(x, y, text, {
          fontFamily: 'Inter, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color,
          stroke: '#16202a',
          strokeThickness: 4,
          align: 'center',
          resolution: 2,
        })
        .setOrigin(0.5)
        .setDepth(depth);
      this.structures.push(txt);
    };

    // Subtle world sign embedded along north cliff masonry (clear of top HUD bar)
    addLabel(CAVE_WIDTH / 2, 66, layout.title.toLocaleUpperCase('vi-VN'), '#f8ecc9', 20);

    if (layout.isCamp) {
      addLabel(CAVE_SHOP.x, CAVE_SHOP.y - 36, 'LÒ RÈN & BÌNH MÁU', '#fde68a', 310);
      addLabel(CAVE_MYSTIC.x, CAVE_MYSTIC.y - 36, 'TIỆM HUYỀN HUYỄN', '#e9d5ff', 310);
      addLabel(CAVE_GATE.x, CAVE_GATE.y - 32, 'CỔNG HANG NGỌC', '#99f6e4', 310);
      addLabel(CAVE_EXIT.x + 28, CAVE_EXIT.y + 52, '← THỊ TRẤN', '#e2e8f0', 20);
      addLabel(248, 650, 'SUỐI TINH THỂ', '#5eead4', 20);
    } else {
      addLabel(CAVE_EXIT.x + 14, CAVE_EXIT.y + 54, '← LỐI VỀ', '#cbd5e1', 20);
      addLabel(
        CAVE_STAIRS.x,
        CAVE_STAIRS.y + 58,
        safeFloor >= CAVE_MAX_FLOOR ? 'HOÀN THÀNH HANG NGỌC ★' : 'CỔNG TẦNG TIẾP →',
        layout.biome.palette.badgeText,
        20,
      );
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
      } else if (caveNear(p, CAVE_SHOP, CAVE_INTERACT_RADIUS.shop)) {
        prompt = 'E · Mở lò rèn & bán khoáng sản';
        near = { kind: 'shop', label: 'Lò Rèn & Bình Máu' };
      } else if (caveNear(p, CAVE_MYSTIC, CAVE_INTERACT_RADIUS.mystic)) {
        prompt = 'E · Vào Tiệm Huyền Huyễn';
        near = { kind: 'mystic', label: 'Tiệm Huyền Huyễn' };
      } else if (caveNear(p, CAVE_GATE, CAVE_INTERACT_RADIUS.gate)) {
        prompt = 'E · Bước vào Hang Ngọc / Chọn Vùng Sinh Thái';
        near = { kind: 'gate', label: 'Cổng Hang Ngọc' };
      } else if (layout.hazards.some((h) => h.kind === 'healing_spring' && caveNear(p, h, h.radius + 16))) {
        prompt = 'Suối Tinh Thể · Đang hồi phục Máu';
        near = { kind: 'spring', label: 'Suối Tinh Thể' };
      }
    } else {
      const binds = useUi.getState().skillKeybinds;
      const eIsSkill = MARTIAL_SKILLS.some((s) => binds[s.id] === 'E');
      const fIsSkill = MARTIAL_SKILLS.some((s) => binds[s.id] === 'F');
      const interactKey = eIsSkill ? 'G' : 'E';
      const attackHint = fIsSkill ? 'Space: Đánh' : 'F/Space: Đánh';
      prompt = `${attackHint} · Shift: Lướt Né · H: Bình Máu · 1–8: Võ Công · ${interactKey}: Tương tác`;
      if (state.cleared && caveNear(p, CAVE_EXIT, CAVE_INTERACT_RADIUS.exit)) {
        prompt = `${interactKey} · Rút về Trạm Cửa Hang (có xác nhận)`;
        near = { kind: 'exit', label: 'Về Cửa Hang' };
      } else if (state.chest && !state.chest.opened && caveNear(p, state.chest, CAVE_INTERACT_RADIUS.chest)) {
        prompt = state.chest.unlocked
          ? `${interactKey} · Mở Rương Kho Báu Hang Ngọc!`
          : 'Hạ hết quái để mở khóa Rương Kho Báu';
        near = { kind: 'chest', label: 'Rương Kho Báu' };
      } else if (layout.shrinePos && caveNear(p, layout.shrinePos, CAVE_INTERACT_RADIUS.shrine)) {
        prompt =
          state.shrineChoices && state.shrineChoices.length > 0
            ? `${interactKey} · Nhận Cổ Ngữ Chúc Phúc (Chọn 1 trong 3)`
            : state.cleared
              ? 'Bệ Cổ Ngữ đã ban chúc phúc tầng này'
              : 'Dọn sạch quái để kích hoạt Bệ Cổ Ngữ';
        near = { kind: 'shrine', label: 'Bệ Cổ Ngữ' };
      } else if (state.ores.some((o) => o.hp > 0 && caveNear(p, o, CAVE_INTERACT_RADIUS.ore))) {
        prompt = `${interactKey} · Khai thác mỏ quặng`;
        near = { kind: 'ore', label: 'Đào Quặng' };
      } else if (caveNear(p, CAVE_STAIRS, CAVE_INTERACT_RADIUS.stairs)) {
        prompt = state.cleared
          ? state.floor >= CAVE_MAX_FLOOR
            ? `${interactKey} · Hoàn thành Hang Ngọc & về Trạm (có xác nhận)`
            : `${interactKey} · Xuống Tầng ${state.floor + 1}`
          : 'Hạ hết quái để mở Cổng Tầng Kế Tiếp';
        near = { kind: 'stairs', label: 'Cổng Tầng Kế' };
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
    if (this.lastFloor !== state.floor) {
      this.drawGround(state.floor);
      this.layer?.setWorldBlockers((state.layout ?? caveFloorLayout(state.floor)).blockers);
    }
    this.presentation?.bindPlayerContainer(this.layer?.self?.container ?? null);
    this.presentation?.update(state, time, delta);
  }

  /** Triggers visual & audio combat/reward effects (public for socket handler and visual verification fixtures). */
  public effect(e: CaveEffect) {
    this.presentation?.effect(e);
    useCave.getState().setLastEffect({ kind: e.kind, at: Date.now(), label: e.label });
  }
}

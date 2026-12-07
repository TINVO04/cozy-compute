import type Phaser from 'phaser';
import type { Room } from 'colyseus.js';
import {
  CAVE_EXIT,
  CAVE_GATE,
  CAVE_HEIGHT,
  CAVE_MAX_FLOOR,
  CAVE_SHOP,
  CAVE_STAIRS,
  CAVE_WIDTH,
  MARTIAL_SKILLS,
  caveFloorLayout,
  caveNear,
  type CaveActionMessage,
  type CaveEffect,
  type CaveSnapshot,
  type MartialEffect,
} from '@cozy/game-data';
import { WorldScene } from './scenes';
import { net } from './net';
import { useCave, type CaveInteractable } from './cave-state';
import { useUi } from '../lib/store';
import { findSkillByKeyboardEvent, getSuppressedMoveKeys } from '../lib/skill-keybinds';
import { paintCaveDecorSprite, paintCaveObstacle, paintCaveWorld } from '../art/cave-world';
import { CavePresentation } from './cave-presentation';
import { MartialEffects } from './martial-effects';
import { playHealingBloomVfx, playHitSparkVfx, playPoofVfx, playSwordSlashVfx, preloadPixelFx } from './vfx';

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cave-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class CaveScene extends WorldScene {
  private ground!: Phaser.GameObjects.Container;
  private structures: Phaser.GameObjects.GameObject[] = [];
  private presentation!: CavePresentation;
  private lastFloor = -1;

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

  protected buildWorld() {
    this.lastFloor = -1;
    useCave.getState().reset();
    this.ground = this.add.container(0, 0).setDepth(-20);
    this.presentation = new CavePresentation(this, () => {
      const self = this.layer?.self;
      return self ? { x: self.container.x, y: self.container.y, sprite: self.sprite } : null;
    });

    // Warm up combat & reward pixelfx spritesheets asynchronously
    void preloadPixelFx([
      'sword-slash',
      'hit-spark',
      'heavy-landing',
      'poof',
      'healing-bloom',
      'collect-burst',
      'chest-open',
      'confetti',
      'firework-burst',
      'sunburst',
    ]);

    this.drawGround(0);

    const martial = new MartialEffects(this, (sid) => this.layer?.avatars.get(sid));
    const offMartial = net.onRoomMessage<MartialEffect>('cave:martial', (effect) => {
      martial.emit(effect);
      const skillDef = MARTIAL_SKILLS.find((s) => s.id === effect.skill);
      if (effect.phase === 'cast') {
        if (effect.skill === 'heal') {
          playHealingBloomVfx(this, effect.x, effect.y, { depth: effect.y + 110 });
        } else if (effect.skill !== 'guard') {
          playSwordSlashVfx(this, effect.x, effect.y - 6, {
            flipX: Math.cos(effect.angle) < 0,
            tint: skillDef?.color,
            depth: effect.y + 105,
          });
        }
      } else if (effect.phase === 'hit') {
        playHitSparkVfx(this, effect.x, effect.y - 12, {
          flipX: Math.cos(effect.angle) < 0,
          tint: skillDef?.color,
          depth: 1450,
        });
      } else if (effect.phase === 'dash') {
        playPoofVfx(this, effect.x, effect.y, { scale: 0.72, depth: effect.y + 85 });
      }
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
        this.updatePromptForPosition(self.container.x, self.container.y, state);
      }
    });

    const offFx = net.onRoomMessage<CaveEffect>('cave:effect', (effect) => this.effect(effect));
    const offShop = net.onRoomMessage<{ tab?: 'forge' | 'map' } | undefined>('cave:shop', (payload) => {
      if (payload?.tab) useCave.getState().setShopTab(payload.tab);
      useUi.getState().setPanel('cave-shop');
    });
    const offExit = net.onRoomMessage('cave:exit', () => {
      void net.goTown('cave');
    });

    const sendAction = (msg: CaveActionMessage) => net.send('cave:action', msg);

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        useUi.getState().panel ||
        useUi.getState().activity ||
        document.querySelector('.backdrop, [role="dialog"]') ||
        (event.target instanceof HTMLElement &&
          (event.target.matches('input, textarea, select') || event.target.isContentEditable))
      ) {
        return;
      }

      const state = useCave.getState().snapshot;
      const lower = event.key.toLowerCase();
      const binds = useUi.getState().skillKeybinds;

      // Martial Arts Skills (customizable, default 1-5) take priority on combat floors (> 0)
      if (state && state.floor > 0) {
        const skill = findSkillByKeyboardEvent(event, binds, 5);
        if (skill) {
          event.preventDefault();
          sendAction({ action: 'cast', skill: skill.id });
          return;
        }
      }

      // Basic Attack: Space / F
      if (event.code === 'Space' || lower === 'f') {
        if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        sendAction({ action: 'attack' });
        return;
      }

      // Dodge Roll: Shift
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
          sendAction({ action: 'potion', requestId: createRequestId() });
        }
        return;
      }

      // Interact: E (Forge, Gate, Ore, Chest, Shrine, Stairs, Exit)
      if (lower === 'e') {
        event.preventDefault();
        sendAction({ action: 'interact' });
      }
    };

    window.addEventListener('keydown', onKeyDown);

    this.events.once('shutdown', () => {
      this.clearStructures();
      this.presentation.destroy();
      offState();
      offFx();
      offMartial();
      offShop();
      offExit();
      window.removeEventListener('keydown', onKeyDown);
      useCave.getState().reset();
    });
  }

  protected override onBind() {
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
    this.ground.add(this.add.image(0, 0, key).setOrigin(0));

    // Spawn Y-sorted 2.5D upright structures aligned 1:1 with layout.obstacles!
    for (const obs of layout.obstacles) {
      const obsKey = `cave:obs:v1:${safeFloor}:${obs.id}`;
      const rendered = paintCaveObstacle(obs, layout.biome, layout.isCamp);
      if (!rendered) continue;
      if (!this.textures.exists(obsKey)) {
        this.textures.addCanvas(obsKey, rendered.canvas);
      }
      const img = this.add
        .image(rendered.worldX, rendered.worldY, obsKey)
        .setOrigin(rendered.originX, rendered.originY)
        .setDepth(rendered.depth);
      this.structures.push(img);
    }

    // Spawn Y-sorted upright 2.5D camp/mine props (crates, barrels, benches, minecarts)
    for (let i = 0; i < layout.decorProps.length; i++) {
      const prop = layout.decorProps[i]!;
      const rendered = paintCaveDecorSprite(prop);
      if (!rendered) continue;
      const propKey = `cave:decor:v1:${prop.kind}`;
      if (!this.textures.exists(propKey)) {
        this.textures.addCanvas(propKey, rendered.canvas);
      }
      const img = this.add.image(prop.x, prop.y, propKey).setOrigin(0.5, rendered.originY).setDepth(prop.y);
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
      if (x < 176 || caveNear(p, CAVE_EXIT, 86)) {
        prompt = 'E · Trở về Thị Trấn';
        near = { kind: 'exit', label: 'Về Thị Trấn' };
      } else if (caveNear(p, CAVE_SHOP, 122)) {
        prompt = 'E · Mở Lò Rèn 6 Kiếm & Mua Bình Máu';
        near = { kind: 'shop', label: 'Lò Rèn & Bình Máu' };
      } else if (caveNear(p, CAVE_GATE, 122)) {
        prompt = 'E · Bước vào Hang Ngọc / Chọn Vùng Sinh Thái';
        near = { kind: 'gate', label: 'Cổng Hang Ngọc' };
      } else if (layout.hazards.some((h) => h.kind === 'healing_spring' && caveNear(p, h, h.radius + 16))) {
        prompt = 'Suối Tinh Thể · Đang hồi phục Máu';
        near = { kind: 'spring', label: 'Suối Tinh Thể' };
      }
    } else {
      prompt = 'F/Space: Đánh · Shift: Lướt Né · H: Bình Máu · 1–5: Võ Công · E: Tương tác';
      if (x < 162 || caveNear(p, CAVE_EXIT, 88)) {
        prompt = 'E · Rút về Trạm Cửa Hang và hồi phục';
        near = { kind: 'exit', label: 'Về Cửa Hang' };
      } else if (state.chest && !state.chest.opened && caveNear(p, state.chest, 86)) {
        prompt = state.chest.unlocked
          ? 'E · Mở Rương Kho Báu Hang Ngọc!'
          : 'Hạ hết quái để mở khóa Rương Kho Báu';
        near = { kind: 'chest', label: 'Rương Kho Báu' };
      } else if (layout.shrinePos && caveNear(p, layout.shrinePos, 88)) {
        prompt =
          state.shrineChoices && state.shrineChoices.length > 0
            ? 'E · Nhận Cổ Ngữ Chúc Phúc (Chọn 1 trong 3)'
            : state.cleared
              ? 'Bệ Cổ Ngữ đã ban chúc phúc tầng này'
              : 'Dọn sạch quái để kích hoạt Bệ Cổ Ngữ';
        near = { kind: 'shrine', label: 'Bệ Cổ Ngữ' };
      } else if (state.ores.some((o) => o.hp > 0 && caveNear(p, o, 76))) {
        prompt = 'E · Khai thác mỏ quặng';
        near = { kind: 'ore', label: 'Đào Quặng' };
      } else if (caveNear(p, CAVE_STAIRS, 96)) {
        prompt = state.cleared
          ? state.floor >= CAVE_MAX_FLOOR
            ? 'E · Hoàn thành Hang Ngọc & trở về Cửa Hang'
            : `E · Xuống Tầng ${state.floor + 1}`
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
    this.presentation?.update(state, time, delta);
  }

  /** Triggers visual & audio combat/reward effects (public for socket handler and visual verification fixtures). */
  public effect(e: CaveEffect) {
    this.presentation?.effect(e);
    useCave.getState().setLastEffect({ kind: e.kind, at: Date.now(), label: e.label });
  }
}

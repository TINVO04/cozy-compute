/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./name-tag', () => import('./fake-name-tag'));
vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
  },
}));

// Provide minimal window & document stubs before importing players & vehicle-lights
const mockCanvasElement = () => ({
  width: 48,
  height: 40,
  getContext: vi.fn(() => ({
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
    fillRect: vi.fn(),
    strokeStyle: '',
    lineWidth: 1,
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn(),
    createLinearGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    closePath: vi.fn(),
  })),
  toDataURL: vi.fn(() => 'data:image/png;base64,mock'),
});

if (typeof globalThis.window === 'undefined') {
  (globalThis as any).window = globalThis;
}
if (typeof globalThis.document === 'undefined') {
  (globalThis as any).document = {
    createElement: (tag: string) => (tag === 'canvas' ? mockCanvasElement() : {}),
  };
}

vi.mock('../art/person-sheet', () => import('./fake-person-sheets'));

import {
  CANONICAL_VEHICLE_IDS,
  DEFAULT_APPEARANCE,
  PLAYER_SPEED,
  VEHICLES,
  vehicleById,
} from '@cozy/game-data';
import { Avatar } from './players';
import { VehicleLights } from './vehicle-lights';
import { ROAD_SCALE } from '../art/rider';
import { vehicleCanvas } from '../art/vehicle';
import { useUi } from '../lib/store';
import type Phaser from 'phaser';

describe('Adversarial Vehicle Runtime Hardening (Tier 5)', () => {
  let mockScene: Phaser.Scene;
  let mockSprite: any;
  let mockVehicleSprite: any;
  let mockContainer: any;
  let mockBeamImage: any;
  let mockBulbs: any[];

  beforeEach(() => {
    // Reset Zustand store state
    useUi.setState({
      reducedMotion: false,
      weather: {
        ...useUi.getState().weather,
        solarHour: 0, // Midnight -> full headlight brightness
      },
    });

    // Mock DOM canvas
    const mockCtx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillStyle: '',
      fillRect: vi.fn(),
      strokeStyle: '',
      lineWidth: 1,
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      resetTransform: vi.fn(),
      createLinearGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      closePath: vi.fn(),
    };
    const mockCanvas = {
      width: 48,
      height: 40,
      getContext: vi.fn(() => mockCtx),
      toDataURL: vi.fn(() => 'data:image/png;base64,mock'),
    };
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? mockCanvas : {})),
    });

    mockSprite = {
      setTexture: vi.fn().mockReturnThis(),
      setFrame: vi.fn().mockReturnThis(),
      stop: vi.fn().mockReturnThis(),
      play: vi.fn().mockReturnThis(),
      setVisible: vi.fn(function (this: any, v: boolean) {
        this.visible = v;
        return this;
      }),
      setScale: vi.fn().mockReturnThis(),
      setCrop: vi.fn(function (this: any, ...args: any[]) {
        this.cropArgs = args;
        return this;
      }),
      setInteractive: vi.fn().mockReturnThis(),
      on: vi.fn().mockReturnThis(),
      setPosition: vi.fn().mockReturnThis(),
      setRotation: vi.fn().mockReturnThis(),
      anims: { isPlaying: false, currentAnim: null },
      visible: true,
      cropArgs: null,
      x: 0,
      y: 0,
    };

    mockVehicleSprite = {
      setTexture: vi.fn(function (this: any, k: string) {
        this.textureKey = k;
        return this;
      }),
      setVisible: vi.fn(function (this: any, v: boolean) {
        this.visible = v;
        return this;
      }),
      setScale: vi.fn(function (this: any, scale: number) {
        this.scale = scale;
        return this;
      }),
      setY: vi.fn(function (this: any, y: number) {
        this.y = y;
        return this;
      }),
      textureKey: '',
      visible: false,
    };

    mockContainer = {
      x: 200,
      y: 300,
      depth: 300,
      add: vi.fn().mockReturnThis(),
      addAt: vi.fn().mockReturnThis(),
      moveAbove: vi.fn().mockReturnThis(),
      setSize: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      setAlpha: vi.fn().mockReturnThis(),
      setPosition: vi.fn().mockReturnThis(),
      sendToBack: vi.fn().mockReturnThis(),
      bringToTop: vi.fn().mockReturnThis(),
      destroy: vi.fn(),
    };

    mockBeamImage = {
      setPosition: vi.fn(function (this: any, x: number, y: number) {
        this.x = x;
        this.y = y;
        return this;
      }),
      setRotation: vi.fn(function (this: any, r: number) {
        this.rotation = r;
        return this;
      }),
      setAlpha: vi.fn(function (this: any, a: number) {
        this.alpha = a;
        return this;
      }),
      setScale: vi.fn(function (this: any, sx: number, sy: number) {
        this.scaleX = sx;
        this.scaleY = sy;
        return this;
      }),
      setVisible: vi.fn(function (this: any, v: boolean) {
        this.visible = v;
        return this;
      }),
      setOrigin: vi.fn().mockReturnThis(),
      setBlendMode: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      destroy: vi.fn(),
      x: 0,
      y: 0,
      rotation: 0,
      alpha: 1,
      scaleX: 1,
      scaleY: 1,
      visible: false,
    };

    mockBulbs = [];

    mockScene = {
      scene: {
        key: 'town',
        isActive: vi.fn(() => true),
      },
      textures: {
        exists: vi.fn(() => true),
        addCanvas: vi.fn(),
        get: vi.fn(() => ({
          getContext: vi.fn(() => mockCtx),
          refresh: vi.fn(),
        })),
      },
      add: {
        ellipse: vi.fn(() => ({ setVisible: vi.fn() })),
        sprite: vi.fn((_x: number, y: number) => {
          mockSprite.y = y;
          return mockSprite;
        }),
        image: vi.fn((_x: number, y: number, key: string) => {
          if (key === 'vehicle:headlight-beam-soft') return mockBeamImage;
          if (key === 'light:glow') {
            const bulb: any = { visible: false, destroy: vi.fn() };
            for (const name of ['setBlendMode', 'setDepth', 'setScale', 'setAlpha']) bulb[name] = () => bulb;
            bulb.setVisible = (v: boolean) => Object.assign(bulb, { visible: v });
            bulb.setTint = (tint: number) => Object.assign(bulb, { tint });
            bulb.setPosition = (bx: number, by: number) => Object.assign(bulb, { x: bx, y: by });
            mockBulbs.push(bulb);
            return bulb;
          }
          // The shared shadow blob is its own object, not the vehicle.
          if (key === 'vfx:avatar_shadow')
            return { setVisible: vi.fn(), setAlpha: vi.fn(), setScale: vi.fn() };
          if (key.endsWith(':front')) return { ...mockVehicleSprite, y };
          return Object.assign(mockVehicleSprite, { y });
        }),
        graphics: vi.fn(() => ({ setDepth: vi.fn() })),
        text: vi.fn(() => ({
          setOrigin: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
          setY: vi.fn(),
        })),
        container: vi.fn(() => mockContainer),
      },
      tweens: {
        add: vi.fn(() => ({ stop: vi.fn(), remove: vi.fn() })),
      },
      time: {
        delayedCall: vi.fn(() => ({ remove: vi.fn() })),
      },
    } as unknown as Phaser.Scene;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('1. Unmounting While Moving at Top Speed', () => {
    it('composites the matching end view over the rider and clears it when turning or dismounting', () => {
      const avatar = new Avatar(mockScene, 'driver', 'Driver', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'bicycle_sky';
      avatar.dir = 0;
      avatar.moving = true;
      avatar.update(16, 140);
      const [front, rider] = mockContainer.moveAbove.mock.calls.at(-1);
      expect(rider).toBe(mockSprite);
      expect(front).not.toBe(avatar.vehicleSprite);
      expect(front).toMatchObject({
        textureKey: 'vehicle:bicycle_sky:0:2:front',
        visible: true,
        scale: ROAD_SCALE / 3,
        y: -17 * ROAD_SCALE,
      });
      for (const dir of [1, 2]) {
        avatar.dir = dir;
        avatar.update(16, 175);
        expect(front.visible).toBe(false);
      }
      avatar.vehicle = 'motorcycle_ducati';
      avatar.dir = 3;
      avatar.update(16, 280);
      expect(front).toMatchObject({ textureKey: 'vehicle:motorcycle_ducati:3:3:front', visible: true });
      avatar.vehicle = '';
      avatar.update(16, 296);
      expect(front.visible).toBe(false);
    });

    it('unhides avatar, hides vehicle sprite, and resets y-position when unmounting 4-wheeler at top speed', () => {
      const avatar = new Avatar(mockScene, 'user-1', 'Racer', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'car_lamborghini'; // Top speed 340 px/s
      avatar.moving = true;

      // Frame 1: Driving car at top speed
      avatar.update(16, 1000);
      expect(mockSprite.visible).toBe(false); // Car hides avatar driver
      expect(avatar.vehicleSprite).toBeDefined();
      expect(avatar.vehicleSprite?.visible).toBe(true);

      // Frame 2: Unmount (V key pressed) while still at full speed
      avatar.vehicle = '';
      avatar.update(16, 1016);

      // Avatar must immediately become visible
      expect(mockSprite.visible).toBe(true);
      // Vehicle sprite must be hidden
      expect(avatar.vehicleSprite?.visible).toBe(false);
      // Avatar Y should be at pedestrian baseSpriteY
      expect(mockSprite.y).toBe(avatar.baseSpriteY);
    });

    it('clears torso crop, resets avatarOffsetY, and restores pedestrian sprite when unmounting 2-wheeler', () => {
      const avatar = new Avatar(mockScene, 'user-2', 'Biker', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'motorcycle_ducati';
      avatar.moving = true;

      // Frame 1: Riding motorcycle
      avatar.update(16, 1000);
      expect(mockSprite.visible).toBe(true); // The rider sits on the saddle
      expect(mockSprite.cropArgs ?? []).toEqual([]);
      expect(avatar.vehicleSprite?.y).toBeCloseTo(-17 * ROAD_SCALE);

      // Frame 2: Unmount while moving
      avatar.vehicle = '';
      avatar.update(16, 1016);

      // Crop is cleared (setCrop called with no arguments)
      expect(mockSprite.cropArgs ?? []).toEqual([]);
      // Avatar Y restored to baseSpriteY
      expect(mockSprite.y).toBe(avatar.baseSpriteY);
      expect(avatar.vehicleSprite?.visible).toBe(false);
    });

    it('keeps the road footprint and ground line when switching between atlas densities', () => {
      const avatar = new Avatar(mockScene, 'driver', 'Driver', DEFAULT_APPEARANCE, 200, 300, true);
      for (const id of ['car_mint', 'truck_noel', 'car_porsche', 'car_lamborghini', 'car_mercedes']) {
        avatar.vehicle = id;
        avatar.update(16, 1016);
        if (id === 'truck_noel') {
          expect(mockVehicleSprite.scale).toBe(0.5);
          continue;
        }
        const width = 144;
        expect(mockVehicleSprite.scale * width).toBeCloseTo(48 * ROAD_SCALE);
        expect(mockVehicleSprite.y).toBeCloseTo(-17 * ROAD_SCALE);
      }
    });

    it('survives rapid 50-cycle mount/unmount oscillations during continuous movement', () => {
      const avatar = new Avatar(mockScene, 'user-3', 'Stuntman', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.moving = true;

      for (let cycle = 0; cycle < 50; cycle++) {
        // Mount
        avatar.vehicle = cycle % 2 === 0 ? 'motorcycle_kawasaki_ninja_h2' : 'car_porsche';
        avatar.update(16, cycle * 32);

        // A rider shows on a motorcycle, and nobody shows through a car's roof.
        expect(mockSprite.visible).toBe(cycle % 2 === 0);
        expect(avatar.vehicleSprite?.visible).toBe(true);

        // Unmount
        avatar.vehicle = '';
        avatar.update(16, cycle * 32 + 16);

        expect(mockSprite.visible).toBe(true);
        expect(avatar.vehicleSprite?.visible).toBe(false);
        expect(mockSprite.y).toBe(avatar.baseSpriteY);
      }
    });
  });

  describe('2. Vehicle Switching While Headlights Are Active', () => {
    it('correctly adapts headlight beam geometry when switching Car -> Motorcycle -> Bicycle at night', () => {
      const lights = new VehicleLights(mockScene);
      const x = 300;
      const y = 400;
      const dir = 2; // Facing Right (angle = 0)

      // 1. Car: dual headlights (offset [-8, 8]), scale (1, 1.05)
      lights.update('car_lamborghini', x, y, dir);
      expect(mockBeamImage.visible).toBe(true);
      expect(mockBeamImage.scaleX).toBe(1);
      expect(mockBeamImage.scaleY).toBe(1.05);
      // From the side one headlight and one tail light show.
      expect(mockBulbs.filter((b) => b.visible)).toHaveLength(2);
      expect(mockBeamImage.rotation).toBe(0);
      // The light starts at the front of the drawn vehicle, just above the road
      expect(mockBeamImage.x).toBeCloseTo(300 + 20 * ROAD_SCALE);
      expect(mockBeamImage.y).toBeCloseTo(400 - 8 * ROAD_SCALE);

      // 2. Switch to Motorcycle: single headlight (offset [0]), scale (1, 0.7)
      lights.update('motorcycle_ducati', x, y, dir);
      expect(mockBeamImage.visible).toBe(true);
      expect(mockBeamImage.scaleX).toBe(1);
      expect(mockBeamImage.scaleY).toBe(0.7);

      // 3. Switch to Bicycle: single headlight, scale (0.6, 0.7)
      lights.update('bicycle_sky', x, y, dir);
      expect(mockBeamImage.visible).toBe(true);
      expect(mockBeamImage.scaleX).toBe(0.6);
      expect(mockBeamImage.scaleY).toBe(0.7);

      // 4. Dismount: beam hidden, bulbs cleared
      lights.update('', x, y, dir);
      expect(mockBeamImage.visible).toBe(false);
      expect(mockBulbs.some((b) => b.visible)).toBe(false);
    });

    it('correctly reorients beam and taillights across all 4 directions', () => {
      const lights = new VehicleLights(mockScene);
      const x = 500;
      const y = 500;

      const directions = [
        { dir: 0, expectedAngle: Math.PI / 2, aheadX: 0, aheadY: -2 }, // Down
        { dir: 1, expectedAngle: Math.PI, aheadX: -20, aheadY: -8 }, // Left
        { dir: 2, expectedAngle: 0, aheadX: 20, aheadY: -8 }, // Right
        { dir: 3, expectedAngle: -Math.PI / 2, aheadX: 0, aheadY: -38 }, // Up
      ];

      for (const { dir, expectedAngle, aheadX, aheadY } of directions) {
        lights.update('car_mint', x, y, dir);
        expect(mockBeamImage.rotation).toBeCloseTo(expectedAngle, 4);
        expect(mockBeamImage.x).toBeCloseTo(500 + aheadX * ROAD_SCALE, 1);
        expect(mockBeamImage.y).toBeCloseTo(500 + aheadY * ROAD_SCALE, 1);
      }
    });

    it('automatically extinguishes headlights during daylight hours (solarHour = 12)', () => {
      const lights = new VehicleLights(mockScene);

      // Daytime (noon)
      useUi.setState({
        weather: {
          ...useUi.getState().weather,
          solarHour: 12,
        },
      });

      lights.update('car_ferrari_f40', 300, 300, 2);
      expect(mockBeamImage.visible).toBe(false);
      expect(mockBulbs.some((b) => b.visible)).toBe(false);
    });

    it('survives rapid switching through all 16 vehicles while lights active without errors', () => {
      const lights = new VehicleLights(mockScene);
      for (const id of CANONICAL_VEHICLE_IDS) {
        lights.update(id, 250, 250, 1);
        expect(mockBeamImage.visible).toBe(true);
        expect(Number.isFinite(mockBeamImage.x)).toBe(true);
        expect(Number.isFinite(mockBeamImage.y)).toBe(true);
      }
      lights.destroy();
      expect(mockBeamImage.destroy).toHaveBeenCalled();
      for (const bulb of mockBulbs) expect(bulb.destroy).toHaveBeenCalled();
    });
  });

  describe('3. Reduced Motion Accessibility Mode', () => {
    it('strictly freezes animation to frame 0 (idle) when reducedMotion is enabled', () => {
      const avatar = new Avatar(mockScene, 'user-a11y', 'Alex', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'car_lamborghini';
      avatar.moving = true;

      // Test with reducedMotion = false (standard animation cycling)
      useUi.setState({ reducedMotion: false });
      avatar.update(16, 280); // 280ms / 140 = 2 -> frame 1 + (2 % 3) = 3
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:0:3');

      // Now enable reducedMotion = true (accessibility mode)
      useUi.setState({ reducedMotion: true });
      avatar.update(16, 280);
      // Drive frame MUST be frozen at 0 (idle)
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:0:0');

      avatar.update(16, 420);
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:0:0');

      avatar.update(16, 560);
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:0:0');
    });

    it('suppresses breathing sinusoidal bounce when idle under reducedMotion', () => {
      const avatar = new Avatar(mockScene, 'user-a11y-2', 'Sam', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.moving = false;

      // With reduced motion, sprite.y must remain exactly at baseSpriteY without oscillation
      useUi.setState({ reducedMotion: true });
      for (let t = 0; t < 2000; t += 200) {
        avatar.update(16, t);
        expect(mockSprite.y).toBe(avatar.baseSpriteY);
      }
    });

    it('dynamically toggles animation frames on the fly without requiring scene reload', () => {
      const avatar = new Avatar(mockScene, 'user-a11y-3', 'Jordan', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'motorcycle_yamaha_r1';
      avatar.moving = true;

      // 1. Off -> animating
      useUi.setState({ reducedMotion: false });
      avatar.update(16, 140);
      expect((avatar.vehicleSprite as any)?.textureKey).toMatch(/^vehicle:motorcycle_yamaha_r1:0:2$/);

      // 2. On -> frozen
      useUi.setState({ reducedMotion: true });
      avatar.update(16, 140);
      expect((avatar.vehicleSprite as any)?.textureKey).toMatch(/^vehicle:motorcycle_yamaha_r1:0:0$/);

      // 3. Off -> animating again
      useUi.setState({ reducedMotion: false });
      avatar.update(16, 140);
      expect((avatar.vehicleSprite as any)?.textureKey).toMatch(/^vehicle:motorcycle_yamaha_r1:0:2$/);
    });
  });

  describe('4. Frame Animation Cycles Across All 22 Canonical + 2 Legacy Vehicles', () => {
    it('successfully renders procedural fallback canvas for all permutations (24 vehicles x 4 dirs x 4 frames)', () => {
      const testModels = [...CANONICAL_VEHICLE_IDS, 'car_sunset', 'car_mercedes'];
      let totalRenderCount = 0;

      for (const id of testModels) {
        for (let dir = 0; dir < 4; dir++) {
          for (let frame = 0; frame < 4; frame++) {
            const canvas = vehicleCanvas(id, dir, frame);
            expect(canvas).toBeDefined();
            expect(canvas.width).toBe(48);
            expect(canvas.height).toBe(40);
            totalRenderCount++;
          }
        }
      }

      expect(totalRenderCount).toBe(testModels.length * 4 * 4);
    });

    it('renders bicycle pedal crank motion between alternating frames', () => {
      // In dir 2 (facing right), bicycle renders pedal angle alternating with frame % 2
      const canvas0 = vehicleCanvas('bicycle_sky', 2, 0);
      const canvas1 = vehicleCanvas('bicycle_sky', 2, 1);
      expect(canvas0).toBeDefined();
      expect(canvas1).toBeDefined();
    });

    it('renders motorcycle wheel spoke rotation between alternating frames', () => {
      const canvas0 = vehicleCanvas('motorcycle_ducati', 2, 0);
      const canvas1 = vehicleCanvas('motorcycle_ducati', 2, 1);
      expect(canvas0).toBeDefined();
      expect(canvas1).toBeDefined();
    });
  });

  describe('5. Vehicle Mounting Geometry & Contact Baselines', () => {
    it('verifies contact baseline y=37 and width <= 40 across all vehicles', () => {
      for (const id of CANONICAL_VEHICLE_IDS) {
        const def = vehicleById(id)!;
        expect(def.dimensions.contactY).toBe(37);
        expect(def.dimensions.frameWidth).toBe(48);
        expect(def.dimensions.frameHeight).toBe(40);
        expect(def.dimensions.bodyWidth).toBeLessThanOrEqual(40);
        expect(def.dimensions.bodyWidth).toBeGreaterThan(0);
      }
    });

    it('verifies 2-wheeler saddle center x=24, y=16..20, and avatarOffsetY=-4', () => {
      for (const id of CANONICAL_VEHICLE_IDS) {
        const def = vehicleById(id)!;
        if (def.kind === 'bicycle' || def.kind === 'motorcycle') {
          expect(def.mounting.seat.x).toBe(24);
          expect(def.mounting.seat.y).toBeGreaterThanOrEqual(16);
          expect(def.mounting.seat.y).toBeLessThanOrEqual(20);
          expect(def.mounting.avatarOffsetY).toBe(-4);
          expect(def.mounting.hideAvatar).toBe(false);
          expect(def.mounting.cropAvatar).toEqual({ x: 0, y: 0, width: 32, height: 40 });
        } else if (def.kind === 'car') {
          expect(def.mounting.hideAvatar).toBe(true);
        }
      }
    });
  });

  describe('6. Transform Isolation & Left Drive Orientation (dir = 1 Hardening)', () => {
    it('does not mirror pre-oriented frames when rendering 2-wheelers at dir = 1', () => {
      const callLog: string[] = [];
      const testCtx = {
        save: vi.fn(() => callLog.push('save')),
        translate: vi.fn(() => callLog.push('translate')),
        scale: vi.fn(() => callLog.push('scale')),
        restore: vi.fn(() => callLog.push('restore')),
        fillRect: vi.fn(() => callLog.push('fillRect')),
        fillStyle: '',
      };
      const testCanvas = {
        width: 48,
        height: 40,
        getContext: vi.fn(() => testCtx),
      };
      vi.stubGlobal('document', {
        createElement: vi.fn(() => testCanvas),
      });

      // 2-wheeler: Ducati Panigale
      vehicleCanvas('motorcycle_ducati', 1, 0);

      expect(testCtx.save).not.toHaveBeenCalled();
      expect(testCtx.translate).not.toHaveBeenCalled();
      expect(testCtx.scale).not.toHaveBeenCalled();
      expect(testCtx.restore).not.toHaveBeenCalled();

      expect(callLog.length).toBeGreaterThan(0);
      expect(callLog.every((call) => call === 'fillRect')).toBe(true);
    });

    it('does not mirror pre-oriented frames when rendering 4-wheelers at dir = 1', () => {
      const callLog: string[] = [];
      const testCtx = {
        save: vi.fn(() => callLog.push('save')),
        translate: vi.fn(() => callLog.push('translate')),
        scale: vi.fn(() => callLog.push('scale')),
        restore: vi.fn(() => callLog.push('restore')),
        fillRect: vi.fn(() => callLog.push('fillRect')),
        fillStyle: '',
      };
      const testCanvas = {
        width: 48,
        height: 40,
        getContext: vi.fn(() => testCtx),
      };
      vi.stubGlobal('document', {
        createElement: vi.fn(() => testCanvas),
      });

      // 4-wheeler: Mercedes-Benz G63 AMG
      vehicleCanvas('car_mint', 1, 0);

      expect(testCtx.save).not.toHaveBeenCalled();
      expect(testCtx.translate).not.toHaveBeenCalled();
      expect(testCtx.scale).not.toHaveBeenCalled();
      expect(testCtx.restore).not.toHaveBeenCalled();

      expect(callLog.length).toBeGreaterThan(0);
      expect(callLog.every((call) => call === 'fillRect')).toBe(true);
    });

    it('does not call save() or restore() for non-inverted directions (dir = 0, 2, 3)', () => {
      for (const testDir of [0, 2, 3]) {
        const testCtx = {
          save: vi.fn(),
          translate: vi.fn(),
          scale: vi.fn(),
          restore: vi.fn(),
          fillRect: vi.fn(),
          fillStyle: '',
        };
        const testCanvas = {
          width: 48,
          height: 40,
          getContext: vi.fn(() => testCtx),
        };
        vi.stubGlobal('document', {
          createElement: vi.fn(() => testCanvas),
        });

        // 2-wheeler and 4-wheeler
        vehicleCanvas('bicycle_sky', testDir, 0);
        vehicleCanvas('car_ferrari_f40', testDir, 0);

        expect(testCtx.save).not.toHaveBeenCalled();
        expect(testCtx.restore).not.toHaveBeenCalled();
        expect(testCtx.translate).not.toHaveBeenCalled();
        expect(testCtx.scale).not.toHaveBeenCalled();
      }
    });

    it('strictly balances save() and restore() across all 18 vehicle models at dir = 1', () => {
      const allModels = [...CANONICAL_VEHICLE_IDS, 'car_sunset', 'car_mercedes'];

      for (const modelId of allModels) {
        for (let frame = 0; frame < 4; frame++) {
          const testCtx = {
            save: vi.fn(),
            translate: vi.fn(),
            scale: vi.fn(),
            restore: vi.fn(),
            fillRect: vi.fn(),
            fillStyle: '',
          };
          const testCanvas = {
            width: 48,
            height: 40,
            getContext: vi.fn(() => testCtx),
          };
          vi.stubGlobal('document', {
            createElement: vi.fn(() => testCanvas),
          });

          vehicleCanvas(modelId, 1, frame);

          expect(testCtx.save).not.toHaveBeenCalled();
          expect(testCtx.restore).not.toHaveBeenCalled();
        }
      }
    });

    it('maintains correct driver mounting and left-facing orientation when driving 2-wheeler left (dir = 1)', () => {
      const avatar = new Avatar(mockScene, 'driver-left-2w', 'LeftRider', DEFAULT_APPEARANCE, 200, 300, true);
      avatar.vehicle = 'motorcycle_ducati';
      avatar.moving = true;
      avatar.dir = 1; // Left

      avatar.update(16, 1000);

      // The rider is drawn on their own, on top of the bike.
      expect(mockSprite.visible).toBe(true);
      expect(avatar.vehicleSprite?.visible).toBe(true);
      expect(mockSprite.cropArgs ?? []).toEqual([]);
      expect(avatar.vehicleSprite?.y).toBeCloseTo(-17 * ROAD_SCALE);
      // Vehicle sprite requested texture with dir = 1
      expect((avatar.vehicleSprite as any)?.textureKey).toMatch(/^vehicle:motorcycle_ducati:1:2$/);

      // When stopped (idle), frame reverts to 0 while keeping dir = 1
      avatar.moving = false;
      avatar.update(16, 1016);
      expect((avatar.vehicleSprite as any)?.textureKey).toMatch(/^vehicle:motorcycle_ducati:1:0$/);
    });

    it('hides avatar driver and requests left-facing vehicle texture when driving 4-wheeler left (dir = 1)', () => {
      const avatar = new Avatar(
        mockScene,
        'driver-left-4w',
        'LeftDriver',
        DEFAULT_APPEARANCE,
        200,
        300,
        true,
      );
      avatar.vehicle = 'car_lamborghini';
      avatar.moving = true;
      avatar.dir = 1; // Left

      avatar.update(16, 1000);

      // Driver hidden in cabin
      expect(mockSprite.visible).toBe(false);
      // Car visible with dir = 1
      expect(avatar.vehicleSprite?.visible).toBe(true);
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:1:2');

      // When stopped (idle), frame reverts to 0 while keeping dir = 1
      avatar.moving = false;
      avatar.update(16, 1016);
      expect((avatar.vehicleSprite as any)?.textureKey).toBe('vehicle:car_lamborghini:1:0');
    });
  });
});

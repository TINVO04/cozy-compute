/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./name-tag', () => import('./fake-name-tag'));
vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    Math: {
      Linear: (a: number, b: number, t: number) => a + (b - a) * t,
    },
  },
}));

vi.mock('../art/person-sheet', () => import('./fake-person-sheets'));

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

import { DEFAULT_APPEARANCE } from '@cozy/game-data';
import { Avatar } from './players';
import { useUi } from '../lib/store';
import type Phaser from 'phaser';

describe('Player Flight & Walking Motion Mechanics', () => {
  let mockScene: Phaser.Scene;
  let mockSprite: any;
  let mockShadow: any;

  beforeEach(() => {
    useUi.setState({
      reducedMotion: false,
    });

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
      setFrame: vi.fn(function (this: any, f: number) {
        this.frame = f;
        return this;
      }),
      stop: vi.fn(function (this: any) {
        this.anims.isPlaying = false;
        return this;
      }),
      play: vi.fn(function (this: any, { key }: { key: string }) {
        this.anims.isPlaying = true;
        this.anims.currentAnim = { key };
        return this;
      }),
      setVisible: vi.fn().mockReturnThis(),
      setCrop: vi.fn().mockReturnThis(),
      setInteractive: vi.fn().mockReturnThis(),
      on: vi.fn().mockReturnThis(),
      setPosition: vi.fn().mockReturnThis(),
      setRotation: vi.fn(function (this: any, r: number) {
        this.rotation = r;
        return this;
      }),
      setY: vi.fn(function (this: any, y: number) {
        this.y = y;
        return this;
      }),
      setScale: vi.fn(function (this: any, sx: number, sy?: number) {
        this.scaleX = sx;
        this.scaleY = sy ?? sx;
        return this;
      }),
      anims: { isPlaying: false, currentAnim: null as any, timeScale: 1 },
      visible: true,
      frame: 0,
      rotation: 0,
      x: 0,
      y: 0,
    };

    mockShadow = {
      setScale: vi.fn(function (this: any, sx: number, sy: number) {
        this.scaleX = sx;
        this.scaleY = sy;
        return this;
      }),
      setAlpha: vi.fn(function (this: any, a: number) {
        this.alpha = a;
        return this;
      }),
      setVisible: vi.fn().mockReturnThis(),
      scaleX: 1,
      scaleY: 1,
      alpha: 0.25,
    };

    mockScene = {
      scene: {
        key: 'town',
        isActive: vi.fn(() => true),
      },
      sys: {
        displayList: {},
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
        ellipse: vi.fn(() => mockShadow),
        sprite: vi.fn((_x: number, y: number) => {
          mockSprite.y = y;
          return mockSprite;
        }),
        image: vi.fn((_x: number, _y: number, key: string) =>
          key === 'vfx:avatar_shadow'
            ? mockShadow
            : {
                setBlendMode: vi.fn().mockReturnThis(),
                setTint: vi.fn().mockReturnThis(),
                setPosition: vi.fn().mockReturnThis(),
                setScale: vi.fn().mockReturnThis(),
                setOrigin: vi.fn().mockReturnThis(),
                setAlpha: vi.fn().mockReturnThis(),
                setFlipX: vi.fn().mockReturnThis(),
                setTexture: vi.fn().mockReturnThis(),
                setVisible: vi.fn().mockReturnThis(),
                destroy: vi.fn(),
                y: 0,
              },
        ),
        container: vi.fn((x: number, y: number) => ({
          x,
          y,
          depth: 300,
          add: vi.fn().mockReturnThis(),
          addAt: vi.fn().mockReturnThis(),
          removeAll: vi.fn().mockReturnThis(),
          setSize: vi.fn().mockReturnThis(),
          setDepth: vi.fn().mockReturnThis(),
          setAlpha: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          setVisible: vi.fn().mockReturnThis(),
          setRotation: vi.fn().mockReturnThis(),
          setY: vi.fn().mockReturnThis(),
          sendToBack: vi.fn().mockReturnThis(),
          bringToTop: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
        })),
        text: vi.fn(() => ({
          setOrigin: vi.fn().mockReturnThis(),
          setY: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
          width: 20,
          height: 10,
        })),
        graphics: vi.fn(() => ({
          setBlendMode: vi.fn().mockReturnThis(),
          fillStyle: vi.fn().mockReturnThis(),
          fillRect: vi.fn().mockReturnThis(),
          fillCircle: vi.fn().mockReturnThis(),
          lineStyle: vi.fn().mockReturnThis(),
          lineBetween: vi.fn().mockReturnThis(),
          strokeCircle: vi.fn().mockReturnThis(),
          strokeEllipse: vi.fn().mockReturnThis(),
          fillEllipse: vi.fn().mockReturnThis(),
          beginPath: vi.fn().mockReturnThis(),
          moveTo: vi.fn().mockReturnThis(),
          lineTo: vi.fn().mockReturnThis(),
          closePath: vi.fn().mockReturnThis(),
          fillPath: vi.fn().mockReturnThis(),
          setPosition: vi.fn().mockReturnThis(),
          setDepth: vi.fn().mockReturnThis(),
          setScale: vi.fn().mockReturnThis(),
          setAlpha: vi.fn().mockReturnThis(),
          clear: vi.fn().mockReturnThis(),
          destroy: vi.fn(),
        })),
      },
      tweens: {
        add: vi.fn(() => ({
          setTimeScale: vi.fn(),
          stop: vi.fn(),
          remove: vi.fn(),
        })),
      },
      time: {
        now: 0,
        delayedCall: vi.fn(),
      },
    } as any;
  });

  describe('Flight with Wings', () => {
    it('enters flight state: legs hang still instead of walking, and it elevates hover altitude', () => {
      const avatar = new Avatar(
        mockScene,
        'pilot-1',
        'Fairy',
        { ...DEFAULT_APPEARANCE, back: 'wings_fairy:#ffffff' },
        200,
        300,
        true,
      );
      expect(avatar.hasWings).toBe(true);

      // Start moving facing left (dir = 1)
      avatar.moving = true;
      avatar.dir = 1;
      avatar.updateAnim();

      expect(mockSprite.anims.currentAnim.key).toMatch(/#idle@2:1$/);

      // Run multiple physics frames
      for (let f = 0; f < 30; f++) {
        avatar.update(16, f * 16);
      }

      // Height should be elevated significantly (around -12px)
      expect(avatar.flightHoverY).toBeLessThan(-9);
      expect(avatar.flightHoverY).toBeGreaterThan(-15);
      expect(mockSprite.y).toBeCloseTo(avatar.baseSpriteY + avatar.flightHoverY, 1);

      // Shadow should be diminished during high hover
      expect(mockShadow.scaleX).toBeLessThan(0.55);
      expect(mockShadow.alpha).toBeLessThan(0.6);

      // Sprite should tilt forward when flying left
      expect(mockSprite.rotation).toBeCloseTo(-0.09, 1);
    });

    it('tilts forward when flying right (dir = 2) and remains upright for vertical flight (dir = 0, 3)', () => {
      const avatar = new Avatar(
        mockScene,
        'pilot-2',
        'Angel',
        { ...DEFAULT_APPEARANCE, back: 'wings_angel:#ffffff' },
        200,
        300,
        true,
      );

      avatar.moving = true;
      avatar.dir = 2; // Right
      avatar.updateAnim();

      for (let f = 0; f < 30; f++) avatar.update(16, f * 16);
      expect(mockSprite.rotation).toBeCloseTo(0.09, 1);

      // Change direction to Up (dir = 3)
      avatar.dir = 3;
      avatar.updateAnim();
      for (let f = 0; f < 30; f++) avatar.update(16, 1000 + f * 16);
      expect(mockSprite.rotation).toBeCloseTo(0, 1);
    });

    it('smoothly lands back to ground (hoverY -> 0, shadow -> 1.0) when stopping', () => {
      const avatar = new Avatar(
        mockScene,
        'pilot-3',
        'Cyber',
        { ...DEFAULT_APPEARANCE, back: 'wings_cyber:#00ffff' },
        200,
        300,
        true,
      );

      // Fly first
      avatar.moving = true;
      avatar.dir = 1;
      avatar.updateAnim();
      for (let f = 0; f < 30; f++) avatar.update(16, f * 16);
      expect(avatar.flightHoverY).toBeLessThan(-8);

      // Stop moving
      avatar.moving = false;
      avatar.updateAnim();

      // Simulate landing descent over ~40 frames
      for (let f = 0; f < 40; f++) avatar.update(16, 1000 + f * 16);

      // Flight hover should have settled to 0
      expect(avatar.flightHoverY).toBe(0);
      expect(mockShadow.scaleX).toBe(1);
      expect(mockShadow.alpha).toBe(1);
      expect(mockSprite.rotation).toBe(0);
    });
  });

  describe('Pedestrian Walking Without Wings', () => {
    it('runs in step with the ground speed to prevent foot sliding', () => {
      const avatar = new Avatar(
        mockScene,
        'walker-1',
        'Pedestrian',
        { ...DEFAULT_APPEARANCE, back: '' },
        200,
        300,
        true,
      );
      expect(avatar.hasWings).toBe(false);

      avatar.moving = true;
      avatar.dir = 0;
      avatar.updateAnim();

      expect(mockSprite.anims.currentAnim.key).toMatch(/#run@2:0$/);
      const full = mockSprite.anims.timeScale;
      avatar.speed /= 1.25;
      avatar.updateAnim();
      expect(mockSprite.anims.currentAnim.key).toMatch(/#run@2:0$/);
      expect(mockSprite.anims.timeScale).toBeCloseTo(full / 1.25);
    });

    it('keeps sprite Y at baseSpriteY and shadow at full strength on foot', () => {
      const avatar = new Avatar(
        mockScene,
        'walker-2',
        'Pedestrian',
        { ...DEFAULT_APPEARANCE, back: '' },
        200,
        300,
        true,
      );

      avatar.moving = true;
      avatar.update(16, 500);

      expect(mockSprite.y).toBe(avatar.baseSpriteY);
      expect(mockShadow.scaleX).toBe(1);
      expect(mockShadow.alpha).toBe(1);
    });
  });

  describe('Accessibility: Reduced Motion', () => {
    it('completely disables flight hover altitude, tilt, and flight bob under reducedMotion', () => {
      useUi.setState({ reducedMotion: true });

      const avatar = new Avatar(
        mockScene,
        'pilot-rm',
        'FairyRM',
        { ...DEFAULT_APPEARANCE, back: 'wings_fairy:#ffffff' },
        200,
        300,
        true,
      );

      avatar.moving = true;
      avatar.dir = 1;
      avatar.updateAnim();

      for (let f = 0; f < 30; f++) avatar.update(16, f * 16);

      expect(avatar.flightHoverY).toBe(0);
      expect(avatar.flightTilt).toBe(0);
      expect(mockSprite.rotation).toBe(0);
      expect(mockSprite.y).toBe(avatar.baseSpriteY);
      expect(mockShadow.scaleX).toBe(1);
      expect(mockShadow.alpha).toBe(1);
    });
  });
});

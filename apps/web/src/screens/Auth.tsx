import { BUILDINGS, DEFAULT_APPEARANCE, TILE, TOWN_PROPS, type Appearance } from '@cozy/game-data';
import { useGSAP } from '@gsap/react';
import { useQueryClient } from '@tanstack/react-query';
import gsap from 'gsap';
import { ArrowLeft, Car, Eye, EyeOff, Fish, ShieldCheck, Sprout, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { drawAvatar, type Dir } from '../art/avatar';
import { duckGrid } from '../art/items';
import { BUILDING_ROOF, drawTree, paintBuilding, paintProp, paintTown } from '../art/town';
import { api, ApiError, session, type Me } from '../lib/api';
import { formatCooldownVi } from '../lib/cooldown';
import { localStore, sessionStore, STORAGE_KEYS } from '../lib/storage';
import { useUi } from '../lib/store';
import { Button } from '../ui/primitives';
import { PixelFxSprite } from '../vfx/PixelFxSprite';
import { Brand } from './Brand';

gsap.registerPlugin(useGSAP);

const SCENE_W = 440;
const SCENE_H = 420;
const DISPLAY_SCALE = 2;
const CANVAS_W = SCENE_W * DISPLAY_SCALE; // 880
const CANVAS_H = SCENE_H * DISPLAY_SCALE; // 840
const CROP_X = 880; // Tiệm Bác Ba, Phố ven sông, Biển chỉ đường, Sông Đồng Nai & Cầu Hóa An
const CROP_Y = 500;

function getSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useReducedMotionPreference(): boolean {
  const uiReduced = useUi((s) => s.reducedMotion);
  const [mediaReduced, setMediaReduced] = useState<boolean>(getSystemReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setMediaReduced(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMediaReduced(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return uiReduced || mediaReduced;
}

interface PrebakedWalker {
  frames: Record<Dir, [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement]>;
}

function prebakeAvatar(appearance: Appearance, scale: number): PrebakedWalker {
  const dirs: Dir[] = [0, 1, 2, 3];
  const frames = {} as PrebakedWalker['frames'];
  for (const d of dirs) {
    frames[d] = [
      drawAvatar(appearance, d, 0).toCanvas(scale),
      drawAvatar(appearance, d, 1).toCanvas(scale),
      drawAvatar(appearance, d, 2).toCanvas(scale),
    ];
  }
  return { frames };
}

function buildRiversideBackdrop(): HTMLCanvasElement {
  const base = document.createElement('canvas');
  base.width = SCENE_W;
  base.height = SCENE_H;
  const bctx = base.getContext('2d')!;
  bctx.imageSmoothingEnabled = false;

  const town = paintTown();
  bctx.drawImage(town, CROP_X, CROP_Y, SCENE_W, SCENE_H, 0, 0, SCENE_W, SCENE_H);

  // Collect depth-sorted landmarks, props & riverside trees inside or bordering the crop window
  const drawables: { depth: number; draw: () => void }[] = [];

  for (const b of BUILDINGS) {
    const bx = b.rect.x - 4 - CROP_X;
    const by = b.rect.y - BUILDING_ROOF - CROP_Y;
    const bw = b.rect.w + 8;
    const bh = b.rect.h + BUILDING_ROOF;
    if (bx + bw < -16 || bx > SCENE_W + 16 || by + bh < -16 || by > SCENE_H + 16) continue;
    const sprite = paintBuilding(b);
    drawables.push({
      depth: b.rect.y + b.rect.h - 4,
      draw: () => bctx.drawImage(sprite, Math.round(bx), Math.round(by)),
    });
  }

  const propCache = new Map<string, HTMLCanvasElement>();
  const getProp = (kind: (typeof TOWN_PROPS)[number]['kind']) => {
    let hit = propCache.get(kind);
    if (!hit) {
      hit = paintProp(kind);
      propCache.set(kind, hit);
    }
    return hit;
  };

  const extraProps: { kind: (typeof TOWN_PROPS)[number]['kind']; wx: number; wy: number }[] = [
    ...TOWN_PROPS.map((p) => ({ kind: p.kind, wx: p.x * TILE, wy: p.y * TILE })),
    { kind: 'bench', wx: 1044, wy: 626 },
    { kind: 'planter', wx: 1076, wy: 625 },
  ];

  for (const p of extraProps) {
    const lx = p.wx - CROP_X;
    const ly = p.wy - CROP_Y;
    if (lx < -48 || lx > SCENE_W + 48 || ly < -48 || ly > SCENE_H + 64) continue;
    const sprite = getProp(p.kind);
    drawables.push({
      depth: p.wy,
      draw: () => bctx.drawImage(sprite, Math.round(lx - sprite.width / 2), Math.round(ly - sprite.height)),
    });
  }

  // Edge trees kept clear of the riverside highway sign & promenade walkways
  const scenicTrees = [
    { wx: 932, wy: 576, s: 1.15 },
    { wx: 1296, wy: 568, s: 1.12 },
  ];

  for (const tr of scenicTrees) {
    drawables.push({
      depth: tr.wy,
      draw: () => drawTree(bctx, Math.round(tr.wx - CROP_X), Math.round(tr.wy - CROP_Y), tr.s),
    });
  }

  drawables.sort((a, b) => a.depth - b.depth);
  for (const item of drawables) item.draw();

  // Scale once to crisp 2x display resolution so per-frame blit is ultra-fast
  const scaled = document.createElement('canvas');
  scaled.width = CANVAS_W;
  scaled.height = CANVAS_H;
  const sctx = scaled.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(base, 0, 0, CANVAS_W, CANVAS_H);
  return scaled;
}

const SHIMMER_BANDS = [
  { x: 498, y: 312, len: 28, phase: 0.2 },
  { x: 568, y: 334, len: 34, phase: 1.1 },
  { x: 516, y: 374, len: 24, phase: 2.3 },
  { x: 594, y: 404, len: 30, phase: 0.7 },
  { x: 502, y: 446, len: 28, phase: 3.1 },
  { x: 576, y: 478, len: 34, phase: 1.9 },
  { x: 524, y: 524, len: 26, phase: 4.2 },
  { x: 588, y: 564, len: 32, phase: 2.8 },
  { x: 508, y: 616, len: 28, phase: 5.0 },
  { x: 816, y: 338, len: 26, phase: 1.5 },
  { x: 822, y: 422, len: 22, phase: 3.6 },
  { x: 814, y: 514, len: 26, phase: 0.9 },
];

const LANTERN_ANCHORS = [
  { x: 224, y: 156, r: 74, phase: 0.0 },
  { x: 480, y: 218, r: 80, phase: 1.4 },
  { x: 678, y: 316, r: 58, phase: 0.8 },
  { x: 794, y: 316, r: 58, phase: 2.1 },
  { x: 678, y: 452, r: 58, phase: 1.7 },
  { x: 794, y: 452, r: 58, phase: 3.0 },
];

const GOLDEN_MOTES = Array.from({ length: 16 }, (_, i) => ({
  x: (i * 53 + 37) % CANVAS_W,
  y: (i * 71 + 43) % CANVAS_H,
  speedY: 7 + (i % 5) * 2.2,
  driftX: 8 + (i % 4) * 3,
  phase: i * 0.73,
  size: i % 3 === 0 ? 4 : 2,
}));

function HeroArt({ reducedMotion }: { reducedMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const backdrop = buildRiversideBackdrop();

    // Pre-bake sprites at DISPLAY_SCALE (2x) so every pixel locks cleanly to the backdrop grid (zero mixels)
    const stroller = prebakeAvatar(
      { ...DEFAULT_APPEARANCE, hat: 'cone:#ef7a3a', top: 'suit:#2f3350', skin: 2 },
      DISPLAY_SCALE,
    );
    const hoodieFriend = prebakeAvatar(
      {
        ...DEFAULT_APPEARANCE,
        hairStyle: 'bun',
        hairColor: 5,
        top: 'hoodie:#e0735b',
        face: 'glasses:#2b2320',
        skin: 0,
      },
      DISPLAY_SCALE,
    );
    const angler = prebakeAvatar(
      {
        ...DEFAULT_APPEARANCE,
        hairStyle: 'spiky',
        hairColor: 6,
        top: 'sweater:#3e9b7a',
        rod: 'rod_golden_legend',
        skin: 4,
      },
      DISPLAY_SCALE,
    );
    const bridgeExplorer = prebakeAvatar(
      {
        ...DEFAULT_APPEARANCE,
        hat: 'cap:#38bdf8',
        hairStyle: 'long',
        hairColor: 2,
        top: 'hoodie:#6366f1',
        sword: 'sword_crystal',
        skin: 1,
      },
      DISPLAY_SCALE,
    );

    const duckRight = duckGrid().toCanvas(DISPLAY_SCALE);
    const duckLeft = duckGrid().mirror().toCanvas(DISPLAY_SCALE);

    const snap = (v: number) => Math.round(v / DISPLAY_SCALE) * DISPLAY_SCALE;
    const walkCycle: readonly [0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2, 0 | 1 | 2] = [0, 1, 0, 2];

    const renderFrame = (rawSec: number) => {
      const tSec = Math.max(0, rawSec);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(backdrop, 0, 0);

      // 1. Animated water shimmer & ripples on Sông Đồng Nai
      for (const band of SHIMMER_BANDS) {
        const wave = Math.sin(tSec * 2.2 + band.phase);
        const drift = snap(wave * 8);
        const w = Math.max(6, snap(band.len * (0.65 + 0.35 * Math.cos(tSec * 1.7 + band.phase))));
        const alpha = 0.28 + 0.34 * (0.5 + 0.5 * wave);
        ctx.fillStyle = `rgba(207, 250, 254, ${alpha.toFixed(3)})`;
        ctx.fillRect(band.x + drift, band.y, w, 2);
        if (wave > 0.25) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillRect(band.x + drift + 4, band.y - 2, Math.max(4, snap(w * 0.4)), 2);
        }
      }

      // Subtle bridge pier cutwater ripple rings
      const pierPulse = (tSec * 0.65) % 1;
      const ringW = snap(18 + pierPulse * 24);
      const ringAlpha = (1 - pierPulse) * 0.44;
      ctx.fillStyle = `rgba(224, 242, 254, ${ringAlpha.toFixed(3)})`;
      ctx.fillRect(664 - ringW / 2, 392, ringW, 2);
      ctx.fillRect(664 - ringW / 3, 396, snap((ringW * 2) / 3), 2);

      // 2. Waddling & swimming ducks on Sông Đồng Nai (framed clearly in open river view)
      const duck1Phase = tSec * 0.52;
      const d1x = snap(554 + Math.sin(duck1Phase) * 44);
      const d1y = snap(342 + Math.cos(duck1Phase * 1.3) * 14 + Math.sin(tSec * 3.4) * 2);
      const d1Right = Math.cos(duck1Phase) >= 0;

      const duck2Phase = tSec * 0.46 + 2.2;
      const d2x = snap(574 + Math.sin(duck2Phase) * 38);
      const d2y = snap(426 + Math.sin(duck2Phase * 1.5) * 12 + Math.cos(tSec * 3.1) * 2);
      const d2Right = Math.cos(duck2Phase) >= 0;

      for (const d of [
        { x: d1x, y: d1y, right: d1Right },
        { x: d2x, y: d2y, right: d2Right },
      ]) {
        const wakeX = d.right ? d.x - 10 : d.x + 28;
        ctx.fillStyle = 'rgba(224, 242, 254, 0.52)';
        ctx.fillRect(wakeX, d.y + 22, 8, 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.fillRect(wakeX + (d.right ? -6 : 4), d.y + 24, 6, 2);
        ctx.drawImage(d.right ? duckRight : duckLeft, d.x, d.y);
      }

      // 3. Depth-sorted living townsfolk in upper/mid stage (never hidden behind hero copy)
      const stepIdx = walkCycle[((Math.floor(tSec * 4.6) % 4) + 4) % 4]!;
      const stepIdxSlow = walkCycle[((Math.floor(tSec * 3.8 + 1) % 4) + 4) % 4]!;

      // Stroller 1: Horizontal promenade walk along riverside walkway
      const p1Cycle = (tSec * 0.14) % 2;
      const p1Forward = p1Cycle < 1;
      const p1Progress = p1Forward ? p1Cycle : 2 - p1Cycle;
      const p1Ease = p1Progress < 0.08 || p1Progress > 0.92;
      const p1x = snap(346 + p1Progress * 224);
      const p1y = 204;
      const p1Dir: Dir = p1Forward ? 2 : 1;
      const p1Frame: 0 | 1 | 2 = p1Ease ? 0 : stepIdx;

      // Stroller 2: Vertical granite boulevard stroll (clear of the riverside bench)
      const p2Cycle = ((tSec + 3.2) * 0.12) % 2;
      const p2Down = p2Cycle < 1;
      const p2Progress = p2Down ? p2Cycle : 2 - p2Cycle;
      const p2Pause = p2Progress < 0.1 || p2Progress > 0.9;
      const p2x = 396;
      const p2y = snap(104 + p2Progress * 88);
      const p2Dir: Dir = p2Down ? 0 : 3;
      const p2Frame: 0 | 1 | 2 = p2Pause ? 0 : stepIdxSlow;

      // Angler 3: Breathing softly by the pier edge looking over Sông Đồng Nai
      const p3Breathe = Math.sin(tSec * 2.1) > 0.55 ? -2 : 0;
      const p3x = 684;
      const p3y = 312 + p3Breathe;

      // Explorer 4: Strolling along Cầu Hóa An wooden pier
      const p4Cycle = ((tSec + 1.4) * 0.11) % 2;
      const p4Down = p4Cycle < 1;
      const p4Progress = p4Down ? p4Cycle : 2 - p4Cycle;
      const p4Pause = p4Progress < 0.08 || p4Progress > 0.92;
      const p4x = 724;
      const p4y = snap(230 + p4Progress * 144);
      const p4Dir: Dir = p4Down ? 0 : 3;
      const p4Frame: 0 | 1 | 2 = p4Pause ? 0 : stepIdx;

      const actors = [
        { x: p1x, y: p1y, footY: p1y + 54, img: stroller.frames[p1Dir][p1Frame] },
        { x: p2x, y: p2y, footY: p2y + 54, img: hoodieFriend.frames[p2Dir][p2Frame] },
        { x: p3x, y: p3y, footY: 312 + 54, img: angler.frames[1][0] },
        { x: p4x, y: p4y, footY: p4y + 54, img: bridgeExplorer.frames[p4Dir][p4Frame] },
      ].sort((a, b) => a.footY - b.footY);

      for (const actor of actors) {
        ctx.fillStyle = 'rgba(24, 18, 36, 0.28)';
        ctx.fillRect(actor.x + 6, actor.footY - 2, 20, 4);
        ctx.drawImage(actor.img, actor.x, actor.y);
      }

      // 4. Warm golden-hour atmosphere & pulsing lantern halos
      ctx.fillStyle = 'rgba(30, 22, 48, 0.12)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const lamp of LANTERN_ANCHORS) {
        const pulse = 0.86 + 0.14 * Math.sin(tSec * 2.4 + lamp.phase);
        const radius = lamp.r * pulse;
        const grad = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, radius);
        grad.addColorStop(0, 'rgba(255, 236, 160, 0.42)');
        grad.addColorStop(0.45, 'rgba(251, 191, 36, 0.16)');
        grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(lamp.x - radius, lamp.y - radius, radius * 2, radius * 2);
      }
      ctx.restore();

      // 5. Drifting golden motes
      for (const mote of GOLDEN_MOTES) {
        const mx = snap((mote.x + Math.sin(tSec * 0.9 + mote.phase) * mote.driftX + CANVAS_W) % CANVAS_W);
        const my = snap((((mote.y - tSec * mote.speedY) % CANVAS_H) + CANVAS_H) % CANVAS_H);
        const twinkle = 0.32 + 0.52 * (0.5 + 0.5 * Math.sin(tSec * 2.6 + mote.phase));
        ctx.fillStyle = `rgba(254, 240, 138, ${twinkle.toFixed(3)})`;
        ctx.fillRect(mx, my, mote.size, mote.size);
      }
    };

    if (reducedMotion) {
      renderFrame(0);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    const origin = performance.now();

    const loop = (now: number) => {
      if (cancelled) return;
      if (!document.hidden) {
        renderFrame(Math.max(0, (now - origin) / 1000));
      }
      rafId = window.requestAnimationFrame(loop);
    };

    renderFrame(0);
    rafId = window.requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="auth-hero-canvas"
      aria-hidden="true"
      data-auth-hero="true"
      data-testid="auth-hero-canvas"
    />
  );
}

export function AuthScreen({
  onSignedIn,
  initialMode,
  initialEmail,
  initialMessage,
}: {
  onSignedIn: () => void;
  initialMode?: 'login' | 'register' | 'reverify';
  initialEmail?: string;
  initialMessage?: string;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'reverify'>(() => {
    if (initialMode) return initialMode;
    return 'login';
  });
  const [email, setEmail] = useState(() => initialEmail || localStore.get(STORAGE_KEYS.LAST_EMAIL) || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(
    () => initialMode === 'reverify',
  );
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(() => initialMode === 'reverify');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(() => (initialMode === 'reverify' ? 60 : 0));
  const [lockoutCountdown, setLockoutCountdown] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(() => initialMessage || null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();

  const reducedMotion = useReducedMotionPreference();
  const rootRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const tabIndicatorRef = useRef<HTMLSpanElement>(null);
  const didMountRef = useRef(false);

  const { contextSafe } = useGSAP(
    () => {
      if (reducedMotion) return;
      gsap.from('.auth-stagger', {
        y: 14,
        opacity: 0,
        duration: 0.48,
        stagger: 0.065,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });
      if (formRef.current) {
        gsap.from(formRef.current, {
          scale: 0.96,
          y: 14,
          opacity: 0,
          duration: 0.45,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });
      }
    },
    { scope: rootRef, dependencies: [reducedMotion] },
  );

  // Sliding tab pill + smooth mode reveal
  useGSAP(
    () => {
      if (tabIndicatorRef.current && mode !== 'reverify') {
        const xPercent = mode === 'login' ? 100 : 0;
        if (reducedMotion || !didMountRef.current) {
          gsap.set(tabIndicatorRef.current, { xPercent });
        } else {
          gsap.to(tabIndicatorRef.current, {
            xPercent,
            duration: 0.28,
            ease: 'power3.out',
            overwrite: 'auto',
          });
        }
      }

      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }

      if (reducedMotion) return;

      gsap.fromTo(
        '.auth-mode-reveal',
        { opacity: 0.45, y: 5 },
        {
          opacity: 1,
          y: 0,
          duration: 0.16,
          ease: 'power2.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity',
        },
      );
    },
    { scope: rootRef, dependencies: [mode, reducedMotion] },
  );

  const shakeForm = contextSafe(() => {
    if (reducedMotion || !formRef.current) return;
    gsap.fromTo(
      formRef.current,
      { x: 0 },
      {
        keyframes: [
          { x: -6, duration: 0.05 },
          { x: 6, duration: 0.05 },
          { x: -4, duration: 0.05 },
          { x: 4, duration: 0.05 },
          { x: 0, duration: 0.06 },
        ],
        ease: 'power2.out',
        overwrite: 'auto',
        clearProps: 'transform',
      },
    );
  });

  function reportError(msg: string) {
    setError(msg);
    shakeForm();
  }

  useEffect(() => {
    let active = true;
    void api<{ emailVerificationRequired?: boolean }>('/auth/config')
      .then((cfg) => {
        if (!active) return;
        const required = Boolean(cfg?.emailVerificationRequired);
        setEmailVerificationRequired(required);
        if (!required && mode === 'reverify') {
          setMode('login');
          setError(null);
        }
      })
      .catch(() => {
        // Keep current fallback if config request fails transiently; server enforces authoritatively.
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCountdown]);

  useEffect(() => {
    if (lockoutCountdown <= 0) return;
    const timer = setInterval(() => {
      setLockoutCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutCountdown]);

  async function handleSendOtp(): Promise<boolean> {
    if (!email || !email.includes('@')) {
      reportError('Vui lòng nhập địa chỉ email hợp lệ trước khi gửi mã OTP.');
      return false;
    }
    setError(null);
    setInfoMessage(null);
    setSendingOtp(true);
    try {
      const res = await api<{ ok: boolean; message: string }>('/auth/send-otp', {
        body: { email: email.trim(), mode: mode === 'reverify' ? 'reverify' : 'register' },
      });
      setOtpSent(true);
      setOtpCountdown(60);
      setInfoMessage(
        res.message || 'Mã OTP xác thực đã được gửi về email của bạn. Vui lòng kiểm tra hộp thư.',
      );
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.isRateLimited) {
        const waitSec = err.retryAfterSec ?? 60;
        setOtpCountdown((prev) => Math.max(prev, waitSec));
        reportError(
          err.message || `Bạn gửi yêu cầu OTP quá nhanh. Vui lòng thử lại sau ${formatCooldownVi(waitSec)}.`,
        );
      } else if (err instanceof ApiError && err.code === 'email_taken') {
        setMode('login');
        reportError('Tài khoản với email này đã tồn tại. Đã chuyển sang tab Đăng nhập.');
      } else if (err instanceof ApiError && err.code === 'already_verified') {
        setMode('login');
        setInfoMessage('Tài khoản này đã được xác thực email. Bạn có thể đăng nhập bình thường.');
      } else {
        reportError(err instanceof ApiError ? err.message : 'Không thể gửi mã OTP. Vui lòng thử lại.');
      }
      return false;
    } finally {
      setSendingOtp(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lockoutCountdown > 0) return;
    setError(null);
    setInfoMessage(null);

    if (mode === 'register') {
      if (!displayName.trim() || displayName.length < 3) {
        reportError('Tên hiển thị phải có từ 3 đến 20 ký tự.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        reportError('Vui lòng nhập địa chỉ email hợp lệ.');
        return;
      }
      if (!password || password.length < 8) {
        reportError('Mật khẩu tối thiểu 8 ký tự.');
        return;
      }

      if (emailVerificationRequired && !otp.trim()) {
        if (!otpSent) {
          const sent = await handleSendOtp();
          if (sent) {
            setInfoMessage(
              'Mã OTP xác thực đã được gửi về email của bạn! Vui lòng kiểm tra hộp thư (cả mục Spam/Thư rác) và nhập 6 chữ số vào ô bên dưới.',
            );
            document.getElementById('otp')?.focus();
          }
          return;
        } else {
          reportError('Vui lòng nhập mã OTP 6 chữ số đã được gửi về email của bạn.');
          document.getElementById('otp')?.focus();
          return;
        }
      }
    }

    if (mode === 'reverify' && !otp.trim()) {
      reportError('Vui lòng nhập mã OTP 6 chữ số đã được gửi về email của bạn.');
      document.getElementById('otp')?.focus();
      return;
    }

    setBusy(true);
    try {
      let res: { token: string; user: Me };
      const normalizedEmail = email.trim();
      if (mode === 'login') {
        res = await api<{ token: string; user: Me }>('/auth/login', {
          body: { email: normalizedEmail, password },
        });
      } else if (mode === 'register') {
        res = await api<{ token: string; user: Me }>('/auth/register', {
          body: {
            email: normalizedEmail,
            password,
            displayName: displayName.trim(),
            ...(emailVerificationRequired && otp.trim() ? { otp: otp.trim() } : {}),
          },
        });
      } else {
        res = await api<{ token: string; user: Me }>('/auth/reverify', {
          body: { email: normalizedEmail, password, otp: otp.trim() },
        });
      }
      session.set(res.token);
      localStore.set(STORAGE_KEYS.LAST_EMAIL, res.user.email);
      sessionStore.remove(STORAGE_KEYS.AUTH_STATE);
      qc.setQueryData(['me'], res.user);
      onSignedIn();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.isRateLimited || err.code === 'account_locked') {
          const waitSec = err.retryAfterSec ?? 30;
          setLockoutCountdown(waitSec);
          reportError(
            err.message ||
              `Tạm khóa thử đăng nhập do quá nhiều lần thất bại. Vui lòng thử lại sau ${formatCooldownVi(waitSec)}.`,
          );
        } else if (err.isBlocked) {
          reportError(
            err.message ||
              'Địa chỉ IP hoặc tài khoản của bạn đang bị tạm hạn chế truy cập bởi hệ thống bảo vệ.',
          );
        } else if (err.code === 'otp_required') {
          setEmailVerificationRequired(true);
          reportError(err.message || 'Hệ thống yêu cầu mã OTP qua email. Vui lòng bấm "Nhận mã OTP".');
        } else if (err.code === 'otp_locked') {
          setOtp('');
          reportError(
            err.message ||
              'Mã OTP đã nhập sai quá số lần cho phép. Vui lòng bấm "Gửi lại mã OTP" để nhận mã mới.',
          );
        } else if (err.code === 'email_taken' && mode === 'register') {
          setMode('login');
          reportError(
            'Tài khoản với email này đã tồn tại. Đã chuyển sang tab Đăng nhập, vui lòng nhập mật khẩu.',
          );
        } else if (err.code === 'email_not_verified') {
          setMode('reverify');
          setOtpSent(true);
          setOtpCountdown(60);
          setInfoMessage(
            'Mã xác thực OTP gồm 6 số đã được gửi tự động đến email của bạn! Vui lòng kiểm tra hộp thư và nhập mã để vào game.',
          );
        } else {
          reportError(err.message);
        }
      } else {
        reportError('Đã có lỗi xảy ra. Vui lòng thử lại.');
      }
    } finally {
      setBusy(false);
    }
  }

  const passwordToggle = (
    <button
      type="button"
      className="password-toggle-btn"
      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
      aria-pressed={showPassword}
      title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
      onClick={() => setShowPassword((v) => !v)}
    >
      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );

  return (
    <main ref={rootRef} className="auth" data-screen="auth" data-testid="auth-screen">
      <section className="auth-art">
        <HeroArt reducedMotion={reducedMotion} />
        <PixelFxSprite effect="fireflies" loop className="auth-vfx auth-vfx-fireflies" />
        <PixelFxSprite effect="cherry-blossoms" loop className="auth-vfx auth-vfx-blossoms" />
        <div className="auth-copy">
          <div className="auth-stagger">
            <Brand light />
          </div>
          <h1 className="auth-stagger">Nhịp sống Biên Hòa ấm cúng, rộn ràng cùng bạn bè.</h1>
          <p className="auth-stagger auth-lead">
            Thả câu săn cá thần bên cầu Hóa An, chăm sóc trang trại bốn mùa, dạo phố bằng siêu xe và trang
            hoàng tổ ấm nhỏ cùng cộng đồng cư dân sống động mỗi ngày.
          </p>
          <div className="auth-points auth-stagger">
            <div className="auth-point">
              <span className="auth-point-icon" aria-hidden="true">
                <Fish size={16} />
              </span>
              <div>
                <strong>Câu Cá Thần & Ra Khơi</strong>
                <span>113 loài cá 3D, thuyền viễn dương sông Đồng Nai.</span>
              </div>
            </div>
            <div className="auth-point">
              <span className="auth-point-icon" aria-hidden="true">
                <Sprout size={16} />
              </span>
              <div>
                <strong>Nông Trại & Tổ Ấm Riêng</strong>
                <span>Trồng trọt, chăn nuôi và bày trí căn hộ cá tính.</span>
              </div>
            </div>
            <div className="auth-point">
              <span className="auth-point-icon" aria-hidden="true">
                <Car size={16} />
              </span>
              <div>
                <strong>Siêu Xe, Bida & Võ Đài</strong>
                <span>Dạo phố Biên Hòa, so cơ H2S, thám hiểm Hang Ngọc.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="auth-form-wrap">
        {mode === 'reverify' ? (
          <form ref={formRef} className="auth-form" onSubmit={submit} noValidate>
            <div className="auth-reverify-head auth-mode-reveal">
              <div className="auth-reverify-badge">
                <ShieldCheck size={28} />
              </div>
              <h2>Xác thực Email tài khoản</h2>
              <p className="muted auth-sub">
                Tài khoản cần hoàn tất xác thực email để vào game. Mã OTP 6 chữ số đã được gửi tới:
              </p>
              {email ? (
                <div className="auth-email-pill">
                  <span>{email}</span>
                  <button type="button" className="auth-email-change" onClick={() => setEmail('')}>
                    Đổi email
                  </button>
                </div>
              ) : (
                <div className="field auth-reverify-email-field">
                  <label htmlFor="reverify-email">Email tài khoản</label>
                  <input
                    id="reverify-email"
                    className="input"
                    type="email"
                    maxLength={254}
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Nhập email tài khoản"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (lockoutCountdown > 0) setLockoutCountdown(0);
                    }}
                    required
                  />
                </div>
              )}
            </div>

            <div className="field auth-mode-reveal">
              <label htmlFor="otp">Mã xác thực OTP (6 chữ số)</label>
              <input
                id="otp"
                className="input auth-otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                autoFocus
                placeholder="Nhập 6 số từ email"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
              <span className="field-hint">
                Kiểm tra hòm thư chính và thư mục Spam. Mã có hiệu lực trong vòng 5 phút.
              </span>
            </div>

            <div className="field auth-mode-reveal">
              <label htmlFor="password">Mật khẩu tài khoản</label>
              <div className="input-password-wrap">
                <input
                  id="password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  maxLength={128}
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Nhập mật khẩu tài khoản"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                {passwordToggle}
              </div>
            </div>

            {infoMessage ? (
              <div className="callout callout-info" role="status">
                {infoMessage}
              </div>
            ) : null}
            {error ? (
              <div className="callout callout-danger" role="alert">
                {error}
              </div>
            ) : null}

            {lockoutCountdown > 0 ? (
              <div className="callout callout-warn" role="alert" aria-live="polite">
                <span>
                  Tạm khóa thao tác để bảo vệ tài khoản. Vui lòng thử lại sau{' '}
                  <strong className="tabular">{formatCooldownVi(lockoutCountdown)}</strong>.
                </span>
              </div>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              block
              loading={busy}
              disabled={lockoutCountdown > 0}
            >
              {lockoutCountdown > 0
                ? `Thử lại sau ${formatCooldownVi(lockoutCountdown)}`
                : 'Xác thực email & Vào game'}
            </Button>

            <div className="auth-reverify-actions">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleSendOtp}
                disabled={sendingOtp || otpCountdown > 0}
                loading={sendingOtp}
              >
                {otpCountdown > 0 ? `Gửi lại mã (${otpCountdown}s)` : 'Gửi lại mã OTP'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfoMessage(null);
                }}
              >
                <ArrowLeft size={14} />
                Quay lại Đăng nhập
              </Button>
            </div>
          </form>
        ) : (
          <form
            ref={formRef}
            className={mode === 'register' ? 'auth-form auth-form--register' : 'auth-form'}
            onSubmit={submit}
            noValidate
          >
            <div className="auth-form-head auth-mode-reveal">
              <h2>{mode === 'register' ? 'Gia nhập cư dân Biên Hòa' : 'Chào mừng trở lại'}</h2>
              <p className="muted auth-sub">
                {mode === 'register'
                  ? 'Tạo tài khoản nhận ngay căn hộ khởi đầu và 300 Xu tân thủ.'
                  : 'Đăng nhập để tiếp tục hành trình tại phố thị sông Đồng Nai.'}
              </p>
            </div>

            <div className="tabs auth-tabs" role="tablist" aria-label="Tài khoản">
              <span ref={tabIndicatorRef} className="auth-tab-indicator" aria-hidden="true" />
              <button
                type="button"
                role="tab"
                className="tab auth-tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setInfoMessage(null);
                }}
              >
                Tạo tài khoản
              </button>
              <button
                type="button"
                role="tab"
                className="tab auth-tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfoMessage(null);
                }}
              >
                Đăng nhập
              </button>
            </div>

            {mode === 'register' ? (
              <div className="field auth-mode-reveal">
                <label htmlFor="name">Tên hiển thị</label>
                <input
                  id="name"
                  className="input"
                  autoComplete="nickname"
                  placeholder="Ví dụ: BaoBienHoa (3–20 ký tự)"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  minLength={3}
                  maxLength={20}
                  required
                />
                <span className="field-hint">Mọi cư dân trong thị trấn sẽ thấy tên này.</span>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="email">Email</label>
              <div className="auth-email-row">
                <input
                  id="email"
                  className="input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="ban@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (lockoutCountdown > 0) setLockoutCountdown(0);
                  }}
                  required
                />
                {mode === 'register' && emailVerificationRequired ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleSendOtp}
                    disabled={sendingOtp || otpCountdown > 0 || !email}
                    loading={sendingOtp}
                    className="auth-otp-btn tabular"
                  >
                    {otpCountdown > 0 ? `${otpCountdown}s` : otpSent ? 'Gửi lại mã' : 'Nhận mã OTP'}
                  </Button>
                ) : null}
              </div>
            </div>

            {mode === 'register' && emailVerificationRequired ? (
              <div className="field auth-mode-reveal">
                <label htmlFor="otp">Mã xác thực OTP</label>
                <input
                  id="otp"
                  className="input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="Nhập 6 số từ email"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
                <span className="field-hint">
                  {otpSent
                    ? 'Mã 6 số đã gửi tới email của bạn (kiểm tra cả mục Spam).'
                    : 'Bấm "Nhận mã OTP" hoặc điền xong thông tin để nhận mã qua email.'}
                </span>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="password">Mật khẩu</label>
              <div className="input-password-wrap">
                <input
                  id="password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  maxLength={128}
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={mode === 'login' ? 'Nhập mật khẩu của bạn' : 'Tối thiểu 8 ký tự'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                />
                {passwordToggle}
              </div>
            </div>

            {mode === 'login' && emailVerificationRequired ? (
              <div className="auth-mode-reveal auth-reverify-wrap">
                <button
                  type="button"
                  className="auth-reverify-link"
                  onClick={() => {
                    setMode('reverify');
                    setError(null);
                    setInfoMessage(null);
                  }}
                >
                  Chưa xác thực email hoặc bị yêu cầu xác thực lại? Bấm vào đây
                </button>
              </div>
            ) : null}

            {infoMessage ? (
              <div className="callout callout-info" role="status">
                {infoMessage}
              </div>
            ) : null}
            {error ? (
              <div className="callout callout-danger" role="alert">
                {error}
              </div>
            ) : null}

            {lockoutCountdown > 0 ? (
              <div className="callout callout-warn" role="alert" aria-live="polite">
                <span>
                  Tạm giới hạn đăng nhập để chống dò mật khẩu. Vui lòng thử lại sau{' '}
                  <strong className="tabular">{formatCooldownVi(lockoutCountdown)}</strong>.
                </span>
              </div>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              block
              loading={busy}
              disabled={lockoutCountdown > 0}
            >
              {lockoutCountdown > 0
                ? `Thử lại sau ${formatCooldownVi(lockoutCountdown)}`
                : mode === 'register'
                  ? 'Tạo tài khoản và vào thị trấn'
                  : 'Đăng nhập'}
            </Button>

            <p className="muted auth-foot-note">
              Tiến trình nhân vật, nông trại, bộ sưu tập cá và căn hộ được đồng bộ trực tuyến an toàn.
            </p>

            {import.meta.env.DEV ? (
              <p className="muted auth-dev-note">
                <Terminal size={12} aria-hidden="true" />
                <span>
                  Lưu ý dev: Đăng ký với <code>admin@cozy.local</code> sẽ nhận quyền quản trị Admin.
                </span>
              </p>
            ) : null}
          </form>
        )}
      </section>
    </main>
  );
}

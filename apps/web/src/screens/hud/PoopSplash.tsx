import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { POOP_PALETTE } from '../../art/poop';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { makeSplats, rub, type Splat } from './splats';

/** Screen dots per drawn dot: chunky, like the rest of the town. */
const DOT = 4;
/** By now every drip has run as far as it goes, and the picture stands still. */
const SETTLED = 4500;
const LETS_GO_MS = 240;
/** The cloth, in screen dots; pressing covers more than dragging. */
const CLOTH = 44;

function paintSplat(g: CanvasRenderingContext2D, p: Splat, t: number) {
  const since = t - p.late;
  if (since < 0) return;
  // Lands too big, springs back, then runs down slowly.
  const pop = since < 90 ? 0.5 + (since / 90) * 0.72 : 1.22 - 0.22 * Math.min(1, (since - 90) / 130);
  const run = Math.max(0, since - 500) / 5200;
  const r = p.r * pop;
  const blob = (grow: number, dx: number, dy: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    const n = p.lobes.length;
    const rim = p.lobes.map((lobe, i) => {
      const [a, k] = [(i / n) * Math.PI * 2, lobe * 1.12 * r * grow];
      return [p.x + dx * r + Math.cos(a) * k, p.y + dy * r + Math.sin(a) * k * 0.86] as const;
    });
    // Curving from middle to middle keeps every bulge round.
    for (let i = 0; i <= n; i++) {
      const [at, next] = [rim[i % n]!, rim[(i + 1) % n]!];
      const [x, y] = [(at[0] + next[0]) / 2, (at[1] + next[1]) / 2];
      if (i === 0) g.moveTo(x, y);
      else g.quadraticCurveTo(at[0], at[1], x, y);
    }
    g.fill();
  };
  const drip = (grow: number, color: string) => {
    g.fillStyle = color;
    for (const d of p.drips) {
      const [x, w] = [p.x + d.at * r * 0.8, d.w * r + grow];
      const end = p.y + r * (0.55 + d.long * Math.min(1, run * 1.6));
      g.fillRect(x - w, p.y, w * 2, end - p.y);
      g.beginPath();
      g.arc(x, end, w * 1.35, 0, Math.PI * 2);
      g.fill();
    }
  };
  const bits = (grow: number, color: string) => {
    g.fillStyle = color;
    for (const b of p.bits) {
      g.beginPath();
      g.arc(
        p.x + Math.cos(b.a) * b.far * r,
        p.y + Math.sin(b.a) * b.far * r * 0.86,
        b.r * r + grow,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  };
  drip(1.5, POOP_PALETTE.outline);
  bits(1.3, POOP_PALETTE.outline);
  blob(1.09, 0, 0, POOP_PALETTE.outline);
  drip(0, POOP_PALETTE.body);
  bits(0, POOP_PALETTE.body);
  blob(1, 0, 0, POOP_PALETTE.dark);
  blob(0.9, -0.03, -0.05, POOP_PALETTE.body);
  blob(0.55, -0.16, -0.2, POOP_PALETTE.light);
  blob(0.2, -0.3, -0.36, POOP_PALETTE.shine);
  g.fillStyle = POOP_PALETTE.corn;
  for (const c of p.corn)
    g.fillRect(
      Math.round(p.x + c.x * r * 0.8),
      Math.round(p.y + c.y * r * 0.7),
      Math.max(2, r * 0.09),
      Math.max(2, r * 0.08),
    );
}

/**
 * What the bang leaves on the inside of the player's own screen. It stays until it is wiped off: press and rub
 * with the pointer, or C for one lump at a time. Clean parts of the screen keep working meanwhile.
 */
export function PoopSplash() {
  const boom = useUi((s) => s.poopBoom);
  const calm = useUi((s) => s.reducedMotion);
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<{ splats: Splat[]; cloth: CanvasRenderingContext2D; draw: () => void } | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [left, setLeft] = useState<Splat[]>([]);

  useEffect(() => {
    const el = canvas.current;
    if (!boom || !el) return;
    const w = Math.ceil(el.clientWidth / DOT);
    const h = Math.ceil(el.clientHeight / DOT);
    el.width = w;
    el.height = h;
    const g = el.getContext('2d')!;
    const rubbed = document.createElement('canvas');
    rubbed.width = w;
    rubbed.height = h;
    const splats = makeSplats(w, h, boom.seed, calm ? 3 : 11);
    // Coming back to a screen that is still dirty is not another bang.
    if (Date.now() - boom.at < 1000) {
      play('cave_nova');
      play('splash');
    }
    let raf = 0;
    const paint = () => {
      raf = 0;
      const now = Date.now();
      const age = now - boom.at;
      g.clearRect(0, 0, w, h);
      let dirty = false;
      let fading = false;
      for (const p of splats) {
        const fade = p.gone === undefined ? 1 : 1 - (now - p.gone) / LETS_GO_MS;
        if (fade <= 0) continue;
        dirty = true;
        if (p.gone !== undefined) fading = true;
        g.globalAlpha = fade;
        paintSplat(g, p, calm ? SETTLED : age);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-out';
      g.drawImage(rubbed, 0, 0);
      g.globalCompositeOperation = 'source-over';
      if (!calm && age < 170) {
        g.fillStyle = `rgba(255, 241, 184, ${0.85 * (1 - age / 170)})`;
        g.fillRect(0, 0, w, h);
      }
      if (!dirty) useUi.getState().setPoopBoom(null);
      else if (fading || (!calm && age < SETTLED)) draw();
    };
    const draw = () => {
      raf ||= requestAnimationFrame(paint);
    };
    const cloth = rubbed.getContext('2d')!;
    cloth.lineCap = 'round';
    work.current = { splats, cloth, draw };
    setLeft(splats);
    paint();
    return () => {
      cancelAnimationFrame(raf);
      work.current = null;
      last.current = null;
      setLeft([]);
    };
  }, [boom, calm]);

  const tidy = () => {
    const now = work.current;
    if (!now) return;
    const still = now.splats.filter((p) => p.gone === undefined);
    setLeft(still);
    play(still.length ? 'pop' : 'coin');
  };

  useEffect(() => {
    if (!left.length) return;
    const onKey = (e: KeyboardEvent) => {
      const at = document.activeElement;
      if (e.code !== 'KeyC' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (at instanceof HTMLElement && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)))
        return;
      const next = work.current?.splats.find((p) => p.gone === undefined);
      if (!next) return;
      // The key is spent on the mess; a game played underneath must not take it as well.
      e.stopImmediatePropagation();
      next.gone = Date.now();
      work.current!.draw();
      tidy();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [left]);

  const wipe = (e: PointerEvent, pressed: boolean) => {
    const el = canvas.current;
    const now = work.current;
    if (!el || !now) return;
    const to = {
      x: (e.clientX / el.clientWidth) * el.width,
      y: (e.clientY / el.clientHeight) * el.height,
    };
    const from = pressed ? to : last.current!;
    const cloth = (CLOTH * (pressed ? 1.35 : 1)) / DOT;
    last.current = to;
    now.cloth.lineWidth = cloth * 2;
    now.cloth.beginPath();
    now.cloth.moveTo(from.x, from.y);
    now.cloth.lineTo(to.x, to.y);
    now.cloth.stroke();
    const off = rub(now.splats, from, to, cloth, Date.now());
    now.draw();
    if (off) tidy();
  };

  if (!boom) return null;
  const { width: w = 1, height: h = 1 } = canvas.current ?? {};
  const box = (x: number, y: number, wide: number, high: number) => ({
    left: `${(x / w) * 100}%`,
    top: `${(y / h) * 100}%`,
    width: `${(wide / w) * 100}%`,
    height: `${(high / h) * 100}%`,
  });
  return createPortal(
    <div
      className="poop-splash"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        wipe(e, true);
      }}
      onPointerMove={(e) => {
        if (last.current) wipe(e, false);
      }}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {left.map((p) => {
        const long = Math.max(...p.drips.map((d) => d.long)) + 0.6;
        return (
          <div key={p.late} aria-hidden="true">
            <i style={box(p.x - p.r * 1.15, p.y - p.r, p.r * 2.3, p.r * 2)} />
            <i style={box(p.x - p.r * 0.65, p.y, p.r * 1.3, p.r * long)} />
          </div>
        );
      })}
      {left.length ? (
        <p role="status">
          <span>
            Nhấn giữ rồi rê để lau
            <em>
              , hoặc bấm <kbd className="kbd">C</kbd>
            </em>
          </span>
          <b>còn {left.length} vết</b>
        </p>
      ) : null}
    </div>,
    document.body,
  );
}

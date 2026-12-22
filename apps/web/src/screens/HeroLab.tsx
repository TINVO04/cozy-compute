import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import * as THREE from 'three';
import { HERO_YAW, heroCamera, loadHero3D, type Hero3D, type HeroClip, type HeroTint } from '../art/hero3d';
import './hero-lab.css';

const CLIPS: [HeroClip, string][] = [
  ['idle', 'Đứng yên'],
  ['walk', 'Đi bộ'],
  ['run', 'Chạy'],
  ['sit', 'Ngồi'],
  ['slash', 'Chém'],
  ['cast', 'Quăng cần'],
  ['cheer', 'Ăn mừng'],
];
const PARTS: [string, string][] = [
  ['headwear', 'Ruy băng'],
  ['wrist', 'Vòng tay'],
  ['earring', 'Khuyên tai'],
  ['leg', 'Đai đùi'],
];
const COLOURS: [HeroTint, string, string[]][] = [
  ['hair', 'Tóc', ['#ffffff', '#ffd9a0', '#c9b6ff', '#ffb3c4']],
  ['skin', 'Da', ['#ffffff', '#f3d2b8', '#d9a987', '#a5785c']],
  ['dress', 'Áo', ['#ffffff', '#ffc9d2', '#bfe3f2', '#e2524f']],
];
const BIG = { w: 420, h: 560 };
/** 56 world pixels at the game's usual zoom of 3. */
const SMALL = { w: 134, h: 193 };

/** Trial room for the new 3D character: look at it from any side, in motion, and at in-game size. */
export default function HeroLab() {
  const big = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const hero = useRef<Hero3D | null>(null);
  const yaw = useRef(-0.35);
  const [clip, setClip] = useState<HeroClip>('idle');
  const [hidden, setHidden] = useState<string[]>([]);
  const [bigHead, setBigHead] = useState(false);
  const streetHead = useRef(1);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let raf = 0;
    let dead = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setPixelRatio(2);
    const scene = new THREE.Scene();
    const draw = (canvas: HTMLCanvasElement | null, w: number, h: number, turns: readonly number[]) => {
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || !hero.current) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hero.current.headScale(canvas === small.current ? streetHead.current : 1);
      turns.forEach((turn, i) => {
        hero.current!.root.rotation.y = turn;
        renderer.setSize(w, h, false);
        renderer.render(scene, heroCamera(w / h));
        ctx.drawImage(renderer.domElement, i * w * 2, 0);
      });
    };
    loadHero3D()
      .then((h) => {
        if (dead) return;
        hero.current = h;
        scene.add(h.root);
        h.play('idle');
        setState('ready');
        let last = performance.now();
        const tick = (now: number) => {
          h.update(Math.min(0.05, (now - last) / 1000));
          last = now;
          draw(big.current, BIG.w, BIG.h, [yaw.current]);
          draw(small.current, SMALL.w, SMALL.h, [HERO_YAW[0], HERO_YAW[1], HERO_YAW[3], HERO_YAW[2]]);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => !dead && setState('error'));
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      hero.current = null;
    };
  }, []);

  return (
    <main className="hero-lab">
      <nav>
        <Link to="/">← Về game</Link>
        <Link to="/character-lab">Bộ nhân vật cũ</Link>
      </nav>
      <section className="hero-lab-stage">
        <canvas
          ref={big}
          width={BIG.w * 2}
          height={BIG.h * 2}
          tabIndex={0}
          role="img"
          aria-label="Nhân vật mới, kéo hoặc dùng phím mũi tên trái phải để xoay"
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.buttons) yaw.current += e.movementX * 0.012;
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') yaw.current -= 0.2;
            if (e.key === 'ArrowRight') yaw.current += 0.2;
          }}
        />
        <p role="status">
          {state === 'loading'
            ? 'Đang tải nhân vật…'
            : state === 'error'
              ? 'Không tải được nhân vật. Hãy tải lại trang.'
              : 'Kéo để xoay'}
        </p>
      </section>
      <section className="hero-lab-controls">
        <h1>Nhân vật mới</h1>
        <div role="group" aria-label="Động tác">
          {CLIPS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={clip === id}
              onClick={() => {
                setClip(id);
                hero.current?.play(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Món đồ">
          {PARTS.map(([slot, label]) => (
            <button
              key={slot}
              type="button"
              aria-pressed={!hidden.includes(slot)}
              onClick={() => {
                const off = !hidden.includes(slot);
                setHidden(off ? [...hidden, slot] : hidden.filter((s) => s !== slot));
                hero.current?.show(slot, !off);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {COLOURS.map(([what, label, list]) => (
          <div key={what} role="group" aria-label={`Màu ${label.toLowerCase()}`}>
            <span>{label}</span>
            {list.map((hex, i) => (
              <button
                key={hex}
                type="button"
                className="hero-lab-swatch"
                aria-label={`${label} màu ${i + 1}`}
                style={{ background: hex }}
                onClick={() => hero.current?.tint(what, hex)}
              />
            ))}
          </div>
        ))}
        <h2>Đúng cỡ trong phố</h2>
        <div role="group" aria-label="Tỷ lệ đầu trong phố">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              aria-pressed={bigHead === on}
              onClick={() => {
                setBigHead(on);
                streetHead.current = on ? 1.45 : 1;
              }}
            >
              {on ? 'Đầu lớn hơn, dễ thấy mặt' : 'Đúng tỷ lệ mẫu'}
            </button>
          ))}
        </div>
        <canvas
          ref={small}
          className="hero-lab-town"
          width={SMALL.w * 8}
          height={SMALL.h * 2}
          role="img"
          aria-label="Bốn hướng ở đúng cỡ trong game"
        />
      </section>
    </main>
  );
}

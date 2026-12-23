import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import * as THREE from 'three';
import {
  ANIME_HEADS,
  ANIME_WEAR,
  ANIME_YAW,
  animeCamera,
  animeLights,
  changeWear,
  loadAnime3D,
  type Anime3D,
  type AnimeClip,
  type AnimeHead,
  type AnimeTint,
} from '../art/anime3d';
import './hero-lab.css';

const CLIPS: [AnimeClip, string][] = [
  ['idle', 'Đứng yên'],
  ['walk', 'Đi bộ'],
  ['run', 'Chạy'],
  ['sit', 'Ngồi'],
  ['talk', 'Trò chuyện'],
  ['slash', 'Chém'],
  ['cast', 'Quăng cần'],
  ['chop', 'Chặt cây'],
  ['water', 'Tưới cây'],
  ['cheer', 'Nhảy múa'],
];
const COLOURS: [AnimeTint, string, string[]][] = [
  ['hair', 'Tóc', ['#4a342e', '#f0c873', '#c65a4a', '#b9a2ee', '#f3a3bb', '#7fb7d9']],
  ['skin', 'Da', ['#f3d8c2', '#dcb193', '#b98766', '#8a5f47']],
];
const BIG = { w: 420, h: 560 };
/** 56 world pixels at the game's usual zoom of 3. */
const SMALL = { w: 134, h: 193 };
const buildOf = (id: AnimeHead) => ANIME_HEADS.find((a) => a.id === id)!.build;

/** Trial room for the 3D characters: look at them from any side, in motion, dressed, and at in-game size. */
export default function HeroLab() {
  const big = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const hero = useRef<Anime3D | null>(null);
  const scene = useRef<THREE.Scene | null>(null);
  const yaw = useRef(0.35);
  const streetHead = useRef(1);
  const [who, setWho] = useState<AnimeHead>('victoria');
  const [wear, setWear] = useState<string[]>([]);
  const [clip, setClip] = useState<AnimeClip>('idle');
  const [colours, setColours] = useState<Record<AnimeTint, string | null>>({ hair: null, skin: null });
  const [bigHead, setBigHead] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const look = useRef({ clip, colours });
  look.current = { clip, colours };

  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(2);
    const stage = new THREE.Scene();
    stage.add(animeLights());
    scene.current = stage;
    const draw = (canvas: HTMLCanvasElement | null, w: number, h: number, turns: readonly number[]) => {
      const ctx = canvas?.getContext('2d');
      const shown = hero.current;
      if (!canvas || !ctx || !shown) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      turns.forEach((turn, i) => {
        shown.root.rotation.y = turn;
        renderer.setSize(w, h, false);
        renderer.render(stage, animeCamera(w / h));
        ctx.drawImage(renderer.domElement, i * w * 2, 0);
      });
    };
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const shown = hero.current;
      if (shown) {
        shown.root.rotation.y = yaw.current;
        shown.headScale(streetHead.current);
        shown.update(Math.min(0.05, (now - last) / 1000));
        draw(big.current, BIG.w, BIG.h, [yaw.current]);
        draw(small.current, SMALL.w, SMALL.h, [ANIME_YAW[0], ANIME_YAW[1], ANIME_YAW[3], ANIME_YAW[2]]);
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    let dead = false;
    let mine: Anime3D | null = null;
    setState('loading');
    loadAnime3D(who, wear)
      .then((h) => {
        if (dead) return h.dispose();
        mine = h;
        h.root.rotation.y = yaw.current;
        h.headScale(streetHead.current);
        h.play(look.current.clip);
        h.tint('hair', look.current.colours.hair);
        h.tint('skin', look.current.colours.skin);
        scene.current?.add(h.root);
        hero.current = h;
        setState('ready');
      })
      .catch(() => !dead && setState('error'));
    return () => {
      dead = true;
      if (hero.current === mine) hero.current = null;
      if (mine) {
        mine.root.removeFromParent();
        mine.dispose();
      }
    };
  }, [who, wear]);

  const paint = (what: AnimeTint, hex: string | null) => {
    setColours((c) => ({ ...c, [what]: hex }));
    hero.current?.tint(what, hex);
  };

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
        <h1>Chọn nhân vật</h1>
        <div role="group" aria-label="Nhân vật">
          {ANIME_HEADS.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={who === a.id}
              onClick={() => {
                if (a.build !== buildOf(who)) setWear([]);
                setWho(a.id);
              }}
            >
              {a.name}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Quần áo">
          <span>Mặc thử</span>
          <button type="button" aria-pressed={!wear.length} onClick={() => setWear([])}>
            Cơ thể nền
          </button>
          {ANIME_WEAR.filter((a) => a.build === buildOf(who)).map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={wear.includes(a.id)}
              onClick={() => setWear((worn) => changeWear(worn, a.id))}
            >
              {a.name}
            </button>
          ))}
        </div>
        {COLOURS.map(([what, label, list]) => (
          <div key={what} role="group" aria-label={`Màu ${label.toLowerCase()}`}>
            <span>{label}</span>
            <button type="button" aria-pressed={colours[what] === null} onClick={() => paint(what, null)}>
              Gốc
            </button>
            {list.map((hex, i) => (
              <button
                key={hex}
                type="button"
                className="hero-lab-swatch"
                aria-label={`${label} màu ${i + 1}`}
                aria-pressed={colours[what] === hex}
                style={{ background: hex }}
                onClick={() => paint(what, hex)}
              />
            ))}
          </div>
        ))}
        <h2>Động tác</h2>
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
        <h2>Đúng cỡ trong phố</h2>
        <div role="group" aria-label="Tỷ lệ đầu">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              aria-pressed={bigHead === on}
              onClick={() => {
                setBigHead(on);
                streetHead.current = on ? 1.35 : 1;
              }}
            >
              {on ? 'Đầu lớn hơn, dễ thấy mặt' : 'Tỷ lệ gốc'}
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

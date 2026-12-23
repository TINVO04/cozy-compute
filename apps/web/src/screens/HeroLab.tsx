import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import * as THREE from 'three';
import {
  ANIME_HAIR,
  ANIME_WEAR,
  ANIME_YAW,
  animeCamera,
  animeLights,
  FACE_SLIDERS,
  PLAIN_FACE,
  changeWear,
  loadAnime3D,
  type Anime3D,
  type AnimeClip,
  type AnimeBuild,
  type AnimeHair,
  type AnimeTint,
  type FaceShape,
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
  ['eyes', 'Mắt', ['#7a4a2b', '#c8862e', '#4d8f4a', '#3f7fc4', '#7d5bc0', '#c2404f']],
  ['skin', 'Da', ['#f3d8c2', '#dcb193', '#b98766', '#8a5f47']],
];
const BIG = { w: 420, h: 560 };
/** 56 world pixels at the game's usual zoom of 3. */
const SMALL = { w: 134, h: 193 };
const BUILDS: [AnimeBuild, string][] = [
  ['nu', 'Nữ'],
  ['nam', 'Nam'],
];
const FIRST_HAIR: Record<AnimeBuild, AnimeHair> = { nu: 'dai-thang', nam: 'roi-ngan' };
const TINTS: AnimeTint[] = ['hair', 'eyes', 'skin'];

/** Trial room for the 3D characters: look at them from any side, in motion, dressed, and at in-game size. */
export default function HeroLab() {
  const big = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement>(null);
  const hero = useRef<Anime3D | null>(null);
  const scene = useRef<THREE.Scene | null>(null);
  const yaw = useRef(0.35);
  const streetHead = useRef(1);
  const [build, setBuild] = useState<AnimeBuild>('nu');
  const [hair, setHair] = useState<AnimeHair>(FIRST_HAIR.nu);
  const [face, setFace] = useState<FaceShape>(PLAIN_FACE);
  const [near, setNear] = useState(false);
  const close = useRef(false);
  const [wear, setWear] = useState<string[]>([]);
  const [clip, setClip] = useState<AnimeClip>('idle');
  const [colours, setColours] = useState<Record<AnimeTint, string | null>>({
    hair: null,
    eyes: null,
    skin: null,
  });
  const [bigHead, setBigHead] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const look = useRef({ clip, colours, face });
  look.current = { clip, colours, face };

  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(2);
    const stage = new THREE.Scene();
    stage.add(animeLights());
    scene.current = stage;
    const draw = (
      canvas: HTMLCanvasElement | null,
      w: number,
      h: number,
      turns: readonly number[],
      camera: THREE.Camera,
    ) => {
      const ctx = canvas?.getContext('2d');
      const shown = hero.current;
      if (!canvas || !ctx || !shown) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      turns.forEach((turn, i) => {
        shown.root.rotation.y = turn;
        renderer.setSize(w, h, false);
        renderer.render(stage, camera);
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
        const aspect = BIG.w / BIG.h;
        const level = shown.eyeLevel - 0.02;
        draw(
          big.current,
          BIG.w,
          BIG.h,
          [yaw.current],
          close.current ? animeCamera(aspect, 0.5, level) : animeCamera(aspect),
        );
        draw(
          small.current,
          SMALL.w,
          SMALL.h,
          [ANIME_YAW[0], ANIME_YAW[1], ANIME_YAW[3], ANIME_YAW[2]],
          animeCamera(SMALL.w / SMALL.h),
        );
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
    loadAnime3D({ build, hair, wear })
      .then((h) => {
        if (dead) return h.dispose();
        mine = h;
        h.root.rotation.y = yaw.current;
        h.headScale(streetHead.current);
        h.play(look.current.clip);
        for (const what of TINTS) h.tint(what, look.current.colours[what]);
        h.shapeFace(look.current.face);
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
  }, [build, hair, wear]);

  const shape = (next: FaceShape) => {
    setFace(next);
    hero.current?.shapeFace(next);
  };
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
        <h1>Tạo nhân vật</h1>
        <div role="group" aria-label="Cơ thể">
          {BUILDS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={build === id}
              onClick={() => {
                if (build === id) return;
                setBuild(id);
                setHair(FIRST_HAIR[id]);
                setWear([]);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Kiểu tóc">
          <span>Kiểu tóc</span>
          {ANIME_HAIR.map((h) => (
            <button key={h.id} type="button" aria-pressed={hair === h.id} onClick={() => setHair(h.id)}>
              {h.name}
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
        <h2>Khuôn mặt</h2>
        <div role="group" aria-label="Chỉnh khuôn mặt">
          <button
            type="button"
            aria-pressed={near}
            onClick={() => {
              setNear(!near);
              close.current = !near;
            }}
          >
            Nhìn gần
          </button>
          <button
            type="button"
            onClick={() =>
              shape(
                Object.fromEntries(
                  FACE_SLIDERS.map((f) => [f.id, Math.round(Math.random() * 14 - 7) / 10]),
                ) as FaceShape,
              )
            }
          >
            Ngẫu nhiên
          </button>
          <button type="button" onClick={() => shape(PLAIN_FACE)}>
            Về mặc định
          </button>
        </div>
        <div className="hero-lab-face">
          {FACE_SLIDERS.map((f) => (
            <label key={f.id}>
              {f.name}
              <input
                type="range"
                min={-1}
                max={1}
                step={0.1}
                value={face[f.id]}
                onChange={(e) => shape({ ...face, [f.id]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <h2>Quần áo</h2>
        <div role="group" aria-label="Quần áo">
          <span>Mặc thử</span>
          <button type="button" aria-pressed={!wear.length} onClick={() => setWear([])}>
            Cơ thể nền
          </button>
          {ANIME_WEAR.filter((a) => a.build === build).map((a) => (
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

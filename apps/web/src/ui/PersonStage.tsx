import { PERSON_COLORS, type PersonLook, type PersonTint } from '@cozy/game-data';
import { useEffect, useRef, useState } from 'react';
import type { Anime3D, AnimeClip } from '../art/anime3d';
import { DRAWN_BY_GAME, propKey, type PersonProp } from '../art/person-prop-key';
import './person.css';

const TINTS: PersonTint[] = ['hair', 'eyes', 'skin'];

/** The player's character, live in 3D: drag or use the arrow keys to look around. */
export function PersonStage({
  look,
  clip = 'idle',
  near = false,
  things = [],
  width = 420,
  height = 560,
}: {
  look: PersonLook;
  clip?: AnimeClip;
  /** Frames the face instead of the whole body. */
  near?: boolean;
  /** What is worn on the head and carried along. */
  things?: readonly PersonProp[];
  width?: number;
  height?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const person = useRef<Anime3D | null>(null);
  const yaw = useRef(0.35);
  const latest = useRef({ look, clip, near, things });
  latest.current = { look, clip, near, things };
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const scene = useRef<{ add(p: Anime3D): void } | null>(null);
  const paint = (p: Anime3D, l: PersonLook) => {
    for (const what of TINTS) {
      const i = l.colors[what];
      p.tint(what, i === null ? null : (PERSON_COLORS[what][i] ?? null));
    }
  };

  const drop = useRef<() => void>(() => undefined);
  /** What is worn that sways by itself. */
  const loose = useRef<((clip: string, u: number) => void)[]>([]);
  /** Hands the person their things, once both are there. */
  const handOver = () => {
    const { things } = latest.current;
    const magical = ({ kind, id }: PersonProp) => kind === 'worn' && DRAWN_BY_GAME.test(id);
    void Promise.all([
      import('../art/person-props'),
      things.some(magical) ? import('../art/stage-magic') : null,
    ]).then(([props, magic]) => {
      const { buildProp, disposeProp, placeOf } = props;
      const p = person.current;
      // Something else has been put on since, and is on its way.
      if (!p || propKey(latest.current.things) !== propKey(things)) return;
      drop.current();
      const made = things.map((prop) =>
        magic && magical(prop)
          ? { thing: magic.buildMagic(prop.id), where: 'behind' as const }
          : { thing: buildProp(prop), where: placeOf(prop) },
      );
      loose.current = made.flatMap(({ thing }) => (thing.userData.work as undefined | (() => void)) ?? []);
      drop.current = () => made.forEach(({ thing }) => disposeProp(thing));
      p.carry(made);
    });
  };
  const carried = propKey(things);
  useEffect(handOver, [carried]);

  // One renderer for as long as the stage is on screen.
  useEffect(() => {
    let gone = false;
    let raf = 0;
    let stop = () => undefined as void;
    void Promise.all([import('three'), import('../art/anime3d')])
      .then(([THREE, anime]) => {
        if (gone || !canvas.current) return;
        const renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true });
        // Drawn larger than shown, so thin lines stay whole.
        renderer.setPixelRatio(Math.max(2, Math.min(3, window.devicePixelRatio || 1)));
        renderer.setSize(width, height, false);
        const stage = new THREE.Scene();
        stage.add(anime.animeLights());
        scene.current = { add: (p) => void stage.add(p.root) };
        if (person.current) stage.add(person.current.root);
        let last = performance.now();
        // The view glides to the face, or closer to somebody sitting on the ground.
        let view: [number, number] | null = null;
        const tick = (now: number) => {
          const p = person.current;
          if (p) {
            p.root.rotation.y = yaw.current;
            p.outline(0.8 / height);
            const round = p.length(latest.current.clip) * 1000;
            for (const work of loose.current) work(latest.current.clip, (now % round) / round);
            p.update(Math.min(0.05, (now - last) / 1000));
            const to: [number, number] = latest.current.near
              ? [0.74, p.eyeLevel + 0.02]
              : latest.current.clip === 'ground'
                ? [1.5, 0.6]
                : [1.95, 0.84];
            const k = Math.min(1, (now - last) / 140);
            view = view ? [view[0] + (to[0] - view[0]) * k, view[1] + (to[1] - view[1]) * k] : to;
            renderer.render(stage, anime.animeCamera(width / height, ...view));
          }
          last = now;
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        stop = () => {
          renderer.dispose();
          renderer.forceContextLoss();
        };
      })
      .catch(() => !gone && setState('error'));
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      scene.current = null;
      stop();
    };
  }, [width, height, attempt]);

  // Body, hair and clothes are files; colours and the face are changes to what is already loaded.
  const parts = `${look.build}|${look.hair}|${look.wear.join('+')}`;
  useEffect(() => {
    let gone = false;
    let mine: Anime3D | null = null;
    setState('loading');
    void import('../art/anime3d')
      .then((anime) => anime.loadAnime3D(latest.current.look))
      .then((p) => {
        if (gone) return p.dispose();
        mine = p;
        p.root.rotation.y = yaw.current;
        p.play(latest.current.clip);
        paint(p, latest.current.look);
        p.shapeFace(latest.current.look.face);
        const old = person.current;
        person.current = p;
        scene.current?.add(p);
        handOver();
        old?.root.removeFromParent();
        old?.dispose();
        setState('ready');
      })
      .catch(() => !gone && setState('error'));
    return () => {
      // The person on stage stays until the next one is ready, so changing clothes never blanks it.
      gone = true;
      if (mine && person.current !== mine) mine.dispose();
    };
  }, [parts, attempt]);
  useEffect(
    () => () => {
      person.current?.dispose();
      person.current = null;
      drop.current();
    },
    [],
  );

  const colors = JSON.stringify(look.colors);
  useEffect(() => {
    if (person.current) paint(person.current, latest.current.look);
  }, [colors]);
  const face = JSON.stringify(look.face);
  useEffect(() => person.current?.shapeFace(latest.current.look.face), [face]);
  useEffect(() => person.current?.play(clip), [clip]);

  return (
    <div className="person-stage">
      <canvas
        // A canvas that lost its drawing board never gets a new one, so another try takes another canvas.
        key={attempt}
        ref={canvas}
        width={width}
        height={height}
        style={{ aspectRatio: `${width} / ${height}`, maxWidth: width }}
        tabIndex={0}
        role="img"
        aria-label="Nhân vật của bạn, kéo hoặc dùng phím mũi tên trái phải để xoay"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.buttons) yaw.current += e.movementX * 0.012;
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          e.stopPropagation();
          yaw.current += e.key === 'ArrowLeft' ? -0.2 : 0.2;
        }}
      />
      <p role="status">
        {state === 'loading' ? (
          'Đang tải nhân vật…'
        ) : state === 'error' ? (
          <>
            Không tải được nhân vật.{' '}
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Thử lại
            </button>
          </>
        ) : (
          'Kéo để xoay'
        )}
      </p>
    </div>
  );
}

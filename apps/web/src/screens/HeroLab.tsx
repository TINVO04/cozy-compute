import { starterPerson } from '@cozy/game-data';
import { useState } from 'react';
import { Link } from 'react-router';
import { ANIME_CLIPS, type AnimeClip } from '../art/anime3d';
import { PersonEditor } from '../ui/PersonEditor';
import { PersonStage } from '../ui/PersonStage';

const NAMES: Record<AnimeClip, string> = {
  idle: 'Đứng yên',
  walk: 'Đi bộ',
  run: 'Chạy',
  sit: 'Ngồi ghế',
  ground: 'Ngồi bệt',
  squat: 'Ngồi xổm',
  ride: 'Lái xe',
  lift: 'Giơ cá',
  lift_walk: 'Giơ cá, đi',
  lift_run: 'Giơ cá, chạy',
  talk: 'Trò chuyện',
  cheer: 'Nhảy múa',
  guard: 'Thủ thế',
  slash1: 'Chém 1',
  slash2: 'Chém 2',
  slash3: 'Chém 3',
  slash4: 'Chém mạnh',
  jab: 'Đấm thẳng',
  cross: 'Đấm chéo',
  hook: 'Đấm móc',
  smash: 'Đấm mạnh',
  fish_ready: 'Cầm cần',
  fish_cast: 'Quăng cần',
  fish_hold: 'Chờ cá',
  fish_nibble: 'Cá rỉa',
  fish_fight: 'Giằng cá',
  fish_reel: 'Quay cần',
  water: 'Tưới cây',
  chop: 'Chặt cây',
};

/** Trial room: the wardrobe's own editor with every move, without an account. Nothing is saved here. */
export default function HeroLab() {
  const [look, setLook] = useState(() => starterPerson('nu'));
  const [near, setNear] = useState(false);
  const [clip, setClip] = useState<AnimeClip>('idle');
  return (
    <main style={{ minHeight: '100dvh', padding: 24, background: 'var(--bg)', color: 'var(--ink)' }}>
      <Link to="/" style={{ color: 'var(--primary)', fontWeight: 600 }}>
        ← Về game
      </Link>
      <h1 style={{ margin: '10px 0 16px' }}>Thử nhân vật</h1>
      <div className="person-room" style={{ maxWidth: 1080, margin: '0 auto' }}>
        <PersonStage look={look} clip={clip} near={near} />
        <div className="person-editor">
          <PersonEditor look={look} onChange={setLook} near={near} onNear={setNear} />
          <div role="group" aria-label="Động tác">
            <span>Động tác</span>
            {ANIME_CLIPS.map((id) => (
              <button key={id} type="button" aria-pressed={clip === id} onClick={() => setClip(id)}>
                {NAMES[id]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

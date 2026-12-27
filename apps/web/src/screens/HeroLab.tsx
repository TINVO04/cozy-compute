import { starterPerson, accessoryLook, ITEM_SEEDS, PERSON_WEAR, isWearPlace } from '@cozy/game-data';
import { useRef, useState } from 'react';
import { carriedProps } from '../art/person-prop-key';
import { closetOf } from '../lib/closet';
import { Closet } from './panels/Closet';
import type { Capture } from '../art/portrait';
import type { ShopItem } from '../lib/api';
import { PortraitPanel } from '../ui/PortraitPanel';
import { Link } from 'react-router';
import { ANIME_CLIPS, type AnimeClip } from '../art/anime3d';
import { PersonFaceTab, PersonHairTab, PersonTabs } from '../ui/PersonEditor';
import { PersonStage } from '../ui/PersonStage';

/** Sword play goes by its clip names, one school after the other. */
const NAMES: Partial<Record<AnimeClip, string>> = {
  idle: 'Đứng yên',
  walk: 'Đi bộ',
  run: 'Chạy',
  sit: 'Ngồi ghế',
  ground: 'Ngồi bệt',
  squat: 'Ngồi xổm',
  ride: 'Lái xe',
  row: 'Chèo thuyền',
  steer: 'Cầm lái',
  lift: 'Giơ cá',
  lift_walk: 'Giơ cá, đi',
  lift_run: 'Giơ cá, chạy',
  talk: 'Trò chuyện',
  cheer: 'Nhảy múa',
  fists: 'Thủ thế tay không',
  fists_walk: 'Tay không, đi',
  fists_run: 'Tay không, chạy',
  jab: 'Đấm thẳng',
  cross: 'Đấm chéo',
  hook: 'Đấm móc',
  smash: 'Đấm mạnh',
  fish_ready: 'Cầm cần',
  fish_cast: 'Quăng cần',
  fish_hold: 'Chờ cá',
  fish_nibble: 'Cá rỉa',
  fish_bite: 'Cá cắn',
  fish_strike: 'Giật cần',
  fish_fight: 'Giằng cá',
  fish_reel: 'Quay cần',
  fish_land: 'Nhấc cá',
  fish_miss: 'Câu hụt',
  water: 'Tưới cây',
  chop: 'Chặt cây',
};

// The lab can try every model without inventory or network mutations.
const samples = closetOf(
  ITEM_SEEDS.filter((i) => isWearPlace(i.slot)).map((i) => ({
    ...i,
    slot: i.slot ?? null,
    rarity: i.rarity as ShopItem['rarity'],
    price: i.coinPrice,
    enabled: true,
    equipped: false,
    wished: false,
    owned: 1,
    rarityLabel: '',
    size: { w: 1, h: 1 },
    decor: 0,
  })),
  PERSON_WEAR,
);
/** Trial room: the wardrobe's own editor with every move, without an account. Nothing is saved here. */
export default function HeroLab() {
  const [look, setLook] = useState(() => starterPerson('nu'));
  const [items, setItems] = useState<string[]>([]);
  const capture = useRef<Capture | null>(null);
  const [paused, setPaused] = useState(false);
  const things = carriedProps(accessoryLook(samples.filter((i) => items.includes(i.id))));
  const [tab, setTab] = useState('hair');
  const [clip, setClip] = useState<AnimeClip>('idle');
  return (
    <main style={{ minHeight: '100dvh', padding: 24, background: 'var(--bg)', color: 'var(--ink)' }}>
      <Link to="/" style={{ color: 'var(--primary)', fontWeight: 600 }}>
        ← Về game
      </Link>
      <h1 style={{ margin: '10px 0 16px' }}>Thử nhân vật</h1>
      <div className="person-room" style={{ maxWidth: 1080, margin: '0 auto' }}>
        <div className="person-side">
          <div className="person-card">
            <PersonStage
              capture={capture}
              paused={tab === 'photo' && paused}
              look={look}
              things={tab === 'face' ? [] : things}
              clip={clip}
              near={tab === 'face'}
            />
          </div>
        </div>
        <div className="person-main">
          <PersonTabs
            tabs={[
              { id: 'hair', label: 'Dáng & tóc', icon: null },
              { id: 'face', label: 'Khuôn mặt', icon: null },
              { id: 'wear', label: 'Quần áo', icon: null },
              { id: 'moves', label: 'Động tác', icon: null },
              { id: 'photo', label: 'Xuất ảnh', icon: null },
            ]}
            tab={tab}
            onTab={setTab}
          />
          <div role="tabpanel" id="person-tab-panel" aria-labelledby={`person-tab-${tab}`}>
            {tab === 'hair' ? (
              <PersonHairTab look={look} onChange={setLook} />
            ) : tab === 'face' ? (
              <PersonFaceTab look={look} onChange={setLook} />
            ) : tab === 'wear' ? (
              <Closet
                items={samples}
                draft={{ look, items, sword: null, rod: null }}
                onDraft={(d) => {
                  setLook(d.look);
                  setItems(d.items);
                }}
                trial
              />
            ) : tab === 'photo' ? (
              <PortraitPanel capture={capture} paused={paused} onPause={setPaused} />
            ) : (
              <div className="person-row">
                {ANIME_CLIPS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="person-chip"
                    aria-pressed={clip === id}
                    onClick={() => setClip(id)}
                  >
                    {NAMES[id] ?? id}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

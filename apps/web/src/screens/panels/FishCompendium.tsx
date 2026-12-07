import { FISH, RARITY_ORDER, RARITY_REGISTRY, type FishHabitat, type FishSpecies } from '@cozy/game-data';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, HelpCircle, Lock, Search, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fishIcon, fishRenderDimensions, FISH_EFFECT_CLASS } from '../../art/fish';
import { api, formatDateSafe, type FishJournalEntry } from '../../lib/api';
import { play } from '../../lib/sound';
import { Button, CoinIcon, EmptyState, Modal, Panel, Progress } from '../../ui/primitives';

type FishRarity = FishSpecies['rarity'];

const HABITAT_LABELS: Record<FishHabitat, string> = {
  ocean: 'Biển Cả',
  freshwater: 'Nước Ngọt',
  mythic: 'Huyền Bí',
};

const DEFAULT_RARITY = { label: 'Phổ biến', color: '#57534e', bg: '#f1f5f9', border: '#cbd5e1' };

const LIGHT_RARITY_PALETTE: Record<string, { color: string; bg: string; border: string }> = {
  common: { color: '#57534e', bg: '#f1f5f9', border: '#cbd5e1' },
  rare: { color: '#0369a1', bg: '#e0f2fe', border: '#7dd3fc' },
  epic: { color: '#7e22ce', bg: '#f3e8ff', border: '#d8b4fe' },
  legendary: { color: '#b45309', bg: '#fef3c7', border: '#fcd34d' },
  defiant: { color: '#be123c', bg: '#ffe4e6', border: '#fda4af' },
  sovereign: { color: '#0e7490', bg: '#cffafe', border: '#67e8f9' },
  divine: { color: '#854d0e', bg: '#fef9c3', border: '#facc15' },
  eternal: { color: '#86198f', bg: '#fae8ff', border: '#e879f9' },
};

const RARITY_LABELS: Record<FishRarity, { label: string; color: string; bg: string; border: string }> =
  Object.fromEntries(
    RARITY_ORDER.map((r) => {
      const p = LIGHT_RARITY_PALETTE[r] ?? DEFAULT_RARITY;
      return [r, { label: RARITY_REGISTRY[r].label, color: p.color, bg: p.bg, border: p.border }];
    }),
  ) as Record<FishRarity, { label: string; color: string; bg: string; border: string }>;

export function FishCompendium({ onClose }: { onClose: () => void }) {
  const [habitat, setHabitat] = useState<FishHabitat | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<FishRarity | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'caught' | 'uncaught'>('all');
  const [search, setSearch] = useState('');
  const [inspectFish, setInspectFish] = useState<{ fish: FishSpecies; entry?: FishJournalEntry } | null>(
    null,
  );

  const journalQuery = useQuery({
    queryKey: ['fish-journal'],
    queryFn: () => api<FishJournalEntry[]>('/activities/fishing/journal'),
    staleTime: 5000,
  });

  const journalMap = useMemo(() => {
    const map = new Map<string, FishJournalEntry>();
    for (const entry of journalQuery.data ?? []) {
      map.set(entry.speciesId, entry);
    }
    return map;
  }, [journalQuery.data]);

  const speciesQuery = useQuery({
    queryKey: ['fish-species'],
    queryFn: () => api<FishSpecies[]>('/activities/fishing/species').catch(() => FISH),
    staleTime: 60000,
  });

  const allSpecies = useMemo(
    () => (Array.isArray(speciesQuery.data) ? speciesQuery.data : FISH),
    [speciesQuery.data],
  );

  const habitatCounts = useMemo(() => {
    let ocean = 0;
    let freshwater = 0;
    let mythic = 0;
    for (const f of allSpecies) {
      if (f.habitat === 'ocean') ocean++;
      else if (f.habitat === 'freshwater') freshwater++;
      else if (f.habitat === 'mythic') mythic++;
    }
    return { ocean, freshwater, mythic };
  }, [allSpecies]);

  const totalSpecies = allSpecies.length;
  const caughtSpeciesCount = journalMap.size;
  const progressPercent = totalSpecies > 0 ? Math.round((caughtSpeciesCount / totalSpecies) * 100) : 0;

  const filteredFish = useMemo(() => {
    return allSpecies.filter((f) => {
      if (habitat !== 'all' && f.habitat !== habitat) return false;
      if (rarityFilter !== 'all' && f.rarity !== rarityFilter) return false;
      const isCaught = journalMap.has(f.id);
      if (statusFilter === 'caught' && !isCaught) return false;
      if (statusFilter === 'uncaught' && isCaught) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        // If uncaught, search matches only if they search habitat or ???
        if (isCaught) {
          return f.name.toLowerCase().includes(q) || f.description.toLowerCase().includes(q);
        } else {
          return HABITAT_LABELS[f.habitat].toLowerCase().includes(q);
        }
      }
      return true;
    });
  }, [allSpecies, habitat, rarityFilter, statusFilter, search, journalMap]);

  return (
    <Panel
      icon={<BookOpen size={20} />}
      eyebrow="Bách Khoa Toàn Thư"
      title="Từ Điển Cá & Sinh Vật Thủy Cung"
      onClose={onClose}
    >
      <div className="stack" style={{ gap: 16 }}>
        {/* Progress header banner */}
        <div
          style={{
            background: 'linear-gradient(135deg, #f0f9ff 0%, #f5f3ff 100%)',
            border: '1px solid #bae6fd',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="row between wrap" style={{ alignItems: 'center', gap: 8 }}>
            <span className="row" style={{ gap: 8, fontWeight: 700, fontSize: 15, color: 'var(--ink-info)' }}>
              <Trophy size={18} style={{ color: '#b45309' }} />
              Tiến Độ Khai Phá Thủy Cung
            </span>
            <span className="pill pill-primary tabular" style={{ fontWeight: 700 }}>
              {caughtSpeciesCount} / {totalSpecies} loài ({progressPercent}%)
            </span>
          </div>
          <Progress value={caughtSpeciesCount} max={Math.max(1, totalSpecies)} />
          <div className="muted" style={{ fontSize: 12.5 }}>
            Khám phá <strong className="tabular">{totalSpecies}</strong> loài và biến thể nước mặn, nước ngọt
            cùng huyền tích cổ xưa tại Cầu Hóa An & Bến Thuyền!
          </div>
        </div>

        {/* Filter controls */}
        <div className="stack" style={{ gap: 10 }}>
          <div
            className="tabs"
            role="tablist"
            aria-label="Môi trường sinh thái"
            style={{ alignSelf: 'flex-start' }}
          >
            <button
              type="button"
              role="tab"
              className="tab tabular"
              aria-selected={habitat === 'all'}
              onClick={() => {
                setHabitat('all');
                play('click');
              }}
            >
              Tất cả ({totalSpecies})
            </button>
            <button
              type="button"
              role="tab"
              className="tab tabular"
              aria-selected={habitat === 'ocean'}
              onClick={() => {
                setHabitat('ocean');
                play('click');
              }}
            >
              Biển Cả ({habitatCounts.ocean})
            </button>
            <button
              type="button"
              role="tab"
              className="tab tabular"
              aria-selected={habitat === 'freshwater'}
              onClick={() => {
                setHabitat('freshwater');
                play('click');
              }}
            >
              Nước Ngọt ({habitatCounts.freshwater})
            </button>
            <button
              type="button"
              role="tab"
              className="tab tabular"
              aria-selected={habitat === 'mythic'}
              onClick={() => {
                setHabitat('mythic');
                play('click');
              }}
            >
              Huyền Bí ({habitatCounts.mythic})
            </button>
          </div>

          <div className="fcomp-filters">
            <select
              className="select"
              aria-label="Lọc bậc cá"
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value as FishRarity | 'all')}
            >
              <option value="all">Mọi bậc cá</option>
              {Object.entries(RARITY_LABELS).map(([id, meta]) => (
                <option key={id} value={id}>
                  {meta.label}
                </option>
              ))}
            </select>
            <div style={{ position: 'relative' }}>
              <input
                className="input"
                type="text"
                aria-label="Tìm loài cá"
                placeholder="Tìm loài cá…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 32, width: '100%' }}
              />
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--muted)',
                  pointerEvents: 'none',
                }}
              />
            </div>
            <select
              className="select"
              aria-label="Lọc trạng thái thu phục"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'caught' | 'uncaught')}
            >
              <option value="all">Mọi trạng thái</option>
              <option value="caught">Đã bắt</option>
              <option value="uncaught">Chưa bắt</option>
            </select>
          </div>
        </div>

        {/* Fish Card Grid */}
        {filteredFish.length === 0 ? (
          <EmptyState
            icon={<HelpCircle size={28} />}
            title="Không tìm thấy sinh vật phù hợp"
            body="Hãy thử thay đổi từ khóa hoặc bộ lọc môi trường sinh thái."
          />
        ) : (
          <div className="fcomp-grid">
            {filteredFish.map((fish) => {
              const entry = journalMap.get(fish.id);
              const isCaught = Boolean(entry);
              const rarityMeta = RARITY_LABELS[fish.rarity as FishRarity] ?? DEFAULT_RARITY;

              return (
                <button
                  key={fish.id}
                  type="button"
                  className={`fcomp-card ${isCaught ? (FISH_EFFECT_CLASS[fish.id] ?? '') : 'fcomp-card--locked'}`}
                  onClick={() => {
                    play('click');
                    setInspectFish({ fish, entry });
                  }}
                  style={isCaught ? { borderColor: rarityMeta.border } : undefined}
                >
                  <div className="row between" style={{ width: '100%', gap: 4 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: 6,
                        background: 'var(--surface-3)',
                        color: 'var(--ink-2)',
                      }}
                    >
                      {HABITAT_LABELS[fish.habitat]}
                    </span>

                    {isCaught ? (
                      <span
                        className="tabular"
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background: rarityMeta.bg,
                          color: rarityMeta.color,
                          border: `1px solid ${rarityMeta.border}`,
                        }}
                      >
                        ×{entry?.count}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--muted)', display: 'inline-flex', alignItems: 'center' }}>
                        <Lock size={12} />
                      </span>
                    )}
                  </div>

                  {/* Pixel Art Sprite — static WebP + CSS silhouette avoids 113 synchronous canvas toDataURL encodes */}
                  <div className="fcomp-art">
                    <img
                      src={fishIcon(fish.id, 3, false)}
                      alt={isCaught ? fish.name : 'Chưa khám phá'}
                      className={isCaught ? 'fish-3d-float' : 'fcomp-silhouette'}
                      loading="lazy"
                      decoding="async"
                    />
                  </div>

                  {/* Name and stats */}
                  <div className="stack" style={{ gap: 3, textAlign: 'center', width: '100%' }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13,
                        color: isCaught ? 'var(--ink)' : 'var(--ink-2)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={isCaught ? fish.name : '???'}
                    >
                      {isCaught ? fish.name : '???'}
                    </div>

                    <span style={{ color: rarityMeta.color, fontSize: 11, fontWeight: 700 }}>
                      {rarityMeta.label}
                    </span>

                    {isCaught && entry ? (
                      <div
                        className="tabular"
                        style={{
                          fontSize: 11,
                          color: 'var(--ink-info)',
                          fontWeight: 700,
                          background: '#e0f2fe',
                          borderRadius: 6,
                          padding: '2px 6px',
                        }}
                      >
                        Kỷ lục: {entry.maxSizeCm} cm
                      </div>
                    ) : (
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontStyle: 'italic' }}>
                        Chưa thu phục
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail inspection modal */}
      {inspectFish ? (
        <FishDetailModal
          fish={inspectFish.fish}
          entry={inspectFish.entry}
          onClose={() => setInspectFish(null)}
        />
      ) : null}
    </Panel>
  );
}

function FishDetailModal({
  fish,
  entry,
  onClose,
}: {
  fish: FishSpecies;
  entry?: FishJournalEntry;
  onClose: () => void;
}) {
  const isCaught = Boolean(entry);
  const rarity = RARITY_LABELS[fish.rarity as FishRarity] ?? DEFAULT_RARITY;
  const { displayScale } = fishRenderDimensions(fish.id, entry?.maxSizeCm);

  return (
    <Modal
      title={isCaught ? fish.name : 'Sinh Vật Chưa Khám Phá (???)'}
      onClose={onClose}
      width={480}
      footer={
        <Button variant="primary" block onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <div className="stack" style={{ gap: 18, alignItems: 'center' }}>
        {/* Big 3D Render Studio Showcase Display */}
        <div
          className={`fish-3d-pedestal ${isCaught ? (FISH_EFFECT_CLASS[fish.id] ?? '') : ''}`}
          style={{
            width: '100%',
            height: 190,
            border: `1.5px solid ${isCaught ? rarity.color : 'rgba(148, 163, 184, 0.2)'}55`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          {isCaught ? (
            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 12,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: 0.5,
                color: rarity.color,
                background: 'rgba(15, 23, 42, 0.88)',
                border: `1px solid ${rarity.color}44`,
                padding: '2px 8px',
                borderRadius: 6,
                zIndex: 2,
              }}
            >
              ✨ PHÒNG TRƯNG BÀY PIXEL ART
            </div>
          ) : null}

          <img
            src={fishIcon(fish.id, displayScale, false)}
            alt={isCaught ? fish.name : '???'}
            className={isCaught ? 'fish-3d-float' : 'fcomp-silhouette'}
            decoding="async"
            style={{
              maxWidth: '85%',
              maxHeight: '85%',
              objectFit: 'contain',
              imageRendering: 'auto',
              cursor: isCaught ? 'grab' : 'default',
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: 8,
              right: 12,
              fontSize: 11,
              color: '#94a3b8',
              background: 'rgba(0,0,0,0.6)',
              padding: '2px 8px',
              borderRadius: 6,
            }}
          >
            Môi trường: {HABITAT_LABELS[fish.habitat]}
          </div>
        </div>

        {/* Metadata Badges */}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <span
            className="pill"
            style={{
              background: rarity.bg,
              color: rarity.color,
              borderColor: rarity.border,
              fontWeight: 700,
            }}
          >
            {rarity.label}
          </span>
          <span className="pill pill-primary">Khu vực: {HABITAT_LABELS[fish.habitat]}</span>
          {isCaught ? (
            <span className="pill pill-success tabular">Đã bắt: {entry?.count} lần</span>
          ) : (
            <span className="pill pill-danger">Chưa bắt được</span>
          )}
        </div>

        {/* Lore Description */}
        <div
          style={{
            fontSize: 14,
            lineHeight: 1.6,
            textAlign: 'center',
            color: isCaught ? 'var(--ink)' : 'var(--muted)',
            fontStyle: isCaught ? 'normal' : 'italic',
            padding: '0 12px',
          }}
        >
          {isCaught
            ? fish.description
            : 'Loài cá bí ẩn mang hình dáng kỳ lạ này vẫn đang bơi lội dưới đáy sâu. Hãy thả cần câu thật chuẩn xác tại Cầu Hóa An & Bến Thuyền để khai phá nó!'}
        </div>

        {/* Personal Best Catch Record */}
        {isCaught && entry ? (
          <div
            className="tabular"
            style={{
              width: '100%',
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              borderRadius: 12,
              padding: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
            }}
          >
            <div className="stack" style={{ gap: 2 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                Chiều dài kỷ lục
              </span>
              <strong style={{ fontSize: 16, color: 'var(--ink-info)' }}>{entry.maxSizeCm} cm</strong>
              <span className="muted" style={{ fontSize: 10.5 }}>
                (Khoảng size: {fish.minSizeCm} - {fish.maxSizeCm} cm)
              </span>
            </div>
            <div className="stack" style={{ gap: 2 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                Cân nặng kỷ lục
              </span>
              <strong style={{ fontSize: 16, color: 'var(--ink-warn)' }}>{entry.maxWeightKg} kg</strong>
              <span className="muted" style={{ fontSize: 10.5 }}>
                Thước đo tỷ lệ thực tế
              </span>
            </div>
            <div className="stack" style={{ gap: 2 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                Lần đầu bắt được
              </span>
              <span style={{ fontSize: 12 }}>{formatDateSafe(entry.firstCaughtAt)}</span>
            </div>
            <div className="stack" style={{ gap: 2 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                Giá trị giao dịch
              </span>
              <span
                className="row"
                style={{ gap: 4, fontSize: 13, fontWeight: 700, color: 'var(--ink-warn)' }}
              >
                <CoinIcon size={14} /> +{fish.coin} Xu
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

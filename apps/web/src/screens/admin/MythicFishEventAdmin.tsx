import {
  RARITY_REGISTRY,
  SHADOW_TIER_CONFIG,
  type FishShadowTier,
  type Rarity,
  type ShadowTierInfo,
  type ShadowTierOverride,
} from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Crown,
  Flame,
  MapPin,
  Radio,
  ShieldAlert,
  Sparkles,
  StopCircle,
  Trophy,
  Waves,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fishIcon } from '../../art/fish';
import { drawCanvasOrganicFishShadow } from '../../game/fish-shadow';
import { api, num } from '../../lib/api';
import { jitteredPollInterval } from '../../lib/cooldown';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, toastError } from '../../ui/primitives';
import type { AdminFishSpecies } from './FishAdmin';

export interface ActiveMythicEventDto {
  eventId: string;
  speciesId: string;
  speciesName: string;
  rarity: Rarity;
  title: string;
  roomKind: 'town' | 'ocean';
  shadowTier: FishShadowTier;
  customShadow: ShadowTierOverride;
  rewardMultiplier: number;
  weakenOnSnap: boolean;
  guaranteedGiantSize: boolean;
  exhaustionStacks: number;
  snapCount: number;
  startedAt: number;
  endsAt: number;
  hookedByUserId: string | null;
  hookedByName: string | null;
  hookedUntil: number;
}

export interface MythicLastResultDto {
  eventId: string;
  speciesId: string;
  speciesName: string;
  roomKind: 'town' | 'ocean';
  outcome: 'caught' | 'expired' | 'dismissed';
  winnerName?: string;
  sizeCm?: number;
  weightKg?: number;
  coin?: number;
  fame?: number;
  snapCount: number;
  finishedAt: number;
}

export function MythicFishEventAdmin({ allFish }: { allFish: AdminFishSpecies[] }) {
  const qc = useQueryClient();
  const [rarityFilter, setRarityFilter] = useState<'pinnacle' | 'eternal' | 'divine' | 'sovereign' | 'all'>(
    'pinnacle',
  );
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>('behemoth_eternal_leviathan');
  const [roomKind, setRoomKind] = useState<'town' | 'ocean'>('ocean');
  const [title, setTitle] = useState<string>('Sự Kiện Săn Cá Thần Livestream');
  const [durationSeconds, setDurationSeconds] = useState<number>(600);
  const [rewardMultiplier, setRewardMultiplier] = useState<number>(3);
  const [weakenOnSnap, setWeakenOnSnap] = useState<boolean>(true);
  const [guaranteedGiantSize, setGuaranteedGiantSize] = useState<boolean>(true);

  const [shadowLengthPx, setShadowLengthPx] = useState<number>(520);
  const [shadowWidthPx, setShadowWidthPx] = useState<number>(156);
  const [hasCrown, setHasCrown] = useState<boolean>(true);
  const [hasGlow, setHasGlow] = useState<boolean>(true);
  const [hasDivineHalo, setHasDivineHalo] = useState<boolean>(true);
  const [hasEternalRings, setHasEternalRings] = useState<boolean>(true);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const eventQuery = useQuery({
    queryKey: ['admin-mythic-fish-event'],
    queryFn: () =>
      api<{ active: ActiveMythicEventDto | null; lastResult: MythicLastResultDto | null }>(
        '/admin/fishing/mythic-event',
      ),
    refetchInterval: jitteredPollInterval(5_000, 'http:admin'),
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const filteredSpecies = useMemo(() => {
    return allFish.filter((f) => {
      if (rarityFilter === 'pinnacle') {
        return f.rarity === 'eternal' || f.rarity === 'divine' || f.rarity === 'sovereign';
      }
      if (rarityFilter === 'all') return true;
      return f.rarity === rarityFilter;
    });
  }, [allFish, rarityFilter]);

  const selectedSpecies = useMemo(() => {
    return (
      allFish.find((f) => f.id === selectedSpeciesId) ??
      filteredSpecies[0] ??
      allFish[allFish.length - 1] ??
      null
    );
  }, [allFish, selectedSpeciesId, filteredSpecies]);

  // Update default boss shadow dimensions & FX when admin switches species
  useEffect(() => {
    if (!selectedSpecies) return;
    const tier = selectedSpecies.defaultShadowTier ?? (selectedSpecies.rarity === 'eternal' ? 8 : 7);
    const baseCfg = SHADOW_TIER_CONFIG[tier] ?? SHADOW_TIER_CONFIG[8];
    const baseLen = selectedSpecies.shadowLengthPx ?? Math.round(baseCfg.lengthPx * 1.2);
    const baseWid = selectedSpecies.shadowWidthPx ?? Math.round(baseCfg.widthPx * 1.2);
    setShadowLengthPx(baseLen);
    setShadowWidthPx(baseWid);
    setHasCrown(true);
    setHasGlow(true);
    setHasDivineHalo(selectedSpecies.rarity === 'divine' || selectedSpecies.rarity === 'eternal');
    setHasEternalRings(selectedSpecies.rarity === 'eternal');
  }, [selectedSpecies?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const render = () => {
      const cvs = previewCanvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;
      const w = cvs.width;
      const h = cvs.height;
      const elapsed = performance.now() - start;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#091b2e');
      grad.addColorStop(0.6, '#051120');
      grad.addColorStop(1, '#020710');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(168, 85, 247, 0.12)';
      ctx.lineWidth = 1;
      for (let y = 0; y < h; y += 22) {
        const dy = Math.sin((y + elapsed * 0.04) * 0.05) * 3;
        ctx.beginPath();
        ctx.moveTo(0, y + dy);
        ctx.lineTo(w, y + dy);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(w / 2, h / 2);
      const fitScale = Math.min(0.95, (w * 0.68) / Math.max(120, shadowLengthPx));
      ctx.scale(fitScale, fitScale);

      const tier: FishShadowTier =
        selectedSpecies?.rarity === 'eternal' ? 8 : selectedSpecies?.rarity === 'divine' ? 7 : 6;
      const cfg: ShadowTierInfo = {
        ...SHADOW_TIER_CONFIG[tier],
        lengthPx: shadowLengthPx,
        widthPx: shadowWidthPx,
        hasCrown,
        hasGlow,
        hasDivineHalo,
        hasEternalRings,
      };
      const swimX = Math.sin(elapsed * 0.0012) * 28;
      const swimY = Math.cos(elapsed * 0.0016) * 10;
      const heading = Math.PI + Math.cos(elapsed * 0.0012) * 0.14;
      drawCanvasOrganicFishShadow(ctx, swimX, swimY, heading, elapsed, cfg, 1, false, false);
      ctx.restore();

      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [shadowLengthPx, shadowWidthPx, hasCrown, hasGlow, hasDivineHalo, hasEternalRings, selectedSpecies]);

  const summonMutation = useMutation({
    mutationFn: () => {
      if (!selectedSpecies) throw new Error('Chưa chọn loài Cá Thần');
      return api<{ active: ActiveMythicEventDto }>('/admin/fishing/mythic-event/summon', {
        method: 'POST',
        body: {
          speciesId: selectedSpecies.id,
          roomKind,
          title: title.trim() || `Sự Kiện Săn ${selectedSpecies.name}`,
          durationSeconds,
          rewardMultiplier,
          weakenOnSnap,
          guaranteedGiantSize,
          shadowLengthPx,
          shadowWidthPx,
          hasCrown,
          hasGlow,
          hasDivineHalo,
          hasEternalRings,
        },
      });
    },
    onSuccess: (res) => {
      play('bite');
      qc.invalidateQueries({ queryKey: ['admin-mythic-fish-event'] });
      useUi.getState().toast({
        kind: 'reward',
        title: '🌊 Đã Triệu Hồi Cá Thần Toàn Server!',
        body: `${res.active.speciesName} đang bơi trực tiếp tại ${
          res.active.roomKind === 'ocean' ? 'Sông Đồng Nai / Biển Sâu' : 'Hồ Cầu Tàu Biên Hòa'
        }!`,
      });
    },
    onError: (err) => toastError(err, 'Không thể triệu hồi Cá Thần'),
  });

  const dismissMutation = useMutation({
    mutationFn: () => api('/admin/fishing/mythic-event', { method: 'DELETE' }),
    onSuccess: () => {
      play('pop');
      qc.invalidateQueries({ queryKey: ['admin-mythic-fish-event'] });
      useUi.getState().toast({
        kind: 'info',
        title: 'Đã thu hồi Cá Thần',
        body: 'Sự kiện Cá Thần hiện tại đã được kết thúc an toàn.',
      });
    },
    onError: (err) => toastError(err, 'Lỗi khi thu hồi Cá Thần'),
  });

  const active = eventQuery.data?.active ?? null;
  const lastResult = eventQuery.data?.lastResult ?? null;
  const remainingSec = active ? Math.max(0, Math.ceil((active.endsAt - nowTick) / 1000)) : 0;
  const remMin = Math.floor(remainingSec / 60);
  const remSec = remainingSec % 60;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', minWidth: 0 }}>
      {/* LIVE ACTIVE TELEMETRY BANNER */}
      {active ? (
        <div
          className="card"
          style={{
            padding: '16px 20px',
            border: '2px solid #ef4444',
            background: 'linear-gradient(135deg, rgba(127, 29, 29, 0.16), rgba(88, 28, 135, 0.14))',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
            <img
              src={fishIcon(active.speciesId, 2)}
              alt=""
              style={{ width: 64, height: 44, objectFit: 'contain' }}
            />
            <div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span
                  className="pill"
                  style={{ background: '#dc2626', color: '#fff', fontWeight: 800, fontSize: 11 }}
                >
                  🔴 ĐANG DIỄN RA LIVE
                </span>
                <strong style={{ fontSize: 16, color: 'var(--ink)' }}>{active.speciesName}</strong>
                <span className="pill pill-primary" style={{ fontWeight: 700 }}>
                  Jackpot x{active.rewardMultiplier}
                </span>
              </div>
              <div
                className="row"
                style={{ gap: 14, marginTop: 6, fontSize: 12.5, color: 'var(--ink-2)', flexWrap: 'wrap' }}
              >
                <span>
                  <MapPin size={13} style={{ verticalAlign: 'text-bottom' }} /> Khu vực:{' '}
                  <strong>
                    {active.roomKind === 'ocean' ? 'Sông Đồng Nai / Biển Sâu' : 'Hồ Cầu Tàu Biên Hòa'}
                  </strong>
                </span>
                <span>
                  ⏱️ Còn lại:{' '}
                  <strong style={{ fontFamily: 'var(--font-mono)', color: '#ef4444' }}>
                    {String(remMin).padStart(2, '0')}:{String(remSec).padStart(2, '0')}
                  </strong>
                </span>
                <span>
                  💥 Đứt dây: <strong>{active.snapCount} lần</strong>
                </span>
                {active.weakenOnSnap && (
                  <span>
                    ⚡ Cấp thấm mệt: <strong>{active.exhaustionStacks}/6</strong>
                  </span>
                )}
              </div>
              <div style={{ marginTop: 6, fontSize: 12.5 }}>
                {active.hookedByName && active.hookedUntil > nowTick ? (
                  <span style={{ color: '#d97706', fontWeight: 800 }}>
                    🔥 Cần thủ <strong>{active.hookedByName}</strong> đang giằng co trực tiếp với Cá Thần!
                  </span>
                ) : (
                  <span style={{ color: 'var(--primary)', fontWeight: 600 }}>
                    🌊 Cá Thần đang bơi tuần tra thực tế trên mặt nước, chờ cần thủ quăng phao đón đầu!
                  </span>
                )}
              </div>
            </div>
          </div>

          <Button
            variant="danger"
            size="sm"
            loading={dismissMutation.isPending}
            onClick={() => dismissMutation.mutate()}
          >
            <StopCircle size={15} /> Thu Hồi Cá Thần Ngay
          </Button>
        </div>
      ) : null}

      {/* MAIN SUMMON STUDIO WORKBENCH */}
      <div className="fstudio-workbench">
        {/* LEFT: Summon Configuration Form */}
        <div className="fstudio-sidebar">
          <div className="fstudio-panel" style={{ gap: 14 }}>
            <div className="row between">
              <div className="row" style={{ gap: 8 }}>
                <Radio size={17} color="#ef4444" />
                <strong style={{ fontSize: 14 }}>Bảng Triệu Hồi Cá Thần (Livestream)</strong>
              </div>
              <span className="pill" style={{ fontSize: 10.5, fontWeight: 700 }}>
                1 Thực Thể Duy Nhất
              </span>
            </div>

            {/* Rarity Filter */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'pinnacle', label: '🌟 Siêu Cấp (Bậc 6-8)' },
                  { id: 'eternal', label: '🌌 Vĩnh Hằng' },
                  { id: 'divine', label: '✨ Thần Vương' },
                  { id: 'sovereign', label: '👑 Chí Tôn' },
                  { id: 'all', label: `Tất cả (${allFish.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRarityFilter(tab.id)}
                  className={`pill ${rarityFilter === tab.id ? 'pill-primary' : ''}`}
                  style={{ cursor: 'pointer', fontSize: 11, height: 26 }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Species Selector */}
            <div className="fstudio-field">
              <span className="fstudio-field-label">Chọn Loài Cá Thần Xuất Thế:</span>
              <select
                value={selectedSpecies?.id ?? ''}
                onChange={(e) => setSelectedSpeciesId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--line-2)',
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {filteredSpecies.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    [{RARITY_REGISTRY[sp.rarity]?.label ?? sp.rarity}] {sp.name} ({sp.coin} Xu · {sp.fame}{' '}
                    Danh tiếng)
                  </option>
                ))}
              </select>
            </div>

            {/* Map Location */}
            <div className="fstudio-field">
              <span className="fstudio-field-label">Bản Đồ Thả Cá Thần:</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setRoomKind('ocean')}
                  className={`fstudio-tier-card ${roomKind === 'ocean' ? 'active' : ''}`}
                >
                  <strong style={{ fontSize: 12.5 }}>🌊 Sông Đồng Nai</strong>
                  <span className="muted" style={{ fontSize: 11 }}>
                    Đua thuyền săn Boss ngoài khơi
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoomKind('town')}
                  className={`fstudio-tier-card ${roomKind === 'town' ? 'active' : ''}`}
                >
                  <strong style={{ fontSize: 12.5 }}>🏞️ Hồ Cầu Tàu Làng</strong>
                  <span className="muted" style={{ fontSize: 11 }}>
                    Tân thủ tụ tập cầu tàu Biên Hòa
                  </span>
                </button>
              </div>
            </div>

            {/* Event Title */}
            <div className="fstudio-field">
              <span className="fstudio-field-label">Tiêu Đề Thông Báo Toàn Server:</span>
              <input
                type="text"
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--line-2)',
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontSize: 12.5,
                }}
              />
            </div>

            {/* Duration & Jackpot Multiplier */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="fstudio-field">
                <div className="fstudio-field-row">
                  <span className="fstudio-field-label">Thời lượng (giây)</span>
                  <span className="fstudio-field-val">{Math.round(durationSeconds / 60)} phút</span>
                </div>
                <select
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--line-2)',
                    background: 'var(--surface-2)',
                    color: 'var(--ink)',
                    fontSize: 12,
                  }}
                >
                  <option value={180}>3 phút (Nhanh)</option>
                  <option value={300}>5 phút</option>
                  <option value={600}>10 phút (Chuẩn Livestream)</option>
                  <option value={1200}>20 phút</option>
                  <option value={1800}>30 phút (Đại chiến)</option>
                </select>
              </div>

              <div className="fstudio-field">
                <div className="fstudio-field-row">
                  <span className="fstudio-field-label">Hệ số Jackpot</span>
                  <span className="fstudio-field-val" style={{ color: '#d97706' }}>
                    x{rewardMultiplier}
                  </span>
                </div>
                <select
                  value={rewardMultiplier}
                  onChange={(e) => setRewardMultiplier(Number(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '6px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--line-2)',
                    background: 'var(--surface-2)',
                    color: 'var(--ink)',
                    fontSize: 12,
                  }}
                >
                  {[1, 2, 3, 5, 8, 10].map((m) => (
                    <option key={m} value={m}>
                      x{m} Phần thưởng ({num(Math.round((selectedSpecies?.coin ?? 1000) * m * 1.5))} Xu)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Shadow Size Sliders */}
            <div className="fstudio-field">
              <div className="fstudio-field-row">
                <span className="fstudio-field-label">Kích Thước Bóng Cá Thần Trên Nước</span>
                <span className="fstudio-field-val">
                  {shadowLengthPx} × {shadowWidthPx} px
                </span>
              </div>
              <input
                type="range"
                min={180}
                max={1400}
                step={10}
                value={shadowLengthPx}
                onChange={(e) => {
                  const len = Number(e.target.value);
                  setShadowLengthPx(len);
                  setShadowWidthPx(Math.max(40, Math.round(len * 0.3)));
                }}
                className="fstudio-range"
              />
            </div>

            {/* Boss Mechanics & Visual FX Checkboxes */}
            <div className="fstudio-check-group">
              <label className={`fstudio-check-card ${weakenOnSnap ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={weakenOnSnap}
                  onChange={(e) => setWeakenOnSnap(e.target.checked)}
                />
                <Flame size={14} color="#ef4444" />
                <span>Yếu dần khi đứt cước</span>
              </label>

              <label className={`fstudio-check-card ${guaranteedGiantSize ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={guaranteedGiantSize}
                  onChange={(e) => setGuaranteedGiantSize(e.target.checked)}
                />
                <Trophy size={14} color="#d97706" />
                <span>Cam kết Siêu Khổng Lồ</span>
              </label>

              <label className={`fstudio-check-card ${hasDivineHalo ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={hasDivineHalo}
                  onChange={(e) => setHasDivineHalo(e.target.checked)}
                />
                <Crown size={14} color="#eab308" />
                <span>Thánh Hoàn Bạch Kim</span>
              </label>

              <label className={`fstudio-check-card ${hasEternalRings ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={hasEternalRings}
                  onChange={(e) => setHasEternalRings(e.target.checked)}
                />
                <Sparkles size={14} color="#a855f7" />
                <span>Tinh Hoàn Vĩnh Hằng</span>
              </label>
            </div>

            <Button
              variant="primary"
              block
              loading={summonMutation.isPending}
              onClick={() => summonMutation.mutate()}
              style={{
                fontWeight: 800,
                background: 'linear-gradient(135deg, #dc2626 0%, #9333ea 100%)',
                borderColor: '#f0abfc',
              }}
            >
              <Zap size={16} /> TRIỆU HỒI CÁ THẦN TOÀN SERVER
            </Button>
          </div>
        </div>

        {/* RIGHT: Boss Water Preview + Event Rules + Last Champion */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          <div className="fstudio-viewport-wrap">
            <div className="fstudio-viewport-topbar">
              <div
                className="fstudio-glass-group"
                style={{ fontSize: 12, fontWeight: 700, color: '#f0abfc' }}
              >
                <Waves size={14} />
                <span>
                  Xem Trước Bóng Cá Thần: {selectedSpecies?.name ?? 'Cá Thần'} ({shadowLengthPx}×
                  {shadowWidthPx}px)
                </span>
              </div>
            </div>

            <canvas ref={previewCanvasRef} width={820} height={360} className="fstudio-canvas-element" />

            {selectedSpecies && (
              <div className="fstudio-viewport-bottombar">
                <div className="fstudio-glass-group" style={{ gap: 8, fontSize: 12, color: '#f8fafc' }}>
                  <img
                    src={fishIcon(selectedSpecies.id, 2)}
                    alt=""
                    style={{ width: 32, height: 22, objectFit: 'contain' }}
                  />
                  <strong>{selectedSpecies.name}</strong>
                  <span style={{ color: '#fde047', fontWeight: 700 }}>
                    Ước tính Jackpot (Siêu Khổng Lồ x{rewardMultiplier}): ~
                    {num(Math.round(selectedSpecies.coin * 1.5 * rewardMultiplier))} Xu · +
                    {Math.round(selectedSpecies.fame * rewardMultiplier)} Danh tiếng
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Last Event Result Card */}
          {lastResult && (
            <div
              className="card"
              style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center' }}
            >
              <Trophy size={22} color={lastResult.outcome === 'caught' ? '#eab308' : '#94a3b8'} />
              <div style={{ fontSize: 12.5 }}>
                <strong>Kết quả sự kiện gần nhất: {lastResult.speciesName}</strong>
                <div className="muted" style={{ marginTop: 2 }}>
                  {lastResult.outcome === 'caught' ? (
                    <>
                      🏆 Người chiến thắng: <strong>{lastResult.winnerName}</strong> ({lastResult.sizeCm} cm ·{' '}
                      {lastResult.weightKg} kg) — Nhận <strong>+{num(lastResult.coin ?? 0)} Xu</strong> sau{' '}
                      {lastResult.snapCount} lần cả phòng đứt cước!
                    </>
                  ) : lastResult.outcome === 'expired' ? (
                    <>Cá Thần đã lặn về biển sâu sau khi hết giờ ({lastResult.snapCount} lần làm đứt cước).</>
                  ) : (
                    <>Sự kiện đã được Quản trị viên thu hồi ({lastResult.snapCount} lần đứt cước).</>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Rules Explanation Card */}
          <div className="card" style={{ padding: '12px 16px', fontSize: 12, color: 'var(--ink-2)' }}>
            <div className="row" style={{ gap: 6, fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>
              <ShieldAlert size={14} color="var(--primary)" />
              <span>Cơ Chế Săn Cá Thần Đa Người Chơi (100% Server-Authoritative):</span>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <li>
                Chỉ xuất hiện <strong>duy nhất 1 thực thể Cá Thần</strong> bơi tuần tra trực tiếp dưới mặt
                nước — mọi người chơi đều thấy cùng vị trí thời gian thực.
              </li>
              <li>
                Cần thủ dùng <strong>Giữ Space (Quăng Xa)</strong> để thả phao chặn đường bơi trước mũi Cá
                Thần. Ai thả phao gần đầu cá nhất sẽ được cắn câu trước.
              </li>
              <li>
                Nếu cần thủ bị <strong>nổ đứt dây</strong>, Cá Thần lập tức vùng thoát (tăng 1 bậc thấm mệt
                nếu bật) và săn ngay chiếc phao của người kế bên!
              </li>
              <li>
                Phần thưởng Jackpot của Cá Thần <strong>miễn nhiễm giới hạn mệt mỏi 40 lần/ngày</strong>.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

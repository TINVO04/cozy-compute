import {
  DEFAULT_APPEARANCE,
  SHADOW_TIER_CONFIG,
  effectiveShadowRetreatDistance,
  type Appearance,
  type FishShadowTier,
  type ShadowTierInfo,
} from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Eye, Lock, RotateCcw, Save, Sparkles, Unlock, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fishIcon } from '../../art/fish';
import { drawCanvasOrganicFishShadow } from '../../game/fish-shadow';
import { fishNibblePose } from '../../game/fishing-motion';
import { api, type Me } from '../../lib/api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, toastError } from '../../ui/primitives';
import type { AdminFishSpecies } from './FishAdmin';
import { drawAuthenticFishingBoat, drawAuthenticPlayerCharacter } from './FishShadowAdmin';

export function FishSpeciesShadowTuner({
  fish,
  onSaved,
  onOpenScene,
}: {
  fish: AdminFishSpecies;
  onSaved: () => void;
  onOpenScene?: () => void;
}) {
  const qc = useQueryClient();
  const defaultTier: FishShadowTier = fish.defaultShadowTier ?? 1;
  const liveTierMap = useUi((s) => s.shadowTierConfig);
  const baseTierCfg = liveTierMap?.[defaultTier] ?? SHADOW_TIER_CONFIG[defaultTier];

  const [lengthPx, setLengthPx] = useState<number>(fish.shadowLengthPx ?? baseTierCfg.lengthPx);
  const [widthPx, setWidthPx] = useState<number>(fish.shadowWidthPx ?? baseTierCfg.widthPx);
  const [swimSpeed, setSwimSpeed] = useState<number>(fish.shadowSwimSpeed ?? baseTierCfg.swimSpeed);
  const [wiggleSpeed, setWiggleSpeed] = useState<number>(fish.shadowWiggleSpeed ?? baseTierCfg.wiggleSpeed);
  const [hasCrown, setHasCrown] = useState<boolean>(fish.shadowHasCrown ?? baseTierCfg.hasCrown ?? false);
  const [hasGlow, setHasGlow] = useState<boolean>(fish.shadowHasGlow ?? baseTierCfg.hasGlow ?? false);
  const [hasDivineHalo, setHasDivineHalo] = useState<boolean>(
    fish.shadowHasDivineHalo ?? baseTierCfg.hasDivineHalo ?? false,
  );
  const [hasEternalRings, setHasEternalRings] = useState<boolean>(
    fish.shadowHasEternalRings ?? baseTierCfg.hasEternalRings ?? false,
  );
  const [zoom, setZoom] = useState<number>(0.85);
  const [viewMode, setViewMode] = useState<'scene' | 'ruler'>('scene');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [testAction, setTestAction] = useState<'normal' | 'nibble' | 'bite'>('normal');
  const [biteTriggered, setBiteTriggered] = useState<boolean>(false);
  const [simNonce, setSimNonce] = useState<number>(1);
  const [megaMode, setMegaMode] = useState<boolean>(true);
  const [lockAspectRatio, setLockAspectRatio] = useState<boolean>(true);

  // Logged in player info
  const meQuery = useQuery<Me>({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
  });
  const playerAppearance: Appearance = meQuery.data?.appearance ?? DEFAULT_APPEARANCE;
  const playerName: string = meQuery.data?.displayName ?? 'TinAdmin';

  // Sync state whenever fish prop changes
  useEffect(() => {
    setLengthPx(fish.shadowLengthPx ?? baseTierCfg.lengthPx);
    setWidthPx(fish.shadowWidthPx ?? baseTierCfg.widthPx);
    setSwimSpeed(fish.shadowSwimSpeed ?? baseTierCfg.swimSpeed);
    setWiggleSpeed(fish.shadowWiggleSpeed ?? baseTierCfg.wiggleSpeed);
    setHasCrown(fish.shadowHasCrown ?? baseTierCfg.hasCrown ?? false);
    setHasGlow(fish.shadowHasGlow ?? baseTierCfg.hasGlow ?? false);
    setHasDivineHalo(fish.shadowHasDivineHalo ?? baseTierCfg.hasDivineHalo ?? false);
    setHasEternalRings(fish.shadowHasEternalRings ?? baseTierCfg.hasEternalRings ?? false);
    setBiteTriggered(false);
    setTestAction('normal');
  }, [
    fish.id,
    fish.shadowLengthPx,
    fish.shadowWidthPx,
    fish.shadowSwimSpeed,
    fish.shadowWiggleSpeed,
    fish.shadowHasCrown,
    fish.shadowHasGlow,
    fish.shadowHasDivineHalo,
    fish.shadowHasEternalRings,
    baseTierCfg,
  ]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Proportional sizing helper
  const handleLengthChange = (val: number) => {
    setLengthPx(val);
    if (lockAspectRatio) {
      const baseRatio = baseTierCfg.lengthPx / Math.max(1, baseTierCfg.widthPx);
      setWidthPx(Math.max(2, Math.round(val / baseRatio)));
    }
  };

  const handleWidthChange = (val: number) => {
    setWidthPx(val);
    if (lockAspectRatio) {
      const baseRatio = baseTierCfg.lengthPx / Math.max(1, baseTierCfg.widthPx);
      setLengthPx(Math.max(5, Math.round(val * baseRatio)));
    }
  };

  const applyMultiplier = (mult: number) => {
    setLengthPx(Math.round(baseTierCfg.lengthPx * mult));
    setWidthPx(Math.round(baseTierCfg.widthPx * mult));
  };

  const restartCast = () => {
    setBiteTriggered(false);
    setTestAction('normal');
    setSimNonce((n) => n + 1);
    if (soundEnabled) play('splash');
  };

  // Live Canvas Preview Render Loop
  useEffect(() => {
    let animId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const startTime = performance.now();
    let lastAutoRipple = 0;
    const ripples: Array<{ x: number; y: number; r: number; maxR: number; alpha: number }> = [];
    const splashes: Array<{ x: number; y: number; vx: number; vy: number; alpha: number }> = [];

    const spawnRipple = (x: number, y: number, maxRadius = 38) => {
      ripples.push({ x, y, r: 4, maxR: maxRadius, alpha: 0.85 });
    };

    const spawnSplash = (x: number, y: number) => {
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 3.2;
        splashes.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 1.8,
          alpha: 1.0,
        });
      }
    };

    const render = () => {
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const width = canvas.width;
        const height = canvas.height;
        const elapsed = performance.now() - startTime;

        ctx.clearRect(0, 0, width, height);

        // Deep lake water background gradient
        const grad = ctx.createRadialGradient(
          width / 2,
          height / 2,
          20,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.75,
        );
        grad.addColorStop(0, '#0a2e3f');
        grad.addColorStop(0.55, '#061d29');
        grad.addColorStop(1, '#020d14');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        // Water caustics & grid
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        const gridSize = 48;
        for (let x = 0; x < width; x += gridSize) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 0; y < height; y += gridSize) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        // Animated gentle water waves
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.12)';
        for (let i = 0; i < 6; i++) {
          const wy = ((elapsed * 0.025 + i * 85) % (height + 60)) - 30;
          ctx.beginPath();
          for (let wx = 0; wx < width; wx += 20) {
            const dy = Math.sin((wx + elapsed * 0.05) * 0.02) * 4;
            if (wx === 0) ctx.moveTo(wx, wy + dy);
            else ctx.lineTo(wx, wy + dy);
          }
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.scale(zoom, zoom);

        const curTierInfo: ShadowTierInfo = {
          tier: defaultTier,
          label: `${fish.name} Shadow`,
          name: fish.name,
          lengthPx,
          widthPx,
          swimSpeed,
          wiggleSpeed,
          hasCrown,
          hasGlow,
          hasDivineHalo,
          hasEternalRings,
          color: baseTierCfg.color,
        };

        const isBite = testAction === 'bite' || biteTriggered;
        const isRecoil = testAction === 'nibble';

        if (viewMode === 'scene') {
          // --- SCENE MODE: Authentic Wooden Boat, Player, Fishing Line, Bobber & Shadow ---
          const boatX = -170;
          const boatY = 12;
          drawAuthenticFishingBoat(ctx, boatX, boatY, elapsed);

          const charX = boatX + 16;
          const charY = boatY - 14;
          drawAuthenticPlayerCharacter(ctx, charX, charY, elapsed, isBite, playerAppearance, playerName);

          const bobberX = 90;
          const bobberY = 28 + (isBite ? Math.sin(elapsed * 0.02) * 5 : Math.sin(elapsed * 0.003) * 2);
          const rodTipX = charX + 46;
          const rodTipY = charY + (isBite ? 6 : -4) + Math.sin(elapsed * 0.003) * 1.5;

          // Spawn periodic ripples around bobber
          if (elapsed - lastAutoRipple > 1600 && !isBite) {
            lastAutoRipple = elapsed;
            spawnRipple(bobberX, bobberY, 26);
          }

          // Update & draw ripples
          for (let i = ripples.length - 1; i >= 0; i--) {
            const rp = ripples[i]!;
            rp.r += 0.35;
            rp.alpha -= 0.007;
            if (rp.alpha <= 0 || rp.r > rp.maxR) {
              ripples.splice(i, 1);
              continue;
            }
            ctx.strokeStyle = `rgba(147, 197, 253, ${rp.alpha * 0.7})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.45, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Update & draw splashes
          for (let i = splashes.length - 1; i >= 0; i--) {
            const sp = splashes[i]!;
            sp.x += sp.vx;
            sp.y += sp.vy;
            sp.vy += 0.15;
            sp.alpha -= 0.025;
            if (sp.alpha <= 0) {
              splashes.splice(i, 1);
              continue;
            }
            ctx.fillStyle = `rgba(255, 255, 255, ${sp.alpha})`;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }

          // Fishing line
          ctx.strokeStyle = isBite ? 'rgba(255, 255, 255, 0.95)' : 'rgba(241, 245, 249, 0.7)';
          ctx.lineWidth = 1;
          const sag = isBite ? -2 : 6 + Math.sin(elapsed * 0.003) * 2;
          const midX = (rodTipX + bobberX) / 2;
          const midY = (rodTipY + bobberY) / 2 + sag;
          ctx.beginPath();
          ctx.moveTo(rodTipX, rodTipY);
          ctx.quadraticCurveTo(midX, midY, bobberX, bobberY - 6);
          ctx.stroke();

          // Bobber
          ctx.save();
          ctx.translate(bobberX, bobberY);
          ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
          ctx.beginPath();
          ctx.ellipse(0, 4, 9, 4, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(0, 0, 6, Math.PI, 0, false);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, 0, 6, 0, Math.PI, false);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          // Fish stalking & dashing path around bobber (matches in-game physics)
          const retreatDist = effectiveShadowRetreatDistance(75, lengthPx);
          const approachAngle = 0.24;
          let fishX: number;
          let fishY: number;
          let heading: number;
          let recoilFlag = isRecoil;

          if (isBite) {
            fishX = bobberX + Math.sin(elapsed * 0.01) * 10;
            fishY = bobberY + Math.cos(elapsed * 0.01) * 7;
            heading = Math.atan2(bobberY - fishY, bobberX - fishX);
            if (Math.random() < 0.2) spawnSplash(bobberX + (Math.random() - 0.5) * 10, bobberY);
          } else if (isRecoil) {
            const cycleMs = elapsed % 1600;
            const pose = fishNibblePose(cycleMs, 1180, approachAngle, {
              retreatDistancePx: retreatDist,
              dashSpeedFactor: 1.45,
            });
            fishX = bobberX + pose.x;
            fishY = bobberY + pose.y;
            heading = pose.angle;
            recoilFlag = pose.isRecoil;
          } else {
            const sway = Math.sin(elapsed * 0.003 * swimSpeed) * 5;
            fishX = bobberX + Math.cos(approachAngle) * (retreatDist + sway);
            fishY = bobberY + Math.sin(approachAngle) * (retreatDist + sway);
            heading = approachAngle + Math.PI + Math.cos(elapsed * 0.002) * 0.06;
          }

          drawCanvasOrganicFishShadow(
            ctx,
            fishX,
            fishY,
            heading,
            elapsed,
            curTierInfo,
            1,
            isBite,
            recoilFlag,
          );
        } else {
          // --- RULER / PRECISION MODE ---
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.15)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          for (let rx = -350; rx <= 350; rx += 50) {
            ctx.beginPath();
            ctx.moveTo(rx, -220);
            ctx.lineTo(rx, 220);
            ctx.stroke();
            if (rx % 100 === 0) {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
              ctx.font = '10px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`${rx}px`, rx, -226);
            }
          }
          ctx.setLineDash([]);

          // Crosshairs
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.beginPath();
          ctx.moveTo(-Math.max(180, lengthPx * 0.7), 0);
          ctx.lineTo(Math.max(180, lengthPx * 0.7), 0);
          ctx.moveTo(0, -Math.max(80, widthPx * 1.2));
          ctx.lineTo(0, Math.max(80, widthPx * 1.2));
          ctx.stroke();

          const orbitRadius = Math.max(45, Math.min(180, lengthPx * 0.35));
          const swimAngle = elapsed * 0.001 * swimSpeed;
          const fishX = Math.cos(swimAngle) * orbitRadius;
          const fishY = Math.sin(swimAngle * 1.4) * (orbitRadius * 0.45);
          const heading = swimAngle + Math.PI / 2;

          drawCanvasOrganicFishShadow(ctx, fishX, fishY, heading, elapsed, curTierInfo, 1, isBite, isRecoil);
        }

        ctx.restore();
      } catch (err) {
        console.error('[FishSpeciesShadowTuner] render error:', err);
      } finally {
        animId = requestAnimationFrame(render);
      }
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [
    lengthPx,
    widthPx,
    swimSpeed,
    wiggleSpeed,
    hasCrown,
    hasGlow,
    hasDivineHalo,
    hasEternalRings,
    zoom,
    testAction,
    biteTriggered,
    simNonce,
    viewMode,
    defaultTier,
    fish.name,
    baseTierCfg,
    playerAppearance,
    playerName,
  ]);

  // Mutations
  const saveMutation = useMutation({
    mutationFn: () =>
      api(`/admin/fish/${fish.id}/shadow`, {
        method: 'PUT',
        body: {
          lengthPx,
          widthPx,
          swimSpeed,
          wiggleSpeed,
          hasCrown,
          hasGlow,
          hasDivineHalo,
          hasEternalRings,
        },
      }),
    onSuccess: () => {
      play('coin');
      qc.invalidateQueries({ queryKey: ['admin-fish'] });
      qc.invalidateQueries({ queryKey: ['fishing-shadow-tiers'] });
      qc.invalidateQueries({ queryKey: ['fishing-species-shadows'] });
      useUi.getState().toast({
        kind: 'reward',
        title: 'Đã lưu bóng cá riêng',
        body: `Đã lưu bóng cá riêng cho ${fish.name} (${lengthPx}px × ${widthPx}px) thành công!`,
      });
      onSaved();
    },
    onError: (err) => toastError(err, 'Lỗi cập nhật bóng cá'),
  });

  const resetMutation = useMutation({
    mutationFn: () =>
      api(`/admin/fish/${fish.id}/shadow`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      play('coin');
      qc.invalidateQueries({ queryKey: ['admin-fish'] });
      qc.invalidateQueries({ queryKey: ['fishing-shadow-tiers'] });
      qc.invalidateQueries({ queryKey: ['fishing-species-shadows'] });
      useUi.getState().toast({
        kind: 'info',
        title: 'Đã khôi phục bóng mặc định',
        body: `Đã đưa loài ${fish.name} về kích thước bóng chuẩn theo Bậc ${defaultTier}.`,
      });
      const d = data as {
        lengthPx: number;
        widthPx: number;
        swimSpeed: number;
        wiggleSpeed: number;
        hasCrown?: boolean;
        hasGlow?: boolean;
        hasDivineHalo?: boolean;
        hasEternalRings?: boolean;
      };
      setLengthPx(d.lengthPx);
      setWidthPx(d.widthPx);
      setSwimSpeed(d.swimSpeed);
      setWiggleSpeed(d.wiggleSpeed);
      setHasCrown(d.hasCrown ?? false);
      setHasGlow(d.hasGlow ?? false);
      setHasDivineHalo(d.hasDivineHalo ?? false);
      setHasEternalRings(d.hasEternalRings ?? false);
      onSaved();
    },
    onError: (err) => toastError(err, 'Lỗi khôi phục bóng cá'),
  });

  const isModifiedFromDefault =
    lengthPx !== baseTierCfg.lengthPx ||
    widthPx !== baseTierCfg.widthPx ||
    swimSpeed !== baseTierCfg.swimSpeed ||
    wiggleSpeed !== baseTierCfg.wiggleSpeed ||
    hasCrown !== (baseTierCfg.hasCrown ?? false) ||
    hasGlow !== (baseTierCfg.hasGlow ?? false) ||
    hasDivineHalo !== (baseTierCfg.hasDivineHalo ?? false) ||
    hasEternalRings !== (baseTierCfg.hasEternalRings ?? false);

  const maxSliderLength = megaMode ? 5000 : 800;
  const maxSliderWidth = megaMode ? 2000 : 300;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        width: '100%',
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      {/* Header Info & Status Card */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 18px',
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src={fishIcon(fish.id, 2)} alt="" style={{ height: 36, width: 44, objectFit: 'contain' }} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}>{fish.name}</h3>
              <span className="pill pill-primary" style={{ fontSize: 11, fontWeight: 700 }}>
                Bậc chuẩn: Bậc {defaultTier} ({baseTierCfg.name})
              </span>
              {fish.isShadowOverridden ? (
                <span
                  className="pill"
                  style={{ background: 'var(--primary)', color: '#fff', fontSize: 11, fontWeight: 700 }}
                >
                  🌊 Đang Dùng Bóng Tùy Chỉnh Riêng
                </span>
              ) : (
                <span className="pill" style={{ fontSize: 11 }}>
                  Dùng bóng theo bậc
                </span>
              )}
            </div>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
              Chuẩn Bậc {defaultTier}: {baseTierCfg.lengthPx}px × {baseTierCfg.widthPx}px | Tốc độ:{' '}
              {baseTierCfg.swimSpeed}x | Vẫy đuôi: {baseTierCfg.wiggleSpeed}x
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="row" style={{ gap: 8 }}>
          {fish.isShadowOverridden ? (
            <Button
              variant="ghost"
              size="sm"
              loading={resetMutation.isPending}
              onClick={() => resetMutation.mutate()}
              style={{ color: 'var(--danger)', fontSize: 12 }}
            >
              <RotateCcw size={14} /> Khôi phục gốc
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            loading={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            style={{ fontSize: 12, fontWeight: 700 }}
          >
            <Save size={14} /> Lưu Bóng Cho {fish.name}
          </Button>
        </div>
      </div>

      {/* Main Workbench Grid: Left = Sidebar Controls (420px), Right = Lake Preview Stage (1fr) */}
      <div className="fstudio-workbench">
        {/* Left Column: Sidebar Controls */}
        <div className="fstudio-sidebar">
          <div className="fstudio-panel">
            {/* Quick Multipliers: "To Bất Thường" Presets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="row between">
                <label className="fstudio-field-label">⚡ Phóng To Nhanh (Quick Multipliers)</label>
                <label
                  className="row"
                  style={{ gap: 6, fontSize: 11, color: 'var(--muted)', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={megaMode}
                    onChange={(e) => setMegaMode(e.target.checked)}
                    style={{ accentColor: 'var(--primary)' }}
                  />
                  Tới 5000px
                </label>
              </div>
              <div className="fstudio-mult-bar">
                {[
                  { label: '0.5x', mult: 0.5 },
                  { label: '1x (Chuẩn)', mult: 1.0 },
                  { label: '1.5x', mult: 1.5 },
                  { label: '2x (Gấp đôi)', mult: 2.0 },
                  { label: '3x', mult: 3.0 },
                  { label: '5x (Siêu lớn)', mult: 5.0 },
                  { label: '10x (Khổng lồ)', mult: 10.0 },
                  { label: '20x (Quái thú)', mult: 20.0 },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`fstudio-mult-btn ${lengthPx === Math.round(baseTierCfg.lengthPx * item.mult) ? 'active' : ''}`}
                    onClick={() => applyMultiplier(item.mult)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio Lock Toggle */}
            <div
              className="row between"
              style={{
                background: 'var(--surface-2)',
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid var(--line-2)',
              }}
            >
              <div className="row" style={{ gap: 6 }}>
                {lockAspectRatio ? (
                  <Lock size={13} style={{ color: 'var(--primary)' }} />
                ) : (
                  <Unlock size={13} style={{ color: 'var(--muted)' }} />
                )}
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink)' }}>
                  {lockAspectRatio ? 'Khóa tỷ lệ dài / rộng' : 'Tự do chỉnh dài & rộng riêng'}
                </span>
              </div>
              <button
                type="button"
                className={`pill ${lockAspectRatio ? 'pill-primary' : ''}`}
                style={{ cursor: 'pointer', height: 26, fontSize: 11, padding: '0 10px' }}
                onClick={() => setLockAspectRatio((v) => !v)}
              >
                {lockAspectRatio ? 'Đang Khóa' : 'Tự Do'}
              </button>
            </div>

            {/* Dimension: Length Px */}
            <div className="fstudio-field">
              <div className="fstudio-field-row">
                <label className="fstudio-field-label">📏 Chiều Dài Bóng (Length Px)</label>
                <div className="row" style={{ gap: 4 }}>
                  <input
                    type="number"
                    min="10"
                    max="50000"
                    value={lengthPx}
                    onChange={(e) =>
                      handleLengthChange(Math.max(10, Math.min(50000, Number(e.target.value) || 10)))
                    }
                    className="fstudio-input-num"
                  />
                  <span className="muted" style={{ fontSize: 11 }}>
                    px
                  </span>
                </div>
              </div>
              <input
                type="range"
                min="15"
                max={maxSliderLength}
                step="5"
                value={Math.min(lengthPx, maxSliderLength)}
                onChange={(e) => handleLengthChange(Number(e.target.value))}
                className="fstudio-range"
              />
            </div>

            {/* Dimension: Width Px */}
            <div className="fstudio-field">
              <div className="fstudio-field-row">
                <label className="fstudio-field-label">↔️ Chiều Rộng Bóng (Width Px)</label>
                <div className="row" style={{ gap: 4 }}>
                  <input
                    type="number"
                    min="5"
                    max="25000"
                    value={widthPx}
                    onChange={(e) =>
                      handleWidthChange(Math.max(5, Math.min(25000, Number(e.target.value) || 5)))
                    }
                    className="fstudio-input-num"
                  />
                  <span className="muted" style={{ fontSize: 11 }}>
                    px
                  </span>
                </div>
              </div>
              <input
                type="range"
                min="5"
                max={maxSliderWidth}
                step="2"
                value={Math.min(widthPx, maxSliderWidth)}
                onChange={(e) => handleWidthChange(Number(e.target.value))}
                className="fstudio-range"
              />
            </div>

            {/* Swim Speed */}
            <div className="fstudio-field">
              <div className="fstudio-field-row">
                <label className="fstudio-field-label">🏊 Tốc Độ Bơi Lượn (Swim Speed)</label>
                <span className="fstudio-field-val">{swimSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="3.0"
                step="0.05"
                value={swimSpeed}
                onChange={(e) => setSwimSpeed(Number(e.target.value))}
                className="fstudio-range"
              />
            </div>

            {/* Wiggle Speed */}
            <div className="fstudio-field">
              <div className="fstudio-field-row">
                <label className="fstudio-field-label">〰️ Tần Số Vẫy Đuôi (Wiggle Speed)</label>
                <span className="fstudio-field-val">{wiggleSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="3.5"
                step="0.05"
                value={wiggleSpeed}
                onChange={(e) => setWiggleSpeed(Number(e.target.value))}
                className="fstudio-range"
              />
            </div>

            {/* Special FX Toggles */}
            <div className="fstudio-check-group">
              <label className={`fstudio-check-card ${hasCrown ? 'checked' : ''}`}>
                <input type="checkbox" checked={hasCrown} onChange={(e) => setHasCrown(e.target.checked)} />
                <Crown size={15} color="#d97706" />
                <span>Vương Miện Vàng</span>
              </label>

              <label className={`fstudio-check-card ${hasGlow ? 'checked' : ''}`}>
                <input type="checkbox" checked={hasGlow} onChange={(e) => setHasGlow(e.target.checked)} />
                <Sparkles size={15} color="#0284c7" />
                <span>Hào Quang Nước</span>
              </label>

              <label className={`fstudio-check-card ${hasDivineHalo ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={hasDivineHalo}
                  onChange={(e) => setHasDivineHalo(e.target.checked)}
                />
                <Crown size={15} color="#eab308" />
                <span>Thánh Hoàn Bạch Kim</span>
              </label>

              <label className={`fstudio-check-card ${hasEternalRings ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={hasEternalRings}
                  onChange={(e) => setHasEternalRings(e.target.checked)}
                />
                <Sparkles size={15} color="#a855f7" />
                <span>Tinh Hoàn Vĩnh Hằng</span>
              </label>
            </div>

            {/* Reset & Save Bar */}
            <div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <Button
                variant="ghost"
                size="sm"
                disabled={!isModifiedFromDefault}
                onClick={() => {
                  setLengthPx(baseTierCfg.lengthPx);
                  setWidthPx(baseTierCfg.widthPx);
                  setSwimSpeed(baseTierCfg.swimSpeed);
                  setWiggleSpeed(baseTierCfg.wiggleSpeed);
                  setHasCrown(baseTierCfg.hasCrown ?? false);
                  setHasGlow(baseTierCfg.hasGlow ?? false);
                  setHasDivineHalo(baseTierCfg.hasDivineHalo ?? false);
                  setHasEternalRings(baseTierCfg.hasEternalRings ?? false);
                }}
                style={{ fontSize: 12 }}
              >
                Hoàn tác
              </Button>

              <div className="row" style={{ gap: 8 }}>
                {onOpenScene && (
                  <Button variant="secondary" size="sm" onClick={onOpenScene} style={{ fontSize: 12 }}>
                    🎬 Cấu Hình 8 Bậc
                  </Button>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  loading={saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                  style={{ fontSize: 12, fontWeight: 700 }}
                >
                  <Save size={14} /> Lưu Bóng Cho {fish.name}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Water Canvas Preview Stage */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0, maxWidth: '100%' }}>
          <div className="fstudio-viewport-wrap">
            {/* Canvas Controls Topbar */}
            <div className="fstudio-viewport-topbar">
              {/* View Mode Toggle */}
              <div className="fstudio-glass-group">
                <button
                  type="button"
                  className={`fstudio-glass-btn ${viewMode === 'scene' ? 'active' : ''}`}
                  onClick={() => setViewMode('scene')}
                >
                  🛶 Cảnh Hồ Thực Tế
                </button>
                <button
                  type="button"
                  className={`fstudio-glass-btn ${viewMode === 'ruler' ? 'active' : ''}`}
                  onClick={() => setViewMode('ruler')}
                >
                  📐 Thước Đo Kỹ Thuật
                </button>
              </div>

              {/* Behavior simulation triggers */}
              <div className="fstudio-glass-group">
                <button
                  type="button"
                  className={`fstudio-glass-btn ${testAction === 'normal' && !biteTriggered ? 'active' : ''}`}
                  onClick={() => {
                    setBiteTriggered(false);
                    setTestAction('normal');
                  }}
                >
                  🌊 Bơi thường
                </button>
                <button
                  type="button"
                  className={`fstudio-glass-btn ${testAction === 'nibble' && !biteTriggered ? 'active' : ''}`}
                  onClick={() => {
                    setBiteTriggered(false);
                    setTestAction('nibble');
                    if (soundEnabled) play('pop');
                  }}
                >
                  🎣 Rỉa mồi
                </button>
                <button
                  type="button"
                  className={`fstudio-glass-btn ${biteTriggered || testAction === 'bite' ? 'active' : ''}`}
                  onClick={() => {
                    setBiteTriggered(true);
                    setTestAction('bite');
                    if (soundEnabled) {
                      play('bite');
                      play('splash');
                    }
                  }}
                  style={{ color: '#f87171', fontWeight: 700 }}
                >
                  ⚡ Đớp câu (!)
                </button>
              </div>

              {/* Zoom Buttons & Audio */}
              <div className="fstudio-glass-group" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((s) => !s)}
                  className="fstudio-glass-btn"
                  title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
                >
                  {soundEnabled ? (
                    <Volume2 size={13} color="#38bdf8" />
                  ) : (
                    <VolumeX size={13} color="#94a3b8" />
                  )}
                </button>
                <Eye size={13} style={{ color: '#94a3b8', marginLeft: 4 }} />
                {[0.5, 0.8, 1.0, 1.4].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoom(z)}
                    className={`fstudio-glass-btn ${zoom === z ? 'active' : ''}`}
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
              </div>
            </div>

            {/* Actual Live Canvas Element */}
            <canvas ref={canvasRef} width={860} height={520} className="fstudio-canvas-element" />

            {/* Floating Canvas Footer Badges */}
            <div className="fstudio-viewport-bottombar">
              <div className="fstudio-glass-group" style={{ fontSize: 12, color: '#e2e8f0', gap: 6 }}>
                Kích thước thực tế:{' '}
                <strong style={{ color: '#38bdf8' }}>
                  {lengthPx}px × {widthPx}px
                </strong>{' '}
                ({(lengthPx / baseTierCfg.lengthPx).toFixed(1)}x bậc {defaultTier})
              </div>

              <div className="row" style={{ gap: 8, pointerEvents: 'auto' }}>
                {viewMode === 'scene' && (
                  <button
                    type="button"
                    onClick={restartCast}
                    className="fstudio-glass-btn"
                    style={{ fontSize: 11 }}
                  >
                    🔄 Thả lại câu
                  </button>
                )}

                {hasCrown || hasGlow ? (
                  <div className="fstudio-glass-group">
                    {hasCrown && (
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#fbbf24',
                        }}
                      >
                        <Crown size={13} /> Vương miện
                      </span>
                    )}
                    {hasGlow && (
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#38bdf8',
                        }}
                      >
                        <Sparkles size={13} /> Hào quang
                      </span>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Advice card */}
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              fontSize: 12,
              color: 'var(--ink-2)',
            }}
          >
            <span style={{ color: 'var(--primary)', fontWeight: 700 }}>💡 Mẹo loài đặc biệt:</span>
            <span>
              Các loài cá quý như <strong>{fish.name}</strong> có thể phóng to bóng cá gấp 2x - 5x để tạo sự
              kích thích, hồi hộp tột độ cho người chơi khi bóng đen khổng lồ lượn quanh phao câu.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

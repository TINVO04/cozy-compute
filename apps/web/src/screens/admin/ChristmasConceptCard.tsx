import { DEFAULT_TOWN_CONCEPT, type TownConcept, type WeatherTelemetry } from '@cozy/game-data';
import { Snowflake, TreePine } from 'lucide-react';
import { useEffect, useState } from 'react';
import { acceptWorldWeather } from '../../game/weather-sync';
import { api } from '../../lib/api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';

let lastConceptHydrateAt = 0;

interface Props {
  theme?: 'dark' | 'light';
  compact?: boolean;
}

export function ChristmasConceptCard({ theme = 'light', compact = false }: Props) {
  const weather = useUi((s) => s.weather);
  const setTownConcept = useUi((s) => s.setTownConcept);
  const triggerSantaFlyby = useUi((s) => s.triggerSantaFlyby);
  const isChristmas = (weather.townConcept ?? DEFAULT_TOWN_CONCEPT) === 'christmas';

  const [busy, setBusy] = useState<'toggle' | 'santa' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Hydrate real server concept state when opened directly via /admin or /admin/weather
  useEffect(() => {
    const now = Date.now();
    if (now - lastConceptHydrateAt < 10_000) return;
    lastConceptHydrateAt = now;
    let alive = true;
    void api<WeatherTelemetry>('/world/weather')
      .then((res) => {
        if (alive) acceptWorldWeather(res, false);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const handleToggle = async () => {
    if (busy) return;
    const prev: TownConcept = isChristmas ? 'christmas' : 'none';
    const next: TownConcept = isChristmas ? 'none' : 'christmas';
    setBusy('toggle');
    setError(null);
    setStatus(null);
    play(next === 'christmas' ? 'christmas_chime' : 'pop');
    setTownConcept(next);

    try {
      const updated = await api<WeatherTelemetry>('/admin/world-concept', {
        method: 'PUT',
        body: { townConcept: next },
      });
      acceptWorldWeather(updated);
      setStatus(
        next === 'christmas'
          ? 'Đã bật Concept Giáng Sinh (Noel) cho toàn bộ thị trấn & đồng bộ tất cả người chơi!'
          : 'Đã tắt Concept Giáng Sinh — thị trấn trở về diện mạo thường ngày.',
      );
    } catch (err) {
      setTownConcept(prev);
      setError(err instanceof Error ? err.message : 'Không thể cập nhật Concept thị trấn');
    } finally {
      setBusy(null);
    }
  };

  const handleCallSanta = async () => {
    if (busy) return;
    setBusy('santa');
    setError(null);
    setStatus(null);
    play('santa_bells');
    if (!isChristmas) setTownConcept('christmas');
    triggerSantaFlyby(Date.now());

    try {
      const updated = await api<WeatherTelemetry>('/admin/world-concept', {
        method: 'PUT',
        body: { townConcept: 'christmas', triggerSanta: true },
      });
      acceptWorldWeather(updated);
      setStatus('🎅 Ông Già Noel & đàn tuần lộc đang bay qua bầu trời thị trấn cho mọi người chơi!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gọi Ông Già Noel bay lúc này');
    } finally {
      setBusy(null);
    }
  };

  const isDark = theme === 'dark';

  return (
    <section
      aria-label="Concept Trang Trí Thị Trấn Giáng Sinh (Noel)"
      style={{
        padding: compact ? '14px 16px' : '16px 18px',
        borderRadius: 14,
        marginBottom: compact ? 0 : 18,
        background: isDark
          ? isChristmas
            ? 'linear-gradient(135deg, rgba(153, 27, 27, 0.34) 0%, rgba(15, 76, 58, 0.32) 100%)'
            : 'rgba(255, 255, 255, 0.04)'
          : isChristmas
            ? 'linear-gradient(135deg, #fff5f5 0%, #f0fdf4 100%)'
            : '#f8fafc',
        border: isDark
          ? isChristmas
            ? '1px solid rgba(251, 191, 36, 0.45)'
            : '1px solid rgba(255, 255, 255, 0.12)'
          : isChristmas
            ? '1.5px solid #dc2626'
            : '1px solid #cbd5e1',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ minWidth: 220, flex: '1 1 260px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              aria-hidden="true"
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: isChristmas ? '#dc2626' : '#64748b',
                color: '#fef08a',
              }}
            >
              <TreePine size={16} />
            </span>
            <strong
              style={{
                fontSize: compact ? 14 : 15,
                fontWeight: 800,
                color: isDark ? '#f8fafc' : '#0f172a',
              }}
            >
              Concept Trang Trí Thị Trấn — Giáng Sinh (Noel)
            </strong>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: '2px 9px',
                borderRadius: 999,
                background: isChristmas
                  ? isDark
                    ? 'rgba(34, 197, 94, 0.25)'
                    : '#dcfce7'
                  : isDark
                    ? 'rgba(148, 163, 184, 0.2)'
                    : '#e2e8f0',
                color: isChristmas ? (isDark ? '#4ade80' : '#15803d') : isDark ? '#cbd5e1' : '#475569',
                border: `1px solid ${isChristmas ? '#22c55e' : '#94a3b8'}`,
              }}
            >
              {isChristmas ? 'ĐANG BẬT · NOEL TOÀN MAP' : 'ĐANG TẮT · MAP THƯỜNG'}
            </span>
          </div>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: 12,
              lineHeight: 1.45,
              color: isDark ? '#cbd5e1' : '#475569',
            }}
          >
            Phủ tuyết &amp; đèn nhấp nháy toàn bộ 11 công trình, Cây Thông khổng lồ Quảng Trường, người tuyết,
            kẹo gậy, hiệu ứng tuyết rơi 3 lớp và Ông Già Noel cưỡi tuần lộc thả quà trên bầu trời.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            role="switch"
            aria-checked={isChristmas}
            disabled={busy !== null}
            onClick={() => void handleToggle()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 14px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 800,
              cursor: busy ? 'wait' : 'pointer',
              border: isChristmas ? '1px solid #ef4444' : '1px solid #16a34a',
              background: isChristmas
                ? 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)'
                : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              color: '#ffffff',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)',
            }}
          >
            <Snowflake size={15} />
            {busy === 'toggle' ? 'Đang đồng bộ...' : isChristmas ? 'Tắt Concept Noel' : 'Bật Concept Noel'}
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleCallSanta()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '8px 14px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 800,
              cursor: busy ? 'wait' : 'pointer',
              border: '1px solid #eab308',
              background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
              color: '#fffbeb',
              boxShadow: '0 4px 12px rgba(180, 83, 9, 0.28)',
            }}
          >
            {busy === 'santa' ? 'Đang gọi...' : '🎅 Gọi Ông Già Noel bay ngay!'}
          </button>
        </div>
      </div>

      {status && (
        <p
          role="status"
          style={{
            margin: '8px 0 0',
            fontSize: 12,
            fontWeight: 600,
            color: isDark ? '#86efac' : '#15803d',
          }}
        >
          ✓ {status}
        </p>
      )}
      {error && (
        <p style={{ margin: '8px 0 0', fontSize: 12, fontWeight: 600, color: '#ef4444' }}>⚠️ {error}</p>
      )}
    </section>
  );
}

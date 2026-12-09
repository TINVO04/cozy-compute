import { useState } from 'react';
import { Bug, LogOut, Play, RotateCcw } from 'lucide-react';
import { HORROR_SCARES, type HorrorVisualPreset } from '@cozy/game-data';

export function PauseMenuModal({
  canPauseWorld,
  pauseRemainingMs,
  visualPreset,
  onVisualPresetChange,
  reducedFlashing,
  onReducedFlashingChange,
  sensitivity,
  onSensitivityChange,
  volume,
  onVolumeChange,
  isAdmin,
  onTriggerScare,
  onUnstuck,
  onResume,
  onExitTown,
}: {
  canPauseWorld: boolean;
  pauseRemainingMs: number;
  visualPreset: HorrorVisualPreset;
  onVisualPresetChange: (p: HorrorVisualPreset) => void;
  reducedFlashing: boolean;
  onReducedFlashingChange: (v: boolean) => void;
  sensitivity: number;
  onSensitivityChange: (v: number) => void;
  volume: number;
  onVolumeChange: (v: number) => void;
  isAdmin: boolean;
  onTriggerScare: (scareId: string) => void;
  onUnstuck: () => void;
  onResume: () => void;
  onExitTown: () => void;
}) {
  const [confirmExit, setConfirmExit] = useState(false);
  const [selectedScare, setSelectedScare] = useState<string>(HORROR_SCARES[0]?.id ?? 'corner_peek');
  const remSec = Math.max(0, Math.ceil(pauseRemainingMs / 1000));

  return (
    <div className="horror-backdrop" role="dialog" aria-modal="true" aria-label="Menu tạm dừng Ca Đêm">
      <div className="horror-card horror-card--compact">
        <h2 style={{ margin: '0 0 4px', fontSize: '1.35rem' }}>
          {canPauseWorld ? 'Tạm Dừng — Ca Đêm' : 'Cài Đặt — Ca Đêm Co-op'}
        </h2>
        <div
          style={{
            fontSize: '0.78rem',
            color: canPauseWorld ? '#94a3b8' : '#fca5a5',
            marginBottom: 14,
          }}
        >
          {canPauseWorld
            ? `Thời gian tạm dừng còn lại trong lượt: ${Math.floor(remSec / 60)}p ${remSec % 60}s`
            : '⚠️ Chế độ Co-op: Thế giới & quái vật vẫn tiếp tục di chuyển khi mở menu!'}
        </div>

        <div className="horror-section" style={{ marginBottom: 14 }}>
          <div className="horror-toggle-row">
            <span>Phong cách hình ảnh</span>
            <div className="horror-seg">
              <button
                type="button"
                className={visualPreset === 'realistic' ? 'active' : ''}
                onClick={() => onVisualPresetChange('realistic')}
              >
                Hiện thực tối
              </button>
              <button
                type="button"
                className={visualPreset === 'ps1' ? 'active' : ''}
                onClick={() => onVisualPresetChange('ps1')}
              >
                PS1 Retro
              </button>
            </div>
          </div>

          <div className="horror-toggle-row">
            <span>Giảm chớp nháy</span>
            <input
              type="checkbox"
              checked={reducedFlashing}
              onChange={(e) => onReducedFlashingChange(e.target.checked)}
            />
          </div>

          <div className="horror-toggle-row">
            <span>Độ nhạy chuột ({sensitivity.toFixed(1)}x)</span>
            <input
              type="range"
              min="0.4"
              max="2.2"
              step="0.1"
              value={sensitivity}
              className="horror-slider"
              onChange={(e) => onSensitivityChange(Number(e.target.value))}
            />
          </div>

          <div className="horror-toggle-row">
            <span>Âm lượng kinh dị ({Math.round(volume * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              className="horror-slider"
              onChange={(e) => onVolumeChange(Number(e.target.value))}
            />
          </div>
        </div>

        {isAdmin ? (
          <div className="horror-section" style={{ marginBottom: 14 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Bug size={13} /> Admin Scare Tester
            </h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                value={selectedScare}
                onChange={(e) => setSelectedScare(e.target.value)}
                style={{
                  flex: 1,
                  background: '#020617',
                  color: '#e2e8f0',
                  border: '1px solid rgba(148,163,184,0.3)',
                  borderRadius: 6,
                  padding: '6px 8px',
                  fontSize: '0.8rem',
                }}
              >
                {HORROR_SCARES.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.tier}] {s.id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="horror-btn"
                style={{ padding: '6px 12px' }}
                onClick={() => {
                  onResume();
                  onTriggerScare(selectedScare);
                }}
              >
                Kích hoạt
              </button>
            </div>
          </div>
        ) : null}

        {confirmExit ? (
          <div className="horror-warning-box" style={{ marginBottom: 12 }}>
            <div>
              Bạn chắc chắn muốn rời tòa nhà VietProDev? Lượt chơi hiện tại sẽ hủy và không nhận thưởng.
            </div>
            <div className="horror-btn-row" style={{ marginTop: 8 }}>
              <button type="button" className="horror-btn" onClick={() => setConfirmExit(false)}>
                Hủy
              </button>
              <button type="button" className="horror-btn horror-btn--primary" onClick={onExitTown}>
                Xác nhận thoát về thị trấn
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            <button type="button" className="horror-btn horror-btn--cyan" onClick={onResume}>
              <Play size={15} /> Tiếp tục Ca Đêm
            </button>
            <button
              type="button"
              className="horror-btn"
              onClick={() => {
                onUnstuck();
                onResume();
              }}
            >
              <RotateCcw size={15} /> Thoát kẹt (Về điểm Checkpoint gần nhất)
            </button>
            <button
              type="button"
              className="horror-btn horror-btn--danger"
              onClick={() => setConfirmExit(true)}
            >
              <LogOut size={15} /> Thoát về thị trấn
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

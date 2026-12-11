import React, { useEffect, useState } from 'react';
import {
  DNTU_ACTS,
  DNTU_ALL_ROOM_IDS,
  DNTU_ENDINGS,
  DNTU_EVIDENCE,
  DNTU_ITEMS,
  DNTU_NOTES,
  DNTU_PHONE_MESSAGES,
  DNTU_QUESTS,
  DNTU_ROOM_NAMES_VI,
  DNTU_ROOM_TO_FLOOR,
  getDntuQuest,
  type DntuCampaignOverview,
  type DntuCompleteResponse,
  type DntuDifficulty,
  type DntuFloorId,
  type DntuSaveState,
  type DntuVisualPreset,
} from '@cozy/game-data';
import type { ActiveCutsceneUiState } from '../DntuCutsceneDirector';
import type { DntuHudTelemetry, DntuNpcToast } from '../DntuHorrorEngine';

function formatPlayTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}g ${String(m).padStart(2, '0')}p`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* =========================================================================
 * 1. Title & 3-Slot Save/Load Modal
 * ========================================================================= */
export const DntuTitleSaveModal: React.FC<{
  overview: DntuCampaignOverview;
  storageMode: 'server' | 'local';
  busy: boolean;
  onContinue: (slot: 1 | 2 | 3) => void;
  onNewGame: (slot: 1 | 2 | 3, difficulty: DntuDifficulty) => void;
  onDeleteSlot: (slot: 1 | 2 | 3) => void;
  onExitToTown: () => void;
}> = ({ overview, storageMode, busy, onContinue, onNewGame, onDeleteSlot, onExitToTown }) => {
  const [difficulty, setDifficulty] = useState<DntuDifficulty>('standard');

  return (
    <div className="dntu-title-backdrop">
      <div className="dntu-title-card">
        <div className="dntu-title-head">
          <div className="dntu-kicker">CHIẾN DỊCH KINH DỊ TÂM LÝ 3D · TOÀN KHUÔN VIÊN DNTU</div>
          <h1>HỌC KỲ THỨ 13</h1>
          <p className="dntu-subtitle">
            ĐÊM KHÓA CỔNG ĐẠI HỌC CÔNG NGHỆ ĐỒNG NAI — 7 HỒI · 33 KHU VỰC · 12 MINI-GAME · 3 KẾT CỤC
          </p>
          <div className="dntu-meta-pills">
            <span className="dntu-pill">
              {storageMode === 'server' ? '☁ Đồng bộ PostgreSQL' : '💾 Chế độ Lưu Cục Bộ'}
            </span>
            <span className="dntu-pill">Kết cục đã mở: {overview.unlockedEndings.length}/3</span>
            <div className="dntu-diff-toggle" role="group" aria-label="Chọn độ khó">
              <button
                type="button"
                className={difficulty === 'standard' ? 'active' : ''}
                onClick={() => setDifficulty('standard')}
              >
                Tiêu Chuẩn
              </button>
              <button
                type="button"
                className={difficulty === 'nightmare' ? 'active nightmare' : ''}
                onClick={() => setDifficulty('nightmare')}
              >
                Ác Mộng (+35% Thưởng)
              </button>
            </div>
          </div>
        </div>

        <div className="dntu-slots-grid">
          {overview.saves.map((s) => (
            <div key={s.slot} className={`dntu-slot-card ${s.exists ? 'filled' : 'empty'}`}>
              <div className="dntu-slot-top">
                <strong>Ô Lưu #{s.slot}</strong>
                {s.exists && (
                  <span className={`dntu-badge ${s.difficulty}`}>
                    {s.difficulty === 'nightmare' ? 'Ác Mộng' : 'Tiêu Chuẩn'}
                  </span>
                )}
              </div>
              {s.exists ? (
                <>
                  <div className="dntu-slot-act">
                    {DNTU_ACTS[s.act - 1]?.roman}: {s.questTitle}
                  </div>
                  <div className="dntu-slot-room">{s.roomDisplayName}</div>
                  <div className="dntu-slot-stats">
                    <span>Chứng cứ: {s.evidenceCount}/6</span>
                    <span>Phòng: {s.visitedRoomCount}/33</span>
                    <span>Thời gian: {formatPlayTime(s.playTimeSec)}</span>
                  </div>
                  <div className="dntu-slot-actions">
                    <button
                      type="button"
                      disabled={busy}
                      className="dntu-btn-primary"
                      onClick={() => onContinue(s.slot)}
                    >
                      ▶ Tiếp Tục Chơi
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="dntu-btn-sec"
                      onClick={() => onNewGame(s.slot, difficulty)}
                    >
                      Chơi Mới
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="dntu-btn-ghost"
                      onClick={() => onDeleteSlot(s.slot)}
                      title="Xóa ô lưu"
                    >
                      🗑
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="dntu-slot-empty-text">
                    Ô lưu trống — Bắt đầu hành trình giải mã đêm 22h30 tại Cổng Chính DNTU.
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    className="dntu-btn-primary"
                    onClick={() => onNewGame(s.slot, difficulty)}
                  >
                    + Bắt Đầu Chiến Dịch Mới
                  </button>
                </>
              )}
            </div>
          ))}
        </div>

        <div className="dntu-title-footer">
          <div className="dntu-controls-legend">
            <span>
              <kbd>WASD</kbd> Di chuyển
            </span>
            <span>
              <kbd>E</kbd> Tương tác / Vào tòa nhà / Ẩn nấp
            </span>
            <span>
              <kbd>F</kbd> Đèn pin
            </span>
            <span>
              <kbd>U</kbd> Đèn UV
            </span>
            <span>
              <kbd>P</kbd> Điện thoại DNTU
            </span>
            <span>
              <kbd>Ctrl</kbd> Ngồi khẽ
            </span>
          </div>
          <button type="button" className="dntu-btn-sec" onClick={onExitToTown}>
            ← Quay lại Thị Trấn 2D
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 2. Live Atmospheric HUD + Pause Menu
 * ========================================================================= */
export const DntuHudOverlay: React.FC<{
  telemetry: DntuHudTelemetry;
  saveState: DntuSaveState;
  npcToast: DntuNpcToast | null;
  notice: { text: string; tone: 'info' | 'warn' | 'save' | 'danger' } | null;
  saving: boolean;
  paused: boolean;
  visualPreset: DntuVisualPreset;
  reducedFlashing: boolean;
  muted: boolean;
  onDismissNpc: () => void;
  onOpenPhone: () => void;
  onManualSave: () => void;
  onResume: () => void;
  onToggleVisualPreset: () => void;
  onToggleReducedFlashing: () => void;
  onToggleMuted: () => void;
  onBackToSlots: () => void;
  onExitToTown: () => void;
}> = ({
  telemetry,
  saveState,
  npcToast,
  notice,
  saving,
  paused,
  visualPreset,
  reducedFlashing,
  muted,
  onDismissNpc,
  onOpenPhone,
  onManualSave,
  onResume,
  onToggleVisualPreset,
  onToggleReducedFlashing,
  onToggleMuted,
  onBackToSlots,
  onExitToTown,
}) => {
  const actDef = DNTU_ACTS[saveState.act - 1] ?? DNTU_ACTS[0]!;
  const questDef = getDntuQuest(saveState.questId);
  const cleanNpcLine = npcToast ? npcToast.lineVi.trim().replace(/^[“"']+|[”"']+$/g, '') : '';

  return (
    <div className="dntu-hud-layer">
      {telemetry.hiding && <div className="dntu-hide-slits" aria-hidden="true" />}
      {/* Top-Left Quest & Location */}
      <div className="dntu-hud-topleft">
        <div className="dntu-act-badge">
          <span>{actDef.roman}</span>
          <strong>{actDef.clockLabel}</strong>
          <small>{telemetry.roomNameVi}</small>
        </div>
        <div className="dntu-quest-card">
          <div className="dntu-quest-title">{questDef.title}</div>
          <div className="dntu-quest-obj">{questDef.objectiveVi}</div>
          <div className="dntu-quest-meta">
            <span>
              Chứng cứ: <strong>{saveState.evidenceIds.length}/6</strong>
            </span>
            <span>
              Khám phá: <strong>{saveState.visitedRooms.length}/33</strong>
            </span>
            <span>Thời gian: {formatPlayTime(saveState.playTimeSec)}</span>
          </div>
        </div>
      </div>

      {/* Top-Right Gear & Quick Controls */}
      <div className="dntu-hud-topright">
        <div className="dntu-gear-strip">
          <span className={`dntu-gear-pill ${telemetry.flashlightOn ? 'on' : ''}`}>
            {telemetry.uvMode ? '🟣 Đèn UV [U]' : '🔦 Đèn Pin [F]'} ·{' '}
            {Math.round(telemetry.batteryRatio * 100)}%
          </span>
          {telemetry.hiding && <span className="dntu-gear-pill safe">🛡 Đang ẩn nấp [E]</span>}
          <span className="dntu-gear-pill dim">{telemetry.fps} FPS</span>
        </div>
        <div className="dntu-action-bar">
          <button type="button" className="dntu-hud-btn" onClick={onOpenPhone}>
            📱 Điện thoại [P]
          </button>
          <button type="button" className="dntu-hud-btn" onClick={onManualSave} disabled={saving}>
            {saving ? '⏳ Đang lưu...' : '💾 Lưu ngay'}
          </button>
          <button type="button" className="dntu-hud-btn" onClick={onResume}>
            ⚙ [Esc]
          </button>
        </div>
      </div>

      {/* Center Reticle & Interact Prompt */}
      <div className="dntu-reticle" aria-hidden="true" />
      {telemetry.prompt && !paused && (
        <div className={`dntu-prompt-box ${telemetry.prompt.locked ? 'locked' : ''}`}>
          <span className="dntu-prompt-key">E</span>
          <div>
            <div className="dntu-prompt-label">{telemetry.prompt.labelVi}</div>
            {telemetry.prompt.subVi && <div className="dntu-prompt-sub">{telemetry.prompt.subVi}</div>}
          </div>
        </div>
      )}

      {/* AI Danger Status Banner */}
      {telemetry.aiBannerVi && !paused && <div className="dntu-danger-banner">{telemetry.aiBannerVi}</div>}

      {/* Notice Toast */}
      {notice && <div className={`dntu-notice-toast ${notice.tone}`}>{notice.text}</div>}

      {/* NPC Dialogue Toast */}
      {npcToast && (
        <div className="dntu-npc-dialog" role="status">
          <div className="dntu-npc-dialog-head">
            <strong>{npcToast.name}</strong>
            <span>{npcToast.roleVi}</span>
            <button type="button" onClick={onDismissNpc}>
              ✕
            </button>
          </div>
          <p>“{cleanNpcLine}”</p>
        </div>
      )}

      {/* Pause Modal */}
      {paused && (
        <div className="dntu-modal-backdrop" role="dialog" aria-modal="true" aria-label="Tạm dừng">
          <div className="dntu-pause-card">
            <h2>TẠM DỪNG · HỌC KỲ THỨ 13</h2>
            <p className="dntu-pause-sub">
              {actDef.roman} — {telemetry.roomNameVi}
            </p>
            <div className="dntu-pause-toggles">
              <button type="button" className="dntu-btn-sec" onClick={onToggleVisualPreset}>
                Đồ họa: {visualPreset === 'realistic' ? 'Chân Thực Tối (HD)' : 'PS1 Hoài Cổ (Dither)'}
              </button>
              <button type="button" className="dntu-btn-sec" onClick={onToggleReducedFlashing}>
                Giảm chớp sáng: {reducedFlashing ? 'ĐANG BẬT' : 'Tắt'}
              </button>
              <button type="button" className="dntu-btn-sec" onClick={onToggleMuted}>
                Âm thanh 3D: {muted ? 'Đang tắt tiếng' : 'Đang bật'}
              </button>
            </div>
            <div className="dntu-pause-actions">
              <button type="button" className="dntu-btn-primary" onClick={onResume}>
                ▶ Tiếp Tục Khám Phá
              </button>
              <button type="button" className="dntu-btn-sec" onClick={onManualSave}>
                💾 Lưu Tiến Trình Ngay
              </button>
              <button type="button" className="dntu-btn-sec" onClick={onBackToSlots}>
                📂 Đổi Ô Lưu (Save Slots)
              </button>
              <button type="button" className="dntu-btn-danger" onClick={onExitToTown}>
                ← Rời Về Thị Trấn 2D
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * 3. 5-Tab DNTU Smartphone OS (`[P]` / `[Tab]`)
 * ========================================================================= */
const FLOOR_LABELS: Record<DntuFloorId, string> = {
  'khuon-vien-dntu': 'Khuôn Viên Ngoài Trời (13 Khu)',
  'nt-khu-a': 'Khu A Hiệu Bộ (4 Phòng)',
  'nt-thu-vien-c': 'Thư Viện Trung Tâm C (3 Phòng)',
  'nt-khu-g': 'Trung Tâm Tích Hợp Khu G — 2 Tầng (4 Phòng)',
  'nt-nha-f': 'Nhà F Công Nghệ (4 Phòng)',
  'nt-khoi-b': 'Khối B Khách Sạn 5 Sao (3 Phòng)',
  'nt-ktx-d': 'Ký Túc Xá Khối D — 2 Tầng (2 Phòng)',
};

export const DntuPhoneOverlay: React.FC<{
  saveState: DntuSaveState;
  onClose: () => void;
  onReadNote: (noteId: string) => void;
}> = ({ saveState, onClose, onReadNote }) => {
  const [tab, setTab] = useState<'quests' | 'evidence' | 'sms' | 'map' | 'bag'>('quests');
  const curOrder = getDntuQuest(saveState.questId).order;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Tab') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const unlockedSms = DNTU_PHONE_MESSAGES.filter((m) => m.unlockQuestOrder <= curOrder);

  return (
    <div className="dntu-modal-backdrop" role="dialog" aria-modal="true" aria-label="Điện thoại DNTU OS">
      <div className="dntu-phone-shell">
        <div className="dntu-phone-header">
          <div>
            <strong>DNTU Campus OS · K20</strong>
            <span>{DNTU_ACTS[saveState.act - 1]?.clockLabel} · Sóng nội bộ 13Hz</span>
          </div>
          <button type="button" className="dntu-icon-close" onClick={onClose}>
            ✕ Esc
          </button>
        </div>

        <div className="dntu-phone-tabs">
          <button type="button" className={tab === 'quests' ? 'active' : ''} onClick={() => setTab('quests')}>
            Nhiệm vụ
          </button>
          <button
            type="button"
            className={tab === 'evidence' ? 'active' : ''}
            onClick={() => setTab('evidence')}
          >
            Chứng cứ ({saveState.evidenceIds.length}/6)
          </button>
          <button type="button" className={tab === 'sms' ? 'active' : ''} onClick={() => setTab('sms')}>
            Tin nhắn ({unlockedSms.length})
          </button>
          <button type="button" className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}>
            Bản đồ ({saveState.visitedRooms.length}/33)
          </button>
          <button type="button" className={tab === 'bag' ? 'active' : ''} onClick={() => setTab('bag')}>
            Túi & Hồ sơ
          </button>
        </div>

        <div className="dntu-phone-content">
          {tab === 'quests' && (
            <div className="dntu-phone-list">
              {DNTU_QUESTS.map((q) => {
                const status = q.order < curOrder ? 'done' : q.order === curOrder ? 'active' : 'locked';
                return (
                  <div key={q.id} className={`dntu-phone-item ${status}`}>
                    <div className="dntu-phone-item-title">
                      <span>{status === 'done' ? '✓' : status === 'active' ? '▶' : '🔒'}</span>
                      <strong>
                        Hồi {q.act} · {q.title}
                      </strong>
                    </div>
                    {status !== 'locked' && <p>{q.objectiveVi}</p>}
                    {status === 'active' && <small className="dntu-hint">Gợi ý: {q.hintVi}</small>}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'evidence' && (
            <div className="dntu-phone-list">
              {Object.values(DNTU_EVIDENCE).map((ev) => {
                const has = saveState.evidenceIds.includes(ev.id);
                return (
                  <div key={ev.id} className={`dntu-phone-item ${has ? 'done' : 'locked'}`}>
                    <strong>{has ? ev.title : `Chứng Cứ #${ev.index} · Chưa thu thập`}</strong>
                    <small>{ev.locationLabel}</small>
                    <p>{has ? ev.summary : 'Khám phá phòng mục tiêu để giải mã hồ sơ sự cố 2019.'}</p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'sms' && (
            <div className="dntu-phone-list">
              {unlockedSms.map((m) => (
                <div key={m.id} className={`dntu-sms-bubble ${m.urgent ? 'urgent' : ''}`}>
                  <div className="dntu-sms-head">
                    <strong>{m.sender}</strong>
                    <span>{m.timeLabel}</span>
                  </div>
                  <p>{m.text}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'map' && (
            <div className="dntu-map-groups">
              {(Object.keys(FLOOR_LABELS) as DntuFloorId[]).map((fid) => {
                const rooms = DNTU_ALL_ROOM_IDS.filter((r) => DNTU_ROOM_TO_FLOOR[r] === fid);
                return (
                  <div key={fid} className="dntu-map-group">
                    <h4>{FLOOR_LABELS[fid]}</h4>
                    <div className="dntu-map-chips">
                      {rooms.map((r) => {
                        const visited = saveState.visitedRooms.includes(r);
                        const here = saveState.roomId === r;
                        return (
                          <span
                            key={r}
                            className={`dntu-map-chip ${here ? 'here' : visited ? 'visited' : ''}`}
                          >
                            {here ? '📍 ' : visited ? '✓ ' : ''}
                            {DNTU_ROOM_NAMES_VI[r]}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'bag' && (
            <div className="dntu-phone-list">
              <h4>Vật phẩm đang mang ({saveState.inventory.length})</h4>
              {saveState.inventory.length === 0 && <p className="dntu-muted">Chưa có vật phẩm nào.</p>}
              {saveState.inventory.map((id) => {
                const item = DNTU_ITEMS[id];
                if (!item) return null;
                return (
                  <div key={id} className="dntu-phone-item done">
                    <strong>
                      {item.icon} {item.name}
                    </strong>
                    <p>{item.description}</p>
                  </div>
                );
              })}
              <h4>
                Tài liệu & Ghi chép ({saveState.collectedNotes.length}/{Object.keys(DNTU_NOTES).length})
              </h4>
              {saveState.collectedNotes.map((nid) => {
                const n = DNTU_NOTES[nid];
                if (!n) return null;
                return (
                  <button
                    key={nid}
                    type="button"
                    className="dntu-note-row-btn"
                    onClick={() => onReadNote(nid)}
                  >
                    <strong>📄 {n.title}</strong>
                    <small>
                      {n.dateLabel} · {n.locationLabel}
                    </small>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 4. Cinematic Cutscene Overlay (Letterbox + Flashback MP4 + Moral Choice)
 * ========================================================================= */
export const DntuCutsceneOverlay: React.FC<{
  cutscene: ActiveCutsceneUiState;
  evidenceCount: number;
  onAdvance: () => void;
  onSkip: () => void;
  onPickEnding: (endingId: 'burn_ledger' | 'proctor_13') => void;
}> = ({ cutscene, evidenceCount, onAdvance, onSkip, onPickEnding }) => {
  const canBurn = evidenceCount >= 6;
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    setVideoReady(false);
  }, [cutscene.videoUrl]);

  return (
    <div className="dntu-cutscene-layer">
      <div className="dntu-letterbox top">
        <span className="dntu-cs-title">{cutscene.titleVi}</span>
        {!cutscene.awaitingMoralChoice && (
          <button type="button" className="dntu-cs-skip" onClick={onSkip}>
            Bỏ qua [Esc]
          </button>
        )}
      </div>

      {cutscene.videoUrl && (
        <div
          className={`dntu-cs-video-wrap ${cutscene.beatIndex !== 1 ? 'pip' : ''} ${videoReady ? 'ready' : 'loading'}`}
        >
          <div className="dntu-cs-video-frame">
            <div className="dntu-cs-video-rec">
              <span className="dntu-cs-rec-dot" />
              <span>REC · BĂNG GHI HÌNH HỒI ỨC K17 (24 FPS)</span>
            </div>
            <video
              key={cutscene.videoUrl}
              src={cutscene.videoUrl}
              autoPlay
              loop
              playsInline
              muted
              onLoadedData={() => setVideoReady(true)}
              className="dntu-cs-video"
            />
          </div>
        </div>
      )}

      {cutscene.awaitingMoralChoice && cutscene.moralChoice ? (
        <div className="dntu-moral-modal" role="dialog" aria-modal="true">
          <h3>{cutscene.moralChoice.promptVi}</h3>
          <div className="dntu-moral-grid">
            <button
              type="button"
              disabled={!canBurn}
              className={`dntu-moral-btn true-end ${!canBurn ? 'disabled' : ''}`}
              onClick={() => onPickEnding('burn_ledger')}
            >
              <strong>{cutscene.moralChoice.optionA.labelVi}</strong>
              <span>{cutscene.moralChoice.optionA.subVi}</span>
              <small>
                {canBurn
                  ? '✓ Đủ 6/6 Chứng cứ — Mở Kết Cục Thật (Ending A)'
                  : `🔒 Cần đủ 6/6 Chứng cứ (hiện có ${evidenceCount}/6)`}
              </small>
            </button>
            <button
              type="button"
              className="dntu-moral-btn dark-end"
              onClick={() => onPickEnding('proctor_13')}
            >
              <strong>{cutscene.moralChoice.optionB.labelVi}</strong>
              <span>{cutscene.moralChoice.optionB.subVi}</span>
              <small>Kết Cục Ẩn Đen Tối (Ending C)</small>
            </button>
          </div>
        </div>
      ) : (
        <div className="dntu-letterbox bottom" onClick={onAdvance}>
          <div className="dntu-cs-sub-wrap">
            {cutscene.speaker && <div className="dntu-cs-speaker">{cutscene.speaker}</div>}
            <p className="dntu-cs-line">{cutscene.lineVi}</p>
            <div className="dntu-cs-footer">
              <span>
                Cảnh {cutscene.beatIndex + 1}/{cutscene.totalBeats}
              </span>
              <span>Nhấn [Space] hoặc Click để tiếp tục ▸</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * 5. Branching Ending Screen & Note Reader
 * ========================================================================= */
export const DntuEndingOverlay: React.FC<{
  result: DntuCompleteResponse;
  onReplay: () => void;
  onExitToTown: () => void;
}> = ({ result, onReplay, onExitToTown }) => {
  const def = DNTU_ENDINGS[result.endingId];
  return (
    <div className="dntu-title-backdrop">
      <div className="dntu-ending-card">
        <div className="dntu-kicker">KẾT CỤC {def.code} · HỌC KỲ THỨ 13</div>
        <h1>{def.title}</h1>
        <p className="dntu-subtitle">{def.subtitle}</p>
        <div className="dntu-ending-lines">
          {def.epilogueLines.map((ln, i) => (
            <p key={i}>{ln}</p>
          ))}
        </div>
        <div className="dntu-ending-stats">
          <div>
            <span>Thời gian phá đảo</span>
            <strong>{formatPlayTime(result.playTimeSec)}</strong>
          </div>
          <div>
            <span>Chứng cứ thu thập</span>
            <strong>{result.evidenceCount}/6</strong>
          </div>
          <div>
            <span>Khu vực đã đi qua</span>
            <strong>{result.visitedRoomCount}/33</strong>
          </div>
          <div>
            <span>Số lần bị bắt</span>
            <strong>{result.caughtCount}</strong>
          </div>
        </div>
        <div className="dntu-ending-reward">
          <span>
            🏆 Danh hiệu: <strong>{result.rewardTitle}</strong>
          </span>
          <span>
            🪙 +{result.coinAwarded} Xu · ⭐ +{result.fameAwarded} Danh vọng
          </span>
        </div>
        <div className="dntu-mg-btn-row">
          <button type="button" className="dntu-btn-primary" onClick={onReplay}>
            📂 Về Màn Hình Ô Lưu (Chơi Kết Cục Khác)
          </button>
          <button type="button" className="dntu-btn-sec" onClick={onExitToTown}>
            ← Quay lại Thị Trấn 2D
          </button>
        </div>
      </div>
    </div>
  );
};

export const DntuNoteModal: React.FC<{ noteId: string; onClose: () => void }> = ({ noteId, onClose }) => {
  const note = DNTU_NOTES[noteId];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!note) return null;
  return (
    <div className="dntu-modal-backdrop" role="dialog" aria-modal="true" aria-label={note.title}>
      <div className="dntu-note-paper">
        <div className="dntu-mg-header">
          <div>
            <div className="dntu-mg-kicker">
              {note.dateLabel} · {note.locationLabel}
            </div>
            <h2>{note.title}</h2>
          </div>
          <button type="button" className="dntu-icon-close" onClick={onClose}>
            ✕ Esc
          </button>
        </div>
        <div className="dntu-note-body">
          {note.bodyLines.map((ln, idx) => (
            <p key={idx}>{ln}</p>
          ))}
        </div>
      </div>
    </div>
  );
};

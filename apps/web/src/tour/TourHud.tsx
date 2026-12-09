import { useEffect } from 'react';
import type { RoomStatus, TourManifest, TourTelemetry } from './tour-types';

export interface TourHudProps {
  manifest: TourManifest;
  telemetry: TourTelemetry;
  showWelcome: boolean;
  menuOpen: boolean;
  debugMode: boolean;
  floorLoading: boolean;
  backLabel: string;
  onStartTour: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onSelectRoom: (floorId: string, roomId: string) => void;
  onBackToGame: () => void;
}

function statusLabel(status: RoomStatus | null): string {
  switch (status) {
    case 'done':
      return 'Đủ ảnh';
    case 'partial':
      return 'Một phần ảnh';
    case 'missing':
      return 'Thiếu ảnh';
    default:
      return '';
  }
}

export function TourHud({
  manifest,
  telemetry,
  showWelcome,
  menuOpen,
  debugMode,
  floorLoading,
  backLabel,
  onStartTour,
  onToggleMenu,
  onCloseMenu,
  onSelectRoom,
  onBackToGame,
}: TourHudProps) {
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onCloseMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, onCloseMenu]);

  return (
    <>
      {/* Top Bar: Current Floor & Room badge + Actions */}
      <header className="tour-topbar">
        <div className="tour-location-badge" data-testid="tour-location-badge">
          <div className="tour-location-meta">
            <span>{telemetry.currentFloorName}</span>
            <span className="tour-folder-pill">{telemetry.currentFloorFolder}</span>
            {telemetry.currentRoomFolder && telemetry.currentRoomFolder !== telemetry.currentFloorFolder && (
              <span className="tour-folder-pill">{telemetry.currentRoomFolder}</span>
            )}
          </div>
          <div className="tour-location-title">
            <span>{telemetry.currentRoomName}</span>
            {telemetry.currentRoomStatus && telemetry.currentRoomStatus !== 'done' && (
              <span className={`tour-status-chip tour-status-chip--${telemetry.currentRoomStatus}`}>
                {statusLabel(telemetry.currentRoomStatus)}
              </span>
            )}
          </div>
        </div>

        <div className="tour-actions">
          <button type="button" className="tour-btn" data-testid="tour-open-menu-btn" onClick={onToggleMenu}>
            <span>Chọn tầng / phòng</span>
            <span className="tour-kbd">M</span>
          </button>
          <button type="button" className="tour-btn" data-testid="tour-back-btn" onClick={onBackToGame}>
            {backLabel}
          </button>
        </div>
      </header>

      {/* Subtle floor loading indicator */}
      {floorLoading && (
        <div className="tour-floor-toast" role="status" aria-live="polite">
          Đang tải không gian tầng...
        </div>
      )}

      {/* Center reticle when PointerLock is active */}
      {telemetry.pointerLocked && !menuOpen && !showWelcome && (
        <div className="tour-reticle" aria-hidden="true" />
      )}

      {/* Pre-click Vietnamese keyboard instruction overlay */}
      {showWelcome && !menuOpen && (
        <div className="tour-welcome-backdrop" data-testid="tour-welcome-overlay" onClick={onStartTour}>
          <div
            className="tour-welcome-card"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <div className="tour-welcome-eyebrow">Tham quan 3D</div>
            <h1 className="tour-welcome-title">{manifest.buildingName}</h1>
            <p className="tour-welcome-subtitle">
              Khám phá không gian thực tế qua ảnh chụp từng tầng và từng phòng.
            </p>

            <div className="tour-keys-grid">
              <div className="tour-key-row">
                <span>Di chuyển</span>
                <span className="tour-kbd">WASD / ↑↓←→</span>
              </div>
              <div className="tour-key-row">
                <span>Đi nhanh</span>
                <span className="tour-kbd">Shift</span>
              </div>
              <div className="tour-key-row">
                <span>Nhìn xung quanh</span>
                <span className="tour-kbd">Chuột</span>
              </div>
              <div className="tour-key-row">
                <span>Chọn tầng / phòng</span>
                <span className="tour-kbd">M</span>
              </div>
              <div className="tour-key-row">
                <span>Thoát khóa chuột</span>
                <span className="tour-kbd">Esc</span>
              </div>
            </div>

            <button
              type="button"
              className="tour-btn tour-btn--primary tour-start-btn"
              data-testid="tour-start-btn"
              onClick={onStartTour}
            >
              Click để bắt đầu tham quan
            </button>
          </div>
        </div>
      )}

      {/* Non-intrusive bottom hint when unlocked after starting */}
      {!showWelcome && !menuOpen && !telemetry.pointerLocked && (
        <div className="tour-bottom-hint">
          <span>Nhấn vào khung hình để khóa chuột</span>
          <span>•</span>
          <span>WASD / Mũi tên: Di chuyển</span>
          <span>•</span>
          <span>Shift: Đi nhanh</span>
          <span>•</span>
          <span>M: Chọn tầng/phòng</span>
        </div>
      )}

      {/* Quick Floor & Room Selector Drawer */}
      {menuOpen && (
        <div className="tour-drawer-backdrop" data-testid="tour-room-drawer" onClick={onCloseMenu}>
          <aside className="tour-drawer" aria-label="Chọn tầng và phòng" onClick={(e) => e.stopPropagation()}>
            <div className="tour-drawer-header">
              <h2 className="tour-drawer-title">Chọn tầng &amp; phòng</h2>
              <button
                type="button"
                className="tour-btn"
                data-testid="tour-close-menu-btn"
                onClick={onCloseMenu}
              >
                Đóng <span className="tour-kbd">Esc</span>
              </button>
            </div>

            <div className="tour-drawer-body">
              {manifest.floors.map((floor) => (
                <section key={floor.id} className="tour-floor-group">
                  <div className="tour-floor-header">
                    <span className="tour-floor-name">{floor.displayName}</span>
                    <span className="tour-folder-pill">{floor.folderName}</span>
                  </div>
                  <div className="tour-room-list">
                    {floor.rooms.map((room) => {
                      const isActive =
                        telemetry.currentFloorId === floor.id && telemetry.currentRoomId === room.id;
                      return (
                        <button
                          key={`${floor.id}:${room.id}`}
                          type="button"
                          className={`tour-room-item${isActive ? ' tour-room-item--active' : ''}`}
                          data-testid={`tour-room-btn-${floor.id}-${room.id}`}
                          onClick={() => onSelectRoom(floor.id, room.id)}
                        >
                          <div className="tour-room-item-top">
                            <span className="tour-room-item-name">{room.displayName}</span>
                            <span className={`tour-status-chip tour-status-chip--${room.status}`}>
                              {statusLabel(room.status)}
                            </span>
                          </div>
                          <div className="tour-room-item-meta">
                            <span className="tour-folder-pill">{room.folderName}</span>
                            {room.statusNote && <span>{room.statusNote}</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* ?debug=1 Live Performance & Telemetry HUD */}
      {debugMode && (
        <div className="tour-debug-panel" data-testid="tour-debug-hud">
          <div className="tour-debug-row">
            <span>FPS</span>
            <span className={telemetry.fps >= 30 ? 'tour-debug-ok' : 'tour-debug-warn'}>{telemetry.fps}</span>
          </div>
          <div className="tour-debug-row">
            <span>Draw calls</span>
            <span className={telemetry.drawCalls < 100 ? 'tour-debug-ok' : 'tour-debug-warn'}>
              {telemetry.drawCalls} / 100
            </span>
          </div>
          <div className="tour-debug-row">
            <span>Triangles</span>
            <span className={telemetry.triangles < 100_000 ? 'tour-debug-ok' : 'tour-debug-warn'}>
              {telemetry.triangles.toLocaleString('en-US')}
            </span>
          </div>
          <div className="tour-debug-row">
            <span>Textures / Geo</span>
            <span>
              {telemetry.textures} / {telemetry.geometries}
            </span>
          </div>
          <div className="tour-debug-row">
            <span>Loaded floors</span>
            <span>{telemetry.loadedFloors.join(', ') || '—'}</span>
          </div>
          <div className="tour-debug-row">
            <span>Pos (m)</span>
            <span>
              {telemetry.playerPos.x.toFixed(2)}, {telemetry.playerPos.y.toFixed(2)},{' '}
              {telemetry.playerPos.z.toFixed(2)}
            </span>
          </div>
          <div className="tour-debug-row">
            <span>Yaw / Pitch</span>
            <span>
              {telemetry.cameraYaw.toFixed(2)} / {telemetry.cameraPitch.toFixed(2)}
            </span>
          </div>
        </div>
      )}
    </>
  );
}

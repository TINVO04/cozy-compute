import { useEffect, useMemo, useRef } from 'react';
import type { RoomStatus, TourFloorSpec, TourManifest, TourTelemetry } from './tour-types';

export interface TourFloorGroupSection {
  groupLabel: string | null;
  floors: TourFloorSpec[];
}

/**
 * Groups manifest floors by `groupLabel` in encounter order.
 * If no floor specifies `groupLabel` (e.g. VietProDev `/tour`), returns one ungrouped section.
 */
export function groupTourFloors(floors: readonly TourFloorSpec[]): TourFloorGroupSection[] {
  const hasAnyGroup = floors.some((f) => Boolean(f.groupLabel));
  if (!hasAnyGroup) {
    return [{ groupLabel: null, floors: [...floors] }];
  }
  const sections: TourFloorGroupSection[] = [];
  const byLabel = new Map<string, TourFloorGroupSection>();
  for (const floor of floors) {
    const key = floor.groupLabel ?? '';
    let section = byLabel.get(key);
    if (!section) {
      section = { groupLabel: floor.groupLabel ?? null, floors: [] };
      byLabel.set(key, section);
      sections.push(section);
    }
    section.floors.push(floor);
  }
  return sections;
}

export interface TourHudProps {
  manifest: TourManifest;
  telemetry: TourTelemetry;
  showWelcome: boolean;
  menuOpen: boolean;
  debugMode: boolean;
  floorLoading: boolean;
  transitionLabel: string | null;
  touchControlsActive: boolean;
  backLabel: string;
  onStartTour: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onSelectRoom: (floorId: string, roomId: string) => void;
  onSelectFloor: (floorId: string) => void;
  onTriggerPortal: () => void;
  onExitToCampus?: () => void;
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
  transitionLabel,
  touchControlsActive,
  backLabel,
  onStartTour,
  onToggleMenu,
  onCloseMenu,
  onSelectRoom,
  onSelectFloor,
  onTriggerPortal,
  onExitToCampus,
  onBackToGame,
}: TourHudProps) {
  const lastTransitionLabelRef = useRef<string>('');
  if (transitionLabel) {
    lastTransitionLabelRef.current = transitionLabel;
  }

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

  const floorSections = useMemo(() => groupTourFloors(manifest.floors), [manifest.floors]);
  const hasInteractivePortals = useMemo(
    () =>
      manifest.floors.some(
        (f) => Boolean(f.dataUrl) || Boolean(f.portals?.some((p) => p.interactionMode === 'interact')),
      ),
    [manifest.floors],
  );

  const menuLabel = manifest.menuButtonLabel ?? 'Chọn tầng / phòng';
  const welcomeSubtitle =
    manifest.subtitle ?? 'Khám phá không gian thực tế qua ảnh chụp từng tầng và từng phòng.';
  const showInteractPrompt = Boolean(telemetry.activePortal && !showWelcome && !menuOpen && !transitionLabel);
  const activeFloorSpec = useMemo(
    () => manifest.floors.find((f) => f.id === telemetry.currentFloorId),
    [manifest.floors, telemetry.currentFloorId],
  );
  const showQuickExitToCampus = Boolean(
    onExitToCampus && activeFloorSpec?.dataUrl && telemetry.currentFloorId !== manifest.defaultFloorId,
  );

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
          {showQuickExitToCampus && (
            <button
              type="button"
              className="tour-btn tour-btn--primary"
              data-testid="tour-exit-campus-btn"
              onClick={onExitToCampus}
            >
              Ra sân trường
            </button>
          )}
          <button type="button" className="tour-btn" data-testid="tour-open-menu-btn" onClick={onToggleMenu}>
            <span>{menuLabel}</span>
            <span className="tour-kbd">M</span>
          </button>
          <button type="button" className="tour-btn" data-testid="tour-back-btn" onClick={onBackToGame}>
            {backLabel}
          </button>
        </div>
      </header>

      {/* Subtle floor loading indicator */}
      {floorLoading && !transitionLabel && (
        <div className="tour-floor-toast" role="status" aria-live="polite">
          Đang tải không gian tầng...
        </div>
      )}

      {/* Smooth 160ms crossfade transition overlay when entering/exiting a building */}
      <div
        className={`tour-transition-overlay${transitionLabel ? ' tour-transition-overlay--visible' : ''}`}
        data-testid="tour-transition-overlay"
        aria-hidden={!transitionLabel}
        role="status"
        aria-live="polite"
      >
        <div className="tour-transition-pill">
          <span className="tour-transition-dot" aria-hidden="true" />
          <span>{transitionLabel ?? lastTransitionLabelRef.current}</span>
        </div>
      </div>

      {/* Floating interactive doorway prompt pill ([E] on Desktop, tappable on Mobile) */}
      {showInteractPrompt && telemetry.activePortal && (
        <button
          type="button"
          className={`tour-interact-prompt${!telemetry.pointerLocked && !touchControlsActive ? ' tour-interact-prompt--above-hint' : ''}`}
          data-testid="tour-interact-prompt"
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onTriggerPortal();
          }}
        >
          {!touchControlsActive && <span className="tour-kbd tour-interact-kbd">E</span>}
          <span className="tour-interact-label">{telemetry.activePortal.promptText}</span>
        </button>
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
            <p className="tour-welcome-subtitle">{welcomeSubtitle}</p>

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
                <span>{menuLabel}</span>
                <span className="tour-kbd">M</span>
              </div>
              {hasInteractivePortals && (
                <div className="tour-key-row">
                  <span>Vào / ra tòa nhà</span>
                  <span className="tour-kbd">E</span>
                </div>
              )}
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
          {hasInteractivePortals && (
            <>
              <span>•</span>
              <span>E: Vào / ra tòa nhà</span>
            </>
          )}
          <span>•</span>
          <span>M: {menuLabel}</span>
        </div>
      )}

      {/* Quick Floor & Room Selector Drawer */}
      {menuOpen && (
        <div className="tour-drawer-backdrop" data-testid="tour-room-drawer" onClick={onCloseMenu}>
          <aside className="tour-drawer" aria-label="Chọn tầng và phòng" onClick={(e) => e.stopPropagation()}>
            <div className="tour-drawer-header">
              <h2 className="tour-drawer-title">{menuLabel}</h2>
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
              {floorSections.map((section, sectionIdx) => {
                const sectionRoomCount = section.floors.reduce((sum, fl) => sum + fl.rooms.length, 0);
                return (
                  <div
                    key={section.groupLabel ?? `ungrouped-${sectionIdx}`}
                    className="tour-drawer-section"
                    data-testid={section.groupLabel ? `tour-drawer-group-${sectionIdx}` : undefined}
                  >
                    {section.groupLabel && (
                      <div className="tour-drawer-group-header">
                        <span className="tour-drawer-group-title">{section.groupLabel}</span>
                        {section.floors.length > 1 && (
                          <span className="tour-drawer-group-count">
                            {section.floors.length} tòa · {sectionRoomCount} phòng
                          </span>
                        )}
                      </div>
                    )}

                    {section.floors.map((floor) => (
                      <section key={floor.id} className="tour-floor-group">
                        <div className="tour-floor-header">
                          <span className="tour-floor-name">{floor.displayName}</span>
                          <span className="tour-folder-pill">{floor.folderName}</span>
                        </div>
                        <div className="tour-room-list">
                          {floor.rooms.length > 0 ? (
                            floor.rooms.map((room) => {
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
                                    {(!section.groupLabel || room.status !== 'done') && (
                                      <span className={`tour-status-chip tour-status-chip--${room.status}`}>
                                        {statusLabel(room.status)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="tour-room-item-meta">
                                    <span className="tour-folder-pill">{room.folderName}</span>
                                    {room.statusNote && <span>{room.statusNote}</span>}
                                  </div>
                                </button>
                              );
                            })
                          ) : (
                            <button
                              type="button"
                              className={`tour-room-item${telemetry.currentFloorId === floor.id ? ' tour-room-item--active' : ''}`}
                              data-testid={`tour-floor-btn-${floor.id}`}
                              onClick={() => onSelectFloor(floor.id)}
                            >
                              <div className="tour-room-item-top">
                                <span className="tour-room-item-name">{floor.displayName}</span>
                              </div>
                            </button>
                          )}
                        </div>
                      </section>
                    ))}
                  </div>
                );
              })}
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

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { LandscapeGuard } from '../components/mobile/LandscapeGuard';
import { useDevice } from '../lib/device';
import { appendDevCacheBust } from './FloorBuilder';

const FpsTouchControls = lazy(() => import('../components/mobile/FpsTouchControls'));
import { TourEngine } from './TourEngine';
import { TourHud } from './TourHud';
import { getTourBackLabel, resolveTourManifestUrl } from './tour-bridge';
import {
  parseTourManifest,
  resolveInitialTourTarget,
  type TourManifest,
  type TourTelemetry,
} from './tour-types';
import './tour.css';

function createInitialTelemetry(
  manifest: TourManifest,
  params: { floorId?: string | null; roomId?: string | null },
): TourTelemetry {
  const target = resolveInitialTourTarget(manifest, params);
  const floor = manifest.floors.find((f) => f.id === target.floorId) ?? manifest.floors[0]!;
  const room = target.roomId ? floor.rooms.find((r) => r.id === target.roomId) : floor.rooms[0];
  const spawn = target.spawn;

  return {
    fps: 0,
    drawCalls: 0,
    triangles: 0,
    textures: 0,
    geometries: 0,
    currentFloorId: floor.id,
    currentFloorName: floor.displayName,
    currentFloorFolder: floor.folderName,
    currentRoomId: room?.id ?? null,
    currentRoomName: room?.displayName ?? floor.displayName,
    currentRoomFolder: room?.folderName ?? floor.folderName,
    currentRoomStatus: room?.status ?? null,
    playerPos: { x: spawn.x, y: spawn.y, z: spawn.z },
    cameraYaw: spawn.yaw,
    cameraPitch: spawn.pitch,
    loadedFloors: [],
    pointerLocked: false,
    activePortal: null,
  };
}

export default function TourScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TourEngine | null>(null);

  const [manifest, setManifest] = useState<TourManifest | null>(null);
  const [devCacheBust, setDevCacheBust] = useState<number | undefined>(() =>
    import.meta.env.DEV ? Date.now() : undefined,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [telemetry, setTelemetry] = useState<TourTelemetry | null>(null);
  const [showWelcome, setShowWelcome] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [floorLoading, setFloorLoading] = useState(false);
  const [transitionLabel, setTransitionLabel] = useState<string | null>(null);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);

  const urlParams = useMemo(() => {
    const sp = new URLSearchParams(location.search);
    return {
      debugMode: sp.get('debug') === '1',
      initialRoomId: sp.get('room'),
      initialFloorId: sp.get('floor'),
    };
  }, [location.search]);

  const backLabel = useMemo(() => getTourBackLabel(location.search), [location.search]);
  const manifestUrl = useMemo(
    () => resolveTourManifestUrl(location.pathname, location.search),
    [location.pathname, location.search],
  );

  // Load purely static client-side manifest JSON (zero backend API calls)
  useEffect(() => {
    const controller = new AbortController();
    const bust = import.meta.env.DEV ? Date.now() : undefined;
    setDevCacheBust(bust);
    setLoadError(null);
    setManifest(null);

    const manifestFetchUrl = appendDevCacheBust(manifestUrl, bust);
    const fetchOpts: RequestInit = import.meta.env.DEV
      ? { signal: controller.signal, cache: 'no-store' }
      : { signal: controller.signal };

    fetch(manifestFetchUrl, fetchOpts)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Không tìm thấy dữ liệu tham quan (${res.status}).`);
        }
        const raw: unknown = await res.json();
        const parsed = parseTourManifest(raw);
        if (!controller.signal.aborted) {
          setManifest(parsed);
          setTelemetry(
            createInitialTelemetry(parsed, {
              floorId: urlParams.initialFloorId,
              roomId: urlParams.initialRoomId,
            }),
          );
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Không thể tải dữ liệu tham quan 3D.';
        setLoadError(msg);
      });

    return () => controller.abort();
  }, [manifestUrl, reloadToken, urlParams.initialFloorId, urlParams.initialRoomId]);

  // Mount & cleanly dispose Three.js engine when manifest is ready
  useEffect(() => {
    const container = viewportRef.current;
    if (!manifest || !container) return;

    const engine = new TourEngine(
      container,
      manifest,
      {
        onTelemetry: (next) => {
          setTelemetry(next);
        },
        onPointerLockChange: (locked) => {
          if (locked) {
            setShowWelcome(false);
            setMenuOpen(false);
          }
        },
        onToggleMenu: () => {
          setMenuOpen((prev) => {
            const next = !prev;
            if (next) {
              engine.exitPointerLock();
              setShowWelcome(false);
            }
            return next;
          });
        },
        onFloorLoadingChange: (loading) => {
          setFloorLoading(loading);
        },
        onTransitionChange: (label) => {
          setTransitionLabel(label);
        },
        onProgrammaticNavigate: () => {
          setShowWelcome(false);
          setMenuOpen(false);
        },
      },
      {
        initialFloorId: urlParams.initialFloorId,
        initialRoomId: urlParams.initialRoomId,
        devCacheBust,
      },
    );

    engineRef.current = engine;
    void engine.start();

    return () => {
      engineRef.current = null;
      engine.dispose();
    };
  }, [manifest, devCacheBust, urlParams.initialFloorId, urlParams.initialRoomId]);

  // Disable keyboard movement while room drawer is open
  useEffect(() => {
    engineRef.current?.setInputEnabled(!menuOpen);
  }, [menuOpen]);

  const handleStartTour = useCallback(() => {
    setShowWelcome(false);
    setMenuOpen(false);
    engineRef.current?.requestPointerLock();
  }, []);

  const handleViewportClick = useCallback(() => {
    if (menuOpen || showWelcome) return;
    engineRef.current?.requestPointerLock();
  }, [menuOpen, showWelcome]);

  const handleToggleMenu = useCallback(() => {
    setMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        engineRef.current?.exitPointerLock();
        setShowWelcome(false);
      }
      return next;
    });
  }, []);

  const handleCloseMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  const handleSelectRoom = useCallback((floorId: string, roomId: string) => {
    setMenuOpen(false);
    setShowWelcome(false);
    void engineRef.current?.teleportToRoom(floorId, roomId);
  }, []);

  const handleSelectFloor = useCallback((floorId: string) => {
    setMenuOpen(false);
    setShowWelcome(false);
    void engineRef.current?.teleportToFloor(floorId);
  }, []);

  const handleTriggerPortal = useCallback(() => {
    setShowWelcome(false);
    setMenuOpen(false);
    void engineRef.current?.triggerActivePortal();
  }, []);

  const handleExitToCampus = useCallback(() => {
    setShowWelcome(false);
    setMenuOpen(false);
    void engineRef.current?.exitToDefaultFloor();
  }, []);

  const handleBackToGame = useCallback(() => {
    engineRef.current?.exitPointerLock();
    navigate('/');
  }, [navigate]);

  if (loadError) {
    return (
      <div className="tour-root">
        <div className="tour-center-state">
          <div className="tour-state-card" role="alert">
            <h2>Không thể mở tham quan 3D</h2>
            <p>{loadError}</p>
            <div className="tour-state-actions">
              <button
                type="button"
                className="tour-btn tour-btn--primary"
                onClick={() => setReloadToken((n) => n + 1)}
              >
                Thử lại
              </button>
              <button type="button" className="tour-btn" onClick={handleBackToGame}>
                {backLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!manifest || !telemetry) {
    return (
      <div className="tour-root">
        <div className="tour-center-state">
          <div className="tour-state-card">
            <h2>Đang tải không gian tham quan 3D...</h2>
            <p>Khởi tạo dữ liệu tầng và hình ảnh thực tế.</p>
            <div className="tour-state-actions">
              <button type="button" className="tour-btn" onClick={handleBackToGame}>
                {backLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tour-root" data-testid="tour-screen">
      <div
        ref={viewportRef}
        className={`tour-viewport${telemetry.pointerLocked ? ' tour-viewport--locked' : ''}`}
        onClick={handleViewportClick}
      />

      <TourHud
        manifest={manifest}
        telemetry={telemetry}
        showWelcome={showWelcome}
        menuOpen={menuOpen}
        debugMode={urlParams.debugMode}
        floorLoading={floorLoading}
        transitionLabel={transitionLabel}
        touchControlsActive={touchControlsActive}
        backLabel={backLabel}
        onStartTour={handleStartTour}
        onToggleMenu={handleToggleMenu}
        onCloseMenu={handleCloseMenu}
        onSelectRoom={handleSelectRoom}
        onSelectFloor={handleSelectFloor}
        onTriggerPortal={handleTriggerPortal}
        onExitToCampus={handleExitToCampus}
        onBackToGame={handleBackToGame}
      />

      {touchControlsActive && !showWelcome && !menuOpen ? (
        <Suspense fallback={null}>
          <FpsTouchControls mode="tour" onToggleMenu={handleToggleMenu} />
        </Suspense>
      ) : null}

      <LandscapeGuard />
    </div>
  );
}

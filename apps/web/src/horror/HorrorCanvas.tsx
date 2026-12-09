import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  HorrorCompleteSummary,
  HorrorNotebookEntry,
  HorrorSnapshot,
  HorrorVisualPreset,
} from '@cozy/game-data';
import { net } from '../game/net';
import { qk } from '../lib/queries';
import { useUi } from '../lib/store';
import { HorrorEngine } from './engine';
import { BriefingOverlay } from './hud/BriefingOverlay';
import { CaughtOverlay, EscapeSummaryModal, MobileUnsupportedOverlay } from './hud/EndgameOverlays';
import { HorrorHudOverlay } from './hud/HorrorHudOverlay';
import { KeypadModal } from './hud/KeypadModal';
import { NotebookModal, ReaderModal } from './hud/NotebookModal';
import { PauseMenuModal } from './hud/PauseMenuModal';
import type { InteractionPrompt } from './interaction';
import {
  ColyseusHorrorTransport,
  LocalPreviewHorrorTransport,
  type HorrorCaughtEvent,
  type HorrorKeypadResultEvent,
  type HorrorTransport,
} from './net-horror';
import './horror.css';

function detectUnsupportedMobile(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 768) return true;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const fine = window.matchMedia?.('(pointer: fine)')?.matches ?? false;
  return coarse && !fine;
}

export default function HorrorCanvas({
  displayName,
  isPreview = false,
  coopPreview = false,
  onExitToTown,
}: {
  displayName: string;
  isPreview?: boolean;
  coopPreview?: boolean;
  onExitToTown: () => void;
}) {
  const qc = useQueryClient();
  const globalMuted = useUi((s) => s.muted);
  const defaultReduced = useUi((s) => s.reducedMotion);

  const [isMobile, setIsMobile] = useState(() => detectUnsupportedMobile());
  const [previewCoop, setPreviewCoop] = useState(coopPreview);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<HorrorEngine | null>(null);

  // Wait for active Colyseus 'horror' room unless in standalone preview mode
  const [horrorRoom, setHorrorRoom] = useState(() => (net.room?.name === 'horror' ? net.room : null));

  const [loading, setLoading] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState('Đang chuẩn bị tòa nhà VietProDev...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<HorrorSnapshot | null>(null);
  const [prompt, setPrompt] = useState<InteractionPrompt | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [whisper, setWhisper] = useState<string | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [spectatingName, setSpectatingName] = useState<string | null>(null);

  // Settings (stored locally in state, immediately applied to engine)
  const [visualPreset, setVisualPreset] = useState<HorrorVisualPreset>('realistic');
  const [reducedFlashing, setReducedFlashing] = useState(defaultReduced);
  const [sensitivity, setSensitivity] = useState(1.0);
  const [volume, setVolume] = useState(0.85);
  const [isAdmin, setIsAdmin] = useState(isPreview);

  // Modals / Overlays
  const [pauseOpen, setPauseOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [notebookEntries, setNotebookEntries] = useState<HorrorNotebookEntry[]>([]);
  const [readerEntry, setReaderEntry] = useState<HorrorNotebookEntry | null>(null);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [keypadResult, setKeypadResult] = useState<HorrorKeypadResultEvent | null>(null);
  const [caughtEvent, setCaughtEvent] = useState<HorrorCaughtEvent | null>(null);
  const [escapeSummary, setEscapeSummary] = useState<HorrorCompleteSummary | null>(null);
  const [abandonedReason, setAbandonedReason] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const modalStateRef = useRef({ pauseOpen, notebookOpen, readerEntry, keypadOpen, phase: snapshot?.phase });
  modalStateRef.current = { pauseOpen, notebookOpen, readerEntry, keypadOpen, phase: snapshot?.phase };

  // Monitor viewport resize for mobile guard
  useEffect(() => {
    const onResize = () => setIsMobile(detectUnsupportedMobile());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Subscribe to Colyseus room attachment (also re-check net.room in case it attached before mount effect)
  useEffect(() => {
    if (isPreview) return;
    if (net.room?.name === 'horror') setHorrorRoom(net.room);
    const off = net.onRoom((r) => {
      if (r.name === 'horror') setHorrorRoom(r);
    });
    return () => {
      off();
    };
  }, [isPreview]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3_800);
  }, []);

  useEffect(() => {
    setPreviewCoop(coopPreview);
  }, [coopPreview]);

  const transport: HorrorTransport | null = useMemo(() => {
    if (isPreview) return new LocalPreviewHorrorTransport({ coopPreview: previewCoop });
    if (horrorRoom) return new ColyseusHorrorTransport(horrorRoom);
    return null;
  }, [isPreview, previewCoop, horrorRoom]);

  // Mount & dispose the Three.js HorrorEngine cleanly
  useEffect(() => {
    if (isMobile || !transport || !containerRef.current) return;
    setSnapshot(null);
    setPrompt(null);
    setNotebookEntries([]);
    setCaughtEvent(null);
    setEscapeSummary(null);
    setSpectatingName(null);
    setPauseOpen(false);
    setLoading(true);

    const engine = new HorrorEngine({
      container: containerRef.current,
      transport,
      displayName,
      initialPreset: visualPreset,
      reducedFlashing,
      callbacks: {
        onLoadingChange: (st) => {
          setLoading(st.loading);
          setLoadingMsg(st.message);
          setErrorMsg(st.error);
        },
        onSnapshot: (snap) => {
          setSnapshot(snap);
          if (snap.phase !== 'CAUGHT') setCaughtEvent(null);
          if (snap.sharedNotebook && snap.sharedNotebook.length > 0) {
            setNotebookEntries((prev) => {
              const seen = new Set(prev.map((e) => e.id));
              const added = snap.sharedNotebook.filter((e) => !seen.has(e.id));
              return added.length > 0 ? [...added, ...prev] : prev;
            });
          }
        },
        onPromptChange: (p) => setPrompt(p),
        onToast: showToast,
        onWhisper: (w) => setWhisper(w),
        onPointerLockChange: (locked) => setPointerLocked(locked),
        onPauseToggle: () => {
          const ms = modalStateRef.current;
          if (ms.phase === 'BRIEFING' || ms.phase === 'ESCAPED' || ms.phase === 'CAUGHT') return;
          if (ms.readerEntry) {
            setReaderEntry(null);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
            return;
          }
          if (ms.keypadOpen) {
            setKeypadOpen(false);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
            return;
          }
          if (ms.notebookOpen) {
            setNotebookOpen(false);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
            return;
          }
          setPauseOpen((prev) => {
            const next = !prev;
            engineRef.current?.setPaused(next);
            if (!next) engineRef.current?.resumeGameplay();
            return next;
          });
        },
        onNotebookToggle: () => {
          const ms = modalStateRef.current;
          if (ms.phase === 'BRIEFING' || ms.phase === 'ESCAPED' || ms.phase === 'CAUGHT' || ms.pauseOpen)
            return;
          setNotebookOpen((prev) => {
            const next = !prev;
            engineRef.current?.setInputEnabled(!next);
            if (!next) engineRef.current?.requestPointerLock();
            return next;
          });
        },
        onNotebookEntry: (entry, openReader) => {
          setNotebookEntries((prev) => (prev.some((e) => e.id === entry.id) ? prev : [entry, ...prev]));
          if (openReader) {
            setReaderEntry(entry);
            engineRef.current?.setInputEnabled(false);
          }
        },
        onOpenKeypad: () => {
          setKeypadResult(null);
          setKeypadOpen(true);
          engineRef.current?.setInputEnabled(false);
        },
        onKeypadResult: (res) => {
          setKeypadResult(res);
          if (res.unlocked) {
            window.setTimeout(() => {
              setKeypadOpen(false);
              engineRef.current?.setInputEnabled(true);
              engineRef.current?.requestPointerLock();
            }, 750);
          }
        },
        onCaught: (ev) => {
          setReaderEntry(null);
          setKeypadOpen(false);
          setNotebookOpen(false);
          setPauseOpen(false);
          setCaughtEvent(ev);
        },
        onEscaped: (summary) => {
          setReaderEntry(null);
          setKeypadOpen(false);
          setNotebookOpen(false);
          setPauseOpen(false);
          setEscapeSummary(summary);
          void qc.invalidateQueries({ queryKey: qk.me });
          void qc.invalidateQueries({ queryKey: ['daily'] });
        },
        onAbandoned: (reason) => {
          setAbandonedReason(reason);
        },
        onAdminFlag: (flag) => setIsAdmin(flag),
        onSpectateTargetChange: (name) => setSpectatingName(name),
      },
    });
    engine.setMuted(globalMuted);
    engine.setVolume(volume);
    engine.setMouseSensitivity(sensitivity);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    };
    // Mount once per active room/transport; settings synchronize via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, transport, displayName]);

  // Synchronize live settings with running engine
  useEffect(() => {
    engineRef.current?.setVisualPreset(visualPreset);
  }, [visualPreset]);

  useEffect(() => {
    engineRef.current?.setReducedFlashing(reducedFlashing);
  }, [reducedFlashing]);

  useEffect(() => {
    engineRef.current?.setMouseSensitivity(sensitivity);
  }, [sensitivity]);

  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    engineRef.current?.setMuted(globalMuted);
  }, [globalMuted]);

  // Auto-pause if browser tab loses visibility during Solo gameplay (never pauses Co-op world — Section 23.3)
  useEffect(() => {
    const onVis = () => {
      if (
        document.hidden &&
        snapshot &&
        snapshot.lobby.canPauseWorld &&
        snapshot.phase !== 'BRIEFING' &&
        snapshot.phase !== 'ESCAPED'
      ) {
        setPauseOpen(true);
        engineRef.current?.setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [snapshot]);

  // Close ReaderModal on pressing E
  useEffect(() => {
    if (!readerEntry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyE') {
        e.preventDefault();
        setReaderEntry(null);
        engineRef.current?.setInputEnabled(true);
        engineRef.current?.requestPointerLock();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readerEntry]);

  if (isMobile) {
    return (
      <div className="horror-root">
        <MobileUnsupportedOverlay onReturnTown={onExitToTown} />
      </div>
    );
  }

  const anyModalOpen = Boolean(
    pauseOpen ||
    notebookOpen ||
    readerEntry ||
    keypadOpen ||
    escapeSummary ||
    abandonedReason ||
    snapshot?.phase === 'BRIEFING',
  );

  return (
    <div className="horror-root">
      <div
        ref={containerRef}
        className="horror-canvas-host"
        onClick={() => {
          if (!anyModalOpen && snapshot && snapshot.phase !== 'BRIEFING' && snapshot.phase !== 'CAUGHT') {
            engineRef.current?.requestPointerLock();
          }
        }}
      />

      {loading || (!snapshot && !errorMsg) ? (
        <div className="horror-loading" role="status">
          <div className="horror-spinner" />
          <div className="horror-loading-title">VIETPRODEV — CA ĐÊM (3D)</div>
          <div className="horror-loading-sub">
            {loading ? loadingMsg : 'Đang đồng bộ trạng thái phòng Ca Đêm với máy chủ...'}
          </div>
          {!loading && !snapshot ? (
            <button type="button" className="horror-btn horror-btn--ghost" onClick={onExitToTown}>
              Quay về thị trấn
            </button>
          ) : null}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="horror-loading" role="alert">
          <div className="horror-loading-title" style={{ color: '#f87171' }}>
            Lỗi Đồ Họa 3D
          </div>
          <div className="horror-loading-sub">{errorMsg}</div>
          <button type="button" className="horror-btn horror-btn--cyan" onClick={onExitToTown}>
            Quay về thị trấn
          </button>
        </div>
      ) : null}

      {!loading && !errorMsg && snapshot?.phase === 'BRIEFING' ? (
        <BriefingOverlay
          isPreview={isPreview}
          displayName={displayName}
          snapshot={snapshot}
          visualPreset={visualPreset}
          onVisualPresetChange={setVisualPreset}
          reducedFlashing={reducedFlashing}
          onReducedFlashingChange={setReducedFlashing}
          onToggleReady={(ready) => engineRef.current?.setReady(ready)}
          onSwitchMode={(opts) => {
            if (isPreview) {
              setPreviewCoop(opts.mode === 'coop' || Boolean(opts.lobbyCode || opts.useParty));
              return;
            }
            void net.goHorror(opts);
          }}
          onBegin={() => void engineRef.current?.beginRun()}
          onExit={onExitToTown}
        />
      ) : null}

      <HorrorHudOverlay
        snapshot={snapshot}
        prompt={prompt}
        toast={toast}
        whisper={whisper}
        pointerLocked={pointerLocked}
        anyModalOpen={anyModalOpen}
        spectatingName={spectatingName}
        onRequestLock={() => engineRef.current?.requestPointerLock()}
        onSpectateCycle={(dir) => engineRef.current?.cycleSpectator(dir)}
        onAckUncleCall={() => engineRef.current?.ackUncleCall()}
      />

      {notebookOpen ? (
        <NotebookModal
          entries={notebookEntries}
          snapshot={snapshot}
          onClose={() => {
            setNotebookOpen(false);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
          }}
        />
      ) : null}

      {readerEntry ? (
        <ReaderModal
          entry={readerEntry}
          onClose={() => {
            setReaderEntry(null);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
          }}
        />
      ) : null}

      {keypadOpen ? (
        <KeypadModal
          lockoutRemainingMs={snapshot?.progress.keypadLockoutRemainingMs ?? 0}
          lastResult={keypadResult}
          onBeep={() => engineRef.current?.playUiBeep()}
          onSubmit={(code) => engineRef.current?.submitKeypad(code)}
          onClose={() => {
            setKeypadOpen(false);
            engineRef.current?.setInputEnabled(true);
            engineRef.current?.requestPointerLock();
          }}
        />
      ) : null}

      {pauseOpen ? (
        <PauseMenuModal
          canPauseWorld={snapshot?.lobby.canPauseWorld ?? true}
          pauseRemainingMs={snapshot?.progress.pauseRemainingMs ?? 0}
          visualPreset={visualPreset}
          onVisualPresetChange={setVisualPreset}
          reducedFlashing={reducedFlashing}
          onReducedFlashingChange={setReducedFlashing}
          sensitivity={sensitivity}
          onSensitivityChange={setSensitivity}
          volume={volume}
          onVolumeChange={setVolume}
          isAdmin={isAdmin}
          onTriggerScare={(id) => engineRef.current?.triggerAdminScare(id)}
          onUnstuck={() => engineRef.current?.requestUnstuck()}
          onResume={() => {
            setPauseOpen(false);
            engineRef.current?.resumeGameplay();
          }}
          onExitTown={onExitToTown}
        />
      ) : null}

      {caughtEvent ? <CaughtOverlay event={caughtEvent} /> : null}

      {escapeSummary ? <EscapeSummaryModal summary={escapeSummary} onReturnTown={onExitToTown} /> : null}

      {abandonedReason ? (
        <div className="horror-backdrop" role="alertdialog">
          <div className="horror-card horror-card--compact" style={{ textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px' }}>Lượt chơi đã kết thúc</h2>
            <p className="horror-lead">{abandonedReason}</p>
            <button type="button" className="horror-btn horror-btn--cyan" onClick={onExitToTown}>
              Quay về thị trấn
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

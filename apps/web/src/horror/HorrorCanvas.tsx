import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LandscapeGuard } from '../components/mobile/LandscapeGuard';
import { useDevice } from '../lib/device';
import {
  HORROR_CONFIG,
  type HorrorCompleteSummary,
  type HorrorDoppelgangerTwinSide,
  type HorrorNotebookEntry,
  type HorrorSnapshot,
  type HorrorVisualPreset,
} from '@cozy/game-data';
import { net } from '../game/net';
import { qk } from '../lib/queries';
import { useUi } from '../lib/store';
import { HorrorEngine } from './engine';
import { BriefingOverlay } from './hud/BriefingOverlay';
import { CaughtOverlay, EscapeSummaryModal, MobileUnsupportedOverlay } from './hud/EndgameOverlays';
import { HorrorHudOverlay } from './hud/HorrorHudOverlay';
import { KeypadModal } from './hud/KeypadModal';
import { ReaderModal } from './hud/NotebookModal';
import { PauseMenuModal } from './hud/PauseMenuModal';
import { buildHorrorPhoneMessages, PhoneOverlay, type HorrorPhoneTab } from './hud/PhoneOverlay';
import { SealingCinematicOverlay } from './hud/SealingCinematicOverlay';
import type { InteractionPrompt } from './interaction';
import type { SealingCinemaUiState } from './sealing-cinematic';
import {
  ColyseusHorrorTransport,
  LocalPreviewHorrorTransport,
  type HorrorCaughtEvent,
  type HorrorKeypadResultEvent,
  type HorrorTransport,
} from './net-horror';
import './horror.css';

const FpsTouchControls = lazy(() => import('../components/mobile/FpsTouchControls'));

function detectWebGLUnavailable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return false;
  } catch {
    return true;
  }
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

  const [webglUnsupported] = useState(() => detectWebGLUnavailable());
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const [touchCrouching, setTouchCrouching] = useState(false);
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

  // Modals / Overlays (Unified Smartphone OS replaces standalone Notebook modal!)
  const [pauseOpen, setPauseOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneTab, setPhoneTab] = useState<HorrorPhoneTab>('messages');
  const [seenMsgIds, setSeenMsgIds] = useState<string[]>([]);
  const [notebookEntries, setNotebookEntries] = useState<HorrorNotebookEntry[]>([]);
  const [readerEntry, setReaderEntry] = useState<HorrorNotebookEntry | null>(null);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [keypadResult, setKeypadResult] = useState<HorrorKeypadResultEvent | null>(null);
  const [inspectDoppelSide, setInspectDoppelSide] = useState<HorrorDoppelgangerTwinSide | null>(null);
  const [doppelLineIdx, setDoppelLineIdx] = useState(0);
  const [caughtEvent, setCaughtEvent] = useState<HorrorCaughtEvent | null>(null);
  const [escapeSummary, setEscapeSummary] = useState<HorrorCompleteSummary | null>(null);
  const [abandonedReason, setAbandonedReason] = useState<string | null>(null);
  const [cinemaBars, setCinemaBars] = useState(false);
  const [sealingUi, setSealingUi] = useState<SealingCinemaUiState>({
    stage: 'IDLE',
    choice: null,
    summary: null,
  });
  const [replayMode, setReplayMode] = useState<'video' | 'epilogue' | null>(null);

  const phoneMessages = useMemo(() => buildHorrorPhoneMessages(snapshot), [snapshot]);
  const unreadCount = useMemo(() => {
    const seen = new Set(seenMsgIds);
    return phoneMessages.reduce((acc, m) => (seen.has(m.id) ? acc : acc + 1), 0);
  }, [phoneMessages, seenMsgIds]);
  const knownMsgIdsRef = useRef<Set<string>>(new Set());

  const toastTimerRef = useRef<number | null>(null);
  const snapshotRef = useRef<HorrorSnapshot | null>(null);
  const lastReactSnapMsRef = useRef(0);
  const lastReactSnapSigRef = useRef('');
  const modalStateRef = useRef({
    pauseOpen,
    phoneOpen,
    readerEntry,
    keypadOpen,
    inspectDoppelSide,
    phase: snapshot?.phase,
  });
  snapshotRef.current = snapshot;
  modalStateRef.current = {
    pauseOpen,
    phoneOpen,
    readerEntry,
    keypadOpen,
    inspectDoppelSide,
    phase: snapshot?.phase,
  };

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
    if (webglUnsupported || !transport || !containerRef.current) return;
    setSnapshot(null);
    setPrompt(null);
    setNotebookEntries([]);
    setSeenMsgIds([]);
    knownMsgIdsRef.current = new Set();
    setPhoneOpen(false);
    setCaughtEvent(null);
    setEscapeSummary(null);
    setCinemaBars(false);
    setSealingUi({ stage: 'IDLE', choice: null, summary: null });
    setReplayMode(null);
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
          snapshotRef.current = snap;
          // Immediate React flush on ANY discrete state/UI transition; throttle routine 10Hz movement/battery ticks to ~6Hz!
          const sig = [
            snap.phase,
            snap.floor,
            snap.playerState,
            snap.player.hasFlashlight ? 1 : 0,
            snap.player.flashlightOn ? 1 : 0,
            snap.player.spareBatteries,
            snap.player.hidingSpotId ?? '',
            snap.player.hasStairKey ? 1 : 0,
            snap.player.hasFloor2Key ? 1 : 0,
            snap.player.hasCompass ? 1 : 0,
            snap.player.hasTalisman ? 1 : 0,
            snap.player.staminaExhausted ? 1 : 0,
            snap.progress.breakerOn ? 1 : 0,
            snap.progress.f1StairUnlocked ? 1 : 0,
            snap.progress.f2StairUnlocked ? 1 : 0,
            snap.progress.rooftopUnlocked ? 1 : 0,
            snap.progress.paused ? 1 : 0,
            snap.progress.lettersFound ?? 0,
            snap.progress.cursedServersDown?.length ?? 0,
            snap.progress.redSurgeState ?? '',
            snap.progress.uncleCallActive ? 1 : 0,
            snap.progress.sealDescentActive ? 1 : 0,
            snap.progress.roofChaseStarted ? 1 : 0,
            snap.progress.objectiveVi,
            snap.doppelganger?.stage ?? '',
            snap.compass?.state ?? '',
            snap.compass?.targetRoomId ?? '',
            snap.monster.visible ? snap.monster.state : '',
            snap.pings.length,
            snap.sharedNotebook.length,
          ].join('|');
          const nowMs = performance.now();
          if (sig !== lastReactSnapSigRef.current || nowMs - lastReactSnapMsRef.current >= 165) {
            lastReactSnapSigRef.current = sig;
            lastReactSnapMsRef.current = nowMs;
            setSnapshot(snap);
          }
          if (snap.phase !== 'CAUGHT') setCaughtEvent(null);
          if (snap.doppelganger && snap.doppelganger.stage !== 'INVESTIGATING') {
            setInspectDoppelSide((prev) => {
              if (prev !== null) {
                engineRef.current?.setInputEnabled(true);
              }
              return null;
            });
          }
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
          if (ms.inspectDoppelSide) {
            setInspectDoppelSide(null);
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
          if (ms.phoneOpen) {
            setPhoneOpen(false);
            engineRef.current?.setPhoneOpen(false);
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
          if (
            ms.phase === 'BRIEFING' ||
            ms.phase === 'ESCAPED' ||
            ms.phase === 'CAUGHT' ||
            ms.pauseOpen ||
            ms.keypadOpen ||
            ms.inspectDoppelSide
          ) {
            return;
          }
          setPhoneOpen((prev) => {
            const next = !prev;
            engineRef.current?.setPhoneOpen(next);
            engineRef.current?.setInputEnabled(!next);
            if (!next) engineRef.current?.requestPointerLock();
            return next;
          });
        },
        onOpenPhoneTab: (tab, open = true) => {
          if (tab) setPhoneTab(tab);
          setPhoneOpen(open);
          engineRef.current?.setPhoneOpen(open);
          engineRef.current?.setInputEnabled(!open);
          if (!open) engineRef.current?.requestPointerLock();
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
        onInspectDoppelganger: (side) => {
          setInspectDoppelSide(side);
          setDoppelLineIdx(0);
          engineRef.current?.setInputEnabled(false);
        },
        onRunReset: () => {
          setNotebookEntries([]);
          setSeenMsgIds([]);
          knownMsgIdsRef.current = new Set();
          setKeypadResult(null);
          setReaderEntry(null);
          setKeypadOpen(false);
          setInspectDoppelSide(null);
          setPhoneOpen(false);
          engineRef.current?.setPhoneOpen(false);
          setCaughtEvent(null);
          setCinemaBars(false);
          setSealingUi({ stage: 'IDLE', choice: null, summary: null });
          setReplayMode(null);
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
          setInspectDoppelSide(null);
          setPhoneOpen(false);
          engineRef.current?.setPhoneOpen(false);
          setPauseOpen(false);
          setCaughtEvent(ev);
        },
        onEscaped: (summary) => {
          setReaderEntry(null);
          setKeypadOpen(false);
          setInspectDoppelSide(null);
          setPhoneOpen(false);
          engineRef.current?.setPhoneOpen(false);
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
        onCinemaStateChange: (st) => {
          setCinemaBars(st.cinemaBars);
          setSealingUi(st.sealing);
          if (st.sealing.stage !== 'IDLE') {
            setReaderEntry(null);
            setKeypadOpen(false);
            setInspectDoppelSide(null);
            setPhoneOpen(false);
            setPauseOpen(false);
          }
        },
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
  }, [webglUnsupported, transport, displayName]);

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

  // Sync live unread badges & buzz pulse to the 3D handheld smartphone OLED lockscreen!
  useEffect(() => {
    let hasBrandNew = false;
    for (const m of phoneMessages) {
      if (!knownMsgIdsRef.current.has(m.id)) {
        knownMsgIdsRef.current.add(m.id);
        if (m.id !== 'sms_shift_order') hasBrandNew = true;
      }
    }
    const top = phoneMessages[0] ?? null;
    engineRef.current?.setPhoneBadge(unreadCount, top?.sender ?? null, top?.body ?? null, hasBrandNew);
  }, [phoneMessages, unreadCount]);

  // Mark messages read when viewing the Messages tab inside the raised Phone
  useEffect(() => {
    if (!phoneOpen || phoneTab !== 'messages' || phoneMessages.length === 0) return;
    setSeenMsgIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const m of phoneMessages) {
        if (!next.has(m.id)) {
          next.add(m.id);
          changed = true;
        }
      }
      return changed ? Array.from(next) : prev;
    });
  }, [phoneOpen, phoneTab, phoneMessages]);

  // Keyboard shortcuts while Phone is raised ([1-4] apps, [F] phone flashlight, [R] recharge battery)
  useEffect(() => {
    if (!phoneOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Digit1') {
        e.preventDefault();
        setPhoneTab('messages');
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        setPhoneTab('notes');
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        setPhoneTab('radar');
      } else if (e.code === 'Digit4') {
        e.preventDefault();
        setPhoneTab('tools');
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        engineRef.current?.toggleFlashlightNow();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        engineRef.current?.reloadBatteryNow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phoneOpen]);

  // Auto-pause if browser tab loses visibility during Solo gameplay (bind ONCE using snapshotRef -> zero 10Hz listener churn!)
  useEffect(() => {
    const onVis = () => {
      const snap = snapshotRef.current;
      if (
        document.hidden &&
        snap &&
        snap.lobby.canPauseWorld &&
        snap.phase !== 'BRIEFING' &&
        snap.phase !== 'ESCAPED'
      ) {
        setPauseOpen(true);
        engineRef.current?.setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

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

  // Keyboard shortcuts for Doppelgänger Inspect & Accuse Modal ([1] accuse, [2] next question, [Esc/E] close)
  useEffect(() => {
    if (!inspectDoppelSide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Digit1') {
        e.preventDefault();
        engineRef.current?.accuseDoppelganger(inspectDoppelSide);
        setInspectDoppelSide(null);
        engineRef.current?.setInputEnabled(true);
        engineRef.current?.requestPointerLock();
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        setDoppelLineIdx((prev) => (prev + 1) % 3);
      } else if (e.code === 'Escape' || e.code === 'KeyE') {
        e.preventDefault();
        setInspectDoppelSide(null);
        engineRef.current?.setInputEnabled(true);
        engineRef.current?.requestPointerLock();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectDoppelSide]);

  const handleMemoryVideoEnded = useCallback(() => {
    engineRef.current?.onMemoryVideoEnded();
  }, []);

  const handleSealChoice = useCallback((choice: 'seal' | 'release') => {
    engineRef.current?.chooseSealEnding(choice);
  }, []);

  const handlePlayUncleChuckle = useCallback(() => {
    engineRef.current?.playUncleBaChuckle();
  }, []);

  const handleFinishEpilogue = useCallback(() => {
    engineRef.current?.finishSecretEpilogue();
  }, []);

  const handleCloseReplay = useCallback(() => {
    setReplayMode(null);
  }, []);

  if (webglUnsupported) {
    return (
      <div className="horror-root">
        <MobileUnsupportedOverlay onReturnTown={onExitToTown} />
      </div>
    );
  }

  const sealingActive = sealingUi.stage !== 'IDLE';
  const anyModalOpen = Boolean(
    pauseOpen ||
    phoneOpen ||
    readerEntry ||
    keypadOpen ||
    inspectDoppelSide ||
    sealingActive ||
    replayMode ||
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
        unreadPhoneCount={unreadCount}
        cinemaBars={cinemaBars}
        sealingActive={sealingActive}
        onRequestLock={() => engineRef.current?.requestPointerLock()}
        onSpectateCycle={(dir) => engineRef.current?.cycleSpectator(dir)}
        onAckUncleCall={() => engineRef.current?.ackUncleCall()}
        onOpenPhone={(tab = 'messages') => {
          setPhoneTab(tab);
          setPhoneOpen(true);
          engineRef.current?.setPhoneOpen(true);
          engineRef.current?.setInputEnabled(false);
        }}
      />

      {phoneOpen ? (
        <PhoneOverlay
          snapshot={snapshot}
          entries={notebookEntries}
          messages={phoneMessages}
          activeTab={phoneTab}
          onTabChange={setPhoneTab}
          onToggleFlashlight={() => engineRef.current?.toggleFlashlightNow()}
          onReloadBattery={() => engineRef.current?.reloadBatteryNow()}
          onAckUncleCall={() => engineRef.current?.ackUncleCall()}
          onSendQuickChat={(kind) => engineRef.current?.sendQuickChat(kind)}
          onUnstuck={() => engineRef.current?.requestUnstuck()}
          onOpenSettings={() => {
            setPhoneOpen(false);
            engineRef.current?.setPhoneOpen(false);
            setPauseOpen(true);
            engineRef.current?.setPaused(true);
          }}
          onClose={() => {
            setPhoneOpen(false);
            engineRef.current?.setPhoneOpen(false);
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

      {inspectDoppelSide && snapshot?.doppelganger?.stage === 'INVESTIGATING'
        ? (() => {
            const isApparentFake = inspectDoppelSide === snapshot.doppelganger.apparentFakeSide;
            const lines = isApparentFake
              ? HORROR_CONFIG.doppelganger.uncannyLines
              : HORROR_CONFIG.doppelganger.convincingLines;
            const quote = lines[doppelLineIdx % lines.length] ?? lines[0]!;
            const sideLabel = inspectDoppelSide === 'A' ? 'BÀN TRÁI' : 'BÀN PHẢI';
            return (
              <div
                className="horror-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label="Phán đoán kẻ giả mạo"
              >
                <div className="horror-doppel-modal">
                  <div className="horror-doppel-eyebrow">QUAN SÁT &amp; HỎI CHUYỆN · PHÒNG HỌC TẦNG 2</div>
                  <h2 className="horror-doppel-title">Anh Hoàng Tuấn ({sideLabel})</h2>
                  <div className="horror-doppel-quote">“{quote}”</div>
                  <div className="horror-doppel-tip">
                    💡 Mẹo: Cả hai trông gần như giống hệt nhau — hãy kiên nhẫn quan sát trong một chu kỳ
                    ngắn: thử <strong>chiếu đèn pin [F]</strong> vào từng người xem{' '}
                    <strong>bóng đổ phía sau ai thi thoảng biến mất</strong>,{' '}
                    <strong>đứng gần lắng nghe âm thanh lạ phát ra từ phía bàn nào</strong>, và để ý những{' '}
                    <strong>biểu hiện bất thường rất nhỏ thoáng qua</strong>!
                    <div style={{ marginTop: 6, color: '#f87171', fontWeight: 700 }}>
                      ⚠ Cảnh báo: Chỉ mặt SAI sẽ phải quay lại Tầng 1 chơi lại từ đầu!
                    </div>
                  </div>
                  <div className="horror-doppel-actions">
                    <button
                      type="button"
                      className="horror-btn horror-btn--danger"
                      onClick={() => {
                        engineRef.current?.accuseDoppelganger(inspectDoppelSide);
                        setInspectDoppelSide(null);
                        engineRef.current?.setInputEnabled(true);
                        engineRef.current?.requestPointerLock();
                      }}
                    >
                      👉 Chỉ mặt người này là KẺ GIẢ MẠO [1]
                    </button>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button
                        type="button"
                        className="horror-btn horror-btn--cyan"
                        style={{ flex: 1 }}
                        onClick={() => setDoppelLineIdx((prev) => (prev + 1) % lines.length)}
                      >
                        Hỏi thêm câu khác [2]
                      </button>
                      <button
                        type="button"
                        className="horror-btn horror-btn--ghost"
                        style={{ flex: 1 }}
                        onClick={() => {
                          setInspectDoppelSide(null);
                          engineRef.current?.setInputEnabled(true);
                          engineRef.current?.requestPointerLock();
                        }}
                      >
                        Tiếp tục quan sát [Esc]
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        : null}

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

      {sealingActive ? (
        <SealingCinematicOverlay
          stage={sealingUi.stage}
          choice={sealingUi.choice}
          volume={volume}
          muted={globalMuted}
          onVideoEnded={handleMemoryVideoEnded}
          onChoose={handleSealChoice}
          onPlayUncleChuckle={handlePlayUncleChuckle}
          onFinishEpilogue={handleFinishEpilogue}
        />
      ) : null}

      {escapeSummary && !replayMode ? (
        <EscapeSummaryModal
          summary={escapeSummary}
          onReturnTown={onExitToTown}
          onReplayMemoryVideo={() => setReplayMode('video')}
          onReplayPart2Epilogue={() => setReplayMode('epilogue')}
        />
      ) : null}

      {replayMode && escapeSummary ? (
        <SealingCinematicOverlay
          stage={replayMode === 'video' ? 'MEMORY_VIDEO' : 'SECRET_EPILOGUE'}
          choice={escapeSummary.ending === 'demon_sealed' ? 'seal' : 'release'}
          volume={volume}
          muted={globalMuted}
          isReplay
          onVideoEnded={handleCloseReplay}
          onChoose={() => undefined}
          onPlayUncleChuckle={handlePlayUncleChuckle}
          onFinishEpilogue={handleCloseReplay}
        />
      ) : null}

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
      {!loading && !errorMsg && snapshot && !anyModalOpen && touchControlsActive ? (
        <Suspense fallback={null}>
          <FpsTouchControls
            mode="horror"
            promptLabel={prompt?.label ?? null}
            boltUrgent={
              snapshot.compass?.state === 'WARNING' ||
              snapshot.compass?.state === 'POUNDING' ||
              (snapshot.progress.roofDoorPoundRemainingMs ?? 0) > 0
            }
            flashlightOn={snapshot.player.flashlightOn}
            spareBatteries={snapshot.player.spareBatteries}
            phoneUnread={unreadCount}
            crouching={touchCrouching}
            isCoop={snapshot.lobby.mode === 'coop'}
            isSpectating={Boolean(spectatingName)}
            onInteract={() => engineRef.current?.triggerInteractNow()}
            onBoltDoor={() => engineRef.current?.triggerBoltDoorNow()}
            onToggleFlashlight={() => engineRef.current?.toggleFlashlightNow()}
            onReloadBattery={() => engineRef.current?.reloadBatteryNow()}
            onToggleCrouch={() => setTouchCrouching(engineRef.current?.toggleCrouchNow() ?? false)}
            onTogglePhone={() => {
              setPhoneOpen(true);
              engineRef.current?.setPhoneOpen(true);
              engineRef.current?.setInputEnabled(false);
            }}
            onToggleMenu={() => {
              setPauseOpen(true);
              engineRef.current?.setPaused(true);
            }}
            onQuickChat={(kind) => engineRef.current?.sendQuickChat(kind)}
            onSpectateCycle={(dir) => engineRef.current?.cycleSpectator(dir)}
          />
        </Suspense>
      ) : null}

      <LandscapeGuard />
    </div>
  );
}

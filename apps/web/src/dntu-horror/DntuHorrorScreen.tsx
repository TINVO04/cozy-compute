import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  createInitialDntuSaveState,
  type DntuCampaignOverview,
  type DntuCompleteResponse,
  type DntuDifficulty,
  type DntuEndingId,
  type DntuMinigameId,
  type DntuSaveState,
  type DntuVisualPreset,
} from '@cozy/game-data';
import type { ActiveCutsceneUiState } from './DntuCutsceneDirector';
import { DntuHorrorEngine, type DntuHudTelemetry, type DntuNpcToast } from './DntuHorrorEngine';
import type { DntuScareFrameOutput } from './DntuScareDirector';
import { dntuHorrorApi } from './dntu-horror-api';
import {
  DntuCutsceneOverlay,
  DntuEndingOverlay,
  DntuHudOverlay,
  DntuNoteModal,
  DntuPhoneOverlay,
  DntuTitleSaveModal,
} from './hud/DntuOverlays';
import { DntuScareOverlays } from './hud/DntuScareOverlays';
import { DntuMinigameHost } from './minigames/DntuMinigameHost';
import './dntu-horror.css';

export const DntuHorrorScreen: React.FC = () => {
  const navigate = useNavigate();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DntuHorrorEngine | null>(null);
  const activeSlotRef = useRef<1 | 2 | 3>(1);
  const saveTimerRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<'loading' | 'title' | 'playing' | 'ending'>('loading');
  const [overview, setOverview] = useState<DntuCampaignOverview | null>(null);
  const [storageMode, setStorageMode] = useState<'server' | 'local'>('local');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [saveState, setSaveState] = useState<DntuSaveState>(() => createInitialDntuSaveState('standard'));
  const [telemetry, setTelemetry] = useState<DntuHudTelemetry | null>(null);
  const [cutscene, setCutscene] = useState<ActiveCutsceneUiState | null>(null);
  const [scareState, setScareState] = useState<DntuScareFrameOutput | null>(null);
  const [activeMinigame, setActiveMinigame] = useState<DntuMinigameId | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transitionLabel, setTransitionLabel] = useState<string | null>(null);
  const [npcToast, setNpcToast] = useState<DntuNpcToast | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    tone: 'info' | 'warn' | 'save' | 'danger';
  } | null>(null);
  const [endingResult, setEndingResult] = useState<DntuCompleteResponse | null>(null);

  // Settings
  const [visualPreset, setVisualPreset] = useState<DntuVisualPreset>('realistic');
  const [reducedFlashing, setReducedFlashing] = useState(false);
  const [muted, setMuted] = useState(false);
  const settingsRef = useRef({ visualPreset, reducedFlashing, muted });
  settingsRef.current = { visualPreset, reducedFlashing, muted };

  const showNotice = useCallback((text: string, tone: 'info' | 'warn' | 'save' | 'danger' = 'info') => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 4200);
  }, []);

  const refreshOverview = useCallback(async () => {
    const res = await dntuHorrorApi.getOverview();
    setOverview(res.overview);
    setStorageMode(res.mode);
  }, []);

  useEffect(() => {
    void refreshOverview().then(() => setPhase('title'));
  }, [refreshOverview]);

  const disposeEngine = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (engineRef.current) {
      engineRef.current.dispose();
      engineRef.current = null;
    }
  }, []);

  useEffect(() => () => disposeEngine(), [disposeEngine]);

  // Keep engine modal lock synced whenever Phone / Minigame / Note is open
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setPhoneOpen(phoneOpen);
    const anyModal = Boolean(activeMinigame || activeNoteId || phoneOpen);
    eng.setModalOpen(anyModal);
  }, [activeMinigame, activeNoteId, phoneOpen]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  const persistState = useCallback(
    async (state: DntuSaveState, quiet = true) => {
      setSaving(true);
      try {
        await dntuHorrorApi.saveSlot(activeSlotRef.current, state);
        if (!quiet) showNotice(`Đã lưu vào Ô #${activeSlotRef.current}!`, 'save');
      } catch {
        if (!quiet) showNotice('Đã sao lưu cục bộ trên máy.', 'warn');
      } finally {
        setSaving(false);
      }
    },
    [showNotice],
  );

  const scheduleAutoSave = useCallback(
    (state: DntuSaveState) => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void persistState(state, true);
      }, 600);
    },
    [persistState],
  );

  const launchSession = useCallback(
    async (slot: 1 | 2 | 3, initial: DntuSaveState) => {
      disposeEngine();
      activeSlotRef.current = slot;
      setSaveState(initial);
      setPaused(false);
      setPhoneOpen(false);
      setActiveMinigame(null);
      setActiveNoteId(null);
      setNpcToast(null);
      setScareState(null);
      setEndingResult(null);
      setErrorMsg(null);
      setPhase('playing');

      // Wait 1 microtask so the container div mounts cleanly
      await new Promise((r) => window.requestAnimationFrame(r));
      const el = mountRef.current;
      if (!el) return;

      try {
        const eng = await DntuHorrorEngine.create(el, initial, {
          onTelemetry: (t) => setTelemetry(t),
          onStateChange: (next, autoSave) => {
            setSaveState(next);
            if (autoSave) scheduleAutoSave(next);
          },
          onCutsceneChange: (cs) => setCutscene(cs),
          onScareChange: (sc) => setScareState({ ...sc }),
          onOpenMinigame: (mg) => setActiveMinigame(mg),
          onOpenNote: (nid) => setActiveNoteId(nid),
          onNpcDialogue: (toast) => setNpcToast(toast),
          onNotice: showNotice,
          onTriggerEnding: async (endingId: DntuEndingId, finalState: DntuSaveState) => {
            try {
              const res = await dntuHorrorApi.completeSlot(activeSlotRef.current, endingId, finalState);
              setEndingResult(res);
              setPhase('ending');
              disposeEngine();
              await refreshOverview();
            } catch (err) {
              showNotice(err instanceof Error ? err.message : 'Không thể xác nhận kết cục.', 'danger');
            }
          },
          onTogglePhone: () => setPhoneOpen((p) => !p),
          onTogglePause: () => setPaused((p) => !p),
          onTransitionChange: (lbl) => setTransitionLabel(lbl),
        });
        engineRef.current = eng;
        eng.setVisualPreset(settingsRef.current.visualPreset);
        eng.setReducedFlashing(settingsRef.current.reducedFlashing);
        eng.audio.setMuted(settingsRef.current.muted);
        eng.unlockAudio();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể khởi chạy DNTU 3D Horror.');
        setPhase('title');
      }
    },
    [disposeEngine, refreshOverview, scheduleAutoSave, showNotice],
  );

  const handleContinueSlot = async (slot: 1 | 2 | 3) => {
    setBusy(true);
    try {
      const rec = await dntuHorrorApi.getSlot(slot);
      if (rec) {
        await launchSession(slot, rec.state);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleNewGameSlot = async (slot: 1 | 2 | 3, diff: DntuDifficulty) => {
    setBusy(true);
    try {
      const rec = await dntuHorrorApi.startSlot(slot, diff);
      await launchSession(slot, rec.state);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slot: 1 | 2 | 3) => {
    setBusy(true);
    try {
      await dntuHorrorApi.deleteSlot(slot);
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  };

  const handleManualSave = async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const latest = eng.getSaveState();
    setSaveState(latest);
    eng.audio.playSound('dntu_save_pen', { channel: 'ui', volume: 0.9 });
    await persistState(latest, false);
  };

  const handleBackToSlots = async () => {
    const eng = engineRef.current;
    if (eng) {
      await persistState(eng.getSaveState(), true);
    }
    disposeEngine();
    await refreshOverview();
    setPhase('title');
  };

  const handleExitToTown = async () => {
    const eng = engineRef.current;
    if (eng) {
      await persistState(eng.getSaveState(), true);
    }
    disposeEngine();
    navigate('/');
  };

  return (
    <div className="dntu-horror-root">
      {/* 3D WebGL Viewport Container */}
      <div ref={mountRef} className="dntu-viewport" />

      {/* Floor Streaming Curtain */}
      {transitionLabel && (
        <div className="dntu-transition-curtain">
          <div className="dntu-transition-box">
            <span>Đang chuyển khu vực 3D...</span>
            <strong>{transitionLabel}</strong>
          </div>
        </div>
      )}

      {/* Loading Screen */}
      {phase === 'loading' && (
        <div className="dntu-title-backdrop">
          <div className="dntu-loading-box">Đang tải hồ sơ chiến dịch Học Kỳ Thứ 13...</div>
        </div>
      )}

      {/* Title & 3-Slot Save/Load Screen */}
      {phase === 'title' && overview && (
        <>
          <DntuTitleSaveModal
            overview={overview}
            storageMode={storageMode}
            busy={busy}
            onContinue={(s) => void handleContinueSlot(s)}
            onNewGame={(s, d) => void handleNewGameSlot(s, d)}
            onDeleteSlot={(s) => void handleDeleteSlot(s)}
            onExitToTown={() => void handleExitToTown()}
          />
          {errorMsg && <div className="dntu-notice-toast danger">{errorMsg}</div>}
        </>
      )}

      {/* Diegetic Jumpscare, Hijacked Ghost FaceTime Call & Vermilion Talisman Glitch Overlays */}
      {phase === 'playing' && !cutscene && !paused && !activeMinigame && !activeNoteId && !phoneOpen && (
        <DntuScareOverlays
          scare={scareState}
          reducedFlashing={reducedFlashing}
          onDismissGhostCall={() => engineRef.current?.dismissGhostCall()}
        />
      )}

      {/* Live Playing HUD */}
      {phase === 'playing' && telemetry && !cutscene && (
        <DntuHudOverlay
          telemetry={telemetry}
          saveState={saveState}
          npcToast={npcToast}
          notice={notice}
          saving={saving}
          paused={paused}
          visualPreset={visualPreset}
          reducedFlashing={reducedFlashing}
          muted={muted}
          onDismissNpc={() => setNpcToast(null)}
          onOpenPhone={() => setPhoneOpen(true)}
          onManualSave={() => void handleManualSave()}
          onResume={() => setPaused((p) => !p)}
          onToggleVisualPreset={() => {
            const next: DntuVisualPreset = visualPreset === 'realistic' ? 'ps1' : 'realistic';
            setVisualPreset(next);
            engineRef.current?.setVisualPreset(next);
          }}
          onToggleReducedFlashing={() => {
            const next = !reducedFlashing;
            setReducedFlashing(next);
            engineRef.current?.setReducedFlashing(next);
          }}
          onToggleMuted={() => {
            const next = !muted;
            setMuted(next);
            engineRef.current?.audio.setMuted(next);
          }}
          onBackToSlots={() => void handleBackToSlots()}
          onExitToTown={() => void handleExitToTown()}
        />
      )}

      {/* 5-Tab Smartphone OS */}
      {phase === 'playing' && phoneOpen && !cutscene && (
        <DntuPhoneOverlay
          saveState={saveState}
          onClose={() => {
            setPhoneOpen(false);
            engineRef.current?.setPhoneOpen(false);
            engineRef.current?.setModalOpen(Boolean(activeMinigame || activeNoteId));
          }}
          onReadNote={(nid) => {
            setPhoneOpen(false);
            setActiveNoteId(nid);
          }}
        />
      )}

      {/* 12 Distinct Interactive Mini-Games */}
      {phase === 'playing' && activeMinigame && (
        <DntuMinigameHost
          minigameId={activeMinigame}
          onSolve={(id) => {
            setActiveMinigame(null);
            engineRef.current?.setModalOpen(false);
            engineRef.current?.completeMinigame(id);
          }}
          onClose={() => {
            setActiveMinigame(null);
            engineRef.current?.setModalOpen(false);
          }}
          onPlaySfx={(sfx) => engineRef.current?.audio.playSound(sfx, { channel: 'ui', volume: 0.75 })}
        />
      )}

      {/* Note / Lore Reader */}
      {phase === 'playing' && activeNoteId && (
        <DntuNoteModal
          noteId={activeNoteId}
          onClose={() => {
            setActiveNoteId(null);
            engineRef.current?.setModalOpen(false);
            engineRef.current?.onCloseNote();
          }}
        />
      )}

      {/* 20 Cinematic Cutscenes Overlay */}
      {phase === 'playing' && cutscene && (
        <DntuCutsceneOverlay
          cutscene={cutscene}
          evidenceCount={saveState.evidenceIds.length}
          onAdvance={() => engineRef.current?.cutscenes.advanceBeat()}
          onSkip={() => engineRef.current?.cutscenes.skip()}
          onPickEnding={(endId) => engineRef.current?.cutscenes.pickMoralChoice(endId)}
        />
      )}

      {/* 3 Branching Endings Screen */}
      {phase === 'ending' && endingResult && (
        <DntuEndingOverlay
          result={endingResult}
          onReplay={() => {
            setEndingResult(null);
            setPhase('title');
          }}
          onExitToTown={() => navigate('/')}
        />
      )}
    </div>
  );
};

export default DntuHorrorScreen;

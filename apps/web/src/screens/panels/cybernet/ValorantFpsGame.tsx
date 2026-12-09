import {
  ASCENT_DEPTH,
  ASCENT_MAP_RAMPS,
  ASCENT_WIDTH,
  VAL_PLAYER_EYE_CROUCH,
  VAL_PLAYER_EYE_STAND,
  VAL_PLAYER_JUMP_VEL,
  VAL_PLAYER_RADIUS,
  VAL_WEAPONS,
  ValorantMatchSim,
  getActiveMapBoxes,
  getFloorHeightAt,
  raycastBoxes3D,
  resolvePlayerMovement3D,
  valAimToDirection,
  valGetRightVector,
  type ValAbilitySlot,
  type ValAgentId,
  type ValBuyItemKind,
  type ValGameMode,
  type ValLobbySummary,
  type ValMatchSnapshot,
  type ValParticipantState,
  type ValPlayerInput,
  type ValShootOptions,
  type ValTeam,
  type ValTransientEvent,
  type ValUseAbilityOptions,
  type ValWeaponId,
  type ValWeaponSlot,
} from '@cozy/game-data';
import { useCallback, useEffect, useRef, useState } from 'react';
import { net } from '../../../game/net';
import { play, type Cue } from '../../../lib/sound';
import { saveCyberPersonalBest } from './types';
import { ValorantAgentSelect } from './valorant/ValorantAgentSelect';
import { ValorantBuyMenu } from './valorant/ValorantBuyMenu';
import { ValorantHud, type ValCrosshairColor, type ValKillFeedItem } from './valorant/ValorantHud';
import { ValorantLobby } from './valorant/ValorantLobby';
import { ValorantScoreboard } from './valorant/ValorantScoreboard';
import {
  Valorant3DEngine,
  type ValEngineRenderState,
  type ValLocalCameraOverride,
} from './valorant/engine3d';
import './valorant/valorant.css';

export interface ValorantFpsGameProps {
  soundEnabled: boolean;
  playerName?: string;
  playerId?: string;
}

interface LocalPredState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  grounded: boolean;
  makingNoise: boolean;
  initialized: boolean;
}

interface HudFrameState {
  viewerId: string;
  viewerX: number;
  viewerY: number;
  viewerZ: number;
  viewerYaw: number;
  viewerMakingNoise: boolean;
  crosshairSpread: number;
  flashAlpha: number;
  nearsightAlpha: number;
  insideSmoke: 'jett' | 'omen' | null;
  damageFlashAlpha: number;
  hitmarkerAlpha: number;
  hitmarkerHeadshot: boolean;
  sovaChargeRatio: number;
  sovaCharging: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getActiveWeaponId(p: ValParticipantState): ValWeaponId {
  if (p.activeSlot === 'melee') return 'knife';
  if (p.activeSlot === 'primary' && p.primary) return p.primary;
  return p.secondary;
}

function getShotCue(weaponId?: ValWeaponId): Cue {
  switch (weaponId) {
    case 'vandal':
      return 'val_vandal';
    case 'phantom':
      return 'val_phantom';
    case 'sheriff':
      return 'val_sheriff';
    case 'spectre':
      return 'val_spectre';
    case 'operator':
      return 'cyber_sniper';
    case 'knife':
      return 'val_knife';
    default:
      return 'cyber_shot';
  }
}

function isInstantCastAbility(agent: ValAgentId, slot: ValAbilitySlot): boolean {
  if (agent === 'jett') return true;
  if (agent === 'phoenix') return slot === 'C' || slot === 'X';
  if (agent === 'omen') return slot === 'Q';
  if (agent === 'sova') return slot === 'C' || slot === 'X';
  if (agent === 'sage') return slot === 'X';
  return false;
}

function isCyberNetConnected(): boolean {
  return net.isConnected() && net.room?.name === 'cybernet';
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || (el as HTMLElement).isContentEditable;
}

export function ValorantFpsGame({ soundEnabled, playerName = 'Đặc Vụ HNT', playerId }: ValorantFpsGameProps) {
  const defaultLocalId = playerId && playerId.trim().length > 0 ? playerId : 'local_player';

  const [onlineAvailable, setOnlineAvailable] = useState<boolean>(() => isCyberNetConnected());
  const [lobbies, setLobbies] = useState<ValLobbySummary[]>([]);
  const [snapshot, setSnapshot] = useState<ValMatchSnapshot | null>(null);
  const [myId, setMyId] = useState<string>(defaultLocalId);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const [pointerLocked, setPointerLocked] = useState(false);
  const [buyMenuOpen, setBuyMenuOpen] = useState(false);
  const [tabScoreboard, setTabScoreboard] = useState(false);
  const [adsZoom, setAdsZoom] = useState(1);
  const [crosshairColor, setCrosshairColor] = useState<ValCrosshairColor>('cyan');
  const [sensitivity, setSensitivity] = useState(1.0);
  const [equippedAbility, setEquippedAbility] = useState<ValAbilitySlot | null>(null);
  const [sovaBounces, setSovaBounces] = useState<0 | 1 | 2>(0);
  const [sageWallRotated, setSageWallRotated] = useState(false);
  const [omenMapMode, setOmenMapMode] = useState<'smoke' | 'ult' | null>(null);
  const [killFeed, setKillFeed] = useState<ValKillFeedItem[]>([]);
  const [killEmblem, setKillEmblem] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const [hudFrame, setHudFrame] = useState<HudFrameState>({
    viewerId: defaultLocalId,
    viewerX: 10,
    viewerY: 0,
    viewerZ: 35.5,
    viewerYaw: 0,
    viewerMakingNoise: false,
    crosshairSpread: 0.005,
    flashAlpha: 0,
    nearsightAlpha: 0,
    insideSmoke: null,
    damageFlashAlpha: 0,
    hitmarkerAlpha: 0,
    hitmarkerHeadshot: false,
    sovaChargeRatio: 0.35,
    sovaCharging: false,
  });

  // Mutable refs for 60 FPS RAF loop & zero stale closures
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const sessionModeRef = useRef<'none' | 'local' | 'online'>('none');
  const localSimRef = useRef<ValorantMatchSim | null>(null);
  const snapshotRef = useRef<ValMatchSnapshot | null>(null);
  const myIdRef = useRef<string>(defaultLocalId);
  myIdRef.current = myId;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Valorant3DEngine | null>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownLeftRef = useRef(false);
  const dragAimingRef = useRef(false);
  const lastDragPosRef = useRef<{ x: number; y: number } | null>(null);

  const buyMenuOpenRef = useRef(buyMenuOpen);
  buyMenuOpenRef.current = buyMenuOpen;
  const tabScoreboardRef = useRef(tabScoreboard);
  tabScoreboardRef.current = tabScoreboard;
  const adsZoomRef = useRef(adsZoom);
  adsZoomRef.current = adsZoom;
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;
  const equippedAbilityRef = useRef<ValAbilitySlot | null>(equippedAbility);
  equippedAbilityRef.current = equippedAbility;
  const sovaBouncesRef = useRef<0 | 1 | 2>(sovaBounces);
  sovaBouncesRef.current = sovaBounces;
  const sageWallRotatedRef = useRef(sageWallRotated);
  sageWallRotatedRef.current = sageWallRotated;
  const omenMapModeRef = useRef<'smoke' | 'ult' | null>(omenMapMode);
  omenMapModeRef.current = omenMapMode;
  const pointerLockedRef = useRef(pointerLocked);
  pointerLockedRef.current = pointerLocked;

  const predRef = useRef<LocalPredState>({
    x: 10,
    y: 0,
    z: 35.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    crouch: false,
    grounded: true,
    makingNoise: false,
    initialized: false,
  });

  const inputSeqRef = useRef(0);
  const lastNetInputSentRef = useRef(0);
  const lastLocalShotMsRef = useRef(0);
  const recoilBloomRef = useRef(0);
  const damageFlashRef = useRef(0);
  const hitmarkerRef = useRef<{ alpha: number; headshot: boolean }>({ alpha: 0, headshot: false });
  const sovaChargeStartRef = useRef<number | null>(null);
  const spikeHoldingRef = useRef(false);
  const spectateIndexRef = useRef(0);

  const lastEventIdRef = useRef(0);
  const lastRoundNumberRef = useRef(0);
  const roundKillCountRef = useRef(0);
  const firstBloodDoneRef = useRef(false);
  const matchEndReportedRef = useRef(false);

  const errorTimerRef = useRef<number | undefined>(undefined);
  const emblemTimerRef = useRef<number | undefined>(undefined);
  const bannerTimerRef = useRef<number | undefined>(undefined);

  const playCue = useCallback((cue: Cue) => {
    if (!soundEnabledRef.current) return;
    play(cue);
  }, []);

  const showError = useCallback(
    (msg: string) => {
      setErrorToast(msg);
      playCue('error');
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = window.setTimeout(() => setErrorToast(null), 3200);
    },
    [playCue],
  );

  const showBanner = useCallback((text: string, durationMs = 2600) => {
    setBannerNotice(text);
    window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBannerNotice(null), durationMs);
  }, []);

  const showKillEmblem = useCallback((text: string) => {
    setKillEmblem(text);
    window.clearTimeout(emblemTimerRef.current);
    emblemTimerRef.current = window.setTimeout(() => setKillEmblem(null), 2400);
  }, []);

  const releasePointerLock = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore pointer lock exit restrictions
      }
    }
  }, []);

  const resetLocalRoundVisuals = useCallback((snap: ValMatchSnapshot, activeId: string) => {
    const me = snap.participants.find((p) => p.id === activeId);
    if (me) {
      predRef.current = {
        x: me.x,
        y: me.y,
        z: me.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: me.yaw,
        pitch: me.pitch,
        crouch: false,
        grounded: true,
        makingNoise: false,
        initialized: true,
      };
    }
    setAdsZoom(1);
    setEquippedAbility(null);
    setOmenMapMode(null);
    sovaChargeStartRef.current = null;
    spikeHoldingRef.current = false;
    recoilBloomRef.current = 0;
    roundKillCountRef.current = 0;
    firstBloodDoneRef.current = false;
    spectateIndexRef.current = 0;
  }, []);

  // Process snapshot transient events once (deduplicated by event ID)
  const processSnapshotEvents = useCallback(
    (snap: ValMatchSnapshot, activeId: string) => {
      // Detect round transition
      if (snap.roundNumber !== lastRoundNumberRef.current && snap.roundNumber > 0) {
        lastRoundNumberRef.current = snap.roundNumber;
        resetLocalRoundVisuals(snap, activeId);
        if (snap.phase === 'buy') {
          showBanner(`VÒNG ${snap.roundNumber} · GIAI ĐOẠN MUA ĐỒ [B]`, 2200);
        }
      }

      if (snap.phase === 'match_end' && !matchEndReportedRef.current) {
        matchEndReportedRef.current = true;
        releasePointerLock();
        setBuyMenuOpen(false);
        setOmenMapMode(null);
        const me = snap.participants.find((p) => p.id === activeId);
        if (me) {
          const hsRate = me.kills > 0 ? Math.round((me.headshots / me.kills) * 100) : 0;
          saveCyberPersonalBest({
            valBestScore: me.damageDealt,
            valBestHsRate: hsRate,
            valBestRound: snap.roundNumber,
            valTotalKills: me.kills,
          });
          if (snap.matchWinner === me.team) {
            playCue('cyber_victory');
          }
        }
      }

      const newEvents: ValTransientEvent[] = [];
      for (const ev of snap.events) {
        if (ev.id > lastEventIdRef.current) {
          newEvents.push(ev);
          lastEventIdRef.current = ev.id;
        }
      }
      if (newEvents.length === 0) return;

      const addedKills: ValKillFeedItem[] = [];

      for (const ev of newEvents) {
        switch (ev.kind) {
          case 'shot': {
            playCue(getShotCue(ev.weaponId));
            break;
          }
          case 'hit': {
            if (ev.actorId === activeId) {
              hitmarkerRef.current = { alpha: 1.0, headshot: Boolean(ev.headshot) };
              playCue(ev.headshot ? 'cyber_headshot' : 'cyber_hitmarker');
            }
            if (ev.victimId === activeId) {
              damageFlashRef.current = 0.85;
            }
            break;
          }
          case 'kill': {
            const weaponLabel = ev.weaponId
              ? VAL_WEAPONS[ev.weaponId].name
              : ev.abilitySlot
                ? `Kỹ năng [${ev.abilitySlot}]`
                : 'Hạ gục';
            addedKills.push({
              id: ev.id,
              killerName: ev.actorName ?? 'Đặc Vụ',
              killerTeam: ev.team ?? 'attack',
              victimName: ev.victimName ?? 'Mục tiêu',
              weaponLabel,
              headshot: Boolean(ev.headshot),
            });

            if (ev.actorId === activeId) {
              roundKillCountRef.current += 1;
              const k = roundKillCountRef.current;
              if (!firstBloodDoneRef.current && k === 1) {
                showKillEmblem('FIRST BLOOD');
                playCue('cyber_kill_streak');
              } else if (k === 2) {
                showKillEmblem('DOUBLE KILL');
                playCue('cyber_kill_streak');
              } else if (k === 3) {
                showKillEmblem('TRIPLE KILL');
                playCue('cyber_kill_streak');
              } else if (k === 4) {
                showKillEmblem('QUADRA KILL');
                playCue('cyber_kill_streak');
              } else if (k >= 5) {
                showKillEmblem('ACE!!');
                playCue('cyber_victory');
              }
            }
            firstBloodDoneRef.current = true;
            break;
          }
          case 'flash_pop':
            playCue('val_flash_pop');
            break;
          case 'smoke_pop':
            playCue('val_smoke');
            break;
          case 'shock_blast':
            playCue('val_shock_blast');
            break;
          case 'recon_pulse':
            playCue('val_recon_ping');
            break;
          case 'hunters_beam':
            playCue('cyber_ult');
            break;
          case 'ice_break':
            playCue('val_ice_break');
            break;
          case 'tp':
            playCue('val_tp');
            break;
          case 'dash':
            playCue('cyber_dash');
            break;
          case 'spike_beep':
            playCue('val_spike_beep');
            break;
          case 'spike_plant':
            playCue('val_spike_plant');
            if (ev.label) showBanner(ev.label, 2800);
            break;
          case 'spike_defuse':
            playCue('val_spike_defuse');
            if (ev.label) showBanner(ev.label, 2800);
            break;
          case 'barrier_drop':
            playCue('val_barrier_drop');
            setBuyMenuOpen(false);
            showBanner(`VÒNG ${snap.roundNumber} · BẮT ĐẦU!`, 2000);
            break;
          case 'heal':
            playCue('val_heal');
            break;
          case 'resurrect':
            playCue('cyber_ult');
            if (ev.label) showBanner(ev.label, 2600);
            break;
          case 'round_banner':
            if (ev.label) showBanner(ev.label, 2500);
            break;
        }
      }

      if (addedKills.length > 0) {
        setKillFeed((prev) => [...addedKills, ...prev].slice(0, 5));
      }
    },
    [playCue, releasePointerLock, resetLocalRoundVisuals, showBanner, showKillEmblem],
  );

  // Reconcile local prediction toward authoritative server snapshot
  const reconcileOnlinePrediction = useCallback((snap: ValMatchSnapshot, activeId: string) => {
    const me = snap.participants.find((p) => p.id === activeId);
    if (!me) return;

    const pred = predRef.current;
    if (!pred.initialized) {
      predRef.current = {
        x: me.x,
        y: me.y,
        z: me.z,
        vx: me.vx,
        vy: me.vy,
        vz: me.vz,
        yaw: me.yaw,
        pitch: me.pitch,
        crouch: me.crouch,
        grounded: me.grounded,
        makingNoise: me.makingNoise,
        initialized: true,
      };
      return;
    }

    const err = Math.hypot(me.x - pred.x, me.y - pred.y, me.z - pred.z);
    const teleporting = me.dashUntil > snap.now || err > 1.85;
    if (teleporting || !me.alive) {
      pred.x = me.x;
      pred.y = me.y;
      pred.z = me.z;
      pred.vx = me.vx;
      pred.vy = me.vy;
      pred.vz = me.vz;
      pred.grounded = me.grounded;
    } else if (err > 0.04) {
      pred.x += (me.x - pred.x) * 0.24;
      pred.y += (me.y - pred.y) * 0.28;
      pred.z += (me.z - pred.z) * 0.24;
    }
  }, []);

  // ==================== NETWORK BRIDGE (CYBERNET ROOM) ====================

  useEffect(() => {
    const syncRoomStatus = () => {
      const online = isCyberNetConnected();
      setOnlineAvailable(online);
      if (online) {
        net.send('val:get_lobbies', {});
      }
    };

    syncRoomStatus();
    const unsubRoom = net.onRoom(() => syncRoomStatus());

    const unsubLobbies = net.onRoomMessage<ValLobbySummary[]>('val:lobbies_update', (list) => {
      if (Array.isArray(list)) setLobbies(list);
    });

    const unsubJoined = net.onRoomMessage<{
      matchId: string;
      myId: string;
      snapshot: ValMatchSnapshot;
    }>('val:match_joined', (payload) => {
      if (!payload?.snapshot) return;
      sessionModeRef.current = 'online';
      localSimRef.current = null;
      lastEventIdRef.current = payload.snapshot.events[payload.snapshot.events.length - 1]?.id ?? 0;
      lastRoundNumberRef.current = payload.snapshot.roundNumber;
      matchEndReportedRef.current = false;
      setKillFeed([]);
      setMyId(payload.myId);
      myIdRef.current = payload.myId;
      snapshotRef.current = payload.snapshot;
      setSnapshot(payload.snapshot);
      resetLocalRoundVisuals(payload.snapshot, payload.myId);
    });

    const unsubState = net.onRoomMessage<ValMatchSnapshot>('val:match_state', (snap) => {
      if (sessionModeRef.current !== 'online' || !snap) return;
      snapshotRef.current = snap;
      setSnapshot(snap);
      reconcileOnlinePrediction(snap, myIdRef.current);
      processSnapshotEvents(snap, myIdRef.current);
    });

    const unsubLeft = net.onRoomMessage<{ matchId: string; reason?: string }>('val:match_left', (payload) => {
      if (sessionModeRef.current !== 'online') return;
      sessionModeRef.current = 'none';
      snapshotRef.current = null;
      setSnapshot(null);
      setBuyMenuOpen(false);
      setTabScoreboard(false);
      setOmenMapMode(null);
      releasePointerLock();
      if (payload?.reason) {
        showBanner(payload.reason, 2600);
      }
      if (isCyberNetConnected()) {
        net.send('val:get_lobbies', {});
      }
    });

    const unsubError = net.onRoomMessage<{ code?: string; message?: string }>('val:error', (err) => {
      if (err?.message) showError(err.message);
    });

    return () => {
      unsubRoom();
      unsubLobbies();
      unsubJoined();
      unsubState();
      unsubLeft();
      unsubError();
      window.clearTimeout(errorTimerRef.current);
      window.clearTimeout(emblemTimerRef.current);
      window.clearTimeout(bannerTimerRef.current);
      if (sessionModeRef.current === 'online' && isCyberNetConnected()) {
        net.send('val:leave_lobby', {});
      }
      releasePointerLock();
    };
  }, [
    processSnapshotEvents,
    reconcileOnlinePrediction,
    releasePointerLock,
    resetLocalRoundVisuals,
    showBanner,
    showError,
  ]);

  // ==================== COMMAND DISPATCHERS (LOCAL OR ONLINE) ====================

  const syncLocalSnapshotNow = useCallback(() => {
    const sim = localSimRef.current;
    if (!sim) return;
    const snap = sim.getSnapshot(myIdRef.current);
    snapshotRef.current = snap;
    setSnapshot(snap);
    processSnapshotEvents(snap, myIdRef.current);
  }, [processSnapshotEvents]);

  const handleStartSolo = useCallback(
    (mode: ValGameMode) => {
      playCue('cyber_keyclick');
      if (sessionModeRef.current === 'online' && isCyberNetConnected()) {
        net.send('val:leave_lobby', {});
      }

      const sim = new ValorantMatchSim({
        matchId: `local_${Date.now()}`,
        mode,
        hostId: defaultLocalId,
        hostName: playerName,
        autoAddHost: true,
      });
      sim.startAgentSelect();

      sessionModeRef.current = 'local';
      localSimRef.current = sim;
      lastEventIdRef.current = 0;
      lastRoundNumberRef.current = 0;
      matchEndReportedRef.current = false;
      setKillFeed([]);
      setMyId(defaultLocalId);
      myIdRef.current = defaultLocalId;
      setBuyMenuOpen(false);
      setTabScoreboard(false);
      setOmenMapMode(null);
      setEquippedAbility(null);

      const snap = sim.getSnapshot(defaultLocalId);
      snapshotRef.current = snap;
      setSnapshot(snap);
      resetLocalRoundVisuals(snap, defaultLocalId);
    },
    [defaultLocalId, playCue, playerName, resetLocalRoundVisuals],
  );

  const handleCreateOnlineLobby = useCallback(
    (mode: ValGameMode) => {
      playCue('cyber_keyclick');
      if (!isCyberNetConnected()) {
        handleStartSolo(mode);
        return;
      }
      net.send('val:create_lobby', { mode, name: `Phòng của ${playerName}` });
    },
    [handleStartSolo, playCue, playerName],
  );

  const handleJoinOnlineLobby = useCallback(
    (matchId: string, preferredTeam?: ValTeam) => {
      playCue('cyber_keyclick');
      if (!isCyberNetConnected()) return;
      net.send('val:join_lobby', preferredTeam ? { matchId, preferredTeam } : { matchId });
    },
    [playCue],
  );

  const handleRefreshLobbies = useCallback(() => {
    playCue('click');
    if (isCyberNetConnected()) {
      net.send('val:get_lobbies', {});
    }
  }, [playCue]);

  const handleLeaveLobby = useCallback(() => {
    playCue('click');
    releasePointerLock();
    if (sessionModeRef.current === 'online' && isCyberNetConnected()) {
      net.send('val:leave_lobby', {});
    }
    sessionModeRef.current = 'none';
    localSimRef.current = null;
    snapshotRef.current = null;
    setSnapshot(null);
    setBuyMenuOpen(false);
    setTabScoreboard(false);
    setOmenMapMode(null);
    setEquippedAbility(null);
    setAdsZoom(1);
    if (isCyberNetConnected()) {
      net.send('val:get_lobbies', {});
    }
  }, [playCue, releasePointerLock]);

  const handleSwitchTeam = useCallback(
    (team: ValTeam) => {
      playCue('click');
      if (sessionModeRef.current === 'online') {
        net.send('val:switch_team', { team });
      } else if (localSimRef.current) {
        localSimRef.current.switchTeam(myIdRef.current, team);
        syncLocalSnapshotNow();
      }
    },
    [playCue, syncLocalSnapshotNow],
  );

  const handleStartSelect = useCallback(() => {
    playCue('cyber_keyclick');
    if (sessionModeRef.current === 'online') {
      net.send('val:start_select', {});
    } else if (localSimRef.current) {
      localSimRef.current.startAgentSelect();
      syncLocalSnapshotNow();
    }
  }, [playCue, syncLocalSnapshotNow]);

  const handlePickAgent = useCallback(
    (agent: ValAgentId) => {
      playCue('cyber_keyclick');
      if (sessionModeRef.current === 'online') {
        net.send('val:pick_agent', { agent });
      } else if (localSimRef.current) {
        localSimRef.current.pickAgent(myIdRef.current, agent);
        syncLocalSnapshotNow();
      }
    },
    [playCue, syncLocalSnapshotNow],
  );

  const handleLockAgent = useCallback(() => {
    playCue('val_buy');
    if (sessionModeRef.current === 'online') {
      net.send('val:lock_agent', {});
    } else if (localSimRef.current) {
      localSimRef.current.lockAgent(myIdRef.current);
      syncLocalSnapshotNow();
    }
  }, [playCue, syncLocalSnapshotNow]);

  const handleBuyItem = useCallback(
    (kind: ValBuyItemKind, itemId: string) => {
      if (sessionModeRef.current === 'online') {
        playCue('val_buy');
        net.send('val:buy', { kind, itemId });
      } else if (localSimRef.current) {
        const res = localSimRef.current.buyItem(myIdRef.current, kind, itemId);
        if (res.ok) {
          playCue('val_buy');
          syncLocalSnapshotNow();
        } else {
          showError('Không đủ Creds hoặc không thể mua vật phẩm này.');
        }
      }
    },
    [playCue, showError, syncLocalSnapshotNow],
  );

  const handleSellItem = useCallback(
    (kind: ValBuyItemKind, itemId: string) => {
      if (sessionModeRef.current === 'online') {
        playCue('click');
        net.send('val:sell', { kind, itemId });
      } else if (localSimRef.current) {
        const res = localSimRef.current.sellItem(myIdRef.current, kind, itemId);
        if (res.ok) {
          playCue('click');
          syncLocalSnapshotNow();
        }
      }
    },
    [playCue, syncLocalSnapshotNow],
  );

  const handleReadyBuy = useCallback(() => {
    playCue('cyber_keyclick');
    setBuyMenuOpen(false);
    if (sessionModeRef.current === 'online') {
      net.send('val:ready_buy', { ready: true });
    } else if (localSimRef.current) {
      localSimRef.current.setBuyReady(myIdRef.current, true);
      syncLocalSnapshotNow();
    }
  }, [playCue, syncLocalSnapshotNow]);

  const handleRematch = useCallback(() => {
    playCue('cyber_keyclick');
    if (sessionModeRef.current === 'online') {
      net.send('val:rematch', {});
    } else if (snapshotRef.current) {
      handleStartSolo(snapshotRef.current.mode);
    }
  }, [handleStartSolo, playCue]);

  const sendSwitchWeapon = useCallback(
    (slot: ValWeaponSlot) => {
      setEquippedAbility(null);
      setOmenMapMode(null);
      setAdsZoom(1);
      sovaChargeStartRef.current = null;
      playCue('click');
      if (sessionModeRef.current === 'online') {
        net.send('val:switch_weapon', { slot });
      } else if (localSimRef.current) {
        localSimRef.current.switchWeapon(myIdRef.current, slot);
        syncLocalSnapshotNow();
      }
    },
    [playCue, syncLocalSnapshotNow],
  );

  const sendReload = useCallback(() => {
    const snap = snapshotRef.current;
    const me = snap?.participants.find((p) => p.id === myIdRef.current);
    if (!me || !me.alive) return;
    const wId = getActiveWeaponId(me);
    const spec = VAL_WEAPONS[wId];
    if (wId === 'knife') return;
    const ammo = me.ammo[wId];
    if (ammo.mag >= spec.magSize) return;
    if (snap && snap.mode !== 'range' && ammo.reserve <= 0) return;

    setAdsZoom(1);
    engineRef.current?.triggerReload(spec.reloadSec);
    playCue('cyber_reload');
    if (sessionModeRef.current === 'online') {
      net.send('val:reload', {});
    } else if (localSimRef.current) {
      localSimRef.current.startReload(myIdRef.current);
      syncLocalSnapshotNow();
    }
  }, [playCue, syncLocalSnapshotNow]);

  const sendSpikeAction = useCallback(
    (holding: boolean) => {
      if (spikeHoldingRef.current === holding) return;
      spikeHoldingRef.current = holding;
      if (sessionModeRef.current === 'online') {
        net.send('val:spike_action', { holding });
      } else if (localSimRef.current) {
        localSimRef.current.handleSpikeAction(myIdRef.current, holding);
        syncLocalSnapshotNow();
      }
    },
    [syncLocalSnapshotNow],
  );

  const sendCastAbility = useCallback(
    (slot: ValAbilitySlot, opts: ValUseAbilityOptions = {}) => {
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current);
      if (!snap || !me || !me.alive || !me.agent) return;

      // Play immediate tactile cast audio cues for abilities without instant event cues
      if (me.agent === 'sage' && slot === 'C') playCue('val_ice_wall');
      if (me.agent === 'omen' && slot === 'Q') playCue('val_paranoia');
      if (me.agent === 'phoenix' && (slot === 'C' || slot === 'E')) playCue('val_molly');

      if (sessionModeRef.current === 'online') {
        net.send('val:ability', { slot, ...opts });
      } else if (localSimRef.current) {
        // Ensure latest camera yaw/pitch applied before casting locally
        const pred = predRef.current;
        localSimRef.current.applyInput(
          myIdRef.current,
          {
            seq: ++inputSeqRef.current,
            forward: 0,
            right: 0,
            yaw: pred.yaw,
            pitch: pred.pitch,
            jump: false,
            crouch: pred.crouch,
            walk: false,
          },
          0,
        );
        const res = localSimRef.current.useAbility(myIdRef.current, slot, opts);
        if (!res.ok) {
          if (res.reason === 'no_wounded_ally') {
            showError('Không có đồng đội bị thương trong tầm. Nhấn Chuột Phải để tự hồi máu!');
          } else if (res.reason === 'no_dead_ally_in_range') {
            showError('Cần đứng gần đồng đội đã ngã để hồi sinh!');
          } else if (res.reason === 'already_full_hp') {
            showError('Máu của bạn đã đầy!');
          } else if (res.reason === 'ult_not_ready') {
            showError('Chiêu cuối chưa đủ điểm!');
          } else if (res.reason === 'no_ability_charges') {
            showError('Đã hết lượt sử dụng kỹ năng này!');
          }
          return;
        }
        syncLocalSnapshotNow();
      }
      setEquippedAbility(null);
      setOmenMapMode(null);
      sovaChargeStartRef.current = null;
    },
    [playCue, showError, syncLocalSnapshotNow],
  );

  const handleSelectAbility = useCallback(
    (slot: ValAbilitySlot) => {
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current);
      if (!snap || !me || !me.alive || !me.agent) return;
      if (snap.phase !== 'combat' && snap.phase !== 'planted' && snap.phase !== 'round_end') {
        showError('Rào năng lượng chưa hạ — chờ hết giai đoạn mua đồ!');
        return;
      }

      if (slot === 'X') {
        if (snap.mode !== 'range' && me.ultPoints < me.ultMax) {
          showError(`Chiêu cuối cần ${me.ultMax} điểm (hiện có ${me.ultPoints}/${me.ultMax}).`);
          return;
        }
      } else if (snap.mode !== 'range' && me.abilityCharges[slot] <= 0) {
        showError(`Kỹ năng [${slot}] đã hết lượt sử dụng.`);
        return;
      }

      setAdsZoom(1);

      // Omen E (Dark Cover) & X (From The Shadows) -> open Tactical Map Overlay
      if (me.agent === 'omen' && (slot === 'E' || slot === 'X')) {
        if (omenMapModeRef.current === (slot === 'E' ? 'smoke' : 'ult') && slot === 'E') {
          // Pressing E a second time quick-drops smoke 12m ahead
          const dir = valAimToDirection(predRef.current.yaw, 0);
          sendCastAbility('E', {
            targetX: predRef.current.x + dir.x * 12,
            targetZ: predRef.current.z + dir.z * 12,
          });
          return;
        }
        releasePointerLock();
        setEquippedAbility(slot);
        setOmenMapMode(slot === 'E' ? 'smoke' : 'ult');
        return;
      }

      if (isInstantCastAbility(me.agent, slot)) {
        sendCastAbility(slot);
        return;
      }

      // Toggle equip targeting mode
      setOmenMapMode(null);
      sovaChargeStartRef.current = null;
      setEquippedAbility((prev) => (prev === slot ? null : slot));
      playCue('cyber_keyclick');
    },
    [playCue, releasePointerLock, sendCastAbility, showError],
  );

  const performShoot = useCallback(
    (secondaryFire = false) => {
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current);
      if (!snap || !me || !me.alive) return;
      if (snap.phase !== 'combat' && snap.phase !== 'planted' && snap.phase !== 'round_end') return;

      const nowPerf = performance.now();
      const weaponId = getActiveWeaponId(me);
      const spec = VAL_WEAPONS[weaponId];
      const minIntervalMs =
        me.huntersFuryShots > 0
          ? 750
          : me.bladeStormKnives > 0
            ? secondaryFire
              ? 420
              : 165
            : secondaryFire && weaponId === 'classic'
              ? 420
              : secondaryFire && weaponId === 'knife'
                ? 950
                : Math.round(1000 / Math.max(0.5, spec.fireRate));

      if (nowPerf - lastLocalShotMsRef.current < minIntervalMs * 0.88) return;

      if (
        me.huntersFuryShots <= 0 &&
        me.bladeStormKnives <= 0 &&
        weaponId !== 'knife' &&
        me.ammo[weaponId].mag <= 0
      ) {
        sendReload();
        return;
      }

      lastLocalShotMsRef.current = nowPerf;
      const pred = predRef.current;
      const opts: ValShootOptions = {
        aimYaw: pred.yaw,
        aimPitch: pred.pitch,
        secondaryFire,
        ads: adsZoomRef.current > 1.05,
      };

      let fired = true;
      if (sessionModeRef.current === 'online') {
        net.send('val:shoot', opts);
      } else if (localSimRef.current) {
        const res = localSimRef.current.handleShoot(myIdRef.current, opts);
        fired = res.ok;
        if (res.reason === 'empty_mag') {
          engineRef.current?.triggerReload(spec.reloadSec);
          playCue('cyber_reload');
        }
        syncLocalSnapshotNow();
      }

      if (fired) {
        const kick = me.bladeStormKnives > 0 || me.huntersFuryShots > 0 ? 0.015 : spec.recoilKick;
        engineRef.current?.triggerLocalShot(weaponId, kick);
        recoilBloomRef.current = Math.min(0.08, recoilBloomRef.current + spec.recoilClimb * 0.9);
        pred.pitch = clamp(pred.pitch + spec.recoilClimb * 0.42, -1.45, 1.45);
        // Unscope Operator automatically after shot like real VALORANT
        if (weaponId === 'operator' && adsZoomRef.current > 1) {
          setAdsZoom(1);
        }
      }
    },
    [playCue, sendReload, syncLocalSnapshotNow],
  );

  const cycleSpectate = useCallback(() => {
    const snap = snapshotRef.current;
    if (!snap) return;
    const me = snap.participants.find((p) => p.id === myIdRef.current);
    if (!me || me.alive) return;
    const aliveAllies = snap.participants.filter((p) => p.alive && p.team === me.team);
    if (aliveAllies.length > 0) {
      spectateIndexRef.current = (spectateIndexRef.current + 1) % aliveAllies.length;
    }
  }, []);

  // ==================== 3D ENGINE LIFECYCLE & RESIZE OBSERVER ====================

  const isIn3DPhase = snapshot !== null && snapshot.phase !== 'lobby' && snapshot.phase !== 'agent_select';

  useEffect(() => {
    if (!isIn3DPhase) {
      if (engineRef.current) {
        engineRef.current.dispose();
        engineRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const engine = new Valorant3DEngine(canvas, { preferLowQuality: false });
    engineRef.current = engine;

    const syncSize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        engine.resize(Math.floor(rect.width), Math.floor(rect.height));
      }
    };
    syncSize();

    const ro = new ResizeObserver(() => syncSize());
    ro.observe(stage);

    return () => {
      ro.disconnect();
      engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [isIn3DPhase]);

  // Keep engine ADS zoom & equipped ability synced
  useEffect(() => {
    engineRef.current?.setAdsZoom(adsZoom);
  }, [adsZoom]);

  useEffect(() => {
    engineRef.current?.setEquippedAbility(equippedAbility);
  }, [equippedAbility]);

  // Pointer Lock state listener
  useEffect(() => {
    const onLockChange = () => {
      const locked = Boolean(canvasRef.current && document.pointerLockElement === canvasRef.current);
      setPointerLocked(locked);
      if (!locked) {
        mouseDownLeftRef.current = false;
      }
    };
    document.addEventListener('pointerlockchange', onLockChange);
    return () => document.removeEventListener('pointerlockchange', onLockChange);
  }, []);

  // ==================== CAPTURE-PHASE KEYBOARD & MOUSE CONTROLLER ====================

  useEffect(() => {
    if (!isIn3DPhase) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(document.activeElement)) return;

      const snap = snapshotRef.current;
      if (!snap) return;

      // Esc safely dismisses Valorant overlays / ability / scope WITHOUT closing CyberNet PC!
      if (e.key === 'Escape') {
        if (omenMapModeRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setOmenMapMode(null);
          setEquippedAbility(null);
          return;
        }
        if (buyMenuOpenRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setBuyMenuOpen(false);
          return;
        }
        if (tabScoreboardRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setTabScoreboard(false);
          return;
        }
        if (equippedAbilityRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setEquippedAbility(null);
          sovaChargeStartRef.current = null;
          return;
        }
        if (adsZoomRef.current > 1) {
          e.preventDefault();
          e.stopPropagation();
          setAdsZoom(1);
          return;
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (!tabScoreboardRef.current) setTabScoreboard(true);
        return;
      }

      if (e.code === 'KeyB' && !e.repeat) {
        if (snap.phase === 'buy' || snap.mode === 'range') {
          e.preventDefault();
          e.stopPropagation();
          setBuyMenuOpen((prev) => {
            const next = !prev;
            if (next) releasePointerLock();
            return next;
          });
        }
        return;
      }

      if (buyMenuOpenRef.current || omenMapModeRef.current || snap.phase === 'match_end') {
        return;
      }

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'Space' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown'
      ) {
        e.preventDefault();
        keysRef.current.add(e.code);
        return;
      }

      if (e.repeat) return;

      if (e.code === 'Digit1') {
        e.preventDefault();
        sendSwitchWeapon('primary');
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        sendSwitchWeapon('secondary');
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        sendSwitchWeapon('melee');
      } else if (e.code === 'Digit4' || e.code === 'KeyF') {
        e.preventDefault();
        sendSpikeAction(true);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        sendReload();
      } else if (e.code === 'KeyY') {
        e.preventDefault();
        engineRef.current?.triggerInspect();
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        handleSelectAbility('C');
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        handleSelectAbility('Q');
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        handleSelectAbility('E');
      } else if (e.code === 'KeyX') {
        e.preventDefault();
        handleSelectAbility('X');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (e.code === 'Tab') {
        e.preventDefault();
        setTabScoreboard(false);
      }
      if (e.code === 'Digit4' || e.code === 'KeyF') {
        sendSpikeAction(false);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (buyMenuOpenRef.current || omenMapModeRef.current) return;
      const snap = snapshotRef.current;
      if (!snap || snap.phase === 'match_end') return;

      let dx = 0;
      let dy = 0;
      if (pointerLockedRef.current) {
        dx = e.movementX;
        dy = e.movementY;
      } else if (dragAimingRef.current && lastDragPosRef.current) {
        dx = e.clientX - lastDragPosRef.current.x;
        dy = e.clientY - lastDragPosRef.current.y;
        lastDragPosRef.current = { x: e.clientX, y: e.clientY };
      } else {
        return;
      }

      const zoomFactor = adsZoomRef.current > 1 ? 1 / Math.sqrt(adsZoomRef.current) : 1;
      const sens = 0.0022 * sensitivityRef.current * zoomFactor;
      predRef.current.yaw -= dx * sens;
      predRef.current.pitch = clamp(predRef.current.pitch - dy * sens, -1.46, 1.46);
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseDownLeftRef.current = false;
        dragAimingRef.current = false;
        lastDragPosRef.current = null;

        // Release Sova charged bow shot
        if (sovaChargeStartRef.current !== null) {
          const slot = equippedAbilityRef.current;
          const elapsedSec = (performance.now() - sovaChargeStartRef.current) / 1000;
          sovaChargeStartRef.current = null;
          if (slot === 'Q' || slot === 'E') {
            const chargeRatio = clamp(0.35 + elapsedSec * 0.72, 0.35, 1.0);
            sendCastAbility(slot, { chargeRatio, bounces: sovaBouncesRef.current });
          }
        }
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      mouseDownLeftRef.current = false;
      dragAimingRef.current = false;
      sovaChargeStartRef.current = null;
      sendSpikeAction(false);
      setTabScoreboard(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    handleSelectAbility,
    isIn3DPhase,
    releasePointerLock,
    sendCastAbility,
    sendReload,
    sendSpikeAction,
    sendSwitchWeapon,
  ]);

  // Canvas mouse down (LMB/RMB context-sensitive + pointer lock request + drag-aim fallback)
  const handleStageMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const snap = snapshotRef.current;
      if (!snap || buyMenuOpenRef.current || omenMapModeRef.current || snap.phase === 'match_end') return;

      const me = snap.participants.find((p) => p.id === myIdRef.current);
      if (!me) return;

      if (!me.alive) {
        if (e.button === 0) cycleSpectate();
        return;
      }

      // Request pointer lock cleanly on primary canvas interaction
      if (!pointerLockedRef.current && canvasRef.current?.requestPointerLock) {
        try {
          canvasRef.current.requestPointerLock();
        } catch {
          // Headless / sandboxed browser fallback -> drag aim works smoothly
        }
      }

      if (e.button === 0) {
        mouseDownLeftRef.current = true;
        if (!pointerLockedRef.current) {
          dragAimingRef.current = true;
          lastDragPosRef.current = { x: e.clientX, y: e.clientY };
        }

        const abSlot = equippedAbilityRef.current;
        if (abSlot && me.agent) {
          if (me.agent === 'sova' && (abSlot === 'Q' || abSlot === 'E')) {
            sovaChargeStartRef.current = performance.now();
            return;
          }
          if (me.agent === 'phoenix' && abSlot === 'Q') {
            sendCastAbility('Q', { altFire: false });
            return;
          }
          if (me.agent === 'sage' && abSlot === 'C') {
            sendCastAbility('C', { rotateWall: sageWallRotatedRef.current });
            return;
          }
          if (me.agent === 'sage' && abSlot === 'E') {
            sendCastAbility('E', { altFire: false });
            return;
          }
          sendCastAbility(abSlot);
          return;
        }

        performShoot(false);
        return;
      }

      if (e.button === 2) {
        const abSlot = equippedAbilityRef.current;
        if (abSlot && me.agent) {
          if (me.agent === 'phoenix' && abSlot === 'Q') {
            sendCastAbility('Q', { altFire: true });
            return;
          }
          if (me.agent === 'sova' && (abSlot === 'Q' || abSlot === 'E')) {
            setSovaBounces((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
            playCue('cyber_keyclick');
            return;
          }
          if (me.agent === 'sage' && abSlot === 'C') {
            setSageWallRotated((prev) => !prev);
            playCue('cyber_keyclick');
            return;
          }
          if (me.agent === 'sage' && abSlot === 'E') {
            sendCastAbility('E', { altFire: true });
            return;
          }
        }

        // Weapon secondary actions
        if (me.bladeStormKnives > 0) {
          performShoot(true);
          return;
        }
        const weaponId = getActiveWeaponId(me);
        const spec = VAL_WEAPONS[weaponId];
        if (weaponId === 'operator') {
          playCue('cyber_keyclick');
          setAdsZoom((prev) => (prev < 2.0 ? spec.adsZoom : prev < 4.0 ? spec.dualZoom : 1));
        } else if (spec.adsZoom > 1) {
          playCue('cyber_keyclick');
          setAdsZoom((prev) => (prev > 1.05 ? 1 : spec.adsZoom));
        } else if (weaponId === 'classic' || weaponId === 'knife') {
          performShoot(true);
        }
      }
    },
    [cycleSpectate, performShoot, playCue, sendCastAbility],
  );

  // ==================== 60 FPS SIMULATION + PREDICTION + 3D RENDER LOOP ====================

  useEffect(() => {
    if (!isIn3DPhase && sessionModeRef.current !== 'local') return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastUiSync = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dtSec = clamp((now - lastTime) / 1000, 0.001, 0.05);
      lastTime = now;

      const keys = keysRef.current;
      const controlsBlocked = buyMenuOpenRef.current || omenMapModeRef.current !== null;

      // Arrow-key look fallback
      if (!controlsBlocked) {
        const turnSpeed = 2.1 * sensitivityRef.current;
        if (keys.has('ArrowLeft')) predRef.current.yaw += turnSpeed * dtSec;
        if (keys.has('ArrowRight')) predRef.current.yaw -= turnSpeed * dtSec;
        if (keys.has('ArrowUp'))
          predRef.current.pitch = clamp(predRef.current.pitch + turnSpeed * 0.7 * dtSec, -1.46, 1.46);
        if (keys.has('ArrowDown'))
          predRef.current.pitch = clamp(predRef.current.pitch - turnSpeed * 0.7 * dtSec, -1.46, 1.46);
      }

      const forward = controlsBlocked ? 0 : (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      const right = controlsBlocked ? 0 : (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const jump = !controlsBlocked && keys.has('Space');
      const crouch = !controlsBlocked && (keys.has('ControlLeft') || keys.has('ControlRight'));
      const walk = !controlsBlocked && (keys.has('ShiftLeft') || keys.has('ShiftRight'));

      const inputPacket: ValPlayerInput = {
        seq: ++inputSeqRef.current,
        forward,
        right,
        yaw: predRef.current.yaw,
        pitch: predRef.current.pitch,
        jump,
        crouch,
        walk,
      };

      // Step local 60 Hz sim OR online 60 FPS client prediction + 20 Hz server input send
      if (sessionModeRef.current === 'local' && localSimRef.current) {
        const sim = localSimRef.current;
        const phase = sim.getPhase();
        if (phase === 'buy' || phase === 'combat' || phase === 'planted' || phase === 'round_end') {
          sim.applyInput(myIdRef.current, inputPacket, dtSec);
        }
        sim.step(dtSec);
        const snap = sim.getSnapshot(myIdRef.current);
        snapshotRef.current = snap;
        processSnapshotEvents(snap, myIdRef.current);

        const me = snap.participants.find((p) => p.id === myIdRef.current);
        if (me) {
          predRef.current.x = me.x;
          predRef.current.y = me.y;
          predRef.current.z = me.z;
          predRef.current.vx = me.vx;
          predRef.current.vy = me.vy;
          predRef.current.vz = me.vz;
          predRef.current.crouch = me.crouch;
          predRef.current.grounded = me.grounded;
          predRef.current.makingNoise = me.makingNoise;
          predRef.current.initialized = true;
        }
      } else if (sessionModeRef.current === 'online' && snapshotRef.current) {
        const snap = snapshotRef.current;
        const me = snap.participants.find((p) => p.id === myIdRef.current);
        if (
          me &&
          me.alive &&
          (snap.phase === 'buy' ||
            snap.phase === 'combat' ||
            snap.phase === 'planted' ||
            snap.phase === 'round_end')
        ) {
          // Local 60 FPS prediction using shared Ascent physics
          const pred = predRef.current;
          const isLockedBySpike =
            (snap.spike.status === 'planting' && snap.spike.planterId === me.id) ||
            (snap.spike.status === 'defusing' && snap.spike.defuserId === me.id);
          const isChannelingUlt = me.omenUltTarget !== null;
          const slowed = snap.now < me.slowUntil;

          if (isLockedBySpike || isChannelingUlt) {
            pred.vx = 0;
            pred.vz = 0;
            pred.makingNoise = false;
          } else {
            const wSpec = VAL_WEAPONS[getActiveWeaponId(me)];
            let speed = wSpec.moveSpeed;
            if (crouch) speed *= 0.45;
            else if (walk) speed *= 0.56;
            if (slowed) speed *= 0.5;

            const mag = Math.hypot(forward, right);
            const nf = mag > 1 ? forward / mag : forward;
            const nr = mag > 1 ? right / mag : right;
            const fwdX = -Math.sin(pred.yaw);
            const fwdZ = -Math.cos(pred.yaw);
            const rVec = valGetRightVector(pred.yaw);
            pred.vx = (fwdX * nf + rVec.x * nr) * speed;
            pred.vz = (fwdZ * nf + rVec.z * nr) * speed;
            pred.crouch = crouch;
            pred.makingNoise = Math.hypot(pred.vx, pred.vz) > 3.4 && !walk && !crouch;

            if (jump && pred.grounded && !slowed) {
              pred.vy = VAL_PLAYER_JUMP_VEL;
              pred.grounded = false;
              pred.makingNoise = true;
            }
          }

          const boxes = getActiveMapBoxes(snap.mode, snap.phase === 'buy', snap.iceWalls);
          const moved = resolvePlayerMovement3D({
            x: pred.x,
            y: pred.y,
            z: pred.z,
            vx: pred.vx,
            vy: pred.vy,
            vz: pred.vz,
            grounded: pred.grounded,
            crouch: pred.crouch,
            dtSec,
            boxes,
            ramps: ASCENT_MAP_RAMPS,
          });
          pred.x = moved.x;
          pred.y = moved.y;
          pred.z = moved.z;
          pred.vx = moved.vx;
          pred.vy = moved.vy;
          pred.vz = moved.vz;
          pred.grounded = moved.grounded;

          // Throttle authoritative val:input packet to 20 Hz (every 50ms)
          if (now - lastNetInputSentRef.current >= 50) {
            lastNetInputSentRef.current = now;
            net.send('val:input', inputPacket);
          }
        }
      }

      // Continuous automatic fire while holding LMB
      const snap = snapshotRef.current;
      const me = snap?.participants.find((p) => p.id === myIdRef.current) ?? null;
      if (
        mouseDownLeftRef.current &&
        !controlsBlocked &&
        !equippedAbilityRef.current &&
        snap &&
        me &&
        me.alive &&
        me.bladeStormKnives <= 0 &&
        me.huntersFuryShots <= 0
      ) {
        const wSpec = VAL_WEAPONS[getActiveWeaponId(me)];
        if (wSpec.auto) {
          performShoot(false);
        }
      }

      // Decay bloom, hitmarker, damage vignette
      recoilBloomRef.current = Math.max(0, recoilBloomRef.current - dtSec * 0.14);
      damageFlashRef.current = Math.max(0, damageFlashRef.current - dtSec * 2.2);
      hitmarkerRef.current.alpha = Math.max(0, hitmarkerRef.current.alpha - dtSec * 4.2);

      // Determine active viewer (self if alive, otherwise spectating alive teammate)
      let viewer: ValParticipantState | null = me;
      if (snap && me && !me.alive) {
        const aliveAllies = snap.participants.filter((p) => p.alive && p.team === me.team);
        if (aliveAllies.length > 0) {
          viewer = aliveAllies[spectateIndexRef.current % aliveAllies.length] ?? me;
        }
      }

      // Sync & render 3D Engine
      let renderState: ValEngineRenderState | null = null;
      const engine = engineRef.current;
      if (engine && snap && viewer) {
        const isSelfAlive = viewer.id === myIdRef.current && viewer.alive;
        const localOverride: ValLocalCameraOverride | null = isSelfAlive
          ? {
              x: predRef.current.x,
              y: predRef.current.y,
              z: predRef.current.z,
              yaw: predRef.current.yaw,
              pitch: predRef.current.pitch,
              crouch: predRef.current.crouch,
              movingSpeed: Math.hypot(predRef.current.vx, predRef.current.vz),
              grounded: predRef.current.grounded,
            }
          : null;

        // Ability 3D ghost preview for Sage Ice Wall & Omen Shrouded Step
        const abSlot = equippedAbilityRef.current;
        if (isSelfAlive && me?.agent === 'sage' && abSlot === 'C') {
          const boxes = getActiveMapBoxes(snap.mode, snap.phase === 'buy', snap.iceWalls);
          const fwdX = -Math.sin(predRef.current.yaw);
          const fwdZ = -Math.cos(predRef.current.yaw);
          const cx = clamp(predRef.current.x + fwdX * 3.2, 2.2, ASCENT_WIDTH - 2.2);
          const cz = clamp(predRef.current.z + fwdZ * 3.2, 2.2, ASCENT_DEPTH - 2.2);
          const cy = getFloorHeightAt(cx, cz, predRef.current.y, boxes, ASCENT_MAP_RAMPS);
          engine.setPreviewPlacement({
            kind: 'ice_wall',
            x: cx,
            y: cy,
            z: cz,
            yaw: predRef.current.yaw,
            rotated: sageWallRotatedRef.current,
          });
        } else if (isSelfAlive && me?.agent === 'omen' && abSlot === 'C') {
          const boxes = getActiveMapBoxes(snap.mode, snap.phase === 'buy', snap.iceWalls);
          const eyeY =
            predRef.current.y + (predRef.current.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
          const dir = valAimToDirection(predRef.current.yaw, predRef.current.pitch);
          const hit = raycastBoxes3D(
            predRef.current.x,
            eyeY,
            predRef.current.z,
            dir.x,
            dir.y,
            dir.z,
            15,
            boxes,
          );
          let tx = clamp(predRef.current.x + dir.x * 15, 1.6, ASCENT_WIDTH - 1.6);
          let tz = clamp(predRef.current.z + dir.z * 15, 1.6, ASCENT_DEPTH - 1.6);
          let ty = getFloorHeightAt(tx, tz, predRef.current.y, boxes, ASCENT_MAP_RAMPS);
          if (hit) {
            if (hit.normal.y > 0.5 && hit.box.walkableTop) {
              tx = hit.hitX;
              ty = hit.box.y2;
              tz = hit.hitZ;
            } else {
              tx = clamp(hit.hitX + hit.normal.x * (VAL_PLAYER_RADIUS + 0.18), 1.6, ASCENT_WIDTH - 1.6);
              tz = clamp(hit.hitZ + hit.normal.z * (VAL_PLAYER_RADIUS + 0.18), 1.6, ASCENT_DEPTH - 1.6);
              ty = getFloorHeightAt(tx, tz, Math.max(predRef.current.y, hit.hitY), boxes, ASCENT_MAP_RAMPS);
            }
          }
          engine.setPreviewPlacement({
            kind: 'tp',
            x: tx,
            y: ty,
            z: tz,
            yaw: predRef.current.yaw,
          });
        } else {
          engine.setPreviewPlacement(null);
        }

        engine.syncSnapshot(snap, viewer.id, localOverride);
        renderState = engine.render(dtSec);
      }

      // Sync React HUD / snapshot state at ~20 Hz (50ms) so UI stays crisp with zero React overhead
      if (now - lastUiSync >= 50) {
        lastUiSync = now;
        if (sessionModeRef.current === 'local' && snap) {
          setSnapshot(snap);
        }
        if (snap && viewer) {
          const isSelfAlive = viewer.id === myIdRef.current && viewer.alive;
          const vx = isSelfAlive ? predRef.current.x : viewer.x;
          const vy = isSelfAlive ? predRef.current.y : viewer.y;
          const vz = isSelfAlive ? predRef.current.z : viewer.z;
          const vyaw = isSelfAlive ? predRef.current.yaw : viewer.yaw;
          const speed = isSelfAlive
            ? Math.hypot(predRef.current.vx, predRef.current.vz)
            : Math.hypot(viewer.vx, viewer.vz);
          const wSpec = VAL_WEAPONS[getActiveWeaponId(viewer)];
          const spread =
            wSpec.baseSpread + wSpec.moveSpread * Math.min(1, speed / 3.2) + recoilBloomRef.current;

          // Compute status FX (using 3D engine renderState with snapshot fallback)
          const simFlashAlpha =
            viewer.flashUntil > snap.now
              ? clamp(((viewer.flashUntil - snap.now) / 1500) * viewer.flashStrength, 0, 1)
              : 0;
          const simNearsightAlpha =
            viewer.nearsightUntil > snap.now ? clamp((viewer.nearsightUntil - snap.now) / 1800, 0, 1) : 0;
          let simInsideSmoke: 'jett' | 'omen' | null = null;
          const eyeY = vy + (viewer.crouch ? VAL_PLAYER_EYE_CROUCH : VAL_PLAYER_EYE_STAND);
          for (const s of snap.smokes) {
            const d = Math.hypot(vx - s.x, eyeY - (s.y + s.radius * 0.52), vz - s.z);
            if (d <= s.radius) {
              simInsideSmoke = s.kind;
              break;
            }
          }

          const sovaCharging = sovaChargeStartRef.current !== null;
          const sovaChargeRatio = sovaCharging
            ? clamp(0.35 + ((now - sovaChargeStartRef.current!) / 1000) * 0.72, 0.35, 1.0)
            : 0.35;

          const rs = renderState as Partial<ValEngineRenderState> | null;
          const flashAlpha =
            typeof rs?.flashAlpha === 'number' ? Math.max(rs.flashAlpha, simFlashAlpha) : simFlashAlpha;
          const nearsightAlpha =
            typeof rs?.nearsightAlpha === 'number'
              ? Math.max(rs.nearsightAlpha, simNearsightAlpha)
              : simNearsightAlpha;
          const insideSmoke = rs?.insideSmoke ?? simInsideSmoke;

          setHudFrame({
            viewerId: viewer.id,
            viewerX: vx,
            viewerY: vy,
            viewerZ: vz,
            viewerYaw: vyaw,
            viewerMakingNoise: isSelfAlive ? predRef.current.makingNoise : viewer.makingNoise,
            crosshairSpread: spread,
            flashAlpha,
            nearsightAlpha,
            insideSmoke,
            damageFlashAlpha: damageFlashRef.current,
            hitmarkerAlpha: hitmarkerRef.current.alpha,
            hitmarkerHeadshot: hitmarkerRef.current.headshot,
            sovaChargeRatio,
            sovaCharging,
          });
        }
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [isIn3DPhase, performShoot, processSnapshotEvents]);

  // ==================== RENDER ====================

  const me = snapshot?.participants.find((p) => p.id === myId) ?? null;

  return (
    <div className="val-root" onContextMenu={(e) => e.preventDefault()}>
      {/* Error Toast */}
      {errorToast ? <div className="val-error-toast">{errorToast}</div> : null}

      {/* 1. Lobby & CyberNet Room Browser */}
      {!snapshot || snapshot.phase === 'lobby' ? (
        <ValorantLobby
          playerName={playerName}
          myId={myId}
          onlineAvailable={onlineAvailable}
          lobbies={lobbies}
          activeSnapshot={snapshot}
          onStartSolo={handleStartSolo}
          onCreateOnlineLobby={handleCreateOnlineLobby}
          onJoinOnlineLobby={handleJoinOnlineLobby}
          onRefreshLobbies={handleRefreshLobbies}
          onSwitchTeam={handleSwitchTeam}
          onStartSelect={handleStartSelect}
          onLeaveLobby={handleLeaveLobby}
        />
      ) : null}

      {/* 2. Authentic 5-Agent Select Screen */}
      {snapshot && snapshot.phase === 'agent_select' ? (
        <ValorantAgentSelect
          snapshot={snapshot}
          myId={myId}
          onPickAgent={handlePickAgent}
          onLockAgent={handleLockAgent}
          onLeave={handleLeaveLobby}
        />
      ) : null}

      {/* 3. Full-Screen 3D Tactical Combat Stage + HUD + Overlays */}
      {isIn3DPhase && snapshot ? (
        <>
          <div ref={stageRef} className="val-canvas-stage" onMouseDown={handleStageMouseDown}>
            <canvas ref={canvasRef} aria-label="Đấu trường 3D VALORANT Ascent Biên Hòa" />
          </div>

          <ValorantHud
            snapshot={snapshot}
            myId={myId}
            viewerId={hudFrame.viewerId}
            viewerX={hudFrame.viewerX}
            viewerY={hudFrame.viewerY}
            viewerZ={hudFrame.viewerZ}
            viewerYaw={hudFrame.viewerYaw}
            viewerMakingNoise={hudFrame.viewerMakingNoise}
            pointerLocked={pointerLocked}
            buyMenuOpen={buyMenuOpen}
            adsZoom={adsZoom}
            crosshairSpread={hudFrame.crosshairSpread}
            crosshairColor={crosshairColor}
            sensitivity={sensitivity}
            equippedAbility={equippedAbility}
            sovaBounces={sovaBounces}
            sovaChargeRatio={hudFrame.sovaChargeRatio}
            sovaCharging={hudFrame.sovaCharging}
            sageWallRotated={sageWallRotated}
            omenMapMode={omenMapMode}
            flashAlpha={hudFrame.flashAlpha}
            nearsightAlpha={hudFrame.nearsightAlpha}
            insideSmoke={hudFrame.insideSmoke}
            damageFlashAlpha={hudFrame.damageFlashAlpha}
            hitmarkerState={{
              alpha: hudFrame.hitmarkerAlpha,
              headshot: hudFrame.hitmarkerHeadshot,
            }}
            killEmblem={killEmblem}
            bannerNotice={bannerNotice}
            killFeed={killFeed}
            onToggleBuyMenu={() => {
              setBuyMenuOpen((prev) => {
                const next = !prev;
                if (next) releasePointerLock();
                return next;
              });
            }}
            onToggleScoreboard={() => setTabScoreboard((prev) => !prev)}
            onReturnLobby={handleLeaveLobby}
            onChangeCrosshairColor={setCrosshairColor}
            onChangeSensitivity={setSensitivity}
            onSwitchWeapon={sendSwitchWeapon}
            onSelectAbility={handleSelectAbility}
            onOmenMapSelect={(targetX, targetZ) => {
              const slot: ValAbilitySlot = omenMapMode === 'ult' ? 'X' : 'E';
              sendCastAbility(slot, { targetX, targetZ });
            }}
            onCancelOmenMap={() => {
              setOmenMapMode(null);
              setEquippedAbility(null);
            }}
            onCycleSpectate={cycleSpectate}
          />

          {/* [B] Buy Menu Overlay */}
          {buyMenuOpen && me && (snapshot.phase === 'buy' || snapshot.mode === 'range') ? (
            <ValorantBuyMenu
              snapshot={snapshot}
              me={me}
              onBuy={handleBuyItem}
              onSell={handleSellItem}
              onReadyBuy={handleReadyBuy}
              onClose={() => setBuyMenuOpen(false)}
            />
          ) : null}

          {/* [Tab] Live Tactical Scoreboard */}
          {tabScoreboard && snapshot.phase !== 'match_end' ? (
            <ValorantScoreboard
              snapshot={snapshot}
              myId={myId}
              mode="tab"
              onClose={() => setTabScoreboard(false)}
            />
          ) : null}

          {/* Match End Victory / Defeat MVP Summary */}
          {snapshot.phase === 'match_end' ? (
            <ValorantScoreboard
              snapshot={snapshot}
              myId={myId}
              mode="match_end"
              onRematch={handleRematch}
              onReturnLobby={handleLeaveLobby}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
